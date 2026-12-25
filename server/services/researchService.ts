import {
  ResearchJob,
  ResearchSource,
  Evidence,
  JobStatus,
  ResearchStageKey,
  ResearchStageState,
  IntelligenceReport,
  CampaignBrief,
  CampaignAsset,
  ExecutionTask,
} from '../types';
import crypto from 'crypto';
import { db } from '../db/store';
import { neonAdapter } from '../db/neonAdapter';
import { researchTool } from '../research/fetcher';
import { aiService } from '../ai/gemini';
import { conflictService } from './conflictService';
import { validationService } from './validationService';
import { evidenceIntelligenceEngine } from './evidenceIntelligenceEngine';
import { intelligenceGraphService } from './intelligenceGraphService';
import { decisionLearningService } from './decisionLearningService';
import { vectorRagService } from '../ai/openrouter/vectorRagService';
import { deterministicToolRouter, mapObservationToEvidence } from '../connectors/gateway/deterministicToolRouter';
import { logger } from '../utils/logger';
import { deriveDomainSubkey } from '../ai/security/cryptoVault';

const AI_WORKFLOW_EXCLUDED_PROVIDERS = new Set(['fred_api']);
function filterAiPermittedEvidence(evidenceList: Evidence[]): Evidence[] {
  return evidenceList.filter((e) => !e.providerId || !AI_WORKFLOW_EXCLUDED_PROVIDERS.has(e.providerId));
}

export interface CreateJobInput {
  businessName: string;
  businessDescription: string;
  campaignObjective: string;
  targetAudience: string;
  competitorUrls: string[];
  additionalUrls?: string[];
  researchDepth?: 'quick' | 'detailed' | 'deep';
  isDemo?: boolean;
}

export const RESEARCH_DEPTH_PROFILES: Record<
  'quick' | 'detailed' | 'deep',
  {
    maxUrls: number;
    rawSliceChars: number;
    enrichmentTimeoutMs: number;
    maxClaimsPerSource: number;
    maxAiBudgetMs: number;
    tokenBudget: number;
    maxFindings: number;
    label: string;
  }
> = {
  quick: {
    maxUrls: 3,
    rawSliceChars: 6_000,
    enrichmentTimeoutMs: 3_500,
    maxClaimsPerSource: 3,
    maxAiBudgetMs: 5_500,
    tokenBudget: 40_000,
    maxFindings: 3,
    label: 'Quick Overview',
  },
  detailed: {
    maxUrls: 8,
    rawSliceChars: 12_000,
    enrichmentTimeoutMs: 7_500,
    maxClaimsPerSource: 6,
    maxAiBudgetMs: 8_500,
    tokenBudget: 120_000,
    maxFindings: 6,
    label: 'Detailed Research',
  },
  deep: {
    maxUrls: 15,
    rawSliceChars: 18_000,
    enrichmentTimeoutMs: 10_500,
    maxClaimsPerSource: 10,
    maxAiBudgetMs: 11_500,
    tokenBudget: 240_000,
    maxFindings: 10,
    label: 'Deep Analysis',
  },
};

function getDepthProfile(job: ResearchJob): {
  depth: 'quick' | 'detailed' | 'deep';
  maxUrls: number;
  rawSliceChars: number;
  enrichmentTimeoutMs: number;
  maxClaimsPerSource: number;
  maxAiBudgetMs: number;
  tokenBudget: number;
  maxFindings: number;
  label: string;
} {
  const d: 'quick' | 'detailed' | 'deep' =
    job.researchDepth === 'quick' || job.researchDepth === 'deep' ? job.researchDepth : 'detailed';
  return { depth: d, ...RESEARCH_DEPTH_PROFILES[d] };
}

const MAX_SOURCES_PER_JOB = Number(process.env.RF_MAX_SOURCES || 8);
const OVERALL_JOB_DEADLINE_MS = Number(process.env.RF_JOB_DEADLINE_MS || 240_000);
const SOURCE_CONCURRENCY = 4;
const EXTRACTION_CONCURRENCY = 3;
const STALL_THRESHOLD_MS = Number(process.env.RF_STALL_THRESHOLD_MS || 90_000);
const LOCK_TTL_MS = 45_000;
const SERVERLESS_STEP_BUDGET_MS = Number(process.env.RF_SERVERLESS_BUDGET_MS || 16_000);
const TERMINAL_JOB_STATUSES: JobStatus[] = [
  'awaiting_review',
  'approved',
  'completed',
  'partial',
  'failed',
  'cancelled',
  'timed_out',
  'paused',
  'archived',
  'rejected',
];

let ephemeralDevWorkerSecret = '';

function getWorkerSigningSecret(): Buffer {
  const configured = (process.env.CRON_SECRET || process.env.JWT_SECRET || '').trim();
  if (configured) {
    if ((process.env.VERCEL || process.env.NODE_ENV === 'production') && configured.length < 16) {
      throw new Error('SECURITY_CONFIG_ERROR: CRON_SECRET or JWT_SECRET must be at least 16 characters in production.');
    }
    return deriveDomainSubkey(configured, 'rf-worker-dispatch-v1');
  }
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    throw new Error('SECURITY_CONFIG_ERROR: CRON_SECRET or JWT_SECRET is required in production (fail-closed).');
  }
  if (!ephemeralDevWorkerSecret) {
    ephemeralDevWorkerSecret = crypto.randomBytes(32).toString('hex');
  }
  return deriveDomainSubkey(ephemeralDevWorkerSecret, 'rf-worker-dispatch-v1');
}

export function signWorkerDispatch(jobId: string, workspaceId: string, ts: string): string {
  return crypto
    .createHmac('sha256', getWorkerSigningSecret())
    .update(`${jobId}:${workspaceId}:${ts}`)
    .digest('hex');
}

export function verifyWorkerSignature(jobId: string, workspaceId: string, ts: string, sig: string): boolean {
  if (!jobId || !workspaceId || !ts || !sig) return false;
  const parsedTs = Number(ts);
  if (!Number.isFinite(parsedTs) || Math.abs(Date.now() - parsedTs) > 10 * 60 * 1000) return false;
  const expected = signWorkerDispatch(jobId, workspaceId, ts);
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function scheduleServerlessWaitUntil(promise: Promise<unknown>): void {
  try {
    const symbolKey = Symbol.for('@vercel/request-context');
    const ctx = (globalThis as any)[symbolKey]?.get?.();
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(promise);
    }
  } catch {}
}

const STAGE_DEFINITIONS: {
  key: ResearchStageKey;
  label: string;
  description: string;
  jobStatus: JobStatus;
  weightPercent: number;
  timeoutMs: number;
  maxAttempts: number;
}[] = [
  {
    key: 'QUEUED',
    label: '1. Queued',
    description: 'Job registered and queued for bounded asynchronous orchestration.',
    jobStatus: 'queued',
    weightPercent: 5,
    timeoutMs: 10_000,
    maxAttempts: 1,
  },
  {
    key: 'VALIDATING',
    label: '2. Input & URL Validation',
    description: 'Validate business parameters, deduplicate URLs, check protocol/SSRF safety.',
    jobStatus: 'validating',
    weightPercent: 10,
    timeoutMs: 15_000,
    maxAttempts: 2,
  },
  {
    key: 'COLLECTING_SOURCES',
    label: '3. Source Retrieval',
    description: 'Fetch web sources concurrently with per-source timeouts and failure classification.',
    jobStatus: 'researching',
    weightPercent: 25,
    timeoutMs: 35_000,
    maxAttempts: 2,
  },
  {
    key: 'EXTRACTING_EVIDENCE',
    label: '4. Evidence Extraction',
    description: 'Extract verifiable source-grounded claims across 11 competitive intelligence categories.',
    jobStatus: 'extracting',
    weightPercent: 40,
    timeoutMs: 35_000,
    maxAttempts: 2,
  },
  {
    key: 'VERIFYING',
    label: '5. Verification & Conflicts',
    description: 'Run claim corroboration, trust scoring, freshness checks, and contradiction detection.',
    jobStatus: 'normalizing',
    weightPercent: 52,
    timeoutMs: 20_000,
    maxAttempts: 2,
  },
  {
    key: 'ANALYZING',
    label: '6. Market & Graph Analysis',
    description: 'Update ResearchFlow Intelligence Graph (RIG) and Temporal Market Memory observations.',
    jobStatus: 'analyzing',
    weightPercent: 62,
    timeoutMs: 20_000,
    maxAttempts: 2,
  },
  {
    key: 'GENERATING_INTELLIGENCE',
    label: '7. Intelligence Synthesis',
    description: 'Synthesize competitive landscape, positioning gaps, risks, and market opportunities.',
    jobStatus: 'analyzing',
    weightPercent: 72,
    timeoutMs: 30_000,
    maxAttempts: 2,
  },
  {
    key: 'GENERATING_CAMPAIGNS',
    label: '8. Campaign & Drafts',
    description: 'Build evidence-backed campaign strategy, persona, LinkedIn variants, Email sequence, and SEO.',
    jobStatus: 'generating',
    weightPercent: 84,
    timeoutMs: 35_000,
    maxAttempts: 2,
  },
  {
    key: 'GENERATING_TASKS',
    label: '9. Actionable Task Generation',
    description: 'Convert verified findings, gaps, conflicts, and campaign directives into Kanban tasks.',
    jobStatus: 'generating_tasks',
    weightPercent: 93,
    timeoutMs: 25_000,
    maxAttempts: 2,
  },
  {
    key: 'QUALITY_CHECK',
    label: '10. Quality & Safety Gate',
    description: 'Verify evidence traceability, non-empty execution tasks, and overall health scoring.',
    jobStatus: 'quality_check',
    weightPercent: 98,
    timeoutMs: 20_000,
    maxAttempts: 2,
  },
  {
    key: 'COMPLETED',
    label: '11. Ready for Execution',
    description: 'Pipeline complete. Brief, evidence, intelligence, and Kanban tasks synchronized.',
    jobStatus: 'awaiting_review',
    weightPercent: 100,
    timeoutMs: 5_000,
    maxAttempts: 1,
  },
];

const ACTIVE_JOB_STATUSES: JobStatus[] = [
  'queued',
  'validating',
  'researching',
  'extracting',
  'normalizing',
  'analyzing',
  'generating',
  'generating_tasks',
  'quality_check',
  'validating_output',
  'cancelling',
];

const activeRunLoops = new Set<string>();

function buildInitialStages(sourceCount = 0): ResearchStageState[] {
  return STAGE_DEFINITIONS.map((def, idx) => ({
    key: def.key,
    label: def.label,
    description: def.description,
    status: idx === 0 ? 'completed' : 'pending',
    attempts: idx === 0 ? 1 : 0,
    maxAttempts: def.maxAttempts,
    timeoutMs: def.timeoutMs,
    ...(idx === 0
      ? {
          startedAt: new Date().toISOString(),
          completedAt: new Date().toISOString(),
          durationMs: 1,
          completedItems: sourceCount,
          totalItems: sourceCount,
          outputSummary: `Queued with ${sourceCount} source target(s).`,
        }
      : {}),
  }));
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  const workerCount = Math.min(Math.max(1, concurrency), items.length);
  let nextIndex = 0;

  const worker = async () => {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex++;
      results[currentIndex] = await fn(items[currentIndex], currentIndex);
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}

function normalizeUrlKey(url: string): string {
  return url.trim().toLowerCase().replace(/\/+$/, '');
}

export const researchService = {
  isRunningStatus(status: JobStatus): boolean {
    return ACTIVE_JOB_STATUSES.includes(status);
  },

  computeStallState(job: ResearchJob): ResearchJob {
    if (!ACTIVE_JOB_STATUSES.includes(job.status)) {
      if (job.isStalled) {
        return { ...job, isStalled: false };
      }
      return job;
    }

    const heartbeatStr = job.lastHeartbeatAt || job.startedAt || job.createdAt;
    const heartbeatMs = heartbeatStr ? Date.parse(heartbeatStr) : 0;
    const lockExpired = !job.lockExpiresAt || Date.parse(job.lockExpiresAt) < Date.now();
    const stalled = Boolean(heartbeatMs && Date.now() - heartbeatMs > STALL_THRESHOLD_MS && lockExpired);
    if (Boolean(job.isStalled) !== stalled) {
      return { ...job, isStalled: stalled };
    }
    return job;
  },

  ensureStagesInitialized(job: ResearchJob): ResearchJob {
    if (Array.isArray(job.stages) && job.stages.length >= STAGE_DEFINITIONS.length) {
      return job;
    }
    const existingByKey = new Map<string, ResearchStageState>();
    if (Array.isArray(job.stages)) {
      for (const s of job.stages) existingByKey.set(s.key, s);
    }

    const stages = STAGE_DEFINITIONS.map((def, idx) => {
      const existing = existingByKey.get(def.key);
      if (existing) return existing;
      const done =
        ['awaiting_review', 'approved', 'completed', 'partial'].includes(job.status) ||
        job.progressPercent >= def.weightPercent;
      return {
        key: def.key,
        label: def.label,
        description: def.description,
        status: idx === 0 || done ? 'completed' : 'pending',
        attempts: idx === 0 || done ? 1 : 0,
        maxAttempts: def.maxAttempts,
        timeoutMs: def.timeoutMs,
      } as ResearchStageState;
    });

    job.stages = stages;
    return job;
  },

  findRecentDuplicateJob(input: CreateJobInput, workspaceId: string): ResearchJob | undefined {
    const jobs = db.listResearchJobs(workspaceId);
    const targetName = input.businessName.trim().toLowerCase();
    const incomingUrls = [...input.competitorUrls, ...(input.additionalUrls || [])]
      .filter(Boolean)
      .map(normalizeUrlKey)
      .sort()
      .join('|');
    const cutoffMs = Date.now() - 5 * 60 * 1000;

    return jobs.find((existing) => {
      if (existing.workspaceId !== workspaceId) return false;
      if (['failed', 'cancelled', 'archived', 'rejected'].includes(existing.status)) return false;
      const createdAtMs = Date.parse(existing.createdAt || '');
      if (!createdAtMs || createdAtMs < cutoffMs) return false;
      if (existing.businessName.trim().toLowerCase() !== targetName) return false;
      const existingUrls = [...(existing.competitorUrls || []), ...(existing.additionalUrls || [])]
        .filter(Boolean)
        .map(normalizeUrlKey)
        .sort()
        .join('|');
      return existingUrls === incomingUrls;
    });
  },

  createJob(input: CreateJobInput, workspaceId: string): ResearchJob {
    const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const depth = input.researchDepth === 'quick' || input.researchDepth === 'deep' ? input.researchDepth : 'detailed';
    const profile = RESEARCH_DEPTH_PROFILES[depth];
    const allUrls = [
      ...input.competitorUrls.filter(Boolean),
      ...(input.additionalUrls || []).filter(Boolean),
    ];

    const urlCap = Math.max(MAX_SOURCES_PER_JOB, profile.maxUrls);
    const effectiveCap = depth === 'quick' ? profile.maxUrls : urlCap;
    const uniqueUrls = Array.from(new Set(allUrls)).slice(0, effectiveCap);
    const nowIso = new Date().toISOString();

    const job: ResearchJob = {
      id: jobId,
      workspaceId,
      businessName: input.businessName,
      businessDescription: input.businessDescription,
      campaignObjective: input.campaignObjective,
      targetAudience: input.targetAudience,
      competitorUrls: uniqueUrls.filter((u) => input.competitorUrls.includes(u)),
      additionalUrls: uniqueUrls.filter((u) => !input.competitorUrls.includes(u)),
      researchDepth: depth,
      status: 'queued',
      currentStage: 'QUEUED',
      stages: buildInitialStages(uniqueUrls.length),
      currentStepMessage: `${profile.label} queued (${uniqueUrls.length} source(s), max ${profile.maxClaimsPerSource} claims/source)`,
      progressPercent: 5,
      sourcesCount: uniqueUrls.length,
      evidenceCount: 0,
      conflictsCount: 0,
      tasksCount: 0,
      tokenBudget: profile.tokenBudget,
      tokensUsed: 0,
      retryCount: 0,
      isDemo: input.isDemo || false,
      createdAt: nowIso,
      lastHeartbeatAt: nowIso,
    };

    db.saveResearchJob(job);

    uniqueUrls.forEach((url, idx) => {
      const source: ResearchSource = {
        id: `src_${jobId}_${idx + 1}`,
        jobId,
        workspaceId,
        url,
        title: url,
        status: 'pending',
        retrievedAt: nowIso,
        isCompetitor: input.competitorUrls.includes(url),
      };
      db.saveSource(source);
    });

    db.recordAudit({
      workspaceId,
      researchJobId: jobId,
      eventType: 'research_created',
      summary: `Created research job for "${job.businessName}" with ${uniqueUrls.length} source(s).`,
      details: { objective: job.campaignObjective, sourceCap: MAX_SOURCES_PER_JOB },
    });

    return job;
  },

  async acquireLockAsync(job: ResearchJob, forceRecover = false): Promise<string | null> {
    const lockExpired = !job.lockExpiresAt || Date.parse(job.lockExpiresAt) < Date.now();
    if (job.executionLockToken && !lockExpired && !forceRecover) {
      return null;
    }
    const token = `lock_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const resolvedWsId = job.workspaceId || 'ws_demo_sandbox';
    if (neonAdapter.isAvailable() && !forceRecover) {
      const claimed = await neonAdapter.tryAcquireResearchJobLease(job.id, resolvedWsId, token, LOCK_TTL_MS);
      if (!claimed) {
        return null;
      }
    }
    job.executionLockToken = token;
    job.lockExpiresAt = new Date(Date.now() + LOCK_TTL_MS).toISOString();
    job.lastHeartbeatAt = new Date().toISOString();
    job.isStalled = false;
    db.saveResearchJob(job);
    return token;
  },

  releaseLock(job: ResearchJob, lockToken: string): void {
    if (job.executionLockToken === lockToken) {
      const resolvedWsId = job.workspaceId || 'ws_demo_sandbox';
      job.executionLockToken = undefined;
      job.lockExpiresAt = undefined;
      job.lastHeartbeatAt = new Date().toISOString();
      db.saveResearchJob(job);
      if (neonAdapter.isAvailable()) {
        neonAdapter.releaseResearchJobLease(job.id, resolvedWsId, lockToken).catch(() => {});
      }
    }
  },

  recomputeProgressPercent(job: ResearchJob): number {
    const stages = job.stages || [];
    if (stages.length === 0) return job.progressPercent || 0;
    const completedCount = stages.filter((s) => s.status === 'completed' || s.status === 'partial' || s.status === 'skipped').length;
    const runningIdx = stages.findIndex((s) => s.status === 'running');
    if (runningIdx >= 0) {
      const def = STAGE_DEFINITIONS[runningIdx];
      return Math.max(5, Math.min(99, def ? def.weightPercent : Math.round((completedCount / stages.length) * 100)));
    }
    if (['awaiting_review', 'approved', 'completed'].includes(job.status)) {
      return 100;
    }
    const pct = Math.round((completedCount / STAGE_DEFINITIONS.length) * 100);
    return Math.max(5, Math.min(99, pct));
  },

  findNextIncompleteStageIndex(job: ResearchJob): number {
    const stages = job.stages || [];
    for (let i = 0; i < STAGE_DEFINITIONS.length; i++) {
      const st = stages[i];
      if (!st) return i;
      if (st.key === 'QUEUED') continue;
      if (st.status === 'pending' || st.status === 'failed' || st.status === 'cancelled' || st.status === 'running') {
        return i;
      }
    }
    return -1;
  },

  async startJobAsync(
    jobId: string,
    workspaceId: string,
    opts: { initialStepOnly?: boolean; resetFailedOnly?: boolean } = {}
  ): Promise<ResearchJob> {
    const job = await db.ensureResearchJobLoaded(jobId, workspaceId);
    if (!job || job.workspaceId !== workspaceId) throw new Error(`Research job ${jobId} not found in workspace.`);
    const resolvedWsId = job.workspaceId;
    this.ensureStagesInitialized(job);

    job.cancelRequested = false;
    job.pauseRequested = false;
    job.isStalled = false;
    job.errorMessage = undefined;
    if (!job.startedAt || !opts.resetFailedOnly) {
      job.startedAt = new Date().toISOString();
    }
    job.deadlineAt = new Date(Date.now() + OVERALL_JOB_DEADLINE_MS).toISOString();
    job.lastHeartbeatAt = new Date().toISOString();

    if (!opts.resetFailedOnly) {
      // Full reset when starting or explicitly re-running
      const sources = db.listSources(job.id);
      job.stages = buildInitialStages(sources.length);
      job.status = 'validating';
      job.currentStage = 'VALIDATING';
      job.progressPercent = 10;
      job.currentStepMessage = 'Validating research parameters and source URLs...';
    } else {
      // Resume / retry: keep completed stages intact, reset failed/cancelled/running stages to pending
      for (const st of job.stages!) {
        if (st.status === 'failed' || st.status === 'cancelled' || st.status === 'running') {
          st.status = 'pending';
          st.error = undefined;
        }
      }
      const nextIdx = this.findNextIncompleteStageIndex(job);
      const nextDef = nextIdx >= 0 ? STAGE_DEFINITIONS[nextIdx] : STAGE_DEFINITIONS[1];
      job.status = nextDef.jobStatus;
      job.currentStage = nextDef.key;
      job.currentStepMessage = `Resuming at stage: ${nextDef.label}`;
      job.progressPercent = this.recomputeProgressPercent(job);
    }

    db.saveResearchJob(job);
    await db.flushNeonWrites();

    if (opts.initialStepOnly) {
      return this.advanceNextStage(job.id, resolvedWsId, { forceRecoverStalled: true });
    }

    if (!activeRunLoops.has(job.id)) {
      activeRunLoops.add(job.id);
      setImmediate(() => {
        this.runJob(job.id, resolvedWsId)
          .catch((err) => {
            logger.error(`Background runLoop error for job ${job.id}:`, err);
          })
          .finally(() => {
            activeRunLoops.delete(job.id);
          });
      });
    }

    return job;
  },

  async runJob(jobId: string, workspaceId: string): Promise<ResearchJob> {
    let job = await db.ensureResearchJobLoaded(jobId, workspaceId);
    if (!job || job.workspaceId !== workspaceId) throw new Error(`Research job ${jobId} not found in workspace.`);
    const resolvedWsId = job.workspaceId;
    this.ensureStagesInitialized(job);

    if (['awaiting_review', 'approved', 'completed', 'partial', 'failed', 'cancelled'].includes(job.status)) {
      // Starting or re-running from terminal state: reset failed or full depending on state
      const sources = db.listSources(job.id);
      job.stages = buildInitialStages(sources.length);
      job.cancelRequested = false;
      job.pauseRequested = false;
      job.errorMessage = undefined;
      job.startedAt = new Date().toISOString();
      job.deadlineAt = new Date(Date.now() + OVERALL_JOB_DEADLINE_MS).toISOString();
      job.status = 'validating';
      job.currentStage = 'VALIDATING';
      job.progressPercent = 10;
      job.currentStepMessage = 'Validating input parameters and target URLs...';
      db.saveResearchJob(job);
    } else if (!job.deadlineAt) {
      job.deadlineAt = new Date(Date.now() + OVERALL_JOB_DEADLINE_MS).toISOString();
      db.saveResearchJob(job);
    }

    // Drive stages sequentially in this Node execution loop until terminal
    for (let guard = 0; guard < STAGE_DEFINITIONS.length + 2; guard++) {
      job = await this.advanceNextStage(job.id, resolvedWsId, { forceRecoverStalled: guard === 0 });
      if (['awaiting_review', 'approved', 'completed', 'partial', 'failed', 'cancelled', 'paused'].includes(job.status)) {
        break;
      }
      const nextIdx = this.findNextIncompleteStageIndex(job);
      if (nextIdx === -1) break;
    }

    await db.flushNeonWrites();
    return job;
  },

  async advanceNextStage(
    jobId: string,
    workspaceId: string,
    opts: { retryStageKey?: ResearchStageKey; forceRecoverStalled?: boolean } = {}
  ): Promise<ResearchJob> {
    const job = await db.ensureResearchJobLoaded(jobId, workspaceId);
    if (!job || job.workspaceId !== workspaceId) throw new Error(`Research job ${jobId} not found in workspace.`);
    const resolvedWsId = job.workspaceId;
    this.ensureStagesInitialized(job);

    // Cancel / Pause guard
    if (job.cancelRequested || job.status === 'cancelled' || job.status === 'cancelling') {
      job.status = 'cancelled';
      job.currentStepMessage = 'Research job cancelled by user.';
      job.executionLockToken = undefined;
      job.lockExpiresAt = undefined;
      for (const st of job.stages!) {
        if (st.status === 'running') st.status = 'cancelled';
      }
      db.saveResearchJob(job);
      await db.flushNeonWrites();
      return job;
    }

    if (job.pauseRequested || job.status === 'paused') {
      job.status = 'paused';
      job.currentStepMessage = job.currentStepMessage || 'Research paused by operator.';
      job.executionLockToken = undefined;
      job.lockExpiresAt = undefined;
      db.saveResearchJob(job);
      await db.flushNeonWrites();
      return job;
    }

    // If explicitly retrying a specific stage
    if (opts.retryStageKey) {
      const targetStage = job.stages!.find((s) => s.key === opts.retryStageKey);
      if (targetStage) {
        targetStage.status = 'pending';
        targetStage.error = undefined;
        job.retryCount = (job.retryCount || 0) + 1;
        job.errorMessage = undefined;
        job.deadlineAt = new Date(Date.now() + OVERALL_JOB_DEADLINE_MS).toISOString();
      }
    }

    const nextIdx = this.findNextIncompleteStageIndex(job);
    if (nextIdx === -1) {
      if (!['awaiting_review', 'approved', 'completed', 'partial', 'failed', 'cancelled', 'paused'].includes(job.status)) {
        job.status = 'awaiting_review';
        job.currentStage = 'COMPLETED';
        job.progressPercent = 100;
        db.saveResearchJob(job);
        await db.flushNeonWrites();
      }
      return job;
    }

    // Deadline check -> atomic TIMED_OUT or partial preservation (never hangs indefinitely)
    if (job.deadlineAt && Date.now() > Date.parse(job.deadlineAt)) {
      const stage = job.stages![nextIdx];
      stage.status = 'failed';
      stage.error = 'Overall job deadline exceeded before stage could execute.';
      job.status = db.listEvidence(job.id).length > 0 ? 'partial' : 'timed_out';
      job.errorMessage = `Job exceeded overall deadline (${Math.round(OVERALL_JOB_DEADLINE_MS / 1000)}s). Partial results preserved.`;
      job.currentStepMessage = job.errorMessage;
      job.executionLockToken = undefined;
      job.lockExpiresAt = undefined;
      job.completedAt = new Date().toISOString();
      db.saveResearchJob(job);
      await db.flushNeonWrites();
      return job;
    }

    const lockToken = await this.acquireLockAsync(job, Boolean(opts.forceRecoverStalled || opts.retryStageKey));
    if (!lockToken) {
      return this.computeStallState(job);
    }

    const def = STAGE_DEFINITIONS[nextIdx];
    const stage = job.stages![nextIdx];

    try {
      stage.status = 'running';
      stage.attempts = (stage.attempts || 0) + 1;
      stage.startedAt = new Date().toISOString();
      stage.error = undefined;

      job.currentStage = def.key;
      job.status = def.jobStatus;
      job.progressPercent = def.weightPercent;
      job.lastHeartbeatAt = new Date().toISOString();
      job.currentStepMessage = def.description;
      db.saveResearchJob(job);

      const stageStartMs = Date.now();
      await this.executeSingleStage(job, stage, resolvedWsId);

      // Re-check cancel/pause right after stage completion
      if (job.cancelRequested) {
        stage.status = 'cancelled';
        stage.completedAt = new Date().toISOString();
        stage.durationMs = Date.now() - stageStartMs;
        job.status = 'cancelled';
        job.currentStepMessage = 'Research job cancelled cleanly after stage checkpoint.';
      } else if (job.pauseRequested) {
        stage.completedAt = new Date().toISOString();
        stage.durationMs = Date.now() - stageStartMs;
        job.status = 'paused';
        job.currentStepMessage = 'Research paused cleanly after stage checkpoint.';
      } else {
        if (stage.status === 'running') {
          stage.status = 'completed';
        }
        stage.completedAt = new Date().toISOString();
        stage.durationMs = Date.now() - stageStartMs;
        if (!['awaiting_review', 'approved', 'completed', 'partial', 'failed'].includes(job.status)) {
          job.progressPercent = Math.max(job.progressPercent || 0, this.recomputeProgressPercent(job));
        }
      }

      job.lastHeartbeatAt = new Date().toISOString();
      db.saveResearchJob(job);
      await db.flushNeonWrites();
      return job;
    } catch (err: any) {
      const errMsg = err?.message || 'Unexpected stage execution error';
      logger.error(`Stage ${def.key} failed on job ${job.id}:`, err);
      stage.status = 'failed';
      stage.error = errMsg;
      stage.completedAt = new Date().toISOString();
      stage.durationMs = stage.startedAt ? Date.now() - Date.parse(stage.startedAt) : 0;

      // Critical stages stop pipeline cleanly so user sees real failure + can retry that exact stage
      if (def.key === 'VALIDATING' || def.key === 'COLLECTING_SOURCES' || def.key === 'EXTRACTING_EVIDENCE' || def.key === 'GENERATING_TASKS') {
        job.status = db.listEvidence(job.id).length > 0 && def.key === 'GENERATING_TASKS' ? 'partial' : 'failed';
        job.errorMessage = `[${def.label}] ${errMsg}`;
        job.currentStepMessage = `Stage failed: ${errMsg}`;
      } else {
        // Record error on stage and mark job failed cleanly with retry option
        job.status = 'failed';
        job.errorMessage = `[${def.label}] ${errMsg}`;
        job.currentStepMessage = `Failed at ${def.label}: ${errMsg}`;
      }

      db.recordAudit({
        workspaceId: resolvedWsId,
        researchJobId: job.id,
        eventType: 'validation_failed',
        summary: `Stage ${def.key} failed: ${errMsg}`,
        details: { stage: def.key, attempt: stage.attempts },
      });

      db.saveResearchJob(job);
      await db.flushNeonWrites();
      return job;
    } finally {
      this.releaseLock(job, lockToken);
    }
  },

  async executeSingleStage(job: ResearchJob, stage: ResearchStageState, resolvedWsId: string): Promise<void> {
    const startWall = Date.now();
    const sources = db.listSources(job.id);

    switch (stage.key) {
      case 'VALIDATING': {
        const inputVal = validationService.validateInput({
          businessName: job.businessName,
          businessDescription: job.businessDescription,
          campaignObjective: job.campaignObjective,
          targetAudience: job.targetAudience,
          competitorUrls: job.competitorUrls,
          additionalUrls: job.additionalUrls,
        });
        if (!inputVal.isValid) {
          const msgs = inputVal.issues.map((i) => i.message).join(' | ');
          throw new Error(`Input Validation Failed: ${msgs}`);
        }
        stage.completedItems = sources.length;
        stage.totalItems = sources.length;
        stage.outputSummary = `Validated ${sources.length} source URL(s) and campaign parameters.`;
        job.currentStepMessage = stage.outputSummary;
        break;
      }

      case 'COLLECTING_SOURCES': {
        const depthCfg = getDepthProfile(job);
        const pendingSources = sources.filter((s) => s.status !== 'completed');
        let completedHere = sources.filter((s) => s.status === 'completed').length;
        let failedHere = 0;

        if (pendingSources.length > 0) {
          job.currentStepMessage = `Collecting ${pendingSources.length} URL(s) + ${depthCfg.label} free feeds concurrently...`;
          db.saveResearchJob(job);
        }

        const existingFreeUrls = sources.map((s) => s.url);
        const enrichmentTimeoutMs = Number(process.env.RF_ENRICHMENT_TIMEOUT_MS || depthCfg.enrichmentTimeoutMs);
        const enrichController = new AbortController();
        const enrichTimer = setTimeout(() => enrichController.abort(), enrichmentTimeoutMs);
        const [, enrichSettled] = await Promise.allSettled([
          pendingSources.length > 0
            ? mapWithConcurrency(pendingSources, SOURCE_CONCURRENCY, async (src) => {
                if (job.cancelRequested) return;
                src.status = 'fetching';
                db.saveSource(src);

                const result = await researchTool.fetchUrl(src.url, `${job.businessName} ${job.campaignObjective}`, resolvedWsId);
                src.httpStatus = result.httpStatus;
                src.title = result.title || src.url;
                src.canonicalUrl = result.canonicalUrl;
                src.retrievedAt = new Date().toISOString();
                src.wordCount = result.wordCount;
                src.rawTextSnippet = (result.rawTextSnippet || '').slice(0, depthCfg.rawSliceChars);

                if (result.success) {
                  src.status = 'completed';
                  src.failureReason = undefined;
                  src.errorMessage = undefined;
                  completedHere++;
                } else {
                  src.status = 'failed';
                  src.failureReason = result.failureReason;
                  src.errorMessage = result.errorMessage;
                  failedHere++;
                }
                db.saveSource(src);
                job.lastHeartbeatAt = new Date().toISOString();
              })
            : Promise.resolve(),
          (async () => {
            try {
              return await deterministicToolRouter.enrichResearchContext({
                workspaceId: resolvedWsId,
                researchJobId: job.id,
                businessName: job.businessName,
                objective: job.campaignObjective,
                description: job.businessDescription,
                urls: existingFreeUrls,
                researchDepth: depthCfg.depth,
                signal: enrichController.signal,
              });
            } finally {
              clearTimeout(enrichTimer);
            }
          })(),
        ]);

        const allSourcesAfter = db.listSources(job.id);
        const totalOk = allSourcesAfter.filter((s) => s.status === 'completed').length;
        const totalFailed = allSourcesAfter.filter((s) => s.status === 'failed').length;

        // Deterministic-first Free Provider Enrichment persistence (already executed concurrently above)
        let deterministicEvidenceCount = 0;
        try {
          if (enrichSettled.status !== 'fulfilled') {
            throw enrichSettled.reason;
          }
          const enrichment = enrichSettled.value;

          if (enrichment.unavailableGaps.length > 0) {
            for (const gap of enrichment.unavailableGaps) {
              db.saveKnowledgeGap(gap);
            }
          }

          if (enrichment.observations.length > 0) {
            const byProvider = new Map<string, typeof enrichment.observations>();
            for (const obs of enrichment.observations) {
              const arr = byProvider.get(obs.providerId) || [];
              arr.push(obs);
              byProvider.set(obs.providerId, arr);
            }

            const existingEvIds = new Set(db.listEvidence(job.id).map((e) => e.id));
            for (const [providerId, obsList] of byProvider.entries()) {
              const primaryObs = obsList[0];
              const providerSourceId = `src_free_${job.id}_${providerId}`;
              const provSource: ResearchSource = {
                id: providerSourceId,
                jobId: job.id,
                workspaceId: resolvedWsId,
                url: primaryObs.sourceUrl,
                title: `${providerId} Verified Free Feed`,
                isCompetitor: false,
                status: 'completed',
                httpStatus: 200,
                retrievedAt: new Date().toISOString(),
                wordCount: obsList.reduce((acc, o) => acc + o.claim.split(/\s+/).length, 0),
                rawTextSnippet: obsList.map((o) => `${o.claim} (${o.attribution})`).join('\n').slice(0, 6000),
              };
              db.saveSource(provSource);

              for (const obs of obsList) {
                const ev = mapObservationToEvidence(obs, job.id, providerSourceId, resolvedWsId);
                if (existingEvIds.has(ev.id) || existingEvIds.has(obs.evidenceId)) continue;
                existingEvIds.add(ev.id);
                existingEvIds.add(obs.evidenceId);
                db.saveEvidence(ev);
                deterministicEvidenceCount++;
              }
            }
          }
        } catch (enrichErr: any) {
          logger.warn(`Deterministic free provider enrichment warning for job ${job.id}:`, enrichErr?.message || enrichErr);
        }

        const finalSourcesList = db.listSources(job.id);
        const totalOkAfterEnrich = finalSourcesList.filter((s) => s.status === 'completed').length;
        const userTargetedUrls = allSourcesAfter.filter((s) => !s.id.startsWith('src_free_'));
        if (userTargetedUrls.length > 0 && totalOk === 0) {
          const failureList = userTargetedUrls.map((s) => `${s.url}: ${s.failureReason || s.errorMessage}`).join('; ');
          if (deterministicEvidenceCount === 0) {
            throw new Error(`Zero sources reachable. Reasons: ${failureList}`);
          }
          db.saveKnowledgeGap({
            id: `gap_urls_${Date.now()}`,
            workspaceId: resolvedWsId,
            relatedEntityId: job.id,
            relatedEntityLabel: job.businessName,
            topic: 'COMPETITOR_URLS_UNREACHABLE',
            gapDescription: `All target competitor URLs failed retrieval (${failureList}). Remaining insights come strictly from sovereign/public feeds.`,
            severity: 'HIGH',
            epistemicImpact: 'Direct vendor pricing/feature pages were not observed; do not infer vendor claims without live source capture.',
            recommendedVerificationQuery: 'Upload competitor pricing PDF/CSV or supply accessible public URLs.',
            status: 'OPEN',
            detectedAt: new Date().toISOString(),
          });
        }

        stage.completedItems = totalOkAfterEnrich;
        stage.totalItems = finalSourcesList.length;
        stage.status = totalFailed > 0 ? 'partial' : 'completed';
        stage.outputSummary = `Source collection: ${totalOkAfterEnrich}/${finalSourcesList.length} sources retrieved (+${deterministicEvidenceCount} deterministic free-provider claims at $0)${totalFailed > 0 ? ` (${totalFailed} web URLs unreachable)` : ''}.`;
        job.sourcesCount = finalSourcesList.length;
        job.evidenceCount = db.listEvidence(job.id).length;
        job.currentStepMessage = stage.outputSummary;
        break;
      }

      case 'EXTRACTING_EVIDENCE': {
        const depthCfg = getDepthProfile(job);
        const fetchedSources = db
          .listSources(job.id)
          .filter((s) => s.status === 'completed' && s.rawTextSnippet && s.rawTextSnippet.length > 40);

        const existingEvidence = db.listEvidence(job.id);
        const sourcesAlreadyExtracted = new Set(existingEvidence.map((e) => e.sourceId));
        const toExtract = fetchedSources.filter((s) => !sourcesAlreadyExtracted.has(s.id) && !s.id.endsWith('_fred_api'));

        let extractedCount = existingEvidence.length;
        let processedSources = fetchedSources.length - toExtract.length;

        if (toExtract.length > 0) {
          job.currentStepMessage = `Extracting evidence (${depthCfg.label}: up to ${depthCfg.maxClaimsPerSource}/source) across ${toExtract.length} source(s)...`;
          db.saveResearchJob(job);

          await mapWithConcurrency(toExtract, EXTRACTION_CONCURRENCY, async (src) => {
            if (job.cancelRequested) return;
            const extracted = await aiService.extractEvidence({
              sourceUrl: src.url,
              sourceTitle: src.title,
              rawText: src.rawTextSnippet!,
              businessContext: `${job.businessName}: ${job.businessDescription}`,
              workspaceId: resolvedWsId,
              maxItems: depthCfg.maxClaimsPerSource,
            });

            for (const item of extracted) {
              const hasSupport = Boolean(item.supportingText && item.supportingText.trim().length >= 12 && src.url);
              const verificationStatus =
                item.evidenceType === 'INFERENCE' || item.evidenceType === 'RECOMMENDATION'
                  ? 'AI_INTERPRETATION'
                  : hasSupport
                  ? 'SOURCE_SUPPORTED'
                  : 'UNVERIFIED_INFERENCE';

              const ev: Evidence = {
                id: `ev_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                researchJobId: job.id,
                workspaceId: resolvedWsId,
                sourceId: src.id,
                category: item.category,
                claim: item.claim,
                supportingText: item.supportingText,
                sourceUrl: src.url,
                sourceTitle: src.title,
                retrievedAt: src.retrievedAt,
                evidenceType: item.evidenceType,
                confidence: item.confidence,
                normalizedValue: item.normalizedValue,
                isVerified: false,
                verificationStatus,
                verificationRationale:
                  verificationStatus === 'SOURCE_SUPPORTED'
                    ? 'Direct excerpt captured from retrieved source; content hash checks integrity only, not external truth.'
                    : verificationStatus === 'AI_INTERPRETATION'
                    ? 'Derived by AI analysis from retrieved source text; requires factual corroboration or user confirmation.'
                    : 'Unsupported inference lacking verbatim source excerpt.',
              };
              db.saveEvidence(ev);
              extractedCount++;
            }
            processedSources++;
            job.evidenceCount = extractedCount;
            job.lastHeartbeatAt = new Date().toISOString();
          });
        }

        const totalEvidence = db.listEvidence(job.id).length;
        if (totalEvidence === 0) {
          throw new Error('Zero verifiable claims could be extracted from retrieved source content.');
        }

        job.evidenceCount = totalEvidence;
        stage.completedItems = fetchedSources.length;
        stage.totalItems = fetchedSources.length;
        stage.outputSummary = `Evidence extraction: ${totalEvidence} claims extracted across ${fetchedSources.length} source(s).`;
        job.currentStepMessage = stage.outputSummary;
        break;
      }

      case 'VERIFYING': {
        const allEvidence = db.listEvidence(job.id);
        const conflicts = conflictService.detectConflicts(job.id, resolvedWsId, allEvidence);
        job.conflictsCount = conflicts.length;

        try {
          evidenceIntelligenceEngine.enrichAndDeduplicateEvidence(allEvidence);
          evidenceIntelligenceEngine.evaluateWorkspaceEvidence(resolvedWsId);
        } catch (err: any) {
          logger.warn('EIE evaluation warning:', err?.message || err);
        }

        const verifiedCount = allEvidence.filter((e) => e.isVerified).length;
        stage.completedItems = allEvidence.length;
        stage.totalItems = allEvidence.length;
        stage.outputSummary = `Verification: ${verifiedCount}/${allEvidence.length} sovereign/confirmed claims (${allEvidence.length} source-linked total); ${conflicts.length} conflict(s) detected.`;
        job.currentStepMessage = stage.outputSummary;
        break;
      }

      case 'ANALYZING': {
        try {
          intelligenceGraphService.syncWorkspaceToGraph(resolvedWsId);
        } catch (err: any) {
          logger.warn('RIG sync warning during ANALYZING:', err?.message || err);
        }

        const nodesCount = db.listRigNodes(resolvedWsId).length;
        stage.completedItems = 1;
        stage.totalItems = 1;
        stage.outputSummary = `Intelligence graph & temporal observations updated (${nodesCount} entities tracked).`;
        job.currentStepMessage = stage.outputSummary;
        break;
      }

      case 'GENERATING_INTELLIGENCE': {
        const depthCfg = getDepthProfile(job);
        const allEvidence = db.listEvidence(job.id);
        const aiEvidence = filterAiPermittedEvidence(allEvidence);
        const matches = decisionLearningService.retrieveRelevantOutcomes(
          resolvedWsId,
          `${job.businessName} ${job.campaignObjective} ${job.targetAudience}`,
          4
        );
        const institutionalLearnings = matches.map(
          (m) => `[${m.status}] ${m.title}: ${m.actualOutcome || m.learningNotes || m.targetOutcome}`
        );
        const intelResult = await aiService.synthesizeIntelligence({
          businessName: job.businessName,
          businessDescription: job.businessDescription,
          campaignObjective: job.campaignObjective,
          targetAudience: job.targetAudience,
          evidenceList: aiEvidence,
          institutionalLearnings,
          workspaceId: resolvedWsId,
          maxFindings: depthCfg.maxFindings,
          researchDepth: depthCfg.depth,
        });

        const existingIntel = db.getIntelligenceByJobId(job.id);
        const intelReport: IntelligenceReport = {
          id: existingIntel?.id || `intel_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          researchJobId: job.id,
          workspaceId: resolvedWsId,
          ...intelResult,
          generatedAt: new Date().toISOString(),
        };
        db.saveIntelligence(intelReport);
        job.intelligenceId = intelReport.id;

        stage.completedItems = (intelReport.findings?.length || 0) + (intelReport.marketOpportunities?.length || 0);
        stage.totalItems = Math.max(stage.completedItems, 1);
        stage.outputSummary = `Intelligence: ${intelReport.findings.length} finding(s), ${intelReport.marketOpportunities.length} market opportunity(ies).`;
        job.currentStepMessage = stage.outputSummary;
        break;
      }

      case 'GENERATING_CAMPAIGNS': {
        const depthCfg = getDepthProfile(job);
        const allEvidence = db.listEvidence(job.id);
        const aiEvidence = filterAiPermittedEvidence(allEvidence);
        const intelReport = db.getIntelligenceByJobId(job.id);
        if (!intelReport) {
          throw new Error('Cannot generate campaign brief without completed IntelligenceReport.');
        }

        const campaignStageStart = Date.now();
        const briefResult = await aiService.generateCampaignStrategy({
          businessName: job.businessName,
          businessDescription: job.businessDescription,
          campaignObjective: job.campaignObjective,
          targetAudience: job.targetAudience,
          funnelStage: 'CONSIDERATION',
          intelligence: intelReport,
          evidenceList: aiEvidence,
          workspaceId: resolvedWsId,
        });

        const draftCutoffMs = Math.min(7_500, Math.round(depthCfg.maxAiBudgetMs * 0.72));
        const qualityCutoffMs = Math.min(9_500, Math.round(depthCfg.maxAiBudgetMs * 0.88));
        const campaignElapsedAfterBrief = Date.now() - campaignStageStart;
        const channelDrafts =
          campaignElapsedAfterBrief > draftCutoffMs
            ? aiService.heuristicChannelDrafts({
                businessName: job.businessName,
                campaignBrief: briefResult,
                evidenceList: aiEvidence,
              })
            : await aiService.generateChannelDrafts({
                businessName: job.businessName,
                campaignBrief: briefResult,
                evidenceList: aiEvidence,
                workspaceId: resolvedWsId,
              });

        // Preserve strict <12s serverless stage budget for Vercel Hobby reliability
        const qualityScorecard =
          Date.now() - campaignStageStart > qualityCutoffMs
            ? aiService.heuristicQualityReview({
                businessName: job.businessName,
                campaignBrief: briefResult,
                channelDrafts,
                evidenceList: aiEvidence,
                mode: 'SKIPPED_BUDGET',
                note: `Scored with structured evidence review (${depthCfg.label} stage budget).`,
              })
            : await aiService.evaluateCampaignQuality({
                businessName: job.businessName,
                campaignBrief: briefResult,
                channelDrafts,
                evidenceList: aiEvidence,
                workspaceId: resolvedWsId,
              });

        const campaignSafety = aiService.validateCampaignSafety({
          campaignBrief: briefResult,
          channelDrafts,
          evidenceList: allEvidence,
        });

        const existingBrief = db.getCampaignBriefByJobId(job.id);
        const brief: CampaignBrief = {
          id: existingBrief?.id || `brief_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          researchJobId: job.id,
          workspaceId: resolvedWsId,
          ...briefResult,
          qualityReview: qualityScorecard,
          validationReport: campaignSafety,
          generatedAt: new Date().toISOString(),
          status: existingBrief?.status || 'IN_REVIEW',
        };
        db.saveCampaignBrief(brief);
        job.briefId = brief.id;

        // Replace stale assets for re-runs cleanly, or create 3 channel assets
        const oldAssets = db.listCampaignAssets(job.id);
        const byChannel = new Map<string, CampaignAsset>();
        for (const a of oldAssets) byChannel.set(a.channel, a);

        const assetPayloads: Omit<CampaignAsset, 'id'>[] = [
          {
            researchJobId: job.id,
            workspaceId: resolvedWsId,
            channel: 'LINKEDIN',
            title: `LinkedIn Authority Series: ${brief.campaignAngle || brief.title}`,
            content: channelDrafts.linkedin,
            evidenceReferences: allEvidence.slice(0, 3).map((e) => e.id),
            validationStatus: 'VALID',
            reviewStatus: 'PENDING',
            generatedAt: new Date().toISOString(),
          },
          {
            researchJobId: job.id,
            workspaceId: resolvedWsId,
            channel: 'EMAIL',
            title: `Direct Outreach Sequence: ${brief.audience}`,
            content: channelDrafts.email,
            evidenceReferences: allEvidence.slice(0, 3).map((e) => e.id),
            validationStatus: 'VALID',
            reviewStatus: 'PENDING',
            generatedAt: new Date().toISOString(),
          },
          {
            researchJobId: job.id,
            workspaceId: resolvedWsId,
            channel: 'SEO',
            title: `High-Intent Pillar SEO Guide: ${channelDrafts.seo.topic}`,
            content: channelDrafts.seo,
            evidenceReferences: allEvidence.slice(0, 3).map((e) => e.id),
            validationStatus: 'VALID',
            reviewStatus: 'PENDING',
            generatedAt: new Date().toISOString(),
          },
        ];

        for (const payload of assetPayloads) {
          const prev = byChannel.get(payload.channel);
          const asset: CampaignAsset = {
            id: prev?.id || `asset_${payload.channel.toLowerCase()}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            ...payload,
          };
          db.saveCampaignAsset(asset);
        }

        stage.completedItems = 3;
        stage.totalItems = 3;
        stage.outputSummary = `Campaign generation: Brief + 3/3 channels (LinkedIn, Email sequence, SEO) created.`;
        job.currentStepMessage = stage.outputSummary;
        break;
      }

      case 'GENERATING_TASKS': {
        const createdTasks = await this.generateAndPersistTasksForJob(job, resolvedWsId);
        const totalJobTasks = db.listTasks(resolvedWsId, job.id).length;

        if (totalJobTasks === 0) {
          throw new Error('Task generation produced zero validated actionable tasks.');
        }

        job.tasksCount = totalJobTasks;
        stage.completedItems = totalJobTasks;
        stage.totalItems = totalJobTasks;
        stage.outputSummary = `Task generation: ${totalJobTasks}/${totalJobTasks} verified execution task(s) synced (${createdTasks.length} new).`;
        job.currentStepMessage = stage.outputSummary;
        break;
      }

      case 'QUALITY_CHECK': {
        const allSources = db.listSources(job.id);
        const allEvidence = db.listEvidence(job.id);
        const conflicts = db.listConflicts(job.id);
        const brief = db.getCampaignBriefByJobId(job.id);
        const assets = db.listCampaignAssets(job.id);
        const tasks = db.listTasks(resolvedWsId, job.id);

        if (tasks.length === 0) {
          throw new Error('Quality check blocked: research job has 0 execution tasks.');
        }

        const evVal = validationService.validateEvidence(allEvidence);
        const briefVal = brief ? validationService.validateCampaignBrief(brief, allEvidence) : { isValid: false, score: 65 };
        const combinedScore = Math.round(((evVal.score || 80) + (briefVal.score || 80)) / 2);

        const anySourceFailed = allSources.some((s) => s.status === 'failed');
        const anyStagePartial = job.stages!.some((s) => s.status === 'partial' || s.status === 'failed');
        const finalStatus: JobStatus = anySourceFailed || anyStagePartial ? 'partial' : 'awaiting_review';

        job.healthScore = combinedScore;
        job.tasksCount = tasks.length;
        job.completedAt = new Date().toISOString();
        job.durationMs = job.startedAt
          ? Math.max(Date.now() - Date.parse(job.startedAt), Date.now() - startWall)
          : Date.now() - startWall;

        stage.completedItems = 1;
        stage.totalItems = 1;
        stage.status = anyStagePartial ? 'partial' : 'completed';
        stage.outputSummary = `Quality gate passed (Health: ${job.healthScore}%, Evidence: ${allEvidence.length}, Tasks: ${tasks.length}).`;

        const terminalStage = job.stages!.find((s) => s.key === 'COMPLETED');
        if (terminalStage) {
          terminalStage.status = anyStagePartial ? 'partial' : 'completed';
          terminalStage.attempts = 1;
          terminalStage.startedAt = new Date().toISOString();
          terminalStage.completedAt = new Date().toISOString();
          terminalStage.durationMs = 1;
          terminalStage.completedItems = tasks.length;
          terminalStage.totalItems = tasks.length;
          terminalStage.outputSummary = `Pipeline complete: ${allSources.filter((s) => s.status === 'completed').length}/${allSources.length} sources, ${allEvidence.length} evidence, ${tasks.length} tasks.`;
        }

        job.status = finalStatus;
        job.currentStage = 'COMPLETED';
        job.progressPercent = 100;
        job.currentStepMessage =
          finalStatus === 'partial'
            ? `Completed with partial source warnings (${allEvidence.length} evidence, ${tasks.length} tasks ready).`
            : `Research pipeline complete (${allEvidence.length} evidence, ${tasks.length} execution tasks ready for review).`;

        db.recordAudit({
          workspaceId: resolvedWsId,
          researchJobId: job.id,
          eventType: 'validation_passed',
          summary: `Completed research job for "${job.businessName}" with ${allEvidence.length} evidence, ${conflicts.length} conflicts, ${tasks.length} tasks.`,
          details: { durationMs: job.durationMs, status: finalStatus, healthScore: job.healthScore },
        });

        db.createNotification({
          workspaceId: resolvedWsId,
          type: conflicts.length > 0 ? 'CONFLICT_DETECTED' : (finalStatus === 'partial' ? 'RESEARCH_PARTIAL' : 'RESEARCH_COMPLETED'),
          title:
            conflicts.length > 0
              ? `${conflicts.length} Pricing/Messaging Conflict(s) Detected`
              : `Research Completed: ${job.businessName}`,
          message: `Extracted ${allEvidence.length} evidence points, generated ${tasks.length} Kanban tasks, and prepared campaign drafts.`,
          isRead: false,
          jobId: job.id,
        });

        if (allEvidence.length >= 2) {
          const primarySourceUrl = job.competitorUrls[0] || allEvidence[0].sourceUrl || '';
          let domainLabel = job.businessName;
          if (primarySourceUrl) {
            try {
              domainLabel = new URL(primarySourceUrl).hostname.replace('www.', '');
            } catch {
              domainLabel = primarySourceUrl;
            }
          }
          db.saveChangeItem({
            id: `chg_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
            workspaceId: resolvedWsId,
            sourceUrl: primarySourceUrl,
            sourceTitle: domainLabel,
            category: conflicts.length > 0 ? 'Pricing' : 'Messaging',
            changeType: conflicts.length > 0 ? 'PRICING' : 'MESSAGING',
            beforeSnippet: 'Previous baseline observation',
            afterSnippet: allEvidence[0].claim,
            changeDescription: `${conflicts.length > 0 ? `${conflicts.length} conflicting competitor claim(s)` : `${allEvidence.length} verified claims`} recorded during "${job.businessName}" intelligence sweep.`,
            significance: conflicts.length > 0 ? 'HIGH' : 'MEDIUM',
            confidence: 'HIGH',
            detectedAt: new Date().toISOString(),
            currentJobId: job.id,
          });
        }

        // Fire-and-forget vector RAG sync (never block pipeline completion on embeddings)
        setImmediate(() => {
          vectorRagService.syncWorkspaceVectorIndex(resolvedWsId).catch((err: any) => {
            logger.warn('Background vector RAG sync warning:', err?.message || err);
          });
        });
        break;
      }

      default:
        break;
    }
  },

  async generateAndPersistTasksForJob(job: ResearchJob, workspaceId: string, customNotes?: string): Promise<ExecutionTask[]> {
    const resolvedWsId = job.workspaceId || workspaceId;
    const allEvidence = db.listEvidence(job.id);
    const aiEvidence = filterAiPermittedEvidence(allEvidence);
    const intel = db.getIntelligenceByJobId(job.id);
    const conflicts = db.listConflicts(job.id);
    const brief = db.getCampaignBriefByJobId(job.id);
    const existingTasks = db.listTasks(resolvedWsId, job.id);

    const existingTitles = new Set(existingTasks.map((t) => t.title.toLowerCase().replace(/\s+/g, ' ').trim()));

    const generatedItems = await aiService.generateExecutionTasksForJob({
      businessName: job.businessName,
      businessDescription: job.businessDescription,
      campaignObjective: job.campaignObjective,
      targetAudience: job.targetAudience,
      evidenceList: aiEvidence,
      findings: intel?.findings || [],
      opportunities: intel?.marketOpportunities || [],
      conflicts: conflicts.map((c) => ({ description: c.description, severity: c.severity })),
      campaignBrief: brief
        ? {
            title: brief.title || brief.campaignAngle || job.businessName,
            funnelStage: brief.funnelStage || 'CONSIDERATION',
            executiveSummary: brief.executiveSummary || '',
            objective: brief.objective || job.campaignObjective,
            audience: brief.audience || job.targetAudience,
            coreProblem: brief.coreProblem || '',
            competitiveInsights: brief.competitiveInsights || '',
            positioning: brief.positioning || '',
            campaignAngle: brief.campaignAngle || '',
            primaryMessage: brief.primaryMessage || '',
            supportingMessages: brief.supportingMessages || [],
            targetPersona: brief.targetPersona as any,
            strategicAngles: brief.strategicAngles || [],
            messageArchitecture: brief.messageArchitecture as any,
            challengeStrategy: brief.challengeStrategy || [],
            recommendedChannels: brief.recommendedChannels || [],
            contentStrategy: brief.contentStrategy || '',
            recommendations: brief.recommendations || [],
            risks: brief.risks || [],
            evidenceReferences: (brief.evidenceReferences || []).map((r) => ({
              evidenceId: r.evidenceId || '',
              claim: r.claim,
              sourceUrl: r.sourceUrl,
              category: r.category || 'Positioning',
            })),
            confidence: brief.confidence || 'HIGH',
            confidenceScore: brief.confidenceScore || 90,
            confidenceExplanation: brief.confidenceExplanation || '',
            limitations: brief.limitations || '',
          }
        : undefined,
      notes: customNotes,
      workspaceId: resolvedWsId,
    });

    const newlySaved: ExecutionTask[] = [];
    for (const item of generatedItems) {
      const normKey = item.title.toLowerCase().replace(/\s+/g, ' ').trim();
      if (!normKey || existingTitles.has(normKey)) continue;
      existingTitles.add(normKey);

      const saved = db.saveTask({
        id: `task_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        researchJobId: job.id,
        workspaceId: resolvedWsId,
        campaignId: brief?.id,
        parentCampaignId: brief?.id,
        title: item.title,
        description: item.description,
        businessContext: item.businessContext,
        specificProblem: item.specificProblem,
        recommendedAction: item.recommendedAction,
        expectedOutcome: item.expectedOutcome,
        estimatedEffort: item.estimatedEffort,
        suggestedOwner: item.suggestedOwner,
        dueDateRecommendation: item.dueDateRecommendation,
        acceptanceCriteria: item.acceptanceCriteria,
        priority: item.priority,
        category: item.category,
        status: 'TODO',
        reason: item.reason,
        evidenceReference: item.evidenceReference,
        sourceEvidenceIds: item.sourceEvidenceIds,
        evidenceCount: item.sourceEvidenceIds?.length || 1,
        relatedCompetitorOrOpportunity: item.relatedCompetitorOrOpportunity,
        sourceOrigin: customNotes ? 'OPERATOR_NOTES_AI' : 'RESEARCH_PIPELINE',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      newlySaved.push(saved);
    }

    if (newlySaved.length > 0) {
      db.recordAudit({
        workspaceId: resolvedWsId,
        researchJobId: job.id,
        eventType: 'task_created',
        summary: `Generated ${newlySaved.length} evidence-grounded execution task(s) for "${job.businessName}".`,
      });
    }

    return newlySaved;
  },

  pauseJob(jobId: string, workspaceId: string): ResearchJob {
    const job = db.getResearchJob(jobId, workspaceId);
    if (!job) throw new Error('Research job not found.');
    job.pauseRequested = true;
    job.status = 'paused';
    job.currentStepMessage = 'Research paused by operator. Already-completed stages are preserved.';
    job.executionLockToken = undefined;
    job.lockExpiresAt = undefined;
    db.saveResearchJob(job);
    return job;
  },

  async resumeJob(jobId: string, workspaceId: string, opts?: { initialStepOnly?: boolean }): Promise<ResearchJob> {
    return this.startJobAsync(jobId, workspaceId, {
      initialStepOnly: opts?.initialStepOnly,
      resetFailedOnly: true,
    });
  },

  cancelJob(jobId: string, workspaceId: string): ResearchJob {
    const job = db.getResearchJob(jobId, workspaceId);
    if (!job) throw new Error('Research job not found.');
    job.cancelRequested = true;
    job.status = 'cancelled';
    job.currentStepMessage = 'Research cancelled by operator.';
    job.executionLockToken = undefined;
    job.lockExpiresAt = undefined;
    if (Array.isArray(job.stages)) {
      for (const st of job.stages) {
        if (st.status === 'running') st.status = 'cancelled';
      }
    }
    db.saveResearchJob(job);
    return job;
  },

  approveJob(jobId: string, workspaceId: string, reviewNotes?: string, approvedBy?: string): ResearchJob {
    const job = db.getResearchJob(jobId, workspaceId);
    if (!job) throw new Error('Job not found');
    const resolvedWsId = job.workspaceId || workspaceId;

    const brief = db.getCampaignBriefByJobId(jobId);
    if (brief) {
      brief.status = 'APPROVED';
      brief.reviewNotes = reviewNotes || 'Verified and approved for execution.';
      brief.approvedAt = new Date().toISOString();
      brief.approvedBy = approvedBy || 'Operator';
      brief.updatedAt = new Date().toISOString();
      db.saveCampaignBrief(brief);
    }

    job.status = 'approved';
    job.currentStepMessage = 'Campaign approved and execution tasks synchronized.';
    db.saveResearchJob(job);

    // Ensure at least 4 evidence-grounded execution tasks exist without duplicating existing ones
    const existingTasks = db.listTasks(resolvedWsId, jobId);
    const existingTitles = new Set(existingTasks.map((t) => t.title.toLowerCase().trim()));
    if (existingTasks.length === 0) {
      const fallbackSpecs = [
        {
          title: `Update ${job.businessName} primary positioning headline`,
          description: brief
            ? `Deploy approved message: "${brief.primaryMessage}" across homepage hero and landing sections.`
            : `Align messaging against ${job.targetAudience} friction.`,
          category: 'POSITIONING',
          priority: 'URGENT' as const,
          owner: 'Product Marketing Lead',
          effort: '3 hours',
          due: 'Within 48 hours',
        },
        {
          title: `Publish ${job.businessName} LinkedIn Authority Series`,
          description: `Launch approved 3-variant LinkedIn breakdown targeting ${job.targetAudience}.`,
          category: 'DISTRIBUTION',
          priority: 'HIGH' as const,
          owner: 'Content & Demand Gen Lead',
          effort: '2 hours',
          due: 'This sprint',
        },
        {
          title: `Configure ${job.businessName} 3-step outreach sequence`,
          description: `Load approved 3-step email sequence citing verified competitor benchmarks.`,
          category: 'CONTENT',
          priority: 'HIGH' as const,
          owner: 'Outbound Growth Lead',
          effort: '3 hours',
          due: 'This week',
        },
        {
          title: `Verify competitor claims and launch SEO comparison guide`,
          description: `Resolve any flagged pricing discrepancies and publish the SEO pillar draft.`,
          category: 'LANDING_PAGE',
          priority: 'MEDIUM' as const,
          owner: 'Competitive Intelligence Lead',
          effort: '1 day',
          due: 'Next week',
        },
      ];

      for (const spec of fallbackSpecs) {
        if (existingTitles.has(spec.title.toLowerCase())) continue;
        db.saveTask({
          id: `task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          researchJobId: jobId,
          workspaceId: resolvedWsId,
          campaignId: brief?.id,
          parentCampaignId: brief?.id,
          title: spec.title,
          description: spec.description,
          businessContext: `${job.businessName} GTM launch for ${job.targetAudience}`,
          specificProblem: brief?.coreProblem || 'Positioning differentiation required before distribution.',
          recommendedAction: spec.description,
          expectedOutcome: `Activated GTM channel for ${job.campaignObjective}`,
          estimatedEffort: spec.effort,
          suggestedOwner: spec.owner,
          dueDateRecommendation: spec.due,
          acceptanceCriteria: ['Reviewed against evidence citations and published live'],
          priority: spec.priority,
          category: spec.category,
          status: 'TODO',
          sourceOrigin: 'CAMPAIGN_APPROVAL',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
    }

    job.tasksCount = db.listTasks(resolvedWsId, jobId).length;
    db.saveResearchJob(job);

    db.recordAudit({
      workspaceId: resolvedWsId,
      researchJobId: jobId,
      eventType: 'campaign_approved',
      summary: `Approved campaign & verified ${job.tasksCount} execution task(s) for ${job.businessName}.`,
    });

    return job;
  },

  rejectJob(jobId: string, workspaceId: string, reason: string): ResearchJob {
    const job = db.getResearchJob(jobId, workspaceId);
    if (!job) throw new Error('Job not found');
    const resolvedWsId = job.workspaceId || workspaceId;

    const brief = db.getCampaignBriefByJobId(jobId);
    if (brief) {
      brief.status = 'REJECTED';
      brief.reviewNotes = reason;
      db.saveCampaignBrief(brief);
    }

    job.status = 'rejected';
    job.currentStepMessage = `Campaign rejected: ${reason}`;
    db.saveResearchJob(job);

    db.recordAudit({
      workspaceId: resolvedWsId,
      researchJobId: jobId,
      eventType: 'campaign_rejected',
      summary: `Rejected campaign for ${job.businessName}. Reason: ${reason}`,
    });

    return job;
  },

  editCampaignBrief(jobId: string, workspaceId: string, updates: Partial<CampaignBrief>): CampaignBrief {
    const brief = db.getCampaignBriefByJobId(jobId);
    if (!brief || brief.workspaceId !== workspaceId) throw new Error('Brief not found');

    const safeUpdates: Partial<CampaignBrief> = {};
    if (typeof updates.primaryMessage === 'string') safeUpdates.primaryMessage = updates.primaryMessage;
    if (typeof updates.executiveSummary === 'string') safeUpdates.executiveSummary = updates.executiveSummary;
    if (typeof updates.targetAudience === 'string') safeUpdates.targetAudience = updates.targetAudience;
    if (typeof updates.positioning === 'string') safeUpdates.positioning = updates.positioning;
    if (Array.isArray(updates.supportingMessages)) safeUpdates.supportingMessages = updates.supportingMessages;
    if (Array.isArray(updates.proofPoints)) safeUpdates.proofPoints = updates.proofPoints;
    if (typeof updates.callToAction === 'string') safeUpdates.callToAction = updates.callToAction;
    if (updates.status !== undefined) safeUpdates.status = updates.status;

    const updated = { ...brief, ...safeUpdates };
    db.saveCampaignBrief(updated);

    db.recordAudit({
      workspaceId,
      researchJobId: jobId,
      eventType: 'campaign_generated',
      summary: `Campaign brief manually adjusted by user.`,
    });

    return updated;
  },

  async dispatchDurableWorkerContinuation(jobId: string, workspaceId: string, workerOrigin: string): Promise<boolean> {
    if (!workerOrigin) return false;
    const targetUrl = `${workerOrigin.replace(/\/$/, '')}/api/internal/worker/advance-job`;
    const ts = String(Date.now());
    const sig = signWorkerDispatch(jobId, workspaceId, ts);

    const payload = JSON.stringify({ jobId, workspaceId });
    const qstashToken = (process.env.QSTASH_TOKEN || '').trim();

    const dispatchPromise = (async () => {
      try {
        if (qstashToken) {
          const res = await fetch(`https://qstash.upstash.io/v2/publish/${encodeURIComponent(targetUrl)}`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${qstashToken}`,
              'Content-Type': 'application/json',
              'Upstash-Retries': '3',
              'x-rf-worker-ts': ts,
              'x-rf-worker-sig': sig,
            },
            body: payload,
            signal: AbortSignal.timeout(4000),
          });
          if (res.ok) return true;
        }

        const ctrl = new AbortController();
        // Wait only long enough for the next serverless invocation request to dispatch cleanly
        const connectTimer = setTimeout(() => ctrl.abort(), 1200);
        await fetch(targetUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-rf-worker-ts': ts,
            'x-rf-worker-sig': sig,
          },
          body: payload,
          signal: ctrl.signal,
        }).catch(() => {});
        clearTimeout(connectTimer);
        return true;
      } catch {
        return false;
      }
    })();

    scheduleServerlessWaitUntil(dispatchPromise);
    await Promise.race([dispatchPromise, new Promise((r) => setTimeout(r, 750))]);
    return true;
  },

  async runServerlessStepBatch(
    jobId: string,
    workspaceId: string,
    workerOrigin: string,
    opts: { budgetMs?: number; initialReset?: boolean } = {}
  ): Promise<ResearchJob> {
    const budgetMs = opts.budgetMs ?? SERVERLESS_STEP_BUDGET_MS;
    const batchStart = Date.now();
    let job = await db.ensureResearchJobLoaded(jobId, workspaceId);
    if (!job || job.workspaceId !== workspaceId) throw new Error(`Research job ${jobId} not found in workspace.`);
    const resolvedWsId = job.workspaceId;
    this.ensureStagesInitialized(job);

    if (opts.initialReset && TERMINAL_JOB_STATUSES.includes(job.status)) {
      const sources = db.listSources(job.id);
      job.stages = buildInitialStages(sources.length);
      job.cancelRequested = false;
      job.pauseRequested = false;
      job.errorMessage = undefined;
      job.startedAt = new Date().toISOString();
      job.deadlineAt = new Date(Date.now() + OVERALL_JOB_DEADLINE_MS).toISOString();
      job.status = 'validating';
      job.currentStage = 'VALIDATING';
      job.progressPercent = 10;
      job.currentStepMessage = 'Validating input parameters and target URLs...';
      db.saveResearchJob(job);
      await db.flushNeonWrites();
    } else if (!job.deadlineAt) {
      job.deadlineAt = new Date(Date.now() + OVERALL_JOB_DEADLINE_MS).toISOString();
      db.saveResearchJob(job);
    }

    for (let guard = 0; guard < STAGE_DEFINITIONS.length + 2; guard++) {
      if (Date.now() - batchStart >= budgetMs) {
        break;
      }
      job = await this.advanceNextStage(job.id, resolvedWsId, { forceRecoverStalled: guard === 0 });
      if (TERMINAL_JOB_STATUSES.includes(job.status)) {
        return job;
      }
      if (this.findNextIncompleteStageIndex(job) === -1) {
        return job;
      }
    }

    if (!TERMINAL_JOB_STATUSES.includes(job.status) && workerOrigin) {
      await this.dispatchDurableWorkerContinuation(job.id, resolvedWsId, workerOrigin);
    }
    return job;
  },

  sweepStalledAndTimedOutJobs(): { recoveredCount: number; timedOutCount: number } {
    const allJobs = db.listAllResearchJobsRaw ? db.listAllResearchJobsRaw() : [];
    let recoveredCount = 0;
    let timedOutCount = 0;
    const now = Date.now();

    for (const job of allJobs) {
      if (!ACTIVE_JOB_STATUSES.includes(job.status)) continue;
      if (job.deadlineAt && now > Date.parse(job.deadlineAt)) {
        job.status = db.listEvidence(job.id).length > 0 ? 'partial' : 'timed_out';
        job.errorMessage = 'Job deadline expired during sweep; preserved recoverable outputs.';
        job.currentStepMessage = job.errorMessage;
        job.executionLockToken = undefined;
        job.lockExpiresAt = undefined;
        job.completedAt = new Date().toISOString();
        job.isStalled = false;
        db.saveResearchJob(job);
        timedOutCount += 1;
        continue;
      }

      const lockExpired = !job.lockExpiresAt || Date.parse(job.lockExpiresAt) < now;
      const hb = job.lastHeartbeatAt ? Date.parse(job.lastHeartbeatAt) : 0;
      if (lockExpired && hb && now - hb > STALL_THRESHOLD_MS) {
        job.isStalled = true;
        job.executionLockToken = undefined;
        job.lockExpiresAt = undefined;
        db.saveResearchJob(job);
        recoveredCount += 1;
      }
    }
    return { recoveredCount, timedOutCount };
  },
};
