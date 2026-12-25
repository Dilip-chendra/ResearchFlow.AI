import { z } from 'zod';
import {
  AIOrchestrationOptions,
  OrchestrationResult,
  AIProviderResponse
} from './types';
import {
  AITaskType,
  AIRun,
  AIHealthStatus,
  AIRoutingMode,
  FailureCategory,
  ModelCapabilityProfile
} from '../../src/types/index';
import { openRouterProvider } from './providers/openrouterProvider';
import { geminiProvider } from './providers/geminiProvider';
import { bansosProvider } from './providers/bansosProvider';
import { dlNewProvider, DL_NEW_DEFAULT_MODEL } from './providers/dlNewProvider';
import { freeModelRegistry } from './openrouter/registry';
import { openRouterCatalog } from './openrouter/catalog';
import { injectionDefense } from './security/injectionDefense';
import { db } from '../db/store';
import { logger } from '../utils/logger';
import {
  isZeroPaidPolicyEnforced,
  isPaidLlmFallbackAllowed,
  isGeminiManagedFreeTierConfirmed,
  evaluateExecutionPolicy,
} from '../policy/zeroPaidPolicy';

export class AIOrchestrator {
  private routingMode: AIRoutingMode = 'FREE_ONLY';
  private geminiCooldowns: Map<string, number> = new Map();
  private testMode: {
    failureInjectionEnabled: boolean;
    simulatedFailureType?: FailureCategory;
  } = {
    failureInjectionEnabled: false,
  };

  constructor() {
    // Initial catalog sync in background
    setTimeout(() => {
      this.syncCatalog().catch(err => logger.warn('Initial OpenRouter catalog sync failed:', err));
    }, 1000).unref();
  }

  public getRoutingMode(): AIRoutingMode {
    return this.routingMode;
  }

  public setRoutingMode(mode: AIRoutingMode): void {
    this.routingMode = mode;
    logger.info(`AI Orchestration routing mode updated to: ${mode}`);
  }

  public setTestMode(enabled: boolean, failureType?: FailureCategory): void {
    this.testMode = {
      failureInjectionEnabled: enabled,
      simulatedFailureType: failureType,
    };
    logger.info(`AI Test failure injection mode: ${enabled ? `ENABLED (${failureType || 'RATE_LIMIT'})` : 'DISABLED'}`);
  }

  public getTestMode() {
    return { ...this.testMode };
  }

  public async syncCatalog(): Promise<ModelCapabilityProfile[]> {
    const models = await openRouterCatalog.fetchAndSyncCatalog(process.env.OPENROUTER_API_KEY);
    freeModelRegistry.updateCatalog(models);
    return freeModelRegistry.getAllModels();
  }

  public async executeTask(
    taskType: AITaskType,
    prompt: string,
    options: { systemInstruction?: string; preferredProvider?: string; workspaceId?: string } = {}
  ): Promise<{ output: string; model: string; provider: string }> {
    const result = await this.orchestrateStructured<any>(
      {
        taskType,
        prompt,
        systemInstruction: options.systemInstruction,
        workspaceId: options.workspaceId,
      },
      () => ({ output: '' })
    );

    const outStr = typeof result.data === 'string'
      ? result.data
      : (result.data?.output || JSON.stringify(result.data));

    return {
      output: outStr,
      model: result.usedModel,
      provider: result.usedProvider,
    };
  }

  public getHealthStatus(): AIHealthStatus {
    const models = freeModelRegistry.getAllModels();
    const freeModels = models.filter(m => m.free);
    const healthyFreeModels = freeModels.filter(m => m.health === 'HEALTHY');
    const quarantinedModels = models.filter(m => m.health === 'QUARANTINED');

    const openRouterConfigured = openRouterProvider.isConfigured();
    const geminiConfigured = geminiProvider.isConfigured();

    let openRouterStatus: 'CONNECTED' | 'DEGRADED' | 'OFFLINE' | 'UNCONFIGURED' = 'UNCONFIGURED';
    if (openRouterConfigured) {
      openRouterStatus = healthyFreeModels.length > 0 ? 'CONNECTED' : 'DEGRADED';
    }

    let geminiStatus: 'CONNECTED' | 'DEGRADED' | 'OFFLINE' | 'UNCONFIGURED' = 'UNCONFIGURED';
    if (geminiConfigured) {
      geminiStatus = 'CONNECTED';
    }

    let overallStatus: 'HEALTHY' | 'DEGRADED' | 'OFFLINE' = 'OFFLINE';
    if (openRouterStatus === 'CONNECTED' || geminiStatus === 'CONNECTED') {
      overallStatus = (openRouterStatus === 'CONNECTED' && geminiStatus === 'CONNECTED') ? 'HEALTHY' : 'DEGRADED';
    }

    const recentRuns = db.listAIRuns(undefined, 25);

    return {
      overallStatus,
      openRouterStatus,
      geminiStatus,
      routingMode: this.routingMode,
      freeModelCount: freeModels.length,
      healthyFreeModelCount: healthyFreeModels.length,
      quarantinedModelCount: quarantinedModels.length,
      lastCatalogSync: openRouterCatalog.getLastSyncTime(),
      models,
      recentRuns,
      testMode: this.testMode,
    };
  }

  public getStatus() {
    const health = this.getHealthStatus();
    const availableProviders: string[] = [];
    if (dlNewProvider.isConfigured()) availableProviders.push('dl_new');
    if (bansosProvider.isConfigured()) availableProviders.push('bansos');
    if (health.geminiStatus === 'CONNECTED') availableProviders.push('gemini');
    if (health.openRouterStatus === 'CONNECTED') availableProviders.push('openrouter');
    if (availableProviders.length === 0) availableProviders.push('heuristic');
    return {
      ...health,
      dlNewConfigured: dlNewProvider.isConfigured(),
      bansosConfigured: bansosProvider.isConfigured(),
      availableProviders,
    };
  }

  /**
   * Main unified structured orchestration pipeline with multi-model fallback chain.
   */
  public async orchestrateStructured<T>(
    options: AIOrchestrationOptions,
    heuristicFallback: (prompt: string) => T
  ): Promise<OrchestrationResult<T>> {
    const startTime = Date.now();
    const workspaceId = options.workspaceId || 'ws_default_prod';

    // 1. Build prompt with context budgeting and injection defense
    const budgeted = injectionDefense.budgetPrompt(
      options.systemInstruction || 'You are an expert market intelligence and campaign strategist.',
      options.prompt,
      options.untrustedWebData,
      12000
    );

    // 2. Determine Candidate Model Chain
    const candidateChain = this.buildCandidateChain(options);
    const fallbackChainUsed: string[] = [];
    let lastError: string | undefined;
    let successfulData: T | null = null;
    let usedModel = 'heuristic';
    let usedProvider: OrchestrationResult<T>['usedProvider'] = 'heuristic';
    let attemptsCount = 0;
    let validationStatus: 'VALID' | 'WARNING' | 'REPAIRED' | 'INVALID' = 'VALID';
    let inputTokens = 0;
    let outputTokens = 0;

    db.recordAudit({
      workspaceId,
      eventType: 'ai_routing_started',
      summary: `AI routing initiated for task ${options.taskType} across candidate chain [${candidateChain.slice(0, 3).join(', ')}...]`,
      details: { taskType: options.taskType, mode: this.routingMode, candidates: candidateChain },
    });

    // 3. Iterate through candidate chain with bounded total AI latency budget (prevents serverless hangs)
    const perModelBaseTimeout = options.timeoutPerModelMs || 6_500;
    const requestedTotal = options.maxTotalMs || options.maxLatencyMs || (options.timeoutPerModelMs ? Math.min(Math.max(options.timeoutPerModelMs * 1.5, 8_000), 12_000) : 10_000);
    const maxLoopBudgetMs = Math.min(requestedTotal, 12_000);
    for (let i = 0; i < candidateChain.length; i++) {
      if (options.signal?.aborted) {
        lastError = 'ABORTED';
        break;
      }
      const elapsedMs = Date.now() - startTime;
      const remainingBudgetMs = maxLoopBudgetMs - elapsedMs;
      if (i > 0 && remainingBudgetMs <= 1200) {
        logger.warn(`Orchestrator elapsed ${elapsedMs}ms >= budget ${maxLoopBudgetMs}ms for ${options.taskType}. Falling back cleanly.`);
        break;
      }

      const modelId = candidateChain[i];
      attemptsCount++;
      fallbackChainUsed.push(modelId);
      const boundedAttemptTimeout = Math.max(4000, Math.min(perModelBaseTimeout, remainingBudgetMs > 0 ? remainingBudgetMs : perModelBaseTimeout));

      // Check test failure injection simulation for the first attempt if active
      if (this.testMode.failureInjectionEnabled && i === 0) {
        const failureCategory = this.testMode.simulatedFailureType || 'RATE_LIMIT';
        logger.info(`[SIMULATION TEST] Injected failure ${failureCategory} on model ${modelId}`);
        if (bansosProvider.isRegisteredModel(modelId)) {
          bansosProvider.recordModelFailure(modelId, failureCategory, `Simulated ${failureCategory}`, 12);
        }
        lastError = `Simulated failure injection: ${failureCategory}`;
        db.recordAudit({
          workspaceId,
          eventType: 'ai_model_failed',
          summary: `Simulated failure on model ${modelId} (${failureCategory}). Tripping fallback.`,
          details: { model: modelId, failureCategory, isSimulation: true },
        });
        continue;
      }

      const isDlNewModel = dlNewProvider.isRegisteredModel(modelId);
      const isBansosModel = !isDlNewModel && bansosProvider.isRegisteredModel(modelId);
      // Vendor-prefixed OpenRouter slugs like `google/gemini-2.0-flash-exp:free` must NEVER route to paid Gemini SDK
      const isGeminiModel = !isDlNewModel && !isBansosModel && !modelId.includes('/') && modelId.startsWith('gemini');
      const isOpenRouterModel = !isDlNewModel && !isBansosModel && !isGeminiModel && modelId !== 'heuristic';
      const zeroPaidActive = isZeroPaidPolicyEnforced();
      const paidGeminiPermitted =
        !zeroPaidActive || isGeminiManagedFreeTierConfirmed() || (!zeroPaidActive && isPaidLlmFallbackAllowed() && Boolean(options.allowPaidInference));

      try {
        let res: AIProviderResponse<T>;

        if (isDlNewModel && dlNewProvider.isConfigured(workspaceId)) {
          res = await dlNewProvider.generateStructured<T>(modelId, {
            taskType: options.taskType,
            prompt: budgeted.finalUserPrompt,
            systemInstruction: budgeted.systemPrompt,
            schema: options.schema,
            temperature: options.temperature ?? 0.2,
            workspaceId,
            userId: options.userId,
            timeoutMs: boundedAttemptTimeout,
          });
        } else if (isBansosModel && bansosProvider.isConfigured(workspaceId)) {
          res = await bansosProvider.generateStructured<T>(modelId, {
            taskType: options.taskType,
            prompt: budgeted.finalUserPrompt,
            systemInstruction: budgeted.systemPrompt,
            schema: options.schema,
            temperature: options.temperature ?? 0.2,
            workspaceId,
            userId: options.userId,
            timeoutMs: Math.min(boundedAttemptTimeout, bansosProvider.getConfig(workspaceId).perModelTimeoutMs || boundedAttemptTimeout),
          });
        } else if (isOpenRouterModel && openRouterProvider.isConfigured(workspaceId)) {
          res = await openRouterProvider.generateStructured<T>(modelId, {
            taskType: options.taskType,
            prompt: budgeted.finalUserPrompt,
            systemInstruction: budgeted.systemPrompt,
            schema: options.schema,
            temperature: options.temperature ?? 0.2,
            workspaceId,
            userId: options.userId,
            imageUrls: options.imageUrls,
            tools: options.tools,
            toolChoice: options.toolChoice,
            requiresVision: options.requiresVision,
            requiresTools: options.requiresTools,
            allowPaidInference: options.allowPaidInference,
            timeoutMs: boundedAttemptTimeout,
          });
        } else if (isGeminiModel && geminiProvider.isConfigured() && paidGeminiPermitted) {
          res = await geminiProvider.generateStructured<T>(modelId, {
            taskType: options.taskType,
            prompt: budgeted.finalUserPrompt,
            systemInstruction: budgeted.systemPrompt,
            schema: options.schema,
            temperature: options.temperature ?? 0.2,
            workspaceId,
            timeoutMs: Math.min(boundedAttemptTimeout, 10_000),
          });
        } else {
          // Provider not configured, skip
          continue;
        }

        if (res.success && res.structuredData) {
          // Validate schema compliance
          const validated = this.validateStructuredOutput<T>(res.structuredData, options.taskType);
          if (validated.isValid) {
            successfulData = validated.data;
            usedModel = modelId;
            usedProvider = isDlNewModel ? 'dl_new' : (isBansosModel ? 'bansos' : (isOpenRouterModel ? 'openrouter' : 'gemini'));
            validationStatus = res.repaired ? 'REPAIRED' : 'VALID';
            inputTokens = res.inputTokens || 0;
            outputTokens = res.outputTokens || 0;

            if (i > 0) {
              db.recordAudit({
                workspaceId,
                eventType: 'ai_fallback',
                summary: `Fallback successful on attempt ${i + 1} using ${usedProvider} (${modelId})`,
                details: { model: modelId, attempts: i + 1, taskType: options.taskType },
              });
            }

            break;
          } else {
            logger.warn(`Model ${modelId} returned incomplete schema for ${options.taskType}: ${validated.missingFields.join(', ')}`);
            lastError = `Schema validation failed: missing ${validated.missingFields.join(', ')}`;
          }
        } else {
          if (isGeminiModel) {
            const msgLower = String(res.errorMessage || '').toLowerCase();
            if (res.failureCategory === 'RATE_LIMIT') {
              this.geminiCooldowns.set(modelId, Date.now() + 300000);
            } else if (
              res.failureCategory === 'PROVIDER_UNAVAILABLE' ||
              res.failureCategory === 'TIMEOUT' ||
              msgLower.includes('timed out') ||
              msgLower.includes('unavailable') ||
              msgLower.includes('503')
            ) {
              this.geminiCooldowns.set(modelId, Date.now() + 120000);
            }
          }
          lastError = res.errorMessage || `Model ${modelId} failed with category ${res.failureCategory || 'UNKNOWN'}`;
          db.recordAudit({
            workspaceId,
            eventType: 'ai_model_failed',
            summary: `AI model ${modelId} failed for task ${options.taskType}: ${lastError}`,
            details: { model: modelId, error: lastError, failureCategory: res.failureCategory },
          });
        }
      } catch (err: any) {
        if (isGeminiModel) {
          this.geminiCooldowns.set(modelId, Date.now() + 90000);
        }
        lastError = err.message;
        logger.warn(`Exception during AI model execution (${modelId}):`, err);
      }
    }

    // 4. If all AI models failed, use verified heuristic fallback
    if (!successfulData) {
      logger.info(`All candidate AI models failed for task ${options.taskType}. Activating heuristic fallback.`);
      successfulData = heuristicFallback(options.prompt);
      usedModel = 'heuristic-engine-v2';
      usedProvider = 'heuristic';
      validationStatus = 'REPAIRED';

      db.recordAudit({
        workspaceId,
        eventType: 'ai_repair',
        summary: `Activated heuristic synthesis fallback for task ${options.taskType} after ${candidateChain.length} model attempts.`,
        details: { lastError, fallbackChainUsed },
      });
    }

    const totalLatencyMs = Date.now() - startTime;
    const fallbackUsed = fallbackChainUsed.length > 1 || usedProvider === 'heuristic';

    // 5. Record persistent AIRun
    const runRecord: AIRun = {
      id: `airun_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      workspaceId,
      taskType: options.taskType,
      provider: usedProvider,
      model: usedModel,
      attempt: attemptsCount,
      status: usedProvider === 'heuristic' ? 'REPAIRED' : (fallbackUsed ? 'FALLBACK_SUCCESS' : 'SUCCESS'),
      latencyMs: totalLatencyMs,
      inputTokens,
      outputTokens,
      fallbackUsed,
      fallbackChain: fallbackChainUsed,
      validationStatus,
      promptSummary: options.prompt.slice(0, 120),
      aiMode: 'MANAGED',
      requestedProvider: 'orchestrator',
      completedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };

    db.recordAIRun(runRecord);

    db.recordAudit({
      workspaceId,
      eventType: 'ai_run_completed',
      summary: `AI task ${options.taskType} completed with ${usedProvider}/${usedModel} in ${totalLatencyMs}ms (Status: ${runRecord.status})`,
      details: { runId: runRecord.id, provider: usedProvider, model: usedModel, latencyMs: totalLatencyMs },
    });

    return {
      success: true,
      data: successfulData,
      usedModel,
      usedProvider,
      fallbackChainUsed,
      fallbackUsed,
      totalLatencyMs,
      attemptsCount,
      runRecord,
      error: lastError,
    };
  }

  private isGeminiAvailable(modelId: string): boolean {
    const until = this.geminiCooldowns.get(modelId);
    if (!until) return true;
    if (Date.now() >= until) {
      this.geminiCooldowns.delete(modelId);
      return true;
    }
    return false;
  }

  private buildCandidateChain(options: AIOrchestrationOptions): string[] {
    const wsId = options.workspaceId || 'ws_default_prod';
    const zeroPaid = isZeroPaidPolicyEnforced();
    const allowPaid = !zeroPaid && isPaidLlmFallbackAllowed() && Boolean(options.allowPaidInference);
    const hasGemini =
      geminiProvider.isConfigured() && (!zeroPaid || isGeminiManagedFreeTierConfirmed() || allowPaid);

    if (options.customFallbackModels && options.customFallbackModels.length > 0) {
      return options.customFallbackModels.filter((m) => {
        if (!m || m === 'heuristic') return m === 'heuristic';
        const isDirectGemini = !m.includes('/') && m.startsWith('gemini');
        if (isDirectGemini) return hasGemini && this.isGeminiAvailable(m);
        if (dlNewProvider.isRegisteredModel(m) || bansosProvider.isRegisteredModel(m)) return true;
        if (zeroPaid) {
          const prof = freeModelRegistry.getModel(m);
          return prof ? prof.free : m.endsWith(':free') || m === 'openrouter/free';
        }
        return true;
      });
    }

    const chain: string[] = [];
    const hasDlNew = dlNewProvider.isConfigured(wsId);
    const hasBansos = bansosProvider.isConfigured(wsId) && bansosProvider.getConfig(wsId).enabled;
    const hasOpenRouter = openRouterProvider.isConfigured(wsId);
    const activeGemini = hasGemini
      ? ['gemini-3-flash-preview', 'gemini-flash-lite-latest', 'gemini-flash-latest'].filter((m) =>
          this.isGeminiAvailable(m)
        )
      : [];
    const dlNewModels = hasDlNew
      ? dlNewProvider.getCandidateChainForTask(wsId, options.taskType, options.preferredModel)
      : [];
    const bansosModels = hasBansos
      ? bansosProvider.getCandidateChainForTask(wsId, options.taskType, options.preferredModel)
      : [];
    const wsConfig = db.getWorkspaceAIConfig(wsId);
    const globalControl = freeModelRegistry.getControlConfig('GLOBAL');

    const capFilter = {
      endpointType: 'CHAT' as const,
      requiresVision: options.requiresVision || options.taskType === 'VISION_ANALYSIS',
      requiresTools: options.requiresTools || options.taskType === 'TOOL_ORCHESTRATION',
      requiresStructuredOutput: options.requiresStructuredOutput,
      minContextWindow: options.minContextWindow,
      allowPaidInference: Boolean(allowPaid && globalControl.allowPaidInference),
    };

    const openRouterModels = hasOpenRouter
      ? freeModelRegistry.getCandidateChainForTask(options.taskType, options.preferredModel, capFilter, wsId)
      : [];

    const strictByokBansos =
      wsConfig.mode === 'BYOK' && wsConfig.strictBYOKOnly && wsConfig.activeProvider === 'BANSOS';
    const strictByokDlNew =
      wsConfig.mode === 'BYOK' && wsConfig.strictBYOKOnly && wsConfig.activeProvider === 'DL_NEW';
    const strictByokOpenRouter =
      wsConfig.mode === 'BYOK' && wsConfig.strictBYOKOnly && wsConfig.activeProvider === 'OPENROUTER';

    if (strictByokOpenRouter) {
      if (openRouterModels.length > 0) return openRouterModels;
      throw new Error('Strict BYOK mode active for OpenRouter, but no compatible OpenRouter models or key are available.');
    }

    if (strictByokDlNew) {
      if (dlNewModels.length > 0) return dlNewModels;
      const pause = dlNewProvider.getRateLimitStates().find(s => s.paused);
      throw new Error(
        pause
          ? pause.message
          : 'Strict BYOK mode active for dl.new, but dl.new is missing a valid key or paused until Monday 00:00 UTC.'
      );
    }

    if (strictByokBansos) {
      if (bansosModels.length > 0) return bansosModels;
      throw new Error('Strict BYOK mode active for BANSOS, but BANSOS provider is disabled or missing a valid key.');
    }

    const preferOpenRouterFirst =
      wsConfig.activeProvider === 'OPENROUTER' ||
      (options.preferredModel && Boolean(freeModelRegistry.getModel(options.preferredModel))) ||
      (this.routingMode === 'FREE_ONLY' && globalControl.freeModelFirst && openRouterModels.length > 0);
    const preferDlNewFirst =
      !preferOpenRouterFirst &&
      (wsConfig.activeProvider === 'DL_NEW' ||
        (options.preferredModel && dlNewProvider.isRegisteredModel(options.preferredModel)) ||
        (hasDlNew && !hasBansos && activeGemini.length === 0));
    const preferBansosFirst =
      !preferOpenRouterFirst &&
      !preferDlNewFirst &&
      (wsConfig.activeProvider === 'BANSOS' || (hasBansos && activeGemini.length === 0));

    if (this.routingMode === 'BALANCED') {
      if (preferOpenRouterFirst && openRouterModels.length > 0) {
        chain.push(...openRouterModels.slice(0, 4));
      }
      if (preferDlNewFirst && dlNewModels.length > 0) {
        chain.push(...dlNewModels.slice(0, 3));
      }
      if (preferBansosFirst && bansosModels.length > 0) {
        chain.push(...bansosModels.slice(0, 3));
      }
      if (hasGemini && activeGemini.length > 0) {
        chain.push(...activeGemini.slice(0, 2));
      }
      if (!preferOpenRouterFirst && openRouterModels.length > 0) {
        chain.push(...openRouterModels.slice(0, 4));
      }
      if (!preferDlNewFirst && dlNewModels.length > 0) {
        chain.push(...dlNewModels.slice(0, 2));
      }
      if (!preferBansosFirst && bansosModels.length > 0) {
        chain.push(...bansosModels.slice(0, 3));
      }
    } else if (this.routingMode === 'FREE_ONLY') {
      // Three-tier free orchestration: keep chain compact with openrouter/free always available cleanly
      if (hasOpenRouter) {
        if (openRouterModels.length > 0) {
          chain.push(...openRouterModels.slice(0, 3), 'openrouter/free');
        } else {
          chain.push('openrouter/free');
        }
      }
      if (hasGemini && activeGemini.length > 0) {
        chain.push(...activeGemini.slice(0, 2));
      }
      if (hasDlNew && dlNewModels.length > 0) {
        chain.push(...dlNewModels.slice(0, 2));
      }
      if (hasBansos && bansosModels.length > 0) {
        chain.push(...bansosModels.slice(0, 2));
      }
    } else {
      if (options.preferredModel) {
        if (!zeroPaid || freeModelRegistry.getModel(options.preferredModel)?.free || dlNewProvider.isRegisteredModel(options.preferredModel)) {
          chain.push(options.preferredModel);
        } else {
          evaluateExecutionPolicy({
            providerId: options.preferredModel,
            classification: 'PAID',
            workspaceId: wsId,
          });
        }
      }
      if (openRouterModels.length > 0) chain.push(...openRouterModels.slice(0, 4));
      if (dlNewModels.length > 0) chain.push(...dlNewModels.slice(0, 2));
      if (bansosModels.length > 0) chain.push(...bansosModels.slice(0, 3));
      if (hasGemini && activeGemini.length > 0) chain.push(...activeGemini.slice(0, 2));
    }

    // Never silently inject paid Gemini fallback when no verified free AI model is available;
    // leaving chain empty triggers the deterministic heuristic fallback safely at $0 cost.
    return Array.from(new Set(chain));
  }

  private validateStructuredOutput<T>(data: any, taskType: AITaskType): { isValid: boolean; data: T; missingFields: string[] } {
    if (!data || typeof data !== 'object') {
      return { isValid: false, data: data as T, missingFields: ['root_object'] };
    }

    const nonEmptyStr = z.string().trim().min(1);

    const evidenceItemSchema = z.object({
      claim: nonEmptyStr,
    }).passthrough();

    const intelligenceSchema = z.object({
      positioningGaps: z.array(z.any()).optional(),
      findings: z.array(z.any()).optional(),
      marketOpportunities: z.array(z.any()).optional(),
    }).passthrough().refine(
      (v) => Boolean(v.positioningGaps || v.findings) && Boolean(v.marketOpportunities),
      { message: 'positioningGaps/findings & marketOpportunities required' }
    );

    const campaignStrategySchema = z.object({
      campaignAngle: nonEmptyStr.optional(),
      positioning: z.any().optional(),
      primaryMessage: nonEmptyStr.optional(),
      strategicAngles: z.array(z.any()).optional(),
    }).passthrough().refine(
      (v) => Boolean(v.campaignAngle || v.positioning || v.primaryMessage || (v.strategicAngles && v.strategicAngles.length > 0)),
      { message: 'campaignAngle/positioning/primaryMessage required' }
    );

    const contentGenerationSchema = z.object({
      linkedin: z.any().optional(),
      email: z.any().optional(),
      seo: z.any().optional(),
    }).passthrough().refine(
      (v) => Boolean(v.linkedin || v.email || v.seo),
      { message: 'At least one channel output (linkedin/email/seo) required' }
    );

    const taskListSchema = z.union([
      z.array(z.object({ title: nonEmptyStr }).passthrough()),
      z.object({ tasks: z.array(z.object({ title: nonEmptyStr }).passthrough()) }).passthrough(),
    ]);

    const missing: string[] = [];

    switch (taskType) {
      case 'RESEARCH_EXTRACTION': {
        const extracted = Array.isArray(data)
          ? data
          : Array.isArray(data.evidence)
            ? data.evidence
            : Array.isArray(data.items)
              ? data.items
              : Array.isArray(data.claims)
                ? data.claims
                : Array.isArray(data.facts)
                  ? data.facts
                  : Array.isArray(data.competitors)
                    ? data.competitors
                    : Array.isArray(data.data)
                      ? data.data
                      : (data.claim && data.category ? [data] : null);
        if (!extracted) {
          missing.push('evidence_array');
        } else {
          const validCount = extracted.filter((item: any) => evidenceItemSchema.safeParse(item).success).length;
          if (extracted.length > 0 && validCount === 0) {
            missing.push('evidence_items.claim');
          }
        }
        break;
      }

      case 'INTELLIGENCE_SYNTHESIS': {
        const res = intelligenceSchema.safeParse(data);
        if (!res.success) {
          if (!data.positioningGaps && !data.findings) missing.push('positioningGaps/findings');
          if (!data.marketOpportunities) missing.push('marketOpportunities');
        }
        break;
      }

      case 'CAMPAIGN_STRATEGY': {
        const res = campaignStrategySchema.safeParse(data);
        if (!res.success) {
          missing.push('campaignAngle/positioning');
        }
        break;
      }

      case 'CONTENT_GENERATION': {
        const res = contentGenerationSchema.safeParse(data);
        if (!res.success) {
          missing.push('channel_content');
        }
        break;
      }

      case 'TASK_IDENTIFICATION': {
        const res = taskListSchema.safeParse(data);
        if (!res.success) {
          missing.push('tasks_with_title');
        }
        break;
      }

      default:
        break;
    }

    const isValid = missing.length === 0;
    return { isValid, data: data as T, missingFields: missing };
  }
}

export const aiOrchestrator = new AIOrchestrator();
