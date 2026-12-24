import { z } from 'zod';
import {
  FreeProviderAdapter,
  FreeProviderManifest,
  ProviderQueryContext,
  UnifiedEvidenceObservation,
} from '../gateway/types';
import { buildObservation } from './evidenceHelper';

// 1. GDELT DOC 2.0 API (strict 1 req / 5s distributed lock via minIntervalMs: 5000)
const gdeltSchema = z.object({
  capability: z.enum(['doc_search']).default('doc_search'),
  query: z.string().trim().min(2).max(180),
  maxrecords: z.number().int().min(1).max(20).default(8),
  timespan: z.string().trim().max(12).default('7d'),
});

export class GdeltDocAdapter implements FreeProviderAdapter {
  public readonly manifest: FreeProviderManifest = {
    providerId: 'gdelt_doc_api',
    name: 'GDELT Project DOC 2.0 Global News API',
    category: 'Global Competitive & Industry Event Monitoring',
    protocol: 'REST',
    priority: 'P1',
    zeroCostClassification: 'VERIFIED_FREE_PUBLIC',
    commercialUseApproved: true,
    commercialUseNotes:
      'Direct GDELT DOC 2.0 open API with strict single-stream 1 req / 5s global pacing (minIntervalMs=5000). Attribution + URL dedup enforced.',
    licenseTag: 'GDELT Open Terms (Citation Required)',
    attributionRequired: true,
    attributionTemplate: 'Source: The GDELT Project (api.gdeltproject.org)',
    creditCardRequired: false,
    requiresKey: false,
    requiredEnvVars: [],
    allowedDomains: ['api.gdeltproject.org'],
    docsUrl: 'https://blog.gdeltproject.org/gdelt-doc-2-0-api-debuts/',
    capabilities: ['doc_search'],
    mappedFeatures: ['DISCOVER', 'DECIDE'],
    ratePolicy: {
      maxPerSecond: 1,
      minIntervalMs: 5000,
      dailyLimit: 2000,
      monthlyLimit: 50000,
      cacheTtlSeconds: 900,
      maxPayloadBytes: 384 * 1024,
      requestTimeoutMs: 12_000,
      sharedPublicCachePermitted: true,
    },
  };

  public readonly inputSchema = gdeltSchema;

  public isConfigured(): boolean {
    return true;
  }

  public async buildRequest(params: Record<string, any>) {
    const q = encodeURIComponent(String(params.query || 'saas acquisition'));
    const max = Math.min(20, Math.max(1, Number(params.maxrecords || 8)));
    const timespan = encodeURIComponent(String(params.timespan || '7d'));
    return {
      url: `https://api.gdeltproject.org/api/v2/doc/doc?query=${q}&mode=ArtList&maxrecords=${max}&timespan=${timespan}&format=json`,
      headers: { Accept: 'application/json' },
    };
  }

  public normalizeResponse(rawPayload: any, _requestUrl: string, ctx: ProviderQueryContext) {
    const articles = Array.isArray(rawPayload?.articles) ? rawPayload.articles : [];
    const seenUrls = new Set<string>();
    const observations: UnifiedEvidenceObservation[] = [];

    for (const art of articles) {
      const url = String(art?.url || '').trim();
      const title = String(art?.title || '').trim();
      if (!url.startsWith('http') || !title || seenUrls.has(url)) continue;
      seenUrls.add(url);
      const seenDate = typeof art?.seendate === 'string' && art.seendate.length >= 8
        ? `${art.seendate.slice(0, 4)}-${art.seendate.slice(4, 6)}-${art.seendate.slice(6, 8)}`
        : undefined;

      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: url,
          sourceTitle: title,
          sourcePublicationDate: seenDate,
          entityIdentity: String(art?.domain || ''),
          category: 'Positioning',
          confidence: 'MEDIUM',
          claim: `${title} (${art?.domain || 'news'})`,
          supportingText: `GDELT event coverage in ${art?.language || 'English'} (${art?.sourcecountry || 'Global'})`,
          dataFreshness: seenDate || 'Last 7 days',
          confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
          confidenceMethodology: 'GDELT DOC 2.0 API (URL-deduplicated article feed)',
        })
      );
    }

    return { observations, rawSummary: { uniqueArticles: observations.length } };
  }
}

// 2. arXiv Metadata & Abstracts API (strict 1 req / 3s single-connection queue; metadata ONLY CC0)
const arxivSchema = z.object({
  capability: z.enum(['search_abstracts']).default('search_abstracts'),
  query: z.string().trim().min(2).max(160),
  maxResults: z.number().int().min(1).max(15).default(6),
});

export class ArxivAdapter implements FreeProviderAdapter {
  public readonly manifest: FreeProviderManifest = {
    providerId: 'arxiv_api',
    name: 'arXiv Open Research Metadata & Abstracts API',
    category: 'Scientific & AI R&D Signal Intelligence',
    protocol: 'RSS_ATOM',
    priority: 'P1',
    zeroCostClassification: 'VERIFIED_FREE_PUBLIC',
    commercialUseApproved: true,
    commercialUseNotes:
      'Metadata & abstracts only (CC0). Strict single-connection 1 req / 3s rate ceiling (minIntervalMs=3000); zero author PDF bulk mirroring.',
    licenseTag: 'CC0 1.0 (Metadata & Abstracts Only)',
    attributionRequired: true,
    attributionTemplate: 'Source: arXiv.org Open Metadata & Abstracts API (CC0)',
    creditCardRequired: false,
    requiresKey: false,
    requiredEnvVars: [],
    allowedDomains: ['export.arxiv.org'],
    docsUrl: 'https://info.arxiv.org/help/api/tou.html',
    capabilities: ['search_abstracts'],
    mappedFeatures: ['DISCOVER', 'UNDERSTAND'],
    ratePolicy: {
      maxPerSecond: 1,
      minIntervalMs: 3000,
      dailyLimit: 1500,
      monthlyLimit: 30000,
      cacheTtlSeconds: 6 * 3600,
      maxPayloadBytes: 256 * 1024,
      requestTimeoutMs: 12_000,
      sharedPublicCachePermitted: true,
    },
  };

  public readonly inputSchema = arxivSchema;

  public isConfigured(): boolean {
    return true;
  }

  public async buildRequest(params: Record<string, any>) {
    const q = encodeURIComponent(String(params.query || 'large language models'));
    const max = Math.min(15, Math.max(1, Number(params.maxResults || 6)));
    return {
      url: `https://export.arxiv.org/api/query?search_query=all:${q}&start=0&max_results=${max}`,
      headers: { Accept: 'application/atom+xml, application/xml, text/xml' },
    };
  }

  public normalizeResponse(rawPayload: any, _requestUrl: string, ctx: ProviderQueryContext) {
    const xml = typeof rawPayload === 'string' ? rawPayload : '';
    const observations: UnifiedEvidenceObservation[] = [];
    const entryMatches = xml.match(/<entry>[\s\S]*?<\/entry>/gi) || [];

    for (const entry of entryMatches.slice(0, Number(ctx.params.maxResults || 6))) {
      const id = (entry.match(/<id>([\s\S]*?)<\/id>/i)?.[1] || '').trim();
      const title = (entry.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/\s+/g, ' ').trim();
      const summary = (entry.match(/<summary>([\s\S]*?)<\/summary>/i)?.[1] || '').replace(/\s+/g, ' ').trim();
      const published = (entry.match(/<published>([\s\S]*?)<\/published>/i)?.[1] || '').slice(0, 10);
      if (!id.startsWith('http') || !title) continue;

      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: id,
          sourceTitle: title,
          sourcePublicationDate: published || undefined,
          category: 'Positioning',
          confidence: 'MEDIUM',
          claim: `${title} — ${summary.slice(0, 220)}`,
          supportingText: summary.slice(0, 480),
          dataFreshness: published || 'arXiv metadata',
          confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
          confidenceMethodology: 'arXiv Atom Metadata API (abstract-only CC0 index)',
        })
      );
    }

    return { observations, rawSummary: { entries: observations.length } };
  }
}

export const gdeltDocAdapter = new GdeltDocAdapter();
export const arxivAdapter = new ArxivAdapter();
