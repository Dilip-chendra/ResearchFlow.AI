import { db } from '../db/store';
import { logger } from '../utils/logger';

export type ZeroCostClassification =
  | 'VERIFIED_FREE_PUBLIC'
  | 'VERIFIED_FREE_AUTHENTICATED'
  | 'VERIFIED_PERMANENT_FREE_QUOTA'
  | 'APPROVED_LOCAL_OSS'
  | 'UNVERIFIED'
  | 'COMMERCIALLY_RESTRICTED'
  | 'PAID'
  | 'BLOCKED';

export const ALLOWED_FREE_CLASSIFICATIONS: ReadonlySet<ZeroCostClassification> = new Set([
  'VERIFIED_FREE_PUBLIC',
  'VERIFIED_FREE_AUTHENTICATED',
  'VERIFIED_PERMANENT_FREE_QUOTA',
  'APPROVED_LOCAL_OSS',
]);

export interface ExecutionPolicyCheckInput {
  providerId: string;
  classification: ZeroCostClassification;
  creditCardRequired?: boolean;
  workspaceId?: string;
  isUserByok?: boolean;
  commercialUseApproved?: boolean;
}

export interface ExecutionPolicyCheckResult {
  allowed: boolean;
  classification: ZeroCostClassification;
  reason?: string;
  code?: 'POLICY_BLOCKED_ZERO_PAID' | 'POLICY_BLOCKED_COMMERCIAL_RESTRICTION' | 'POLICY_BLOCKED_CREDIT_CARD_REQUIRED' | 'POLICY_BLOCKED_UNVERIFIED';
}

const blockedAttemptLog: Array<{
  timestamp: string;
  providerId: string;
  workspaceId?: string;
  classification: ZeroCostClassification;
  reason: string;
}> = [];

/**
 * Server-enforced Zero-Paid Execution Policy.
 * Defaults to strict $0 external API & AI spend unless explicitly disabled on non-free operator configuration.
 */
export function isZeroPaidPolicyEnforced(): boolean {
  return process.env.RF_ZERO_PAID_POLICY !== 'false';
}

export function isPaidLlmFallbackAllowed(): boolean {
  if (isZeroPaidPolicyEnforced()) return false;
  return process.env.RF_ALLOW_PAID_LLM_FALLBACK === 'true';
}

/**
 * Presence of GEMINI_API_KEY alone does NOT prove zero-cost free quota; operator must explicitly confirm.
 */
export function isGeminiManagedFreeTierConfirmed(): boolean {
  if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY.trim().length <= 5) {
    return false;
  }
  return process.env.RF_GEMINI_CONFIRMED_FREE_TIER === 'true';
}

export function isGoogleSearchGroundingAllowed(): boolean {
  if (isZeroPaidPolicyEnforced()) return false;
  return process.env.RF_ALLOW_PAID_GOOGLE_GROUNDING === 'true';
}

export function evaluateExecutionPolicy(input: ExecutionPolicyCheckInput): ExecutionPolicyCheckResult {
  // Explicit user-supplied BYOK key on an active BYOK workspace executes on user's own credential only
  if (input.isUserByok) {
    return {
      allowed: true,
      classification: input.classification,
    };
  }

  if (input.creditCardRequired) {
    const reason = `Provider "${input.providerId}" requires credit card registration and is blocked under the $0 policy.`;
    recordBlockedAttempt(input.providerId, input.classification, reason, input.workspaceId);
    return {
      allowed: false,
      classification: 'PAID',
      reason,
      code: 'POLICY_BLOCKED_CREDIT_CARD_REQUIRED',
    };
  }

  if (input.commercialUseApproved === false) {
    const reason = `Provider "${input.providerId}" is not approved for commercial B2B SaaS execution.`;
    recordBlockedAttempt(input.providerId, 'COMMERCIALLY_RESTRICTED', reason, input.workspaceId);
    return {
      allowed: false,
      classification: 'COMMERCIALLY_RESTRICTED',
      reason,
      code: 'POLICY_BLOCKED_COMMERCIAL_RESTRICTION',
    };
  }

  if (!ALLOWED_FREE_CLASSIFICATIONS.has(input.classification)) {
    const code =
      input.classification === 'COMMERCIALLY_RESTRICTED'
        ? 'POLICY_BLOCKED_COMMERCIAL_RESTRICTION'
        : input.classification === 'UNVERIFIED'
          ? 'POLICY_BLOCKED_UNVERIFIED'
          : 'POLICY_BLOCKED_ZERO_PAID';
    const reason = `Provider "${input.providerId}" (${input.classification}) blocked by strict server Zero-Paid execution policy.`;
    recordBlockedAttempt(input.providerId, input.classification, reason, input.workspaceId);
    return {
      allowed: false,
      classification: input.classification,
      reason,
      code,
    };
  }

  return {
    allowed: true,
    classification: input.classification,
  };
}

function recordBlockedAttempt(
  providerId: string,
  classification: ZeroCostClassification,
  reason: string,
  workspaceId?: string
): void {
  const entry = {
    timestamp: new Date().toISOString(),
    providerId,
    workspaceId,
    classification,
    reason,
  };
  blockedAttemptLog.unshift(entry);
  if (blockedAttemptLog.length > 200) blockedAttemptLog.pop();

  logger.warn(`[ZERO_PAID_POLICY] Blocked ${providerId} (${classification}): ${reason}`);
  if (workspaceId) {
    db.recordAudit({
      workspaceId,
      eventType: 'SYSTEM_EVENT',
      summary: reason,
      details: { providerId, classification, policyEnforced: true },
    });
  }
}

export function getBlockedPolicyAttempts(limit = 50) {
  return blockedAttemptLog.slice(0, limit);
}

export function getZeroPaidPolicySnapshot() {
  return {
    zeroPaidPolicyEnforced: isZeroPaidPolicyEnforced(),
    paidLlmFallbackAllowed: isPaidLlmFallbackAllowed(),
    geminiManagedFreeTierConfirmed: isGeminiManagedFreeTierConfirmed(),
    googleSearchGroundingAllowed: isGoogleSearchGroundingAllowed(),
    blockedAttemptCount: blockedAttemptLog.length,
    recentBlockedAttempts: blockedAttemptLog.slice(0, 10),
  };
}
