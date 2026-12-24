import { z } from 'zod';
import { FreeProviderAdapter, FreeProviderManifest, ProviderQueryContext, UnifiedEvidenceObservation } from '../gateway/types';
import { buildObservation } from './evidenceHelper';

const frankfurterSchema = z.object({
  capability: z.enum(['latest_rates', 'historical_rates', 'currencies', 'convert']).default('latest_rates'),
  base: z.string().trim().length(3).default('USD'),
  targets: z.array(z.string().trim().length(3)).optional(),
  date: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  amount: z.number().positive().optional(),
});

export class FrankfurterAdapter implements FreeProviderAdapter {
  public readonly manifest: FreeProviderManifest = {
    providerId: 'frankfurter_api',
    name: 'Frankfurter ECB Foreign Exchange API',
    category: 'Currency Normalization & Reference Rates',
    protocol: 'REST',
    priority: 'P0',
    zeroCostClassification: 'VERIFIED_FREE_PUBLIC',
    commercialUseApproved: true,
    commercialUseNotes: 'MIT licensed ECB daily reference FX rates. Must NOT be represented as real-time executable trading quotes.',
    licenseTag: 'MIT Open Source / ECB Reference Data',
    attributionRequired: false,
    attributionTemplate: 'Source: Frankfurter API / European Central Bank daily reference rates (not executable market quotes)',
    creditCardRequired: false,
    requiresKey: false,
    requiredEnvVars: [],
    allowedDomains: ['api.frankfurter.dev'],
    docsUrl: 'https://frankfurter.dev/docs',
    capabilities: ['latest_rates', 'historical_rates', 'currencies', 'convert'],
    mappedFeatures: ['UNDERSTAND', 'DECIDE'],
    ratePolicy: {
      maxPerSecond: 3,
      dailyLimit: 5000,
      monthlyLimit: 100000,
      cacheTtlSeconds: 24 * 3600,
      maxPayloadBytes: 64 * 1024,
      requestTimeoutMs: 8_000,
      sharedPublicCachePermitted: true,
    },
  };

  public readonly inputSchema = frankfurterSchema;

  public isConfigured(): boolean {
    return true;
  }

  public async buildRequest(params: Record<string, any>, ctx: ProviderQueryContext) {
    const cap = params.capability || ctx.capability || 'latest_rates';
    if (cap === 'currencies') {
      return { url: 'https://api.frankfurter.dev/v1/currencies' };
    }
    const base = encodeURIComponent(String(params.base || 'USD').toUpperCase());
    const symbols =
      Array.isArray(params.targets) && params.targets.length > 0
        ? `&symbols=${encodeURIComponent(params.targets.map((t: string) => t.toUpperCase()).join(','))}`
        : '';
    const datePath =
      cap === 'historical_rates'
        ? (() => {
            if (!params.date || !/^\d{4}-\d{2}-\d{2}$/.test(String(params.date))) {
              throw new Error('historical_rates requires a valid YYYY-MM-DD date parameter.');
            }
            return String(params.date);
          })()
        : 'latest';
    return {
      url: `https://api.frankfurter.dev/v1/${datePath}?base=${base}${symbols}`,
    };
  }

  public normalizeResponse(rawPayload: any, _requestUrl: string, ctx: ProviderQueryContext) {
    const observations: UnifiedEvidenceObservation[] = [];

    if ((ctx.params.capability || ctx.capability) === 'currencies' && rawPayload && typeof rawPayload === 'object') {
      const codes = Object.keys(rawPayload);
      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: 'https://frankfurter.dev/',
          sourceTitle: 'ECB Supported Reference Currencies',
          sourcePublicationDate: new Date().toISOString().slice(0, 10),
          category: 'Positioning',
          claim: `Frankfurter supports ${codes.length} ECB reference currencies (${codes.slice(0, 10).join(', ')}...).`,
          supportingText: JSON.stringify(rawPayload).slice(0, 450),
          numericalValue: codes.length,
          originalUnits: 'currencies',
          confidenceBasis: 'OFFICIAL_STATISTICS',
          confidenceMethodology: 'Official ECB reference currency list via Frankfurter MIT API',
        })
      );
      return { observations, rawSummary: { currencyCount: codes.length, sampleCurrencies: codes.slice(0, 15) } };
    }

    const base = rawPayload?.base || ctx.params.base || 'USD';
    const rateDate = rawPayload?.date || ctx.params.date || 'latest';
    const rates = rawPayload?.rates || {};
    const origAmount = typeof ctx.params.amount === 'number' ? ctx.params.amount : 1;

    for (const [currency, rateVal] of Object.entries(rates)) {
      const numRate = Number(rateVal);
      if (!Number.isFinite(numRate)) continue;
      const converted = origAmount * numRate;
      const formattedVal = converted < 10 ? converted.toFixed(4) : converted.toFixed(2);
      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: `https://api.frankfurter.dev/v1/${rateDate}?base=${base}&symbols=${currency}`,
          sourceTitle: `ECB Reference Rate: ${base} -> ${currency} (${rateDate})`,
          sourcePublicationDate: rateDate,
          category: 'Positioning',
          claim:
            origAmount !== 1
              ? `${origAmount} ${base} = ${formattedVal} ${currency} at ECB reference rate ${numRate} (${rateDate}).`
              : `1 ${base} = ${numRate} ${currency} (ECB daily reference rate on ${rateDate}).`,
          supportingText: `Original amount=${origAmount} ${base}, Rate=${numRate} ${currency}/${base}, Reference Date=${rateDate}. Not an executable FX trading quote.`,
          numericalValue: origAmount !== 1 ? converted : numRate,
          originalUnits: currency,
          originalCurrency: currency,
          normalizedValue: `${formattedVal} ${currency}`,
          dataFreshness: `ECB fix ${rateDate}`,
          confidenceBasis: 'OFFICIAL_STATISTICS',
          confidenceMethodology: 'Deterministic ECB reference rate conversion (non-executable reference rate)',
        })
      );
    }

    return {
      observations,
      rawSummary: { base, date: rateDate, rates },
    };
  }
}

export const frankfurterAdapter = new FrankfurterAdapter();
