import { z } from 'zod';
import { ZeroCostClassification } from '../../policy/zeroPaidPolicy';
import { ConfidenceLevel, EvidenceType, ResearchCategory } from '../../types';

export type ProviderIntegrationState =
  | 'DISCOVERED'
  | 'UNDER_REVIEW'
  | 'COMMERCIALLY_RESTRICTED'
  | 'BLOCKED'
  | 'APPROVED'
  | 'CONFIGURATION_REQUIRED'
  | 'CONFIGURED'
  | 'TESTING'
  | 'OPERATIONAL'
  | 'DEGRADED'
  | 'RATE_LIMITED'
  | 'QUOTA_EXHAUSTED'
  | 'DISABLED';

export type ProviderProtocol =
  | 'REST'
  | 'SDMX'
  | 'SPARQL'
  | 'RSS_ATOM'
  | 'MCP_STREAMABLE_HTTP'
  | 'CSV_IMPORT';

export type ProductStageMapping = 'UNDERSTAND' | 'DISCOVER' | 'DECIDE' | 'EXECUTE';

export interface ProviderRatePolicy {
  maxPerSecond: number;
  minIntervalMs?: number;
  dailyLimit: number;
  monthlyLimit: number;
  cacheTtlSeconds: number;
  negativeCacheTtlSeconds?: number;
  maxPayloadBytes?: number;
  requestTimeoutMs?: number;
  sharedPublicCachePermitted: boolean;
}

export interface FreeProviderManifest {
  providerId: string;
  name: string;
  category: string;
  protocol: ProviderProtocol;
  priority: 'P0' | 'P1' | 'P2' | 'P3' | 'BLOCKED';
  zeroCostClassification: ZeroCostClassification;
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
  mappedFeatures: ProductStageMapping[];
  ratePolicy: ProviderRatePolicy;
  disabledReason?: string;
}

export interface ProviderRuntimeStatus {
  providerId: string;
  manifest: FreeProviderManifest;
  state: ProviderIntegrationState;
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

export interface ProviderQueryContext {
  workspaceId: string;
  userId?: string;
  researchJobId?: string;
  capability: string;
  params: Record<string, any>;
  bypassCache?: boolean;
  allowStaleCache?: boolean;
  signal?: AbortSignal;
}

export type UnifiedEvidenceBasis =
  | 'REGULATORY_FILING'
  | 'OFFICIAL_STATISTICS'
  | 'DIRECT_PRIMARY_EXCERPT'
  | 'COMMUNITY_SIGNAL'
  | 'CALCULATED_ESTIMATE'
  | 'AI_SYNTHESIS'
  | 'MISSING_INFORMATION';

export interface UnifiedEvidenceObservation {
  evidenceId: string;
  workspaceId: string;
  researchJobId?: string;
  providerId: string;
  sourceUrl: string;
  sourceTitle: string;
  sourcePublicationDate?: string;
  retrievalTimestamp: string;
  entityIdentity?: string;
  geographicScope?: string;
  category: ResearchCategory;
  evidenceType: EvidenceType;
  confidence: ConfidenceLevel;
  claim: string;
  supportingText: string;
  numericalValue?: number;
  originalUnits?: string;
  originalCurrency?: string;
  normalizedValue?: string;
  dataFreshness: string;
  attribution: string;
  licenseRestrictions: string;
  contentHash: string;
  confidenceBasis: UnifiedEvidenceBasis;
  confidenceMethodology: string;
  retrievalCostUsd: 0;
}

export interface ProviderExecutionResult {
  ok: boolean;
  providerId: string;
  cached: boolean;
  stale: boolean;
  latencyMs: number;
  unavailableAtZeroCost?: boolean;
  observations: UnifiedEvidenceObservation[];
  rawSummary?: Record<string, any>;
  error?: string;
  errorCode?:
    | 'PROVIDER_DISABLED'
    | 'PROVIDER_NOT_FOUND'
    | 'CONFIGURATION_REQUIRED'
    | 'POLICY_BLOCKED_ZERO_PAID'
    | 'POLICY_BLOCKED_COMMERCIAL_RESTRICTION'
    | 'POLICY_BLOCKED_CREDIT_CARD_REQUIRED'
    | 'POLICY_BLOCKED_UNVERIFIED'
    | 'VALIDATION_ERROR'
    | 'SSRF_BLOCKED'
    | 'RATE_LIMITED'
    | 'QUOTA_EXHAUSTED_FREE_TIER'
    | 'UPSTREAM_ERROR'
    | 'TIMEOUT'
    | 'CIRCUIT_OPEN_DEGRADED'
    | 'MALFORMED_RESPONSE'
    | 'UNAVAILABLE_AT_ZERO_COST'
    | 'ABORTED';
}

export interface FreeProviderAdapter {
  readonly manifest: FreeProviderManifest;
  readonly inputSchema: z.ZodType<Record<string, any>>;
  isConfigured(): boolean;
  buildRequest(
    params: Record<string, any>,
    ctx: ProviderQueryContext
  ): Promise<{
    url: string;
    headers?: Record<string, string>;
    method?: 'GET' | 'POST';
    body?: string;
  }>;
  normalizeResponse(
    rawPayload: any,
    requestUrl: string,
    ctx: ProviderQueryContext
  ): {
    observations: UnifiedEvidenceObservation[];
    rawSummary?: Record<string, any>;
  };
}
