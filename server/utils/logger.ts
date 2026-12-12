import { redactSecrets } from '../ai/security/cryptoVault';

/**
 * Sanitized logging utility for ResearchFlow AI
 * Prevents secret/key leakage and structures backend execution telemetry.
 */

function sanitize(data: any): any {
  if (!data) return data;
  if (typeof data === 'string') {
    return redactSecrets(data);
  }
  if (Array.isArray(data)) {
    return data.map(sanitize);
  }
  if (typeof data === 'object') {
    const clean: Record<string, any> = {};
    for (const [k, v] of Object.entries(data)) {
      if (/key|secret|token|password|auth/i.test(k)) {
        clean[k] = '[REDACTED]';
      } else {
        clean[k] = sanitize(v);
      }
    }
    return clean;
  }
  return data;
}

export const logger = {
  info: (message: string, context?: any) => {
    const timestamp = new Date().toISOString();
    const safeMsg = redactSecrets(String(message || ''));
    if (context !== undefined) {
      console.log(`[${timestamp}] [INFO] ${safeMsg}`, JSON.stringify(sanitize(context)));
    } else {
      console.log(`[${timestamp}] [INFO] ${safeMsg}`);
    }
  },
  warn: (message: string, context?: any) => {
    const timestamp = new Date().toISOString();
    const safeMsg = redactSecrets(String(message || ''));
    if (context !== undefined) {
      console.warn(`[${timestamp}] [WARN] ${safeMsg}`, JSON.stringify(sanitize(context)));
    } else {
      console.warn(`[${timestamp}] [WARN] ${safeMsg}`);
    }
  },
  error: (message: string, error?: any) => {
    const timestamp = new Date().toISOString();
    const safeMsg = redactSecrets(String(message || ''));
    const cleanErr = error instanceof Error ? { message: redactSecrets(error.message), stack: redactSecrets(error.stack || '') } : error;
    console.error(`[${timestamp}] [ERROR] ${safeMsg}`, JSON.stringify(sanitize(cleanErr)));
  },
  audit: (eventType: string, summary: string, metadata?: any) => {
    const timestamp = new Date().toISOString();
    console.log(`[${timestamp}] [AUDIT] [${eventType}] ${redactSecrets(String(summary || ''))}`, JSON.stringify(sanitize(metadata || {})));
  }
};
