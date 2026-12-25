import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  ModelCapabilityProfile,
  OpenRouterEndpointType,
  OpenRouterModelCategory,
} from '../../../src/types/index';
import { logger } from '../../utils/logger';

const nowIso = () => new Date().toISOString();

/**
 * All 18 supplied OpenRouter free models + universal OpenRouter free auto-router.
 * Every model keeps exact endpoint, modality, alias, and compatibility metadata.
 */
export const SUPPLIED_OPENROUTER_MODELS: ModelCapabilityProfile[] = [
  // Universal Auto-Router
  {
    id: 'openrouter/free',
    canonicalId: 'openrouter/free',
    name: 'OpenRouter Free Auto-Router',
    provider: 'openrouter',
    category: 'GENERAL_AGENT',
    endpointType: 'CHAT',
    inputModalities: ['text'],
    outputModalities: ['text'],
    contextWindow: 128000,
    maxOutputTokens: 16384,
    supportsStructuredOutput: true,
    supportsJsonSchema: true,
    supportsToolCalling: true,
    supportsStreaming: true,
    reasoningLevel: 'HIGH',
    free: true,
    health: 'HEALTHY',
    availabilityStatus: 'CATALOG_ONLY',
    productionEligible: true,
    enabled: true,
    lastHealthCheck: nowIso(),
    consecutiveFailures: 0,
    totalRequests: 0,
    totalSuccesses: 0,
    totalFailures: 0,
    reliabilityScore: null,
    avgLatencyMs: 0,
    pricing: { prompt: 0, completion: 0 },
    strengths: ['universal-fallback', 'synthesis', 'extraction', 'campaigns'],
    taskSuitability: ['GENERAL_MARKET_ANALYSIS', 'RESEARCH_SUMMARIZATION', 'CAMPAIGN_STRATEGY'],
  },

  // 1-9. General intelligence and agent models
  {
    id: 'meta/muse-ember-1.1:free',
    canonicalId: 'meta/muse-ember-1.1:free',
    name: 'Meta Muse Ember 1.1',
    provider: 'openrouter',
    category: 'GENERAL_AGENT',
    endpointType: 'CHAT',
    inputModalities: ['text', 'image', 'video', 'file', 'audio'],
    outputModalities: ['text'],
    contextWindow: 1048576,
    maxOutputTokens: 32768,
    supportsStructuredOutput: true,
    supportsJsonSchema: true,
    supportsToolCalling: true,
    supportsStreaming: true,
    reasoningLevel: 'HIGH',
    free: true,
    health: 'HEALTHY',
    availabilityStatus: 'CATALOG_ONLY',
    productionEligible: true,
    enabled: true,
    lastHealthCheck: nowIso(),
    consecutiveFailures: 0,
    totalRequests: 0,
    totalSuccesses: 0,
    totalFailures: 0,
    reliabilityScore: null,
    avgLatencyMs: 0,
    pricing: { prompt: 0, completion: 0 },
    strengths: ['agent-planning', 'multimodal', 'structured-output', 'long-context', 'tool-calling'],
    taskSuitability: ['AGENT_PLANNING', 'GENERAL_MARKET_ANALYSIS', 'VISION_ANALYSIS', 'RESEARCH_EXTRACTION'],
  },
  {
    id: '~recursive/flint-latest:free',
    canonicalId: 'recursive/flint-v1.1:free',
    isAlias: true,
    aliasTarget: 'recursive/flint-v1.1:free',
    name: 'Recursive Flint Latest (Alias)',
    provider: 'openrouter',
    category: 'GENERAL_AGENT',
    endpointType: 'CHAT',
    inputModalities: ['text'],
    outputModalities: ['text'],
    contextWindow: 262144,
    maxOutputTokens: 32768,
    supportsStructuredOutput: true,
    supportsJsonSchema: true,
    supportsToolCalling: true,
    supportsStreaming: true,
    reasoningLevel: 'HIGH',
    free: true,
    health: 'HEALTHY',
    availabilityStatus: 'CATALOG_ONLY',
    productionEligible: true,
    enabled: true,
    lastHealthCheck: nowIso(),
    consecutiveFailures: 0,
    totalRequests: 0,
    totalSuccesses: 0,
    totalFailures: 0,
    reliabilityScore: null,
    avgLatencyMs: 0,
    pricing: { prompt: 0, completion: 0 },
    strengths: ['agent-planning', 'deep-reasoning', 'tool-calling', 'structured-output'],
    taskSuitability: ['AGENT_PLANNING', 'COMPLEX_REASONING', 'COMPETITOR_SYNTHESIS'],
    compatibilityNotes: 'Verified OpenRouter router alias resolving to recursive/flint-v1.1:free.',
  },
  {
    id: 'recursive/flint-v1.1:free',
    canonicalId: 'recursive/flint-v1.1:free',
    name: 'Recursive Flint v1.1',
    provider: 'openrouter',
    category: 'GENERAL_AGENT',
    endpointType: 'CHAT',
    inputModalities: ['text'],
    outputModalities: ['text'],
    contextWindow: 262144,
    maxOutputTokens: 32768,
    supportsStructuredOutput: true,
    supportsJsonSchema: true,
    supportsToolCalling: true,
    supportsStreaming: true,
    reasoningLevel: 'HIGH',
    free: true,
    health: 'HEALTHY',
    availabilityStatus: 'CATALOG_ONLY',
    productionEligible: true,
    enabled: true,
    lastHealthCheck: nowIso(),
    consecutiveFailures: 0,
    totalRequests: 0,
    totalSuccesses: 0,
    totalFailures: 0,
    reliabilityScore: null,
    avgLatencyMs: 0,
    pricing: { prompt: 0, completion: 0 },
    strengths: ['agent-planning', 'deep-reasoning', 'tool-calling', 'structured-output'],
    taskSuitability: ['AGENT_PLANNING', 'COMPLEX_REASONING', 'INTELLIGENCE_SYNTHESIS'],
  },
  {
    id: 'scaledown/toolcall:free',
    canonicalId: 'scaledown/toolcall:free',
    name: 'ScaleDown ToolCall',
    provider: 'openrouter',
    category: 'TOOL_CALLING',
    endpointType: 'CHAT',
    inputModalities: ['text'],
    outputModalities: ['text'],
    contextWindow: 1000000,
    maxOutputTokens: 16384,
    supportsStructuredOutput: false,
    supportsJsonSchema: false,
    supportsToolCalling: true,
    supportsStreaming: true,
    reasoningLevel: 'MEDIUM',
    free: true,
    health: 'HEALTHY',
    availabilityStatus: 'CATALOG_ONLY',
    productionEligible: true,
    enabled: true,
    lastHealthCheck: nowIso(),
    consecutiveFailures: 0,
    totalRequests: 0,
    totalSuccesses: 0,
    totalFailures: 0,
    reliabilityScore: null,
    avgLatencyMs: 0,
    pricing: { prompt: 0, completion: 0 },
    strengths: ['tool-calling', 'function-calling', 'agent-dispatch'],
    taskSuitability: ['TOOL_ORCHESTRATION'],
    compatibilityNotes: 'Supports tools & tool_choice only; does not advertise response_format json_object.',
  },
  {
    id: 'perplexity/pplx-decider-flash-v1.3:free',
    canonicalId: 'perplexity/pplx-decider-flash-v1.3-20261112',
    name: 'Perplexity Decider Flash v1.3',
    provider: 'openrouter',
    category: 'DECISIONS',
    endpointType: 'DECISIONS',
    inputModalities: ['text'],
    outputModalities: ['decisions'],
    contextWindow: 32768,
    maxOutputTokens: 1024,
    supportsStructuredOutput: true,
    supportsJsonSchema: true,
    supportsToolCalling: false,
    supportsStreaming: false,
    reasoningLevel: 'MEDIUM',
    free: true,
    health: 'HEALTHY',
    availabilityStatus: 'CATALOG_ONLY',
    productionEligible: true,
    enabled: true,
    lastHealthCheck: nowIso(),
    consecutiveFailures: 0,
    totalRequests: 0,
    totalSuccesses: 0,
    totalFailures: 0,
    reliabilityScore: null,
    avgLatencyMs: 0,
    pricing: { prompt: 0, completion: 0 },
    strengths: ['classification', 'probability-scoring', 'routing-decisions'],
    taskSuitability: ['FAST_CLASSIFICATION', 'EVALUATION', 'QUALITY_EVALUATION'],
    compatibilityNotes: 'Uses OpenRouter /api/alpha/decisions endpoint (choice & score probability matrix); not valid on /chat/completions.',
  },
  {
    id: 'perplexity/pplx-decider-v1.3:free',
    canonicalId: 'perplexity/pplx-decider-v1.3-20261112',
    name: 'Perplexity Decider v1.3',
    provider: 'openrouter',
    category: 'DECISIONS',
    endpointType: 'DECISIONS',
    inputModalities: ['text'],
    outputModalities: ['decisions'],
    contextWindow: 32768,
    maxOutputTokens: 1024,
    supportsStructuredOutput: true,
    supportsJsonSchema: true,
    supportsToolCalling: false,
    supportsStreaming: false,
    reasoningLevel: 'HIGH',
    free: true,
    health: 'HEALTHY',
    availabilityStatus: 'CATALOG_ONLY',
    productionEligible: true,
    enabled: true,
    lastHealthCheck: nowIso(),
    consecutiveFailures: 0,
    totalRequests: 0,
    totalSuccesses: 0,
    totalFailures: 0,
    reliabilityScore: null,
    avgLatencyMs: 0,
    pricing: { prompt: 0, completion: 0 },
    strengths: ['classification', 'probability-scoring', 'conflict-adjudication'],
    taskSuitability: ['FAST_CLASSIFICATION', 'CONFLICT_ANALYSIS', 'EVALUATION'],
    compatibilityNotes: 'Uses OpenRouter /api/alpha/decisions endpoint; not valid on /chat/completions.',
  },
  {
    id: 'liquid/lfm-3-1.7b:free',
    canonicalId: 'liquid/lfm-3-1.7b:free',
    name: 'Liquid LFM-3 1.7B',
    provider: 'openrouter',
    category: 'GENERAL_AGENT',
    endpointType: 'CHAT',
    inputModalities: ['text'],
    outputModalities: ['text'],
    contextWindow: 262144,
    maxOutputTokens: 16384,
    supportsStructuredOutput: true,
    supportsJsonSchema: true,
    supportsToolCalling: true,
    supportsStreaming: true,
    reasoningLevel: 'BASIC',
    free: true,
    health: 'HEALTHY',
    availabilityStatus: 'CATALOG_ONLY',
    productionEligible: true,
    enabled: true,
    lastHealthCheck: nowIso(),
    consecutiveFailures: 0,
    totalRequests: 0,
    totalSuccesses: 0,
    totalFailures: 0,
    reliabilityScore: null,
    avgLatencyMs: 0,
    pricing: { prompt: 0, completion: 0 },
    strengths: ['ultra-fast', 'fast-classification', 'fast-extraction', 'structured-output'],
    taskSuitability: ['FAST_CLASSIFICATION', 'EVIDENCE_NORMALIZATION', 'TASK_IDENTIFICATION'],
  },
  {
    id: 'particle-ai/particle-1:free',
    canonicalId: 'particle-ai/particle-1:free',
    name: 'Particle-1',
    provider: 'openrouter',
    category: 'GENERAL_AGENT',
    endpointType: 'CHAT',
    inputModalities: ['text', 'image'],
    outputModalities: ['text'],
    contextWindow: 1048576,
    maxOutputTokens: 32768,
    supportsStructuredOutput: true,
    supportsJsonSchema: true,
    supportsToolCalling: true,
    supportsStreaming: true,
    reasoningLevel: 'HIGH',
    free: true,
    health: 'HEALTHY',
    availabilityStatus: 'CATALOG_ONLY',
    productionEligible: true,
    enabled: true,
    lastHealthCheck: nowIso(),
    consecutiveFailures: 0,
    totalRequests: 0,
    totalSuccesses: 0,
    totalFailures: 0,
    reliabilityScore: null,
    avgLatencyMs: 0,
    pricing: { prompt: 0, completion: 0 },
    strengths: ['long-context', 'multimodal', 'structured-output', 'synthesis'],
    taskSuitability: ['GENERAL_MARKET_ANALYSIS', 'COMPETITOR_SYNTHESIS', 'RESEARCH_SUMMARIZATION'],
  },
  {
    id: '~perplexity/pplx-decider-flash-latest:free',
    canonicalId: 'perplexity/pplx-decider-flash-v1.3-20261112',
    isAlias: true,
    aliasTarget: 'perplexity/pplx-decider-flash-v1.3:free',
    name: 'Perplexity Decider Flash Latest (Alias)',
    provider: 'openrouter',
    category: 'DECISIONS',
    endpointType: 'DECISIONS',
    inputModalities: ['text'],
    outputModalities: ['decisions'],
    contextWindow: 32768,
    maxOutputTokens: 1024,
    supportsStructuredOutput: true,
    supportsJsonSchema: true,
    supportsToolCalling: false,
    supportsStreaming: false,
    reasoningLevel: 'MEDIUM',
    free: true,
    health: 'HEALTHY',
    availabilityStatus: 'CATALOG_ONLY',
    productionEligible: true,
    enabled: true,
    lastHealthCheck: nowIso(),
    consecutiveFailures: 0,
    totalRequests: 0,
    totalSuccesses: 0,
    totalFailures: 0,
    reliabilityScore: null,
    avgLatencyMs: 0,
    pricing: { prompt: 0, completion: 0 },
    strengths: ['classification', 'probability-scoring', 'routing-decisions'],
    taskSuitability: ['FAST_CLASSIFICATION', 'EVALUATION'],
    compatibilityNotes: 'Verified alias resolving to perplexity/pplx-decider-flash-v1.3-20261112 via /api/alpha/decisions.',
  },

  // 10-11. Embedding and retrieval models
  {
    id: 'nvidia/nemotron-3.5-embed-1b:free',
    canonicalId: 'nvidia/nemotron-3.5-embed-1b',
    name: 'NVIDIA Nemotron 3.5 Embed 1B',
    provider: 'openrouter',
    category: 'EMBEDDING',
    endpointType: 'EMBEDDINGS',
    inputModalities: ['text', 'image'],
    outputModalities: ['embeddings'],
    embeddingDimension: 2048,
    contextWindow: 32768,
    maxOutputTokens: 0,
    supportsStructuredOutput: false,
    supportsJsonSchema: false,
    supportsToolCalling: false,
    supportsStreaming: false,
    reasoningLevel: 'NONE',
    free: true,
    health: 'HEALTHY',
    availabilityStatus: 'CATALOG_ONLY',
    productionEligible: true,
    enabled: true,
    lastHealthCheck: nowIso(),
    consecutiveFailures: 0,
    totalRequests: 0,
    totalSuccesses: 0,
    totalFailures: 0,
    reliabilityScore: null,
    avgLatencyMs: 0,
    pricing: { prompt: 0, completion: 0 },
    strengths: ['fast-embeddings', 'rag-indexing', 'semantic-search'],
    taskSuitability: ['EMBEDDING_GENERATION', 'CUSTOMER_CLUSTERING'],
    compatibilityNotes: 'Uses OpenRouter /api/v1/embeddings endpoint (2048-dimensional vector space).',
  },
  {
    id: 'nvidia/nemotron-3.5-embed-8b:free',
    canonicalId: 'nvidia/nemotron-3.5-embed-8b',
    name: 'NVIDIA Nemotron 3.5 Embed 8B',
    provider: 'openrouter',
    category: 'EMBEDDING',
    endpointType: 'EMBEDDINGS',
    inputModalities: ['text', 'image'],
    outputModalities: ['embeddings'],
    embeddingDimension: 4096,
    contextWindow: 32768,
    maxOutputTokens: 0,
    supportsStructuredOutput: false,
    supportsJsonSchema: false,
    supportsToolCalling: false,
    supportsStreaming: false,
    reasoningLevel: 'NONE',
    free: true,
    health: 'HEALTHY',
    availabilityStatus: 'CATALOG_ONLY',
    productionEligible: true,
    enabled: true,
    lastHealthCheck: nowIso(),
    consecutiveFailures: 0,
    totalRequests: 0,
    totalSuccesses: 0,
    totalFailures: 0,
    reliabilityScore: null,
    avgLatencyMs: 0,
    pricing: { prompt: 0, completion: 0 },
    strengths: ['high-precision-embeddings', 'rag-indexing', 'semantic-search'],
    taskSuitability: ['EMBEDDING_GENERATION', 'CUSTOMER_CLUSTERING'],
    compatibilityNotes: 'Uses OpenRouter /api/v1/embeddings endpoint (4096-dimensional vector space). Do not mix with 2048d index.',
  },

  // 12. Reranking model
  {
    id: 'nvidia/nemotron-3.5-rerank-8b:free',
    canonicalId: 'nvidia/nemotron-3.5-rerank-8b',
    name: 'NVIDIA Nemotron 3.5 Rerank 8B',
    provider: 'openrouter',
    category: 'RERANKING',
    endpointType: 'RERANK',
    inputModalities: ['text'],
    outputModalities: ['rankings'],
    contextWindow: 32768,
    maxOutputTokens: 0,
    supportsStructuredOutput: false,
    supportsJsonSchema: false,
    supportsToolCalling: false,
    supportsStreaming: false,
    reasoningLevel: 'NONE',
    free: true,
    health: 'HEALTHY',
    availabilityStatus: 'CATALOG_ONLY',
    productionEligible: true,
    enabled: true,
    lastHealthCheck: nowIso(),
    consecutiveFailures: 0,
    totalRequests: 0,
    totalSuccesses: 0,
    totalFailures: 0,
    reliabilityScore: null,
    avgLatencyMs: 0,
    pricing: { prompt: 0, completion: 0 },
    strengths: ['cross-encoder-rerank', 'rag-precision', 'evidence-ranking'],
    taskSuitability: ['SEMANTIC_RERANKING'],
    compatibilityNotes: 'Uses OpenRouter /api/v1/rerank endpoint; scores query vs retrieved documents.',
  },

  // 13-16. Vision and multimodal models
  {
    id: 'nvidia/nemotron-3.5-super-vl:free',
    canonicalId: 'nvidia/nemotron-3.5-super-vl:free',
    name: 'NVIDIA Nemotron 3.5 Super VL',
    provider: 'openrouter',
    category: 'VISION_MULTIMODAL',
    endpointType: 'CHAT',
    inputModalities: ['text', 'image', 'video'],
    outputModalities: ['text'],
    contextWindow: 1000000,
    maxOutputTokens: 32768,
    supportsStructuredOutput: true,
    supportsJsonSchema: true,
    supportsToolCalling: true,
    supportsStreaming: true,
    reasoningLevel: 'HIGH',
    free: true,
    health: 'HEALTHY',
    availabilityStatus: 'CATALOG_ONLY',
    productionEligible: true,
    enabled: true,
    lastHealthCheck: nowIso(),
    consecutiveFailures: 0,
    totalRequests: 0,
    totalSuccesses: 0,
    totalFailures: 0,
    reliabilityScore: null,
    avgLatencyMs: 0,
    pricing: { prompt: 0, completion: 0 },
    strengths: ['vision-analysis', 'multimodal', 'structured-output', 'long-context'],
    taskSuitability: ['VISION_ANALYSIS', 'RESEARCH_EXTRACTION', 'GENERAL_MARKET_ANALYSIS'],
  },
  {
    id: 'nvidia/nemotron-3.5-lightning:free',
    canonicalId: 'nvidia/nemotron-3.5-lightning:free',
    name: 'NVIDIA Nemotron 3.5 Lightning',
    provider: 'openrouter',
    category: 'VISION_MULTIMODAL',
    endpointType: 'CHAT',
    inputModalities: ['text'],
    outputModalities: ['text'],
    contextWindow: 1000000,
    maxOutputTokens: 32768,
    supportsStructuredOutput: false,
    supportsJsonSchema: false,
    supportsToolCalling: true,
    supportsStreaming: true,
    reasoningLevel: 'MEDIUM',
    free: true,
    health: 'HEALTHY',
    availabilityStatus: 'CATALOG_ONLY',
    productionEligible: true,
    enabled: true,
    lastHealthCheck: nowIso(),
    consecutiveFailures: 0,
    totalRequests: 0,
    totalSuccesses: 0,
    totalFailures: 0,
    reliabilityScore: null,
    avgLatencyMs: 0,
    pricing: { prompt: 0, completion: 0 },
    strengths: ['fast-extraction', 'fast-classification', 'long-context', 'speed'],
    taskSuitability: ['FAST_CLASSIFICATION', 'RESEARCH_EXTRACTION', 'EVIDENCE_NORMALIZATION'],
    compatibilityNotes: 'Supports tools and JSON text output with parser/repair; no response_format parameter.',
  },
  {
    id: 'nvidia/nemotron-3-ultra-550b-a55b:free',
    canonicalId: 'nvidia/nemotron-3-ultra-550b-a55b:free',
    name: 'NVIDIA Nemotron 3 Ultra 550B',
    provider: 'openrouter',
    category: 'VISION_MULTIMODAL',
    endpointType: 'CHAT',
    inputModalities: ['text'],
    outputModalities: ['text'],
    contextWindow: 1000000,
    maxOutputTokens: 32768,
    supportsStructuredOutput: false,
    supportsJsonSchema: false,
    supportsToolCalling: true,
    supportsStreaming: true,
    reasoningLevel: 'HIGH',
    free: true,
    health: 'HEALTHY',
    availabilityStatus: 'CATALOG_ONLY',
    productionEligible: true,
    enabled: true,
    lastHealthCheck: nowIso(),
    consecutiveFailures: 0,
    totalRequests: 0,
    totalSuccesses: 0,
    totalFailures: 0,
    reliabilityScore: null,
    avgLatencyMs: 0,
    pricing: { prompt: 0, completion: 0 },
    strengths: ['deep-reasoning', 'complex-reasoning', 'product-gap-analysis', 'long-context'],
    taskSuitability: ['COMPLEX_REASONING', 'PRODUCT_GAP_ANALYSIS', 'CONFLICT_ANALYSIS', 'INTELLIGENCE_SYNTHESIS'],
    compatibilityNotes: 'Deep 550B reasoning model; uses JSON extraction/repair rather than strict response_format.',
  },
  {
    id: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    canonicalId: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
    name: 'NVIDIA Nemotron 3 Nano Omni 30B Reasoning',
    provider: 'openrouter',
    category: 'VISION_MULTIMODAL',
    endpointType: 'CHAT',
    inputModalities: ['text', 'image', 'audio', 'video'],
    outputModalities: ['text'],
    contextWindow: 256000,
    maxOutputTokens: 16384,
    supportsStructuredOutput: false,
    supportsJsonSchema: false,
    supportsToolCalling: true,
    supportsStreaming: true,
    reasoningLevel: 'HIGH',
    free: true,
    health: 'HEALTHY',
    availabilityStatus: 'CATALOG_ONLY',
    productionEligible: true,
    enabled: true,
    lastHealthCheck: nowIso(),
    consecutiveFailures: 0,
    totalRequests: 0,
    totalSuccesses: 0,
    totalFailures: 0,
    reliabilityScore: null,
    avgLatencyMs: 0,
    pricing: { prompt: 0, completion: 0 },
    strengths: ['omni-multimodal', 'deep-reasoning', 'vision-analysis'],
    taskSuitability: ['VISION_ANALYSIS', 'COMPLEX_REASONING', 'RESEARCH_SUMMARIZATION'],
  },

  // 17-18. Google Gemma models
  {
    id: 'google/gemma-4-26b-a4b-it:free',
    canonicalId: 'google/gemma-4-26b-a4b-it:free',
    name: 'Google Gemma 4 26B A4B IT',
    provider: 'openrouter',
    category: 'GEMMA',
    endpointType: 'CHAT',
    inputModalities: ['image', 'text', 'video'],
    outputModalities: ['text'],
    contextWindow: 262144,
    maxOutputTokens: 16384,
    supportsStructuredOutput: true,
    supportsJsonSchema: false,
    supportsToolCalling: true,
    supportsStreaming: true,
    reasoningLevel: 'HIGH',
    free: true,
    health: 'HEALTHY',
    availabilityStatus: 'CATALOG_ONLY',
    productionEligible: true,
    enabled: true,
    lastHealthCheck: nowIso(),
    consecutiveFailures: 0,
    totalRequests: 0,
    totalSuccesses: 0,
    totalFailures: 0,
    reliabilityScore: null,
    avgLatencyMs: 0,
    pricing: { prompt: 0, completion: 0 },
    strengths: ['fast-extraction', 'structured-output', 'synthesis', 'campaigns', 'multimodal'],
    taskSuitability: ['GENERAL_MARKET_ANALYSIS', 'COMPETITOR_SYNTHESIS', 'RESEARCH_EXTRACTION', 'CAMPAIGN_STRATEGY'],
  },
  {
    id: 'google/gemma-4-31b-it:free',
    canonicalId: 'google/gemma-4-31b-it:free',
    name: 'Google Gemma 4 31B IT',
    provider: 'openrouter',
    category: 'GEMMA',
    endpointType: 'CHAT',
    inputModalities: ['image', 'text', 'video'],
    outputModalities: ['text'],
    contextWindow: 262144,
    maxOutputTokens: 16384,
    supportsStructuredOutput: true,
    supportsJsonSchema: false,
    supportsToolCalling: true,
    supportsStreaming: true,
    reasoningLevel: 'HIGH',
    free: true,
    health: 'HEALTHY',
    availabilityStatus: 'CATALOG_ONLY',
    productionEligible: true,
    enabled: true,
    lastHealthCheck: nowIso(),
    consecutiveFailures: 0,
    totalRequests: 0,
    totalSuccesses: 0,
    totalFailures: 0,
    reliabilityScore: null,
    avgLatencyMs: 0,
    pricing: { prompt: 0, completion: 0 },
    strengths: ['deep-reasoning', 'structured-output', 'synthesis', 'product-gap-analysis', 'campaigns'],
    taskSuitability: ['COMPLEX_REASONING', 'INTELLIGENCE_SYNTHESIS', 'PRODUCT_GAP_ANALYSIS', 'CAMPAIGN_STRATEGY'],
  },
];

export const DEFAULT_FREE_MODELS = SUPPLIED_OPENROUTER_MODELS;
const SUPPLIED_IDS = new Set(SUPPLIED_OPENROUTER_MODELS.map(m => m.id));

const RESTRICTED_OR_NON_CHAT_PATTERNS = [
  'thinkingmachines/inkling',
  'guard',
  'moderation',
  'whisper',
  'audio-only',
  'tts',
  'flux',
  'sdxl',
];

export class OpenRouterCatalogService {
  private cacheFilePath: string;
  private memoryCache: ModelCapabilityProfile[] = [];
  private lastFetchTime = 0;
  private readonly CACHE_TTL_MS = 2 * 60 * 60 * 1000;

  constructor() {
    const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
    const dataDir = isServerless ? path.join('/tmp', 'data') : path.join(process.cwd(), 'data');
    if (!fs.existsSync(dataDir)) {
      try {
        fs.mkdirSync(dataDir, { recursive: true });
      } catch {
        // ignore
      }
    }
    this.cacheFilePath = path.join(dataDir, 'openrouter_catalog.json');
    this.loadFromDisk();
  }

  private mergeSuppliedModels(existingList: ModelCapabilityProfile[]): ModelCapabilityProfile[] {
    const byId = new Map<string, ModelCapabilityProfile>();
    for (const supplied of SUPPLIED_OPENROUTER_MODELS) {
      byId.set(supplied.id, { ...supplied });
    }
    for (const cached of existingList) {
      const base = byId.get(cached.id);
      if (base) {
        // Preserve runtime measurements cleanly while keeping latest supplied capability metadata
        byId.set(cached.id, {
          ...base,
          health: cached.health || base.health,
          availabilityStatus: cached.availabilityStatus || base.availabilityStatus,
          enabled: cached.enabled ?? base.enabled,
          quarantinedUntil: cached.quarantinedUntil,
          consecutiveFailures: cached.consecutiveFailures || 0,
          totalRequests: cached.totalRequests || 0,
          totalSuccesses: cached.totalSuccesses || 0,
          totalFailures: cached.totalFailures || 0,
          reliabilityScore: cached.reliabilityScore ?? null,
          avgLatencyMs: cached.avgLatencyMs || 0,
          lastHealthCheck: cached.lastHealthCheck || base.lastHealthCheck,
          lastError: cached.lastError,
          recentErrors: cached.recentErrors,
        });
      } else {
        byId.set(cached.id, {
          ...cached,
          endpointType: cached.endpointType || 'CHAT',
          category: cached.category || 'GENERAL_AGENT',
          enabled: cached.enabled ?? true,
          productionEligible: cached.productionEligible ?? true,
          availabilityStatus: cached.availabilityStatus || 'CATALOG_ONLY',
        });
      }
    }
    return Array.from(byId.values());
  }

  private loadFromDisk(): void {
    const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
    let currentDir = process.cwd();
    try {
      if (typeof __dirname !== 'undefined') currentDir = __dirname;
      else if (typeof import.meta !== 'undefined' && import.meta.url) currentDir = path.dirname(fileURLToPath(import.meta.url));
    } catch {
      currentDir = process.cwd();
    }
    const candidatePaths = [
      path.join(process.cwd(), 'data', 'openrouter_catalog.json'),
      path.join('/var/task', 'data', 'openrouter_catalog.json'),
      path.resolve(process.cwd(), 'data', 'openrouter_catalog.json'),
      path.join(currentDir, '..', '..', '..', 'data', 'openrouter_catalog.json'),
      path.join(currentDir, '..', '..', 'data', 'openrouter_catalog.json'),
    ];

    let targetPath = this.cacheFilePath;
    if (!fs.existsSync(targetPath)) {
      const found = candidatePaths.find(p => {
        try { return fs.existsSync(p); } catch { return false; }
      });
      if (found) {
        if (isServerless) {
          try {
            const destDir = path.dirname(this.cacheFilePath);
            if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
            fs.copyFileSync(found, this.cacheFilePath);
            targetPath = this.cacheFilePath;
          } catch {
            targetPath = found;
          }
        } else {
          targetPath = found;
        }
      }
    }

    try {
      if (fs.existsSync(targetPath)) {
        const raw = fs.readFileSync(targetPath, 'utf-8');
        const data = JSON.parse(raw);
        if (Array.isArray(data.models) && data.models.length > 0) {
          this.memoryCache = this.mergeSuppliedModels(data.models);
          this.lastFetchTime = data.lastFetchTime || 0;
          logger.info(`Loaded ${this.memoryCache.length} models into OpenRouter centralized registry.`);
          return;
        }
      }
    } catch (err) {
      logger.warn('Failed to load OpenRouter catalog cache:', err);
    }

    this.memoryCache = SUPPLIED_OPENROUTER_MODELS.map(m => ({ ...m }));
  }

  private saveToDisk(): void {
    try {
      const payload = {
        lastFetchTime: this.lastFetchTime,
        models: this.memoryCache,
      };
      fs.writeFileSync(this.cacheFilePath, JSON.stringify(payload, null, 2), 'utf-8');
    } catch (err) {
      logger.warn('Failed to save OpenRouter catalog cache to disk:', err);
    }
  }

  public getCachedFreeModels(): ModelCapabilityProfile[] {
    if (this.memoryCache.length === 0) {
      this.memoryCache = SUPPLIED_OPENROUTER_MODELS.map(m => ({ ...m }));
    }
    return this.memoryCache;
  }

  public getLastSyncTime(): string {
    return this.lastFetchTime > 0 ? new Date(this.lastFetchTime).toISOString() : new Date().toISOString();
  }

  public async fetchAndSyncCatalog(apiKey?: string, force = false): Promise<ModelCapabilityProfile[]> {
    const now = Date.now();
    if (!force && this.memoryCache.length > 0 && now - this.lastFetchTime < this.CACHE_TTL_MS && !apiKey) {
      return this.memoryCache;
    }

    try {
      const headers: Record<string, string> = {
        'HTTP-Referer': 'https://researchflow.ai',
        'X-Title': 'ResearchFlow AI',
      };
      if (apiKey) headers['Authorization'] = `Bearer ${apiKey}`;

      logger.info('Syncing OpenRouter live chat & embedding model catalogs...');
      const [chatRes, embedRes] = await Promise.all([
        fetch('https://openrouter.ai/api/v1/models', { headers, signal: AbortSignal.timeout(10000) }),
        fetch('https://openrouter.ai/api/v1/embeddings/models', { headers, signal: AbortSignal.timeout(10000) }).catch(() => null),
      ]);

      if (!chatRes.ok) {
        logger.warn(`OpenRouter catalog fetch returned HTTP ${chatRes.status}. Retaining registered registry.`);
        return this.getCachedFreeModels();
      }

      const chatJson: any = await chatRes.json();
      const embedJson: any = embedRes && embedRes.ok ? await embedRes.json().catch(() => ({ data: [] })) : { data: [] };
      const allLiveItems: any[] = [
        ...(Array.isArray(chatJson?.data) ? chatJson.data : []),
        ...(Array.isArray(embedJson?.data) ? embedJson.data : []),
      ];

      const liveById = new Map<string, any>();
      for (const item of allLiveItems) {
        if (item?.id) liveById.set(item.id, item);
      }

      const existingById = new Map(this.memoryCache.map(m => [m.id, m]));
      const synced: ModelCapabilityProfile[] = [];

      // 1. Always retain and enrich all supplied models + universal router
      for (const supplied of SUPPLIED_OPENROUTER_MODELS) {
        const live = liveById.get(supplied.id);
        const prev = existingById.get(supplied.id);
        const promptPrice = parseFloat(live?.pricing?.prompt ?? '0');
        const completionPrice = parseFloat(live?.pricing?.completion ?? '0');
        const supportedParams: string[] = Array.isArray(live?.supported_parameters) ? live.supported_parameters : [];
        const inputMods: string[] = Array.isArray(live?.architecture?.input_modalities)
          ? live.architecture.input_modalities
          : (supplied.inputModalities || ['text']);
        const outputMods: string[] = Array.isArray(live?.architecture?.output_modalities)
          ? live.architecture.output_modalities
          : (supplied.outputModalities || ['text']);

        const isFreeVerified = live ? promptPrice === 0 && completionPrice === 0 : supplied.free;
        const catalogFound = Boolean(live);

        synced.push({
          ...supplied,
          canonicalId: live?.canonical_slug || supplied.canonicalId || supplied.id,
          contextWindow: live?.context_length || supplied.contextWindow,
          maxOutputTokens: live?.top_provider?.max_completion_tokens || supplied.maxOutputTokens,
          inputModalities: inputMods,
          outputModalities: outputMods,
          supportsStructuredOutput: catalogFound
            ? (supplied.endpointType === 'DECISIONS' || supportedParams.includes('response_format') || supportedParams.includes('structured_outputs'))
            : supplied.supportsStructuredOutput,
          supportsJsonSchema: catalogFound
            ? (supportedParams.includes('structured_outputs') || supportedParams.includes('response_format'))
            : supplied.supportsJsonSchema,
          supportsToolCalling: catalogFound
            ? (supportedParams.includes('tools') || supportedParams.includes('tool_choice'))
            : supplied.supportsToolCalling,
          free: isFreeVerified,
          pricing: { prompt: Number.isFinite(promptPrice) ? promptPrice : 0, completion: Number.isFinite(completionPrice) ? completionPrice : 0 },
          health: !catalogFound && supplied.id !== 'openrouter/free' ? 'OFFLINE' : (prev?.health || supplied.health),
          availabilityStatus: prev?.availabilityStatus && prev.availabilityStatus !== 'UNVERIFIED'
            ? prev.availabilityStatus
            : (catalogFound ? 'CATALOG_ONLY' : supplied.availabilityStatus),
          enabled: prev?.enabled ?? supplied.enabled ?? true,
          productionEligible: (catalogFound || supplied.id === 'openrouter/free') && isFreeVerified && (prev?.enabled ?? true),
          quarantinedUntil: prev?.quarantinedUntil,
          consecutiveFailures: prev?.consecutiveFailures || 0,
          totalRequests: prev?.totalRequests || 0,
          totalSuccesses: prev?.totalSuccesses || 0,
          totalFailures: prev?.totalFailures || 0,
          reliabilityScore: prev?.reliabilityScore ?? null,
          avgLatencyMs: prev?.avgLatencyMs || 0,
          lastHealthCheck: prev?.lastHealthCheck || new Date().toISOString(),
          lastError: prev?.lastError,
          recentErrors: prev?.recentErrors,
        });
      }

      // 2. Also discover additional live :free chat/embedding models from catalog
      for (const item of allLiveItems) {
        const id: string = item?.id;
        if (!id || SUPPLIED_IDS.has(id)) continue;
        const promptPrice = parseFloat(item?.pricing?.prompt || '0');
        const completionPrice = parseFloat(item?.pricing?.completion || '0');
        const isFree = (id.includes(':free') || (promptPrice === 0 && completionPrice === 0));
        if (!isFree) continue;
        const lowerId = id.toLowerCase();
        if (RESTRICTED_OR_NON_CHAT_PATTERNS.some(pat => lowerId.includes(pat))) continue;

        const prev = existingById.get(id);
        const outputMods: string[] = Array.isArray(item?.architecture?.output_modalities)
          ? item.architecture.output_modalities
          : ['text'];
        const inputMods: string[] = Array.isArray(item?.architecture?.input_modalities)
          ? item.architecture.input_modalities
          : ['text'];
        const params: string[] = Array.isArray(item?.supported_parameters) ? item.supported_parameters : [];
        const isEmbed = outputMods.includes('embeddings') || lowerId.includes('embed');
        const endpointType: OpenRouterEndpointType = isEmbed ? 'EMBEDDINGS' : 'CHAT';
        const category: OpenRouterModelCategory = isEmbed
          ? 'EMBEDDING'
          : inputMods.includes('image')
            ? 'VISION_MULTIMODAL'
            : lowerId.includes('gemma')
              ? 'GEMMA'
              : 'GENERAL_AGENT';

        synced.push({
          id,
          canonicalId: item.canonical_slug || id,
          name: item.name || id,
          provider: 'openrouter',
          category,
          endpointType,
          inputModalities: inputMods,
          outputModalities: outputMods,
          contextWindow: item.context_length || 32768,
          maxOutputTokens: item?.top_provider?.max_completion_tokens || 8192,
          supportsStructuredOutput: params.includes('response_format') || params.includes('structured_outputs'),
          supportsJsonSchema: params.includes('structured_outputs'),
          supportsToolCalling: params.includes('tools') || params.includes('tool_choice'),
          supportsStreaming: endpointType === 'CHAT',
          reasoningLevel: lowerId.includes('reason') || lowerId.includes('r1') || lowerId.includes('ultra') ? 'HIGH' : 'MEDIUM',
          free: true,
          health: prev?.health || 'HEALTHY',
          availabilityStatus: prev?.availabilityStatus || 'CATALOG_ONLY',
          productionEligible: true,
          enabled: prev?.enabled ?? true,
          quarantinedUntil: prev?.quarantinedUntil,
          consecutiveFailures: prev?.consecutiveFailures || 0,
          totalRequests: prev?.totalRequests || 0,
          totalSuccesses: prev?.totalSuccesses || 0,
          totalFailures: prev?.totalFailures || 0,
          reliabilityScore: prev?.reliabilityScore ?? null,
          avgLatencyMs: prev?.avgLatencyMs || 0,
          pricing: { prompt: 0, completion: 0 },
          strengths: ['free-tier', ...(inputMods.includes('image') ? ['vision-analysis'] : [])],
          lastHealthCheck: prev?.lastHealthCheck || new Date().toISOString(),
          lastError: prev?.lastError,
          recentErrors: prev?.recentErrors,
        });
      }

      if (synced.length >= SUPPLIED_OPENROUTER_MODELS.length) {
        this.memoryCache = synced;
        this.lastFetchTime = now;
        this.saveToDisk();
        logger.info(`Synced ${synced.length} OpenRouter models (including all ${SUPPLIED_OPENROUTER_MODELS.length} core registry entries).`);
      }

      return this.memoryCache;
    } catch (err: any) {
      logger.warn(`OpenRouter catalog sync error: ${err.message}. Using cached registry.`);
      return this.getCachedFreeModels();
    }
  }
}

export const openRouterCatalog = new OpenRouterCatalogService();
