import { z } from 'zod';
import { FreeProviderAdapter, FreeProviderManifest, ProviderQueryContext, UnifiedEvidenceObservation } from '../gateway/types';
import { buildObservation } from './evidenceHelper';

const githubSchema = z.object({
  capability: z.enum(['repo_metadata', 'repo_releases', 'repo_search']).default('repo_search'),
  owner: z.string().trim().max(80).optional(),
  repo: z.string().trim().max(100).optional(),
  query: z.string().trim().max(180).optional(),
  perPage: z.number().int().min(1).max(15).default(6),
});

export class GitHubRestAdapter implements FreeProviderAdapter {
  private get isTokenPresent(): boolean {
    return Boolean(process.env.GITHUB_PUBLIC_TOKEN && process.env.GITHUB_PUBLIC_TOKEN.trim().length > 5);
  }

  public get manifest(): FreeProviderManifest {
    const hasToken = this.isTokenPresent;
    return {
      providerId: 'github_rest_api',
      name: 'GitHub Public REST API v3',
      category: 'Technology & Open-Source Ecosystem Intelligence',
      protocol: 'REST',
      priority: 'P0',
      zeroCostClassification: hasToken ? 'VERIFIED_FREE_AUTHENTICATED' : 'VERIFIED_FREE_PUBLIC',
      commercialUseApproved: true,
      commercialUseNotes: 'Public repository metadata under GitHub Terms (10 search/min, 60 core/hr unauth; 5,000 req/hr with free PAT). Never equate stars with revenue.',
      licenseTag: 'GitHub Terms of Service (Public Metadata)',
      attributionRequired: true,
      attributionTemplate: 'Source: GitHub Public REST API v3 (Adoption indicator only; not market share/revenue)',
      creditCardRequired: false,
      requiresKey: false,
      requiredEnvVars: [],
      allowedDomains: ['api.github.com'],
      docsUrl: 'https://docs.github.com/en/rest?apiVersion=2022-11-28',
      capabilities: ['repo_metadata', 'repo_releases', 'repo_search'],
      mappedFeatures: ['DISCOVER', 'DECIDE'],
      ratePolicy: {
        maxPerSecond: 1,
        dailyLimit: hasToken ? 5000 : 100,
        monthlyLimit: hasToken ? 100000 : 2500,
        cacheTtlSeconds: 3600,
        maxPayloadBytes: 512 * 1024,
        requestTimeoutMs: 10_000,
        sharedPublicCachePermitted: true,
      },
    };
  }

  public readonly inputSchema = githubSchema;

  public isConfigured(): boolean {
    return true;
  }

  public async buildRequest(params: Record<string, any>, ctx: ProviderQueryContext) {
    const token = (process.env.GITHUB_PUBLIC_TOKEN || '').trim();
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const cap = params.capability || ctx.capability || 'repo_search';
    if (cap === 'repo_metadata' && params.owner && params.repo) {
      return {
        url: `https://api.github.com/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}`,
        headers,
      };
    }
    if (cap === 'repo_releases' && params.owner && params.repo) {
      return {
        url: `https://api.github.com/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/releases?per_page=${params.perPage || 6}`,
        headers,
      };
    }

    const q = encodeURIComponent(String(params.query || params.repo || 'market intelligence'));
    return {
      url: `https://api.github.com/search/repositories?q=${q}&sort=stars&order=desc&per_page=${params.perPage || 6}`,
      headers,
    };
  }

  public normalizeResponse(rawPayload: any, _requestUrl: string, ctx: ProviderQueryContext) {
    const cap = ctx.params.capability || ctx.capability || 'repo_search';
    const observations: UnifiedEvidenceObservation[] = [];

    const limit = Number(ctx.params.perPage || 6);
    if (cap === 'repo_releases' && Array.isArray(rawPayload)) {
      for (const rel of rawPayload.slice(0, limit)) {
        const pubDate = (rel.published_at || rel.created_at || '').slice(0, 10);
        observations.push(
          buildObservation({
            manifest: this.manifest,
            ctx,
            sourceUrl: rel.html_url || 'https://github.com',
            sourceTitle: `GitHub Release ${rel.tag_name || rel.name || 'Release'}`,
            sourcePublicationDate: rel.published_at || rel.created_at || undefined,
            entityIdentity: `${ctx.params.owner}/${ctx.params.repo}`,
            category: 'Features',
            claim: `Released ${rel.tag_name}${rel.name ? ` (${rel.name})` : ''}${pubDate ? ` on ${pubDate}` : ''}.`,
            supportingText: String(rel.body || rel.name || rel.tag_name).replace(/\s+/g, ' ').slice(0, 420),
            dataFreshness: pubDate ? `Released ${pubDate}` : 'Latest Release',
            confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
            confidenceMethodology: 'Direct GitHub Releases API v3 event (technical cadence only; not revenue)',
          })
        );
      }
      return { observations, rawSummary: { releasesCount: observations.length } };
    }

    if (cap === 'repo_metadata' && rawPayload?.full_name) {
      const r = rawPayload;
      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: r.html_url,
          sourceTitle: `GitHub Repository: ${r.full_name}`,
          sourcePublicationDate: r.pushed_at || r.updated_at,
          entityIdentity: r.full_name,
          category: 'Features',
          claim: `${r.full_name} (${r.language || 'Multi-language'}, License: ${r.license?.spdx_id || 'N/A'}) has ${Number(r.stargazers_count || 0).toLocaleString('en-US')} developer stars and ${Number(r.open_issues_count || 0).toLocaleString('en-US')} open issues.`,
          supportingText: `${r.description || 'No description'} | Forks=${r.forks_count}, Topics=${(r.topics || []).slice(0, 6).join(', ')}`,
          numericalValue: Number(r.stargazers_count || 0),
          originalUnits: 'github_stars',
          confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
          confidenceMethodology: 'GitHub public repository telemetry (developer interest only; explicitly distinct from revenue/market share)',
        })
      );
      return { observations, rawSummary: { fullName: r.full_name, stars: r.stargazers_count, language: r.language } };
    }

    const items = Array.isArray(rawPayload?.items) ? rawPayload.items : [];
    for (const r of items.slice(0, limit)) {
      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: r.html_url,
          sourceTitle: `GitHub: ${r.full_name}`,
          sourcePublicationDate: r.pushed_at,
          entityIdentity: r.full_name,
          category: 'Features',
          confidence: 'MEDIUM',
          claim: `OSS repository ${r.full_name} (${r.language || 'Code'}) — ${Number(r.stargazers_count || 0).toLocaleString('en-US')} stars, ${Number(r.forks_count || 0).toLocaleString('en-US')} forks.`,
          supportingText: String(r.description || r.full_name).slice(0, 350),
          numericalValue: Number(r.stargazers_count || 0),
          originalUnits: 'github_stars',
          confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
          confidenceMethodology: 'GitHub public search API (developer ecosystem indicator, not revenue/share)',
        })
      );
    }

    return { observations, rawSummary: { totalCount: rawPayload?.total_count || items.length } };
  }
}

export const githubRestAdapter = new GitHubRestAdapter();
