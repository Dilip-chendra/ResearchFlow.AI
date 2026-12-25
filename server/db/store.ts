import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const DEV_EPHEMERAL_JWT_SECRET = crypto.randomBytes(32).toString('hex');

export function getSessionJwtSecret(): string {
  const configured = (process.env.JWT_SECRET || '').trim();
  if (configured) {
    if ((process.env.VERCEL || process.env.NODE_ENV === 'production') && configured.length < 16) {
      throw new Error('SECURITY_CONFIG_ERROR: JWT_SECRET must be at least 16 characters in production.');
    }
    return configured;
  }
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
    throw new Error('SECURITY_CONFIG_ERROR: JWT_SECRET is required in production (fail-closed).');
  }
  return DEV_EPHEMERAL_JWT_SECRET;
}
import {
  User,
  Workspace,
  ResearchJob,
  ResearchSource,
  Evidence,
  ConflictItem,
  IntelligenceReport,
  CampaignBrief,
  CampaignAsset,
  ExecutionTask,
  AuditEvent,
  EvaluationRun,
  BaselineMetric,
  JobStatus,
  WorkspaceMember,
  ResearchShareLink,
  ResearchReviewAssignment,
  AIRun,
  SavedResearchTemplate,
  ResearchSchedule,
  NotificationItem,
  CompetitorDossier,
  CustomerIntelligenceDossier,
  MarketSizingReport,
  MonitoringTargetItem,
  AutonomousRunRecord,
  TemporalObservationRecord,
  SourceReliabilityLedgerEntry,
  WorkspaceFactCorrectionRecord,
  IndustrySlug,
  IndustryIntelligenceFramework,
  WorkspacePersonalizationProfile,
  BiFeedEventRecord,
  BiWatchlistRecord,
  CompetitiveChangeItem,
  SourceHealthRecord,
  ResearchHealthSummary,
  UsageMetrics,
  ApprovalDecisionRecord,
  MarketModel,
  WarRoomCompetitor,
  CompetitorMove,
  ProductGap,
  CustomerDemandSignal,
  MarketOpportunity,
  MarketThreat,
  WarRoomRecommendation,
  ScenarioSimulation,
  StrategicDecision,
  StrategicExperiment,
  CompanyScorecard,
  ExecutiveBrief,
  MarketKnowledgeGraph,
  CompanyProfile,
  DigitalProperty,
  LeadershipProfile,
  ProductDeepProfile,
  CustomerIntelligenceProfile,
  BusinessIntelligenceProfile,
  DeepCrawlJob,
  UserFactCorrection,
  SubscriptionPlan,
  UserSubscription,
  BillingOrder,
  BillingTransaction,
  WebhookEventRecord,
  QuotaUsageRecord,
  BYOKKeyRecord,
  WorkspaceAIConfig,
  AIProviderType,
  IntelligenceEntityNode,
  IntelligenceEdge,
  MarketObservation,
  SourceQualityProfile,
  KnowledgeGapItem,
  RIGEntityType,
  BansosProviderConfig,
  BansosModelProfile,
  BansosUsageEntry,
  OpenRouterControlConfig,
  OpenRouterUsageEntry,
  VectorIndexChunk,
  UserRole,
  AccountStatus,
  AdminSecurityEvent,
} from '../types';
import { logger } from '../utils/logger';
import { neonAdapter } from './neonAdapter';

export interface UserAccount {
  id: string;
  email: string;
  name: string;
  displayName?: string;
  avatarUrl?: string;
  profileImageUrl?: string;
  avatarType?: 'IMAGE' | 'EMOJI' | 'INITIALS' | 'DEFAULT';
  avatarValue?: string;
  passwordHash: string;
  salt: string;
  emailVerified?: boolean;
  emailVerificationToken?: string;
  emailVerificationExpires?: number;
  oauthSub?: string;
  createdAt: string;
  updatedAt?: string;
  resetToken?: string;
  resetTokenExpires?: number;
}

export interface UserSession {
  token: string;
  userId: string;
  demoWorkspaceId?: string;
  createdAt: string;
  expiresAt: string;
}

// Default demo user & workspace for instant demo sandbox
export const DEMO_USER_ID = 'usr_demo_founder';
export const DEMO_WORKSPACE_ID = 'ws_demo_sandbox';
export const FOUNDER_EMAIL = 'dilip.madagari@gmail.com';

const DEFAULT_USER: User = {
  id: DEMO_USER_ID,
  email: 'founder@researchflow.ai',
  name: 'Alex Chen',
  displayName: 'Alex Chen',
  avatarType: 'INITIALS',
  avatarValue: 'AC',
  avatarUrl: '',
  createdAt: new Date('2026-08-20T10:00:00Z').toISOString(),
};

const DEFAULT_WORKSPACE: Workspace = {
  id: DEMO_WORKSPACE_ID,
  name: 'Acme Growth Labs (Demo)',
  businessName: 'NextGen Resume AI',
  description: 'AI resume builder focused on converting college graduates and career changers into high-paying tech roles.',
  industry: 'B2C SaaS / EdTech / Career Services',
  targetAudience: 'University seniors, junior software engineers, and career pivoters',
  ownerId: DEFAULT_USER.id,
  createdAt: new Date('2026-08-20T10:05:00Z').toISOString(),
  updatedAt: new Date('2026-08-20T10:05:00Z').toISOString(),
};

const DEFAULT_MEMBERS: WorkspaceMember[] = [
  {
    id: 'mem_1',
    workspaceId: DEMO_WORKSPACE_ID,
    name: 'Alex Chen',
    email: 'alex@growthlabs.io',
    role: 'OWNER',
    title: 'Founder & CEO',
    department: 'Executive',
    avatarType: 'INITIALS',
    avatarValue: 'AC',
    avatarUrl: '',
    joinedAt: new Date('2026-08-20T10:05:00Z').toISOString(),
  },
  {
    id: 'mem_2',
    workspaceId: DEMO_WORKSPACE_ID,
    name: 'Sarah Jenkins',
    email: 'sarah.j@growthlabs.io',
    role: 'GTM_STRATEGIST',
    title: 'Principal GTM Strategist',
    department: 'Marketing Strategy',
    avatarType: 'INITIALS',
    avatarValue: 'SJ',
    avatarUrl: '',
    joinedAt: new Date('2026-08-21T09:15:00Z').toISOString(),
  },
  {
    id: 'mem_3',
    workspaceId: DEMO_WORKSPACE_ID,
    name: 'Marcus Vance',
    email: 'marcus.v@growthlabs.io',
    role: 'RESEARCHER',
    title: 'Competitive Intelligence Lead',
    department: 'Market Research',
    avatarType: 'INITIALS',
    avatarValue: 'MV',
    avatarUrl: '',
    joinedAt: new Date('2026-08-22T11:30:00Z').toISOString(),
  },
  {
    id: 'mem_4',
    workspaceId: DEMO_WORKSPACE_ID,
    name: 'Elena Rostova',
    email: 'elena.r@growthlabs.io',
    role: 'CONTENT_LEAD',
    title: 'Head of Messaging & Content',
    department: 'Content Strategy',
    avatarType: 'INITIALS',
    avatarValue: 'ER',
    avatarUrl: '',
    joinedAt: new Date('2026-08-23T14:20:00Z').toISOString(),
  },
  {
    id: 'mem_5',
    workspaceId: DEMO_WORKSPACE_ID,
    name: 'David Kim',
    email: 'david.k@growthlabs.io',
    role: 'REVIEWER',
    title: 'Product Marketing Manager',
    department: 'Product Marketing',
    avatarType: 'INITIALS',
    avatarValue: 'DK',
    avatarUrl: '',
    joinedAt: new Date('2026-08-24T16:00:00Z').toISOString(),
  },
];

const DEFAULT_BASELINE: BaselineMetric = {
  id: 'bm_default',
  workspaceId: DEMO_WORKSPACE_ID,
  name: 'Competitor Intelligence & Campaign Brief Sprint',
  description: 'Manual workflow of researching 3-5 competitors, extracting pricing/features into spreadsheets, synthesizing positioning, and writing 3 channel briefs.',
  baselineTimeMinutes: 240, // 4 hours manual
  baselineManualSteps: 18,
  baselineHumanInterventions: 12,
  baselineQualityScore: 72, // 72%
  aiTimeMinutes: 12, // 12 minutes with ResearchFlow
  aiHumanInterventions: 2, // human review & approval
  aiQualityScore: 94, // 94% with rigorous evidence checks
  sourceCoveragePercent: 95,
  lastUpdated: new Date().toISOString(),
};

export class PersistentDatabaseStore {
  private dataFilePath: string;
  private saveDebounceTimer: NodeJS.Timeout | null = null;
  private verifiedFounderUserId: string | null = null;
  private ephemeralDemoSessions: Map<string, { workspaceId: string; expiresAt: number }> = new Map();

  private users: Map<string, User> = new Map();
  private userAccounts: Map<string, UserAccount> = new Map();
  private sessions: Map<string, UserSession> = new Map();
  private workspaces: Map<string, Workspace> = new Map();
  private members: Map<string, WorkspaceMember> = new Map();
  private researchJobs: Map<string, ResearchJob> = new Map();
  private shareLinks: Map<string, ResearchShareLink> = new Map();
  private reviewAssignments: Map<string, ResearchReviewAssignment> = new Map();
  private sources: Map<string, ResearchSource> = new Map();
  private evidence: Map<string, Evidence> = new Map();
  private conflicts: Map<string, ConflictItem> = new Map();
  private intelligence: Map<string, IntelligenceReport> = new Map();
  private campaignBriefs: Map<string, CampaignBrief> = new Map();
  private campaignAssets: Map<string, CampaignAsset> = new Map();
  private tasks: Map<string, ExecutionTask> = new Map();
  private auditEvents: AuditEvent[] = [];
  private evaluationRuns: Map<string, EvaluationRun> = new Map();
  private baselineMetrics: Map<string, BaselineMetric> = new Map();
  private aiRuns: AIRun[] = [];
  private templates: Map<string, SavedResearchTemplate> = new Map();
  private schedules: Map<string, ResearchSchedule> = new Map();
  private notifications: Map<string, NotificationItem> = new Map();
  private changeItems: Map<string, CompetitiveChangeItem> = new Map();
  private sourceHealthRecords: Map<string, SourceHealthRecord> = new Map();
  private approvalDecisions: Map<string, ApprovalDecisionRecord> = new Map();
  private marketModels: Map<string, MarketModel> = new Map();
  private warRoomCompetitors: Map<string, WarRoomCompetitor> = new Map();
  private competitorMoves: Map<string, CompetitorMove> = new Map();
  private productGaps: Map<string, ProductGap> = new Map();
  private demandSignals: Map<string, CustomerDemandSignal> = new Map();
  private marketOpportunities: Map<string, MarketOpportunity> = new Map();
  private marketThreats: Map<string, MarketThreat> = new Map();
  private warRoomRecommendations: Map<string, WarRoomRecommendation> = new Map();
  private scenarioSimulations: Map<string, ScenarioSimulation> = new Map();
  private strategicDecisions: Map<string, StrategicDecision> = new Map();
  private strategicExperiments: Map<string, StrategicExperiment> = new Map();
  private companyScorecards: Map<string, CompanyScorecard> = new Map();
  private executiveBriefs: Map<string, ExecutiveBrief> = new Map();
  private companyProfiles: Map<string, CompanyProfile> = new Map();
  private digitalProperties: Map<string, DigitalProperty> = new Map();
  private leadershipProfiles: Map<string, LeadershipProfile> = new Map();
  private productDeepProfiles: Map<string, ProductDeepProfile> = new Map();
  private customerIntelligenceProfiles: Map<string, CustomerIntelligenceProfile> = new Map();
  private businessIntelligenceProfiles: Map<string, BusinessIntelligenceProfile> = new Map();
  private deepCrawlJobs: Map<string, DeepCrawlJob> = new Map();
  private userFactCorrections: Map<string, UserFactCorrection> = new Map();
  private subscriptions: Map<string, UserSubscription> = new Map();
  private billingOrders: Map<string, BillingOrder> = new Map();
  private billingTransactions: Map<string, BillingTransaction> = new Map();
  private webhookEvents: Map<string, WebhookEventRecord> = new Map();
  private quotaUsages: Map<string, QuotaUsageRecord> = new Map();
  private byokKeys: Map<string, BYOKKeyRecord> = new Map();
  private workspaceAIConfigs: Map<string, WorkspaceAIConfig> = new Map();
  private rigNodes: Map<string, IntelligenceEntityNode> = new Map();
  private rigEdges: Map<string, IntelligenceEdge> = new Map();
  private tmmObservations: Map<string, MarketObservation> = new Map();
  private sourceQualityProfiles: Map<string, SourceQualityProfile> = new Map();
  private knowledgeGaps: Map<string, KnowledgeGapItem> = new Map();
  private bansosConfigs: Map<string, BansosProviderConfig> = new Map();
  private bansosModelProfiles: Map<string, BansosModelProfile> = new Map();
  private bansosUsageEntries: BansosUsageEntry[] = [];
  private openRouterControlConfigs: Map<string, OpenRouterControlConfig> = new Map();
  private openRouterUsageEntries: OpenRouterUsageEntry[] = [];
  private vectorIndexChunks: Map<string, VectorIndexChunk> = new Map();
  private competitorDossiers: Map<string, CompetitorDossier> = new Map();
  private customerDossiers: Map<string, CustomerIntelligenceDossier> = new Map();
  private marketSizingReports: Map<string, MarketSizingReport> = new Map();
  private monitoringTargets: Map<string, MonitoringTargetItem> = new Map();
  private autonomousRuns: Map<string, AutonomousRunRecord> = new Map();
  private temporalObservations: Map<string, TemporalObservationRecord> = new Map();
  private evidenceReliabilityLedger: Map<string, SourceReliabilityLedgerEntry> = new Map();
  private workspaceFactCorrections: Map<string, WorkspaceFactCorrectionRecord> = new Map();
  private workspaceIndustryConfigs: Map<string, { id: string; workspaceId: string; industrySlug: IndustrySlug; framework: IndustryIntelligenceFramework; active: boolean; updatedAt: string }> = new Map();
  private biFeedEvents: Map<string, BiFeedEventRecord> = new Map();
  private biWatchlists: Map<string, BiWatchlistRecord> = new Map();
  private securityEvents: AdminSecurityEvent[] = [];
  private revokedTokens: Set<string> = new Set();
  public isStrictProduction =
    Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';
  public isHydrated = false;
  private neonHydrationHealthy = false;
  private lastDbError: string | null = null;
  private deliveryCounters = { webhookFailures: 0, emailFailures: 0, rateLimitEvents: 0 };
  private hydrationPromise: Promise<void> | null = null;
  private pendingNeonWrites: Set<Promise<void>> = new Set();
  private lastNeonSyncAt = 0;
  private lastEntityCursorIso = '1970-01-01T00:00:00.000Z';
  private lastSecurityCursorIso: string | null = null;
  private activeSyncPromise: Promise<void> | null = null;
  private activeSecuritySyncPromise: Promise<void> | null = null;

  private trackNeonWrite(promise: Promise<void>, label = 'neonWrite'): void {
    const tracked = promise.catch(err => {
      logger.warn(`[store] Background ${label} to Neon failed:`, err?.message || err);
    }).finally(() => {
      this.pendingNeonWrites.delete(tracked);
    });
    this.pendingNeonWrites.add(tracked);
  }

  public async flushNeonWrites(): Promise<void> {
    if (!neonAdapter.isAvailable() || this.pendingNeonWrites.size === 0) return;
    const pending = Array.from(this.pendingNeonWrites);
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      Promise.allSettled(pending),
      new Promise<void>(resolve => {
        timer = setTimeout(resolve, 5000);
      }),
    ]);
    if (timer) clearTimeout(timer);
  }

  public isEphemeralDemoWorkspaceId(workspaceId?: string | null): boolean {
    return Boolean(workspaceId && workspaceId.startsWith('ws_demo_sess_'));
  }

  private persistEntity(collection: string, id: string, workspaceId: string | null, data: any): void {
    if (!neonAdapter.isAvailable() || !id) return;
    this.trackNeonWrite(neonAdapter.upsertEntity(collection, id, workspaceId, data), `upsertEntity:${collection}`);
  }

  private removeEntity(collection: string, id: string, workspaceId?: string | null): void {
    if (!neonAdapter.isAvailable() || !id) return;
    this.trackNeonWrite(neonAdapter.deleteEntity(collection, id, workspaceId), `deleteEntity:${collection}`);
  }

  /**
   * Synchronously commits a newly created research job and its initial sources to Neon
   * so read-after-write across stateless serverless instances is guaranteed.
   */
  public async persistResearchJobDurable(job: ResearchJob, sources: ResearchSource[]): Promise<void> {
    if (!neonAdapter.isAvailable()) return;
    await neonAdapter.saveResearchJobStrict(job);
    await neonAdapter.upsertEntity('research_jobs', job.id, job.workspaceId, job);
    await Promise.all([
      ...sources.map((s) => neonAdapter.saveSource(s)),
      ...sources.map((s) => neonAdapter.upsertEntity('sources', s.id, s.workspaceId || job.workspaceId, s)),
    ]);
    await this.flushNeonWrites();
    const verified = await neonAdapter.getResearchJobBundle(job.id);
    if (!verified.job || verified.job.id !== job.id) {
      throw new Error('Research job write verification failed across database connection.');
    }
  }

  private applyEntityRecord(rec: { collection: string; id: string; workspaceId: string | null; deleted: boolean; updatedAt: string; data: any }): void {
    const { collection, id, deleted, data } = rec;
    switch (collection) {
      case 'users':
        if (deleted) this.users.delete(id);
        else if (data) {
          const existing = this.users.get(id);
          // Preserve newer authoritative record if app_users was updated more recently than app_entities
          if (existing?.updatedAt && data.updatedAt && new Date(existing.updatedAt).getTime() > new Date(data.updatedAt).getTime()) {
            break;
          }
          this.users.set(id, data);
        }
        break;
      case 'revoked_sessions':
        if (!deleted && id) {
          this.revokedTokens.add(id);
        }
        break;
      case 'workspaces':
        if (deleted) this.workspaces.delete(id);
        else if (data) this.workspaces.set(id, data);
        break;
      case 'members':
        if (deleted) this.members.delete(id);
        else if (data) this.members.set(id, data);
        break;
      case 'research_jobs':
        if (deleted) this.researchJobs.delete(id);
        else if (data) this.researchJobs.set(id, data);
        break;
      case 'sources':
        if (deleted) this.sources.delete(id);
        else if (data) this.sources.set(id, data);
        break;
      case 'evidence':
        if (deleted) this.evidence.delete(id);
        else if (data) this.evidence.set(id, data);
        break;
      case 'conflicts':
        if (deleted) this.conflicts.delete(id);
        else if (data) this.conflicts.set(id, data);
        break;
      case 'intelligence':
        if (deleted) this.intelligence.delete(id);
        else if (data) this.intelligence.set(id, data);
        break;
      case 'campaign_briefs':
        if (deleted) this.campaignBriefs.delete(id);
        else if (data) this.campaignBriefs.set(id, data);
        break;
      case 'campaign_assets':
        if (deleted) this.campaignAssets.delete(id);
        else if (data) this.campaignAssets.set(id, data);
        break;
      case 'tasks':
        if (deleted) this.tasks.delete(id);
        else if (data) this.tasks.set(id, data);
        break;
      case 'audit_events':
        if (!deleted && data && !this.auditEvents.some(e => e.id === data.id)) {
          this.auditEvents.unshift(data);
          if (this.auditEvents.length > 500) this.auditEvents = this.auditEvents.slice(0, 500);
        }
        break;
      case 'evaluation_runs':
        if (deleted) this.evaluationRuns.delete(id);
        else if (data) this.evaluationRuns.set(id, data);
        break;
      case 'share_links':
        if (deleted) this.shareLinks.delete(id);
        else if (data) this.shareLinks.set(id, data);
        break;
      case 'review_assignments':
        if (deleted) this.reviewAssignments.delete(id);
        else if (data) this.reviewAssignments.set(id, data);
        break;
      case 'approval_decisions':
        if (deleted) this.approvalDecisions.delete(id);
        else if (data) this.approvalDecisions.set(id, data);
        break;
      case 'baseline_metrics':
        if (deleted) this.baselineMetrics.delete(id);
        else if (data) this.baselineMetrics.set(id, data);
        break;
      case 'ai_runs':
        if (!deleted && data && !this.aiRuns.some(r => r.id === data.id)) {
          this.aiRuns.unshift(data);
          if (this.aiRuns.length > 500) this.aiRuns = this.aiRuns.slice(0, 500);
        }
        break;
      case 'templates':
        if (deleted) this.templates.delete(id);
        else if (data) this.templates.set(id, data);
        break;
      case 'schedules':
        if (deleted) this.schedules.delete(id);
        else if (data) this.schedules.set(id, data);
        break;
      case 'notifications':
        if (deleted) this.notifications.delete(id);
        else if (data) this.notifications.set(id, data);
        break;
      case 'change_items':
        if (deleted) this.changeItems.delete(id);
        else if (data) this.changeItems.set(id, data);
        break;
      case 'market_models':
        if (deleted) this.marketModels.delete(id);
        else if (data) this.marketModels.set(id, data);
        break;
      case 'war_room_competitors':
        if (deleted) this.warRoomCompetitors.delete(id);
        else if (data) this.warRoomCompetitors.set(id, data);
        break;
      case 'competitor_moves':
        if (deleted) this.competitorMoves.delete(id);
        else if (data) this.competitorMoves.set(id, data);
        break;
      case 'product_gaps':
        if (deleted) this.productGaps.delete(id);
        else if (data) this.productGaps.set(id, data);
        break;
      case 'demand_signals':
        if (deleted) this.demandSignals.delete(id);
        else if (data) this.demandSignals.set(id, data);
        break;
      case 'market_opportunities':
        if (deleted) this.marketOpportunities.delete(id);
        else if (data) this.marketOpportunities.set(id, data);
        break;
      case 'market_threats':
        if (deleted) this.marketThreats.delete(id);
        else if (data) this.marketThreats.set(id, data);
        break;
      case 'war_room_recommendations':
        if (deleted) this.warRoomRecommendations.delete(id);
        else if (data) this.warRoomRecommendations.set(id, data);
        break;
      case 'scenario_simulations':
        if (deleted) this.scenarioSimulations.delete(id);
        else if (data) this.scenarioSimulations.set(id, data);
        break;
      case 'strategic_decisions':
        if (deleted) this.strategicDecisions.delete(id);
        else if (data) this.strategicDecisions.set(id, data);
        break;
      case 'strategic_experiments':
        if (deleted) this.strategicExperiments.delete(id);
        else if (data) this.strategicExperiments.set(id, data);
        break;
      case 'company_scorecards':
        if (deleted) this.companyScorecards.delete(id);
        else if (data) this.companyScorecards.set(id, data);
        break;
      case 'executive_briefs':
        if (deleted) this.executiveBriefs.delete(id);
        else if (data) this.executiveBriefs.set(id, data);
        break;
      case 'company_profiles':
        if (deleted) this.companyProfiles.delete(id);
        else if (data) this.companyProfiles.set(id, data);
        break;
      case 'digital_properties':
        if (deleted) this.digitalProperties.delete(id);
        else if (data) this.digitalProperties.set(id, data);
        break;
      case 'leadership_profiles':
        if (deleted) this.leadershipProfiles.delete(id);
        else if (data) this.leadershipProfiles.set(id, data);
        break;
      case 'product_deep_profiles':
        if (deleted) this.productDeepProfiles.delete(id);
        else if (data) this.productDeepProfiles.set(id, data);
        break;
      case 'customer_intelligence_profiles':
        if (deleted) this.customerIntelligenceProfiles.delete(id);
        else if (data) this.customerIntelligenceProfiles.set(id, data);
        break;
      case 'business_intelligence_profiles':
        if (deleted) this.businessIntelligenceProfiles.delete(id);
        else if (data) this.businessIntelligenceProfiles.set(id, data);
        break;
      case 'deep_crawl_jobs':
        if (deleted) this.deepCrawlJobs.delete(id);
        else if (data) this.deepCrawlJobs.set(id, data);
        break;
      case 'user_fact_corrections':
        if (deleted) this.userFactCorrections.delete(id);
        else if (data) this.userFactCorrections.set(id, data);
        break;
      case 'subscriptions':
        if (deleted) this.subscriptions.delete(id);
        else if (data) this.subscriptions.set(id, data);
        break;
      case 'billing_orders':
        if (deleted) this.billingOrders.delete(id);
        else if (data) this.billingOrders.set(id, data);
        break;
      case 'billing_transactions':
        if (deleted) this.billingTransactions.delete(id);
        else if (data) this.billingTransactions.set(id, data);
        break;
      case 'webhook_events':
        if (deleted) this.webhookEvents.delete(id);
        else if (data) this.webhookEvents.set(id, data);
        break;
      case 'quota_usages':
        if (deleted) this.quotaUsages.delete(id);
        else if (data) this.quotaUsages.set(id, data);
        break;
      case 'byok_keys':
        if (deleted) this.byokKeys.delete(id);
        else if (data) this.byokKeys.set(id, data);
        break;
      case 'workspace_ai_configs':
        if (deleted) this.workspaceAIConfigs.delete(id);
        else if (data) this.workspaceAIConfigs.set(id, data);
        break;
      case 'rig_nodes':
        if (deleted) this.rigNodes.delete(id);
        else if (data) this.rigNodes.set(id, data);
        break;
      case 'rig_edges':
        if (deleted) this.rigEdges.delete(id);
        else if (data) this.rigEdges.set(id, data);
        break;
      case 'tmm_observations':
        if (deleted) this.tmmObservations.delete(id);
        else if (data) this.tmmObservations.set(id, data);
        break;
      case 'source_quality_profiles':
        if (deleted) this.sourceQualityProfiles.delete(id);
        else if (data) this.sourceQualityProfiles.set(id, data);
        break;
      case 'knowledge_gaps':
        if (deleted) this.knowledgeGaps.delete(id);
        else if (data) this.knowledgeGaps.set(id, data);
        break;
      case 'bansos_configs':
        if (deleted) this.bansosConfigs.delete(id);
        else if (data) this.bansosConfigs.set(id, data);
        break;
      case 'bansos_models':
        if (deleted) this.bansosModelProfiles.delete(id);
        else if (data) this.bansosModelProfiles.set(id, data);
        break;
      case 'bansos_usage':
        if (!deleted && data && typeof data.timestamp === 'string') {
          const exists = this.bansosUsageEntries.some(u => u.timestamp === data.timestamp && u.workspaceId === data.workspaceId && u.modelId === data.modelId);
          if (!exists) {
            this.bansosUsageEntries.push(data);
            if (this.bansosUsageEntries.length > 5000) this.bansosUsageEntries = this.bansosUsageEntries.slice(-5000);
          }
        }
        break;
      case 'openrouter_control_configs':
        if (deleted) this.openRouterControlConfigs.delete(id);
        else if (data) this.openRouterControlConfigs.set(id, data);
        break;
      case 'openrouter_usage':
        if (!deleted && data && data.id) {
          if (!this.openRouterUsageEntries.some(u => u.id === data.id)) {
            this.openRouterUsageEntries.push(data);
            if (this.openRouterUsageEntries.length > 10000) this.openRouterUsageEntries = this.openRouterUsageEntries.slice(-10000);
          }
        }
        break;
      case 'vector_index_chunks':
        if (deleted) this.vectorIndexChunks.delete(id);
        else if (data) this.vectorIndexChunks.set(id, data);
        break;
      case 'competitor_dossiers':
        if (deleted) this.competitorDossiers.delete(id);
        else if (data) this.competitorDossiers.set(id, data);
        break;
      case 'customer_intelligence':
        if (deleted) this.customerDossiers.delete(id);
        else if (data) this.customerDossiers.set(id, data);
        break;
      case 'market_sizing':
        if (deleted) this.marketSizingReports.delete(id);
        else if (data) this.marketSizingReports.set(id, data);
        break;
      case 'monitoring_targets':
        if (deleted) this.monitoringTargets.delete(id);
        else if (data) this.monitoringTargets.set(id, data);
        break;
      case 'autonomous_runs':
        if (deleted) this.autonomousRuns.delete(id);
        else if (data) this.autonomousRuns.set(id, data);
        break;
      case 'temporal_observations':
        if (deleted) this.temporalObservations.delete(id);
        else if (data) this.temporalObservations.set(id, data);
        break;
      case 'evidence_source_reliability':
        if (deleted) this.evidenceReliabilityLedger.delete(id);
        else if (data) this.evidenceReliabilityLedger.set(id, data);
        break;
      case 'workspace_fact_corrections':
        if (deleted) this.workspaceFactCorrections.delete(id);
        else if (data) this.workspaceFactCorrections.set(id, data);
        break;
      case 'industry_intelligence_frameworks':
        if (deleted) this.workspaceIndustryConfigs.delete(id);
        else if (data) this.workspaceIndustryConfigs.set(id, data);
        break;
      case 'bi_feed_events':
        if (deleted) this.biFeedEvents.delete(id);
        else if (data) this.biFeedEvents.set(id, data);
        break;
      case 'bi_watchlists':
        if (deleted) this.biWatchlists.delete(id);
        else if (data) this.biWatchlists.set(id, data);
        break;
    }
  }

  private async syncSecurityEntitiesOnly(): Promise<void> {
    if (!neonAdapter.isAvailable()) return;
    if (this.activeSecuritySyncPromise) return this.activeSecuritySyncPromise;
    this.activeSecuritySyncPromise = (async () => {
      try {
        const baseIso = this.lastSecurityCursorIso || this.lastEntityCursorIso;
        const cursorMs = Math.max(0, new Date(baseIso).getTime() - 2000);
        const sinceIso = new Date(cursorMs).toISOString();
        const updates = await neonAdapter.loadEntitiesUpdatedSince(sinceIso, [
          'users',
          'revoked_sessions',
          'members',
          'share_links',
          'workspaces',
        ]);
        let latestMs = new Date(baseIso).getTime();
        for (const rec of updates) {
          this.applyEntityRecord(rec);
          const recMs = new Date(rec.updatedAt).getTime();
          if (recMs > latestMs) latestMs = recMs;
        }
        this.lastSecurityCursorIso = new Date(latestMs).toISOString();
      } catch (err: any) {
        logger.warn('[store] Security delta Neon sync warning:', err?.message || err);
      } finally {
        this.activeSecuritySyncPromise = null;
      }
    })();
    return this.activeSecuritySyncPromise;
  }

  public async syncIncrementalFromNeon(force = false): Promise<void> {
    if (!neonAdapter.isAvailable()) return;
    if (!this.isHydrated) {
      await this.ensureHydrated();
    }
    const now = Date.now();
    if (!force && now - this.lastNeonSyncAt < 2500) {
      // Never serve stale auth/revocation/suspension/membership/share state during the 2.5s read coalesce window
      await this.syncSecurityEntitiesOnly();
      return;
    }
    if (this.activeSyncPromise) return this.activeSyncPromise;

    this.activeSyncPromise = (async () => {
      try {
        // Overlap cursor by 2 seconds to avoid missing in-flight commits across containers
        const cursorMs = Math.max(0, new Date(this.lastEntityCursorIso).getTime() - 2000);
        const sinceIso = new Date(cursorMs).toISOString();
        const updates = await neonAdapter.loadEntitiesUpdatedSince(sinceIso);
        let latestMs = new Date(this.lastEntityCursorIso).getTime();
        for (const rec of updates) {
          this.applyEntityRecord(rec);
          const recMs = new Date(rec.updatedAt).getTime();
          if (recMs > latestMs) latestMs = recMs;
        }
        this.lastEntityCursorIso = new Date(latestMs).toISOString();
        this.lastSecurityCursorIso = this.lastEntityCursorIso;
        this.lastNeonSyncAt = Date.now();
      } catch (err: any) {
        logger.warn('[store] Incremental Neon sync warning:', err?.message || err);
      } finally {
        this.activeSyncPromise = null;
      }
    })();

    return this.activeSyncPromise;
  }

  public async ensureResearchJobLoaded(jobId: string, workspaceId?: string): Promise<ResearchJob | undefined> {
    await this.ensureHydrated();
    if (neonAdapter.isAvailable()) {
      await this.syncIncrementalFromNeon(true);
    }
    let job = this.getResearchJob(jobId, workspaceId);
    if (!job && neonAdapter.isAvailable()) {
      const bundle = await neonAdapter.getResearchJobBundle(jobId);
      if (bundle.job) {
        this.researchJobs.set(bundle.job.id, bundle.job);
        for (const s of bundle.sources) this.sources.set(s.id, s);
        for (const e of bundle.evidence) this.evidence.set(e.id, e);
        if (bundle.campaignBrief) this.campaignBriefs.set(bundle.campaignBrief.id, bundle.campaignBrief);
        for (const a of bundle.campaignAssets) this.campaignAssets.set(a.id, a);
        for (const t of bundle.tasks) this.tasks.set(t.id, t);
        job = this.getResearchJob(jobId, workspaceId);
      }
    }
    return job;
  }

  public isProductionDatabaseUnavailable(): boolean {
    if (!this.isStrictProduction) return false;
    return !neonAdapter.isConfigured() || !this.neonHydrationHealthy;
  }

  public getDatabaseHealth() {
    const diag = neonAdapter.getDiagnostics();
    return {
      strictProduction: this.isStrictProduction,
      mode: neonAdapter.isConfigured() ? 'neon-postgres' : (this.isStrictProduction ? 'unconfigured-error' : 'local-json-dev'),
      healthy: this.isStrictProduction ? (neonAdapter.isConfigured() && this.neonHydrationHealthy) : true,
      hydrated: this.isHydrated,
      lastError: this.lastDbError || diag.lastError,
      lastSyncedAt: this.lastNeonSyncAt ? new Date(this.lastNeonSyncAt).toISOString() : null,
      ...diag,
    };
  }

  public recordOperationalMetric(kind: 'webhook_failure' | 'email_failure' | 'rate_limit'): void {
    if (kind === 'webhook_failure') this.deliveryCounters.webhookFailures += 1;
    if (kind === 'email_failure') this.deliveryCounters.emailFailures += 1;
    if (kind === 'rate_limit') this.deliveryCounters.rateLimitEvents += 1;
  }

  public getOperationalMetrics() {
    return { ...this.deliveryCounters };
  }

  public async ensureHydrated(): Promise<void> {
    if (this.isHydrated && (!this.isStrictProduction || this.neonHydrationHealthy)) return;
    if (!neonAdapter.isConfigured()) {
      if (this.isStrictProduction) {
        this.neonHydrationHealthy = false;
        this.lastDbError = neonAdapter.getDiagnostics().lastError || 'Production Neon PostgreSQL connection unavailable.';
        return;
      }
      this.isHydrated = true;
      return;
    }
    if (!this.hydrationPromise) {
      this.hydrationPromise = (async () => {
        let lastErr: any = null;
        for (let attempt = 0; attempt < 3; attempt++) {
          if (!neonAdapter.isAvailable()) {
            await new Promise((r) => setTimeout(r, 350));
          }
          try {
            await this.hydrateFromNeon(true);
            if (this.neonHydrationHealthy) return;
          } catch (err: any) {
            lastErr = err;
            logger.warn(`[store] ensureHydrated attempt ${attempt + 1} failed:`, err?.message || err);
          }
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
          }
        }
        if (lastErr) throw lastErr;
        if (this.isStrictProduction && !this.neonHydrationHealthy) {
          throw new Error(this.lastDbError || 'Production Neon hydration failed after retries.');
        }
      })().catch(err => {
        logger.warn('[store] ensureHydrated error:', err?.message || err);
        this.hydrationPromise = null;
        if (this.isStrictProduction) {
          this.neonHydrationHealthy = false;
          this.lastDbError = err?.message || 'Production Neon hydration failed.';
          this.isHydrated = false;
        } else {
          this.isHydrated = true;
        }
      });
    }
    await this.hydrationPromise;
  }

  constructor() {
    const customDbFile = (process.env.RF_DB_FILE || '').trim();
    const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
    const defaultDataDir = path.join(process.cwd(), 'data');
    const writableDir = customDbFile
      ? path.dirname(path.resolve(customDbFile))
      : (isServerless ? path.join('/tmp', 'data') : defaultDataDir);

    this.dataFilePath = customDbFile
      ? path.resolve(customDbFile)
      : path.join(writableDir, 'researchflow_db.json');

    if (!this.isStrictProduction) {
      if (!fs.existsSync(writableDir)) {
        try {
          fs.mkdirSync(writableDir, { recursive: true });
        } catch (err) {
          logger.warn('Could not create data directory:', err);
        }
      }

      this.loadFromDisk();

      // Ensure demo user exists (non-strict dev/test environments only)
      if (!this.users.has(DEFAULT_USER.id)) {
        this.users.set(DEFAULT_USER.id, DEFAULT_USER);
        const salt = crypto.randomBytes(16).toString('hex');
        const hash = this.hashPassword('DemoPassword123!', salt);
        this.userAccounts.set(DEFAULT_USER.email.toLowerCase(), {
          id: DEFAULT_USER.id,
          email: DEFAULT_USER.email,
          name: DEFAULT_USER.name,
          avatarUrl: DEFAULT_USER.avatarUrl,
          passwordHash: hash,
          salt,
          createdAt: DEFAULT_USER.createdAt,
        });
      }

      // Also support legacy ID alias in local/test mode only
      if (!this.users.has('usr_default_founder')) {
        this.users.set('usr_default_founder', { ...DEFAULT_USER, id: 'usr_default_founder' });
      }

      if (!this.workspaces.has(DEMO_WORKSPACE_ID)) {
        this.workspaces.set(DEMO_WORKSPACE_ID, DEFAULT_WORKSPACE);
      }
      if (!this.workspaces.has('ws_default_prod')) {
        this.workspaces.set('ws_default_prod', { ...DEFAULT_WORKSPACE, id: 'ws_default_prod', name: 'Acme Growth Labs' });
      }

      if (this.members.size === 0) {
        DEFAULT_MEMBERS.forEach(m => this.members.set(m.id, m));
      }

      if (!this.baselineMetrics.has(DEFAULT_BASELINE.id)) {
        this.baselineMetrics.set(DEFAULT_BASELINE.id, DEFAULT_BASELINE);
      }

      this.seedWarRoomDataIfEmpty();
      this.seedCompanyIntelligenceIfEmpty();
      this.saveToDiskSync();
    } else if (!neonAdapter.isConfigured()) {
      this.lastDbError = 'DATABASE_URL / POSTGRES_URL environment variable is missing in production serverless runtime.';
      logger.error('[CRITICAL] Production persistence unavailable:', this.lastDbError);
    }

    if (neonAdapter.isAvailable()) {
      this.ensureHydrated().catch(err => {
        logger.warn('[store] Background hydration from Neon caught error:', err?.message || err);
      });
    }
  }

  public async hydrateFromNeon(rethrowOnError = false): Promise<void> {
    if (!neonAdapter.isConfigured()) return;
    try {
      await neonAdapter.ensureSchema();
      // Load sequentially by tier to avoid bursting 15+ cold HTTP queries onto Neon simultaneously
      const records = await neonAdapter.loadInitialRecords();
      const domain = await neonAdapter.loadInitialDomainRecords(true);
      const extraEntities = await neonAdapter.loadAllEntities(true);
      for (const user of records.users) {
        this.users.set(user.id, user);
      }
      for (const account of records.accounts) {
        this.userAccounts.set(account.email.toLowerCase().trim(), account);
      }
      for (const ws of records.workspaces) {
        this.workspaces.set(ws.id, ws);
      }
      for (const m of records.members) {
        this.members.set(m.id, m);
      }

      // Hydrate domain entities from Neon Serverless PostgreSQL
      for (const job of domain.jobs) {
        this.researchJobs.set(job.id, job);
      }
      for (const src of domain.sources) {
        this.sources.set(src.id, src);
      }
      for (const ev of domain.evidence) {
        this.evidence.set(ev.id, ev);
      }
      for (const b of domain.campaignBriefs) {
        this.campaignBriefs.set(b.id, b);
      }
      for (const a of domain.campaignAssets) {
        this.campaignAssets.set(a.id, a);
      }
      for (const t of domain.tasks) {
        this.tasks.set(t.id, t);
      }
      for (const s of domain.subscriptions) {
        this.subscriptions.set(s.workspaceId || s.userId, s);
      }
      for (const k of domain.byokKeys) {
        this.byokKeys.set(`${k.workspaceId}_${k.provider}`, k);
      }
      for (const c of domain.aiConfigs) {
        this.workspaceAIConfigs.set(c.workspaceId, c);
      }
      for (const chg of domain.changeItems || []) {
        this.changeItems.set(chg.id, chg);
      }
      for (const dec of domain.strategicDecisions || []) {
        this.strategicDecisions.set(dec.id, dec);
      }
      for (const sched of domain.schedules || []) {
        this.schedules.set(sched.id, sched);
      }

      // Hydrate unified app_entities cursor
      let maxUpdatedMs = Date.now() - 5000;
      for (const ent of extraEntities) {
        this.applyEntityRecord(ent);
        const ms = new Date(ent.updatedAt).getTime();
        if (ms > maxUpdatedMs) maxUpdatedMs = ms;
      }
      this.lastEntityCursorIso = new Date(maxUpdatedMs).toISOString();
      this.lastNeonSyncAt = Date.now();

      // Sync opt-in local seed accounts only when explicitly requested (never pollute isolated Neon with local test JSON accounts)
      if (process.env.RF_SYNC_LOCAL_ACCOUNTS_TO_NEON === 'true') {
        const neonEmails = new Set(records.accounts.map((a) => a.email.toLowerCase().trim()));
        for (const [email, account] of this.userAccounts.entries()) {
          if (email.includes('@example.com') || email.includes('.test')) continue;
          if (!neonEmails.has(email.toLowerCase().trim())) {
            const user = this.users.get(account.id) || this.getUser(account.id);
            if (user) {
              this.trackNeonWrite(neonAdapter.saveUserAndAccount(user, account), `seedSync:${user.id}`);
            }
          }
        }
      }

      this.neonHydrationHealthy = true;
      this.lastDbError = null;
      this.isHydrated = true;
      logger.info(
        `[store] Hydrated from Neon: ${records.users.length} users, ${records.workspaces.length} workspaces, ${domain.jobs.length} jobs, ${domain.evidence.length} evidence, ${domain.tasks.length} tasks, ${(domain.changeItems || []).length} changes, ${(domain.strategicDecisions || []).length} decisions.`
      );
    } catch (err: any) {
      this.neonHydrationHealthy = false;
      this.lastDbError = err?.message || 'Error hydrating from Neon PostgreSQL';
      if (!rethrowOnError) {
        this.hydrationPromise = null;
      }
      logger.warn('[store] Error hydrating from Neon:', err?.message || err);
      if (!this.isStrictProduction) {
        this.isHydrated = true;
      }
      if (rethrowOnError) {
        throw err;
      }
    }
  }

  private hashPassword(password: string, salt: string): string {
    return crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  }

  private loadFromDisk(): void {
    const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
    let currentDir = process.cwd();
    try {
      if (typeof __dirname !== 'undefined') {
        currentDir = __dirname;
      } else if (typeof import.meta !== 'undefined' && import.meta.url) {
        currentDir = path.dirname(fileURLToPath(import.meta.url));
      }
    } catch {
      currentDir = process.cwd();
    }
    const candidatePaths = [
      path.join(process.cwd(), 'data', 'researchflow_db.json'),
      path.join('/var/task', 'data', 'researchflow_db.json'),
      path.resolve(process.cwd(), 'data', 'researchflow_db.json'),
      path.join(currentDir, '..', '..', 'data', 'researchflow_db.json'),
      path.join(currentDir, '..', 'data', 'researchflow_db.json'),
      path.join(currentDir, 'data', 'researchflow_db.json'),
    ];

    let targetPath = this.dataFilePath;
    if (!process.env.RF_DB_FILE && !fs.existsSync(targetPath)) {
      const foundCandidate = candidatePaths.find(p => {
        try { return fs.existsSync(p); } catch { return false; }
      });
      if (foundCandidate) {
        if (isServerless) {
          try {
            const destDir = path.dirname(this.dataFilePath);
            if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
            fs.copyFileSync(foundCandidate, this.dataFilePath);
            targetPath = this.dataFilePath;
          } catch {
            targetPath = foundCandidate;
          }
        } else {
          targetPath = foundCandidate;
        }
      } else {
        return;
      }
    }

    try {
      const raw = fs.readFileSync(targetPath, 'utf-8');
      const parsed = JSON.parse(raw);

      if (parsed.users) this.users = new Map(parsed.users);
      if (parsed.userAccounts) this.userAccounts = new Map(parsed.userAccounts);
      if (parsed.sessions) this.sessions = new Map(parsed.sessions);
      if (parsed.workspaces) this.workspaces = new Map(parsed.workspaces);
      if (parsed.members) this.members = new Map(parsed.members);
      if (parsed.researchJobs) this.researchJobs = new Map(parsed.researchJobs);
      if (parsed.shareLinks) this.shareLinks = new Map(parsed.shareLinks);
      if (parsed.reviewAssignments) this.reviewAssignments = new Map(parsed.reviewAssignments);
      if (parsed.sources) this.sources = new Map(parsed.sources);
      if (parsed.evidence) this.evidence = new Map(parsed.evidence);
      if (parsed.conflicts) this.conflicts = new Map(parsed.conflicts);
      if (parsed.intelligence) this.intelligence = new Map(parsed.intelligence);
      if (parsed.campaignBriefs) this.campaignBriefs = new Map(parsed.campaignBriefs);
      if (parsed.campaignAssets) this.campaignAssets = new Map(parsed.campaignAssets);
      if (parsed.tasks) this.tasks = new Map(parsed.tasks);
      if (parsed.auditEvents) this.auditEvents = parsed.auditEvents;
      if (parsed.evaluationRuns) this.evaluationRuns = new Map(parsed.evaluationRuns);
      if (parsed.baselineMetrics) this.baselineMetrics = new Map(parsed.baselineMetrics);
      if (parsed.aiRuns) this.aiRuns = parsed.aiRuns;
      if (parsed.templates) this.templates = new Map(parsed.templates);
      if (parsed.schedules) this.schedules = new Map(parsed.schedules);
      if (parsed.notifications) this.notifications = new Map(parsed.notifications);
      if (parsed.changeItems) this.changeItems = new Map(parsed.changeItems);
      if (parsed.sourceHealthRecords) this.sourceHealthRecords = new Map(parsed.sourceHealthRecords);
      if (parsed.approvalDecisions) this.approvalDecisions = new Map(parsed.approvalDecisions);
      if (parsed.marketModels) this.marketModels = new Map(parsed.marketModels);
      if (parsed.warRoomCompetitors) this.warRoomCompetitors = new Map(parsed.warRoomCompetitors);
      if (parsed.competitorMoves) this.competitorMoves = new Map(parsed.competitorMoves);
      if (parsed.productGaps) this.productGaps = new Map(parsed.productGaps);
      if (parsed.demandSignals) this.demandSignals = new Map(parsed.demandSignals);
      if (parsed.marketOpportunities) this.marketOpportunities = new Map(parsed.marketOpportunities);
      if (parsed.marketThreats) this.marketThreats = new Map(parsed.marketThreats);
      if (parsed.warRoomRecommendations) this.warRoomRecommendations = new Map(parsed.warRoomRecommendations);
      if (parsed.scenarioSimulations) this.scenarioSimulations = new Map(parsed.scenarioSimulations);
      if (parsed.strategicDecisions) this.strategicDecisions = new Map(parsed.strategicDecisions);
      if (parsed.strategicExperiments) this.strategicExperiments = new Map(parsed.strategicExperiments);
      if (parsed.companyScorecards) this.companyScorecards = new Map(parsed.companyScorecards);
      if (parsed.executiveBriefs) this.executiveBriefs = new Map(parsed.executiveBriefs);
      if (parsed.companyProfiles) this.companyProfiles = new Map(parsed.companyProfiles);
      if (parsed.digitalProperties) this.digitalProperties = new Map(parsed.digitalProperties);
      if (parsed.leadershipProfiles) this.leadershipProfiles = new Map(parsed.leadershipProfiles);
      if (parsed.productDeepProfiles) this.productDeepProfiles = new Map(parsed.productDeepProfiles);
      if (parsed.customerIntelligenceProfiles) this.customerIntelligenceProfiles = new Map(parsed.customerIntelligenceProfiles);
      if (parsed.businessIntelligenceProfiles) this.businessIntelligenceProfiles = new Map(parsed.businessIntelligenceProfiles);
      if (parsed.deepCrawlJobs) this.deepCrawlJobs = new Map(parsed.deepCrawlJobs);
      if (parsed.userFactCorrections) this.userFactCorrections = new Map(parsed.userFactCorrections);
      if (parsed.subscriptions) this.subscriptions = new Map(parsed.subscriptions);
      if (parsed.billingOrders) this.billingOrders = new Map(parsed.billingOrders);
      if (parsed.billingTransactions) this.billingTransactions = new Map(parsed.billingTransactions);
      if (parsed.webhookEvents) this.webhookEvents = new Map(parsed.webhookEvents);
      if (parsed.quotaUsages) this.quotaUsages = new Map(parsed.quotaUsages);
      if (parsed.byokKeys) this.byokKeys = new Map(parsed.byokKeys);
      if (parsed.workspaceAIConfigs) this.workspaceAIConfigs = new Map(parsed.workspaceAIConfigs);
      if (parsed.rigNodes) this.rigNodes = new Map(parsed.rigNodes);
      if (parsed.rigEdges) this.rigEdges = new Map(parsed.rigEdges);
      if (parsed.tmmObservations) this.tmmObservations = new Map(parsed.tmmObservations);
      if (parsed.sourceQualityProfiles) this.sourceQualityProfiles = new Map(parsed.sourceQualityProfiles);
      if (parsed.knowledgeGaps) this.knowledgeGaps = new Map(parsed.knowledgeGaps);
      if (parsed.bansosConfigs) this.bansosConfigs = new Map(parsed.bansosConfigs);
      if (parsed.bansosModelProfiles) this.bansosModelProfiles = new Map(parsed.bansosModelProfiles);
      if (parsed.bansosUsageEntries) this.bansosUsageEntries = parsed.bansosUsageEntries;
      if (parsed.openRouterControlConfigs) this.openRouterControlConfigs = new Map(parsed.openRouterControlConfigs);
      if (parsed.openRouterUsageEntries) this.openRouterUsageEntries = parsed.openRouterUsageEntries;
      if (parsed.vectorIndexChunks) this.vectorIndexChunks = new Map(parsed.vectorIndexChunks);
      if (parsed.competitorDossiers) this.competitorDossiers = new Map(parsed.competitorDossiers);
      if (parsed.customerDossiers) this.customerDossiers = new Map(parsed.customerDossiers);
      if (parsed.marketSizingReports) this.marketSizingReports = new Map(parsed.marketSizingReports);
      if (parsed.monitoringTargets) this.monitoringTargets = new Map(parsed.monitoringTargets);
      if (parsed.autonomousRuns) this.autonomousRuns = new Map(parsed.autonomousRuns);
      if (parsed.temporalObservations) this.temporalObservations = new Map(parsed.temporalObservations);
      if (parsed.evidenceReliabilityLedger) this.evidenceReliabilityLedger = new Map(parsed.evidenceReliabilityLedger);
      if (parsed.workspaceFactCorrections) this.workspaceFactCorrections = new Map(parsed.workspaceFactCorrections);
      if (parsed.workspaceIndustryConfigs) this.workspaceIndustryConfigs = new Map(parsed.workspaceIndustryConfigs);
      if (parsed.biFeedEvents) this.biFeedEvents = new Map(parsed.biFeedEvents);
      if (parsed.biWatchlists) this.biWatchlists = new Map(parsed.biWatchlists);
      if (parsed.securityEvents) this.securityEvents = parsed.securityEvents;

      // Auto-migrate legacy avatar URLs to individual distinct initials / custom avatars
      for (const [uid, user] of this.users.entries()) {
        if (user.avatarUrl?.includes('images.unsplash.com/photo-1534528741775-53994a69daeb')) {
          user.avatarUrl = '';
        }
        if (!user.avatarType) {
          user.avatarType = 'INITIALS';
          user.avatarValue = this.computeInitials(user.name);
        }
        this.users.set(uid, user);
      }
      for (const [memId, member] of this.members.entries()) {
        if (member.avatarUrl?.includes('images.unsplash.com/photo-1534528741775-53994a69daeb')) {
          member.avatarUrl = '';
        }
        if (!member.avatarType) {
          member.avatarType = 'INITIALS';
          member.avatarValue = this.computeInitials(member.name);
        }
        this.members.set(memId, member);
      }

      logger.info(`Loaded persistent database from disk (${this.workspaces.size} workspaces, ${this.researchJobs.size} jobs).`);
    } catch (err) {
      logger.error('Failed to load database from disk, using clean state:', err);
    }
  }

  private scheduleSave(): void {
    if (this.isStrictProduction) return;
    if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
      this.saveToDiskSync();
      return;
    }
    if (this.saveDebounceTimer) {
      clearTimeout(this.saveDebounceTimer);
    }
    this.saveDebounceTimer = setTimeout(() => {
      this.saveToDiskSync();
    }, 100);
  }

  public saveToDiskSync(): void {
    if (this.isStrictProduction) return;
    try {
      const payload = {
        users: Array.from(this.users.entries()),
        userAccounts: Array.from(this.userAccounts.entries()),
        sessions: Array.from(this.sessions.entries()),
        workspaces: Array.from(this.workspaces.entries()),
        members: Array.from(this.members.entries()),
        researchJobs: Array.from(this.researchJobs.entries()),
        shareLinks: Array.from(this.shareLinks.entries()),
        reviewAssignments: Array.from(this.reviewAssignments.entries()),
        sources: Array.from(this.sources.entries()),
        evidence: Array.from(this.evidence.entries()),
        conflicts: Array.from(this.conflicts.entries()),
        intelligence: Array.from(this.intelligence.entries()),
        campaignBriefs: Array.from(this.campaignBriefs.entries()),
        campaignAssets: Array.from(this.campaignAssets.entries()),
        tasks: Array.from(this.tasks.entries()),
        auditEvents: this.auditEvents,
        evaluationRuns: Array.from(this.evaluationRuns.entries()),
        baselineMetrics: Array.from(this.baselineMetrics.entries()),
        aiRuns: this.aiRuns,
        templates: Array.from(this.templates.entries()),
        schedules: Array.from(this.schedules.entries()),
        notifications: Array.from(this.notifications.entries()),
        changeItems: Array.from(this.changeItems.entries()),
        sourceHealthRecords: Array.from(this.sourceHealthRecords.entries()),
        approvalDecisions: Array.from(this.approvalDecisions.entries()),
        marketModels: Array.from(this.marketModels.entries()),
        warRoomCompetitors: Array.from(this.warRoomCompetitors.entries()),
        competitorMoves: Array.from(this.competitorMoves.entries()),
        productGaps: Array.from(this.productGaps.entries()),
        demandSignals: Array.from(this.demandSignals.entries()),
        marketOpportunities: Array.from(this.marketOpportunities.entries()),
        marketThreats: Array.from(this.marketThreats.entries()),
        warRoomRecommendations: Array.from(this.warRoomRecommendations.entries()),
        scenarioSimulations: Array.from(this.scenarioSimulations.entries()),
        strategicDecisions: Array.from(this.strategicDecisions.entries()),
        strategicExperiments: Array.from(this.strategicExperiments.entries()),
        companyScorecards: Array.from(this.companyScorecards.entries()),
        executiveBriefs: Array.from(this.executiveBriefs.entries()),
        companyProfiles: Array.from(this.companyProfiles.entries()),
        digitalProperties: Array.from(this.digitalProperties.entries()),
        leadershipProfiles: Array.from(this.leadershipProfiles.entries()),
        productDeepProfiles: Array.from(this.productDeepProfiles.entries()),
        customerIntelligenceProfiles: Array.from(this.customerIntelligenceProfiles.entries()),
        businessIntelligenceProfiles: Array.from(this.businessIntelligenceProfiles.entries()),
        deepCrawlJobs: Array.from(this.deepCrawlJobs.entries()),
        userFactCorrections: Array.from(this.userFactCorrections.entries()),
        subscriptions: Array.from(this.subscriptions.entries()),
        billingOrders: Array.from(this.billingOrders.entries()),
        billingTransactions: Array.from(this.billingTransactions.entries()),
        webhookEvents: Array.from(this.webhookEvents.entries()),
        quotaUsages: Array.from(this.quotaUsages.entries()),
        byokKeys: Array.from(this.byokKeys.entries()),
        workspaceAIConfigs: Array.from(this.workspaceAIConfigs.entries()),
        rigNodes: Array.from(this.rigNodes.entries()),
        rigEdges: Array.from(this.rigEdges.entries()),
        tmmObservations: Array.from(this.tmmObservations.entries()),
        sourceQualityProfiles: Array.from(this.sourceQualityProfiles.entries()),
        knowledgeGaps: Array.from(this.knowledgeGaps.entries()),
        bansosConfigs: Array.from(this.bansosConfigs.entries()),
        bansosModelProfiles: Array.from(this.bansosModelProfiles.entries()),
        bansosUsageEntries: this.bansosUsageEntries,
        openRouterControlConfigs: Array.from(this.openRouterControlConfigs.entries()),
        openRouterUsageEntries: this.openRouterUsageEntries,
        vectorIndexChunks: Array.from(this.vectorIndexChunks.entries()),
        competitorDossiers: Array.from(this.competitorDossiers.entries()),
        customerDossiers: Array.from(this.customerDossiers.entries()),
        marketSizingReports: Array.from(this.marketSizingReports.entries()),
        monitoringTargets: Array.from(this.monitoringTargets.entries()),
        autonomousRuns: Array.from(this.autonomousRuns.entries()),
        temporalObservations: Array.from(this.temporalObservations.entries()),
        evidenceReliabilityLedger: Array.from(this.evidenceReliabilityLedger.entries()),
        workspaceFactCorrections: Array.from(this.workspaceFactCorrections.entries()),
        workspaceIndustryConfigs: Array.from(this.workspaceIndustryConfigs.entries()),
        biFeedEvents: Array.from(this.biFeedEvents.entries()),
        biWatchlists: Array.from(this.biWatchlists.entries()),
        securityEvents: this.securityEvents,
      };

      const dataDir = path.dirname(this.dataFilePath);
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }

      const tempPath = `${this.dataFilePath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
      try {
        fs.writeFileSync(tempPath, JSON.stringify(payload, null, 2), 'utf-8');
        fs.renameSync(tempPath, this.dataFilePath);
      } catch {
        // Fallback for Windows file-locking race conditions
        try {
          if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
        } catch {}
        fs.writeFileSync(this.dataFilePath, JSON.stringify(payload, null, 2), 'utf-8');
      }
    } catch (err) {
      logger.error('Failed to persist database to disk:', err);
    }
  }

  public computeInitials(name: string): string {
    if (!name || typeof name !== 'string') return 'RF';
    const clean = name.trim();
    if (!clean) return 'RF';
    const parts = clean.split(/[\s\-_\.]+/).filter(Boolean);
    if (parts.length === 0) return 'RF';
    if (parts.length === 1) {
      return parts[0].slice(0, 2).toUpperCase();
    }
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  public maskEmail(email: string): string {
    if (!email || typeof email !== 'string' || !email.includes('@')) return '***@***';
    const [local, domain] = email.trim().toLowerCase().split('@');
    const visible = local.length <= 2 ? local[0] : `${local[0]}***${local[local.length - 1]}`;
    return `${visible}@${domain}`;
  }

  // ----------------------------------------------------
  // Authentication & Session Management
  // ----------------------------------------------------
  registerUser(data: {
    email: string;
    password?: string;
    name: string;
    displayName?: string;
    avatarUrl?: string;
    profileImageUrl?: string;
    avatarType?: 'IMAGE' | 'EMOJI' | 'INITIALS' | 'DEFAULT';
    avatarValue?: string;
    emailVerified?: boolean;
    oauthSub?: string;
    skipAsyncNeonSave?: boolean;
  }): { user: User; token: string; verificationToken?: string } {
    const normalizedEmail = data.email.trim().toLowerCase();

    // Check existing accounts case-insensitively
    let existingAccount = this.userAccounts.get(normalizedEmail);
    if (!existingAccount) {
      for (const [accEmail, acc] of this.userAccounts.entries()) {
        if (accEmail.trim().toLowerCase() === normalizedEmail || acc.email?.trim().toLowerCase() === normalizedEmail) {
          existingAccount = acc;
          break;
        }
      }
    }

    if (existingAccount && existingAccount.passwordHash) {
      if (data.password) {
        const candidateHash = this.hashPassword(data.password, existingAccount.salt);
        if (candidateHash === existingAccount.passwordHash) {
          let user = this.getUser(existingAccount.id);
          if (!user) {
            user = {
              id: existingAccount.id,
              email: existingAccount.email,
              name: existingAccount.name,
              displayName: existingAccount.displayName || existingAccount.name,
              avatarType: existingAccount.avatarType || 'INITIALS',
              avatarValue: existingAccount.avatarValue || this.computeInitials(existingAccount.name),
              avatarUrl: existingAccount.avatarUrl || '',
              profileImageUrl: existingAccount.profileImageUrl || '',
              emailVerified: Boolean(existingAccount.emailVerified),
              oauthSub: existingAccount.oauthSub,
              createdAt: existingAccount.createdAt,
              updatedAt: existingAccount.updatedAt,
            };
            this.users.set(user.id, user);
          }
          user = this.bindFounderRoleIfVerified(user, Boolean(user.emailVerified));
          const token = this.createSession(user.id);
          this.saveToDiskSync();
          return { user, token };
        }
      }
      throw new Error(`An account with email "${data.email}" already exists. Please sign in with your password, or click "Forgot password?" to reset it.`);
    }

    const userId = existingAccount?.id || `usr_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = this.hashPassword(data.password || crypto.randomBytes(16).toString('hex'), salt);

    const displayName = data.displayName || data.name.trim();
    let avatarType = data.avatarType;
    let avatarValue = data.avatarValue;
    const profileImageUrl = data.profileImageUrl || (data.avatarUrl && !data.avatarUrl.includes('images.unsplash.com') ? data.avatarUrl : undefined);

    if (!avatarType) {
      if (profileImageUrl) {
        avatarType = 'IMAGE';
        avatarValue = profileImageUrl;
      } else {
        avatarType = 'INITIALS';
        avatarValue = this.computeInitials(data.name);
      }
    }

    const isEmailVerified = Boolean(data.emailVerified);
    const verificationToken = isEmailVerified ? undefined : `vrf_${crypto.randomBytes(24).toString('hex')}`;
    const verificationExpires = verificationToken ? Date.now() + 24 * 60 * 60 * 1000 : undefined;

    // Never grant SUPER_ADMIN on unverified password signup; founder elevation requires verified email ownership
    let user: User = {
      id: userId,
      email: data.email.trim(),
      name: data.name.trim(),
      displayName,
      profileImageUrl,
      avatarType,
      avatarValue,
      avatarUrl: profileImageUrl || '',
      role: 'USER',
      isFounder: false,
      status: 'ACTIVE',
      authProvider: data.oauthSub ? 'GOOGLE_OAUTH' : 'PASSWORD',
      emailVerified: isEmailVerified,
      oauthSub: data.oauthSub,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const account: UserAccount = {
      id: userId,
      email: normalizedEmail,
      name: user.name,
      displayName,
      avatarUrl: user.avatarUrl,
      profileImageUrl: user.profileImageUrl,
      avatarType: user.avatarType,
      avatarValue: user.avatarValue,
      passwordHash,
      salt,
      emailVerified: isEmailVerified,
      emailVerificationToken: verificationToken,
      emailVerificationExpires: verificationExpires,
      oauthSub: data.oauthSub,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };

    this.users.set(userId, user);
    this.userAccounts.set(normalizedEmail, account);

    if (isEmailVerified) {
      user = this.bindFounderRoleIfVerified(user, true);
    }

    const token = this.createSession(userId);
    if (neonAdapter.isAvailable()) {
      this.scheduleSave();
      if (!data.skipAsyncNeonSave) {
        this.trackNeonWrite(neonAdapter.saveUserAndAccount(user, account), 'saveUserAndAccount');
      }
      this.persistEntity('users', user.id, null, user);
    } else {
      this.saveToDiskSync();
    }

    return { user, token, verificationToken };
  }

  getUserAccount(email: string): UserAccount | undefined {
    const normalizedEmail = email.trim().toLowerCase();
    let account = this.userAccounts.get(normalizedEmail);
    if (!account) {
      for (const [accEmail, acc] of this.userAccounts.entries()) {
        if (accEmail.trim().toLowerCase() === normalizedEmail || acc.email?.trim().toLowerCase() === normalizedEmail) {
          account = acc;
          break;
        }
      }
    }
    return account;
  }

  async getUserAccountAsync(email: string): Promise<UserAccount | undefined> {
    const normalizedEmail = email.trim().toLowerCase();
    let account = this.getUserAccount(normalizedEmail);
    if (!account && neonAdapter.isAvailable()) {
      try {
        const fromNeon = await neonAdapter.getUserAccountByEmail(normalizedEmail);
        if (fromNeon?.account) {
          account = fromNeon.account;
          this.userAccounts.set(normalizedEmail, account);
          if (fromNeon.user) {
            this.users.set(fromNeon.user.id, fromNeon.user);
          }
          const wsRecords = await neonAdapter.getWorkspacesAndMembersForUser(account.id);
          for (const ws of wsRecords.workspaces) {
            this.workspaces.set(ws.id, ws);
          }
          for (const m of wsRecords.members) {
            this.members.set(m.id, m);
          }
        }
      } catch (err: any) {
        logger.warn('[store] Error checking account in Neon:', err?.message || err);
      }
    }
    return account;
  }

  async registerUserAsync(data: {
    email: string;
    password?: string;
    name: string;
    displayName?: string;
    avatarUrl?: string;
    profileImageUrl?: string;
    avatarType?: 'IMAGE' | 'EMOJI' | 'INITIALS' | 'DEFAULT';
    avatarValue?: string;
    emailVerified?: boolean;
    oauthSub?: string;
    skipRemoteLookup?: boolean;
  }): Promise<{ user: User; token: string; verificationToken?: string }> {
    const normalizedEmail = data.email.trim().toLowerCase();
    // Ensure account from Neon is populated in memory before registering unless caller already checked
    if (!data.skipRemoteLookup) {
      await this.getUserAccountAsync(normalizedEmail);
    }

    const result = this.registerUser({ ...data, skipAsyncNeonSave: true });
    const account = this.userAccounts.get(normalizedEmail);
    if (account && neonAdapter.isAvailable()) {
      await neonAdapter.saveUserAndAccount(result.user, account).catch(err => {
        logger.warn('[store] Failed to save user and account to Neon:', err?.message || err);
      });
    }
    return result;
  }

  updateUserProfile(
    userId: string,
    updates: {
      name?: string;
      fullName?: string;
      displayName?: string;
      profileImageUrl?: string;
      avatarType?: 'IMAGE' | 'EMOJI' | 'INITIALS' | 'DEFAULT';
      avatarValue?: string;
    }
  ): User | null {
    let user = this.users.get(userId);
    if (!user) {
      // Fallback: search user by email or in userAccounts
      for (const u of this.users.values()) {
        if (u.id === userId || u.email.toLowerCase() === userId.toLowerCase()) {
          user = u;
          break;
        }
      }
    }

    if (!user) {
      const account = this.userAccounts.get(userId.toLowerCase());
      if (account) {
        user = {
          id: account.id,
          email: account.email,
          name: account.name,
          displayName: account.displayName || account.name,
          avatarType: account.avatarType || 'INITIALS',
          avatarValue: account.avatarValue || this.computeInitials(account.name),
          avatarUrl: account.avatarUrl || '',
          profileImageUrl: account.profileImageUrl || '',
          createdAt: account.createdAt,
          updatedAt: account.updatedAt,
        };
        this.users.set(user.id, user);
      }
    }

    if (!user) return null;

    const resolvedName = (updates.name || updates.fullName)?.trim();
    if (resolvedName !== undefined && resolvedName.length > 0) {
      user.name = resolvedName;
    }
    if (updates.displayName !== undefined) {
      user.displayName = updates.displayName.trim();
    }
    if (updates.avatarType !== undefined) {
      user.avatarType = updates.avatarType;
    }
    if (updates.avatarValue !== undefined && updates.avatarValue.trim() !== '') {
      user.avatarValue = updates.avatarValue.trim();
    } else if (user.avatarType === 'INITIALS') {
      user.avatarValue = this.computeInitials(user.name || user.displayName);
    } else if (user.avatarType === 'DEFAULT') {
      user.avatarValue = '';
    } else if (user.avatarType === 'EMOJI') {
      user.avatarValue = user.avatarValue || '🎯';
    } else if (user.avatarType === 'IMAGE') {
      user.avatarValue = '';
    }
    if (updates.profileImageUrl !== undefined) {
      user.profileImageUrl = updates.profileImageUrl;
      user.avatarUrl = updates.profileImageUrl;
    } else if (user.avatarType !== 'IMAGE') {
      user.profileImageUrl = '';
      user.avatarUrl = '';
    }
    user.updatedAt = new Date().toISOString();
    this.users.set(user.id, user);
    if (user.id === 'usr_demo_founder' || user.id === 'usr_default_founder') {
      this.users.set('usr_demo_founder', { ...user, id: 'usr_demo_founder' });
      this.users.set('usr_default_founder', { ...user, id: 'usr_default_founder' });
    }

    // Also update account record
    const account = this.userAccounts.get(user.email.toLowerCase());
    if (account) {
      account.name = user.name;
      account.displayName = user.displayName;
      account.avatarType = user.avatarType;
      account.avatarValue = user.avatarValue;
      account.profileImageUrl = user.profileImageUrl;
      account.avatarUrl = user.avatarUrl;
      account.updatedAt = user.updatedAt;
      this.userAccounts.set(user.email.toLowerCase(), account);
    }

    // Synchronize workspace members belonging to this user
    for (const [memId, member] of this.members.entries()) {
      if (member.id === user.id || member.email.toLowerCase() === user.email.toLowerCase()) {
        member.name = user.name;
        member.avatarType = user.avatarType;
        member.avatarValue = user.avatarValue;
        member.avatarUrl = user.avatarUrl;
        this.members.set(memId, member);
        this.persistEntity('members', memId, member.workspaceId, member);
      }
    }

    // Persist changes to Neon Postgres
    if (neonAdapter.isAvailable()) {
      if (account) {
        this.trackNeonWrite(neonAdapter.saveUserAndAccount(user, account), 'saveUserAndAccount');
      } else {
        this.trackNeonWrite(neonAdapter.saveUser(user), 'saveUser');
      }
      this.persistEntity('users', user.id, null, user);
    }

    this.saveToDiskSync();
    return user;
  }

  async updateUserProfileAsync(
    userId: string,
    updates: {
      name?: string;
      fullName?: string;
      displayName?: string;
      profileImageUrl?: string;
      avatarType?: 'IMAGE' | 'EMOJI' | 'INITIALS' | 'DEFAULT';
      avatarValue?: string;
    }
  ): Promise<User | null> {
    const user = this.updateUserProfile(userId, updates);
    if (!user) return null;
    if (neonAdapter.isAvailable()) {
      const account = this.userAccounts.get(user.email.toLowerCase());
      if (account) {
        await neonAdapter.saveUserAndAccount(user, account).catch(err => {
          logger.warn('[store] Failed to save user and account to Neon in updateUserProfileAsync:', err?.message || err);
        });
      } else {
        await neonAdapter.saveUser(user).catch(err => {
          logger.warn('[store] Failed to save user to Neon in updateUserProfileAsync:', err?.message || err);
        });
      }
    }
    return user;
  }

  /**
   * Binds immutable founder SUPER_ADMIN role strictly after verified email ownership
   * of dilip.madagari@gmail.com and locks privilege to that immutable user ID.
   */
  public bindFounderRoleIfVerified(user: User, trustedEmailOwnership = false): User {
    if (!trustedEmailOwnership || !user?.email) return user;
    if (user.email.trim().toLowerCase() !== FOUNDER_EMAIL) return user;
    if (!user.emailVerified) return user;
    if (user.id === DEMO_USER_ID || user.id === 'usr_default_founder') return user;

    // Discover previously bound founder userId across existing records if not yet cached in memory
    if (!this.verifiedFounderUserId) {
      for (const existing of this.users.values()) {
        if (
          existing.email?.trim().toLowerCase() === FOUNDER_EMAIL &&
          existing.emailVerified &&
          existing.isFounder &&
          existing.role === 'SUPER_ADMIN'
        ) {
          this.verifiedFounderUserId = existing.id;
          break;
        }
      }
    }

    // Never allow a second un-bound account ID to usurp verified founder privilege
    if (this.verifiedFounderUserId && this.verifiedFounderUserId !== user.id) {
      this.recordSecurityEvent({
        type: 'AUTHZ_DENIED',
        actorUserId: user.id,
        actorEmailMasked: this.maskEmail(user.email),
        summary: `Blocked secondary user ID ${user.id} from inheriting founder privilege bound to ${this.verifiedFounderUserId}`,
      });
      return user;
    }

    this.verifiedFounderUserId = user.id;

    if (user.role !== 'SUPER_ADMIN' || !user.isFounder) {
      user.role = 'SUPER_ADMIN';
      user.isFounder = true;
      user.status = user.status || 'ACTIVE';
      user.updatedAt = new Date().toISOString();
      this.users.set(user.id, user);
      this.recordSecurityEvent({
        type: 'FOUNDER_PRIVILEGE_BOUND',
        actorUserId: user.id,
        actorEmailMasked: this.maskEmail(user.email),
        targetUserId: user.id,
        summary: `Bound immutable founder SUPER_ADMIN role to verified email owner user ID ${user.id}`,
      });
      if (neonAdapter.isAvailable()) {
        this.trackNeonWrite(neonAdapter.saveUser(user), 'bindFounderUser');
        this.persistEntity('users', user.id, null, user);
      }
      this.scheduleSave();
    }
    return user;
  }

  public issueEmailVerificationToken(email: string): string | null {
    const normalizedEmail = email.trim().toLowerCase();
    const account = this.getUserAccount(normalizedEmail);
    if (!account) return null;
    const token = `vrf_${crypto.randomBytes(24).toString('hex')}`;
    account.emailVerificationToken = token;
    account.emailVerificationExpires = Date.now() + 24 * 60 * 60 * 1000;
    account.updatedAt = new Date().toISOString();
    this.userAccounts.set(normalizedEmail, account);
    this.saveToDiskSync();
    const user = this.getUser(account.id);
    if (user && neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.saveUserAndAccount(user, account), 'issueEmailVerificationToken');
    }
    return token;
  }

  public verifyEmailByToken(token: string): { user: User; account: UserAccount } | null {
    const clean = (token || '').trim();
    if (!clean) return null;

    let matchedAccount: UserAccount | undefined;
    for (const acc of this.userAccounts.values()) {
      if (acc.emailVerificationToken && acc.emailVerificationToken === clean) {
        matchedAccount = acc;
        break;
      }
    }
    if (!matchedAccount) return null;
    if (matchedAccount.emailVerificationExpires && Date.now() > matchedAccount.emailVerificationExpires) {
      return null;
    }

    matchedAccount.emailVerified = true;
    matchedAccount.emailVerificationToken = undefined;
    matchedAccount.emailVerificationExpires = undefined;
    matchedAccount.updatedAt = new Date().toISOString();
    this.userAccounts.set(matchedAccount.email.trim().toLowerCase(), matchedAccount);

    let user = this.getUser(matchedAccount.id);
    if (!user) {
      user = {
        id: matchedAccount.id,
        email: matchedAccount.email,
        name: matchedAccount.name,
        displayName: matchedAccount.displayName || matchedAccount.name,
        avatarType: matchedAccount.avatarType || 'INITIALS',
        avatarValue: matchedAccount.avatarValue || this.computeInitials(matchedAccount.name),
        avatarUrl: matchedAccount.avatarUrl || '',
        profileImageUrl: matchedAccount.profileImageUrl || '',
        role: 'USER',
        isFounder: false,
        status: 'ACTIVE',
        authProvider: 'PASSWORD',
        emailVerified: true,
        createdAt: matchedAccount.createdAt,
        updatedAt: matchedAccount.updatedAt,
      };
    } else {
      user.emailVerified = true;
      user.updatedAt = new Date().toISOString();
    }
    this.users.set(user.id, user);
    user = this.bindFounderRoleIfVerified(user, true);

    this.saveToDiskSync();
    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.saveUserAndAccount(user, matchedAccount), 'verifyEmailByToken');
      this.persistEntity('users', user.id, null, user);
    }
    return { user, account: matchedAccount };
  }

  authenticateUser(email: string, password?: string): { user: User; token: string } | null {
    if (!password || !password.trim()) {
      return null;
    }
    const normalizedEmail = email.trim().toLowerCase();
    let account = this.userAccounts.get(normalizedEmail);
    if (!account) {
      for (const [accEmail, acc] of this.userAccounts.entries()) {
        if (accEmail.trim().toLowerCase() === normalizedEmail || acc.email?.trim().toLowerCase() === normalizedEmail) {
          account = acc;
          break;
        }
      }
    }
    if (!account) return null;

    const candidateHash = this.hashPassword(password, account.salt);
    if (candidateHash !== account.passwordHash) {
      return null;
    }

    let user = this.getUser(account.id);
    if (!user) {
      user = {
        id: account.id,
        email: account.email,
        name: account.name,
        displayName: account.displayName || account.name,
        avatarType: account.avatarType || 'INITIALS',
        avatarValue: account.avatarValue || this.computeInitials(account.name),
        avatarUrl: account.avatarUrl || '',
        profileImageUrl: account.profileImageUrl || '',
        role: 'USER',
        status: 'ACTIVE',
        authProvider: 'PASSWORD',
        createdAt: account.createdAt,
        updatedAt: account.updatedAt,
      };
      this.users.set(user.id, user);
    }

    if (user.status === 'SUSPENDED') {
      return null;
    }
    if (account.emailVerified && !user.emailVerified) {
      user.emailVerified = true;
    }
    user = this.bindFounderRoleIfVerified(user, Boolean(user.emailVerified));

    const token = this.createSession(user.id);
    this.saveToDiskSync();
    return { user, token };
  }

  async authenticateUserAsync(email: string, password?: string): Promise<{ user: User; token: string } | null> {
    if (!password || !password.trim()) {
      return null;
    }
    const normalizedEmail = email.trim().toLowerCase();
    let account = this.userAccounts.get(normalizedEmail);
    if (!account) {
      for (const [accEmail, acc] of this.userAccounts.entries()) {
        if (accEmail.trim().toLowerCase() === normalizedEmail || acc.email?.trim().toLowerCase() === normalizedEmail) {
          account = acc;
          break;
        }
      }
    }

    // Direct Neon lookup fallback for cross-container serverless persistence
    if (!account && neonAdapter.isAvailable()) {
      try {
        const fromNeon = await neonAdapter.getUserAccountByEmail(normalizedEmail);
        if (fromNeon?.account) {
          account = fromNeon.account;
          this.userAccounts.set(normalizedEmail, account);
          if (fromNeon.user) {
            this.users.set(fromNeon.user.id, fromNeon.user);
          }
          const wsRecords = await neonAdapter.getWorkspacesAndMembersForUser(account.id);
          for (const ws of wsRecords.workspaces) {
            this.workspaces.set(ws.id, ws);
          }
          for (const m of wsRecords.members) {
            this.members.set(m.id, m);
          }
        }
      } catch (err: any) {
        logger.warn('[store] Error checking user in Neon:', err?.message || err);
      }
    }

    if (!account) return null;

    const candidateHash = this.hashPassword(password, account.salt);
    if (candidateHash !== account.passwordHash) {
      return null;
    }

    let user = this.getUser(account.id);
    if (!user) {
      user = {
        id: account.id,
        email: account.email,
        name: account.name,
        displayName: account.displayName || account.name,
        avatarType: account.avatarType || 'INITIALS',
        avatarValue: account.avatarValue !== undefined ? account.avatarValue : this.computeInitials(account.name),
        avatarUrl: account.avatarUrl || '',
        profileImageUrl: account.profileImageUrl || '',
        role: 'USER',
        status: 'ACTIVE',
        authProvider: 'PASSWORD',
        createdAt: account.createdAt,
        updatedAt: account.updatedAt,
      };
      this.users.set(user.id, user);
    }

    if (user.status === 'SUSPENDED') {
      return null;
    }
    if (account.emailVerified && !user.emailVerified) {
      user.emailVerified = true;
    }
    user = this.bindFounderRoleIfVerified(user, Boolean(user.emailVerified));

    const token = this.createSession(user.id);
    this.saveToDiskSync();
    return { user, token };
  }

  /**
   * Issues a session ONLY after external cryptographic identity verification (verified Google OAuth ID token).
   */
  issueSessionForVerifiedOAuth(params: {
    email: string;
    name?: string;
    avatarUrl?: string;
    oauthSub?: string;
  }): { user: User; token: string; isNewUser: boolean } {
    const normalizedEmail = params.email.trim().toLowerCase();
    let user = this.getUserByEmail(normalizedEmail);
    let isNewUser = false;

    if (!user) {
      isNewUser = true;
      const randomPassword = crypto.randomBytes(24).toString('hex');
      const reg = this.registerUser({
        email: normalizedEmail,
        password: randomPassword,
        name: params.name?.trim() || normalizedEmail.split('@')[0],
        avatarUrl: params.avatarUrl,
        emailVerified: true,
        oauthSub: params.oauthSub,
      });
      return { user: reg.user, token: reg.token, isNewUser };
    }

    if (user.status === 'SUSPENDED') {
      throw new Error('Account is suspended. Contact administrator.');
    }
    if (user.oauthSub && params.oauthSub && user.oauthSub !== params.oauthSub) {
      this.recordSecurityEvent({
        type: 'AUTHZ_DENIED',
        actorUserId: user.id,
        actorEmailMasked: this.maskEmail(user.email),
        summary: `Rejected Google OAuth subject mismatch for user ${user.id}`,
      });
      throw new Error('Google account subject mismatch.');
    }
    user.emailVerified = true;
    user.authProvider = 'GOOGLE_OAUTH';
    if (params.oauthSub && !user.oauthSub) {
      user.oauthSub = params.oauthSub;
    }
    const account = this.getUserAccount(normalizedEmail);
    if (account) {
      account.emailVerified = true;
      if (params.oauthSub && !account.oauthSub) account.oauthSub = params.oauthSub;
      this.userAccounts.set(normalizedEmail, account);
      if (neonAdapter.isAvailable()) {
        this.trackNeonWrite(neonAdapter.saveUserAndAccount(user, account), 'oauthVerifyPersist');
        this.persistEntity('users', user.id, null, user);
      }
    }
    user = this.bindFounderRoleIfVerified(user, true);
    const token = this.createSession(user.id);
    return { user, token, isNewUser };
  }

  private lastDemoCleanupAt = 0;

  public evictExpiredDemoWorkspaces(): void {
    const now = Date.now();
    for (const [tok, entry] of this.ephemeralDemoSessions.entries()) {
      if (entry.expiresAt <= now) {
        this.ephemeralDemoSessions.delete(tok);
        this.workspaces.delete(entry.workspaceId);
      }
    }
    if (neonAdapter.isAvailable() && now - this.lastDemoCleanupAt > 5 * 60_000) {
      this.lastDemoCleanupAt = now;
      this.trackNeonWrite(
        neonAdapter.cleanupExpiredDemoWorkspaces(120, 20).then(() => undefined),
        'cleanupExpiredDemoWorkspaces'
      );
    }
  }

  public async cleanupExpiredDemoWorkspacesInNeon(ttlMinutes = 120): Promise<number> {
    if (!neonAdapter.isAvailable()) return 0;
    return neonAdapter.cleanupExpiredDemoWorkspaces(ttlMinutes, 20);
  }

  public ensureEphemeralDemoWorkspaceBase(sessWsId: string): Workspace {
    const existing = this.workspaces.get(sessWsId);
    const baseWs = DEFAULT_WORKSPACE;
    const nowIso = new Date().toISOString();
    const expIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const sessWorkspace: Workspace = existing || {
      ...baseWs,
      id: sessWsId,
      name: `${baseWs.name} (Session Sandbox)`,
      isDemo: true,
      expiresAt: expIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    if (!existing) {
      this.workspaces.set(sessWsId, sessWorkspace);
      if (neonAdapter.isAvailable()) {
        this.trackNeonWrite(neonAdapter.saveWorkspace(sessWorkspace), 'saveDemoWorkspace');
        this.persistEntity('workspaces', sessWorkspace.id, sessWorkspace.id, sessWorkspace);
      }
    }
    this.seedWarRoomForWorkspace(sessWsId);
    this.seedCompanyIntelligenceForWorkspace(sessWsId);
    return sessWorkspace;
  }

  public createEphemeralDemoSession(): { user: User; token: string; workspace: Workspace } {
    this.evictExpiredDemoWorkspaces();
    const demoUser = this.getUser(DEMO_USER_ID) || DEFAULT_USER;
    const suffix = crypto.randomBytes(6).toString('hex');
    const sessWsId = `ws_demo_sess_${suffix}`;
    const nowIso = new Date().toISOString();

    const sessWorkspace = this.ensureEphemeralDemoWorkspaceBase(sessWsId);

    const secret = getSessionJwtSecret();
    const expiresAtMs = Date.now() + 2 * 60 * 60 * 1000; // 2 hours ephemeral demo TTL
    const payloadBase64 = Buffer.from(JSON.stringify({
      uid: demoUser.id,
      email: demoUser.email,
      name: demoUser.name,
      demoWsId: sessWsId,
      isDemoSession: true,
      iat: Date.now(),
      exp: expiresAtMs,
    })).toString('base64url');
    const signature = crypto.createHmac('sha256', secret).update(payloadBase64).digest('base64url');
    const token = `tok_${payloadBase64}.${signature}`;

    this.sessions.set(token, {
      token,
      userId: demoUser.id,
      demoWorkspaceId: sessWsId,
      createdAt: nowIso,
      expiresAt: new Date(expiresAtMs).toISOString(),
    });
    this.ephemeralDemoSessions.set(token, { workspaceId: sessWsId, expiresAt: expiresAtMs });
    return { user: demoUser, token, workspace: sessWorkspace };
  }

  public getDemoSessionWorkspaceId(token?: string | null): string | null {
    if (!token) return null;
    this.evictExpiredDemoWorkspaces();
    const sess = this.sessions.get(token);
    if (sess?.demoWorkspaceId) {
      if (new Date(sess.expiresAt).getTime() <= Date.now()) {
        this.sessions.delete(token);
        return null;
      }
      return sess.demoWorkspaceId;
    }
    const ephem = this.ephemeralDemoSessions.get(token);
    if (ephem) {
      if (ephem.expiresAt <= Date.now()) {
        this.ephemeralDemoSessions.delete(token);
        return null;
      }
      return ephem.workspaceId;
    }
    if (token.startsWith('tok_') && token.includes('.')) {
      try {
        const withoutPrefix = token.substring(4);
        const [payloadBase64, signature] = withoutPrefix.split('.');
        if (!payloadBase64 || !signature) return null;
        const secret = getSessionJwtSecret();
        const expectedSig = crypto.createHmac('sha256', secret).update(payloadBase64).digest('base64url');
        const sigBuf = Buffer.from(signature);
        const expBuf = Buffer.from(expectedSig);
        if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
          return null;
        }
        const raw = Buffer.from(payloadBase64, 'base64url').toString('utf-8');
        const payload = JSON.parse(raw);
        if (payload?.isDemoSession && typeof payload?.demoWsId === 'string' && payload?.exp && payload.exp > Date.now()) {
          return payload.demoWsId;
        }
      } catch {}
    }
    return null;
  }

  createSession(userId: string): string {
    const user = this.getUser(userId);
    const email = user?.email || '';
    const name = user?.name || '';
    const displayName = user?.displayName || name;
    const avatarType = user?.avatarType || 'INITIALS';
    // CRITICAL: NEVER embed large base64 data URIs in the JWT payload.
    // That creates 192KB-2.5MB tokens that crash HTTP servers with 431 / ECONNRESET.
    const avatarValue = avatarType === 'EMOJI' ? (user?.avatarValue || '🎯') : (avatarType === 'INITIALS' ? (user?.avatarValue || this.computeInitials(name || displayName)) : '');
    const avatarUrl = user?.avatarUrl?.startsWith('data:') ? '' : (user?.avatarUrl || '');
    const profileImageUrl = user?.profileImageUrl?.startsWith('data:') ? '' : (user?.profileImageUrl || '');
    const secret = getSessionJwtSecret();
    const expiresAtMs = Date.now() + 30 * 24 * 60 * 60 * 1000; // 30 days
    const payload = JSON.stringify({
      uid: userId,
      email,
      name,
      displayName,
      avatarType,
      avatarValue,
      avatarUrl,
      profileImageUrl,
      iat: Date.now(),
      exp: expiresAtMs,
    });
    const payloadBase64 = Buffer.from(payload).toString('base64url');
    const signature = crypto.createHmac('sha256', secret).update(payloadBase64).digest('base64url');
    const token = `tok_${payloadBase64}.${signature}`;

    const session: UserSession = {
      token,
      userId,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(expiresAtMs).toISOString(),
    };
    this.sessions.set(token, session);
    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.saveSession(token, userId, session.expiresAt), 'saveSession');
    }
    this.saveToDiskSync();
    logger.info(`[AUTH] Session created for user ${userId} (${this.maskEmail(email)}) [type: ${avatarType}]`);
    return token;
  }

  getSessionUser(token: string): User | null {
    if (!token) return null;
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    if (this.revokedTokens.has(token) || this.revokedTokens.has(tokenHash)) return null;

    const session = this.sessions.get(token);
    if (session) {
      if (new Date(session.expiresAt).getTime() < Date.now()) {
        this.sessions.delete(token);
        this.saveToDiskSync();
        return null;
      }
      return this.getUser(session.userId) || null;
    }

    // Stateless signed token fallback for cold-start serverless containers
    if (token.startsWith('tok_') && token.includes('.')) {
      try {
        const withoutPrefix = token.substring(4);
        const [payloadBase64, signature] = withoutPrefix.split('.');
        if (!payloadBase64 || !signature) return null;

        const secret = getSessionJwtSecret();
        const expectedSig = crypto.createHmac('sha256', secret).update(payloadBase64).digest('base64url');
        
        const sigBuf = Buffer.from(signature);
        const expBuf = Buffer.from(expectedSig);
        if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
          logger.warn('[AUTH] Session token HMAC verification failed');
          return null;
        }

        const raw = Buffer.from(payloadBase64, 'base64url').toString('utf-8');
        const payload = JSON.parse(raw);
        if (!payload.exp || Date.now() > payload.exp) {
          logger.warn('[AUTH] Session token expired');
          return null;
        }

        let user = this.getUser(payload.uid);
        if (!user) {
          const displayName = payload.displayName || payload.name || (payload.email ? payload.email.split('@')[0] : 'User');
          const avatarType = payload.avatarType || 'INITIALS';
          const avatarValue = avatarType === 'EMOJI'
            ? (payload.avatarValue || '🎯')
            : (avatarType === 'INITIALS' ? (payload.avatarValue || this.computeInitials(payload.name || displayName)) : '');
          user = {
            id: payload.uid,
            email: payload.email,
            name: payload.name || displayName,
            displayName,
            avatarType,
            avatarValue,
            avatarUrl: payload.avatarUrl || '',
            profileImageUrl: payload.profileImageUrl || '',
            role: 'USER',
            status: 'ACTIVE',
            createdAt: new Date(payload.iat || Date.now()).toISOString(),
            updatedAt: new Date(payload.iat || Date.now()).toISOString(),
          };
          this.users.set(user.id, user);
        }
        if (user.status === 'SUSPENDED') {
          return null;
        }
        if (user.email?.toLowerCase() === FOUNDER_EMAIL && user.emailVerified && this.userAccounts.has(FOUNDER_EMAIL)) {
          user = this.bindFounderRoleIfVerified(user, true);
        }

        // Recreate ephemeral demo workspace smoothly across stateless serverless cold starts
        if (payload.isDemoSession && payload.demoWsId) {
          this.ensureEphemeralDemoWorkspaceBase(payload.demoWsId);
          this.ephemeralDemoSessions.set(token, { workspaceId: payload.demoWsId, expiresAt: payload.exp });
        }

        this.sessions.set(token, {
          token,
          userId: user.id,
          demoWorkspaceId: payload.demoWsId,
          createdAt: new Date(payload.iat || Date.now()).toISOString(),
          expiresAt: new Date(payload.exp).toISOString(),
        });

        return user;
      } catch (err) {
        logger.warn('[AUTH] Error recovering stateless session:', err);
        return null;
      }
    }

    return null;
  }

  invalidateSession(token: string): boolean {
    if (!token) return false;
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const ephem = this.ephemeralDemoSessions.get(token);
    if (ephem) {
      this.workspaces.delete(ephem.workspaceId);
      this.ephemeralDemoSessions.delete(token);
    }
    this.sessions.delete(token);
    this.revokedTokens.add(token);
    this.revokedTokens.add(tokenHash);
    this.saveToDiskSync();
    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.revokeSession(token), 'revokeSession');
      this.persistEntity('revoked_sessions', tokenHash, null, { revokedAt: new Date().toISOString() });
    }
    logger.info('[AUTH] Session invalidated on logout');
    return true;
  }

  async deleteUserAccount(userId: string): Promise<{ deleted: boolean; deletedWorkspaces: string[] }> {
    const targetUser = this.users.get(userId);
    if (!targetUser || userId === 'usr_demo_founder' || userId.startsWith('usr_demo_')) {
      return { deleted: false, deletedWorkspaces: [] };
    }
    const email = (targetUser.email || '').trim().toLowerCase();
    const deletedWorkspaces: string[] = [];

    // Identify personal workspaces exclusively owned by this user
    for (const [wsId, ws] of Array.from(this.workspaces.entries())) {
      if (wsId === 'ws_demo_sandbox' || wsId === 'ws_default_prod') continue;
      if (ws.ownerId === userId) {
        deletedWorkspaces.push(wsId);
        this.workspaces.delete(wsId);
        for (const [mId, mem] of Array.from(this.members.entries())) {
          if (mem.workspaceId === wsId) this.members.delete(mId);
        }
        for (const [wId, w] of Array.from(this.biWatchlists.entries())) {
          if (w.workspaceId === wsId) this.biWatchlists.delete(wId);
        }
        for (const [fId, f] of Array.from(this.biFeedEvents.entries())) {
          if (f.workspaceId === wsId) this.biFeedEvents.delete(fId);
        }
      }
    }

    // Revoke all active sessions for this user
    for (const [tok, sess] of Array.from(this.sessions.entries())) {
      if (sess.userId === userId) {
        this.invalidateSession(tok);
      }
    }

    this.users.delete(userId);
    if (email) {
      this.userAccounts.delete(email);
    }
    this.saveToDiskSync();

    if (neonAdapter.isAvailable()) {
      await neonAdapter.deleteUserAccountCascade(userId, email, deletedWorkspaces).catch(() => {});
    }
    return { deleted: true, deletedWorkspaces };
  }

  createPasswordResetToken(email: string): string | null {
    const normalizedEmail = email.trim().toLowerCase();
    let account = this.userAccounts.get(normalizedEmail);
    if (!account) {
      for (const [accEmail, acc] of this.userAccounts.entries()) {
        if (accEmail.trim().toLowerCase() === normalizedEmail || acc.email?.trim().toLowerCase() === normalizedEmail) {
          account = acc;
          break;
        }
      }
    }

    const resetToken = crypto.randomBytes(24).toString('hex');
    const resetTokenExpires = Date.now() + 3600000; // 1 hour

    if (!account) {
      // Create user and account placeholder so the user can immediately set their new password and access their workspace
      const userId = `usr_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      const salt = crypto.randomBytes(16).toString('hex');
      const name = normalizedEmail.split('@')[0];
      const user: User = {
        id: userId,
        email: normalizedEmail,
        name,
        displayName: name,
        avatarType: 'INITIALS',
        avatarValue: this.computeInitials(name),
        avatarUrl: '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      account = {
        id: userId,
        email: normalizedEmail,
        name,
        passwordHash: '',
        salt,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
        resetToken,
        resetTokenExpires,
      };
      this.users.set(userId, user);
      this.userAccounts.set(normalizedEmail, account);
    } else {
      account.resetToken = resetToken;
      account.resetTokenExpires = resetTokenExpires;
      this.userAccounts.set(normalizedEmail, account);
    }

    if (neonAdapter.isAvailable()) {
      neonAdapter.saveResetToken(normalizedEmail, resetToken, resetTokenExpires).catch(err => {
        logger.warn('[store] Background saveResetToken to Neon failed:', err?.message || err);
      });
    }

    this.saveToDiskSync();
    logger.info(`[AUTH] Password reset token generated for ${this.maskEmail(normalizedEmail)}`);
    return resetToken;
  }

  async createPasswordResetTokenAsync(email: string): Promise<string | null> {
    const normalizedEmail = email.trim().toLowerCase();
    let account = this.userAccounts.get(normalizedEmail);
    if (!account && neonAdapter.isAvailable()) {
      try {
        const fromNeon = await neonAdapter.getUserAccountByEmail(normalizedEmail);
        if (fromNeon?.account) {
          account = fromNeon.account;
          this.userAccounts.set(normalizedEmail, account);
          if (fromNeon.user) {
            this.users.set(fromNeon.user.id, fromNeon.user);
          }
        }
      } catch (err: any) {
        logger.warn('[store] Error checking account in Neon for reset token:', err?.message || err);
      }
    }

    const resetToken = this.createPasswordResetToken(email);
    if (resetToken && neonAdapter.isAvailable()) {
      const resetTokenExpires = Date.now() + 3600000;
      await neonAdapter.saveResetToken(normalizedEmail, resetToken, resetTokenExpires).catch(err => {
        logger.warn('[store] Failed to save reset token to Neon:', err?.message || err);
      });
    }
    return resetToken;
  }

  resetPasswordWithToken(token: string, newPass: string): { user: User; token: string } | null {
    for (const [email, account] of this.userAccounts.entries()) {
      if (account.resetToken === token && account.resetTokenExpires && account.resetTokenExpires > Date.now()) {
        const salt = crypto.randomBytes(16).toString('hex');
        account.passwordHash = this.hashPassword(newPass, salt);
        account.salt = salt;
        delete account.resetToken;
        delete account.resetTokenExpires;
        account.updatedAt = new Date().toISOString();
        this.userAccounts.set(email, account);

        // Ensure user record exists
        let user = this.getUser(account.id);
        if (!user) {
          user = {
            id: account.id,
            email: account.email,
            name: account.name,
            displayName: account.displayName || account.name,
            avatarType: account.avatarType || 'INITIALS',
            avatarValue: account.avatarValue || this.computeInitials(account.name),
            avatarUrl: account.avatarUrl || '',
            profileImageUrl: account.profileImageUrl || '',
            role: 'USER',
            status: 'ACTIVE',
            createdAt: account.createdAt,
            updatedAt: account.updatedAt,
          };
          this.users.set(user.id, user);
        }

        if (user.status === 'SUSPENDED') {
          return null;
        }
        user = this.bindFounderRoleIfVerified(user, true);

        const sessionToken = this.createSession(user.id);
        this.saveToDiskSync();

        if (neonAdapter.isAvailable()) {
          neonAdapter.updateAccountPassword(account.email, account.passwordHash, account.salt).catch(err => {
            logger.warn('[store] Background updateAccountPassword to Neon failed:', err?.message || err);
          });
        }

        logger.info(`[AUTH] Password reset completed successfully for ${this.maskEmail(account.email)}`);
        return { user, token: sessionToken };
      }
    }
    logger.warn('[AUTH] Password reset failed: invalid or expired token');
    return null;
  }

  async resetPasswordWithTokenAsync(token: string, newPass: string): Promise<{ user: User; token: string } | null> {
    let result = this.resetPasswordWithToken(token, newPass);
    if (!result && neonAdapter.isAvailable()) {
      try {
        const fromNeon = await neonAdapter.getAccountByResetToken(token);
        if (fromNeon?.account && fromNeon.account.resetTokenExpires && fromNeon.account.resetTokenExpires > Date.now()) {
          const account = fromNeon.account;
          const normalizedEmail = account.email.toLowerCase().trim();
          this.userAccounts.set(normalizedEmail, account);
          if (fromNeon.user) {
            this.users.set(fromNeon.user.id, fromNeon.user);
          }
          result = this.resetPasswordWithToken(token, newPass);
        }
      } catch (err: any) {
        logger.warn('[store] Error checking reset token in Neon:', err?.message || err);
      }
    }

    if (result && neonAdapter.isAvailable()) {
      const account = this.userAccounts.get(result.user.email.toLowerCase().trim());
      if (account) {
        await neonAdapter.updateAccountPassword(account.email, account.passwordHash, account.salt).catch(err => {
          logger.warn('[store] Failed to update password in Neon:', err?.message || err);
        });
      }
    }
    return result;
  }

  // Workspaces & Users
  getUserByEmail(email: string): User | undefined {
    if (!email) return undefined;
    const normalized = email.trim().toLowerCase();
    for (const u of this.users.values()) {
      if (u.email.toLowerCase() === normalized) return u;
    }
    const account = this.userAccounts.get(normalized);
    if (account) {
      return this.getUser(account.id);
    }
    return undefined;
  }

  async getUserByEmailAsync(email: string): Promise<User | undefined> {
    const existing = this.getUserByEmail(email);
    if (existing) return existing;
    if (neonAdapter.isAvailable()) {
      const fromNeon = await neonAdapter.getUserAccountByEmail(email);
      if (fromNeon?.user) {
        this.users.set(fromNeon.user.id, fromNeon.user);
        if (fromNeon.account) {
          this.userAccounts.set(email.trim().toLowerCase(), fromNeon.account);
        }
        return fromNeon.user;
      }
    }
    return undefined;
  }

  getUser(id: string): User | undefined {
    if (!id) return undefined;
    let user = this.users.get(id);
    if (user) return user;

    for (const u of this.users.values()) {
      if (u.id === id || u.email.toLowerCase() === id.toLowerCase()) {
        return u;
      }
    }

    const account = this.userAccounts.get(id.toLowerCase()) || Array.from(this.userAccounts.values()).find(a => a.id === id);
    if (account) {
      user = {
        id: account.id,
        email: account.email,
        name: account.name,
        displayName: account.displayName || account.name,
        avatarType: account.avatarType || 'INITIALS',
        avatarValue: account.avatarValue !== undefined ? account.avatarValue : (account.avatarType === 'DEFAULT' ? '' : this.computeInitials(account.name)),
        avatarUrl: account.avatarUrl || '',
        profileImageUrl: account.profileImageUrl || '',
        createdAt: account.createdAt,
        updatedAt: account.updatedAt,
      };
      this.users.set(user.id, user);
      return user;
    }

    return undefined;
  }

  listUsers(): User[] {
    return Array.from(this.users.values());
  }

  createUser(user: User): User {
    this.users.set(user.id, user);
    this.scheduleSave();
    return user;
  }

  getWorkspace(id: string): Workspace | undefined {
    return this.workspaces.get(id);
  }

  getWorkspacesForUser(userId: string): Workspace[] {
    const user = this.getUser(userId);
    const userEmail = user?.email?.toLowerCase();
    const owned = Array.from(this.workspaces.values()).filter(w => w.ownerId === userId);
    const memberWsIds = Array.from(this.members.values())
      .filter(m => m.id === userId || (userEmail && m.email.toLowerCase() === userEmail))
      .map(m => m.workspaceId);

    const memberWorkspaces = Array.from(this.workspaces.values()).filter(w => memberWsIds.includes(w.id));
    const all = [...owned, ...memberWorkspaces];

    // Deduplicate
    const map = new Map<string, Workspace>();
    all.forEach(w => map.set(w.id, w));
    return Array.from(map.values()).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  isUserAuthorizedForWorkspace(userId: string, workspaceId: string): boolean {
    if ((userId === DEMO_USER_ID || userId === 'usr_default_founder') && workspaceId === DEMO_WORKSPACE_ID) {
      return true;
    }

    const ws = this.workspaces.get(workspaceId);
    if (!ws) return false;
    if (ws.ownerId === userId) return true;

    const user = this.getUser(userId);
    if (!user) return false;
    const userEmail = user.email?.trim().toLowerCase();
    const members = this.listMembers(workspaceId);
    return members.some(
      m => m.id === userId || (userEmail && m.email && m.email.trim().toLowerCase() === userEmail)
    );
  }

  createWorkspace(workspace: Workspace): Workspace {
    this.workspaces.set(workspace.id, workspace);
    this.recordAudit({
      workspaceId: workspace.id,
      eventType: 'workspace_created',
      summary: `Created workspace: ${workspace.name}`,
    });
    this.scheduleSave();

    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.saveWorkspace(workspace), 'saveWorkspace');
      this.persistEntity('workspaces', workspace.id, workspace.id, workspace);
    }

    return workspace;
  }

  updateWorkspace(workspace: Workspace): Workspace {
    this.workspaces.set(workspace.id, workspace);
    this.scheduleSave();

    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.saveWorkspace(workspace), 'saveWorkspace');
      this.persistEntity('workspaces', workspace.id, workspace.id, workspace);
    }

    return workspace;
  }

  saveWorkspace(workspace: Workspace): Workspace {
    return this.updateWorkspace(workspace);
  }

  // Research Jobs
  getResearchJob(id: string, workspaceId?: string): ResearchJob | undefined {
    const job = this.researchJobs.get(id);
    if (!job) return undefined;
    if (workspaceId && job.workspaceId !== workspaceId) {
      return undefined;
    }
    return job;
  }

  listResearchJobs(workspaceId: string): ResearchJob[] {
    return Array.from(this.researchJobs.values())
      .filter(j => j.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  saveResearchJob(job: ResearchJob): ResearchJob {
    this.researchJobs.set(job.id, job);
    this.scheduleSave();
    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.saveResearchJob(job), 'saveResearchJob');
      this.persistEntity('research_jobs', job.id, job.workspaceId, job);
    }
    return job;
  }

  updateJobStatus(jobId: string, status: JobStatus, message?: string, progressPercent?: number): void {
    const job = this.researchJobs.get(jobId);
    if (job) {
      job.status = status;
      if (message !== undefined) job.currentStepMessage = message;
      if (progressPercent !== undefined) job.progressPercent = progressPercent;
      this.researchJobs.set(jobId, job);
      this.scheduleSave();
      if (neonAdapter.isAvailable()) {
        this.trackNeonWrite(neonAdapter.saveResearchJob(job), 'saveResearchJob');
        this.persistEntity('research_jobs', job.id, job.workspaceId, job);
      }
    }
  }

  deleteResearchJob(id: string, workspaceId: string): boolean {
    const job = this.researchJobs.get(id);
    if (!job || job.workspaceId !== workspaceId) return false;
    this.researchJobs.delete(id);
    // Cleanup cascade (tenant-scoped tombstones)
    const ownerWs = job.workspaceId || workspaceId;
    for (const [sId, s] of this.sources.entries()) {
      if (s.jobId === id) {
        this.sources.delete(sId);
        this.removeEntity('sources', sId, ownerWs);
      }
    }
    for (const [eId, e] of this.evidence.entries()) {
      if (e.researchJobId === id) {
        this.evidence.delete(eId);
        this.removeEntity('evidence', eId, ownerWs);
      }
    }
    for (const [cId, c] of this.conflicts.entries()) {
      if (c.researchJobId === id) {
        this.conflicts.delete(cId);
        this.removeEntity('conflicts', cId, ownerWs);
      }
    }
    if (job.intelligenceId) {
      this.intelligence.delete(job.intelligenceId);
      this.removeEntity('intelligence', job.intelligenceId, ownerWs);
    }
    if (job.briefId) {
      this.campaignBriefs.delete(job.briefId);
      this.removeEntity('campaign_briefs', job.briefId, ownerWs);
    }
    for (const [aId, a] of this.campaignAssets.entries()) {
      if (a.researchJobId === id) {
        this.campaignAssets.delete(aId);
        this.removeEntity('campaign_assets', aId, ownerWs);
      }
    }
    for (const [tId, t] of this.tasks.entries()) {
      if (t.researchJobId === id) {
        this.tasks.delete(tId);
        this.removeEntity('tasks', tId, ownerWs);
      }
    }
    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.deleteResearchJobCascade(id, ownerWs), 'deleteResearchJobCascade');
    }
    this.scheduleSave();
    return true;
  }

  // Sources
  saveSource(source: ResearchSource): ResearchSource {
    this.sources.set(source.id, source);
    this.scheduleSave();
    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.saveSource(source), 'saveSource');
      this.persistEntity('sources', source.id, source.workspaceId || null, source);
    }
    return source;
  }

  listSources(jobId: string): ResearchSource[] {
    return Array.from(this.sources.values()).filter(s => s.jobId === jobId);
  }

  getSource(id: string): ResearchSource | undefined {
    return this.sources.get(id);
  }

  // Evidence
  saveEvidence(evidence: Evidence): Evidence {
    this.evidence.set(evidence.id, evidence);
    this.scheduleSave();
    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.saveEvidence(evidence), 'saveEvidence');
      this.persistEntity('evidence', evidence.id, evidence.workspaceId || null, evidence);
    }
    return evidence;
  }

  getEvidence(id: string): Evidence | undefined {
    return this.evidence.get(id);
  }

  listEvidence(jobId: string): Evidence[] {
    return Array.from(this.evidence.values()).filter(e => e.researchJobId === jobId);
  }

  listAllEvidenceForWorkspace(workspaceId: string): Evidence[] {
    return Array.from(this.evidence.values()).filter(e => e.workspaceId === workspaceId);
  }

  // Conflicts
  saveConflict(conflict: ConflictItem): ConflictItem {
    this.conflicts.set(conflict.id, conflict);
    this.scheduleSave();
    this.persistEntity('conflicts', conflict.id, conflict.workspaceId || null, conflict);
    return conflict;
  }

  listConflicts(jobId: string): ConflictItem[] {
    return Array.from(this.conflicts.values()).filter(c => c.researchJobId === jobId);
  }

  listConflictsForWorkspace(workspaceId: string): ConflictItem[] {
    return Array.from(this.conflicts.values()).filter(c => c.workspaceId === workspaceId);
  }

  updateConflict(conflict: ConflictItem): ConflictItem {
    this.conflicts.set(conflict.id, conflict);
    this.scheduleSave();
    this.persistEntity('conflicts', conflict.id, conflict.workspaceId || null, conflict);
    return conflict;
  }

  // Intelligence
  saveIntelligence(report: IntelligenceReport): IntelligenceReport {
    this.intelligence.set(report.id, report);
    this.scheduleSave();
    this.persistEntity('intelligence', report.id, report.workspaceId || null, report);
    return report;
  }

  getIntelligence(id: string): IntelligenceReport | undefined {
    return this.intelligence.get(id);
  }

  getIntelligenceByJobId(jobId: string): IntelligenceReport | undefined {
    return Array.from(this.intelligence.values()).find(i => i.researchJobId === jobId);
  }

  // Campaign Briefs
  saveCampaignBrief(brief: CampaignBrief): CampaignBrief {
    this.campaignBriefs.set(brief.id, brief);
    this.scheduleSave();
    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.saveCampaignBrief(brief), 'saveCampaignBrief');
      this.persistEntity('campaign_briefs', brief.id, brief.workspaceId || null, brief);
    }
    return brief;
  }

  getCampaignBrief(id: string, workspaceId?: string): CampaignBrief | undefined {
    const brief = this.campaignBriefs.get(id);
    if (!brief) return undefined;
    if (workspaceId && brief.workspaceId !== workspaceId) return undefined;
    return brief;
  }

  getCampaignBriefByJobId(jobId: string, workspaceId?: string): CampaignBrief | undefined {
    const brief = Array.from(this.campaignBriefs.values()).find(b => b.researchJobId === jobId);
    if (!brief) return undefined;
    if (workspaceId && brief.workspaceId !== workspaceId) return undefined;
    return brief;
  }

  listCampaignBriefs(workspaceId?: string): CampaignBrief[] {
    return Array.from(this.campaignBriefs.values())
      .filter(b => {
        if (!workspaceId) return true;
        return b.workspaceId === workspaceId;
      })
      .sort((a, b) => new Date(b.generatedAt).getTime() - new Date(a.generatedAt).getTime());
  }

  updateCampaignBrief(brief: CampaignBrief): CampaignBrief {
    this.campaignBriefs.set(brief.id, brief);
    this.saveToDiskSync();
    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.saveCampaignBrief(brief), 'saveCampaignBrief');
      this.persistEntity('campaign_briefs', brief.id, brief.workspaceId || null, brief);
    }
    return brief;
  }

  deleteCampaignBrief(id: string, workspaceId?: string): boolean {
    const existing = this.campaignBriefs.get(id);
    if (!existing || (workspaceId && existing.workspaceId !== workspaceId)) return false;
    const res = this.campaignBriefs.delete(id);
    if (res) {
      this.saveToDiskSync();
      if (neonAdapter.isAvailable()) {
        this.trackNeonWrite(neonAdapter.deleteCampaignBrief(id, existing.workspaceId), 'deleteCampaignBrief');
      }
    }
    return res;
  }

  // Assets
  saveCampaignAsset(asset: CampaignAsset): CampaignAsset {
    this.campaignAssets.set(asset.id, asset);
    this.scheduleSave();
    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.saveCampaignAsset(asset), 'saveCampaignAsset');
      this.persistEntity('campaign_assets', asset.id, asset.workspaceId || null, asset);
    }
    return asset;
  }

  listCampaignAssets(jobId: string): CampaignAsset[] {
    return Array.from(this.campaignAssets.values()).filter(a => a.researchJobId === jobId);
  }

  getCampaignAsset(id: string): CampaignAsset | undefined {
    return this.campaignAssets.get(id);
  }

  // Tasks
  saveTask(task: ExecutionTask): ExecutionTask {
    this.tasks.set(task.id, task);
    this.scheduleSave();
    if (neonAdapter.isAvailable() && !this.isEphemeralDemoWorkspaceId(task.workspaceId)) {
      this.trackNeonWrite(neonAdapter.saveExecutionTask(task), 'saveExecutionTask');
      this.persistEntity('tasks', task.id, task.workspaceId || null, task);
    }
    return task;
  }

  listTasks(workspaceId: string, jobId?: string): ExecutionTask[] {
    return Array.from(this.tasks.values())
      .filter(t => {
        if (jobId) return t.researchJobId === jobId && t.workspaceId === workspaceId;
        return t.workspaceId === workspaceId;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  updateTask(task: ExecutionTask): ExecutionTask {
    this.tasks.set(task.id, task);
    this.scheduleSave();
    if (neonAdapter.isAvailable() && !this.isEphemeralDemoWorkspaceId(task.workspaceId)) {
      this.trackNeonWrite(neonAdapter.saveExecutionTask(task), 'saveExecutionTask');
      this.persistEntity('tasks', task.id, task.workspaceId || null, task);
    }
    return task;
  }

  getTask(id: string, workspaceId?: string): ExecutionTask | undefined {
    const task = this.tasks.get(id);
    if (!task) return undefined;
    if (workspaceId && task.workspaceId !== workspaceId) return undefined;
    return task;
  }

  deleteTask(id: string, workspaceId?: string): boolean {
    const existing = this.tasks.get(id);
    if (!existing || (workspaceId && existing.workspaceId !== workspaceId)) return false;
    const res = this.tasks.delete(id);
    if (res) {
      this.scheduleSave();
      if (neonAdapter.isAvailable()) {
        this.trackNeonWrite(neonAdapter.deleteExecutionTask(id, existing.workspaceId), 'deleteExecutionTask');
      }
    }
    return res;
  }

  // Audit Log
  recordAudit(event: Omit<AuditEvent, 'id' | 'timestamp'>): AuditEvent {
    const record: AuditEvent = {
      ...event,
      id: `evt_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      timestamp: new Date().toISOString(),
    };
    this.auditEvents.unshift(record);
    if (this.auditEvents.length > 500) {
      this.auditEvents = this.auditEvents.slice(0, 500);
    }
    logger.audit(record.eventType, record.summary, record.details);
    this.scheduleSave();
    this.persistEntity('audit_events', record.id, record.workspaceId || null, record);
    return record;
  }

  logAuditEvent(event: any): AuditEvent {
    return this.recordAudit({
      workspaceId: event.workspaceId,
      eventType: event.eventType || (event.action ? `war_room_${String(event.action).toLowerCase()}` : 'war_room_action'),
      summary: event.summary || event.details?.message || `War Room action: ${event.action || 'updated'}`,
      details: event.details || {},
    });
  }

  recordAuditEvent(event: any): AuditEvent {
    return this.logAuditEvent(event);
  }

  listAuditEvents(workspaceId: string, limit = 50): AuditEvent[] {
    return this.auditEvents.filter(e => e.workspaceId === workspaceId).slice(0, limit);
  }

  // Evaluations
  saveEvaluationRun(run: EvaluationRun): EvaluationRun {
    this.evaluationRuns.set(run.id, run);
    this.scheduleSave();
    this.persistEntity('evaluation_runs', run.id, null, run);
    return run;
  }

  listEvaluationRuns(): EvaluationRun[] {
    return Array.from(this.evaluationRuns.values()).sort(
      (a, b) => new Date(b.runAt).getTime() - new Date(a.runAt).getTime()
    );
  }

  // Workspace Members
  listMembers(workspaceId: string): WorkspaceMember[] {
    return Array.from(this.members.values()).filter(m => m.workspaceId === workspaceId);
  }

  getMember(id: string): WorkspaceMember | undefined {
    return this.members.get(id);
  }

  addMember(member: WorkspaceMember): WorkspaceMember {
    this.members.set(member.id, member);
    this.scheduleSave();

    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.saveMember(member), 'saveMember');
      this.persistEntity('members', member.id, member.workspaceId, member);
    }

    return member;
  }

  // Research Share Links
  createShareLink(link: ResearchShareLink): ResearchShareLink {
    this.shareLinks.set(link.id, link);
    this.scheduleSave();
    this.persistEntity('share_links', link.id, link.workspaceId || null, link);
    return link;
  }

  getShareLink(id: string): ResearchShareLink | undefined {
    return this.shareLinks.get(id);
  }

  getShareLinkByToken(token: string): ResearchShareLink | undefined {
    return Array.from(this.shareLinks.values()).find(l => l.token === token && l.isActive);
  }

  listShareLinks(jobId: string): ResearchShareLink[] {
    return Array.from(this.shareLinks.values())
      .filter(l => l.researchJobId === jobId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  revokeShareLink(id: string): boolean {
    const link = this.shareLinks.get(id);
    if (!link) return false;
    link.isActive = false;
    this.shareLinks.set(id, link);
    this.scheduleSave();
    this.persistEntity('share_links', link.id, link.workspaceId || null, link);
    return true;
  }

  incrementShareLinkViews(id: string): void {
    const link = this.shareLinks.get(id);
    if (link) {
      link.viewsCount = (link.viewsCount || 0) + 1;
      link.lastViewedAt = new Date().toISOString();
      this.shareLinks.set(id, link);
      this.scheduleSave();
      this.persistEntity('share_links', link.id, link.workspaceId || null, link);
    }
  }

  // Research Review Assignments
  createReviewAssignment(assignment: ResearchReviewAssignment): ResearchReviewAssignment {
    this.reviewAssignments.set(assignment.id, assignment);
    this.scheduleSave();
    this.persistEntity('review_assignments', assignment.id, assignment.workspaceId || null, assignment);
    return assignment;
  }

  getReviewAssignment(id: string): ResearchReviewAssignment | undefined {
    return this.reviewAssignments.get(id);
  }

  listReviewAssignments(jobId?: string, workspaceId?: string): ResearchReviewAssignment[] {
    return Array.from(this.reviewAssignments.values())
      .filter(r => (!jobId || r.researchJobId === jobId) && (!workspaceId || r.workspaceId === workspaceId))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  updateReviewAssignment(id: string, updates: Partial<ResearchReviewAssignment>): ResearchReviewAssignment | undefined {
    const existing = this.reviewAssignments.get(id);
    if (!existing) return undefined;
    const updated: ResearchReviewAssignment = {
      ...existing,
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.reviewAssignments.set(id, updated);
    this.scheduleSave();
    this.persistEntity('review_assignments', updated.id, updated.workspaceId || null, updated);
    return updated;
  }

  deleteReviewAssignment(id: string, workspaceId?: string): boolean {
    const existing = this.reviewAssignments.get(id);
    if (!existing || (workspaceId && existing.workspaceId !== workspaceId)) return false;
    const res = this.reviewAssignments.delete(id);
    if (res) {
      this.scheduleSave();
      this.removeEntity('review_assignments', id, existing.workspaceId);
    }
    return res;
  }

  // Baseline
  getBaselineMetric(workspaceId: string): BaselineMetric {
    const existing = Array.from(this.baselineMetrics.values()).find(b => b.workspaceId === workspaceId);
    if (existing) return existing;
    const metric = { ...DEFAULT_BASELINE, id: `bm_${Date.now()}`, workspaceId };
    this.baselineMetrics.set(metric.id, metric);
    this.scheduleSave();
    this.persistEntity('baseline_metrics', metric.id, workspaceId, metric);
    return metric;
  }

  updateBaselineMetric(metric: BaselineMetric): BaselineMetric {
    this.baselineMetrics.set(metric.id, metric);
    this.scheduleSave();
    this.persistEntity('baseline_metrics', metric.id, metric.workspaceId || null, metric);
    return metric;
  }

  // AI Orchestration Runs
  recordAIRun(run: AIRun): AIRun {
    this.aiRuns.unshift(run);
    if (this.aiRuns.length > 500) {
      this.aiRuns = this.aiRuns.slice(0, 500);
    }
    this.scheduleSave();
    this.persistEntity('ai_runs', run.id, run.workspaceId || null, run);
    return run;
  }

  listAIRuns(workspaceId?: string, limit = 50): AIRun[] {
    if (!workspaceId) return this.aiRuns.slice(0, limit);
    return this.aiRuns.filter(r => r.workspaceId === workspaceId).slice(0, limit);
  }

  // ----------------------------------------------------
  // Role & Membership Management
  // ----------------------------------------------------
  getWorkspaceRole(userId: string, workspaceId: string): string | null {
    const ws = this.workspaces.get(workspaceId);
    if (!ws) return null;
    if (ws.ownerId === userId) return 'OWNER';

    const user = this.getUser(userId);
    const members = this.listMembers(workspaceId);
    const member = members.find(m => m.id === userId || (user && m.email.toLowerCase() === user.email.toLowerCase()));
    return member ? member.role : null;
  }

  updateMemberRole(memberId: string, workspaceId: string, newRole: any, actorName: string): WorkspaceMember | undefined {
    const member = this.members.get(memberId);
    if (!member || member.workspaceId !== workspaceId) return undefined;
    const oldRole = member.role;
    member.role = newRole;
    this.members.set(memberId, member);

    this.recordAudit({
      workspaceId,
      eventType: 'workspace_created',
      summary: `Changed role for "${member.name}" from ${oldRole} to ${newRole} (by ${actorName})`,
      details: { memberId, oldRole, newRole, actor: actorName },
    });

    this.createNotification({
      workspaceId,
      title: 'Workspace Role Updated',
      message: `Your role has been updated to ${newRole}.`,
      type: 'MEMBER_ROLE_CHANGED',
      isRead: false,
    });

    this.scheduleSave();
    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.saveMember(member), 'saveMember');
      this.persistEntity('members', member.id, member.workspaceId, member);
    }
    return member;
  }

  deleteMember(memberId: string, workspaceId: string): boolean {
    const member = this.members.get(memberId);
    if (!member || member.workspaceId !== workspaceId) return false;
    this.members.delete(memberId);
    this.scheduleSave();
    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.deleteWorkspaceMember(memberId, workspaceId), 'deleteWorkspaceMember');
    }
    return true;
  }

  // ----------------------------------------------------
  // Saved Research Templates
  // ----------------------------------------------------
  listTemplates(workspaceId: string): SavedResearchTemplate[] {
    return Array.from(this.templates.values())
      .filter(t => t.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  getTemplate(id: string, workspaceId: string): SavedResearchTemplate | undefined {
    const t = this.templates.get(id);
    if (!t || t.workspaceId !== workspaceId) return undefined;
    return t;
  }

  saveTemplate(template: SavedResearchTemplate): SavedResearchTemplate {
    this.templates.set(template.id, template);
    this.scheduleSave();
    this.persistEntity('templates', template.id, template.workspaceId, template);
    return template;
  }

  deleteTemplate(id: string, workspaceId: string): boolean {
    const t = this.templates.get(id);
    if (!t || t.workspaceId !== workspaceId) return false;
    const res = this.templates.delete(id);
    if (res) {
      this.scheduleSave();
      this.removeEntity('templates', id, workspaceId);
    }
    return res;
  }

  // ----------------------------------------------------
  // Research Schedules (Recurring Competitor Radar)
  // ----------------------------------------------------
  listSchedules(workspaceId: string): ResearchSchedule[] {
    return Array.from(this.schedules.values())
      .filter(s => s.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  getSchedule(id: string, workspaceId: string): ResearchSchedule | undefined {
    const s = this.schedules.get(id);
    if (!s || s.workspaceId !== workspaceId) return undefined;
    return s;
  }

  saveSchedule(schedule: ResearchSchedule): ResearchSchedule {
    this.schedules.set(schedule.id, schedule);
    this.scheduleSave();
    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.saveSchedule(schedule), 'saveSchedule');
      this.persistEntity('schedules', schedule.id, schedule.workspaceId, schedule);
    }
    return schedule;
  }

  deleteSchedule(id: string, workspaceId: string): boolean {
    const s = this.schedules.get(id);
    if (!s || s.workspaceId !== workspaceId) return false;
    const res = this.schedules.delete(id);
    if (res) {
      this.scheduleSave();
      if (neonAdapter.isAvailable()) {
        this.trackNeonWrite(neonAdapter.deleteSchedule(id, workspaceId), 'deleteSchedule');
      }
    }
    return res;
  }

  // ----------------------------------------------------
  // Notifications Center
  // ----------------------------------------------------
  listNotifications(workspaceId: string, userId?: string): NotificationItem[] {
    return Array.from(this.notifications.values())
      .filter(n => n.workspaceId === workspaceId && (!n.userId || !userId || n.userId === userId))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  createNotification(notif: Omit<NotificationItem, 'id' | 'createdAt'>): NotificationItem {
    const item: NotificationItem = {
      ...notif,
      id: `notif_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      createdAt: new Date().toISOString(),
    };
    this.notifications.set(item.id, item);
    this.scheduleSave();
    this.persistEntity('notifications', item.id, item.workspaceId, item);
    return item;
  }

  markNotificationRead(id: string, workspaceId: string): boolean {
    const notif = this.notifications.get(id);
    if (!notif || notif.workspaceId !== workspaceId) return false;
    notif.isRead = true;
    this.notifications.set(id, notif);
    this.scheduleSave();
    this.persistEntity('notifications', notif.id, notif.workspaceId, notif);
    return true;
  }

  markAllNotificationsRead(workspaceId: string, userId?: string): void {
    for (const [id, notif] of this.notifications.entries()) {
      if (notif.workspaceId === workspaceId && (!notif.userId || !userId || notif.userId === userId)) {
        notif.isRead = true;
        this.notifications.set(id, notif);
        this.persistEntity('notifications', notif.id, notif.workspaceId, notif);
      }
    }
    this.scheduleSave();
  }

  // ----------------------------------------------------
  // Competitive Change Radar
  // ----------------------------------------------------
  listChangeRadar(workspaceId: string): CompetitiveChangeItem[] {
    return Array.from(this.changeItems.values())
      .filter(c => c.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.detectedAt).getTime() - new Date(a.detectedAt).getTime());
  }

  saveChangeItem(item: CompetitiveChangeItem): CompetitiveChangeItem {
    this.changeItems.set(item.id, item);
    this.scheduleSave();
    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.saveChangeItem(item), 'saveChangeItem');
      this.persistEntity('change_items', item.id, item.workspaceId, item);
    }
    return item;
  }

  // ----------------------------------------------------
  // Source Health Tracker
  // ----------------------------------------------------
  listSourceHealth(workspaceId: string): SourceHealthRecord[] {
    const sources = Array.from(this.sources.values()).filter(s => s.workspaceId === workspaceId);
    const domainMap = new Map<string, SourceHealthRecord>();

    for (const s of sources) {
      let domain = s.url;
      try {
        domain = new URL(s.url).hostname;
      } catch {
        // Fallback domain
      }

      const existing = domainMap.get(domain) || {
        sourceUrl: s.url,
        domain,
        status: 'HEALTHY' as const,
        successRatePercent: 100,
        avgLatencyMs: 450,
        consecutiveFailures: 0,
        totalFetches: 0,
      };

      existing.totalFetches += 1;
      if (s.status === 'completed') {
        existing.lastSuccessfulFetch = s.retrievedAt;
        existing.consecutiveFailures = 0;
      } else if (s.status === 'failed') {
        existing.lastFailedFetch = s.retrievedAt;
        existing.consecutiveFailures += 1;
        existing.failureReason = s.failureReason || s.errorMessage;
      }

      if (existing.consecutiveFailures >= 3) {
        existing.status = 'UNAVAILABLE';
      } else if (existing.consecutiveFailures > 0) {
        existing.status = 'DEGRADED';
      } else {
        existing.status = 'HEALTHY';
      }

      domainMap.set(domain, existing);
    }

    return Array.from(domainMap.values());
  }

  // ----------------------------------------------------
  // Central Review Queue & Approval Memory
  // ----------------------------------------------------
  getReviewQueue(workspaceId: string) {
    const jobs = this.listResearchJobs(workspaceId);
    const unapprovedBriefs = Array.from(this.campaignBriefs.values()).filter(
      b => b.workspaceId === workspaceId && b.status !== 'APPROVED'
    );
    const unverifiedConflicts = Array.from(this.conflicts.values()).filter(
      c => c.workspaceId === workspaceId && c.status === 'UNRESOLVED'
    );
    const lowConfidenceEvidence = Array.from(this.evidence.values()).filter(
      e => e.workspaceId === workspaceId && e.confidence === 'LOW' && e.reviewStatus !== 'APPROVED'
    );
    const reviewAssignments = this.listReviewAssignments(undefined, workspaceId).filter(
      r => r.status === 'PENDING' || r.status === 'IN_REVIEW'
    );

    return {
      unapprovedBriefs,
      unverifiedConflicts,
      lowConfidenceEvidence,
      reviewAssignments,
      totalPendingReviews:
        unapprovedBriefs.length +
        unverifiedConflicts.length +
        lowConfidenceEvidence.length +
        reviewAssignments.length,
    };
  }

  recordApprovalDecision(decision: ApprovalDecisionRecord): ApprovalDecisionRecord {
    this.approvalDecisions.set(decision.id, decision);
    this.scheduleSave();
    this.persistEntity('approval_decisions', decision.id, decision.workspaceId, decision);
    return decision;
  }

  listApprovalDecisions(workspaceId: string): ApprovalDecisionRecord[] {
    return Array.from(this.approvalDecisions.values())
      .filter(d => d.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.reviewedAt).getTime() - new Date(a.reviewedAt).getTime());
  }

  // ----------------------------------------------------
  // Research Job Lifecycle & Duplication / Comparison
  // ----------------------------------------------------
  duplicateResearchJob(id: string, workspaceId: string, createdBy?: string): ResearchJob | undefined {
    const original = this.getResearchJob(id, workspaceId);
    if (!original) return undefined;

    const newJobId = `job_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const cloned: ResearchJob = {
      id: newJobId,
      workspaceId,
      businessName: `${original.businessName} (Copy)`,
      businessDescription: original.businessDescription,
      campaignObjective: original.campaignObjective,
      targetAudience: original.targetAudience,
      competitorUrls: [...original.competitorUrls],
      additionalUrls: [...(original.additionalUrls || [])],
      status: 'draft',
      progressPercent: 0,
      sourcesCount: original.competitorUrls.length + (original.additionalUrls?.length || 0),
      evidenceCount: 0,
      conflictsCount: 0,
      createdAt: new Date().toISOString(),
      parentJobId: original.id,
      createdBy,
    };

    this.saveResearchJob(cloned);
    this.recordAudit({
      workspaceId,
      researchJobId: newJobId,
      eventType: 'research_created',
      summary: `Duplicated research job "${original.businessName}" -> "${cloned.businessName}"`,
    });

    return cloned;
  }

  archiveResearchJob(id: string, workspaceId: string, isArchived = true): ResearchJob | undefined {
    const job = this.getResearchJob(id, workspaceId);
    if (!job) return undefined;
    job.isArchived = isArchived;
    job.status = isArchived ? 'archived' : 'draft';
    this.saveResearchJob(job);
    return job;
  }

  calculateResearchHealth(jobId: string, workspaceId: string): ResearchHealthSummary {
    const job = this.getResearchJob(jobId, workspaceId);
    const sources = this.listSources(jobId);
    const evidence = this.listEvidence(jobId);
    const conflicts = this.listConflicts(jobId);

    const factors: ResearchHealthSummary['factors'] = [];
    let score = 100;

    if (!job) {
      return {
        score: 0,
        status: 'CRITICAL',
        factors: [{ label: 'Job Missing', impact: 'NEGATIVE', description: 'Job not found in workspace', weight: -100 }],
        calculatedAt: new Date().toISOString(),
      };
    }

    // Factor 1: Source Coverage
    const completedSources = sources.filter(s => s.status === 'completed').length;
    const totalSources = sources.length || 1;
    const sourceSuccessRate = Math.round((completedSources / totalSources) * 100);

    if (sourceSuccessRate >= 80) {
      factors.push({
        label: 'Source Ingestion Coverage',
        impact: 'POSITIVE',
        description: `${completedSources}/${totalSources} sources retrieved and parsed successfully.`,
        weight: 0,
      });
    } else if (sourceSuccessRate >= 50) {
      score -= 15;
      factors.push({
        label: 'Partial Source Failures',
        impact: 'NEUTRAL',
        description: `Some sources failed to fetch (${completedSources}/${totalSources} succeeded).`,
        weight: -15,
      });
    } else {
      score -= 30;
      factors.push({
        label: 'High Source Drop Rate',
        impact: 'NEGATIVE',
        description: `Most sources could not be reached or parsed (${completedSources}/${totalSources}).`,
        weight: -30,
      });
    }

    // Factor 2: Evidence Count & Diversity
    const categories = new Set(evidence.map(e => e.category));
    if (evidence.length >= 8 && categories.size >= 4) {
      factors.push({
        label: 'Rich Evidence Spectrum',
        impact: 'POSITIVE',
        description: `${evidence.length} evidence claims across ${categories.size} market categories.`,
        weight: 0,
      });
    } else if (evidence.length >= 3) {
      score -= 10;
      factors.push({
        label: 'Moderate Evidence Depth',
        impact: 'NEUTRAL',
        description: `${evidence.length} claims gathered. Expanding URLs will improve coverage.`,
        weight: -10,
      });
    } else {
      score -= 25;
      factors.push({
        label: 'Sparse Evidence',
        impact: 'NEGATIVE',
        description: `Only ${evidence.length} evidence claims extracted. Findings may have blind spots.`,
        weight: -25,
      });
    }

    // Factor 3: Conflict Status
    const unresolvedConflicts = conflicts.filter(c => c.status === 'UNRESOLVED');
    if (unresolvedConflicts.length > 0) {
      const penalty = Math.min(25, unresolvedConflicts.length * 8);
      score -= penalty;
      factors.push({
        label: 'Unresolved Market Conflicts',
        impact: 'NEGATIVE',
        description: `${unresolvedConflicts.length} conflicting claims detected (e.g., pricing, feature discrepancies).`,
        weight: -penalty,
      });
    } else if (conflicts.length > 0) {
      factors.push({
        label: 'Conflicts Reconciled',
        impact: 'POSITIVE',
        description: `All ${conflicts.length} market conflicts verified or resolved by team.`,
        weight: 0,
      });
    }

    score = Math.max(10, Math.min(100, score));
    let status: ResearchHealthSummary['status'] = 'OPTIMAL';
    if (score < 50) status = 'CRITICAL';
    else if (score < 75) status = 'ATTENTION_NEEDED';
    else if (score < 90) status = 'GOOD';

    return {
      score,
      status,
      factors,
      calculatedAt: new Date().toISOString(),
    };
  }

  compareResearchRuns(jobIdA: string, jobIdB: string, workspaceId: string) {
    const jobA = this.getResearchJob(jobIdA, workspaceId);
    const jobB = this.getResearchJob(jobIdB, workspaceId);
    if (!jobA || !jobB) {
      throw new Error('One or both research jobs not found in this workspace.');
    }

    const evidenceA = this.listEvidence(jobIdA);
    const evidenceB = this.listEvidence(jobIdB);
    const intelligenceA = this.getIntelligenceByJobId(jobIdA);
    const intelligenceB = this.getIntelligenceByJobId(jobIdB);

    const claimsA = new Set(evidenceA.map(e => e.claim.toLowerCase().trim()));
    const claimsB = new Set(evidenceB.map(e => e.claim.toLowerCase().trim()));

    const newEvidenceInB = evidenceB.filter(e => !claimsA.has(e.claim.toLowerCase().trim()));
    const removedEvidenceFromA = evidenceA.filter(e => !claimsB.has(e.claim.toLowerCase().trim()));

    return {
      jobA: { id: jobA.id, businessName: jobA.businessName, createdAt: jobA.createdAt, evidenceCount: evidenceA.length },
      jobB: { id: jobB.id, businessName: jobB.businessName, createdAt: jobB.createdAt, evidenceCount: evidenceB.length },
      newEvidenceCount: newEvidenceInB.length,
      removedEvidenceCount: removedEvidenceFromA.length,
      newEvidence: newEvidenceInB,
      removedEvidence: removedEvidenceFromA,
      intelligenceDiff: {
        landscapeA: intelligenceA?.competitiveLandscape || '',
        landscapeB: intelligenceB?.competitiveLandscape || '',
        newOpportunitiesInB: (intelligenceB?.marketOpportunities || []).filter(
          op => !(intelligenceA?.marketOpportunities || []).some(o => o.title === op.title)
        ),
      },
    };
  }

  // ----------------------------------------------------
  // Usage Metrics & Metering
  // ----------------------------------------------------
  getWorkspaceUsage(workspaceId: string): UsageMetrics {
    const jobs = this.listResearchJobs(workspaceId);
    const sources = Array.from(this.sources.values()).filter(s => s.workspaceId === workspaceId);
    const evidence = this.listAllEvidenceForWorkspace(workspaceId);
    const briefs = Array.from(this.campaignBriefs.values()).filter(b => b.workspaceId === workspaceId);
    const aiRuns = this.listAIRuns(workspaceId, 1000);
    const members = this.listMembers(workspaceId);

    return {
      workspaceId,
      planTier: 'PRO',
      jobsUsed: jobs.length,
      jobsLimit: 50,
      sourcesUsed: sources.length,
      sourcesLimit: 300,
      aiRunsUsed: aiRuns.length,
      aiRunsLimit: 1000,
      evidenceCreated: evidence.length,
      campaignsGenerated: briefs.length,
      activeMembersCount: members.length,
      membersLimit: 10,
    };
  }

  // ----------------------------------------------------
  // Market War Room — Strategic Intelligence Operations
  // ----------------------------------------------------

  public seedWarRoomDataIfEmpty(): void {
    if (this.marketModels.has(`mm_${DEMO_WORKSPACE_ID}`) && this.warRoomCompetitors.size > 0) {
      return;
    }

    for (const wsId of [DEMO_WORKSPACE_ID, 'ws_default_prod']) {
      this.seedWarRoomForWorkspace(wsId);
    }
  }

  public seedWarRoomForWorkspace(wsId: string): void {
    if (this.marketModels.has(`mm_${wsId}`)) {
      return;
    }

    const now = new Date().toISOString();
    const twoDaysAgo = new Date(Date.now() - 86400000 * 2).toISOString();
    const fiveDaysAgo = new Date(Date.now() - 86400000 * 5).toISOString();
    const nineDaysAgo = new Date(Date.now() - 86400000 * 9).toISOString();

    {
      const modelId = `mm_${wsId}`;
      const demoModel: MarketModel = {
        id: modelId,
        workspaceId: wsId,
        marketCategory: 'B2C Career Tech & AI Resume Optimization',
        targetCustomers: 'University seniors, early-career software engineers, and mid-career pivoters targeting top tech roles',
        strategicGoal: 'Transition from superficial AI text generation into verifiable ATS parse diagnostics and guaranteed interview conversion',
        knownCompetitors: ['Jobscan', 'Teal', 'Kickresume', 'Rezi'],
        keyDifferentiators: ['Verifiable ATS parse proofs', 'Grounded engineering bullet formulator', 'Deterministic keyword audit', 'Transparent match diagnostics'],
        status: 'ACTIVE',
        createdAt: new Date('2026-08-20T10:10:00Z').toISOString(),
        updatedAt: now,
      };
      this.marketModels.set(modelId, demoModel);

      // Competitors
      const compJobscan: WarRoomCompetitor = {
        id: `comp_jobscan_${wsId}`,
        workspaceId: wsId,
        name: 'Jobscan',
        website: 'https://www.jobscan.co',
        tier: 'TIER_1',
        category: 'DIRECT',
        status: 'CONFIRMED',
        sourceConfidence: 96,
        evidenceIds: ['ev_job_demo_resume_ai_1'],
        strengths: ['High brand recall in ATS optimization', 'Extensive recruiter keyword corpus', 'Direct ATS partnership credibility'],
        weaknesses: ['Cluttered, dated UI experience', 'Rigid keyword-matching without semantic context', 'Aggressive $89.85 quarterly upfront billing lock-in'],
        pricingModel: '$49.95/month or $89.85/quarter upfront',
        positioningSummary: 'Optimize your resume for applicant tracking systems with keyword matching',
        lastCrawledAt: twoDaysAgo,
        createdAt: now,
        updatedAt: now,
      };

      const compTeal: WarRoomCompetitor = {
        id: `comp_teal_${wsId}`,
        workspaceId: wsId,
        name: 'Teal',
        website: 'https://www.tealhq.com',
        tier: 'TIER_1',
        category: 'DIRECT',
        status: 'CONFIRMED',
        sourceConfidence: 94,
        evidenceIds: ['ev_job_demo_resume_ai_2'],
        strengths: ['Modern, polished SaaS workflow', 'Widely adopted Chrome Extension tracker', 'Comprehensive job search dashboard'],
        weaknesses: ['Generic AI text suggestions prone to hallucinations', 'Lacks actual ATS parse proofing', 'Premium features gated at $29/mo'],
        pricingModel: '$9/week or $29/month',
        positioningSummary: 'All-in-one career growth and job application management platform',
        lastCrawledAt: fiveDaysAgo,
        createdAt: now,
        updatedAt: now,
      };

      const compKickresume: WarRoomCompetitor = {
        id: `comp_kickresume_${wsId}`,
        workspaceId: wsId,
        name: 'Kickresume',
        website: 'https://www.kickresume.com',
        tier: 'TIER_2',
        category: 'DIRECT',
        status: 'CONFIRMED',
        sourceConfidence: 90,
        evidenceIds: ['ev_job_demo_resume_ai_1'],
        strengths: ['Visually compelling design templates', 'Multi-format PDF export options', 'Cover letter and bio generators'],
        weaknesses: ['Complex graphic templates break Workday/Greenhouse parsers', 'Paywalled downloads cause customer backlash', 'Slow mobile experience'],
        pricingModel: '$19/month (annual) or $29/month',
        positioningSummary: 'Create a beautiful, standout resume in minutes',
        lastCrawledAt: nineDaysAgo,
        createdAt: now,
        updatedAt: now,
      };

      const compRezi: WarRoomCompetitor = {
        id: `comp_rezi_${wsId}`,
        workspaceId: wsId,
        name: 'Rezi',
        website: 'https://www.rezi.ai',
        tier: 'TIER_2',
        category: 'DIRECT',
        status: 'CONFIRMED',
        sourceConfidence: 88,
        evidenceIds: ['ev_job_demo_resume_ai_3'],
        strengths: ['Strict ATS-compliant markdown layout', 'Clear formatting structure', 'Lifetime deal customer loyalty'],
        weaknesses: ['Minimalist design customization', 'Lacks integration with live job postings', 'Infrequent product feature updates'],
        pricingModel: '$29/month or $129 lifetime access',
        positioningSummary: 'The smartest ATS-compliant AI resume builder',
        lastCrawledAt: nineDaysAgo,
        createdAt: now,
        updatedAt: now,
      };

      [compJobscan, compTeal, compKickresume, compRezi].forEach(c => this.warRoomCompetitors.set(c.id, c));

      // Competitor Moves
      const move1: CompetitorMove = {
        id: `move_jobscan_${wsId}_1`,
        workspaceId: wsId,
        competitorId: compJobscan.id,
        competitorName: 'Jobscan',
        moveType: 'PRICING',
        significance: 'HIGH',
        title: 'Jobscan shifted entry tier to mandatory quarterly billing ($89.85 upfront)',
        description: 'Removed month-to-month flexibility for new sign-ups, requiring $89.85 quarterly commitment upfront.',
        whyThisMatters: {
          strategicImplication: 'Forces budget-conscious job seekers to commit 3 months upfront, triggering immediate social backlash and elevated checkout drop-off.',
          competitorIntent: 'Maximize CAC payback upfront given median job search duration is 60–90 days.',
          likelyNextMoves: ['Introduce discounted student annual plan', 'Aggressive abandoned-cart discount retargeting'],
          ourVulnerability: 'Low vulnerability; presents immediate acquisition window for ResearchFlow with transparent monthly or pay-per-search pricing.',
          recommendedResponse: 'Launch GTM acquisition campaign targeting Jobscan switchers with zero-lockin pricing.',
        },
        sourceUrl: 'https://www.kickresume.com/en/help-center/pricing/',
        evidenceSnippet: 'New user onboarding requires minimum $89.85 quarterly subscription.',
        detectedAt: twoDaysAgo,
      };

      const move2: CompetitorMove = {
        id: `move_teal_${wsId}_1`,
        workspaceId: wsId,
        competitorId: compTeal.id,
        competitorName: 'Teal',
        moveType: 'FEATURE',
        significance: 'MEDIUM',
        title: 'Teal launched Chrome Extension v4 with automatic job form filling',
        description: 'Updated browser extension to autofill application forms directly on Greenhouse and Lever postings.',
        whyThisMatters: {
          strategicImplication: 'Captures daily active usage within candidate browser workflows rather than requiring them to visit the standalone web app.',
          competitorIntent: 'Lock in candidate workflow on job boards to preempt competitors before resume drafting.',
          likelyNextMoves: ['Integrate automated follow-up email drafts', 'Direct application API integrations with ATS providers'],
          ourVulnerability: 'Users spending less time in standalone resume builders.',
          recommendedResponse: 'Deliver a lightweight Chrome extension focusing exclusively on real-time ATS parse diagnostics.',
        },
        sourceUrl: 'https://news.ycombinator.com/item?id=38874139',
        evidenceSnippet: 'Teal Chrome extension now autofills application questions across major ATS portals.',
        detectedAt: fiveDaysAgo,
      };

      const move3: CompetitorMove = {
        id: `move_kickresume_${wsId}_1`,
        workspaceId: wsId,
        competitorId: compKickresume.id,
        competitorName: 'Kickresume',
        moveType: 'MESSAGING',
        significance: 'LOW',
        title: 'Kickresume repositioned homepage hero from "AI Resume Builder" to "Your Career Superpower"',
        description: 'Removed specific AI tooling badges in favor of broad career development messaging.',
        whyThisMatters: {
          strategicImplication: 'Attempts to distance brand from commodity AI copycats, but reduces clarity on core technical capabilities.',
          competitorIntent: 'Target broader non-technical career changers with lifestyle-oriented marketing.',
          likelyNextMoves: ['Introduce video interview coaching modules', 'Expand executive coaching marketplace'],
          ourVulnerability: 'Minimal vulnerability for technical candidate segment.',
          recommendedResponse: 'Maintain rigorous, quantitative positioning focused on verifiable engineering impact.',
        },
        sourceUrl: 'https://novoresume.com/career-blog/resume-statistics',
        evidenceSnippet: 'Homepage hero copy updated to broad career superpower tagline.',
        detectedAt: nineDaysAgo,
      };

      [move1, move2, move3].forEach(m => this.competitorMoves.set(m.id, m));

      // Product Gaps
      const gap1: ProductGap = {
        id: `gap_${wsId}_1`,
        workspaceId: wsId,
        featureName: 'Live ATS Parse Diagnostic & Score Simulation',
        category: 'ATS Compatibility',
        classification: 'DIFFERENTIATOR',
        ourStatus: 'HAVE',
        competitorCoverage: [
          { competitorId: compJobscan.id, competitorName: 'Jobscan', hasCapability: true, details: 'Basic keyword match without structural parser analysis' },
          { competitorId: compTeal.id, competitorName: 'Teal', hasCapability: false, details: 'Checklist only, no parser simulation' },
          { competitorId: compKickresume.id, competitorName: 'Kickresume', hasCapability: false, details: 'Graphic layout parser fails Workday extraction' },
        ],
        customerDemandScore: 9,
        competitiveUrgencyScore: 9,
        differentiationScore: 9,
        strategicImpactScore: 9,
        complexityScore: 4,
        riskScore: 3,
        evidenceStrengthScore: 9,
        buildPriorityScore: Math.round((9 * 9 * 9 * 9 * 9) / (4 + 3)),
        recommendationAction: 'BUILD',
        whyNotBuild: 'Requires maintaining continuous parser regression tests against Workday, Greenhouse, and Lever format shifts.',
        doNothingScenario: 'Competitors like Jobscan maintain perceived monopoly on ATS parsing despite outdated technology.',
        evidenceIds: ['ev_job_demo_resume_ai_3'],
        createdAt: now,
      };

      const gap2: ProductGap = {
        id: `gap_${wsId}_2`,
        workspaceId: wsId,
        featureName: 'Chrome Extension 1-Click Job Matcher',
        category: 'Workflow Automation',
        classification: 'COMPETITIVE_PARITY',
        ourStatus: 'PARTIAL',
        competitorCoverage: [
          { competitorId: compTeal.id, competitorName: 'Teal', hasCapability: true, details: 'Full application autofill and job tracker' },
          { competitorId: compJobscan.id, competitorName: 'Jobscan', hasCapability: true, details: 'Job description scraper overlay' },
        ],
        customerDemandScore: 8,
        competitiveUrgencyScore: 8,
        differentiationScore: 5,
        strategicImpactScore: 7,
        complexityScore: 5,
        riskScore: 2,
        evidenceStrengthScore: 8,
        buildPriorityScore: Math.round((8 * 8 * 5 * 7 * 8) / (5 + 2)),
        recommendationAction: 'BUILD',
        whyNotBuild: 'Browser extension maintenance overhead and Chrome Web Store review cycle dependencies.',
        doNothingScenario: 'Candidates complete application flow in Teal without ever visiting our web application.',
        evidenceIds: ['ev_job_demo_resume_ai_2'],
        createdAt: now,
      };

      const gap3: ProductGap = {
        id: `gap_${wsId}_3`,
        workspaceId: wsId,
        featureName: 'Canva-Style Visual Template Designer',
        category: 'Visual Design',
        classification: 'COMMODITIZED',
        ourStatus: 'LACK',
        competitorCoverage: [
          { competitorId: compKickresume.id, competitorName: 'Kickresume', hasCapability: true, details: 'Multi-column graphic templates with custom icons' },
        ],
        customerDemandScore: 4,
        competitiveUrgencyScore: 2,
        differentiationScore: 2,
        strategicImpactScore: 3,
        complexityScore: 8,
        riskScore: 6,
        evidenceStrengthScore: 7,
        buildPriorityScore: Math.round((4 * 2 * 2 * 3 * 7) / (8 + 6)),
        recommendationAction: 'IGNORE',
        whyNotBuild: 'Complex visual columns break standard ATS parsing engines, directly harming user interview conversion rates and diluting our core product promise.',
        doNothingScenario: 'Candidates seeking purely decorative non-technical resumes use Kickresume or Canva; technical candidates continue using our high-parsing markdown format.',
        evidenceIds: ['ev_job_demo_resume_ai_3'],
        createdAt: now,
      };

      const gap4: ProductGap = {
        id: `gap_${wsId}_4`,
        workspaceId: wsId,
        featureName: 'Verified Engineering Metric Formulator',
        category: 'Content Generation',
        classification: 'DIFFERENTIATOR',
        ourStatus: 'HAVE',
        competitorCoverage: [
          { competitorId: compTeal.id, competitorName: 'Teal', hasCapability: false, details: 'Generic ChatGPT prompts producing generic buzzwords' },
          { competitorId: compRezi.id, competitorName: 'Rezi', hasCapability: false, details: 'Template phrases without quantified impact formula' },
        ],
        customerDemandScore: 9,
        competitiveUrgencyScore: 8,
        differentiationScore: 9,
        strategicImpactScore: 8,
        complexityScore: 3,
        riskScore: 2,
        evidenceStrengthScore: 9,
        buildPriorityScore: Math.round((9 * 8 * 9 * 8 * 9) / (3 + 2)),
        recommendationAction: 'BUILD',
        whyNotBuild: 'Users must provide actual project context or repository links; cannot be completely zero-input.',
        doNothingScenario: 'Users generate generic AI buzzwords that 82% of technical recruiters actively reject.',
        evidenceIds: ['ev_job_demo_resume_ai_3'],
        createdAt: now,
      };

      [gap1, gap2, gap3, gap4].forEach(g => this.productGaps.set(g.id, g));

      // Customer Demand Signals
      const sig1: CustomerDemandSignal = {
        id: `sig_${wsId}_1`,
        workspaceId: wsId,
        clusterTitle: 'Backlash against hidden paywalls after lengthy onboarding',
        painPoint: 'Users spend 45-60 minutes inputting career history before being hit with an unexpected $29 paywall at download.',
        customerRole: 'University Graduate / Junior Job Seeker',
        frequencyCount: 42,
        urgency: 'HIGH',
        rawQuotes: [
          { quote: 'Spent an hour making my resume on Kickresume only to find out download is $29.', source: 'Reddit r/jobs', date: '2026-08-25' },
          { quote: 'Jobscan free tier only allows 2 scans before blocking you with a credit card popup.', source: 'Hacker News', date: '2026-08-28' },
        ],
        competitorWeaknessRef: compKickresume.id,
        createdAt: now,
      };

      const sig2: CustomerDemandSignal = {
        id: `sig_${wsId}_2`,
        workspaceId: wsId,
        clusterTitle: 'Anxiety over ATS rejection despite keyword stuffing',
        painPoint: 'Candidates fear their resumes fail automated parsing filters even after stuffing buzzwords.',
        customerRole: 'Early-career Software Engineer',
        frequencyCount: 38,
        urgency: 'HIGH',
        rawQuotes: [
          { quote: 'Jobscan told me to repeat AWS 8 times. The recruiter told me it looked spammy and unnatural.', source: 'Blind', date: '2026-08-26' },
          { quote: 'I need to know if Workday can actually parse my tables and columns.', source: 'Reddit r/cscareerquestions', date: '2026-08-27' },
        ],
        competitorWeaknessRef: compJobscan.id,
        createdAt: now,
      };

      const sig3: CustomerDemandSignal = {
        id: `sig_${wsId}_3`,
        workspaceId: wsId,
        clusterTitle: 'Struggle formulating quantified impact metrics',
        painPoint: 'Junior developers cannot quantify achievements because they worked on bug fixes or maintenance.',
        customerRole: 'Junior Software Engineer',
        frequencyCount: 29,
        urgency: 'MEDIUM',
        rawQuotes: [
          { quote: 'Every AI resume tool asks for metrics like 40% growth. I was an intern fixing Jira tickets, I do not have revenue stats.', source: 'Discord Tech Careers', date: '2026-08-24' },
        ],
        competitorWeaknessRef: compTeal.id,
        createdAt: now,
      };

      [sig1, sig2, sig3].forEach(s => this.demandSignals.set(s.id, s));

      // Opportunities
      const opp1: MarketOpportunity = {
        id: `opp_${wsId}_1`,
        workspaceId: wsId,
        title: 'Zero-Lockin Transparent Pricing Campaign',
        category: 'PRICING_MISALIGNMENT',
        description: 'Exploit Jobscan mandatory $89.85 quarterly upfront pricing shift by launching month-to-month and pay-per-scan options.',
        evidenceIds: ['ev_job_demo_resume_ai_1', 'ev_job_demo_resume_ai_2'],
        expectedImpact: 'High customer acquisition among price-sensitive graduating seniors',
        difficulty: 'LOW',
        confidenceScore: 94,
        createdAt: now,
      };

      const opp2: MarketOpportunity = {
        id: `opp_${wsId}_2`,
        workspaceId: wsId,
        title: 'Verified ATS Parse Diagnostic Engine',
        category: 'WHITESPACE',
        description: 'Provide verifiable side-by-side ATS parser extraction diagnostics across Workday and Greenhouse engines rather than generic keyword scores.',
        evidenceIds: ['ev_job_demo_resume_ai_3'],
        expectedImpact: 'Defensible product moat against generic GPT wrappers',
        difficulty: 'MEDIUM',
        confidenceScore: 91,
        createdAt: now,
      };

      [opp1, opp2].forEach(o => this.marketOpportunities.set(o.id, o));

      // Threats
      const threat1: MarketThreat = {
        id: `threat_${wsId}_1`,
        workspaceId: wsId,
        title: 'Teal browser extension expanding into real-time job application lock-in',
        competitorId: compTeal.id,
        competitorName: 'Teal',
        threatLevel: 'HIGH',
        description: 'Teal is capturing candidate workflow at the moment of job board application, reducing standalone web traffic.',
        leadingIndicators: ['Teal hiring browser extension engineers', 'Integration of direct autofill across Lever and Greenhouse'],
        defensiveCountermeasure: 'Deploy lightweight browser diagnostic tool that checks resume match without leaving LinkedIn/Indeed.',
        createdAt: now,
      };

      const threat2: MarketThreat = {
        id: `threat_${wsId}_2`,
        workspaceId: wsId,
        title: 'Jobscan potential LLM modernization overhaul',
        competitorId: compJobscan.id,
        competitorName: 'Jobscan',
        threatLevel: 'MEDIUM',
        description: 'Jobscan may replace legacy keyword matcher with semantic embedding scoring in upcoming release.',
        leadingIndicators: ['Jobscan posting for AI Research Engineer', 'Beta user testing of contextual match feedback'],
        defensiveCountermeasure: 'Benchmark our parser accuracy publicly and emphasize grounded evidence vs ungrounded LLM completions.',
        createdAt: now,
      };

      [threat1, threat2].forEach(t => this.marketThreats.set(t.id, t));

      // Recommendations
      const rec1: WarRoomRecommendation = {
        id: `rec_${wsId}_1`,
        workspaceId: wsId,
        title: 'Launch GTM Acquisition Campaign against Jobscan Quarterly Lock-in',
        type: 'RECOMMENDATION',
        actionType: 'GTM_CAMPAIGN',
        priority: 'P1',
        rationale: 'Jobscan pricing change generated 42 verified negative customer signals across social channels. Providing an open monthly alternative offers immediate conversion upside.',
        whatIfWeDoNothing: 'Competitor normalizes high quarterly pricing, while our flexible pricing remains undiscovered.',
        whyThisCouldFail: 'Jobscan may revert to monthly billing if sign-up drop-off exceeds CAC recovery projections.',
        metricToEvaluate: '30% increase in qualified organic signups within 30 days',
        confidence: 93,
        status: 'PROPOSED',
        evidenceIds: ['ev_job_demo_resume_ai_1'],
        createdAt: now,
      };

      const rec2: WarRoomRecommendation = {
        id: `rec_${wsId}_2`,
        workspaceId: wsId,
        title: 'Develop 1-Click Browser ATS Validator to Counter Teal Expansion',
        type: 'INFERENCE',
        actionType: 'PRODUCT_FEATURE',
        priority: 'P2',
        rationale: 'Candidate attention is consolidating in-browser on LinkedIn and Indeed. Bringing our parse diagnostic directly into their workflow defends against Teal acquisition.',
        whatIfWeDoNothing: 'Teal captures the upstream candidate funnel before candidates ever seek external resume optimization.',
        whyThisCouldFail: 'Browser extension maintenance overhead across frequent ATS DOM changes.',
        metricToEvaluate: 'Daily active extension users and 20% lift in multi-job optimizations',
        confidence: 87,
        status: 'PROPOSED',
        evidenceIds: ['ev_job_demo_resume_ai_2'],
        createdAt: now,
      };

      const rec3: WarRoomRecommendation = {
        id: `rec_${wsId}_3`,
        workspaceId: wsId,
        title: 'Ship Grounded Impact Metric Formulator for Junior Engineers',
        type: 'FACT',
        actionType: 'PRODUCT_FEATURE',
        priority: 'P1',
        rationale: 'Verified fact: 82% of technical recruiters discard ungrounded buzzwords, while 29 customer signals cite inability to formulate quantitative bullet points.',
        whatIfWeDoNothing: 'Candidates continue generating hollow GPT claims that get rejected by hiring managers.',
        whyThisCouldFail: 'Requires lightweight guided prompts from users to extract real codebase activities.',
        metricToEvaluate: 'Recruiter response rate reported by candidates in post-application surveys',
        confidence: 95,
        status: 'PROPOSED',
        evidenceIds: ['ev_job_demo_resume_ai_3'],
        createdAt: now,
      };

      [rec1, rec2, rec3].forEach(r => this.warRoomRecommendations.set(r.id, r));

      // Scorecard
      const scorecard: CompanyScorecard = {
        id: `sc_${wsId}`,
        workspaceId: wsId,
        strengths: ['Verifiable ATS parse proofing vs generic keyword scoring', 'Grounded evidence-backed bullet generation without hallucinations', 'Transparent pricing model with zero forced lock-in'],
        weaknesses: ['Absence of in-browser job board extension workflow', 'Lower top-of-funnel brand search volume compared to Jobscan'],
        defensibilityRating: 'STRONG',
        moatScore: 86,
        competitiveAdvantages: ['Proprietary parser regression testing', 'High interview callback rate'],
        criticalVulnerabilities: ['Teal browser capture of job seekers'],
        evidenceGroundingCount: 38,
        calculatedAt: now,
      };
      this.companyScorecards.set(wsId, scorecard);

      // Executive Brief
      const brief: ExecutiveBrief = {
        workspaceId: wsId,
        statusSummary: 'Market positioning is solid, but competitor pricing changes and browser workflows require immediate strategic execution.',
        topDevelopments: [
          'Jobscan instituted mandatory $89.85 quarterly upfront billing, creating an acute customer dissatisfaction window.',
          'Teal rolled out Chrome extension application autofill, deepening browser-level candidate lock-in.',
          'Customer signals confirm heavy backlash against superficial AI buzzwords and hidden download paywalls.',
        ],
        topRisks: ['Teal expanding upstream into application workflow could bypass standalone web editors.'],
        topOpportunities: [
          'Acquire dissatisfied Jobscan users through targeted comparison positioning and flexible pricing.',
          'Establish market leadership in verifiable ATS parser diagnostics.',
        ],
        noChangeDetected: false,
        recommendedActions: [
          'Approve GTM comparison campaign against Jobscan quarterly lock-in.',
          'Initialize Chrome Extension ATS Validator sprint to protect browser touchpoints.',
        ],
        generatedDate: now,
      };
      this.executiveBriefs.set(wsId, brief);
    }
  }

  // Market Model
  getMarketModel(workspaceId: string): MarketModel | null {
    for (const m of this.marketModels.values()) {
      if (m.workspaceId === workspaceId && m.status === 'ACTIVE') return m;
    }
    return null;
  }

  saveMarketModel(model: MarketModel): MarketModel {
    this.marketModels.set(model.id, model);
    this.scheduleSave();
    this.persistEntity('market_models', model.id, model.workspaceId, model);
    return model;
  }

  // Competitors
  getWarRoomCompetitors(workspaceId: string): WarRoomCompetitor[] {
    return Array.from(this.warRoomCompetitors.values()).filter(c => c.workspaceId === workspaceId);
  }

  getWarRoomCompetitor(id: string, workspaceId?: string): WarRoomCompetitor | null {
    const comp = this.warRoomCompetitors.get(id);
    if (!comp) return null;
    if (workspaceId && comp.workspaceId !== workspaceId) return null;
    return comp;
  }

  saveWarRoomCompetitor(comp: WarRoomCompetitor): WarRoomCompetitor {
    this.warRoomCompetitors.set(comp.id, comp);
    this.scheduleSave();
    this.persistEntity('war_room_competitors', comp.id, comp.workspaceId, comp);
    return comp;
  }

  deleteWarRoomCompetitor(id: string, workspaceId?: string): boolean {
    const existing = this.warRoomCompetitors.get(id);
    if (!existing || (workspaceId && existing.workspaceId !== workspaceId)) return false;
    const res = this.warRoomCompetitors.delete(id);
    if (res) {
      this.scheduleSave();
      this.removeEntity('war_room_competitors', id, existing.workspaceId);
    }
    return res;
  }

  // Moves
  getCompetitorMoves(workspaceId: string, limit = 50): CompetitorMove[] {
    return Array.from(this.competitorMoves.values())
      .filter(m => m.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.detectedAt).getTime() - new Date(a.detectedAt).getTime())
      .slice(0, limit);
  }

  getCompetitorMove(id: string): CompetitorMove | null {
    return this.competitorMoves.get(id) || null;
  }

  saveCompetitorMove(move: CompetitorMove): CompetitorMove {
    this.competitorMoves.set(move.id, move);
    this.scheduleSave();
    this.persistEntity('competitor_moves', move.id, move.workspaceId, move);
    return move;
  }

  // Product Gaps
  getProductGaps(workspaceId: string): ProductGap[] {
    return Array.from(this.productGaps.values())
      .filter(g => g.workspaceId === workspaceId)
      .sort((a, b) => b.buildPriorityScore - a.buildPriorityScore);
  }

  getProductGap(id: string): ProductGap | null {
    return this.productGaps.get(id) || null;
  }

  saveProductGap(gap: ProductGap): ProductGap {
    this.productGaps.set(gap.id, gap);
    this.scheduleSave();
    this.persistEntity('product_gaps', gap.id, gap.workspaceId, gap);
    return gap;
  }

  // Customer Demand Signals
  getCustomerDemandSignals(workspaceId: string): CustomerDemandSignal[] {
    return Array.from(this.demandSignals.values())
      .filter(s => s.workspaceId === workspaceId)
      .sort((a, b) => b.frequencyCount - a.frequencyCount);
  }

  saveCustomerDemandSignal(signal: CustomerDemandSignal): CustomerDemandSignal {
    this.demandSignals.set(signal.id, signal);
    this.scheduleSave();
    this.persistEntity('demand_signals', signal.id, signal.workspaceId, signal);
    return signal;
  }

  // Opportunities
  getMarketOpportunities(workspaceId: string): MarketOpportunity[] {
    return Array.from(this.marketOpportunities.values())
      .filter(o => o.workspaceId === workspaceId)
      .sort((a, b) => b.confidenceScore - a.confidenceScore);
  }

  getMarketOpportunity(id: string): MarketOpportunity | null {
    return this.marketOpportunities.get(id) || null;
  }

  saveMarketOpportunity(opp: MarketOpportunity): MarketOpportunity {
    this.marketOpportunities.set(opp.id, opp);
    this.scheduleSave();
    this.persistEntity('market_opportunities', opp.id, opp.workspaceId, opp);
    return opp;
  }

  // Threats
  getMarketThreats(workspaceId: string): MarketThreat[] {
    const priorityOrder: Record<string, number> = { CRITICAL: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };
    return Array.from(this.marketThreats.values())
      .filter(t => t.workspaceId === workspaceId)
      .sort((a, b) => (priorityOrder[b.threatLevel] || 0) - (priorityOrder[a.threatLevel] || 0));
  }

  getMarketThreat(id: string): MarketThreat | null {
    return this.marketThreats.get(id) || null;
  }

  saveMarketThreat(threat: MarketThreat): MarketThreat {
    this.marketThreats.set(threat.id, threat);
    this.scheduleSave();
    this.persistEntity('market_threats', threat.id, threat.workspaceId, threat);
    return threat;
  }

  // Recommendations
  getWarRoomRecommendations(workspaceId: string): WarRoomRecommendation[] {
    return Array.from(this.warRoomRecommendations.values())
      .filter(r => r.workspaceId === workspaceId)
      .sort((a, b) => b.confidence - a.confidence);
  }

  getWarRoomRecommendation(id: string): WarRoomRecommendation | null {
    return this.warRoomRecommendations.get(id) || null;
  }

  saveWarRoomRecommendation(rec: WarRoomRecommendation): WarRoomRecommendation {
    this.warRoomRecommendations.set(rec.id, rec);
    this.scheduleSave();
    this.persistEntity('war_room_recommendations', rec.id, rec.workspaceId, rec);
    return rec;
  }

  // Scenarios
  getScenarioSimulations(workspaceId: string): ScenarioSimulation[] {
    return Array.from(this.scenarioSimulations.values())
      .filter(s => s.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.simulatedAt).getTime() - new Date(a.simulatedAt).getTime());
  }

  saveScenarioSimulation(sim: ScenarioSimulation): ScenarioSimulation {
    this.scenarioSimulations.set(sim.id, sim);
    this.scheduleSave();
    this.persistEntity('scenario_simulations', sim.id, sim.workspaceId, sim);
    return sim;
  }

  // Decisions
  getStrategicDecisions(workspaceId: string): StrategicDecision[] {
    return Array.from(this.strategicDecisions.values())
      .filter(d => d.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.decidedAt).getTime() - new Date(a.decidedAt).getTime());
  }

  getStrategicDecision(id: string): StrategicDecision | null {
    return this.strategicDecisions.get(id) || null;
  }

  saveStrategicDecision(decision: StrategicDecision): StrategicDecision {
    this.strategicDecisions.set(decision.id, decision);
    this.scheduleSave();
    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.saveStrategicDecision(decision), 'saveStrategicDecision');
      this.persistEntity('strategic_decisions', decision.id, decision.workspaceId, decision);
    }
    return decision;
  }

  // Experiments
  getStrategicExperiments(workspaceId: string): StrategicExperiment[] {
    return Array.from(this.strategicExperiments.values())
      .filter(e => e.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  getStrategicExperiment(id: string): StrategicExperiment | null {
    return this.strategicExperiments.get(id) || null;
  }

  saveStrategicExperiment(exp: StrategicExperiment): StrategicExperiment {
    this.strategicExperiments.set(exp.id, exp);
    this.scheduleSave();
    this.persistEntity('strategic_experiments', exp.id, exp.workspaceId, exp);
    return exp;
  }

  // Scorecard
  getCompanyScorecard(workspaceId: string): CompanyScorecard | null {
    return this.companyScorecards.get(workspaceId) || null;
  }

  saveCompanyScorecard(scorecard: CompanyScorecard): CompanyScorecard {
    this.companyScorecards.set(scorecard.workspaceId, scorecard);
    this.scheduleSave();
    this.persistEntity('company_scorecards', scorecard.workspaceId, scorecard.workspaceId, scorecard);
    return scorecard;
  }

  // Executive Brief
  getExecutiveBrief(workspaceId: string): ExecutiveBrief | null {
    return this.executiveBriefs.get(workspaceId) || null;
  }

  saveExecutiveBrief(brief: ExecutiveBrief): ExecutiveBrief {
    this.executiveBriefs.set(brief.workspaceId, brief);
    this.scheduleSave();
    this.persistEntity('executive_briefs', brief.workspaceId, brief.workspaceId, brief);
    return brief;
  }

  // ==========================================
  // DEEP COMPANY INTELLIGENCE & DIGITAL FOOTPRINT
  // ==========================================

  private seedCompanyIntelligenceIfEmpty(): void {
    for (const wsId of [DEMO_WORKSPACE_ID, 'ws_default_prod']) {
      this.seedCompanyIntelligenceForWorkspace(wsId);
    }
  }

  public seedCompanyIntelligenceForWorkspace(wsId: string): void {
    if (this.companyProfiles.has(wsId)) return;
    const now = new Date().toISOString();
    {
      if (!this.companyProfiles.has(wsId)) {
        const cp: CompanyProfile = {
          id: `cp_${wsId}`,
          workspaceId: wsId,
          companyName: 'NextGen Resume AI',
          website: 'https://nextgenresume.ai',
          tagline: 'AI-powered ATS resume & technical interview acceleration platform',
          description: 'NextGen Resume AI provides verified ATS scoring, role-specific achievement bullet point formulation, and AI mock interview simulations tailored to junior engineers and career switchers.',
          industry: 'EdTech / Career Services / SaaS',
          subcategory: 'AI Career Acceleration',
          businessModel: 'B2C',
          stage: 'GROWING',
          marketsServed: ['United States', 'Canada', 'United Kingdom', 'India'],
          companySize: '11-50 employees',
          primaryObjective: 'Scale monthly active subscribers by 4x, launch enterprise university campus pilot program, and maintain 4.8+ star CSAT.',
          customerSegments: ['Recent CS graduates', 'Junior software engineers', 'Coding bootcamp alumni', 'Career switchers targeting tech'],
          profileCompleteness: 94,
          createdAt: now,
          updatedAt: now,
        };
        this.companyProfiles.set(wsId, cp);

        // Seed digital properties
        const props: DigitalProperty[] = [
          {
            id: `dp_${wsId}_web`,
            workspaceId: wsId,
            category: 'OFFICIAL_WEBSITE',
            name: 'Official Website',
            url: 'https://nextgenresume.ai',
            connectionType: 'PUBLIC_URL',
            status: 'CONNECTED',
            authStatus: 'NONE',
            lastCrawledAt: now,
            lastHttpStatus: 200,
            pageCount: 14,
            wordCount: 8420,
            dataFreshness: 'Live Web (On-Demand Fetch)',
            createdAt: now,
            updatedAt: now,
          },
          {
            id: `dp_${wsId}_pricing`,
            workspaceId: wsId,
            category: 'PRICING_PAGE',
            name: 'Pricing & Tiers',
            url: 'https://nextgenresume.ai/pricing',
            connectionType: 'PUBLIC_URL',
            status: 'CONNECTED',
            authStatus: 'NONE',
            lastCrawledAt: now,
            lastHttpStatus: 200,
            pageCount: 1,
            wordCount: 1250,
            dataFreshness: 'Live Web (On-Demand Fetch)',
            createdAt: now,
            updatedAt: now,
          },
          {
            id: `dp_${wsId}_github`,
            workspaceId: wsId,
            category: 'GITHUB',
            name: 'GitHub Organization',
            url: 'https://github.com/nextgenresume',
            connectionType: 'PUBLIC_URL',
            status: 'CONNECTED',
            authStatus: 'NONE',
            lastCrawledAt: now,
            lastHttpStatus: 200,
            pageCount: 6,
            wordCount: 3120,
            dataFreshness: 'Real-Time Public API',
            createdAt: now,
            updatedAt: now,
          },
          {
            id: `dp_${wsId}_linkedin`,
            workspaceId: wsId,
            category: 'LINKEDIN_COMPANY',
            name: 'LinkedIn Company Page',
            url: 'https://linkedin.com/company/nextgenresume',
            connectionType: 'PUBLIC_URL',
            status: 'CONNECTED',
            authStatus: 'NONE',
            lastCrawledAt: now,
            lastHttpStatus: 200,
            pageCount: 1,
            wordCount: 420,
            dataFreshness: 'Public Snapshot',
            createdAt: now,
            updatedAt: now,
          },
          {
            id: `dp_${wsId}_reviews`,
            workspaceId: wsId,
            category: 'PUBLIC_REVIEWS',
            name: 'G2 / Trustpilot Reviews',
            url: 'https://www.g2.com/products/nextgenresume/reviews',
            connectionType: 'PUBLIC_URL',
            status: 'CONNECTED',
            authStatus: 'NONE',
            lastCrawledAt: now,
            lastHttpStatus: 200,
            pageCount: 1,
            wordCount: 2890,
            dataFreshness: 'Public Aggregated Review Sentiment',
            createdAt: now,
            updatedAt: now,
          },
        ];
        props.forEach(p => this.digitalProperties.set(p.id, p));

        // Seed leadership
        const leader: LeadershipProfile = {
          id: `lead_${wsId}_1`,
          workspaceId: wsId,
          name: 'Alex Chen',
          role: 'Founder & CEO',
          profileUrl: 'https://linkedin.com/in/alexchen-founder',
          visionStatement: 'Eliminate arbitrary applicant screening bias by giving every job seeker access to top-tier resume engineering and authentic interview coaching.',
          strategicPriorities: [
            'Maintain zero-dark-patterns pricing with cancel-anytime guarantee',
            'Deliver verified ATS keyword match accuracy above 96%',
            'Launch university career center enterprise partnership pilot',
          ],
          relevantExperience: 'Former Senior Technical Recruiter and Staff Engineer at Series B hyper-growth SaaS.',
          publicContentLinks: ['https://nextgenresume.ai/blog/why-jobseekers-hate-resume-builders'],
          isFounderStated: true,
          createdAt: now,
          updatedAt: now,
        };
        this.leadershipProfiles.set(leader.id, leader);

        // Seed product
        const prod: ProductDeepProfile = {
          id: `prod_${wsId}_1`,
          workspaceId: wsId,
          name: 'NextGen Resume Pro',
          url: 'https://nextgenresume.ai/features',
          corePurpose: 'End-to-end ATS resume builder, bullet point impact quantifier, and technical mock interview simulator',
          mainFeatures: [
            'Targeted Job Match Keyword Gap Analyzer',
            'STAR-Method Quantifiable Metric Formulator',
            'ATS Parser Diagnostic (Greenhouse, Lever, Workday compliance)',
            'Interactive Voice & Text Mock Interview Coach',
          ],
          intendedUsers: [
            'Recent computer science graduates',
            'Junior software engineers & bootcamp pivoters',
            'Tech professionals aiming for promotion or career transition',
          ],
          problemsSolved: [
            'Resumes failing automated ATS parse screening due to improper formatting',
            'Vague bullet points lacking quantified metrics or scope',
            'Predatory competitor paywalls charging $90 quarterly upfront at download',
          ],
          currentWorkflow: 'Import existing PDF/DOCX or LinkedIn profile, select target job posting URL, view keyword gap heat-map, click to auto-optimize bullet metrics, export clean verified ATS PDF.',
          valueProposition: 'Land 3x more technical interviews within 30 days with verified ATS optimization and honest monthly pricing.',
          pricingAndPackaging: 'Free tier (1 resume, basic scan); Pro Tier $19/month cancel-anytime; Student Lifetime Pass $49 one-time.',
          limitations: [
            'Requires user to provide genuine project details; does not fabricate artificial work experience.',
          ],
          integrations: ['GitHub Repositories', 'LinkedIn PDF Export', 'Greenhouse & Lever ATS Formats'],
          technicalCapabilities: ['Real-time regex & token scoring', 'PDF text layer extraction', 'Keyword clustering & lemmatization'],
          maturity: 'GA',
          customerProofPoints: [
            'Over 14,000 resumes scanned with average callback increase of 2.8x',
            '4.8/5 average CSAT across verified G2 & Reddit reviews',
          ],
          currentAlternatives: ['Kickresume', 'Jobscan', 'Teal', 'ChatGPT generic prompts'],
          differentiators: [
            'Zero hidden paywalls or surprise quarterly auto-renewals',
            'Deep technical recruiter calibration rather than generic buzzwords',
            'Integrated GitHub repository project bullet synthesizer',
          ],
          knownWeaknesses: [
            'No physical career coach 1-on-1 calls (purely AI-guided)',
            'Limited non-English language template coverage currently',
          ],
          roadmapItems: [
            'University Career Center multi-seat management portal',
            'Automated follow-up thank-you email generator',
            'Multi-language European CV format localization',
          ],
          verificationStatus: 'DOCUMENTED',
          createdAt: now,
          updatedAt: now,
        };
        this.productDeepProfiles.set(prod.id, prod);

        // Seed Customer Intelligence
        const cust: CustomerIntelligenceProfile = {
          id: `cust_${wsId}`,
          workspaceId: wsId,
          idealCustomerProfile: 'Tech-focused job seekers (0-3 years experience) applying to 20+ software engineering roles per month with high urgency to secure employment.',
          buyerPersonas: [
            'Recent Computer Science Graduate',
            'Coding Bootcamp Career Switcher',
            'Laid-off Junior Engineer Seeking Rapid Re-employment',
          ],
          coreJobsToBeDone: [
            'Ensure resume passes automated ATS keyword screening without rejection',
            'Quantify engineering achievements using the STAR methodology',
            'Practice answering role-specific behavioral and technical interview questions',
          ],
          purchaseTriggers: [
            'Applying to 50+ roles without a single recruiter screening callback',
            'Receiving an unexpected interview invitation and needing fast prep',
            'Frustration with predatory competitors charging $89.85 upfront after completing a 45-minute form',
          ],
          commonObjections: [
            'Can I not just paste my resume into ChatGPT for free?',
            'Will the generated PDF actually parse cleanly in Workday?',
            'Will I get billed indefinitely after I land a job?',
          ],
          reasonsChooseAlternatives: [
            'Greater brand recognition of older legacy tools (Kickresume, Jobscan)',
            'Free basic graphic design templates on Canva for non-technical roles',
          ],
          retentionReasons: [
            'Active job searchers keep Pro active until signed offer letter',
            'Mock interview module provides ongoing value through final loop',
          ],
          churnReasons: [
            'Candidate successfully lands target role (healthy, intended graduation churn)',
          ],
          salesChannels: [
            'Organic Search & Technical SEO (ATS resume keyword guides)',
            'Reddit community discussions (r/cscareerquestions, r/resumes)',
            'University Career Center referral partnerships',
            'TikTok / YouTube short-form career advice channels',
          ],
          typicalSalesCycle: '1-3 days from initial organic search landing to conversion',
          evidenceWillingnessToPay: 'High willingness to pay $19/mo or $49 one-time; strong resistance to forced quarterly commitments exceeding $80.',
          authorizedFeedbackQuotes: [
            {
              quote: 'After 3 months of silence, NextGen flagged that Workday was dropping my skills section. Fixed it and got 2 interviews in one week.',
              source: 'Verified G2 Review',
              date: '2026-08-15',
            },
            {
              quote: 'Actually lets you download your resume without demanding $90 at checkout. Honest product.',
              source: 'Reddit r/jobs',
              date: '2026-08-22',
            },
          ],
          createdAt: now,
          updatedAt: now,
        };
        this.customerIntelligenceProfiles.set(wsId, cust);

        // Seed 8-Dimension Business Intelligence Profile
        const bi: BusinessIntelligenceProfile = {
          workspaceId: wsId,
          companyName: 'NextGen Resume AI',
          website: 'https://nextgenresume.ai',
          completenessScore: 94,
          lastRefreshedAt: now,
          changeSummarySinceLastCrawl: [
            'Verified active pricing tier: $19/mo with cancel-anytime guarantee.',
            'Confirmed 14 public product pages indexed and responsive.',
            'Audited 4.8/5 CSAT rating across verified community reviews.',
          ],
          whatWeKnow: [
            {
              id: `fact_${wsId}_1`,
              claim: 'NextGen Resume AI provides an ATS resume builder with verifiable keyword scoring and mock interview prep.',
              category: 'CORE_CAPABILITY',
              epistemicStatus: 'WHAT_WE_KNOW',
              sourceUrl: 'https://nextgenresume.ai/features',
              sourceTitle: 'Product Features Overview',
              supportingQuote: 'Real-time ATS parsing diagnostic and STAR bullet formulation.',
              confidenceScore: 98,
              isUserVerified: true,
              timestamp: now,
            },
            {
              id: `fact_${wsId}_2`,
              claim: 'Official pricing model is $19/month with cancel-anytime policy and $49 student lifetime option.',
              category: 'PRICING',
              epistemicStatus: 'WHAT_WE_KNOW',
              sourceUrl: 'https://nextgenresume.ai/pricing',
              sourceTitle: 'Transparent Pricing',
              supportingQuote: 'Simple $19/mo plan. No quarterly trap, cancel anytime in one click.',
              confidenceScore: 100,
              isUserVerified: true,
              timestamp: now,
            },
          ],
          whatCompanySaysAboutItself: [
            {
              id: `fact_${wsId}_3`,
              claim: 'Company claims users experience a 3x increase in interview callbacks within 30 days.',
              category: 'VALUE_PROPOSITION',
              epistemicStatus: 'COMPANY_STATED',
              sourceUrl: 'https://nextgenresume.ai',
              sourceTitle: 'Hero Section Headline',
              supportingQuote: 'Land 3x more technical interviews in 30 days with verified ATS optimization.',
              confidenceScore: 82,
              isUserVerified: false,
              timestamp: now,
            },
          ],
          whatIndependentSourcesConfirm: [
            {
              id: `fact_${wsId}_4`,
              claim: 'Independent user reviews on G2 and Reddit corroborate that download has no hidden fees and ATS formatting parses correctly.',
              category: 'CUSTOMER_SENTIMENT',
              epistemicStatus: 'INDEPENDENTLY_CONFIRMED',
              sourceUrl: 'https://www.g2.com/products/nextgenresume/reviews',
              sourceTitle: 'G2 Verified Reviews',
              supportingQuote: 'Actually lets you download your resume without demanding $90 at checkout. Honest product.',
              confidenceScore: 94,
              isUserVerified: false,
              timestamp: now,
            },
          ],
          whatWeInferred: [
            {
              id: `fact_${wsId}_5`,
              claim: 'Primary customer acquisition engine is organic search traffic and word-of-mouth referral on Reddit career communities.',
              category: 'GROWTH_CHANNELS',
              epistemicStatus: 'AI_INFERRED',
              confidenceScore: 88,
              isUserVerified: false,
              timestamp: now,
            },
          ],
          whatIsUncertain: [
            {
              id: `fact_${wsId}_6`,
              claim: 'Expected contract values and procurement timeline for university career center pilot programs remain unverified.',
              category: 'ENTERPRISE_EXPANSION',
              epistemicStatus: 'UNCERTAIN',
              confidenceScore: 45,
              isUserVerified: false,
              timestamp: now,
            },
          ],
          whatIsMissing: [
            {
              id: `fact_${wsId}_7`,
              claim: 'Published SOC2 Type II compliance report and FERPA student data privacy compliance documentation for enterprise university sales.',
              category: 'COMPLIANCE',
              epistemicStatus: 'MISSING',
              confidenceScore: 90,
              isUserVerified: false,
              timestamp: now,
            },
          ],
          sourcesInaccessible: [
            {
              url: 'https://linkedin.com/company/nextgenresume/people',
              reason: 'LinkedIn member demographics and detailed alumni tracking require authenticated organization OAuth integration.',
              recommendedAlternative: 'Connect LinkedIn OAuth Organization account under Digital Footprint settings to pull verified team growth metrics.',
            },
          ],
          requiresUserConfirmation: [
            {
              id: `conf_${wsId}_1`,
              question: 'Do you plan to release multi-language European CV templates (Europass) in the next product sprint?',
              impactOnAnalysis: 'Impacts competitive positioning against Kickresume in the EU market.',
              currentInference: 'Current product footprint is English-only, primarily serving North America and UK.',
              options: ['Yes, actively developing for Q4', 'No, strictly focusing on English-speaking markets', 'Evaluating customer demand'],
              resolved: false,
            },
          ],
        };
        this.businessIntelligenceProfiles.set(wsId, bi);
      }
    }
  }

  // Company Profile
  getCompanyProfile(workspaceId: string): CompanyProfile | null {
    return this.companyProfiles.get(workspaceId) || null;
  }

  saveCompanyProfile(profile: CompanyProfile): CompanyProfile {
    profile.updatedAt = new Date().toISOString();
    this.companyProfiles.set(profile.workspaceId, profile);
    this.scheduleSave();
    this.persistEntity('company_profiles', profile.workspaceId, profile.workspaceId, profile);
    return profile;
  }

  // Digital Properties
  getDigitalProperties(workspaceId: string): DigitalProperty[] {
    return Array.from(this.digitalProperties.values())
      .filter(p => p.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  getDigitalProperty(workspaceId: string, id: string): DigitalProperty | null {
    const prop = this.digitalProperties.get(id);
    return prop && prop.workspaceId === workspaceId ? prop : null;
  }

  saveDigitalProperty(prop: DigitalProperty): DigitalProperty {
    prop.updatedAt = new Date().toISOString();
    this.digitalProperties.set(prop.id, prop);
    this.scheduleSave();
    this.persistEntity('digital_properties', prop.id, prop.workspaceId, prop);
    return prop;
  }

  deleteDigitalProperty(workspaceId: string, id: string): boolean {
    const prop = this.digitalProperties.get(id);
    if (prop && prop.workspaceId === workspaceId) {
      this.digitalProperties.delete(id);
      this.scheduleSave();
      this.removeEntity('digital_properties', id, workspaceId);
      return true;
    }
    return false;
  }

  // Leadership Profiles
  getLeadershipProfiles(workspaceId: string): LeadershipProfile[] {
    return Array.from(this.leadershipProfiles.values())
      .filter(l => l.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  saveLeadershipProfile(profile: LeadershipProfile): LeadershipProfile {
    profile.updatedAt = new Date().toISOString();
    this.leadershipProfiles.set(profile.id, profile);
    this.scheduleSave();
    this.persistEntity('leadership_profiles', profile.id, profile.workspaceId, profile);
    return profile;
  }

  deleteLeadershipProfile(workspaceId: string, id: string): boolean {
    const profile = this.leadershipProfiles.get(id);
    if (profile && profile.workspaceId === workspaceId) {
      this.leadershipProfiles.delete(id);
      this.scheduleSave();
      this.removeEntity('leadership_profiles', id, workspaceId);
      return true;
    }
    return false;
  }

  // Product Deep Profiles
  getProductDeepProfiles(workspaceId: string): ProductDeepProfile[] {
    return Array.from(this.productDeepProfiles.values())
      .filter(p => p.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  saveProductDeepProfile(product: ProductDeepProfile): ProductDeepProfile {
    product.updatedAt = new Date().toISOString();
    this.productDeepProfiles.set(product.id, product);
    this.scheduleSave();
    this.persistEntity('product_deep_profiles', product.id, product.workspaceId, product);
    return product;
  }

  deleteProductDeepProfile(workspaceId: string, id: string): boolean {
    const prod = this.productDeepProfiles.get(id);
    if (prod && prod.workspaceId === workspaceId) {
      this.productDeepProfiles.delete(id);
      this.scheduleSave();
      this.removeEntity('product_deep_profiles', id, workspaceId);
      return true;
    }
    return false;
  }

  // Customer Intelligence
  getCustomerIntelligence(workspaceId: string): CustomerIntelligenceProfile | null {
    return this.customerIntelligenceProfiles.get(workspaceId) || null;
  }

  saveCustomerIntelligence(profile: CustomerIntelligenceProfile): CustomerIntelligenceProfile {
    profile.updatedAt = new Date().toISOString();
    this.customerIntelligenceProfiles.set(profile.workspaceId, profile);
    this.scheduleSave();
    this.persistEntity('customer_intelligence_profiles', profile.workspaceId, profile.workspaceId, profile);
    return profile;
  }

  // Business Intelligence Profile (8 Dimensions)
  getBusinessIntelligenceProfile(workspaceId: string): BusinessIntelligenceProfile | null {
    return this.businessIntelligenceProfiles.get(workspaceId) || null;
  }

  saveBusinessIntelligenceProfile(profile: BusinessIntelligenceProfile): BusinessIntelligenceProfile {
    this.businessIntelligenceProfiles.set(profile.workspaceId, profile);
    this.scheduleSave();
    this.persistEntity('business_intelligence_profiles', profile.workspaceId, profile.workspaceId, profile);
    return profile;
  }

  // Deep Crawl Jobs
  getDeepCrawlJobs(workspaceId: string): DeepCrawlJob[] {
    return Array.from(this.deepCrawlJobs.values())
      .filter(j => j.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
  }

  getDeepCrawlJob(workspaceId: string, jobId: string): DeepCrawlJob | null {
    const job = this.deepCrawlJobs.get(jobId);
    return job && job.workspaceId === workspaceId ? job : null;
  }

  saveDeepCrawlJob(job: DeepCrawlJob): DeepCrawlJob {
    this.deepCrawlJobs.set(job.id, job);
    this.scheduleSave();
    this.persistEntity('deep_crawl_jobs', job.id, job.workspaceId, job);
    return job;
  }

  // User Fact Corrections
  getUserFactCorrections(workspaceId: string): UserFactCorrection[] {
    return Array.from(this.userFactCorrections.values())
      .filter(c => c.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }

  saveUserFactCorrection(correction: UserFactCorrection): UserFactCorrection {
    this.userFactCorrections.set(correction.id, correction);
    this.scheduleSave();
    this.persistEntity('user_fact_corrections', correction.id, correction.workspaceId, correction);
    return correction;
  }

  // ---------------------------------------------------------------------------
  // SaaS Monetization & Subscriptions
  // ---------------------------------------------------------------------------

  getSubscription(workspaceId: string): UserSubscription {
    let sub = this.subscriptions.get(workspaceId);
    if (!sub) {
      const ownerId = this.workspaces.get(workspaceId)?.ownerId || DEMO_USER_ID;
      sub = {
        id: `sub_free_${workspaceId}`,
        workspaceId,
        userId: ownerId,
        planId: 'free',
        tier: 'FREE',
        aiMode: 'MANAGED',
        interval: 'MONTHLY',
        status: 'ACTIVE',
        currentPeriodStart: new Date().toISOString(),
        currentPeriodEnd: new Date(Date.now() + 30 * 86400000).toISOString(),
        cancelAtPeriodEnd: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      this.subscriptions.set(workspaceId, sub);
      this.scheduleSave();
    }
    return sub;
  }

  setSubscription(subscription: UserSubscription): UserSubscription {
    this.subscriptions.set(subscription.workspaceId, subscription);
    this.scheduleSave();
    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.saveSubscription(subscription), 'saveSubscription');
      this.persistEntity('subscriptions', subscription.workspaceId, subscription.workspaceId, subscription);
    }
    return subscription;
  }

  updateSubscription(workspaceId: string, updates: Partial<UserSubscription>): UserSubscription | undefined {
    const existing = this.getSubscription(workspaceId);
    if (!existing) return undefined;
    const updated = {
      ...existing,
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.subscriptions.set(workspaceId, updated);
    this.scheduleSave();
    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.saveSubscription(updated), 'saveSubscription');
      this.persistEntity('subscriptions', updated.workspaceId, updated.workspaceId, updated);
    }
    return updated;
  }

  // Orders & Transactions
  createBillingOrder(order: BillingOrder): BillingOrder {
    this.billingOrders.set(order.id, order);
    this.scheduleSave();
    this.persistEntity('billing_orders', order.id, order.workspaceId, order);
    return order;
  }

  getBillingOrder(orderId: string): BillingOrder | undefined {
    return this.billingOrders.get(orderId);
  }

  getBillingOrderByRazorpayId(rzpOrderId: string): BillingOrder | undefined {
    return Array.from(this.billingOrders.values()).find(o => o.razorpayOrderId === rzpOrderId);
  }

  updateBillingOrderStatus(orderId: string, status: BillingOrder['status'], paidAt?: string): BillingOrder | undefined {
    const order = this.billingOrders.get(orderId);
    if (!order) return undefined;
    order.status = status;
    if (paidAt) order.paidAt = paidAt;
    this.billingOrders.set(orderId, order);
    this.scheduleSave();
    this.persistEntity('billing_orders', order.id, order.workspaceId, order);
    return order;
  }

  listBillingOrders(workspaceId: string): BillingOrder[] {
    return Array.from(this.billingOrders.values())
      .filter(o => o.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  createBillingTransaction(tx: BillingTransaction): BillingTransaction {
    this.billingTransactions.set(tx.id, tx);
    this.scheduleSave();
    this.persistEntity('billing_transactions', tx.id, tx.workspaceId, tx);
    return tx;
  }

  listBillingTransactions(workspaceId: string): BillingTransaction[] {
    return Array.from(this.billingTransactions.values())
      .filter(t => t.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  // Webhooks
  saveWebhookEvent(record: WebhookEventRecord): WebhookEventRecord {
    const id = record.eventId || record.id;
    this.webhookEvents.set(id, record);
    this.scheduleSave();
    this.persistEntity('webhook_events', id, null, record);
    return record;
  }

  getWebhookEvent(eventId: string): WebhookEventRecord | undefined {
    return this.webhookEvents.get(eventId);
  }

  // Quotas & Usage Tracking
  getQuotaUsage(workspaceId: string, periodMonth?: string): QuotaUsageRecord {
    const month = periodMonth || new Date().toISOString().slice(0, 7);
    const key = `${workspaceId}_${month}`;
    let record = this.quotaUsages.get(key);
    if (!record) {
      record = {
        workspaceId,
        periodMonth: month,
        researchRunsUsed: 0,
        competitorCrawlsUsed: 0,
        aiTokensUsed: 0,
        lastUpdated: new Date().toISOString(),
      };
      this.quotaUsages.set(key, record);
      this.scheduleSave();
    }
    return record;
  }

  recordQuotaUsage(workspaceId: string, delta: { runs?: number; crawls?: number; tokens?: number }): QuotaUsageRecord {
    const month = new Date().toISOString().slice(0, 7);
    const key = `${workspaceId}_${month}`;
    const usage = this.getQuotaUsage(workspaceId, month);
    if (delta.runs) usage.researchRunsUsed = Math.max(0, usage.researchRunsUsed + delta.runs);
    if (delta.crawls) usage.competitorCrawlsUsed = Math.max(0, usage.competitorCrawlsUsed + delta.crawls);
    if (delta.tokens) usage.aiTokensUsed = Math.max(0, usage.aiTokensUsed + delta.tokens);
    usage.lastUpdated = new Date().toISOString();
    this.quotaUsages.set(key, usage);
    this.scheduleSave();
    this.persistEntity('quota_usages', key, workspaceId, usage);
    return usage;
  }

  resetMonthlyQuota(workspaceId: string, periodMonth?: string): QuotaUsageRecord {
    const month = periodMonth || new Date().toISOString().slice(0, 7);
    const key = `${workspaceId}_${month}`;
    const usage: QuotaUsageRecord = {
      workspaceId,
      periodMonth: month,
      researchRunsUsed: 0,
      competitorCrawlsUsed: 0,
      aiTokensUsed: 0,
      lastUpdated: new Date().toISOString(),
    };
    this.quotaUsages.set(key, usage);
    this.scheduleSave();
    this.persistEntity('quota_usages', key, workspaceId, usage);
    return usage;
  }

  // ---------------------------------------------------------------------------
  // BYOK (Bring Your Own Key) & AI Configuration
  // ---------------------------------------------------------------------------

  saveBYOKKey(record: BYOKKeyRecord): BYOKKeyRecord {
    const key = `${record.workspaceId}_${record.provider}`;
    this.byokKeys.set(key, record);
    this.scheduleSave();
    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.saveBYOKKey(record), 'saveBYOKKey');
      this.persistEntity('byok_keys', key, record.workspaceId, record);
    }
    return record;
  }

  getBYOKKey(workspaceId: string, provider: AIProviderType): BYOKKeyRecord | undefined {
    return this.byokKeys.get(`${workspaceId}_${provider}`);
  }

  listBYOKKeys(workspaceId: string): BYOKKeyRecord[] {
    return Array.from(this.byokKeys.values()).filter(k => k.workspaceId === workspaceId);
  }

  deleteBYOKKey(workspaceId: string, provider: AIProviderType): boolean {
    const key = `${workspaceId}_${provider}`;
    const deleted = this.byokKeys.delete(key);
    if (deleted) this.scheduleSave();
    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.deleteBYOKKey(workspaceId, provider), 'deleteBYOKKey');
      this.removeEntity('byok_keys', key, workspaceId);
    }
    return deleted;
  }

  getWorkspaceAIConfig(workspaceId: string): WorkspaceAIConfig {
    let config = this.workspaceAIConfigs.get(workspaceId);
    if (!config) {
      config = {
        workspaceId,
        mode: 'MANAGED',
        activeProvider: 'OPENROUTER',
        strictBYOKOnly: false,
        updatedAt: new Date().toISOString(),
      };
      this.workspaceAIConfigs.set(workspaceId, config);
      this.scheduleSave();
    }
    return config;
  }

  updateWorkspaceAIConfig(workspaceId: string, updates: Partial<WorkspaceAIConfig>): WorkspaceAIConfig {
    const existing = this.getWorkspaceAIConfig(workspaceId);
    const updated = {
      ...existing,
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    this.workspaceAIConfigs.set(workspaceId, updated);
    this.scheduleSave();
    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.saveWorkspaceAIConfig(updated), 'saveWorkspaceAIConfig');
      this.persistEntity('workspace_ai_configs', workspaceId, workspaceId, updated);
    }
    return updated;
  }

  // ---------------------------------------------------------------------------
  // Proprietary Moat Infrastructure: RIG, TMM, EIE Persistence & Queries
  // ---------------------------------------------------------------------------

  private upsertScopedRecord<T extends { id: string; workspaceId: string }>(
    map: Map<string, T>,
    collection: string,
    record: T,
    neonSave?: (r: T) => Promise<void>
  ): T {
    map.set(record.id, record);
    this.scheduleSave();
    if (neonAdapter.isAvailable()) {
      if (neonSave) this.trackNeonWrite(neonSave(record), `save:${collection}`);
      this.persistEntity(collection, record.id, record.workspaceId, record);
    }
    return record;
  }

  saveRigNode(node: IntelligenceEntityNode): IntelligenceEntityNode {
    return this.upsertScopedRecord(this.rigNodes, 'rig_nodes', node, r => neonAdapter.saveRigNode(r));
  }

  getRigNode(id: string, workspaceId?: string): IntelligenceEntityNode | undefined {
    const node = this.rigNodes.get(id);
    if (!node) return undefined;
    if (workspaceId && node.workspaceId !== workspaceId) return undefined;
    return node;
  }

  findRigNodeByCanonicalKey(
    workspaceId: string,
    entityType: RIGEntityType,
    canonicalKey: string
  ): IntelligenceEntityNode | undefined {
    for (const node of this.rigNodes.values()) {
      if (
        node.workspaceId === workspaceId &&
        node.entityType === entityType &&
        node.canonicalKey === canonicalKey
      ) {
        return node;
      }
    }
    return undefined;
  }

  listRigNodes(workspaceId: string, entityType?: RIGEntityType): IntelligenceEntityNode[] {
    return Array.from(this.rigNodes.values())
      .filter(n => n.workspaceId === workspaceId && (!entityType || n.entityType === entityType))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  saveRigEdge(edge: IntelligenceEdge): IntelligenceEdge {
    return this.upsertScopedRecord(this.rigEdges, 'rig_edges', edge, r => neonAdapter.saveRigEdge(r));
  }

  listRigEdges(workspaceId: string, nodeId?: string): IntelligenceEdge[] {
    return Array.from(this.rigEdges.values())
      .filter(e =>
        e.workspaceId === workspaceId &&
        (!nodeId || e.sourceNodeId === nodeId || e.targetNodeId === nodeId)
      )
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  saveTmmObservation(obs: MarketObservation): MarketObservation {
    return this.upsertScopedRecord(this.tmmObservations, 'tmm_observations', obs, r => neonAdapter.saveTmmObservation(r));
  }

  listTmmObservations(workspaceId: string, entityNodeId?: string, limit = 200): MarketObservation[] {
    return Array.from(this.tmmObservations.values())
      .filter(o => o.workspaceId === workspaceId && (!entityNodeId || o.entityNodeId === entityNodeId))
      .sort((a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime())
      .slice(0, limit);
  }

  saveSourceQualityProfile(profile: SourceQualityProfile): SourceQualityProfile {
    return this.upsertScopedRecord(
      this.sourceQualityProfiles,
      'source_quality_profiles',
      profile,
      r => neonAdapter.saveSourceQualityProfile(r)
    );
  }

  listSourceQualityProfiles(workspaceId: string): SourceQualityProfile[] {
    return Array.from(this.sourceQualityProfiles.values())
      .filter(p => p.workspaceId === workspaceId)
      .sort((a, b) => b.baseTrustScore - a.baseTrustScore);
  }

  saveKnowledgeGap(gap: KnowledgeGapItem): KnowledgeGapItem {
    return this.upsertScopedRecord(this.knowledgeGaps, 'knowledge_gaps', gap, r => neonAdapter.saveKnowledgeGap(r));
  }

  listKnowledgeGaps(workspaceId: string, status?: 'OPEN' | 'RESOLVED'): KnowledgeGapItem[] {
    return Array.from(this.knowledgeGaps.values())
      .filter(g => g.workspaceId === workspaceId && (!status || g.status === status))
      .sort((a, b) => new Date(b.detectedAt).getTime() - new Date(a.detectedAt).getTime());
  }

  // ---------------------------------------------------------------------------
  // BANSOS.GRATIS Provider Config, Benchmark Telemetry & Quota Usage Ledger
  // ---------------------------------------------------------------------------

  getBansosConfig(workspaceId: string): BansosProviderConfig | undefined {
    return this.bansosConfigs.get(workspaceId);
  }

  saveBansosConfig(config: BansosProviderConfig): BansosProviderConfig {
    this.bansosConfigs.set(config.workspaceId, config);
    this.scheduleSave();
    this.persistEntity('bansos_configs', config.workspaceId, config.workspaceId, config);
    return config;
  }

  deleteBansosConfig(workspaceId: string): void {
    this.bansosConfigs.delete(workspaceId);
    this.scheduleSave();
    this.removeEntity('bansos_configs', workspaceId, workspaceId);
  }

  getBansosModelProfile(modelId: string): BansosModelProfile | undefined {
    return this.bansosModelProfiles.get(modelId);
  }

  saveBansosModelProfile(profile: BansosModelProfile): BansosModelProfile {
    this.bansosModelProfiles.set(profile.id, profile);
    this.scheduleSave();
    this.persistEntity('bansos_models', profile.id, null, profile);
    return profile;
  }

  listBansosModelProfiles(): BansosModelProfile[] {
    return Array.from(this.bansosModelProfiles.values());
  }

  recordBansosUsage(entry: BansosUsageEntry): BansosUsageEntry {
    this.bansosUsageEntries.push(entry);
    if (this.bansosUsageEntries.length > 5000) {
      this.bansosUsageEntries = this.bansosUsageEntries.slice(-5000);
    }
    this.scheduleSave();
    const uid = `bu_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this.persistEntity('bansos_usage', uid, entry.workspaceId, entry);
    return entry;
  }

  listBansosUsage(workspaceId?: string): BansosUsageEntry[] {
    return workspaceId
      ? this.bansosUsageEntries.filter(u => u.workspaceId === workspaceId)
      : [...this.bansosUsageEntries];
  }

  // ---------------------------------------------------------------------------
  // OpenRouter Multi-Model Control Config, Usage Metering & RAG Vector Store
  // ---------------------------------------------------------------------------

  getOpenRouterControlConfig(scopeId = 'GLOBAL'): OpenRouterControlConfig | undefined {
    return this.openRouterControlConfigs.get(scopeId);
  }

  saveOpenRouterControlConfig(config: OpenRouterControlConfig): OpenRouterControlConfig {
    this.openRouterControlConfigs.set(config.scopeId, config);
    this.scheduleSave();
    this.persistEntity(
      'openrouter_control_configs',
      config.scopeId,
      config.scopeId === 'GLOBAL' ? null : config.scopeId,
      config
    );
    return config;
  }

  recordOpenRouterUsage(entry: OpenRouterUsageEntry): OpenRouterUsageEntry {
    this.openRouterUsageEntries.push(entry);
    if (this.openRouterUsageEntries.length > 10000) {
      this.openRouterUsageEntries = this.openRouterUsageEntries.slice(-10000);
    }
    this.scheduleSave();
    this.persistEntity('openrouter_usage', entry.id, entry.workspaceId, entry);
    return entry;
  }

  listOpenRouterUsage(workspaceId?: string): OpenRouterUsageEntry[] {
    return workspaceId
      ? this.openRouterUsageEntries.filter(u => u.workspaceId === workspaceId)
      : [...this.openRouterUsageEntries];
  }

  upsertVectorChunk(chunk: VectorIndexChunk): VectorIndexChunk {
    this.vectorIndexChunks.set(chunk.id, chunk);
    this.scheduleSave();
    this.persistEntity('vector_index_chunks', chunk.id, chunk.workspaceId, chunk);
    return chunk;
  }

  listVectorChunks(
    workspaceId: string,
    opts?: { embeddingModelId?: string; sourceType?: VectorIndexChunk['sourceType'] }
  ): VectorIndexChunk[] {
    return Array.from(this.vectorIndexChunks.values()).filter(c => {
      if (c.workspaceId !== workspaceId) return false;
      if (opts?.embeddingModelId && c.embeddingModelId !== opts.embeddingModelId) return false;
      if (opts?.sourceType && c.sourceType !== opts.sourceType) return false;
      return true;
    });
  }

  deleteWorkspaceVectors(workspaceId: string, onlyDifferentModelId?: string): number {
    let removed = 0;
    for (const [id, chunk] of this.vectorIndexChunks.entries()) {
      if (chunk.workspaceId !== workspaceId) continue;
      if (onlyDifferentModelId && chunk.embeddingModelId === onlyDifferentModelId) continue;
      this.vectorIndexChunks.delete(id);
      this.removeEntity('vector_index_chunks', id, workspaceId);
      removed++;
    }
    if (removed > 0) this.scheduleSave();
    return removed;
  }

  // ----------------------------------------------------
  // Security Audit & Admin Control Center Helpers
  // ----------------------------------------------------
  recordSecurityEvent(evt: Omit<AdminSecurityEvent, 'id' | 'timestamp'>): AdminSecurityEvent {
    const entry: AdminSecurityEvent = {
      ...evt,
      id: `sec_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      timestamp: new Date().toISOString(),
    };
    this.securityEvents.unshift(entry);
    if (this.securityEvents.length > 2000) {
      this.securityEvents = this.securityEvents.slice(0, 2000);
    }
    this.scheduleSave();
    this.persistEntity('security_events', entry.id, entry.targetWorkspaceId || null, entry);
    return entry;
  }

  listSecurityEvents(limit = 100): AdminSecurityEvent[] {
    return this.securityEvents.slice(0, limit);
  }

  listAllUsersSanitized(): Array<{
    id: string;
    email: string;
    name: string;
    displayName?: string;
    role: UserRole;
    isFounder: boolean;
    status: AccountStatus;
    workspaceCount: number;
    planId: string;
    runsUsed: number;
    createdAt: string;
  }> {
    return Array.from(this.users.values())
      .filter(u => u.id !== 'usr_default_founder')
      .map(u => {
        const wsList = this.getWorkspacesForUser(u.id);
        const primaryWsId = wsList[0]?.id || '';
        const sub = primaryWsId ? this.getSubscription(primaryWsId) : undefined;
        const usage = primaryWsId ? this.getQuotaUsage(primaryWsId) : undefined;
        const isFounder = u.email?.trim().toLowerCase() === FOUNDER_EMAIL && Boolean(u.isFounder);
        return {
          id: u.id,
          email: isFounder ? u.email : this.maskEmail(u.email),
          name: u.name,
          displayName: u.displayName || u.name,
          role: isFounder ? 'SUPER_ADMIN' : (u.role || 'USER'),
          isFounder,
          status: u.status || 'ACTIVE',
          workspaceCount: wsList.length,
          planId: isFounder ? 'founder_super_admin' : (sub?.planId || 'free'),
          runsUsed: usage?.researchRunsUsed || 0,
          createdAt: u.createdAt,
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  updateUserAdminControls(
    actorUser: User,
    targetUserId: string,
    updates: { role?: UserRole; status?: AccountStatus }
  ): User {
    const target = this.getUser(targetUserId);
    if (!target) throw new Error('Target user not found');

    const targetIsFounder = target.email?.trim().toLowerCase() === FOUNDER_EMAIL && Boolean(target.isFounder);
    if (targetIsFounder && (updates.status === 'SUSPENDED' || (updates.role && updates.role !== 'SUPER_ADMIN'))) {
      throw new Error('Cannot downgrade or suspend the verified Founder SUPER_ADMIN account.');
    }
    if (updates.role === 'SUPER_ADMIN' && target.email?.trim().toLowerCase() !== FOUNDER_EMAIL) {
      throw new Error('SUPER_ADMIN role is strictly reserved for the verified Founder identity.');
    }

    if (updates.role) target.role = updates.role;
    if (updates.status) target.status = updates.status;
    target.updatedAt = new Date().toISOString();
    this.users.set(target.id, target);
    if (neonAdapter.isAvailable()) {
      this.trackNeonWrite(neonAdapter.saveUser(target), 'adminUpdateUser');
      this.persistEntity('users', target.id, null, target);
    }
    this.scheduleSave();

    this.recordSecurityEvent({
      type: 'ADMIN_ACTION',
      actorUserId: actorUser.id,
      actorEmailMasked: this.maskEmail(actorUser.email),
      targetUserId: target.id,
      summary: `Admin updated user ${this.maskEmail(target.email)}: role=${target.role}, status=${target.status}`,
    });

    return target;
  }

  listAllResearchJobsRaw(): ResearchJob[] {
    return Array.from(this.researchJobs.values());
  }

  listAllResearchJobsAdmin(limit = 100): Array<{
    id: string;
    workspaceId: string;
    businessName: string;
    status: JobStatus;
    progressPercent: number;
    currentStage?: string;
    errorMessage?: string;
    createdAt: string;
    startedAt?: string;
    completedAt?: string;
    durationMs?: number;
  }> {
    return Array.from(this.researchJobs.values())
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, limit)
      .map(j => ({
        id: j.id,
        workspaceId: j.workspaceId,
        businessName: j.businessName,
        status: j.status,
        progressPercent: j.progressPercent,
        currentStage: j.currentStage,
        errorMessage: j.errorMessage,
        createdAt: j.createdAt,
        startedAt: j.startedAt,
        completedAt: j.completedAt,
        durationMs: j.durationMs,
      }));
  }

  saveCompetitorDossier(dossier: CompetitorDossier): CompetitorDossier {
    this.competitorDossiers.set(dossier.id, dossier);
    this.persistEntity('competitor_dossiers', dossier.id, dossier.workspaceId, dossier);
    this.scheduleSave();
    return dossier;
  }

  listCompetitorDossiers(workspaceId: string): CompetitorDossier[] {
    return Array.from(this.competitorDossiers.values())
      .filter((d) => d.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  getCompetitorDossier(id: string, workspaceId?: string): CompetitorDossier | undefined {
    const d = this.competitorDossiers.get(id);
    if (!d) return undefined;
    if (workspaceId && d.workspaceId !== workspaceId) return undefined;
    return d;
  }

  deleteCompetitorDossier(id: string, workspaceId: string): boolean {
    const existing = this.getCompetitorDossier(id, workspaceId);
    if (!existing) return false;
    this.competitorDossiers.delete(id);
    this.removeEntity('competitor_dossiers', id, workspaceId);
    this.scheduleSave();
    return true;
  }

  saveCustomerDossier(dossier: CustomerIntelligenceDossier): CustomerIntelligenceDossier {
    this.customerDossiers.set(dossier.id, dossier);
    this.persistEntity('customer_intelligence', dossier.id, dossier.workspaceId, dossier);
    this.scheduleSave();
    return dossier;
  }

  listCustomerDossiers(workspaceId: string): CustomerIntelligenceDossier[] {
    return Array.from(this.customerDossiers.values())
      .filter((d) => d.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  getCustomerDossier(id: string, workspaceId?: string): CustomerIntelligenceDossier | undefined {
    const d = this.customerDossiers.get(id);
    if (!d) return undefined;
    if (workspaceId && d.workspaceId !== workspaceId) return undefined;
    return d;
  }

  deleteCustomerDossier(id: string, workspaceId: string): boolean {
    const existing = this.getCustomerDossier(id, workspaceId);
    if (!existing) return false;
    this.customerDossiers.delete(id);
    this.removeEntity('customer_intelligence', id, workspaceId);
    this.scheduleSave();
    return true;
  }

  saveMarketSizingReport(report: MarketSizingReport): MarketSizingReport {
    this.marketSizingReports.set(report.id, report);
    this.persistEntity('market_sizing', report.id, report.workspaceId, report);
    this.scheduleSave();
    return report;
  }

  listMarketSizingReports(workspaceId: string): MarketSizingReport[] {
    return Array.from(this.marketSizingReports.values())
      .filter((r) => r.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  getMarketSizingReport(id: string, workspaceId?: string): MarketSizingReport | undefined {
    const r = this.marketSizingReports.get(id);
    if (!r) return undefined;
    if (workspaceId && r.workspaceId !== workspaceId) return undefined;
    return r;
  }

  deleteMarketSizingReport(id: string, workspaceId: string): boolean {
    const existing = this.getMarketSizingReport(id, workspaceId);
    if (!existing) return false;
    this.marketSizingReports.delete(id);
    this.removeEntity('market_sizing', id, workspaceId);
    this.scheduleSave();
    return true;
  }

  saveMonitoringTarget(target: MonitoringTargetItem): MonitoringTargetItem {
    this.monitoringTargets.set(target.id, target);
    this.persistEntity('monitoring_targets', target.id, target.workspaceId, target);
    this.scheduleSave();
    return target;
  }

  listMonitoringTargets(workspaceId?: string): MonitoringTargetItem[] {
    return Array.from(this.monitoringTargets.values())
      .filter((t) => !workspaceId || t.workspaceId === workspaceId)
      .sort((a, b) => new Date(a.nextRunAt).getTime() - new Date(b.nextRunAt).getTime());
  }

  getMonitoringTarget(id: string, workspaceId?: string): MonitoringTargetItem | undefined {
    const t = this.monitoringTargets.get(id);
    if (!t) return undefined;
    if (workspaceId && t.workspaceId !== workspaceId) return undefined;
    return t;
  }

  deleteMonitoringTarget(id: string, workspaceId: string): boolean {
    const existing = this.getMonitoringTarget(id, workspaceId);
    if (!existing) return false;
    this.monitoringTargets.delete(id);
    this.removeEntity('monitoring_targets', id, workspaceId);
    this.scheduleSave();
    return true;
  }

  saveAutonomousRun(run: AutonomousRunRecord): AutonomousRunRecord {
    this.autonomousRuns.set(run.id, run);
    this.persistEntity('autonomous_runs', run.id, run.workspaceId, run);
    this.scheduleSave();
    return run;
  }

  listAutonomousRuns(workspaceId: string): AutonomousRunRecord[] {
    return Array.from(this.autonomousRuns.values())
      .filter((r) => r.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  getAutonomousRun(id: string, workspaceId?: string): AutonomousRunRecord | undefined {
    const r = this.autonomousRuns.get(id);
    if (!r) return undefined;
    if (workspaceId && r.workspaceId !== workspaceId) return undefined;
    return r;
  }

  async ensureAutonomousRunLoaded(id: string, workspaceId: string): Promise<AutonomousRunRecord | undefined> {
    const mem = this.getAutonomousRun(id, workspaceId);
    if (mem) return mem;
    if (!neonAdapter.isAvailable()) return undefined;
    const rec = await neonAdapter.getEntityById('autonomous_runs', id, workspaceId);
    if (rec?.data && rec.data.workspaceId === workspaceId) {
      this.autonomousRuns.set(id, rec.data);
      return rec.data;
    }
    return undefined;
  }

  findAutonomousRunByIdempotency(workspaceId: string, idempotencyKey: string): AutonomousRunRecord | undefined {
    if (!idempotencyKey) return undefined;
    return Array.from(this.autonomousRuns.values()).find(
      (r) => r.workspaceId === workspaceId && r.idempotencyKey === idempotencyKey && r.status !== 'FAILED'
    );
  }

  deleteAutonomousRun(id: string, workspaceId: string): boolean {
    const existing = this.getAutonomousRun(id, workspaceId);
    if (!existing) return false;
    this.autonomousRuns.delete(id);
    this.removeEntity('autonomous_runs', id, workspaceId);
    this.scheduleSave();
    return true;
  }

  // ----------------------------------------------------
  // Phase 4 Compounding Intelligence Collections
  // ----------------------------------------------------
  saveTemporalObservation(obs: TemporalObservationRecord): { record: TemporalObservationRecord; deduplicated: boolean } {
    if (obs.retentionPolicy === 'EPHEMERAL_NO_CACHE') {
      return { record: obs, deduplicated: false };
    }
    // Only deduplicate against the ACTIVE (non-superseded) observation so recurring transitions A -> B -> A are preserved!
    const existingDup = Array.from(this.temporalObservations.values()).find(
      (o) =>
        o.workspaceId === obs.workspaceId &&
        o.canonicalEntityId === obs.canonicalEntityId &&
        o.observationType === obs.observationType &&
        !o.supersededById &&
        o.contentSha256 === obs.contentSha256
    );
    if (existingDup) {
      return { record: existingDup, deduplicated: true };
    }

    // Link prior non-superseded observation for the same entity & observationType
    const prior = Array.from(this.temporalObservations.values())
      .filter(
        (o) =>
          o.workspaceId === obs.workspaceId &&
          o.canonicalEntityId === obs.canonicalEntityId &&
          o.observationType === obs.observationType &&
          !o.supersededById &&
          o.id !== obs.id
      )
      .sort((a, b) => new Date(b.observedAt).getTime() - new Date(a.observedAt).getTime())[0];

    if (prior) {
      prior.supersededById = obs.id;
      this.temporalObservations.set(prior.id, prior);
      this.persistEntity('temporal_observations', prior.id, prior.workspaceId, prior);
    }

    this.temporalObservations.set(obs.id, obs);
    this.persistEntity('temporal_observations', obs.id, obs.workspaceId, obs);
    this.scheduleSave();
    return { record: obs, deduplicated: false };
  }

  listTemporalObservations(
    workspaceId: string,
    opts?: { canonicalEntityId?: string; observationType?: string; limit?: number; offset?: number }
  ): TemporalObservationRecord[] {
    const filtered = Array.from(this.temporalObservations.values())
      .filter((o) => {
        if (o.workspaceId !== workspaceId) return false;
        if (opts?.canonicalEntityId && o.canonicalEntityId !== opts.canonicalEntityId) return false;
        if (opts?.observationType && o.observationType !== opts.observationType) return false;
        return true;
      })
      .sort((a, b) => new Date(b.observedAt).getTime() - new Date(a.observedAt).getTime());
    const offset = Math.max(0, opts?.offset || 0);
    const limit = Math.min(500, Math.max(1, opts?.limit || 100));
    return filtered.slice(offset, offset + limit);
  }

  deleteTemporalObservation(id: string, workspaceId: string): boolean {
    const existing = this.temporalObservations.get(id);
    if (!existing || existing.workspaceId !== workspaceId) return false;
    this.temporalObservations.delete(id);
    this.removeEntity('temporal_observations', id, workspaceId);
    this.scheduleSave();
    return true;
  }

  upsertSourceReliability(entry: SourceReliabilityLedgerEntry): SourceReliabilityLedgerEntry {
    this.evidenceReliabilityLedger.set(entry.id, entry);
    this.persistEntity('evidence_source_reliability', entry.id, entry.workspaceId, entry);
    this.scheduleSave();
    return entry;
  }

  listSourceReliabilityLedger(workspaceId: string): SourceReliabilityLedgerEntry[] {
    return Array.from(this.evidenceReliabilityLedger.values())
      .filter((e) => e.workspaceId === workspaceId)
      .sort((a, b) => b.compositeReliabilityScore - a.compositeReliabilityScore);
  }

  saveWorkspaceCorrection(corr: WorkspaceFactCorrectionRecord): WorkspaceFactCorrectionRecord {
    const existing = Array.from(this.workspaceFactCorrections.values()).find(
      (c) => c.workspaceId === corr.workspaceId && c.targetType === corr.targetType && c.targetKey === corr.targetKey
    );
    const saved: WorkspaceFactCorrectionRecord = existing
      ? { ...existing, ...corr, id: existing.id, createdAt: existing.createdAt }
      : corr;
    this.workspaceFactCorrections.set(saved.id, saved);
    this.persistEntity('workspace_fact_corrections', saved.id, saved.workspaceId, saved);
    this.scheduleSave();
    return saved;
  }

  listWorkspaceCorrections(
    workspaceId: string,
    targetType?: WorkspaceFactCorrectionRecord['targetType']
  ): WorkspaceFactCorrectionRecord[] {
    return Array.from(this.workspaceFactCorrections.values()).filter(
      (c) => c.workspaceId === workspaceId && (!targetType || c.targetType === targetType)
    );
  }

  deleteWorkspaceCorrection(id: string, workspaceId: string): boolean {
    const existing = this.workspaceFactCorrections.get(id);
    if (!existing || existing.workspaceId !== workspaceId) return false;
    this.workspaceFactCorrections.delete(id);
    this.removeEntity('workspace_fact_corrections', id, workspaceId);
    this.scheduleSave();
    return true;
  }

  saveWorkspaceIndustryFramework(
    workspaceId: string,
    industrySlug: IndustrySlug,
    framework: IndustryIntelligenceFramework
  ): { id: string; workspaceId: string; industrySlug: IndustrySlug; framework: IndustryIntelligenceFramework; active: boolean; updatedAt: string } {
    const rec = {
      id: `ind_${workspaceId}_${industrySlug}`,
      workspaceId,
      industrySlug,
      framework,
      active: true,
      updatedAt: new Date().toISOString(),
    };
    // Mark others inactive for clean single active industry preset per workspace
    for (const [k, v] of this.workspaceIndustryConfigs.entries()) {
      if (v.workspaceId === workspaceId && v.id !== rec.id && v.active) {
        v.active = false;
        this.workspaceIndustryConfigs.set(k, v);
        this.persistEntity('industry_intelligence_frameworks', v.id, v.workspaceId, v);
      }
    }
    this.workspaceIndustryConfigs.set(rec.id, rec);
    this.persistEntity('industry_intelligence_frameworks', rec.id, workspaceId, rec);
    this.scheduleSave();
    return rec;
  }

  getActiveWorkspaceIndustryFramework(workspaceId: string): {
    id: string;
    workspaceId: string;
    industrySlug: IndustrySlug;
    framework: IndustryIntelligenceFramework;
    active: boolean;
    updatedAt: string;
  } | undefined {
    return Array.from(this.workspaceIndustryConfigs.values()).find(
      (r) => r.workspaceId === workspaceId && r.active
    );
  }

  // ----------------------------------------------------
  // Phase 5 BI Feed & Unified Watchlists
  // ----------------------------------------------------
  saveBiFeedEvent(ev: BiFeedEventRecord): { record: BiFeedEventRecord; deduplicated: boolean } {
    const existingDup = Array.from(this.biFeedEvents.values()).find(
      (e) => e.workspaceId === ev.workspaceId && e.contentSha256 === ev.contentSha256
    );
    if (existingDup) {
      return { record: existingDup, deduplicated: true };
    }
    this.biFeedEvents.set(ev.id, ev);
    this.persistEntity('bi_feed_events', ev.id, ev.workspaceId, ev);
    this.scheduleSave();
    return { record: ev, deduplicated: false };
  }

  listBiFeedEvents(
    workspaceId: string,
    opts?: { category?: string; unreadOnly?: boolean; limit?: number; offset?: number }
  ): BiFeedEventRecord[] {
    const filtered = Array.from(this.biFeedEvents.values())
      .filter((e) => {
        if (e.workspaceId !== workspaceId) return false;
        if (opts?.category && opts.category !== 'ALL' && e.category !== opts.category) return false;
        if (opts?.unreadOnly && Boolean(e.readAt)) return false;
        return true;
      })
      .sort((a, b) => {
        if (b.relevanceScore !== a.relevanceScore) return b.relevanceScore - a.relevanceScore;
        return new Date(b.observedAt).getTime() - new Date(a.observedAt).getTime();
      });
    const offset = Math.max(0, opts?.offset || 0);
    const limit = Math.min(200, Math.max(1, opts?.limit || 30));
    return filtered.slice(offset, offset + limit);
  }

  markBiFeedEventRead(id: string, workspaceId: string): BiFeedEventRecord | null {
    const ev = this.biFeedEvents.get(id);
    if (!ev || ev.workspaceId !== workspaceId) return null;
    ev.readAt = new Date().toISOString();
    this.biFeedEvents.set(id, ev);
    this.persistEntity('bi_feed_events', ev.id, ev.workspaceId, ev);
    this.scheduleSave();
    return ev;
  }

  saveBiWatchlistItem(item: BiWatchlistRecord): BiWatchlistRecord {
    const existing = Array.from(this.biWatchlists.values()).find(
      (w) =>
        w.workspaceId === item.workspaceId &&
        w.targetType === item.targetType &&
        w.targetKey.toLowerCase() === item.targetKey.toLowerCase()
    );
    const saved: BiWatchlistRecord = existing
      ? { ...existing, ...item, id: existing.id, createdAt: existing.createdAt }
      : item;
    this.biWatchlists.set(saved.id, saved);
    this.persistEntity('bi_watchlists', saved.id, saved.workspaceId, saved);
    this.scheduleSave();
    return saved;
  }

  listBiWatchlistItems(workspaceId: string): BiWatchlistRecord[] {
    return Array.from(this.biWatchlists.values())
      .filter((w) => w.workspaceId === workspaceId)
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }

  getBiWatchlistItem(id: string, workspaceId: string): BiWatchlistRecord | undefined {
    const item = this.biWatchlists.get(id);
    if (!item || item.workspaceId !== workspaceId) return undefined;
    return item;
  }

  deleteBiWatchlistItem(id: string, workspaceId: string): boolean {
    const existing = this.getBiWatchlistItem(id, workspaceId);
    if (!existing) return false;
    this.biWatchlists.delete(id);
    this.removeEntity('bi_watchlists', id, workspaceId);
    this.scheduleSave();
    return true;
  }
}

export const db = new PersistentDatabaseStore();

