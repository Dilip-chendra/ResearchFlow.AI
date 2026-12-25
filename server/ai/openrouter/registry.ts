import {
  AITaskType,
  FailureCategory,
  ModelCapabilityProfile,
  OpenRouterAvailabilityStatus,
  OpenRouterControlConfig,
  OpenRouterEndpointType,
} from '../../../src/types/index';
import { openRouterCatalog, SUPPLIED_OPENROUTER_MODELS } from './catalog';
import { db } from '../../db/store';
import { logger } from '../../utils/logger';

export interface RegistryCapabilityFilter {
  endpointType?: OpenRouterEndpointType;
  requiresVision?: boolean;
  requiresTools?: boolean;
  requiresStructuredOutput?: boolean;
  minContextWindow?: number;
  allowPaidInference?: boolean;
}

const DEFAULT_TASK_CANDIDATES: Partial<Record<AITaskType, string[]>> = {
  GENERAL_MARKET_ANALYSIS: [
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    'particle-ai/particle-1:free',
    'google/gemma-4-31b-it:free',
    'liquid/lfm-3-1.7b:free',
  ],
  COMPETITOR_SYNTHESIS: [
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
    'particle-ai/particle-1:free',
    'recursive/flint-v1.1:free',
    'google/gemma-4-31b-it:free',
  ],
  COMPLEX_REASONING: [
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    'openrouter/free',
    'google/gemma-4-26b-a4b-it:free',
    'recursive/flint-v1.1:free',
    'google/gemma-4-31b-it:free',
  ],
  FAST_CLASSIFICATION: [
    'liquid/lfm-3-1.7b:free',
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
    'nvidia/nemotron-3.5-lightning:free',
  ],
  AGENT_PLANNING: [
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
    'recursive/flint-v1.1:free',
    'particle-ai/particle-1:free',
    '~recursive/flint-latest:free',
  ],
  TOOL_ORCHESTRATION: [
    'scaledown/toolcall:free',
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
    'recursive/flint-v1.1:free',
  ],
  RESEARCH_SUMMARIZATION: [
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
    'liquid/lfm-3-1.7b:free',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    'particle-ai/particle-1:free',
  ],
  VISION_ANALYSIS: [
    'nvidia/nemotron-3.5-super-vl:free',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    'google/gemma-4-31b-it:free',
    'particle-ai/particle-1:free',
    'openrouter/free',
  ],
  EMBEDDING_GENERATION: [
    'nvidia/nemotron-3.5-embed-1b:free',
    'nvidia/nemotron-3.5-embed-8b:free',
  ],
  SEMANTIC_RERANKING: [
    'nvidia/nemotron-3.5-rerank-8b:free',
  ],
  CUSTOMER_CLUSTERING: [
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
    'liquid/lfm-3-1.7b:free',
    'particle-ai/particle-1:free',
  ],
  PRODUCT_GAP_ANALYSIS: [
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    'recursive/flint-v1.1:free',
    'google/gemma-4-31b-it:free',
  ],
  RESEARCH_EXTRACTION: [
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
    'liquid/lfm-3-1.7b:free',
    'nvidia/nemotron-3.5-lightning:free',
    'particle-ai/particle-1:free',
  ],
  EXTRACTION: [
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
    'liquid/lfm-3-1.7b:free',
    'nvidia/nemotron-3.5-lightning:free',
  ],
  EVIDENCE_NORMALIZATION: [
    'liquid/lfm-3-1.7b:free',
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
    'nvidia/nemotron-3.5-lightning:free',
  ],
  CONFLICT_ANALYSIS: [
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    'recursive/flint-v1.1:free',
  ],
  INTELLIGENCE_SYNTHESIS: [
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    'particle-ai/particle-1:free',
    'recursive/flint-v1.1:free',
  ],
  SYNTHESIS: [
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
    'particle-ai/particle-1:free',
    'recursive/flint-v1.1:free',
  ],
  CAMPAIGN_STRATEGY: [
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
    'particle-ai/particle-1:free',
    'recursive/flint-v1.1:free',
    'google/gemma-4-31b-it:free',
  ],
  CONTENT_GENERATION: [
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
    'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    'particle-ai/particle-1:free',
  ],
  EXECUTIVE_SUMMARY: [
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
    'liquid/lfm-3-1.7b:free',
    'google/gemma-4-31b-it:free',
  ],
  TASK_IDENTIFICATION: [
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
    'liquid/lfm-3-1.7b:free',
    'nvidia/nemotron-3.5-lightning:free',
  ],
  STRUCTURED_REPAIR: [
    'liquid/lfm-3-1.7b:free',
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
    'recursive/flint-v1.1:free',
  ],
  VALIDATION: [
    'liquid/lfm-3-1.7b:free',
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
    'nvidia/nemotron-3.5-lightning:free',
  ],
  EVALUATION: [
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
    'recursive/flint-v1.1:free',
    'liquid/lfm-3-1.7b:free',
  ],
  QUALITY_EVALUATION: [
    'google/gemma-4-26b-a4b-it:free',
    'openrouter/free',
    'liquid/lfm-3-1.7b:free',
    'google/gemma-4-31b-it:free',
  ],
};

export const DECISION_CANDIDATE_MODELS = [
  'perplexity/pplx-decider-flash-v1.3:free',
  '~perplexity/pplx-decider-flash-latest:free',
  'perplexity/pplx-decider-v1.3:free',
];

export class FreeModelRegistry {
  private models: Map<string, ModelCapabilityProfile> = new Map();
  private readonly MAX_CONSECUTIVE_FAILURES = 3;

  constructor() {
    this.init();
  }

  public init(): void {
    const cached = openRouterCatalog.getCachedFreeModels();
    for (const m of cached) {
      this.models.set(m.id, { ...m });
    }
    // Guarantee every supplied model is always present
    for (const supplied of SUPPLIED_OPENROUTER_MODELS) {
      if (!this.models.has(supplied.id)) {
        this.models.set(supplied.id, { ...supplied });
      }
    }
    this.syncDisabledFromGlobalConfig();
  }

  private syncDisabledFromGlobalConfig(): void {
    const globalCfg = this.getControlConfig('GLOBAL');
    const disabled = new Set(globalCfg.disabledModels || []);
    for (const m of this.models.values()) {
      m.enabled = !disabled.has(m.id);
      if (disabled.has(m.id)) {
        m.availabilityStatus = 'DISABLED';
        m.productionEligible = false;
      }
    }
  }

  public getDefaultControlConfig(scopeId = 'GLOBAL'): OpenRouterControlConfig {
    return {
      scopeId,
      freeModelFirst: true,
      allowPaidInference: false,
      maxConcurrency: 4,
      defaultTimeoutMs: 18000,
      dailyQuotaRequests: 500,
      monthlyQuotaRequests: 10000,
      activeEmbeddingModel: 'nvidia/nemotron-3.5-embed-1b:free',
      activeRerankModel: 'nvidia/nemotron-3.5-rerank-8b:free',
      disabledModels: [],
      preferredTaskModels: { ...DEFAULT_TASK_CANDIDATES },
      fallbackOrder: [
        'meta/muse-ember-1.1:free',
        'recursive/flint-v1.1:free',
        'nvidia/nemotron-3.5-lightning:free',
        'nvidia/nemotron-3-ultra-550b-a55b:free',
        'google/gemma-4-26b-a4b-it:free',
        'google/gemma-4-31b-it:free',
        'openrouter/free',
      ],
      updatedAt: new Date().toISOString(),
    };
  }

  public getControlConfig(scopeId = 'GLOBAL'): OpenRouterControlConfig {
    const stored = db.getOpenRouterControlConfig(scopeId);
    if (stored) return stored;
    return this.getDefaultControlConfig(scopeId);
  }

  public updateControlConfig(scopeId: string, updates: Partial<OpenRouterControlConfig>): OpenRouterControlConfig {
    const current = this.getControlConfig(scopeId);
    const merged: OpenRouterControlConfig = {
      ...current,
      ...updates,
      scopeId,
      preferredTaskModels: {
        ...current.preferredTaskModels,
        ...(updates.preferredTaskModels || {}),
      },
      fallbackOrder: Array.isArray(updates.fallbackOrder) ? updates.fallbackOrder : current.fallbackOrder,
      disabledModels: Array.isArray(updates.disabledModels) ? updates.disabledModels : current.disabledModels,
      maxConcurrency: Math.max(1, Math.min(16, Number(updates.maxConcurrency ?? current.maxConcurrency))),
      defaultTimeoutMs: Math.max(3000, Math.min(90000, Number(updates.defaultTimeoutMs ?? current.defaultTimeoutMs))),
      updatedAt: new Date().toISOString(),
    };

    db.saveOpenRouterControlConfig(merged);
    if (scopeId === 'GLOBAL') {
      const disabled = new Set(merged.disabledModels);
      for (const model of this.models.values()) {
        const isEnabled = !disabled.has(model.id);
        model.enabled = isEnabled;
        if (!isEnabled) {
          model.availabilityStatus = 'DISABLED';
          model.productionEligible = false;
        } else if (model.availabilityStatus === 'DISABLED') {
          model.availabilityStatus = model.totalSuccesses > 0 ? 'VALIDATED' : 'CATALOG_ONLY';
          model.productionEligible = model.free || merged.allowPaidInference;
        }
      }
    }
    return merged;
  }

  public setModelEnabled(modelId: string, enabled: boolean): ModelCapabilityProfile | undefined {
    const globalCfg = this.getControlConfig('GLOBAL');
    const disabledSet = new Set(globalCfg.disabledModels || []);
    if (enabled) disabledSet.delete(modelId);
    else disabledSet.add(modelId);
    this.updateControlConfig('GLOBAL', { disabledModels: Array.from(disabledSet) });
    return this.models.get(modelId);
  }

  public getAllModels(): ModelCapabilityProfile[] {
    this.checkQuarantineExpirations();
    return Array.from(this.models.values());
  }

  public getSuppliedModels(): ModelCapabilityProfile[] {
    this.checkQuarantineExpirations();
    const ids = new Set(SUPPLIED_OPENROUTER_MODELS.map(m => m.id));
    return Array.from(this.models.values()).filter(m => ids.has(m.id));
  }

  public getModel(id: string): ModelCapabilityProfile | undefined {
    this.checkQuarantineExpirations();
    return this.models.get(id);
  }

  public getModelsByEndpoint(endpointType: OpenRouterEndpointType): ModelCapabilityProfile[] {
    this.checkQuarantineExpirations();
    return Array.from(this.models.values()).filter(m => (m.endpointType || 'CHAT') === endpointType);
  }

  public updateCatalog(profiles: ModelCapabilityProfile[]): void {
    const globalCfg = this.getControlConfig('GLOBAL');
    const disabled = new Set(globalCfg.disabledModels || []);
    for (const p of profiles) {
      const existing = this.models.get(p.id);
      const isEnabled = !disabled.has(p.id);
      if (existing) {
        this.models.set(p.id, {
          ...p,
          enabled: isEnabled,
          health: existing.health,
          availabilityStatus: !isEnabled
            ? 'DISABLED'
            : existing.availabilityStatus && existing.availabilityStatus !== 'CATALOG_ONLY'
              ? existing.availabilityStatus
              : p.availabilityStatus || 'CATALOG_ONLY',
          toolCallingVerified: existing.toolCallingVerified ?? p.toolCallingVerified,
          structuredOutputVerified: existing.structuredOutputVerified ?? p.structuredOutputVerified,
          quarantinedUntil: existing.quarantinedUntil,
          consecutiveFailures: existing.consecutiveFailures,
          totalRequests: existing.totalRequests,
          totalSuccesses: existing.totalSuccesses,
          totalFailures: existing.totalFailures || 0,
          reliabilityScore: existing.reliabilityScore ?? null,
          avgLatencyMs: existing.avgLatencyMs,
          recentErrors: existing.recentErrors,
          lastError: existing.lastError,
        });
      } else {
        this.models.set(p.id, {
          ...p,
          enabled: isEnabled,
          availabilityStatus: !isEnabled ? 'DISABLED' : p.availabilityStatus || 'CATALOG_ONLY',
        });
      }
    }
  }

  private checkQuarantineExpirations(): void {
    const now = Date.now();
    for (const model of this.models.values()) {
      if (model.health === 'QUARANTINED' && model.quarantinedUntil) {
        const expires = new Date(model.quarantinedUntil).getTime();
        if (now >= expires) {
          logger.info(`Quarantine expired for ${model.id}. Restoring to HEALTHY for next check.`);
          model.health = 'HEALTHY';
          model.quarantinedUntil = undefined;
          model.consecutiveFailures = 0;
          if (model.enabled !== false && model.availabilityStatus === 'RATE_LIMITED') {
            model.availabilityStatus = model.totalSuccesses > 0 ? 'VALIDATED' : 'CATALOG_ONLY';
          }
        }
      }
    }
  }

  public recordSuccess(
    modelId: string,
    latencyMs: number,
    verifiedMeta?: { toolCallingVerified?: boolean; structuredOutputVerified?: boolean; embeddingDimension?: number }
  ): void {
    let model = this.models.get(modelId);
    if (!model) {
      model = {
        id: modelId,
        canonicalId: modelId,
        name: modelId,
        provider: 'openrouter',
        category: 'GENERAL_AGENT',
        endpointType: 'CHAT',
        contextWindow: 64000,
        supportsStructuredOutput: true,
        supportsJsonSchema: true,
        reasoningLevel: 'MEDIUM',
        free: modelId.endsWith(':free') || modelId === 'openrouter/free',
        health: 'HEALTHY',
        availabilityStatus: 'VALIDATED',
        productionEligible: true,
        enabled: true,
        lastHealthCheck: new Date().toISOString(),
        consecutiveFailures: 0,
        totalRequests: 0,
        totalSuccesses: 0,
        totalFailures: 0,
        reliabilityScore: null,
        avgLatencyMs: 0,
        pricing: { prompt: 0, completion: 0 },
        strengths: ['dynamic'],
      };
      this.models.set(modelId, model);
    }

    const prevReq = model.totalRequests;
    model.health = 'HEALTHY';
    model.availabilityStatus = model.enabled === false ? 'DISABLED' : 'VALIDATED';
    model.consecutiveFailures = 0;
    model.quarantinedUntil = undefined;
    model.totalRequests += 1;
    model.totalSuccesses += 1;
    model.reliabilityScore = Math.round((model.totalSuccesses / model.totalRequests) * 1000) / 1000;
    model.lastHealthCheck = new Date().toISOString();
    model.lastError = undefined;
    model.avgLatencyMs = prevReq === 0 || model.avgLatencyMs === 0
      ? Math.round(latencyMs)
      : Math.round((model.avgLatencyMs * 0.75) + (latencyMs * 0.25));

    if (verifiedMeta?.toolCallingVerified) model.toolCallingVerified = true;
    if (verifiedMeta?.structuredOutputVerified) model.structuredOutputVerified = true;
    if (verifiedMeta?.embeddingDimension) model.embeddingDimension = verifiedMeta.embeddingDimension;
  }

  public recordFailure(
    modelId: string,
    failureCategory: FailureCategory = 'UNKNOWN',
    reason?: string
  ): void {
    const model = this.models.get(modelId);
    if (!model) return;

    const now = new Date().toISOString();
    model.totalRequests += 1;
    model.totalFailures = (model.totalFailures || 0) + 1;
    model.consecutiveFailures += 1;
    model.reliabilityScore = Math.round((model.totalSuccesses / model.totalRequests) * 1000) / 1000;
    model.lastHealthCheck = now;
    model.lastError = (reason || failureCategory).slice(0, 220);
    model.recentErrors = [
      { timestamp: now, category: failureCategory, message: model.lastError },
      ...(model.recentErrors || []),
    ].slice(0, 8);

    if (failureCategory === 'MODEL_UNAVAILABLE' || model.consecutiveFailures >= this.MAX_CONSECUTIVE_FAILURES) {
      model.health = 'QUARANTINED';
      model.availabilityStatus = failureCategory === 'MODEL_UNAVAILABLE' ? 'UNSUPPORTED' : 'DEGRADED' as any;
      if (failureCategory === 'RATE_LIMIT') model.availabilityStatus = 'RATE_LIMITED';
      model.quarantinedUntil = new Date(Date.now() + 15 * 60 * 1000).toISOString();
      logger.warn(`Model ${modelId} quarantined for 15m (${failureCategory}): ${model.lastError}`);
    } else if (failureCategory === 'RATE_LIMIT') {
      model.health = 'QUARANTINED';
      model.availabilityStatus = 'RATE_LIMITED';
      model.quarantinedUntil = new Date(Date.now() + 60 * 1000).toISOString();
      logger.warn(`Model ${modelId} cooled down 60s due to upstream 429 rate limit.`);
    } else {
      model.health = 'DEGRADED';
    }
  }

  public resetModelHealth(modelId?: string): void {
    const targets = modelId ? [this.models.get(modelId)].filter(Boolean) as ModelCapabilityProfile[] : Array.from(this.models.values());
    for (const model of targets) {
      model.health = 'HEALTHY';
      model.quarantinedUntil = undefined;
      model.consecutiveFailures = 0;
      if (model.enabled === false) {
        model.availabilityStatus = 'DISABLED';
      } else {
        model.availabilityStatus = model.totalSuccesses > 0 ? 'VALIDATED' : 'CATALOG_ONLY';
      }
    }
  }

  public isModelCompatible(model: ModelCapabilityProfile, filter: RegistryCapabilityFilter = {}): boolean {
    if (model.enabled === false) return false;
    if (model.health === 'QUARANTINED' || model.health === 'OFFLINE') return false;
    if (model.availabilityStatus === 'UNSUPPORTED' || model.availabilityStatus === 'DISABLED') return false;

    const targetEndpoint = filter.endpointType || 'CHAT';
    if ((model.endpointType || 'CHAT') !== targetEndpoint) return false;

    // Never allow paid inference unless explicitly authorized
    if (!model.free && !filter.allowPaidInference) return false;

    if (filter.requiresVision) {
      const mods = model.inputModalities || [];
      if (!mods.includes('image') && !mods.includes('video')) return false;
    }

    if (filter.requiresTools) {
      if (!model.supportsToolCalling) return false;
    }

    if (filter.requiresStructuredOutput && targetEndpoint === 'CHAT') {
      // Allow verified response_format models, OR scaledown only when tools aren't banned
      // Note: strict JSON mode models must advertise supportsStructuredOutput unless parser/repair handles JSON text
      if (filter.endpointType === 'CHAT' && model.id === 'scaledown/toolcall:free' && !filter.requiresTools) {
        return false;
      }
    }

    if (filter.minContextWindow && model.contextWindow < filter.minContextWindow) {
      return false;
    }

    return true;
  }

  /**
   * Resolves capability-verified candidate chain for a given task and endpoint.
   */
  public getCandidateChainForTask(
    taskType: AITaskType,
    preferredModel?: string,
    filter: RegistryCapabilityFilter = {},
    workspaceId?: string
  ): string[] {
    this.checkQuarantineExpirations();
    const globalCfg = this.getControlConfig('GLOBAL');
    const wsCfg = workspaceId ? db.getOpenRouterControlConfig(workspaceId) : undefined;
    const effectiveFilter: RegistryCapabilityFilter = {
      endpointType: filter.endpointType || (
        taskType === 'EMBEDDING_GENERATION'
          ? 'EMBEDDINGS'
          : taskType === 'SEMANTIC_RERANKING'
            ? 'RERANK'
            : 'CHAT'
      ),
      ...filter,
      // Workspace override cannot enable paid inference if global policy forbids it
      allowPaidInference: Boolean(filter.allowPaidInference && globalCfg.allowPaidInference),
    };

    const candidates: string[] = [];
    const pushIfCompatible = (id?: string) => {
      if (!id || candidates.includes(id)) return;
      const m = this.models.get(id);
      if (m && this.isModelCompatible(m, effectiveFilter)) {
        candidates.push(id);
      }
    };

    // 1. User / caller explicitly preferred model (if compatible!)
    pushIfCompatible(preferredModel);

    // 2. Workspace task overrides -> Global task overrides -> Default task assignments
    const wsTaskList = wsCfg?.preferredTaskModels?.[taskType] || [];
    const globalTaskList = globalCfg.preferredTaskModels?.[taskType] || [];
    const defaultTaskList = DEFAULT_TASK_CANDIDATES[taskType] || [];

    for (const id of [...wsTaskList, ...globalTaskList, ...defaultTaskList]) {
      pushIfCompatible(id);
    }

    // 3. Configured fallback order
    for (const id of globalCfg.fallbackOrder || []) {
      pushIfCompatible(id);
    }

    // 4. Score remaining compatible models dynamically
    const compatibleAll = Array.from(this.models.values())
      .filter(m => this.isModelCompatible(m, effectiveFilter))
      .sort((a, b) => this.calculateTaskScore(b, taskType) - this.calculateTaskScore(a, taskType));

    for (const m of compatibleAll) {
      pushIfCompatible(m.id);
      if (candidates.length >= 6) break;
    }

    // 5. Universal fallback auto-router for CHAT tasks
    if (effectiveFilter.endpointType === 'CHAT') {
      pushIfCompatible('openrouter/free');
    }

    return candidates;
  }

  private calculateTaskScore(model: ModelCapabilityProfile, taskType: AITaskType): number {
    let score = 100;
    if (model.free) score += 30;
    if (model.availabilityStatus === 'VALIDATED') score += 45;
    if (model.totalRequests > 0) {
      score += (model.totalSuccesses / model.totalRequests) * 40;
    }
    if (model.avgLatencyMs > 0 && model.avgLatencyMs < 1500) score += 15;
    if (model.taskSuitability?.includes(taskType)) score += 35;

    switch (taskType) {
      case 'COMPLEX_REASONING':
      case 'CONFLICT_ANALYSIS':
      case 'INTELLIGENCE_SYNTHESIS':
      case 'PRODUCT_GAP_ANALYSIS':
        if (model.reasoningLevel === 'HIGH') score += 40;
        break;
      case 'FAST_CLASSIFICATION':
      case 'RESEARCH_EXTRACTION':
      case 'EVIDENCE_NORMALIZATION':
        if (model.strengths.includes('fast-extraction') || model.strengths.includes('ultra-fast')) score += 35;
        break;
      case 'VISION_ANALYSIS':
        if (model.inputModalities?.includes('image')) score += 50;
        break;
      case 'TOOL_ORCHESTRATION':
        if (model.supportsToolCalling) score += 45;
        break;
      default:
        break;
    }

    if (model.health === 'DEGRADED') score -= 60;
    return score;
  }
}

export const freeModelRegistry = new FreeModelRegistry();
