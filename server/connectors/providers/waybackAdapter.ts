import { z } from 'zod';
import {
  FreeProviderAdapter,
  FreeProviderManifest,
  ProviderQueryContext,
  UnifiedEvidenceObservation,
} from '../gateway/types';
import { buildObservation } from './evidenceHelper';

const waybackSchema = z.object({
  capability: z.enum(['cdx_snapshots']).default('cdx_snapshots'),
  url: z.string().trim().min(3).max(400),
  limit: z.number().int().min(1).max(12).default(6),
});

export class WaybackAdapter implements FreeProviderAdapter {
  public readonly manifest: FreeProviderManifest = {
    providerId: 'internet_archive_wayback',
    name: 'Internet Archive Wayback Machine CDX',
    category: 'Historical Website & Pricing Observations',
    protocol: 'REST',
    priority: 'P1',
    zeroCostClassification: 'VERIFIED_FREE_PUBLIC',
    commercialUseApproved: true,
    commercialUseNotes:
      'Public Wayback CDX index lookups for historical snapshot timestamps and URL provenance.',
    licenseTag: 'Internet Archive Public Index',
    attributionRequired: true,
    attributionTemplate: 'Source: Internet Archive Wayback Machine (web.archive.org)',
    creditCardRequired: false,
    requiresKey: false,
    requiredEnvVars: [],
    allowedDomains: ['web.archive.org', 'archive.org'],
    docsUrl: 'https://archive.org/developers/wayback-cdx-server.html',
    capabilities: ['cdx_snapshots'],
    mappedFeatures: ['DISCOVER', 'DECIDE'],
    ratePolicy: {
      maxPerSecond: 1,
      minIntervalMs: 4000,
      dailyLimit: 800,
      monthlyLimit: 12000,
      cacheTtlSeconds: 24 * 3600,
      maxPayloadBytes: 256 * 1024,
      requestTimeoutMs: 9_000,
      sharedPublicCachePermitted: true,
    },
  };

  public readonly inputSchema = waybackSchema;

  public isConfigured(): boolean {
    return true;
  }

  public async buildRequest(params: Record<string, any>) {
    const cleanTarget = String(params.url || '')
      .trim()
      .replace(/^https?:\/\//i, '');
    const limit = Math.min(12, Math.max(1, Number(params.limit || 6)));
    const q = new URLSearchParams({
      url: cleanTarget,
      output: 'json',
      fl: 'timestamp,original,statuscode,digest,mimetype',
      filter: 'statuscode:200',
      collapse: 'timestamp:6',
      limit: String(limit),
    });
    return {
      url: `https://web.archive.org/cdx/search/cdx?${q.toString()}`,
    };
  }

  public normalizeResponse(rawPayload: any, _requestUrl: string, ctx: ProviderQueryContext) {
    const observations: UnifiedEvidenceObservation[] = [];
    if (!Array.isArray(rawPayload) || rawPayload.length <= 1) {
      return { observations, rawSummary: { snapshotCount: 0, targetUrl: ctx.params.url } };
    }

    const header = rawPayload[0] as string[];
    const rows = rawPayload.slice(1) as string[][];
    const tsIdx = header.indexOf('timestamp');
    const origIdx = header.indexOf('original');
    const digestIdx = header.indexOf('digest');

    const snapshots = rows
      .filter((r) => Array.isArray(r) && r[tsIdx])
      .map((r) => {
        const ts = String(r[tsIdx]);
        const isoDate =
          ts.length >= 8
            ? `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`
            : ts;
        const orig = String(r[origIdx] || ctx.params.url);
        const archiveUrl = `https://web.archive.org/web/${ts}/${orig}`;
        return {
          timestamp: ts,
          date: isoDate,
          originalUrl: orig,
          digest: String(r[digestIdx] || ''),
          archiveUrl,
        };
      });

    for (const snap of snapshots.slice(0, 6)) {
      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: snap.archiveUrl,
          sourceTitle: `Wayback Snapshot (${snap.date}): ${snap.originalUrl}`,
          sourcePublicationDate: snap.date,
          entityIdentity: String(ctx.params.url || ''),
          category: 'Positioning',
          claim: `Historical web archive snapshot captured on ${snap.date} for ${snap.originalUrl} (digest ${snap.digest.slice(0, 10)}).`,
          supportingText: `Archived HTTP 200 capture indexed at ${snap.archiveUrl}`,
          dataFreshness: `Archived ${snap.date}`,
          confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
          confidenceMethodology: 'Internet Archive Wayback CDX index record (deterministic HTTP 200 capture metadata)',
        })
      );
    }

    return {
      observations,
      rawSummary: {
        snapshotCount: snapshots.length,
        latestSnapshotDate: snapshots[snapshots.length - 1]?.date || null,
        oldestSnapshotDate: snapshots[0]?.date || null,
        snapshots,
      },
    };
  }
}

export const waybackAdapter = new WaybackAdapter();
