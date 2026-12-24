import {
  FreeProviderAdapter,
  FreeProviderManifest,
  ProviderIntegrationState,
  ProviderRuntimeStatus,
} from './types';
import { quotaAndCacheManager } from './quotaAndCacheManager';
import { neonAdapter } from '../../db/neonAdapter';
import { logger } from '../../utils/logger';

interface RegistryRecord {
  manifest: FreeProviderManifest;
  adapter?: FreeProviderAdapter;
  state: ProviderIntegrationState;
  enabled: boolean;
  lastTestedAt?: string;
  lastSuccessfulRequestAt?: string;
  lastError?: string;
  lastLatencyMs?: number;
}

/**
 * Static blocked catalog entries so Pom Labs & non-commercial/paid APIs remain
 * transparently inspectable in admin/UI views while hard-blocked at execution time.
 */
const BLOCKED_POLICY_MANIFESTS: FreeProviderManifest[] = [
  {
    providerId: 'pomlabs_mcp_connector',
    name: 'Pom Labs / Trawlyard Social Data MCP',
    category: 'Social & Competitor Scraping MCP',
    protocol: 'MCP_STREAMABLE_HTTP',
    priority: 'BLOCKED',
    zeroCostClassification: 'PAID',
    commercialUseApproved: false,
    commercialUseNotes: 'Pay-per-result metered Apify actor fees ($0.80–$1.00+/1k) + LinkedIn/Meta/Similarweb scraping ToS risks.',
    licenseTag: 'Proprietary Metered Paid',
    attributionRequired: false,
    attributionTemplate: 'Blocked under $0 Policy',
    creditCardRequired: true,
    requiresKey: true,
    requiredEnvVars: [],
    allowedDomains: [],
    docsUrl: 'https://apify.com/pomlabs',
    capabilities: [],
    mappedFeatures: [],
    ratePolicy: { maxPerSecond: 0, dailyLimit: 0, monthlyLimit: 0, cacheTtlSeconds: 0, sharedPublicCachePermitted: false },
    disabledReason: 'BLOCKED: Paid Apify pay-per-result connector + platform scraping ToS restrictions.',
  },
  {
    providerId: 'reddit_official_api',
    name: 'Reddit Official Data API',
    category: 'Community Discussions',
    protocol: 'REST',
    priority: 'BLOCKED',
    zeroCostClassification: 'COMMERCIALLY_RESTRICTED',
    commercialUseApproved: false,
    commercialUseNotes: 'Free 100 QPM tier is strictly non-commercial; commercial B2B SaaS access requires paid contract.',
    licenseTag: 'Reddit Commercial API Contract Required',
    attributionRequired: true,
    attributionTemplate: 'Blocked under $0 Commercial Policy',
    creditCardRequired: true,
    requiresKey: true,
    requiredEnvVars: [],
    allowedDomains: [],
    docsUrl: 'https://support.reddithelp.com/hc/en-us/articles/16160319875092',
    capabilities: [],
    mappedFeatures: [],
    ratePolicy: { maxPerSecond: 0, dailyLimit: 0, monthlyLimit: 0, cacheTtlSeconds: 0, sharedPublicCachePermitted: false },
    disabledReason: 'BLOCKED: Free tier prohibits commercial SaaS use; use Hacker News, Bluesky, Stack Exchange instead.',
  },
  {
    providerId: 'producthunt_api_v2',
    name: 'Product Hunt API v2',
    category: 'Product Launches',
    protocol: 'REST',
    priority: 'BLOCKED',
    zeroCostClassification: 'COMMERCIALLY_RESTRICTED',
    commercialUseApproved: false,
    commercialUseNotes: 'Product Hunt Terms prohibit commercial SaaS use without written authorization.',
    licenseTag: 'Non-Commercial Default Terms',
    attributionRequired: true,
    attributionTemplate: 'Blocked under $0 Commercial Policy',
    creditCardRequired: false,
    requiresKey: true,
    requiredEnvVars: [],
    allowedDomains: [],
    docsUrl: 'https://api.producthunt.com/v2/docs',
    capabilities: [],
    mappedFeatures: [],
    ratePolicy: { maxPerSecond: 0, dailyLimit: 0, monthlyLimit: 0, cacheTtlSeconds: 0, sharedPublicCachePermitted: false },
    disabledReason: 'BLOCKED: Terms forbid commercial SaaS use without written permission.',
  },
  {
    providerId: 'semantic_scholar_api',
    name: 'Semantic Scholar Academic Graph API',
    category: 'Scientific Literature',
    protocol: 'REST',
    priority: 'BLOCKED',
    zeroCostClassification: 'COMMERCIALLY_RESTRICTED',
    commercialUseApproved: false,
    commercialUseNotes: 'Free tier is limited to non-commercial research unless a commercial license agreement is executed.',
    licenseTag: 'Non-Commercial Research Default',
    attributionRequired: true,
    attributionTemplate: 'Blocked under $0 Commercial Policy',
    creditCardRequired: false,
    requiresKey: true,
    requiredEnvVars: [],
    allowedDomains: [],
    docsUrl: 'https://api.semanticscholar.org/api-docs/',
    capabilities: [],
    mappedFeatures: [],
    ratePolicy: { maxPerSecond: 0, dailyLimit: 0, monthlyLimit: 0, cacheTtlSeconds: 0, sharedPublicCachePermitted: false },
    disabledReason: 'BLOCKED: Non-commercial default terms; substituted cleanly by OpenAlex (CC0).',
  },
  {
    providerId: 'opencorporates_api',
    name: 'OpenCorporates API',
    category: 'Corporate Registry',
    protocol: 'REST',
    priority: 'BLOCKED',
    zeroCostClassification: 'PAID',
    commercialUseApproved: false,
    commercialUseNotes: 'Commercial SaaS integration requires a paid enterprise license.',
    licenseTag: 'Commercial Enterprise License Required',
    attributionRequired: true,
    attributionTemplate: 'Blocked under $0 Commercial Policy',
    creditCardRequired: true,
    requiresKey: true,
    requiredEnvVars: [],
    allowedDomains: [],
    docsUrl: 'https://api.opencorporates.com/documentation/API-Reference',
    capabilities: [],
    mappedFeatures: [],
    ratePolicy: { maxPerSecond: 0, dailyLimit: 0, monthlyLimit: 0, cacheTtlSeconds: 0, sharedPublicCachePermitted: false },
    disabledReason: 'BLOCKED: Paid commercial license required; substituted by SEC EDGAR, GLEIF LEI, and Wikidata.',
  },
];

export class FreeProviderRegistry {
  private records = new Map<string, RegistryRecord>();

  constructor() {
    for (const blocked of BLOCKED_POLICY_MANIFESTS) {
      this.records.set(blocked.providerId, {
        manifest: blocked,
        state: blocked.zeroCostClassification === 'COMMERCIALLY_RESTRICTED' ? 'COMMERCIALLY_RESTRICTED' : 'BLOCKED',
        enabled: false,
        lastError: blocked.disabledReason,
      });
    }
  }

  public registerAdapter(adapter: FreeProviderAdapter, options: { autoEnableIfConfigured?: boolean } = {}): void {
    const { manifest } = adapter;
    const configured = adapter.isConfigured();

    let initialState: ProviderIntegrationState = 'DISCOVERED';
    let enabled = false;

    if (manifest.zeroCostClassification === 'PAID' || manifest.creditCardRequired) {
      initialState = 'BLOCKED';
    } else if (!manifest.commercialUseApproved || manifest.zeroCostClassification === 'COMMERCIALLY_RESTRICTED') {
      initialState = 'COMMERCIALLY_RESTRICTED';
    } else if (manifest.zeroCostClassification === 'UNVERIFIED') {
      initialState = 'UNDER_REVIEW';
    } else if (!configured) {
      initialState = 'CONFIGURATION_REQUIRED';
    } else {
      // Strictly: CONFIGURED != OPERATIONAL until a real live request succeeds and normalizes cleanly
      initialState = 'CONFIGURED';
      enabled = options.autoEnableIfConfigured !== false;
    }

    this.records.set(manifest.providerId, {
      manifest,
      adapter,
      state: initialState,
      enabled,
      lastError:
        initialState === 'CONFIGURATION_REQUIRED'
          ? `Missing required environment configuration: ${manifest.requiredEnvVars.join(', ')}`
          : undefined,
    });
    if (neonAdapter.isAvailable()) {
      void neonAdapter.upsertFreeProviderRegistry({
        providerId: manifest.providerId,
        displayName: manifest.name,
        category: manifest.category,
        protocol: manifest.protocol,
        priority: manifest.priority,
        approvalStatus: manifest.zeroCostClassification,
        commercialLicense: manifest.licenseTag,
        attributionRequired: manifest.attributionRequired,
        creditCardRequired: manifest.creditCardRequired,
        baseUrl: manifest.allowedDomains[0] ? `https://${manifest.allowedDomains[0]}` : manifest.docsUrl,
        enabled,
        lastHealthStatus: initialState,
      });
    }
  }

  public getAdapter(providerId: string): FreeProviderAdapter | undefined {
    return this.records.get(providerId)?.adapter;
  }

  public getRecord(providerId: string): RegistryRecord | undefined {
    return this.records.get(providerId);
  }

  public setEnabled(providerId: string, enabled: boolean): ProviderRuntimeStatus | null {
    const rec = this.records.get(providerId);
    if (!rec) return null;

    if (
      enabled &&
      (rec.state === 'BLOCKED' || rec.state === 'COMMERCIALLY_RESTRICTED' || rec.manifest.creditCardRequired)
    ) {
      rec.enabled = false;
      rec.lastError = 'Cannot enable blocked/commercially restricted provider under strict $0 policy.';
      return this.toRuntimeStatus(rec);
    }

    if (enabled && rec.adapter && !rec.adapter.isConfigured()) {
      rec.enabled = false;
      rec.state = 'CONFIGURATION_REQUIRED';
      rec.lastError = `Missing required config: ${rec.manifest.requiredEnvVars.join(', ')}`;
      return this.toRuntimeStatus(rec);
    }

    rec.enabled = enabled;
    if (!enabled) {
      rec.state = 'DISABLED';
    } else if (rec.state === 'DISABLED') {
      rec.state = rec.lastSuccessfulRequestAt ? 'OPERATIONAL' : 'CONFIGURED';
    }

    logger.info(`[PROVIDER_REGISTRY] ${providerId} setEnabled=${enabled} state=${rec.state}`);
    return this.toRuntimeStatus(rec);
  }

  public markHealthState(
    providerId: string,
    state: ProviderIntegrationState,
    details: { latencyMs?: number; error?: string; testedAt?: string; successAt?: string } = {}
  ): void {
    const rec = this.records.get(providerId);
    if (!rec) return;
    if (rec.state === 'BLOCKED' || rec.state === 'COMMERCIALLY_RESTRICTED') return;

    rec.state = state;
    if (details.testedAt) rec.lastTestedAt = details.testedAt;
    if (details.successAt) rec.lastSuccessfulRequestAt = details.successAt;
    if (typeof details.latencyMs === 'number') rec.lastLatencyMs = details.latencyMs;
    rec.lastError = details.error;
  }

  public listStatuses(): ProviderRuntimeStatus[] {
    return Array.from(this.records.values()).map((r) => this.toRuntimeStatus(r));
  }

  public getStatus(providerId: string): ProviderRuntimeStatus | undefined {
    const rec = this.records.get(providerId);
    return rec ? this.toRuntimeStatus(rec) : undefined;
  }

  private toRuntimeStatus(rec: RegistryRecord): ProviderRuntimeStatus {
    const configured = rec.adapter ? rec.adapter.isConfigured() : false;
    const metrics = quotaAndCacheManager.getProviderMetrics(rec.manifest);
    return {
      providerId: rec.manifest.providerId,
      manifest: rec.manifest,
      state: rec.state,
      enabled: rec.enabled,
      configured,
      lastTestedAt: rec.lastTestedAt,
      lastSuccessfulRequestAt: rec.lastSuccessfulRequestAt || metrics.lastSuccess,
      lastError: rec.lastError,
      lastLatencyMs: rec.lastLatencyMs,
      totalRequests: metrics.totalRequests,
      cachedHits: metrics.cachedHits,
      failedRequests: metrics.failedRequests,
      quota: metrics.quota,
    };
  }
}

export const freeProviderRegistry = new FreeProviderRegistry();
