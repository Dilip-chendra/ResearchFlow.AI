import crypto from 'crypto';
import { FOUNDER_EMAIL, db } from '../db/store';

export interface BetaAdmissionDecision {
  allowed: boolean;
  statusCode: number;
  code?: 'BETA_INVITE_REQUIRED' | 'BETA_CAPACITY_REACHED';
  error?: string;
}

function constantTimeMatch(candidate: string, allowedList: string[]): boolean {
  const candBuf = Buffer.from(candidate.trim(), 'utf8');
  if (candBuf.length === 0) return false;
  let matched = false;
  for (const item of allowedList) {
    const itemBuf = Buffer.from(item.trim(), 'utf8');
    if (itemBuf.length === 0 || itemBuf.length !== candBuf.length) continue;
    if (crypto.timingSafeEqual(candBuf, itemBuf)) {
      matched = true;
    }
  }
  return matched;
}

/**
 * Evaluates whether a brand-new user signup is permitted under invitation-only closed beta rules.
 * Always enforced strictly on the server (never relies solely on frontend UI checks).
 */
export function evaluateClosedBetaSignupAdmission(
  params: { email: string; inviteCode?: string },
  env: NodeJS.ProcessEnv = process.env
): BetaAdmissionDecision {
  const normalizedEmail = String(params.email || '').trim().toLowerCase();
  if (!normalizedEmail) {
    return { allowed: false, statusCode: 400, code: 'BETA_INVITE_REQUIRED', error: 'Valid email required.' };
  }

  // Founder email is always permitted
  if (normalizedEmail === FOUNDER_EMAIL.toLowerCase()) {
    return { allowed: true, statusCode: 200 };
  }

  const inviteOnly = env.RF_BETA_INVITE_ONLY === 'true';
  if (!inviteOnly) {
    return { allowed: true, statusCode: 200 };
  }

  // Check hard registered-user cap if configured (e.g., RF_BETA_MAX_USERS=15)
  const maxUsersRaw = Number(env.RF_BETA_MAX_USERS || 0);
  if (Number.isFinite(maxUsersRaw) && maxUsersRaw > 0) {
    const nonDemoNonTestCount = db
      .listAllUsersSanitized()
      .filter((u) => !u.email.endsWith('.local') && !u.email.endsWith('@example.com')).length;
    if (nonDemoNonTestCount >= maxUsersRaw) {
      return {
        allowed: false,
        statusCode: 403,
        code: 'BETA_CAPACITY_REACHED',
        error: `Closed Beta seat limit (${maxUsersRaw} users) reached. Contact support for next cohort availability.`,
      };
    }
  }

  const allowedEmails = String(env.RF_BETA_ALLOWED_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (allowedEmails.includes(normalizedEmail)) {
    return { allowed: true, statusCode: 200 };
  }

  const validCodes = String(env.RF_BETA_INVITE_CODES || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const suppliedCode = String(params.inviteCode || '').trim();
  if (validCodes.length > 0 && constantTimeMatch(suppliedCode, validCodes)) {
    return { allowed: true, statusCode: 200 };
  }

  return {
    allowed: false,
    statusCode: 403,
    code: 'BETA_INVITE_REQUIRED',
    error: 'ResearchFlow AI is currently in invitation-only Closed Beta. Enter a valid beta invite code or use an approved email.',
  };
}

export function getClosedBetaPublicStatus(env: NodeJS.ProcessEnv = process.env) {
  const maxUsersRaw = Number(env.RF_BETA_MAX_USERS || 0);
  return {
    inviteOnly: env.RF_BETA_INVITE_ONLY === 'true',
    maxUsersCap: Number.isFinite(maxUsersRaw) && maxUsersRaw > 0 ? maxUsersRaw : null,
    paymentCheckoutLive: env.RF_BILLING_CHECKOUT_ENABLED === 'true',
    supportEmail: 'dilip.madagari@gmail.com',
  };
}
