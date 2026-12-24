import crypto from 'crypto';
import { logger } from '../../utils/logger';

let ephemeralDevEncryptionKey: Buffer | null = null;
let loggedEphemeralWarning = false;

function isProductionRuntime(): boolean {
  return Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production');
}

function parseHexOrDerivedKey(rawKey: string): Buffer {
  const trimmed = rawKey.trim();
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    return Buffer.from(trimmed, 'hex');
  }
  if (isProductionRuntime()) {
    throw new Error('SECURITY_CONFIG_ERROR: AI_ENCRYPTION_KEY must be a valid 64-character hex string in production.');
  }
  return crypto.createHash('sha256').update(trimmed).digest();
}

export function getEncryptionKey(): Buffer {
  const configured = (process.env.AI_ENCRYPTION_KEY || '').trim();
  if (configured) {
    return parseHexOrDerivedKey(configured);
  }

  if (isProductionRuntime()) {
    throw new Error(
      'SECURITY_CONFIG_ERROR: AI_ENCRYPTION_KEY environment variable is required in production (fail-closed).'
    );
  }

  if (!ephemeralDevEncryptionKey) {
    ephemeralDevEncryptionKey = crypto.randomBytes(32);
    if (!loggedEphemeralWarning) {
      loggedEphemeralWarning = true;
      logger.warn('[SECURITY] AI_ENCRYPTION_KEY unset in dev/test; generated ephemeral process-local 32-byte key.');
    }
  }
  return ephemeralDevEncryptionKey;
}

function getLegacyDecryptionKeys(): Buffer[] {
  const rawLegacy = (process.env.AI_ENCRYPTION_LEGACY_KEYS || '').trim();
  if (!rawLegacy) return [];
  const keys: Buffer[] = [];
  for (const part of rawLegacy.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
      keys.push(Buffer.from(trimmed, 'hex'));
    } else {
      keys.push(crypto.createHash('sha256').update(trimmed).digest());
    }
  }
  return keys;
}

/**
 * Encrypts sensitive string (e.g. BYOK API key) using AES-256-GCM with authenticated tag.
 * Returns formatted string: v2:iv:authTag:ciphertext (hex-encoded)
 */
export function encryptSecret(plainText: string): string {
  if (!plainText) return '';
  const iv = crypto.randomBytes(12); // 96-bit IV recommended for GCM
  const key = getEncryptionKey();
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  let encrypted = cipher.update(plainText, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  const authTag = cipher.getAuthTag().toString('hex');

  return `v2:${iv.toString('hex')}:${authTag}:${encrypted}`;
}

function tryDecryptWithKey(ivHex: string, authTagHex: string, cipherTextHex: string, key: Buffer): string {
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(authTagHex, 'hex');
  if (iv.length !== 12) {
    throw new Error('Invalid AES-GCM IV length (expected 12 bytes).');
  }
  if (authTag.length !== 16) {
    throw new Error('Invalid AES-GCM auth tag length (expected 16 bytes).');
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);

  let decrypted = decipher.update(cipherTextHex, 'hex', 'utf8');
  decrypted += decipher.final('utf8');
  return decrypted;
}

/**
 * Decrypts AES-256-GCM encrypted string (`v2:iv:authTag:ciphertext` or legacy `iv:authTag:ciphertext`).
 * Supports safe rotation via AI_ENCRYPTION_LEGACY_KEYS. Never falls back to hardcoded secrets.
 */
export function decryptSecret(encryptedPayload: string): string {
  if (!encryptedPayload) return '';
  const parts = encryptedPayload.split(':');

  let ivHex: string;
  let authTagHex: string;
  let cipherTextHex: string;

  if (parts.length === 4 && parts[0] === 'v2') {
    [, ivHex, authTagHex, cipherTextHex] = parts;
  } else if (parts.length === 3) {
    [ivHex, authTagHex, cipherTextHex] = parts;
  } else {
    throw new Error('Invalid encrypted payload format. Expected v2:iv:authTag:ciphertext or iv:authTag:ciphertext');
  }

  const candidateKeys = [getEncryptionKey(), ...getLegacyDecryptionKeys()];
  for (const key of candidateKeys) {
    try {
      return tryDecryptWithKey(ivHex, authTagHex, cipherTextHex, key);
    } catch {
      // Try next configured legacy rotation key
    }
  }

  throw new Error(
    'Failed to decrypt secret with active or configured legacy keys. Re-encrypt or reconfigure key in Settings -> AI Providers.'
  );
}

/**
 * Re-encrypts an existing secret payload under the active key during operator-led key rotation.
 */
export function rotateEncryptedSecret(encryptedPayload: string): { rotatedPayload: string; rotated: boolean } {
  if (!encryptedPayload) return { rotatedPayload: encryptedPayload, rotated: false };
  const plain = decryptSecret(encryptedPayload);
  return { rotatedPayload: encryptSecret(plain), rotated: true };
}

/**
 * Masks an API key for safe client presentation.
 * Example: 'sk-ant-api03-abcdef1234567890' -> 'sk-ant-...7890'
 */
export function maskApiKey(rawKey: string): string {
  if (!rawKey) return '';
  const trimmed = rawKey.trim();
  if (trimmed.length <= 8) {
    return '••••••••';
  }

  let prefixLength = 7;
  if (trimmed.startsWith('sk-proj-')) prefixLength = 8;
  if (trimmed.startsWith('sk-ant-')) prefixLength = 7;
  if (trimmed.startsWith('sk-or-v1-')) prefixLength = 9;
  if (trimmed.startsWith('dl_sk_')) prefixLength = 6;

  const prefix = trimmed.slice(0, prefixLength);
  const suffix = trimmed.slice(-4);
  return `${prefix}...${suffix}`;
}

/**
 * Redacts API keys, session tokens, database credentials, and bearer tokens from error strings or logs.
 */
export function redactSecrets(input: string): string {
  if (!input) return '';
  return input
    .replace(/(Bearer|Basic)\s+[A-Za-z0-9._\-+/=]{8,}/gi, '$1 [REDACTED]')
    .replace(/\b(dl_sk_|sk-or-v1-|sk-|re_|rzp_live_|rzp_test_|ghp_|gho_|ghu_|github_pat_|tok_|shk_)[A-Za-z0-9._\-]{8,}\b/g, '$1[REDACTED]')
    .replace(/\bAIza[0-9A-Za-z_\-]{20,}\b/g, 'AIza[REDACTED]')
    .replace(/(postgres(?:ql)?:\/\/[^:\s/@]+:)[^@\s]+(@)/gi, '$1[REDACTED]$2')
    .replace(/([?&](?:api_key|apiKey|apikey|token|secret|key|access_token)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/(password|x-api-key|authorization)\s*[:=]\s*["']?[^"'\s,;]+/gi, '$1=[REDACTED]');
}

/**
 * Derives a domain-separated 32-byte signing key using HKDF-SHA256 so subsystems
 * (sessions, share unlock tokens, worker dispatch) never reuse raw master keys.
 */
export function deriveDomainSubkey(masterSecret: string, context: string): Buffer {
  return Buffer.from(crypto.hkdfSync('sha256', masterSecret, 'ResearchFlow-HKDF-Salt', context, 32));
}
