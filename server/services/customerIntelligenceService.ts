import crypto from 'crypto';
import { universalProviderGateway } from '../connectors/gateway/providerGateway';
import { db } from '../db/store';
import { temporalAnalyticsService } from './temporalAnalyticsService';
import { logger } from '../utils/logger';
import {
  CustomerIntelligenceDossier,
  CustomerPainCluster,
  CustomerSignalItem,
  ExecutionTask,
} from '../../src/types';

export interface AnalyzeCustomerInput {
  workspaceId: string;
  topic: string;
  signalOverrides?: CustomerSignalItem[];
}

const PAIN_CLUSTER_RULES: Array<{
  theme: string;
  keywords: RegExp;
  recommendedAction: string;
}> = [
  {
    theme: 'Pricing, Seat Minimums & Billing Friction',
    keywords: /\b(pric|expensive|cost|bill|seat|tier|enterprise.?only|paywall|overage|quota|fee|budget)\b/i,
    recommendedAction:
      'Publish transparent tier pricing comparison and evaluate usage-friendly starter limits to capture price-sensitive switchers.',
  },
  {
    theme: 'Performance, Reliability & Latency Pain',
    keywords: /\b(slow|timeout|crash|bug|broken|outage|latency|downtime|unreliable|fail|error|500|429)\b/i,
    recommendedAction:
      'Highlight SLA uptime, cold-start benchmarks, and deterministic fallback reliability in comparison landing pages.',
  },
  {
    theme: 'Integration, API & Migration Friction',
    keywords: /\b(api|webhook|sdk|oauth|sso|saml|integrat|migrat|export|import|lock.?in|docs?|documentation)\b/i,
    recommendedAction:
      'Ship guided migration checklist or one-click importer targeting the exact integration bottleneck cited by practitioners.',
  },
  {
    theme: 'Onboarding, UX Complexity & Learning Curve',
    keywords: /\b(confus|complex|hard to|setup|onboard|steep|ui|ux|clunky|annoying|frustrat|workflow)\b/i,
    recommendedAction:
      'Streamline first-run onboarding time-to-value and showcase side-by-side workflow simplicity with zero setup overhead.',
  },
  {
    theme: 'Security, Governance & Privacy Gaps',
    keywords: /\b(security|privacy|gdpr|soc\s*2|compliance|permission|rbac|audit|encrypt|tenant|leak)\b/i,
    recommendedAction:
      'Lead outbound messaging with workspace isolation, RBAC, audit trails, and zero cross-tenant data mixing.',
  },
];

function classifySignalSentiment(text: string): CustomerSignalItem['sentiment'] {
  if (/\b(feature request|wish|would love|need a way|missing|please add|roadmap|looking for)\b/i.test(text)) {
    return 'FEATURE_REQUEST';
  }
  if (/\b(broken|frustrat|hate|expensive|slow|bug|pain|terrible|worst|issue|fail|overage|lock.?in|problem)\b/i.test(text)) {
    return 'PAIN';
  }
  if (/\b(love|great|fast|awesome|helpful|clean|solved|recommend)\b/i.test(text)) {
    return 'POSITIVE';
  }
  return 'NEUTRAL';
}

function anonymizeText(text: string): string {
  return text.replace(/@[a-z0-9][a-z0-9._-]{1,80}/gi, '[account]').replace(/\s+/g, ' ').trim();
}

export class CustomerIntelligenceService {
  public async analyzeTopic(input: AnalyzeCustomerInput): Promise<CustomerIntelligenceDossier> {
    const topic = input.topic.trim();
    if (topic.length < 2) {
      throw new Error('Customer intelligence topic must be at least 2 characters.');
    }

    const limitations: string[] = [];
    const attributions: CustomerIntelligenceDossier['attributions'] = [];
    const signals: CustomerSignalItem[] = [];
    const nowIso = new Date().toISOString();

    if (input.signalOverrides?.length) {
      for (const s of input.signalOverrides) {
        signals.push({
          ...s,
          title: anonymizeText(s.title),
          excerpt: anonymizeText(s.excerpt),
        });
      }
    } else {
      const [bskyRes, seRes, hnRes] = await Promise.allSettled([
        universalProviderGateway.execute('bluesky_atproto_api', {
          workspaceId: input.workspaceId,
          capability: 'search_posts',
          params: { query: topic, limit: 8 },
        }),
        universalProviderGateway.execute('stackexchange_api', {
          workspaceId: input.workspaceId,
          capability: 'search_questions',
          params: { query: topic, site: 'stackoverflow', pagesize: 8 },
        }),
        universalProviderGateway.execute('hacker_news_api', {
          workspaceId: input.workspaceId,
          capability: 'search_discussions',
          params: { query: topic, hitsPerPage: 8 },
        }),
      ]);

      const collectFromResult = (
        settled: PromiseSettledResult<Awaited<ReturnType<typeof universalProviderGateway.execute>>>,
        providerName: string,
        licenseFallback: string
      ) => {
        if (settled.status !== 'fulfilled') {
          limitations.push(`${providerName} execution failed cleanly ($0 safe degradation).`);
          return;
        }
        const res = settled.value;
        if (!res.ok) {
          limitations.push(`${providerName} unavailable (${res.error || 'upstream unreachable'}); no data fabricated.`);
          return;
        }
        if (res.observations.length > 0) {
          attributions.push({
            providerId: res.providerId,
            licenseTag: licenseFallback,
            attributionText: res.observations[0].attribution,
            retrievedAt: nowIso,
          });
        }
        if (res.providerId === 'stackexchange_api' && Number(res.rawSummary?.backoffSeconds || 0) > 0) {
          limitations.push(
            `Stack Exchange returned dynamic backoff notice (${res.rawSummary?.backoffSeconds}s); further polling deferred cleanly.`
          );
        }
        for (const obs of res.observations) {
          const text = `${obs.sourceTitle} ${obs.claim} ${obs.supportingText || ''}`;
          signals.push({
            id: `csig_${crypto.createHash('sha1').update(`${obs.providerId}:${obs.sourceUrl}:${obs.claim}`).digest('hex').slice(0, 12)}`,
            providerId: obs.providerId,
            sourceUrl: obs.sourceUrl,
            title: anonymizeText(obs.sourceTitle),
            excerpt: anonymizeText(obs.claim),
            publishedAt: obs.sourcePublicationDate,
            sentiment: classifySignalSentiment(text),
            engagementScore: Number(obs.numericalValue || 0),
            attributionText: obs.attribution,
            licenseTag: licenseFallback,
          });
        }
      };

      collectFromResult(bskyRes, 'Bluesky AT Protocol', 'Public AT Protocol Feed');
      collectFromResult(seRes, 'Stack Exchange API v2.3', 'CC BY-SA 4.0');
      collectFromResult(hnRes, 'Hacker News Algolia', 'MIT / Public Hacker News API');
    }

    // Deterministic keyword & sentiment clustering (0 LLM tokens)
    const buckets = new Map<
      string,
      { rule: (typeof PAIN_CLUSTER_RULES)[number]; items: CustomerSignalItem[]; providers: Set<string> }
    >();
    const unmatched: CustomerSignalItem[] = [];

    for (const sig of signals) {
      const text = `${sig.title} ${sig.excerpt}`;
      let matched = false;
      for (const rule of PAIN_CLUSTER_RULES) {
        if (rule.keywords.test(text)) {
          const existing = buckets.get(rule.theme) || { rule, items: [], providers: new Set<string>() };
          existing.items.push(sig);
          existing.providers.add(sig.providerId);
          buckets.set(rule.theme, existing);
          matched = true;
          break;
        }
      }
      if (!matched) unmatched.push(sig);
    }

    const clusters: CustomerPainCluster[] = [];
    for (const [theme, entry] of buckets.entries()) {
      const painCount = entry.items.filter((i) => i.sentiment === 'PAIN' || i.sentiment === 'FEATURE_REQUEST').length;
      const severity: CustomerPainCluster['severity'] =
        painCount >= 3 || entry.items.length >= 4 ? 'HIGH' : painCount >= 1 || entry.items.length >= 2 ? 'MEDIUM' : 'LOW';
      clusters.push({
        id: `pclust_${crypto.createHash('sha1').update(`${topic}:${theme}`).digest('hex').slice(0, 10)}`,
        theme,
        severity,
        mentionCount: entry.items.length,
        providers: Array.from(entry.providers),
        representativeClaims: entry.items.slice(0, 3).map((i) => ({
          text: i.excerpt,
          sourceUrl: i.sourceUrl,
          providerId: i.providerId,
        })),
        biasNotice: `Observed across ${Array.from(entry.providers).join(', ')} (technical/social early-adopter sample skew; handles anonymized).`,
        recommendedAction: entry.rule.recommendedAction,
      });
    }

    if (clusters.length === 0 && unmatched.length > 0) {
      clusters.push({
        id: `pclust_${crypto.createHash('sha1').update(`${topic}:general`).digest('hex').slice(0, 10)}`,
        theme: 'Emerging Market Demand & General Discussion',
        severity: unmatched.length >= 4 ? 'MEDIUM' : 'LOW',
        mentionCount: unmatched.length,
        providers: Array.from(new Set(unmatched.map((u) => u.providerId))),
        representativeClaims: unmatched.slice(0, 3).map((i) => ({
          text: i.excerpt,
          sourceUrl: i.sourceUrl,
          providerId: i.providerId,
        })),
        biasNotice: 'General technical & microblogging sample; verify directly against target buyer interviews.',
        recommendedAction: `Run deeper customer discovery interviews around "${topic}" to validate willingness to pay.`,
      });
    }

    clusters.sort((a, b) => b.mentionCount - a.mentionCount);

    const dossier: CustomerIntelligenceDossier = {
      id: `cust_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      workspaceId: input.workspaceId,
      topic,
      signals: signals.slice(0, 30),
      clusters,
      attributions,
      biasSummary: [
        'Stack Exchange & Hacker News skew heavily toward developers, engineers, and technical buyers.',
        'Bluesky AT Protocol reflects open public social microblogging discourse rather than full enterprise procurement.',
        'All personal handles and author names are stripped/anonymized in extracted claims.',
      ],
      blockedSourcesNotice:
        'Commercial compliance active ($0 policy): reddit_official_api and producthunt_api_v2 remain permanently excluded for unapproved commercial SaaS scraping/redistribution.',
      limitations,
      retrievalCostUsd: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.saveCustomerDossier(dossier);
    await temporalAnalyticsService.recordCustomerDemandObservations(input.workspaceId, dossier).catch((err: any) => {
      logger.warn('[PHASE4] Customer pain temporal observation warning:', err?.message || err);
    });
    logger.info(
      `[PHASE2B] Customer intelligence analyzed "${topic}" for ws=${input.workspaceId}: ${signals.length} signals, ${clusters.length} clusters, cost=$0`
    );
    return dossier;
  }

  public createTaskFromCluster(workspaceId: string, dossierId: string, clusterIndex: number): ExecutionTask {
    const dossier = db.getCustomerDossier(dossierId, workspaceId);
    if (!dossier) {
      throw new Error('Customer intelligence dossier not found in this workspace.');
    }
    const cluster = dossier.clusters[clusterIndex];
    if (!cluster) {
      throw new Error('Requested pain cluster does not exist.');
    }
    const nowIso = new Date().toISOString();
    const task: ExecutionTask = {
      id: `task_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      researchJobId: '',
      workspaceId,
      title: `Address VoC pain: ${cluster.theme} (${dossier.topic})`.slice(0, 140),
      description: `${cluster.mentionCount} anonymized community signal(s) from ${cluster.providers.join(', ')}. ${cluster.biasNotice}`,
      recommendedAction: cluster.recommendedAction,
      evidenceReference: cluster.representativeClaims[0]?.sourceUrl || `Customer Voice (${dossier.topic})`,
      priority: cluster.severity,
      category: 'Product',
      status: 'TODO',
      createdAt: nowIso,
    };
    db.saveTask(task);
    return task;
  }
}

export const customerIntelligenceService = new CustomerIntelligenceService();
