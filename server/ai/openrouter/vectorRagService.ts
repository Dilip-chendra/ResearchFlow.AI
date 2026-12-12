import crypto from 'crypto';
import {
  RerankPassagesResult,
  VectorIndexChunk,
} from '../../../src/types/index';
import { freeModelRegistry } from './registry';
import { openRouterProvider } from '../providers/openrouterProvider';
import { aiGateway } from '../gateway';
import { db } from '../../db/store';
import { logger } from '../../utils/logger';

export const EMBED_MODEL_DIMENSIONS: Record<string, number> = {
  'nvidia/nemotron-3.5-embed-1b:free': 2048,
  'nvidia/nemotron-3.5-embed-8b:free': 4096,
};

export const EMBED_MODEL_FALLBACK_ORDER = [
  'nvidia/nemotron-3.5-embed-1b:free',
  'nvidia/nemotron-3.5-embed-8b:free',
];

export const RERANK_DEFAULT_MODEL = 'nvidia/nemotron-3.5-rerank-8b:free';

function cosineSimilarity(a: number[], b: number[]): number {
  if (!a || !b || a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i];
    const vb = b[i];
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

export class VectorRagService {
  /**
   * Resolves the active embedding model for a workspace (respecting enabled status & fallback).
   */
  public resolveActiveEmbeddingModel(workspaceId: string, preferredModel?: string): string {
    const wsCfg = db.getOpenRouterControlConfig(workspaceId);
    const globalCfg = freeModelRegistry.getControlConfig('GLOBAL');
    const requested = preferredModel || wsCfg?.activeEmbeddingModel || globalCfg.activeEmbeddingModel;
    const candidates = Array.from(new Set([requested, ...EMBED_MODEL_FALLBACK_ORDER]));

    for (const id of candidates) {
      const profile = freeModelRegistry.getModel(id);
      if (profile && freeModelRegistry.isModelCompatible(profile, { endpointType: 'EMBEDDINGS' })) {
        return id;
      }
    }
    return EMBED_MODEL_FALLBACK_ORDER[0];
  }

  /**
   * Generates real embeddings via OpenRouter /api/v1/embeddings with automatic fallback between 1B and 8B.
   */
  public async embedTexts(
    texts: string[],
    opts: { workspaceId?: string; userId?: string; preferredModel?: string; allowModelFallback?: boolean } = {}
  ): Promise<{
    success: boolean;
    modelUsed: string;
    dimension: number;
    embeddings: number[][];
    fallbackUsed: boolean;
    error?: string;
  }> {
    if (texts.length === 0) {
      return { success: true, modelUsed: EMBED_MODEL_FALLBACK_ORDER[0], dimension: 2048, embeddings: [], fallbackUsed: false };
    }

    const wsId = opts.workspaceId || 'ws_default_prod';
    const primary = this.resolveActiveEmbeddingModel(wsId, opts.preferredModel);
    const chain = opts.allowModelFallback === false
      ? [primary]
      : Array.from(new Set([primary, ...EMBED_MODEL_FALLBACK_ORDER])).filter(id => {
          const p = freeModelRegistry.getModel(id);
          return p && freeModelRegistry.isModelCompatible(p, { endpointType: 'EMBEDDINGS' });
        });

    let lastErr = 'No embedding models available or enabled.';
    for (let i = 0; i < chain.length; i++) {
      const modelId = chain[i];
      const res = await aiGateway.executeEmbeddings(modelId, texts, {
        workspaceId: wsId,
        userId: opts.userId,
      });
      if (res.success && res.embeddings.length === texts.length) {
        return {
          success: true,
          modelUsed: modelId,
          dimension: res.dimension,
          embeddings: res.embeddings,
          fallbackUsed: i > 0,
        };
      }
      lastErr = res.errorMessage || lastErr;
    }

    return {
      success: false,
      modelUsed: chain[0] || primary,
      dimension: 0,
      embeddings: [],
      fallbackUsed: chain.length > 1,
      error: lastErr,
    };
  }

  /**
   * Indexes workspace entities (company, competitors, sources, evidence, feedback) into consistent-dimension vector space.
   */
  public async indexItems(
    workspaceId: string,
    items: Array<{
      id: string;
      sourceType: VectorIndexChunk['sourceType'];
      entityId: string;
      title: string;
      content: string;
      sourceUrl?: string;
      metadata?: Record<string, any>;
    }>,
    opts: { embeddingModelId?: string; userId?: string } = {}
  ): Promise<{ indexedCount: number; skippedCount: number; modelUsed: string; dimension: number; error?: string }> {
    const cleanItems = items.filter(i => i.content && i.content.trim().length > 10);
    if (cleanItems.length === 0) {
      const m = this.resolveActiveEmbeddingModel(workspaceId, opts.embeddingModelId);
      return { indexedCount: 0, skippedCount: items.length, modelUsed: m, dimension: EMBED_MODEL_DIMENSIONS[m] || 2048 };
    }

    const activeModel = this.resolveActiveEmbeddingModel(workspaceId, opts.embeddingModelId);
    const texts = cleanItems.map(i => `${i.title}\n${i.content}`.slice(0, 6000));

    // Batch in groups of 16 to avoid request payload overflows
    const batchSize = 16;
    let indexedCount = 0;
    let usedModel = activeModel;
    let dimension = EMBED_MODEL_DIMENSIONS[activeModel] || 2048;

    for (let idx = 0; idx < cleanItems.length; idx += batchSize) {
      const sliceItems = cleanItems.slice(idx, idx + batchSize);
      const sliceTexts = texts.slice(idx, idx + batchSize);

      // Keep same embedding dimension inside this workspace index! Do not silently mix 2048 & 4096.
      const existingChunks = db.listVectorChunks(workspaceId);
      const lockedModel = existingChunks[0]?.embeddingModelId || activeModel;
      const allowFallback = existingChunks.length === 0;

      const embedRes = await this.embedTexts(sliceTexts, {
        workspaceId,
        userId: opts.userId,
        preferredModel: lockedModel,
        allowModelFallback: allowFallback,
      });

      if (!embedRes.success) {
        return {
          indexedCount,
          skippedCount: cleanItems.length - indexedCount,
          modelUsed: embedRes.modelUsed,
          dimension: embedRes.dimension,
          error: embedRes.error,
        };
      }

      usedModel = embedRes.modelUsed;
      dimension = embedRes.dimension;

      // Guard against dimension mismatch inside same index
      const mismatchedExisting = existingChunks.find(c => c.embeddingDimension !== dimension);
      if (mismatchedExisting) {
        return {
          indexedCount,
          skippedCount: cleanItems.length - indexedCount,
          modelUsed: usedModel,
          dimension,
          error: `Embedding dimension mismatch: workspace index uses ${mismatchedExisting.embeddingDimension}d (${mismatchedExisting.embeddingModelId}), cannot mix ${dimension}d (${usedModel}). Run re-embedding migration first.`,
        };
      }

      const now = new Date().toISOString();
      const indexVersion = `v1:${usedModel}:${dimension}d`;

      for (let j = 0; j < sliceItems.length; j++) {
        const item = sliceItems[j];
        const vec = embedRes.embeddings[j];
        if (!vec || vec.length !== dimension) continue;

        const chunkHash = crypto.createHash('sha1').update(`${workspaceId}:${item.id}:${usedModel}`).digest('hex').slice(0, 14);
        db.upsertVectorChunk({
          id: `vec_${chunkHash}`,
          workspaceId,
          sourceType: item.sourceType,
          entityId: item.entityId,
          title: item.title,
          content: item.content.slice(0, 4000),
          sourceUrl: item.sourceUrl,
          embeddingModelId: usedModel,
          embeddingDimension: dimension,
          indexVersion,
          vector: vec,
          metadata: item.metadata,
          createdAt: now,
          updatedAt: now,
        });
        indexedCount++;
      }
    }

    return { indexedCount, skippedCount: cleanItems.length - indexedCount, modelUsed: usedModel, dimension };
  }

  /**
   * Indexes all current workspace entities (Company Profile, Competitors, Sources, Evidence) cleanly.
   */
  public async syncWorkspaceVectorIndex(
    workspaceId: string,
    opts: { embeddingModelId?: string; userId?: string } = {}
  ) {
    const items: Array<{
      id: string;
      sourceType: VectorIndexChunk['sourceType'];
      entityId: string;
      title: string;
      content: string;
      sourceUrl?: string;
      metadata?: Record<string, any>;
    }> = [];

    const company = db.getCompanyProfile(workspaceId);
    if (company) {
      items.push({
        id: `company_${company.workspaceId}`,
        sourceType: 'COMPANY_PROFILE',
        entityId: company.workspaceId,
        title: `Company Profile: ${company.companyName}`,
        content: [company.tagline, company.description, `Industry: ${company.industry}`, `Model: ${company.businessModel}`]
          .filter(Boolean)
          .join(' | '),
        sourceUrl: company.website,
      });
    }

    for (const comp of db.getWarRoomCompetitors(workspaceId)) {
      items.push({
        id: `comp_${comp.id}`,
        sourceType: 'COMPETITOR',
        entityId: comp.id,
        title: `Competitor: ${comp.name}`,
        content: [comp.positioningSummary, ...(comp.strengths || []), ...(comp.weaknesses || [])].filter(Boolean).join(' | '),
        sourceUrl: comp.website,
      });
    }

    for (const ev of db.listAllEvidenceForWorkspace(workspaceId).slice(-120)) {
      items.push({
        id: `ev_${ev.id}`,
        sourceType: 'EVIDENCE',
        entityId: ev.id,
        title: `[${ev.category}] ${ev.claim}`,
        content: `${ev.claim}. Evidence: ${ev.supportingText} (Confidence: ${ev.confidence})`,
        sourceUrl: ev.sourceUrl,
        metadata: { category: ev.category, confidence: ev.confidence, jobId: ev.researchJobId },
      });
    }

    for (const fb of db.getCustomerDemandSignals(workspaceId).slice(-60)) {
      items.push({
        id: `fb_${fb.id}`,
        sourceType: 'FEEDBACK',
        entityId: fb.id,
        title: `Customer Signal: ${fb.clusterTitle}`,
        content: `${fb.clusterTitle}: ${fb.painPoint} (${fb.customerRole || 'General'})`,
        sourceUrl: fb.rawQuotes?.[0]?.source,
      });
    }

    return this.indexItems(workspaceId, items, opts);
  }

  /**
   * Re-embeds an entire workspace vector index cleanly when switching between 2048d (1B) and 4096d (8B).
   */
  public async migrateWorkspaceEmbeddingSpace(
    workspaceId: string,
    targetModelId: string,
    userId?: string
  ): Promise<{ migratedCount: number; clearedOldCount: number; modelUsed: string; dimension: number; error?: string }> {
    const existing = db.listVectorChunks(workspaceId);
    const items = existing.map(c => ({
      id: `${c.sourceType.toLowerCase()}_${c.entityId}`,
      sourceType: c.sourceType,
      entityId: c.entityId,
      title: c.title,
      content: c.content,
      sourceUrl: c.sourceUrl,
      metadata: c.metadata,
    }));

    const clearedOldCount = db.deleteWorkspaceVectors(workspaceId);
    if (items.length === 0) {
      const syncRes = await this.syncWorkspaceVectorIndex(workspaceId, { embeddingModelId: targetModelId, userId });
      return {
        migratedCount: syncRes.indexedCount,
        clearedOldCount,
        modelUsed: syncRes.modelUsed,
        dimension: syncRes.dimension,
        error: syncRes.error,
      };
    }

    const res = await this.indexItems(workspaceId, items, { embeddingModelId: targetModelId, userId });
    return {
      migratedCount: res.indexedCount,
      clearedOldCount,
      modelUsed: res.modelUsed,
      dimension: res.dimension,
      error: res.error,
    };
  }

  /**
   * 2-stage RAG retrieval:
   * 1. Query embedding matched strictly within matching workspace vector dimension/model space
   * 2. Rerank top candidates via nvidia/nemotron-3.5-rerank-8b:free (/api/v1/rerank)
   */
  public async retrieveAndRerank(
    workspaceId: string,
    query: string,
    opts: {
      topK?: number;
      rerankTopN?: number;
      sourceTypes?: VectorIndexChunk['sourceType'][];
      userId?: string;
    } = {}
  ): Promise<RerankPassagesResult> {
    const startTime = Date.now();
    let chunks = db.listVectorChunks(workspaceId);

    // Auto-index workspace evidence if vector store is empty
    if (chunks.length === 0) {
      await this.syncWorkspaceVectorIndex(workspaceId, { userId: opts.userId });
      chunks = db.listVectorChunks(workspaceId);
    }

    if (opts.sourceTypes && opts.sourceTypes.length > 0) {
      const allowed = new Set(opts.sourceTypes);
      chunks = chunks.filter(c => allowed.has(c.sourceType));
    }

    if (chunks.length === 0) {
      return {
        modelUsed: RERANK_DEFAULT_MODEL,
        rerankedVia: 'VECTOR_COSINE_FALLBACK',
        latencyMs: Date.now() - startTime,
        results: [],
      };
    }

    // Match the exact embedding model of stored vectors so vector dimensions never clash!
    const indexModel = chunks[0].embeddingModelId;
    const expectedDim = chunks[0].embeddingDimension;
    const sameSpaceChunks = chunks.filter(c => c.embeddingDimension === expectedDim && c.embeddingModelId === indexModel);

    const qEmbed = await this.embedTexts([query], {
      workspaceId,
      userId: opts.userId,
      preferredModel: indexModel,
      allowModelFallback: false,
    });

    const qVec = qEmbed.success ? qEmbed.embeddings[0] : null;
    const scored = sameSpaceChunks.map(c => {
      const vecScore = qVec ? cosineSimilarity(qVec, c.vector) : this.lexicalScore(query, `${c.title} ${c.content}`);
      return { chunk: c, vectorScore: vecScore };
    });

    const topCandidates = scored
      .sort((a, b) => b.vectorScore - a.vectorScore)
      .slice(0, Math.min(opts.topK || 16, scored.length));

    const docsForRerank = topCandidates.map(c => `${c.chunk.title}: ${c.chunk.content}`.slice(0, 1800));
    const rerankTopN = Math.min(opts.rerankTopN || 6, docsForRerank.length);

    const rerankProfile = freeModelRegistry.getModel(RERANK_DEFAULT_MODEL);
    const rerankAllowed = Boolean(rerankProfile && freeModelRegistry.isModelCompatible(rerankProfile, { endpointType: 'RERANK' }));

    if (rerankAllowed && openRouterProvider.isConfigured(workspaceId)) {
      const rerankRes = await aiGateway.executeRerank(
        RERANK_DEFAULT_MODEL,
        query,
        docsForRerank,
        rerankTopN,
        { workspaceId, userId: opts.userId }
      );

      if (rerankRes.success && rerankRes.results.length > 0) {
        return {
          modelUsed: rerankRes.model,
          rerankedVia: 'OPENROUTER_RERANK_API',
          latencyMs: Date.now() - startTime,
          results: rerankRes.results.map(r => {
            const matched = topCandidates[r.index];
            return {
              chunkId: matched.chunk.id,
              entityId: matched.chunk.entityId,
              sourceType: matched.chunk.sourceType,
              title: matched.chunk.title,
              content: matched.chunk.content,
              sourceUrl: matched.chunk.sourceUrl,
              vectorScore: Math.round(matched.vectorScore * 10000) / 10000,
              rerankScore: Math.round(r.relevanceScore * 10000) / 10000,
            };
          }),
        };
      }
    }

    return {
      modelUsed: indexModel,
      rerankedVia: 'VECTOR_COSINE_FALLBACK',
      latencyMs: Date.now() - startTime,
      results: topCandidates.slice(0, rerankTopN).map(c => ({
        chunkId: c.chunk.id,
        entityId: c.chunk.entityId,
        sourceType: c.chunk.sourceType,
        title: c.chunk.title,
        content: c.chunk.content,
        sourceUrl: c.chunk.sourceUrl,
        vectorScore: Math.round(c.vectorScore * 10000) / 10000,
        rerankScore: Math.round(c.vectorScore * 10000) / 10000,
      })),
    };
  }

  /**
   * Clusters customer pain signals / feedback using dense embeddings + similarity grouping + reasoning labeling.
   */
  public async clusterCustomerFeedback(
    workspaceId: string,
    feedbackTexts: string[],
    opts: { threshold?: number; userId?: string } = {}
  ): Promise<{
    embeddingModelUsed: string;
    labelModelUsed: string;
    clusters: Array<{
      clusterId: string;
      theme: string;
      count: number;
      items: string[];
    }>;
  }> {
    const clean = feedbackTexts.map(t => t.trim()).filter(Boolean).slice(0, 40);
    if (clean.length === 0) {
      return { embeddingModelUsed: 'none', labelModelUsed: 'none', clusters: [] };
    }

    const embRes = await this.embedTexts(clean, { workspaceId, userId: opts.userId });
    const simThreshold = opts.threshold ?? 0.62;
    const clustersIdx: number[][] = [];

    if (embRes.success && embRes.embeddings.length === clean.length) {
      for (let i = 0; i < clean.length; i++) {
        let placed = false;
        for (const group of clustersIdx) {
          const sim = cosineSimilarity(embRes.embeddings[i], embRes.embeddings[group[0]]);
          if (sim >= simThreshold) {
            group.push(i);
            placed = true;
            break;
          }
        }
        if (!placed) clustersIdx.push([i]);
      }
    } else {
      // Fallback single or lexical grouping if embedding provider unreachable
      clustersIdx.push(clean.map((_, idx) => idx));
    }

    const clusters: Array<{ clusterId: string; theme: string; count: number; items: string[] }> = [];
    let labelModelUsed = 'heuristic-labeler';

    const labelCandidates = freeModelRegistry.getCandidateChainForTask('CUSTOMER_CLUSTERING', undefined, { endpointType: 'CHAT' }, workspaceId);
    const labelPrompt = `Summarize each customer feedback cluster into a crisp 3-6 word product theme label.
Clusters:
${clustersIdx.map((g, idx) => `Cluster ${idx + 1}: ${g.slice(0, 4).map(i => clean[i]).join(' | ')}`).join('\n')}
Return strict JSON: {"themes": ["Theme 1", ...]}`;

    let themes: string[] = [];
    for (const m of labelCandidates.slice(0, 2)) {
      const res = await aiGateway.execute<{ themes: string[] }>({
        taskType: 'CUSTOMER_CLUSTERING',
        prompt: labelPrompt,
        preferredModel: m,
        customFallbackModels: [m],
        workspaceId,
        userId: opts.userId,
      });
      if (res.success && Array.isArray(res.data?.themes)) {
        themes = res.data.themes;
        labelModelUsed = res.usedModel || m;
        break;
      }
    }

    for (let idx = 0; idx < clustersIdx.length; idx++) {
      const group = clustersIdx[idx];
      clusters.push({
        clusterId: `cluster_${idx + 1}`,
        theme: themes[idx] || clean[group[0]].slice(0, 48),
        count: group.length,
        items: group.map(i => clean[i]),
      });
    }

    return {
      embeddingModelUsed: embRes.success ? embRes.modelUsed : 'lexical-fallback',
      labelModelUsed,
      clusters: clusters.sort((a, b) => b.count - a.count),
    };
  }

  private lexicalScore(query: string, doc: string): number {
    const qTerms = new Set(query.toLowerCase().split(/\W+/).filter(w => w.length > 2));
    if (qTerms.size === 0) return 0;
    const lower = doc.toLowerCase();
    let hits = 0;
    for (const t of qTerms) {
      if (lower.includes(t)) hits++;
    }
    return hits / qTerms.size;
  }
}

export const vectorRagService = new VectorRagService();
