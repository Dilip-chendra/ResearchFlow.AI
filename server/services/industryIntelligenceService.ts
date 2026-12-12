import { db } from '../db/store';
import { neonAdapter } from '../db/neonAdapter';
import {
  IndustryIntelligenceFramework,
  IndustrySlug,
  OpportunityScoringWeights,
  WorkspaceFactCorrectionRecord,
  WorkspacePersonalizationProfile,
} from '../../src/types';

export const DEFAULT_OPPORTUNITY_WEIGHTS: OpportunityScoringWeights = {
  customerDemandFrequency: 15,
  problemSeverity: 14,
  evidenceStrength: 15,
  evidenceRecency: 10,
  competitorWeaknessGap: 14,
  marketGrowthMacro: 10,
  executionFeasibility: 11,
  strategicFit: 11,
  regulatoryComplexityPenalty: 6,
  uncertaintyPenalty: 8,
};

const BENCHMARK_POLICY_NOTE =
  'Framework defines analytical dimensions and KPI formulas only. Zero industry average benchmarks or conversion targets are fabricated; attach real primary sources per workspace.';

export const INDUSTRY_FRAMEWORKS: Record<IndustrySlug, IndustryIntelligenceFramework> = {
  b2b_saas: {
    slug: 'b2b_saas',
    name: 'B2B SaaS (Primary Deep Blueprint)',
    priorityTier: 'PRIMARY_DEEP',
    targetSegments: ['Bootstrapped & Seed SaaS', 'Mid-Market Ops & RevOps', 'Enterprise Security/IT Buyers'],
    pricingModels: ['Freemium PLG', 'Per-Seat Tiered SaaS', 'Usage / Metered Hybrid', 'Enterprise Annual Custom Floor'],
    acquisitionChannels: ['Comparison SEO & Alternatives Pages', 'GitHub/Developer Ecosystem', 'Partner Integrations & Marketplaces', 'Outbound Intent Sequences'],
    keyMetricsDefinition: [
      'Entry Monthly USD Floor (normalized across annual/monthly toggles)',
      'Enterprise SSO/Audit-Log Gating Multiplier',
      'Time-to-First-Value & Free-Tier Friction Score',
      'Buyer Churn Triggers (Stack Exchange / Community Pain Signals)',
    ],
    painThemes: ['Seat minimum lock-in', 'Opaque Enterprise gating', 'Integration/webhook fragility', 'Slow migration & billing surprise'],
    regulatoryAndComplianceChecks: ['SOC 2 Type II disclosure', 'GDPR/DPA subprocessors list', 'SSO/SAML availability below Enterprise tier'],
    recommendedFreeProviders: ['competitor_extractor', 'internet_archive_wayback', 'hacker_news_api', 'stackexchange_api', 'github_rest_api', 'npm_registry_api'],
    opportunityHeuristics: [
      'Transparent tier switcher wedge against competitors gating SSO/RBAC above $70+/seat',
      'Zero-friction sandbox positioning when top 2 competitors require book-a-demo calls',
    ],
    knownBlindSpots: [
      'Private enterprise net-dollar-retention & off-rate-card discounting cannot be observed from public pages.',
      'Technical community forums under-represent non-technical procurement executives.',
    ],
    benchmarkPolicyNote: BENCHMARK_POLICY_NOTE,
  },
  marketing_agencies: {
    slug: 'marketing_agencies',
    name: 'Marketing & Growth Agencies (Primary Deep Blueprint)',
    priorityTier: 'PRIMARY_DEEP',
    targetSegments: ['B2B Demand Gen Teams', 'Multi-Location SMB Retainers', 'Ecommerce Paid Media & SEO Accounts'],
    pricingModels: ['Monthly Retainer', 'Performance / % Media Spend Hybrid', 'Productized Audit Sprint', 'Fixed-Scope Campaign Package'],
    acquisitionChannels: ['Case Study & Attribution Proof', 'Industry Vertical Audit Lead Magnets', 'Agency Partner Referrals', 'Public RFP / Tender Portals'],
    keyMetricsDefinition: [
      'Service Turnaround Latency & Audit Depth',
      'Retainer Lock-In Duration vs Month-to-Month Flexibility',
      'Deliverable Transparency (Campaign Brief + Task Traceability)',
      'Client Churn Drivers (Generic AI Copy & Unverified Claims)',
    ],
    painThemes: ['Generic outsourced deliverables', 'Opaque reporting attribution', 'High minimum monthly retainers', 'Slow campaign turnaround'],
    regulatoryAndComplianceChecks: ['FTC/ASA ad disclosure compliance', 'GDPR first-party audience consent', 'Verified trademark/claim substantiation'],
    recommendedFreeProviders: ['competitor_extractor', 'rss_atom_feeds', 'gdelt_news_api', 'hacker_news_api', 'world_bank_api', 'usaspending_api'],
    opportunityHeuristics: [
      'Productized 14-day evidence-backed strategy sprint against $5k/mo locked retainers',
      'Citation-verified competitive intelligence reports replacing generic LLM decks',
    ],
    knownBlindSpots: [
      'Closed agency client retainers & creative win-rates require workspace CRM outcome logging.',
    ],
    benchmarkPolicyNote: BENCHMARK_POLICY_NOTE,
  },
  d2c_ecommerce: {
    slug: 'd2c_ecommerce',
    name: 'D2C Ecommerce Brands',
    priorityTier: 'CORE_TEMPLATE',
    targetSegments: ['Repeat Subscription Consumers', 'Impulse Social Buyers', 'Specialty Category Enthusiasts'],
    pricingModels: ['Unit SKU Pricing', 'Subscribe & Save', 'Bundled AOV Tiers'],
    acquisitionChannels: ['Creator/Social Commerce', 'Comparison Shopping Search', 'Retention Email/SMS Flows'],
    keyMetricsDefinition: ['Bundle vs Single-SKU Pricing Gap', 'Shipping Threshold & Subscription Discount Depth', 'Macro Retail CPI Trend'],
    painThemes: ['Shipping delays & return friction', 'Subscription cancellation hurdles', 'Quality inconsistency'],
    regulatoryAndComplianceChecks: ['Automatic renewal cancellation rules', 'Country-specific GST/VAT pricing clarity'],
    recommendedFreeProviders: ['competitor_extractor', 'world_bank_api', 'frankfurter_api', 'internet_archive_wayback'],
    opportunityHeuristics: ['Highlight transparent return/subscription policies vs dark-pattern checkout flows.'],
    knownBlindSpots: ['Paid Meta/TikTok ROAS & unit fulfillment COGS are internal metrics only.'],
    benchmarkPolicyNote: BENCHMARK_POLICY_NOTE,
  },
  fintech: {
    slug: 'fintech',
    name: 'Fintech & Financial Infrastructure',
    priorityTier: 'CORE_TEMPLATE',
    targetSegments: ['SMB Treasury & Payroll', 'Cross-Border SaaS Platforms', 'Embedded Finance Developers'],
    pricingModels: ['Bps Transaction Take Rate', 'FX Markup + Monthly Platform Fee', 'Tiered API Volume'],
    acquisitionChannels: ['API Developer Documentation', 'Regulatory Compliance Trust Pages', 'Accounting/ERP Ecosystems'],
    keyMetricsDefinition: ['Basis-Point Fee Spread', 'FX Settlement Transparency', 'SEC / GLEIF Entity Verification'],
    painThemes: ['Hidden FX markups', 'Unexpected payout holds', 'Rigid compliance onboarding queues'],
    regulatoryAndComplianceChecks: ['SEC EDGAR 10-K/S-1 disclosures', 'GLEIF LEI registration check', 'PCI-DSS / regional licensing'],
    recommendedFreeProviders: ['sec_edgar_api', 'gleif_lei_api', 'frankfurter_api', 'world_bank_api', 'imf_sdmx_api'],
    opportunityHeuristics: ['Zero-hidden-FX fee calculator paired with verified entity disclosures.'],
    knownBlindSpots: ['Banking partner interchange splits are non-public.'],
    benchmarkPolicyNote: BENCHMARK_POLICY_NOTE,
  },
  healthcare_services: {
    slug: 'healthcare_services',
    name: 'Healthcare Services & Digital Health',
    priorityTier: 'CORE_TEMPLATE',
    targetSegments: ['Outpatient Clinics', 'B2B Payer/Provider Ops', 'Telehealth Coordinators'],
    pricingModels: ['Per-Provider Seat', 'Per-Encounter / Episode', 'Enterprise Health System License'],
    acquisitionChannels: ['Clinical Workflow Case Evidence', 'PubMed/Crossref Research Citations', 'EHR Marketplace Partnerships'],
    keyMetricsDefinition: ['Peer-Reviewed Evidence Density', 'Implementation Burden Score', 'Compliance Disclosure Clarity'],
    painThemes: ['EHR manual data re-entry', 'Prior authorization delays', 'Regulatory liability uncertainty'],
    regulatoryAndComplianceChecks: ['HIPAA BAA availability', 'Zero clinical medical advice claims unless certified'],
    recommendedFreeProviders: ['pubmed_ncbi_api', 'crossref_api', 'usaspending_api', 'competitor_extractor'],
    opportunityHeuristics: ['Workflow automation grounded strictly in operational admin time savings without clinical claims.'],
    knownBlindSpots: ['Patient health outcomes & payer reimbursement schedules require private clinical data.'],
    benchmarkPolicyNote: BENCHMARK_POLICY_NOTE,
  },
  edtech: {
    slug: 'edtech',
    name: 'EdTech & Workforce Upskilling',
    priorityTier: 'CORE_TEMPLATE',
    targetSegments: ['University & K12 Procurement', 'Corporate L&D Budgets', 'Self-Serve Cohort Learners'],
    pricingModels: ['Annual Institutional License', 'Cohort Tuition', 'Freemium Learner Tier'],
    acquisitionChannels: ['Open Curriculum Samples', 'Institutional Grant Alignments', 'Employer Tuition Partnerships'],
    keyMetricsDefinition: ['Academic Calendar Procurement Alignment', 'Credential Portability Signals', 'Accessibility Compliance'],
    painThemes: ['Low course completion rates', 'LMS integration friction', 'Opaque institutional pricing'],
    regulatoryAndComplianceChecks: ['FERPA / COPPA data privacy disclosures', 'WCAG accessibility statements'],
    recommendedFreeProviders: ['openalex_api', 'crossref_api', 'world_bank_api', 'competitor_extractor'],
    opportunityHeuristics: ['Outcome-verified cohort pilot targeting corporate L&D teams over annual lock-in contracts.'],
    knownBlindSpots: ['Institutional RFPs often negotiate unpublished multi-year discounts.'],
    benchmarkPolicyNote: BENCHMARK_POLICY_NOTE,
  },
  developer_tools: {
    slug: 'developer_tools',
    name: 'Developer Tools & Infrastructure',
    priorityTier: 'CORE_TEMPLATE',
    targetSegments: ['Platform Engineering & DevOps', 'AI Application Builders', 'OSS Maintainers'],
    pricingModels: ['Open-Core + Managed Cloud', 'Compute-Second / API Call Usage', 'Team Governance Tier'],
    acquisitionChannels: ['GitHub Open-Source Adoption', 'npm/PyPI Package Velocity', 'CLI Quickstart Docs', 'HN/StackExchange Problem Solutions'],
    keyMetricsDefinition: ['GitHub Stars/Release Cadence', 'npm Weekly Downloads Momentum', 'Self-Hosted vs Cloud Feature Gate'],
    painThemes: ['Vendor cloud lock-in', 'Surprise bandwidth/seat billing', 'Breaking SDK upgrades'],
    regulatoryAndComplianceChecks: ['OSS license compatibility (MIT/Apache vs BSL/AGPL)', 'SOC 2 & VPC/on-prem deployment disclosure'],
    recommendedFreeProviders: ['github_rest_api', 'npm_registry_api', 'pypi_json_api', 'stackexchange_api', 'hacker_news_api'],
    opportunityHeuristics: ['Open-standard SDK migration wedge when incumbent switches from permissive OSS to restrictive licensing.'],
    knownBlindSpots: ['Internal enterprise self-hosted clusters do not report public telemetry.'],
    benchmarkPolicyNote: BENCHMARK_POLICY_NOTE,
  },
  ai_automation_services: {
    slug: 'ai_automation_services',
    name: 'AI Workflow & Automation Services',
    priorityTier: 'CORE_TEMPLATE',
    targetSegments: ['Operations Leaders', 'Mid-Market Finance/Support Automation', 'Boutique AI Implementation Partners'],
    pricingModels: ['Setup Audit + Monthly Managed Ops', 'Usage-Based Workflow Credits', 'Fixed Deliverable Sprint'],
    acquisitionChannels: ['Proven ROI Workflow Blueprints', 'Tool Stack Ecosystem Partnerships', 'ArXiv/Benchmark Credibility'],
    keyMetricsDefinition: ['Deterministic vs LLM Cost Ratio', 'Hallucination / Verification Guardrail Depth', 'Model Fallback Reliability'],
    painThemes: ['Brittle prompt demos breaking in production', 'Unpredictable token bills', 'Zero source provenance'],
    regulatoryAndComplianceChecks: ['Zero-training customer data policy', 'Human-in-the-loop approval disclosures'],
    recommendedFreeProviders: ['arxiv_api', 'github_rest_api', 'hacker_news_api', 'competitor_extractor'],
    opportunityHeuristics: ['Differentiate on deterministic auditability and $0-waste bounded model execution vs opaque wrappers.'],
    knownBlindSpots: ['Client internal workflow failure logs must be measured post-deployment.'],
    benchmarkPolicyNote: BENCHMARK_POLICY_NOTE,
  },
  local_b2b_services: {
    slug: 'local_b2b_services',
    name: 'Regional & Local B2B Services',
    priorityTier: 'CORE_TEMPLATE',
    targetSegments: ['Multi-Site Trades & Facilities', 'Regional Logistics & Legal/Accounting Firms'],
    pricingModels: ['Fixed Monthly SLA', 'Project Bid + Retainer', 'Per-Location Licensing'],
    acquisitionChannels: ['Regional Search & Directory Proof', 'Chamber/Association Partnerships', 'Public Contract Awards'],
    keyMetricsDefinition: ['Geographic Coverage Footprint', 'SLA Response Guarantee Clarity', 'Public Procurement Award Presence'],
    painThemes: ['Unreliable vendor communication', 'Hidden travel/rush fees', 'Fragmented regional billing'],
    regulatoryAndComplianceChecks: ['Regional business licensing', 'Insured liability disclosure'],
    recommendedFreeProviders: ['competitor_extractor', 'usaspending_api', 'world_bank_api', 'gdelt_news_api'],
    opportunityHeuristics: ['Standardized SLA guarantee + transparent regional tier matrix.'],
    knownBlindSpots: ['Word-of-mouth referrals and offline bids dominate local win/loss attribution.'],
    benchmarkPolicyNote: BENCHMARK_POLICY_NOTE,
  },
  digital_marketplaces: {
    slug: 'digital_marketplaces',
    name: 'Two-Sided Digital Marketplaces',
    priorityTier: 'CORE_TEMPLATE',
    targetSegments: ['Supply-Side Vendors/Creators', 'Demand-Side Repeat Buyers', 'Enterprise Managed Sourcing'],
    pricingModels: ['Seller Take-Rate %', 'Buyer Service Fee', 'Promoted Listing Subscription'],
    acquisitionChannels: ['Programmatic Category/Supply Pages', 'Supply-Led Distribution', 'Trust & Escrow Guarantees'],
    keyMetricsDefinition: ['Published Take-Rate vs Subscription Hybrid', 'Verification & Escrow Protections', 'Supply Disintermediation Risk'],
    painThemes: ['High marketplace commission bites', 'Low lead quality / race-to-bottom pricing', 'Payment dispute friction'],
    regulatoryAndComplianceChecks: ['Seller KYC / tax form rules', 'Transparent dispute resolution policy'],
    recommendedFreeProviders: ['competitor_extractor', 'internet_archive_wayback', 'hacker_news_api', 'world_bank_api'],
    opportunityHeuristics: ['Lower verified-supplier take rate + transparent escrow quality badges to attract anchor supply.'],
    knownBlindSpots: ['On-platform liquidity & GMV leakage off-platform are internal telemetry only.'],
    benchmarkPolicyNote: BENCHMARK_POLICY_NOTE,
  },
};

export const industryIntelligenceService = {
  listFrameworks(): IndustryIntelligenceFramework[] {
    return Object.values(INDUSTRY_FRAMEWORKS);
  },

  getFramework(slug: string): IndustryIntelligenceFramework | undefined {
    return INDUSTRY_FRAMEWORKS[slug as IndustrySlug];
  },

  async setActiveWorkspaceFramework(workspaceId: string, slug: IndustrySlug): Promise<IndustryIntelligenceFramework> {
    const fw = INDUSTRY_FRAMEWORKS[slug];
    if (!fw) {
      throw new Error(`Unsupported industry framework slug "${slug}".`);
    }
    db.saveWorkspaceIndustryFramework(workspaceId, slug, fw);

    const sql = (neonAdapter as any).sql;
    if (sql && neonAdapter.isAvailable()) {
      try {
        await sql.transaction([
          sql`SELECT set_config('app.current_workspace_id', ${workspaceId}, true)`,
          sql`UPDATE industry_intelligence_frameworks SET active = FALSE, updated_at = NOW() WHERE workspace_id = ${workspaceId}`,
          sql`
            INSERT INTO industry_intelligence_frameworks (id, workspace_id, industry_slug, config_json, active, updated_at)
            VALUES (${`ind_${workspaceId}_${slug}`}, ${workspaceId}, ${slug}, ${JSON.stringify(fw)}::jsonb, TRUE, NOW())
            ON CONFLICT (workspace_id, industry_slug) DO UPDATE SET
              config_json = EXCLUDED.config_json,
              active = TRUE,
              updated_at = NOW()
          `,
        ]);
      } catch {
        // Offline / pre-DDL safe
      }
    }
    return fw;
  },

  getPersonalizationProfile(workspaceId: string): WorkspacePersonalizationProfile {
    const ws = db.getWorkspace(workspaceId);
    const activeFw = db.getActiveWorkspaceIndustryFramework(workspaceId);
    const ctxCorr = db
      .listWorkspaceCorrections(workspaceId, 'WORKSPACE_CONTEXT')
      .find((c) => c.targetKey === 'profile');
    const weightCorr = db
      .listWorkspaceCorrections(workspaceId, 'OPPORTUNITY_WEIGHTS')
      .find((c) => c.targetKey === 'weights');

    const inferSlug = (): IndustrySlug => {
      if (activeFw?.industrySlug) return activeFw.industrySlug;
      const ind = (ws?.industry || '').toLowerCase();
      if (/agency|marketing|seo|creative/.test(ind)) return 'marketing_agencies';
      if (/fintech|pay|bank/.test(ind)) return 'fintech';
      if (/health|med|clinic/.test(ind)) return 'healthcare_services';
      if (/edtech|edu|learn/.test(ind)) return 'edtech';
      if (/dev|infra|cloud|api/.test(ind)) return 'developer_tools';
      if (/ai|auto/.test(ind)) return 'ai_automation_services';
      if (/ecom|retail|d2c/.test(ind)) return 'd2c_ecommerce';
      if (/market/.test(ind)) return 'digital_marketplaces';
      return 'b2b_saas';
    };

    const p = ctxCorr?.payload || {};
    const w = weightCorr?.payload || {};
    return {
      workspaceId,
      industrySlug: (p.industrySlug as IndustrySlug) || inferSlug(),
      companyName: String(p.companyName || ws?.businessName || ws?.name || 'Workspace Business'),
      targetGeography: String(p.targetGeography || 'North America & Global'),
      primaryBuyerSegment: String(p.primaryBuyerSegment || ws?.targetAudience || 'B2B Operators & Founders'),
      positioningStatement: String(p.positioningStatement || ws?.description || ''),
      riskTolerance: (p.riskTolerance as WorkspacePersonalizationProfile['riskTolerance']) || 'BALANCED',
      priorities: Array.isArray(p.priorities) ? p.priorities : ['Win competitor switchers', 'Validate buyer pain before build'],
      opportunityWeights: { ...DEFAULT_OPPORTUNITY_WEIGHTS, ...w },
      updatedAt: ctxCorr?.updatedAt || weightCorr?.updatedAt || ws?.createdAt || new Date().toISOString(),
    };
  },

  async savePersonalizationProfile(
    workspaceId: string,
    updates: Partial<Omit<WorkspacePersonalizationProfile, 'workspaceId' | 'updatedAt'>>,
    userId?: string
  ): Promise<WorkspacePersonalizationProfile> {
    const current = this.getPersonalizationProfile(workspaceId);
    const nowIso = new Date().toISOString();

    if (updates.industrySlug && updates.industrySlug !== current.industrySlug) {
      await this.setActiveWorkspaceFramework(workspaceId, updates.industrySlug);
    }

    const nextWeights: OpportunityScoringWeights = updates.opportunityWeights
      ? { ...current.opportunityWeights, ...updates.opportunityWeights }
      : current.opportunityWeights;

    const ctxPayload = {
      industrySlug: updates.industrySlug || current.industrySlug,
      companyName: updates.companyName ?? current.companyName,
      targetGeography: updates.targetGeography ?? current.targetGeography,
      primaryBuyerSegment: updates.primaryBuyerSegment ?? current.primaryBuyerSegment,
      positioningStatement: updates.positioningStatement ?? current.positioningStatement,
      riskTolerance: updates.riskTolerance ?? current.riskTolerance,
      priorities: updates.priorities ?? current.priorities,
    };

    const ctxRec: WorkspaceFactCorrectionRecord = {
      id: `corr_${workspaceId}_ws_ctx`,
      workspaceId,
      targetType: 'WORKSPACE_CONTEXT',
      targetKey: 'profile',
      payload: ctxPayload,
      createdByUserId: userId,
      notes: 'Workspace personalized intelligence profile',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.saveWorkspaceCorrection(ctxRec);

    const wRec: WorkspaceFactCorrectionRecord = {
      id: `corr_${workspaceId}_opp_weights`,
      workspaceId,
      targetType: 'OPPORTUNITY_WEIGHTS',
      targetKey: 'weights',
      payload: nextWeights,
      createdByUserId: userId,
      notes: 'Configured opportunity scoring dimensions',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.saveWorkspaceCorrection(wRec);

    const sql = (neonAdapter as any).sql;
    if (sql && neonAdapter.isAvailable()) {
      for (const rec of [ctxRec, wRec]) {
        try {
          await sql.transaction([
            sql`SELECT set_config('app.current_workspace_id', ${workspaceId}, true)`,
            sql`
              INSERT INTO workspace_fact_corrections (id, workspace_id, target_type, target_key, payload_json, created_by_user_id, notes, created_at, updated_at)
              VALUES (${rec.id}, ${workspaceId}, ${rec.targetType}, ${rec.targetKey}, ${JSON.stringify(rec.payload)}::jsonb, ${userId || null}, ${rec.notes || null}, NOW(), NOW())
              ON CONFLICT (workspace_id, target_type, target_key) DO UPDATE SET
                payload_json = EXCLUDED.payload_json,
                updated_at = NOW()
            `,
          ]);
        } catch {
          // Offline / pre-DDL safe
        }
      }
    }

    return this.getPersonalizationProfile(workspaceId);
  },
};
