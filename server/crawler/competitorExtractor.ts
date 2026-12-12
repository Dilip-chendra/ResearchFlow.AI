import crypto from 'crypto';
import * as cheerio from 'cheerio';

export interface ExtractedPricingTier {
  tierName: string;
  priceText: string;
  numericAmount?: number;
  currency?: string;
  billingCycle: 'MONTHLY' | 'ANNUAL' | 'ONE_TIME' | 'CUSTOM' | 'FREE';
  contactSales: boolean;
  highlights: string[];
  sourceUrl: string;
  verbatimSnippet: string;
}

export interface CompetitorPageExtraction {
  url: string;
  title: string;
  metaDescription: string;
  contentHash: string;
  productsOffered: string[];
  pricingTiers: ExtractedPricingTier[];
  features: string[];
  targetSegments: string[];
  positioningHeadlines: string[];
  strengths: Array<{ claim: string; sourceUrl: string; snippet: string }>;
  weaknessesOrGaps: Array<{ claim: string; sourceUrl: string; snippet: string }>;
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  $: 'USD',
  '€': 'EUR',
  '£': 'GBP',
  '₹': 'INR',
};

const SEGMENT_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'Enterprise', regex: /\b(enterprise|fortune\s*500|large teams|global organizations|sso|saml|soc\s*2)\b/i },
  { label: 'Mid-Market', regex: /\b(mid-market|growing teams|scaling teams|scale-?ups)\b/i },
  { label: 'Startups & SMB', regex: /\b(startups?|small business|smb|founders|indie)\b/i },
  { label: 'Developers & Engineering', regex: /\b(developers?|engineers?|api-first|sdk|devops|cli)\b/i },
  { label: 'Marketing & Growth Teams', regex: /\b(marketing teams|growth teams|agencies|demand gen|seo)\b/i },
];

const TIER_NAME_REGEX =
  /\b(free|hobby|starter|basic|essentials?|standard|plus|pro|growth|team|business|scale|enterprise|custom|ultimate)\b/i;

function parsePriceAmount(text: string): {
  priceText: string;
  numericAmount?: number;
  currency?: string;
  billingCycle: ExtractedPricingTier['billingCycle'];
  contactSales: boolean;
} {
  if (/\b(contact\s*(us|sales)|custom\s*pricing|talk\s*to\s*sales|request\s*(a\s*)?quote)\b/i.test(text)) {
    return {
      priceText: 'Custom / Contact Sales',
      billingCycle: 'CUSTOM',
      contactSales: true,
    };
  }
  if (/\b(\$0|€0|£0|free\s*forever|free\s*tier|\b0\/mo)\b/i.test(text)) {
    return {
      priceText: '$0 (Free)',
      numericAmount: 0,
      currency: 'USD',
      billingCycle: 'FREE',
      contactSales: false,
    };
  }

  const m = text.match(/([$€£₹])\s*([\d,]+(?:\.\d{1,2})?)(?:\s*\/\s*(mo|month|yr|year|seat|user))?/i);
  if (m) {
    const sym = m[1];
    const num = Number(m[2].replace(/,/g, ''));
    const unit = (m[3] || '').toLowerCase();
    const cycle: ExtractedPricingTier['billingCycle'] =
      unit.startsWith('yr') || unit.startsWith('year')
        ? 'ANNUAL'
        : unit.startsWith('mo') || unit.includes('seat') || unit.includes('user')
          ? 'MONTHLY'
          : /\b(annual|yearly|billed\s*annually)\b/i.test(text)
            ? 'ANNUAL'
            : 'MONTHLY';
    return {
      priceText: m[0].trim(),
      numericAmount: Number.isFinite(num) ? num : undefined,
      currency: CURRENCY_SYMBOLS[sym] || 'USD',
      billingCycle: cycle,
      contactSales: false,
    };
  }

  const codeMatch = text.match(/\b(USD|EUR|GBP|INR)\s*([\d,]+(?:\.\d{1,2})?)/i);
  if (codeMatch) {
    const num = Number(codeMatch[2].replace(/,/g, ''));
    return {
      priceText: codeMatch[0].trim(),
      numericAmount: Number.isFinite(num) ? num : undefined,
      currency: codeMatch[1].toUpperCase(),
      billingCycle: /\bannual|yearly\b/i.test(text) ? 'ANNUAL' : 'MONTHLY',
      contactSales: false,
    };
  }

  return {
    priceText: 'Undisclosed',
    billingCycle: 'CUSTOM',
    contactSales: false,
  };
}

function cleanWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function extractCompetitorSignalsFromHtml(html: string, sourceUrl: string): CompetitorPageExtraction {
  const spacedHtml = html.replace(/<\/(h[1-6]|p|div|li|td|th|span|section|article|dt|dd)>/gi, '</$1> ');
  const $ = cheerio.load(spacedHtml);
  $('script:not([type="application/ld+json"]), style, noscript, svg').remove();

  const title = cleanWhitespace($('title').first().text() || $('h1').first().text() || sourceUrl);
  const metaDescription = cleanWhitespace($('meta[name="description"]').attr('content') || '');
  const fullCleanText = cleanWhitespace($('body').text() || '');
  const contentHash = crypto.createHash('sha256').update(fullCleanText).digest('hex');

  const positioningHeadlines: string[] = [];
  $('h1, h2').each((_, el) => {
    const t = cleanWhitespace($(el).text());
    if (t.length >= 10 && t.length <= 180 && !positioningHeadlines.includes(t)) {
      positioningHeadlines.push(t);
    }
  });

  // 1. JSON-LD Product / SoftwareApplication offers
  const productsOffered: string[] = [];
  const pricingTiers: ExtractedPricingTier[] = [];
  const seenTierKeys = new Set<string>();

  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const raw = $(el).html();
      if (!raw) return;
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of list) {
        if (item?.name && /Product|SoftwareApplication|Service/i.test(String(item['@type'] || ''))) {
          const pName = cleanWhitespace(String(item.name));
          if (pName && !productsOffered.includes(pName)) productsOffered.push(pName);
        }
        const offers = item?.offers ? (Array.isArray(item.offers) ? item.offers : [item.offers]) : [];
        for (const off of offers) {
          if (off?.price !== undefined) {
            const cur = String(off.priceCurrency || 'USD').toUpperCase();
            const tierName = cleanWhitespace(String(off.name || item.name || 'Standard Plan'));
            const key = `${tierName.toLowerCase()}::${off.price}`;
            if (!seenTierKeys.has(key)) {
              seenTierKeys.add(key);
              pricingTiers.push({
                tierName,
                priceText: `${cur} ${off.price}`,
                numericAmount: Number(off.price),
                currency: cur,
                billingCycle: Number(off.price) === 0 ? 'FREE' : 'MONTHLY',
                contactSales: false,
                highlights: off.description ? [cleanWhitespace(String(off.description)).slice(0, 140)] : [],
                sourceUrl,
                verbatimSnippet: cleanWhitespace(JSON.stringify(off)).slice(0, 220),
              });
            }
          }
        }
      }
    } catch {
      // Ignore malformed JSON-LD silently
    }
  });

  // 2. Semantic DOM card / table / section extraction for Pricing Tiers
  $('section, article, div, tr').each((_, el) => {
    const blockText = cleanWhitespace($(el).text());
    if (blockText.length < 18 || blockText.length > 750) return;
    const childBlocks = $(el).children('section, article, div').length;
    if (childBlocks > 4) return;

    const hasPriceSignal = /([$€£₹]\s*\d|contact\s*sales|custom\s*pricing|free\s*tier|\bfree\b)/i.test(blockText);
    if (!hasPriceSignal) return;

    const heading = cleanWhitespace($(el).find('h2, h3, h4, strong, th').first().text());
    const tierMatch = (heading || blockText.slice(0, 80)).match(TIER_NAME_REGEX);
    if (!tierMatch) return;

    const tierName = tierMatch[0].replace(/^\w/, (c) => c.toUpperCase());
    const parsed = parsePriceAmount(blockText);
    if (parsed.priceText === 'Undisclosed') return;

    const key = `${tierName.toLowerCase()}::${parsed.priceText.toLowerCase()}`;
    if (seenTierKeys.has(key)) return;
    seenTierKeys.add(key);

    const highlights: string[] = [];
    $(el)
      .find('li')
      .each((__, li) => {
        const liText = cleanWhitespace($(li).text());
        if (liText.length >= 4 && liText.length <= 120 && highlights.length < 5) {
          highlights.push(liText);
        }
      });

    pricingTiers.push({
      tierName,
      priceText: parsed.priceText,
      numericAmount: parsed.numericAmount,
      currency: parsed.currency,
      billingCycle: parsed.billingCycle,
      contactSales: parsed.contactSales,
      highlights,
      sourceUrl,
      verbatimSnippet: blockText.slice(0, 220),
    });
  });

  // 3. Features & Product capabilities extraction from headings & lists
  const features: string[] = [];
  $('ul li, h3').each((_, el) => {
    const txt = cleanWhitespace($(el).text());
    if (
      txt.length >= 8 &&
      txt.length <= 110 &&
      !/privacy|terms|cookie|copyright|©|login|sign\s*(in|up)/i.test(txt) &&
      !features.includes(txt) &&
      features.length < 18
    ) {
      features.push(txt);
    }
  });

  // 4. Target Segments
  const targetSegments: string[] = [];
  for (const seg of SEGMENT_PATTERNS) {
    if (seg.regex.test(fullCleanText)) {
      targetSegments.push(seg.label);
    }
  }

  // 5. Evidence-backed Strengths & Structural Weaknesses/Gaps
  const strengths: Array<{ claim: string; sourceUrl: string; snippet: string }> = [];
  const weaknessesOrGaps: Array<{ claim: string; sourceUrl: string; snippet: string }> = [];

  if (pricingTiers.some((t) => t.billingCycle === 'FREE')) {
    const freeTier = pricingTiers.find((t) => t.billingCycle === 'FREE')!;
    strengths.push({
      claim: `Offers public self-serve free tier (${freeTier.tierName}) reducing evaluation friction.`,
      sourceUrl,
      snippet: freeTier.verbatimSnippet,
    });
  }
  if (positioningHeadlines.length > 0) {
    strengths.push({
      claim: `Clear primary value proposition: "${positioningHeadlines[0]}"`,
      sourceUrl,
      snippet: positioningHeadlines[0],
    });
  }
  if (/\b(soc\s*2|iso\s*27001|hipaa|gdpr|99\.9\d?%)\b/i.test(fullCleanText)) {
    const m = fullCleanText.match(/.{0,60}\b(soc\s*2|iso\s*27001|hipaa|gdpr|99\.9\d?%)\b.{0,80}/i);
    strengths.push({
      claim: 'Advertises enterprise compliance/reliability guarantees on public pages.',
      sourceUrl,
      snippet: cleanWhitespace(m?.[0] || 'Compliance/SLA mentioned'),
    });
  }

  if (pricingTiers.some((t) => t.contactSales)) {
    const gated = pricingTiers.find((t) => t.contactSales)!;
    weaknessesOrGaps.push({
      claim: `Gates "${gated.tierName}" tier behind opaque sales negotiation ("Contact Sales").`,
      sourceUrl,
      snippet: gated.verbatimSnippet,
    });
  }
  if (/\b(sso|saml|audit\s*log)\b/i.test(fullCleanText) && /\benterprise\b/i.test(fullCleanText)) {
    const m = fullCleanText.match(/.{0,60}\b(sso|saml|audit\s*log)\b.{0,80}/i);
    weaknessesOrGaps.push({
      claim: 'Security controls (SSO/SAML/Audit logs) appear tied to higher-tier/Enterprise packaging.',
      sourceUrl,
      snippet: cleanWhitespace(m?.[0] || 'SSO/Audit controls gated'),
    });
  }
  if (pricingTiers.length === 0 && /pricing/i.test(sourceUrl)) {
    weaknessesOrGaps.push({
      claim: 'No self-serve transparent numeric pricing schedule parsed on public pricing route.',
      sourceUrl,
      snippet: metaDescription || positioningHeadlines[0] || title,
    });
  }

  return {
    url: sourceUrl,
    title,
    metaDescription,
    contentHash,
    productsOffered: productsOffered.slice(0, 8),
    pricingTiers: pricingTiers.slice(0, 10),
    features: features.slice(0, 16),
    targetSegments,
    positioningHeadlines: positioningHeadlines.slice(0, 8),
    strengths: strengths.slice(0, 6),
    weaknessesOrGaps: weaknessesOrGaps.slice(0, 6),
  };
}
