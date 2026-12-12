import crypto from 'crypto';
import { db } from '../db/store';

export type ProductAnalyticsEventType =
  | 'signup_completed'
  | 'returning_login'
  | 'onboarding_completed'
  | 'research_completed'
  | 'research_failed'
  | 'provider_failure'
  | 'report_exported'
  | 'watchlist_created'
  | 'decision_created'
  | 'decision_to_task_converted'
  | 'account_deleted';

export interface ProductAnalyticsRecord {
  id: string;
  eventType: ProductAnalyticsEventType;
  workspaceId: string;
  durationMs?: number;
  metadata?: Record<string, string | number | boolean>;
  createdAt: string;
}

export interface BetaFeedbackRecord {
  id: string;
  workspaceId: string;
  rating: number;
  valuableCapability: string;
  improvementRequest: string;
  optionalComment?: string;
  createdAt: string;
}

const MAX_RETAINED_EVENTS = 1000;
const analyticsEvents: ProductAnalyticsRecord[] = [];
const feedbackEntries: BetaFeedbackRecord[] = [];

/**
 * Privacy-conscious, minimal product analytics tracker (zero PII, zero third-party trackers).
 * Captures high-signal beta activation, completion, and infrastructure metrics inside server telemetry.
 */
export const productAnalyticsService = {
  recordEvent(
    eventType: ProductAnalyticsEventType,
    workspaceId: string,
    opts?: { durationMs?: number; metadata?: Record<string, string | number | boolean> }
  ): void {
    const cleanWs = String(workspaceId || 'anonymous').slice(0, 64);
    const rec: ProductAnalyticsRecord = {
      id: `pa_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      eventType,
      workspaceId: cleanWs,
      durationMs: typeof opts?.durationMs === 'number' && Number.isFinite(opts.durationMs) ? Math.round(opts.durationMs) : undefined,
      metadata: opts?.metadata,
      createdAt: new Date().toISOString(),
    };
    analyticsEvents.push(rec);
    if (analyticsEvents.length > MAX_RETAINED_EVENTS) {
      analyticsEvents.shift();
    }
  },

  submitFeedback(
    workspaceId: string,
    input: { rating: number; valuableCapability: string; improvementRequest?: string; optionalComment?: string }
  ): BetaFeedbackRecord {
    const ratingNum = Math.min(5, Math.max(1, Math.round(Number(input.rating || 5))));
    const rec: BetaFeedbackRecord = {
      id: `fb_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      workspaceId,
      rating: ratingNum,
      valuableCapability: String(input.valuableCapability || 'General').slice(0, 120),
      improvementRequest: String(input.improvementRequest || '').slice(0, 240),
      optionalComment: input.optionalComment ? String(input.optionalComment).slice(0, 600) : undefined,
      createdAt: new Date().toISOString(),
    };
    feedbackEntries.push(rec);
    if (feedbackEntries.length > 250) feedbackEntries.shift();

    // Persist compact workspace feedback entry cleanly without PII
    (db as any).persistEntity?.('beta_feedback', rec.id, workspaceId, rec);
    return rec;
  },

  getSummary() {
    const countsByEvent: Record<string, number> = {};
    const uniqueWorkspaces = new Set<string>();
    const durations: number[] = [];

    for (const ev of analyticsEvents) {
      countsByEvent[ev.eventType] = (countsByEvent[ev.eventType] || 0) + 1;
      if (ev.workspaceId && ev.workspaceId !== 'anonymous') {
        uniqueWorkspaces.add(ev.workspaceId);
      }
      if (typeof ev.durationMs === 'number' && ev.durationMs >= 0) {
        durations.push(ev.durationMs);
      }
    }

    const totalResearch = (countsByEvent.research_completed || 0) + (countsByEvent.research_failed || 0);
    const researchCompletionRatePct =
      totalResearch > 0 ? Math.round(((countsByEvent.research_completed || 0) / totalResearch) * 100) : null;
    const medianDurationMs =
      durations.length > 0 ? [...durations].sort((a, b) => a - b)[Math.floor(durations.length / 2)] : null;

    return {
      totalTrackedEvents: analyticsEvents.length,
      activeWorkspacesObserved: uniqueWorkspaces.size,
      countsByEvent,
      researchCompletionRatePct,
      medianTimeToIntelMs: medianDurationMs,
      feedbackCount: feedbackEntries.length,
      recentFeedback: feedbackEntries.slice(-10).reverse(),
      recentEvents: analyticsEvents.slice(-25).reverse(),
    };
  },
};
