import { db } from '../db/store';
import { aiOrchestrator } from './orchestrator';
import { openaiProvider } from './providers/openaiProvider';
import { anthropicProvider } from './providers/anthropicProvider';
import { geminiProvider } from './providers/geminiProvider';
import { openRouterProvider, OpenRouterDecisionQuestion, OpenRouterDecisionResponse, OpenRouterEmbeddingResponse, OpenRouterRerankResponse } from './providers/openrouterProvider';
import { bansosProvider } from './providers/bansosProvider';
import { dlNewProvider, DL_NEW_DEFAULT_MODEL } from './providers/dlNewProvider';
import { encryptSecret, decryptSecret, maskApiKey } from './security/cryptoVault';
import { entitlementEngine } from '../billing/entitlementEngine';
import {
  AIProviderType,
  BYOKKeyRecord,
  BYOKPublicSummary,
  WorkspaceAIConfig,
  AIMode,
  AIRun,
} from '../types';
import { AIOrchestrationOptions, OrchestrationResult, AIProviderRequestOptions } from './types';
import { logger } from '../utils/logger';
import {
  evaluateExecutionPolicy,
  isZeroPaidPolicyEnforced,
  isPaidLlmFallbackAllowed,
  isGeminiManagedFreeTierConfirmed,
} from '../policy/zeroPaidPolicy';

export class AIGateway {
  /**
   * Resolves effective AI mode for a workspace.
   */
  public getEffectiveMode(workspaceId: string): AIMode {
    const sub = db.getSubscription(workspaceId);
    const config = db.getWorkspaceAIConfig(workspaceId);

    // If subscription is strictly BYOK, workspace must use BYOK
    if (sub.aiMode === 'BYOK') return 'BYOK';

    // If workspace config explicitly requested BYOK and has a key, allow BYOK
    if (config.mode === 'BYOK') return 'BYOK';

    return 'MANAGED';
  }

  /**
   * Tests an API key connection without persisting.
   */
  public async testConnection(
    provider: AIProviderType,
    apiKey: string,
    modelId?: string
  ): Promise<{ healthy: boolean; latencyMs: number; error?: string }> {
    const trimmedKey = apiKey.trim();
    if (!trimmedKey) {
      return { healthy: false, latencyMs: 0, error: 'API key cannot be empty' };
    }

    try {
      switch (provider) {
        case 'OPENAI':
          return await openaiProvider.healthCheck(trimmedKey, modelId || 'gpt-4o-mini');
        case 'ANTHROPIC':
          return await anthropicProvider.healthCheck(trimmedKey, modelId || 'claude-3-5-haiku-20241022');
        case 'GEMINI':
          return await geminiProvider.healthCheck(trimmedKey, modelId);
        case 'OPENROUTER':
          return await openRouterProvider.healthCheck(trimmedKey, modelId);
        case 'BANSOS':
          return await bansosProvider.healthCheck(trimmedKey, modelId || 'qwen4-max');
        case 'DL_NEW':
          return await dlNewProvider.healthCheck(trimmedKey, modelId || DL_NEW_DEFAULT_MODEL);
        default:
          return { healthy: false, latencyMs: 0, error: `Unsupported provider: ${provider}` };
      }
    } catch (err: any) {
      return { healthy: false, latencyMs: 0, error: err.message };
    }
  }

  /**
   * Encrypts and saves a BYOK key for a workspace.
   */
  public async saveKey(
    workspaceId: string,
    provider: AIProviderType,
    apiKey: string,
    preferredModel?: string
  ): Promise<BYOKPublicSummary> {
    const testResult = await this.testConnection(provider, apiKey, preferredModel);
    if (!testResult.healthy) {
      throw new Error(`Validation failed for ${provider}: ${testResult.error || 'Connection failed'}`);
    }

    const encryptedKey = encryptSecret(apiKey.trim());
    const keyMask = maskApiKey(apiKey.trim());

    const record: BYOKKeyRecord = {
      id: `byok_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      workspaceId,
      provider,
      encryptedKey,
      keyMask,
      preferredModel,
      isActive: true,
      isValidated: true,
      lastValidatedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    db.saveBYOKKey(record);

    // Update workspace AI config to point to this provider
    db.updateWorkspaceAIConfig(workspaceId, {
      activeProvider: provider,
      activeModel: preferredModel,
      lastTestedAt: new Date().toISOString(),
    });

    logger.info(`BYOK key securely saved for workspace ${workspaceId}, provider ${provider}`);

    return {
      provider: record.provider,
      keyMask: record.keyMask,
      preferredModel: record.preferredModel,
      isActive: record.isActive,
      isValidated: record.isValidated,
      lastValidatedAt: record.lastValidatedAt,
    };
  }

  /**
   * Lists public summaries of all configured BYOK keys for a workspace.
   */
  public listKeys(workspaceId: string): BYOKPublicSummary[] {
    const keys = db.listBYOKKeys(workspaceId);
    return keys.map((k) => ({
      provider: k.provider,
      keyMask: k.keyMask,
      preferredModel: k.preferredModel,
      isActive: k.isActive,
      isValidated: k.isValidated,
      lastValidatedAt: k.lastValidatedAt,
      lastError: k.lastError,
    }));
  }

  /**
   * Deletes a BYOK key for a workspace.
   */
  public deleteKey(workspaceId: string, provider: AIProviderType): boolean {
    return db.deleteBYOKKey(workspaceId, provider);
  }

  /**
   * Central unified AI execution entrypoint.
   * Resolves Managed vs BYOK mode, enforces Zero-Paid policy & entitlements,
   * and returns deterministic fallback cleanly when no approved free model can execute.
   */
  public async execute<T = any>(
    options: AIOrchestrationOptions,
    heuristicFallback?: (prompt: string) => T
  ): Promise<OrchestrationResult<T>> {
    const resolvedWsId = options.workspaceId || 'ws_default_prod';
    const effectiveMode = this.getEffectiveMode(resolvedWsId);

    if (effectiveMode === 'BYOK') {
      return this.executeBYOK<T>(resolvedWsId, options, heuristicFallback);
    } else {
      return this.executeManaged<T>(resolvedWsId, options, heuristicFallback);
    }
  }

  /**
   * Executes AI generation using Platform Managed AI keys with strict Zero-Paid Policy & quota metering.
   */
  private async executeManaged<T>(
    workspaceId: string,
    options: AIOrchestrationOptions,
    heuristicFallback?: (prompt: string) => T
  ): Promise<OrchestrationResult<T>> {
    const fallbackFn = heuristicFallback || (() => ({} as T));
    const safeOptions: AIOrchestrationOptions = {
      ...options,
      workspaceId,
      // Strict $0 policy: managed calls may never use paid inference unless explicitly disabled & authorized
      allowPaidInference: isPaidLlmFallbackAllowed() ? Boolean(options.allowPaidInference) : false,
    };

    if (isZeroPaidPolicyEnforced() && safeOptions.preferredModel) {
      const lowerPref = safeOptions.preferredModel.toLowerCase();
      if (lowerPref.startsWith('gpt-') || (lowerPref.startsWith('claude-') && !lowerPref.includes('fable'))) {
        evaluateExecutionPolicy({
          providerId: safeOptions.preferredModel,
          classification: 'PAID',
          workspaceId,
          commercialUseApproved: true,
        });
        safeOptions.preferredModel = undefined;
      } else if (!lowerPref.includes('/') && lowerPref.startsWith('gemini') && !isGeminiManagedFreeTierConfirmed()) {
        evaluateExecutionPolicy({
          providerId: safeOptions.preferredModel,
          classification: 'UNVERIFIED',
          workspaceId,
          commercialUseApproved: true,
        });
        safeOptions.preferredModel = undefined;
      }
    }

    // Check token quota; degrade gracefully to deterministic fallback if deterministic callback provided
    const tokenCheck = entitlementEngine.check(workspaceId, 'AI_TOKENS', 1500);
    if (!tokenCheck.allowed) {
      if (heuristicFallback) {
        const startTime = Date.now();
        const fallbackData = heuristicFallback(options.prompt);
        const latencyMs = Date.now() - startTime;
        const fallbackRunRecord: AIRun = {
          id: `airun_det_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          workspaceId,
          taskType: options.taskType,
          provider: 'heuristic',
          model: 'deterministic-quota-fallback',
          attempt: 0,
          status: 'REPAIRED',
          latencyMs,
          inputTokens: 0,
          outputTokens: 0,
          fallbackUsed: true,
          fallbackChain: ['deterministic-quota-fallback'],
          validationStatus: 'VALID',
          aiMode: 'MANAGED',
          requestedProvider: 'gateway',
          promptSummary: options.prompt.slice(0, 120),
          completedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        };
        return {
          success: true,
          data: fallbackData,
          usedModel: 'deterministic-quota-fallback',
          usedProvider: 'heuristic',
          fallbackChainUsed: ['deterministic-quota-fallback'],
          fallbackUsed: true,
          totalLatencyMs: latencyMs,
          attemptsCount: 0,
          runRecord: fallbackRunRecord,
          error: `Managed AI quota reached (${tokenCheck.reason}); returned deterministic evidence output.`,
        };
      }
      throw new Error(`Managed AI quota exceeded: ${tokenCheck.reason}`);
    }

    const result = await aiOrchestrator.orchestrateStructured<T>(safeOptions, fallbackFn);

    // Record token usage only when an actual AI provider executed (never debit heuristic fallback)
    if (result.success && result.runRecord && result.usedProvider !== 'heuristic') {
      const tokensUsed = (result.runRecord.inputTokens || 0) + (result.runRecord.outputTokens || 0) || 1200;
      entitlementEngine.consume(workspaceId, 'AI_TOKENS', tokensUsed);
    }

    return result;
  }

  /**
   * Executes AI generation using User's Bring Your Own Key.
   * STRICT GUARANTEE: Never falls back to platform-paid keys on failure.
   */
  private async executeBYOK<T>(
    workspaceId: string,
    options: AIOrchestrationOptions,
    heuristicFallback?: (prompt: string) => T
  ): Promise<OrchestrationResult<T>> {
    const config = db.getWorkspaceAIConfig(workspaceId);
    const provider = config.activeProvider || 'OPENROUTER';

    const keyRecord = db.getBYOKKey(workspaceId, provider);
    if (!keyRecord || !keyRecord.isActive) {
      throw new Error(
        `BYOK mode is active, but no verified API key is configured for ${provider}. Please configure your API key in Settings -> AI Providers.`
      );
    }

    let plainApiKey = '';
    try {
      plainApiKey = decryptSecret(keyRecord.encryptedKey);
    } catch (err: any) {
      logger.error(`Failed to decrypt BYOK key for workspace ${workspaceId}:`, err);
      throw new Error('Cryptographic vault failed to decrypt stored provider key. Please re-enter your key in Settings.');
    }

    const modelId = options.preferredModel || config.activeModel || this.getDefaultModelForProvider(provider);
    const reqOptions: AIProviderRequestOptions = {
      taskType: options.taskType,
      prompt: options.prompt,
      systemInstruction: options.systemInstruction,
      schema: options.schema,
      temperature: options.temperature,
      workspaceId,
    };

    const startTime = Date.now();
    logger.info(`Routing BYOK execution to ${provider} model ${modelId} for workspace ${workspaceId}`);

    let providerResponse: any;

    if (provider === 'OPENAI') {
      providerResponse = await openaiProvider.generateStructured<T>(modelId, reqOptions, plainApiKey);
    } else if (provider === 'ANTHROPIC') {
      providerResponse = await anthropicProvider.generateStructured<T>(modelId, reqOptions, plainApiKey);
    } else if (provider === 'GEMINI') {
      providerResponse = await geminiProvider.generateStructured<T>(modelId, reqOptions, plainApiKey);
    } else if (provider === 'BANSOS') {
      const candidateModels = bansosProvider.getCandidateChainForTask(workspaceId, options.taskType, modelId);
      const chain = candidateModels.length > 0 ? candidateModels : [modelId];
      for (const candidate of chain) {
        const res = await bansosProvider.generateStructured<T>(candidate, reqOptions, plainApiKey);
        providerResponse = res;
        if (res.success && res.structuredData) {
          break;
        }
      }
    } else if (provider === 'DL_NEW') {
      const candidateModels = dlNewProvider.getCandidateChainForTask(workspaceId, options.taskType, modelId);
      const chain = candidateModels.length > 0 ? candidateModels : [modelId];
      for (const candidate of chain) {
        const res = await dlNewProvider.generateStructured<T>(candidate, reqOptions, plainApiKey);
        providerResponse = res;
        if (res.success && res.structuredData) {
          break;
        }
      }
      if (!providerResponse) {
        const pauseState = dlNewProvider.isModelPaused(modelId);
        providerResponse = {
          success: false,
          errorMessage: pauseState
            ? pauseState.message
            : `All dl.new models are currently paused until ${dlNewProvider.getRateLimitStates()[0]?.resetAtUtc || 'Monday 00:00 UTC'}. Switch models or fallback providers.`,
        };
      }
    } else {
      providerResponse = await openRouterProvider.generateStructured<T>(modelId, reqOptions, plainApiKey);
    }

    const latencyMs = Date.now() - startTime;

    if (!providerResponse.success) {
      logger.error(`BYOK Provider ${provider} failed: ${providerResponse.errorMessage}`);
      // Record failure on key record for UI feedback
      keyRecord.lastError = providerResponse.errorMessage;
      db.saveBYOKKey(keyRecord);

      throw new Error(
        `BYOK Provider Error (${provider}): ${providerResponse.errorMessage || 'Execution failed'}. Verify your API key balance and permissions in Settings -> AI Providers.`
      );
    }

    const usedModelId = providerResponse?.model || modelId;
    const runRecord: AIRun = {
      id: `run_byok_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      workspaceId,
      taskType: options.taskType,
      provider: provider.toLowerCase(),
      model: usedModelId,
      attempt: 1,
      status: 'SUCCESS',
      latencyMs,
      inputTokens: providerResponse.inputTokens || 0,
      outputTokens: providerResponse.outputTokens || 0,
      fallbackUsed: usedModelId !== modelId,
      fallbackChain: usedModelId !== modelId ? [modelId, usedModelId] : [modelId],
      validationStatus: providerResponse.repaired ? 'REPAIRED' : 'VALID',
      aiMode: 'BYOK',
      requestedProvider: provider,
      credentialRef: keyRecord.keyMask,
      promptSummary: options.prompt.slice(0, 120),
      completedAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
    };

    db.recordAIRun(runRecord);

    db.recordAudit({
      workspaceId,
      eventType: 'ai_run_completed',
      summary: `BYOK AI task ${options.taskType} completed via ${provider} (${usedModelId}) in ${latencyMs}ms [Credential: ${keyRecord.keyMask}]`,
      details: { runId: runRecord.id, provider, model: usedModelId, latencyMs, keyMask: keyRecord.keyMask, mode: 'BYOK' },
    });

    return {
      success: true,
      data: providerResponse.structuredData,
      usedModel: usedModelId,
      usedProvider: provider.toLowerCase() as any,
      fallbackChainUsed: runRecord.fallbackChain,
      fallbackUsed: runRecord.fallbackUsed,
      totalLatencyMs: latencyMs,
      attemptsCount: 1,
      runRecord,
    };
  }

  /**
   * Gateway-authorized OpenRouter/dl.new SSE streaming helper: enforces BYOK/Managed policy + entitlement quota + usage debit.
   */
  public authorizeStream(
    provider: 'OPENROUTER' | 'DL_NEW',
    workspaceId: string,
    modelId: string,
    options: AIProviderRequestOptions
  ): {
    allowed: boolean;
    error?: string;
    statusCode?: number;
    iterator?: AsyncGenerator<any>;
  } {
    const mode = this.getEffectiveMode(workspaceId);
    const tokenCheck = entitlementEngine.check(workspaceId, 'AI_TOKENS', 1200);
    if (mode === 'MANAGED' && !tokenCheck.allowed) {
      return { allowed: false, statusCode: 402, error: `Managed AI quota exceeded: ${tokenCheck.reason}` };
    }

    let customApiKey: string | undefined;
    if (mode === 'BYOK') {
      const keyRec = db.getBYOKKey(workspaceId, provider);
      if (!keyRec || !keyRec.isActive) {
        return {
          allowed: false,
          statusCode: 403,
          error: `BYOK mode is active, but no verified API key is configured for ${provider}.`,
        };
      }
      customApiKey = decryptSecret(keyRec.encryptedKey);
      if (!customApiKey || !customApiKey.trim()) {
        return { allowed: false, statusCode: 403, error: `Stored BYOK key for ${provider} is empty or unreadable.` };
      }
    }

    const baseIter =
      provider === 'DL_NEW'
        ? dlNewProvider.streamChatCompletion(modelId, options, customApiKey)
        : openRouterProvider.streamChatCompletion(modelId, options, customApiKey);

    async function* meteredStream() {
      let emittedChars = 0;
      for await (const evt of baseIter) {
        if (evt?.content && typeof evt.content === 'string') {
          emittedChars += evt.content.length;
        }
        yield evt;
      }
      if (mode === 'MANAGED' && emittedChars > 0) {
        const estTokens = Math.max(250, Math.ceil(emittedChars / 4) + Math.ceil((options.prompt?.length || 0) / 4));
        entitlementEngine.consume(workspaceId, 'AI_TOKENS', estTokens);
      }
    }

    return { allowed: true, iterator: meteredStream() };
  }

  private resolveGatewayProviderKey(
    workspaceId: string,
    provider: AIProviderType = 'OPENROUTER'
  ): { customApiKey?: string; mode: AIMode } {
    const mode = this.getEffectiveMode(workspaceId);
    if (mode === 'BYOK') {
      const byok = db.getBYOKKey(workspaceId, provider);
      if (!byok || !byok.isActive) {
        throw new Error(`BYOK mode is active, but no verified ${provider} API key is configured.`);
      }
      const plain = decryptSecret(byok.encryptedKey);
      if (!plain || !plain.trim()) {
        throw new Error(`Stored ${provider} BYOK key is empty.`);
      }
      return { customApiKey: plain.trim(), mode };
    }
    return { mode };
  }

  public async executeEmbeddings(
    modelId: string,
    inputs: string[],
    options: { workspaceId?: string; userId?: string; timeoutMs?: number } = {}
  ): Promise<OpenRouterEmbeddingResponse> {
    const wsId = options.workspaceId || 'ws_default_prod';
    const { customApiKey, mode } = this.resolveGatewayProviderKey(wsId, 'OPENROUTER');
    if (mode === 'MANAGED') {
      const chk = entitlementEngine.check(wsId, 'AI_TOKENS', 500);
      if (!chk.allowed) {
        return {
          success: false,
          model: modelId,
          dimension: 0,
          embeddings: [],
          latencyMs: 0,
          failureCategory: 'RATE_LIMIT',
          errorMessage: chk.reason || 'Managed AI token quota exceeded.',
        };
      }
    }
    const res = await openRouterProvider.generateEmbeddings(modelId, inputs, {
      ...options,
      customApiKey,
    });
    if (mode === 'MANAGED' && res.success) {
      entitlementEngine.consume(wsId, 'AI_TOKENS', res.totalTokens || 400);
    }
    return res;
  }

  public async executeRerank(
    modelId: string,
    query: string,
    documents: string[],
    topN = 10,
    options: { workspaceId?: string; userId?: string; timeoutMs?: number } = {}
  ): Promise<OpenRouterRerankResponse> {
    const wsId = options.workspaceId || 'ws_default_prod';
    const { customApiKey, mode } = this.resolveGatewayProviderKey(wsId, 'OPENROUTER');
    if (mode === 'MANAGED') {
      const chk = entitlementEngine.check(wsId, 'AI_TOKENS', 400);
      if (!chk.allowed) {
        return {
          success: false,
          model: modelId,
          latencyMs: 0,
          results: [],
          failureCategory: 'RATE_LIMIT',
          errorMessage: chk.reason || 'Managed AI token quota exceeded.',
        };
      }
    }
    const res = await openRouterProvider.rerankDocuments(modelId, query, documents, topN, {
      ...options,
      customApiKey,
    });
    if (mode === 'MANAGED' && res.success) {
      entitlementEngine.consume(wsId, 'AI_TOKENS', res.totalTokens || 300);
    }
    return res;
  }

  public async executeDecision(
    modelId: string,
    state: string,
    questions: Record<string, OpenRouterDecisionQuestion>,
    options: { workspaceId?: string; userId?: string; timeoutMs?: number } = {}
  ): Promise<OpenRouterDecisionResponse> {
    const wsId = options.workspaceId || 'ws_default_prod';
    const { customApiKey, mode } = this.resolveGatewayProviderKey(wsId, 'OPENROUTER');
    if (mode === 'MANAGED') {
      const chk = entitlementEngine.check(wsId, 'AI_TOKENS', 300);
      if (!chk.allowed) {
        return {
          success: false,
          model: modelId,
          latencyMs: 0,
          failureCategory: 'RATE_LIMIT',
          errorMessage: chk.reason || 'Managed AI token quota exceeded.',
        };
      }
    }
    const res = await openRouterProvider.evaluateDecision(modelId, state, questions, {
      ...options,
      customApiKey,
    });
    if (mode === 'MANAGED' && res.success) {
      entitlementEngine.consume(wsId, 'AI_TOKENS', 250);
    }
    return res;
  }

  private getDefaultModelForProvider(provider: AIProviderType): string {
    switch (provider) {
      case 'OPENAI':
        return 'gpt-4o-mini';
      case 'ANTHROPIC':
        return 'claude-3-5-sonnet-20241022';
      case 'GEMINI':
        return 'gemini-2.0-flash';
      case 'BANSOS':
        return 'qwen4-max';
      case 'DL_NEW':
        return DL_NEW_DEFAULT_MODEL;
      case 'OPENROUTER':
      default:
        return 'google/gemini-2.0-flash-001';
    }
  }
}

export const aiGateway = new AIGateway();
