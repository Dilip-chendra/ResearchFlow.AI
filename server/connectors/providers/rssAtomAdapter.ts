import * as cheerio from 'cheerio';
import { z } from 'zod';
import { FreeProviderAdapter, FreeProviderManifest, ProviderQueryContext, UnifiedEvidenceObservation } from '../gateway/types';
import { buildObservation } from './evidenceHelper';

const rssAtomSchema = z.object({
  capability: z.enum(['parse_feed']).default('parse_feed'),
  feedUrl: z.string().trim().url('feedUrl must be a valid http/https URL'),
  maxItems: z.number().int().min(1).max(25).default(10),
  entityName: z.string().trim().max(120).optional(),
});

export class RssAtomAdapter implements FreeProviderAdapter {
  public readonly manifest: FreeProviderManifest = {
    providerId: 'rss_atom_feeds',
    name: 'Official Company RSS / Atom & Sitemap Feeds',
    category: 'Competitor News, Releases & Change Monitoring',
    protocol: 'RSS_ATOM',
    priority: 'P0',
    zeroCostClassification: 'VERIFIED_FREE_PUBLIC',
    commercialUseApproved: true,
    commercialUseNotes: 'Publicly syndicated company feeds consumed respectfully with conditional HTTP headers and provenance attribution.',
    licenseTag: 'Public Syndicated Feed Excerpts + Provenance URL',
    attributionRequired: true,
    attributionTemplate: 'Source: Official Public RSS/Atom Feed',
    creditCardRequired: false,
    requiresKey: false,
    requiredEnvVars: [],
    allowedDomains: [], // Public company feeds vary per target; hardened fail-closed SSRF guard always runs
    docsUrl: 'internal:server/connectors/providers/rssAtomAdapter.ts',
    capabilities: ['parse_feed'],
    mappedFeatures: ['DISCOVER', 'EXECUTE'],
    ratePolicy: {
      maxPerSecond: 1,
      dailyLimit: 5000,
      monthlyLimit: 100000,
      cacheTtlSeconds: 1800,
      maxPayloadBytes: 1024 * 1024,
      requestTimeoutMs: 10_000,
      sharedPublicCachePermitted: false,
    },
  };

  public readonly inputSchema = rssAtomSchema;

  public isConfigured(): boolean {
    return true;
  }

  public async buildRequest(params: Record<string, any>) {
    return {
      url: String(params.feedUrl),
      headers: {
        Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*',
      },
    };
  }

  public normalizeResponse(rawPayload: any, requestUrl: string, ctx: ProviderQueryContext) {
    const xmlText = typeof rawPayload === 'string' ? rawPayload : String(rawPayload || '');
    const observations: UnifiedEvidenceObservation[] = [];
    const maxItems = Number(ctx.params.maxItems || 10);

    const $ = cheerio.load(xmlText, { xmlMode: true });
    const feedTitle =
      ($('channel > title').first().text() || $('feed > title').first().text() || ctx.params.entityName || new URL(requestUrl).hostname).trim();

    const rssItems = $('item').toArray();
    const atomEntries = rssItems.length === 0 ? $('entry').toArray() : [];
    const nodes = rssItems.length > 0 ? rssItems : atomEntries;
    const isAtom = rssItems.length === 0;

    if (nodes.length === 0 && /<html[\s>]/i.test(xmlText)) {
      return {
        observations,
        rawSummary: { feedTitle, format: 'NON_FEED_HTML', itemsParsed: 0 },
      };
    }

    for (const el of nodes.slice(0, maxItems)) {
      const node = $(el);
      const title = node.find('title').first().text().trim();
      let link = '';
      if (isAtom) {
        link = node.find('link[rel="alternate"]').attr('href') || node.find('link').first().attr('href') || node.find('link').first().text().trim();
      } else {
        link = node.find('link').first().text().trim();
      }
      let canonicalUrl = requestUrl;
      if (link) {
        try {
          const resolved = new URL(link, requestUrl);
          if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
            canonicalUrl = resolved.toString();
          }
        } catch {
          canonicalUrl = requestUrl;
        }
      }
      const pubDate = (node.find('pubDate').first().text() || node.find('published').first().text() || node.find('updated').first().text() || '').trim();
      const rawSummaryHtml = node.find('description').first().text() || node.find('summary').first().text() || node.find('content').first().text() || '';
      const $snippet = cheerio.load(rawSummaryHtml);
      $snippet('script, style, noscript, template').remove();
      const cleanSnippet = $snippet.text().replace(/\s+/g, ' ').trim().slice(0, 450);

      if (!title) continue;

      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: canonicalUrl,
          sourceTitle: `${feedTitle}: ${title}`,
          sourcePublicationDate: pubDate || undefined,
          entityIdentity: ctx.params.entityName || feedTitle,
          category: 'Announcement' as any,
          claim: `${feedTitle} published "${title}"${pubDate ? ` (${pubDate})` : ''}.`,
          supportingText: cleanSnippet || title,
          dataFreshness: pubDate ? `Published ${pubDate}` : 'Live Feed',
          confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
          confidenceMethodology: 'Deterministic RSS/Atom XML extraction with canonical feed URL provenance',
        })
      );
    }

    // Fallback check: normalize any invalid ResearchCategory gracefully to 'Messaging'
    for (const obs of observations) {
      if ((obs.category as string) === 'Announcement') {
        obs.category = 'Messaging';
      }
    }

    return {
      observations,
      rawSummary: {
        feedTitle,
        format: isAtom ? 'ATOM' : 'RSS',
        itemsParsed: observations.length,
      },
    };
  }
}

export const rssAtomAdapter = new RssAtomAdapter();
