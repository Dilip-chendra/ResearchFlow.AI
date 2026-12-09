import { CollaborationWorkflowResult, Evidence } from '../../../src/types/index';
import { modelRouter } from './modelRouter';
import { vectorRagService } from './vectorRagService';
import { aiOrchestrator } from '../orchestrator';
import { db } from '../../db/store';
import { logger } from '../../utils/logger';

/**
 * Controlled, cost-aware Multi-Model Collaboration Workflow:
 * 1. Planner (Agent/Planning model)
 * 2. Evidence gathering from authenticated workspace sources
 * 3. Fact extraction (Fast extraction model)
 * 4. Cross-check contradictions & classify signal urgency (Reasoning + Decider)
 * 5. Embed evidence (Nemotron Embed)
 * 6. Rerank retrieved evidence (Nemotron Rerank)
 * 7. Deep synthesis & structured report with strict URL provenance validation
 */
export class MultiModelCollaborationEngine {
  public async runCollaborationWorkflow(params: {
    workspaceId: string;
    userId?: string;
    objective: string;
    jobId?: string;
  }): Promise<CollaborationWorkflowResult> {
    const startTime = Date.now();
    const workflowId = `collab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const stages: CollaborationWorkflowResult['stages'] = [];
    let degradedMode = false;

    const evidencePool: Evidence[] = params.jobId
      ? db.listEvidence(params.jobId)
      : db.listAllEvidenceForWorkspace(params.workspaceId);

    const allowedUrls = new Set(evidencePool.map(e => e.sourceUrl).filter(Boolean));
    const sourceSnippets = evidencePool
      .slice(0, 24)
      .map(e => ({
        id: e.id,
        category: e.category,
        claim: e.claim,
        supportingText: e.supportingText,
        sourceUrl: e.sourceUrl,
      }));

    // Stage 1: Planning
    const tPlan = Date.now();
    const planRoute = modelRouter.resolveRoute('AGENT_PLANNING', {
      workspaceId: params.workspaceId,
      userId: params.userId,
    });
    let plan: CollaborationWorkflowResult['plan'] = {
      subQuestions: [
        `What concrete pricing/packaging evidence exists for "${params.objective}"?`,
        'Which verified competitor weaknesses or product gaps appear in retrieved evidence?',
      ],
      targetDimensions: ['Pricing', 'Product', 'Positioning', 'Pain Points'],
    };
    let planModel = planRoute.primaryModel || 'heuristic-planner';
    let planStatus: 'COMPLETED' | 'FALLBACK' = 'FALLBACK';

    if (planRoute.candidateChain.length > 0) {
      try {
        const planRes = await aiOrchestrator.orchestrateStructured<{
          subQuestions: string[];
          targetDimensions: string[];
        }>(
          {
            taskType: 'AGENT_PLANNING',
            prompt: `Break this market research objective into 2-4 investigative sub-questions and target analysis dimensions.
Objective: "${params.objective}"
Return strict JSON: {"subQuestions": ["..."], "targetDimensions": ["Pricing", "Product", "..."]}`,
            workspaceId: params.workspaceId,
            userId: params.userId,
            timeoutPerModelMs: 12000,
          },
          () => plan!
        );
        if (planRes.data?.subQuestions?.length) {
          plan = {
            subQuestions: planRes.data.subQuestions.slice(0, 4),
            targetDimensions: (planRes.data.targetDimensions || ['Pricing', 'Product', 'Positioning']).slice(0, 5),
          };
          planModel = planRes.usedModel;
          planStatus = planRes.usedProvider === 'heuristic' ? 'FALLBACK' : 'COMPLETED';
          if (planRes.usedProvider === 'heuristic') degradedMode = true;
        }
      } catch (err: any) {
        logger.warn('[Collaboration] Planning fallback activated:', err.message);
        degradedMode = true;
      }
    } else {
      degradedMode = true;
    }

    stages.push({
      stage: '1. Research Planning',
      modelUsed: planModel,
      endpointType: 'CHAT',
      status: planStatus,
      latencyMs: Date.now() - tPlan,
      summary: `${plan.subQuestions.length} sub-questions scoped across [${plan.targetDimensions.join(', ')}]`,
    });

    // Stage 2: Grounded Fact Extraction (only citing verified workspace source URLs!)
    const tExt = Date.now();
    let extractedFacts: CollaborationWorkflowResult['extractedFacts'] = sourceSnippets.slice(0, 6).map(s => ({
      claim: s.claim,
      category: s.category,
      sourceUrl: s.sourceUrl,
      confidence: 'HIGH',
      verifiedSource: true,
    }));
    let extractModel = 'workspace-evidence-store';
    let extractStatus: 'COMPLETED' | 'FALLBACK' = 'COMPLETED';

    if (sourceSnippets.length > 0) {
      try {
        const extRes = await aiOrchestrator.orchestrateStructured<{
          facts: Array<{ claim: string; category: string; sourceUrl: string; confidence: string }>;
        }>(
          {
            taskType: 'RESEARCH_EXTRACTION',
            prompt: `Select and structure up to 6 key verified facts relevant to: "${params.objective}".
You MUST ONLY use sourceUrl values from this verified evidence list. NEVER invent a URL.
Evidence:
${JSON.stringify(sourceSnippets.slice(0, 12))}
Return strict JSON: {"facts":[{"claim":"...","category":"Pricing","sourceUrl":"https://...","confidence":"HIGH"}]}`,
            workspaceId: params.workspaceId,
            userId: params.userId,
            timeoutPerModelMs: 14000,
          },
          () => ({ facts: extractedFacts })
        );
        if (Array.isArray(extRes.data?.facts) && extRes.data.facts.length > 0) {
          // Provenance verification: strip any claim whose sourceUrl isn't in retrieved workspace sources
          const verified = extRes.data.facts
            .filter(f => f.sourceUrl && allowedUrls.has(f.sourceUrl))
            .map(f => ({
              claim: String(f.claim || ''),
              category: String(f.category || 'Product'),
              sourceUrl: f.sourceUrl,
              confidence: String(f.confidence || 'MEDIUM'),
              verifiedSource: true,
            }));
          if (verified.length > 0) {
            extractedFacts = verified;
          }
          extractModel = extRes.usedModel;
          extractStatus = extRes.usedProvider === 'heuristic' ? 'FALLBACK' : 'COMPLETED';
        }
      } catch {
        extractStatus = 'FALLBACK';
        degradedMode = true;
      }
    }

    stages.push({
      stage: '2. Grounded Fact Extraction',
      modelUsed: extractModel,
      endpointType: 'CHAT',
      status: extractStatus,
      latencyMs: Date.now() - tExt,
      summary: `Validated ${extractedFacts.length} facts with 100% retrieved URL provenance`,
    });

    // Stage 3 & 4 Parallel: Perplexity Decider classification + Contradiction Check
    const tCross = Date.now();
    const [deciderResult, conflictResult] = await Promise.all([
      modelRouter.classifyWithDeciderOrFallback({
        workspaceId: params.workspaceId,
        userId: params.userId,
        stateText: `Objective: ${params.objective}\nTop Claims:\n${extractedFacts.map(f => f.claim).join('\n')}`,
        questionKey: 'primary_focus',
        choices: {
          Pricing: 'Pricing tiers, packaging, monetization changes, and TCO',
          Product: 'Features, integrations, AI capabilities, and technical differentiation',
          Positioning: 'Messaging, ICP focus, GTM channels, and market positioning',
        },
        scoreCriteria: ['Strong competitive signal present'],
      }),
      aiOrchestrator.orchestrateStructured<{
        contradictions: Array<{ topic: string; description: string; severity: 'HIGH' | 'MEDIUM' | 'LOW' }>;
      }>(
        {
          taskType: 'CONFLICT_ANALYSIS',
          prompt: `Examine these claims for pricing/feature contradictions or tension points relevant to "${params.objective}".
Claims: ${JSON.stringify(extractedFacts)}
Return strict JSON: {"contradictions":[{"topic":"...","description":"...","severity":"MEDIUM"}]}`,
          workspaceId: params.workspaceId,
          userId: params.userId,
          timeoutPerModelMs: 14000,
        },
        () => ({ contradictions: [] })
      ),
    ]);

    stages.push({
      stage: '3. Signal Classification (Decisions API)',
      modelUsed: deciderResult.modelUsed,
      endpointType: deciderResult.endpointUsed === 'HEURISTIC' ? 'CHAT' : deciderResult.endpointUsed,
      status: deciderResult.endpointUsed === 'HEURISTIC' ? 'FALLBACK' : 'COMPLETED',
      latencyMs: deciderResult.latencyMs,
      summary: `Primary angle: ${deciderResult.choice} (confidence ${(deciderResult.confidence * 100).toFixed(0)}%)`,
    });

    const contradictions = Array.isArray(conflictResult.data?.contradictions)
      ? conflictResult.data.contradictions.slice(0, 5)
      : [];

    stages.push({
      stage: '4. Cross-Model Consistency Check',
      modelUsed: conflictResult.usedModel,
      endpointType: 'CHAT',
      status: conflictResult.usedProvider === 'heuristic' ? 'FALLBACK' : 'COMPLETED',
      latencyMs: Date.now() - tCross,
      summary: `Identified ${contradictions.length} potential claim conflicts/tensions`,
    });

    // Stage 5 & 6: Embed & Rerank Workspace Evidence via Nemotron Embed + Nemotron Rerank 8B
    const tRag = Date.now();
    await vectorRagService.syncWorkspaceVectorIndex(params.workspaceId, { userId: params.userId });
    const ragRes = await vectorRagService.retrieveAndRerank(params.workspaceId, params.objective, {
      topK: 14,
      rerankTopN: 6,
      userId: params.userId,
    });

    stages.push({
      stage: '5. Vector Embed & Semantic Rerank',
      modelUsed: ragRes.modelUsed,
      endpointType: ragRes.rerankedVia === 'OPENROUTER_RERANK_API' ? 'RERANK' : 'EMBEDDINGS',
      status: ragRes.rerankedVia === 'OPENROUTER_RERANK_API' ? 'COMPLETED' : 'FALLBACK',
      latencyMs: Date.now() - tRag,
      summary: `Reranked ${ragRes.results.length} evidence passages via ${ragRes.rerankedVia}`,
    });

    // Stage 7 & 8: Deep Reasoning Synthesis & Provenance-Checked Report
    const tSynth = Date.now();
    const fallbackSynthesis = {
      executiveSummary: `Analyzed ${extractedFacts.length} verified facts and ${ragRes.results.length} reranked passages for "${params.objective}" (primary theme: ${deciderResult.choice}).`,
      strategicRecommendations: [
        `Prioritize GTM differentiation around ${deciderResult.choice} backed by verified citations.`,
      ],
      productGaps: contradictions.map(c => c.topic).slice(0, 3),
      citedSourceUrls: Array.from(new Set(extractedFacts.map(f => f.sourceUrl).filter(Boolean))),
    };

    const synthRes = await aiOrchestrator.orchestrateStructured<{
      executiveSummary: string;
      strategicRecommendations: string[];
      productGaps: string[];
      citedSourceUrls: string[];
    }>(
      {
        taskType: 'COMPLEX_REASONING',
        prompt: `Synthesize an executive decision brief for: "${params.objective}".
Primary Classified Theme: ${deciderResult.choice}
Verified Facts: ${JSON.stringify(extractedFacts)}
Reranked Top Passages: ${JSON.stringify(ragRes.results.map(r => ({ title: r.title, snippet: r.content.slice(0, 220), url: r.sourceUrl, rerankScore: r.rerankScore })))}
Detected Contradictions: ${JSON.stringify(contradictions)}

Strict rule: Only cite URLs that appear in the input facts/passages. Never invent URLs.
Return strict JSON:
{
  "executiveSummary": "...",
  "strategicRecommendations": ["..."],
  "productGaps": ["..."],
  "citedSourceUrls": ["https://..."]
}`,
        workspaceId: params.workspaceId,
        userId: params.userId,
        timeoutPerModelMs: 18000,
      },
      () => fallbackSynthesis
    );

    const validatedUrls = Array.from(
      new Set(
        (synthRes.data?.citedSourceUrls || fallbackSynthesis.citedSourceUrls)
          .filter(u => allowedUrls.has(u) || ragRes.results.some(r => r.sourceUrl === u))
      )
    );

    stages.push({
      stage: '6. Reasoning Synthesis & Provenance Check',
      modelUsed: synthRes.usedModel,
      endpointType: 'CHAT',
      status: synthRes.usedProvider === 'heuristic' ? 'FALLBACK' : 'COMPLETED',
      latencyMs: Date.now() - tSynth,
      summary: `Synthesized report with ${validatedUrls.length} provenance-verified citations`,
    });

    return {
      success: true,
      workflowId,
      workspaceId: params.workspaceId,
      objective: params.objective,
      degradedMode,
      stages,
      plan,
      extractedFacts,
      contradictions,
      rerankedEvidenceCount: ragRes.results.length,
      synthesis: {
        executiveSummary: synthRes.data?.executiveSummary || fallbackSynthesis.executiveSummary,
        strategicRecommendations: synthRes.data?.strategicRecommendations || fallbackSynthesis.strategicRecommendations,
        productGaps: synthRes.data?.productGaps || fallbackSynthesis.productGaps,
        citedSourceUrls: validatedUrls,
      },
      totalLatencyMs: Date.now() - startTime,
    };
  }
}

export const multiModelCollaborationEngine = new MultiModelCollaborationEngine();
