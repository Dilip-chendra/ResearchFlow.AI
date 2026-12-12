import { DigitalPropertyCategory, DigitalConnectionStatus } from '../types';
import { validateSafeUrl } from '../crawler/ssrfGuard';
import { freeProviderRegistry } from './gateway/providerRegistry';
import './providers';

export interface ConnectorReport {
  sourceType: DigitalPropertyCategory;
  name: string;
  connectionStatus: DigitalConnectionStatus;
  authStatus: 'NONE' | 'AUTHORIZED' | 'EXPIRED' | 'UNAUTHORIZED';
  availableAccessScope: string;
  supportedDataTypes: string[];
  refreshBehavior: 'ON_DEMAND' | 'SCHEDULED_DAILY' | 'MANUAL_ONLY';
  dataFreshness: string;
  lastSuccessfulRetrieval?: string;
  lastError?: string;
  recommendedAlternative?: string;
  providerId?: string;
  zeroCostClassification?: string;
}

export interface ISourceConnector {
  category: DigitalPropertyCategory;
  inspectUrl(url: string): Promise<ConnectorReport>;
}

/**
 * Standardized connector for Company Official Website, Sitemaps & Official RSS/Atom Feeds.
 */
export class WebsiteConnector implements ISourceConnector {
  category: DigitalPropertyCategory = 'OFFICIAL_WEBSITE';

  async inspectUrl(url: string): Promise<ConnectorReport> {
    const check = await validateSafeUrl(url);
    const rssStatus = freeProviderRegistry.getStatus('rss_atom_feeds');
    if (!check.isValid) {
      return {
        sourceType: this.category,
        name: 'Website & Official Feed Inspection',
        connectionStatus: 'FAILED',
        authStatus: 'UNAUTHORIZED',
        availableAccessScope: 'Blocked by fail-closed SSRF protection policy.',
        supportedDataTypes: ['Headings', 'Text Content', 'RSS/Atom Feeds', 'Sitemap Directives'],
        refreshBehavior: 'MANUAL_ONLY',
        dataFreshness: 'Not retrieved',
        lastError: check.reason,
        providerId: 'rss_atom_feeds',
      };
    }

    return {
      sourceType: this.category,
      name: 'Website, Sitemap & Official RSS/Atom Connector',
      connectionStatus: rssStatus?.state === 'OPERATIONAL' ? 'CONNECTED' : 'PUBLIC_ACCESSIBLE',
      authStatus: 'NONE',
      availableAccessScope: 'SSRF-verified public HTML, Sitemap.xml, and official RSS/Atom feeds via Universal Provider Gateway.',
      supportedDataTypes: ['Headings', 'Main Text', 'RSS/Atom Announcements', 'Schema.org JSON-LD'],
      refreshBehavior: 'ON_DEMAND',
      dataFreshness: rssStatus?.lastSuccessfulRequestAt
        ? `Gateway verified ${rssStatus.lastSuccessfulRequestAt}`
        : 'Ready (Not yet fetched live)',
      lastSuccessfulRetrieval: rssStatus?.lastSuccessfulRequestAt,
      providerId: 'rss_atom_feeds',
      zeroCostClassification: rssStatus?.manifest.zeroCostClassification,
    };
  }
}

/**
 * LinkedIn Company & Executive Profiles — strictly disallowed from unauthorized scraping under $0 Policy.
 */
export class LinkedInConnector implements ISourceConnector {
  category: DigitalPropertyCategory = 'LINKEDIN_COMPANY';

  async inspectUrl(url: string): Promise<ConnectorReport> {
    const isCompany = url.includes('/company/');
    return {
      sourceType: isCompany ? 'LINKEDIN_COMPANY' : 'FOUNDER_PROFILE',
      name: isCompany ? 'LinkedIn Company Page (Restricted Scraping Blocked)' : 'LinkedIn Executive Profile (Blocked)',
      connectionStatus: 'ACCESS_RESTRICTED',
      authStatus: 'UNAUTHORIZED',
      availableAccessScope:
        'UNAVAILABLE_AT_ZERO_COST: Automated LinkedIn & Paid Pom Labs scraping is blocked under strict $0 commercial & platform compliance rules.',
      supportedDataTypes: ['Unavailable without official Marketing Developer OAuth'],
      refreshBehavior: 'MANUAL_ONLY',
      dataFreshness: 'Unavailable at $0',
      lastError: 'Unauthorized LinkedIn scraping is prohibited. Use SEC EDGAR, GLEIF LEI, and Wikidata instead.',
      recommendedAlternative: 'Verify legal entity via GLEIF / SEC EDGAR / Wikidata or upload user-owned CRM/analytics CSV exports.',
    };
  }
}

/**
 * Real GitHub Public REST API v3 Connector backed by FreeProviderRegistry.
 */
export class GitHubConnector implements ISourceConnector {
  category: DigitalPropertyCategory = 'GITHUB';

  async inspectUrl(_url: string): Promise<ConnectorReport> {
    const status = freeProviderRegistry.getStatus('github_rest_api');
    return {
      sourceType: 'GITHUB',
      name: 'GitHub Public REST API v3',
      connectionStatus:
        status?.state === 'OPERATIONAL'
          ? 'CONNECTED'
          : status?.state === 'RATE_LIMITED' || status?.state === 'QUOTA_EXHAUSTED'
            ? 'FAILED'
            : 'PUBLIC_ACCESSIBLE',
      authStatus: status?.configured && Boolean(process.env.GITHUB_PUBLIC_TOKEN) ? 'AUTHORIZED' : 'NONE',
      availableAccessScope: `Public Repository Metadata, Releases & Community Issues (${status?.quota.dailyRemaining ?? 0}/${status?.quota.dailyLimit ?? 0} daily calls left).`,
      supportedDataTypes: ['Repository Metadata', 'Release Changelog', 'Topics & Languages'],
      refreshBehavior: 'ON_DEMAND',
      dataFreshness: status?.lastSuccessfulRequestAt ? `Verified ${status.lastSuccessfulRequestAt}` : 'Configured (awaiting live verification)',
      lastSuccessfulRetrieval: status?.lastSuccessfulRequestAt,
      lastError: status?.lastError,
      providerId: 'github_rest_api',
      zeroCostClassification: status?.manifest.zeroCostClassification,
    };
  }
}

/**
 * Third-party walled review portals & blocked paid scraping channels.
 */
export class ReviewsConnector implements ISourceConnector {
  category: DigitalPropertyCategory = 'PUBLIC_REVIEWS';

  async inspectUrl(url: string): Promise<ConnectorReport> {
    const isBlockedCommercial = url.includes('producthunt.com') || url.includes('g2.com');
    return {
      sourceType: 'PUBLIC_REVIEWS',
      name: isBlockedCommercial ? 'Walled Review Platform (Commercially Restricted)' : 'Public Customer Signal Portal',
      connectionStatus: 'PUBLIC_ACCESSIBLE',
      authStatus: 'NONE',
      availableAccessScope: isBlockedCommercial
        ? 'Commercial API access is restricted or requires paid contracts. Automated bypass is disabled under $0 Policy.'
        : 'Public excerpts only with robots/SSRF compliance.',
      supportedDataTypes: ['User-Uploaded CSV Feedback', 'Open Hacker News Developer Discussions'],
      refreshBehavior: 'MANUAL_ONLY',
      dataFreshness: 'Substituted via Hacker News Algolia API or User CSV',
      recommendedAlternative: 'Query Hacker News public discussions via Free Gateway or import your own verified customer CSV.',
    };
  }
}

/**
 * Social & Video channels — honors commercial restrictions strictly.
 */
export class SocialChannelConnector implements ISourceConnector {
  category: DigitalPropertyCategory = 'TWITTER_X';

  async inspectUrl(url: string): Promise<ConnectorReport> {
    const isBlocked = url.includes('instagram.com') || url.includes('tiktok.com') || url.includes('facebook.com');
    return {
      sourceType: 'TWITTER_X',
      name: url.includes('youtube.com') ? 'YouTube Data Channel' : 'Social Channel',
      connectionStatus: isBlocked ? ('ACCESS_RESTRICTED' as DigitalConnectionStatus) : 'PUBLIC_ACCESSIBLE',
      authStatus: 'NONE',
      availableAccessScope: isBlocked
        ? 'UNAVAILABLE_AT_ZERO_COST: Paid/restricted social scraping (Pom Labs / Apify / Meta) is blocked.'
        : 'Use verified free public community APIs (Hacker News, Bluesky AppView) or user CSV exports.',
      supportedDataTypes: ['Public Video Metadata', 'Open Community Threads'],
      refreshBehavior: 'MANUAL_ONLY',
      dataFreshness: isBlocked ? 'Blocked ($0 Policy)' : 'On-Demand',
    };
  }
}

/**
 * Unified Connector Registry (Replaces static stub responses with live FreeProviderRegistry telemetry)
 */
export class ConnectorRegistry {
  private connectors: Map<string, ISourceConnector> = new Map();

  constructor() {
    this.register(new WebsiteConnector());
    this.register(new LinkedInConnector());
    this.register(new GitHubConnector());
    this.register(new ReviewsConnector());
    this.register(new SocialChannelConnector());
  }

  register(connector: ISourceConnector) {
    this.connectors.set(connector.category, connector);
  }

  async inspect(category: DigitalPropertyCategory, url: string): Promise<ConnectorReport> {
    return this.inspectProperty(category, url);
  }

  async inspectProperty(category: DigitalPropertyCategory, url: string): Promise<ConnectorReport> {
    if (url.includes('linkedin.com')) {
      return new LinkedInConnector().inspectUrl(url);
    }
    if (url.includes('github.com')) {
      return new GitHubConnector().inspectUrl(url);
    }
    if (url.includes('g2.com') || url.includes('capterra.com') || url.includes('producthunt.com') || url.includes('trustpilot.com')) {
      return new ReviewsConnector().inspectUrl(url);
    }
    if (url.includes('twitter.com') || url.includes('x.com') || url.includes('youtube.com') || url.includes('instagram.com') || url.includes('tiktok.com')) {
      return new SocialChannelConnector().inspectUrl(url);
    }

    const matched = this.connectors.get(category) || new WebsiteConnector();
    return matched.inspectUrl(url);
  }

  getAllProviderStatuses() {
    return freeProviderRegistry.listStatuses();
  }
}

export const connectorRegistry = new ConnectorRegistry();
