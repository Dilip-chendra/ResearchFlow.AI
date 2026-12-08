import {
  AITaskType,
  DlNewModelId,
  DlNewModelMetadata,
  DlNewRateLimitState,
  FailureCategory,
} from '../../../src/types/index';
import { AIProvider, AIProviderRequestOptions, AIProviderResponse } from '../types';
import { extractAndParseJson } from '../../utils/jsonParser';
import { decryptSecret, redactSecrets } from '../security/cryptoVault';
import { db } from '../../db/store';
import { logger } from '../../utils/logger';

export const DL_NEW_BASE_URL = 'https://api.dl.new/v1';
export const DL_NEW_DEFAULT_MODEL: DlNewModelId = 'deepseek/deepseek-v4.1-flash-1017';
const DEFAULT_TIMEOUT_MS = 45_000;

export const DL_NEW_MODELS: DlNewModelMetadata[] = [
  {
    id: 'deepseek/deepseek-v4.1-flash-1017',
    label: 'DeepSeek V4.1 Flash (Default • Free Tier)',
    shortLabel: 'DeepSeek V4.1 Flash',
    tierLabel: 'Free • Default',
    description: 'Default free-tier fast general research, analysis, and rapid synthesis model.',
    isDefault: true,
    recommendedTasks: ['RESEARCH_EXTRACTION', 'EXTRACTION', 'VALIDATION', 'GENERAL'],
  },
  {
    id: 'moonshotai/kimi-k3.1-pro',
    label: 'Kimi K3.1 Pro (Complex Reasoning)',
    shortLabel: 'Kimi K3.1 Pro',
    tierLabel: 'Reasoning',
    description: 'Complex reasoning, deep synthesis, and multi-document analysis.',
    isDefault: false,
    recommendedTasks: ['INTELLIGENCE_SYNTHESIS', 'CONFLICT_ANALYSIS', 'CAMPAIGN_STRATEGY', 'SYNTHESIS'],
  },
  {
    id: 'z-ai/glm-5.3-flash',
    label: 'GLM 5.3 Flash (Structured Extraction)',
    shortLabel: 'GLM 5.3 Flash',
    tierLabel: 'Extraction',
    description: 'Structured JSON extraction and fast evidence summarization.',
    isDefault: false,
    recommendedTasks: ['EVIDENCE_NORMALIZATION', 'EXECUTIVE_SUMMARY', 'STRUCTURED_REPAIR', 'RESEARCH_EXTRACTION'],
  },
  {
    id: 'tencent/hy4-flash',
    label: 'Hy4 Flash (High-Throughput)',
    shortLabel: 'Hy4 Flash',
    tierLabel: 'Lightweight',
    description: 'High-throughput lightweight classification and fast verification tasks.',
    isDefault: false,
    recommendedTasks: ['TASK_IDENTIFICATION', 'QUALITY_EVALUATION', 'EVALUATION', 'VALIDATION'],
  },
];

const DL_NEW_TASK_ROUTING: Partial<Record<AITaskType, DlNewModelId[]>> = {
  RESEARCH_EXTRACTION: ['deepseek/deepseek-v4.1-flash-1017', 'z-ai/glm-5.3-flash', 'moonshotai/kimi-k3.1-pro'],
  EXTRACTION: ['deepseek/deepseek-v4.1-flash-1017', 'z-ai/glm-5.3-flash', 'tencent/hy4-flash'],
  EVIDENCE_NORMALIZATION: ['z-ai/glm-5.3-flash', 'deepseek/deepseek-v4.1-flash-1017', 'tencent/hy4-flash'],
  CONFLICT_ANALYSIS: ['moonshotai/kimi-k3.1-pro', 'deepseek/deepseek-v4.1-flash-1017', 'z-ai/glm-5.3-flash'],
  INTELLIGENCE_SYNTHESIS: ['moonshotai/kimi-k3.1-pro', 'deepseek/deepseek-v4.1-flash-1017', 'z-ai/glm-5.3-flash'],
  SYNTHESIS: ['moonshotai/kimi-k3.1-pro', 'deepseek/deepseek-v4.1-flash-1017', 'z-ai/glm-5.3-flash'],
  CAMPAIGN_STRATEGY: ['moonshotai/kimi-k3.1-pro', 'deepseek/deepseek-v4.1-flash-1017', 'z-ai/glm-5.3-flash'],
  CONTENT_GENERATION: ['deepseek/deepseek-v4.1-flash-1017', 'moonshotai/kimi-k3.1-pro', 'z-ai/glm-5.3-flash'],
  EXECUTIVE_SUMMARY: ['z-ai/glm-5.3-flash', 'deepseek/deepseek-v4.1-flash-1017', 'moonshotai/kimi-k3.1-pro'],
  TASK_IDENTIFICATION: ['tencent/hy4-flash', 'deepseek/deepseek-v4.1-flash-1017', 'z-ai/glm-5.3-flash'],
  VALIDATION: ['deepseek/deepseek-v4.1-flash-1017', 'tencent/hy4-flash', 'z-ai/glm-5.3-flash'],
  EVALUATION: ['tencent/hy4-flash', 'deepseek/deepseek-v4.1-flash-1017', 'moonshotai/kimi-k3.1-pro'],
  QUALITY_EVALUATION: ['tencent/hy4-flash', 'z-ai/glm-5.3-flash', 'deepseek/deepseek-v4.1-flash-1017'],
  STRUCTURED_REPAIR: ['z-ai/glm-5.3-flash', 'deepseek/deepseek-v4.1-flash-1017', 'tencent/hy4-flash'],
};

export interface DlNewStreamEvent {
  type: 'delta' | 'notice' | 'done' | 'rate_limit' | 'error';
  content?: string;
  reasoning?: string;
  model?: string;
  latencyMs?: number;
  resetAtUtc?: string;
  code?: string;
  error?: string;
  message?: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

/**
 * Computes the upcoming Monday 00:00:00.000Z weekly reset timestamp for dl.new quotas.
 */
export function computeNextMondayUtcResetIso(now: Date = new Date()): string {
  const day = now.getUTCDay(); // 0=Sun, 1=Mon, ...
  const daysUntilMonday = (8 - day) % 7 || 7;
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysUntilMonday, 0, 0, 0, 0)
  ).toISOString();
}

export function buildWeeklyPauseMessage(modelId: string, resetAtUtc: string, upstreamDetail?: string): string {
  const detail = upstreamDetail ? ` (${redactSecrets(upstreamDetail).slice(0, 140)})` : '';
  return `dl.new weekly rate limit reached (HTTP 429) on ${modelId}${detail}. Switch models or fallback providers, or wait until the Monday 00:00 UTC reset (${resetAtUtc}).`;
}

export function stripDlNewPlanNotice(text: string): { cleanText: string; planNotice?: string } {
  const match = text.match(/^(\[dl\.new\][^\r\n]+)\r?\n\r?\n([\s\S]*)$/);
  if (!match) {
    return { cleanText: text };
  }
  return {
    planNotice: match[1].trim(),
    cleanText: match[2],
  };
}

export class DlNewProvider implements AIProvider {
  public readonly name = 'dl_new' as const;
  private weeklyPauses: Map<string, DlNewRateLimitState> = new Map();

  public isRegisteredModel(modelId: string): boolean {
    return DL_NEW_MODELS.some(m => m.id === modelId);
  }

  public getModels(): DlNewModelMetadata[] {
    return DL_NEW_MODELS.map(m => ({ ...m }));
  }

  /**
   * Resolves DL_NEW API key strictly on server side (per-workspace BYOK -> DL_NEW_API_KEY env).
   */
  public resolveApiKey(workspaceId?: string, customApiKey?: string): string | undefined {
    if (customApiKey && customApiKey.trim().length > 5) {
      return customApiKey.trim();
    }
    if (workspaceId) {
      const byok = db.getBYOKKey(workspaceId, 'DL_NEW');
      if (byok && byok.isActive) {
        try {
          const plain = decryptSecret(byok.encryptedKey);
          if (plain && plain.trim().length > 5) return plain.trim();
        } catch (err: any) {
          logger.warn(`[dl.new] Failed decrypting workspace BYOK key (${workspaceId}): ${redactSecrets(err.message)}`);
        }
      }
    }
    const envKey = process.env.DL_NEW_API_KEY;
    return envKey && envKey.trim().length > 5 ? envKey.trim() : undefined;
  }

  public isConfigured(workspaceId?: string): boolean {
    return Boolean(this.resolveApiKey(workspaceId));
  }

  public isModelPaused(modelId: string): DlNewRateLimitState | null {
    const state = this.weeklyPauses.get(modelId);
    if (!state || !state.paused) return null;
    if (Date.now() >= new Date(state.resetAtUtc).getTime()) {
      this.weeklyPauses.delete(modelId);
      return null;
    }
    return state;
  }

  public markModelWeeklyPaused(
    modelId: string,
    resetAtUtc?: string,
    upstreamDetail?: string
  ): DlNewRateLimitState {
    const resolvedReset = resetAtUtc || computeNextMondayUtcResetIso();
    const state: DlNewRateLimitState = {
      modelId,
      paused: true,
      pausedAt: new Date().toISOString(),
      resetAtUtc: resolvedReset,
      message: buildWeeklyPauseMessage(modelId, resolvedReset, upstreamDetail),
    };
    this.weeklyPauses.set(modelId, state);
    return state;
  }

  public clearWeeklyPause(modelId?: string): void {
    if (modelId) {
      this.weeklyPauses.delete(modelId);
    } else {
      this.weeklyPauses.clear();
    }
  }

  public getRateLimitStates(): DlNewRateLimitState[] {
    const now = Date.now();
    const nextReset = computeNextMondayUtcResetIso();
    return DL_NEW_MODELS.map(model => {
      const existing = this.weeklyPauses.get(model.id);
      if (existing && now < new Date(existing.resetAtUtc).getTime()) {
        return existing;
      }
      if (existing) {
        this.weeklyPauses.delete(model.id);
      }
      return {
        modelId: model.id,
        paused: false,
        resetAtUtc: nextReset,
        message: 'Operational',
      };
    });
  }

  public getCandidateChainForTask(
    workspaceId: string,
    taskType: AITaskType,
    preferredModel?: string
  ): string[] {
    if (!this.isConfigured(workspaceId)) return [];
    const taskModels = DL_NEW_TASK_ROUTING[taskType] || [DL_NEW_DEFAULT_MODEL];
    const wsConfig = db.getWorkspaceAIConfig(workspaceId);
    const activePref =
      preferredModel && this.isRegisteredModel(preferredModel)
        ? preferredModel
        : wsConfig.activeProvider === 'DL_NEW' &&
            wsConfig.activeModel &&
            this.isRegisteredModel(wsConfig.activeModel)
          ? wsConfig.activeModel
          : undefined;

    const combined = Array.from(
      new Set([
        ...(activePref ? [activePref] : []),
        ...taskModels,
        ...DL_NEW_MODELS.map(m => m.id),
      ])
    ).filter(id => this.isRegisteredModel(id));

    return combined.filter(id => !this.isModelPaused(id));
  }

  public async healthCheck(
    customApiKey?: string,
    modelId: string = DL_NEW_DEFAULT_MODEL
  ): Promise<{ healthy: boolean; latencyMs: number; error?: string; code?: string; resetAtUtc?: string }> {
    const resolvedModel = this.isRegisteredModel(modelId) ? modelId : DL_NEW_DEFAULT_MODEL;
    const key = this.resolveApiKey(undefined, customApiKey);
    if (!key) {
      return { healthy: false, latencyMs: 0, error: 'DL_NEW_API_KEY not configured on server' };
    }

    const res = await this.generateText(
      resolvedModel,
      {
        taskType: 'VALIDATION',
        prompt: 'Reply ONLY with OK',
        temperature: 0,
        maxTokens: 350,
        timeoutMs: 25_000,
      },
      key
    );

    if (res.success && res.content.trim().length > 0) {
      return { healthy: true, latencyMs: res.latencyMs };
    }

    const pause = this.isModelPaused(resolvedModel);
    return {
      healthy: false,
      latencyMs: res.latencyMs,
      error: res.errorMessage || 'dl.new health check failed',
      code: res.failureCategory === 'RATE_LIMIT' ? 'DL_NEW_WEEKLY_RATE_LIMIT' : undefined,
      resetAtUtc: pause?.resetAtUtc,
    };
  }

  public async generateText(
    modelId: string,
    options: AIProviderRequestOptions,
    customApiKey?: string
  ): Promise<AIProviderResponse<string>> {
    return this.executeChatCompletion(modelId || DL_NEW_DEFAULT_MODEL, options, false, customApiKey);
  }

  public async generateStructured<T>(
    modelId: string,
    options: AIProviderRequestOptions,
    customApiKey?: string
  ): Promise<AIProviderResponse<T>> {
    const res = await this.executeChatCompletion(modelId || DL_NEW_DEFAULT_MODEL, options, true, customApiKey);
    if (!res.success) {
      return { ...res, structuredData: undefined };
    }

    try {
      const parsed = extractAndParseJson<T>(res.content);
      return {
        ...res,
        structuredData: parsed.data,
        repaired: parsed.repaired,
      };
    } catch (err: any) {
      return {
        ...res,
        structuredData: undefined,
        success: false,
        failureCategory: 'INVALID_RESPONSE',
        errorMessage: `dl.new (${res.model}) returned unparseable JSON: ${redactSecrets(err.message)}`,
      };
    }
  }

  /**
   * Streams chat/research responses directly from https://api.dl.new/v1/chat/completions (stream: true).
   */
  public async *streamChatCompletion(
    modelId: string,
    options: AIProviderRequestOptions,
    customApiKey?: string
  ): AsyncGenerator<DlNewStreamEvent, void, unknown> {
    const resolvedModel = modelId || DL_NEW_DEFAULT_MODEL;
    const paused = this.isModelPaused(resolvedModel);
    if (paused) {
      yield {
        type: 'rate_limit',
        model: resolvedModel,
        code: 'DL_NEW_WEEKLY_RATE_LIMIT',
        resetAtUtc: paused.resetAtUtc,
        error: paused.message,
      };
      return;
    }

    const key = this.resolveApiKey(options.workspaceId, customApiKey);
    if (!key) {
      yield {
        type: 'error',
        model: resolvedModel,
        error: 'DL_NEW_API_KEY is not configured on the server.',
      };
      return;
    }

    const startTime = Date.now();
    const timeoutMs = options.timeoutMs ?? 90_000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const messages: Array<{ role: string; content: string }> = [];
    if (options.systemInstruction) {
      messages.push({ role: 'system', content: options.systemInstruction });
    }
    messages.push({ role: 'user', content: options.prompt });

    try {
      const response = await fetch(`${DL_NEW_BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: resolvedModel,
          messages,
          temperature: options.temperature ?? 0.3,
          max_tokens: Math.max(2400, options.maxTokens ?? 3200),
          stream: true,
        }),
        signal: controller.signal,
      });

      if (response.status === 429) {
        const rawErr = await response.text().catch(() => '');
        const resetAtUtc = this.parseResetTimestampFromHeaders(response.headers) || computeNextMondayUtcResetIso();
        const pauseState = this.markModelWeeklyPaused(resolvedModel, resetAtUtc, rawErr);
        yield {
          type: 'rate_limit',
          model: resolvedModel,
          code: 'DL_NEW_WEEKLY_RATE_LIMIT',
          resetAtUtc: pauseState.resetAtUtc,
          error: pauseState.message,
        };
        return;
      }

      if (!response.ok || !response.body) {
        const rawErr = await response.text().catch(() => response.statusText);
        yield {
          type: 'error',
          model: resolvedModel,
          error: `dl.new HTTP ${response.status}: ${redactSecrets(rawErr).slice(0, 240)}`,
        };
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let leadingBuffer = '';
      let noticeChecked = false;
      let latestUsage: DlNewStreamEvent['usage'] | undefined;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line || !line.startsWith('data:')) continue;
          const payloadStr = line.slice(5).trim();
          if (payloadStr === '[DONE]') continue;

          try {
            const chunk: any = JSON.parse(payloadStr);
            if (chunk?.usage) {
              latestUsage = {
                promptTokens: Number(chunk.usage.prompt_tokens || 0),
                completionTokens: Number(chunk.usage.completion_tokens || 0),
                totalTokens: Number(chunk.usage.total_tokens || 0),
              };
            }
            const delta = chunk?.choices?.[0]?.delta;
            const reasoningPiece = typeof delta?.reasoning === 'string' ? delta.reasoning : undefined;
            const contentPiece = typeof delta?.content === 'string' ? delta.content : '';

            if (contentPiece) {
              if (!noticeChecked) {
                leadingBuffer += contentPiece;
                if (leadingBuffer.startsWith('[dl.new]')) {
                  const sepIdx = leadingBuffer.indexOf('\n\n');
                  if (sepIdx !== -1) {
                    const noticeText = leadingBuffer.slice(0, sepIdx).trim();
                    const rest = leadingBuffer.slice(sepIdx + 2);
                    noticeChecked = true;
                    yield { type: 'notice', message: noticeText, model: resolvedModel };
                    if (rest) yield { type: 'delta', content: rest, model: resolvedModel };
                  }
                } else if (!leadingBuffer.startsWith('[') || leadingBuffer.length >= 9) {
                  noticeChecked = true;
                  yield { type: 'delta', content: leadingBuffer, model: resolvedModel };
                  leadingBuffer = '';
                }
              } else {
                yield { type: 'delta', content: contentPiece, model: resolvedModel };
              }
            } else if (reasoningPiece) {
              yield { type: 'delta', content: '', reasoning: reasoningPiece, model: resolvedModel };
            }
          } catch {
            // Skip malformed SSE frame without crashing stream
          }
        }
      }

      if (!noticeChecked && leadingBuffer) {
        const stripped = stripDlNewPlanNotice(leadingBuffer);
        if (stripped.planNotice) {
          yield { type: 'notice', message: stripped.planNotice, model: resolvedModel };
        }
        if (stripped.cleanText) {
          yield { type: 'delta', content: stripped.cleanText, model: resolvedModel };
        }
      }

      yield {
        type: 'done',
        model: resolvedModel,
        latencyMs: Date.now() - startTime,
        usage: latestUsage,
      };
    } catch (err: any) {
      const isAbort = err?.name === 'AbortError' || /abort|timeout/i.test(err?.message || '');
      yield {
        type: 'error',
        model: resolvedModel,
        error: isAbort
          ? `dl.new stream timed out after ${timeoutMs}ms.`
          : redactSecrets(err?.message || 'Streaming error'),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  private async executeChatCompletion(
    modelId: string,
    options: AIProviderRequestOptions,
    preferJsonMode: boolean,
    customApiKey?: string
  ): Promise<AIProviderResponse<string>> {
    const resolvedModel = modelId || DL_NEW_DEFAULT_MODEL;
    const paused = this.isModelPaused(resolvedModel);
    if (paused) {
      return {
        success: false,
        content: '',
        model: resolvedModel,
        provider: 'dl_new',
        latencyMs: 0,
        failureCategory: 'RATE_LIMIT',
        errorMessage: paused.message,
      };
    }

    const key = this.resolveApiKey(options.workspaceId, customApiKey);
    if (!key) {
      return {
        success: false,
        content: '',
        model: resolvedModel,
        provider: 'dl_new',
        latencyMs: 0,
        failureCategory: 'PROVIDER_UNAVAILABLE',
        errorMessage: 'DL_NEW_API_KEY is not configured.',
      };
    }

    const startTime = Date.now();
    const systemText = [
      options.systemInstruction || '',
      preferJsonMode ? 'Reply ONLY with raw valid JSON text. Never invoke tools or function calls.' : '',
    ]
      .filter(Boolean)
      .join(' ')
      .trim();

    const messages: Array<{ role: string; content: string }> = [];
    if (systemText) messages.push({ role: 'system', content: systemText });
    messages.push({ role: 'user', content: options.prompt });

    const maxTokens = Math.max(preferJsonMode ? 2400 : 900, options.maxTokens ?? 2800);
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const expectsArray =
      /\[\s*\{/s.test(options.prompt.slice(-1200)) ||
      options.taskType === 'RESEARCH_EXTRACTION' ||
      options.taskType === 'TASK_IDENTIFICATION';
    const useJsonObjectFormat = preferJsonMode && !expectsArray;

    const doFetch = async (includeResponseFormat: boolean) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const payload: Record<string, any> = {
          model: resolvedModel,
          messages,
          temperature: options.temperature ?? 0.2,
          max_tokens: maxTokens,
        };
        if (includeResponseFormat) {
          payload.response_format = { type: 'json_object' };
        }
        return await fetch(`${DL_NEW_BASE_URL}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${key}`,
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }
    };

    try {
      let response = await doFetch(useJsonObjectFormat);
      if (!response.ok && response.status === 400 && useJsonObjectFormat) {
        const errTxt = await response.text().catch(() => '');
        if (/response_format|json_object|unsupported/i.test(errTxt)) {
          response = await doFetch(false);
        } else {
          return this.buildHttpFailure(resolvedModel, response.status, errTxt, Date.now() - startTime);
        }
      }

      const latencyMs = Date.now() - startTime;
      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        const resetAtUtc = response.status === 429 ? this.parseResetTimestampFromHeaders(response.headers) : undefined;
        return this.buildHttpFailure(resolvedModel, response.status, errBody, latencyMs, resetAtUtc);
      }

      const data: any = await response.json();
      const rawContent = data?.choices?.[0]?.message?.content;
      if (!rawContent || typeof rawContent !== 'string' || !rawContent.trim()) {
        return {
          success: false,
          content: '',
          model: resolvedModel,
          provider: 'dl_new',
          latencyMs,
          failureCategory: 'INVALID_RESPONSE',
          errorMessage: `dl.new (${resolvedModel}) returned empty completion content.`,
        };
      }

      const { cleanText, planNotice } = stripDlNewPlanNotice(rawContent);
      const hasUsage = Boolean(data?.usage && (data.usage.total_tokens || data.usage.completion_tokens));
      const inputTokens = hasUsage ? Number(data.usage.prompt_tokens || 0) : Math.ceil(options.prompt.length / 4);
      const outputTokens = hasUsage ? Number(data.usage.completion_tokens || 0) : Math.ceil(cleanText.length / 4);
      const totalTokens = hasUsage ? Number(data.usage.total_tokens || inputTokens + outputTokens) : inputTokens + outputTokens;

      return {
        success: true,
        content: cleanText,
        model: resolvedModel,
        provider: 'dl_new',
        latencyMs,
        inputTokens,
        outputTokens,
        totalTokens,
        tokensEstimated: !hasUsage,
        rawResponse: planNotice ? { ...data, planNotice } : data,
      };
    } catch (err: any) {
      const latencyMs = Date.now() - startTime;
      const isAbort = err?.name === 'AbortError' || /abort|timeout/i.test(err?.message || '');
      return {
        success: false,
        content: '',
        model: resolvedModel,
        provider: 'dl_new',
        latencyMs,
        failureCategory: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
        errorMessage: redactSecrets(err?.message || 'dl.new request failed'),
      };
    }
  }

  private buildHttpFailure(
    modelId: string,
    status: number,
    rawBody: string,
    latencyMs: number,
    headerResetIso?: string
  ): AIProviderResponse<string> {
    const safeMsg = redactSecrets(rawBody).slice(0, 280);
    if (status === 429) {
      const pause = this.markModelWeeklyPaused(modelId, headerResetIso || computeNextMondayUtcResetIso(), safeMsg);
      logger.warn(`[dl.new] HTTP 429 weekly pause triggered for ${modelId} (reset ${pause.resetAtUtc}): ${safeMsg}`);
      return {
        success: false,
        content: '',
        model: modelId,
        provider: 'dl_new',
        latencyMs,
        failureCategory: 'RATE_LIMIT',
        errorMessage: pause.message,
      };
    }

    let failureCategory: FailureCategory = 'PROVIDER_UNAVAILABLE';
    if (status === 404) failureCategory = 'MODEL_UNAVAILABLE';
    else if (status === 413) failureCategory = 'CONTEXT_TOO_LARGE';

    logger.warn(`[dl.new] HTTP ${status} for ${modelId}: ${safeMsg}`);
    return {
      success: false,
      content: '',
      model: modelId,
      provider: 'dl_new',
      latencyMs,
      failureCategory,
      errorMessage: `dl.new (${modelId}) HTTP ${status}: ${safeMsg}`,
    };
  }

  private parseResetTimestampFromHeaders(headers: Headers): string | undefined {
    const retryAfter = headers.get('retry-after');
    if (retryAfter) {
      const secs = Number(retryAfter);
      if (!Number.isNaN(secs) && secs > 0) {
        return new Date(Date.now() + secs * 1000).toISOString();
      }
      const parsedDate = Date.parse(retryAfter);
      if (!Number.isNaN(parsedDate)) {
        return new Date(parsedDate).toISOString();
      }
    }
    const rateReset = headers.get('x-ratelimit-reset');
    if (rateReset) {
      const epochNum = Number(rateReset);
      if (!Number.isNaN(epochNum) && epochNum > 0) {
        const ms = epochNum < 10_000_000_000 ? epochNum * 1000 : epochNum;
        return new Date(ms).toISOString();
      }
    }
    return undefined;
  }
}

export const dlNewProvider = new DlNewProvider();
