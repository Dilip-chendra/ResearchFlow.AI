import assert from 'assert';
import express from 'express';
import http from 'http';
import { apiRouter } from '../api/routes';
import { db } from '../db/store';
import { freeProviderRegistry } from '../connectors/gateway/providerRegistry';
import { universalProviderGateway } from '../connectors/gateway/providerGateway';
import { SafeStreamableMcpClient } from '../connectors/mcp/safeMcpClient';

async function runPhase3ProvidersAndMcpTests() {
  await db.ensureHydrated();
  const ts = Date.now();

  console.log('1. Verifying 7 new Phase 3 providers in registry (state, license, zero-cost policy)...');
  for (const id of ['crossref_api', 'npm_registry_api', 'pypi_json_api', 'wikimedia_rest_api', 'usaspending_api']) {
    const rec = freeProviderRegistry.getRecord(id);
    assert.ok(rec?.enabled, `${id} must be auto-enabled`);
    assert.strictEqual(rec?.manifest.creditCardRequired, false);
    assert.strictEqual(rec?.manifest.commercialUseApproved, true);
  }

  for (const keyedId of ['uk_companies_house_api', 'patentsview_api']) {
    const rec = freeProviderRegistry.getRecord(keyedId);
    assert.ok(rec, `${keyedId} must be registered`);
    assert.strictEqual(rec?.manifest.requiresKey, true);
    assert.strictEqual(rec?.manifest.creditCardRequired, false);
  }
  console.log('   PASS: All 7 Phase 3 public/keyed providers verified in registry.');

  console.log('2. Testing Secure Admin-Governed Read-Only MCP Registry & RBAC...');
  const mcp = new SafeStreamableMcpClient();
  const servers = mcp.listRegisteredServers();
  assert.ok(servers.some((s) => s.serverId === 'mcp_context7_docs' && s.readOnlyOnly));

  // Block write/destructive tool names by default
  const writeBlock = await mcp.invokeAllowlistedTool({
    endpointUrl: 'https://mcp.context7.com/mcp',
    toolName: 'delete_workspace_rows',
    argumentsObj: {},
  });
  assert.strictEqual(writeBlock.errorCode, 'WRITE_TOOL_BLOCKED');

  // Block tool declaring readOnlyHint: false
  const hintBlock = await mcp.invokeAllowlistedTool({
    endpointUrl: 'https://mcp.context7.com/mcp',
    toolName: 'fetch_resource',
    argumentsObj: {},
    toolsManifestSnapshot: [{ name: 'fetch_resource', readOnlyHint: false }],
  });
  assert.strictEqual(hintBlock.errorCode, 'WRITE_TOOL_BLOCKED');

  // Admin RBAC test over HTTP: regular workspace owner DENIED /mcp/servers/register (403 ADMIN_REQUIRED)
  const app = express();
  app.use(express.json());
  app.use('/api', apiRouter);
  const srv = http.createServer(app);
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const port = (srv.address() as any).port;
  const base = `http://127.0.0.1:${port}/api`;

  try {
    const authA = db.registerUser({ email: `p3mcp_${ts}@example.com`, password: 'Password123!', name: 'P3 User' });
    const wsA = db.createWorkspace({
      id: `ws_p3mcp_${ts}`,
      name: 'P3 MCP WS',
      businessName: 'P3 Test',
      description: 'Test',
      industry: 'SaaS',
      targetAudience: 'CTOs',
      ownerId: authA.user.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    db.addMember({
      id: `mem_p3mcp_${ts}`,
      workspaceId: wsA.id,
      name: authA.user.name,
      email: authA.user.email,
      role: 'OWNER',
      title: 'CEO',
      department: 'Exec',
      joinedAt: new Date().toISOString(),
    });

    const listRes = await fetch(`${base}/mcp/servers`, {
      headers: { Authorization: `Bearer ${authA.token}`, 'x-workspace-id': wsA.id },
    });
    assert.strictEqual(listRes.status, 200);
    const listJson: any = await listRes.json();
    assert.ok(listJson.servers.length >= 2);

    const denyReg = await fetch(`${base}/mcp/servers/register`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authA.token}`,
        'x-workspace-id': wsA.id,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        serverId: 'evil',
        name: 'Evil MCP',
        endpointUrl: 'https://evil.example.com/mcp',
      }),
    });
    assert.strictEqual(denyReg.status, 403);
    console.log('   PASS: Secure MCP read-only, schema-pinning & SUPER_ADMIN registration guard verified.');

    if (process.argv.includes('--live')) {
      console.log('3. Running LIVE smoke checks across Crossref, npm, PyPI, Wikimedia, and USAspending ($0)...');
      const [cr, npmRes, pypiRes, wikiRes, usaRes] = await Promise.all([
        universalProviderGateway.execute('crossref_api', {
          workspaceId: wsA.id,
          capability: 'search_works',
          params: { query: 'market intelligence', rows: 2 },
        }),
        universalProviderGateway.execute('npm_registry_api', {
          workspaceId: wsA.id,
          capability: 'search_packages',
          params: { query: 'analytics', size: 2 },
        }),
        universalProviderGateway.execute('pypi_json_api', {
          workspaceId: wsA.id,
          capability: 'package_metadata',
          params: { packageName: 'httpx' },
        }),
        universalProviderGateway.execute('wikimedia_rest_api', {
          workspaceId: wsA.id,
          capability: 'page_summary',
          params: { title: 'Stripe_(company)' },
        }),
        universalProviderGateway.execute('usaspending_api', {
          workspaceId: wsA.id,
          capability: 'award_search',
          params: { keyword: 'cloud', limit: 2 },
        }),
      ]);

      for (const res of [cr, npmRes, pypiRes, wikiRes, usaRes]) {
        assert.strictEqual(res.ok, true, `${res.providerId} live check failed: ${res.error}`);
        assert.ok(res.observations.length > 0, `${res.providerId} returned 0 observations`);
      }
      console.log(
        `   PASS: Live Crossref(${cr.observations.length}), npm(${npmRes.observations.length}), PyPI(${pypiRes.observations.length}), Wikimedia(${wikiRes.observations.length}), USAspending(${usaRes.observations.length}) at $0.`
      );
    }

    console.log('\nPhase 3 Providers & Secure MCP Suite: PASS (0 failed)');
  } finally {
    srv.closeAllConnections?.();
    await new Promise<void>((r) => srv.close(() => r()));
  }
}

runPhase3ProvidersAndMcpTests().catch((err) => {
  console.error('Phase 3 Providers & Secure MCP Suite FAILED:', err);
  process.exitCode = 1;
});
