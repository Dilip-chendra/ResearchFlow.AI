import 'dotenv/config';
import { db } from '../server/db/store';
import { neonAdapter } from '../server/db/neonAdapter';
import { ResearchJob, ResearchSource, Evidence, CampaignBrief, CampaignAsset, ExecutionTask, UserSubscription, BYOKKeyRecord } from '../server/types';

async function runDomainPersistenceTest() {
  console.log('--- STARTING NEON DOMAIN PERSISTENCE & COLD-START VERIFICATION ---');

  if (!neonAdapter.isAvailable()) {
    console.error('FAIL: Neon database adapter is not available. Check DATABASE_URL');
    process.exit(1);
  }

  // 1. Ensure Schema
  console.log('1. Ensuring schema...');
  await neonAdapter.ensureSchema();
  console.log('  Schema verified.');

  const testId = `test_${Date.now()}`;
  const wsId = `ws_${testId}`;

  // 2. Create Domain Entities
  console.log('2. Creating domain entities...');
  const testJob: ResearchJob = {
    id: `job_${testId}`,
    workspaceId: wsId,
    businessName: 'Global AI Corp',
    businessDescription: 'Autonomous decision intelligence',
    campaignObjective: 'Acquire 500 enterprise customers',
    targetAudience: 'Chief Product Officers',
    competitorUrls: ['https://example.com/competitor'],
    status: 'completed',
    progressPercent: 100,
    sourcesCount: 1,
    evidenceCount: 1,
    conflictsCount: 0,
    createdAt: new Date().toISOString(),
  };
  db.saveResearchJob(testJob);

  const testSource: ResearchSource = {
    id: `src_${testId}`,
    jobId: testJob.id,
    workspaceId: wsId,
    url: 'https://example.com/competitor',
    title: 'Competitor Platform',
    status: 'completed',
    retrievedAt: new Date().toISOString(),
    isCompetitor: true,
  };
  db.saveSource(testSource);

  const testEvidence: Evidence = {
    id: `evi_${testId}`,
    researchJobId: testJob.id,
    workspaceId: wsId,
    sourceId: testSource.id,
    category: 'MARKET_OFFERING',
    claim: 'Competitor prices enterprise at $999/mo',
    supportingText: 'Enterprise plan starts at $999 monthly.',
    sourceUrl: testSource.url,
    sourceTitle: testSource.title,
    retrievedAt: new Date().toISOString(),
    evidenceType: 'PRICING',
    confidence: 'HIGH',
  };
  db.saveEvidence(testEvidence);

  const testBrief: CampaignBrief = {
    id: `brief_${testId}`,
    researchJobId: testJob.id,
    workspaceId: wsId,
    campaignAngle: 'Transparent Value vs Blackbox Pricing',
    primaryMessage: 'Predictable ROI with zero lock-in',
    positioning: 'Enterprise Decision Intelligence',
    targetAudience: 'CPOs',
    executiveSummary: 'Differentiate on speed and transparency.',
    channels: ['LINKEDIN', 'EMAIL'],
    evidenceReferences: [{ claim: testEvidence.claim, sourceUrl: testSource.url }],
    generatedAt: new Date().toISOString(),
  };
  db.saveCampaignBrief(testBrief);

  const testTask: ExecutionTask = {
    id: `task_${testId}`,
    researchJobId: testJob.id,
    workspaceId: wsId,
    title: 'Deploy comparison landing page',
    channel: 'SEO',
    status: 'PENDING',
    priority: 'HIGH',
    createdAt: new Date().toISOString(),
  };
  db.saveTask(testTask);

  const testSub: UserSubscription = {
    id: `sub_${testId}`,
    workspaceId: wsId,
    userId: `usr_${testId}`,
    planId: 'pro',
    tier: 'PRO',
    aiMode: 'MANAGED',
    interval: 'MONTHLY',
    status: 'ACTIVE',
    currentPeriodStart: new Date().toISOString(),
    currentPeriodEnd: new Date(Date.now() + 30 * 86400000).toISOString(),
    cancelAtPeriodEnd: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  db.setSubscription(testSub);

  console.log('  Entities created and saved to db & Neon.');

  // Give async Neon writes 500ms to settle
  await new Promise(r => setTimeout(r, 600));

  // 3. Clear In-Memory Maps to simulate serverless cold start
  console.log('3. Simulating serverless cold-start container: wiping in-memory maps...');
  (db as any).researchJobs.delete(testJob.id);
  (db as any).sources.delete(testSource.id);
  (db as any).evidence.delete(testEvidence.id);
  (db as any).campaignBriefs.delete(testBrief.id);
  (db as any).tasks.delete(testTask.id);
  (db as any).subscriptions.delete(wsId);

  if (db.getResearchJob(testJob.id)) {
    console.error('FAIL: Job still in memory before hydration!');
    process.exit(1);
  }
  console.log('  Memory cache evicted successfully. Container is cold.');

  // 4. Hydrate from Neon
  console.log('4. Rehydrating from Neon PostgreSQL...');
  await db.hydrateFromNeon();

  // 5. Verify Rehydrated Domain Entities
  console.log('5. Verifying rehydrated entities...');
  const rehydratedJob = db.getResearchJob(testJob.id);
  if (!rehydratedJob || rehydratedJob.businessName !== testJob.businessName) {
    console.error('FAIL: Research job failed to rehydrate from Neon!', rehydratedJob);
    process.exit(1);
  }
  console.log('  Job rehydrated:', rehydratedJob.id, rehydratedJob.businessName);

  const rehydratedSource = db.getSource(testSource.id);
  if (!rehydratedSource || rehydratedSource.url !== testSource.url) {
    console.error('FAIL: Source failed to rehydrate from Neon!', rehydratedSource);
    process.exit(1);
  }
  console.log('  Source rehydrated:', rehydratedSource.id, rehydratedSource.url);

  const rehydratedEvidence = db.getEvidence(testEvidence.id);
  if (!rehydratedEvidence || rehydratedEvidence.claim !== testEvidence.claim) {
    console.error('FAIL: Evidence failed to rehydrate from Neon!', rehydratedEvidence);
    process.exit(1);
  }
  console.log('  Evidence rehydrated:', rehydratedEvidence.id, rehydratedEvidence.claim);

  const rehydratedBrief = db.getCampaignBrief(testBrief.id);
  if (!rehydratedBrief || rehydratedBrief.campaignAngle !== testBrief.campaignAngle) {
    console.error('FAIL: Campaign brief failed to rehydrate from Neon!', rehydratedBrief);
    process.exit(1);
  }
  console.log('  Campaign brief rehydrated:', rehydratedBrief.id, rehydratedBrief.campaignAngle);

  const rehydratedTask = db.getTask(testTask.id);
  if (!rehydratedTask || rehydratedTask.title !== testTask.title) {
    console.error('FAIL: Task failed to rehydrate from Neon!', rehydratedTask);
    process.exit(1);
  }
  console.log('  Task rehydrated:', rehydratedTask.id, rehydratedTask.title);

  const rehydratedSub = db.getSubscription(wsId);
  if (!rehydratedSub || rehydratedSub.tier !== 'PRO') {
    console.error('FAIL: Subscription failed to rehydrate from Neon!', rehydratedSub);
    process.exit(1);
  }
  console.log('  Subscription rehydrated:', rehydratedSub.workspaceId, rehydratedSub.tier);

  // Clean up test records in background
  console.log('6. Cleaning up test records from Neon...');
  const sql = (neonAdapter as any).sql;
  if (sql) {
    await sql`DELETE FROM app_research_jobs WHERE id = ${testJob.id}`;
    await sql`DELETE FROM app_sources WHERE id = ${testSource.id}`;
    await sql`DELETE FROM app_evidence WHERE id = ${testEvidence.id}`;
    await sql`DELETE FROM app_campaign_briefs WHERE id = ${testBrief.id}`;
    await sql`DELETE FROM app_execution_tasks WHERE id = ${testTask.id}`;
    await sql`DELETE FROM app_user_subscriptions WHERE user_id = ${testSub.userId}`;
  }

  console.log('\n=================================================================');
  console.log('ALL NEON DOMAIN PERSISTENCE & COLD-START TESTS PASSED 100%!');
  console.log('=================================================================\n');
}

runDomainPersistenceTest().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
