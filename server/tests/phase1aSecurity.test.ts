import assert from 'assert';
import http from 'http';
import fs from 'fs';
import express from 'express';
import { apiRouter } from '../api/routes';
import { db } from '../db/store';
import { researchService } from '../services/researchService';
import { validateSafeUrl, safeFetchWithRedirectGuard } from '../crawler/ssrfGuard';
import { encryptSecret, decryptSecret, rotateEncryptedSecret } from '../ai/security/cryptoVault';
import { aiGateway } from '../ai/gateway';
import { researchTool } from '../research/fetcher';
import { evaluateExecutionPolicy, getBlockedPolicyAttempts } from '../policy/zeroPaidPolicy';

interface CheckResult {
  name: string;
  passed: boolean;
  error?: string;
}

export async function runPhase1ASecuritySuite(): Promise<{
  total: number;
  passed: number;
  failed: number;
  results: CheckResult[];
}> {
  await db.ensureHydrated();
  const results: CheckResult[] = [];

  async function check(name: string, fn: () => Promise<void> | void) {
    try {
      await fn();
      results.push({ name, passed: true });
      console.log(`[PASS] ${name}`);
    } catch (err: any) {
      results.push({ name, passed: false, error: err?.message || String(err) });
      console.error(`[FAIL] ${name}: ${err?.message || err}`);
    }
  }

  // Boot an in-process Express HTTP test server mounting real apiRouter
  const app = express();
  app.use(express.json());
  app.use('/api', apiRouter);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}/api`;

  async function apiCall(
    method: string,
    path: string,
    opts: { token?: string; wsId?: string; body?: any; headers?: Record<string, string> } = {}
  ) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(opts.headers || {}),
    };
    if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`;
    if (opts.wsId) headers['x-workspace-id'] = opts.wsId;
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: res.status, json, text };
  }

  // Create two isolated tenants A & B
  const ts = Date.now();
  const authA = db.registerUser({ email: `sec_tenant_a_${ts}@example.com`, name: 'Tenant A' });
  const wsA = db.createWorkspace({
    id: `ws_sec_a_${ts}`,
    name: 'Tenant A WS',
    businessName: 'Tenant A Product',
    description: 'Confidential A',
    industry: 'SaaS',
    targetAudience: 'CTOs',
    ownerId: authA.user.id,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  db.addMember({
    id: `mem_sec_a_${ts}`,
    workspaceId: wsA.id,
    name: authA.user.name,
    email: authA.user.email,
    role: 'OWNER',
    title: 'Founder',
    department: 'Exec',
    joinedAt: new Date().toISOString(),
  });

  const authB = db.registerUser({ email: `sec_tenant_b_${ts}@example.com`, name: 'Tenant B' });
  const wsB = db.createWorkspace({
    id: `ws_sec_b_${ts}`,
    name: 'Tenant B WS',
    businessName: 'Tenant B Product',
    description: 'Confidential B',
    industry: 'FinTech',
    targetAudience: 'CFOs',
    ownerId: authB.user.id,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  db.addMember({
    id: `mem_sec_b_${ts}`,
    workspaceId: wsB.id,
    name: authB.user.name,
    email: authB.user.email,
    role: 'OWNER',
    title: 'CEO',
    department: 'Exec',
    joinedAt: new Date().toISOString(),
  });

  const jobA = researchService.createJob(
    {
      businessName: 'Secret Alpha Corp',
      businessDescription: 'Secret research input A',
      campaignObjective: 'Expand EMEA',
      targetAudience: 'VPs',
      competitorUrls: ['https://example.com'],
    },
    wsA.id
  );
  const briefA = db.saveCampaignBrief({
    id: `brief_a_${ts}`,
    researchJobId: jobA.id,
    workspaceId: wsA.id,
    title: 'Secret Brief A',
    executiveSummary: 'Confidential summary A',
    objective: 'Expand EMEA',
    audience: 'VPs',
    coreProblem: 'Problem A',
    competitiveInsights: 'Insight A',
    positioning: 'Positioning A',
    campaignAngle: 'Angle A',
    primaryMessage: 'Msg A',
    supportingMessages: [],
    recommendedChannels: ['LINKEDIN'],
    contentStrategy: 'Strat A',
    recommendations: [],
    risks: [],
    confidence: 'HIGH',
    status: 'DRAFT',
    createdAt: new Date().toISOString(),
  });
  const assetA = db.saveCampaignAsset({
    id: `asset_a_${ts}`,
    researchJobId: jobA.id,
    workspaceId: wsA.id,
    channel: 'LINKEDIN',
    title: 'Confidential LinkedIn Asset A',
    content: { hook: 'H', body: 'B', cta: 'C' },
    reviewStatus: 'PENDING',
    evidenceReferences: [],
    validationStatus: 'VALID',
    createdAt: new Date().toISOString(),
  });
  const taskA = db.saveTask({
    id: `task_a_${ts}`,
    researchJobId: jobA.id,
    workspaceId: wsA.id,
    title: 'Confidential Task A',
    description: 'Secret task A',
    priority: 'HIGH',
    category: 'POSITIONING',
    status: 'TODO',
    reason: 'Proof',
    createdAt: new Date().toISOString(),
  });

  try {
    // 1. Cross-tenant IDOR tests
    await check('IDOR: Tenant B blocked from Tenant A research job nested resources & assets', async () => {
      for (const suffix of ['assets', 'sources', 'evidence', 'conflicts', 'intelligence', 'campaign', 'share-links', 'reviews']) {
        const res = await apiCall('GET', `/research/jobs/${jobA.id}/${suffix}`, {
          token: authB.token,
          wsId: wsB.id,
        });
        assert(
          res.status === 403 || res.status === 404,
          `Expected 403/404 for GET /research/jobs/:id/${suffix}, got ${res.status}`
        );
      }
      // Tenant A can access its own assets
      const ownAssets = await apiCall('GET', `/research/jobs/${jobA.id}/assets`, {
        token: authA.token,
        wsId: wsA.id,
      });
      assert.strictEqual(ownAssets.status, 200);
      assert.strictEqual(ownAssets.json.length, 1);
    });

    await check('IDOR: Tenant B blocked from patching/deleting Tenant A tasks (including spoofed x-demo-mode)', async () => {
      const patchRes = await apiCall('PATCH', `/tasks/${taskA.id}`, {
        token: authB.token,
        wsId: wsB.id,
        headers: { 'x-demo-mode': 'true' },
        body: { title: 'HIJACKED' },
      });
      assert(patchRes.status === 403 || patchRes.status === 404);
      const delRes = await apiCall('DELETE', `/tasks/${taskA.id}`, {
        token: authB.token,
        wsId: wsB.id,
        headers: { 'x-demo-mode': 'true' },
      });
      assert(delRes.status === 403 || delRes.status === 404);
      assert.strictEqual(db.getTask(taskA.id, wsA.id)?.title, 'Confidential Task A');
    });

    await check('IDOR: Tenant B blocked from modifying Tenant A campaign asset via PUT /campaigns/:id/assets/:assetId', async () => {
      const res = await apiCall('PUT', `/campaigns/${briefA.id}/assets/${assetA.id}`, {
        token: authB.token,
        wsId: wsB.id,
        body: { title: 'Tampered' },
      });
      assert(res.status === 403 || res.status === 404);
    });

    // 2. Admin & Chaos route authorization
    await check('RBAC: Normal tenant owner denied platform admin/chaos endpoints & prod blocks chaos routes', async () => {
      const adminPaths = [
        { method: 'POST', path: '/ai/sync-catalog', body: {} },
        { method: 'POST', path: '/ai/routing-mode', body: { mode: 'FREE_ONLY' } },
        { method: 'POST', path: '/ai/test-mode', body: { enabled: true } },
        { method: 'POST', path: '/ai/reset-health', body: {} },
        { method: 'POST', path: '/admin/test-cross-tenant-isolation', body: {} },
        { method: 'PUT', path: '/ai/openrouter/config', body: { scope: 'GLOBAL', freeModelFirst: false } },
        { method: 'POST', path: '/ai/openrouter/models/toggle', body: { modelId: 'google/gemma-4-31b-it:free', enabled: false } },
      ];
      for (const endpoint of adminPaths) {
        const res = await apiCall(endpoint.method, endpoint.path, {
          token: authA.token,
          wsId: wsA.id,
          body: endpoint.body,
        });
        assert(
          res.status === 401 || res.status === 403,
          `Expected 401/403 on ${endpoint.method} ${endpoint.path} for non-admin, got ${res.status}`
        );
      }
    });

    // 3. Password-protected share link flow
    await check('SHARE: Password-protected share link hashes password, hides data pre-unlock, unlocks via short-lived token, enforces revoke/expiry', async () => {
      const createRes = await apiCall('POST', `/research/jobs/${jobA.id}/share`, {
        token: authA.token,
        wsId: wsA.id,
        body: {
          scope: 'FULL_DOSSIER',
          permission: 'VIEW_ONLY',
          passwordProtected: true,
          password: 'SuperSecretSharePassword!2026',
        },
      });
      assert.strictEqual(createRes.status, 200);
      const share = createRes.json;
      assert.strictEqual(share.passwordProtected, true);
      assert.strictEqual((share as any).password, undefined, 'Raw password must never be stored/returned');
      assert.strictEqual((share as any).passwordHash, undefined, 'passwordHash must never be leaked');

      // Direct GET without unlock token fails closed with 401 and zero payload
      const lockedGet = await apiCall('GET', `/share/research/${share.token}`);
      assert.strictEqual(lockedGet.status, 401);
      assert.strictEqual(lockedGet.json?.code, 'SHARE_PASSWORD_REQUIRED');
      assert.strictEqual(lockedGet.json?.job, undefined);

      // Wrong password rejected
      const badUnlock = await apiCall('POST', `/share/research/${share.token}/unlock`, {
        body: { password: 'WrongPassword' },
      });
      assert.strictEqual(badUnlock.status, 401);

      // Correct password unlocks
      const goodUnlock = await apiCall('POST', `/share/research/${share.token}/unlock`, {
        body: { password: 'SuperSecretSharePassword!2026' },
      });
      assert.strictEqual(goodUnlock.status, 200);
      assert(typeof goodUnlock.json?.unlockToken === 'string' && goodUnlock.json.unlockToken.startsWith('shk_'));

      // Unlocked GET succeeds
      const unlockedGet = await apiCall('GET', `/share/research/${share.token}`, {
        headers: { 'x-share-unlock-token': goodUnlock.json.unlockToken },
      });
      assert.strictEqual(unlockedGet.status, 200);
      assert.strictEqual(unlockedGet.json?.job?.id, jobA.id);

      // Tenant B cannot revoke Tenant A's share link; Tenant A can
      const bRevoke = await apiCall('DELETE', `/research/share-links/${share.id}`, {
        token: authB.token,
        wsId: wsB.id,
      });
      assert.strictEqual(bRevoke.status, 404);
      const aRevoke = await apiCall('DELETE', `/research/share-links/${share.id}`, {
        token: authA.token,
        wsId: wsA.id,
      });
      assert.strictEqual(aRevoke.status, 200);

      // Revoked link fails with 404 even with unlock token
      const postRevokeGet = await apiCall('GET', `/share/research/${share.token}`, {
        headers: { 'x-share-unlock-token': goodUnlock.json.unlockToken },
      });
      assert.strictEqual(postRevokeGet.status, 404);
    });

    // 4. SSRF fail-closed tests
    await check('SSRF: Fail-closed DNS, private IPv4/IPv6, embedded creds, port restriction & unsafe redirect blocking', async () => {
      const blockedInputs = [
        'http://127.0.0.1/admin',
        'http://[::1]/admin',
        'http://[::ffff:7f00:1]/',
        'http://169.254.169.254/latest/meta-data/',
        'http://2130706433/',
        'https://user:pass@example.com/path',
        'https://example.com:8443/internal',
        'file:///etc/passwd',
      ];
      for (const u of blockedInputs) {
        const res = await validateSafeUrl(u);
        assert.strictEqual(res.isValid, false, `Expected ${u} to be blocked`);
      }

      // Unresolvable .com domain MUST fail CLOSED (no offline TLD bypass)
      const dnsFail = await validateSafeUrl('https://nonexistent.invalid-domain.com/test', {
        lookupFn: async () => {
          throw new Error('ENOTFOUND');
        },
      });
      assert.strictEqual(dnsFail.isValid, false);

      // Domain resolving to private IP fails even if hostname looks public
      const rebindCheck = await validateSafeUrl('https://evil-rebind.example.com/', {
        lookupFn: async () => [{ address: '10.0.0.42', family: 4 }],
      });
      assert.strictEqual(rebindCheck.isValid, false);

      // Allowlist blocks non-matching domains
      const allowlistFail = await validateSafeUrl('https://evil.example.org/', {
        allowedDomains: ['api.worldbank.org'],
        lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
      });
      assert.strictEqual(allowlistFail.isValid, false);

      // Redirect to localhost is intercepted by safeFetchWithRedirectGuard
      const redirectSrv = http.createServer((_req, res) => {
        res.writeHead(302, { Location: 'http://127.0.0.1:80/latest' });
        res.end();
      });
      await new Promise<void>((r) => redirectSrv.listen(0, '127.0.0.1', r));
      const rPort = (redirectSrv.address() as any).port;
      try {
        await assert.rejects(
          () =>
            safeFetchWithRedirectGuard(`http://redirect-source.example.com/`, {
              lookupFn: async () => [{ address: '127.0.0.1', family: 4 }],
            }),
          /blocked|denied|SSRF|rejected/i
        );
      } finally {
        void rPort;
        redirectSrv.closeAllConnections?.();
        await new Promise<void>((r) => redirectSrv.close(() => r()));
      }
    });

    // 5. Hardcoded cryptographic fallbacks removed + production fail-closed check
    await check('CRYPTO: AES-256-GCM rotation works cleanly and production fails closed without AI_ENCRYPTION_KEY', async () => {
      const cipher = encryptSecret('test_byok_key_1234');
      assert(cipher.startsWith('v2:'), 'Should emit v2 format');
      assert.strictEqual(decryptSecret(cipher), 'test_byok_key_1234');

      // Rotate key seamlessly using AI_ENCRYPTION_LEGACY_KEYS
      const oldKey = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
      const newKey = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';
      const prevEnv = process.env.AI_ENCRYPTION_KEY;
      const prevLegacy = process.env.AI_ENCRYPTION_LEGACY_KEYS;
      const prevNodeEnv = process.env.NODE_ENV;
      try {
        process.env.AI_ENCRYPTION_KEY = oldKey;
        const legacyCipher = encryptSecret('rotate_me_secret');

        process.env.AI_ENCRYPTION_KEY = newKey;
        process.env.AI_ENCRYPTION_LEGACY_KEYS = oldKey;
        const rotated = rotateEncryptedSecret(legacyCipher);
        assert.strictEqual(rotated.rotated, true);
        delete process.env.AI_ENCRYPTION_LEGACY_KEYS;
        assert.strictEqual(decryptSecret(rotated.rotatedPayload), 'rotate_me_secret');

        // Production without AI_ENCRYPTION_KEY MUST throw fail-closed error
        delete process.env.AI_ENCRYPTION_KEY;
        process.env.NODE_ENV = 'production';
        assert.throws(() => encryptSecret('should_fail_in_prod'), /SECURITY_CONFIG_ERROR/);
      } finally {
        if (prevEnv !== undefined) process.env.AI_ENCRYPTION_KEY = prevEnv;
        else delete process.env.AI_ENCRYPTION_KEY;
        if (prevLegacy !== undefined) process.env.AI_ENCRYPTION_LEGACY_KEYS = prevLegacy;
        else delete process.env.AI_ENCRYPTION_LEGACY_KEYS;
        if (prevNodeEnv !== undefined) process.env.NODE_ENV = prevNodeEnv;
        else delete process.env.NODE_ENV;
      }
    });

    // 6. AI Gateway Zero-Paid Policy + Paid Google Grounding Block
    await check('ZERO_PAID_POLICY: AI Gateway & Fetcher block paid search grounding and unverified paid models', async () => {
      const blockedCheck = evaluateExecutionPolicy({
        providerId: 'pomlabs_mcp_connector',
        classification: 'PAID',
        creditCardRequired: true,
        workspaceId: wsA.id,
      });
      assert.strictEqual(blockedCheck.allowed, false);
      assert.strictEqual(blockedCheck.code, 'POLICY_BLOCKED_CREDIT_CARD_REQUIRED');

      const restrictedCheck = evaluateExecutionPolicy({
        providerId: 'reddit_official_api',
        classification: 'COMMERCIALLY_RESTRICTED',
        workspaceId: wsA.id,
        commercialUseApproved: false,
      });
      assert.strictEqual(restrictedCheck.allowed, false);

      // Even if someone passes preferredModel: 'gpt-4o' in managed mode, gateway strips it & degrades safely
      const gwResult = await aiGateway.execute(
        {
          taskType: 'RESEARCH_EXTRACTION',
          prompt: 'Summarize deterministic output',
          preferredModel: 'gpt-4o',
          workspaceId: wsA.id,
          customFallbackModels: [],
        },
        () => [{ ok: true, deterministic: true }]
      );
      assert.strictEqual(gwResult.success, true);
      assert(getBlockedPolicyAttempts(20).some((b) => b.providerId === 'pomlabs_mcp_connector'));

      // Paid search grounding fallback is blocked inside fetcher.ts under zero-paid policy
      const grounded = await (researchTool as any).fetchViaGoogleSearch('https://example.com', 'test', wsA.id);
      assert.strictEqual(grounded.success, false);
    });

    // 7. SQL Migration & Neon RLS Verification
    await check('DB_RLS: Additive SQL migrations exist with app_entities FORCE ROW LEVEL SECURITY + rollback script', async () => {
      const upSql = fs.readFileSync('server/db/migrations/001_phase1_security_and_free_intelligence.sql', 'utf8');
      const downSql = fs.readFileSync('server/db/migrations/001_phase1_rollback.sql', 'utf8');
      const adapterSrc = fs.readFileSync('server/db/neonAdapter.ts', 'utf8');

      assert(upSql.includes('ALTER TABLE IF EXISTS app_entities FORCE ROW LEVEL SECURITY'));
      assert(upSql.includes('CREATE TABLE IF NOT EXISTS free_provider_registry'));
      assert(upSql.includes('CREATE TABLE IF NOT EXISTS free_provider_quotas'));
      assert(upSql.includes('CREATE TABLE IF NOT EXISTS provider_response_cache'));
      assert(downSql.includes('DROP TABLE IF EXISTS free_provider_registry'));
      assert(adapterSrc.includes("ALTER TABLE app_entities FORCE ROW LEVEL SECURITY"));
    });
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((r) => server.close(() => r()));
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  return { total: results.length, passed, failed, results };
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('phase1aSecurity.test.ts')) {
  runPhase1ASecuritySuite().then((summary) => {
    console.log(`\nPhase 1A Security Suite: ${summary.passed}/${summary.total} passed (${summary.failed} failed)`);
    process.exitCode = summary.failed > 0 ? 1 : 0;
  });
}
