import crypto from 'crypto';
import { neonAdapter } from '../../db/neonAdapter';
import { redactSecrets } from '../../ai/security/cryptoVault';
import { logger } from '../../utils/logger';
import { FreeProviderManifest } from './types';

function redactRequestUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  try {
    const u = new URL(rawUrl);
    for (const key of ['api_key', 'apiKey', 'apikey', 'token', 'secret', 'key', 'access_token']) {
      if (u.searchParams.has(key)) {
        u.searchParams.set(key, '[REDACTED]');
      }
    }
    return redactSecrets(u.toString());
  } catch {
    return redactSecrets(rawUrl);
  }
}

interface CacheEntry {
  cacheKey: string;
  providerId: string;
  workspaceScope: string;
  requestUrl: string;
  etag?: string;
  lastModifiedHeader?: string;
  licenseTag: string;
  attributionText: string;
  payloadJson: any;
  payloadBytes: number;
  fetchedAt: string;
  expiresAt: string;
  negative?: boolean;
}

interface QuotaBucket {
  providerId: string;
  scopeKey: string;
  dayKey: string;
  monthKey: string;
  dailyUsed: number;
  monthlyUsed: number;
  secondWindowStartMs: number;
  secondUsed: number;
  lastRequestAtMs?: number;
  backoffUntilMs: number;
}

export interface QuotaReservationResult {
  allowed: boolean;
  reason?: string;
  retryAfterSec?: number;
  code?: 'RATE_LIMITED' | 'QUOTA_EXHAUSTED_FREE_TIER';
  snapshot: {
    dailyUsed: number;
    dailyLimit: number;
    monthlyUsed: number;
    monthlyLimit: number;
    dailyRemaining: number;
    backoffUntil?: string;
    isEstimated: boolean;
  };
}

function getDayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function getMonthKey(now = new Date()): string {
  return now.toISOString().slice(0, 7);
}

function stableSortValue(value: any): any {
  if (Array.isArray(value)) return value.map(stableSortValue);
  if (value && typeof value === 'object') {
    const sorted: Record<string, any> = {};
    for (const k of Object.keys(value).sort()) {
      sorted[k] = stableSortValue(value[k]);
    }
    return sorted;
  }
  return value;
}

export class QuotaAndCacheManager {
  private memCache = new Map<string, CacheEntry>();
  private quotaBuckets = new Map<string, QuotaBucket>();
  private lockQueues = new Map<string, Promise<void>>();
  private stats = new Map<
    string,
    { totalRequests: number; cachedHits: number; failedRequests: number; lastSuccess?: string }
  >();

  private async withMutex<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.lockQueues.get(key) || Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((res) => {
      release = res;
    });
    this.lockQueues.set(key, prev.then(() => next));
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  public computeCacheKey(
    manifest: FreeProviderManifest,
    capability: string,
    params: Record<string, any>,
    workspaceId: string
  ): { cacheKey: string; workspaceScope: string } {
    // Public license check: only share cache globally if data is genuinely public & no workspace context is leaked
    const workspaceScope = manifest.ratePolicy.sharedPublicCachePermitted ? 'PUBLIC' : workspaceId;
    const raw = JSON.stringify({
      providerId: manifest.providerId,
      capability,
      params: stableSortValue(params),
      workspaceScope,
    });
    const cacheKey = crypto.createHash('sha256').update(raw).digest('hex');
    return { cacheKey, workspaceScope };
  }

  public async getCachedResponse(
    manifest: FreeProviderManifest,
    capability: string,
    params: Record<string, any>,
    workspaceId: string,
    allowStale = false
  ): Promise<{ hit: CacheEntry; stale: boolean } | null> {
    if ((manifest.ratePolicy.cacheTtlSeconds || 0) <= 0) {
      return null;
    }
    const { cacheKey, workspaceScope } = this.computeCacheKey(manifest, capability, params, workspaceId);

    // 1. Check in-memory L1 cache (strictly matching workspaceScope)
    let staleMemFallback: CacheEntry | null = null;
    const mem = this.memCache.get(cacheKey);
    if (mem && mem.workspaceScope === workspaceScope) {
      const expired = new Date(mem.expiresAt).getTime() <= Date.now();
      if (!expired) {
        return { hit: mem, stale: false };
      }
      staleMemFallback = mem;
    }

    // 2. Check distributed Neon cache when configured (even if L1 memCache was expired, another container may have refreshed it!)
    const sql = (neonAdapter as any).sql;
    if (sql && neonAdapter.isAvailable()) {
      try {
        await neonAdapter.ensureSchema();
        const [, rows] = (await sql.transaction([
          sql`SELECT set_config('app.current_workspace_id', ${workspaceId}, true)`,
          sql`
            SELECT cache_key, provider_id, workspace_scope, request_url, etag, last_modified_header,
                   license_tag, attribution_text, payload_json, payload_bytes, COALESCE(negative, FALSE) AS negative,
                   fetched_at, expires_at
            FROM provider_response_cache
            WHERE cache_key = ${cacheKey}
              AND (workspace_scope = 'PUBLIC' OR workspace_scope = ${workspaceId})
            LIMIT 1
          `,
        ])) as [any[], any[]];
        if (rows && rows[0]) {
          const r = rows[0];
          const entry: CacheEntry = {
            cacheKey: r.cache_key,
            providerId: r.provider_id,
            workspaceScope: r.workspace_scope,
            requestUrl: r.request_url,
            etag: r.etag || undefined,
            lastModifiedHeader: r.last_modified_header || undefined,
            licenseTag: r.license_tag,
            attributionText: r.attribution_text || '',
            payloadJson: typeof r.payload_json === 'string' ? JSON.parse(r.payload_json) : r.payload_json,
            payloadBytes: Number(r.payload_bytes || 0),
            negative: Boolean(r.negative),
            fetchedAt: new Date(r.fetched_at).toISOString(),
            expiresAt: new Date(r.expires_at).toISOString(),
          };
          this.memCache.set(cacheKey, entry);
          const expired = new Date(entry.expiresAt).getTime() <= Date.now();
          if (!expired || allowStale) {
            return { hit: entry, stale: expired };
          }
          staleMemFallback = entry;
        }
      } catch (err: any) {
        logger.warn(`[CACHE] Neon lookup failed for ${manifest.providerId}:`, err?.message || err);
      }
    }

    if (staleMemFallback && allowStale) {
      return { hit: staleMemFallback, stale: true };
    }
    return null;
  }

  public async setCachedResponse(
    manifest: FreeProviderManifest,
    capability: string,
    params: Record<string, any>,
    workspaceId: string,
    data: {
      requestUrl: string;
      payload: any;
      etag?: string;
      lastModifiedHeader?: string;
      negative?: boolean;
    }
  ): Promise<void> {
    const requestedTtl = data.negative
      ? manifest.ratePolicy.negativeCacheTtlSeconds ?? 0
      : manifest.ratePolicy.cacheTtlSeconds;
    if ((manifest.ratePolicy.cacheTtlSeconds || 0) <= 0 || requestedTtl <= 0) {
      return;
    }
    const { cacheKey, workspaceScope } = this.computeCacheKey(manifest, capability, params, workspaceId);
    const serialized = JSON.stringify(data.payload);
    const payloadBytes = Buffer.byteLength(serialized, 'utf8');
    const maxBytes = manifest.ratePolicy.maxPayloadBytes || 256 * 1024;
    if (payloadBytes > maxBytes) {
      logger.warn(
        `[CACHE] Skipping persistent cache for ${manifest.providerId}: payload ${payloadBytes} > ${maxBytes} byte cap`
      );
      return;
    }

    const ttlSec = data.negative
      ? manifest.ratePolicy.negativeCacheTtlSeconds || 300
      : manifest.ratePolicy.cacheTtlSeconds;
    const now = new Date();
    const expires = new Date(now.getTime() + ttlSec * 1000);

    const safeUrl = redactRequestUrl(data.requestUrl);
    const entry: CacheEntry = {
      cacheKey,
      providerId: manifest.providerId,
      workspaceScope,
      requestUrl: safeUrl,
      etag: data.etag,
      lastModifiedHeader: data.lastModifiedHeader,
      licenseTag: manifest.licenseTag,
      attributionText: manifest.attributionTemplate,
      payloadJson: data.payload,
      payloadBytes,
      fetchedAt: now.toISOString(),
      expiresAt: expires.toISOString(),
      negative: Boolean(data.negative),
    };

    this.memCache.set(cacheKey, entry);
    // Keep L1 bounded cleanly in serverless memory
    if (this.memCache.size > 400) {
      const oldestKey = this.memCache.keys().next().value;
      if (oldestKey) this.memCache.delete(oldestKey);
    }

    const sql = (neonAdapter as any).sql;
    if (sql && neonAdapter.isAvailable()) {
      try {
        await neonAdapter.ensureSchema();
        const rlsSet =
          workspaceScope === 'PUBLIC'
            ? sql`SELECT set_config('app.rls_mode', 'system_sync', true)`
            : sql`SELECT set_config('app.current_workspace_id', ${workspaceId}, true)`;
        await sql.transaction([
          rlsSet,
          sql`
            INSERT INTO provider_response_cache (
              cache_key, provider_id, workspace_scope, request_url, etag, last_modified_header,
              license_tag, attribution_text, payload_json, payload_bytes, negative, fetched_at, expires_at
            )
            VALUES (
              ${cacheKey}, ${manifest.providerId}, ${workspaceScope}, ${safeUrl},
              ${data.etag || null}, ${data.lastModifiedHeader || null},
              ${manifest.licenseTag}, ${manifest.attributionTemplate},
              ${serialized}::jsonb, ${payloadBytes}, ${Boolean(data.negative)}, ${entry.fetchedAt}, ${entry.expiresAt}
            )
            ON CONFLICT (cache_key) DO UPDATE SET
              request_url = EXCLUDED.request_url,
              etag = EXCLUDED.etag,
              last_modified_header = EXCLUDED.last_modified_header,
              payload_json = EXCLUDED.payload_json,
              payload_bytes = EXCLUDED.payload_bytes,
              negative = EXCLUDED.negative,
              fetched_at = EXCLUDED.fetched_at,
              expires_at = EXCLUDED.expires_at
          `,
        ]);
      } catch (err: any) {
        logger.warn(`[CACHE] Failed to write Neon cache (${manifest.providerId}):`, err?.message || err);
      }
    }
  }

  public async reserveQuota(
    manifest: FreeProviderManifest,
    workspaceId: string,
    units = 1
  ): Promise<QuotaReservationResult> {
    const scopeKey = `GLOBAL`; // Global shared free-tier ceiling protects upstream provider limits across workspaces
    const bucketKey = `${manifest.providerId}:${scopeKey}`;

    return this.withMutex(bucketKey, async () => {
      const now = new Date();
      const nowMs = now.getTime();
      const dayKey = getDayKey(now);
      const monthKey = getMonthKey(now);

      let bucket = this.quotaBuckets.get(bucketKey);
      if (!bucket) {
        bucket = {
          providerId: manifest.providerId,
          scopeKey,
          dayKey,
          monthKey,
          dailyUsed: 0,
          monthlyUsed: 0,
          secondWindowStartMs: nowMs,
          secondUsed: 0,
          backoffUntilMs: 0,
        };
        this.quotaBuckets.set(bucketKey, bucket);
      }

      if (bucket.dayKey !== dayKey) {
        bucket.dayKey = dayKey;
        bucket.dailyUsed = 0;
      }
      if (bucket.monthKey !== monthKey) {
        bucket.monthKey = monthKey;
        bucket.monthlyUsed = 0;
      }
      if (nowMs - bucket.secondWindowStartMs >= 1000) {
        bucket.secondWindowStartMs = nowMs;
        bucket.secondUsed = 0;
      }

      // 1. Respect upstream backoff (HTTP 429 / Retry-After)
      if (bucket.backoffUntilMs > nowMs) {
        const retryAfterSec = Math.max(1, Math.ceil((bucket.backoffUntilMs - nowMs) / 1000));
        return {
          allowed: false,
          code: 'RATE_LIMITED',
          retryAfterSec,
          reason: `Provider "${manifest.providerId}" in cooldown until ${new Date(bucket.backoffUntilMs).toISOString()}.`,
          snapshot: this.buildSnapshot(manifest, bucket),
        };
      }

      // 1b. Multi-second global interval pacing (e.g. GDELT 5s, arXiv 3s, Wayback 4s) & per-second burst check
      const minIntervalMs = Number(manifest.ratePolicy.minIntervalMs || 0);
      if (minIntervalMs > 0 && bucket.lastRequestAtMs && nowMs - bucket.lastRequestAtMs < minIntervalMs) {
        const retryAfterSec = Math.max(1, Math.ceil((minIntervalMs - (nowMs - bucket.lastRequestAtMs)) / 1000));
        return {
          allowed: false,
          code: 'RATE_LIMITED',
          retryAfterSec,
          reason: `Global pacing interval (${minIntervalMs}ms) active for "${manifest.providerId}".`,
          snapshot: this.buildSnapshot(manifest, bucket),
        };
      }
      if (bucket.secondUsed + 1 > manifest.ratePolicy.maxPerSecond) {
        return {
          allowed: false,
          code: 'RATE_LIMITED',
          retryAfterSec: 1,
          reason: `Per-second pacing limit (${manifest.ratePolicy.maxPerSecond} req/s) reached for "${manifest.providerId}".`,
          snapshot: this.buildSnapshot(manifest, bucket),
        };
      }

      // 2. Atomic distributed reservation in Neon Postgres when configured (FAIL CLOSED if DB unreachable)
      const isDbConfigured = neonAdapter.isConfigured();
      if (isDbConfigured) {
        const sql = (neonAdapter as any).sql;
        if (!sql || !neonAdapter.isAvailable()) {
          return {
            allowed: false,
            code: 'RATE_LIMITED',
            retryAfterSec: 15,
            reason: `Distributed quota ledger temporarily unavailable for "${manifest.providerId}" (fail-closed protection).`,
            snapshot: this.buildSnapshot(manifest, bucket, true),
          };
        }

        try {
          await neonAdapter.ensureSchema();
          const dayStartIso = `${dayKey}T00:00:00.000Z`;
          const monthStartIso = `${monthKey}-01T00:00:00.000Z`;
          const secStartIso = new Date(Math.floor(nowMs / 1000) * 1000).toISOString();

          // Enforce PER_SECOND + DAILY + MONTHLY limits atomically inside a single Neon transaction
          const [, secRows, dailyRows, monthlyRows] = (await sql.transaction([
            sql`SELECT set_config('app.rls_mode', 'system_sync', true)`,
            sql`
              INSERT INTO free_provider_quotas (
                provider_id, scope_key, window_type, window_start, requests_used, quota_limit,
                units_used, units_limit, last_request_at, updated_at
              )
              VALUES (
                ${manifest.providerId}, 'GLOBAL', 'PER_SECOND', ${secStartIso}::timestamptz,
                1, ${manifest.ratePolicy.maxPerSecond},
                1, ${manifest.ratePolicy.maxPerSecond}, NOW(), NOW()
              )
              ON CONFLICT (provider_id, scope_key, window_type) DO UPDATE SET
                window_start = CASE
                  WHEN free_provider_quotas.window_start < ${secStartIso}::timestamptz THEN ${secStartIso}::timestamptz
                  ELSE free_provider_quotas.window_start
                END,
                requests_used = CASE
                  WHEN free_provider_quotas.window_start < ${secStartIso}::timestamptz THEN 1
                  ELSE free_provider_quotas.requests_used + 1
                END,
                units_used = CASE
                  WHEN free_provider_quotas.window_start < ${secStartIso}::timestamptz THEN 1
                  ELSE free_provider_quotas.units_used + 1
                END,
                quota_limit = ${manifest.ratePolicy.maxPerSecond},
                last_request_at = NOW(),
                updated_at = NOW()
              WHERE
                (
                  free_provider_quotas.window_start < ${secStartIso}::timestamptz
                  AND 1 <= ${manifest.ratePolicy.maxPerSecond}
                  AND (
                    ${minIntervalMs} <= 0
                    OR free_provider_quotas.last_request_at IS NULL
                    OR free_provider_quotas.last_request_at + (${minIntervalMs} * interval '1 millisecond') <= NOW()
                  )
                )
                OR (
                  free_provider_quotas.window_start >= ${secStartIso}::timestamptz
                  AND free_provider_quotas.requests_used + 1 <= LEAST(free_provider_quotas.quota_limit, ${manifest.ratePolicy.maxPerSecond})
                  AND (
                    ${minIntervalMs} <= 0
                    OR free_provider_quotas.last_request_at IS NULL
                    OR free_provider_quotas.last_request_at + (${minIntervalMs} * interval '1 millisecond') <= NOW()
                  )
                )
              RETURNING requests_used
            `,
            sql`
              INSERT INTO free_provider_quotas (
                provider_id, scope_key, window_type, window_start, requests_used, quota_limit,
                units_used, units_limit, last_request_at, updated_at
              )
              VALUES (
                ${manifest.providerId}, 'GLOBAL', 'DAILY', ${dayStartIso}::timestamptz,
                ${units}, ${manifest.ratePolicy.dailyLimit},
                ${units}, ${manifest.ratePolicy.dailyLimit}, NOW(), NOW()
              )
              ON CONFLICT (provider_id, scope_key, window_type) DO UPDATE SET
                window_start = CASE
                  WHEN free_provider_quotas.window_start < ${dayStartIso}::timestamptz THEN ${dayStartIso}::timestamptz
                  ELSE free_provider_quotas.window_start
                END,
                requests_used = CASE
                  WHEN free_provider_quotas.window_start < ${dayStartIso}::timestamptz THEN ${units}
                  ELSE free_provider_quotas.requests_used + ${units}
                END,
                units_used = CASE
                  WHEN free_provider_quotas.window_start < ${dayStartIso}::timestamptz THEN ${units}
                  ELSE free_provider_quotas.units_used + ${units}
                END,
                quota_limit = ${manifest.ratePolicy.dailyLimit},
                last_request_at = NOW(),
                updated_at = NOW()
              WHERE
                (free_provider_quotas.backoff_until IS NULL OR free_provider_quotas.backoff_until <= NOW())
                AND (
                  (free_provider_quotas.window_start < ${dayStartIso}::timestamptz AND ${units} <= ${manifest.ratePolicy.dailyLimit})
                  OR (
                    free_provider_quotas.window_start >= ${dayStartIso}::timestamptz
                    AND free_provider_quotas.units_used + ${units} <= LEAST(free_provider_quotas.quota_limit, ${manifest.ratePolicy.dailyLimit})
                  )
                )
              RETURNING requests_used, units_used, quota_limit, backoff_until
            `,
            sql`
              INSERT INTO free_provider_quotas (
                provider_id, scope_key, window_type, window_start, requests_used, quota_limit,
                units_used, units_limit, last_request_at, updated_at
              )
              VALUES (
                ${manifest.providerId}, 'GLOBAL', 'MONTHLY', ${monthStartIso}::timestamptz,
                ${units}, ${manifest.ratePolicy.monthlyLimit},
                ${units}, ${manifest.ratePolicy.monthlyLimit}, NOW(), NOW()
              )
              ON CONFLICT (provider_id, scope_key, window_type) DO UPDATE SET
                window_start = CASE
                  WHEN free_provider_quotas.window_start < ${monthStartIso}::timestamptz THEN ${monthStartIso}::timestamptz
                  ELSE free_provider_quotas.window_start
                END,
                requests_used = CASE
                  WHEN free_provider_quotas.window_start < ${monthStartIso}::timestamptz THEN ${units}
                  ELSE free_provider_quotas.requests_used + ${units}
                END,
                units_used = CASE
                  WHEN free_provider_quotas.window_start < ${monthStartIso}::timestamptz THEN ${units}
                  ELSE free_provider_quotas.units_used + ${units}
                END,
                quota_limit = ${manifest.ratePolicy.monthlyLimit},
                last_request_at = NOW(),
                updated_at = NOW()
              WHERE
                (free_provider_quotas.window_start < ${monthStartIso}::timestamptz AND ${units} <= ${manifest.ratePolicy.monthlyLimit})
                OR (
                  free_provider_quotas.window_start >= ${monthStartIso}::timestamptz
                  AND free_provider_quotas.units_used + ${units} <= LEAST(free_provider_quotas.quota_limit, ${manifest.ratePolicy.monthlyLimit})
                )
              RETURNING units_used
            `,
          ])) as [any[], any[], any[], any[]];

          if (!dailyRows || dailyRows.length === 0) {
            // Inspect backoff_until across containers so distributed 429s report RATE_LIMITED + exact retryAfterSec
            const backoffRows = (await sql`
              SELECT backoff_until FROM free_provider_quotas
              WHERE provider_id = ${manifest.providerId} AND scope_key = 'GLOBAL' AND window_type = 'DAILY'
              LIMIT 1
            `) as any[];
            const backoffIso = backoffRows?.[0]?.backoff_until;
            const backoffMs = backoffIso ? new Date(backoffIso).getTime() : 0;
            if (backoffMs > Date.now()) {
              const retryAfterSec = Math.max(1, Math.ceil((backoffMs - Date.now()) / 1000));
              bucket.backoffUntilMs = backoffMs;
              return {
                allowed: false,
                code: 'RATE_LIMITED',
                retryAfterSec,
                reason: `Distributed cooldown active for "${manifest.providerId}" (${retryAfterSec}s remaining).`,
                snapshot: this.buildSnapshot(manifest, bucket),
              };
            }
            return {
              allowed: false,
              code: 'QUOTA_EXHAUSTED_FREE_TIER',
              reason: `Daily free quota (${manifest.ratePolicy.dailyLimit}) exhausted for "${manifest.providerId}".`,
              snapshot: this.buildSnapshot(manifest, bucket),
            };
          }

          if (!monthlyRows || monthlyRows.length === 0) {
            return {
              allowed: false,
              code: 'QUOTA_EXHAUSTED_FREE_TIER',
              reason: `Monthly free quota (${manifest.ratePolicy.monthlyLimit}) exhausted for "${manifest.providerId}".`,
              snapshot: this.buildSnapshot(manifest, bucket),
            };
          }

          if (!secRows || secRows.length === 0) {
            return {
              allowed: false,
              code: 'RATE_LIMITED',
              retryAfterSec: 1,
              reason: `Distributed per-second pacing (${manifest.ratePolicy.maxPerSecond} req/s) reached for "${manifest.providerId}".`,
              snapshot: this.buildSnapshot(manifest, bucket),
            };
          }

          bucket.dailyUsed = Number(dailyRows[0].units_used || bucket.dailyUsed + units);
          bucket.monthlyUsed = Number(monthlyRows[0].units_used || bucket.monthlyUsed + units);
          bucket.secondUsed += 1;
          bucket.lastRequestAtMs = nowMs;
          return {
            allowed: true,
            snapshot: this.buildSnapshot(manifest, bucket),
          };
        } catch (err: any) {
          logger.warn(`[QUOTA] Neon atomic reservation error for ${manifest.providerId} (failing closed):`, err?.message || err);
          return {
            allowed: false,
            code: 'RATE_LIMITED',
            retryAfterSec: 15,
            reason: `Distributed quota reservation failed for "${manifest.providerId}": ${err?.message || 'DB error'}`,
            snapshot: this.buildSnapshot(manifest, bucket, true),
          };
        }
      }

      // 3. Process-local atomic check (single-node / offline test mode)
      if (bucket.dailyUsed + units > manifest.ratePolicy.dailyLimit) {
        return {
          allowed: false,
          code: 'QUOTA_EXHAUSTED_FREE_TIER',
          reason: `Free daily limit (${manifest.ratePolicy.dailyLimit}) exhausted for "${manifest.providerId}". Never upgrading to paid tier.`,
          snapshot: this.buildSnapshot(manifest, bucket),
        };
      }
      if (bucket.monthlyUsed + units > manifest.ratePolicy.monthlyLimit) {
        return {
          allowed: false,
          code: 'QUOTA_EXHAUSTED_FREE_TIER',
          reason: `Free monthly limit (${manifest.ratePolicy.monthlyLimit}) exhausted for "${manifest.providerId}".`,
          snapshot: this.buildSnapshot(manifest, bucket),
        };
      }
      if (bucket.secondUsed + 1 > manifest.ratePolicy.maxPerSecond) {
        return {
          allowed: false,
          code: 'RATE_LIMITED',
          retryAfterSec: 1,
          reason: `Per-second burst limit (${manifest.ratePolicy.maxPerSecond} req/s) reached for "${manifest.providerId}".`,
          snapshot: this.buildSnapshot(manifest, bucket),
        };
      }

      bucket.dailyUsed += units;
      bucket.monthlyUsed += units;
      bucket.secondUsed += 1;
      bucket.lastRequestAtMs = nowMs;
      void workspaceId;

      return {
        allowed: true,
        snapshot: this.buildSnapshot(manifest, bucket),
      };
    });
  }

  public async markRateLimited(providerId: string, retryAfterSec = 30, dailyLimitFallback = 100): Promise<void> {
    const bucketKey = `${providerId}:GLOBAL`;
    const now = new Date();
    const dayStartIso = `${getDayKey(now)}T00:00:00.000Z`;
    const backoffUntilMs = Date.now() + Math.min(3600, Math.max(5, retryAfterSec)) * 1000;
    const existing = this.quotaBuckets.get(bucketKey);
    if (existing) {
      existing.backoffUntilMs = backoffUntilMs;
    } else {
      this.quotaBuckets.set(bucketKey, {
        providerId,
        scopeKey: 'GLOBAL',
        dayKey: getDayKey(now),
        monthKey: getMonthKey(now),
        dailyUsed: 0,
        monthlyUsed: 0,
        secondWindowStartMs: now.getTime(),
        secondUsed: 0,
        backoffUntilMs,
      });
    }

    const sql = (neonAdapter as any).sql;
    if (sql && neonAdapter.isAvailable()) {
      try {
        await neonAdapter.ensureSchema();
        await sql`
          INSERT INTO free_provider_quotas (
            provider_id, scope_key, window_type, window_start, requests_used, quota_limit,
            units_used, units_limit, backoff_until, updated_at
          )
          VALUES (
            ${providerId}, 'GLOBAL', 'DAILY', ${dayStartIso}::timestamptz,
            0, ${dailyLimitFallback}, 0, ${dailyLimitFallback}, ${new Date(backoffUntilMs).toISOString()}::timestamptz, NOW()
          )
          ON CONFLICT (provider_id, scope_key, window_type) DO UPDATE SET
            backoff_until = EXCLUDED.backoff_until,
            updated_at = NOW()
        `;
      } catch (err: any) {
        logger.warn(`[QUOTA] Failed to persist rate-limit backoff for ${providerId}:`, err?.message || err);
      }
    }
  }

  public async recordUsage(entry: {
    providerId: string;
    workspaceId: string;
    userId?: string;
    researchJobId?: string;
    cached: boolean;
    success: boolean;
    latencyMs: number;
    quotaUnits?: number;
    errorCode?: string;
  }): Promise<void> {
    const st = this.stats.get(entry.providerId) || { totalRequests: 0, cachedHits: 0, failedRequests: 0 };
    st.totalRequests += 1;
    if (entry.cached) st.cachedHits += 1;
    if (!entry.success) st.failedRequests += 1;
    if (entry.success) st.lastSuccess = new Date().toISOString();
    this.stats.set(entry.providerId, st);

    const sql = (neonAdapter as any).sql;
    if (sql && neonAdapter.isAvailable()) {
      try {
        await neonAdapter.ensureSchema();
        const id = `fpu_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        await sql.transaction([
          sql`SELECT set_config('app.current_workspace_id', ${entry.workspaceId}, true)`,
          sql`
            INSERT INTO free_provider_usage_log (
              id, workspace_id, user_id, research_job_id, provider_id, cached, success,
              quota_units, estimated_cost_usd, latency_ms, error_code
            )
            VALUES (
              ${id}, ${entry.workspaceId}, ${entry.userId || null}, ${entry.researchJobId || null},
              ${entry.providerId}, ${entry.cached}, ${entry.success},
              ${entry.quotaUnits ?? (entry.cached ? 0 : 1)}, 0, ${entry.latencyMs}, ${entry.errorCode || null}
            )
          `,
        ]);
      } catch (err: any) {
        logger.warn('[USAGE] Failed to persist free provider usage log:', err?.message || err);
      }
    }
  }

  public getProviderMetrics(manifest: FreeProviderManifest) {
    const bucket = this.quotaBuckets.get(`${manifest.providerId}:GLOBAL`);
    const st = this.stats.get(manifest.providerId) || { totalRequests: 0, cachedHits: 0, failedRequests: 0 };
    return {
      totalRequests: st.totalRequests,
      cachedHits: st.cachedHits,
      failedRequests: st.failedRequests,
      lastSuccess: st.lastSuccess,
      quota: this.buildSnapshot(manifest, bucket),
    };
  }

  private buildSnapshot(manifest: FreeProviderManifest, bucket?: QuotaBucket, forceEstimated?: boolean) {
    const dayKey = getDayKey();
    const monthKey = getMonthKey();
    const dailyUsed = bucket && bucket.dayKey === dayKey ? bucket.dailyUsed : 0;
    const monthlyUsed = bucket && bucket.monthKey === monthKey ? bucket.monthlyUsed : 0;
    return {
      dailyUsed,
      dailyLimit: manifest.ratePolicy.dailyLimit,
      monthlyUsed,
      monthlyLimit: manifest.ratePolicy.monthlyLimit,
      dailyRemaining: Math.max(0, manifest.ratePolicy.dailyLimit - dailyUsed),
      backoffUntil: bucket && bucket.backoffUntilMs > Date.now() ? new Date(bucket.backoffUntilMs).toISOString() : undefined,
      isEstimated: forceEstimated ?? !neonAdapter.isAvailable(),
    };
  }
}

export const quotaAndCacheManager = new QuotaAndCacheManager();
