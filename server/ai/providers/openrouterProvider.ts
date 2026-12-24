import { AIProvider, AIProviderRequestOptions, AIProviderResponse } from '../types';
import { FailureCategory, OpenRouterEndpointType } from '../../../src/types/index';
import { freeModelRegistry } from '../openrouter/registry';
import { extractAndParseJson } from '../../utils/jsonParser';
import { decryptSecret, redactSecrets } from '../security/cryptoVault';
import { db } from '../../db/store';
import { logger } from '../../utils/logger';
import { isZeroPaidPolicyEnforced } from '../../policy/zeroPaidPolicy';

export const OPENROUTER_BASE_URL = process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1';
export const OPENROUTER_DECISIONS_URL = 'https://openrouter.ai/api/alpha/decisions';

export interface OpenRouterDecisionQuestion {
  type: 'choice' | 'score';
  criteria: Record<string, string> | string[];
}

export interface OpenRouterDecisionResponse {
  success: boolean;
  model: string;
  canonicalModel?: string;
  latencyMs: number;
  answers?: Record<string, any>;
  errorMessage?: string;
  failureCategory?: FailureCategory;
}

export interface OpenRouterEmbeddingResponse {
  success: boolean;
  model: string;
  canonicalModel?: string;
  dimension: number;
  embeddings: number[][];
  latencyMs: number;
  totalTokens?: number;
  errorMessage?: string;
  failureCategory?: FailureCategory;
}

export interface OpenRouterRerankResponse {
  success: boolean;
  model: string;
  latencyMs: number;
  results: { index: number; relevanceScore: number; documentText: string }[];
  totalTokens?: number;
  errorMessage?: string;
  failureCategory?: FailureCategory;
}

export class OpenRouterProvider implements AIProvider {
  public readonly name = 'openrouter' as const;
  private activeRequests = 0;
  private freeDailyExhaustedByKey = new Map<string, number>();

  private resolveApiKey(workspaceId?: string, customKey?: string): { key?: string; isByok: boolean } {
    if (customKey && customKey.trim().length > 5) {
      return { key: customKey.trim(), isByok: true };
    }
    if (workspaceId) {
      const byok = db.getBYOKKey(workspaceId, 'OPENROUTER');
      if (byok && byok.isActive) {
        try {
          const plain = decryptSecret(byok.encryptedKey);
          if (plain && plain.trim().length > 5) {
            return { key: plain.trim(), isByok: true };
          }
        } catch (err: any) {
          logger.warn(`[OpenRouter] BYOK decrypt failed for workspace ${workspaceId}: ${redactSecrets(err.message)}`);
        }
      }
    }
    const envKey = process.env.OPENROUTER_API_KEY;
    return {
      key: envKey && envKey.trim().length > 5 ? envKey.trim() : undefined,
      isByok: false,
    };
  }

  public isConfigured(workspaceId?: string): boolean {
    return Boolean(this.resolveApiKey(workspaceId).key);
  }

  private async acquireConcurrencySlot(): Promise<void> {
    const maxConc = freeModelRegistry.getControlConfig('GLOBAL').maxConcurrency || 4;
    const deadline = Date.now() + 8000;
    while (this.activeRequests >= maxConc && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 60));
    }
    this.activeRequests++;
  }

  private releaseConcurrencySlot(): void {
    this.activeRequests = Math.max(0, this.activeRequests - 1);
  }

  private recordUsage(params: {
    workspaceId?: string;
    userId?: string;
    modelId: string;
    canonicalId?: string;
    endpointType: OpenRouterEndpointType;
    taskType: string;
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
    costUsd?: number;
    isByok: boolean;
    isFreeModel: boolean;
    success: boolean;
    latencyMs: number;
    errorCategory?: string;
    errorMessage?: string;
  }): void {
    const wsId = params.workspaceId || 'ws_default_prod';
    const inTok = params.inputTokens || 0;
    const outTok = params.outputTokens || 0;
    const tot = params.totalTokens || inTok + outTok;

    db.recordOpenRouterUsage({
      id: `oru_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
      workspaceId: wsId,
      userId: params.userId || 'usr_system',
      modelId: params.modelId,
      canonicalId: params.canonicalId,
      endpointType: params.endpointType,
      taskType: params.taskType,
      inputTokens: inTok,
      outputTokens: outTok,
      totalTokens: tot,
      estimatedCostUsd: params.costUsd || 0,
      billingSource: params.isByok
        ? 'BYOK'
        : params.isFreeModel
          ? 'PLATFORM_FREE'
          : 'PLATFORM_PAID',
      success: params.success,
      latencyMs: params.latencyMs,
      errorCategory: params.errorCategory,
      errorMessage: params.errorMessage ? redactSecrets(params.errorMessage).slice(0, 200) : undefined,
    });
  }

  private enforcePaidGuard(modelId: string, isByok: boolean, allowPaid?: boolean): string | null {
    const profile = freeModelRegistry.getModel(modelId);
    const isFree = profile ? profile.free : (modelId.endsWith(':free') || modelId === 'openrouter/free');
    if (isFree) return null;

    if (isZeroPaidPolicyEnforced() && !isByok) {
      return `Zero-Paid policy blocked paid OpenRouter model "${modelId}". Configure a free model or workspace BYOK key.`;
    }
    const globalCfg = freeModelRegistry.getControlConfig('GLOBAL');
    if (!globalCfg.allowPaidInference && !isByok) {
      return `Paid OpenRouter model "${modelId}" blocked: platform paid inference is disabled and no workspace BYOK key is active.`;
    }
    if (!allowPaid && !isByok) {
      return `Paid OpenRouter model "${modelId}" blocked: request did not explicitly authorize paid inference.`;
    }
    return null;
  }

  public async generateText(
    modelId: string,
    options: AIProviderRequestOptions,
    customApiKey?: string
  ): Promise<AIProviderResponse<string>> {
    return this.callOpenRouter(modelId, options, false, customApiKey);
  }

  public async generateStructured<T>(
    modelId: string,
    options: AIProviderRequestOptions,
    customApiKey?: string
  ): Promise<AIProviderResponse<T>> {
    // If caller supplied scaledown/toolcall:free (supports tools, not response_format), invoke via tool_calls cleanly
    const profile = freeModelRegistry.getModel(modelId);
    const useToolExtraction =
      modelId === 'scaledown/toolcall:free' ||
      Boolean(options.tools && options.tools.length > 0 && profile?.supportsToolCalling);

    const response = await this.callOpenRouter(
      modelId,
      {
        ...options,
        ...(useToolExtraction && !options.tools
          ? {
              tools: [
                {
                  type: 'function',
                  function: {
                    name: 'submit_structured_output',
                    description: 'Submit the valid JSON response object/payload for the task.',
                    parameters: {
                      type: 'object',
                      properties: {
                        payload: { type: 'object', description: 'Complete structured JSON result' },
                      },
                      required: ['payload'],
                    },
                  },
                },
              ],
              toolChoice: { type: 'function', function: { name: 'submit_structured_output' } },
            }
          : {}),
      },
      !useToolExtraction,
      customApiKey
    );

    if (!response.success) {
      return response as unknown as AIProviderResponse<T>;
    }

    try {
      const parsed = extractAndParseJson<any>(response.content);
      const unwrapped =
        useToolExtraction && parsed.data && typeof parsed.data === 'object' && 'payload' in parsed.data
          ? parsed.data.payload
          : parsed.data;
      return {
        ...response,
        structuredData: unwrapped as T,
        repaired: parsed.repaired,
      };
    } catch (err: any) {
      freeModelRegistry.recordFailure(modelId, 'SCHEMA_FAILURE', err.message);
      return {
        ...response,
        structuredData: undefined,
        success: false,
        failureCategory: 'SCHEMA_FAILURE',
        errorMessage: `JSON parse failed: ${redactSecrets(err.message)}`,
      };
    }
  }

  public async healthCheck(
    apiKey?: string,
    modelId = 'openrouter/free'
  ): Promise<{ healthy: boolean; latencyMs: number; error?: string }> {
    const resolved = this.resolveApiKey(undefined, apiKey);
    if (!resolved.key) {
      return { healthy: false, latencyMs: 0, error: 'OPENROUTER_API_KEY is not configured.' };
    }
    const start = Date.now();
    try {
      const authRes = await fetch(`${OPENROUTER_BASE_URL}/auth/key`, {
        headers: { Authorization: `Bearer ${resolved.key}` },
        signal: AbortSignal.timeout(10000),
      });
      const latencyMs = Date.now() - start;
      if (!authRes.ok) {
        const errText = await authRes.text().catch(() => '');
        return {
          healthy: false,
          latencyMs,
          error: `OpenRouter authentication rejected (${authRes.status}): ${redactSecrets(errText).slice(0, 180)}`,
        };
      }
      return { healthy: true, latencyMs };
    } catch (e: any) {
      return { healthy: false, latencyMs: Date.now() - start, error: redactSecrets(e.message) };
    }
  }

  /**
   * Native OpenRouter /api/v1/embeddings endpoint for nemotron-3.5-embed-1b / embed-8b.
   */
  public async generateEmbeddings(
    modelId: string,
    inputs: string[],
    options: { workspaceId?: string; userId?: string; customApiKey?: string; timeoutMs?: number } = {}
  ): Promise<OpenRouterEmbeddingResponse> {
    const profile = freeModelRegistry.getModel(modelId);
    if (profile && profile.endpointType && profile.endpointType !== 'EMBEDDINGS') {
      return {
        success: false,
        model: modelId,
        dimension: 0,
        embeddings: [],
        latencyMs: 0,
        failureCategory: 'MODEL_UNAVAILABLE',
        errorMessage: `Model ${modelId} has endpointType=${profile.endpointType}, incompatible with /embeddings.`,
      };
    }

    const { key: apiKey, isByok } = this.resolveApiKey(options.workspaceId, options.customApiKey);
    if (!apiKey) {
      return {
        success: false,
        model: modelId,
        dimension: 0,
        embeddings: [],
        latencyMs: 0,
        failureCategory: 'PROVIDER_UNAVAILABLE',
        errorMessage: 'OPENROUTER_API_KEY is not configured.',
      };
    }

    const paidErr = this.enforcePaidGuard(modelId, isByok, false);
    if (paidErr) {
      return {
        success: false,
        model: modelId,
        dimension: 0,
        embeddings: [],
        latencyMs: 0,
        failureCategory: 'PROVIDER_UNAVAILABLE',
        errorMessage: paidErr,
      };
    }

    const startTime = Date.now();
    await this.acquireConcurrencySlot();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs || 25000);

    try {
      const res = await fetch(`${OPENROUTER_BASE_URL}/embeddings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'HTTP-Referer': 'https://researchflow.ai',
          'X-Title': 'ResearchFlow AI',
        },
        body: JSON.stringify({ model: modelId, input: inputs }),
        signal: controller.signal,
      });

      const latencyMs = Date.now() - startTime;
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const cat = this.categorizeHttpError(res.status, errText);
        freeModelRegistry.recordFailure(modelId, cat, errText);
        this.recordUsage({
          workspaceId: options.workspaceId,
          userId: options.userId,
          modelId,
          endpointType: 'EMBEDDINGS',
          taskType: 'EMBEDDING_GENERATION',
          isByok,
          isFreeModel: true,
          success: false,
          latencyMs,
          errorCategory: cat,
          errorMessage: errText,
        });
        return {
          success: false,
          model: modelId,
          dimension: 0,
          embeddings: [],
          latencyMs,
          failureCategory: cat,
          errorMessage: `OpenRouter embeddings HTTP ${res.status}: ${redactSecrets(errText).slice(0, 200)}`,
        };
      }

      const json: any = await res.json();
      const sorted = Array.isArray(json?.data)
        ? [...json.data].sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
        : [];
      const vectors: number[][] = sorted
        .map((item: any) => (Array.isArray(item?.embedding) ? item.embedding : null))
        .filter(Boolean);

      if (vectors.length === 0 || vectors[0].length === 0) {
        freeModelRegistry.recordFailure(modelId, 'INVALID_RESPONSE', 'Empty embedding vectors');
        return {
          success: false,
          model: modelId,
          dimension: 0,
          embeddings: [],
          latencyMs,
          failureCategory: 'INVALID_RESPONSE',
          errorMessage: 'OpenRouter returned zero embedding vectors.',
        };
      }

      const dimension = vectors[0].length;
      const tokens = Number(json?.usage?.total_tokens || 0);
      freeModelRegistry.recordSuccess(modelId, latencyMs, { embeddingDimension: dimension });
      this.recordUsage({
        workspaceId: options.workspaceId,
        userId: options.userId,
        modelId,
        canonicalId: json?.model,
        endpointType: 'EMBEDDINGS',
        taskType: 'EMBEDDING_GENERATION',
        inputTokens: tokens,
        totalTokens: tokens,
        costUsd: Number(json?.usage?.cost || 0),
        isByok,
        isFreeModel: true,
        success: true,
        latencyMs,
      });

      return {
        success: true,
        model: modelId,
        canonicalModel: json?.model,
        dimension,
        embeddings: vectors,
        latencyMs,
        totalTokens: tokens,
      };
    } catch (err: any) {
      const latencyMs = Date.now() - startTime;
      const cat: FailureCategory = err?.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK_ERROR';
      freeModelRegistry.recordFailure(modelId, cat, err.message);
      return {
        success: false,
        model: modelId,
        dimension: 0,
        embeddings: [],
        latencyMs,
        failureCategory: cat,
        errorMessage: redactSecrets(err.message),
      };
    } finally {
      clearTimeout(timeoutId);
      this.releaseConcurrencySlot();
    }
  }

  /**
   * Native OpenRouter /api/v1/rerank endpoint for nvidia/nemotron-3.5-rerank-8b:free.
   */
  public async rerankDocuments(
    modelId: string,
    query: string,
    documents: string[],
    topN = 10,
    options: { workspaceId?: string; userId?: string; customApiKey?: string; timeoutMs?: number } = {}
  ): Promise<OpenRouterRerankResponse> {
    if (documents.length === 0) {
      return { success: true, model: modelId, latencyMs: 0, results: [] };
    }

    const { key: apiKey, isByok } = this.resolveApiKey(options.workspaceId, options.customApiKey);
    if (!apiKey) {
      return {
        success: false,
        model: modelId,
        latencyMs: 0,
        results: [],
        failureCategory: 'PROVIDER_UNAVAILABLE',
        errorMessage: 'OPENROUTER_API_KEY is not configured.',
      };
    }

    const paidErr = this.enforcePaidGuard(modelId, isByok, false);
    if (paidErr) {
      return {
        success: false,
        model: modelId,
        latencyMs: 0,
        results: [],
        failureCategory: 'PROVIDER_UNAVAILABLE',
        errorMessage: paidErr,
      };
    }

    const startTime = Date.now();
    await this.acquireConcurrencySlot();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs || 18000);

    try {
      const res = await fetch(`${OPENROUTER_BASE_URL}/rerank`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'HTTP-Referer': 'https://researchflow.ai',
          'X-Title': 'ResearchFlow AI',
        },
        body: JSON.stringify({
          model: modelId,
          query,
          documents,
          top_n: Math.min(topN, documents.length),
        }),
        signal: controller.signal,
      });

      const latencyMs = Date.now() - startTime;
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const cat = this.categorizeHttpError(res.status, errText);
        freeModelRegistry.recordFailure(modelId, cat, errText);
        this.recordUsage({
          workspaceId: options.workspaceId,
          userId: options.userId,
          modelId,
          endpointType: 'RERANK',
          taskType: 'SEMANTIC_RERANKING',
          isByok,
          isFreeModel: true,
          success: false,
          latencyMs,
          errorCategory: cat,
          errorMessage: errText,
        });
        return {
          success: false,
          model: modelId,
          latencyMs,
          results: [],
          failureCategory: cat,
          errorMessage: `OpenRouter rerank HTTP ${res.status}: ${redactSecrets(errText).slice(0, 200)}`,
        };
      }

      const json: any = await res.json();
      const rawResults = Array.isArray(json?.results) ? json.results : [];
      const mapped = rawResults.map((r: any) => ({
        index: Number(r.index),
        relevanceScore: Number(r.relevance_score ?? r.score ?? 0),
        documentText: String(r?.document?.text || documents[Number(r.index)] || ''),
      }));

      const tokens = Number(json?.usage?.total_tokens || 0);
      freeModelRegistry.recordSuccess(modelId, latencyMs);
      this.recordUsage({
        workspaceId: options.workspaceId,
        userId: options.userId,
        modelId,
        canonicalId: json?.model,
        endpointType: 'RERANK',
        taskType: 'SEMANTIC_RERANKING',
        inputTokens: tokens,
        totalTokens: tokens,
        costUsd: Number(json?.usage?.cost || 0),
        isByok,
        isFreeModel: true,
        success: true,
        latencyMs,
      });

      return {
        success: true,
        model: modelId,
        latencyMs,
        results: mapped,
        totalTokens: tokens,
      };
    } catch (err: any) {
      const latencyMs = Date.now() - startTime;
      const cat: FailureCategory = err?.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK_ERROR';
      freeModelRegistry.recordFailure(modelId, cat, err.message);
      return {
        success: false,
        model: modelId,
        latencyMs,
        results: [],
        failureCategory: cat,
        errorMessage: redactSecrets(err.message),
      };
    } finally {
      clearTimeout(timeoutId);
      this.releaseConcurrencySlot();
    }
  }

  /**
   * Native OpenRouter /api/alpha/decisions endpoint for perplexity/pplx-decider* models.
   */
  public async evaluateDecision(
    modelId: string,
    state: string,
    questions: Record<string, OpenRouterDecisionQuestion>,
    options: { workspaceId?: string; userId?: string; customApiKey?: string; timeoutMs?: number } = {}
  ): Promise<OpenRouterDecisionResponse> {
    const { key: apiKey, isByok } = this.resolveApiKey(options.workspaceId, options.customApiKey);
    if (!apiKey) {
      return {
        success: false,
        model: modelId,
        latencyMs: 0,
        failureCategory: 'PROVIDER_UNAVAILABLE',
        errorMessage: 'OPENROUTER_API_KEY is not configured.',
      };
    }

    const paidErr = this.enforcePaidGuard(modelId, isByok, false);
    if (paidErr) {
      return {
        success: false,
        model: modelId,
        latencyMs: 0,
        failureCategory: 'PROVIDER_UNAVAILABLE',
        errorMessage: paidErr,
      };
    }

    const startTime = Date.now();
    await this.acquireConcurrencySlot();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs || 15000);

    try {
      const res = await fetch(OPENROUTER_DECISIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'HTTP-Referer': 'https://researchflow.ai',
          'X-Title': 'ResearchFlow AI',
        },
        body: JSON.stringify({ model: modelId, state, questions }),
        signal: controller.signal,
      });

      const latencyMs = Date.now() - startTime;
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        const cat = this.categorizeHttpError(res.status, errText);
        freeModelRegistry.recordFailure(modelId, cat, errText);
        this.recordUsage({
          workspaceId: options.workspaceId,
          userId: options.userId,
          modelId,
          endpointType: 'DECISIONS',
          taskType: 'FAST_CLASSIFICATION',
          isByok,
          isFreeModel: true,
          success: false,
          latencyMs,
          errorCategory: cat,
          errorMessage: errText,
        });
        return {
          success: false,
          model: modelId,
          latencyMs,
          failureCategory: cat,
          errorMessage: `OpenRouter decisions HTTP ${res.status}: ${redactSecrets(errText).slice(0, 200)}`,
        };
      }

      const json: any = await res.json();
      const inTok = Number(json?.usage?.input_tokens || 0);
      const outTok = Number(json?.usage?.output_tokens || 0);
      freeModelRegistry.recordSuccess(modelId, latencyMs, { structuredOutputVerified: true });
      this.recordUsage({
        workspaceId: options.workspaceId,
        userId: options.userId,
        modelId,
        canonicalId: json?.model,
        endpointType: 'DECISIONS',
        taskType: 'FAST_CLASSIFICATION',
        inputTokens: inTok,
        outputTokens: outTok,
        totalTokens: inTok + outTok,
        costUsd: Number(json?.usage?.cost || 0),
        isByok,
        isFreeModel: true,
        success: true,
        latencyMs,
      });

      return {
        success: true,
        model: modelId,
        canonicalModel: json?.model,
        latencyMs,
        answers: json?.answers || {},
      };
    } catch (err: any) {
      const latencyMs = Date.now() - startTime;
      const cat: FailureCategory = err?.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK_ERROR';
      freeModelRegistry.recordFailure(modelId, cat, err.message);
      return {
        success: false,
        model: modelId,
        latencyMs,
        failureCategory: cat,
        errorMessage: redactSecrets(err.message),
      };
    } finally {
      clearTimeout(timeoutId);
      this.releaseConcurrencySlot();
    }
  }

  /**
   * Real OpenRouter SSE streaming generator for chat/research responses.
   */
  public async *streamChatCompletion(
    modelId: string,
    options: AIProviderRequestOptions,
    customApiKey?: string
  ): AsyncGenerator<{ type: 'delta' | 'done' | 'error'; content?: string; latencyMs?: number; error?: string }> {
    const profile = freeModelRegistry.getModel(modelId);
    if (profile && profile.endpointType && profile.endpointType !== 'CHAT') {
      yield { type: 'error', error: `Model ${modelId} uses endpoint ${profile.endpointType}, not CHAT streaming.` };
      return;
    }

    const { key: apiKey, isByok } = this.resolveApiKey(options.workspaceId, customApiKey);
    if (!apiKey) {
      yield { type: 'error', error: 'OPENROUTER_API_KEY is not configured.' };
      return;
    }

    const paidErr = this.enforcePaidGuard(modelId, isByok, options.allowPaidInference);
    if (paidErr) {
      yield { type: 'error', error: paidErr };
      return;
    }

    const startTime = Date.now();
    const timeoutMs = options.timeoutMs || 45000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const messages = this.buildMessages(options, false, profile);
    try {
      const res = await fetch(`${OPENROUTER_BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'HTTP-Referer': 'https://researchflow.ai',
          'X-Title': 'ResearchFlow AI',
        },
        body: JSON.stringify({
          model: modelId,
          messages,
          temperature: options.temperature ?? 0.25,
          max_tokens: options.maxTokens || 2400,
          stream: true,
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const errText = await res.text().catch(() => res.statusText);
        const cat = this.categorizeHttpError(res.status, errText);
        freeModelRegistry.recordFailure(modelId, cat, errText);
        yield { type: 'error', error: `OpenRouter stream HTTP ${res.status}: ${redactSecrets(errText).slice(0, 200)}` };
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (payload === '[DONE]') continue;
          try {
            const parsed: any = JSON.parse(payload);
            const delta = parsed?.choices?.[0]?.delta?.content;
            if (typeof delta === 'string' && delta.length > 0) {
              yield { type: 'delta', content: delta };
            }
          } catch {
            // Skip keepalive or partial SSE lines cleanly
          }
        }
      }

      const latencyMs = Date.now() - startTime;
      freeModelRegistry.recordSuccess(modelId, latencyMs);
      yield { type: 'done', latencyMs };
    } catch (err: any) {
      freeModelRegistry.recordFailure(modelId, err?.name === 'AbortError' ? 'TIMEOUT' : 'NETWORK_ERROR', err.message);
      yield { type: 'error', error: redactSecrets(err.message) };
    } finally {
      clearTimeout(timer);
    }
  }

  private buildMessages(options: AIProviderRequestOptions, jsonMode: boolean, profile?: any) {
    const messages: Array<{ role: 'system' | 'user'; content: any }> = [];
    let systemText = options.systemInstruction || '';
    if (jsonMode) {
      systemText = `${systemText}\n\nIMPORTANT: Respond ONLY with valid JSON. Do not include commentary or markdown outside JSON.`.trim();
    }
    if (systemText) {
      messages.push({ role: 'system', content: systemText });
    }

    const canVision = Boolean(
      options.imageUrls &&
      options.imageUrls.length > 0 &&
      (profile?.inputModalities?.includes('image') || profile?.category === 'VISION_MULTIMODAL')
    );

    if (canVision && options.imageUrls) {
      const parts: any[] = [{ type: 'text', text: options.prompt }];
      for (const url of options.imageUrls.slice(0, 4)) {
        parts.push({ type: 'image_url', image_url: { url } });
      }
      messages.push({ role: 'user', content: parts });
    } else {
      messages.push({ role: 'user', content: options.prompt });
    }
    return messages;
  }

  private async callOpenRouter(
    modelId: string,
    options: AIProviderRequestOptions,
    jsonMode: boolean,
    customApiKey?: string
  ): Promise<AIProviderResponse<string>> {
    const profile = freeModelRegistry.getModel(modelId);
    if (profile && profile.endpointType && profile.endpointType !== 'CHAT') {
      return {
        success: false,
        content: '',
        model: modelId,
        provider: 'openrouter',
        latencyMs: 0,
        failureCategory: 'MODEL_UNAVAILABLE',
        errorMessage: `Model ${modelId} uses endpointType=${profile.endpointType} rather than /chat/completions.`,
      };
    }

    const { key: apiKey, isByok } = this.resolveApiKey(options.workspaceId, customApiKey);
    if (!apiKey) {
      return {
        success: false,
        content: '',
        model: modelId,
        provider: 'openrouter',
        latencyMs: 0,
        failureCategory: 'PROVIDER_UNAVAILABLE',
        errorMessage: customApiKey ? 'Invalid or empty OpenRouter API key provided.' : 'OPENROUTER_API_KEY is not configured.',
      };
    }

    const paidErr = this.enforcePaidGuard(modelId, isByok, options.allowPaidInference);
    if (paidErr) {
      return {
        success: false,
        content: '',
        model: modelId,
        provider: 'openrouter',
        latencyMs: 0,
        failureCategory: 'PROVIDER_UNAVAILABLE',
        errorMessage: paidErr,
      };
    }

    const keySig = apiKey.slice(0, 14);
    const exhaustedUntil = this.freeDailyExhaustedByKey.get(keySig) || 0;
    if (exhaustedUntil > Date.now() && modelId !== 'openrouter/free' && modelId.endsWith(':free')) {
      return {
        success: false,
        content: '',
        model: modelId,
        provider: 'openrouter',
        latencyMs: 0,
        failureCategory: 'RATE_LIMIT',
        errorMessage: 'OpenRouter free-models-per-day quota cooled down; routing to next available provider.',
      };
    }

    const messages = this.buildMessages(options, jsonMode, profile);
    const timeoutMs = options.timeoutMs || freeModelRegistry.getControlConfig('GLOBAL').defaultTimeoutMs || 18000;
    const startTime = Date.now();
    const maxRetries = 2;
    let lastError: any = null;

    await this.acquireConcurrencySlot();
    try {
      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
          const body: Record<string, any> = {
            model: modelId,
            messages,
            temperature: options.temperature ?? 0.2,
            max_tokens: options.maxTokens || 3200,
          };

          const supportsJsonFormat = profile ? profile.supportsStructuredOutput : !modelId.includes('deepseek-r1');
          const expectsArray = /\[\s*\{/s.test(options.prompt.slice(-1000)) || options.taskType === 'RESEARCH_EXTRACTION';
          if (jsonMode && supportsJsonFormat && !expectsArray && !options.tools) {
            body.response_format = { type: 'json_object' };
          }
          if (options.tools && options.tools.length > 0 && (profile?.supportsToolCalling ?? true)) {
            body.tools = options.tools;
            if (options.toolChoice) body.tool_choice = options.toolChoice;
          }

          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
          let res: Response;
          let json: any;

          try {
            res = await fetch(`${OPENROUTER_BASE_URL}/chat/completions`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${apiKey}`,
                'HTTP-Referer': 'https://researchflow.ai',
                'X-Title': 'ResearchFlow AI',
              },
              body: JSON.stringify(body),
              signal: controller.signal,
            });

            const latencyMs = Date.now() - startTime;
            if (!res.ok) {
              const errorText = await res.text().catch(() => '');
              const failureCategory = this.categorizeHttpError(res.status, errorText);

              if (res.status === 400 && /response_format|does not support|structured/i.test(errorText) && body.response_format) {
                delete body.response_format;
                continue;
              }
              if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < maxRetries) {
                await new Promise(resolve => setTimeout(resolve, 300 + Math.random() * 500));
                continue;
              }

              if (res.status === 429 && /free-models-per-day/i.test(errorText)) {
                this.freeDailyExhaustedByKey.set(keySig, Date.now() + 5 * 60 * 1000);
              }

              freeModelRegistry.recordFailure(modelId, failureCategory, `HTTP ${res.status}: ${errorText.slice(0, 150)}`);
              this.recordUsage({
                workspaceId: options.workspaceId,
                userId: options.userId,
                modelId,
                endpointType: 'CHAT',
                taskType: options.taskType,
                isByok,
                isFreeModel: profile ? profile.free : true,
                success: false,
                latencyMs,
                errorCategory: failureCategory,
                errorMessage: errorText,
              });

              return {
                success: false,
                content: '',
                model: modelId,
                provider: 'openrouter',
                latencyMs,
                failureCategory,
                errorMessage: `OpenRouter HTTP ${res.status}: ${redactSecrets(errorText).slice(0, 200)}`,
              };
            }

            json = await res.json();
          } finally {
            clearTimeout(timeoutId);
          }

          const latencyMs = Date.now() - startTime;
          const choice = json?.choices?.[0];
          const msg = choice?.message;
          let content = typeof msg?.content === 'string' ? msg.content : '';
          const toolCallArgs = msg?.tool_calls?.[0]?.function?.arguments;
          const usedToolCalls = Boolean(!content && typeof toolCallArgs === 'string' && toolCallArgs.trim().length > 0);
          if (usedToolCalls) {
            content = toolCallArgs;
          }

          if (content.includes('</think>')) {
            content = content.split('</think>')[1].trim();
          }

          const inputTokens = Number(json?.usage?.prompt_tokens || 0);
          const outputTokens = Number(json?.usage?.completion_tokens || 0);
          const totalTokens = Number(json?.usage?.total_tokens || inputTokens + outputTokens);

          if (!content || content.trim().length === 0) {
            freeModelRegistry.recordFailure(modelId, 'INVALID_RESPONSE', 'Empty generation received');
            return {
              success: false,
              content: '',
              model: modelId,
              provider: 'openrouter',
              latencyMs,
              failureCategory: 'INVALID_RESPONSE',
              errorMessage: 'OpenRouter returned empty message content.',
            };
          }

          freeModelRegistry.recordSuccess(modelId, latencyMs, {
            toolCallingVerified: usedToolCalls ? true : undefined,
            structuredOutputVerified: jsonMode ? true : undefined,
          });
          this.recordUsage({
            workspaceId: options.workspaceId,
            userId: options.userId,
            modelId,
            canonicalId: json?.model,
            endpointType: 'CHAT',
            taskType: options.taskType,
            inputTokens,
            outputTokens,
            totalTokens,
            costUsd: Number(json?.usage?.cost || 0),
            isByok,
            isFreeModel: profile ? profile.free : true,
            success: true,
            latencyMs,
          });

          return {
            success: true,
            content,
            model: modelId,
            provider: 'openrouter',
            latencyMs,
            inputTokens,
            outputTokens,
            totalTokens,
            rawResponse: json,
          };
        } catch (err: any) {
          lastError = err;
          const latencyMs = Date.now() - startTime;
          const isTimeout = err.name === 'AbortError' || /timeout|aborted/i.test(err.message || '');
          const failureCategory: FailureCategory = isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR';

          if (!isTimeout && attempt < maxRetries) {
            await new Promise(resolve => setTimeout(resolve, 300 + Math.random() * 350));
            continue;
          }

          freeModelRegistry.recordFailure(modelId, failureCategory, err.message);
          this.recordUsage({
            workspaceId: options.workspaceId,
            userId: options.userId,
            modelId,
            endpointType: 'CHAT',
            taskType: options.taskType,
            isByok,
            isFreeModel: profile ? profile.free : true,
            success: false,
            latencyMs,
            errorCategory: failureCategory,
            errorMessage: err.message,
          });

          return {
            success: false,
            content: '',
            model: modelId,
            provider: 'openrouter',
            latencyMs,
            failureCategory,
            errorMessage: `OpenRouter call failed: ${redactSecrets(err.message)}`,
          };
        }
      }

      return {
        success: false,
        content: '',
        model: modelId,
        provider: 'openrouter',
        latencyMs: Date.now() - startTime,
        failureCategory: 'UNKNOWN',
        errorMessage: `Exhausted retries: ${redactSecrets(lastError?.message || 'Unknown error')}`,
      };
    } finally {
      this.releaseConcurrencySlot();
    }
  }

  private categorizeHttpError(status: number, errorBody: string): FailureCategory {
    const lower = errorBody.toLowerCase();
    if (status === 429 || lower.includes('rate limit') || lower.includes('quota') || lower.includes('rate-limited')) {
      return 'RATE_LIMIT';
    }
    if (
      status === 403 ||
      status === 404 ||
      lower.includes('not found') ||
      lower.includes('model not available') ||
      lower.includes('disabled') ||
      lower.includes('unauthorized') ||
      lower.includes('decisions model')
    ) {
      return 'MODEL_UNAVAILABLE';
    }
    if (status === 400 && (lower.includes('context') || lower.includes('too large') || lower.includes('maximum context'))) {
      return 'CONTEXT_TOO_LARGE';
    }
    if (status === 400 && (lower.includes('safety') || lower.includes('refusal') || lower.includes('policy'))) {
      return 'CONTENT_REFUSAL';
    }
    if (status === 502 || status === 503 || status === 504 || status === 500) {
      return 'PROVIDER_UNAVAILABLE';
    }
    return 'UNKNOWN';
  }
}

export const openRouterProvider = new OpenRouterProvider();
