import { db } from '../db/store';
import { aiOrchestrator } from '../ai/orchestrator';
import {
  dlNewProvider,
  DL_NEW_DEFAULT_MODEL,
  DL_NEW_MODELS,
  computeNextMondayUtcResetIso,
  stripDlNewPlanNotice,
} from '../ai/providers/dlNewProvider';
import { maskApiKey, redactSecrets } from '../ai/security/cryptoVault';

export async function runDlNewIntegrationSuite(options: { runLive?: boolean } = {}): Promise<{
  passed: number;
  failed: number;
  results: { name: string; passed: boolean; details: string }[];
}> {
  await db.ensureHydrated();
  const results: { name: string; passed: boolean; details: string }[] = [];
  const assert = (name: string, cond: boolean, details: string) => {
    results.push({ name, passed: cond, details });
    if (!cond) {
      throw new Error(`dl.new test failed [${name}]: ${details}`);
    }
  };

  // 1. Secret redaction & dl_sk masking
  const fakeKey = 'dl_sk_testSecret1234567890_abcDEF_end99';
  const redacted = redactSecrets(`Bearer ${fakeKey} failed; raw=${fakeKey}`);
  const masked = maskApiKey(fakeKey);
  assert(
    'dl_sk_ Secret Redaction & Key Masking',
    !redacted.includes(fakeKey) && masked.startsWith('dl_sk_') && masked.endsWith('nd99') && !masked.includes('testSecret'),
    `masked=${masked}, redacted="${redacted}"`
  );

  // 2. Model catalog registration & default model
  const models = dlNewProvider.getModels();
  const expectedIds = [
    'deepseek/deepseek-v4.1-flash-1017',
    'moonshotai/kimi-k3.1-pro',
    'z-ai/glm-5.3-flash',
    'tencent/hy4-flash',
  ];
  assert(
    'All 4 dl.new Models Registered & DeepSeek Default',
    models.length === 4 &&
      DL_NEW_DEFAULT_MODEL === 'deepseek/deepseek-v4.1-flash-1017' &&
      expectedIds.every(id => DL_NEW_MODELS.some(m => m.id === id)) &&
      models.find(m => m.id === DL_NEW_DEFAULT_MODEL)?.isDefault === true,
    `models=${models.map(m => m.id).join(', ')}`
  );

  // 3. Monday 00:00 UTC reset computation across week days
  const sunReset = computeNextMondayUtcResetIso(new Date('2026-12-06T12:30:00Z')); // Sunday -> Dec 7 00:00Z
  const monReset = computeNextMondayUtcResetIso(new Date('2026-12-07T08:00:00Z')); // Monday -> Dec 14 00:00Z
  const wedReset = computeNextMondayUtcResetIso(new Date('2026-12-09T18:00:00Z')); // Wednesday -> Dec 14 00:00Z
  assert(
    'Next Monday 00:00 UTC Reset Calculation',
    sunReset === '2026-12-07T00:00:00.000Z' &&
      monReset === '2026-12-14T00:00:00.000Z' &&
      wedReset === '2026-12-14T00:00:00.000Z',
    `sun=${sunReset}, mon=${monReset}, wed=${wedReset}`
  );

  // 4. Plan notice stripper keeps JSON clean while capturing upstream notice
  const sample = '[dl.new] Kimi K3.1 isn\'t on the Free plan. Now using DeepSeek V4.1 Flash.\n\n{"ok":true,"val":42}';
  const stripped = stripDlNewPlanNotice(sample);
  assert(
    'Strip Plan Notice Without Corrupting JSON',
    Boolean(stripped.planNotice?.includes('[dl.new]')) && stripped.cleanText.trim() === '{"ok":true,"val":42}',
    `notice="${stripped.planNotice}", clean="${stripped.cleanText}"`
  );

  // 5. Weekly HTTP 429 pause state & automatic failover selection
  dlNewProvider.clearWeeklyPause();
  const wsId = `ws_dlnew_test_${Date.now()}`;
  db.createWorkspace({
    id: wsId,
    name: 'dl.new QA Workspace',
    description: 'QA Tenant',
    industry: 'AI',
    targetAudience: 'Engineers',
    ownerId: 'usr_dlnew_qa',
  });

  if (dlNewProvider.isConfigured(wsId)) {
    const pause = dlNewProvider.markModelWeeklyPaused(DL_NEW_DEFAULT_MODEL);
    const chain = dlNewProvider.getCandidateChainForTask(wsId, 'RESEARCH_EXTRACTION', DL_NEW_DEFAULT_MODEL);
    const blockedRes = await dlNewProvider.generateText(DL_NEW_DEFAULT_MODEL, {
      taskType: 'VALIDATION',
      prompt: 'hi',
      workspaceId: wsId,
    });
    dlNewProvider.clearWeeklyPause(DL_NEW_DEFAULT_MODEL);

    assert(
      'Weekly 429 Pause Skips Model & Fails Over Cleanly',
      pause.paused === true &&
        pause.message.includes('Monday 00:00 UTC') &&
        !chain.includes(DL_NEW_DEFAULT_MODEL) &&
        chain.length === 3 &&
        !blockedRes.success &&
        blockedRes.failureCategory === 'RATE_LIMIT',
      `chainAfterPause=[${chain.join(',')}], msg="${blockedRes.errorMessage}"`
    );
  }

  // 6. Live API check across all 4 models + SSE stream when DL_NEW_API_KEY is available
  if (options.runLive && dlNewProvider.isConfigured(wsId)) {
    const health = await dlNewProvider.healthCheck(undefined, DL_NEW_DEFAULT_MODEL);
    assert(
      'Live dl.new Default Model Health Check',
      health.healthy === true,
      `healthy=${health.healthy}, latency=${health.latencyMs}ms, err=${health.error || 'none'}`
    );

    for (const modelMeta of DL_NEW_MODELS) {
      const res = await dlNewProvider.generateStructured<{ verified: boolean; provider: string }>(modelMeta.id, {
        taskType: 'VALIDATION',
        prompt: 'Return ONLY JSON: {"verified":true,"provider":"dl.new"}',
        temperature: 0,
        maxTokens: 1200,
        workspaceId: wsId,
      });
      assert(
        `Live Structured Output (${modelMeta.id})`,
        res.success && res.structuredData?.verified === true,
        `latency=${res.latencyMs}ms, err=${res.errorMessage || 'none'}`
      );
    }

    let streamedChunks = '';
    let gotDone = false;
    for await (const evt of dlNewProvider.streamChatCompletion(DL_NEW_DEFAULT_MODEL, {
      taskType: 'CONTENT_GENERATION',
      prompt: 'Reply concisely: Market telemetry online.',
      maxTokens: 900,
      workspaceId: wsId,
    })) {
      if (evt.type === 'delta' && evt.content) streamedChunks += evt.content;
      if (evt.type === 'done') gotDone = true;
    }
    assert(
      'Live SSE Stream Chat Completion',
      gotDone && streamedChunks.trim().length > 0,
      `done=${gotDone}, streamed="${streamedChunks.trim().slice(0, 80)}"`
    );

    // 7. Full Orchestrator routing with preferredModel on dl.new
    const orch = await aiOrchestrator.orchestrateStructured<{ signal: string }>(
      {
        taskType: 'EXTRACTION',
        prompt: 'Return ONLY JSON {"signal":"dl_new_routed"}',
        workspaceId: wsId,
        preferredModel: DL_NEW_DEFAULT_MODEL,
      },
      () => ({ signal: 'heuristic_fallback' })
    );
    assert(
      'Orchestrator Routes Cleanly Through dl.new',
      orch.success && orch.usedProvider === 'dl_new' && orch.data?.signal === 'dl_new_routed',
      `provider=${orch.usedProvider}, model=${orch.usedModel}, data=${JSON.stringify(orch.data)}`
    );
  }

  return {
    passed: results.filter(r => r.passed).length,
    failed: results.filter(r => !r.passed).length,
    results,
  };
}
