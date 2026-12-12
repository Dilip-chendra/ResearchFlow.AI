import dns from 'dns';
import https from 'https';
import { neonConfig } from '@neondatabase/serverless';

const NEON_PUBLIC_DNS_SERVERS = ['1.1.1.1', '8.8.8.8'];
let publicResolver: dns.Resolver | null = null;
const resolvedHostCache = new Map<string, { addresses: string[]; expiresAt: number }>();
const hostsRequiringPublicDns = new Set<string>();

// Reuse TCP+TLS connections cleanly across Neon HTTP SQL queries while unref-ing idle pool sockets so processes exit naturally
const neonHttpsAgent = new https.Agent({
  keepAlive: true,
  keepAliveMsecs: 2_000,
  maxSockets: 8,
  maxFreeSockets: 4,
});
neonHttpsAgent.on('free', (socket) => {
  if (typeof (socket as any).unref === 'function') {
    (socket as any).unref();
  }
});

function resolveNeonHostPublicDns(hostname: string): Promise<string[]> {
  const cached = resolvedHostCache.get(hostname);
  if (cached && cached.expiresAt > Date.now()) {
    return Promise.resolve(cached.addresses);
  }
  if (!publicResolver) {
    publicResolver = new dns.Resolver();
    publicResolver.setServers(NEON_PUBLIC_DNS_SERVERS);
  }
  return new Promise((resolve, reject) => {
    publicResolver!.resolve4(hostname, (err, addresses) => {
      if (err || !addresses || addresses.length === 0) {
        return reject(err || new Error(`No A records resolved via public DNS for ${hostname}`));
      }
      resolvedHostCache.set(hostname, { addresses, expiresAt: Date.now() + 5 * 60_000 });
      resolve(addresses);
    });
  });
}

async function singleHttpsRequestWithIp(
  urlObj: URL,
  addresses: string[],
  targetIp: string,
  headers: Record<string, string>,
  init?: RequestInit
): Promise<Response> {
  return await new Promise<Response>((resolve, reject) => {
    let headersReceived = false;
    const req = https.request(
      {
        protocol: 'https:',
        hostname: urlObj.hostname,
        port: urlObj.port ? Number(urlObj.port) : 443,
        path: `${urlObj.pathname}${urlObj.search}`,
        method: (init?.method || 'GET').toUpperCase(),
        headers,
        agent: neonHttpsAgent,
        servername: urlObj.hostname, // Keep strict SNI + TLS certificate hostname verification intact
        rejectUnauthorized: true,
        lookup: (_h, opts: any, cb: any) => {
          if (opts && opts.all) {
            return cb(null, addresses.map((a) => ({ address: a, family: 4 })));
          }
          return cb(null, targetIp, 4);
        },
        timeout: 15_000,
      } as any,
      (res) => {
        headersReceived = true;
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          const respHeaders = new Headers();
          for (const [k, v] of Object.entries(res.headers)) {
            if (Array.isArray(v)) v.forEach((item) => respHeaders.append(k, item));
            else if (typeof v === 'string') respHeaders.set(k, v);
          }
          const status = res.statusCode || 200;
          const body = [101, 204, 205, 304].includes(status) ? null : Buffer.concat(chunks);
          resolve(new Response(body, { status, statusText: res.statusMessage || '', headers: respHeaders }));
        });
        res.on('error', reject);
      }
    );
    req.on('socket', (socket: any) => {
      if (typeof socket?.ref === 'function') {
        socket.ref();
      }
    });
    req.on('timeout', () => {
      req.destroy(new Error('Neon HTTPS fallback request timed out'));
    });
    req.on('error', (err: any) => {
      err.__preResponse = !headersReceived;
      reject(err);
    });
    if (init?.body !== undefined && init.body !== null) {
      req.write(typeof init.body === 'string' || Buffer.isBuffer(init.body) ? init.body : String(init.body));
    }
    req.end();
  });
}

async function httpsFetchWithPublicDns(urlObj: URL, init?: RequestInit): Promise<Response> {
  const addresses = await resolveNeonHostPublicDns(urlObj.hostname);
  const headers: Record<string, string> = {};
  if (init?.headers) {
    new Headers(init.headers).forEach((v, k) => {
      headers[k] = v;
    });
  }
  if (!headers.host && !headers.Host) {
    headers.Host = urlObj.host;
  }

  let lastErr: any;
  for (let attempt = 0; attempt < 3; attempt++) {
    const targetIp = addresses[attempt % addresses.length];
    try {
      return await singleHttpsRequestWithIp(urlObj, addresses, targetIp, headers, init);
    } catch (err: any) {
      lastErr = err;
      const transientCode = ['ECONNRESET', 'EPIPE', 'ETIMEDOUT', 'ECONNREFUSED'].includes(err?.code || '');
      if (attempt < 2 && (transientCode || err?.__preResponse)) {
        await new Promise((r) => setTimeout(r, 80 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

let configured = false;

/**
 * Configures @neondatabase/serverless to fall back cleanly to 1.1.1.1 / 8.8.8.8 ONLY when
 * local OS/router DNS returns ENOTFOUND for *.neon.tech hosts, while preserving full strict TLS.
 */
export function ensureNeonDnsFallbackConfigured(): void {
  if (configured) return;
  configured = true;
  neonConfig.fetchFunction = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    let parsed: URL | null = null;
    try {
      parsed = new URL(urlStr);
    } catch {}
    const hostLower = parsed?.hostname.toLowerCase() || '';

    // Skip slow OS router DNS retries once a *.neon.tech endpoint is confirmed to need 1.1.1.1/8.8.8.8
    if (parsed && parsed.protocol === 'https:' && hostsRequiringPublicDns.has(hostLower)) {
      return await httpsFetchWithPublicDns(parsed, init);
    }

    try {
      return await fetch(input, init);
    } catch (err: any) {
      const code = err?.cause?.code || err?.code || '';
      if (parsed && parsed.protocol === 'https:' && hostLower.endsWith('.neon.tech') && code === 'ENOTFOUND') {
        hostsRequiringPublicDns.add(hostLower);
        return await httpsFetchWithPublicDns(parsed, init);
      }
      throw err;
    }
  };
}
