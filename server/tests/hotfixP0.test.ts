import assert from 'assert';
import http from 'http';
import express from 'express';
import { apiRouter } from '../api/routes';
import { db } from '../db/store';

async function runHotfixTests() {
  const app = express();
  app.use(express.json());
  app.use('/api', apiRouter);
  const srv = http.createServer(app);
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const port = (srv.address() as any).port;
  const base = `http://127.0.0.1:${port}/api`;

  try {
    const ts = Date.now();
    const a = db.registerUser({ email: `hf_a_${ts}@example.com`, password: 'Password123!', name: 'Hotfix A' });
    const wsA = db.createWorkspace({ id: `ws_hf_a_${ts}`, name: 'WS A', ownerId: a.user.id });

    const b = db.registerUser({ email: `hf_b_${ts}@example.com`, password: 'Password123!', name: 'Hotfix B' });
    const wsB = db.createWorkspace({ id: `ws_hf_b_${ts}`, name: 'WS B', ownerId: b.user.id });

    const jobA = db.saveResearchJob({
      id: `job_hf_${ts}`,
      workspaceId: wsA.id,
      businessName: 'Alpha Confidential',
      businessDescription: 'Private',
      campaignObjective: 'Test',
      targetAudience: 'Dev',
      competitorUrls: [],
      status: 'completed',
      progressPercent: 100,
      sourcesCount: 1,
      evidenceCount: 1,
      conflictsCount: 0,
      createdAt: new Date().toISOString(),
    });
    db.saveCampaignAsset({
      id: `asset_hf_${ts}`,
      researchJobId: jobA.id,
      workspaceId: wsA.id,
      channel: 'LINKEDIN',
      title: 'Secret Asset',
      content: { hook: 'Private', body: 'Private copy', cta: 'Test', hashtags: [] } as any,
      evidenceReferences: [],
      validationStatus: 'VALID',
      reviewStatus: 'PENDING',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const taskA = db.saveTask({
      id: `task_hf_${ts}`,
      researchJobId: jobA.id,
      workspaceId: wsA.id,
      title: 'Tenant A Task',
      description: 'Private task',
      priority: 'HIGH',
      category: 'POSITIONING',
      status: 'TODO',
      createdAt: new Date().toISOString(),
    });

    // 1. Cross-tenant IDOR blocked across all nested research endpoints & assets & tasks & admin test-mode
    const hdrB = { Authorization: `Bearer ${b.token}`, 'x-workspace-id': wsB.id };
    for (const p of [
      `/research/jobs/${jobA.id}/sources`,
      `/research/jobs/${jobA.id}/evidence`,
      `/research/jobs/${jobA.id}/conflicts`,
      `/research/jobs/${jobA.id}/assets`,
      `/research/jobs/${jobA.id}/share-links`,
      `/research/jobs/${jobA.id}/reviews`,
    ]) {
      const r = await fetch(`${base}${p}`, { headers: hdrB });
      assert.strictEqual(r.status, 404, `Cross-tenant ${p} MUST return 404`);
    }

    const spoofTaskPatch = await fetch(`${base}/tasks/${taskA.id}`, {
      method: 'PATCH',
      headers: { ...hdrB, 'Content-Type': 'application/json', 'x-demo-mode': 'true' },
      body: JSON.stringify({ title: 'Tampered' }),
    });
    assert.strictEqual(spoofTaskPatch.status, 404, 'Spoofed x-demo-mode task patch MUST be blocked');

    const assetMut = await fetch(`${base}/campaigns/missing_brief/assets/asset_hf_${ts}`, {
      method: 'PUT',
      headers: { ...hdrB, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Tampered' }),
    });
    assert.strictEqual(assetMut.status, 404, 'Cross-tenant asset mutation without brief MUST be blocked');

    const testModeRes = await fetch(`${base}/ai/test-mode`, {
      method: 'POST',
      headers: { ...hdrB, 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: true }),
    });
    assert.strictEqual(testModeRes.status, 403, 'Non-admin /ai/test-mode MUST be blocked (403)');

    // 2. Password-protected share link hash + 401 gate + unlock token + revocation
    const createShare = await fetch(`${base}/research/jobs/${jobA.id}/share`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${a.token}`, 'x-workspace-id': wsA.id, 'Content-Type': 'application/json' },
      body: JSON.stringify({ scope: 'FULL_DOSSIER', permission: 'VIEW_ONLY', passwordProtected: true, password: 'SecretShare99!' }),
    });
    assert.strictEqual(createShare.status, 200);
    const shareObj: any = await createShare.json();
    assert.strictEqual(shareObj.password, undefined, 'Share creation must NEVER return plaintext password');
    assert.strictEqual(shareObj.passwordHash, undefined, 'Share creation must NEVER expose passwordHash');

    const unauthShare = await fetch(`${base}/share/research/${shareObj.token}`);
    assert.strictEqual(unauthShare.status, 401, 'Password-protected share MUST return 401 before unlock');

    const wrongUnlock = await fetch(`${base}/share/research/${shareObj.token}/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'WrongPassword' }),
    });
    assert.strictEqual(wrongUnlock.status, 401);

    const goodUnlock = await fetch(`${base}/share/research/${shareObj.token}/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'SecretShare99!' }),
    });
    assert.strictEqual(goodUnlock.status, 200);
    const unlockJson: any = await goodUnlock.json();
    assert.ok(unlockJson.unlockToken);

    const okShare = await fetch(`${base}/share/research/${shareObj.token}`, {
      headers: { 'x-share-unlock-token': unlockJson.unlockToken },
    });
    assert.strictEqual(okShare.status, 200);

    // Tenant B cannot revoke Tenant A share link
    const crossRevoke = await fetch(`${base}/research/share-links/${shareObj.id}`, {
      method: 'DELETE',
      headers: hdrB,
    });
    assert.strictEqual(crossRevoke.status, 404);

    // Tenant A revokes cleanly -> 404 afterward
    const ownRevoke = await fetch(`${base}/research/share-links/${shareObj.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${a.token}`, 'x-workspace-id': wsA.id },
    });
    assert.strictEqual(ownRevoke.status, 200);
    const afterRevoke = await fetch(`${base}/share/research/${shareObj.token}`);
    assert.strictEqual(afterRevoke.status, 404);

    console.log('P0 Security Hotfix Regression Suite: PASS (0 failed)');
  } finally {
    srv.closeAllConnections?.();
    await new Promise<void>((r) => srv.close(() => r()));
  }
}

runHotfixTests().catch((err) => {
  console.error('P0 Hotfix Test FAILED:', err);
  process.exit(1);
});
