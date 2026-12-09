export type SharedPlanTier = 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS';
export type SharedAIMode = 'MANAGED' | 'BYOK';

export interface SharedPlanQuotas {
  monthlyResearchRuns: number;
  monthlyCompetitorCrawls: number;
  monthlyAITokens: number;
  maxConcurrentJobs: number;
  maxCompetitorUniverse: number;
  warRoomAccess: boolean;
  exportReports: boolean;
  byokAllowed: boolean;
  priorityRouting: boolean;
  customIntegrations: boolean;
}

export interface SharedSubscriptionPlan {
  id: string;
  name: string;
  tier: SharedPlanTier;
  aiMode: SharedAIMode;
  monthlyPriceINR: number;
  yearlyPriceINR: number;
  description: string;
  features: string[];
  quotas: SharedPlanQuotas;
  highlighted?: boolean;
  badge?: string;
}

/**
 * Single authoritative source of truth for ResearchFlow AI public plans, INR pricing,
 * and workspace quotas — imported by both `server/billing/planCatalog.ts` and the public frontend.
 */
export const DEFAULT_PUBLIC_PLANS: SharedSubscriptionPlan[] = [
  {
    id: 'free',
    name: 'Free Community',
    tier: 'FREE',
    aiMode: 'MANAGED',
    monthlyPriceINR: 0,
    yearlyPriceINR: 0,
    description: 'Explore verified market intelligence and test research pipelines for early experiments.',
    badge: 'Free Forever',
    features: [
      '5 Deep Market Research Runs / month',
      '25 Competitor Crawl Pages / month',
      '100,000 Managed AI Tokens / month',
      'Market War Room & Cross-Source Evidence',
      'Export Markdown, CSV & JSON Briefs',
      'Bring Your Own Key (BYOK) Allowed',
    ],
    quotas: {
      monthlyResearchRuns: 5,
      monthlyCompetitorCrawls: 25,
      monthlyAITokens: 100000,
      maxConcurrentJobs: 2,
      maxCompetitorUniverse: 5,
      warRoomAccess: true,
      exportReports: true,
      byokAllowed: true,
      priorityRouting: false,
      customIntegrations: false,
    },
  },
  {
    id: 'starter_managed',
    name: 'Starter (Managed AI)',
    tier: 'STARTER',
    aiMode: 'MANAGED',
    monthlyPriceINR: 999,
    yearlyPriceINR: 9990,
    description: 'All-inclusive platform with zero API keys to configure. Ideal for solo founders and early PMs.',
    badge: 'Zero Setup',
    features: [
      '10 Deep Market Research Runs / month',
      '25 Competitor Crawl Pages / month',
      '500,000 Managed AI Tokens / month',
      'Cross-Source Conflict Detection',
      'Market War Room & Strategic Matrix',
      'Export PDF & Markdown Briefs',
      'Standard Multi-Model AI Routing',
      'Email Support (48h response)',
    ],
    quotas: {
      monthlyResearchRuns: 10,
      monthlyCompetitorCrawls: 25,
      monthlyAITokens: 500000,
      maxConcurrentJobs: 2,
      maxCompetitorUniverse: 10,
      warRoomAccess: true,
      exportReports: true,
      byokAllowed: false,
      priorityRouting: false,
      customIntegrations: false,
    },
  },
  {
    id: 'starter_byok',
    name: 'Starter (BYOK)',
    tier: 'STARTER',
    aiMode: 'BYOK',
    monthlyPriceINR: 399,
    yearlyPriceINR: 3990,
    description: 'Cost-efficient plan for teams using direct provider API keys with zero token markup.',
    badge: 'Direct API Keys',
    features: [
      '10 Deep Market Research Runs / month',
      '25 Competitor Crawl Pages / month',
      'Bring Your Own Key (OpenAI, Anthropic, Gemini, OpenRouter)',
      'Direct provider token billing (No markup)',
      'Cross-Source Conflict Detection',
      'Market War Room & Strategic Matrix',
      'Export PDF & Markdown Briefs',
      'Encrypted Key Vault',
    ],
    quotas: {
      monthlyResearchRuns: 10,
      monthlyCompetitorCrawls: 25,
      monthlyAITokens: 0,
      maxConcurrentJobs: 2,
      maxCompetitorUniverse: 10,
      warRoomAccess: true,
      exportReports: true,
      byokAllowed: true,
      priorityRouting: false,
      customIntegrations: false,
    },
  },
  {
    id: 'pro_managed',
    name: 'Pro (Managed AI)',
    tier: 'PRO',
    aiMode: 'MANAGED',
    monthlyPriceINR: 2999,
    yearlyPriceINR: 29990,
    highlighted: true,
    badge: 'Most Popular',
    description: 'Full competitive command center for fast-moving product marketing and strategy teams.',
    features: [
      '50 Deep Market Research Runs / month',
      '100 Competitor Crawl Pages / month',
      '2,500,000 Managed AI Tokens / month',
      'Unlimited Market War Room Simulations',
      'Competitor Move Monitor & Shift Tracking',
      'Custom Positioning & Campaign Briefs',
      'Priority AI Routing & Automatic Fallback',
      'Kanban Action Task Integration',
      'Priority Support (12h response)',
    ],
    quotas: {
      monthlyResearchRuns: 50,
      monthlyCompetitorCrawls: 100,
      monthlyAITokens: 2500000,
      maxConcurrentJobs: 5,
      maxCompetitorUniverse: 25,
      warRoomAccess: true,
      exportReports: true,
      byokAllowed: false,
      priorityRouting: true,
      customIntegrations: false,
    },
  },
  {
    id: 'pro_byok',
    name: 'Pro (BYOK)',
    tier: 'PRO',
    aiMode: 'BYOK',
    monthlyPriceINR: 1199,
    yearlyPriceINR: 11990,
    highlighted: true,
    badge: 'Most Popular',
    description: 'Pro command center powered by your enterprise API keys with direct provider pricing.',
    features: [
      '50 Deep Market Research Runs / month',
      '100 Competitor Crawl Pages / month',
      'Bring Your Own Key (OpenAI, Claude, Gemini, OpenRouter)',
      'Direct provider token billing (Zero markup)',
      'Unlimited Market War Room Simulations',
      'Competitor Move Monitor & Shift Tracking',
      'Custom Positioning & Campaign Briefs',
      'Switch between models anytime in Settings',
      'Priority Support (12h response)',
    ],
    quotas: {
      monthlyResearchRuns: 50,
      monthlyCompetitorCrawls: 100,
      monthlyAITokens: 0,
      maxConcurrentJobs: 5,
      maxCompetitorUniverse: 25,
      warRoomAccess: true,
      exportReports: true,
      byokAllowed: true,
      priorityRouting: true,
      customIntegrations: false,
    },
  },
  {
    id: 'business_managed',
    name: 'Business (Managed AI)',
    tier: 'BUSINESS',
    aiMode: 'MANAGED',
    monthlyPriceINR: 7999,
    yearlyPriceINR: 79990,
    badge: 'High Throughput',
    description: 'Scale market intelligence across multiple business units and high-frequency monitoring.',
    features: [
      '500 Deep Market Research Runs / month',
      '500 Competitor Crawl Pages / month',
      '10,000,000 Managed AI Tokens / month',
      'Highest Priority AI Compute Allocation',
      'Advanced Custom Evaluation Benchmark Runs',
      'Deep Company Footprint Discovery Engine',
      'Dedicated Team Support Channel',
    ],
    quotas: {
      monthlyResearchRuns: 500,
      monthlyCompetitorCrawls: 500,
      monthlyAITokens: 10000000,
      maxConcurrentJobs: 10,
      maxCompetitorUniverse: 100,
      warRoomAccess: true,
      exportReports: true,
      byokAllowed: false,
      priorityRouting: true,
      customIntegrations: true,
    },
  },
  {
    id: 'business_byok',
    name: 'Business (BYOK)',
    tier: 'BUSINESS',
    aiMode: 'BYOK',
    monthlyPriceINR: 3499,
    yearlyPriceINR: 34990,
    badge: 'High Volume',
    description: 'High-volume research infrastructure backed by your custom corporate model agreements.',
    features: [
      '500 Deep Market Research Runs / month',
      '500 Competitor Crawl Pages / month',
      'Direct provider token billing (Zero markup)',
      'Multi-Provider Gateway Failover',
      'Full Digital Footprint Crawler Budget',
      'Dedicated Strategy Review Sessions',
    ],
    quotas: {
      monthlyResearchRuns: 500,
      monthlyCompetitorCrawls: 500,
      monthlyAITokens: 0,
      maxConcurrentJobs: 10,
      maxCompetitorUniverse: 100,
      warRoomAccess: true,
      exportReports: true,
      byokAllowed: true,
      priorityRouting: true,
      customIntegrations: true,
    },
  },
];

export function formatINR(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}
