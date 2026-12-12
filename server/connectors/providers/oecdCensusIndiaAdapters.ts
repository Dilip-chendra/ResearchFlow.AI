import { z } from 'zod';
import {
  FreeProviderAdapter,
  FreeProviderManifest,
  ProviderQueryContext,
  UnifiedEvidenceObservation,
} from '../gateway/types';
import { buildObservation } from './evidenceHelper';

// 1. OECD SDMX API (CC BY 4.0; strip OECD logo / prohibit implied endorsement)
const oecdSchema = z.object({
  capability: z.enum(['sdmx_series']).default('sdmx_series'),
  dataflow: z.string().trim().min(3).max(80).default('OECD.SDD.STES,DSD_STES@DF_CLI'),
  key: z.string().trim().max(80).default('.M.LI...AA...H'),
  lastNObservations: z.number().int().min(1).max(6).default(2),
});

export class OecdSdmxAdapter implements FreeProviderAdapter {
  public readonly manifest: FreeProviderManifest = {
    providerId: 'oecd_sdmx_api',
    name: 'OECD SDMX Public Data API',
    category: 'OECD Economic & Industry Benchmarks',
    protocol: 'SDMX',
    priority: 'P1',
    zeroCostClassification: 'VERIFIED_FREE_PUBLIC',
    commercialUseApproved: true,
    commercialUseNotes:
      'OECD Content under CC BY 4.0. Must attribute OECD without displaying official OECD logos or implying OECD endorsement.',
    licenseTag: 'CC BY 4.0 (No OECD Logo / No Endorsement)',
    attributionRequired: true,
    attributionTemplate: 'Source: OECD SDMX Public Data (CC BY 4.0 — Independent analysis, not endorsed by OECD)',
    creditCardRequired: false,
    requiresKey: false,
    requiredEnvVars: [],
    allowedDomains: ['sdmx.oecd.org'],
    docsUrl: 'https://www.oecd.org/en/about/terms-conditions.html',
    capabilities: ['sdmx_series'],
    mappedFeatures: ['UNDERSTAND', 'DECIDE'],
    ratePolicy: {
      maxPerSecond: 1,
      dailyLimit: 1000,
      monthlyLimit: 20000,
      cacheTtlSeconds: 24 * 3600,
      maxPayloadBytes: 512 * 1024,
      requestTimeoutMs: 12_000,
      sharedPublicCachePermitted: true,
    },
  };

  public readonly inputSchema = oecdSchema;

  public isConfigured(): boolean {
    return true;
  }

  public async buildRequest(params: Record<string, any>) {
    const flow = encodeURIComponent(String(params.dataflow || 'OECD.SDD.STES,DSD_STES@DF_CLI'));
    const key = String(params.key || '.M.LI...AA...H').replace(/[^A-Za-z0-9._-]/g, '');
    const n = Math.min(6, Math.max(1, Number(params.lastNObservations || 2)));
    return {
      url: `https://sdmx.oecd.org/public/rest/data/${flow}/${key}?lastNObservations=${n}&format=jsondata`,
      headers: { Accept: 'application/json' },
    };
  }

  public normalizeResponse(rawPayload: any, _requestUrl: string, ctx: ProviderQueryContext) {
    const observations: UnifiedEvidenceObservation[] = [];
    const dataSets = Array.isArray(rawPayload?.data?.dataSets) ? rawPayload.data.dataSets : [];
    const seriesObj = dataSets[0]?.series || {};
    const firstSeriesKey = Object.keys(seriesObj)[0];
    if (firstSeriesKey) {
      const obsMap = seriesObj[firstSeriesKey]?.observations || {};
      const keys = Object.keys(obsMap);
      const lastVal = keys.length > 0 ? Number(obsMap[keys[keys.length - 1]]?.[0]) : undefined;
      if (typeof lastVal === 'number' && Number.isFinite(lastVal)) {
        observations.push(
          buildObservation({
            manifest: this.manifest,
            ctx,
            sourceUrl: 'https://data-explorer.oecd.org/',
            sourceTitle: `OECD SDMX Series (${String(ctx.params.dataflow || 'OECD')})`,
            category: 'Positioning',
            confidence: 'HIGH',
            claim: `OECD SDMX reported ${keys.length} recent observation(s); latest value = ${lastVal}.`,
            supportingText: `OECD CC BY 4.0 public SDMX record (non-endorsed).`,
            numericalValue: lastVal,
            originalUnits: 'oecd_index',
            confidenceBasis: 'OFFICIAL_STATISTICS',
            confidenceMethodology: 'OECD SDMX-JSON v2 API',
          })
        );
      }
    }
    return { observations, rawSummary: { seriesCount: Object.keys(seriesObj).length } };
  }
}

// 2. US Census Bureau API (Requires free US_CENSUS_API_KEY)
const censusSchema = z.object({
  capability: z.enum(['cbp_naics']).default('cbp_naics'),
  naics2017: z.string().trim().regex(/^\d{2,6}$/).default('511210'),
  year: z.number().int().min(2017).max(2023).default(2021),
});

export class UsCensusAdapter implements FreeProviderAdapter {
  private get apiKey(): string {
    return (process.env.US_CENSUS_API_KEY || '').trim();
  }

  public readonly manifest: FreeProviderManifest = {
    providerId: 'us_census_api',
    name: 'U.S. Census Bureau Business Patterns (CBP)',
    category: 'U.S. NAICS Industry & Establishment Sizing',
    protocol: 'REST',
    priority: 'P1',
    zeroCostClassification: 'VERIFIED_FREE_AUTHENTICATED',
    commercialUseApproved: true,
    commercialUseNotes: 'U.S. Federal Works (17 U.S.C. 105 Public Domain). Requires free US_CENSUS_API_KEY (no credit card).',
    licenseTag: 'U.S. Public Domain (17 U.S.C. 105)',
    attributionRequired: true,
    attributionTemplate: 'Source: U.S. Census Bureau County Business Patterns API',
    creditCardRequired: false,
    requiresKey: true,
    requiredEnvVars: ['US_CENSUS_API_KEY'],
    allowedDomains: ['api.census.gov'],
    docsUrl: 'https://www.census.gov/data/developers.html',
    capabilities: ['cbp_naics'],
    mappedFeatures: ['UNDERSTAND', 'DECIDE'],
    ratePolicy: {
      maxPerSecond: 2,
      dailyLimit: 500,
      monthlyLimit: 15000,
      cacheTtlSeconds: 7 * 24 * 3600,
      maxPayloadBytes: 256 * 1024,
      requestTimeoutMs: 10_000,
      sharedPublicCachePermitted: true,
    },
  };

  public readonly inputSchema = censusSchema;

  public isConfigured(): boolean {
    return this.apiKey.length >= 10;
  }

  public async buildRequest(params: Record<string, any>) {
    if (!this.isConfigured()) {
      throw new Error('US_CENSUS_API_KEY is not configured ($0 free signup at api.census.gov).');
    }
    const year = Number(params.year || 2021);
    const naics = encodeURIComponent(String(params.naics2017 || '511210'));
    return {
      url: `https://api.census.gov/data/${year}/cbp?get=NAME,ESTAB,EMP,PAYANN&for=us:*&NAICS2017=${naics}&key=${encodeURIComponent(this.apiKey)}`,
      headers: { Accept: 'application/json' },
    };
  }

  public normalizeResponse(rawPayload: any, _requestUrl: string, ctx: ProviderQueryContext) {
    const observations: UnifiedEvidenceObservation[] = [];
    if (Array.isArray(rawPayload) && rawPayload.length >= 2) {
      const headers = rawPayload[0] as string[];
      const row = rawPayload[1] as string[];
      const idx = (k: string) => headers.indexOf(k);
      const estab = Number(row[idx('ESTAB')] || 0);
      const emp = Number(row[idx('EMP')] || 0);
      const naics = String(ctx.params.naics2017 || '511210');
      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: 'https://data.census.gov/',
          sourceTitle: `U.S. Census CBP NAICS ${naics}`,
          entityIdentity: naics,
          category: 'Positioning',
          confidence: 'HIGH',
          claim: `U.S. NAICS ${naics} accounts for ${estab.toLocaleString()} employer establishments employing ${emp.toLocaleString()} staff.`,
          supportingText: `Official Census CBP row: ${JSON.stringify(row)}`,
          numericalValue: estab,
          originalUnits: 'establishments',
          confidenceBasis: 'OFFICIAL_STATISTICS',
          confidenceMethodology: 'U.S. Census Bureau CBP REST API',
        })
      );
    }
    return { observations, rawSummary: { rows: Array.isArray(rawPayload) ? rawPayload.length - 1 : 0 } };
  }
}

// 3. Open Government Data India (data.gov.in — Requires free DATA_GOV_IN_API_KEY)
const dataGovInSchema = z.object({
  capability: z.enum(['resource_records']).default('resource_records'),
  resourceId: z.string().trim().min(5).max(80).default('9ef84268-d588-465a-a308-a864a43d0070'),
  limit: z.number().int().min(1).max(20).default(5),
});

export class DataGovInAdapter implements FreeProviderAdapter {
  private get apiKey(): string {
    return (process.env.DATA_GOV_IN_API_KEY || '').trim();
  }

  public readonly manifest: FreeProviderManifest = {
    providerId: 'data_gov_in_api',
    name: 'Open Government Data India (data.gov.in)',
    category: 'India Sector & Economic Datasets (NDSAP)',
    protocol: 'REST',
    priority: 'P1',
    zeroCostClassification: 'VERIFIED_FREE_AUTHENTICATED',
    commercialUseApproved: true,
    commercialUseNotes:
      'Government Open Data License - India (NDSAP). Mandatory dataset/ministry attribution; <= 2 RPS.',
    licenseTag: 'Government Open Data License - India (NDSAP)',
    attributionRequired: true,
    attributionTemplate: 'Source: Open Government Data (OGD) Platform India (data.gov.in) under GODL-India',
    creditCardRequired: false,
    requiresKey: true,
    requiredEnvVars: ['DATA_GOV_IN_API_KEY'],
    allowedDomains: ['api.data.gov.in'],
    docsUrl: 'https://data.gov.in/help/how-use-datasets-apis',
    capabilities: ['resource_records'],
    mappedFeatures: ['UNDERSTAND', 'DECIDE'],
    ratePolicy: {
      maxPerSecond: 2,
      dailyLimit: 1000,
      monthlyLimit: 25000,
      cacheTtlSeconds: 12 * 3600,
      maxPayloadBytes: 256 * 1024,
      requestTimeoutMs: 10_000,
      sharedPublicCachePermitted: true,
    },
  };

  public readonly inputSchema = dataGovInSchema;

  public isConfigured(): boolean {
    return this.apiKey.length >= 10;
  }

  public async buildRequest(params: Record<string, any>) {
    if (!this.isConfigured()) {
      throw new Error('DATA_GOV_IN_API_KEY is not configured ($0 free registration on data.gov.in).');
    }
    const resourceId = encodeURIComponent(String(params.resourceId || '9ef84268-d588-465a-a308-a864a43d0070'));
    const limit = Math.min(20, Math.max(1, Number(params.limit || 5)));
    return {
      url: `https://api.data.gov.in/resource/${resourceId}?api-key=${encodeURIComponent(this.apiKey)}&format=json&limit=${limit}`,
      headers: { Accept: 'application/json' },
    };
  }

  public normalizeResponse(rawPayload: any, _requestUrl: string, ctx: ProviderQueryContext) {
    const observations: UnifiedEvidenceObservation[] = [];
    const records = Array.isArray(rawPayload?.records) ? rawPayload.records : [];
    const title = String(rawPayload?.title || `India OGD Resource ${ctx.params.resourceId}`);
    if (records.length > 0) {
      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: 'https://data.gov.in/',
          sourceTitle: title,
          category: 'Positioning',
          confidence: 'HIGH',
          claim: `data.gov.in "${title}" returned ${records.length} official NDSAP records.`,
          supportingText: JSON.stringify(records[0]).slice(0, 350),
          numericalValue: records.length,
          originalUnits: 'records',
          confidenceBasis: 'OFFICIAL_STATISTICS',
          confidenceMethodology: 'India NDSAP OGD API',
        })
      );
    }
    return { observations, rawSummary: { count: records.length, title } };
  }
}

export const oecdSdmxAdapter = new OecdSdmxAdapter();
export const usCensusAdapter = new UsCensusAdapter();
export const dataGovInAdapter = new DataGovInAdapter();
