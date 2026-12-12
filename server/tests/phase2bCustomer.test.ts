import assert from 'assert';
import express from 'express';
import http from 'http';
import { apiRouter } from '../api/routes';
import { db } from '../db/store';
import { blueskyAdapter } from '../connectors/providers/blueskyAdapter';
import { stackExchangeAdapter } from '../connectors/providers/stackExchangeAdapter';
import { freeProviderRegistry } from '../connectors/gateway/providerRegistry';
import { universalProviderGateway } from '../connectors/gateway/providerGateway';
import { customerIntelligenceService } from '../services/customerIntelligenceService';

async function runPhase2BCustomerTests() {
  await db.ensureHydrated();
  const ts = Date.now();

  console.log('1. Verifying Bluesky & StackExchange adapter registration and normalization...');
  const bskyRec = freeProviderRegistry.getRecord('bluesky_atproto_api');
  const seRec = freeProviderRegistry.getRecord('stackexchange_api');
  assert.ok(bskyRec?.enabled, 'bluesky_atproto_api must be enabled');
  assert.ok(seRec?.enabled, 'stackexchange_api must be enabled');
  assert.strictEqual(seRec?.manifest.licenseTag, 'CC BY-SA 4.0');
  assert.strictEqual(seRec?.manifest.attributionRequired, true);

  const bskyNorm = blueskyAdapter.normalizeResponse(
    {
      posts: [
        {
          uri: 'at://did:plc:abc123/app.bsky.feed.post/xyz987',
          likeCount: 12,
          replyCount: 4,
          repostCount: 2,
          record: {
            text: '@johndoe pricing on legacy SaaS SSO is so expensive and slow for startups!',
            createdAt: '2026-12-10T10:00:00Z',
          },
        },
      ],
    },
    'https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=sso',
    { workspaceId: 'ws_test', capability: 'search_posts', params: { query: 'sso', limit: 5 } }
  );
  assert.strictEqual(bskyNorm.observations.length, 1);
  assert.ok(!bskyNorm.observations[0].claim.includes('@johndoe'), 'Personal handle must be anonymized');
  assert.ok(bskyNorm.observations[0].claim.includes('[account]'));
  assert.ok(bskyNorm.observations[0].sourceUrl.startsWith('https://bsky.app/profile/did%3Aplc%3Aabc123/post/xyz987'));

  const seNorm = stackExchangeAdapter.normalizeResponse(
    {
      backoff: 5,
      quota_remaining: 240,
      items: [
        {
          title: 'Webhook timeout &amp; 429 rate limit bug in Stripe SDK',
          link: 'https://stackoverflow.com/questions/999999/webhook-timeout',
          score: 18,
          answer_count: 3,
          is_answered: true,
          tags: ['webhooks', 'stripe-payments'],
          creation_date: 1733011200,
        },
      ],
    },
    'https://api.stackexchange.com/2.3/search/advanced?q=stripe',
    { workspaceId: 'ws_test', capability: 'search_questions', params: { query: 'stripe', pagesize: 5 } }
  );
  assert.strictEqual(seNorm.observations.length, 1);
  assert.strictEqual(seNorm.rawSummary.backoffSeconds, 5);
  assert.ok(seNorm.observations[0].sourceTitle.includes('& 429 rate limit'));
  console.log('   PASS: Bluesky PII anonymization & StackExchange CC BY-SA normalization verified.');

  console.log('2. Testing CustomerIntelligenceService pain clustering, task conversion & tenant IDOR...');
  const app = express();
  app.use(express.json());
  app.use('/api', apiRouter);
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as any).port;
  const base = `http://127.0.0.1:${port}/api`;

  try {
    const authA = db.registerUser({ email: `p2b_a_${ts}@example.com`, password: 'Password123!', name: 'P2B A' });
    const wsA = db.createWorkspace({
      id: `ws_p2b_a_${ts}`,
      name: 'P2B WS A',
      businessName: 'P2B A',
      description: 'Customer Intel A',
      industry: 'SaaS',
      targetAudience: 'DevOps',
      ownerId: authA.user.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    db.addMember({
      id: `mem_p2b_a_${ts}`,
      workspaceId: wsA.id,
      name: authA.user.name,
      email: authA.user.email,
      role: 'OWNER',
      title: 'Founder',
      department: 'Exec',
      joinedAt: new Date().toISOString(),
    });

    const authB = db.registerUser({ email: `p2b_b_${ts}@example.com`, password: 'Password123!', name: 'P2B B' });
    const wsB = db.createWorkspace({
      id: `ws_p2b_b_${ts}`,
      name: 'P2B WS B',
      businessName: 'P2B B',
      description: 'Customer Intel B',
      industry: 'SaaS',
      targetAudience: 'Product',
      ownerId: authB.user.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    db.addMember({
      id: `mem_p2b_b_${ts}`,
      workspaceId: wsB.id,
      name: authB.user.name,
      email: authB.user.email,
      role: 'OWNER',
      title: 'PM',
      department: 'Product',
      joinedAt: new Date().toISOString(),
    });

    const dossierA = await customerIntelligenceService.analyzeTopic({
      workspaceId: wsA.id,
      topic: 'CI/CD pricing',
      signalOverrides: [
        {
          id: 's1',
          providerId: 'bluesky_atproto_api',
          sourceUrl: 'https://bsky.app/profile/did:plc:1/post/1',
          title: 'Seat pricing lock-in',
          excerpt: '@alice enterprise seat pricing paywall is too expensive for 15-person teams',
          sentiment: 'PAIN',
          engagementScore: 9,
          attributionText: 'Bluesky Public',
          licenseTag: 'Public AT Protocol Feed',
        },
        {
          id: 's2',
          providerId: 'hacker_news_api',
          sourceUrl: 'https://news.ycombinator.com/item?id=1',
          title: 'Slow webhook timeout issue',
          excerpt: 'Build runner webhook triggers timeout randomly under load',
          sentiment: 'PAIN',
          engagementScore: 22,
          attributionText: 'HN Public',
          licenseTag: 'MIT',
        },
      ],
    });

    assert.strictEqual(dossierA.retrievalCostUsd, 0);
    assert.ok(dossierA.clusters.length >= 2);
    assert.ok(!dossierA.signals[0].excerpt.includes('@alice'), 'Service must anonymize @handles');
    assert.ok(dossierA.blockedSourcesNotice.includes('reddit_official_api'));

    const taskRes = await fetch(`${base}/customer-intelligence/${dossierA.id}/create-task`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authA.token}`,
        'x-workspace-id': wsA.id,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ clusterIndex: 0 }),
    });
    assert.strictEqual(taskRes.status, 200);
    const taskJson: any = await taskRes.json();
    assert.ok(taskJson.task?.id);

    // Cross-tenant IDOR verification
    const listB = await fetch(`${base}/customer-intelligence`, {
      headers: { Authorization: `Bearer ${authB.token}`, 'x-workspace-id': wsB.id },
    });
    const listBJson: any = await listB.json();
    assert.strictEqual(listBJson.dossiers.length, 0);

    const idorTask = await fetch(`${base}/customer-intelligence/${dossierA.id}/create-task`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authB.token}`,
        'x-workspace-id': wsB.id,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ clusterIndex: 0 }),
    });
    assert.strictEqual(idorTask.status, 404);
    console.log('   PASS: Clustering, task creation, commercial exclusion notice & IDOR checks verified.');

    if (process.argv.includes('--live')) {
      console.log('3. Running LIVE StackExchange v2.3 + Hacker News + Bluesky probe smoke tests ($0)...');
      const [liveSe, liveHn, liveBsky] = await Promise.all([
        universalProviderGateway.execute('stackexchange_api', {
          workspaceId: wsA.id,
          capability: 'search_questions',
          params: { query: 'typescript', site: 'stackoverflow', pagesize: 3 },
        }),
        universalProviderGateway.execute('hacker_news_api', {
          workspaceId: wsA.id,
          capability: 'search_discussions',
          params: { query: 'typescript', hitsPerPage: 3 },
        }),
        universalProviderGateway.execute('bluesky_atproto_api', {
          workspaceId: wsA.id,
          capability: 'search_posts',
          params: { query: 'typescript', limit: 3 },
        }),
      ]);
      assert.strictEqual(liveSe.ok, true, `StackExchange live failed: ${liveSe.error}`);
      assert.ok(liveSe.observations.length > 0, 'StackExchange returned 0 questions');
      assert.strictEqual(liveHn.ok, true, `Hacker News live failed: ${liveHn.error}`);
      assert.ok(liveHn.observations.length > 0, 'Hacker News returned 0 threads');

      // Live full CustomerIntelligenceService degradation/fusion test
      const liveDossier = await customerIntelligenceService.analyzeTopic({
        workspaceId: wsA.id,
        topic: 'typescript sdk',
      });
      assert.ok(liveDossier.signals.length > 0, 'Live customer intelligence returned 0 signals');
      assert.ok(liveDossier.clusters.length > 0, 'Live customer intelligence returned 0 clusters');
      console.log(
        `   PASS: StackExchange=${liveSe.observations.length} (${liveSe.latencyMs}ms), HN=${liveHn.observations.length} (${liveHn.latencyMs}ms), Bluesky=${liveBsky.ok ? liveBsky.observations.length : 'blocked/degraded (' + (liveBsky.error || 'n/a') + ')'}, total live clusters=${liveDossier.clusters.length} ($0).`
      );
    }

    console.log('\nPhase 2B Customer Intelligence Suite: PASS (0 failed)');
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((r) => server.close(() => r()));
  }
}

runPhase2BCustomerTests().catch((err) => {
  console.error('Phase 2B Customer Intelligence Suite FAILED:', err);
  process.exitCode = 1;
});
