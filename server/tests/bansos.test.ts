import { db } from '../db/store';
import { aiGateway } from '../ai/gateway';
import { aiOrchestrator } from '../ai/orchestrator';
import { bansosProvider, BANSOS_REGISTERED_MODELS } from '../ai/providers/bansosProvider';
import { redactSecrets, maskApiKey } from '../ai/security/cryptoVault';
import { aiService } from '../ai/gemini';

export async function runBansosIntegrationSuite(options: { runLiveBenchmarks?: boolean } = {}): Promise<{
  passed: number;
  failed: number;
  results: { name: string; passed: boolean; details: string }[];
  benchmarkReports?: any[];
}> {
  await db.ensureHydrated();
  const results: { name: string; passed: boolean; details: string }[] = [];
  const assert = (name: string, cond: boolean, details: string) => {
    results.push({ name, passed: cond, details });
    if (!cond) {
      throw new Error(`BANSOS test failed [${name}]: ${details}`);
    }
  };

  // 1. Secret redaction & masking
  const fakeKey = 'sk-testSecretKey1234567890abcdEFGH';
  const redacted = redactSecrets(`Authorization failed for Bearer ${fakeKey} / token=${fakeKey}`);
  const masked = maskApiKey(fakeKey);
  assert(
    'Secret Redaction & API Key Masking',
    !redacted.includes(fakeKey) && masked.startsWith('sk-') && masked.endsWith('EFGH') && !masked.includes('1234567890'),
    `masked=${masked}, redacted="${redacted}"`
  );

  // 2. Registered model catalog count
  const registered = bansosProvider.listModelProfiles();
  assert(
    'All 6 Supplied Models Registered',
    registered.length === 6 && BANSOS_REGISTERED_MODELS.every(m => registered.some(r => r.id === m.id)),
    `models=${registered.map(m => m.id).join(', ')}`
  );

  // 3. Multi-tenant isolation on BANSOS config & BYOK storage
  const wsA = `ws_bansos_a_${Date.now()}`;
  const wsB = `ws_bansos_b_${Date.now()}`;
  db.createWorkspace({
    id: wsA,
    name: 'Bansos Tenant A',
    description: 'Tenant A',
    industry: 'SaaS',
    targetAudience: 'Founders',
    ownerId: 'usr_bansos_a',
  });
  db.createWorkspace({
    id: wsB,
    name: 'Bansos Tenant B',
    description: 'Tenant B',
    industry: 'Fintech',
    targetAudience: 'CFOs',
    ownerId: 'usr_bansos_b',
  });

  bansosProvider.updateConfig(wsA, {
    enabled: true,
    preferredModel: 'kimi-k3.1-pro',
    modelPriority: ['kimi-k3.1-pro', 'qwen4-max', 'claude-fable-5.2', 'glm-5.4', 'deepseek-v4.1-flash-1017', 'gpt-6.2-astra'],
  });
  bansosProvider.updateConfig(wsB, { enabled: false, preferredModel: 'qwen4-max' });

  const cfgA = bansosProvider.getConfig(wsA);
  const cfgB = bansosProvider.getConfig(wsB);
  assert(
    'Workspace Config Isolation',
    cfgA.enabled === true && cfgA.preferredModel === 'kimi-k3.1-pro' && cfgB.enabled === false && cfgB.preferredModel === 'qwen4-max',
    `wsA=(enabled=${cfgA.enabled}, pref=${cfgA.preferredModel}), wsB=(enabled=${cfgB.enabled}, pref=${cfgB.preferredModel})`
  );

  // 4. Circuit breaker trip & automatic half-open recovery
  const testModelId = 'gpt-6.2-astra';
  bansosProvider.recordModelFailure(testModelId, 'RATE_LIMIT', 'Simulated 429 rate limit', 150);
  const trippedProfile = bansosProvider.getModelProfile(testModelId);
  const chainWithOpenCircuit = bansosProvider.getCandidateChainForTask(wsA, 'CONFLICT_ANALYSIS');
  assert(
    'Rate-Limit Trips Circuit Breaker & Bypasses Model',
    trippedProfile.circuitState === 'OPEN' && !chainWithOpenCircuit.includes(testModelId),
    `circuitState=${trippedProfile.circuitState}, chain=${chainWithOpenCircuit.join(',')}`
  );

  // Reset back cleanly and test TIMEOUT & INVALID_RESPONSE circuit opening
  bansosProvider.resetConfig(wsA);
  bansosProvider.recordModelFailure(testModelId, 'TIMEOUT', 'Simulated 35000ms timeout', 35000);
  bansosProvider.recordModelFailure(testModelId, 'INVALID_RESPONSE', 'Simulated malformed JSON', 400);
  assert(
    'Timeout + Invalid Response Trips Circuit Breaker',
    bansosProvider.getModelProfile(testModelId).circuitState === 'OPEN',
    `circuitState=${bansosProvider.getModelProfile(testModelId).circuitState}`
  );
  bansosProvider.resetConfig(wsA);

  // 5. Simulated Orchestrator Failover (rate limit failure injection on first model -> fallback succeeds)
  aiOrchestrator.setTestMode(true, 'RATE_LIMIT');
  let failoverResult: any;
  try {
    failoverResult = await aiOrchestrator.orchestrateStructured<{ ok: boolean }>(
      {
        taskType: 'VALIDATION',
        prompt: 'Respond with JSON: {"ok": true}',
        workspaceId: wsB, // BANSOS disabled on wsB so existing providers / heuristic respond fast & cleanly
        timeoutPerModelMs: 4000,
      },
      () => ({ ok: true })
    );
  } finally {
    aiOrchestrator.setTestMode(false);
  }
  assert(
    'Simulated Failure Injection Triggers Clean Failover',
    failoverResult.success && failoverResult.fallbackChainUsed.length >= 2 && failoverResult.fallbackUsed,
    `usedProvider=${failoverResult.usedProvider}, usedModel=${failoverResult.usedModel}, chain=${failoverResult.fallbackChainUsed.join(' -> ')}`
  );

  // 6. Real Live BANSOS.GRATIS verification (when env BANSOS_API_KEY is present and requested)
  let benchmarkReports: any[] | undefined;
  if (options.runLiveBenchmarks && bansosProvider.isConfigured(wsA)) {
    benchmarkReports = await bansosProvider.evaluateAllModels(wsA);
    const passedModels = benchmarkReports.filter(r => r.operational).map(r => r.modelId);
    assert(
      'Live Benchmark Tests All 6 Registered BANSOS Models',
      benchmarkReports.length === 6 && passedModels.length >= 4,
      `Passed ${passedModels.length}/6: [${passedModels.join(', ')}]`
    );

    // Execute real end-to-end Evidence Extraction & Intelligence Synthesis via BANSOS
    bansosProvider.updateConfig(wsA, { enabled: true, preferredModel: 'qwen4-max' });
    db.updateWorkspaceAIConfig(wsA, { mode: 'MANAGED', activeProvider: 'BANSOS', activeModel: 'qwen4-max' });

    const extracted = await aiService.extractEvidence({
      sourceTitle: 'Acme Pricing Page',
      sourceUrl: 'https://acme.example.com/pricing',
      rawText: 'Acme Cloud Pro tier costs $79 per seat/month and includes SOC-2 compliance, audit logs, and custom SSO. Starter is $29/month.',
      businessContext: 'FlowPulse: Automated B2B revenue intelligence platform targeting mid-market RevOps teams.',
      workspaceId: wsA,
    });
    assert(
      'Real Research Extraction via BANSOS Router',
      Array.isArray(extracted) && extracted.length >= 1,
      `extracted=${extracted.length} claims, sample="${extracted[0]?.claim || ''}"`
    );

    const brief = await aiService.generateCampaignStrategy({
      businessName: 'FlowPulse',
      businessDescription: 'Automated B2B revenue intelligence platform',
      campaignObjective: 'Capture mid-market switchers from legacy tools',
      targetAudience: 'RevOps Leaders',
      intelligence: {
        competitiveLandscape: 'Competitors raised Pro pricing to $79/seat.',
        audienceSignals: ['Buyers want fast self-serve trials'],
        messagingPatterns: ['Zero hidden fees'],
        positioningGaps: ['Legacy vendors gate pricing behind calls'],
        marketOpportunities: [{ id: 'opp1', title: 'Transparent Switcher', description: 'Self-serve sandbox', impact: 'HIGH', recommendedAction: 'Launch comparison page', evidenceIds: [] }],
        potentialDifferentiators: ['Instant sandbox'],
        findings: [{ id: 'f1', category: 'Pricing', title: 'Price hike', statement: 'Pro tier costs $79/mo', type: 'COMPETITIVE', confidence: 'HIGH', evidenceIds: [] }],
        risks: ['Price wars'],
      },
      evidenceList: [
        {
          id: 'ev_real_1',
          researchJobId: 'j_bansos',
          workspaceId: wsA,
          sourceId: 's1',
          category: 'Pricing',
          claim: 'Acme Pro tier costs $79/month per seat with SOC-2.',
          supportingText: 'Acme Cloud Pro tier costs $79 per seat/month.',
          sourceUrl: 'https://acme.example.com/pricing',
          sourceTitle: 'Acme Pricing',
          retrievedAt: new Date().toISOString(),
          evidenceType: 'PRICING',
          confidence: 'HIGH',
        },
      ],
      workspaceId: wsA,
    });
    assert(
      'Real Campaign Strategy Generation via BANSOS Router',
      Boolean(brief && (brief.campaignAngle || brief.primaryMessage)),
      `angle="${brief?.campaignAngle?.slice(0, 80) || ''}"`
    );

    const usageSummary = bansosProvider.getUsageSummary(wsA);
    assert(
      'Token Usage & Quota Ledger Recorded Live Requests',
      usageSummary.workspaceWeeklyTokensUsed > 0 && usageSummary.requestsSucceeded >= 2,
      `tokensUsed=${usageSummary.workspaceWeeklyTokensUsed}, ok=${usageSummary.requestsSucceeded}`
    );

    // Check BYOK encrypted save masking through AIGateway (never leaking key)
    const savedByok = await aiGateway.saveKey(wsA, 'BANSOS', process.env.BANSOS_API_KEY!, 'qwen4-max');
    const listedKeys = aiGateway.listKeys(wsA);
    assert(
      'Encrypted BYOK Save & Masked Return (Zero Plaintext Leak)',
      savedByok.isValidated && !listedKeys.some(k => JSON.stringify(k).includes(process.env.BANSOS_API_KEY!)),
      `mask=${savedByok.keyMask}`
    );
    aiGateway.deleteKey(wsA, 'BANSOS');
  }

  return {
    passed: results.filter(r => r.passed).length,
    failed: results.filter(r => !r.passed).length,
    results,
    benchmarkReports,
  };
}
