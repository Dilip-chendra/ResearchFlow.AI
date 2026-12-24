import { logger } from '../utils/logger';

export interface ProductionPolicyAuditResult {
  isProduction: boolean;
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Validates critical security, database, cryptographic, and zero-paid policy invariants at startup.
 * Preserves local dev (NODE_ENV !== 'production' && !VERCEL) cleanly while rejecting unsafe
 * production combinations immediately rather than falling back silently.
 */
export function evaluateProductionStartupPolicy(env: NodeJS.ProcessEnv = process.env): ProductionPolicyAuditResult {
  const isProduction = env.NODE_ENV === 'production' || Boolean(env.VERCEL);
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!isProduction) {
    return { isProduction: false, valid: true, errors, warnings };
  }

  // 1. Database isolation & persistence mandatory in production
  if (env.RF_DISABLE_NEON === 'true') {
    errors.push('RF_DISABLE_NEON=true is prohibited when NODE_ENV=production or VERCEL is set (would bypass PostgreSQL RLS and persistent quotas).');
  }

  const dbUrl = (env.DATABASE_URL || env.POSTGRES_URL || '').trim();
  if (!dbUrl) {
    errors.push('DATABASE_URL or POSTGRES_URL is required in production (no silent local JSON storage fallback permitted).');
  }

  // 2. Cryptographic signing & encryption secrets mandatory in production
  const jwtSecret = (env.JWT_SECRET || '').trim();
  if (jwtSecret.length < 32) {
    errors.push('JWT_SECRET must be set to at least 32 characters in production.');
  }

  const cronSecret = (env.CRON_SECRET || '').trim();
  if (cronSecret && cronSecret.length < 32) {
    errors.push('CRON_SECRET must be set to at least 32 characters in production when configured.');
  } else if (!cronSecret) {
    warnings.push('CRON_SECRET is not set; internal cron worker routes (/api/internal/worker/*) remain disabled fail-closed.');
  }

  const encKey = (env.AI_ENCRYPTION_KEY || '').trim();
  if (!/^[0-9a-fA-F]{64}$/.test(encKey)) {
    errors.push('AI_ENCRYPTION_KEY must be a valid 64-character hex string in production.');
  }

  // 3. Strict $0 spend policy guard against accidental env flips
  const paidApproved = env.RF_EXPLICIT_PAID_MODE_APPROVED === 'true';
  if (env.RF_ZERO_PAID_POLICY === 'false' && !paidApproved) {
    errors.push('RF_ZERO_PAID_POLICY=false is rejected in production unless RF_EXPLICIT_PAID_MODE_APPROVED=true is explicitly set.');
  }
  if (env.RF_ALLOW_PAID_LLM_FALLBACK === 'true' && !paidApproved) {
    errors.push('RF_ALLOW_PAID_LLM_FALLBACK=true is rejected in production under strict $0 policy unless RF_EXPLICIT_PAID_MODE_APPROVED=true.');
  }

  if (env.RF_SKIP_AUTO_DDL !== 'true') {
    warnings.push('RF_SKIP_AUTO_DDL is not set to true in production; recommended true once versioned SQL migrations (001+) are applied.');
  }

  return {
    isProduction,
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function assertProductionStartupPolicy(env: NodeJS.ProcessEnv = process.env): void {
  const audit = evaluateProductionStartupPolicy(env);
  for (const w of audit.warnings) {
    logger.warn(`[POLICY_GUARD] ${w}`);
  }
  if (!audit.valid) {
    for (const e of audit.errors) {
      logger.error(`[SECURITY_CONFIG_ERROR] ${e}`);
    }
    throw new Error(`SECURITY_CONFIG_ERROR: Unsafe production configuration rejected at startup:\n- ${audit.errors.join('\n- ')}`);
  }
}
