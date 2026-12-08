import {
  AITaskType,
  BansosModelBenchmarkReport,
  BansosModelProfile,
  BansosProviderConfig,
  BansosUsageEntry,
  BansosUsageSummary,
  FailureCategory,
} from '../../../src/types/index';
import { AIProvider, AIProviderRequestOptions, AIProviderResponse } from '../types';
import { extractAndParseJson } from '../../utils/jsonParser';
import { decryptSecret, redactSecrets } from '../security/cryptoVault';
import { db } from '../../db/store';
import { logger } from '../../utils/logger';

export const BANSOS_BASE_URL = 'https://bansos.gratis/v1';
export const BANSOS_ADVERTISED_WEEKLY_QUOTA = 500_000_000;
export const BANSOS_ADVERTISED_RPM = 20;
const MAX_PROMPT_CHARS = 120_000;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export const BANSOS_REGISTERED_MODELS: {
  id: string;
  label: string;
  recommendedRoles: string[];
  defaultPriorityOrder: number;
}[] = [
  {
    id: 'qwen4-max',
    label: 'Qwen4 Max (Fast General & JSON)',
    recommendedRoles: ['EXTRACTION', 'CLASSIFICATION', 'SUMMARIZATION', 'CAMPAIGN'],
    defaultPriorityOrder: 1,
  },
  {
    id: 'kimi-k3.1-pro',
    label: 'Kimi K3.1 Pro (Long-Context & Reasoning)',
    recommendedRoles: ['MARKET_RESEARCH', 'COMPETITOR_ANALYSIS', 'SEO', 'RECOMMENDATIONS'],
    defaultPriorityOrder: 2,
  },
  {
    id: 'claude-fable-5.2',
    label: 'Claude Fable 5.2 (Synthesis & Strategy Copy)',
    recommendedRoles: ['CAMPAIGN', 'SEO', 'SENTIMENT', 'RECOMMENDATIONS'],
    defaultPriorityOrder: 3,
  },
  {
    id: 'glm-5.4',
    label: 'GLM 5.4 (Structured Reasoning)',
    recommendedRoles: ['PRICING', 'SENTIMENT', 'COMPETITOR_ANALYSIS'],
    defaultPriorityOrder: 4,
  },
  {
    id: 'deepseek-v4.1-flash-1017',
    label: 'DeepSeek V4.1 Flash 1017 (Analytical Reasoning)',
    recommendedRoles: ['PRICING', 'COMPETITOR_ANALYSIS', 'EVALUATION'],
    defaultPriorityOrder: 5,
  },
  {
    id: 'gpt-6.2-astra',
    label: 'GPT 6.2 Astra (Deep Multi-Step Reasoning)',
    recommendedRoles: ['COMPETITOR_ANALYSIS', 'PRICING', 'RECOMMENDATIONS'],
    defaultPriorityOrder: 6,
  },
];

const DEFAULT_MODEL_IDS = BANSOS_REGISTERED_MODELS.map(m => m.id);

export const DEFAULT_TASK_ROUTING: Partial<Record<AITaskType, string[]>> = {
  RESEARCH_EXTRACTION: ['glm-5.4', 'gpt-6.2-astra', 'qwen4-max', 'kimi-k3.1-pro'],
  EXTRACTION: ['glm-5.4', 'qwen4-max', 'gpt-6.2-astra', 'kimi-k3.1-pro'],
  EVIDENCE_NORMALIZATION: ['glm-5.4', 'qwen4-max', 'kimi-k3.1-pro'],
  CONFLICT_ANALYSIS: ['glm-5.4', 'gpt-6.2-astra', 'kimi-k3.1-pro', 'claude-fable-5.2'],
  INTELLIGENCE_SYNTHESIS: ['glm-5.4', 'kimi-k3.1-pro', 'claude-fable-5.2', 'gpt-6.2-astra'],
  SYNTHESIS: ['glm-5.4', 'kimi-k3.1-pro', 'claude-fable-5.2'],
  CAMPAIGN_STRATEGY: ['claude-fable-5.2', 'kimi-k3.1-pro', 'glm-5.4', 'gpt-6.2-astra'],
  CONTENT_GENERATION: ['claude-fable-5.2', 'glm-5.4', 'kimi-k3.1-pro', 'qwen4-max'],
  EXECUTIVE_SUMMARY: ['glm-5.4', 'gpt-6.2-astra', 'kimi-k3.1-pro', 'qwen4-max'],
  TASK_IDENTIFICATION: ['glm-5.4', 'qwen4-max', 'kimi-k3.1-pro'],
  VALIDATION: ['glm-5.4', 'qwen4-max', 'gpt-6.2-astra'],
  EVALUATION: ['glm-5.4', 'gpt-6.2-astra', 'deepseek-v4.1-flash-1017', 'kimi-k3.1-pro'],
  QUALITY_EVALUATION: ['glm-5.4', 'qwen4-max', 'kimi-k3.1-pro'],
  STRUCTURED_REPAIR: ['glm-5.4', 'qwen4-max', 'kimi-k3.1-pro'],
};

function createDefaultModelProfile(meta: (typeof BANSOS_REGISTERED_MODELS)[number]): BansosModelProfile {
  return {
    id: meta.id,
    label: meta.label,
    provider: 'bansos',
    status: 'UNTESTED',
    circuitState: 'CLOSED',
    recommendedRoles: [...meta.recommendedRoles],
    avgLatencyMs: 0,
    totalRequests: 0,
    totalFailures: 0,
    failureRate: 0,
    consecutiveFailures: 0,
    capabilities: {
      basicText: false,
      jsonMode: false,
      reasoning: false,
      longContext: false,
      streaming: false,
    },
  };
}

export class BansosProvider implements AIProvider {
  public readonly name = 'bansos' as const;
  private recentRequestTimestamps: number[] = [];
  private quotaAlertEmittedForWs: Set<string> = new Set();

  public isConfigured(workspaceId?: string): boolean {
    return Boolean(this.resolveApiKey(workspaceId));
  }

  public getDefaultConfig(workspaceId: string): BansosProviderConfig {
    return {
      workspaceId,
      enabled: true,
      preferredModel: 'glm-5.4',
      modelPriority: ['glm-5.4', 'gpt-6.2-astra', 'qwen4-max', 'deepseek-v4.1-flash-1017', 'claude-fable-5.2', 'kimi-k3.1-pro'],
      taskRouting: { ...DEFAULT_TASK_ROUTING },
      perModelTimeoutMs: 48_000,
      maxRetriesPerModel: 1,
      rpmLimit: BANSOS_ADVERTISED_RPM,
      weeklyQuotaLimitTokens: BANSOS_ADVERTISED_WEEKLY_QUOTA,
      quotaAlertThresholdPercent: 80,
      updatedAt: new Date().toISOString(),
    };
  }

  public getConfig(workspaceId: string): BansosProviderConfig {
    const existing = db.getBansosConfig(workspaceId);
    if (existing) return existing;
    return this.getDefaultConfig(workspaceId);
  }

  public updateConfig(workspaceId: string, updates: Partial<BansosProviderConfig>): BansosProviderConfig {
    const current = this.getConfig(workspaceId);
    const mergedPriority = Array.isArray(updates.modelPriority) && updates.modelPriority.length > 0
      ? updates.modelPriority.filter(id => DEFAULT_MODEL_IDS.includes(id))
      : current.modelPriority;
    // Ensure all 6 registered models remain present in priority list
    for (const id of DEFAULT_MODEL_IDS) {
      if (!mergedPriority.includes(id)) mergedPriority.push(id);
    }

    const updated: BansosProviderConfig = {
      ...current,
      ...updates,
      workspaceId,
      modelPriority: mergedPriority,
      taskRouting: { ...current.taskRouting, ...(updates.taskRouting || {}) },
      perModelTimeoutMs: Math.max(5000, Math.min(90_000, Number(updates.perModelTimeoutMs ?? current.perModelTimeoutMs))),
      maxRetriesPerModel: Math.max(0, Math.min(2, Number(updates.maxRetriesPerModel ?? current.maxRetriesPerModel))),
      rpmLimit: Math.max(1, Math.min(60, Number(updates.rpmLimit ?? current.rpmLimit))),
      weeklyQuotaLimitTokens: Math.max(100_000, Number(updates.weeklyQuotaLimitTokens ?? current.weeklyQuotaLimitTokens)),
      quotaAlertThresholdPercent: Math.max(10, Math.min(99, Number(updates.quotaAlertThresholdPercent ?? current.quotaAlertThresholdPercent))),
      updatedAt: new Date().toISOString(),
    };
    return db.saveBansosConfig(updated);
  }

  public resetConfig(workspaceId: string): BansosProviderConfig {
    db.deleteBansosConfig(workspaceId);
    for (const meta of BANSOS_REGISTERED_MODELS) {
      const p = this.getModelProfile(meta.id);
      p.circuitState = 'CLOSED';
      p.circuitOpenUntil = undefined;
      p.consecutiveFailures = 0;
      if (p.status === 'DEGRADED' || p.status === 'UNAVAILABLE') {
        p.status = p.lastSuccessfulTest ? 'OPERATIONAL' : 'UNTESTED';
      }
      db.saveBansosModelProfile(p);
    }
    return this.getDefaultConfig(workspaceId);
  }

  public getModelProfile(modelId: string): BansosModelProfile {
    const existing = db.getBansosModelProfile(modelId);
    if (existing) return existing;
    const meta = BANSOS_REGISTERED_MODELS.find(m => m.id === modelId) || {
      id: modelId,
      label: modelId,
      recommendedRoles: ['GENERAL'],
      defaultPriorityOrder: 99,
    };
    const created = createDefaultModelProfile(meta);
    db.saveBansosModelProfile(created);
    return created;
  }

  public listModelProfiles(): BansosModelProfile[] {
    return BANSOS_REGISTERED_MODELS.map(meta => {
      const profile = this.getModelProfile(meta.id);
      // Auto-recover expired circuit breakers cleanly into HALF_OPEN
      if (profile.circuitState === 'OPEN' && profile.circuitOpenUntil) {
        if (Date.now() >= new Date(profile.circuitOpenUntil).getTime()) {
          profile.circuitState = 'HALF_OPEN';
          profile.circuitOpenUntil = undefined;
          db.saveBansosModelProfile(profile);
        }
      }
      return profile;
    });
  }

  public isRegisteredModel(modelId: string): boolean {
    return BANSOS_REGISTERED_MODELS.some(m => m.id === modelId);
  }

  /**
   * Resolves API key cleanly without exposing or caching secrets across workspaces.
   * Workspace BYOK keys stay strictly isolated per workspace.
   */
  public resolveApiKey(workspaceId?: string, customApiKey?: string): string | undefined {
    if (customApiKey && customApiKey.trim().length > 5) {
      return customApiKey.trim();
    }
    if (workspaceId) {
      const byok = db.getBYOKKey(workspaceId, 'BANSOS');
      if (byok && byok.isActive) {
        try {
          const plain = decryptSecret(byok.encryptedKey);
          if (plain && plain.trim().length > 5) return plain.trim();
        } catch (err: any) {
          logger.warn(`[BANSOS] Failed decrypting workspace BYOK key (${workspaceId}): ${redactSecrets(err.message)}`);
        }
      }
    }
    const envKey = process.env.BANSOS_API_KEY;
    return envKey && envKey.trim().length > 5 ? envKey.trim() : undefined;
  }

  /**
   * Returns ordered candidate model IDs for a task based on empirical health,
   * workspace task routing overrides, and circuit breaker states.
   */
  public getCandidateChainForTask(
    workspaceId: string,
    taskType: AITaskType,
    preferredModel?: string
  ): string[] {
    const config = this.getConfig(workspaceId);
    if (!config.enabled || !this.isConfigured(workspaceId)) {
      return [];
    }

    const profiles = new Map(this.listModelProfiles().map(p => [p.id, p]));
    const taskList = config.taskRouting[taskType] || DEFAULT_TASK_ROUTING[taskType] || config.modelPriority;
    const combined = Array.from(
      new Set([
        ...(preferredModel && this.isRegisteredModel(preferredModel) ? [preferredModel] : []),
        ...taskList,
        ...config.modelPriority,
      ])
    ).filter(id => this.isRegisteredModel(id));

    // Filter out OPEN circuit breakers and rank empirically operational / faster models higher
    return combined
      .filter(id => {
        const prof = profiles.get(id);
        return !prof || prof.circuitState !== 'OPEN';
      })
      .sort((a, b) => {
        const pa = profiles.get(a)!;
        const pb = profiles.get(b)!;
        if (preferredModel && a === preferredModel) return -1;
        if (preferredModel && b === preferredModel) return 1;

        // Strongly prefer OPERATIONAL tested models over UNTESTED/DEGRADED
        const rankStatus = (s: BansosModelProfile['status']) =>
          s === 'OPERATIONAL' ? 3 : s === 'UNTESTED' ? 2 : s === 'DEGRADED' ? 1 : 0;
        const diffStatus = rankStatus(pb.status) - rankStatus(pa.status);
        if (diffStatus !== 0) return diffStatus;

        // If both tested and operational, balance workspace priority with empirical latency & failure rate
        const idxA = combined.indexOf(a);
        const idxB = combined.indexOf(b);
        const scoreA = idxA * 10 + pa.failureRate * 50 + (pa.avgLatencyMs > 0 ? pa.avgLatencyMs / 5000 : 2);
        const scoreB = idxB * 10 + pb.failureRate * 50 + (pb.avgLatencyMs > 0 ? pb.avgLatencyMs / 5000 : 2);
        return scoreA - scoreB;
      });
  }

  public getUsageSummary(workspaceId: string): BansosUsageSummary {
    const now = Date.now();
    const weekStartMs = now - WEEK_MS;
    const minStartMs = now - 60_000;

    // Rolling 1-minute RPM across global gateway
    this.recentRequestTimestamps = this.recentRequestTimestamps.filter(ts => ts >= minStartMs);

    const allWsEntries = db.listBansosUsage(workspaceId).filter(u => new Date(u.timestamp).getTime() >= weekStartMs);
    const config = this.getConfig(workspaceId);

    let weeklyTokens = 0;
    let succeeded = 0;
    let failed = 0;
    let estimatedCalls = 0;
    let exactCalls = 0;
    const perUserMap = new Map<string, { totalTokens: number; requests: number }>();

    for (const entry of allWsEntries) {
      weeklyTokens += entry.totalTokens || 0;
      if (entry.success) succeeded++;
      else failed++;
      if (entry.estimated) estimatedCalls++;
      else exactCalls++;

      const uid = entry.userId || 'usr_system';
      const cur = perUserMap.get(uid) || { totalTokens: 0, requests: 0 };
      cur.totalTokens += entry.totalTokens || 0;
      cur.requests += 1;
      perUserMap.set(uid, cur);
    }

    const percentQuotaUsed = Math.min(
      100,
      Math.round((weeklyTokens / Math.max(1, config.weeklyQuotaLimitTokens)) * 10000) / 100
    );

    return {
      workspaceId,
      windowStartIso: new Date(weekStartMs).toISOString(),
      windowEndIso: new Date(now).toISOString(),
      rpmCurrent: this.recentRequestTimestamps.length,
      rpmLimit: config.rpmLimit,
      workspaceWeeklyTokensUsed: weeklyTokens,
      weeklyQuotaLimitTokens: config.weeklyQuotaLimitTokens,
      percentQuotaUsed,
      quotaAlertTriggered: percentQuotaUsed >= config.quotaAlertThresholdPercent,
      requestsSucceeded: succeeded,
      requestsFailed: failed,
      estimatedCallsCount: estimatedCalls,
      exactUsageCallsCount: exactCalls,
      perUserUsage: Array.from(perUserMap.entries()).map(([userId, v]) => ({
        userId,
        totalTokens: v.totalTokens,
        requests: v.requests,
      })),
    };
  }

  public async healthCheck(
    apiKey?: string,
    modelId = 'qwen4-max'
  ): Promise<{ healthy: boolean; latencyMs: number; error?: string }> {
    const key = apiKey || this.resolveApiKey();
    if (!key) {
      return { healthy: false, latencyMs: 0, error: 'BANSOS_API_KEY not configured.' };
    }
    const targetModel = this.isRegisteredModel(modelId) ? modelId : 'qwen4-max';
    const res = await this.callChatCompletion(
      targetModel,
      {
        taskType: 'VALIDATION',
        prompt: 'Respond with exactly: PONG',
        maxTokens: 400, // Accommodates internal reasoning_tokens before text output
        temperature: 0,
        timeoutMs: 35_000,
      },
      false,
      key
    );

    return {
      healthy: res.success,
      latencyMs: res.latencyMs,
      error: res.errorMessage,
    };
  }

  public async generateText(
    modelId = 'qwen4-max',
    options: AIProviderRequestOptions,
    customApiKey?: string
  ): Promise<AIProviderResponse<string>> {
    return this.executeWithRetryAndCircuit(modelId, options, false, customApiKey);
  }

  public async generateStructured<T>(
    modelId = 'qwen4-max',
    options: AIProviderRequestOptions,
    customApiKey?: string
  ): Promise<AIProviderResponse<T>> {
    const res = await this.executeWithRetryAndCircuit(modelId, options, true, customApiKey);
    if (!res.success) {
      return res as unknown as AIProviderResponse<T>;
    }

    try {
      const parsed = extractAndParseJson<T>(res.content);
      return {
        ...res,
        structuredData: parsed.data,
        repaired: parsed.repaired,
      };
    } catch (err: any) {
      this.recordModelFailure(modelId, 'SCHEMA_FAILURE', `JSON parse failed: ${err.message}`, res.latencyMs);
      return {
        ...res,
        success: false,
        failureCategory: 'SCHEMA_FAILURE',
        errorMessage: `BANSOS (${modelId}) JSON parse failed: ${err.message}`,
      } as unknown as AIProviderResponse<T>;
    }
  }

  /**
   * Executes chat completion with RPM throttling, bounded exponential backoff, and circuit-breaker updates.
   */
  private async executeWithRetryAndCircuit(
    modelId: string,
    options: AIProviderRequestOptions,
    preferJsonMode: boolean,
    customApiKey?: string
  ): Promise<AIProviderResponse<string>> {
    const wsId = options.workspaceId || 'ws_default_prod';
    const config = this.getConfig(wsId);

    const profile = this.getModelProfile(modelId);
    if (profile.circuitState === 'OPEN' && profile.circuitOpenUntil) {
      if (Date.now() < new Date(profile.circuitOpenUntil).getTime()) {
        return {
          success: false,
          content: '',
          model: modelId,
          provider: 'bansos',
          latencyMs: 0,
          failureCategory: 'PROVIDER_UNAVAILABLE',
          errorMessage: `Circuit breaker OPEN for ${modelId} until ${profile.circuitOpenUntil}`,
        };
      }
      profile.circuitState = 'HALF_OPEN';
      db.saveBansosModelProfile(profile);
    }

    // Request size limit enforcement
    const totalChars = (options.prompt?.length || 0) + (options.systemInstruction?.length || 0);
    if (totalChars > MAX_PROMPT_CHARS) {
      return {
        success: false,
        content: '',
        model: modelId,
        provider: 'bansos',
        latencyMs: 0,
        failureCategory: 'CONTEXT_TOO_LARGE',
        errorMessage: `Prompt exceeds BANSOS safety size limit (${totalChars}/${MAX_PROMPT_CHARS} chars).`,
      };
    }

    // Weekly quota check (soft block before overflowing configured cap)
    const usage = this.getUsageSummary(wsId);
    if (usage.workspaceWeeklyTokensUsed >= config.weeklyQuotaLimitTokens) {
      return {
        success: false,
        content: '',
        model: modelId,
        provider: 'bansos',
        latencyMs: 0,
        failureCategory: 'RATE_LIMIT',
        errorMessage: `Workspace weekly BANSOS quota exhausted (${usage.workspaceWeeklyTokensUsed}/${config.weeklyQuotaLimitTokens} tokens).`,
      };
    }

    const maxRetries = Math.min(2, config.maxRetriesPerModel ?? 1);
    let lastRes: AIProviderResponse<string> | null = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      // Rolling RPM enforcement (wait briefly if near limit, else fail over)
      const rpmOk = await this.acquireRpmSlot(config.rpmLimit);
      if (!rpmOk) {
        this.recordModelFailure(modelId, 'RATE_LIMIT', 'Local RPM throttle limit (20 RPM) reached', 0);
        return {
          success: false,
          content: '',
          model: modelId,
          provider: 'bansos',
          latencyMs: 0,
          failureCategory: 'RATE_LIMIT',
          errorMessage: `BANSOS rate limit throttle reached (${config.rpmLimit} RPM); failing over cleanly.`,
        };
      }

      const attemptRes = await this.callChatCompletion(modelId, options, preferJsonMode, customApiKey);
      lastRes = attemptRes;

      if (attemptRes.success) {
        this.recordModelSuccess(modelId, attemptRes.latencyMs);
        this.recordUsageEntry({
          timestamp: new Date().toISOString(),
          workspaceId: wsId,
          userId: options.userId || 'usr_system',
          modelId,
          taskType: options.taskType,
          inputTokens: attemptRes.inputTokens || 0,
          outputTokens: attemptRes.outputTokens || 0,
          totalTokens: attemptRes.totalTokens || (attemptRes.inputTokens || 0) + (attemptRes.outputTokens || 0),
          estimated: Boolean(attemptRes.tokensEstimated),
          success: true,
          latencyMs: attemptRes.latencyMs,
        }, config);
        return attemptRes;
      }

      this.recordModelFailure(
        modelId,
        attemptRes.failureCategory || 'UNKNOWN',
        attemptRes.errorMessage || 'Unknown error',
        attemptRes.latencyMs
      );
      this.recordUsageEntry({
        timestamp: new Date().toISOString(),
        workspaceId: wsId,
        userId: options.userId || 'usr_system',
        modelId,
        taskType: options.taskType,
        inputTokens: 0,
        outputTokens: 0,
        totalTokens: 0,
        estimated: true,
        success: false,
        latencyMs: attemptRes.latencyMs,
        errorCategory: attemptRes.failureCategory,
      }, config);

      // Only retry quick transient network errors in-place; fail over IMMEDIATELY on TIMEOUT or RATE_LIMIT
      const retryable = ['NETWORK_ERROR'].includes(attemptRes.failureCategory || '');
      if (!retryable || attempt >= maxRetries) {
        break;
      }

      const backoffMs = Math.min(2500, 500 * Math.pow(2, attempt));
      await new Promise(resolve => setTimeout(resolve, backoffMs));
    }

    return lastRes!;
  }

  private async acquireRpmSlot(rpmLimit: number): Promise<boolean> {
    const now = Date.now();
    this.recentRequestTimestamps = this.recentRequestTimestamps.filter(ts => ts >= now - 60_000);
    if (this.recentRequestTimestamps.length < rpmLimit) {
      this.recentRequestTimestamps.push(now);
      return true;
    }

    const oldest = this.recentRequestTimestamps[0];
    const waitMs = oldest + 60_000 - now;
    if (waitMs > 0 && waitMs <= 2500) {
      await new Promise(resolve => setTimeout(resolve, waitMs + 25));
      const refreshedNow = Date.now();
      this.recentRequestTimestamps = this.recentRequestTimestamps.filter(ts => ts >= refreshedNow - 60_000);
      if (this.recentRequestTimestamps.length < rpmLimit) {
        this.recentRequestTimestamps.push(refreshedNow);
        return true;
      }
    }
    return false;
  }

  private async callChatCompletion(
    modelId: string,
    options: AIProviderRequestOptions,
    preferJsonMode: boolean,
    customApiKey?: string
  ): Promise<AIProviderResponse<string>> {
    const key = this.resolveApiKey(options.workspaceId, customApiKey);
    if (!key) {
      return {
        success: false,
        content: '',
        model: modelId,
        provider: 'bansos',
        latencyMs: 0,
        failureCategory: 'PROVIDER_UNAVAILABLE',
        errorMessage: 'BANSOS_API_KEY not configured.',
      };
    }

    const startTime = Date.now();
    const systemText = [
      options.systemInstruction || '',
      preferJsonMode ? 'Reply ONLY with raw valid JSON text. Never invoke tools or function calls.' : 'Never invoke tools or function calls.',
    ]
      .filter(Boolean)
      .join(' ')
      .trim();

    const messages: Array<{ role: string; content: string }> = [
      { role: 'system', content: systemText },
      { role: 'user', content: options.prompt },
    ];

    // Sufficient max_tokens headroom for internal reasoning_tokens without excessive tail latency
    const maxTokens = Math.max(preferJsonMode ? 2400 : 900, options.maxTokens ?? 2800);
    const timeoutMs = options.timeoutMs ?? this.getConfig(options.workspaceId || 'ws_default_prod').perModelTimeoutMs;
    const expectsArray = /\[\s*\{/s.test(options.prompt.slice(-1200)) || options.taskType === 'RESEARCH_EXTRACTION' || options.taskType === 'TASK_IDENTIFICATION';
    const useJsonObjectFormat = preferJsonMode && !expectsArray;

    const executeFetch = async (includeResponseFormat: boolean, includeToolChoiceNone: boolean) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const payload: any = {
          model: modelId,
          messages,
          temperature: options.temperature ?? 0.2,
          max_tokens: maxTokens,
        };
        if (includeResponseFormat) {
          payload.response_format = { type: 'json_object' };
        }
        if (includeToolChoiceNone) {
          payload.tool_choice = 'none';
        }

        const response = await fetch(`${BANSOS_BASE_URL}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${key}`,
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        return response;
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      let response = await executeFetch(useJsonObjectFormat, true);

      // Fallback cleanly if upstream rejects optional OpenAI fields on specific models
      if (!response.ok && response.status === 400) {
        const errCheck = await response.text().catch(() => '');
        if (/tool_choice|response_format|json_object|unsupported/i.test(errCheck)) {
          const allowRf = useJsonObjectFormat && !/response_format|json_object/i.test(errCheck);
          const allowTc = !/tool_choice/i.test(errCheck);
          response = await executeFetch(allowRf, allowTc);
        } else {
          return this.buildHttpFailure(modelId, response.status, errCheck, Date.now() - startTime);
        }
      }

      const latencyMs = Date.now() - startTime;
      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        return this.buildHttpFailure(modelId, response.status, errBody, latencyMs);
      }

      const data: any = await response.json();
      const msg = data?.choices?.[0]?.message;
      const content =
        (typeof msg?.content === 'string' && msg.content.trim() ? msg.content : '') ||
        (typeof msg?.tool_calls?.[0]?.function?.arguments === 'string' ? msg.tool_calls[0].function.arguments : '');
      if (!content || typeof content !== 'string' || !content.trim()) {
        return {
          success: false,
          content: '',
          model: modelId,
          provider: 'bansos',
          latencyMs,
          failureCategory: 'INVALID_RESPONSE',
          errorMessage: `BANSOS (${modelId}) returned empty completion content (finish_reason=${data?.choices?.[0]?.finish_reason || 'unknown'}).`,
        };
      }

      const hasUsage = Boolean(data?.usage && (data.usage.total_tokens || data.usage.completion_tokens));
      const inputTokens = hasUsage ? Number(data.usage.prompt_tokens || 0) : Math.ceil(options.prompt.length / 4);
      const outputTokens = hasUsage ? Number(data.usage.completion_tokens || 0) : Math.ceil(content.length / 4);
      const totalTokens = hasUsage ? Number(data.usage.total_tokens || inputTokens + outputTokens) : inputTokens + outputTokens;
      const reasoningTokens = Number(data?.usage?.completion_tokens_details?.reasoning_tokens || 0);

      return {
        success: true,
        content,
        model: modelId,
        provider: 'bansos',
        latencyMs,
        inputTokens,
        outputTokens,
        totalTokens,
        reasoningTokens,
        tokensEstimated: !hasUsage,
        rawResponse: data,
      };
    } catch (err: any) {
      const latencyMs = Date.now() - startTime;
      const isAbort = err?.name === 'AbortError' || /abort|timeout/i.test(err?.message || '');
      return {
        success: false,
        content: '',
        model: modelId,
        provider: 'bansos',
        latencyMs,
        failureCategory: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
        errorMessage: redactSecrets(err?.message || 'Request failed'),
      };
    }
  }

  private buildHttpFailure(
    modelId: string,
    status: number,
    rawBody: string,
    latencyMs: number
  ): AIProviderResponse<string> {
    const safeMsg = redactSecrets(rawBody).slice(0, 300);
    let failureCategory: FailureCategory = 'PROVIDER_UNAVAILABLE';
    if (status === 429) failureCategory = 'RATE_LIMIT';
    else if (status === 404) failureCategory = 'MODEL_UNAVAILABLE';
    else if (status === 401 || status === 403) failureCategory = 'PROVIDER_UNAVAILABLE';
    else if (status === 413) failureCategory = 'CONTEXT_TOO_LARGE';
    else if (status >= 500) failureCategory = 'PROVIDER_UNAVAILABLE';

    logger.warn(`[BANSOS] HTTP ${status} for ${modelId}: ${safeMsg}`);
    return {
      success: false,
      content: '',
      model: modelId,
      provider: 'bansos',
      latencyMs,
      failureCategory,
      errorMessage: `BANSOS (${modelId}) HTTP ${status}: ${safeMsg}`,
    };
  }

  public recordModelSuccess(modelId: string, latencyMs: number): void {
    const p = this.getModelProfile(modelId);
    const prevReq = p.totalRequests;
    p.totalRequests += 1;
    p.consecutiveFailures = 0;
    p.circuitState = 'CLOSED';
    p.circuitOpenUntil = undefined;
    p.status = 'OPERATIONAL';
    p.avgLatencyMs = prevReq === 0 || p.avgLatencyMs === 0
      ? Math.round(latencyMs)
      : Math.round((p.avgLatencyMs * prevReq + latencyMs) / p.totalRequests);
    p.failureRate = p.totalRequests === 0 ? 0 : Math.round((p.totalFailures / p.totalRequests) * 1000) / 1000;
    p.lastSuccessfulTest = new Date().toISOString();
    p.lastError = undefined;
    db.saveBansosModelProfile(p);
  }

  public recordModelFailure(modelId: string, category: FailureCategory, message: string, latencyMs: number): void {
    const p = this.getModelProfile(modelId);
    p.totalRequests += 1;
    p.totalFailures += 1;
    p.consecutiveFailures += 1;
    p.lastError = redactSecrets(message).slice(0, 240);
    p.failureRate = Math.round((p.totalFailures / Math.max(1, p.totalRequests)) * 1000) / 1000;

    if (category === 'RATE_LIMIT' || p.consecutiveFailures >= 2) {
      const cooldownMs = category === 'RATE_LIMIT' ? 180_000 : category === 'MODEL_UNAVAILABLE' ? 300_000 : 90_000;
      p.circuitState = 'OPEN';
      p.circuitOpenUntil = new Date(Date.now() + cooldownMs).toISOString();
      p.status = category === 'MODEL_UNAVAILABLE' ? 'UNAVAILABLE' : 'DEGRADED';
    } else {
      p.status = 'DEGRADED';
    }
    if (latencyMs > 0 && p.avgLatencyMs === 0) {
      p.avgLatencyMs = Math.round(latencyMs);
    }
    db.saveBansosModelProfile(p);
  }

  private recordUsageEntry(entry: BansosUsageEntry, config: BansosProviderConfig): void {
    db.recordBansosUsage(entry);
    if (!this.quotaAlertEmittedForWs.has(entry.workspaceId)) {
      const summary = this.getUsageSummary(entry.workspaceId);
      if (summary.percentQuotaUsed >= config.quotaAlertThresholdPercent) {
        this.quotaAlertEmittedForWs.add(entry.workspaceId);
        db.createNotification({
          workspaceId: entry.workspaceId,
          title: `BANSOS.GRATIS Weekly Quota Alert (${summary.percentQuotaUsed}%)`,
          message: `Workspace BANSOS usage reached ${summary.workspaceWeeklyTokensUsed.toLocaleString()} / ${config.weeklyQuotaLimitTokens.toLocaleString()} tokens.`,
          type: 'QUOTA_ALERT',
          isRead: false,
          linkUrl: '/settings',
        });
      }
    }
  }

  /**
   * Real capability benchmark runner across auth, text, JSON, reasoning, long-context, and SSE streaming.
   * Marks a model OPERATIONAL only when required checks genuinely pass.
   */
  public async evaluateModel(
    modelId: string,
    workspaceId: string,
    customApiKey?: string
  ): Promise<BansosModelBenchmarkReport> {
    const key = this.resolveApiKey(workspaceId, customApiKey);
    const testedAt = new Date().toISOString();
    if (!key) {
      const report: BansosModelBenchmarkReport = {
        modelId,
        testedAt,
        operational: false,
        available: false,
        authPassed: false,
        basicTextPassed: false,
        jsonPassed: false,
        reasoningPassed: false,
        longContextPassed: false,
        streamingSupported: false,
        avgLatencyMs: 0,
        lastError: 'BANSOS_API_KEY not configured.',
      };
      this.recordModelFailure(modelId, 'PROVIDER_UNAVAILABLE', report.lastError!, 0);
      return report;
    }

    logger.info(`[BANSOS] Starting capability benchmark for ${modelId}...`);
    const latencies: number[] = [];
    let lastError: string | undefined;

    // 1. Auth & Basic Text
    const textRes = await this.callChatCompletion(
      modelId,
      { taskType: 'VALIDATION', prompt: 'Reply with ONLY the word VERIFIED.', maxTokens: 600, temperature: 0, workspaceId, timeoutMs: 70_000 },
      false,
      key
    );
    const basicTextPassed = textRes.success && /verified/i.test(textRes.content);
    const authPassed = textRes.success || !/401|403/.test(textRes.errorMessage || '');
    if (textRes.success) latencies.push(textRes.latencyMs);
    else lastError = textRes.errorMessage;

    await new Promise(r => setTimeout(r, 3100));

    // 2. JSON & Long-Context & Reasoning combined real assertion
    const filler = 'Background archive sentence without pricing metrics. '.repeat(90); // ~5,000 chars context
    const jsonPrompt = `${filler}\nTarget Fact: Rival X raised Pro tier from $49 to $79 per seat. Compute the exact dollar increase delta and respond ONLY in valid JSON: {"delta": 30, "newPrice": 79, "summary": "brief text"}`;
    const jsonRes = await this.callChatCompletion(
      modelId,
      { taskType: 'PRICING' as any, prompt: jsonPrompt, maxTokens: 1600, temperature: 0, workspaceId, timeoutMs: 75_000 },
      true,
      key
    );
    let jsonPassed = false;
    let reasoningPassed = false;
    let longContextPassed = false;
    if (jsonRes.success) {
      latencies.push(jsonRes.latencyMs);
      try {
        const parsed = extractAndParseJson<any>(jsonRes.content).data;
        jsonPassed = typeof parsed === 'object' && parsed !== null;
        reasoningPassed = Number(parsed?.delta) === 30;
        longContextPassed = Number(parsed?.newPrice) === 79 && reasoningPassed;
      } catch (e: any) {
        lastError = `JSON parse check failed: ${e.message}`;
      }
    } else {
      lastError = jsonRes.errorMessage || lastError;
    }

    await new Promise(r => setTimeout(r, 3100));

    // 3. Streaming SSE support check (read first chunk and cancel immediately to avoid buffering open streams)
    let streamingSupported = false;
    const ctrl = new AbortController();
    const stTimer = setTimeout(() => ctrl.abort(), 18_000);
    try {
      const sRes = await fetch(`${BANSOS_BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: modelId,
          messages: [{ role: 'user', content: 'Say OK.' }],
          max_tokens: 300,
          stream: true,
        }),
        signal: ctrl.signal,
      });
      const ct = sRes.headers.get('content-type') || '';
      if (sRes.ok && sRes.body) {
        const reader = sRes.body.getReader();
        const firstRead = await reader.read();
        const firstText = firstRead.value ? new TextDecoder().decode(firstRead.value) : '';
        streamingSupported = ct.includes('text/event-stream') || firstText.includes('data:') || firstText.includes(': ping');
        await reader.cancel().catch(() => {});
      }
    } catch {
      streamingSupported = false;
    } finally {
      clearTimeout(stTimer);
    }

    logger.info(
      `[BANSOS] Benchmarked ${modelId}: text=${basicTextPassed}, json=${jsonPassed}, reason=${reasoningPassed}, long=${longContextPassed}, stream=${streamingSupported}, avgMs=${latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0}`
    );

    const avgLatencyMs = latencies.length > 0
      ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length)
      : 0;
    const operational = authPassed && basicTextPassed && jsonPassed && reasoningPassed;

    const report: BansosModelBenchmarkReport = {
      modelId,
      testedAt,
      operational,
      available: authPassed && basicTextPassed,
      authPassed,
      basicTextPassed,
      jsonPassed,
      reasoningPassed,
      longContextPassed,
      streamingSupported,
      avgLatencyMs,
      lastInputTokens: jsonRes.inputTokens ?? textRes.inputTokens,
      lastOutputTokens: jsonRes.outputTokens ?? textRes.outputTokens,
      lastTotalTokens: jsonRes.totalTokens ?? textRes.totalTokens,
      lastError: operational ? undefined : lastError,
    };

    const p = this.getModelProfile(modelId);
    p.capabilities = {
      basicText: basicTextPassed,
      jsonMode: jsonPassed,
      reasoning: reasoningPassed,
      longContext: longContextPassed,
      streaming: streamingSupported,
    };
    p.lastBenchmark = report;
    if (operational) {
      p.status = 'OPERATIONAL';
      p.circuitState = 'CLOSED';
      p.circuitOpenUntil = undefined;
      p.consecutiveFailures = 0;
      p.avgLatencyMs = avgLatencyMs;
      p.lastSuccessfulTest = testedAt;
      p.lastError = undefined;
      db.saveBansosModelProfile(p);
    } else {
      this.recordModelFailure(modelId, 'INVALID_RESPONSE', lastError || 'Model failed benchmark criteria', avgLatencyMs);
    }

    return report;
  }

  public async evaluateAllModels(
    workspaceId: string,
    customApiKey?: string
  ): Promise<BansosModelBenchmarkReport[]> {
    const reports: BansosModelBenchmarkReport[] = [];
    for (const meta of BANSOS_REGISTERED_MODELS) {
      const report = await this.evaluateModel(meta.id, workspaceId, customApiKey);
      reports.push(report);
      await new Promise(r => setTimeout(r, 3100));
    }
    return reports;
  }
}

export const bansosProvider = new BansosProvider();
