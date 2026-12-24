import { z } from 'zod';
import {
  FreeProviderAdapter,
  FreeProviderManifest,
  ProviderQueryContext,
  UnifiedEvidenceObservation,
} from '../gateway/types';
import { buildObservation } from './evidenceHelper';

// 1. Crossref Metadata API (Polite pool via mailto, CC0 metadata only)
const crossrefSchema = z.object({
  capability: z.enum(['search_works']).default('search_works'),
  query: z.string().trim().min(2).max(160),
  rows: z.number().int().min(1).max(10).default(5),
});

export class CrossrefAdapter implements FreeProviderAdapter {
  public readonly manifest: FreeProviderManifest = {
    providerId: 'crossref_api',
    name: 'Crossref Scholarly Metadata API',
    category: 'Scientific Literature & Citation Verification',
    protocol: 'REST',
    priority: 'P1',
    zeroCostClassification: 'VERIFIED_FREE_PUBLIC',
    commercialUseApproved: true,
    commercialUseNotes: 'Crossref open bibliographic metadata (CC0). Metadata/DOIs only; never scrapes paywalled full-text PDFs.',
    licenseTag: 'CC0 1.0 Public Domain (Metadata)',
    attributionRequired: true,
    attributionTemplate: 'Source: Crossref Public Metadata API',
    creditCardRequired: false,
    requiresKey: false,
    requiredEnvVars: [],
    allowedDomains: ['api.crossref.org'],
    docsUrl: 'https://api.crossref.org/swagger-ui/index.html',
    capabilities: ['search_works'],
    mappedFeatures: ['DISCOVER', 'UNDERSTAND'],
    ratePolicy: {
      maxPerSecond: 2,
      dailyLimit: 2500,
      monthlyLimit: 50000,
      cacheTtlSeconds: 24 * 3600,
      maxPayloadBytes: 384 * 1024,
      requestTimeoutMs: 10_000,
      sharedPublicCachePermitted: true,
    },
  };
  public readonly inputSchema = crossrefSchema;
  public isConfigured() { return true; }

  public async buildRequest(params: Record<string, any>) {
    const q = encodeURIComponent(String(params.query || 'market intelligence'));
    const rows = Math.min(10, Math.max(1, Number(params.rows || 5)));
    return {
      url: `https://api.crossref.org/works?query=${q}&rows=${rows}&mailto=contact@researchflow.ai`,
      headers: { Accept: 'application/json' },
    };
  }

  public normalizeResponse(rawPayload: any, _url: string, ctx: ProviderQueryContext) {
    const items = Array.isArray(rawPayload?.message?.items) ? rawPayload.message.items : [];
    const observations: UnifiedEvidenceObservation[] = [];
    for (const item of items.slice(0, Number(ctx.params.rows || 5))) {
      const title = Array.isArray(item?.title) ? String(item.title[0] || '').trim() : '';
      const doi = String(item?.DOI || '').trim();
      if (!title || !doi) continue;
      const year = item?.issued?.['date-parts']?.[0]?.[0];
      const pubDate = year ? `${year}-01-01` : undefined;
      const cited = Number(item?.['is-referenced-by-count'] || 0);
      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: `https://doi.org/${doi}`,
          sourceTitle: title,
          sourcePublicationDate: pubDate,
          entityIdentity: doi,
          category: 'Positioning',
          confidence: cited >= 10 ? 'HIGH' : 'MEDIUM',
          claim: `${title} (DOI: ${doi}, cited ${cited} time(s))`,
          supportingText: `Publisher: ${item?.publisher || 'Academic Press'} · Type: ${item?.type || 'journal-article'}`,
          numericalValue: cited,
          originalUnits: 'citations',
          dataFreshness: pubDate || 'Crossref Index',
          confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
          confidenceMethodology: 'Crossref bibliographic metadata API (no copyrighted PDF full-text scraping)',
        })
      );
    }
    return { observations, rawSummary: { count: observations.length } };
  }
}

// 2. npm Registry Search API (Technology adoption signals; downloads/stars != revenue)
const npmSchema = z.object({
  capability: z.enum(['search_packages']).default('search_packages'),
  query: z.string().trim().min(2).max(120),
  size: z.number().int().min(1).max(10).default(5),
});

export class NpmRegistryAdapter implements FreeProviderAdapter {
  public readonly manifest: FreeProviderManifest = {
    providerId: 'npm_registry_api',
    name: 'npm Public Registry Search & Telemetry API',
    category: 'JavaScript / SaaS SDK Ecosystem Signals',
    protocol: 'REST',
    priority: 'P1',
    zeroCostClassification: 'VERIFIED_FREE_PUBLIC',
    commercialUseApproved: true,
    commercialUseNotes: 'Public npm registry package metadata & monthly download telemetry. Package adoption is NOT revenue or market share.',
    licenseTag: 'npm Open Package Metadata',
    attributionRequired: false,
    attributionTemplate: 'Source: npm Public Registry (Ecosystem adoption proxy, not revenue)',
    creditCardRequired: false,
    requiresKey: false,
    requiredEnvVars: [],
    allowedDomains: ['registry.npmjs.org'],
    docsUrl: 'https://github.com/npm/registry/blob/main/docs/REGISTRY-API.md',
    capabilities: ['search_packages'],
    mappedFeatures: ['DISCOVER', 'UNDERSTAND'],
    ratePolicy: {
      maxPerSecond: 3,
      dailyLimit: 3000,
      monthlyLimit: 60000,
      cacheTtlSeconds: 6 * 3600,
      maxPayloadBytes: 256 * 1024,
      requestTimeoutMs: 9_000,
      sharedPublicCachePermitted: true,
    },
  };
  public readonly inputSchema = npmSchema;
  public isConfigured() { return true; }

  public async buildRequest(params: Record<string, any>) {
    const q = encodeURIComponent(String(params.query || 'analytics'));
    const size = Math.min(10, Math.max(1, Number(params.size || 5)));
    return { url: `https://registry.npmjs.org/-/v1/search?text=${q}&size=${size}`, headers: { Accept: 'application/json' } };
  }

  public normalizeResponse(rawPayload: any, _url: string, ctx: ProviderQueryContext) {
    const objs = Array.isArray(rawPayload?.objects) ? rawPayload.objects : [];
    const observations: UnifiedEvidenceObservation[] = [];
    for (const obj of objs) {
      const pkg = obj?.package || {};
      const name = String(pkg.name || '').trim();
      if (!name) continue;
      const monthlyDl = Number(obj?.downloads?.monthly || 0);
      const pubUrl = String(pkg?.links?.npm || `https://www.npmjs.com/package/${encodeURIComponent(name)}`);
      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: pubUrl,
          sourceTitle: `npm: ${name}@${pkg.version || 'latest'}`,
          sourcePublicationDate: typeof pkg.date === 'string' ? pkg.date.slice(0, 10) : undefined,
          entityIdentity: name,
          category: 'Features',
          confidence: 'MEDIUM',
          claim: `${name} (${monthlyDl.toLocaleString()} monthly downloads): ${String(pkg.description || '').slice(0, 180)}`,
          supportingText: `npm keywords: ${(pkg.keywords || []).slice(0, 5).join(', ')}`,
          numericalValue: monthlyDl,
          originalUnits: 'monthly_downloads',
          confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
          confidenceMethodology: 'npm registry package search telemetry (ecosystem adoption proxy only)',
        })
      );
    }
    return { observations, rawSummary: { packages: observations.length } };
  }
}

// 3. PyPI JSON API
const pypiSchema = z.object({
  capability: z.enum(['package_metadata']).default('package_metadata'),
  packageName: z.string().trim().min(1).max(100),
});

export class PypiJsonAdapter implements FreeProviderAdapter {
  public readonly manifest: FreeProviderManifest = {
    providerId: 'pypi_json_api',
    name: 'Python Package Index (PyPI) JSON API',
    category: 'Python / AI Ecosystem Intelligence',
    protocol: 'REST',
    priority: 'P1',
    zeroCostClassification: 'VERIFIED_FREE_PUBLIC',
    commercialUseApproved: true,
    commercialUseNotes: 'Public PyPI metadata JSON under PSF open terms. Never equate library releases with financial size.',
    licenseTag: 'PSF Open Package Metadata',
    attributionRequired: false,
    attributionTemplate: 'Source: Python Package Index (PyPI JSON API)',
    creditCardRequired: false,
    requiresKey: false,
    requiredEnvVars: [],
    allowedDomains: ['pypi.org'],
    docsUrl: 'https://warehouse.pypa.io/api-reference/json.html',
    capabilities: ['package_metadata'],
    mappedFeatures: ['DISCOVER', 'UNDERSTAND'],
    ratePolicy: {
      maxPerSecond: 3,
      dailyLimit: 3000,
      monthlyLimit: 60000,
      cacheTtlSeconds: 6 * 3600,
      maxPayloadBytes: 512 * 1024,
      requestTimeoutMs: 9_000,
      sharedPublicCachePermitted: true,
    },
  };
  public readonly inputSchema = pypiSchema;
  public isConfigured() { return true; }

  public async buildRequest(params: Record<string, any>) {
    const pkg = encodeURIComponent(String(params.packageName || 'httpx').toLowerCase().replace(/[^a-z0-9._-]/g, '-'));
    return { url: `https://pypi.org/pypi/${pkg}/json`, headers: { Accept: 'application/json' } };
  }

  public normalizeResponse(rawPayload: any, _url: string, ctx: ProviderQueryContext) {
    const info = rawPayload?.info || {};
    const name = String(info.name || ctx.params.packageName || '');
    const observations: UnifiedEvidenceObservation[] = [];
    if (name) {
      const releasesCount = Object.keys(rawPayload?.releases || {}).length;
      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: String(info.package_url || `https://pypi.org/project/${encodeURIComponent(name)}/`),
          sourceTitle: `PyPI: ${name} v${info.version || 'latest'}`,
          entityIdentity: name,
          category: 'Features',
          confidence: 'HIGH',
          claim: `${name} v${info.version || ''} (${releasesCount} releases, license ${info.license || 'unspecified'}): ${String(info.summary || '').slice(0, 180)}`,
          supportingText: `Requires Python: ${info.requires_python || 'any'} · Home: ${info.home_page || 'N/A'}`,
          numericalValue: releasesCount,
          originalUnits: 'releases',
          confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
          confidenceMethodology: 'PyPI official JSON API metadata record',
        })
      );
    }
    return { observations, rawSummary: { package: name, version: info.version } };
  }
}

// 4. Wikimedia REST API (Wikipedia entity summary, CC BY-SA 4.0)
const wikiSchema = z.object({
  capability: z.enum(['page_summary']).default('page_summary'),
  title: z.string().trim().min(1).max(160),
});

export class WikimediaRestAdapter implements FreeProviderAdapter {
  public readonly manifest: FreeProviderManifest = {
    providerId: 'wikimedia_rest_api',
    name: 'Wikimedia / Wikipedia REST v1 Summary API',
    category: 'Encyclopedic Entity Context',
    protocol: 'REST',
    priority: 'P1',
    zeroCostClassification: 'VERIFIED_FREE_PUBLIC',
    commercialUseApproved: true,
    commercialUseNotes: 'CC BY-SA 4.0 / Wikimedia API Etiquette compliant (descriptive User-Agent). Attribution required.',
    licenseTag: 'CC BY-SA 4.0',
    attributionRequired: true,
    attributionTemplate: 'Source: Wikipedia / Wikimedia REST API (CC BY-SA 4.0)',
    creditCardRequired: false,
    requiresKey: false,
    requiredEnvVars: [],
    allowedDomains: ['en.wikipedia.org'],
    docsUrl: 'https://en.wikipedia.org/api/rest_v1/',
    capabilities: ['page_summary'],
    mappedFeatures: ['UNDERSTAND'],
    ratePolicy: {
      maxPerSecond: 2,
      dailyLimit: 3000,
      monthlyLimit: 50000,
      cacheTtlSeconds: 24 * 3600,
      maxPayloadBytes: 128 * 1024,
      requestTimeoutMs: 8_000,
      sharedPublicCachePermitted: true,
    },
  };
  public readonly inputSchema = wikiSchema;
  public isConfigured() { return true; }

  public async buildRequest(params: Record<string, any>) {
    const slug = encodeURIComponent(String(params.title || 'Artificial_intelligence').trim().replace(/\s+/g, '_'));
    return { url: `https://en.wikipedia.org/api/rest_v1/page/summary/${slug}`, headers: { Accept: 'application/json' } };
  }

  public normalizeResponse(rawPayload: any, _url: string, ctx: ProviderQueryContext) {
    const observations: UnifiedEvidenceObservation[] = [];
    const extract = String(rawPayload?.extract || '').trim();
    const title = String(rawPayload?.title || ctx.params.title || '').trim();
    if (extract && title) {
      const pageUrl = String(rawPayload?.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(title)}`);
      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: pageUrl,
          sourceTitle: `${title} — Wikipedia Summary`,
          sourcePublicationDate: typeof rawPayload?.timestamp === 'string' ? rawPayload.timestamp.slice(0, 10) : undefined,
          entityIdentity: title,
          category: 'Positioning',
          confidence: 'MEDIUM',
          claim: extract.slice(0, 320),
          supportingText: String(rawPayload?.description || title),
          confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
          confidenceMethodology: 'Wikimedia REST v1 summary (secondary encyclopedic overview)',
        })
      );
    }
    return { observations, rawSummary: { title } };
  }
}

// 5. USAspending.gov Public Federal Contract Awards API
const usaspendingSchema = z.object({
  capability: z.enum(['award_search']).default('award_search'),
  keyword: z.string().trim().min(2).max(120),
  limit: z.number().int().min(1).max(10).default(5),
});

export class UsaSpendingAdapter implements FreeProviderAdapter {
  public readonly manifest: FreeProviderManifest = {
    providerId: 'usaspending_api',
    name: 'USAspending.gov Federal Procurement API',
    category: 'B2G Public Procurement & Competitor Contract Wins',
    protocol: 'REST',
    priority: 'P1',
    zeroCostClassification: 'VERIFIED_FREE_PUBLIC',
    commercialUseApproved: true,
    commercialUseNotes: 'U.S. Government Public Domain federal contract award data (<= 3 RPS).',
    licenseTag: 'U.S. Public Domain',
    attributionRequired: true,
    attributionTemplate: 'Source: USAspending.gov (U.S. Department of the Treasury)',
    creditCardRequired: false,
    requiresKey: false,
    requiredEnvVars: [],
    allowedDomains: ['api.usaspending.gov'],
    docsUrl: 'https://api.usaspending.gov/docs/endpoints',
    capabilities: ['award_search'],
    mappedFeatures: ['DISCOVER', 'UNDERSTAND'],
    ratePolicy: {
      maxPerSecond: 2,
      dailyLimit: 2000,
      monthlyLimit: 40000,
      cacheTtlSeconds: 24 * 3600,
      maxPayloadBytes: 256 * 1024,
      requestTimeoutMs: 12_000,
      sharedPublicCachePermitted: true,
    },
  };
  public readonly inputSchema = usaspendingSchema;
  public isConfigured() { return true; }

  public async buildRequest(params: Record<string, any>) {
    const keyword = String(params.keyword || 'cloud');
    const limit = Math.min(10, Math.max(1, Number(params.limit || 5)));
    return {
      url: 'https://api.usaspending.gov/api/v2/search/spending_by_award/',
      method: 'POST' as const,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        fields: ['Award ID', 'Recipient Name', 'Award Amount', 'Awarding Agency'],
        filters: {
          keywords: [keyword],
          time_period: [{ start_date: '2024-01-01', end_date: '2026-12-31' }],
          award_type_codes: ['A', 'B', 'C', 'D'],
        },
        limit,
        page: 1,
      }),
    };
  }

  public normalizeResponse(rawPayload: any, _url: string, ctx: ProviderQueryContext) {
    const results = Array.isArray(rawPayload?.results) ? rawPayload.results : [];
    const observations: UnifiedEvidenceObservation[] = [];
    for (const r of results) {
      const awardId = String(r?.['Award ID'] || r?.internal_id || '').trim();
      const recipient = String(r?.['Recipient Name'] || 'Federal Contractor').trim();
      const amount = Number(r?.['Award Amount'] || 0);
      if (!awardId) continue;
      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: r?.generated_internal_id
            ? `https://www.usaspending.gov/award/${encodeURIComponent(r.generated_internal_id)}`
            : 'https://www.usaspending.gov/',
          sourceTitle: `Federal Award ${awardId}: ${recipient}`,
          entityIdentity: recipient,
          category: 'Pricing',
          confidence: 'HIGH',
          claim: `${recipient} awarded federal contract ${awardId} valued at $${Math.round(amount).toLocaleString()} (${r?.['Awarding Agency'] || 'U.S. Agency'}).`,
          supportingText: `Official USAspending federal procurement award record.`,
          numericalValue: amount,
          originalUnits: 'USD',
          confidenceBasis: 'REGULATORY_FILING',
          confidenceMethodology: 'USAspending.gov official federal contract ledger',
        })
      );
    }
    return { observations, rawSummary: { count: observations.length } };
  }
}

// 6. UK Companies House (Free Key OGL v3.0)
export class UkCompaniesHouseAdapter implements FreeProviderAdapter {
  private get apiKey() { return (process.env.UK_COMPANIES_HOUSE_API_KEY || '').trim(); }
  public readonly manifest: FreeProviderManifest = {
    providerId: 'uk_companies_house_api',
    name: 'UK Companies House Public Data API',
    category: 'UK Corporate Entity & Officer Filings',
    protocol: 'REST',
    priority: 'P1',
    zeroCostClassification: 'VERIFIED_FREE_AUTHENTICATED',
    commercialUseApproved: true,
    commercialUseNotes: 'Open Government Licence v3.0 (600 req/5min). Requires free UK_COMPANIES_HOUSE_API_KEY.',
    licenseTag: 'Open Government Licence v3.0',
    attributionRequired: true,
    attributionTemplate: 'Contains public sector information licensed under the Open Government Licence v3.0 (Companies House)',
    creditCardRequired: false,
    requiresKey: true,
    requiredEnvVars: ['UK_COMPANIES_HOUSE_API_KEY'],
    allowedDomains: ['api.company-information.service.gov.uk'],
    docsUrl: 'https://developer-specs.company-information.service.gov.uk/',
    capabilities: ['company_search'],
    mappedFeatures: ['UNDERSTAND', 'DISCOVER'],
    ratePolicy: {
      maxPerSecond: 2,
      dailyLimit: 5000,
      monthlyLimit: 100000,
      cacheTtlSeconds: 24 * 3600,
      maxPayloadBytes: 256 * 1024,
      requestTimeoutMs: 10_000,
      sharedPublicCachePermitted: true,
    },
  };
  public readonly inputSchema = z.object({ capability: z.enum(['company_search']).default('company_search'), query: z.string().trim().min(2).max(120) });
  public isConfigured() { return this.apiKey.length >= 8; }
  public async buildRequest(params: Record<string, any>) {
    if (!this.isConfigured()) throw new Error('UK_COMPANIES_HOUSE_API_KEY is not configured.');
    const auth = Buffer.from(`${this.apiKey}:`).toString('base64');
    return {
      url: `https://api.company-information.service.gov.uk/search/companies?q=${encodeURIComponent(String(params.query))}&items_per_page=5`,
      headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
    };
  }
  public normalizeResponse(rawPayload: any, _url: string, ctx: ProviderQueryContext) {
    const items = Array.isArray(rawPayload?.items) ? rawPayload.items : [];
    const observations = items.slice(0, 5).map((it: any) =>
      buildObservation({
        manifest: this.manifest,
        ctx,
        sourceUrl: `https://find-and-update.company-information.service.gov.uk/company/${encodeURIComponent(String(it.company_number || ''))}`,
        sourceTitle: `${it.title || 'UK Entity'} (#${it.company_number || ''})`,
        sourcePublicationDate: it.date_of_creation,
        entityIdentity: String(it.company_number || ''),
        category: 'Positioning',
        confidence: 'HIGH',
        claim: `${it.title} (UK #${it.company_number}, status: ${it.company_status}, created: ${it.date_of_creation || 'N/A'}).`,
        supportingText: String(it.address_snippet || ''),
        confidenceBasis: 'REGULATORY_FILING',
        confidenceMethodology: 'UK Companies House OGL v3.0 official registry',
      })
    );
    return { observations, rawSummary: { count: observations.length } };
  }
}

// 7. PatentsView API (Free Key CC BY 4.0)
export class PatentsViewAdapter implements FreeProviderAdapter {
  private get apiKey() { return (process.env.PATENTSVIEW_API_KEY || '').trim(); }
  public readonly manifest: FreeProviderManifest = {
    providerId: 'patentsview_api',
    name: 'USPTO PatentsView Patent Intelligence API',
    category: 'R&D Velocity & Patent Filings',
    protocol: 'REST',
    priority: 'P1',
    zeroCostClassification: 'VERIFIED_FREE_AUTHENTICATED',
    commercialUseApproved: true,
    commercialUseNotes: 'CC BY 4.0 (45 req/min). Requires free PATENTSVIEW_API_KEY.',
    licenseTag: 'CC BY 4.0 (USPTO PatentsView)',
    attributionRequired: true,
    attributionTemplate: 'Source: USPTO PatentsView (CC BY 4.0)',
    creditCardRequired: false,
    requiresKey: true,
    requiredEnvVars: ['PATENTSVIEW_API_KEY'],
    allowedDomains: ['search.patentsview.org'],
    docsUrl: 'https://search.patentsview.org/docs/docs/Search%20API/SearchAPI/',
    capabilities: ['patent_search'],
    mappedFeatures: ['DISCOVER', 'UNDERSTAND'],
    ratePolicy: {
      maxPerSecond: 1,
      minIntervalMs: 1500,
      dailyLimit: 2000,
      monthlyLimit: 50000,
      cacheTtlSeconds: 24 * 3600,
      maxPayloadBytes: 256 * 1024,
      requestTimeoutMs: 10_000,
      sharedPublicCachePermitted: true,
    },
  };
  public readonly inputSchema = z.object({ capability: z.enum(['patent_search']).default('patent_search'), query: z.string().trim().min(2).max(120) });
  public isConfigured() { return this.apiKey.length >= 8; }
  public async buildRequest(params: Record<string, any>) {
    if (!this.isConfigured()) throw new Error('PATENTSVIEW_API_KEY is not configured.');
    const qObj = JSON.stringify({ _text_any: { patent_title: String(params.query || 'artificial intelligence') } });
    return {
      url: `https://search.patentsview.org/api/v1/patent/?q=${encodeURIComponent(qObj)}&o=${encodeURIComponent(JSON.stringify({ size: 5 }))}`,
      headers: { 'X-Api-Key': this.apiKey, Accept: 'application/json' },
    };
  }
  public normalizeResponse(rawPayload: any, _url: string, ctx: ProviderQueryContext) {
    const patents = Array.isArray(rawPayload?.patents) ? rawPayload.patents : [];
    const observations = patents.slice(0, 5).map((p: any) =>
      buildObservation({
        manifest: this.manifest,
        ctx,
        sourceUrl: `https://patents.google.com/patent/US${p.patent_id || ''}/en`,
        sourceTitle: `US Patent ${p.patent_id || ''}: ${p.patent_title || ''}`,
        sourcePublicationDate: p.patent_date,
        entityIdentity: String(p.patent_id || ''),
        category: 'Features',
        confidence: 'HIGH',
        claim: `US${p.patent_id}: ${p.patent_title} (granted ${p.patent_date || 'N/A'})`,
        supportingText: String(p.patent_abstract || '').slice(0, 300),
        confidenceBasis: 'REGULATORY_FILING',
        confidenceMethodology: 'USPTO PatentsView official patent registry',
      })
    );
    return { observations, rawSummary: { count: observations.length } };
  }
}

export const crossrefAdapter = new CrossrefAdapter();
export const npmRegistryAdapter = new NpmRegistryAdapter();
export const pypiJsonAdapter = new PypiJsonAdapter();
export const wikimediaRestAdapter = new WikimediaRestAdapter();
export const usaSpendingAdapter = new UsaSpendingAdapter();
export const ukCompaniesHouseAdapter = new UkCompaniesHouseAdapter();
export const patentsViewAdapter = new PatentsViewAdapter();
