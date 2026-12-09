import React, { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  AITaskType,
  CollaborationWorkflowResult,
  ModelCapabilityProfile,
  OpenRouterControlConfig,
  OpenRouterUsageSummary,
} from '../../types';
import {
  Cpu,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Sliders,
  Database,
  Search,
  Sparkles,
  Power,
  Activity,
  Layers,
  GitBranch,
  Play,
  ArrowRight,
} from 'lucide-react';

const TASK_KEYS_FOR_ROUTING: AITaskType[] = [
  'GENERAL_MARKET_ANALYSIS',
  'COMPETITOR_SYNTHESIS',
  'COMPLEX_REASONING',
  'FAST_CLASSIFICATION',
  'AGENT_PLANNING',
  'TOOL_ORCHESTRATION',
  'RESEARCH_SUMMARIZATION',
  'RESEARCH_EXTRACTION',
  'VISION_ANALYSIS',
  'PRODUCT_GAP_ANALYSIS',
  'CAMPAIGN_STRATEGY',
];

const CATEGORY_LABELS: Record<string, string> = {
  ALL: 'All Registered',
  GENERAL_AGENT: 'General & Agent',
  EMBEDDING: 'Embeddings',
  RERANKING: 'Reranking',
  DECISIONS: 'Decisions API',
  VISION_MULTIMODAL: 'Vision & Multimodal',
  GEMMA: 'Google Gemma 4',
  TOOL_CALLING: 'Tool Calling',
};

export const OpenRouterControlCenter: React.FC = () => {
  const { activeWorkspace, addToast } = useWorkspace();
  const [loading, setLoading] = useState(true);
  const [models, setModels] = useState<ModelCapabilityProfile[]>([]);
  const [globalConfig, setGlobalConfig] = useState<OpenRouterControlConfig | null>(null);
  const [usage, setUsage] = useState<OpenRouterUsageSummary | null>(null);
  const [vectorStats, setVectorStats] = useState<{ indexedCount: number; activeEmbeddingModel: string; embeddingDimension: number | null } | null>(null);
  const [configured, setConfigured] = useState(false);

  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [probingModel, setProbingModel] = useState<string | null>(null);
  const [probingFleet, setProbingFleet] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);

  // Task preference editor state
  const [selectedTask, setSelectedTask] = useState<AITaskType>('GENERAL_MARKET_ANALYSIS');

  // Interactive RAG + Rerank verification panel
  const [ragQuery, setRagQuery] = useState('competitor enterprise pricing tiers and onboarding gaps');
  const [runningRag, setRunningRag] = useState(false);
  const [ragResult, setRagResult] = useState<any | null>(null);
  const [syncingVectors, setSyncingVectors] = useState(false);

  // Interactive Multi-Model Collaboration Runner
  const [collabObjective, setCollabObjective] = useState('Identify enterprise pricing differentiation & product gaps');
  const [runningCollab, setRunningCollab] = useState(false);
  const [collabResult, setCollabResult] = useState<CollaborationWorkflowResult | null>(null);

  const loadRegistry = async () => {
    setLoading(true);
    try {
      const res = await api.getOpenRouterRegistry();
      setModels(res.models || []);
      setGlobalConfig(res.globalConfig);
      setUsage(res.usage);
      setVectorStats(res.vectorStats);
      setConfigured(res.configured);
    } catch (err: any) {
      addToast(err.message || 'Failed to load OpenRouter Control Center', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRegistry();
  }, [activeWorkspace?.id]);

  const handleToggleModel = async (m: ModelCapabilityProfile) => {
    const next = m.enabled === false;
    try {
      await api.toggleOpenRouterModel(m.id, next);
      addToast(`${m.id} ${next ? 'enabled' : 'disabled'} cleanly`, 'success');
      await loadRegistry();
    } catch (err: any) {
      addToast(err.message || 'Admin privileges required to toggle model', 'error');
    }
  };

  const handleProbeSingle = async (modelId: string) => {
    setProbingModel(modelId);
    try {
      const res = await api.probeOpenRouterHealth({ modelId });
      setModels(res.models || []);
      const ok = res.report?.healthy;
      addToast(
        ok
          ? `${modelId} validated (${res.report.capabilityTested}, ${res.report.latencyMs}ms)`
          : `${modelId}: ${res.report?.availabilityStatus} — ${res.report?.error || 'Unavailable'}`,
        ok ? 'success' : 'warning'
      );
      await loadRegistry();
    } catch (err: any) {
      addToast(err.message || 'Health check failed', 'error');
    } finally {
      setProbingModel(null);
    }
  };

  const handleProbeFleet = async () => {
    setProbingFleet(true);
    try {
      const res = await api.probeOpenRouterHealth({ all: true, force: true });
      setModels(res.models || []);
      const okCount = (res.reports || []).filter((r: any) => r.healthy).length;
      addToast(`Fleet probe completed: ${okCount}/${(res.reports || []).length} supplied models responded healthy.`, 'info');
      await loadRegistry();
    } catch (err: any) {
      addToast(err.message || 'Fleet health check failed', 'error');
    } finally {
      setProbingFleet(false);
    }
  };

  const handleUpdateGlobalConfig = async (updates: Partial<OpenRouterControlConfig>, label: string) => {
    setSavingConfig(true);
    try {
      const res = await api.updateOpenRouterConfig('GLOBAL', updates);
      setGlobalConfig(res.config);
      addToast(label, 'success');
      await loadRegistry();
    } catch (err: any) {
      addToast(err.message || 'Failed updating global policy (Admin required)', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSyncVectors = async () => {
    setSyncingVectors(true);
    try {
      const res = await api.syncRagVectors();
      addToast(`Indexed ${res.indexedCount} workspace vectors via ${res.modelUsed} (${res.dimension}d)`, 'success');
      await loadRegistry();
    } catch (err: any) {
      addToast(err.message || 'Vector sync failed', 'error');
    } finally {
      setSyncingVectors(false);
    }
  };

  const handleMigrateEmbed = async (targetModelId: string) => {
    setSyncingVectors(true);
    try {
      const res = await api.migrateRagEmbeddingModel(targetModelId);
      await handleUpdateGlobalConfig({ activeEmbeddingModel: targetModelId }, `Switched active index to ${targetModelId} (${res.dimension}d, ${res.migratedCount} migrated)`);
    } catch (err: any) {
      addToast(err.message || 'Embedding migration failed', 'error');
    } finally {
      setSyncingVectors(false);
    }
  };

  const handleRunRagQuery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ragQuery.trim() || runningRag) return;
    setRunningRag(true);
    try {
      const res = await api.queryRagSemantic(ragQuery.trim(), 5);
      setRagResult(res);
    } catch (err: any) {
      addToast(err.message || 'RAG semantic search failed', 'error');
    } finally {
      setRunningRag(false);
    }
  };

  const handleRunCollaboration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collabObjective.trim() || runningCollab) return;
    setRunningCollab(true);
    try {
      const res = await api.runOpenRouterCollaboration(collabObjective.trim());
      setCollabResult(res);
      addToast(`Collaboration workflow finished in ${res.totalLatencyMs}ms (${res.stages.length} stages)`, 'success');
      await loadRegistry();
    } catch (err: any) {
      addToast(err.message || 'Collaboration workflow failed', 'error');
    } finally {
      setRunningCollab(false);
    }
  };

  const filteredModels = models.filter(m =>
    categoryFilter === 'ALL' ? true : (m.category || 'GENERAL_AGENT') === categoryFilter
  );

  const chatCapableModels = models.filter(m => (m.endpointType || 'CHAT') === 'CHAT' && m.enabled !== false);
  const currentTaskModels = globalConfig?.preferredTaskModels?.[selectedTask] || [];

  return (
    <div id="openrouter-control-center" className="bg-white rounded-2xl border border-zinc-200 p-6 shadow-xs space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-100 pb-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-violet-50 border border-violet-100 text-violet-600">
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-zinc-900">OpenRouter Multi-Model Control Center &amp; RAG Engine</h3>
              <span
                className={`px-2 py-0.5 text-[10px] font-bold rounded-full border ${
                  configured
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {configured ? `${models.length} Registered` : 'API Key Missing'}
              </span>
            </div>
            <p className="text-xs text-zinc-500 mt-0.5">
              Centralized registry, capability-gated ModelRouter, Nemotron RAG Embeddings + Rerank, and Perplexity Decider routing.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            id="btn-openrouter-probe-fleet"
            onClick={handleProbeFleet}
            disabled={probingFleet || loading}
            className="px-3 py-1.5 bg-violet-600 hover:bg-violet-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Activity className={`w-3.5 h-3.5 ${probingFleet ? 'animate-spin' : ''}`} />
            <span>{probingFleet ? 'Probing 19 Models...' : 'Validate All Models'}</span>
          </button>
          <button
            type="button"
            onClick={loadRegistry}
            disabled={loading}
            className="px-2.5 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Live Metering & Vector Index Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200">
          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 block">Daily / Monthly Quota</span>
          <span className="text-sm font-bold text-zinc-900 mt-0.5 block">
            {usage ? `${usage.dailyRequests}/${usage.dailyQuotaLimit}` : 'Not enough data'}
          </span>
          <span className="text-[10px] text-zinc-500 block">
            Monthly: {usage ? `${usage.monthlyRequests}/${usage.monthlyQuotaLimit}` : '0'}
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200">
          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 block">Observed Tokens / Cost</span>
          <span className="text-sm font-bold text-zinc-900 mt-0.5 block">
            {usage && (usage.totalTokens > 0 || usage.platformFreeRequests > 0)
              ? `${usage.totalTokens.toLocaleString()} tok`
              : 'Not enough data'}
          </span>
          <span className="text-[10px] text-zinc-500 block">
            Free: {usage?.platformFreeRequests || 0} &bull; BYOK: {usage?.byokRequests || 0}
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200">
          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 block">RAG Vector Index</span>
          <span className="text-sm font-bold text-zinc-900 mt-0.5 block">
            {vectorStats ? `${vectorStats.indexedCount} Chunks` : '0 Chunks'}
          </span>
          <span className="text-[10px] font-mono text-zinc-500 truncate block">
            {vectorStats?.activeEmbeddingModel} ({vectorStats?.embeddingDimension || '2048/4096'}d)
          </span>
        </div>

        <div className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200">
          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 block">Global Policy Controls</span>
          <div className="flex items-center gap-2 mt-1">
            <label className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-800 cursor-pointer">
              <input
                type="checkbox"
                checked={globalConfig?.freeModelFirst ?? true}
                disabled={savingConfig}
                onChange={(e) => handleUpdateGlobalConfig({ freeModelFirst: e.target.checked }, `Free-model-first policy ${e.target.checked ? 'enabled' : 'disabled'}`)}
                className="rounded border-zinc-300 text-violet-600"
              />
              <span>Free-First</span>
            </label>
            <select
              aria-label="Max Concurrency"
              value={globalConfig?.maxConcurrency || 4}
              disabled={savingConfig}
              onChange={(e) => handleUpdateGlobalConfig({ maxConcurrency: Number(e.target.value) }, `Max concurrency set to ${e.target.value}`)}
              className="text-[10px] font-mono border border-zinc-200 rounded px-1.5 py-0.5 bg-white"
            >
              {[1, 2, 4, 6, 8].map(n => (
                <option key={n} value={n}>{n}x conc</option>
              ))}
            </select>
          </div>
          <span className="text-[10px] text-zinc-500 block mt-0.5">
            Paid models: {globalConfig?.allowPaidInference ? 'Authorized' : 'Blocked'}
          </span>
        </div>
      </div>

      {/* Task-Specific Preferred Model Selector */}
      <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-violet-600" />
            <span className="text-xs font-bold text-zinc-900">Task-Specific Preferred Primary Model</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedTask}
              onChange={(e) => setSelectedTask(e.target.value as AITaskType)}
              className="text-xs border border-zinc-300 rounded-lg px-2.5 py-1.5 bg-white font-semibold text-zinc-800"
            >
              {TASK_KEYS_FOR_ROUTING.map(t => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <select
              value={currentTaskModels[0] || ''}
              disabled={savingConfig}
              onChange={(e) => {
                const chosen = e.target.value;
                if (!chosen) return;
                const rest = currentTaskModels.filter(x => x !== chosen);
                handleUpdateGlobalConfig(
                  {
                    preferredTaskModels: {
                      ...(globalConfig?.preferredTaskModels || {}),
                      [selectedTask]: [chosen, ...rest],
                    },
                  },
                  `Primary model for ${selectedTask} set to ${chosen}`
                );
              }}
              className="text-xs border border-zinc-300 rounded-lg px-2.5 py-1.5 bg-white font-mono text-zinc-800 max-w-xs"
            >
              {chatCapableModels.map(m => (
                <option key={m.id} value={m.id}>{m.id}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        {Object.entries(CATEGORY_LABELS).map(([cat, label]) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
              categoryFilter === cat
                ? 'bg-zinc-900 text-white'
                : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Full Registered OpenRouter Registry Table */}
      <div className="overflow-x-auto rounded-xl border border-zinc-200">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="bg-zinc-50 border-b border-zinc-200 text-[11px] font-bold text-zinc-600">
              <th className="py-2.5 px-3">Model &amp; Canonical ID</th>
              <th className="py-2.5 px-3">Endpoint &amp; Capabilities</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3">Metrics (Success / Latency / Runs)</th>
              <th className="py-2.5 px-3 text-right">Admin Controls</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {filteredModels.map((m) => {
              const hasMetrics = m.totalRequests > 0;
              const successPct =
                hasMetrics && typeof m.reliabilityScore === 'number'
                  ? `${Math.round(m.reliabilityScore * 100)}%`
                  : 'Not enough data';

              return (
                <tr key={m.id} data-or-model={m.id} className="hover:bg-zinc-50/70">
                  <td className="py-2.5 px-3 max-w-[280px]">
                    <div className="font-bold text-zinc-900 flex items-center gap-1.5">
                      <span>{m.name}</span>
                      <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {m.free ? 'Free' : 'Paid'}
                      </span>
                    </div>
                    <div className="font-mono text-[10px] text-zinc-500 break-all">{m.id}</div>
                    {m.isAlias && m.canonicalId && (
                      <div className="text-[10px] text-[#0B5D4B] font-mono">
                        Alias → {m.canonicalId}
                      </div>
                    )}
                    {m.compatibilityNotes && (
                      <div className="text-[10px] text-zinc-400 mt-0.5 line-clamp-2">{m.compatibilityNotes}</div>
                    )}
                  </td>

                  <td className="py-2.5 px-3">
                    <div className="flex flex-wrap gap-1">
                      <span className="px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-800 font-mono text-[10px] font-semibold">
                        {m.endpointType || 'CHAT'}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-600 font-mono text-[10px]">
                        {(m.contextWindow / 1000).toFixed(0)}k
                      </span>
                      {m.embeddingDimension && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 font-mono text-[10px]">
                          {m.embeddingDimension}d
                        </span>
                      )}
                      {m.supportsToolCalling && (
                        <span className="px-1.5 py-0.5 rounded bg-violet-50 text-violet-700 text-[10px]">Tools</span>
                      )}
                      {m.supportsStructuredOutput && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-[#0B5D4B] text-[10px]">JSON</span>
                      )}
                      {m.inputModalities?.includes('image') && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 text-[10px]">Vision</span>
                      )}
                    </div>
                  </td>

                  <td className="py-2.5 px-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border inline-flex items-center gap-1 ${
                        m.availabilityStatus === 'VALIDATED'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : m.availabilityStatus === 'RATE_LIMITED'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : m.availabilityStatus === 'DISABLED'
                              ? 'bg-zinc-100 text-zinc-500 border-zinc-200'
                              : m.availabilityStatus === 'UNSUPPORTED'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-sky-50 text-sky-700 border-sky-200'
                      }`}
                    >
                      {m.availabilityStatus || 'CATALOG_ONLY'}
                    </span>
                    {m.lastError && (
                      <div className="text-[10px] text-rose-600 mt-0.5 line-clamp-1 max-w-[180px]" title={m.lastError}>
                        {m.lastError}
                      </div>
                    )}
                  </td>

                  <td className="py-2.5 px-3 font-mono text-[11px] text-zinc-700">
                    {hasMetrics ? (
                      <div>
                        <div>
                          {successPct} &bull; {m.avgLatencyMs ? `${m.avgLatencyMs}ms` : '—'}
                        </div>
                        <div className="text-[10px] text-zinc-400">
                          {m.totalSuccesses}/{m.totalRequests} ok ({m.totalFailures || 0} err)
                        </div>
                      </div>
                    ) : (
                      <span className="text-zinc-400 italic font-sans">Not enough data</span>
                    )}
                  </td>

                  <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleProbeSingle(m.id)}
                      disabled={probingModel === m.id}
                      className="px-2 py-1 rounded border border-zinc-200 bg-white hover:bg-zinc-50 text-[11px] font-semibold text-zinc-700 cursor-pointer disabled:opacity-50"
                    >
                      {probingModel === m.id ? 'Testing...' : 'Test'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleModel(m)}
                      className={`px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1 ${
                        m.enabled === false
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                          : 'bg-zinc-100 border-zinc-200 text-zinc-700 hover:bg-zinc-200'
                      }`}
                    >
                      <Power className="w-3 h-3" />
                      <span>{m.enabled === false ? 'Enable' : 'Disable'}</span>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* RAG Embeddings & Semantic Rerank Console */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-sky-600" />
              <span className="text-xs font-bold text-zinc-900">RAG Vector Search &amp; Rerank Tester</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleSyncVectors}
                disabled={syncingVectors}
                className="px-2.5 py-1 rounded-lg bg-white border border-zinc-200 hover:bg-zinc-100 text-[11px] font-semibold text-zinc-700 cursor-pointer"
              >
                {syncingVectors ? 'Indexing...' : 'Sync Vectors'}
              </button>
              <select
                aria-label="Embedding Space Migration"
                value={vectorStats?.activeEmbeddingModel || 'nvidia/nemotron-3.5-embed-1b:free'}
                onChange={(e) => handleMigrateEmbed(e.target.value)}
                disabled={syncingVectors}
                className="text-[11px] border border-zinc-200 rounded-lg px-2 py-1 bg-white font-mono"
              >
                <option value="nvidia/nemotron-3.5-embed-1b:free">Embed 1B (2048d)</option>
                <option value="nvidia/nemotron-3.5-embed-8b:free">Embed 8B (4096d)</option>
              </select>
            </div>
          </div>

          <form onSubmit={handleRunRagQuery} className="flex gap-2">
            <input
              type="text"
              value={ragQuery}
              onChange={(e) => setRagQuery(e.target.value)}
              placeholder="Search evidence & company intel semantically..."
              className="flex-1 px-3 py-1.5 bg-white border border-zinc-200 rounded-lg text-xs"
            />
            <button
              type="submit"
              id="btn-rag-semantic-test"
              disabled={runningRag}
              className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Search className="w-3.5 h-3.5" />
              <span>{runningRag ? 'Searching...' : 'Rerank'}</span>
            </button>
          </form>

          {ragResult && (
            <div id="rag-semantic-results" className="p-3 bg-white border border-zinc-200 rounded-lg text-[11px] space-y-1.5 max-h-48 overflow-y-auto">
              <div className="flex items-center justify-between text-zinc-500 font-mono text-[10px]">
                <span>Mode: {ragResult.rerankedVia}</span>
                <span>Model: {ragResult.modelUsed} ({ragResult.latencyMs}ms)</span>
              </div>
              {ragResult.semanticPassages?.length > 0 ? (
                ragResult.semanticPassages.map((p: any) => (
                  <div key={p.chunkId} className="p-2 rounded bg-zinc-50 border border-zinc-100">
                    <div className="font-bold text-zinc-900 flex items-center justify-between">
                      <span className="truncate">{p.title}</span>
                      <span className="font-mono text-[10px] text-sky-700 ml-2">score: {p.rerankScore}</span>
                    </div>
                    <p className="text-zinc-600 line-clamp-2 mt-0.5">{p.content}</p>
                  </div>
                ))
              ) : (
                <p className="text-zinc-500 italic">No vector passages matched yet. Click Sync Vectors or run research first.</p>
              )}
            </div>
          )}
        </div>

        {/* Multi-Model Collaboration Pipeline Runner */}
        <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-violet-600" />
              <span className="text-xs font-bold text-zinc-900">Multi-Model Collaboration Pipeline</span>
            </div>
            <span className="text-[10px] font-mono text-zinc-500">Plan → Extract → Decide → Rerank → Synthesize</span>
          </div>

          <form onSubmit={handleRunCollaboration} className="flex gap-2">
            <input
              type="text"
              value={collabObjective}
              onChange={(e) => setCollabObjective(e.target.value)}
              placeholder="Enter strategic collaboration objective..."
              className="flex-1 px-3 py-1.5 bg-white border border-zinc-200 rounded-lg text-xs"
            />
            <button
              type="submit"
              id="btn-run-collaboration"
              disabled={runningCollab}
              className="px-3 py-1.5 bg-violet-600 hover:bg-violet-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{runningCollab ? 'Running...' : 'Collaborate'}</span>
            </button>
          </form>

          {collabResult && (
            <div id="collaboration-results" className="p-3 bg-white border border-zinc-200 rounded-lg text-[11px] space-y-2 max-h-48 overflow-y-auto">
              <div className="space-y-1">
                {collabResult.stages.map((st, idx) => (
                  <div key={idx} className="flex items-center justify-between text-[10px] border-b border-zinc-100 pb-1">
                    <span className="font-semibold text-zinc-800">{st.stage}</span>
                    <span className="font-mono text-[#0B5D4B] truncate max-w-[190px]">{st.modelUsed}</span>
                    <span className={`px-1.5 py-0.2 rounded font-bold ${st.status === 'COMPLETED' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>
                      {st.latencyMs}ms
                    </span>
                  </div>
                ))}
              </div>
              {collabResult.synthesis && (
                <div className="pt-1 text-zinc-700 leading-relaxed">
                  <strong className="text-zinc-900">Synthesis:</strong> {collabResult.synthesis.executiveSummary}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
