import { z } from 'zod';
import { FreeProviderAdapter, FreeProviderManifest, ProviderQueryContext, UnifiedEvidenceObservation } from '../gateway/types';
import { buildObservation } from './evidenceHelper';

const gleifSchema = z.object({
  capability: z.enum(['lei_search', 'lei_lookup']).default('lei_search'),
  companyName: z.string().trim().max(150).optional(),
  lei: z.string().trim().max(30).optional(),
});

export class GleifAdapter implements FreeProviderAdapter {
  public readonly manifest: FreeProviderManifest = {
    providerId: 'gleif_lei_api',
    name: 'GLEIF Global LEI Index API',
    category: 'Legal Entity Resolution & Corporate Spine',
    protocol: 'REST',
    priority: 'P0',
    zeroCostClassification: 'VERIFIED_FREE_PUBLIC',
    commercialUseApproved: true,
    commercialUseNotes: 'CC0 Open Data Philosophy (free unlimited legal entity identification up to 60 req/min).',
    licenseTag: 'CC0 Open Data',
    attributionRequired: false,
    attributionTemplate: 'Source: Global Legal Entity Identifier Foundation (GLEIF CC0)',
    creditCardRequired: false,
    requiresKey: false,
    requiredEnvVars: [],
    allowedDomains: ['api.gleif.org'],
    docsUrl: 'https://documenter.getpostman.com/view/7679680/SVYertHs',
    capabilities: ['lei_search', 'lei_lookup'],
    mappedFeatures: ['UNDERSTAND', 'DISCOVER'],
    ratePolicy: {
      maxPerSecond: 1,
      dailyLimit: 5000,
      monthlyLimit: 100000,
      cacheTtlSeconds: 7 * 24 * 3600,
      maxPayloadBytes: 256 * 1024,
      requestTimeoutMs: 10_000,
      sharedPublicCachePermitted: true,
    },
  };

  public readonly inputSchema = gleifSchema;

  public isConfigured(): boolean {
    return true;
  }

  public async buildRequest(params: Record<string, any>, ctx: ProviderQueryContext) {
    const cap = params.capability || ctx.capability || 'lei_search';
    if (cap === 'lei_lookup' && params.lei) {
      return {
        url: `https://api.gleif.org/api/v1/lei-records/${encodeURIComponent(String(params.lei).trim())}`,
        headers: { Accept: 'application/vnd.api+json' },
      };
    }
    const name = encodeURIComponent(String(params.companyName || '').trim());
    if (!name) throw new Error('companyName or lei is required for GLEIF lookup.');
    return {
      url: `https://api.gleif.org/api/v1/lei-records?filter[entity.legalName]=${name}&page[size]=5`,
      headers: { Accept: 'application/vnd.api+json' },
    };
  }

  public normalizeResponse(rawPayload: any, _requestUrl: string, ctx: ProviderQueryContext) {
    const observations: UnifiedEvidenceObservation[] = [];
    const data = Array.isArray(rawPayload?.data)
      ? rawPayload.data
      : rawPayload?.data
        ? [rawPayload.data]
        : [];

    const isExactLeiLookup = (ctx.params.capability || ctx.capability) === 'lei_lookup';
    const targetName = String(ctx.params.companyName || '').trim().toLowerCase();

    for (const rec of data.slice(0, 5)) {
      const attrs = rec.attributes || {};
      const entity = attrs.entity || {};
      const lei = attrs.lei || rec.id;
      const legalName = entity.legalName?.name || lei;
      const exactNameMatch = Boolean(targetName && legalName.toLowerCase() === targetName);
      const jurisdiction = entity.jurisdiction || entity.headquartersAddress?.country || 'Global';
      const city = entity.headquartersAddress?.city || '';
      const status = entity.status || 'UNKNOWN';
      const regStatus = attrs.registration?.status || 'UNKNOWN';

      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: `https://search.gleif.org/#/record/${lei}`,
          sourceTitle: `GLEIF LEI Record: ${legalName} (${lei})`,
          sourcePublicationDate: attrs.registration?.lastUpdateDate,
          entityIdentity: legalName,
          geographicScope: jurisdiction,
          category: 'Trust Signals',
          confidence: isExactLeiLookup || exactNameMatch ? 'HIGH' : 'MEDIUM',
          claim: `${legalName} holds canonical LEI ${lei} (Entity Status: ${status}, Registration: ${regStatus}, Jurisdiction: ${jurisdiction}${city ? `, HQ: ${city}` : ''}).`,
          supportingText: `LegalForm=${entity.legalForm?.id || 'N/A'}, Category=${entity.category || 'N/A'}, InitialReg=${attrs.registration?.initialRegistrationDate || 'N/A'}`,
          dataFreshness: attrs.registration?.lastUpdateDate ? `Updated ${String(attrs.registration.lastUpdateDate).slice(0, 10)}` : 'Official LEI Registry',
          confidenceBasis: isExactLeiLookup || exactNameMatch ? 'REGULATORY_FILING' : 'DIRECT_PRIMARY_EXCERPT',
          confidenceMethodology:
            isExactLeiLookup || exactNameMatch
              ? 'Official GLEIF Global LEI exact entity match'
              : 'Candidate GLEIF LEI name search (disambiguate jurisdiction before binding)',
        })
      );
    }

    return { observations, rawSummary: { count: observations.length } };
  }
}

export const gleifAdapter = new GleifAdapter();
