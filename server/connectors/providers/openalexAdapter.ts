import { z } from 'zod';
import { FreeProviderAdapter, FreeProviderManifest, ProviderQueryContext, UnifiedEvidenceObservation } from '../gateway/types';
import { buildObservation } from './evidenceHelper';

const openAlexSchema = z.object({
  capability: z.enum(['search_works', 'search_topics', 'search_institutions']).default('search_works'),
  query: z.string().trim().min(2).max(180),
  perPage: z.number().int().min(1).max(20).default(6),
});

export class OpenAlexAdapter implements FreeProviderAdapter {
  public readonly manifest: FreeProviderManifest = {
    providerId: 'openalex_api',
    name: 'OpenAlex Scholarly Knowledge API',
    category: 'Scientific Literature & R&D Intelligence',
    protocol: 'REST',
    priority: 'P0',
    zeroCostClassification: 'VERIFIED_FREE_PUBLIC',
    commercialUseApproved: true,
    commercialUseNotes: 'CC0 1.0 Public Domain open scholarly metadata; optional free API key never billed.',
    licenseTag: 'CC0 1.0 Public Domain',
    attributionRequired: false,
    attributionTemplate: 'Source: OpenAlex Open Scholarly Knowledge Graph (CC0 1.0)',
    creditCardRequired: false,
    requiresKey: false,
    requiredEnvVars: [],
    allowedDomains: ['api.openalex.org'],
    docsUrl: 'https://help.openalex.org/api/',
    capabilities: ['search_works', 'search_topics', 'search_institutions'],
    mappedFeatures: ['UNDERSTAND', 'DISCOVER'],
    ratePolicy: {
      maxPerSecond: 5,
      dailyLimit: 1000,
      monthlyLimit: 30000,
      cacheTtlSeconds: 24 * 3600,
      maxPayloadBytes: 512 * 1024,
      requestTimeoutMs: 10_000,
      sharedPublicCachePermitted: true,
    },
  };

  public readonly inputSchema = openAlexSchema;

  public isConfigured(): boolean {
    return true;
  }

  public async buildRequest(params: Record<string, any>, ctx: ProviderQueryContext) {
    const cap = params.capability || ctx.capability || 'search_works';
    const q = encodeURIComponent(String(params.query));
    const perPage = Number(params.perPage || 6);
    const key = (process.env.OPENALEX_API_KEY || '').trim();
    const keyParam = key ? `&api_key=${encodeURIComponent(key)}` : '&mailto=contact@researchflow.ai';

    if (cap === 'search_topics') {
      return { url: `https://api.openalex.org/topics?search=${q}&per-page=${perPage}${keyParam}` };
    }
    if (cap === 'search_institutions') {
      return { url: `https://api.openalex.org/institutions?search=${q}&per-page=${perPage}${keyParam}` };
    }
    return {
      url: `https://api.openalex.org/works?search=${q}&sort=relevance_score:desc&per-page=${perPage}${keyParam}`,
    };
  }

  public normalizeResponse(rawPayload: any, _requestUrl: string, ctx: ProviderQueryContext) {
    const cap = ctx.params.capability || ctx.capability || 'search_works';
    const results = Array.isArray(rawPayload?.results) ? rawPayload.results : [];
    const observations: UnifiedEvidenceObservation[] = [];

    if (cap === 'search_topics') {
      for (const t of results) {
        observations.push(
          buildObservation({
            manifest: this.manifest,
            ctx,
            sourceUrl: t.id || 'https://openalex.org',
            sourceTitle: `OpenAlex Research Topic: ${t.display_name}`,
            entityIdentity: t.display_name,
            category: 'Features',
            claim: `Research Topic "${t.display_name}" has ${Number(t.works_count || 0).toLocaleString('en-US')} indexed works and ${Number(t.cited_by_count || 0).toLocaleString('en-US')} citations.`,
            supportingText: String(t.description || `Domain: ${t.domain?.display_name || 'N/A'}, Field: ${t.field?.display_name || 'N/A'}`),
            numericalValue: Number(t.works_count || 0),
            originalUnits: 'publications',
            confidenceBasis: 'OFFICIAL_STATISTICS',
            confidenceMethodology: 'OpenAlex CC0 topic aggregation',
          })
        );
      }
      return { observations, rawSummary: { count: observations.length } };
    }

    if (cap === 'search_institutions') {
      for (const inst of results) {
        observations.push(
          buildObservation({
            manifest: this.manifest,
            ctx,
            sourceUrl: inst.id || 'https://openalex.org',
            sourceTitle: `OpenAlex Institution: ${inst.display_name}`,
            entityIdentity: inst.display_name,
            geographicScope: inst.country_code,
            category: 'Product',
            claim: `${inst.display_name} (${inst.country_code || 'Global'}, ${inst.type || 'Institution'}) produced ${Number(inst.works_count || 0).toLocaleString('en-US')} research works (${Number(inst.cited_by_count || 0).toLocaleString('en-US')} citations).`,
            supportingText: `ROR=${inst.ror || 'N/A'}, Homepage=${inst.homepage_url || 'N/A'}`,
            numericalValue: Number(inst.works_count || 0),
            originalUnits: 'publications',
            confidenceBasis: 'OFFICIAL_STATISTICS',
            confidenceMethodology: 'OpenAlex CC0 institutional metadata',
          })
        );
      }
      return { observations, rawSummary: { count: observations.length } };
    }

    for (const w of results) {
      const venue = w.primary_location?.source?.display_name || 'Scholarly Publication';
      const rawDoi = typeof w.doi === 'string' ? w.doi.trim() : '';
      const pubUrl = rawDoi
        ? rawDoi.startsWith('http')
          ? rawDoi
          : `https://doi.org/${rawDoi.replace(/^doi:/i, '')}`
        : w.id || 'https://openalex.org';
      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: pubUrl,
          sourceTitle: `${w.title || 'Untitled Research Work'} (${w.publication_year || 'N/A'})`,
          sourcePublicationDate: w.publication_date || (w.publication_year ? String(w.publication_year) : undefined),
          entityIdentity: w.authorships?.[0]?.author?.display_name,
          category: 'Features',
          confidence: 'MEDIUM',
          claim: `Paper "${w.title}" (${venue}, ${w.publication_year || 'N/A'}) has ${Number(w.cited_by_count || 0).toLocaleString('en-US')} citations.`,
          supportingText: `Type=${w.type || 'article'}, OpenAccess=${Boolean(w.open_access?.is_oa)}, CitedBy=${w.cited_by_count || 0}, DOI=${w.doi || 'N/A'}`,
          numericalValue: Number(w.cited_by_count || 0),
          originalUnits: 'citations',
          dataFreshness: `Published ${w.publication_year || 'N/A'}`,
          confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
          confidenceMethodology: 'OpenAlex CC0 scholarly publication citation record',
        })
      );
    }

    return {
      observations,
      rawSummary: { totalFound: rawPayload?.meta?.count || results.length, returned: observations.length },
    };
  }
}

export const openAlexAdapter = new OpenAlexAdapter();
