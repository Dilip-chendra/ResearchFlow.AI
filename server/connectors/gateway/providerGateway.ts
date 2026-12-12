import { validateSafeUrl, safeFetchWithRedirectGuard } from '../../crawler/ssrfGuard';
import { injectionDefense } from '../../ai/security/injectionDefense';
import { evaluateExecutionPolicy } from '../../policy/zeroPaidPolicy';
import { logger } from '../../utils/logger';
import { freeProviderRegistry } from './providerRegistry';
import { quotaAndCacheManager } from './quotaAndCacheManager';
import {
  ProviderExecutionResult,
  ProviderQueryContext,
  UnifiedEvidenceObservation,
} from './types';

function sanitizeObservation(obs: UnifiedEvidenceObservation): UnifiedEvidenceObservation {
  return {
    ...obs,
    claim: injectionDefense.sanitizeText(obs.claim).slice(0, 600),
    supportingText: injectionDefense.sanitizeText(obs.supportingText).slice(0, 1200),
    sourceTitle: injectionDefense.sanitizeText(obs.sourceTitle).slice(0, 260),
    entityIdentity: obs.entityIdentity ? injectionDefense.sanitizeText(obs.entityIdentity).slice(0, 140) : undefined,
    geographicScope: obs.geographicScope ? injectionDefense.sanitizeText(obs.geographicScope).slice(0, 100) : undefined,
    retrievalCostUsd: 0,
  };
}

function sanitizeAndCapRawSummary(raw: any): any {
  if (raw === undefined || raw === null) return raw;
  const cleanVal = (v: any, depth = 0): any => {
    if (depth > 4) return '[TRUNCATED]';
    if (typeof v === 'string') return injectionDefense.sanitizeText(v).slice(0, 600);
    if (Array.isArray(v)) return v.slice(0, 25).map((item) => cleanVal(item, depth + 1));
    if (v && typeof v === 'object') {
      const out: Record<string, any> = {};
      for (const k of Object.keys(v).slice(0, 30)) {
        out[k] = cleanVal(v[k], depth + 1);
      }
      return out;
    }
    return v;
  };
  const sanitized = cleanVal(raw);
  try {
    const json = JSON.stringify(sanitized);
    if (json.length <= 4000) return sanitized;
    return { truncated: true, preview: json.slice(0, 3900) };
  } catch {
    return { truncated: true };
  }
}

function deduplicateObservations(list: UnifiedEvidenceObservation[]): UnifiedEvidenceObservation[] {
  const seen = new Set<string>();
  const out: UnifiedEvidenceObservation[] = [];
  for (const item of list) {
    const sig = `${item.providerId}::${item.contentHash}::${item.claim.toLowerCase()}`;
    if (seen.has(sig)) continue;
    seen.add(sig);
    out.push(sanitizeObservation(item));
  }
  return out;
}

interface CircuitBreakerState {
  consecutiveFailures: number;
  openedUntilMs: number;
  lastFailureReason?: string;
}

const CIRCUIT_FAILURE_THRESHOLD = 3;
const CIRCUIT_OPEN_COOLDOWN_MS = 45_000;

function sleepWithJitter(baseMs: number): Promise<void> {
  const jitter = Math.floor(Math.random() * 250);
  return new Promise((resolve) => setTimeout(resolve, baseMs + jitter));
}

export class UniversalProviderGateway {
  private circuits = new Map<string, CircuitBreakerState>();

  private getCircuit(providerId: string): CircuitBreakerState {
    const existing = this.circuits.get(providerId);
    if (existing) return existing;
    const init: CircuitBreakerState = { consecutiveFailures: 0, openedUntilMs: 0 };
    this.circuits.set(providerId, init);
    return init;
  }

  private recordCircuitSuccess(providerId: string): void {
    const state = this.getCircuit(providerId);
    state.consecutiveFailures = 0;
    state.openedUntilMs = 0;
    state.lastFailureReason = undefined;
  }

  private recordCircuitTransientFailure(providerId: string, reason: string): boolean {
    const state = this.getCircuit(providerId);
    state.consecutiveFailures += 1;
    state.lastFailureReason = reason;
    if (state.consecutiveFailures >= CIRCUIT_FAILURE_THRESHOLD) {
      state.openedUntilMs = Date.now() + CIRCUIT_OPEN_COOLDOWN_MS;
      return true;
    }
    return false;
  }

  private async tryStaleCacheFallback(
    providerId: string,
    manifest: any,
    adapter: any,
    validCtx: ProviderQueryContext,
    start: number,
    liveFailureReason: string
  ): Promise<ProviderExecutionResult | null> {
    if (validCtx.bypassCache || manifest.ratePolicy.cacheTtlSeconds <= 0) {
      return null;
    }
    const staleHit = await quotaAndCacheManager.getCachedResponse(
      manifest,
      validCtx.capability,
      validCtx.params,
      validCtx.workspaceId,
      true
    );
    if (!staleHit || staleHit.hit.negative) {
      return null;
    }
    try {
      const normalized = adapter.normalizeResponse(staleHit.hit.payloadJson, staleHit.hit.requestUrl, validCtx);
      const observations = deduplicateObservations(normalized.observations);
      if (observations.length === 0) return null;
      const latencyMs = Date.now() - start;
      await quotaAndCacheManager.recordUsage({
        providerId,
        workspaceId: validCtx.workspaceId,
        userId: validCtx.userId,
        researchJobId: validCtx.researchJobId,
        cached: true,
        success: true,
        latencyMs,
        quotaUnits: 0,
      });
      return {
        ok: true,
        providerId,
        cached: true,
        stale: true,
        latencyMs,
        observations,
        rawSummary: sanitizeAndCapRawSummary({
          ...(typeof normalized.rawSummary === 'object' && normalized.rawSummary ? normalized.rawSummary : {}),
          degradedFallback: true,
          liveError: liveFailureReason,
        }),
      };
    } catch {
      return null;
    }
  }
  /**
   * Executes any approved free intelligence provider request strictly through:
   * Registry -> Input Schema -> Zero-Paid Policy -> SSRF Allowlist -> Cache -> Atomic Quota -> Safe HTTP -> Evidence Normalization
   */
  public async execute(
    providerId: string,
    ctx: ProviderQueryContext
  ): Promise<ProviderExecutionResult> {
    const start = Date.now();
    const record = freeProviderRegistry.getRecord(providerId);

    if (!record) {
      return {
        ok: false,
        providerId,
        cached: false,
        stale: false,
        latencyMs: Date.now() - start,
        observations: [],
        errorCode: 'PROVIDER_NOT_FOUND',
        error: `Provider "${providerId}" is not registered in the Universal Provider Gateway.`,
      };
    }

    const { manifest, adapter } = record;

    // 1. Server-enforced Zero-Paid Policy check (cannot be bypassed by frontend/env overrides alone)
    const policy = evaluateExecutionPolicy({
      providerId: manifest.providerId,
      classification: manifest.zeroCostClassification,
      creditCardRequired: manifest.creditCardRequired,
      workspaceId: ctx.workspaceId,
      commercialUseApproved: manifest.commercialUseApproved,
    });
    if (!policy.allowed) {
      await quotaAndCacheManager.recordUsage({
        providerId,
        workspaceId: ctx.workspaceId,
        userId: ctx.userId,
        researchJobId: ctx.researchJobId,
        cached: false,
        success: false,
        latencyMs: Date.now() - start,
        quotaUnits: 0,
        errorCode: policy.code,
      });
      return {
        ok: false,
        providerId,
        cached: false,
        stale: false,
        latencyMs: Date.now() - start,
        observations: [],
        errorCode: policy.code || 'POLICY_BLOCKED_ZERO_PAID',
        error: policy.reason,
      };
    }

    if (!adapter) {
      return {
        ok: false,
        providerId,
        cached: false,
        stale: false,
        latencyMs: Date.now() - start,
        observations: [],
        errorCode: 'PROVIDER_NOT_FOUND',
        error: `No runtime adapter registered for "${providerId}".`,
      };
    }

    if (!adapter.isConfigured()) {
      freeProviderRegistry.markHealthState(providerId, 'CONFIGURATION_REQUIRED', {
        error: `Missing required environment variable(s): ${manifest.requiredEnvVars.join(', ')}`,
      });
      return {
        ok: false,
        providerId,
        cached: false,
        stale: false,
        latencyMs: Date.now() - start,
        observations: [],
        errorCode: 'CONFIGURATION_REQUIRED',
        error: `Configuration required for "${providerId}": set ${manifest.requiredEnvVars.join(', ')}`,
      };
    }

    if (!record.enabled) {
      return {
        ok: false,
        providerId,
        cached: false,
        stale: false,
        latencyMs: Date.now() - start,
        observations: [],
        errorCode: 'PROVIDER_DISABLED',
        error: record.lastError || `Provider "${providerId}" is currently disabled.`,
      };
    }

    // 2. Strict typed input validation
    const parsedParams = adapter.inputSchema.safeParse(ctx.params || {});
    if (!parsedParams.success) {
      return {
        ok: false,
        providerId,
        cached: false,
        stale: false,
        latencyMs: Date.now() - start,
        observations: [],
        errorCode: 'VALIDATION_ERROR',
        error: `Invalid parameters for ${providerId}: ${parsedParams.error.issues.map((i) => i.message).join('; ')}`,
      };
    }
    const validCtx: ProviderQueryContext = { ...ctx, params: parsedParams.data };

    // 3. Check Intelligent Cache (strictly honoring public vs workspace isolation)
    let conditionalHeaders: Record<string, string> = {};
    if (!validCtx.bypassCache) {
      const cached = await quotaAndCacheManager.getCachedResponse(
        manifest,
        validCtx.capability,
        validCtx.params,
        validCtx.workspaceId,
        Boolean(validCtx.allowStaleCache)
      );
      if (cached && (!cached.stale || validCtx.allowStaleCache)) {
        try {
          const normalized = adapter.normalizeResponse(cached.hit.payloadJson, cached.hit.requestUrl, validCtx);
          const observations = deduplicateObservations(normalized.observations);
          const latencyMs = Date.now() - start;
          await quotaAndCacheManager.recordUsage({
            providerId,
            workspaceId: validCtx.workspaceId,
            userId: validCtx.userId,
            researchJobId: validCtx.researchJobId,
            cached: true,
            success: true,
            latencyMs,
            quotaUnits: 0,
          });
          return {
            ok: true,
            providerId,
            cached: true,
            stale: cached.stale,
            latencyMs,
            observations,
            rawSummary: sanitizeAndCapRawSummary(normalized.rawSummary),
          };
        } catch (normErr: any) {
          logger.warn(`[GATEWAY] Cached normalizeResponse error for ${providerId}: ${normErr?.message || normErr}`);
        }
      }
      if (cached?.hit.etag) {
        conditionalHeaders['If-None-Match'] = cached.hit.etag;
      }
      if (cached?.hit.lastModifiedHeader) {
        conditionalHeaders['If-Modified-Since'] = cached.hit.lastModifiedHeader;
      }
    }

    // 4. Build upstream request & enforce SSRF + strict provider domain allowlist
    let reqSpec: { url: string; headers?: Record<string, string>; method?: 'GET' | 'POST'; body?: string };
    try {
      reqSpec = await adapter.buildRequest(validCtx.params, validCtx);
    } catch (err: any) {
      return {
        ok: false,
        providerId,
        cached: false,
        stale: false,
        latencyMs: Date.now() - start,
        observations: [],
        errorCode: 'VALIDATION_ERROR',
        error: err?.message || 'Failed to construct request',
      };
    }

    const ssrfResult = await validateSafeUrl(reqSpec.url, {
      allowedDomains: manifest.allowedDomains.length > 0 ? manifest.allowedDomains : undefined,
    });
    if (!ssrfResult.isValid || !ssrfResult.sanitizedUrl) {
      return {
        ok: false,
        providerId,
        cached: false,
        stale: false,
        latencyMs: Date.now() - start,
        observations: [],
        errorCode: 'SSRF_BLOCKED',
        error: ssrfResult.reason || 'Request blocked by provider domain allowlist / SSRF policy.',
      };
    }

    const circuit = this.getCircuit(providerId);
    if (circuit.openedUntilMs > Date.now() && !validCtx.bypassCache) {
      const waitRemainingSec = Math.ceil((circuit.openedUntilMs - Date.now()) / 1000);
      const staleRes = await this.tryStaleCacheFallback(
        providerId,
        manifest,
        adapter,
        validCtx,
        start,
        `Circuit open for ${waitRemainingSec}s (${circuit.lastFailureReason || 'recent failures'})`
      );
      if (staleRes) return staleRes;
      return {
        ok: false,
        providerId,
        cached: false,
        stale: false,
        latencyMs: Date.now() - start,
        observations: [],
        errorCode: 'CIRCUIT_OPEN_DEGRADED',
        error: `Provider "${providerId}" temporarily degraded (circuit open for ${waitRemainingSec}s): ${circuit.lastFailureReason || 'upstream failures'}.`,
      };
    }

    // 5-6. Bounded transient retry (max 2 total attempts) with per-attempt quota reservation & stale-cache fallback
    const perReqTimeoutMs = manifest.ratePolicy.requestTimeoutMs || 10_000;
    const overallBudgetMs = Math.min(20_000, perReqTimeoutMs * 2 + 1_500);
    const maxAttempts = 2;
    let lastErrorCode: ProviderExecutionResult['errorCode'] = 'UPSTREAM_ERROR';
    let lastErrorMsg = 'Upstream request failed';

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      if (validCtx.signal?.aborted) {
        return {
          ok: false,
          providerId,
          cached: false,
          stale: false,
          latencyMs: Date.now() - start,
          observations: [],
          errorCode: 'ABORTED',
          error: `Gateway request aborted for ${providerId}.`,
        };
      }
      const remainingBudget = overallBudgetMs - (Date.now() - start);
      if (remainingBudget < 1_500) break;

      // Reserve quota strictly before each upstream HTTP attempt so retries never bypass quota caps
      let reservation = await quotaAndCacheManager.reserveQuota(manifest, validCtx.workspaceId, 1);
      if (!reservation.allowed && reservation.code === 'RATE_LIMITED' && reservation.retryAfterSec === 1 && attempt === 1) {
        await new Promise((r) => setTimeout(r, 1050));
        reservation = await quotaAndCacheManager.reserveQuota(manifest, validCtx.workspaceId, 1);
      }
      if (!reservation.allowed) {
        if (reservation.retryAfterSec !== 1) {
          freeProviderRegistry.markHealthState(
            providerId,
            reservation.code === 'RATE_LIMITED' ? 'RATE_LIMITED' : 'QUOTA_EXHAUSTED',
            { error: reservation.reason }
          );
        }
        await quotaAndCacheManager.recordUsage({
          providerId,
          workspaceId: validCtx.workspaceId,
          userId: validCtx.userId,
          researchJobId: validCtx.researchJobId,
          cached: false,
          success: false,
          latencyMs: Date.now() - start,
          quotaUnits: 0,
          errorCode: reservation.code,
        });
        const staleOnQuota = await this.tryStaleCacheFallback(providerId, manifest, adapter, validCtx, start, reservation.reason);
        if (staleOnQuota) return staleOnQuota;
        return {
          ok: false,
          providerId,
          cached: false,
          stale: false,
          latencyMs: Date.now() - start,
          observations: [],
          errorCode: reservation.code,
          error: reservation.reason,
        };
      }

      const attemptTimeoutMs = Math.max(1_500, Math.min(perReqTimeoutMs, remainingBudget - 250));
      try {
        const response = await safeFetchWithRedirectGuard(ssrfResult.sanitizedUrl, {
          method: reqSpec.method || 'GET',
          headers: {
            'User-Agent': process.env.RF_PUBLIC_APP_USER_AGENT || 'ResearchFlowAI/1.0 (mailto:contact@researchflow.ai)',
            ...conditionalHeaders,
            ...(reqSpec.headers || {}),
          },
          body: reqSpec.body,
          allowedDomains: manifest.allowedDomains.length > 0 ? manifest.allowedDomains : undefined,
          timeoutMs: attemptTimeoutMs,
          maxBytes: manifest.ratePolicy.maxPayloadBytes || 1024 * 1024,
          signal: validCtx.signal,
        });

        const latencyMs = Date.now() - start;

        // Conditional 304 Not Modified -> serve existing cache cleanly
        if (response.status === 304) {
          const cached = await quotaAndCacheManager.getCachedResponse(
            manifest,
            validCtx.capability,
            validCtx.params,
            validCtx.workspaceId,
            true
          );
          if (cached) {
            await quotaAndCacheManager.setCachedResponse(manifest, validCtx.capability, validCtx.params, validCtx.workspaceId, {
              requestUrl: ssrfResult.sanitizedUrl,
              payload: cached.hit.payloadJson,
              etag: cached.hit.etag,
              lastModifiedHeader: cached.hit.lastModifiedHeader,
              negative: cached.hit.negative,
            });
            const normalized = adapter.normalizeResponse(cached.hit.payloadJson, ssrfResult.sanitizedUrl, validCtx);
            this.recordCircuitSuccess(providerId);
            freeProviderRegistry.markHealthState(providerId, 'OPERATIONAL', {
              latencyMs,
              testedAt: new Date().toISOString(),
              successAt: new Date().toISOString(),
            });
            await quotaAndCacheManager.recordUsage({
              providerId,
              workspaceId: validCtx.workspaceId,
              userId: validCtx.userId,
              researchJobId: validCtx.researchJobId,
              cached: true,
              success: true,
              latencyMs,
              quotaUnits: 0,
            });
            return {
              ok: true,
              providerId,
              cached: true,
              stale: false,
              latencyMs,
              observations: deduplicateObservations(normalized.observations),
              rawSummary: sanitizeAndCapRawSummary(normalized.rawSummary),
            };
          }
        }

        if (response.status === 429) {
          const retryAfter = Number(response.headers.get('retry-after')) || 60;
          await quotaAndCacheManager.markRateLimited(providerId, retryAfter, manifest.ratePolicy.dailyLimit);
          freeProviderRegistry.markHealthState(providerId, 'RATE_LIMITED', {
            latencyMs,
            error: `Upstream HTTP 429 (Retry-After ${retryAfter}s)`,
          });
          await quotaAndCacheManager.recordUsage({
            providerId,
            workspaceId: validCtx.workspaceId,
            userId: validCtx.userId,
            researchJobId: validCtx.researchJobId,
            cached: false,
            success: false,
            latencyMs,
            errorCode: 'RATE_LIMITED',
          });
          const stale429 = await this.tryStaleCacheFallback(providerId, manifest, adapter, validCtx, start, `Upstream 429`);
          if (stale429) return stale429;
          return {
            ok: false,
            providerId,
            cached: false,
            stale: false,
            latencyMs,
            observations: [],
            errorCode: 'RATE_LIMITED',
            error: `Upstream rate limited HTTP 429; cooling down for ${retryAfter}s without paid retry.`,
          };
        }

        if (!response.ok) {
          const errMsg = `Upstream returned HTTP ${response.status}`;
          lastErrorCode = 'UPSTREAM_ERROR';
          lastErrorMsg = errMsg;
          const isTransient5xx = [500, 502, 503, 504].includes(response.status);
          if (isTransient5xx && attempt < maxAttempts) {
            await sleepWithJitter(300 * attempt);
            continue;
          }
          if (isTransient5xx) this.recordCircuitTransientFailure(providerId, errMsg);
          freeProviderRegistry.markHealthState(providerId, response.status >= 500 ? 'DEGRADED' : 'TESTING', {
            latencyMs,
            error: errMsg,
          });
          await quotaAndCacheManager.recordUsage({
            providerId,
            workspaceId: validCtx.workspaceId,
            userId: validCtx.userId,
            researchJobId: validCtx.researchJobId,
            cached: false,
            success: false,
            latencyMs,
            errorCode: 'UPSTREAM_ERROR',
          });
          const staleErr = await this.tryStaleCacheFallback(providerId, manifest, adapter, validCtx, start, errMsg);
          if (staleErr) return staleErr;
          return {
            ok: false,
            providerId,
            cached: false,
            stale: false,
            latencyMs,
            observations: [],
            errorCode: 'UPSTREAM_ERROR',
            error: errMsg,
          };
        }

        const rawText = await response.text();
        let payload: any = rawText;
        const contentType = (response.headers.get('content-type') || '').toLowerCase();
        if (contentType.includes('json') || rawText.trim().startsWith('{') || rawText.trim().startsWith('[')) {
          try {
            payload = JSON.parse(rawText);
          } catch (parseErr: any) {
            freeProviderRegistry.markHealthState(providerId, 'DEGRADED', {
              latencyMs,
              error: `Malformed JSON response: ${parseErr.message}`,
            });
            await quotaAndCacheManager.recordUsage({
              providerId,
              workspaceId: validCtx.workspaceId,
              userId: validCtx.userId,
              researchJobId: validCtx.researchJobId,
              cached: false,
              success: false,
              latencyMs,
              errorCode: 'MALFORMED_RESPONSE',
            });
            return {
              ok: false,
              providerId,
              cached: false,
              stale: false,
              latencyMs,
              observations: [],
              errorCode: 'MALFORMED_RESPONSE',
              error: `Malformed JSON from ${providerId}: ${parseErr.message}`,
            };
          }
        }

        const normalized = adapter.normalizeResponse(payload, ssrfResult.sanitizedUrl, validCtx);
        const observations = deduplicateObservations(normalized.observations);

        await quotaAndCacheManager.setCachedResponse(manifest, validCtx.capability, validCtx.params, validCtx.workspaceId, {
          requestUrl: ssrfResult.sanitizedUrl,
          payload,
          etag: response.headers.get('etag') || undefined,
          lastModifiedHeader: response.headers.get('last-modified') || undefined,
          negative: observations.length === 0,
        });

        this.recordCircuitSuccess(providerId);
        const nowIso = new Date().toISOString();
        freeProviderRegistry.markHealthState(providerId, 'OPERATIONAL', {
          latencyMs,
          testedAt: nowIso,
          successAt: nowIso,
        });

        await quotaAndCacheManager.recordUsage({
          providerId,
          workspaceId: validCtx.workspaceId,
          userId: validCtx.userId,
          researchJobId: validCtx.researchJobId,
          cached: false,
          success: true,
          latencyMs,
        });

        return {
          ok: true,
          providerId,
          cached: false,
          stale: false,
          latencyMs,
          observations,
          rawSummary: sanitizeAndCapRawSummary(normalized.rawSummary),
        };
      } catch (err: any) {
        lastErrorMsg = err?.message || String(err);
        const isTimeout = err?.name === 'AbortError' || lastErrorMsg.toLowerCase().includes('timed out');
        lastErrorCode = isTimeout ? 'TIMEOUT' : 'UPSTREAM_ERROR';
        if (attempt < maxAttempts && (overallBudgetMs - (Date.now() - start)) > 2_000) {
          logger.warn(`[GATEWAY] ${providerId} transient ${lastErrorCode} on attempt ${attempt}; retrying with jitter...`);
          await sleepWithJitter(300 * attempt);
          continue;
        }
        const latencyMs = Date.now() - start;
        this.recordCircuitTransientFailure(providerId, lastErrorMsg);
        freeProviderRegistry.markHealthState(providerId, 'DEGRADED', {
          latencyMs,
          error: lastErrorMsg,
        });
        await quotaAndCacheManager.recordUsage({
          providerId,
          workspaceId: validCtx.workspaceId,
          userId: validCtx.userId,
          researchJobId: validCtx.researchJobId,
          cached: false,
          success: false,
          latencyMs,
          errorCode: lastErrorCode,
        });
        logger.warn(`[GATEWAY] ${providerId} failed (${lastErrorCode}): ${lastErrorMsg}`);
        const staleAfterFail = await this.tryStaleCacheFallback(providerId, manifest, adapter, validCtx, start, lastErrorMsg);
        if (staleAfterFail) return staleAfterFail;
        return {
          ok: false,
          providerId,
          cached: false,
          stale: false,
          latencyMs,
          observations: [],
          errorCode: lastErrorCode,
          error: lastErrorMsg || 'Upstream request failed',
        };
      }
    }

    return {
      ok: false,
      providerId,
      cached: false,
      stale: false,
      latencyMs: Date.now() - start,
      observations: [],
      errorCode: lastErrorCode,
      error: lastErrorMsg,
    };
  }

  /**
   * Tests connectivity cleanly against an approved provider with real live request.
   */
  public async testProviderConnection(
    providerId: string,
    workspaceId: string,
    testParams?: Record<string, any>
  ): Promise<ProviderExecutionResult> {
    const rec = freeProviderRegistry.getRecord(providerId);
    if (rec && !rec.enabled) {
      return {
        ok: false,
        providerId,
        cached: false,
        stale: false,
        latencyMs: 0,
        observations: [],
        errorCode: 'PROVIDER_DISABLED',
        error: rec.lastError || `Provider "${providerId}" is currently disabled.`,
      };
    }
    freeProviderRegistry.markHealthState(providerId, 'TESTING', { testedAt: new Date().toISOString() });
    const defaults: Record<string, Record<string, any>> = {
      world_bank_api: { capability: 'macro_indicator', countryCode: 'USA', indicator: 'NY.GDP.MKTP.CD' },
      sec_edgar_api: { capability: 'ticker_lookup', ticker: 'AAPL' },
      rss_atom_feeds: { capability: 'parse_feed', feedUrl: 'https://blog.cloudflare.com/rss/' },
      openalex_api: { capability: 'search_works', query: 'market intelligence', perPage: 3 },
      github_rest_api: { capability: 'repo_metadata', owner: 'vercel', repo: 'next.js' },
      fred_api: { capability: 'series_observations', seriesId: 'GDP' },
      gleif_lei_api: { capability: 'lei_search', companyName: 'Microsoft' },
      hacker_news_api: { capability: 'search_discussions', query: 'developer tools pricing', hitsPerPage: 3 },
      wikidata_sparql_api: { capability: 'company_resolution', query: 'Stripe' },
      frankfurter_api: { capability: 'latest_rates', base: 'USD', targets: ['EUR', 'GBP', 'INR'] },
    };

    const chosen = testParams || defaults[providerId] || {};
    return this.execute(providerId, {
      workspaceId,
      capability: chosen.capability || 'health_check',
      params: chosen,
      bypassCache: true,
    });
  }
}

export const universalProviderGateway = new UniversalProviderGateway();
