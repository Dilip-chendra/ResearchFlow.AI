import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Cpu,
  FlaskConical,
  Gauge,
  Power,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sliders,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  AITaskType,
  BansosModelProfile,
  BansosProviderConfig,
  BansosUsageSummary,
} from '../../types';

const TASK_ROUTING_LABELS: { taskType: AITaskType; label: string; description: string }[] = [
  { taskType: 'RESEARCH_EXTRACTION', label: 'Evidence Extraction', description: 'Fast factual claim parsing & citation extraction' },
  { taskType: 'INTELLIGENCE_SYNTHESIS', label: 'Competitor & Market Analysis', description: 'Cross-source synthesis & positioning gaps' },
  { taskType: 'CONFLICT_ANALYSIS', label: 'Pricing & Conflict Analysis', description: 'Structured discrepancy & reasoning checks' },
  { taskType: 'CAMPAIGN_STRATEGY', label: 'Campaign Strategy', description: 'Positioning angle & strategic messaging' },
  { taskType: 'CONTENT_GENERATION', label: 'SEO & Channel Content', description: 'Long-form SEO briefs, LinkedIn, Email copy' },
  { taskType: 'EXECUTIVE_SUMMARY', label: 'Executive Briefing', description: 'Concise board-level summarization' },
  { taskType: 'EVALUATION', label: 'Reliability & Sentiment Eval', description: 'Scoring, classification & critical audit' },
  { taskType: 'TASK_IDENTIFICATION', label: 'Action Task Classification', description: 'Extraction of backlog & sprint actions' },
];

export const BansosControlPanel: React.FC<{ onStatusRefresh?: () => void }> = ({ onStatusRefresh }) => {
  const { activeWorkspace, addToast } = useWorkspace();
  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(false);
  const [hasEnvKey, setHasEnvKey] = useState(false);
  const [hasByokKey, setHasByokKey] = useState(false);
  const [byokMask, setByokMask] = useState<string | undefined>();
  const [config, setConfig] = useState<BansosProviderConfig | null>(null);
  const [models, setModels] = useState<BansosModelProfile[]>([]);
  const [usage, setUsage] = useState<BansosUsageSummary | null>(null);
  const [testingModel, setTestingModel] = useState<string | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);

  const loadStatus = async () => {
    setLoading(true);
    try {
      const res = await api.getBansosStatus();
      if (res.success) {
        setConfigured(res.configured);
        setHasEnvKey(res.hasEnvKey);
        setHasByokKey(res.hasByokKey);
        setByokMask(res.byokMask);
        setConfig(res.config);
        setModels(res.models);
        setUsage(res.usage);
      }
    } catch (err: any) {
      addToast(err.message || 'Failed to load BANSOS.GRATIS status', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, [activeWorkspace?.id]);

  const handleUpdateConfig = async (updates: Partial<BansosProviderConfig>, toastMsg?: string) => {
    setSavingConfig(true);
    try {
      const res = await api.updateBansosConfig(updates);
      if (res.success) {
        setConfig(res.config);
        if (toastMsg) addToast(toastMsg, 'success');
        onStatusRefresh?.();
      }
    } catch (err: any) {
      addToast(err.message || 'Failed to update BANSOS configuration', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleMovePriority = async (index: number, delta: -1 | 1) => {
    if (!config) return;
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= config.modelPriority.length) return;
    const updated = [...config.modelPriority];
    const [moved] = updated.splice(index, 1);
    updated.splice(nextIdx, 0, moved);
    await handleUpdateConfig({ modelPriority: updated }, `Updated fallback priority (${moved})`);
  };

  const handleTaskPrimaryChange = async (taskType: AITaskType, primaryModelId: string) => {
    if (!config) return;
    const currentList = config.taskRouting[taskType] || config.modelPriority;
    const nextList = [primaryModelId, ...currentList.filter(id => id !== primaryModelId)];
    await handleUpdateConfig(
      { taskRouting: { ...config.taskRouting, [taskType]: nextList } },
      `Assigned ${primaryModelId} as primary BANSOS model for ${taskType}`
    );
  };

  const handleRunTest = async (opts: { modelId?: string; all?: boolean }) => {
    const label = opts.all ? 'ALL' : opts.modelId || 'qwen4-max';
    setTestingModel(label);
    try {
      const res = await api.testBansosModels(opts);
      setModels(res.models);
      setUsage(res.usage);
      if (opts.all && res.reports) {
        const passed = res.reports.filter(r => r.operational).length;
        addToast(`BANSOS benchmark complete: ${passed}/${res.reports.length} models passed verification.`, passed > 0 ? 'success' : 'error');
      } else if (res.report) {
        addToast(
          res.report.operational
            ? `${res.report.modelId} passed (${res.report.avgLatencyMs}ms avg)`
            : `${res.report.modelId} failed: ${res.report.lastError || 'check criteria'}`,
          res.report.operational ? 'success' : 'error'
        );
      }
    } catch (err: any) {
      addToast(err.message || 'Model benchmark failed', 'error');
    } finally {
      setTestingModel(null);
    }
  };

  const handleReset = async () => {
    try {
      const res = await api.resetBansosConfig();
      if (res.success) {
        setConfig(res.config);
        setModels(res.models);
        addToast('BANSOS.GRATIS routing configuration & circuit breakers reset.', 'info');
      }
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  if (loading && !config) {
    return (
      <div className="bg-white rounded-2xl border border-zinc-200 p-6 text-xs text-zinc-500 flex items-center gap-2">
        <RefreshCw className="w-4 h-4 animate-spin" /> Loading BANSOS.GRATIS Multi-Model Router...
      </div>
    );
  }

  return (
    <div className="bg-white rounded-2xl border border-zinc-200 p-6 shadow-2xs space-y-6">
      {/* Header & Global Enable / Reset Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-100 pb-4">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700">
            <Cpu className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-bold text-zinc-900">BANSOS.GRATIS Multi-Model Router</h4>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                configured ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
              }`}>
                {hasByokKey
                  ? `Workspace Key (${byokMask})`
                  : hasEnvKey
                    ? 'Server Env BANSOS_API_KEY Active'
                    : 'Key Not Configured'}
              </span>
            </div>
            <p className="text-xs text-zinc-500 mt-0.5">
              Endpoint: <span className="font-mono">https://bansos.gratis/v1</span> · OpenAI-compatible multi-model failover with circuit breakers, 20 RPM throttling &amp; 500M/week quota monitoring.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => config && handleUpdateConfig({ enabled: !config.enabled }, `BANSOS.GRATIS ${!config.enabled ? 'enabled' : 'disabled'}`)}
            disabled={savingConfig || !config}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 border transition-colors ${
              config?.enabled
                ? 'bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700'
                : 'bg-zinc-100 text-zinc-600 border-zinc-300 hover:bg-zinc-200'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            {config?.enabled ? 'Enabled' : 'Disabled'}
          </button>
          <button
            onClick={handleReset}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Config
          </button>
          <button
            onClick={loadStatus}
            className="px-2.5 py-1.5 rounded-lg text-xs border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-600"
            title="Refresh telemetry"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Quota Alert Banner */}
      {usage?.quotaAlertTriggered && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
          <span>
            <strong>Quota Warning:</strong> Workspace usage has reached <strong>{usage.percentQuotaUsed}%</strong> of its configured weekly BANSOS quota threshold.
          </span>
        </div>
      )}

      {/* Quota & Rate Limit Accounting Row */}
      {usage && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3.5 rounded-xl border border-zinc-200 bg-zinc-50/50">
            <div className="text-[11px] text-zinc-500 flex items-center gap-1">
              <Gauge className="w-3.5 h-3.5 text-indigo-600" /> Rolling Rate Limit
            </div>
            <div className="text-lg font-bold text-zinc-900 mt-1">
              {usage.rpmCurrent} / {usage.rpmLimit} RPM
            </div>
            <div className="text-[10px] text-zinc-500 mt-0.5">Enforced per 60s window</div>
          </div>

          <div className="p-3.5 rounded-xl border border-zinc-200 bg-zinc-50/50">
            <div className="text-[11px] text-zinc-500 flex items-center gap-1">
              <Activity className="w-3.5 h-3.5 text-emerald-600" /> Weekly Token Ledger
            </div>
            <div className="text-lg font-bold text-zinc-900 mt-1">
              {usage.workspaceWeeklyTokensUsed.toLocaleString()}
            </div>
            <div className="text-[10px] text-zinc-500 mt-0.5">
              of {(usage.weeklyQuotaLimitTokens / 1_000_000).toFixed(0)}M advertised ({usage.percentQuotaUsed}%)
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-zinc-200 bg-zinc-50/50">
            <div className="text-[11px] text-zinc-500">Requests &amp; Failures</div>
            <div className="text-lg font-bold text-zinc-900 mt-1">
              {usage.requestsSucceeded} ok / {usage.requestsFailed} fail
            </div>
            <div className="text-[10px] text-zinc-500 mt-0.5">
              {usage.exactUsageCallsCount} exact · {usage.estimatedCallsCount} estimated
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-zinc-200 bg-zinc-50/50">
            <div className="text-[11px] text-zinc-500">Per-User Token Accounting</div>
            <div className="text-xs font-bold text-zinc-900 mt-1 space-y-0.5 max-h-12 overflow-y-auto">
              {usage.perUserUsage.length === 0 ? (
                <span className="text-zinc-400 font-normal">No calls logged this week</span>
              ) : (
                usage.perUserUsage.map(u => (
                  <div key={u.userId} className="flex justify-between gap-2 text-[11px]">
                    <span className="truncate text-zinc-600">{u.userId}</span>
                    <span>{u.totalTokens.toLocaleString()}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Registered Models Capability, Latency & Circuit Breaker Matrix */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h5 className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
              <FlaskConical className="w-4 h-4 text-indigo-600" />
              Registered Models &amp; Empirical Health Matrix (6 Models)
            </h5>
            <p className="text-[11px] text-zinc-500">
              Models show UNTESTED until live Auth, Text, JSON, Reasoning, Long-Context &amp; Streaming checks pass.
            </p>
          </div>
          <button
            onClick={() => handleRunTest({ all: true })}
            disabled={testingModel !== null || !configured}
            className="px-3.5 py-2 rounded-lg text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${testingModel === 'ALL' ? 'animate-spin' : ''}`} />
            {testingModel === 'ALL' ? 'Benchmarking All 6...' : 'Benchmark All 6 Models'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {models.map(model => {
            const isTesting = testingModel === model.id || testingModel === 'ALL';
            const statusStyle =
              model.status === 'OPERATIONAL'
                ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                : model.status === 'DEGRADED'
                  ? 'bg-amber-100 text-amber-800 border-amber-200'
                  : model.status === 'UNAVAILABLE'
                    ? 'bg-rose-100 text-rose-800 border-rose-200'
                    : 'bg-zinc-100 text-zinc-700 border-zinc-200';

            return (
              <div key={model.id} className="p-3.5 rounded-xl border border-zinc-200 bg-zinc-50/30 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-zinc-900">{model.id}</div>
                    <div className="text-[11px] text-zinc-500">{model.label}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusStyle}`}>
                      {model.status}
                    </span>
                    <button
                      onClick={() => handleRunTest({ modelId: model.id })}
                      disabled={testingModel !== null || !configured}
                      className="px-2 py-1 rounded border border-zinc-300 bg-white hover:bg-zinc-100 text-[10px] font-semibold disabled:opacity-50"
                    >
                      {isTesting ? 'Testing...' : 'Test'}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 text-[10px]">
                  {[
                    { key: 'basicText', label: 'Text' },
                    { key: 'jsonMode', label: 'JSON' },
                    { key: 'reasoning', label: 'Reasoning' },
                    { key: 'longContext', label: 'Long-Ctx' },
                    { key: 'streaming', label: 'SSE' },
                  ].map(cap => {
                    const ok = (model.capabilities as any)[cap.key];
                    return (
                      <span
                        key={cap.key}
                        className={`px-1.5 py-0.5 rounded border inline-flex items-center gap-1 ${
                          ok ? 'bg-emerald-50 border-emerald-200 text-emerald-800 font-semibold' : 'bg-white border-zinc-200 text-zinc-400'
                        }`}
                      >
                        {ok && <CheckCircle2 className="w-2.5 h-2.5" />}
                        {cap.label}
                      </span>
                    );
                  })}
                </div>

                <div className="text-[11px] text-zinc-600 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-zinc-100">
                  <span>Avg latency: <strong>{model.avgLatencyMs ? `${model.avgLatencyMs}ms` : '—'}</strong></span>
                  <span>Fail rate: <strong>{Math.round(model.failureRate * 100)}%</strong> ({model.totalRequests} req)</span>
                  <span>Circuit: <strong className={model.circuitState === 'OPEN' ? 'text-rose-600' : 'text-zinc-800'}>{model.circuitState}</strong></span>
                </div>
                {model.lastSuccessfulTest && (
                  <div className="text-[10px] text-zinc-400">Last verified: {model.lastSuccessfulTest.slice(0, 19).replace('T', ' ')}</div>
                )}
                {model.lastError && (
                  <div className="text-[10px] text-rose-700 bg-rose-50 px-2 py-1 rounded border border-rose-200 flex items-start gap-1">
                    <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                    <span className="break-all">{model.lastError}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Priority Ordering & Task-Specific Routing Preferences */}
      {config && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2 border-t border-zinc-100">
          <div className="lg:col-span-5 space-y-2.5">
            <h5 className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-indigo-600" />
              Failover Priority Order
            </h5>
            <div className="space-y-1.5">
              {config.modelPriority.map((id, idx) => (
                <div key={id} className="px-3 py-2 rounded-lg border border-zinc-200 bg-zinc-50 flex items-center justify-between text-xs">
                  <span className="font-mono font-semibold text-zinc-800">
                    #{idx + 1} · {id}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleMovePriority(idx, -1)}
                      disabled={idx === 0 || savingConfig}
                      className="p-1 rounded hover:bg-zinc-200 disabled:opacity-30"
                      title="Move up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleMovePriority(idx, 1)}
                      disabled={idx === config.modelPriority.length - 1 || savingConfig}
                      className="p-1 rounded hover:bg-zinc-200 disabled:opacity-30"
                      title="Move down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 space-y-2.5">
            <h5 className="text-xs font-bold text-zinc-900">Task-Specific Model Preferences</h5>
            <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
              {TASK_ROUTING_LABELS.map(item => {
                const currentPrimary = config.taskRouting[item.taskType]?.[0] || config.modelPriority[0];
                return (
                  <div key={item.taskType} className="px-3 py-2 rounded-lg border border-zinc-200 bg-white flex items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-semibold text-zinc-900">{item.label}</div>
                      <div className="text-[10px] text-zinc-500">{item.description}</div>
                    </div>
                    <select
                      value={currentPrimary}
                      disabled={savingConfig}
                      onChange={e => handleTaskPrimaryChange(item.taskType, e.target.value)}
                      className="text-xs font-mono border border-zinc-200 rounded-lg px-2 py-1.5 bg-zinc-50 shrink-0"
                    >
                      {models.map(m => (
                        <option key={m.id} value={m.id}>{m.id}</option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
