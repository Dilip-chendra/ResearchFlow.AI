import { z } from 'zod';
import {
  FreeProviderAdapter,
  FreeProviderManifest,
  ProviderQueryContext,
  UnifiedEvidenceObservation,
} from '../gateway/types';
import { buildObservation } from './evidenceHelper';

const blueskySchema = z.object({
  capability: z.enum(['search_posts']).default('search_posts'),
  query: z.string().trim().min(2).max(160),
  limit: z.number().int().min(1).max(25).default(10),
});

function sanitizeHandles(text: string): string {
  return text.replace(/@[a-z0-9][a-z0-9._-]{1,80}/gi, '[account]').replace(/\s+/g, ' ').trim();
}

function toBskyWebUrl(uri?: string): string {
  if (!uri || !uri.startsWith('at://')) return 'https://bsky.app';
  const parts = uri.slice(5).split('/');
  if (parts.length >= 3 && parts[1] === 'app.bsky.feed.post') {
    return `https://bsky.app/profile/${encodeURIComponent(parts[0])}/post/${encodeURIComponent(parts[2])}`;
  }
  return 'https://bsky.app';
}

export class BlueskyAdapter implements FreeProviderAdapter {
  public readonly manifest: FreeProviderManifest = {
    providerId: 'bluesky_atproto_api',
    name: 'Bluesky Public AT Protocol Search',
    category: 'Public Customer & Market Discussions',
    protocol: 'REST',
    priority: 'P1',
    zeroCostClassification: 'VERIFIED_FREE_PUBLIC',
    commercialUseApproved: true,
    commercialUseNotes:
      'Public Bluesky AppView read-only searchPosts endpoint (3,000 req/5 min). User handles stripped/anonymized from extracted claims.',
    licenseTag: 'Public AT Protocol Feed',
    attributionRequired: true,
    attributionTemplate:
      'Source: Bluesky Public Discussions (Open social microblogging sample; demographic bias applies)',
    creditCardRequired: false,
    requiresKey: false,
    requiredEnvVars: [],
    allowedDomains: ['public.api.bsky.app'],
    docsUrl: 'https://docs.bsky.app/docs/api/app-bsky-feed-search-posts',
    capabilities: ['search_posts'],
    mappedFeatures: ['DISCOVER', 'DECIDE'],
    ratePolicy: {
      maxPerSecond: 3,
      dailyLimit: 5000,
      monthlyLimit: 100000,
      cacheTtlSeconds: 900,
      maxPayloadBytes: 384 * 1024,
      requestTimeoutMs: 10_000,
      sharedPublicCachePermitted: true,
    },
  };

  public readonly inputSchema = blueskySchema;

  public isConfigured(): boolean {
    return true;
  }

  public async buildRequest(params: Record<string, any>) {
    const q = encodeURIComponent(String(params.query || 'saas pricing'));
    const limit = Math.min(25, Math.max(1, Number(params.limit || 10)));
    return {
      url: `https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=${q}&limit=${limit}`,
      headers: {
        Accept: 'application/json',
      },
    };
  }

  public normalizeResponse(rawPayload: any, _requestUrl: string, ctx: ProviderQueryContext) {
    const posts = Array.isArray(rawPayload?.posts) ? rawPayload.posts : [];
    const observations: UnifiedEvidenceObservation[] = [];
    const maxItems = Number(ctx.params.limit || 10);

    for (const post of posts.slice(0, maxItems)) {
      const record = post?.record || {};
      const rawText = sanitizeHandles(String(record.text || ''));
      if (rawText.length < 12) continue;

      const sourceUrl = toBskyWebUrl(post?.uri);
      const createdAt = typeof record.createdAt === 'string' ? record.createdAt.slice(0, 10) : undefined;
      const likes = Number(post?.likeCount || 0);
      const replies = Number(post?.replyCount || 0);
      const reposts = Number(post?.repostCount || 0);

      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl,
          sourceTitle: `Bluesky Discussion Post (${likes} likes, ${replies} replies)`,
          sourcePublicationDate: createdAt,
          entityIdentity: String(ctx.params.query || ''),
          category: 'Messaging',
          confidence: likes + replies >= 5 ? 'MEDIUM' : 'LOW',
          claim: rawText.slice(0, 280),
          supportingText: rawText.slice(0, 500),
          numericalValue: likes + replies + reposts,
          originalUnits: 'engagements',
          dataFreshness: createdAt || 'Live search',
          confidenceBasis: 'COMMUNITY_SIGNAL',
          confidenceMethodology:
            'Bluesky public AT Protocol searchPosts (handles anonymized; social media sample bias disclosed)',
        })
      );
    }

    return {
      observations,
      rawSummary: {
        postCount: observations.length,
        cursor: rawPayload?.cursor || null,
      },
    };
  }
}

export const blueskyAdapter = new BlueskyAdapter();
