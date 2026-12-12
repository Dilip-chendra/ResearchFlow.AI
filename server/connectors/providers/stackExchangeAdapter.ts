import { z } from 'zod';
import {
  FreeProviderAdapter,
  FreeProviderManifest,
  ProviderQueryContext,
  UnifiedEvidenceObservation,
} from '../gateway/types';
import { buildObservation } from './evidenceHelper';

const stackExchangeSchema = z.object({
  capability: z.enum(['search_questions']).default('search_questions'),
  query: z.string().trim().min(2).max(160),
  site: z.string().trim().max(40).default('stackoverflow'),
  pagesize: z.number().int().min(1).max(20).default(10),
});

function decodeEntities(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export class StackExchangeAdapter implements FreeProviderAdapter {
  private get apiKey(): string {
    return (process.env.STACKEXCHANGE_API_KEY || '').trim();
  }

  public get manifest(): FreeProviderManifest {
    const hasKey = Boolean(this.apiKey);
    return {
      providerId: 'stackexchange_api',
      name: 'Stack Exchange Public Q&A API v2.3',
      category: 'Developer & Practitioner Pain Points',
      protocol: 'REST',
      priority: 'P1',
      zeroCostClassification: hasKey ? 'VERIFIED_FREE_AUTHENTICATED' : 'VERIFIED_FREE_PUBLIC',
      commercialUseApproved: true,
      commercialUseNotes:
        'Public Stack Exchange v2.3 API under CC BY-SA 4.0. Respects dynamic backoff field and attribution mandate; personal author names omitted.',
      licenseTag: 'CC BY-SA 4.0',
      attributionRequired: true,
      attributionTemplate:
        'Source: Stack Exchange Network (CC BY-SA 4.0 — Practitioner/technical audience skew; attribution mandatory)',
      creditCardRequired: false,
      requiresKey: false,
      requiredEnvVars: [],
      allowedDomains: ['api.stackexchange.com'],
      docsUrl: 'https://api.stackexchange.com/docs/advanced-search',
      capabilities: ['search_questions'],
      mappedFeatures: ['DISCOVER', 'DECIDE'],
      ratePolicy: {
        maxPerSecond: 2,
        dailyLimit: hasKey ? 9000 : 250,
        monthlyLimit: hasKey ? 250000 : 7500,
        cacheTtlSeconds: 1800,
        maxPayloadBytes: 384 * 1024,
        requestTimeoutMs: 10_000,
        sharedPublicCachePermitted: true,
      },
    };
  }

  public readonly inputSchema = stackExchangeSchema;

  public isConfigured(): boolean {
    return true;
  }

  public async buildRequest(params: Record<string, any>) {
    const q = encodeURIComponent(String(params.query || 'api rate limit'));
    const site = encodeURIComponent(String(params.site || 'stackoverflow'));
    const pagesize = Math.min(20, Math.max(1, Number(params.pagesize || 10)));
    const keyPart = this.apiKey ? `&key=${encodeURIComponent(this.apiKey)}` : '';
    return {
      url: `https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=votes&q=${q}&site=${site}&pagesize=${pagesize}${keyPart}`,
      headers: {
        Accept: 'application/json',
      },
    };
  }

  public normalizeResponse(rawPayload: any, _requestUrl: string, ctx: ProviderQueryContext) {
    const items = Array.isArray(rawPayload?.items) ? rawPayload.items : [];
    const backoffSeconds = typeof rawPayload?.backoff === 'number' ? rawPayload.backoff : 0;
    const quotaRemaining = typeof rawPayload?.quota_remaining === 'number' ? rawPayload.quota_remaining : undefined;
    const observations: UnifiedEvidenceObservation[] = [];

    for (const item of items.slice(0, Number(ctx.params.pagesize || 10))) {
      const title = decodeEntities(String(item?.title || ''));
      const link = String(item?.link || '');
      if (!title || !link.startsWith('https://')) continue;

      const tags = Array.isArray(item?.tags) ? item.tags.slice(0, 5).join(', ') : '';
      const score = Number(item?.score || 0);
      const answerCount = Number(item?.answer_count || 0);
      const isAnswered = Boolean(item?.is_answered);
      const createdIso = item?.creation_date
        ? new Date(Number(item.creation_date) * 1000).toISOString().slice(0, 10)
        : undefined;

      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: link,
          sourceTitle: title,
          sourcePublicationDate: createdIso,
          entityIdentity: String(ctx.params.query || ''),
          category: 'Messaging',
          confidence: score >= 10 || answerCount >= 2 ? 'MEDIUM' : 'LOW',
          claim: `${title} (score: ${score}, answers: ${answerCount}, answered: ${isAnswered ? 'yes' : 'no'})`,
          supportingText: `Tags: [${tags || 'general'}] · Views: ${item?.view_count ?? 0}`,
          numericalValue: score,
          originalUnits: 'votes',
          dataFreshness: createdIso || 'Stack Exchange Index',
          confidenceBasis: 'COMMUNITY_SIGNAL',
          confidenceMethodology:
            'Stack Exchange v2.3 API (CC BY-SA 4.0; author PII stripped; practitioner/technical bias disclosed)',
        })
      );
    }

    return {
      observations,
      rawSummary: {
        questionCount: observations.length,
        backoffSeconds,
        quotaRemaining,
      },
    };
  }
}

export const stackExchangeAdapter = new StackExchangeAdapter();
