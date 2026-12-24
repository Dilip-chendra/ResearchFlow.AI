interface CloudflarePagesContext {
  request: Request;
  env: {
    BACKEND_ORIGIN?: string;
    [key: string]: unknown;
  };
  params: {
    path?: string | string[];
  };
}

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
]);

/**
 * Same-origin Cloudflare Pages Function proxy for `/api/*`.
 * Routes frontend API requests cleanly to `BACKEND_ORIGIN` (e.g. Render Web Service)
 * so authentication tokens, headers, and origins remain strictly same-origin without wildcard CORS.
 */
export async function onRequest(context: CloudflarePagesContext): Promise<Response> {
  const backendOriginRaw = String(context.env?.BACKEND_ORIGIN || '').trim().replace(/\/+$/, '');
  if (!backendOriginRaw) {
    return new Response(
      JSON.stringify({
        error: 'BACKEND_ORIGIN is not configured on Cloudflare Pages.',
        code: 'PROXY_MISCONFIGURED',
      }),
      { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(backendOriginRaw);
    if (parsedOrigin.protocol !== 'https:' && parsedOrigin.protocol !== 'http:') {
      throw new Error('Invalid scheme');
    }
  } catch {
    return new Response(
      JSON.stringify({ error: 'Invalid BACKEND_ORIGIN URL configured.', code: 'PROXY_MISCONFIGURED' }),
      { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }

  const incomingUrl = new URL(context.request.url);
  const targetUrl = `${parsedOrigin.origin}${incomingUrl.pathname}${incomingUrl.search}`;

  const forwardHeaders = new Headers();
  context.request.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (!HOP_BY_HOP_HEADERS.has(lower)) {
      forwardHeaders.set(key, value);
    }
  });
  forwardHeaders.set('x-forwarded-host', incomingUrl.host);
  forwardHeaders.set('x-forwarded-proto', incomingUrl.protocol.replace(':', ''));

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 58_000); // Allows Render Free ~50s wake-up without hanging indefinitely

  try {
    const method = context.request.method.toUpperCase();
    const hasBody = method !== 'GET' && method !== 'HEAD';
    const upstreamRes = await fetch(targetUrl, {
      method,
      headers: forwardHeaders,
      body: hasBody ? context.request.body : undefined,
      redirect: 'manual',
      signal: controller.signal,
    });

    const respHeaders = new Headers(upstreamRes.headers);
    respHeaders.set('x-rf-proxy', 'cf-pages-same-origin');
    return new Response(upstreamRes.body, {
      status: upstreamRes.status,
      statusText: upstreamRes.statusText,
      headers: respHeaders,
    });
  } catch (err: any) {
    const isTimeout = err?.name === 'AbortError';
    return new Response(
      JSON.stringify({
        error: isTimeout
          ? 'Backend API took too long to wake up (free-tier cold start). Please retry in a few seconds.'
          : 'Unable to reach backend API service.',
        code: isTimeout ? 'BACKEND_WAKEUP_TIMEOUT' : 'BACKEND_UNREACHABLE',
        retryable: true,
      }),
      {
        status: isTimeout ? 504 : 502,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      }
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
