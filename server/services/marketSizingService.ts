import crypto from 'crypto';
import { universalProviderGateway } from '../connectors/gateway/providerGateway';
import { db } from '../db/store';
import { dataGovernanceService } from './dataGovernanceService';
import { logger } from '../utils/logger';
import {
  ExecutionTask,
  MarketMacroBenchmark,
  MarketSizingFormulaAudit,
  MarketSizingReport,
} from '../../src/types';

export interface CalculateMarketSizingInput {
  workspaceId: string;
  marketName: string;
  regionCodes?: string[];
  currency?: string;
  totalAccounts: number;
  annualAcvNative: number;
  addressablePct: number;
  targetSharePct: number;
  baselineAnnualRevenueUsd?: number;
  targetEndRevenueUsd?: number;
  horizonYears?: number;
  annualGrowthOverridePct?: number;
  includeLiveMacro?: boolean;
}

const DEFAULT_FX_TO_USD: Record<string, number> = {
  USD: 1,
  EUR: 1.08,
  GBP: 1.27,
  INR: 0.012,
  CAD: 0.72,
  AUD: 0.65,
};

export function roundMoney(val: number): number {
  return Math.round(val * 100) / 100;
}

export function computeDeterministicCagrPct(startVal: number, endVal: number, years: number): number {
  if (!(startVal > 0 && endVal > 0 && years > 0)) return 0;
  return roundMoney((Math.pow(endVal / startVal, 1 / years) - 1) * 100);
}

export function computeDeterministicYoyPct(priorVal: number, currentVal: number): number {
  if (!(priorVal > 0 && Number.isFinite(currentVal))) return 0;
  return roundMoney(((currentVal - priorVal) / priorVal) * 100);
}

export class MarketSizingService {
  public async calculateAndPersist(input: CalculateMarketSizingInput): Promise<MarketSizingReport> {
    const marketName = input.marketName.trim();
    if (marketName.length < 2) {
      throw new Error('Market segment name must be at least 2 characters.');
    }

    const currency = String(input.currency || 'USD').trim().toUpperCase().slice(0, 3) || 'USD';
    const regionCodes = (input.regionCodes?.length ? input.regionCodes : ['USA', 'IND'])
      .map((c) => c.trim().toUpperCase().slice(0, 3))
      .slice(0, 5);
    const totalAccounts = Math.max(1, Number(input.totalAccounts || 0));
    const annualAcvNative = Math.max(1, Number(input.annualAcvNative || 0));
    const addressablePct = Math.min(100, Math.max(0.1, Number(input.addressablePct || 100)));
    const targetSharePct = Math.min(100, Math.max(0.01, Number(input.targetSharePct || 1)));
    const horizonYears = Math.min(10, Math.max(1, Math.round(Number(input.horizonYears || 3))));
    const includeLiveMacro = input.includeLiveMacro !== false;

    const limitations: string[] = [];
    const attributions: MarketSizingReport['attributions'] = [];
    const macroBenchmarks: MarketMacroBenchmark[] = [];
    const nowIso = new Date().toISOString();

    let fxRateToUsd = DEFAULT_FX_TO_USD[currency] || 1;
    if (currency !== 'USD' && includeLiveMacro) {
      try {
        const fx = await universalProviderGateway.execute('frankfurter_api', {
          workspaceId: input.workspaceId,
          capability: 'latest_rates',
          params: { base: 'USD', targets: [currency] },
        });
        const perUsd = fx.rawSummary?.rates?.[currency];
        if (fx.ok && typeof perUsd === 'number' && perUsd > 0) {
          fxRateToUsd = Number((1 / perUsd).toFixed(6));
          attributions.push({
            providerId: 'frankfurter_api',
            licenseTag: 'MIT / ECB Reference Rates',
            attributionText: 'FX normalized via Frankfurter ECB daily reference rates',
            retrievedAt: nowIso,
          });
        }
      } catch {
        limitations.push(`Used fallback FX rate (${fxRateToUsd}) because Frankfurter FX lookup was unavailable.`);
      }
    }

    const annualAcvUsd = roundMoney(annualAcvNative * fxRateToUsd);
    const tamUsd = roundMoney(totalAccounts * annualAcvUsd);
    const samUsd = roundMoney(tamUsd * (addressablePct / 100));
    const somUsd = roundMoney(samUsd * (targetSharePct / 100));

    let imfGrowthPct: number | undefined;
    if (includeLiveMacro) {
      const [imfRes, wbRes, euRes] = await Promise.allSettled([
        universalProviderGateway.execute('imf_sdmx_api', {
          workspaceId: input.workspaceId,
          capability: 'weo_indicator',
          params: { indicator: 'NGDP_RPCH', countries: regionCodes, startYear: 2023, endYear: 2026 },
        }),
        universalProviderGateway.execute('world_bank_api', {
          workspaceId: input.workspaceId,
          capability: 'macro_indicator',
          params: { indicator: 'NY.GDP.MKTP.KD.ZG', countryCode: regionCodes[0] || 'USA', perPage: 3 },
        }),
        regionCodes.some((c) => ['DEU', 'FRA', 'EUU'].includes(c))
          ? universalProviderGateway.execute('eurostat_api', {
              workspaceId: input.workspaceId,
              capability: 'dataset_indicator',
              params: { dataset: 'isoc_sk_dskl_i21', geo: 'DE', lastTimePeriod: 2 },
            })
          : Promise.resolve(null),
      ]);

      const pushMacroObs = (obs: any, defaultRegion: string, defaultLicense: string, defaultPeriod: string) => {
        if (typeof obs.numericalValue !== 'number') return;
        macroBenchmarks.push({
          providerId: obs.providerId,
          indicatorTitle: obs.sourceTitle,
          regionCode: obs.entityIdentity || defaultRegion,
          value: roundMoney(obs.numericalValue),
          units: obs.originalUnits || '%',
          period: obs.dataFreshness || defaultPeriod,
          sourceUrl: obs.sourceUrl,
          licenseTag: obs.licenseRestrictions || defaultLicense,
          attributionText: obs.attribution,
          aiUsagePolicy: obs.providerId === 'fred_api' ? 'PROHIBITED_DETERMINISTIC_ONLY' : 'ALLOWED_SYNTHESIS',
        });
      };

      if (imfRes.status === 'fulfilled' && imfRes.value?.ok) {
        for (const obs of imfRes.value.observations) {
          if (typeof obs.numericalValue === 'number') {
            if (imfGrowthPct === undefined) imfGrowthPct = obs.numericalValue;
            pushMacroObs(obs, regionCodes[0], 'IMF Terms of Use', 'WEO');
          }
        }
        if (imfRes.value.observations.length > 0) {
          attributions.push({
            providerId: 'imf_sdmx_api',
            licenseTag: 'IMF Terms of Use',
            attributionText: imfRes.value.observations[0].attribution,
            retrievedAt: nowIso,
          });
        }
      } else {
        limitations.push('IMF DataMapper macro forecast was unreachable; projections remain independent of IMF GDP growth.');
      }

      if (wbRes.status === 'fulfilled' && wbRes.value?.ok && wbRes.value.observations.length > 0) {
        const obs = wbRes.value.observations[0];
        pushMacroObs(obs, regionCodes[0], 'CC BY 4.0', 'Latest');
        attributions.push({
          providerId: 'world_bank_api',
          licenseTag: 'CC BY 4.0',
          attributionText: obs.attribution,
          retrievedAt: nowIso,
        });
      }

      if (euRes.status === 'fulfilled' && euRes.value && euRes.value.ok && euRes.value.observations.length > 0) {
        const obs = euRes.value.observations[0];
        pushMacroObs(obs, 'DE', 'EC Reuse Notice', 'EU');
        attributions.push({
          providerId: 'eurostat_api',
          licenseTag: 'EC Reuse Notice',
          attributionText: obs.attribution,
          retrievedAt: nowIso,
        });
      }
    }

    const baseRev =
      typeof input.baselineAnnualRevenueUsd === 'number' && input.baselineAnnualRevenueUsd > 0
        ? input.baselineAnnualRevenueUsd
        : undefined;
    const endRev =
      typeof input.targetEndRevenueUsd === 'number' && input.targetEndRevenueUsd > 0
        ? input.targetEndRevenueUsd
        : undefined;

    const computedCagrPct =
      baseRev && endRev
        ? computeDeterministicCagrPct(baseRev, endRev, horizonYears)
        : typeof input.annualGrowthOverridePct === 'number'
          ? roundMoney(input.annualGrowthOverridePct)
          : imfGrowthPct !== undefined
            ? roundMoney(imfGrowthPct)
            : 0;

    const yoyGrowthPct = baseRev && endRev ? computeDeterministicYoyPct(baseRev, endRev) : undefined;

    const currentYear = new Date().getUTCFullYear();
    const projectionSeries: MarketSizingReport['projectionSeries'] = [];
    for (let yrIdx = 0; yrIdx <= horizonYears; yrIdx++) {
      const factor = Math.pow(1 + computedCagrPct / 100, yrIdx);
      projectionSeries.push({
        year: currentYear + yrIdx,
        somProjectedUsd: roundMoney(somUsd * factor),
        appliedAnnualGrowthPct: computedCagrPct,
      });
    }

    const formulaAudits: MarketSizingFormulaAudit[] = [
      {
        metric: 'TAM',
        formulaExpression: 'Total Target Accounts × Annual ACV (USD)',
        inputsUsed: { totalAccounts, annualAcvNative, currency, fxRateToUsd, annualAcvUsd },
        resultDisplay: `$${tamUsd.toLocaleString()} USD`,
      },
      {
        metric: 'SAM',
        formulaExpression: 'TAM × (Addressable Segment % / 100)',
        inputsUsed: { tamUsd, addressablePct },
        resultDisplay: `$${samUsd.toLocaleString()} USD`,
      },
      {
        metric: 'SOM',
        formulaExpression: 'SAM × (Target Capture Share % / 100)',
        inputsUsed: { samUsd, targetSharePct },
        resultDisplay: `$${somUsd.toLocaleString()} USD`,
      },
      {
        metric: 'CAGR',
        formulaExpression:
          baseRev && endRev
            ? '((End Revenue / Baseline Revenue) ^ (1 / Horizon Years) - 1) × 100'
            : 'Explicit User Growth Rate or Separate Macro Benchmark Reference (%)',
        inputsUsed: {
          baselineAnnualRevenueUsd: baseRev ?? 'N/A',
          targetEndRevenueUsd: endRev ?? 'N/A',
          horizonYears,
          imfBenchmarkPct: imfGrowthPct ?? 'N/A',
        },
        resultDisplay: `${computedCagrPct}%`,
      },
    ];

    if (yoyGrowthPct !== undefined) {
      formulaAudits.push({
        metric: 'YOY',
        formulaExpression: '((Target - Baseline) / Baseline) × 100',
        inputsUsed: { baselineAnnualRevenueUsd: baseRev!, targetEndRevenueUsd: endRev! },
        resultDisplay: `${yoyGrowthPct}%`,
      });
    }

    const report: MarketSizingReport = {
      id: `msize_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      workspaceId: input.workspaceId,
      marketName,
      regionCodes,
      currency,
      fxRateToUsd,
      totalAccounts,
      annualAcvNative,
      annualAcvUsd,
      addressablePct,
      targetSharePct,
      tamUsd,
      samUsd,
      somUsd,
      baselineAnnualRevenueUsd: baseRev,
      targetEndRevenueUsd: endRev,
      horizonYears,
      cagrPct: computedCagrPct,
      yoyGrowthPct,
      projectionSeries,
      formulaAudits,
      macroBenchmarks,
      attributions,
      limitations,
      llmTokensUsed: 0,
      retrievalCostUsd: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.saveMarketSizingReport(report);
    for (const bm of macroBenchmarks) {
      // dataGovernanceService strictly skips fred_api from persistent storage & AI synthesis
      await dataGovernanceService
        .recordTemporalObservation({
          workspaceId: input.workspaceId,
          entityNodeId: report.id,
          entityType: 'MARKET',
          canonicalEntityId: `market:${marketName.toLowerCase()}`,
          observationType: 'macro_benchmark',
          normalizedValue: {
            indicatorTitle: bm.indicatorTitle,
            regionCode: bm.regionCode,
            value: bm.value,
            units: bm.units,
            period: bm.period,
          },
          summaryText: `${bm.indicatorTitle} (${bm.regionCode}): ${bm.value}${bm.units}`,
          sourceProviderId: bm.providerId,
          sourceUrl: bm.sourceUrl,
          observedAt: nowIso,
          geographicScope: bm.regionCode,
          units: bm.units,
          confidenceBasis: 'OFFICIAL_STATISTICS',
          extractionMethod: 'GATEWAY_MACRO_INDICATOR',
          epistemicLabel: 'OBSERVED_FACT',
          licenseTag: bm.licenseTag,
        })
        .catch(() => {});
    }
    logger.info(
      `[PHASE2C] Market sizing computed for "${marketName}" (ws=${input.workspaceId}): TAM=$${tamUsd}, SAM=$${samUsd}, SOM=$${somUsd}, LLM tokens=0, cost=$0`
    );
    return report;
  }

  public createGtmTask(workspaceId: string, reportId: string): ExecutionTask {
    const report = db.getMarketSizingReport(reportId, workspaceId);
    if (!report) {
      throw new Error('Market sizing report not found in this workspace.');
    }
    const task: ExecutionTask = {
      id: `task_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      researchJobId: '',
      workspaceId,
      title: `Validate GTM plan for ${report.marketName} (SOM $${report.somUsd.toLocaleString()})`.slice(0, 140),
      description: `Deterministic bottom-up model: ${report.totalAccounts.toLocaleString()} accounts × $${report.annualAcvUsd.toLocaleString()} ACV -> TAM $${report.tamUsd.toLocaleString()} / SAM $${report.samUsd.toLocaleString()} / SOM $${report.somUsd.toLocaleString()} (${report.cagrPct}% CAGR over ${report.horizonYears}y, 0 LLM tokens).`,
      recommendedAction: `Target top ${report.addressablePct}% addressable accounts in ${report.regionCodes.join(', ')} to capture ${report.targetSharePct}% SOM.`,
      evidenceReference: report.macroBenchmarks[0]?.sourceUrl || 'Deterministic Bottom-Up Model',
      priority: report.somUsd >= 1_000_000 ? 'HIGH' : 'MEDIUM',
      category: 'Content',
      status: 'TODO',
      createdAt: new Date().toISOString(),
    };
    db.saveTask(task);
    return task;
  }
}

export const marketSizingService = new MarketSizingService();
