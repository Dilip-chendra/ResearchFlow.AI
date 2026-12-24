import crypto from 'crypto';
import * as cheerio from 'cheerio';
import { ResearchSource, SourceFailureReason } from '../types';
import { logger } from '../utils/logger';
import { generateContentWithRetryAndFallback } from '../ai/gemini';
import { safeFetchWithRedirectGuard, validateSafeUrl } from '../crawler/ssrfGuard';
import { evaluateExecutionPolicy, isGoogleSearchGroundingAllowed } from '../policy/zeroPaidPolicy';

export interface ExtractedSourceData {
  title: string;
  canonicalUrl?: string;
  rawTextSnippet: string;
  wordCount: number;
  httpStatus: number;
  success: boolean;
  failureReason?: SourceFailureReason;
  errorMessage?: string;
  groundedSearch?: boolean;
  contentHash?: string;
  cached?: boolean;
}

export interface IResearchTool {
  fetchUrl(url: string, businessContext?: string, workspaceId?: string): Promise<ExtractedSourceData>;
}

const FETCH_CACHE_TTL_MS = 10 * 60 * 1000;

function isUnsafePrivateHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.endsWith('.localhost')
  ) {
    return true;
  }
  if (/^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) {
    return true;
  }
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  const m100 = h.match(/^100\.(\d+)\./);
  if (m100) {
    const second = Number(m100[1]);
    if (second >= 64 && second <= 127) return true;
  }
  if (/^(fc00:|fd00:|fe80:)/i.test(h)) {
    return true;
  }
  return false;
}

export class HttpResearchTool implements IResearchTool {
  private timeoutMs: number;
  private maxContentLength: number;
  private cache = new Map<string, { data: ExtractedSourceData; expiresAt: number }>();

  constructor(timeoutMs = 12000, maxContentLength = 15000) {
    this.timeoutMs = timeoutMs;
    this.maxContentLength = maxContentLength;
  }

  async fetchUrl(url: string, businessContext?: string, workspaceId?: string): Promise<ExtractedSourceData> {
    logger.info(`Fetching research source URL: ${url}`);

    // URL validation
    let validUrl: URL;
    try {
      validUrl = new URL(url);
      if (!['http:', 'https:'].includes(validUrl.protocol)) {
        return {
          title: 'Invalid Protocol',
          rawTextSnippet: '',
          wordCount: 0,
          httpStatus: 400,
          success: false,
          failureReason: 'INVALID_URL',
          errorMessage: 'Only HTTP and HTTPS URLs are allowed.',
        };
      }
      if (isUnsafePrivateHost(validUrl.hostname)) {
        return {
          title: 'Blocked Private Network URL',
          rawTextSnippet: '',
          wordCount: 0,
          httpStatus: 403,
          success: false,
          failureReason: 'BLOCKED',
          errorMessage: 'Requests to localhost or private internal network addresses are blocked for SSRF protection.',
        };
      }
    } catch {
      return {
        title: 'Malformed URL',
        rawTextSnippet: '',
        wordCount: 0,
        httpStatus: 400,
        success: false,
        failureReason: 'INVALID_URL',
        errorMessage: 'Invalid URL syntax.',
      };
    }

    const normalizedUrl = validUrl.toString();
    const cacheKey = `${workspaceId || 'shared'}:${normalizedUrl}`;
    if (workspaceId) {
      const hit = this.cache.get(cacheKey);
      if (hit && hit.expiresAt > Date.now()) {
        return { ...hit.data, cached: true };
      }
    }

    // Attempt real HTTP fetch with abort controller
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const ssrfCheck = await validateSafeUrl(validUrl.toString());
      if (!ssrfCheck.isValid) {
        return {
          title: 'Blocked Private Network URL',
          rawTextSnippet: '',
          wordCount: 0,
          httpStatus: 403,
          success: false,
          failureReason: 'BLOCKED',
          errorMessage: ssrfCheck.reason || 'URL blocked by SSRF security policy.',
        };
      }

      const response = await safeFetchWithRedirectGuard(validUrl.toString(), {
        signal: controller.signal,
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          Accept:
            'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          'Cache-Control': 'no-cache',
        },
      });

      clearTimeout(timer);

      // Retry once on transient 429 rate limit
      let activeResponse = response;
      if (activeResponse.status === 429) {
        await new Promise(resolve => setTimeout(resolve, 600));
        activeResponse = await safeFetchWithRedirectGuard(validUrl.toString(), {
          headers: {
            'User-Agent': 'ResearchFlowAI/1.0 (+https://researchflow.ai)',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          },
        }).catch(() => activeResponse);
      }

      if (activeResponse.ok) {
        const html = await activeResponse.text();
        const parsed = this.parseHtml(html, validUrl.toString(), activeResponse.status);
        if (parsed.success && parsed.wordCount > 40) {
          if (workspaceId) {
            this.cache.set(cacheKey, { data: parsed, expiresAt: Date.now() + FETCH_CACHE_TTL_MS });
          }
          return parsed;
        }
      }

      // Wikipedia official REST summary API fallback if direct page fetch was throttled
      if (validUrl.hostname.endsWith('wikipedia.org') && validUrl.pathname.startsWith('/wiki/')) {
        try {
          const slug = validUrl.pathname.replace(/^\/wiki\//, '');
          const wikiApiRes = await safeFetchWithRedirectGuard(
            `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(decodeURIComponent(slug))}`,
            {
              allowedDomains: ['en.wikipedia.org'],
              headers: { 'User-Agent': 'ResearchFlowAI/1.0 (+https://researchflow.ai)', Accept: 'application/json' },
            }
          );
          if (wikiApiRes.ok) {
            const wikiJson: any = await wikiApiRes.json();
            const extractText = [wikiJson.description, wikiJson.extract].filter(Boolean).join('\n\n');
            if (extractText.length > 50) {
              return {
                title: wikiJson.title || slug,
                canonicalUrl: wikiJson.content_urls?.desktop?.page || validUrl.toString(),
                rawTextSnippet: extractText.slice(0, this.maxContentLength),
                wordCount: extractText.split(/\s+/).length,
                httpStatus: 200,
                success: true,
              };
            }
          }
        } catch {}
      }

      // If direct scrape was blocked (403, 401, JS-SPA empty content), only try live Search Grounding when explicitly allowed outside zero-paid mode
      const searchFallback = await this.fetchViaGoogleSearch(validUrl.toString(), businessContext, workspaceId);
      if (searchFallback.success) {
        return searchFallback;
      }

      if (activeResponse.status === 401 || activeResponse.status === 403) {
        return {
          title: `Access Protected (${validUrl.hostname})`,
          rawTextSnippet: '',
          wordCount: 0,
          httpStatus: activeResponse.status,
          success: false,
          failureReason: activeResponse.status === 401 ? 'AUTH_REQUIRED' : 'BLOCKED',
          errorMessage: `Source returned HTTP ${activeResponse.status}: Access restricted by anti-bot firewall.`,
        };
      }

      return {
        title: `${validUrl.hostname} (HTTP ${activeResponse.status})`,
        rawTextSnippet: '',
        wordCount: 0,
        httpStatus: activeResponse.status,
        success: false,
        failureReason: 'UNREACHABLE',
        errorMessage: `Source returned HTTP status ${activeResponse.status}.`,
      };
    } catch (err: any) {
      clearTimeout(timer);

      // Attempt Search Grounding fallback only if authorized outside zero-paid policy
      const searchFallback = await this.fetchViaGoogleSearch(validUrl.toString(), businessContext, workspaceId);
      if (searchFallback.success) {
        return searchFallback;
      }

      if (err.name === 'AbortError') {
        return {
          title: `${validUrl.hostname} (Timeout)`,
          rawTextSnippet: '',
          wordCount: 0,
          httpStatus: 504,
          success: false,
          failureReason: 'TIMEOUT',
          errorMessage: `Connection timed out after ${this.timeoutMs / 1000}s.`,
        };
      }

      logger.warn(`Fetch error for ${url}: ${err.message}`);
      return {
        title: `${validUrl.hostname} (Offline)`,
        rawTextSnippet: '',
        wordCount: 0,
        httpStatus: 502,
        success: false,
        failureReason: 'UNREACHABLE',
        errorMessage: `Failed to connect to ${validUrl.hostname}: ${err.message}`,
      };
    }
  }

  /**
   * Live Google Search Grounding — disabled by default under Zero-Paid policy to prevent paid billing spikes.
   */
  private async fetchViaGoogleSearch(
    url: string,
    businessContext?: string,
    workspaceId?: string
  ): Promise<ExtractedSourceData> {
    const allowed = isGoogleSearchGroundingAllowed();
    const policy = evaluateExecutionPolicy({
      providerId: 'google_search_grounding',
      classification: allowed ? 'VERIFIED_FREE_AUTHENTICATED' : 'PAID',
      workspaceId,
    });
    if (!policy.allowed) {
      return {
        title: '',
        rawTextSnippet: '',
        wordCount: 0,
        httpStatus: 0,
        success: false,
        errorMessage: policy.reason,
      };
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return {
        title: '',
        rawTextSnippet: '',
        wordCount: 0,
        httpStatus: 0,
        success: false,
      };
    }

    try {
      const prompt = `Perform a live web search on the target website/domain "${url}" in the context of: ${businessContext || 'competitive intelligence, product offerings, features, pricing, and positioning'}.
Retrieve exact factual descriptions, pricing tiers, core claims, features, target audience signals, and company background from the live web.`;

      const result = await generateContentWithRetryAndFallback({
        contents: prompt,
        config: {
          tools: [{ googleSearch: {} }],
        },
      });

      if (result && result.response) {
        const text = result.response.text || '';
        const domain = new URL(url).hostname;
        const grounding = result.response.candidates?.[0]?.groundingMetadata;
        const chunks = grounding?.groundingChunks || [];
        const primarySource = chunks.find((c: any) => c.web?.title) as any;
        const title = primarySource?.web?.title || `${domain} Intelligence (Live Search Grounded)`;

        if (text.length > 50) {
          return {
            title,
            canonicalUrl: primarySource?.web?.uri || url,
            rawTextSnippet: text.slice(0, this.maxContentLength),
            wordCount: text.split(/\s+/).length,
            httpStatus: 200,
            success: true,
            groundedSearch: true,
          };
        }
      }
    } catch (e: any) {
      logger.info(`Google Search grounding fallback failed for ${url}: ${e.message}`);
    }

    return {
      title: '',
      rawTextSnippet: '',
      wordCount: 0,
      httpStatus: 0,
      success: false,
    };
  }

  private parseHtml(html: string, url: string, status: number): ExtractedSourceData {
    const $ = cheerio.load(html);
    let title = ($('title').first().text() || '').trim();
    if (!title) {
      title = ($('meta[property="og:title"]').attr('content') || '').trim() || new URL(url).hostname;
    }

    const metaDesc = (
      $('meta[name="description"]').attr('content') ||
      $('meta[property="og:description"]').attr('content') ||
      ''
    ).trim();

    const canonicalRaw = ($('link[rel="canonical"]').attr('href') || '').trim();
    const canonicalUrl = canonicalRaw || undefined;

    // Extract deterministic JSON-LD schema signals before stripping scripts
    const structuredSignals: string[] = [];
    $('script[type="application/ld+json"]').each((_idx, el) => {
      try {
        const rawJson = $(el).contents().text().trim();
        if (!rawJson) return;
        const parsed = JSON.parse(rawJson);
        const nodes = Array.isArray(parsed) ? parsed : [parsed];
        for (const node of nodes.slice(0, 4)) {
          if (!node || typeof node !== 'object') continue;
          const schemaType = node['@type'];
          const schemaName = node.name || node.headline;
          const schemaDesc = typeof node.description === 'string' ? node.description.slice(0, 260) : '';
          const offers = node.offers;
          const priceNote =
            offers && !Array.isArray(offers) && offers.price !== undefined
              ? ` | Offer: ${offers.priceCurrency || ''} ${offers.price}`.trim()
              : '';
          if (schemaType || schemaName) {
            structuredSignals.push(
              `[JSON-LD ${String(schemaType || 'Entity')}] ${schemaName || ''}${priceNote}${schemaDesc ? ` — ${schemaDesc}` : ''}`.trim()
            );
          }
        }
      } catch {
        // Ignore malformed JSON-LD blocks safely
      }
    });

    // Extract key heading outline before cleaning chrome
    const headings: string[] = [];
    $('h1, h2, h3').each((_idx, el) => {
      if (headings.length >= 12) return;
      const text = $(el).text().replace(/\s+/g, ' ').trim();
      if (text.length >= 3 && text.length <= 160 && !headings.includes(text)) {
        headings.push(text);
      }
    });

    // Deterministically strip scripts, styles, navigation chrome, cookie banners, and footers
    $('script, style, noscript, nav, footer, header, aside, svg, iframe, template').remove();
    $('[id*="cookie" i], [class*="cookie" i], [aria-label*="cookie" i], [role="banner"], [role="navigation"]').remove();

    const bodyText = ($('main, article, [role="main"]').first().text() || $('body').text() || $.root().text() || '')
      .replace(/\s+/g, ' ')
      .trim();

    const sections: string[] = [];
    if (metaDesc && !bodyText.includes(metaDesc)) {
      sections.push(metaDesc);
    }
    if (structuredSignals.length > 0) {
      sections.push(`Structured Signals: ${structuredSignals.join(' ; ')}`);
    }
    if (headings.length > 0) {
      sections.push(`Key Sections: ${headings.join(' | ')}`);
    }
    if (bodyText) {
      sections.push(bodyText);
    }

    const cleaned = sections.join('\n\n').trim();

    if (!cleaned || cleaned.length < 50) {
      return {
        title,
        canonicalUrl,
        rawTextSnippet: '',
        wordCount: 0,
        httpStatus: status,
        success: false,
        failureReason: 'EMPTY_CONTENT',
        errorMessage: 'Source loaded but contains no visible readable content (possible JS SPA without SSR).',
      };
    }

    const rawTextSnippet = cleaned.slice(0, this.maxContentLength);
    const wordCount = cleaned.split(/\s+/).length;
    const contentHash = crypto.createHash('sha256').update(cleaned).digest('hex').slice(0, 16);

    return {
      title,
      canonicalUrl,
      rawTextSnippet,
      wordCount,
      httpStatus: status,
      success: true,
      contentHash,
    };
  }
}

export const researchTool: IResearchTool = new HttpResearchTool();

