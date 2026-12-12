import { Request, Response, NextFunction } from 'express';

const LOCAL_DEV_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:4173',
  'http://localhost:4176',
];

/**
 * Parses explicit non-wildcard CORS allowlist from CORS_ALLOWED_ORIGINS + APP_URL.
 * Never returns `*` in production; unlisted cross-origin preflights are rejected cleanly.
 */
export function resolveAllowedCorsOrigins(env: NodeJS.ProcessEnv = process.env): Set<string> {
  const allowed = new Set<string>();
  const rawList = [env.CORS_ALLOWED_ORIGINS || '', env.APP_URL || '']
    .join(',')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  for (const entry of rawList) {
    if (entry === '*') continue; // Wildcard CORS explicitly prohibited
    try {
      const parsed = new URL(entry);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        allowed.add(parsed.origin);
      }
    } catch {
      // Ignore malformed origins
    }
  }

  if (env.NODE_ENV !== 'production' && !env.VERCEL) {
    for (const devOrigin of LOCAL_DEV_ORIGINS) {
      allowed.add(devOrigin);
    }
  }
  return allowed;
}

export function createStrictCorsMiddleware(env: NodeJS.ProcessEnv = process.env) {
  return (req: Request, res: Response, next: NextFunction) => {
    const requestOrigin = String(req.headers.origin || '').trim();
    res.setHeader('Vary', 'Origin');

    if (requestOrigin) {
      const allowedOrigins = resolveAllowedCorsOrigins(env);
      if (allowedOrigins.has(requestOrigin)) {
        res.setHeader('Access-Control-Allow-Origin', requestOrigin);
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
        res.setHeader(
          'Access-Control-Allow-Headers',
          'Content-Type, Authorization, x-workspace-id, x-demo-mode, x-share-unlock-token, x-correlation-id'
        );
        res.setHeader('Access-Control-Max-Age', '600');
      } else if (req.method === 'OPTIONS') {
        return res.status(403).json({ error: 'Origin not permitted by CORS allowlist.' });
      }
    }

    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    return next();
  };
}
