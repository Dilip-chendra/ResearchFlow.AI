import { db } from '../db/store';
import { freeModelRegistry } from '../ai/openrouter/registry';
import { openRouterCatalog } from '../ai/openrouter/catalog';
import { modelRouter } from '../ai/openrouter/modelRouter';
import { openRouterProvider } from '../ai/providers/openrouterProvider';
import { vectorRagService } from '../ai/openrouter/vectorRagService';
import { openRouterHealthMonitor } from '../ai/openrouter/healthMonitor';
import { multiModelCollaborationEngine } from '../ai/openrouter/collaborationEngine';
import { companyIntelligenceService } from '../services/companyIntelligenceService';
import { warRoomService } from '../services/warRoomService';
import { searchService } from '../services/searchService';

export const EXPECTED_SUPPLIED_MODELS = [
  'meta/muse-ember-1.1:free',
  '~recursive/flint-latest:free',
  'recursive/flint-v1.1:free',
  'scaledown/toolcall:free',
  'perplexity/pplx-decider-flash-v1.3:free',
  'perplexity/pplx-decider-v1.3:free',
  'liquid/lfm-3-1.7b:free',
  'particle-ai/particle-1:free',
  '~perplexity/pplx-decider-flash-latest:free',
  'nvidia/nemotron-3.5-embed-1b:free',
  'nvidia/nemotron-3.5-embed-8b:free',
  'nvidia/nemotron-3.5-rerank-8b:free',
  'nvidia/nemotron-3.5-super-vl:free',
  'nvidia/nemotron-3.5-lightning:free',
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  'google/gemma-4-26b-a4b-it:free',
  'google/gemma-4-31b-it:free',
];

export async function runOpenRouterFleetSuite(options: { runLive?: boolean } = {}) {
  await db.ensureHydrated();
  const results: { name: string; mode: 'UNIT' | 'LIVE'; passed: boolean; details: string }[] = [];
  const record = (name: string, mode: 'UNIT' | 'LIVE', cond: boolean, details: string) => {
    results.push({ name, mode, passed: cond, details });
    if (!cond) throw new Error(`Test failed [${name}]: ${details}`);
  };

  // 1. Registry completeness
  const all = freeModelRegistry.getAllModels();
  const missing = EXPECTED_SUPPLIED_MODELS.filter(id => !all.some(m => m.id === id));
  record(
    'All 18 Supplied Models Present in Registry',
    'UNIT',
    missing.length === 0,
    `missing=[${missing.join(', ')}], totalRegistered=${all.length}`
  );

  // 2. Alias & endpoint fidelity check
  const flintAlias = freeModelRegistry.getModel('~recursive/flint-latest:free');
  const pplxAlias = freeModelRegistry.getModel('~perplexity/pplx-decider-flash-latest:free');
  const embed1b = freeModelRegistry.getModel('nvidia/nemotron-3.5-embed-1b:free');
  const embed8b = freeModelRegistry.getModel('nvidia/nemotron-3.5-embed-8b:free');
  const rerank8b = freeModelRegistry.getModel('nvidia/nemotron-3.5-rerank-8b:free');
  record(
    'Alias, Endpoint & Embedding Dimensions Accuracy',
    'UNIT',
    Boolean(
      flintAlias?.isAlias &&
        pplxAlias?.isAlias &&
        pplxAlias?.endpointType === 'DECISIONS' &&
        embed1b?.endpointType === 'EMBEDDINGS' &&
        embed1b?.embeddingDimension === 2048 &&
        embed8b?.endpointType === 'EMBEDDINGS' &&
        embed8b?.embeddingDimension === 4096 &&
        rerank8b?.endpointType === 'RERANK'
    ),
    `flintAlias=${flintAlias?.canonicalId}, pplxEndpoint=${pplxAlias?.endpointType}, dims=${embed1b?.embeddingDimension}/${embed8b?.embeddingDimension}`
  );

  // 3. Incompatible model rejection in ModelRouter
  const wsId = `ws_or_qa_${Date.now()}`;
  db.createWorkspace({
    id: wsId,
    name: 'OpenRouter Fleet QA Workspace',
    description: 'Automated test workspace for OpenRouter multi-model orchestration',
    industry: 'B2B Market Intelligence SaaS',
    targetAudience: 'Product & Strategy Leaders',
    ownerId: 'usr_or_qa',
  });

  const badChatEmbed = modelRouter.resolveRoute('GENERAL_MARKET_ANALYSIS', {
    workspaceId: wsId,
    preferredModel: 'nvidia/nemotron-3.5-embed-1b:free',
  });
  const badVisionText = modelRouter.resolveRoute('VISION_ANALYSIS', {
    workspaceId: wsId,
    preferredModel: 'nvidia/nemotron-3.5-lightning:free',
  });
  record(
    'Router Rejects Incompatible Endpoints & Modalities',
    'UNIT',
    badChatEmbed.rejectedReasons.length === 1 &&
      badChatEmbed.primaryModel !== 'nvidia/nemotron-3.5-embed-1b:free' &&
      badVisionText.rejectedReasons.length === 1 &&
      !badVisionText.candidateChain.includes('nvidia/nemotron-3.5-lightning:free'),
    `chatFallback=${badChatEmbed.primaryModel}, visionPrimary=${badVisionText.primaryModel}`
  );

  // 4. Paid-inference authorization block
  const paidAttempt = await openRouterProvider.generateText(
    'openai/gpt-4o',
    { taskType: 'VALIDATION', prompt: 'hi', workspaceId: wsId, allowPaidInference: false }
  );
  record(
    'Paid Model Invocation Blocked Without Authorization',
    'UNIT',
    !paidAttempt.success && /blocked|paid|configured/i.test(paidAttempt.errorMessage || ''),
    `error="${paidAttempt.errorMessage}"`
  );

  // 5. Fallback behavior under simulated quarantine
  const planningRouteBefore = modelRouter.resolveRoute('AGENT_PLANNING', { workspaceId: wsId });
  const leadModel = planningRouteBefore.primaryModel!;
  freeModelRegistry.recordFailure(leadModel, 'MODEL_UNAVAILABLE', 'Simulated test quarantine');
  const planningRouteAfter = modelRouter.resolveRoute('AGENT_PLANNING', { workspaceId: wsId });
  freeModelRegistry.resetModelHealth(leadModel);
  record(
    'Quarantining Primary Model Triggers Clean Fallback',
    'UNIT',
    Boolean(planningRouteAfter.primaryModel && planningRouteAfter.primaryModel !== leadModel),
    `before=${leadModel}, after=${planningRouteAfter.primaryModel}`
  );

  // 5b. Vector RAG dimension isolation guard (2048d vs 4096d never mixed)
  const dimWsId = `ws_dim_guard_${Date.now()}`;
  db.createWorkspace({
    id: dimWsId,
    name: 'Dimension Guard QA',
    description: 'Vector dim guard',
    industry: 'SaaS',
    targetAudience: 'Engineers',
    ownerId: 'usr_dim_qa',
  });
  db.upsertVectorChunk({
    id: `vec_dim_1b_${Date.now()}`,
    workspaceId: dimWsId,
    sourceType: 'EVIDENCE',
    entityId: 'ev_dim_1',
    title: 'Seed 2048d vector',
    content: 'Enterprise pricing baseline stored in 2048d vector space',
    embeddingModelId: 'nvidia/nemotron-3.5-embed-1b:free',
    embeddingDimension: 2048,
    indexVersion: 'v1:nvidia/nemotron-3.5-embed-1b:free:2048d',
    vector: new Array(2048).fill(0.01),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  const stored2048 = db.listVectorChunks(dimWsId, { embeddingModelId: 'nvidia/nemotron-3.5-embed-1b:free' });
  const stored4096 = db.listVectorChunks(dimWsId, { embeddingModelId: 'nvidia/nemotron-3.5-embed-8b:free' });
  record(
    'Vector Index Strictly Isolates Incompatible Embedding Spaces',
    'UNIT',
    stored2048.length === 1 && stored2048[0].embeddingDimension === 2048 && stored4096.length === 0,
    `2048dCount=${stored2048.length}, 4096dCount=${stored4096.length}`
  );

  // 5c. Server-side per-workspace daily quota metering guard
  freeModelRegistry.updateControlConfig(dimWsId, { dailyQuotaRequests: 1 });
  db.recordOpenRouterUsage({
    id: `oru_quota_${Date.now()}`,
    timestamp: new Date().toISOString(),
    workspaceId: dimWsId,
    userId: 'usr_dim_qa',
    modelId: 'meta/muse-ember-1.1:free',
    endpointType: 'CHAT',
    taskType: 'VALIDATION',
    inputTokens: 10,
    outputTokens: 5,
    totalTokens: 15,
    estimatedCostUsd: 0,
    billingSource: 'PLATFORM_FREE',
    success: true,
    latencyMs: 250,
  });
  const quotaAfter1 = modelRouter.checkWorkspaceQuota(dimWsId);
  record(
    'Workspace Daily Request Quota Cannot Be Bypassed',
    'UNIT',
    quotaAfter1.allowed === false && quotaAfter1.dailyUsed === 1 && quotaAfter1.dailyLimit === 1,
    `allowed=${quotaAfter1.allowed}, used=${quotaAfter1.dailyUsed}/${quotaAfter1.dailyLimit}`
  );

  // Live OpenRouter API integration suite
  if (options.runLive && openRouterProvider.isConfigured(wsId)) {
    await openRouterCatalog.fetchAndSyncCatalog(process.env.OPENROUTER_API_KEY, true);

    // 6. Live Decisions endpoint (Perplexity Decider)
    const dec = await modelRouter.classifyWithDeciderOrFallback({
      workspaceId: wsId,
      userId: 'usr_or_qa',
      stateText: 'Competitor X lowered Team tier to $29/seat and launched annual discounts.',
      questionKey: 'signal_type',
      choices: {
        Pricing: 'Pricing or discount adjustments',
        Product: 'New software feature capabilities',
        Positioning: 'Messaging or ICP shifts',
      },
    });
    record(
      'Live Decisions Classification (/api/alpha/decisions)',
      'LIVE',
      dec.choice === 'Pricing' && dec.endpointUsed === 'DECISIONS',
      `model=${dec.modelUsed}, endpoint=${dec.endpointUsed}, choice=${dec.choice}, conf=${dec.confidence}`
    );

    // 7. Live Tool-Calling model (scaledown/toolcall:free)
    const tc = await modelRouter.invokeVerifiedToolCall({
      workspaceId: wsId,
      userId: 'usr_or_qa',
      prompt: 'Use extract_metric tool with metric="seat_price" and value="29".',
      tools: [
        {
          type: 'function',
          function: {
            name: 'extract_metric',
            description: 'Extract metric',
            parameters: {
              type: 'object',
              properties: { metric: { type: 'string' }, value: { type: 'string' } },
              required: ['metric', 'value'],
            },
          },
        },
      ],
      toolChoice: { type: 'function', function: { name: 'extract_metric' } },
    });
    record(
      'Live Verified Tool-Call Dispatch',
      'LIVE',
      tc.success && tc.toolName === 'extract_metric',
      `model=${tc.modelUsed}, tool=${tc.toolName}, args=${JSON.stringify(tc.argumentsJson)}`
    );

    // 8. Seed evidence + live RAG Embeddings (1B 2048d) + Rerank (8B) + Re-embedding Migration (8B 4096d)
    db.saveEvidence({
      id: `ev_or_${Date.now()}_1`,
      researchJobId: 'job_or_test',
      workspaceId: wsId,
      sourceId: 'src_1',
      category: 'Pricing',
      claim: 'RivalSuite charges $99/seat/mo for Enterprise SSO and audit logs',
      supportingText: 'Enterprise plan listed at $99 per user monthly including SAML SSO.',
      sourceUrl: 'https://rivalsuite.example.com/pricing',
      sourceTitle: 'RivalSuite Pricing',
      retrievedAt: new Date().toISOString(),
      evidenceType: 'FACT',
      confidence: 'HIGH',
    });
    db.saveEvidence({
      id: `ev_or_${Date.now()}_2`,
      researchJobId: 'job_or_test',
      workspaceId: wsId,
      sourceId: 'src_2',
      category: 'Pain Points',
      claim: 'Customers complain about 14-day onboarding delay without self-serve setup',
      supportingText: 'Verified reviews cite slow mandatory onboarding calls.',
      sourceUrl: 'https://reviews.example.com/rivalsuite',
      sourceTitle: 'Customer Reviews',
      retrievedAt: new Date().toISOString(),
      evidenceType: 'FACT',
      confidence: 'HIGH',
    });

    const sync1b = await vectorRagService.syncWorkspaceVectorIndex(wsId, {
      embeddingModelId: 'nvidia/nemotron-3.5-embed-1b:free',
      userId: 'usr_or_qa',
    });
    const sem1b = await searchService.semanticSearch(wsId, 'enterprise SSO seat cost', 5, 'usr_or_qa');
    const mig8b = await vectorRagService.migrateWorkspaceEmbeddingSpace(
      wsId,
      'nvidia/nemotron-3.5-embed-8b:free',
      'usr_or_qa'
    );
    const sem8b = await searchService.semanticSearch(wsId, 'slow onboarding complaints', 5, 'usr_or_qa');

    record(
      'Live RAG Embeddings (2048d->4096d Migration) & Nemotron Rerank 8B',
      'LIVE',
      sync1b.indexedCount >= 2 &&
        sync1b.dimension === 2048 &&
        sem1b.rerankedVia === 'OPENROUTER_RERANK_API' &&
        sem1b.semanticPassages.length >= 1 &&
        mig8b.migratedCount >= 2 &&
        mig8b.dimension === 4096 &&
        sem8b.rerankedVia === 'OPENROUTER_RERANK_API',
      `1b=(${sync1b.indexedCount}@${sync1b.dimension}d), rerank1b=${sem1b.rerankedVia}, mig8b=(${mig8b.migratedCount}@${mig8b.dimension}d)`
    );

    // 9. Customer Feedback Clustering
    const clusterRes = await vectorRagService.clusterCustomerFeedback(
      wsId,
      [
        'Onboarding takes two weeks without self-serve wizard',
        'Setup calls delay launch by 10 days',
        'Enterprise SSO costs extra $99 per user',
      ],
      { userId: 'usr_or_qa' }
    );
    record(
      'Live Customer Feedback Clustering (Embeddings + Labeler)',
      'LIVE',
      clusterRes.clusters.length >= 1 && clusterRes.embeddingModelUsed !== 'lexical-fallback',
      `embed=${clusterRes.embeddingModelUsed}, label=${clusterRes.labelModelUsed}, clusters=${clusterRes.clusters.length}`
    );

    // 10. Module checks: Company Intelligence, War Room Gap Analysis & Multi-Model Collaboration
    const compAi = await companyIntelligenceService.analyzeCompanyProfileWithRouter(wsId, 'usr_or_qa');
    const gapAi = await warRoomService.analyzeProductGapsWithRouter(wsId, 'usr_or_qa');
    const collab = await multiModelCollaborationEngine.runCollaborationWorkflow({
      workspaceId: wsId,
      userId: 'usr_or_qa',
      objective: 'Find enterprise pricing and onboarding opportunities against RivalSuite',
    });

    // 11. Probe all 18 supplied models cleanly across Chat / Embeddings / Rerank / Decisions / ToolCall
    const fleetProbe = await openRouterHealthMonitor.probeSuppliedFleet(wsId, true);
    const liveHealthy = fleetProbe.reports.filter(r => r.healthy);
    const validStatuses = fleetProbe.reports.every(r =>
      ['VALIDATED', 'RATE_LIMITED', 'UNSUPPORTED'].includes(r.availabilityStatus || '')
    );
    record(
      'Live Probe Across All 18 Supplied Models Completed',
      'LIVE',
      fleetProbe.reports.length >= 18 && validStatuses && liveHealthy.length >= 4,
      `healthy=${liveHealthy.length}/${fleetProbe.reports.length}; healthyIds=[${liveHealthy.map(r => r.modelId).join(', ')}]`
    );

    const usage = modelRouter.getUsageSummary(wsId);
    record(
      'Live Modules Connected (Company Intel, War Room Gaps, Multi-Model Collaboration & Usage Metering)',
      'LIVE',
      Boolean(compAi.analysis?.positioningSummary) &&
        Array.isArray(gapAi.gaps) &&
        collab.success &&
        collab.stages.length === 6 &&
        collab.synthesis?.citedSourceUrls?.every(u => u.includes('example.com')) &&
        usage.platformFreeRequests >= 5 &&
        usage.totalTokens > 0,
      `compModel=${compAi.usedModel}, gapModel=${gapAi.usedModel}, collabMs=${collab.totalLatencyMs}, usageReq=${usage.platformFreeRequests}, tokens=${usage.totalTokens}`
    );
  }

  return {
    passed: results.filter(r => r.passed).length,
    failed: results.filter(r => !r.passed).length,
    results,
  };
}
