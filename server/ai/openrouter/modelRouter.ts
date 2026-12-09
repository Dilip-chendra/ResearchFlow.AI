import {
  AITaskType,
  ModelCapabilityProfile,
  OpenRouterControlConfig,
  OpenRouterUsageSummary,
} from '../../../src/types/index';
import { freeModelRegistry, DECISION_CANDIDATE_MODELS, RegistryCapabilityFilter } from './registry';
import { openRouterProvider, OpenRouterDecisionQuestion } from '../providers/openrouterProvider';
import { dlNewProvider } from '../providers/dlNewProvider';
import { bansosProvider } from '../providers/bansosProvider';
import { geminiProvider } from '../providers/geminiProvider';
import { aiGateway } from '../gateway';
import { db } from '../../db/store';
import { logger } from '../../utils/logger';

export interface ModelRoutingDecision {
  taskType: AITaskType;
  workspaceId: string;
  userId: string;
  primaryModel: string | null;
  candidateChain: string[];
  endpointType: 'CHAT' | 'EMBEDDINGS' | 'RERANK' | 'DECISIONS';
  rejectedReasons: { modelId: string; reason: string }[];
  quotaRemainingDaily: number;
  quotaRemainingMonthly: number;
}

export class ModelRouter {
  /**
   * Checks daily & monthly OpenRouter request quota for a workspace (unbypassable server guard).
   */
  public checkWorkspaceQuota(workspaceId: string): {
    allowed: boolean;
    dailyUsed: number;
    dailyLimit: number;
    monthlyUsed: number;
    monthlyLimit: number;
    reason?: string;
  } {
    const globalCfg = freeModelRegistry.getControlConfig('GLOBAL');
    const wsCfg = db.getOpenRouterControlConfig(workspaceId);
    const dailyLimit = Math.min(globalCfg.dailyQuotaRequests, wsCfg?.dailyQuotaRequests ?? globalCfg.dailyQuotaRequests);
    const monthlyLimit = Math.min(globalCfg.monthlyQuotaRequests, wsCfg?.monthlyQuotaRequests ?? globalCfg.monthlyQuotaRequests);

    const now = new Date();
    const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).getTime();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).getTime();

    const entries = db.listOpenRouterUsage(workspaceId);
    const dailyUsed = entries.filter(e => new Date(e.timestamp).getTime() >= dayStart).length;
    const monthlyUsed = entries.filter(e => new Date(e.timestamp).getTime() >= monthStart).length;

    if (dailyUsed >= dailyLimit) {
      return {
        allowed: false,
        dailyUsed,
        dailyLimit,
        monthlyUsed,
        monthlyLimit,
        reason: `Daily OpenRouter quota reached (${dailyUsed}/${dailyLimit}).`,
      };
    }
    if (monthlyUsed >= monthlyLimit) {
      return {
        allowed: false,
        dailyUsed,
        dailyLimit,
        monthlyUsed,
        monthlyLimit,
        reason: `Monthly OpenRouter quota reached (${monthlyUsed}/${monthlyLimit}).`,
      };
    }

    return { allowed: true, dailyUsed, dailyLimit, monthlyUsed, monthlyLimit };
  }

  /**
   * Computes empirical, zero-fabrication usage summary for a workspace.
   */
  public getUsageSummary(workspaceId: string): OpenRouterUsageSummary {
    const quota = this.checkWorkspaceQuota(workspaceId);
    const entries = db.listOpenRouterUsage(workspaceId);

    const byModel = new Map<string, { requests: number; successes: number; latencySum: number; latencyCount: number; tokens: number }>();
    const byUser = new Map<string, { requests: number; tokens: number }>();

    let totalTokens = 0;
    let totalSuccesses = 0;
    let totalFailures = 0;
    let byokRequests = 0;
    let platformFreeRequests = 0;
    let platformPaidRequests = 0;
    let estimatedSpendUsd = 0;

    for (const e of entries) {
      totalTokens += e.totalTokens || 0;
      estimatedSpendUsd += e.estimatedCostUsd || 0;
      if (e.success) totalSuccesses++;
      else totalFailures++;
      if (e.billingSource === 'BYOK') byokRequests++;
      else if (e.billingSource === 'PLATFORM_PAID') platformPaidRequests++;
      else platformFreeRequests++;

      const m = byModel.get(e.modelId) || { requests: 0, successes: 0, latencySum: 0, latencyCount: 0, tokens: 0 };
      m.requests++;
      if (e.success) m.successes++;
      if (e.latencyMs > 0) {
        m.latencySum += e.latencyMs;
        m.latencyCount++;
      }
      m.tokens += e.totalTokens || 0;
      byModel.set(e.modelId, m);

      const u = byUser.get(e.userId) || { requests: 0, tokens: 0 };
      u.requests++;
      u.tokens += e.totalTokens || 0;
      byUser.set(e.userId, u);
    }

    return {
      workspaceId,
      dailyRequests: quota.dailyUsed,
      dailyQuotaLimit: quota.dailyLimit,
      monthlyRequests: quota.monthlyUsed,
      monthlyQuotaLimit: quota.monthlyLimit,
      totalTokens,
      totalSuccesses,
      totalFailures,
      byokRequests,
      platformFreeRequests,
      platformPaidRequests,
      estimatedSpendUsd: Math.round(estimatedSpendUsd * 1_000_000) / 1_000_000,
      perModelUsage: Array.from(byModel.entries()).map(([modelId, m]) => ({
        modelId,
        requests: m.requests,
        successRate: m.requests > 0 ? Math.round((m.successes / m.requests) * 1000) / 1000 : null,
        avgLatencyMs: m.latencyCount > 0 ? Math.round(m.latencySum / m.latencyCount) : null,
        tokens: m.tokens,
      })),
      perUserUsage: Array.from(byUser.entries()).map(([userId, u]) => ({
        userId,
        requests: u.requests,
        tokens: u.tokens,
      })),
    };
  }

  /**
   * Selects capability-verified OpenRouter candidates for any task, recording why incompatible models were skipped.
   */
  public resolveRoute(
    taskType: AITaskType,
    opts: {
      workspaceId?: string;
      userId?: string;
      preferredModel?: string;
      requiresVision?: boolean;
      requiresTools?: boolean;
      requiresStructuredOutput?: boolean;
      minContextWindow?: number;
      allowPaidInference?: boolean;
      endpointType?: 'CHAT' | 'EMBEDDINGS' | 'RERANK' | 'DECISIONS';
    } = {}
  ): ModelRoutingDecision {
    const workspaceId = opts.workspaceId || 'ws_default_prod';
    const userId = opts.userId || 'usr_system';
    const quota = this.checkWorkspaceQuota(workspaceId);
    const endpointType =
      opts.endpointType ||
      (taskType === 'EMBEDDING_GENERATION'
        ? 'EMBEDDINGS'
        : taskType === 'SEMANTIC_RERANKING'
          ? 'RERANK'
          : 'CHAT');

    const filter: RegistryCapabilityFilter = {
      endpointType,
      requiresVision: opts.requiresVision || taskType === 'VISION_ANALYSIS',
      requiresTools: opts.requiresTools || taskType === 'TOOL_ORCHESTRATION',
      requiresStructuredOutput: opts.requiresStructuredOutput,
      minContextWindow: opts.minContextWindow,
      allowPaidInference: opts.allowPaidInference,
    };

    const rejectedReasons: { modelId: string; reason: string }[] = [];
    if (opts.preferredModel) {
      const prefModel = freeModelRegistry.getModel(opts.preferredModel);
      if (prefModel && !freeModelRegistry.isModelCompatible(prefModel, filter)) {
        rejectedReasons.push({
          modelId: opts.preferredModel,
          reason: `Incompatible with endpoint=${endpointType} or constraints (status=${prefModel.availabilityStatus}, endpoint=${prefModel.endpointType})`,
        });
      }
    }

    const candidateChain = freeModelRegistry.getCandidateChainForTask(
      taskType,
      opts.preferredModel,
      filter,
      workspaceId
    );

    return {
      taskType,
      workspaceId,
      userId,
      primaryModel: candidateChain[0] || null,
      candidateChain,
      endpointType,
      rejectedReasons,
      quotaRemainingDaily: Math.max(0, quota.dailyLimit - quota.dailyUsed),
      quotaRemainingMonthly: Math.max(0, quota.monthlyLimit - quota.monthlyUsed),
    };
  }

  /**
   * Dispatches classification/scoring decisions to Perplexity Decider (/api/alpha/decisions) first,
   * automatically falling back to fast OpenRouter chat classification if Decider models are unavailable.
   */
  public async classifyWithDeciderOrFallback<T extends string>(params: {
    workspaceId?: string;
    userId?: string;
    stateText: string;
    questionKey: string;
    choices: Record<T, string>;
    scoreCriteria?: string[];
  }): Promise<{
    choice: T;
    probabilities: Record<string, number>;
    confidence: number;
    modelUsed: string;
    endpointUsed: 'DECISIONS' | 'CHAT' | 'HEURISTIC';
    latencyMs: number;
  }> {
    const startTime = Date.now();
    const wsId = params.workspaceId || 'ws_default_prod';
    const quota = this.checkWorkspaceQuota(wsId);

    if (quota.allowed && openRouterProvider.isConfigured(wsId)) {
      const questions: Record<string, OpenRouterDecisionQuestion> = {
        [params.questionKey]: {
          type: 'choice',
          criteria: params.choices,
        },
      };
      if (params.scoreCriteria && params.scoreCriteria.length > 0) {
        questions.relevance = {
          type: 'score',
          criteria: params.scoreCriteria,
        };
      }

      for (const deciderModel of DECISION_CANDIDATE_MODELS) {
        const profile = freeModelRegistry.getModel(deciderModel);
        if (profile && (profile.enabled === false || profile.health === 'QUARANTINED')) continue;

        const decRes = await openRouterProvider.evaluateDecision(deciderModel, params.stateText, questions, {
          workspaceId: wsId,
          userId: params.userId,
        });

        const ans = decRes.answers?.[params.questionKey];
        if (decRes.success && ans?.choice && ans.choice in params.choices) {
          return {
            choice: ans.choice as T,
            probabilities: ans.probabilities || { [ans.choice]: ans.confidence || 0.9 },
            confidence: Number(ans.confidence || 0.85),
            modelUsed: deciderModel,
            endpointUsed: 'DECISIONS',
            latencyMs: decRes.latencyMs,
          };
        }
      }

      // Secondary fallback: fast classification CHAT model (Liquid LFM / Nemotron Lightning / Gemma 4)
      const route = this.resolveRoute('FAST_CLASSIFICATION', { workspaceId: wsId, userId: params.userId });
      for (const chatModel of route.candidateChain.slice(0, 3)) {
        const prompt = `Classify the following text into EXACTLY ONE key from: ${Object.keys(params.choices).join(', ')}.
Definitions: ${JSON.stringify(params.choices)}
Text: """${params.stateText.slice(0, 2500)}"""
Return JSON only: {"choice":"<key>","confidence":0.85}`;
        const chatRes = await openRouterProvider.generateStructured<{ choice: T; confidence?: number }>(chatModel, {
          taskType: 'FAST_CLASSIFICATION',
          prompt,
          workspaceId: wsId,
          userId: params.userId,
          timeoutMs: 12000,
        });
        if (chatRes.success && chatRes.structuredData?.choice && chatRes.structuredData.choice in params.choices) {
          return {
            choice: chatRes.structuredData.choice,
            probabilities: { [chatRes.structuredData.choice]: chatRes.structuredData.confidence || 0.8 },
            confidence: Number(chatRes.structuredData.confidence || 0.8),
            modelUsed: chatModel,
            endpointUsed: 'CHAT',
            latencyMs: Date.now() - startTime,
          };
        }
      }
    }

    // Deterministic keyword score fallback if offline or quota exhausted
    const keys = Object.keys(params.choices) as T[];
    const lowerState = params.stateText.toLowerCase();
    let bestKey = keys[0];
    let bestHits = -1;
    for (const k of keys) {
      const descWords = `${k} ${params.choices[k]}`.toLowerCase().split(/\W+/).filter(w => w.length > 3);
      const hits = descWords.reduce((acc, w) => (lowerState.includes(w) ? acc + 1 : acc), 0);
      if (hits > bestHits) {
        bestHits = hits;
        bestKey = k;
      }
    }

    return {
      choice: bestKey,
      probabilities: { [bestKey]: 0.5 },
      confidence: 0.5,
      modelUsed: 'heuristic-classifier',
      endpointUsed: 'HEURISTIC',
      latencyMs: Date.now() - startTime,
    };
  }

  /**
   * Executes a verified tool-calling turn (e.g. scaledown/toolcall:free -> Muse Ember -> Flint).
   * Application validates tool name & arguments strictly before dispatching.
   */
  public async invokeVerifiedToolCall(params: {
    workspaceId?: string;
    userId?: string;
    prompt: string;
    tools: any[];
    toolChoice?: any;
  }): Promise<{
    success: boolean;
    modelUsed: string;
    toolName?: string;
    argumentsJson?: any;
    rawText?: string;
    latencyMs: number;
    error?: string;
  }> {
    const startTime = Date.now();
    const wsId = params.workspaceId || 'ws_default_prod';
    const route = this.resolveRoute('TOOL_ORCHESTRATION', {
      workspaceId: wsId,
      userId: params.userId,
      requiresTools: true,
    });

    for (const modelId of route.candidateChain) {
      const res = await openRouterProvider.generateText(modelId, {
        taskType: 'TOOL_ORCHESTRATION',
        prompt: params.prompt,
        tools: params.tools,
        toolChoice: params.toolChoice,
        requiresTools: true,
        workspaceId: wsId,
        userId: params.userId,
        timeoutMs: 18000,
      });

      if (!res.success) continue;

      const msg = res.rawResponse?.choices?.[0]?.message;
      const toolCall = Array.isArray(msg?.tool_calls) ? msg.tool_calls[0] : undefined;
      if (toolCall?.function?.name) {
        let parsedArgs: any = toolCall.function.arguments;
        try {
          parsedArgs = typeof parsedArgs === 'string' ? JSON.parse(parsedArgs) : parsedArgs;
        } catch {
          // Leave raw string if JSON malformed
        }
        return {
          success: true,
          modelUsed: modelId,
          toolName: toolCall.function.name,
          argumentsJson: parsedArgs,
          latencyMs: Date.now() - startTime,
        };
      }

      if (res.content) {
        return {
          success: true,
          modelUsed: modelId,
          rawText: res.content,
          latencyMs: Date.now() - startTime,
        };
      }
    }

    return {
      success: false,
      modelUsed: route.candidateChain[0] || 'none',
      latencyMs: Date.now() - startTime,
      error: 'All verified tool-calling models failed or returned no tool invocation.',
    };
  }

  /**
   * Lists candidate backup providers aligned with BYOK & Free-First Policy.
   */
  public getProviderPriorityOrder(workspaceId: string): {
    effectiveMode: 'MANAGED' | 'BYOK';
    freeModelFirst: boolean;
    activeProvider?: string;
    hasOpenRouter: boolean;
    hasDlNew: boolean;
    hasBansos: boolean;
    hasGemini: boolean;
  } {
    const wsCfg = db.getWorkspaceAIConfig(workspaceId);
    const control = freeModelRegistry.getControlConfig('GLOBAL');
    const mode = aiGateway.getEffectiveMode(workspaceId);
    return {
      effectiveMode: mode,
      freeModelFirst: control.freeModelFirst,
      activeProvider: wsCfg.activeProvider,
      hasOpenRouter: openRouterProvider.isConfigured(workspaceId),
      hasDlNew: dlNewProvider.isConfigured(workspaceId),
      hasBansos: bansosProvider.isConfigured(workspaceId),
      hasGemini: geminiProvider.isConfigured(),
    };
  }
}

export const modelRouter = new ModelRouter();
