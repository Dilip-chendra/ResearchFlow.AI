/**
 * Hosted Verification Runner (Cloudflare Pages + Render Web Service + Neon PostgreSQL)
 * Usage:
 *   $env:BETA_FRONTEND_URL="https://researchflow-ai.pages.dev"
 *   $env:BETA_BACKEND_URL="https://researchflow-ai-api.onrender.com"
 *   $env:BETA_INVITE_CODE="<your-beta-invite-code>"
 *   node scripts/hosted-smoke-verify.mjs
 */
import assert from 'assert';

const FRONTEND = String(process.env.BETA_FRONTEND_URL || '').trim().replace(/\/+$/, '');
const BACKEND = String(process.env.BETA_BACKEND_URL || '').trim().replace(/\/+$/, '');
const INVITE = String(process.env.BETA_INVITE_CODE || '').trim();

if (!FRONTEND || !BACKEND) {
  console.error('Set BETA_FRONTEND_URL and BETA_BACKEND_URL before executing hosted smoke checks.');
  process.exit(1);
}

async function timedFetch(url, init) {
  const t0 = performance.now();
  const res = await fetch(url, init);
  const ms = Math.round(performance.now() - t0);
  return { res, ms };
}

async function main() {
  console.log(`Checking hosted Cloudflare Pages (${FRONTEND}) & Render (${BACKEND})...`);

  const land = await timedFetch(`${FRONTEND}/`);
  assert.strictEqual(land.res.status, 200, 'Frontend root must return 200');

  // Same-origin proxy health check (tolerates Render Free cold wake)
  const coldHealth = await timedFetch(`${FRONTEND}/api/health`);
  assert.strictEqual(coldHealth.res.status, 200, 'Proxied /api/health must return 200');
  const warmHealth = await timedFetch(`${FRONTEND}/api/health`);
  assert.strictEqual(warmHealth.res.status, 200, 'Warm proxied /api/health must return 200');

  // Strict CORS rejection check on direct Render backend
  const corsReject = await fetch(`${BACKEND}/api/health`, {
    method: 'OPTIONS',
    headers: { Origin: 'https://unauthorized-origin.example' },
  });
  assert.strictEqual(corsReject.status, 403, 'Direct Render backend must reject unlisted CORS origins');

  // Server-side invite enforcement check
  const ts = Date.now();
  const betaStatus = await (await fetch(`${FRONTEND}/api/auth/beta-status`)).json();
  if (betaStatus.inviteOnly) {
    const blocked = await fetch(`${FRONTEND}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: `smoke_blocked_${ts}@example.com`, password: 'Password123!', name: 'Blocked' }),
    });
    assert.strictEqual(blocked.status, 403, 'Signup without valid invite code must fail 403 on server');
  }

  // Full User A lifecycle via same-origin Cloudflare Proxy
  const sA = await timedFetch(`${FRONTEND}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: `hosted_a_${ts}@example.com`,
      password: 'Password123!',
      name: 'Hosted Smoke A',
      ...(INVITE ? { inviteCode: INVITE } : {}),
    }),
  });
  assert.strictEqual(sA.res.status, 200, 'Invited signup A must succeed');
  const aJson = await sA.res.json();
  const hdrA = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${aJson.token}`,
    'x-workspace-id': aJson.activeWorkspaceId,
  };

  const ov = await timedFetch(`${FRONTEND}/api/overview/summary`, { headers: hdrA });
  assert.strictEqual(ov.res.status, 200, 'Overview summary must return 200');

  // Watchlist + Copilot + Decision + Report + Closed-Beta Billing Check
  const wRes = await fetch(`${FRONTEND}/api/bi/watchlists`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({ targetType: 'COMPETITOR', label: 'Linear' }),
  });
  assert.strictEqual(wRes.status, 200);

  const copilot = await timedFetch(`${FRONTEND}/api/bi/query`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({ query: 'What verified evidence exists right now?' }),
  });
  assert.strictEqual(copilot.res.status, 200);

  const decRes = await fetch(`${FRONTEND}/api/bi/decisions`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({
      title: 'Validate Hosted Smoke Flow',
      rationale: 'Verify decision to task conversion on hosted Neon',
      targetOutcome: 'Task visible in workspace',
      createTask: true,
    }),
  });
  assert.strictEqual(decRes.status, 200);

  const rep = await fetch(`${FRONTEND}/api/bi/reports/EXECUTIVE_BRIEF`, { headers: hdrA });
  assert.strictEqual(rep.status, 200);

  const paid = await fetch(`${FRONTEND}/api/billing/create-order`, {
    method: 'POST',
    headers: hdrA,
    body: JSON.stringify({ planId: 'pro_managed', interval: 'MONTHLY' }),
  });
  assert.strictEqual(paid.status, 503, 'Paid upgrades must stay blocked (503) in Closed Beta');

  // Self-service account deletion & session revocation cleanup
  const del = await fetch(`${FRONTEND}/api/auth/account`, { method: 'DELETE', headers: hdrA });
  assert.strictEqual(del.status, 200, 'Self-service account deletion must succeed');
  const postDel = await fetch(`${FRONTEND}/api/auth/me`, { headers: hdrA });
  assert.strictEqual(postDel.status, 401, 'Token must be rejected (401) immediately after deletion');

  console.log(JSON.stringify({
    status: 'HOSTED_SMOKE_PASS',
    landingMs: land.ms,
    coldHealthMs: coldHealth.ms,
    warmHealthMs: warmHealth.ms,
    signupMs: sA.ms,
    overviewMs: ov.ms,
    copilotMs: copilot.ms,
  }, null, 2));
}

main().catch((err) => {
  console.error('Hosted Smoke Check FAILED:', err?.message || err);
  process.exit(1);
});
