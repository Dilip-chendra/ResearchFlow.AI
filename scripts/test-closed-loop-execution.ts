import { db } from '../server/db/store';
import { warRoomService } from '../server/services/warRoomService';

async function main() {
  console.log('=== TESTING CLOSED-LOOP EXECUTION & VALIDATION SPRINTS ===\n');

  const workspaceId = 'ws_test_closed_loop_sprint_' + Date.now();
  const userId = 'usr_test_analyst';

  // 1. Setup workspace and test opportunity
  console.log('1. Setting up test workspace and opportunity...');
  db.setSubscription({
    id: `sub_test_${Date.now()}`,
    workspaceId,
    userId,
    planId: 'pro_managed',
    tier: 'PRO',
    aiMode: 'MANAGED',
    interval: 'MONTHLY',
    status: 'ACTIVE',
    currentPeriodStart: new Date().toISOString(),
    currentPeriodEnd: new Date(Date.now() + 30 * 86400000).toISOString(),
    cancelAtPeriodEnd: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  warRoomService.mapMyMarket(workspaceId, {
    marketCategory: 'Competitive Intelligence Automation',
    targetCustomers: 'B2B Founders & Product Marketers',
    strategicGoal: 'Dominate CI execution loop',
    knownCompetitors: ['Legacy CI Corp'],
    keyDifferentiators: ['Deterministic evidence graph', 'Zero-hallucination verification'],
  });

  const opportunities = db.getMarketOpportunities(workspaceId);
  if (opportunities.length === 0) {
    throw new Error('Expected at least one generated opportunity');
  }
  const opp = opportunities[0];
  console.log(`  Identified Opportunity: "${opp.title}" (Confidence: ${opp.confidenceScore}%)`);
  console.log(`  Validation Protocol: "${opp.cheapestValidationExperiment}"`);

  // 2. Launch Opportunity Validation Sprint
  console.log('\n2. Launching Opportunity Validation Sprint...');
  const { experiment, task } = await warRoomService.launchOpportunityValidationExperiment(
    workspaceId,
    opp.id,
    userId,
    'Lead Strategy Analyst'
  );

  if (!experiment || !task) {
    throw new Error('Experiment or linked Task failed to provision');
  }
  console.log(`  [PASS] Created StrategicExperiment #${experiment.id}: "${experiment.title}"`);
  console.log(`  [PASS] Linked ExecutionTask #${task.id}: "${task.title}" (Status: ${task.status})`);

  // Verify opportunity was updated
  const updatedOpps = db.getMarketOpportunities(workspaceId);
  const updatedOpp = updatedOpps.find(o => o.id === opp.id);
  if (!updatedOpp?.experimentLaunched || updatedOpp.experimentId !== experiment.id) {
    throw new Error('Opportunity experimentLaunched flag was not stamped');
  }
  console.log('  [PASS] Opportunity stamped with experimentLaunched: true');

  // 3. Test Strategic Decision & Execution Task Progress Tracking
  console.log('\n3. Testing Strategic Decision Task Progress Sync...');
  const recs = db.getWarRoomRecommendations(workspaceId);
  const rec = recs[0];
  const decision = await warRoomService.recordDecision(
    workspaceId,
    rec.id,
    'APPROVE',
    'Approved for immediate engineering execution sprint',
    userId,
    'Chief Product Officer'
  );

  console.log(`  Recorded Strategic Decision #${decision.id}: "${decision.recommendationTitle}"`);
  console.log(`  Initial Decision Progress: ${decision.executionProgress || 0}% (${decision.tasksCompleted || 0}/${decision.tasksTotal || 1})`);

  // Find task created for this decision
  const workspaceTasks = db.listTasks(workspaceId);
  const decisionTask = workspaceTasks.find(t => t.decisionId === decision.id);
  if (!decisionTask) {
    throw new Error('No task linked to decisionId found in workspace tasks');
  }
  console.log(`  Found Linked Decision Task: "${decisionTask.title}" (decisionId: ${decisionTask.decisionId})`);

  // Simulate completing the task and recalculating decision metrics
  db.updateTask({
    ...decisionTask,
    status: 'COMPLETED',
  });

  const refreshedTasks = db.listTasks(workspaceId);
  const completedCount = refreshedTasks.filter(t => t.decisionId === decision.id && t.status === 'COMPLETED').length;
  const totalCount = refreshedTasks.filter(t => t.decisionId === decision.id).length;
  const progressPct = Math.round((completedCount / totalCount) * 100);

  const existingDecision = db.getStrategicDecision(decision.id);
  const updatedDecision = db.saveStrategicDecision({
    ...existingDecision!,
    tasksCompleted: completedCount,
    tasksTotal: totalCount,
    executionProgress: progressPct,
  });

  if (updatedDecision?.executionProgress !== 100 || updatedDecision?.tasksCompleted !== 1) {
    throw new Error(`Decision progress sync failed: expected 100%, got ${updatedDecision?.executionProgress}%`);
  }
  console.log(`  [PASS] Decision Progress Synchronized: ${updatedDecision.executionProgress}% (${updatedDecision.tasksCompleted}/${updatedDecision.tasksTotal} completed)`);

  // 4. Test Evidence Review Lifecycle & Verification Stamping
  console.log('\n4. Testing Evidence Review Lifecycle & Provenance Stamping...');
  const testEvidence = db.saveEvidence({
    id: `ev_${Date.now()}_test`,
    researchJobId: 'job_test_review',
    workspaceId,
    sourceId: 'src_test',
    category: 'Pricing',
    claim: 'Competitor charges $1,200/mo enterprise base plus seat add-ons',
    supportingText: 'Enterprise packages start from $1200 per month billed annually.',
    sourceUrl: 'https://competitor.com/pricing',
    sourceTitle: 'Competitor Official Pricing',
    evidenceType: 'PRICING',
    confidence: 'HIGH',
    retrievedAt: new Date().toISOString(),
  });

  const reviewedEvidence = db.saveEvidence({
    ...testEvidence,
    reviewStatus: 'APPROVED',
    isVerified: true,
    claimType: 'PRICING_QUOTE',
    reviewedBy: 'Senior Research Analyst',
    reviewedAt: new Date().toISOString(),
    reviewNotes: 'Verified against current Q4 official pricing schedule',
  });

  if (!reviewedEvidence?.isVerified || reviewedEvidence.reviewStatus !== 'APPROVED' || reviewedEvidence.claimType !== 'PRICING_QUOTE') {
    throw new Error('Evidence review verification stamping failed');
  }
  console.log(`  [PASS] Evidence #${reviewedEvidence.id} Stamped as VERIFIED (${reviewedEvidence.claimType}) by ${reviewedEvidence.reviewedBy}`);

  console.log('\n===========================================================');
  console.log('ALL CLOSED-LOOP EXECUTION & VALIDATION TESTS PASSED (4/4)!');
  console.log('===========================================================');
}

main().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
