import { ModelCapabilityProfile } from '../../../src/types/index';
import { freeModelRegistry } from './registry';
import { openRouterProvider } from '../providers/openrouterProvider';
import { logger } from '../../utils/logger';

export interface OpenRouterHealthProbeReport {
  modelId: string;
  canonicalId?: string;
  endpointType: ModelCapabilityProfile['endpointType'];
  healthy: boolean;
  availabilityStatus: ModelCapabilityProfile['availabilityStatus'];
  latencyMs: number;
  capabilityTested: string;
  toolCallingVerified?: boolean;
  structuredOutputVerified?: boolean;
  embeddingDimension?: number;
  error?: string;
  checkedAt: string;
}

export class OpenRouterHealthMonitor {
  private lastBatchCheckMs = 0;
  private cachedReports: Map<string, OpenRouterHealthProbeReport> = new Map();
  private readonly MIN_REFRESH_INTERVAL_MS = 60_000;

  public getCachedReport(modelId: string): OpenRouterHealthProbeReport | undefined {
    return this.cachedReports.get(modelId);
  }

  public async probeModel(
    modelId: string,
    workspaceId?: string
  ): Promise<OpenRouterHealthProbeReport> {
    const profile = freeModelRegistry.getModel(modelId);
    const checkedAt = new Date().toISOString();

    if (!profile) {
      return {
        modelId,
        endpointType: 'CHAT',
        healthy: false,
        availabilityStatus: 'UNSUPPORTED',
        latencyMs: 0,
        capabilityTested: 'catalog_lookup',
        error: `Model ${modelId} is not registered.`,
        checkedAt,
      };
    }

    if (profile.enabled === false) {
      return {
        modelId,
        canonicalId: profile.canonicalId,
        endpointType: profile.endpointType,
        healthy: false,
        availabilityStatus: 'DISABLED',
        latencyMs: 0,
        capabilityTested: 'policy_check',
        error: 'Model disabled by administrator policy.',
        checkedAt,
      };
    }

    const endpoint = profile.endpointType || 'CHAT';
    let report: OpenRouterHealthProbeReport;

    if (endpoint === 'EMBEDDINGS') {
      const res = await openRouterProvider.generateEmbeddings(
        modelId,
        ['ResearchFlow AI embedding vector check'],
        { workspaceId, timeoutMs: 18000 }
      );
      report = {
        modelId,
        canonicalId: res.canonicalModel || profile.canonicalId,
        endpointType: 'EMBEDDINGS',
        healthy: res.success,
        availabilityStatus: res.success
          ? 'VALIDATED'
          : res.failureCategory === 'RATE_LIMIT'
            ? 'RATE_LIMITED'
            : 'UNSUPPORTED',
        latencyMs: res.latencyMs,
        capabilityTested: 'embeddings_api',
        embeddingDimension: res.dimension || profile.embeddingDimension,
        error: res.errorMessage,
        checkedAt,
      };
    } else if (endpoint === 'RERANK') {
      const res = await openRouterProvider.rerankDocuments(
        modelId,
        'enterprise pricing plan',
        ['Free tier consumer plan', 'Enterprise tier $99/seat with SSO'],
        2,
        { workspaceId, timeoutMs: 18000 }
      );
      report = {
        modelId,
        canonicalId: profile.canonicalId,
        endpointType: 'RERANK',
        healthy: res.success && res.results.length > 0,
        availabilityStatus: res.success
          ? 'VALIDATED'
          : res.failureCategory === 'RATE_LIMIT'
            ? 'RATE_LIMITED'
            : 'UNSUPPORTED',
        latencyMs: res.latencyMs,
        capabilityTested: 'rerank_api',
        error: res.errorMessage,
        checkedAt,
      };
    } else if (endpoint === 'DECISIONS') {
      const res = await openRouterProvider.evaluateDecision(
        modelId,
        'Competitor launched a $79 enterprise pricing tier.',
        {
          category: {
            type: 'choice',
            criteria: { Pricing: 'Pricing tier changes', Features: 'Product capabilities' },
          },
        },
        { workspaceId, timeoutMs: 15000 }
      );
      report = {
        modelId,
        canonicalId: res.canonicalModel || profile.canonicalId,
        endpointType: 'DECISIONS',
        healthy: res.success && Boolean(res.answers?.category?.choice),
        availabilityStatus: res.success
          ? 'VALIDATED'
          : res.failureCategory === 'RATE_LIMIT'
            ? 'RATE_LIMITED'
            : 'UNSUPPORTED',
        latencyMs: res.latencyMs,
        capabilityTested: 'alpha_decisions_api',
        structuredOutputVerified: res.success,
        error: res.errorMessage,
        checkedAt,
      };
    } else if (modelId === 'scaledown/toolcall:free') {
      const res = await openRouterProvider.generateText(modelId, {
        taskType: 'TOOL_ORCHESTRATION',
        prompt: 'Call emit_ping with status="ok".',
        tools: [
          {
            type: 'function',
            function: {
              name: 'emit_ping',
              description: 'Verify tool calling support',
              parameters: {
                type: 'object',
                properties: { status: { type: 'string' } },
                required: ['status'],
              },
            },
          },
        ],
        toolChoice: { type: 'function', function: { name: 'emit_ping' } },
        maxTokens: 120,
        workspaceId,
        timeoutMs: 18000,
      });
      const hasTools = Boolean(res.rawResponse?.choices?.[0]?.message?.tool_calls?.length);
      report = {
        modelId,
        canonicalId: res.rawResponse?.model || profile.canonicalId,
        endpointType: 'CHAT',
        healthy: res.success && hasTools,
        availabilityStatus: res.success
          ? 'VALIDATED'
          : res.failureCategory === 'RATE_LIMIT'
            ? 'RATE_LIMITED'
            : 'UNSUPPORTED',
        latencyMs: res.latencyMs,
        capabilityTested: 'chat_tool_calling',
        toolCallingVerified: hasTools,
        error: res.errorMessage,
        checkedAt,
      };
    } else {
      const res = await openRouterProvider.generateText(modelId, {
        taskType: 'VALIDATION',
        prompt: 'Reply ONLY with OK',
        maxTokens: 48,
        temperature: 0,
        workspaceId,
        timeoutMs: 18000,
      });
      report = {
        modelId,
        canonicalId: res.rawResponse?.model || profile.canonicalId,
        endpointType: 'CHAT',
        healthy: res.success && res.content.trim().length > 0,
        availabilityStatus: res.success
          ? 'VALIDATED'
          : res.failureCategory === 'RATE_LIMIT'
            ? 'RATE_LIMITED'
            : 'UNSUPPORTED',
        latencyMs: res.latencyMs,
        capabilityTested: 'chat_completion',
        structuredOutputVerified: res.success && profile.supportsStructuredOutput,
        error: res.errorMessage,
        checkedAt,
      };
    }

    this.cachedReports.set(modelId, report);
    return report;
  }

  public async probeSuppliedFleet(
    workspaceId?: string,
    force = false
  ): Promise<{ cached: boolean; reports: OpenRouterHealthProbeReport[] }> {
    const now = Date.now();
    if (!force && this.cachedReports.size > 0 && now - this.lastBatchCheckMs < this.MIN_REFRESH_INTERVAL_MS) {
      return { cached: true, reports: Array.from(this.cachedReports.values()) };
    }

    const supplied = freeModelRegistry.getSuppliedModels();
    const reports: OpenRouterHealthProbeReport[] = [];

    logger.info(`[OpenRouter HealthMonitor] Probing ${supplied.length} registered models sequentially...`);
    for (const model of supplied) {
      const report = await this.probeModel(model.id, workspaceId);
      reports.push(report);
      // Small jitter delay between probes to avoid triggering upstream burst 429s
      await new Promise(resolve => setTimeout(resolve, 250));
    }

    this.lastBatchCheckMs = Date.now();
    return { cached: false, reports };
  }
}

export const openRouterHealthMonitor = new OpenRouterHealthMonitor();
