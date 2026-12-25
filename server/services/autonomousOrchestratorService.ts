import crypto from 'crypto';
import { db } from '../db/store';
import { neonAdapter } from '../db/neonAdapter';
import { logger } from '../utils/logger';
import { universalProviderGateway } from '../connectors/gateway/providerGateway';
import { aiOrchestrator } from '../ai/orchestrator';
import { autonomousPlannerService } from './autonomousPlannerService';
import { intelligenceMemoryService } from './intelligenceMemoryService';
import { competitorIntelligenceService } from './competitorIntelligenceService';
import { customerIntelligenceService } from './customerIntelligenceService';
import { marketSizingService } from './marketSizingService';
import { opportunityDiscoveryEngine } from './opportunityDiscoveryEngine';
import { decisionLearningService } from './decisionLearningService';
import { signalMonitoringService } from './signalMonitoringService';
import { dataGovernanceService } from './dataGovernanceService';
import { evidenceIntelligenceEngine } from './evidenceIntelligenceEngine';
import { temporalAnalyticsService } from './temporalAnalyticsService';
import {
  AutonomousAgentId,
  AutonomousEvidenceItem,
  AutonomousIntelligenceReport,
  AutonomousPlanStep,
  AutonomousResearchMode,
  AutonomousRunRecord,
  AutonomousStrategicAlternative,
  AutonomousVerificationFinding,
  ExecutionTask,
} from '../../src/types';

export interface StartAutonomousRunInput {
  workspaceId: string;
  objective: string;
  mode?: AutonomousResearchMode;
  competitorUrls?: string[];
  industry?: string;
  targetAudience?: string;
  idempotencyKey?: string;
  executeSynchronously?: boolean;
  offlineTestMode?: boolean;
}

interface ExecutionStateContext {
  run: AutonomousRunRecord;
  offlineTestMode: boolean;
  signal: AbortSignal;
  inflightDedup: Map<string, Promise<any>>;
  competitorsData: Array<{ name: string; domain: string; pricingModel: string; startingMonthlyUsd?: number; url?: string }>;
  customerClusters: Array<{ theme: string; severity: string; mentionCount: number; recommendedAction: string }>;
  macroHighlights: string[];
  techSignals: Array<{ source: string; title: string; metricDisplay?: string; sourceUrl: string }>;
  discoveredOpportunities: Array<{ title: string; rationale: string; priority: string; evidenceIds: string[] }>;
  verification: AutonomousVerificationFinding;
  alternatives: AutonomousStrategicAlternative[];
  createdTaskIds: string[];
  registeredMonitorIds: string[];
  decisionLessons: string[];
}

const INSTANCE_OWNER_ID = `rf_inst_${process.pid}_${crypto.randomBytes(3).toString('hex')}`;

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function makeEvidenceId(agentId: AutonomousAgentId, providerId: string, claim: string): string {
  return `aev_${crypto
    .createHash('sha1')
    .update(`${agentId}:${providerId}:${claim.slice(0, 120)}`)
    .digest('hex')
    .slice(0, 12)}`;
}

export class AutonomousOrchestratorService {
  private readonly activeRunPromises: Map<string, Promise<AutonomousRunRecord>> = new Map();
  private readonly activeRunControllers: Map<string, AbortController> = new Map();

  public listRuns(workspaceId: string): AutonomousRunRecord[] {
    return db.listAutonomousRuns(workspaceId);
  }

  public getRun(workspaceId: string, runId: string): AutonomousRunRecord | undefined {
    return db.getAutonomousRun(runId, workspaceId);
  }

  public async cancelRun(workspaceId: string, runId: string): Promise<AutonomousRunRecord> {
    const existing = db.getAutonomousRun(runId, workspaceId);
    if (!existing) {
      throw new Error('Autonomous run not found in this workspace.');
    }
    if (existing.status === 'COMPLETED') {
      return existing;
    }
    const ctrl = this.activeRunControllers.get(runId);
    if (ctrl && !ctrl.signal.aborted) {
      ctrl.abort('USER_CANCELLED');
    }
    const updated: AutonomousRunRecord = {
      ...existing,
      cancelled: true,
      status: 'CANCELLED',
      plan: {
        ...existing.plan,
        steps: existing.plan.steps.map((s) =>
          s.status === 'PENDING' || s.status === 'RUNNING' ? { ...s, status: 'CANCELLED' } : s
        ),
      },
      updatedAt: new Date().toISOString(),
    };
    db.saveAutonomousRun(updated);
    return updated;
  }

  public async startRun(input: StartAutonomousRunInput): Promise<AutonomousRunRecord> {
    const objective = input.objective.trim();
    if (objective.length < 4) {
      throw new Error('Research objective must be at least 4 characters.');
    }
    const mode: AutonomousResearchMode = input.mode || 'STANDARD';
    const idempKey = input.idempotencyKey?.trim();

    if (idempKey) {
      const existing = db.findAutonomousRunByIdempotency(input.workspaceId, idempKey);
      if (existing) {
        return existing;
      }
    }

    const plan = autonomousPlannerService.buildPlan({
      workspaceId: input.workspaceId,
      objective,
      mode,
      competitorUrls: input.competitorUrls,
      industry: input.industry,
      targetAudience: input.targetAudience,
    });

    const nowIso = new Date().toISOString();
    const run: AutonomousRunRecord = {
      id: `autorun_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      workspaceId: input.workspaceId,
      objective,
      mode,
      status: 'QUEUED',
      idempotencyKey: idempKey,
      cancelled: false,
      progressPercent: 5,
      plan,
      evidence: [],
      reusedMemoryKeys: [],
      externalRequestsUsed: 0,
      modelCallsUsed: 0,
      retrievalCostUsd: 0,
      limitations: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.saveAutonomousRun(run);
    await this.syncRunToPostgresTable(run).catch(() => {});

    if (input.executeSynchronously) {
      return await this.executeRunInternal(run.id, input.workspaceId, Boolean(input.offlineTestMode));
    }

    const bgPromise = this.executeRunInternal(run.id, input.workspaceId, Boolean(input.offlineTestMode)).catch((err) => {
      logger.warn(`[PHASE3] Background run ${run.id} failed:`, err?.message || err);
      return db.getAutonomousRun(run.id, input.workspaceId) || run;
    });
    this.activeRunPromises.set(run.id, bgPromise);
    bgPromise.finally(() => this.activeRunPromises.delete(run.id));
    return run;
  }

  public async resumeRun(
    workspaceId: string,
    runId: string,
    options?: { offlineTestMode?: boolean }
  ): Promise<AutonomousRunRecord> {
    const existing = db.getAutonomousRun(runId, workspaceId);
    if (!existing) {
      throw new Error('Autonomous run not found in this workspace.');
    }
    if (existing.status === 'COMPLETED') {
      return existing;
    }
    const reopened: AutonomousRunRecord = {
      ...existing,
      cancelled: false,
      status: 'RUNNING',
      plan: {
        ...existing.plan,
        steps: existing.plan.steps.map((s) =>
          s.status === 'CANCELLED' || s.status === 'FAILED' ? { ...s, status: 'PENDING', error: undefined } : s
        ),
      },
      updatedAt: new Date().toISOString(),
    };
    db.saveAutonomousRun(reopened);
    return await this.executeRunInternal(reopened.id, workspaceId, Boolean(options?.offlineTestMode));
  }

  /**
   * Acquires an atomic multi-instance lease on autonomous_runs when Neon Postgres is active,
   * preventing duplicate concurrent execution of the same run ID across serverless containers.
   */
  public async tryAcquireRunLease(run: AutonomousRunRecord): Promise<boolean> {
    const sql = (neonAdapter as any).sql;
    if (!sql || !neonAdapter.isAvailable()) return true;
    try {
      await this.syncRunToPostgresTable(run);
      const [, rows] = (await sql.transaction([
        sql`SELECT set_config('app.current_workspace_id', ${run.workspaceId}, true)`,
        sql`
          UPDATE autonomous_runs
          SET lease_owner = ${INSTANCE_OWNER_ID},
              lease_expires_at = NOW() + INTERVAL '60 seconds',
              updated_at = NOW()
          WHERE id = ${run.id}
            AND workspace_id = ${run.workspaceId}
            AND (
              lease_expires_at IS NULL
              OR lease_expires_at < NOW()
              OR lease_owner = ${INSTANCE_OWNER_ID}
            )
          RETURNING id
        `,
      ])) as [any[], any[]];
      return Boolean(rows && rows.length > 0);
    } catch {
      return true;
    }
  }

  private async syncRunToPostgresTable(run: AutonomousRunRecord): Promise<void> {
    const sql = (neonAdapter as any).sql;
    if (!sql || !neonAdapter.isAvailable()) return;
    try {
      await sql.transaction([
        sql`SELECT set_config('app.current_workspace_id', ${run.workspaceId}, true)`,
        sql`
          INSERT INTO autonomous_runs (
            id, workspace_id, objective, mode, status, idempotency_key, cancelled,
            plan_json, checkpoint_json, report_json, external_requests_used, model_calls_used,
            retrieval_cost_usd, created_at, updated_at, completed_at
          )
          VALUES (
            ${run.id}, ${run.workspaceId}, ${run.objective}, ${run.mode}, ${run.status},
            ${run.idempotencyKey || null}, ${run.cancelled},
            ${JSON.stringify(run.plan)}::jsonb, ${JSON.stringify({ evidenceCount: run.evidence.length })}::jsonb,
            ${run.report ? JSON.stringify(run.report) : null}::jsonb,
            ${run.externalRequestsUsed}, ${run.modelCallsUsed}, ${run.retrievalCostUsd},
            ${run.createdAt}::timestamptz, NOW(), ${run.completedAt || null}::timestamptz
          )
          ON CONFLICT (id) DO UPDATE SET
            status = EXCLUDED.status,
            cancelled = EXCLUDED.cancelled,
            plan_json = EXCLUDED.plan_json,
            checkpoint_json = EXCLUDED.checkpoint_json,
            report_json = EXCLUDED.report_json,
            external_requests_used = EXCLUDED.external_requests_used,
            model_calls_used = EXCLUDED.model_calls_used,
            updated_at = NOW(),
            completed_at = EXCLUDED.completed_at
        `,
      ]);
    } catch {
      // Migration 005 optional on fresh in-memory mode; app_entities still persists via db.saveAutonomousRun
    }
  }

  private async executeRunInternal(
    runId: string,
    workspaceId: string,
    offlineTestMode: boolean
  ): Promise<AutonomousRunRecord> {
    const initialRun = db.getAutonomousRun(runId, workspaceId);
    if (!initialRun) throw new Error('Autonomous run not found.');

    const leaseGranted = await this.tryAcquireRunLease(initialRun);
    if (!leaseGranted) {
      return db.getAutonomousRun(runId, workspaceId) || initialRun;
    }

    const startedMs = Date.now();
    const run: AutonomousRunRecord = {
      ...initialRun,
      status: 'RUNNING',
      updatedAt: new Date().toISOString(),
    };
    db.saveAutonomousRun(run);

    const memory = intelligenceMemoryService.lookupReusableMemory(
      workspaceId,
      run.objective,
      run.mode === 'DEEP' ? 6 : 24
    );

    const runController = new AbortController();
    this.activeRunControllers.set(runId, runController);

    const state: ExecutionStateContext = {
      run,
      offlineTestMode,
      signal: runController.signal,
      inflightDedup: new Map(),
      competitorsData: initialRun.report?.pillarDiscover.competitorsAnalyzed ? [...initialRun.report.pillarDiscover.competitorsAnalyzed] : [],
      customerClusters: initialRun.report?.pillarDiscover.customerPainClusters
        ? initialRun.report.pillarDiscover.customerPainClusters.map((c) => ({ ...c, recommendedAction: '' }))
        : [],
      macroHighlights: initialRun.report?.pillarUnderstand.macroHighlights ? [...initialRun.report.pillarUnderstand.macroHighlights] : [],
      techSignals: initialRun.report?.pillarDiscover.technologySignals ? [...initialRun.report.pillarDiscover.technologySignals] : [],
      discoveredOpportunities: initialRun.report?.pillarDiscover.opportunities ? [...initialRun.report.pillarDiscover.opportunities] : [],
      verification: initialRun.report?.pillarDecide.verification || {
        totalClaimsEvaluated: 0,
        verifiedCount: 0,
        duplicateCount: 0,
        unsupportedClaims: [],
        contradictoryPairs: [],
        outdatedWarnings: [],
        missingInformation: [],
        overallTrustScore: 80,
      },
      alternatives: initialRun.report?.pillarDecide.alternatives ? [...initialRun.report.pillarDecide.alternatives] : [],
      createdTaskIds: initialRun.report?.pillarExecute.createdTaskIds ? [...initialRun.report.pillarExecute.createdTaskIds] : [],
      registeredMonitorIds: initialRun.report?.pillarExecute.registeredMonitorIds ? [...initialRun.report.pillarExecute.registeredMonitorIds] : [],
      decisionLessons: memory.decisionLessons,
    };

    const budget = run.plan.budget;

    // Seed prior evidence from memory matches when resuming or bootstrapping
    for (const m of memory.summary.reusableMatches) {
      if (!run.reusedMemoryKeys.includes(m.id)) {
        run.reusedMemoryKeys.push(m.id);
      }
    }

    // Dependency-driven bounded parallel execution waves
    while (true) {
      const liveCheck = db.getAutonomousRun(runId, workspaceId);
      if (liveCheck?.cancelled || run.cancelled) {
        run.cancelled = true;
        run.status = 'CANCELLED';
        for (const s of run.plan.steps) {
          if (s.status === 'PENDING' || s.status === 'RUNNING') s.status = 'CANCELLED';
        }
        run.updatedAt = new Date().toISOString();
        db.saveAutonomousRun(run);
        await this.syncRunToPostgresTable(run);
        return run;
      }

      if (Date.now() - startedMs > budget.maxTotalRunMs) {
        run.limitations.push(`Total run budget (${budget.maxTotalRunMs}ms) reached cleanly; preserving partial results.`);
        for (const s of run.plan.steps) {
          if (s.status === 'PENDING') {
            s.status = 'SKIPPED';
            s.summary = 'Skipped due to bounded run duration ceiling.';
          }
        }
        break;
      }

      const completedOrSettled = new Set(
        run.plan.steps.filter((s) => ['COMPLETED', 'SKIPPED', 'FAILED'].includes(s.status)).map((s) => s.stepId)
      );

      const readyBatch = run.plan.steps
        .filter(
          (s) => s.status === 'PENDING' && s.dependsOn.every((dep) => completedOrSettled.has(dep))
        )
        .slice(0, budget.maxConcurrency);

      if (readyBatch.length === 0) break;

      await Promise.all(
        readyBatch.map(async (step) => {
          await this.executeSingleStep(step, state, memory);
        })
      );

      // Update progressive percentage & checkpoint after each wave
      const doneCount = run.plan.steps.filter((s) => s.status !== 'PENDING' && s.status !== 'RUNNING').length;
      run.progressPercent = Math.min(98, Math.round((doneCount / run.plan.steps.length) * 95) + 5);
      run.updatedAt = new Date().toISOString();
      db.saveAutonomousRun(run);
    }

    const failedSteps = run.plan.steps.filter((s) => s.status === 'FAILED');
    if (run.cancelled) {
      run.status = 'CANCELLED';
    } else if (failedSteps.length > 0 && failedSteps.length === run.plan.steps.length) {
      run.status = 'FAILED';
    } else if (failedSteps.length > 0) {
      run.status = 'PARTIAL';
    } else {
      run.status = 'COMPLETED';
    }

    run.progressPercent = run.status === 'COMPLETED' ? 100 : run.progressPercent;
    run.completedAt = new Date().toISOString();
    run.updatedAt = run.completedAt;
    this.activeRunControllers.delete(runId);
    db.saveAutonomousRun(run);
    await this.syncRunToPostgresTable(run);

    logger.info(
      `[PHASE3] Autonomous run ${run.id} (${run.mode}) finished status=${run.status}, extCalls=${run.externalRequestsUsed}/${budget.maxExternalRequests}, modelCalls=${run.modelCallsUsed}/${budget.maxModelCalls}, evidence=${run.evidence.length}, cost=$0`
    );
    return run;
  }

  private canSpendExternal(state: ExecutionStateContext, count = 1): boolean {
    if (state.run.cancelled) return false;
    return state.run.externalRequestsUsed + count <= state.run.plan.budget.maxExternalRequests;
  }

  private addEvidence(state: ExecutionStateContext, item: Omit<AutonomousEvidenceItem, 'id'>): string {
    const id = makeEvidenceId(item.agentId, item.providerId, item.claim);
    if (!state.run.evidence.some((e) => e.id === id)) {
      state.run.evidence.push({ ...item, id });
    }
    return id;
  }

  private async runGatewayDeduped(
    state: ExecutionStateContext,
    providerId: string,
    capability: string,
    params: Record<string, any>,
    stepSignal?: AbortSignal
  ) {
    const sig = stepSignal || state.signal;
    const key = `${providerId}:${capability}:${JSON.stringify(params)}`;
    const existing = state.inflightDedup.get(key);
    if (existing) return existing;

    if (sig.aborted || state.run.cancelled) {
      return { ok: false, providerId, cached: false, stale: false, latencyMs: 0, observations: [], errorCode: 'ABORTED', error: 'ABORTED' };
    }
    if (!this.canSpendExternal(state, 1)) {
      return { ok: false, providerId, cached: false, stale: false, latencyMs: 0, observations: [], error: 'BUDGET_CAP_REACHED' };
    }
    state.run.externalRequestsUsed += 1;

    const p = universalProviderGateway.execute(providerId, {
      workspaceId: state.run.workspaceId,
      capability,
      params,
      signal: sig,
    });
    state.inflightDedup.set(key, p);
    try {
      return await p;
    } finally {
      state.inflightDedup.delete(key);
    }
  }

  private async executeSingleStep(
    step: AutonomousPlanStep,
    state: ExecutionStateContext,
    memory: ReturnType<typeof intelligenceMemoryService.lookupReusableMemory>
  ): Promise<void> {
    if (state.run.cancelled || state.signal.aborted) {
      step.status = 'CANCELLED';
      return;
    }
    step.status = 'RUNNING';
    const stepController = new AbortController();
    const onRunAbort = () => stepController.abort('RUN_ABORTED');
    state.signal.addEventListener('abort', onRunAbort, { once: true });

    let stepTimer: ReturnType<typeof setTimeout> | undefined;
    const t0 = Date.now();
    try {
      await Promise.race([
        this.dispatchAgent(step, state, memory, stepController.signal),
        new Promise<never>((_, reject) => {
          stepTimer = setTimeout(() => {
            stepController.abort('STEP_TIMEOUT');
            reject(new Error(`${step.agentLabel} timed out after ${state.run.plan.budget.maxAgentTimeoutMs}ms`));
          }, state.run.plan.budget.maxAgentTimeoutMs);
        }),
      ]);
      if (state.run.cancelled || state.signal.aborted) {
        step.status = 'CANCELLED';
      } else if (step.status === 'RUNNING') {
        step.status = 'COMPLETED';
      }
    } catch (err: any) {
      if (state.run.cancelled || state.signal.aborted) {
        step.status = 'CANCELLED';
      } else {
        step.status = 'FAILED';
        step.error = err?.message || 'Agent step failed';
        state.run.limitations.push(`${step.agentLabel}: ${step.error}`);
      }
    } finally {
      if (stepTimer) clearTimeout(stepTimer);
      state.signal.removeEventListener('abort', onRunAbort);
      step.durationMs = Date.now() - t0;
    }
  }

  private async dispatchAgent(
    step: AutonomousPlanStep,
    state: ExecutionStateContext,
    memory: ReturnType<typeof intelligenceMemoryService.lookupReusableMemory>,
    stepSignal?: AbortSignal
  ): Promise<void> {
    const { run } = state;
    const plan = run.plan;

    switch (step.agentId) {
      case 'market_intelligence': {
        if (memory.reusableMarketReports.length > 0 && run.mode !== 'DEEP') {
          const rep = memory.reusableMarketReports[0];
          step.reusedFromMemory = true;
          state.macroHighlights.push(
            `Reused Market Model "${rep.marketName}": TAM $${rep.tamUsd.toLocaleString()}, SAM $${rep.samUsd.toLocaleString()}, SOM $${rep.somUsd.toLocaleString()} (${rep.cagrPct}% CAGR)`
          );
          for (const bm of rep.macroBenchmarks.slice(0, 3)) {
            state.macroHighlights.push(`${bm.indicatorTitle}: ${bm.value}${bm.units === '%' ? '%' : ''} (${bm.period})`);
            this.addEvidence(state, {
              agentId: step.agentId,
              providerId: bm.providerId,
              title: bm.indicatorTitle,
              claim: `${bm.indicatorTitle} (${bm.regionCode}) = ${bm.value}${bm.units === '%' ? '%' : ''}`,
              sourceUrl: bm.sourceUrl,
              licenseTag: bm.licenseTag,
              attributionText: bm.attributionText,
              confidence: 'HIGH',
              reusedFromMemory: true,
              observedAt: rep.updatedAt,
              aiUsagePolicy: bm.aiUsagePolicy,
            });
          }
          step.summary = `Reused cached market sizing (${rep.marketName}) with 0 external calls.`;
          return;
        }

        const includeLive = !state.offlineTestMode && this.canSpendExternal(state, 1);
        if (includeLive) {
          step.externalCallsMade += 2;
          run.externalRequestsUsed += 2;
        }
        const mktReport = await marketSizingService.calculateAndPersist({
          workspaceId: run.workspaceId,
          marketName: `${plan.industry} (${plan.geographyCodes.join(', ')})`,
          regionCodes: plan.geographyCodes,
          currency: plan.geographyCodes.includes('IND') ? 'INR' : 'USD',
          totalAccounts: 25000,
          annualAcvNative: plan.geographyCodes.includes('IND') ? 120000 : 2400,
          addressablePct: 35,
          targetSharePct: 4,
          horizonYears: 3,
          includeLiveMacro: includeLive,
        });
        state.macroHighlights.push(
          `Bottom-Up Baseline (${mktReport.marketName}): TAM $${mktReport.tamUsd.toLocaleString()}, SAM $${mktReport.samUsd.toLocaleString()}, SOM $${mktReport.somUsd.toLocaleString()}`
        );
        for (const bm of mktReport.macroBenchmarks) {
          state.macroHighlights.push(`${bm.indicatorTitle}: ${bm.value}${bm.units === '%' ? '%' : ''} (${bm.period})`);
          this.addEvidence(state, {
            agentId: step.agentId,
            providerId: bm.providerId,
            title: bm.indicatorTitle,
            claim: `${bm.indicatorTitle} (${bm.regionCode}) = ${bm.value}${bm.units === '%' ? '%' : ''}`,
            sourceUrl: bm.sourceUrl,
            licenseTag: bm.licenseTag,
            attributionText: bm.attributionText,
            confidence: 'HIGH',
            reusedFromMemory: false,
            observedAt: mktReport.updatedAt,
            aiUsagePolicy: bm.aiUsagePolicy,
          });
        }
        step.summary = `Computed TAM/SAM/SOM & ${mktReport.macroBenchmarks.length} macro indicator(s) (0 LLM tokens).`;
        return;
      }

      case 'competitor_intelligence': {
        if (memory.reusableCompetitors.length > 0 && plan.competitorUrls.length === 0) {
          step.reusedFromMemory = true;
          for (const c of memory.reusableCompetitors.slice(0, 3)) {
            state.competitorsData.push({
              name: c.competitorName,
              domain: c.domain,
              pricingModel: c.pricingModel,
              startingMonthlyUsd: c.startingMonthlyUsd,
              url: c.canonicalUrl,
            });
            this.addEvidence(state, {
              agentId: step.agentId,
              providerId: 'competitor_memory',
              title: `${c.competitorName} Dossier`,
              claim: `${c.competitorName} (${c.domain}) pricing=${c.pricingModel}, features=${c.features.slice(0, 4).join(', ') || 'undisclosed'}`,
              sourceUrl: c.canonicalUrl,
              licenseTag: 'Workspace Private Memory',
              attributionText: 'Workspace Verified Competitor Dossier',
              confidence: 'HIGH',
              reusedFromMemory: true,
              observedAt: c.updatedAt,
              aiUsagePolicy: 'ALLOWED_SYNTHESIS',
            });
          }
          step.summary = `Reused ${state.competitorsData.length} competitor dossier(s) from workspace memory.`;
          return;
        }

        if (!state.offlineTestMode && plan.competitorUrls.length > 0 && this.canSpendExternal(state, 1)) {
          for (const rawUrl of plan.competitorUrls.slice(0, run.mode === 'DEEP' ? 2 : 1)) {
            if (!this.canSpendExternal(state, 1)) break;
            step.externalCallsMade += 1;
            run.externalRequestsUsed += 1;
            try {
              const compName = new URL(rawUrl).hostname.replace(/^www\./, '').split('.')[0] || 'Competitor';
              const dossier = await competitorIntelligenceService.analyzeCompetitor({
                workspaceId: run.workspaceId,
                competitorName: compName.charAt(0).toUpperCase() + compName.slice(1),
                domainOrUrl: rawUrl,
                includeWayback: run.mode !== 'QUICK',
              });
              state.competitorsData.push({
                name: dossier.competitorName,
                domain: dossier.domain,
                pricingModel: dossier.pricingModel,
                startingMonthlyUsd: dossier.startingMonthlyUsd,
                url: dossier.canonicalUrl,
              });
              this.addEvidence(state, {
                agentId: step.agentId,
                providerId: 'competitor_extractor',
                title: `${dossier.competitorName} Live Analysis`,
                claim: `${dossier.competitorName} (${dossier.domain}): pricingModel=${dossier.pricingModel}, tiers=${dossier.pricingTiers.length}, features=${dossier.features.length}`,
                sourceUrl: dossier.canonicalUrl,
                licenseTag: 'Public Website Crawl (robots-compliant)',
                attributionText: `Official site ${dossier.domain}`,
                confidence: dossier.pricingAvailable ? 'HIGH' : 'MEDIUM',
                reusedFromMemory: false,
                observedAt: dossier.updatedAt,
                aiUsagePolicy: 'ALLOWED_SYNTHESIS',
              });
            } catch (err: any) {
              run.limitations.push(`Competitor ${rawUrl}: ${err?.message || 'skipped'}`);
            }
          }
        } else if (!state.offlineTestMode && this.canSpendExternal(state, 1)) {
          // Query GLEIF LEI corporate identity for primary topic keyword
          const leiRes = await this.runGatewayDeduped(state, 'gleif_lei_api', 'lei_search', {
            companyName: plan.companyOrTopic.split(' ')[0] || 'Stripe',
          }, stepSignal);
          if (leiRes.ok) {
            step.externalCallsMade += 1;
            for (const obs of leiRes.observations.slice(0, 2)) {
              state.competitorsData.push({
                name: obs.sourceTitle,
                domain: 'gleif.org',
                pricingModel: 'UNAVAILABLE',
              });
              this.addEvidence(state, {
                agentId: step.agentId,
                providerId: 'gleif_lei_api',
                title: obs.sourceTitle,
                claim: obs.claim,
                sourceUrl: obs.sourceUrl,
                licenseTag: 'CC0 1.0 Open Data',
                attributionText: obs.attribution,
                confidence: 'HIGH',
                reusedFromMemory: false,
                observedAt: obs.retrievalTimestamp,
                aiUsagePolicy: 'ALLOWED_SYNTHESIS',
              });
            }
          }
        }
        step.summary = `Evaluated ${state.competitorsData.length} competitor entity profile(s).`;
        return;
      }

      case 'customer_intelligence': {
        if (memory.reusableCustomerDossiers.length > 0 && run.mode !== 'DEEP') {
          const cust = memory.reusableCustomerDossiers[0];
          step.reusedFromMemory = true;
          for (const cl of cust.clusters) {
            state.customerClusters.push({
              theme: cl.theme,
              severity: cl.severity,
              mentionCount: cl.mentionCount,
              recommendedAction: cl.recommendedAction,
            });
            this.addEvidence(state, {
              agentId: step.agentId,
              providerId: cl.providers[0] || 'customer_memory',
              title: cl.theme,
              claim: `${cl.theme} (${cl.mentionCount} anonymized signals): ${cl.representativeClaims[0]?.text || cl.recommendedAction}`,
              sourceUrl: cl.representativeClaims[0]?.sourceUrl || 'https://researchflow.ai/memory',
              licenseTag: 'Workspace Private Memory',
              attributionText: cl.biasNotice,
              confidence: 'MEDIUM',
              reusedFromMemory: true,
              observedAt: cust.updatedAt,
              aiUsagePolicy: 'ALLOWED_SYNTHESIS',
            });
          }
          step.summary = `Reused ${cust.clusters.length} VoC pain cluster(s) from memory.`;
          return;
        }

        if (state.offlineTestMode) {
          step.summary = 'Skipped live community scan in deterministic offline mode.';
          return;
        }

        if (this.canSpendExternal(state, 1)) {
          const spentBefore = run.externalRequestsUsed;
          step.externalCallsMade += 2;
          run.externalRequestsUsed = Math.min(run.plan.budget.maxExternalRequests, run.externalRequestsUsed + 2);
          try {
            const custDossier = await customerIntelligenceService.analyzeTopic({
              workspaceId: run.workspaceId,
              topic: plan.companyOrTopic.split(/\s+/).slice(0, 4).join(' '),
            });
            for (const lim of custDossier.limitations) {
              run.limitations.push(lim);
            }
            for (const cl of custDossier.clusters) {
              state.customerClusters.push({
                theme: cl.theme,
                severity: cl.severity,
                mentionCount: cl.mentionCount,
                recommendedAction: cl.recommendedAction,
              });
              this.addEvidence(state, {
                agentId: step.agentId,
                providerId: cl.providers[0] || 'stackexchange_api',
                title: cl.theme,
                claim: `${cl.theme} (${cl.mentionCount} signals): ${cl.representativeClaims[0]?.text || cl.recommendedAction}`,
                sourceUrl: cl.representativeClaims[0]?.sourceUrl || 'https://stackoverflow.com',
                licenseTag: 'CC BY-SA 4.0 / Public Community Feed',
                attributionText: cl.biasNotice,
                confidence: 'MEDIUM',
                reusedFromMemory: false,
                observedAt: custDossier.updatedAt,
                aiUsagePolicy: 'ALLOWED_SYNTHESIS',
              });
            }
            step.summary = `Clustered ${custDossier.signals.length} anonymized buyer signals into ${custDossier.clusters.length} theme(s).`;
          } catch (custErr) {
            // Refund reserved request count on immediate failure so a manual resume/retry can execute
            run.externalRequestsUsed = spentBefore;
            step.externalCallsMade = Math.max(0, step.externalCallsMade - 2);
            throw custErr;
          }
        } else {
          step.status = 'SKIPPED';
          step.summary = 'Skipped external VoC query due to mode external request cap.';
        }
        return;
      }

      case 'technology_intelligence': {
        if (state.offlineTestMode) {
          step.summary = 'Skipped live GitHub/npm/Crossref telemetry in offline mode.';
          return;
        }
        const queryTerm = plan.industry.split(/[\s,&]+/).slice(0, 2).join(' ') || 'analytics';
        const queries = [
          { providerId: 'github_rest_api', cap: 'repo_search', params: { query: queryTerm, perPage: 3 } },
          { providerId: 'npm_registry_api', cap: 'search_packages', params: { query: queryTerm, size: 3 } },
          ...(run.mode === 'DEEP'
            ? [{ providerId: 'crossref_api', cap: 'search_works', params: { query: queryTerm, rows: 3 } }]
            : []),
        ];

        for (const q of queries) {
          if (!this.canSpendExternal(state, 1)) break;
          const res = await this.runGatewayDeduped(state, q.providerId, q.cap, q.params, stepSignal);
          if (res.ok) {
            step.externalCallsMade += 1;
            for (const obs of res.observations.slice(0, 2)) {
              state.techSignals.push({
                source: q.providerId,
                title: obs.sourceTitle,
                metricDisplay: obs.numericalValue !== undefined ? `${obs.numericalValue} ${obs.originalUnits || ''}`.trim() : undefined,
                sourceUrl: obs.sourceUrl,
              });
              this.addEvidence(state, {
                agentId: step.agentId,
                providerId: q.providerId,
                title: obs.sourceTitle,
                claim: obs.claim,
                sourceUrl: obs.sourceUrl,
                licenseTag: obs.licenseRestrictions || 'Open Public Telemetry',
                attributionText: obs.attribution,
                confidence: obs.confidence,
                reusedFromMemory: res.cached,
                observedAt: obs.retrievalTimestamp,
                aiUsagePolicy: 'ALLOWED_SYNTHESIS',
              });
            }
          }
        }
        step.summary = `Collected ${state.techSignals.length} ecosystem/technical adoption signal(s).`;
        return;
      }

      case 'opportunity_discovery': {
        const structured = opportunityDiscoveryEngine.discoverStructuredOpportunities(run.workspaceId);
        const weightedScores = opportunityDiscoveryEngine.scoreOpportunitiesWeighted(run.workspaceId);
        const scoreById = new Map(weightedScores.map((w) => [w.opportunityId, w]));
        for (const s of structured.slice(0, 3)) {
          const w = scoreById.get(s.id);
          state.discoveredOpportunities.push({
            title: s.title,
            rationale: `${s.analyticalInferences[0] || s.observedFacts[0] || 'Evidence-backed positioning wedge.'}${w ? ` (Weighted Score ${w.compositeScore}/100, completeness ${Math.round(w.completenessRatio * 100)}%)` : ''}`,
            priority: w && w.compositeScore >= 70 ? 'HIGH' : s.problemSeverity === 'ACUTE_CRITICAL' ? 'HIGH' : 'MEDIUM',
            evidenceIds: state.run.evidence.slice(0, 2).map((e) => e.id),
          });
        }
        for (const cl of state.customerClusters.slice(0, 2)) {
          state.discoveredOpportunities.push({
            title: `Solve buyer friction: ${cl.theme}`,
            rationale: `${cl.mentionCount} anonymized practitioner signals identify this underserved pain theme.`,
            priority: cl.severity,
            evidenceIds: state.run.evidence.filter((e) => e.agentId === 'customer_intelligence').slice(0, 2).map((e) => e.id),
          });
        }
        if (state.discoveredOpportunities.length === 0) {
          state.discoveredOpportunities.push({
            title: `Transparent positioning & onboarding wedge in ${plan.industry}`,
            rationale: 'Synthesized from baseline market sizing and verified workspace intelligence.',
            priority: 'MEDIUM',
            evidenceIds: state.run.evidence.slice(0, 2).map((e) => e.id),
          });
        }
        step.summary = `Identified ${state.discoveredOpportunities.length} evidence-backed strategic opportunity wedge(s).`;
        return;
      }

      case 'evidence_verification': {
        const seenClaims = new Set<string>();
        let dupCount = 0;
        let verifiedCount = 0;
        const unsupported: AutonomousVerificationFinding['unsupportedClaims'] = [];
        const outdated: string[] = [];
        const contradictions: AutonomousVerificationFinding['contradictoryPairs'] = [];

        const cutoffTwoYears = Date.now() - 730 * 24 * 3600 * 1000;
        for (const ev of run.evidence) {
          const norm = ev.claim.toLowerCase().replace(/[^a-z0-9 ]+/g, '').trim();
          if (seenClaims.has(norm)) {
            dupCount++;
            continue;
          }
          seenClaims.add(norm);
          if (!ev.sourceUrl || !ev.sourceUrl.startsWith('http')) {
            unsupported.push({ claim: ev.claim, reason: 'Missing verifiable external HTTP(S) citation URL.' });
          } else {
            verifiedCount++;
          }
          if (ev.observedAt && new Date(ev.observedAt).getTime() < cutoffTwoYears) {
            outdated.push(`${ev.title} observed >24 months ago (${ev.observedAt.slice(0, 10)}).`);
          }
        }

        // Flag contradictions across pricing or growth signals when differing numbers appear on identical entities
        if (state.competitorsData.length >= 2) {
          const priced = state.competitorsData.filter((c) => typeof c.startingMonthlyUsd === 'number');
          if (priced.length >= 2) {
            const minP = Math.min(...priced.map((p) => p.startingMonthlyUsd!));
            const maxP = Math.max(...priced.map((p) => p.startingMonthlyUsd!));
            if (maxP >= minP * 2 && minP > 0) {
              contradictions.push({
                topic: 'Entry Pricing Spread',
                claimA: `${priced.find((p) => p.startingMonthlyUsd === minP)?.name} enters at $${minP}/mo`,
                claimB: `${priced.find((p) => p.startingMonthlyUsd === maxP)?.name} enters at $${maxP}/mo`,
                severity: 'MEDIUM',
              });
            }
          }
        }

        const missingInformation: string[] = [];
        if (state.competitorsData.length === 0) missingInformation.push('No live competitor URLs provided or reachable.');
        if (state.customerClusters.length === 0) missingInformation.push('No live customer pain clusters extracted.');

        const trustScore = Math.max(
          25,
          Math.min(
            98,
            55 + verifiedCount * 5 - unsupported.length * 10 - outdated.length * 5 - missingInformation.length * 8
          )
        );

        state.verification = {
          totalClaimsEvaluated: run.evidence.length,
          verifiedCount,
          duplicateCount: dupCount,
          unsupportedClaims: unsupported,
          contradictoryPairs: contradictions,
          outdatedWarnings: outdated,
          missingInformation,
          overallTrustScore: trustScore,
        };
        step.summary = `Verified ${verifiedCount}/${run.evidence.length} citations (${dupCount} dups, trust=${trustScore}%).`;
        return;
      }

      case 'strategic_decision': {
        const oppTop = state.discoveredOpportunities[0];
        const evIds = run.evidence.slice(0, 4).map((e) => e.id);
        state.alternatives = [
          {
            id: `alt_${crypto.randomBytes(3).toString('hex')}`,
            title: oppTop?.title || `Execute Evidence-Backed Wedge for ${plan.companyOrTopic}`,
            recommendedPriority: 'HIGH',
            rationale: `${oppTop?.rationale || 'Directly addresses corroborated buyer demand.'}${state.decisionLessons[0] ? ` Decision memory insight: ${state.decisionLessons[0]}` : ''}`,
            tradeOffs: ['Requires focused engineering/marketing sprint capacity for 2 weeks', 'Deprioritizes broad generic outreach'],
            assumptions: [`Verified target segment (${plan.targetAudience}) converts faster with transparent comparison proof.`],
            supportingEvidenceIds: oppTop?.evidenceIds.length ? oppTop.evidenceIds : evIds,
            nextStepAction: `Publish comparison asset & execute top sprint task for ${plan.companyOrTopic}.`,
            category: plan.intent === 'COMPETITOR_BENCHMARK' ? 'Pricing' : 'Positioning',
          },
          {
            id: `alt_${crypto.randomBytes(3).toString('hex')}`,
            title: `Expand Macro & Ecosystem Presence (${plan.geographyCodes.join(', ')})`,
            recommendedPriority: 'MEDIUM',
            rationale: `Pairs bottom-up sizing (${state.macroHighlights[0] || plan.industry}) with technical ecosystem adoption channels.`,
            tradeOffs: ['Longer payback cycle than direct switcher capture', 'Needs localized currency & compliance messaging'],
            assumptions: ['Official IMF/World Bank macro growth indicators hold over the 12-month planning horizon.'],
            supportingEvidenceIds: evIds,
            nextStepAction: 'Validate 10 qualified discovery interviews across target region before full budget rollout.',
            category: 'Product',
          },
        ];
        step.summary = `Ranked ${state.alternatives.length} evidence-linked strategic option(s) with trade-offs.`;
        return;
      }

      case 'intelligence_synthesis': {
        // Ensure verification & alternatives exist even when resuming from a partial wave checkpoint
        if (state.verification.totalClaimsEvaluated === 0 && run.evidence.length > 0) {
          state.verification.totalClaimsEvaluated = run.evidence.length;
          state.verification.verifiedCount = run.evidence.filter((e) => e.sourceUrl?.startsWith('http')).length;
          state.verification.overallTrustScore = Math.max(40, Math.min(95, 55 + state.verification.verifiedCount * 5));
        }
        if (state.alternatives.length === 0) {
          const evIds = run.evidence.slice(0, 4).map((e) => e.id);
          state.alternatives = [
            {
              id: `alt_${crypto.randomBytes(3).toString('hex')}`,
              title: state.discoveredOpportunities[0]?.title || `Execute Evidence-Backed Wedge for ${plan.companyOrTopic}`,
              recommendedPriority: 'HIGH',
              rationale: state.discoveredOpportunities[0]?.rationale || 'Grounded in verified cross-provider intelligence.',
              tradeOffs: ['Requires focused sprint allocation'],
              assumptions: [`Target audience (${plan.targetAudience}) responds to proof-backed differentiation.`],
              supportingEvidenceIds: evIds,
              nextStepAction: `Publish comparison asset & execute top sprint task for ${plan.companyOrTopic}.`,
              category: plan.intent === 'COMPETITOR_BENCHMARK' ? 'Pricing' : 'Positioning',
            },
          ];
        }

        let executiveSummary = `Autonomous ${run.mode} investigation of "${run.objective}" analyzed ${run.evidence.length} cited observation(s) across ${plan.geographyCodes.join(', ')} at $0.00 external spend (Verification Trust: ${state.verification.overallTrustScore}%). Top strategic focus: ${state.alternatives[0]?.title || 'Evidence-backed market execution'}.`;

        // Approved free-only AI synthesis bounded strictly to <= 4.5s so slow/unavailable free models degrade cleanly
        if (
          !state.offlineTestMode &&
          run.plan.budget.maxModelCalls > 0 &&
          run.modelCallsUsed < run.plan.budget.maxModelCalls
        ) {
          const allowedClaims = run.evidence
            .filter((e) => e.aiUsagePolicy === 'ALLOWED_SYNTHESIS')
            .slice(0, 8)
            .map((e) => `[${e.providerId}] ${e.claim}`)
            .join('\n');
          if (allowedClaims) {
            try {
              const aiRes = await withTimeout(
                aiOrchestrator.orchestrateStructured<{ summary: string }>(
                  {
                    taskType: 'INTELLIGENCE_SYNTHESIS',
                    workspaceId: run.workspaceId,
                    prompt: `Summarize these verified facts objectively in 2 concise sentences without inventing numbers:\nObjective: ${run.objective}\nFacts:\n${allowedClaims}`,
                    systemInstruction: 'Return strict JSON: { "summary": "..." } using ONLY provided facts.',
                  },
                  () => ({ summary: executiveSummary })
                ),
                4_500,
                'Optional Free AI Synthesis'
              );
              run.modelCallsUsed += 1;
              step.modelCallsMade += 1;
              if (aiRes?.data?.summary && typeof aiRes.data.summary === 'string') {
                executiveSummary = aiRes.data.summary.slice(0, 600);
              }
            } catch {
              // Deterministic summary already populated cleanly within bounded time
            }
          }
        }

        const uniqueAttrs = Array.from(
          new Map(
            run.evidence.map((e) => [
              e.providerId,
              { providerId: e.providerId, licenseTag: e.licenseTag, attributionText: e.attributionText },
            ])
          ).values()
        );

        run.report = {
          executiveSummary,
          pillarUnderstand: {
            companyOrTopic: plan.companyOrTopic,
            industry: plan.industry,
            geographyCodes: plan.geographyCodes,
            targetAudience: plan.targetAudience,
            macroHighlights: state.macroHighlights,
            decisionMemoryNotes: state.decisionLessons,
          },
          pillarDiscover: {
            competitorsAnalyzed: state.competitorsData,
            customerPainClusters: state.customerClusters,
            technologySignals: state.techSignals,
            opportunities: state.discoveredOpportunities,
          },
          pillarDecide: {
            verification: state.verification,
            alternatives: state.alternatives,
          },
          pillarExecute: {
            createdTaskIds: state.createdTaskIds,
            registeredMonitorIds: state.registeredMonitorIds,
            recommendedCampaignAngle: state.alternatives[0]?.title,
          },
          limitations: Array.from(new Set(run.limitations)),
          attributions: uniqueAttrs,
        };

        // Phase 4 Compounding Loop: persist compact run summary observation, refresh reliability ledger & predictive warnings
        try {
          evidenceIntelligenceEngine.refreshSourceQualityProfiles(run.workspaceId);
          temporalAnalyticsService.generatePredictiveEarlyWarnings(run.workspaceId);
          await dataGovernanceService.recordTemporalObservation({
            workspaceId: run.workspaceId,
            entityNodeId: run.id,
            entityType: 'MARKET',
            canonicalEntityId: `run:${plan.industry.toLowerCase().slice(0, 32)}`,
            observationType: 'autonomous_run_synthesis',
            normalizedValue: {
              objective: run.objective,
              mode: run.mode,
              evidenceCount: run.evidence.length,
              trustScore: state.verification.overallTrustScore,
              topOpportunity: state.discoveredOpportunities[0]?.title || null,
            },
            summaryText: executiveSummary,
            sourceProviderId: 'autonomous_orchestrator',
            observedAt: new Date().toISOString(),
            confidenceBasis: 'AI_SYNTHESIS',
            extractionMethod: 'PHASE4_COMPOUNDING_LOOP',
            epistemicLabel: 'ANALYTICAL_INFERENCE',
            licenseTag: 'Workspace Private Intelligence',
          });
        } catch {
          // Safe non-fatal Phase 4 ledger sync
        }
        step.summary = `Synthesized unified Understand → Discover → Decide → Execute report (modelCalls=${step.modelCallsMade}).`;
        return;
      }

      case 'execution_planning': {
        const existingRunTasks = db
          .listTasks(run.workspaceId)
          .filter((t) => t.researchJobId === run.id);
        if (existingRunTasks.length > 0) {
          state.createdTaskIds.push(...existingRunTasks.map((t) => t.id));
          step.summary = `Reused ${existingRunTasks.length} existing task(s) for idempotent checkpoint safety.`;
          return;
        }
        const topAlt = state.alternatives[0];
        if (topAlt) {
          const task: ExecutionTask = {
            id: `task_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
            workspaceId: run.workspaceId,
            researchJobId: run.id,
            title: topAlt.title.slice(0, 140),
            description: topAlt.rationale,
            recommendedAction: topAlt.nextStepAction,
            evidenceReference: run.evidence[0]?.sourceUrl || `Autonomous Run ${run.id}`,
            priority: topAlt.recommendedPriority,
            category: topAlt.category,
            status: 'TODO',
            createdAt: new Date().toISOString(),
          };
          db.saveTask(task);
          state.createdTaskIds.push(task.id);
          if (run.report) run.report.pillarExecute.createdTaskIds = [...state.createdTaskIds];
        }
        step.summary = `Created ${state.createdTaskIds.length} traceable execution task(s).`;
        return;
      }

      case 'monitoring': {
        if (plan.competitorUrls.length > 0) {
          const existingUrls = new Set(
            signalMonitoringService.listMonitoringTargets(run.workspaceId).map((t) => t.targetUrl)
          );
          for (const url of plan.competitorUrls.slice(0, 2)) {
            if (!existingUrls.has(url)) {
              try {
                const target = await signalMonitoringService.registerMonitoringTarget(run.workspaceId, {
                  targetType: 'PRICING_PAGE',
                  targetUrl: url,
                  cadenceMinutes: 720,
                });
                state.registeredMonitorIds.push(target.id);
              } catch {
                // Skip invalid or blocked URL cleanly
              }
            }
          }
          if (run.report) run.report.pillarExecute.registeredMonitorIds = [...state.registeredMonitorIds];
        }
        step.summary =
          state.registeredMonitorIds.length > 0
            ? `Registered ${state.registeredMonitorIds.length} bounded monitoring target(s).`
            : 'Completed monitoring check (on-demand sweep ready; 0 new targets added).';
        return;
      }
    }
  }
}

export const autonomousOrchestratorService = new AutonomousOrchestratorService();
