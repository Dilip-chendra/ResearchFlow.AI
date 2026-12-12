import { z } from 'zod';
import { FreeProviderAdapter, FreeProviderManifest, ProviderQueryContext, UnifiedEvidenceObservation } from '../gateway/types';
import { buildObservation } from './evidenceHelper';

const hnSchema = z.object({
  capability: z.enum(['search_discussions', 'top_stories']).default('search_discussions'),
  query: z.string().trim().max(180).default('saas pricing'),
  hitsPerPage: z.number().int().min(1).max(20).default(8),
});

export class HackerNewsAdapter implements FreeProviderAdapter {
  public readonly manifest: FreeProviderManifest = {
    providerId: 'hacker_news_api',
    name: 'Hacker News (Algolia Search + Firebase API)',
    category: 'Developer & Tech Buyer Community Signals',
    protocol: 'REST',
    priority: 'P0',
    zeroCostClassification: 'VERIFIED_FREE_PUBLIC',
    commercialUseApproved: true,
    commercialUseNotes: 'Public Firebase/Algolia HN endpoints. Avoid unnecessary PII; aggregate technical discussion signals transparently.',
    licenseTag: 'MIT / Public Hacker News Algolia API',
    attributionRequired: true,
    attributionTemplate: 'Source: Hacker News Public Discussions (Tech/developer audience bias)',
    creditCardRequired: false,
    requiresKey: false,
    requiredEnvVars: [],
    allowedDomains: ['hn.algolia.com', 'hacker-news.firebaseio.com'],
    docsUrl: 'https://hn.algolia.com/api',
    capabilities: ['search_discussions', 'top_stories'],
    mappedFeatures: ['DISCOVER'],
    ratePolicy: {
      maxPerSecond: 4,
      dailyLimit: 5000,
      monthlyLimit: 100000,
      cacheTtlSeconds: 1800,
      maxPayloadBytes: 256 * 1024,
      requestTimeoutMs: 10_000,
      sharedPublicCachePermitted: true,
    },
  };

  public readonly inputSchema = hnSchema;

  public isConfigured(): boolean {
    return true;
  }

  public async buildRequest(params: Record<string, any>, ctx: ProviderQueryContext) {
    const cap = params.capability || ctx.capability || 'search_discussions';
    if (cap === 'top_stories') {
      return { url: 'https://hacker-news.firebaseio.com/v0/topstories.json' };
    }
    const q = encodeURIComponent(String(params.query || 'saas'));
    const hits = Number(params.hitsPerPage || 8);
    return {
      url: `https://hn.algolia.com/api/v1/search?query=${q}&tags=story&hitsPerPage=${hits}`,
    };
  }

  public normalizeResponse(rawPayload: any, _requestUrl: string, ctx: ProviderQueryContext) {
    const observations: UnifiedEvidenceObservation[] = [];

    if ((ctx.params.capability || ctx.capability) === 'top_stories' && Array.isArray(rawPayload)) {
      const topIds = rawPayload.slice(0, 10);
      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: 'https://news.ycombinator.com/news',
          sourceTitle: 'Hacker News Live Top Story IDs',
          category: 'Messaging',
          confidence: 'LOW',
          claim: `Retrieved ${rawPayload.length} live Hacker News front-page story IDs (top: ${topIds.slice(0, 5).join(', ')}).`,
          supportingText: `Top IDs: ${topIds.join(', ')}`,
          numericalValue: rawPayload.length,
          originalUnits: 'stories',
          confidenceBasis: 'COMMUNITY_SIGNAL',
          confidenceMethodology: 'Hacker News Firebase API front-page index (zero personal data)',
        })
      );
      return { observations, rawSummary: { topStoryCount: rawPayload.length, sampleIds: topIds } };
    }

    const hits = Array.isArray(rawPayload?.hits) ? rawPayload.hits : [];
    const maxHits = Number(ctx.params.hitsPerPage || 10);
    for (const h of hits.slice(0, maxHits)) {
      const title = String(h.title || '').trim();
      if (!title) continue;
      const hnUrl = `https://news.ycombinator.com/item?id=${h.objectID}`;
      const targetUrl = h.url && /^https?:\/\//i.test(h.url) ? h.url : hnUrl;
      const isPainSignal = /problem|issue|pain|frustrat|alternative|slow|expensive|pricing|bug|broken|lock.?in|complaint|switch/i.test(title);

      // Explicitly avoid persisting personal usernames inside evidence observations (anti-PII rule)
      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: hnUrl,
          sourceTitle: `HN Thread: ${title}`,
          sourcePublicationDate: h.created_at,
          category: isPainSignal ? 'Pain Points' : 'Messaging',
          confidence: 'MEDIUM',
          claim: `HN discussion "${title}" garnered ${Number(h.points || 0)} upvotes and ${Number(h.num_comments || 0)} comments.`,
          supportingText: `Target link: ${targetUrl} | Created: ${(h.created_at || '').slice(0, 10)} (developer/startup community signal)`,
          numericalValue: Number(h.points || 0),
          originalUnits: 'hn_points',
          dataFreshness: h.created_at ? `Posted ${h.created_at.slice(0, 10)}` : 'HN Archive',
          confidenceBasis: 'COMMUNITY_SIGNAL',
          confidenceMethodology: 'Hacker News Algolia aggregated discussion signal (audience skew: tech/early adopters; usernames stripped)',
        })
      );
    }

    return {
      observations,
      rawSummary: { nbHits: rawPayload?.nbHits || hits.length, returned: observations.length },
    };
  }
}

export const hackerNewsAdapter = new HackerNewsAdapter();
