import dns from 'dns';
import http from 'http';
import https from 'https';
import { logger } from '../utils/logger';

export interface ResolvedAddress {
  address: string;
  family: 4 | 6;
}

export interface UrlValidationResult {
  isValid: boolean;
  sanitizedUrl?: string;
  reason?: string;
  isPrivateOrInternal?: boolean;
  resolvedAddresses?: ResolvedAddress[];
}

export type DnsLookupFn = (
  hostname: string,
  options: { all: true }
) => Promise<Array<{ address: string; family: number }>>;

export interface ValidateSafeUrlOptions {
  allowedDomains?: string[];
  allowNonStandardPorts?: boolean;
  lookupFn?: DnsLookupFn;
}

export interface SafeFetchOptions extends RequestInit {
  maxRedirects?: number;
  timeoutMs?: number;
  maxBytes?: number;
  allowedDomains?: string[];
  lookupFn?: DnsLookupFn;
}

/**
 * Checks if an IPv4 address is in a private, loopback, link-local, or reserved range.
 */
export function isPrivateIPv4(ip: string): boolean {
  const trimmed = ip.trim();
  // Block single-integer / hex / octal alternative IP representations (e.g. 2130706433, 0x7f000001)
  if (/^(0x[0-9a-f]+|0[0-7]+|\d+)$/i.test(trimmed)) {
    return true;
  }
  const ipv4Regex =
    /^(\d{1,3}|0x[0-9a-f]+|0\d+)\.(\d{1,3}|0x[0-9a-f]+|0\d+)\.(\d{1,3}|0x[0-9a-f]+|0\d+)\.(\d{1,3}|0x[0-9a-f]+|0\d+)$/i;
  const match = trimmed.match(ipv4Regex);
  if (!match) return false;

  const parseOctet = (s: string) =>
    s.startsWith('0x') || s.startsWith('0X')
      ? parseInt(s, 16)
      : s.length > 1 && s.startsWith('0')
        ? parseInt(s, 8)
        : parseInt(s, 10);

  const a = parseOctet(match[1]);
  const b = parseOctet(match[2]);
  const c = parseOctet(match[3]);
  const d = parseOctet(match[4]);

  if ([a, b, c, d].some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;

  if (a === 127) return true; // Loopback 127.0.0.0/8
  if (a === 10) return true; // RFC 1918 10.0.0.0/8
  if (a === 172 && b >= 16 && b <= 31) return true; // RFC 1918 172.16.0.0/12
  if (a === 192 && b === 168) return true; // RFC 1918 192.168.0.0/16
  if (a === 169 && b === 254) return true; // Link-local & AWS/GCP/Azure metadata
  if (a === 0) return true; // Current network / 0.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT + Alibaba cloud metadata (100.100.100.200)
  if (a >= 224) return true; // Multicast & Reserved 240.0.0.0/4

  return false;
}

function expandIPv6(ip: string): number[] | null {
  let addr = ip.toLowerCase().trim().replace(/^\[|\]$/g, '').split('%')[0];
  if (!addr.includes(':')) return null;

  // Handle trailing dotted IPv4 embedded in IPv6 (e.g. ::ffff:127.0.0.1 or ::127.0.0.1 or 0:0:0:0:0:ffff:10.0.0.1)
  const lastColon = addr.lastIndexOf(':');
  const tail = addr.slice(lastColon + 1);
  if (tail.includes('.')) {
    const octets = tail.split('.').map(Number);
    if (octets.length !== 4 || octets.some((o) => Number.isNaN(o) || o < 0 || o > 255)) return null;
    const h1 = ((octets[0] << 8) | octets[1]).toString(16);
    const h2 = ((octets[2] << 8) | octets[3]).toString(16);
    addr = `${addr.slice(0, lastColon + 1)}${h1}:${h2}`;
  }

  const halves = addr.split('::');
  if (halves.length > 2) return null;

  const parsePart = (part: string): number[] | null => {
    if (!part) return [];
    const segs = part.split(':');
    const out: number[] = [];
    for (const s of segs) {
      if (!/^[0-9a-f]{1,4}$/.test(s)) return null;
      out.push(parseInt(s, 16));
    }
    return out;
  };

  if (halves.length === 1) {
    const words = parsePart(halves[0]);
    return words && words.length === 8 ? words : null;
  }

  const left = parsePart(halves[0]);
  const right = parsePart(halves[1]);
  if (!left || !right || left.length + right.length > 7) return null;
  const zeros = new Array(8 - left.length - right.length).fill(0);
  return [...left, ...zeros, ...right];
}

/**
 * Checks if an IPv6 address (canonicalized across :: and embedded IPv4 forms)
 * is loopback, unspecified, link-local, unique local, NAT64, multicast, or mapped/compatible IPv4.
 */
export function isPrivateIPv6(ip: string): boolean {
  const words = expandIPv6(ip);
  if (!words) return ip.includes(':'); // Fail closed on unparseable IPv6 strings

  const allZeroExceptLast = words.slice(0, 7).every((w) => w === 0);
  if (allZeroExceptLast && (words[7] === 0 || words[7] === 1)) return true; // :: and ::1

  // IPv4-mapped (::ffff:0:0/96) & deprecated IPv4-compatible (::/96)
  const isMappedV4 = words.slice(0, 5).every((w) => w === 0) && words[5] === 0xffff;
  const isCompatV4 = words.slice(0, 6).every((w) => w === 0) && !(words[6] === 0 && words[7] <= 1);
  if (isMappedV4 || isCompatV4) {
    const dotted = `${(words[6] >> 8) & 0xff}.${words[6] & 0xff}.${(words[7] >> 8) & 0xff}.${words[7] & 0xff}`;
    return isPrivateIPv4(dotted);
  }

  // NAT64 well-known prefix 64:ff9b::/96 and local-use 64:ff9b:1::/48 -> check embedded IPv4
  if (words[0] === 0x0064 && words[1] === 0xff9b && ((words[2] === 0 && words[3] === 0 && words[4] === 0 && words[5] === 0) || words[2] === 1)) {
    const dotted = `${(words[6] >> 8) & 0xff}.${words[6] & 0xff}.${(words[7] >> 8) & 0xff}.${words[7] & 0xff}`;
    if (isPrivateIPv4(dotted)) return true;
  }

  if ((words[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((words[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((words[0] & 0xffc0) === 0xfec0) return true; // fec0::/10 deprecated site-local
  if ((words[0] & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  if (words[0] === 0x0100 && words[1] === 0 && words[2] === 0 && words[3] === 0) return true; // 100::/64 discard-only
  if (words[0] === 0x2001 && words[1] === 0x0db8) return true; // 2001:db8::/32 documentation

  return false;
}

function matchesAllowedDomain(hostname: string, allowedDomains?: string[]): boolean {
  if (!allowedDomains || allowedDomains.length === 0) return true;
  const h = hostname.toLowerCase();
  return allowedDomains.some((d) => {
    const target = d.toLowerCase().replace(/^\*\./, '');
    return h === target || h.endsWith(`.${target}`);
  });
}

/**
 * Fail-closed SSRF Guard:
 * 1. Validates HTTP/HTTPS syntax and rejects embedded URL credentials or non-HTTP(S) ports
 * 2. Enforces optional provider domain allowlists
 * 3. Blocks internal hostnames, private IPv4/IPv6/mapped/metadata/alternative IP notations
 * 4. Resolves DNS strictly and FAILS CLOSED if lookup errors or returns any private IP
 */
export async function validateSafeUrl(
  rawUrl: string,
  options: ValidateSafeUrlOptions = {}
): Promise<UrlValidationResult> {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return { isValid: false, reason: 'Empty or non-string URL provided.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { isValid: false, reason: 'Invalid URL syntax.' };
  }

  // 1. Protocol check
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return {
      isValid: false,
      reason: `Unsupported protocol "${parsed.protocol}". Only HTTP and HTTPS are permitted.`,
    };
  }

  // 2. Reject embedded credentials (https://user:pass@host)
  if (parsed.username || parsed.password) {
    return {
      isValid: false,
      isPrivateOrInternal: true,
      reason: 'Embedded URL credentials are forbidden for security reasons.',
    };
  }

  // 3. Port allowlist
  if (!options.allowNonStandardPorts && parsed.port && !['80', '443'].includes(parsed.port)) {
    return {
      isValid: false,
      isPrivateOrInternal: true,
      reason: `Unauthorized port "${parsed.port}". Only standard ports 80 and 443 are permitted.`,
    };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname) {
    return { isValid: false, reason: 'Missing URL hostname.' };
  }

  // 4. Optional strict provider domain allowlist
  if (!matchesAllowedDomain(hostname, options.allowedDomains)) {
    return {
      isValid: false,
      isPrivateOrInternal: true,
      reason: `Hostname "${hostname}" is not in the approved provider domain allowlist.`,
    };
  }

  // 5. Reject obvious localhost / internal / metadata hostnames
  const forbiddenHostnames = [
    'localhost',
    'localhost.localdomain',
    'ip6-localhost',
    'ip6-loopback',
    'instance-data',
    'metadata.google.internal',
    'metadata',
    '169.254.169.254',
    '100.100.100.200',
  ];

  if (
    forbiddenHostnames.includes(hostname) ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.arpa')
  ) {
    return {
      isValid: false,
      isPrivateOrInternal: true,
      reason: `Access to internal host "${hostname}" is blocked for security (SSRF prevention).`,
    };
  }

  // Direct IP literal check (blocks decimal/hex/octal/IPv4/IPv6 literals)
  if (isPrivateIPv4(hostname) || isPrivateIPv6(hostname)) {
    return {
      isValid: false,
      isPrivateOrInternal: true,
      reason: `Access to private IP address "${hostname}" is blocked (SSRF prevention).`,
    };
  }

  // 6. Fail-closed DNS lookup check (no offline TLD bypass)
  const lookupFn = options.lookupFn || ((h, opts) => dns.promises.lookup(h, opts));
  try {
    const records = await lookupFn(hostname, { all: true });
    if (!records || records.length === 0) {
      return {
        isValid: false,
        reason: `DNS lookup returned no addresses for "${hostname}" (fail-closed SSRF guard).`,
      };
    }

    const validatedAddresses: ResolvedAddress[] = [];
    for (const record of records) {
      const fam = record.family === 6 ? 6 : 4;
      if ((fam === 4 && isPrivateIPv4(record.address)) || (fam === 6 && isPrivateIPv6(record.address))) {
        logger.warn(`SSRF Block: Domain ${hostname} resolves to private/internal IP ${record.address}`);
        return {
          isValid: false,
          isPrivateOrInternal: true,
          reason: `Domain ${hostname} resolves to private/internal network IP (${record.address}). Access denied.`,
        };
      }
      if (fam === 6 && isPrivateIPv4(record.address)) {
        return {
          isValid: false,
          isPrivateOrInternal: true,
          reason: `Domain ${hostname} resolves to private mapped IP (${record.address}). Access denied.`,
        };
      }
      validatedAddresses.push({ address: record.address, family: fam });
    }

    return {
      isValid: true,
      sanitizedUrl: parsed.toString(),
      resolvedAddresses: validatedAddresses,
    };
  } catch (dnsErr: any) {
    return {
      isValid: false,
      reason: `Cannot resolve domain "${hostname}": ${dnsErr?.message || 'DNS lookup failed (fail-closed).'}`,
    };
  }
}

/**
 * Executes a single HTTP/HTTPS request pinned directly to the pre-validated IP address
 * so DNS rebinding between validateSafeUrl() and TCP socket connect is impossible.
 */
async function performPinnedHttpRequest(
  targetUrl: string,
  pinnedAddress: ResolvedAddress,
  init: RequestInit,
  timeoutMs: number,
  maxBytes: number
): Promise<Response> {
  const urlObj = new URL(targetUrl);
  const isHttps = urlObj.protocol === 'https:';
  const transport = isHttps ? https : http;

  const headersObj: Record<string, string> = {};
  if (init.headers) {
    const h = new Headers(init.headers);
    h.forEach((value, key) => {
      if (key.toLowerCase() === 'host') return; // Never let caller override Host header on pinned socket
      headersObj[key] = value;
    });
  }
  headersObj.Host = urlObj.host;

  return await new Promise<Response>((resolve, reject) => {
    let settled = false;
    let totalTimer: ReturnType<typeof setTimeout> | null = null;
    const finishErr = (err: Error) => {
      if (settled) return;
      settled = true;
      if (totalTimer) clearTimeout(totalTimer);
      reject(err);
    };

    const req = transport.request(
      {
        protocol: urlObj.protocol,
        hostname: urlObj.hostname,
        port: urlObj.port ? Number(urlObj.port) : isHttps ? 443 : 80,
        path: `${urlObj.pathname}${urlObj.search}`,
        method: (init.method || 'GET').toUpperCase(),
        headers: headersObj,
        agent: false, // Close pinned TCP/TLS sockets promptly instead of holding global keep-alive handles
        servername: isHttps ? urlObj.hostname : undefined,
        lookup: (_hostname, opts: any, cb: any) => {
          if (opts && opts.all) {
            return cb(null, [{ address: pinnedAddress.address, family: pinnedAddress.family }]);
          }
          return cb(null, pinnedAddress.address, pinnedAddress.family);
        },
        timeout: timeoutMs,
      } as any,
      (res) => {
        const chunks: Buffer[] = [];
        let totalBytes = 0;

        res.on('data', (chunk: Buffer) => {
          totalBytes += chunk.length;
          if (totalBytes > maxBytes) {
            req.destroy();
            return finishErr(new Error(`Response exceeded maximum allowed size (${maxBytes} bytes).`));
          }
          chunks.push(chunk);
        });

        res.on('end', () => {
          if (settled) return;
          settled = true;
          if (totalTimer) clearTimeout(totalTimer);
          const bodyBuf = Buffer.concat(chunks);
          const responseHeaders = new Headers();
          for (const [k, v] of Object.entries(res.headers)) {
            if (Array.isArray(v)) {
              for (const item of v) responseHeaders.append(k, item);
            } else if (typeof v === 'string') {
              responseHeaders.set(k, v);
            }
          }

          const statusCode = res.statusCode || 200;
          // 204/304/1xx responses cannot take a body in the Fetch Response constructor
          const nullBodyStatus = [101, 204, 205, 304].includes(statusCode);
          const fetchRes = new Response(nullBodyStatus ? null : bodyBuf, {
            status: statusCode,
            statusText: res.statusMessage || '',
            headers: responseHeaders,
          });
          Object.defineProperty(fetchRes, 'url', { value: targetUrl, configurable: true });
          resolve(fetchRes);
        });

        res.on('error', (err) => finishErr(err));
      }
    );

    const abortSignal = init.signal;
    if (abortSignal) {
      if (abortSignal.aborted) {
        req.destroy();
        const abortErr = new Error('The operation was aborted.');
        abortErr.name = 'AbortError';
        return finishErr(abortErr);
      }
      const onAbort = () => {
        req.destroy();
        const abortErr = new Error('The operation was aborted.');
        abortErr.name = 'AbortError';
        finishErr(abortErr);
      };
      abortSignal.addEventListener('abort', onAbort, { once: true });
      req.on('close', () => abortSignal.removeEventListener('abort', onAbort));
    }

    req.on('timeout', () => {
      req.destroy();
      const err = new Error(`Request idle timed out after ${timeoutMs}ms.`);
      err.name = 'AbortError';
      finishErr(err);
    });
    totalTimer = setTimeout(() => {
      req.destroy();
      const err = new Error(`Total request timed out after ${timeoutMs}ms.`);
      err.name = 'AbortError';
      finishErr(err);
    }, timeoutMs);
    req.on('error', (err) => finishErr(err));

    if (init.body !== undefined && init.body !== null) {
      if (typeof init.body === 'string' || Buffer.isBuffer(init.body) || init.body instanceof Uint8Array) {
        req.write(init.body);
      }
    }
    req.end();
  });
}

/**
 * Performs HTTP fetch with manual redirect handling, fail-closed SSRF checks on every hop,
 * pinned IP socket connection (DNS-rebinding proof), bounded response size, and timeout.
 */
export async function safeFetchWithRedirectGuard(
  rawUrl: string,
  init: SafeFetchOptions = {},
  maxRedirectsArg?: number
): Promise<Response> {
  const maxRedirects = maxRedirectsArg ?? init.maxRedirects ?? 3;
  const timeoutMs = init.timeoutMs ?? 12_000;
  const maxBytes = init.maxBytes ?? 2 * 1024 * 1024; // 2 MB cap per fetch

  let currentUrl = rawUrl;
  let currentInit: SafeFetchOptions = { ...init };
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const check = await validateSafeUrl(currentUrl, {
      allowedDomains: currentInit.allowedDomains,
      lookupFn: currentInit.lookupFn,
    });
    if (!check.isValid || !check.sanitizedUrl || !check.resolvedAddresses?.length) {
      throw new Error(check.reason || 'SSRF validation rejected URL.');
    }

    const pinned = check.resolvedAddresses[0];
    const res = await performPinnedHttpRequest(check.sanitizedUrl, pinned, currentInit, timeoutMs, maxBytes);

    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get('location');
      if (!loc) return res;
      if (hop === maxRedirects) {
        throw new Error(`Exceeded maximum redirect hops (${maxRedirects}).`);
      }
      const nextUrl = new URL(loc, check.sanitizedUrl);
      const prevOrigin = new URL(check.sanitizedUrl).origin;
      const nextHeaders = new Headers(currentInit.headers);
      if (nextUrl.origin !== prevOrigin) {
        nextHeaders.delete('authorization');
        nextHeaders.delete('cookie');
        nextHeaders.delete('proxy-authorization');
        nextHeaders.delete('x-api-key');
        nextHeaders.delete('host');
        nextHeaders.delete('content-length');
      }
      let nextMethod = (currentInit.method || 'GET').toUpperCase();
      let nextBody = currentInit.body;
      if ([301, 302, 303].includes(res.status) && nextMethod !== 'GET' && nextMethod !== 'HEAD') {
        nextMethod = 'GET';
        nextBody = undefined;
        nextHeaders.delete('content-type');
        nextHeaders.delete('content-length');
      }
      currentInit = {
        ...currentInit,
        headers: nextHeaders,
        method: nextMethod,
        body: nextBody,
      };
      currentUrl = nextUrl.toString();
      continue;
    }

    return res;
  }

  throw new Error('Redirect limit exceeded during safe fetch.');
}
