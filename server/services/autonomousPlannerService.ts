import { db } from '../db/store';
import { intelligenceMemoryService } from './intelligenceMemoryService';
import { industryIntelligenceService } from './industryIntelligenceService';
import {
  AutonomousModeBudget,
  AutonomousPlan,
  AutonomousPlanStep,
  AutonomousResearchMode,
} from '../../src/types';

export const AUTONOMOUS_MODE_BUDGETS: Record<AutonomousResearchMode, AutonomousModeBudget> = {
  QUICK: {
    mode: 'QUICK',
    maxConcurrency: 3,
    maxExternalRequests: 4,
    maxModelCalls: 0,
    maxAgentTimeoutMs: 6_000,
    maxTotalRunMs: 18_000,
    depthLabel: 'Memory-First Deterministic Synthesis ($0)',
  },
  STANDARD: {
    mode: 'STANDARD',
    maxConcurrency: 3,
    maxExternalRequests: 10,
    maxModelCalls: 1,
    maxAgentTimeoutMs: 14_000,
    maxTotalRunMs: 42_000,
    depthLabel: 'Balanced Multi-Agent Verification & Contradiction Check ($0)',
  },
  DEEP: {
    mode: 'DEEP',
    maxConcurrency: 4,
    maxExternalRequests: 18,
    maxModelCalls: 2,
    maxAgentTimeoutMs: 16_000,
    maxTotalRunMs: 55_000,
    depthLabel: 'Extended Multi-Stage Intelligence & Traceability ($0 Bounded)',
  },
};

function classifyIntent(objective: string): AutonomousPlan['intent'] {
  const rules: Array<{ intent: AutonomousPlan['intent']; strong: RegExp; secondary?: RegExp }> = [
    {
      intent: 'COMPETITOR_BENCHMARK',
      strong: /\b(competitor|pricing|vs\.?|battlecard|moat)\b/gi,
      secondary: /\b(tier|switch|alternative)\b/gi,
    },
    {
      intent: 'MARKET_EXPANSION',
      strong: /\b(expand|expansion|tam|sam|som|cagr|market size)\b/gi,
      secondary: /\b(geography|macro|india|europe|uk)\b/gi,
    },
    {
      intent: 'CUSTOMER_PAIN_DISCOVERY',
      strong: /\b(complaints?|voice of customer|churn|pain points?|customer pain)\b/gi,
      secondary: /\b(pain|onboarding|retention|segment)\b/gi,
    },
    {
      intent: 'TECH_STACK_ECOSYSTEM',
      strong: /\b(tech stack|npm|pypi|open.?source|github|patent|r&d|sdk|stack)\b/gi,
      secondary: /\b(tech|architecture|research papers)\b/gi,
    },
    {
      intent: 'PRODUCT_LAUNCH_GTM',
      strong: /\b(gtm|go-to-market|launch plan|campaign|agency)\b/gi,
      secondary: /\b(launch|funnel|conversion)\b/gi,
    },
  ];
  let bestIntent: AutonomousPlan['intent'] = 'STRATEGIC_AUDIT';
  let bestScore = 0;
  for (const r of rules) {
    const strongHits = (objective.match(r.strong) || []).length * 2;
    const secHits = r.secondary ? (objective.match(r.secondary) || []).length : 0;
    const total = strongHits + secHits;
    if (total > bestScore) {
      bestScore = total;
      bestIntent = r.intent;
    }
  }
  return bestIntent;
}

function detectGeographyCodes(objective: string): string[] {
  const codes: string[] = [];
  if (/\b(india|indian|bengaluru|mumbai|delhi|inr)\b/i.test(objective)) codes.push('IND');
  if (/\b(europe|european|eu|germany|france|eur)\b/i.test(objective)) codes.push('DEU');
  if (/\b(uk|united kingdom|britain|london|gbp)\b/i.test(objective)) codes.push('GBR');
  if (/\b(us|usa|united states|america|usd)\b/i.test(objective) || codes.length === 0) codes.push('USA');
  return Array.from(new Set(codes)).slice(0, 3);
}

function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s,;)"]+/gi) || [];
  return Array.from(new Set(matches)).slice(0, 4);
}

export class AutonomousPlannerService {
  public buildPlan(input: {
    workspaceId: string;
    objective: string;
    mode: AutonomousResearchMode;
    competitorUrls?: string[];
    industry?: string;
    targetAudience?: string;
  }): AutonomousPlan {
    const objective = input.objective.trim();
    const budget = AUTONOMOUS_MODE_BUDGETS[input.mode] || AUTONOMOUS_MODE_BUDGETS.STANDARD;
    const ws = db.getWorkspace(input.workspaceId);
    const marketModel = db.getMarketModel(input.workspaceId);
    const personalization = industryIntelligenceService.getPersonalizationProfile(input.workspaceId);
    const activeFramework = industryIntelligenceService.getFramework(personalization.industrySlug);

    const intent = classifyIntent(objective);
    const geographyCodes = detectGeographyCodes(objective);
    const inlineUrls = extractUrls(objective);
    const competitorUrls = Array.from(
      new Set([...(input.competitorUrls || []).map((u) => u.trim()).filter(Boolean), ...inlineUrls])
    ).slice(0, 4);

    const industry =
      input.industry?.trim() || ws?.industry?.trim() || activeFramework?.name || marketModel?.marketCategory || 'B2B Technology & SaaS';
    const targetAudience =
      input.targetAudience?.trim() || personalization.primaryBuyerSegment || ws?.targetAudience?.trim() || marketModel?.targetCustomers || 'Decision Makers & Operators';
    const companyOrTopic = ws?.businessName?.trim() || personalization.companyName || objective.slice(0, 64);

    const memAgeHours = input.mode === 'DEEP' ? 6 : 24;
    const memory = intelligenceMemoryService.lookupReusableMemory(input.workspaceId, objective, memAgeHours);

    const hasReusableMarket = memory.reusableMarketReports.length > 0;
    const hasReusableCompetitor = memory.reusableCompetitors.length > 0 && competitorUrls.length === 0;
    const hasReusableCustomer = memory.reusableCustomerDossiers.length > 0;

    const requiredInformation: string[] = [
      `Macro & growth benchmarks across ${geographyCodes.join(', ')}`,
      competitorUrls.length > 0
        ? `Live packaging, pricing & capability extraction for ${competitorUrls.join(', ')}`
        : `Competitive positioning baseline for ${industry}`,
      `Verified buyer pain clusters & unmet needs (${targetAudience})`,
      'Technology ecosystem & open adoption telemetry',
      'Cross-source contradiction & claim verification',
    ];

    const steps: AutonomousPlanStep[] = [
      // Wave 1 — Parallel Discovery & Understand
      {
        stepId: 'step_market',
        agentId: 'market_intelligence',
        agentLabel: 'Market Intelligence Agent',
        pillar: 'UNDERSTAND',
        dependsOn: [],
        targetProviders: ['imf_sdmx_api', 'world_bank_api', 'frankfurter_api'],
        status: 'PENDING',
        reusedFromMemory: hasReusableMarket,
        externalCallsMade: 0,
        modelCallsMade: 0,
      },
      {
        stepId: 'step_competitor',
        agentId: 'competitor_intelligence',
        agentLabel: 'Competitor Intelligence Agent',
        pillar: 'DISCOVER',
        dependsOn: [],
        targetProviders: ['internet_archive_wayback', 'gleif_lei_api', 'wikidata_sparql_api'],
        status: 'PENDING',
        reusedFromMemory: hasReusableCompetitor,
        externalCallsMade: 0,
        modelCallsMade: 0,
      },
      {
        stepId: 'step_customer',
        agentId: 'customer_intelligence',
        agentLabel: 'Customer Intelligence Agent',
        pillar: 'DISCOVER',
        dependsOn: [],
        targetProviders: ['stackexchange_api', 'hacker_news_api', 'bluesky_atproto_api'],
        status: 'PENDING',
        reusedFromMemory: hasReusableCustomer,
        externalCallsMade: 0,
        modelCallsMade: 0,
      },
      {
        stepId: 'step_technology',
        agentId: 'technology_intelligence',
        agentLabel: 'Technology Intelligence Agent',
        pillar: 'DISCOVER',
        dependsOn: [],
        targetProviders: ['github_rest_api', 'npm_registry_api', 'crossref_api', 'wikimedia_rest_api'],
        status: input.mode === 'QUICK' ? 'PENDING' : 'PENDING',
        reusedFromMemory: false,
        externalCallsMade: 0,
        modelCallsMade: 0,
      },
      // Wave 2 — Opportunity & Evidence Verification
      {
        stepId: 'step_opportunity',
        agentId: 'opportunity_discovery',
        agentLabel: 'Opportunity Discovery Agent',
        pillar: 'DISCOVER',
        dependsOn: ['step_market', 'step_competitor', 'step_customer', 'step_technology'],
        targetProviders: [],
        status: 'PENDING',
        reusedFromMemory: false,
        externalCallsMade: 0,
        modelCallsMade: 0,
      },
      {
        stepId: 'step_verification',
        agentId: 'evidence_verification',
        agentLabel: 'Evidence Verification Agent',
        pillar: 'DECIDE',
        dependsOn: ['step_market', 'step_competitor', 'step_customer', 'step_technology'],
        targetProviders: [],
        status: 'PENDING',
        reusedFromMemory: false,
        externalCallsMade: 0,
        modelCallsMade: 0,
      },
      // Wave 3 — Strategic Decision & Synthesis
      {
        stepId: 'step_decision',
        agentId: 'strategic_decision',
        agentLabel: 'Strategic Decision Agent',
        pillar: 'DECIDE',
        dependsOn: ['step_opportunity', 'step_verification'],
        targetProviders: [],
        status: 'PENDING',
        reusedFromMemory: false,
        externalCallsMade: 0,
        modelCallsMade: 0,
      },
      {
        stepId: 'step_synthesis',
        agentId: 'intelligence_synthesis',
        agentLabel: 'Intelligence Synthesis Agent',
        pillar: 'DECIDE',
        dependsOn: ['step_decision'],
        targetProviders: [],
        status: 'PENDING',
        reusedFromMemory: false,
        externalCallsMade: 0,
        modelCallsMade: 0,
      },
      // Wave 4 — Execute & Continuous Monitor
      {
        stepId: 'step_execution',
        agentId: 'execution_planning',
        agentLabel: 'Execution Planning Agent',
        pillar: 'EXECUTE',
        dependsOn: ['step_synthesis'],
        targetProviders: [],
        status: 'PENDING',
        reusedFromMemory: false,
        externalCallsMade: 0,
        modelCallsMade: 0,
      },
      {
        stepId: 'step_monitoring',
        agentId: 'monitoring',
        agentLabel: 'Monitoring Agent',
        pillar: 'EXECUTE',
        dependsOn: ['step_execution'],
        targetProviders: [],
        status: 'PENDING',
        reusedFromMemory: false,
        externalCallsMade: 0,
        modelCallsMade: 0,
      },
    ];

    const estimatedExternalRequests = Math.min(
      budget.maxExternalRequests,
      (hasReusableMarket ? 0 : 2) +
        (hasReusableCompetitor ? 0 : Math.max(1, competitorUrls.length)) +
        (hasReusableCustomer ? 0 : 2) +
        (input.mode === 'QUICK' ? 1 : 3)
    );

    return {
      intent,
      companyOrTopic,
      industry,
      geographyCodes,
      targetAudience,
      competitorUrls,
      requiredInformation,
      budget,
      steps,
    };
  }
}

export const autonomousPlannerService = new AutonomousPlannerService();
