import 'dotenv/config';
import { db } from '../server/db/store';
import { signalMonitoringService } from '../server/services/signalMonitoringService';

async function runTest() {
  console.log('--- STARTING SIGNAL MONITORING & CHANGE DETECTION VERIFICATION ---');

  const wsId = 'ws_test_signals';

  // 1. Test Noise Filtering (whitespace / copyright)
  console.log('1. Testing noise filtering...');
  const noiseResult = signalMonitoringService.evaluateChange({
    workspaceId: wsId,
    sourceUrl: 'https://competitor.com',
    sourceTitle: 'Competitor Platform',
    category: 'MARKET_OFFERING',
    previousSnippet: 'Acme SaaS is the premier tool. Copyright 2025 All rights reserved.',
    currentSnippet: 'Acme SaaS is the premier tool. Copyright 2026 All rights reserved.',
  });

  if (noiseResult.hasMeaningfulChange) {
    console.error('FAIL: Cosmetic noise should have been filtered out!');
    process.exit(1);
  }
  console.log('  Noise filtering passed: trivial copyright updates correctly ignored.');

  // 2. Test Critical Pricing Shift Detection
  console.log('2. Testing critical pricing shift detection...');
  const pricingResult = signalMonitoringService.evaluateChange({
    workspaceId: wsId,
    sourceUrl: 'https://competitor.com/pricing',
    sourceTitle: 'Competitor Pricing',
    category: 'MARKET_OFFERING',
    previousSnippet: 'Starter plan starts at $49/mo with 5 seats included.',
    currentSnippet: 'Starter plan starts at $99/mo with 5 seats included.',
  });

  if (!pricingResult.hasMeaningfulChange || !pricingResult.changeItem) {
    console.error('FAIL: Critical pricing shift was not detected!');
    process.exit(1);
  }

  if (pricingResult.changeItem.significance !== 'CRITICAL' || pricingResult.changeItem.changeType !== 'PRICING') {
    console.error('FAIL: Wrong classification for pricing shift!', pricingResult.changeItem);
    process.exit(1);
  }
  console.log('  Critical pricing shift correctly detected and classified:', pricingResult.changeItem.changeDescription);

  // 3. Test Enterprise Security Pivot Detection
  console.log('3. Testing upmarket positioning shift detection...');
  const enterpriseResult = signalMonitoringService.evaluateChange({
    workspaceId: wsId,
    sourceUrl: 'https://competitor.com/enterprise',
    sourceTitle: 'Competitor Enterprise',
    category: 'POSITIONING',
    previousSnippet: 'Built for fast growing startups and small dev teams.',
    currentSnippet: 'Enterprise grade infrastructure with SOC-2 Type II, HIPAA compliance, and Okta SAML SSO.',
  });

  if (!enterpriseResult.hasMeaningfulChange || !enterpriseResult.changeItem) {
    console.error('FAIL: Upmarket positioning shift was not detected!');
    process.exit(1);
  }

  if (enterpriseResult.changeItem.significance !== 'HIGH' || enterpriseResult.changeItem.changeType !== 'POSITIONING') {
    console.error('FAIL: Wrong classification for enterprise shift!', enterpriseResult.changeItem);
    process.exit(1);
  }
  console.log('  Enterprise positioning shift correctly detected:', enterpriseResult.changeItem.changeDescription);

  // 4. Test Notification Emission
  console.log('4. Verifying notification generation...');
  const notifs = db.listNotifications(wsId);
  if (notifs.length < 2) {
    console.error('FAIL: Expected at least 2 notifications for High/Critical signals, found:', notifs.length);
    process.exit(1);
  }
  console.log('  Notifications confirmed generated in notification center.');

  console.log('\n======================================================');
  console.log('ALL SIGNAL MONITORING & RADAR TESTS PASSED! 100%');
  console.log('======================================================\n');
}

runTest().catch(err => {
  console.error('Test execution error:', err);
  process.exit(1);
});
