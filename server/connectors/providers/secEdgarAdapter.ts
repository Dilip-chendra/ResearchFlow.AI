import { z } from 'zod';
import { FreeProviderAdapter, FreeProviderManifest, ProviderQueryContext, UnifiedEvidenceObservation } from '../gateway/types';
import { buildObservation, padCik } from './evidenceHelper';

const secEdgarSchema = z.object({
  capability: z.enum(['ticker_lookup', 'company_submissions', 'company_facts']).default('company_submissions'),
  ticker: z.string().trim().max(16).optional(),
  cik: z.union([z.string().trim(), z.number()]).optional(),
  companyQuery: z.string().trim().max(120).optional(),
});

export class SecEdgarAdapter implements FreeProviderAdapter {
  public readonly manifest: FreeProviderManifest = {
    providerId: 'sec_edgar_api',
    name: 'SEC EDGAR REST API (data.sec.gov)',
    category: 'Corporate Filings & Public Financial Intelligence',
    protocol: 'REST',
    priority: 'P0',
    zeroCostClassification: 'VERIFIED_FREE_PUBLIC',
    commercialUseApproved: true,
    commercialUseNotes: 'U.S. Federal Public Domain works (17 U.S.C. 105). Requires identifying User-Agent and <=10 req/s.',
    licenseTag: 'U.S. Federal Public Domain',
    attributionRequired: true,
    attributionTemplate: 'Source: U.S. SEC EDGAR Official Filings (data.sec.gov)',
    creditCardRequired: false,
    requiresKey: false,
    requiredEnvVars: [],
    allowedDomains: ['data.sec.gov', 'www.sec.gov'],
    docsUrl: 'https://www.sec.gov/edgar/sec-api-documentation',
    capabilities: ['ticker_lookup', 'company_submissions', 'company_facts'],
    mappedFeatures: ['UNDERSTAND', 'DISCOVER', 'DECIDE'],
    ratePolicy: {
      maxPerSecond: 8,
      dailyLimit: 10000,
      monthlyLimit: 200000,
      cacheTtlSeconds: 24 * 3600,
      maxPayloadBytes: 25 * 1024 * 1024,
      requestTimeoutMs: 18_000,
      sharedPublicCachePermitted: true,
    },
  };

  public readonly inputSchema = secEdgarSchema;

  public isConfigured(): boolean {
    return true;
  }

  public async buildRequest(params: Record<string, any>, ctx: ProviderQueryContext) {
    const cap = params.capability || ctx.capability || 'company_submissions';
    const headers = {
      'User-Agent': process.env.RF_PUBLIC_APP_USER_AGENT || 'ResearchFlowAI/1.0 (contact@researchflow.ai)',
      Accept: 'application/json',
    };

    if (cap === 'ticker_lookup' || (!params.cik && params.ticker)) {
      return {
        url: 'https://www.sec.gov/files/company_tickers.json',
        headers,
      };
    }

    const cikPadded = padCik(params.cik || '');
    if (!cikPadded || cikPadded === '0000000000') {
      throw new Error('A valid numeric SEC CIK is required for company_submissions or company_facts.');
    }

    if (cap === 'company_facts') {
      return {
        url: `https://data.sec.gov/api/xbrl/companyfacts/CIK${cikPadded}.json`,
        headers,
      };
    }

    return {
      url: `https://data.sec.gov/submissions/CIK${cikPadded}.json`,
      headers,
    };
  }

  public normalizeResponse(rawPayload: any, _requestUrl: string, ctx: ProviderQueryContext) {
    const cap = ctx.params.capability || ctx.capability || 'company_submissions';
    const observations: UnifiedEvidenceObservation[] = [];

    // 1. Ticker lookup map
    if ((cap === 'ticker_lookup' || (!ctx.params.cik && ctx.params.ticker)) && rawPayload && typeof rawPayload === 'object') {
      const targetTicker = String(ctx.params.ticker || '').trim().toUpperCase();
      const targetName = String(ctx.params.companyQuery || '').trim().toLowerCase();
      if (!targetTicker && !targetName) {
        return { observations: [], rawSummary: { matches: [], note: 'ticker or companyQuery required' } };
      }
      const entries = Object.values(rawPayload as Record<string, any>);
      const escapedName = targetName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const wordBoundaryRe = escapedName ? new RegExp(`\\b${escapedName}\\b`, 'i') : null;

      const scored = entries
        .map((e: any) => {
          const tkr = String(e.ticker || '').toUpperCase();
          const title = String(e.title || '');
          const lowerTitle = title.toLowerCase();
          let score = 0;
          if (targetTicker && tkr === targetTicker) score += 100;
          if (targetName) {
            if (lowerTitle === targetName) score += 90;
            else if (lowerTitle.startsWith(`${targetName} `) || wordBoundaryRe?.test(title)) score += 60;
            else if (lowerTitle.includes(targetName)) score += 20;
          }
          if (targetTicker && targetName && !(tkr === targetTicker && score >= 120)) {
            if (tkr !== targetTicker) score = 0;
          }
          return { entry: e, score, exactTicker: Boolean(targetTicker && tkr === targetTicker) };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 6);

      for (const item of scored) {
        const m = item.entry;
        const padded = padCik(m.cik_str);
        observations.push(
          buildObservation({
            manifest: this.manifest,
            ctx,
            sourceUrl: `https://www.sec.gov/edgar/browse/?CIK=${padded}`,
            sourceTitle: `SEC EDGAR Registry: ${m.title} (${m.ticker})`,
            entityIdentity: m.title,
            geographicScope: 'USA',
            category: 'Product',
            confidence: item.exactTicker || item.score >= 60 ? 'HIGH' : 'MEDIUM',
            claim: `${m.title} trades under ticker ${m.ticker} with canonical SEC CIK ${padded}.`,
            supportingText: `CIK=${padded}, Ticker=${m.ticker}, Title=${m.title}`,
            confidenceBasis: item.exactTicker ? 'REGULATORY_FILING' : 'DIRECT_PRIMARY_EXCERPT',
            confidenceMethodology: item.exactTicker
              ? 'Exact ticker match in SEC company_tickers.json'
              : 'Candidate name search in SEC company_tickers.json (requires filing verification)',
          })
        );
      }
      return {
        observations,
        rawSummary: { matches: scored.map((s) => ({ cik: padCik(s.entry.cik_str), ticker: s.entry.ticker, title: s.entry.title })) },
      };
    }

    // 2. XBRL Company Facts (US-GAAP + IFRS-Full for 20-F foreign private issuers)
    if (cap === 'company_facts' && (rawPayload?.facts?.['us-gaap'] || rawPayload?.facts?.['ifrs-full'])) {
      const gaap = rawPayload.facts['us-gaap'] || {};
      const ifrs = rawPayload.facts['ifrs-full'] || {};
      const cikPadded = padCik(rawPayload.cik || ctx.params.cik);
      const entityName = rawPayload.entityName || `CIK ${cikPadded}`;
      const metricConcepts = [
        { tax: 'us-gaap', key: 'RevenueFromContractWithCustomerExcludingAssessedTax', label: 'Annual Revenue' },
        { tax: 'us-gaap', key: 'Revenues', label: 'Reported Revenues' },
        { tax: 'us-gaap', key: 'ResearchAndDevelopmentExpense', label: 'R&D Expense' },
        { tax: 'us-gaap', key: 'NetIncomeLoss', label: 'Net Income / Loss' },
        { tax: 'ifrs-full', key: 'Revenue', label: 'Annual Revenue (IFRS)' },
        { tax: 'ifrs-full', key: 'ProfitLoss', label: 'Net Income / Loss (IFRS)' },
        { tax: 'ifrs-full', key: 'ResearchAndDevelopmentExpense', label: 'R&D Expense (IFRS)' },
      ];

      const isAnnualFact = (u: any) => {
        if (!['10-K', '20-F', '40-F'].includes(String(u.form || ''))) return false;
        if (u.fp === 'FY') {
          if (u.start && u.end) {
            const days = (new Date(u.end).getTime() - new Date(u.start).getTime()) / (1000 * 60 * 60 * 24);
            return days >= 330 && days <= 390;
          }
          return true;
        }
        return false;
      };

      for (const m of metricConcepts) {
        const srcMap = m.tax === 'ifrs-full' ? ifrs : gaap;
        const unitObj = srcMap[m.key]?.units || {};
        const currency = unitObj.USD ? 'USD' : Object.keys(unitObj)[0];
        const usdUnits = currency ? unitObj[currency] : undefined;
        if (!Array.isArray(usdUnits) || usdUnits.length === 0) continue;

        const annuals = usdUnits
          .filter(isAnnualFact)
          .sort((a: any, b: any) => String(b.end).localeCompare(String(a.end)) || String(b.filed || '').localeCompare(String(a.filed || '')));
        const fallbackSorted = usdUnits
          .filter((u: any) => ['10-K', '20-F', '10-Q'].includes(String(u.form || '')))
          .sort((a: any, b: any) => String(b.end).localeCompare(String(a.end)));
        const chosen = annuals[0] || fallbackSorted[0];
        if (!chosen) continue;

        const val = Number(chosen.val);
        const sym = currency === 'USD' ? '$' : `${currency} `;
        const formatted =
          Math.abs(val) >= 1e9
            ? `${sym}${(val / 1e9).toFixed(2)}B`
            : Math.abs(val) >= 1e6
              ? `${sym}${(val / 1e6).toFixed(2)}M`
              : `${sym}${val.toLocaleString('en-US')}`;

        observations.push(
          buildObservation({
            manifest: this.manifest,
            ctx,
            sourceUrl: `https://www.sec.gov/edgar/browse/?CIK=${cikPadded}`,
            sourceTitle: `${entityName} SEC ${chosen.form} XBRL (${m.label})`,
            sourcePublicationDate: chosen.filed || chosen.end,
            entityIdentity: entityName,
            geographicScope: 'USA',
            category: 'Positioning',
            claim: `${entityName} reported ${m.label} of ${formatted} (period ${chosen.start || '?'} to ${chosen.end}, filed ${chosen.filed}, Form ${chosen.form}).`,
            supportingText: `${m.tax}:${m.key} val=${chosen.val} ${currency} (fp=${chosen.fp || 'N/A'}, accn=${chosen.accn}, fy=${chosen.fy || 'N/A'})`,
            numericalValue: Number.isFinite(val) ? val : undefined,
            originalUnits: currency,
            originalCurrency: currency.length === 3 ? currency : undefined,
            normalizedValue: formatted,
            dataFreshness: `Period end ${chosen.end}`,
            confidenceBasis: 'REGULATORY_FILING',
            confidenceMethodology: 'Direct audited SEC XBRL annual/filing tag extraction',
          })
        );
      }

      return { observations, rawSummary: { entityName, cik: cikPadded, factsExtracted: observations.length } };
    }

    // 3. Company Submissions (Entity Profile + Recent Filings)
    if (rawPayload?.cik || rawPayload?.filings) {
      const cikPadded = padCik(rawPayload.cik || ctx.params.cik);
      const entityName = rawPayload.name || `CIK ${cikPadded}`;
      const tickers = Array.isArray(rawPayload.tickers) ? rawPayload.tickers.join(', ') : 'Private/Unlisted';
      const recent = rawPayload.filings?.recent;
      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: `https://www.sec.gov/edgar/browse/?CIK=${cikPadded}`,
          sourceTitle: `${entityName} — SEC EDGAR Entity Profile`,
          sourcePublicationDate: recent?.filingDate?.[0],
          entityIdentity: entityName,
          geographicScope: rawPayload.stateOfIncorporation || 'USA',
          category: 'Positioning',
          claim: `${entityName} (CIK ${cikPadded}, Tickers: ${tickers}) operates in SIC "${rawPayload.sicDescription || 'N/A'}" (FY End: ${rawPayload.fiscalYearEnd || 'N/A'}).`,
          supportingText: `State=${rawPayload.stateOfIncorporation || 'N/A'}, Category=${rawPayload.category || 'N/A'}, Website=${rawPayload.website || 'N/A'}`,
          confidenceBasis: 'REGULATORY_FILING',
          confidenceMethodology: 'Official SEC EDGAR company submissions record',
        })
      );

      if (recent && Array.isArray(recent.form)) {
        let addedFilings = 0;
        for (let i = 0; i < recent.form.length && addedFilings < 5; i++) {
          const form = String(recent.form[i] || '');
          if (!['10-K', '10-Q', '8-K', 'S-1', '20-F'].includes(form)) continue;
          const filingDate = recent.filingDate?.[i];
          const accNum = String(recent.accessionNumber?.[i] || '').replace(/-/g, '');
          const doc = String(recent.primaryDocument?.[i] || '');
          const docPath = doc ? doc.split('/').map((seg) => encodeURIComponent(seg)).join('/') : '';
          const docUrl =
            accNum && docPath
              ? `https://www.sec.gov/Archives/edgar/data/${Number(cikPadded)}/${accNum}/${docPath}`
              : `https://www.sec.gov/edgar/browse/?CIK=${cikPadded}`;

          observations.push(
            buildObservation({
              manifest: this.manifest,
              ctx,
              sourceUrl: docUrl,
              sourceTitle: `${entityName} SEC Form ${form} (${filingDate})`,
              sourcePublicationDate: filingDate,
              entityIdentity: entityName,
              geographicScope: 'USA',
              category: 'Product',
              claim: `${entityName} filed SEC Form ${form} on ${filingDate} (${recent.primaryDocDescription?.[i] || form}).`,
              supportingText: `Accession=${recent.accessionNumber?.[i]}, ReportDate=${recent.reportDate?.[i] || filingDate}`,
              dataFreshness: `Filed ${filingDate}`,
              confidenceBasis: 'REGULATORY_FILING',
              confidenceMethodology: 'Official SEC EDGAR recent filings index',
            })
          );
          addedFilings++;
        }
      }

      return {
        observations,
        rawSummary: { cik: cikPadded, entityName, sicDescription: rawPayload.sicDescription, tickers: rawPayload.tickers },
      };
    }

    return { observations, rawSummary: { empty: true } };
  }
}

export const secEdgarAdapter = new SecEdgarAdapter();
