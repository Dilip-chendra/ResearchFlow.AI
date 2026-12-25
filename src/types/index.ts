export type EvidenceType = 'FACT' | 'INFERENCE' | 'RECOMMENDATION' | 'WARNING' | 'STATISTIC' | 'PRICING';
export type ConfidenceLevel = 'HIGH' | 'MEDIUM' | 'LOW';
export type EvidenceVerificationStatus =
  | 'CONTENT_INTEGRITY_CHECKED'
  | 'SOURCE_RETRIEVED'
  | 'SOURCE_SUPPORTED'
  | 'CORROBORATED'
  | 'USER_CONFIRMED'
  | 'CONFLICTING'
  | 'AI_INTERPRETATION'
  | 'UNVERIFIED_INFERENCE';
export type ConflictSeverity = 'HIGH' | 'MEDIUM' | 'LOW';
export type ConflictStatus = 'UNRESOLVED' | 'HUMAN_VERIFIED' | 'DISMISSED';

export type JobStatus =
  | 'draft'
  | 'queued'
  | 'validating'
  | 'researching'
  | 'extracting'
  | 'normalizing'
  | 'analyzing'
  | 'generating'
  | 'generating_tasks'
  | 'quality_check'
  | 'validating_output'
  | 'awaiting_review'
  | 'approved'
  | 'rejected'
  | 'partial'
  | 'failed'
  | 'paused'
  | 'cancelling'
  | 'cancelled'
  | 'timed_out'
  | 'archived'
  | 'completed';

export type ResearchStageKey =
  | 'QUEUED'
  | 'VALIDATING'
  | 'COLLECTING_SOURCES'
  | 'EXTRACTING_EVIDENCE'
  | 'VERIFYING'
  | 'ANALYZING'
  | 'GENERATING_INTELLIGENCE'
  | 'GENERATING_CAMPAIGNS'
  | 'GENERATING_TASKS'
  | 'QUALITY_CHECK'
  | 'COMPLETED';

export type ResearchStageStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'partial'
  | 'failed'
  | 'skipped'
  | 'cancelled';

export interface ResearchStageState {
  key: ResearchStageKey;
  label: string;
  description: string;
  status: ResearchStageStatus;
  startedAt?: string;
  completedAt?: string;
  durationMs?: number;
  attempts: number;
  maxAttempts: number;
  timeoutMs: number;
  outputSummary?: string;
  completedItems?: number;
  totalItems?: number;
  error?: string;
}

export type SourceStatus = 'pending' | 'fetching' | 'completed' | 'partial' | 'failed';

export type SourceFailureReason =
  | 'UNREACHABLE'
  | 'AUTH_REQUIRED'
  | 'TIMEOUT'
  | 'PARSE_ERROR'
  | 'RATE_LIMITED'
  | 'EMPTY_CONTENT'
  | 'BLOCKED'
  | 'INVALID_URL';

export type ResearchCategory =
  | 'Product'
  | 'Pricing'
  | 'Features'
  | 'Positioning'
  | 'Audience'
  | 'Messaging'
  | 'Call To Action'
  | 'Differentiators'
  | 'Pain Points'
  | 'Potential Gaps'
  | 'Trust Signals'
  | 'PRICING'
  | 'PRODUCT'
  | 'FEATURES'
  | 'POSITIONING'
  | 'AUDIENCE'
  | 'MESSAGING'
  | 'MARKET_OFFERING';

export type AvatarType = 'IMAGE' | 'EMOJI' | 'INITIALS' | 'DEFAULT';

export type UserRole = 'USER' | 'ADMIN' | 'SUPER_ADMIN';
export type AccountStatus = 'ACTIVE' | 'SUSPENDED';

export interface User {
  id: string;
  email: string;
  name: string;
  displayName?: string;
  profileImageUrl?: string;
  avatarType?: AvatarType;
  avatarValue?: string;
  avatarUrl?: string; // Backwards compatible alias
  role?: UserRole;
  isFounder?: boolean;
  status?: AccountStatus;
  authProvider?: 'PASSWORD' | 'GOOGLE_OAUTH';
  emailVerified?: boolean;
  oauthSub?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AdminSecurityEvent {
  id: string;
  type:
    | 'AUTH_FAILURE'
    | 'AUTHZ_DENIED'
    | 'CROSS_TENANT_BLOCKED'
    | 'FOUNDER_PRIVILEGE_BOUND'
    | 'ADMIN_ACTION'
    | 'UNVERIFIED_OAUTH_BLOCKED'
    | 'SESSION_CREATED'
    | 'SESSION_REVOKED';
  actorUserId?: string;
  actorEmailMasked?: string;
  targetWorkspaceId?: string;
  targetUserId?: string;
  endpoint?: string;
  summary: string;
  timestamp: string;
}

export interface Workspace {
  id: string;
  name: string;
  slug?: string;
  plan?: string;
  businessName?: string;
  description?: string;
  industry?: string;
  targetAudience?: string;
  ownerId: string;
  isDemo?: boolean;
  expiresAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ResearchSource {
  id: string;
  jobId: string;
  workspaceId: string;
  url: string;
  title: string;
  canonicalUrl?: string;
  status: SourceStatus;
  httpStatus?: number;
  failureReason?: SourceFailureReason;
  errorMessage?: string;
  retrievedAt: string;
  rawTextSnippet?: string;
  wordCount?: number;
  isCompetitor: boolean;
}

export interface EvidenceVersionEntry {
  version: number;
  claim: string;
  supportingText: string;
  category: ResearchCategory;
  confidence: ConfidenceLevel;
  changedAt: string;
  changedBy: string;
  changeReason: string;
}

export interface Evidence {
  id: string;
  researchJobId: string;
  workspaceId: string;
  sourceId: string;
  category: ResearchCategory;
  claim: string;
  supportingText: string;
  sourceUrl: string;
  sourceTitle: string;
  retrievedAt: string;
  createdAt?: string;
  evidenceType: EvidenceType;
  confidence: ConfidenceLevel;
  normalizedValue?: string;
  version?: number;
  history?: EvidenceVersionEntry[];
  isVerified?: boolean;
  verificationStatus?: EvidenceVerificationStatus;
  verificationRationale?: string;
  contentIntegritySha256?: string;
  claimType?: 'VERBATIM_FACT' | 'INFERRED_SYNTHESIS' | 'PRICING_QUOTE' | 'ANNOUNCEMENT';
  reviewStatus?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'FLAGGED';
  reviewNotes?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  providerId?: string;
  licenseTag?: string;
  attributionText?: string;
  confidenceBasis?:
    | 'REGULATORY_FILING'
    | 'OFFICIAL_STATISTICS'
    | 'DIRECT_PRIMARY_EXCERPT'
    | 'COMMUNITY_SIGNAL'
    | 'CALCULATED_ESTIMATE'
    | 'AI_SYNTHESIS'
    | 'MISSING_INFORMATION';
  retrievalCostUsd?: number;
  entityIdentity?: string;
  geographicScope?: string;
  sourcePublicationDate?: string;
  originalUnits?: string;
  originalCurrency?: string;
  numericalValue?: number;
  dataFreshness?: string;
  contentHash?: string;
  confidenceMethodology?: string;
  canonicalHash?: string;
  duplicateOfId?: string;
  sourceTrustScore?: number;
  freshnessScore?: number;
}

export type ConflictClassification = 'CONCURRENT_CONTRADICTION' | 'TEMPORAL_STATE_CHANGE' | 'AMBIGUOUS_SCOPE';

export interface ConflictItem {
  id: string;
  researchJobId: string;
  workspaceId: string;
  category: ResearchCategory;
  description: string;
  severity: ConflictSeverity;
  status: ConflictStatus;
  classification?: ConflictClassification;
  timeSpanHours?: number;
  winningSourceReason?: string;
  conflictingValues: {
    sourceId: string;
    sourceUrl: string;
    sourceTitle: string;
    value: string;
    evidenceId: string;
    retrievedAt?: string;
    sourceTrustScore?: number;
  }[];
  resolutionNotes?: string;
  detectedAt: string;
  resolvedAt?: string;
}

export interface Finding {
  id: string;
  researchJobId?: string;
  category: string;
  title: string;
  statement: string;
  type: 'COMPETITIVE' | 'AUDIENCE' | 'GAP' | 'RISK' | 'ADVANTAGE';
  confidence: ConfidenceLevel;
  evidenceIds: string[];
}

export interface Opportunity {
  id: string;
  title: string;
  description: string;
  impact: 'HIGH' | 'MEDIUM' | 'LOW';
  recommendedAction: string;
  evidenceIds: string[];
}

export interface IntelligenceReport {
  id: string;
  researchJobId: string;
  workspaceId: string;
  competitiveLandscape: string;
  audienceSignals: string[];
  messagingPatterns: string[];
  positioningGaps: string[];
  marketOpportunities: Opportunity[];
  potentialDifferentiators: string[];
  findings: Finding[];
  risks: string[];
  generatedAt: string;
}

export type FunnelStage = 'AWARENESS' | 'CONSIDERATION' | 'CONVERSION' | 'RETENTION';

export interface TargetPersona {
  role: string;
  title?: string;
  situation: string;
  pain: string;
  desiredOutcome: string;
  objections: string[];
  trigger: string;
  decisionCriteria: string[];
}

export interface StrategicAngle {
  id: string;
  name: string;
  description: string;
  evidenceStrength: number; // 0-5
  audienceRelevance: number; // 0-5
  differentiation: number; // 0-5
  businessImpact: number; // 0-5
  rationale: string;
  isRecommended: boolean;
  isSelected: boolean;
}

export interface MessageArchitecture {
  coreMessage: string;
  supportingMessages: {
    index?: number;
    headline?: string;
    title?: string;
    description?: string;
    message?: string;
    evidenceReferenceIds: string[];
  }[];
  proofPoints: {
    claim: string;
    sourceUrl: string;
    evidenceId: string;
    metric?: string;
  }[];
  callToAction?: string;
  cta?: string;
}

export interface ChallengeStrategyItem {
  id: string;
  risk: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  objection: string;
  evidenceBackedCounter: string;
  mitigation: string;
}

export interface QualityReviewScorecard {
  overallScore: number; // 0-10
  dimensions: {
    strategicAlignment: number; // 0-10
    audienceRelevance: number; // 0-10
    specificity: number; // 0-10
    evidenceGrounding: number; // 0-10
    originality: number; // 0-10
    clarity: number; // 0-10
    conversionPotential: number; // 0-10
    channelFit: number; // 0-10
  };
  strengths: string[];
  issues: string[];
  suggestedImprovements: string[];
  reviewedAt: string;
  evaluationMode?: 'AI_AUDITED' | 'DETERMINISTIC_FALLBACK' | 'SKIPPED_BUDGET';
  evaluationNote?: string;
  evaluatorModel?: string;
}

export interface ValidationReport {
  status?: 'PASS' | 'WARNING' | 'BLOCKED';
  factualityScore?: number; // 0-100
  unsupportedClaimsCount?: number;
  checks?: {
    name: string;
    status: 'PASS' | 'WARNING' | 'FAIL';
    message: string;
  }[];
  isValid?: boolean;
  score?: number;
  issues?: ValidationIssue[];
  validatedAt?: string;
}

export interface CampaignBrief {
  id: string;
  researchJobId: string;
  jobId?: string;
  workspaceId: string;
  title?: string;
  businessName?: string;
  funnelStage?: FunnelStage;
  executiveSummary?: string;
  objective?: string;
  audience?: string;
  targetAudience?: string;
  coreProblem?: string;
  competitiveInsights?: string;
  positioning?: string;
  campaignAngle?: string;
  strategicAngle?: string;
  primaryMessage?: string;
  coreMessage?: string;
  supportingMessages?: string[];
  proofPoints?: any[];
  channels?: string[];
  callToAction?: string;
  evidenceCount?: number;
  targetPersona?: TargetPersona;
  strategicAngles?: StrategicAngle[];
  messageArchitecture?: MessageArchitecture;
  challengeStrategy?: ChallengeStrategyItem[];
  qualityReview?: QualityReviewScorecard;
  validationReport?: ValidationReport;
  recommendedChannels?: string[];
  contentStrategy?: string;
  recommendations?: string[];
  risks?: string[];
  evidenceReferences?: {
    evidenceId?: string;
    claim: string;
    sourceUrl: string;
    category?: string;
  }[];
  confidence?: ConfidenceLevel;
  confidenceScore?: number;
  confidenceExplanation?: string;
  limitations?: string;
  generatedAt?: string;
  createdAt?: string;
  updatedAt?: string;
  status?: 'DRAFT' | 'IN_REVIEW' | 'APPROVED' | 'REJECTED' | 'READY_FOR_EXECUTION' | 'ARCHIVED' | string;
  reviewNotes?: string;
  approvedAt?: string;
  approvedBy?: string;
}

export interface LinkedInPostVariant {
  id: string;
  type: 'THOUGHT_LEADERSHIP' | 'TACTICAL' | 'PRODUCT_LED';
  title: string;
  hook: string;
  opening?: string;
  body: string; // 150-300 words
  cta: string;
  evidenceReferences: string[];
  qualityScore: number;
  wordCount: number;
}

export interface LinkedInAsset {
  hook: string;
  body: string;
  cta: string;
  variants?: LinkedInPostVariant[];
  selectedVariantType?: 'THOUGHT_LEADERSHIP' | 'TACTICAL' | 'PRODUCT_LED';
}

export interface EmailMessageItem {
  id: string;
  sequenceStep: number;
  subject: string;
  previewText: string;
  greeting: string;
  body: string; // 150+ words
  cta: string;
  evidenceReferences: string[];
  qualityScore: number;
}

export interface EmailAsset {
  subject: string;
  previewText: string;
  body: string;
  cta: string;
  sequenceName?: string;
  emails?: EmailMessageItem[];
}

export interface SEOAsset {
  topic: string;
  searchIntent: string; // Commercial / Informational / Transactional
  primaryKeyword: string;
  secondaryKeywords: string[];
  suggestedTitle?: string;
  metaDescription?: string;
  h1?: string;
  outline: string[];
  keyQuestions?: string[];
  internalLinking?: string[];
  cta?: string;
  evidenceRequirements?: string[];
}

export interface CampaignAsset {
  id: string;
  researchJobId: string;
  briefId?: string;
  workspaceId: string;
  channel: 'LINKEDIN' | 'EMAIL' | 'SEO';
  title: string;
  content: LinkedInAsset | EmailAsset | SEOAsset;
  evidenceReferences: string[];
  validationStatus: 'VALID' | 'WARNING' | 'INVALID';
  reviewStatus: 'PENDING' | 'APPROVED' | 'EDITED' | 'REJECTED';
  qualityScore?: number;
  notes?: string;
  generatedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ExecutionTask {
  id: string;
  researchJobId?: string;
  workspaceId: string;
  campaignId?: string;
  channel?: string;
  assigneeName?: string;
  assignedTo?: string;
  suggestedOwner?: string;
  title: string;
  description?: string;
  businessContext?: string;
  specificProblem?: string;
  recommendedAction?: string;
  expectedOutcome?: string;
  estimatedEffort?: string;
  dueDateRecommendation?: string;
  acceptanceCriteria?: string[];
  priority?: 'URGENT' | 'HIGH' | 'MEDIUM' | 'LOW';
  category?: 'POSITIONING' | 'CONTENT' | 'VERIFICATION' | 'DISTRIBUTION' | 'LANDING_PAGE' | string;
  status: 'PENDING' | 'TODO' | 'IN_PROGRESS' | 'COMPLETED';
  reason?: string;
  evidenceReference?: string;
  sourceEvidenceIds?: string[];
  evidenceGrounding?: string[];
  evidenceCount?: number;
  relatedCompetitorOrOpportunity?: string;
  parentCampaignId?: string;
  estimatedHours?: number;
  sourceOrigin?: string;
  decisionId?: string;
  decisionTitle?: string;
  createdAt: string;
  updatedAt?: string;
  completedAt?: string;
}

export interface ActionableTaskItem {
  title: string;
  description: string;
  businessContext?: string;
  specificProblem?: string;
  recommendedAction?: string;
  expectedOutcome?: string;
  estimatedEffort?: string;
  suggestedOwner?: string;
  dueDateRecommendation?: string;
  acceptanceCriteria?: string[];
  priority: 'URGENT' | 'HIGH' | 'MEDIUM' | 'LOW';
  category: 'POSITIONING' | 'CONTENT' | 'VERIFICATION' | 'DISTRIBUTION' | 'LANDING_PAGE';
  reason: string;
  evidenceReference?: string;
  sourceEvidenceIds?: string[];
  relatedCompetitorOrOpportunity?: string;
  parentCampaignId?: string;
  sourceNoteSnippet?: string;
  suggestedFrom?: string;
}

export interface WorkspaceMember {
  id: string;
  workspaceId: string;
  name: string;
  email: string;
  role: 'OWNER' | 'ADMIN' | 'GTM_STRATEGIST' | 'RESEARCHER' | 'CONTENT_LEAD' | 'REVIEWER';
  title?: string;
  avatarUrl?: string;
  avatarType?: AvatarType;
  avatarValue?: string;
  department?: string;
  joinedAt: string;
}

export type ShareScope = 'FULL_DOSSIER' | 'EXECUTIVE_NOTES' | 'EVIDENCE_ONLY' | 'CAMPAIGN_BRIEF';
export type SharePermission = 'VIEW_ONLY' | 'CAN_COMMENT' | 'REVIEW_APPROVAL';

export interface ResearchShareLink {
  id: string;
  token: string;
  researchJobId: string;
  workspaceId: string;
  title: string;
  scope: ShareScope;
  permission: SharePermission;
  passwordProtected?: boolean;
  passwordHash?: string;
  passwordSalt?: string;
  expiresAt?: string;
  createdById: string;
  createdByName: string;
  createdAt: string;
  viewsCount: number;
  lastViewedAt?: string;
  isActive: boolean;
  shareUrl?: string;
}

export type ReviewTargetSection =
  | 'FULL_RESEARCH'
  | 'RESEARCH_NOTES'
  | 'COMPETITOR_EVIDENCE'
  | 'CAMPAIGN_BRIEF'
  | 'POSITIONING_STRATEGY'
  | 'MARKET_OPPORTUNITIES';

export type ReviewAssignmentStatus =
  | 'PENDING'
  | 'IN_REVIEW'
  | 'CHANGES_REQUESTED'
  | 'APPROVED';

export interface ResearchReviewAssignment {
  id: string;
  researchJobId: string;
  workspaceId: string;
  targetSection: ReviewTargetSection;
  noteContextSnippet?: string;
  assignedToMemberId: string;
  assignedToName: string;
  assignedToEmail: string;
  assignedToAvatar?: string;
  assignedToRole?: string;
  assignedByMemberId: string;
  assignedByName: string;
  priority: 'URGENT' | 'HIGH' | 'MEDIUM' | 'LOW';
  dueDate?: string;
  instructions: string;
  status: ReviewAssignmentStatus;
  reviewerFeedback?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditEvent {
  id: string;
  workspaceId: string;
  researchJobId?: string;
  eventType:
    | 'workspace_created'
    | 'research_created'
    | 'research_started'
    | 'source_started'
    | 'source_completed'
    | 'source_failed'
    | 'evidence_created'
    | 'conflict_detected'
    | 'intelligence_generated'
    | 'campaign_generated'
    | 'validation_passed'
    | 'validation_failed'
    | 'review_started'
    | 'approved'
    | 'rejected'
    | 'campaign_approved'
    | 'campaign_rejected'
    | 'evidence_updated'
    | 'task_created'
    | 'task_completed'
    | 'share_link_created'
    | 'review_assigned'
    | 'review_status_updated'
    | 'ai_routing_started'
    | 'ai_model_selected'
    | 'ai_model_failed'
    | 'ai_fallback'
    | 'ai_generation_success'
    | 'ai_validation_failed'
    | 'ai_repair'
    | 'ai_run_completed'
    | 'competitor_change_detected'
    | 'SYSTEM_EVENT';
  timestamp: string;
  summary: string;
  action?: string;
  details?: Record<string, any>;
}

export interface ResearchJob {
  id: string;
  workspaceId: string;
  businessName: string;
  businessDescription: string;
  campaignObjective: string;
  targetAudience: string;
  competitorUrls: string[];
  additionalUrls?: string[];
  researchDepth?: 'quick' | 'detailed' | 'deep';
  status: JobStatus;
  currentStage?: ResearchStageKey;
  stages?: ResearchStageState[];
  currentStepMessage?: string;
  progressPercent: number;
  sourcesCount: number;
  evidenceCount: number;
  conflictsCount: number;
  tasksCount?: number;
  isDemo?: boolean;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  durationMs?: number;
  deadlineAt?: string;
  lastHeartbeatAt?: string;
  cancelRequested?: boolean;
  pauseRequested?: boolean;
  isStalled?: boolean;
  tokenBudget?: number;
  tokensUsed?: number;
  executionLockToken?: string;
  lockExpiresAt?: string;
  retryCount?: number;
  errorMessage?: string;
  briefId?: string;
  intelligenceId?: string;
  isArchived?: boolean;
  scheduleId?: string;
  templateId?: string;
  parentJobId?: string;
  healthScore?: number;
  healthReasons?: string[];
  createdBy?: string;
}

export interface ValidationIssue {
  stage: 'INPUT' | 'SOURCE' | 'EVIDENCE' | 'AI_OUTPUT' | 'CAMPAIGN' | 'APPROVAL';
  severity: 'CRITICAL' | 'WARNING';
  message: string;
  field?: string;
  remedy?: string;
}

export interface EvaluationCase {
  id: string;
  code: string; // TC01 .. TC12
  name: string;
  description: string;
  input: {
    businessName: string;
    businessDescription: string;
    campaignObjective: string;
    targetAudience: string;
    competitorUrls: string[];
    additionalUrls?: string[];
  };
  expectedBehavior: string;
  failureCategoryExpected?: string;
}

export interface EvaluationRun {
  id: string;
  caseId: string;
  caseCode: string;
  caseName: string;
  runAt: string;
  actualBehavior: string;
  pass: boolean;
  scores: {
    accuracy: number; // 0-5
    evidenceTraceability: number; // 0-5
    completeness: number; // 0-5
    actionability: number; // 0-5
    sourceCoverage: number; // 0-5
    humanUsability: number; // 0-5
  };
  qualityScore: number; // 0-100%
  latencyMs: number;
  humanInterventionsCount: number;
  failureCategory?: string;
  notes: string;
  jobId?: string;
}

export interface BaselineMetric {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  baselineTimeMinutes: number;
  baselineManualSteps: number;
  baselineHumanInterventions: number;
  baselineQualityScore: number;
  aiTimeMinutes: number;
  aiHumanInterventions: number;
  aiQualityScore: number;
  sourceCoveragePercent: number;
  lastUpdated: string;
}

export type SearchCategoryType = 'all' | 'research' | 'campaign' | 'task' | 'evidence';

export interface SearchResultItem {
  id: string;
  type: 'research' | 'campaign' | 'task' | 'evidence';
  title: string;
  subtitle: string;
  snippet?: string;
  jobId?: string;
  badge?: string;
  badgeVariant?: 'blue' | 'emerald' | 'amber' | 'purple' | 'zinc';
  timestamp?: string;
  metadata?: Record<string, any>;
}

export interface SearchResponse {
  query: string;
  total: number;
  results: SearchResultItem[];
}

export interface ExecutiveSummaryResult {
  paragraph: string;
  keySignals: string[];
  strategicImplication: string;
  confidenceScore: number;
  evidenceItemsAnalyzed: number;
  jobCountAnalyzed: number;
  generatedAt: string;
  model: string;
  sourceDomains: string[];
}

// ----------------------------------------------------
// AI Multi-Model Orchestration & Health Types
// ----------------------------------------------------
export type AITaskType =
  | 'RESEARCH_EXTRACTION'
  | 'EVIDENCE_NORMALIZATION'
  | 'CONFLICT_ANALYSIS'
  | 'INTELLIGENCE_SYNTHESIS'
  | 'CAMPAIGN_STRATEGY'
  | 'CONTENT_GENERATION'
  | 'EXECUTIVE_SUMMARY'
  | 'TASK_IDENTIFICATION'
  | 'VALIDATION'
  | 'EVALUATION'
  | 'QUALITY_EVALUATION'
  | 'STRUCTURED_REPAIR'
  | 'EXTRACTION'
  | 'SYNTHESIS'
  | 'GENERAL_MARKET_ANALYSIS'
  | 'COMPETITOR_SYNTHESIS'
  | 'COMPLEX_REASONING'
  | 'FAST_CLASSIFICATION'
  | 'AGENT_PLANNING'
  | 'TOOL_ORCHESTRATION'
  | 'RESEARCH_SUMMARIZATION'
  | 'VISION_ANALYSIS'
  | 'EMBEDDING_GENERATION'
  | 'SEMANTIC_RERANKING'
  | 'CUSTOMER_CLUSTERING'
  | 'PRODUCT_GAP_ANALYSIS';

export type FailureCategory =
  | 'RATE_LIMIT'
  | 'TIMEOUT'
  | 'PROVIDER_UNAVAILABLE'
  | 'MODEL_UNAVAILABLE'
  | 'CONTEXT_TOO_LARGE'
  | 'INVALID_RESPONSE'
  | 'SCHEMA_FAILURE'
  | 'CONTENT_REFUSAL'
  | 'NETWORK_ERROR'
  | 'UNKNOWN';

export type ModelHealthStatus = 'HEALTHY' | 'DEGRADED' | 'QUARANTINED' | 'OFFLINE';
export type AIRoutingMode = 'FREE_ONLY' | 'BALANCED' | 'CUSTOM';

export type OpenRouterModelCategory =
  | 'GENERAL_AGENT'
  | 'EMBEDDING'
  | 'RERANKING'
  | 'VISION_MULTIMODAL'
  | 'GEMMA'
  | 'DECISIONS'
  | 'TOOL_CALLING';

export type OpenRouterEndpointType = 'CHAT' | 'EMBEDDINGS' | 'RERANK' | 'DECISIONS';

export type OpenRouterAvailabilityStatus =
  | 'VALIDATED'
  | 'CATALOG_ONLY'
  | 'RATE_LIMITED'
  | 'UNSUPPORTED'
  | 'DISABLED'
  | 'UNVERIFIED';

export interface ModelCapabilityProfile {
  id: string;
  name: string;
  provider: 'openrouter' | 'gemini' | 'openai' | 'anthropic' | 'bansos' | 'dl_new' | 'heuristic';
  canonicalId?: string;
  isAlias?: boolean;
  aliasTarget?: string;
  category?: OpenRouterModelCategory;
  endpointType?: OpenRouterEndpointType;
  inputModalities?: string[];
  outputModalities?: string[];
  supportsStructuredOutput: boolean;
  structuredOutputVerified?: boolean;
  supportsJsonSchema: boolean;
  supportsToolCalling?: boolean;
  toolCallingVerified?: boolean;
  supportsStreaming?: boolean;
  embeddingDimension?: number;
  maxOutputTokens?: number;
  contextWindow: number;
  reasoningLevel: 'HIGH' | 'MEDIUM' | 'BASIC' | 'NONE';
  free: boolean;
  health: ModelHealthStatus;
  availabilityStatus?: OpenRouterAvailabilityStatus;
  productionEligible?: boolean;
  enabled?: boolean;
  quarantinedUntil?: string;
  lastHealthCheck: string;
  consecutiveFailures: number;
  totalRequests: number;
  totalSuccesses: number;
  totalFailures?: number;
  reliabilityScore?: number | null;
  avgLatencyMs: number;
  pricing: {
    prompt: number;
    completion: number;
  };
  strengths: string[];
  taskSuitability?: string[];
  compatibilityNotes?: string;
  lastError?: string;
  recentErrors?: { timestamp: string; category: string; message: string }[];
}

export interface AIRun {
  id: string;
  workspaceId: string;
  taskType: AITaskType;
  provider: string;
  model: string;
  attempt: number;
  status: 'SUCCESS' | 'FALLBACK_SUCCESS' | 'FAILED' | 'REPAIRED';
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
  fallbackUsed: boolean;
  fallbackChain: string[];
  failureCategory?: FailureCategory;
  validationStatus: 'VALID' | 'WARNING' | 'REPAIRED' | 'INVALID';
  promptSummary?: string;
  errorMessage?: string;
  aiMode?: 'MANAGED' | 'BYOK';
  requestedProvider?: string;
  credentialRef?: string;
  completedAt?: string;
  createdAt: string;
}

export interface AIHealthStatus {
  overallStatus: 'HEALTHY' | 'DEGRADED' | 'OFFLINE';
  openRouterStatus: 'CONNECTED' | 'DEGRADED' | 'OFFLINE' | 'UNCONFIGURED';
  geminiStatus: 'CONNECTED' | 'DEGRADED' | 'OFFLINE' | 'UNCONFIGURED';
  routingMode: AIRoutingMode;
  freeModelCount: number;
  healthyFreeModelCount: number;
  quarantinedModelCount: number;
  lastCatalogSync: string;
  models: ModelCapabilityProfile[];
  recentRuns: AIRun[];
  testMode: {
    failureInjectionEnabled: boolean;
    simulatedFailureType?: FailureCategory;
  };
}

// ----------------------------------------------------
// SaaS Automation & Lifecycle Features
// ----------------------------------------------------
export interface SavedResearchTemplate {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  defaultObjective: string;
  targetAudience: string;
  sourceUrls: string[];
  researchCategories: ResearchCategory[];
  createdBy: string;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
  runCount?: number;
}

export type ScheduleFrequency = 'DAILY' | 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY';

export interface ResearchSchedule {
  id: string;
  workspaceId: string;
  name: string;
  frequency: ScheduleFrequency;
  businessName: string;
  businessDescription: string;
  campaignObjective: string;
  targetAudience: string;
  sourceUrls: string[];
  researchCategories: ResearchCategory[];
  isActive: boolean;
  lastRunAt?: string;
  nextRunAt: string;
  lastJobId?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export type NotificationType =
  | 'RESEARCH_COMPLETED'
  | 'RESEARCH_PARTIAL'
  | 'RESEARCH_FAILED'
  | 'CONFLICT_DETECTED'
  | 'REVIEW_REQUIRED'
  | 'CAMPAIGN_READY'
  | 'SOURCE_UNAVAILABLE'
  | 'EVALUATION_COMPLETED'
  | 'MEMBER_ROLE_CHANGED'
  | 'QUOTA_ALERT';

export interface NotificationItem {
  id: string;
  workspaceId: string;
  userId?: string;
  title: string;
  message: string;
  type: NotificationType;
  isRead: boolean;
  createdAt: string;
  linkUrl?: string;
  jobId?: string;
  metadata?: Record<string, any>;
}

export type ChangeSignificance = 'NOISE' | 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface CompetitiveChangeItem {
  id: string;
  workspaceId: string;
  sourceUrl: string;
  sourceTitle: string;
  category: ResearchCategory;
  changeType: 'PRICING' | 'FEATURE' | 'POSITIONING' | 'CTA' | 'MESSAGING' | 'CONTENT';
  beforeSnippet: string;
  afterSnippet: string;
  changeDescription: string;
  significance: ChangeSignificance;
  confidence: ConfidenceLevel;
  detectedAt: string;
  previousJobId?: string;
  currentJobId?: string;
  explanation?: string;
  suggestedAction?: string;
  isActioned?: boolean;
  actionedAt?: string;
}

export interface SourceHealthRecord {
  sourceUrl: string;
  domain: string;
  status: 'HEALTHY' | 'DEGRADED' | 'UNAVAILABLE';
  lastSuccessfulFetch?: string;
  lastFailedFetch?: string;
  successRatePercent: number;
  avgLatencyMs: number;
  consecutiveFailures: number;
  lastChangedAt?: string;
  failureReason?: string;
  totalFetches: number;
}

export interface ResearchHealthSummary {
  score: number; // 0-100
  status: 'OPTIMAL' | 'GOOD' | 'ATTENTION_NEEDED' | 'CRITICAL';
  factors: {
    label: string;
    impact: 'POSITIVE' | 'NEUTRAL' | 'NEGATIVE';
    description: string;
    weight: number;
  }[];
  calculatedAt: string;
}

export interface UsageMetrics {
  workspaceId: string;
  planTier: 'FREE' | 'PRO' | 'TEAM';
  jobsUsed: number;
  jobsLimit: number;
  sourcesUsed: number;
  sourcesLimit: number;
  aiRunsUsed: number;
  aiRunsLimit: number;
  evidenceCreated: number;
  campaignsGenerated: number;
  activeMembersCount: number;
  membersLimit: number;
}

export interface ApprovalDecisionRecord {
  id: string;
  workspaceId: string;
  resourceType: 'CAMPAIGN' | 'ASSET' | 'EVIDENCE' | 'CONFLICT';
  resourceId: string;
  decision: 'APPROVED' | 'REJECTED' | 'EDITED' | 'FLAGGED';
  originalContent?: any;
  editedContent?: any;
  reason?: string;
  reviewedBy: string;
  reviewedByName: string;
  reviewedAt: string;
}

export interface RedTeamAnalysis {
  id: string;
  researchJobId: string;
  competitorName: string;
  counterAttackAngle: string;
  anticipatedDefensiveMoves: string[];
  vulnerabilityScore: number; // 0-100 (higher = more exposed)
  vulnerabilityLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  vulnerabilityReasons: string[];
  preemptiveCountermeasures: string[];
  salesObjectionTalkTracks: {
    objection: string;
    verifiedRebuttal: string;
    evidenceProofPoint: string;
  }[];
  generatedAt: string;
}

export interface CompetitorBattlecard {
  id: string;
  competitorName: string;
  targetAudience: string;
  summary: string;
  competitorStrengths: string[];
  competitorWeaknesses: string[];
  ourDifferentiators: string[];
  killShotQuestions: string[];
  pricingComparisonSummary: string;
  landminesToAvoid: string[];
  evidenceIds: string[];
  generatedAt: string;
}

export interface MatrixCompetitorPoint {
  id: string;
  name: string;
  x: number; // 0 to 100
  y: number; // 0 to 100
  quadrant: 'Leaders' | 'Challengers' | 'Niche' | 'Visionaries';
  notes: string;
  keyAdvantage: string;
  evidenceCount: number;
}

export interface PerceptualMatrixData {
  xAxisLabel: string;
  yAxisLabel: string;
  points: MatrixCompetitorPoint[];
  whiteSpaceGaps: {
    title: string;
    coordinates: { x: number; y: number };
    opportunityDescription: string;
    recommendedProductAngle: string;
  }[];
}

// ==========================================
// WAR ROOM — STRATEGIC INTELLIGENCE TYPES
// ==========================================

export type WarRoomRolePerspective = 'all' | 'executive' | 'product' | 'marketing' | 'sales';

export type CompetitorTier = 'TIER_1' | 'TIER_2' | 'TIER_3';
export type CompetitorCategory = 'DIRECT' | 'INDIRECT' | 'EMERGING' | 'INCUMBENT' | 'POTENTIAL_ENTRANT';
export type CompetitorStatus = 'CONFIRMED' | 'DISCOVERED' | 'REJECTED';

export type MoveType =
  | 'PRICING'
  | 'FEATURE'
  | 'POSITIONING'
  | 'GTM'
  | 'MESSAGING'
  | 'HIRING'
  | 'EXECUTIVE'
  | 'M_AND_A';

export type ProductGapClassification =
  | 'TABLE_STAKES'
  | 'COMPETITIVE_PARITY'
  | 'DIFFERENTIATOR'
  | 'COMMODITIZED';

export type RecommendationAction = 'BUILD' | 'BUY' | 'PARTNER' | 'TEST' | 'IGNORE';

export interface MarketModel {
  id: string;
  workspaceId: string;
  marketCategory: string;
  targetCustomers: string;
  strategicGoal: string;
  knownCompetitors: string[];
  keyDifferentiators: string[];
  status: 'ACTIVE' | 'ARCHIVED';
  createdAt: string;
  updatedAt: string;
}

export interface WarRoomCompetitor {
  id: string;
  workspaceId: string;
  name: string;
  website: string;
  tier: CompetitorTier;
  category: CompetitorCategory;
  status: CompetitorStatus;
  sourceConfidence: number; // 0-100
  evidenceIds: string[];
  strengths: string[];
  weaknesses: string[];
  pricingModel: string;
  positioningSummary: string;
  lastCrawledAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MoveWhyThisMatters {
  strategicImplication: string;
  competitorIntent: string;
  likelyNextMoves: string[];
  ourVulnerability: string;
  recommendedResponse: string;
}

export interface CompetitorMove {
  id: string;
  workspaceId: string;
  competitorId: string;
  competitorName: string;
  moveType: MoveType;
  significance: ChangeSignificance;
  title: string;
  description: string;
  whyThisMatters: MoveWhyThisMatters;
  sourceUrl: string;
  evidenceSnippet: string;
  detectedAt: string;
  isAddressed?: boolean;
}

export interface ProductGap {
  id: string;
  workspaceId: string;
  featureName: string;
  category: string;
  classification: ProductGapClassification;
  ourStatus: 'HAVE' | 'PARTIAL' | 'LACK';
  competitorCoverage: {
    competitorId: string;
    competitorName: string;
    hasCapability: boolean;
    details?: string;
  }[];
  customerDemandScore: number; // 1-10
  competitiveUrgencyScore: number; // 1-10
  differentiationScore: number; // 1-10
  strategicImpactScore: number; // 1-10
  complexityScore: number; // 1-10
  riskScore: number; // 1-10
  evidenceStrengthScore: number; // 1-10
  buildPriorityScore: number; // Calculated score
  recommendationAction: RecommendationAction;
  whyNotBuild: string;
  doNothingScenario: string;
  evidenceIds: string[];
  createdAt: string;
}

export interface CustomerDemandSignal {
  id: string;
  workspaceId: string;
  clusterTitle: string;
  painPoint: string;
  customerRole: string;
  frequencyCount: number;
  urgency: 'HIGH' | 'MEDIUM' | 'LOW';
  rawQuotes: {
    quote: string;
    source: string;
    date: string;
  }[];
  competitorWeaknessRef?: string;
  createdAt: string;
}

export interface MarketOpportunity {
  id: string;
  workspaceId: string;
  title: string;
  category: 'WHITESPACE' | 'UNDERSERVED_SEGMENT' | 'COMPETITOR_VULNERABILITY' | 'PRICING_MISALIGNMENT';
  description: string;
  evidenceIds: string[];
  expectedImpact: string;
  difficulty: 'LOW' | 'MEDIUM' | 'HIGH';
  confidenceScore: number; // 0-100
  targetSegment?: string;
  problemSeverity?: 'ACUTE_CRITICAL' | 'FREQUENT_PAIN' | 'MODERATE_FRICTION';
  currentWorkaround?: string;
  competitorAlternatives?: string[];
  unmetNeed?: string;
  willingnessToPayEvidence?: string;
  estimatedCostToDeliver?: string;
  distributionChannel?: string;
  keyRisks?: string[];
  falsificationCriteria?: string;
  cheapestValidationExperiment?: string;
  experimentLaunched?: boolean;
  experimentId?: string;
  campaignCreated?: boolean;
  campaignId?: string;
  createdAt: string;
}

export interface MarketThreat {
  id: string;
  workspaceId: string;
  title: string;
  competitorId?: string;
  competitorName?: string;
  threatLevel: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  description: string;
  leadingIndicators: string[];
  defensiveCountermeasure: string;
  taskCreated?: boolean;
  taskId?: string;
  createdAt: string;
}

export interface WarRoomRecommendation {
  id: string;
  workspaceId: string;
  title: string;
  type: 'FACT' | 'INFERENCE' | 'FORECAST' | 'RECOMMENDATION';
  actionType: 'GTM_CAMPAIGN' | 'PRODUCT_FEATURE' | 'DEFENSIVE_TASK' | 'EXPERIMENT' | 'STRATEGIC_PIVOT';
  priority: 'P1' | 'P2' | 'P3';
  rationale: string;
  whatIfWeDoNothing: string;
  whyThisCouldFail: string;
  metricToEvaluate: string;
  confidence: number; // 0-100
  status: 'PROPOSED' | 'APPROVED' | 'REJECTED' | 'IMPLEMENTED';
  evidenceIds: string[];
  targetSegment?: string;
  keyAssumptions?: string[];
  estimatedEffort?: 'DAYS' | 'WEEKS' | 'MONTH';
  dependencies?: string[];
  reconsiderationConditions?: string;
  suggestedExperiment?: string;
  taskId?: string;
  campaignId?: string;
  experimentId?: string;
  createdAt: string;
}

export interface ScenarioSimulation {
  id: string;
  workspaceId: string;
  scenarioTitle: string;
  triggerDescription: string;
  competitorName?: string;
  firstOrderEffects: string[];
  secondOrderEffects: string[];
  recommendedHedges: string[];
  confidenceScore: number;
  simulatedAt: string;
}

export interface StrategicDecision {
  id: string;
  workspaceId: string;
  recommendationId?: string;
  recommendationTitle?: string;
  title: string;
  decisionType: 'APPROVE' | 'REJECT' | 'MODIFIED' | 'EXPERIMENT_LAUNCH';
  rationale: string;
  decidedBy: string;
  decidedByName: string;
  decidedAt: string;
  targetOutcome: string;
  actualOutcome?: string;
  outcomeEvaluatedAt?: string;
  learningNotes?: string;
  status: 'PENDING_EVALUATION' | 'SUCCESS' | 'MIXED' | 'FAILED';
  taskId?: string;
  campaignId?: string;
  experimentId?: string;
  changeItemId?: string;
  tasksCompleted?: number;
  tasksTotal?: number;
  executionProgress?: number; // 0-100
}

export interface StrategicExperiment {
  id: string;
  workspaceId: string;
  title: string;
  hypothesis: string;
  metric: string;
  baselineValue: string;
  targetValue: string;
  durationWeeks: number;
  status: 'PLANNED' | 'RUNNING' | 'CONCLUDED';
  resultSummary?: string;
  createdAt: string;
}

export interface CompanyScorecard {
  id: string;
  workspaceId: string;
  strengths: string[];
  weaknesses: string[];
  defensibilityRating: 'LOW' | 'MODERATE' | 'STRONG' | 'MOAT';
  moatScore: number; // 0-100
  competitiveAdvantages: string[];
  criticalVulnerabilities: string[];
  evidenceGroundingCount: number;
  calculatedAt: string;
}

export interface MarketGraphNode {
  id: string;
  label: string;
  type: 'COMPETITOR' | 'CAPABILITY' | 'MOVE' | 'SIGNAL' | 'OPPORTUNITY' | 'THREAT' | 'EVIDENCE' | 'OUR_PRODUCT';
  category?: string;
  significance?: string;
  data?: any;
}

export interface MarketGraphLink {
  source: string;
  target: string;
  relationship: string;
}

export interface MarketKnowledgeGraph {
  nodes: MarketGraphNode[];
  links: MarketGraphLink[];
}

export interface ExecutiveBrief {
  workspaceId: string;
  generatedDate: string;
  statusSummary: string;
  topDevelopments: string[];
  topRisks: string[];
  topOpportunities: string[];
  noChangeDetected: boolean;
  recommendedActions: string[];
}

export interface WarRoomOverviewResponse {
  marketModel: MarketModel | null;
  pulse: {
    healthStatus: 'HEALTHY' | 'NEEDS_ATTENTION' | 'CRITICAL';
    lastUpdated: string;
    evidenceFreshnessPercent: number;
    competitorCoverageCount: number;
    topPriorityTitle: string;
    topThreatTitle: string;
    biggestOpportunityTitle: string;
  };
  competitors: WarRoomCompetitor[];
  recentMoves: CompetitorMove[];
  productGaps: ProductGap[];
  demandSignals: CustomerDemandSignal[];
  opportunities: MarketOpportunity[];
  threats: MarketThreat[];
  recommendations: WarRoomRecommendation[];
  scorecard: CompanyScorecard | null;
  executiveBrief: ExecutiveBrief | null;
}

// ==========================================
// DEEP COMPANY INTELLIGENCE & DIGITAL FOOTPRINT
// ==========================================

export type BusinessModelType =
  | 'B2B'
  | 'B2C'
  | 'B2B2C'
  | 'MARKETPLACE'
  | 'SAAS'
  | 'SERVICES'
  | 'OPEN_SOURCE'
  | 'OTHER';

export type CompanyStage = 'IDEA' | 'PRE_LAUNCH' | 'LAUNCHED' | 'GROWING' | 'ESTABLISHED';

export interface CompanyProfile {
  id: string;
  workspaceId: string;
  companyName: string;
  website: string;
  tagline?: string;
  description: string;
  industry: string;
  subcategory?: string;
  businessModel?: BusinessModelType;
  stage?: CompanyStage;
  marketsServed: string[];
  companySize?: string;
  primaryObjective: string;
  customerSegments: string[];
  lastAnalyzedAt?: string;
  profileInitialized?: boolean;
  profileCompleteness: number; // 0-100 computed strictly from user-supplied fields
  completenessBreakdown?: Array<{
    field: string;
    label: string;
    weight: number;
    populated: boolean;
    source: 'USER_SUPPLIED' | 'EMPTY';
  }>;
  evidenceCoverage?: number; // 0-100 % of claims tied to retrieved source snippets
  verificationCoverage?: number; // 0-100 % of claims corroborated across sources or user-confirmed
  sourceConnectivity?: number; // 0-100 % of connected digital properties reachable & audited
  researchFreshness?: {
    status: 'FRESH' | 'AGING' | 'STALE' | 'NONE';
    lastRetrievedAt?: string;
  };
  missingFields?: string[];
  createdAt: string;
  updatedAt: string;
}

export type DigitalPropertyCategory =
  | 'OFFICIAL_WEBSITE'
  | 'PRICING_PAGE'
  | 'PRODUCT_PAGE'
  | 'ABOUT_PAGE'
  | 'DOCS_HELP'
  | 'BLOG_NEWS'
  | 'CASE_STUDIES'
  | 'CAREERS'
  | 'LINKEDIN_COMPANY'
  | 'FOUNDER_PROFILE'
  | 'TWITTER_X'
  | 'GITHUB'
  | 'PRODUCT_HUNT'
  | 'PUBLIC_REVIEWS'
  | 'APP_STORE'
  | 'INVESTOR_NEWS'
  | 'OTHER';

export type DigitalConnectionStatus =
  | 'DISCOVERED'
  | 'AWAITING_ANALYSIS'
  | 'CRAWLING'
  | 'CONNECTED'
  | 'ACCESS_RESTRICTED'
  | 'FAILED'
  | 'PUBLIC_ACCESSIBLE';

export interface DigitalProperty {
  id: string;
  workspaceId: string;
  category: DigitalPropertyCategory;
  name: string;
  url: string;
  connectionType: 'PUBLIC_URL' | 'OAUTH' | 'DOCUMENT_UPLOAD';
  status: DigitalConnectionStatus;
  authStatus: 'NONE' | 'AUTHORIZED' | 'EXPIRED' | 'UNAUTHORIZED';
  lastCrawledAt?: string;
  lastHttpStatus?: number;
  errorMessage?: string;
  pageCount?: number;
  wordCount?: number;
  dataFreshness?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LeadershipProfile {
  id: string;
  workspaceId: string;
  name: string;
  role: string;
  profileUrl?: string;
  visionStatement?: string;
  strategicPriorities: string[];
  relevantExperience?: string;
  publicContentLinks: string[];
  isFounderStated: boolean; // Distinguishes founder's own words from AI inference
  createdAt: string;
  updatedAt: string;
}

export interface ProductDeepProfile {
  id: string;
  workspaceId: string;
  name: string;
  url?: string;
  corePurpose: string;
  mainFeatures: string[];
  intendedUsers: string[];
  problemsSolved: string[];
  currentWorkflow?: string;
  valueProposition: string;
  pricingAndPackaging?: string;
  limitations: string[];
  integrations: string[];
  technicalCapabilities: string[];
  maturity: 'BETA' | 'EARLY_ACCESS' | 'GA' | 'MATURE' | 'LEGACY';
  customerProofPoints: string[];
  currentAlternatives: string[];
  differentiators: string[];
  knownWeaknesses: string[];
  roadmapItems: string[];
  verificationStatus: 'DOCUMENTED' | 'USER_SUPPLIED' | 'UNKNOWN';
  createdAt: string;
  updatedAt: string;
}

export interface CustomerIntelligenceProfile {
  id: string;
  workspaceId: string;
  idealCustomerProfile: string;
  buyerPersonas: string[];
  coreJobsToBeDone: string[];
  purchaseTriggers: string[];
  commonObjections: string[];
  reasonsChooseAlternatives: string[];
  retentionReasons: string[];
  churnReasons: string[];
  salesChannels: string[];
  typicalSalesCycle?: string;
  evidenceWillingnessToPay?: string;
  authorizedFeedbackQuotes: {
    quote: string;
    source: string;
    date?: string;
  }[];
  createdAt: string;
  updatedAt: string;
}

export type EpistemicStatus =
  | 'WHAT_WE_KNOW'
  | 'COMPANY_STATED'
  | 'INDEPENDENTLY_CONFIRMED'
  | 'AI_INFERRED'
  | 'UNCERTAIN'
  | 'MISSING';

export interface FactEntry {
  id: string;
  claim: string;
  category: string;
  epistemicStatus: EpistemicStatus;
  sourceUrl?: string;
  sourceTitle?: string;
  supportingQuote?: string;
  confidenceScore: number; // 0-100
  isUserVerified: boolean;
  userCorrection?: string;
  timestamp: string;
}

export interface InaccessibleSourceEntry {
  url: string;
  reason: string;
  recommendedAlternative: string;
}

export interface ConfirmationEntry {
  id: string;
  question: string;
  impactOnAnalysis: string;
  currentInference: string;
  options?: string[];
  resolved: boolean;
  userResponse?: string;
}

export interface BusinessIntelligenceProfile {
  workspaceId: string;
  companyName: string;
  website: string;
  whatWeKnow: FactEntry[];
  whatCompanySaysAboutItself: FactEntry[];
  whatIndependentSourcesConfirm: FactEntry[];
  whatWeInferred: FactEntry[];
  whatIsUncertain: FactEntry[];
  whatIsMissing: FactEntry[];
  sourcesInaccessible: InaccessibleSourceEntry[];
  requiresUserConfirmation: ConfirmationEntry[];
  completenessScore: number; // 0-100
  lastRefreshedAt: string;
  changeSummarySinceLastCrawl?: string[];
}

export interface UserFactCorrection {
  id: string;
  workspaceId: string;
  factId: string;
  originalText: string;
  correctedText: string;
  correctedBy: string;
  timestamp: string;
  status: 'ACTIVE' | 'REVOKED';
}

export interface CrawlPageRecord {
  url: string;
  title: string;
  category: string;
  httpStatus: number;
  wordCount: number;
  sha256Hash: string;
  status: 'SUCCESS' | 'SKIPPED_DUPLICATE' | 'SKIPPED_ROBOTS' | 'FAILED';
  failureReason?: string;
  crawledAt: string;
}

export interface DeepCrawlJob {
  id: string;
  workspaceId: string;
  rootUrl: string;
  status: 'PENDING' | 'DISCOVERING' | 'CRAWLING' | 'ANALYZING' | 'COMPLETED' | 'PARTIAL' | 'FAILED';
  pagesDiscovered: number;
  pagesAnalyzed: number;
  pagesSkipped: number;
  pagesFailed: number;
  maxPageBudget: number;
  maxDepth: number;
  crawlInventory: CrawlPageRecord[];
  startedAt: string;
  completedAt?: string;
  errorMessage?: string;
}

// ---------------------------------------------------------------------------
// SaaS Monetization, Razorpay Billing & Subscription Entitlements
// ---------------------------------------------------------------------------

export type SubscriptionTier = 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS' | 'ENTERPRISE';
export type AIMode = 'MANAGED' | 'BYOK';
export type BillingInterval = 'MONTHLY' | 'YEARLY';
export type SubscriptionStatus =
  | 'ACTIVE'
  | 'TRIALING'
  | 'PAST_DUE'
  | 'CANCELED'
  | 'UNPAID'
  | 'EXPIRED';

export interface PlanQuotas {
  monthlyResearchRuns: number; // e.g., 2 (Free), 10 (Starter), 50 (Pro), 500 (Business)
  monthlyCompetitorCrawls: number; // e.g., 5 (Free), 25 (Starter), 100 (Pro), 500 (Business)
  monthlyAITokens: number; // For Managed mode (0 / unlimited in BYOK)
  maxConcurrentJobs: number;
  maxCompetitorUniverse: number;
  warRoomAccess: boolean;
  exportReports: boolean;
  byokAllowed: boolean;
  priorityRouting: boolean;
  customIntegrations: boolean;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  tier: SubscriptionTier;
  aiMode: AIMode;
  monthlyPriceINR: number;
  yearlyPriceINR: number; // Discounted (e.g. ~10 months price for 12 months)
  description: string;
  features: string[];
  quotas: PlanQuotas;
  highlighted?: boolean;
  badge?: string;
}

export interface UserSubscription {
  id: string;
  workspaceId: string;
  userId: string;
  planId: string;
  tier: SubscriptionTier;
  aiMode: AIMode;
  interval: BillingInterval;
  status: SubscriptionStatus;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  razorpaySubscriptionId?: string;
  razorpayPaymentId?: string;
  razorpayOrderId?: string;
  lastPaymentAmountINR?: number;
  createdAt: string;
  updatedAt: string;
}

export interface QuotaUsageRecord {
  workspaceId: string;
  periodMonth: string; // YYYY-MM
  researchRunsUsed: number;
  competitorCrawlsUsed: number;
  aiTokensUsed: number;
  lastUpdated: string;
}

export interface BillingOrder {
  id: string;
  workspaceId: string;
  userId: string;
  planId: string;
  tier: SubscriptionTier;
  aiMode: AIMode;
  interval: BillingInterval;
  amountINR: number;
  currency: 'INR';
  razorpayOrderId: string;
  receipt: string;
  status: 'CREATED' | 'PAID' | 'FAILED' | 'EXPIRED';
  notes: Record<string, string>;
  createdAt: string;
  paidAt?: string;
}

export interface BillingTransaction {
  id: string;
  orderId: string;
  workspaceId: string;
  userId: string;
  planId: string;
  amountINR: number;
  currency: 'INR';
  razorpayPaymentId: string;
  razorpayOrderId: string;
  status: 'SUCCESS' | 'FAILED' | 'REFUNDED';
  method?: string;
  email?: string;
  contact?: string;
  errorDescription?: string;
  createdAt: string;
}

export interface WebhookEventRecord {
  id: string;
  eventId: string;
  eventType: string;
  payload: Record<string, any>;
  processed: boolean;
  processedAt: string;
  error?: string;
}

// ---------------------------------------------------------------------------
// Enterprise-Grade BYOK (Bring Your Own Key) & AI Gateway
// ---------------------------------------------------------------------------

export type AIProviderType = 'OPENROUTER' | 'GEMINI' | 'OPENAI' | 'ANTHROPIC' | 'BANSOS' | 'DL_NEW';

export interface BYOKKeyRecord {
  id: string;
  workspaceId: string;
  provider: AIProviderType;
  encryptedKey: string; // AES-256-GCM iv:authTag:ciphertext
  keyMask: string; // e.g. "sk-proj-...8a12"
  preferredModel?: string;
  isActive: boolean;
  isValidated: boolean;
  lastValidatedAt?: string;
  lastError?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BYOKPublicSummary {
  provider: AIProviderType;
  keyMask: string;
  preferredModel?: string;
  isActive: boolean;
  isValidated: boolean;
  lastValidatedAt?: string;
  lastError?: string;
}

export interface WorkspaceAIConfig {
  workspaceId: string;
  mode: AIMode; // 'MANAGED' | 'BYOK'
  activeProvider: AIProviderType;
  activeModel?: string;
  strictBYOKOnly: boolean; // Never fallback to platform keys if BYOK fails
  lastTestedAt?: string;
  updatedAt: string;
}

// ============================================================================
// PROPRIETARY MOAT ARCHITECTURE: RIG, TMM, EIE, ODE, DIL & BENCHMARK TYPES
// ============================================================================

export type RIGEpistemicStatus = 'FACT' | 'INFERENCE' | 'HYPOTHESIS';

export type RIGEntityType =
  | 'COMPANY'
  | 'COMPETITOR'
  | 'PRODUCT'
  | 'FEATURE'
  | 'PRICING_PLAN'
  | 'CUSTOMER_SEGMENT'
  | 'MARKET'
  | 'TECHNOLOGY'
  | 'PAIN_PROBLEM'
  | 'RISK'
  | 'INDUSTRY_TREND'
  | 'PRICING_CHANGE'
  | 'PRODUCT_LAUNCH'
  | 'PARTNERSHIP'
  | 'HIRING_SIGNAL'
  | 'FUNDING_SIGNAL'
  | 'TECHNOLOGY_CHANGE'
  | 'OPPORTUNITY'
  | 'THREAT'
  | 'EVIDENCE_SOURCE'
  | 'CLAIM'
  | 'DECISION'
  | 'ACTION'
  | 'OUTCOME';

export type RIGRelationType =
  | 'COMPETES_WITH'
  | 'OFFERS_PRODUCT'
  | 'HAS_FEATURE'
  | 'HAS_PRICING_PLAN'
  | 'TARGETS_SEGMENT'
  | 'OPERATES_IN'
  | 'OPERATES_IN_MARKET'
  | 'USES_TECHNOLOGY'
  | 'ADDRESSES_PROBLEM'
  | 'PARTNERS_WITH'
  | 'AFFECTS_SEGMENT'
  | 'EXPERIENCED_CHANGE'
  | 'SUPPORTED_BY'
  | 'SUPPORTS_CLAIM'
  | 'CONTRADICTS'
  | 'CONTRADICTS_CLAIM'
  | 'CHANGED_OVER_TIME'
  | 'SUPERSEDES'
  | 'DUPLICATE_OF'
  | 'DERIVES_OPPORTUNITY'
  | 'POSES_THREAT'
  | 'INFORMED_DECISION'
  | 'EXECUTED_ACTION'
  | 'PRODUCED_OUTCOME'
  | 'RELATES_TO';

export interface IntelligenceEntityNode {
  id: string;
  workspaceId: string;
  entityType: RIGEntityType;
  canonicalKey: string;
  label: string;
  summary: string;
  attributes: Record<string, any>;
  epistemicStatus: RIGEpistemicStatus;
  confidenceScore: number; // Heuristic confidence 0-100 (NOT statistical probability)
  confidenceBand: ConfidenceLevel;
  firstObservedAt: string;
  lastObservedAt: string;
  lastVerifiedAt: string;
  sourceIds: string[];
  evidenceIds: string[];
  aliases: string[];
  observationCount: number;
  freshnessScore: number; // 0-100 decay score
  isStale: boolean;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface IntelligenceEdge {
  id: string;
  workspaceId: string;
  sourceNodeId: string;
  targetNodeId: string;
  relationType: RIGRelationType;
  weight: number; // 0-1
  epistemicStatus: RIGEpistemicStatus;
  confidenceScore: number; // Heuristic 0-100
  supportingEvidenceIds: string[];
  observationId?: string;
  metadata?: Record<string, any>;
  firstObservedAt: string;
  lastObservedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface MarketObservation {
  id: string;
  workspaceId: string;
  entityNodeId: string;
  entityLabel: string;
  entityType: RIGEntityType;
  fieldChanged: string;
  previousState: any;
  newState: any;
  changeSummary: string;
  sourceId?: string;
  sourceUrl?: string;
  sourceTitle?: string;
  evidenceId?: string;
  firstObservedAt: string;
  publishedAt?: string;
  lastVerifiedAt: string;
  confidenceScore: number;
  epistemicStatus: RIGEpistemicStatus;
  verificationState: 'OBSERVED' | 'VERIFIED' | 'SUPERSEDED' | 'DISPUTED';
  recordedAt: string;
}

export type SourceAuthorityType =
  | 'FIRST_PARTY_VENDOR'
  | 'PRICING_OR_DOCS'
  | 'NEWS_OR_PR'
  | 'USER_REVIEW'
  | 'SOCIAL_DISCUSSION'
  | 'AI_INFERENCE'
  | 'UNKNOWN';

export interface SourceQualityProfile {
  id: string;
  workspaceId: string;
  domain: string;
  sourceType: SourceAuthorityType;
  baseTrustScore: number; // 0-100 heuristic score
  verificationCount: number;
  conflictCount: number;
  conflictRate: number; // 0-1
  avgFreshnessDays: number;
  lastAuditedAt: string;
}

export interface KnowledgeGapItem {
  id: string;
  workspaceId: string;
  relatedEntityId?: string;
  relatedEntityLabel?: string;
  topic: string;
  gapDescription: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  epistemicImpact: string;
  recommendedVerificationQuery: string;
  status: 'OPEN' | 'RESOLVED';
  detectedAt: string;
  resolvedAt?: string;
}

export interface EvidenceQualityEvaluation {
  totalEvidence: number;
  uniqueClaimsCount: number;
  duplicatesCollapsedCount: number;
  verifiedCount: number;
  staleCount: number;
  avgTrustScore: number;
  avgFreshnessScore: number;
  conflictBreakdown: {
    concurrentContradictions: number;
    temporalStateChanges: number;
    ambiguousScopes: number;
    resolvedCount: number;
  };
  knowledgeGaps: KnowledgeGapItem[];
  sourceProfiles: SourceQualityProfile[];
}

export interface CompetitorHistoryComparison {
  competitorId: string;
  competitorName: string;
  entityNodeId?: string;
  fromTimestamp: string;
  toTimestamp: string;
  totalObservations: number;
  changedFields: {
    field: string;
    previousValue: any;
    currentValue: any;
    observedAt: string;
    sourceUrl?: string;
    confidenceScore: number;
  }[];
  recentMoves: CompetitorMove[];
  timeline: MarketObservation[];
}

export interface StructuredOpportunityBrief {
  id: string;
  workspaceId: string;
  title: string;
  category: MarketOpportunity['category'];
  epistemicStatus: RIGEpistemicStatus;
  confidenceScore: number; // Heuristic score 0-100
  observedFacts: string[];
  analyticalInferences: string[];
  unvalidatedHypotheses: string[];
  missingInformation: string[];
  supportingNodeIds: string[];
  supportingEvidenceIds: string[];
  targetSegment: string;
  problemSeverity: 'ACUTE_CRITICAL' | 'FREQUENT_PAIN' | 'MODERATE_FRICTION';
  cheapestValidationExperiment: string;
  falsificationCriteria: string;
  generatedAt: string;
}

export interface OutcomeRetrievalMatch {
  decisionId: string;
  title: string;
  decisionType: StrategicDecision['decisionType'];
  status: StrategicDecision['status'];
  targetOutcome: string;
  actualOutcome: string;
  learningNotes?: string;
  similarityScore: number; // 0-1
  matchedTerms: string[];
  confidenceAdjustment: number; // -20 to +15 heuristic adjustment
  outcomeDeltaScore: number; // -1 to +1 (-1 failed, 0 mixed, +1 exceeded/succeeded)
  decidedAt: string;
  outcomeEvaluatedAt?: string;
}

export interface RankedSignalItem {
  id: string;
  title: string;
  competitorName: string;
  changeType: string;
  significance: ChangeSignificance;
  noveltyScore: number; // 0-100
  sourceQualityScore: number; // 0-100
  evidenceStrengthScore: number; // 0-100
  recencyScore: number; // 0-100
  objectiveRelevanceScore: number; // 0-100
  compositeRankScore: number; // Weighted heuristic 0-100
  isNoiseFiltered: boolean;
  detectedAt: string;
  sourceUrl: string;
}

export interface IntelligenceCenterOverview {
  workspaceId: string;
  workspaceName: string;
  measuredAt: string;
  compoundingMetrics: {
    entitiesCount: number;
    edgesCount: number;
    observationsCount: number;
    sourcesCount: number;
    uniqueClaimsCount: number;
    duplicatesCollapsedCount: number;
    openKnowledgeGapsCount: number;
    unresolvedConflictsCount: number;
    evaluatedDecisionsCount: number;
    successfulDecisionsCount: number;
    avgConfidenceScore: number;
    avgFreshnessScore: number;
    evidenceGroundedRatio: number; // 0-100
  };
  graph: {
    nodes: IntelligenceEntityNode[];
    edges: IntelligenceEdge[];
  };
  recentTimeline: MarketObservation[];
  evidenceQuality: EvidenceQualityEvaluation;
  structuredOpportunities: StructuredOpportunityBrief[];
  decisionIntelligence: {
    totalDecisions: number;
    evaluatedDecisions: number;
    successCount: number;
    mixedCount: number;
    failedCount: number;
    avgOutcomeDeltaScore: number;
    topLessons: OutcomeRetrievalMatch[];
    activeFeedbackPrompts: string[];
  };
  rankedSignals: RankedSignalItem[];
}

export interface MoatBenchmarkMetrics {
  runId: string;
  executedAt: string;
  datasetSize: number;
  extractionProvenanceAccuracy: number; // 0-1
  duplicateDetectionPrecision: number; // 0-1
  duplicateDetectionRecall: number; // 0-1
  contradictionDetectionAccuracy: number; // 0-1
  temporalShiftClassificationAccuracy: number; // 0-1
  entityResolutionAccuracy: number; // 0-1
  outcomeRetrievalRelevanceAt3: number; // 0-1
  signalNoiseFilteringAccuracy: number; // 0-1
  overallCompositeScore: number; // 0-100
  caseResults: {
    caseId: string;
    category: string;
    description: string;
    passed: boolean;
    expected: string;
    actual: string;
  }[];
  methodologyNotes: string[];
}

// ============================================================================
// BANSOS.GRATIS MULTI-MODEL AI PROVIDER, QUOTA & BENCHMARK TYPES
// ============================================================================

export type BansosCircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface BansosModelCapabilities {
  basicText: boolean;
  jsonMode: boolean;
  reasoning: boolean;
  longContext: boolean;
  streaming: boolean;
}

export interface BansosModelBenchmarkReport {
  modelId: string;
  testedAt: string;
  operational: boolean;
  available: boolean;
  authPassed: boolean;
  basicTextPassed: boolean;
  jsonPassed: boolean;
  reasoningPassed: boolean;
  longContextPassed: boolean;
  streamingSupported: boolean;
  avgLatencyMs: number;
  lastInputTokens?: number;
  lastOutputTokens?: number;
  lastTotalTokens?: number;
  lastError?: string;
}

export interface BansosModelProfile {
  id: string;
  label: string;
  provider: 'bansos';
  status: 'OPERATIONAL' | 'UNTESTED' | 'DEGRADED' | 'UNAVAILABLE';
  circuitState: BansosCircuitState;
  circuitOpenUntil?: string;
  recommendedRoles: string[];
  avgLatencyMs: number;
  totalRequests: number;
  totalFailures: number;
  failureRate: number; // 0-1
  consecutiveFailures: number;
  lastSuccessfulTest?: string;
  lastError?: string;
  capabilities: BansosModelCapabilities;
  lastBenchmark?: BansosModelBenchmarkReport;
}

export interface BansosProviderConfig {
  workspaceId: string;
  enabled: boolean;
  preferredModel: string;
  modelPriority: string[];
  taskRouting: Partial<Record<AITaskType, string[]>>;
  perModelTimeoutMs: number;
  maxRetriesPerModel: number;
  rpmLimit: number;
  weeklyQuotaLimitTokens: number;
  quotaAlertThresholdPercent: number;
  updatedAt: string;
}

export interface BansosUsageEntry {
  timestamp: string;
  workspaceId: string;
  userId: string;
  modelId: string;
  taskType: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimated: boolean;
  success: boolean;
  latencyMs: number;
  errorCategory?: string;
}

export interface BansosUsageSummary {
  workspaceId: string;
  windowStartIso: string;
  windowEndIso: string;
  rpmCurrent: number;
  rpmLimit: number;
  workspaceWeeklyTokensUsed: number;
  weeklyQuotaLimitTokens: number;
  percentQuotaUsed: number;
  quotaAlertTriggered: boolean;
  requestsSucceeded: number;
  requestsFailed: number;
  estimatedCallsCount: number;
  exactUsageCallsCount: number;
  perUserUsage: {
    userId: string;
    totalTokens: number;
    requests: number;
  }[];
}

// ---------------------------------------------------------------------------
// dl.new OpenAI-Compatible Multi-Model Gateway Types
// ---------------------------------------------------------------------------
export type DlNewModelId =
  | 'deepseek/deepseek-v4.1-flash-1017'
  | 'moonshotai/kimi-k3.1-pro'
  | 'z-ai/glm-5.3-flash'
  | 'tencent/hy4-flash';

export interface DlNewModelMetadata {
  id: DlNewModelId;
  label: string;
  shortLabel: string;
  tierLabel: string;
  description: string;
  isDefault: boolean;
  recommendedTasks: string[];
}

export interface DlNewRateLimitState {
  modelId: string;
  paused: boolean;
  pausedAt?: string;
  resetAtUtc: string;
  message: string;
}

export interface DlNewStatusResponse {
  success: boolean;
  configured: boolean;
  hasEnvKey: boolean;
  hasByokKey: boolean;
  byokMask?: string;
  baseUrl: string;
  defaultModel: DlNewModelId;
  activeModel: string;
  models: DlNewModelMetadata[];
  rateLimitStates: DlNewRateLimitState[];
  nextMondayResetUtc: string;
}

// ---------------------------------------------------------------------------
// OpenRouter Multi-Model Infrastructure, RAG Embeddings & Control Center Types
// ---------------------------------------------------------------------------
export interface OpenRouterControlConfig {
  scopeId: string; // 'GLOBAL' or workspaceId
  freeModelFirst: boolean;
  allowPaidInference: boolean;
  maxConcurrency: number;
  defaultTimeoutMs: number;
  dailyQuotaRequests: number;
  monthlyQuotaRequests: number;
  activeEmbeddingModel: string;
  activeRerankModel: string;
  disabledModels: string[];
  preferredTaskModels: Partial<Record<AITaskType, string[]>>;
  fallbackOrder: string[];
  updatedAt: string;
}

export interface OpenRouterUsageEntry {
  id: string;
  timestamp: string;
  workspaceId: string;
  userId: string;
  modelId: string;
  canonicalId?: string;
  endpointType: OpenRouterEndpointType;
  taskType: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  billingSource: 'PLATFORM_FREE' | 'PLATFORM_PAID' | 'BYOK';
  success: boolean;
  latencyMs: number;
  errorCategory?: string;
  errorMessage?: string;
}

export interface OpenRouterUsageSummary {
  workspaceId: string;
  dailyRequests: number;
  dailyQuotaLimit: number;
  monthlyRequests: number;
  monthlyQuotaLimit: number;
  totalTokens: number;
  totalSuccesses: number;
  totalFailures: number;
  byokRequests: number;
  platformFreeRequests: number;
  platformPaidRequests: number;
  estimatedSpendUsd: number;
  perModelUsage: {
    modelId: string;
    requests: number;
    successRate: number | null;
    avgLatencyMs: number | null;
    tokens: number;
  }[];
  perUserUsage: {
    userId: string;
    requests: number;
    tokens: number;
  }[];
}

export interface VectorIndexChunk {
  id: string;
  workspaceId: string;
  sourceType: 'COMPANY_PROFILE' | 'COMPETITOR' | 'RESEARCH_SOURCE' | 'EVIDENCE' | 'FEEDBACK';
  entityId: string;
  title: string;
  content: string;
  sourceUrl?: string;
  embeddingModelId: string;
  embeddingDimension: number;
  indexVersion: string;
  vector: number[];
  metadata?: Record<string, any>;
  createdAt: string;
  updatedAt: string;
}

export interface RerankPassagesResult {
  modelUsed: string;
  rerankedVia: 'OPENROUTER_RERANK_API' | 'VECTOR_COSINE_FALLBACK';
  latencyMs: number;
  results: {
    chunkId: string;
    entityId: string;
    sourceType: VectorIndexChunk['sourceType'];
    title: string;
    content: string;
    sourceUrl?: string;
    vectorScore: number;
    rerankScore: number;
  }[];
}

export interface CollaborationWorkflowResult {
  success: boolean;
  workflowId: string;
  workspaceId: string;
  objective: string;
  degradedMode: boolean;
  stages: {
    stage: string;
    modelUsed: string;
    endpointType: OpenRouterEndpointType;
    status: 'COMPLETED' | 'SKIPPED' | 'FALLBACK' | 'FAILED';
    latencyMs: number;
    summary: string;
  }[];
  plan?: {
    subQuestions: string[];
    targetDimensions: string[];
  };
  extractedFacts: Array<{
    claim: string;
    category: string;
    sourceUrl: string;
    confidence: string;
    verifiedSource: boolean;
  }>;
  contradictions: Array<{
    topic: string;
    description: string;
    severity: 'HIGH' | 'MEDIUM' | 'LOW';
  }>;
  rerankedEvidenceCount: number;
  synthesis?: {
    executiveSummary: string;
    strategicRecommendations: string[];
    productGaps: string[];
    citedSourceUrls: string[];
  };
  totalLatencyMs: number;
}

export interface ZeroPaidPolicySnapshot {
  zeroPaidPolicyEnforced: boolean;
  paidLlmFallbackAllowed: boolean;
  geminiManagedFreeTierConfirmed: boolean;
  googleSearchGroundingAllowed: boolean;
  blockedAttemptCount: number;
  recentBlockedAttempts: Array<{
    timestamp: string;
    providerId: string;
    classification: string;
    reason: string;
  }>;
}

export interface FreeProviderRuntimeStatus {
  providerId: string;
  manifest: {
    providerId: string;
    name: string;
    category: string;
    protocol: string;
    priority: 'P0' | 'P1' | 'P2' | 'P3' | 'BLOCKED';
    zeroCostClassification: string;
    commercialUseApproved: boolean;
    commercialUseNotes: string;
    licenseTag: string;
    attributionRequired: boolean;
    attributionTemplate: string;
    creditCardRequired: boolean;
    requiresKey: boolean;
    requiredEnvVars: string[];
    allowedDomains: string[];
    docsUrl: string;
    capabilities: string[];
    mappedFeatures: string[];
    disabledReason?: string;
  };
  state: string;
  enabled: boolean;
  configured: boolean;
  lastTestedAt?: string;
  lastSuccessfulRequestAt?: string;
  lastError?: string;
  lastLatencyMs?: number;
  totalRequests: number;
  cachedHits: number;
  failedRequests: number;
  quota: {
    dailyUsed: number;
    dailyLimit: number;
    monthlyUsed: number;
    monthlyLimit: number;
    dailyRemaining: number;
    backoffUntil?: string;
    isEstimated: boolean;
  };
}

// ============================================================================
// PHASE 2A: COMPETITOR INTELLIGENCE DOSSIER, PRICING & COMPARISON MATRIX TYPES
// ============================================================================

export interface CompetitorPricingTier {
  tierName: string;
  priceText: string;
  numericAmount?: number;
  currency?: string;
  normalizedMonthlyUsd?: number;
  billingCycle: 'MONTHLY' | 'ANNUAL' | 'ONE_TIME' | 'CUSTOM' | 'FREE';
  contactSales: boolean;
  highlights: string[];
  sourceUrl: string;
  verbatimSnippet: string;
}

export interface CompetitorClaimItem {
  claim: string;
  sourceUrl: string;
  snippet: string;
  confidence: ConfidenceLevel;
}

export interface CompetitorOpportunityItem {
  title: string;
  rationale: string;
  category: 'Pricing' | 'Positioning' | 'Product Gap' | 'Distribution';
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  evidenceSourceUrl: string;
  recommendedAction: string;
}

export interface CompetitorHistoricalSnapshot {
  capturedAt: string;
  source: 'WEBSITE_CRAWL' | 'WAYBACK_CDX';
  url: string;
  archiveUrl?: string;
  contentHash?: string;
  pricingTierCount: number;
  summary: string;
  changedSincePrevious?: boolean;
}

export interface CompetitorDossier {
  id: string;
  workspaceId: string;
  competitorName: string;
  domain: string;
  canonicalUrl: string;
  identityResolution: {
    wikidataQid?: string;
    gleifLei?: string;
    secCik?: string;
    officialSummary?: string;
  };
  productsOffered: string[];
  pricingModel: 'FREEMIUM' | 'TIERED_SAAS' | 'ENTERPRISE_CUSTOM' | 'OPEN_SOURCE' | 'UNAVAILABLE';
  pricingAvailable: boolean;
  hasFreeTier: boolean;
  transparentPricing: boolean;
  startingMonthlyUsd?: number;
  pricingTiers: CompetitorPricingTier[];
  features: string[];
  targetSegments: string[];
  positioningHeadlines: string[];
  strengths: CompetitorClaimItem[];
  weaknessesOrGaps: CompetitorClaimItem[];
  opportunities: CompetitorOpportunityItem[];
  historicalSnapshots: CompetitorHistoricalSnapshot[];
  attributions: Array<{ providerId: string; licenseTag: string; attributionText: string; retrievedAt: string }>;
  limitations: string[];
  sourcePagesAnalyzed: Array<{ url: string; httpStatus: number; contentHash: string; retrievedAt: string }>;
  retrievalCostUsd: 0;
  createdAt: string;
  updatedAt: string;
}

export interface CompetitorComparisonMatrixRow {
  competitorId: string;
  competitorName: string;
  domain: string;
  pricingModel: CompetitorDossier['pricingModel'];
  hasFreeTier: boolean;
  transparentPricing: boolean;
  startingMonthlyUsd?: number;
  tierCount: number;
  topFeatures: string[];
  targetSegments: string[];
  topStrength?: string;
  topWeakness?: string;
  waybackSnapshotsCount: number;
  updatedAt: string;
}

// Phase 2B: Customer Intelligence & Pain-Point Clustering
export interface CustomerSignalItem {
  id: string;
  providerId: string;
  sourceUrl: string;
  title: string;
  excerpt: string;
  publishedAt?: string;
  sentiment: 'PAIN' | 'FEATURE_REQUEST' | 'POSITIVE' | 'NEUTRAL';
  engagementScore: number;
  attributionText: string;
  licenseTag: string;
}

export interface CustomerPainCluster {
  id: string;
  theme: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW';
  mentionCount: number;
  providers: string[];
  representativeClaims: Array<{ text: string; sourceUrl: string; providerId: string }>;
  biasNotice: string;
  recommendedAction: string;
}

export interface CustomerIntelligenceDossier {
  id: string;
  workspaceId: string;
  topic: string;
  signals: CustomerSignalItem[];
  clusters: CustomerPainCluster[];
  attributions: Array<{ providerId: string; licenseTag: string; attributionText: string; retrievedAt: string }>;
  biasSummary: string[];
  blockedSourcesNotice: string;
  limitations: string[];
  retrievalCostUsd: 0;
  createdAt: string;
  updatedAt: string;
}

// Phase 2C: Deterministic Market Sizing & Official Macro Intelligence
export interface MarketSizingFormulaAudit {
  metric: 'TAM' | 'SAM' | 'SOM' | 'CAGR' | 'YOY';
  formulaExpression: string;
  inputsUsed: Record<string, string | number>;
  resultDisplay: string;
}

export interface MarketMacroBenchmark {
  providerId: string;
  indicatorTitle: string;
  regionCode: string;
  value: number;
  units: string;
  period: string;
  sourceUrl: string;
  licenseTag: string;
  attributionText: string;
  aiUsagePolicy: 'ALLOWED_SYNTHESIS' | 'PROHIBITED_DETERMINISTIC_ONLY';
}

export interface MarketSizingReport {
  id: string;
  workspaceId: string;
  marketName: string;
  regionCodes: string[];
  currency: string;
  fxRateToUsd: number;
  totalAccounts: number;
  annualAcvNative: number;
  annualAcvUsd: number;
  addressablePct: number;
  targetSharePct: number;
  tamUsd: number;
  samUsd: number;
  somUsd: number;
  baselineAnnualRevenueUsd?: number;
  targetEndRevenueUsd?: number;
  horizonYears: number;
  cagrPct: number;
  yoyGrowthPct?: number;
  projectionSeries: Array<{ year: number; somProjectedUsd: number; appliedAnnualGrowthPct: number }>;
  formulaAudits: MarketSizingFormulaAudit[];
  macroBenchmarks: MarketMacroBenchmark[];
  attributions: Array<{ providerId: string; licenseTag: string; attributionText: string; retrievedAt: string }>;
  limitations: string[];
  llmTokensUsed: 0;
  retrievalCostUsd: 0;
  createdAt: string;
  updatedAt: string;
}

// Phase 2D: Continuous Monitoring Targets & Bounded Sweep Results
export type MonitoringTargetType = 'PRICING_PAGE' | 'CHANGELOG_RSS' | 'DOCS_PAGE' | 'NEWS_QUERY' | 'FILING_FEED';

export interface MonitoringTargetItem {
  id: string;
  workspaceId: string;
  targetType: MonitoringTargetType;
  targetUrl: string;
  label?: string;
  cadenceMinutes: number;
  nextRunAt: string;
  etag?: string;
  lastModified?: string;
  lastContentSha256?: string;
  lastExtractedSnippet?: string;
  lastStatus: 'PENDING' | 'BASELINE' | 'UNCHANGED' | 'CHANGED' | 'UNAVAILABLE' | 'SSRF_BLOCKED';
  failureStreak: number;
  createdAt: string;
  updatedAt: string;
}

export interface MonitorSweepSummary {
  scanned: number;
  changed: number;
  unchanged: number;
  blockedOrFailed: number;
  durationMs: number;
  results: Array<{
    targetId: string;
    targetUrl: string;
    diffStatus: MonitoringTargetItem['lastStatus'];
    changeItemId?: string;
    reason?: string;
  }>;
}

// Phase 3: Autonomous Business Intelligence Agents & Orchestration
export type AutonomousResearchMode = 'QUICK' | 'STANDARD' | 'DEEP';

export type AutonomousAgentId =
  | 'market_intelligence'
  | 'competitor_intelligence'
  | 'customer_intelligence'
  | 'technology_intelligence'
  | 'opportunity_discovery'
  | 'evidence_verification'
  | 'strategic_decision'
  | 'execution_planning'
  | 'monitoring'
  | 'intelligence_synthesis';

export type AutonomousRunStatus =
  | 'QUEUED'
  | 'PLANNING'
  | 'RUNNING'
  | 'COMPLETED'
  | 'PARTIAL'
  | 'CANCELLED'
  | 'FAILED';

export interface AutonomousModeBudget {
  mode: AutonomousResearchMode;
  maxConcurrency: number;
  maxExternalRequests: number;
  maxModelCalls: number;
  maxAgentTimeoutMs: number;
  maxTotalRunMs: number;
  depthLabel: string;
}

export interface AutonomousPlanStep {
  stepId: string;
  agentId: AutonomousAgentId;
  agentLabel: string;
  pillar: 'UNDERSTAND' | 'DISCOVER' | 'DECIDE' | 'EXECUTE';
  dependsOn: string[];
  targetProviders: string[];
  status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'SKIPPED' | 'FAILED' | 'CANCELLED';
  reusedFromMemory: boolean;
  externalCallsMade: number;
  modelCallsMade: number;
  durationMs?: number;
  summary?: string;
  error?: string;
}

export interface AutonomousPlan {
  intent:
    | 'COMPETITOR_BENCHMARK'
    | 'MARKET_EXPANSION'
    | 'PRODUCT_LAUNCH_GTM'
    | 'CUSTOMER_PAIN_DISCOVERY'
    | 'TECH_STACK_ECOSYSTEM'
    | 'STRATEGIC_AUDIT';
  companyOrTopic: string;
  industry: string;
  geographyCodes: string[];
  targetAudience: string;
  competitorUrls: string[];
  requiredInformation: string[];
  budget: AutonomousModeBudget;
  steps: AutonomousPlanStep[];
}

export interface AutonomousEvidenceItem {
  id: string;
  agentId: AutonomousAgentId;
  providerId: string;
  title: string;
  claim: string;
  sourceUrl: string;
  licenseTag: string;
  attributionText: string;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW';
  reusedFromMemory: boolean;
  observedAt: string;
  aiUsagePolicy: 'ALLOWED_SYNTHESIS' | 'PROHIBITED_DETERMINISTIC_ONLY';
}

export interface AutonomousVerificationFinding {
  totalClaimsEvaluated: number;
  verifiedCount: number;
  duplicateCount: number;
  unsupportedClaims: Array<{ claim: string; reason: string }>;
  contradictoryPairs: Array<{ topic: string; claimA: string; claimB: string; severity: string }>;
  outdatedWarnings: string[];
  missingInformation: string[];
  overallTrustScore: number;
}

export interface AutonomousStrategicAlternative {
  id: string;
  title: string;
  recommendedPriority: 'HIGH' | 'MEDIUM' | 'LOW';
  rationale: string;
  tradeOffs: string[];
  assumptions: string[];
  supportingEvidenceIds: string[];
  nextStepAction: string;
  category: 'Pricing' | 'Product' | 'Positioning' | 'Content' | 'Campaign';
}

export interface AutonomousIntelligenceReport {
  executiveSummary: string;
  pillarUnderstand: {
    companyOrTopic: string;
    industry: string;
    geographyCodes: string[];
    targetAudience: string;
    macroHighlights: string[];
    decisionMemoryNotes: string[];
  };
  pillarDiscover: {
    competitorsAnalyzed: Array<{ name: string; domain: string; pricingModel: string; startingMonthlyUsd?: number }>;
    customerPainClusters: Array<{ theme: string; severity: string; mentionCount: number }>;
    technologySignals: Array<{ source: string; title: string; metricDisplay?: string; sourceUrl: string }>;
    opportunities: Array<{ title: string; rationale: string; priority: string; evidenceIds: string[] }>;
  };
  pillarDecide: {
    verification: AutonomousVerificationFinding;
    alternatives: AutonomousStrategicAlternative[];
  };
  pillarExecute: {
    createdTaskIds: string[];
    registeredMonitorIds: string[];
    recommendedCampaignAngle?: string;
    createdCampaignBriefId?: string;
  };
  limitations: string[];
  attributions: Array<{ providerId: string; licenseTag: string; attributionText: string }>;
}

export interface AutonomousRunRecord {
  id: string;
  workspaceId: string;
  objective: string;
  mode: AutonomousResearchMode;
  status: AutonomousRunStatus;
  idempotencyKey?: string;
  cancelled: boolean;
  progressPercent: number;
  plan: AutonomousPlan;
  evidence: AutonomousEvidenceItem[];
  reusedMemoryKeys: string[];
  externalRequestsUsed: number;
  modelCallsUsed: number;
  retrievalCostUsd: 0;
  limitations: string[];
  report?: AutonomousIntelligenceReport;
  error?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface WorkspaceMemorySummary {
  workspaceId: string;
  competitorDossiersCount: number;
  customerDossiersCount: number;
  marketReportsCount: number;
  evidenceCount: number;
  rigNodesCount: number;
  decisionOutcomesCount: number;
  activeTasksCount: number;
  changeAlertsCount: number;
  reusableMatches: Array<{ kind: string; id: string; title: string; updatedAt: string; similarity: number }>;
}

// --- Phase 4: Proprietary Compounding Intelligence Infrastructure Types ---

export type EpistemicLabel = 'OBSERVED_FACT' | 'ANALYTICAL_INFERENCE' | 'HYPOTHESIS' | 'FORECAST';

export interface TemporalObservationRecord {
  id: string;
  workspaceId: string;
  entityNodeId: string;
  entityType: RIGEntityType | string;
  canonicalEntityId: string;
  observationType: string;
  normalizedValue: Record<string, any>;
  summaryText: string;
  contentSha256: string;
  sourceProviderId: string;
  sourceUrl?: string;
  observedAt: string;
  effectiveDate?: string;
  geographicScope?: string;
  currency?: string;
  units?: string;
  confidenceBasis: string;
  extractionMethod: string;
  epistemicLabel: EpistemicLabel;
  supersededById?: string;
  licenseTag: string;
  retentionPolicy: 'PERSISTENT_WORKSPACE' | 'EPHEMERAL_NO_CACHE';
  aiUsagePolicy: 'ALLOWED_SYNTHESIS' | 'PROHIBITED_DETERMINISTIC_ONLY';
  createdAt: string;
}

export interface SourceReliabilityLedgerEntry {
  id: string;
  workspaceId: string;
  domainOrProvider: string;
  sourceType: SourceAuthorityType;
  reachabilityScore: number;
  freshnessScore: number;
  contradictionCount: number;
  correctionCount: number;
  verifiedClaimsCount: number;
  syndicatedCloneCount: number;
  compositeReliabilityScore: number;
  licenseTag: string;
  lastCheckedAt: string;
  updatedAt: string;
}

export type WorkspaceCorrectionTargetType =
  | 'ENTITY_MERGE'
  | 'ENTITY_SPLIT'
  | 'ALIAS_ADD'
  | 'FACT_OVERRIDE'
  | 'OPPORTUNITY_WEIGHTS'
  | 'WORKSPACE_CONTEXT';

export interface WorkspaceFactCorrectionRecord {
  id: string;
  workspaceId: string;
  targetType: WorkspaceCorrectionTargetType;
  targetKey: string;
  payload: Record<string, any>;
  createdByUserId?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type StrategicMoveKind =
  | 'TIER_ADDED'
  | 'TIER_REMOVED'
  | 'FREEMIUM_REMOVED'
  | 'FREEMIUM_ADDED'
  | 'ENTERPRISE_GATED'
  | 'PRICE_INCREASE'
  | 'PRICE_DECREASE'
  | 'POSITIONING_SHIFT'
  | 'FEATURE_EXPANSION';

export interface CompetitorEvolutionEvent {
  id: string;
  competitorId: string;
  competitorName: string;
  moveKind: StrategicMoveKind;
  observedAt: string;
  effectiveDate?: string;
  sourceUrl: string;
  observedFact: string;
  analyticalInterpretation: string;
  uncertaintyStatement: string;
  alternativeExplanations: string[];
  epistemicLabel: EpistemicLabel;
}

export interface CompetitorEvolutionSummary {
  competitorId: string;
  competitorName: string;
  domain: string;
  snapshotsCount: number;
  earliestObservedAt?: string;
  latestObservedAt?: string;
  events: CompetitorEvolutionEvent[];
  missingDataCaveats: string[];
}

export interface PainCategoryTrendItem {
  categoryKey: string;
  theme: string;
  totalMentions: number;
  recentWindowCount: number;
  priorWindowCount: number;
  trendDeltaPct: number;
  direction: 'ACCELERATING' | 'DECLINING' | 'STEADY' | 'INSUFFICIENT_HISTORY';
  sourceDiversityCount: number;
  sampleBiasNote: string;
}

export interface MarketTimeSeriesPoint {
  period: string;
  value: number;
  providerId: string;
  sourceUrl?: string;
}

export interface MarketEvolutionAnalysis {
  indicatorTitle: string;
  seriesLength: number;
  latestPeriod?: string;
  latestValue?: number;
  yoyPct: number | null;
  qoqPct: number | null;
  cagrPct: number | null;
  rollingAverage3: number | null;
  volatilityStdDev: number | null;
  trendDirection: 'UPWARD' | 'DOWNWARD' | 'FLAT' | 'INSUFFICIENT_DATA';
  structuralShiftDetected: boolean;
  structuralShiftReason?: string;
  dataBasisNote: string;
  points: MarketTimeSeriesPoint[];
}

export type IndustrySlug =
  | 'b2b_saas'
  | 'marketing_agencies'
  | 'd2c_ecommerce'
  | 'fintech'
  | 'healthcare_services'
  | 'edtech'
  | 'developer_tools'
  | 'ai_automation_services'
  | 'local_b2b_services'
  | 'digital_marketplaces';

export interface IndustryIntelligenceFramework {
  slug: IndustrySlug;
  name: string;
  priorityTier: 'PRIMARY_DEEP' | 'CORE_TEMPLATE';
  targetSegments: string[];
  pricingModels: string[];
  acquisitionChannels: string[];
  keyMetricsDefinition: string[];
  painThemes: string[];
  regulatoryAndComplianceChecks: string[];
  recommendedFreeProviders: string[];
  opportunityHeuristics: string[];
  knownBlindSpots: string[];
  benchmarkPolicyNote: string;
}

export interface OpportunityScoringWeights {
  customerDemandFrequency: number;
  problemSeverity: number;
  evidenceStrength: number;
  evidenceRecency: number;
  competitorWeaknessGap: number;
  marketGrowthMacro: number;
  executionFeasibility: number;
  strategicFit: number;
  regulatoryComplexityPenalty: number;
  uncertaintyPenalty: number;
}

export interface WeightedOpportunityScoreBreakdown {
  opportunityId: string;
  title: string;
  compositeScore: number; // 0-100 across available weighted dimensions
  completenessRatio: number; // 0-1 (fraction of positive dimensions with real data)
  availableDimensions: string[];
  missingDimensions: string[];
  dimensionScores: Record<string, number | null>;
  caveat: string;
}

export interface PredictiveEarlyWarningSignal {
  id: string;
  workspaceId: string;
  signalType: 'PRICING_INSTABILITY' | 'DEMAND_ACCELERATION' | 'MACRO_HEADWIND' | 'CONFLICT_SPIKE';
  epistemicLabel: 'FORECAST' | 'HYPOTHESIS';
  title: string;
  triggerCondition: string;
  directionalRange: string;
  uncertaintyNote: string;
  falsificationCriteria: string;
  supportingObservationIds: string[];
  createdAt: string;
}

export interface WorkspacePersonalizationProfile {
  workspaceId: string;
  industrySlug: IndustrySlug;
  companyName: string;
  targetGeography: string;
  primaryBuyerSegment: string;
  positioningStatement: string;
  riskTolerance: 'CONSERVATIVE' | 'BALANCED' | 'AGGRESSIVE';
  priorities: string[];
  opportunityWeights: OpportunityScoringWeights;
  updatedAt: string;
}

export interface WorkspaceGovernanceSummary {
  workspaceId: string;
  observationsCount: number;
  maxObservationsBudget: number;
  estimatedStorageBytes: number;
  syndicatedClonesSuppressed: number;
  ephemeralOnlyRecordsSkipped: number;
  aiProhibitedRecordsCount: number;
  providersBreakdown: Array<{
    providerId: string;
    count: number;
    licenseTag: string;
    retentionPolicy: string;
    aiUsagePolicy: string;
  }>;
  scaleProjections: Array<{
    workspaceCount: 10 | 100 | 1000;
    estimatedObservations: number;
    estimatedPostgresMb: number;
    neonFreeLimitMb: number;
    utilizationPct: number;
    recommendation: string;
  }>;
}

// --- Phase 5: Unified Business Intelligence Operating System Types ---

export type BiFeedCategory =
  | 'COMPETITOR_PRICING'
  | 'PRODUCT_LAUNCH'
  | 'FEATURE_CHANGE'
  | 'MARKET_INDICATOR'
  | 'CUSTOMER_TREND'
  | 'TECHNOLOGY_SIGNAL'
  | 'COMPANY_ANNOUNCEMENT'
  | 'OPPORTUNITY'
  | 'STRATEGIC_RISK'
  | 'EVIDENCE_CORRECTION'
  | 'RESEARCH_COMPLETE'
  | 'EXECUTION_MILESTONE';

export interface BiFeedEventRecord {
  id: string;
  workspaceId: string;
  category: BiFeedCategory;
  entityLabel: string;
  title: string;
  summary: string;
  sourceUrls: string[];
  significance: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  confidence: ConfidenceLevel;
  relevanceScore: number;
  recommendedAction?: string;
  contentSha256: string;
  effectiveDate?: string;
  observedAt: string;
  readAt?: string | null;
  createdAt: string;
}

export type BiWatchlistTargetType =
  | 'COMPANY'
  | 'COMPETITOR'
  | 'PRODUCT'
  | 'MARKET'
  | 'INDUSTRY'
  | 'TECHNOLOGY'
  | 'CUSTOMER_PROBLEM'
  | 'ECONOMIC_INDICATOR'
  | 'OPPORTUNITY';

export interface BiWatchlistRecord {
  id: string;
  workspaceId: string;
  targetType: BiWatchlistTargetType;
  targetKey: string;
  label: string;
  targetUrl?: string;
  cadenceMinutes: number;
  alertEnabled: boolean;
  lastCheckedAt?: string;
  lastSuccessAt?: string;
  status: 'ACTIVE' | 'PAUSED' | 'DEGRADED' | 'ON_DEMAND_ONLY';
  providerLimitation?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BiNlQueryResponse {
  query: string;
  intent: string;
  resolvedEntities: string[];
  answerSummary: string;
  epistemicLabel: 'OBSERVED_FACT' | 'ANALYTICAL_INFERENCE' | 'HYPOTHESIS';
  evidenceUsedCount: number;
  citations: Array<{ title: string; url: string; snippet: string; trustScore?: number }>;
  knowledgeGaps: string[];
  uncertaintyNote: string;
  recommendedNextSteps: Array<{ label: string; actionView: string; priority: 'HIGH' | 'MEDIUM' | 'LOW' }>;
  retrievalCostUsd: 0;
  llmCallsUsed: number;
}

export type ExecutiveReportKind =
  | 'EXECUTIVE_BRIEF'
  | 'COMPETITOR_INTELLIGENCE'
  | 'MARKET_OPPORTUNITY'
  | 'CUSTOMER_DEMAND'
  | 'STRATEGIC_RECOMMENDATION'
  | 'WEEKLY_DIGEST'
  | 'MONTHLY_REVIEW'
  | 'DECISION_EXECUTION_REVIEW';

export interface ExecutiveReportDocument {
  reportKind: ExecutiveReportKind;
  title: string;
  workspaceId: string;
  workspaceName: string;
  generatedAt: string;
  executiveSummary: string;
  keyFindings: Array<{ text: string; epistemicLabel: EpistemicLabel; sourceUrl?: string }>;
  historicalChanges: string[];
  strategicImplications: string[];
  recommendedActions: Array<{ title: string; priority: string; owner?: string }>;
  sources: Array<{ title: string; url: string; licenseTag?: string }>;
  dataLimitations: string[];
  hasSufficientData: boolean;
}







