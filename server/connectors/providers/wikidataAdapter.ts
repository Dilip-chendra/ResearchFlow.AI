import { z } from 'zod';
import { FreeProviderAdapter, FreeProviderManifest, ProviderQueryContext, UnifiedEvidenceObservation } from '../gateway/types';
import { buildObservation } from './evidenceHelper';

const wikidataSchema = z.object({
  capability: z.enum(['company_resolution', 'entity_facts']).default('company_resolution'),
  query: z.string().trim().max(150).optional(),
  qid: z.string().trim().regex(/^Q\d+$/i, 'Valid Wikidata QID (e.g. Q312) required').optional(),
});

export class WikidataAdapter implements FreeProviderAdapter {
  public readonly manifest: FreeProviderManifest = {
    providerId: 'wikidata_sparql_api',
    name: 'Wikidata Entity & Knowledge Graph API',
    category: 'Canonical Entity & Corporate Relationships',
    protocol: 'REST',
    priority: 'P0',
    zeroCostClassification: 'VERIFIED_FREE_PUBLIC',
    commercialUseApproved: true,
    commercialUseNotes: 'Structured Wikidata statements are CC0 1.0 Public Domain. Bounded single-entity lookups avoid heavy public SPARQL timeouts.',
    licenseTag: 'CC0 1.0 Public Domain (Structured Data)',
    attributionRequired: false,
    attributionTemplate: 'Source: Wikidata Open Knowledge Graph (CC0 1.0)',
    creditCardRequired: false,
    requiresKey: false,
    requiredEnvVars: [],
    allowedDomains: ['www.wikidata.org', 'query.wikidata.org'],
    docsUrl: 'https://www.wikidata.org/wiki/Wikidata:Data_access',
    capabilities: ['company_resolution', 'entity_facts'],
    mappedFeatures: ['UNDERSTAND', 'DISCOVER'],
    ratePolicy: {
      maxPerSecond: 3,
      dailyLimit: 5000,
      monthlyLimit: 100000,
      cacheTtlSeconds: 7 * 24 * 3600,
      maxPayloadBytes: 2 * 1024 * 1024,
      requestTimeoutMs: 10_000,
      sharedPublicCachePermitted: true,
    },
  };

  public readonly inputSchema = wikidataSchema;

  public isConfigured(): boolean {
    return true;
  }

  public async buildRequest(params: Record<string, any>, ctx: ProviderQueryContext) {
    const headers = {
      'User-Agent': process.env.RF_PUBLIC_APP_USER_AGENT || 'ResearchFlowAI/1.0 (contact@researchflow.ai)',
      Accept: 'application/json',
    };
    const cap = params.capability || ctx.capability || 'company_resolution';
    if (cap === 'entity_facts' && params.qid) {
      const qid = String(params.qid).toUpperCase();
      return {
        url: `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${encodeURIComponent(qid)}&props=info|labels|descriptions|claims&languages=en&format=json`,
        headers,
      };
    }

    const q = encodeURIComponent(String(params.query || '').trim());
    if (!q) throw new Error('query or qid is required for Wikidata resolution.');
    return {
      url: `https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${q}&language=en&format=json&limit=5`,
      headers,
    };
  }

  public normalizeResponse(rawPayload: any, _requestUrl: string, ctx: ProviderQueryContext) {
    const observations: UnifiedEvidenceObservation[] = [];

    if ((ctx.params.capability || ctx.capability) === 'entity_facts' && rawPayload?.entities) {
      const firstQid = Object.keys(rawPayload.entities)[0];
      const entity = rawPayload.entities[firstQid];
      if (!entity || entity.missing !== undefined) return { observations, rawSummary: { missing: firstQid } };

      const label = entity.labels?.en?.value || firstQid;
      const desc = entity.descriptions?.en?.value || '';
      const claims = entity.claims || {};
      const website = claims.P856?.[0]?.mainsnak?.datavalue?.value || undefined;
      const lei = claims.P1278?.[0]?.mainsnak?.datavalue?.value || undefined;
      const inception = claims.P571?.[0]?.mainsnak?.datavalue?.value?.time || undefined;

      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: `https://www.wikidata.org/wiki/${firstQid}`,
          sourceTitle: `Wikidata Entity: ${label} (${firstQid})`,
          sourcePublicationDate: entity.modified || undefined,
          entityIdentity: label,
          category: 'Positioning',
          confidence: 'MEDIUM',
          claim: `${label} (${firstQid})${desc ? ` — ${desc}` : ''}.${website ? ` Official website: ${website}.` : ''}${lei ? ` LEI: ${lei}.` : ''}`,
          supportingText: JSON.stringify({ qid: firstQid, website, lei, inception }),
          confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
          confidenceMethodology: 'Wikidata CC0 entity lookup (crowdsourced knowledge graph; verify via official filing)',
        })
      );
      return { observations, rawSummary: { qid: firstQid, label, website, lei } };
    }

    const hits = Array.isArray(rawPayload?.search) ? rawPayload.search : [];
    for (const s of hits.slice(0, 5)) {
      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: `https://www.wikidata.org/wiki/${s.id}`,
          sourceTitle: `Wikidata: ${s.label || s.id}`,
          entityIdentity: s.label || s.id,
          category: 'Positioning',
          confidence: 'MEDIUM',
          claim: `Wikidata entity ${s.id} ("${s.label}"): ${s.description || 'Canonical knowledge graph entry'}.`,
          supportingText: `QID=${s.id}, ConceptURI=${s.concepturi || `https://www.wikidata.org/entity/${s.id}`}`,
          confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
          confidenceMethodology: 'Wikidata wbsearchentities CC0 resolution (candidate disambiguation)',
        })
      );
    }

    return { observations, rawSummary: { count: observations.length } };
  }
}

export const wikidataAdapter = new WikidataAdapter();
