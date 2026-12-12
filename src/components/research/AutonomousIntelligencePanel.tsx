import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { api } from '../../lib/api';
import {
  AutonomousPlan,
  AutonomousResearchMode,
  AutonomousRunRecord,
  MonitoringTargetItem,
  WorkspaceMemorySummary,
} from '../../types';

const MODE_OPTIONS: Array<{
  id: AutonomousResearchMode;
  label: string;
  desc: string;
  capLabel: string;
}> = [
  {
    id: 'QUICK',
    label: 'Quick Intelligence',
    desc: 'Reuses fresh workspace memory & deterministic math cleanly.',
    capLabel: '<= 4 ext calls · 0 LLM · $0',
  },
  {
    id: 'STANDARD',
    label: 'Standard Intelligence',
    desc: 'Balanced multi-agent discovery, contradiction check & citations.',
    capLabel: '<= 10 ext calls · <= 1 free AI · $0',
  },
  {
    id: 'DEEP',
    label: 'Deep Intelligence',
    desc: 'Broader multi-stage cross-source synthesis & Wayback/tech checks.',
    capLabel: '<= 18 ext calls · <= 2 free AI · $0 Cap',
  },
];

export const AutonomousIntelligencePanel: React.FC = () => {
  const { activeWorkspace, addToast, setActiveView } = useWorkspace();
  const [runs, setRuns] = useState<AutonomousRunRecord[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [memory, setMemory] = useState<WorkspaceMemorySummary | null>(null);
  const [monitors, setMonitors] = useState<MonitoringTargetItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [objective, setObjective] = useState('');
  const [competitorUrlsText, setCompetitorUrlsText] = useState('');
  const [mode, setMode] = useState<AutonomousResearchMode>('STANDARD');
  const [previewPlan, setPreviewPlan] = useState<AutonomousPlan | null>(null);
  const [launching, setLaunching] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [sweeping, setSweeping] = useState(false);

  const loadState = async () => {
    try {
      setLoading(true);
      const [runsRes, memRes, monRes] = await Promise.all([
        api.getAutonomousRuns(),
        api.getAutonomousMemory(''),
        api.getMonitoringTargets().catch(() => ({ targets: [] as MonitoringTargetItem[] })),
      ]);
      setRuns(runsRes.runs || []);
      setMemory(memRes.memory || null);
      setMonitors(monRes.targets || []);
      if (runsRes.runs?.length && !selectedRunId) {
        setSelectedRunId(runsRes.runs[0].id);
      }
    } catch (err: any) {
      addToast(err?.message || 'Failed to load autonomous intelligence hub', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadState();
  }, [activeWorkspace?.id]);

  // Poll active running job cleanly
  const activeRun = runs.find((r) => r.id === selectedRunId) || runs[0] || null;
  useEffect(() => {
    if (!activeRun || !['QUEUED', 'PLANNING', 'RUNNING'].includes(activeRun.status)) return;
    const timer = setInterval(async () => {
      try {
        const res = await api.getAutonomousRun(activeRun.id);
        setRuns((prev) => prev.map((r) => (r.id === res.run.id ? res.run : r)));
      } catch {
        // Ignore transient poll errors
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [activeRun?.id, activeRun?.status]);

  const parsedUrls = () =>
    competitorUrlsText
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter((s) => /^https?:\/\//i.test(s));

  const handlePreviewPlan = async () => {
    if (objective.trim().length < 4) {
      addToast('Enter a business objective (at least 4 characters) first.', 'error');
      return;
    }
    try {
      setPlanning(true);
      const res = await api.previewAutonomousPlan({
        objective: objective.trim(),
        mode,
        competitorUrls: parsedUrls(),
      });
      setPreviewPlan(res.plan);
    } catch (err: any) {
      addToast(err?.message || 'Plan generation failed', 'error');
    } finally {
      setPlanning(false);
    }
  };

  const handleLaunchRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (objective.trim().length < 4) {
      addToast('Enter a clear business objective, company, market, or strategic question.', 'error');
      return;
    }
    try {
      setLaunching(true);
      const idempotencyKey = `ui_${activeWorkspace?.id}_${Date.now()}`;
      const res = await api.startAutonomousRun({
        objective: objective.trim(),
        mode,
        competitorUrls: parsedUrls(),
        idempotencyKey,
        executeSynchronously: false,
      });
      setRuns((prev) => [res.run, ...prev.filter((r) => r.id !== res.run.id)]);
      setSelectedRunId(res.run.id);
      setPreviewPlan(null);
      setObjective('');
      setCompetitorUrlsText('');
      addToast(`Launched ${mode} autonomous 10-agent research run ($0)`, 'success');
    } catch (err: any) {
      addToast(err?.message || 'Failed to start autonomous run', 'error');
    } finally {
      setLaunching(false);
    }
  };

  const handleCancel = async (id: string) => {
    try {
      const res = await api.cancelAutonomousRun(id);
      setRuns((prev) => prev.map((r) => (r.id === id ? res.run : r)));
      addToast('Autonomous run cancelled cleanly.', 'info');
    } catch (err: any) {
      addToast(err?.message || 'Cancel failed', 'error');
    }
  };

  const handleResume = async (id: string) => {
    try {
      const res = await api.resumeAutonomousRun(id);
      setRuns((prev) => prev.map((r) => (r.id === id ? res.run : r)));
      addToast('Resumed run from last checkpoint.', 'success');
    } catch (err: any) {
      addToast(err?.message || 'Resume failed', 'error');
    }
  };

  const handleCreateTask = async (runId: string, altIndex: number) => {
    try {
      await api.createTaskFromAutonomousRun(runId, altIndex);
      addToast('Created traceable execution task from strategic recommendation.', 'success');
    } catch (err: any) {
      addToast(err?.message || 'Task creation failed', 'error');
    }
  };

  const handleSweepMonitors = async () => {
    try {
      setSweeping(true);
      const res = await api.runMonitoringSweep(true);
      const monRes = await api.getMonitoringTargets();
      setMonitors(monRes.targets || []);
      addToast(`Swept ${res.scanned} target(s): ${res.changed} changed, ${res.unchanged} unchanged.`, 'success');
    } catch (err: any) {
      addToast(err?.message || 'Monitor sweep failed', 'error');
    } finally {
      setSweeping(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteAutonomousRun(id);
      const remaining = runs.filter((r) => r.id !== id);
      setRuns(remaining);
      if (selectedRunId === id) setSelectedRunId(remaining[0]?.id || null);
      addToast('Removed autonomous run.', 'success');
    } catch (err: any) {
      addToast(err?.message || 'Delete failed', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Workspace Intelligence Memory Ribbon */}
      {memory && (
        <div className="bg-zinc-950 text-white rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-2.5">
            <Bot className="w-5 h-5 text-emerald-400 shrink-0" />
            <div>
              <div className="text-xs font-bold tracking-tight">
                Unified Autonomous Intelligence · Workspace Memory Active
              </div>
              <div className="text-[11px] text-zinc-400">
                Reuses verified workspace intelligence first: {memory.competitorDossiersCount} competitors ·{' '}
                {memory.customerDossiersCount} VoC scans · {memory.marketReportsCount} sizing models ·{' '}
                {memory.decisionOutcomesCount} evaluated outcomes · {memory.rigNodesCount} graph entities
              </div>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[10px] font-bold uppercase tracking-wider">
            $0 Paid Spend Enforced
          </span>
        </div>
      )}

      {/* Autonomous Objective & Mode Launcher */}
      <form
        onSubmit={handleLaunchRun}
        className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-2xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#0B5D4B]" />
              <span>Launch Autonomous 10-Agent Investigation</span>
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Decomposes your business objective across Understand → Discover → Decide → Execute using bounded $0 free providers &amp; workspace memory.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-7 space-y-1">
            <label className="block text-[11px] font-semibold text-zinc-700">
              Business Objective, Market, or Strategic Question
            </label>
            <textarea
              rows={2}
              value={objective}
              onChange={(e) => setObjective(e.target.value)}
              placeholder="e.g. Evaluate Indian B2B SaaS DevOps expansion, benchmark pricing, uncover buyer onboarding pain points, and recommend GTM actions"
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#0B5D4B]"
            />
          </div>
          <div className="lg:col-span-5 space-y-1">
            <label className="block text-[11px] font-semibold text-zinc-700">
              Optional Competitor URLs (comma/space separated)
            </label>
            <textarea
              rows={2}
              value={competitorUrlsText}
              onChange={(e) => setCompetitorUrlsText(e.target.value)}
              placeholder="e.g. https://frankfurter.dev, https://posthog.com"
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#0B5D4B]"
            />
          </div>
        </div>

        {/* Mode Selector */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {MODE_OPTIONS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setMode(m.id)}
              className={`text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                mode === m.id
                  ? 'border-[#0B5D4B] bg-emerald-50/50 ring-1 ring-[#0B5D4B]'
                  : 'border-zinc-200 bg-zinc-50/50 hover:border-zinc-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-zinc-900">{m.label}</span>
                <span className="text-[10px] font-mono text-[#0B5D4B] font-semibold">{m.capLabel}</span>
              </div>
              <p className="text-[11px] text-zinc-600 mt-1">{m.desc}</p>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={handlePreviewPlan}
            disabled={planning}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 rounded-xl text-xs font-semibold cursor-pointer"
          >
            {planning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Eye className="w-3.5 h-3.5" />}
            <span>Preview Plan</span>
          </button>
          <button
            type="submit"
            disabled={launching}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0B5D4B] hover:bg-[#084739] disabled:opacity-60 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
          >
            {launching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            <span>{launching ? 'Starting...' : `Run ${mode} Intelligence ($0)`}</span>
          </button>
        </div>

        {/* Plan Preview Drawer */}
        {previewPlan && (
          <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold text-zinc-900">
                Planned Intent: <span className="text-[#0B5D4B]">{previewPlan.intent}</span> · Regions:{' '}
                {previewPlan.geographyCodes.join(', ')}
              </div>
              <span className="font-mono text-[11px] text-zinc-600">
                Est. External Calls: {previewPlan.estimatedExternalRequests} / {previewPlan.budget.maxExternalRequests} cap
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {previewPlan.steps.map((s) => (
                <div key={s.stepId} className="p-2 rounded-lg bg-white border border-zinc-200 text-[10px]">
                  <div className="font-mono text-zinc-400">{s.pillar}</div>
                  <div className="font-bold text-zinc-800 truncate">{s.agentLabel}</div>
                  <div className="text-[#0B5D4B] mt-0.5">{s.reusedFromMemory ? 'Memory Reuse' : 'Live/Verify'}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </form>

      {/* Run Switcher & Selected Autonomous Dossier */}
      {loading ? (
        <div className="p-10 text-center text-xs text-zinc-500 bg-white border border-zinc-200 rounded-2xl">
          Loading autonomous runs...
        </div>
      ) : !activeRun ? (
        <div className="p-10 text-center text-xs text-zinc-500 bg-white border border-zinc-200 rounded-2xl">
          No autonomous runs yet. Enter your business objective above to orchestrate all 10 specialized intelligence agents.
        </div>
      ) : (
        <div className="space-y-5">
          {runs.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {runs.slice(0, 8).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedRunId(r.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer max-w-[260px] truncate ${
                    r.id === activeRun.id
                      ? 'bg-[#111210] text-white border-[#111210]'
                      : 'bg-white text-zinc-700 border-zinc-200 hover:border-emerald-300'
                  }`}
                >
                  [{r.mode}] {r.objective}
                </button>
              ))}
            </div>
          )}

          {/* Active Run Status & Agent Progress Grid */}
          <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-2xs space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-zinc-900 text-white text-[10px] font-mono font-bold">
                    {activeRun.mode}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      activeRun.status === 'COMPLETED'
                        ? 'bg-emerald-50 text-[#0B5D4B] border border-emerald-200'
                        : activeRun.status === 'CANCELLED' || activeRun.status === 'FAILED'
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : 'bg-amber-50 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {activeRun.status} ({activeRun.progressPercent}%)
                  </span>
                  <span className="text-[11px] font-mono text-zinc-500">
                    Ext: {activeRun.externalRequestsUsed}/{activeRun.plan.budget.maxExternalRequests} · LLM:{' '}
                    {activeRun.modelCallsUsed}/{activeRun.plan.budget.maxModelCalls} · Cost: $0.00
                  </span>
                </div>
                <h4 className="text-base font-bold text-zinc-950">{activeRun.objective}</h4>
              </div>

              <div className="flex items-center gap-2">
                {['QUEUED', 'PLANNING', 'RUNNING'].includes(activeRun.status) && (
                  <button
                    type="button"
                    onClick={() => handleCancel(activeRun.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-bold cursor-pointer"
                  >
                    <Square className="w-3 h-3" />
                    <span>Cancel</span>
                  </button>
                )}
                {['CANCELLED', 'FAILED', 'PARTIAL'].includes(activeRun.status) && (
                  <button
                    type="button"
                    onClick={() => handleResume(activeRun.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0B5D4B] hover:bg-[#084739] text-white rounded-lg text-xs font-bold cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Resume Checkpoint</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDelete(activeRun.id)}
                  className="p-1.5 text-zinc-400 hover:text-rose-600 cursor-pointer"
                  title="Delete run"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Progress Bar */}
            <div className="w-full h-2 bg-zinc-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#0B5D4B] transition-all duration-300"
                style={{ width: `${activeRun.progressPercent}%` }}
              />
            </div>

            {/* 10 Agent DAG Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {activeRun.plan.steps.map((s) => (
                <div
                  key={s.stepId}
                  className={`p-2.5 rounded-xl border text-[11px] space-y-1 ${
                    s.status === 'COMPLETED'
                      ? 'bg-emerald-50/40 border-emerald-200'
                      : s.status === 'RUNNING'
                        ? 'bg-amber-50/60 border-amber-300'
                        : s.status === 'FAILED' || s.status === 'CANCELLED'
                          ? 'bg-rose-50/50 border-rose-200'
                          : 'bg-zinc-50 border-zinc-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[9px] text-zinc-500">{s.pillar}</span>
                    <span className="font-mono text-[9px] font-bold text-zinc-700">
                      {s.reusedFromMemory ? 'MEMORY' : s.status}
                    </span>
                  </div>
                  <div className="font-bold text-zinc-900 leading-tight">{s.agentLabel}</div>
                  {s.summary && <p className="text-[10px] text-zinc-600 line-clamp-2">{s.summary}</p>}
                  {s.error && <p className="text-[10px] text-rose-700 line-clamp-2">{s.error}</p>}
                </div>
              ))}
            </div>
          </div>

          {/* Complete 4-Pillar Business Outcomes Report */}
          {activeRun.report && (
            <div className="space-y-5">
              {/* Executive Synthesis + Verification Trust */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-8 bg-white border border-zinc-200 rounded-2xl p-5 shadow-2xs space-y-3">
                  <h5 className="text-xs font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                    <Activity className="w-4 h-4 text-[#0B5D4B]" />
                    <span>Executive Synthesis &amp; Business Outcomes</span>
                  </h5>
                  <p className="text-sm text-zinc-900 leading-relaxed font-medium">
                    {activeRun.report.executiveSummary}
                  </p>
                  {activeRun.report.pillarUnderstand.macroHighlights.length > 0 && (
                    <div className="pt-2 border-t border-zinc-100 space-y-1">
                      <div className="text-[10px] font-mono uppercase text-zinc-500">Understand · Market &amp; Macro Context</div>
                      {activeRun.report.pillarUnderstand.macroHighlights.map((m, i) => (
                        <div key={i} className="text-xs text-zinc-700">• {m}</div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-4 bg-white border border-zinc-200 rounded-2xl p-5 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between">
                    <h5 className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-[#0B5D4B]" />
                      <span>Evidence Verification</span>
                    </h5>
                    <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[#0B5D4B] font-mono text-xs font-bold">
                      {activeRun.report.pillarDecide.verification.overallTrustScore}% Trust
                    </span>
                  </div>
                  <div className="text-xs text-zinc-600 space-y-1">
                    <div>
                      Cited Claims: <strong>{activeRun.report.pillarDecide.verification.verifiedCount}</strong> /{' '}
                      {activeRun.report.pillarDecide.verification.totalClaimsEvaluated}
                    </div>
                    <div>
                      Contradictions Detected:{' '}
                      <strong>{activeRun.report.pillarDecide.verification.contradictoryPairs.length}</strong>
                    </div>
                  </div>
                  {activeRun.report.pillarDecide.verification.missingInformation.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-amber-50/70 border border-amber-200 text-[11px] text-amber-900 space-y-1">
                      <div className="font-bold flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Missing Evidence Disclosures</span>
                      </div>
                      {activeRun.report.pillarDecide.verification.missingInformation.map((m, i) => (
                        <div key={i}>• {m}</div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Decide -> Execute: Strategic Alternatives */}
              <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-2xs space-y-4">
                <div className="flex items-center justify-between">
                  <h5 className="text-xs font-bold uppercase tracking-wider text-zinc-700 flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#0B5D4B]" />
                    <span>Decide &amp; Execute · Recommended Strategic Alternatives</span>
                  </h5>
                  <button
                    type="button"
                    onClick={() => setActiveView('tasks')}
                    className="text-xs font-semibold text-[#0B5D4B] hover:underline cursor-pointer"
                  >
                    Open Execution Tasks →
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {activeRun.report.pillarDecide.alternatives.map((alt, idx) => (
                    <div key={alt.id} className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <h6 className="font-bold text-zinc-950 text-sm leading-snug">{alt.title}</h6>
                        <span className="px-2 py-0.5 rounded bg-emerald-100 text-[#0B5D4B] text-[10px] font-bold shrink-0">
                          {alt.recommendedPriority}
                        </span>
                      </div>
                      <p className="text-zinc-700 leading-relaxed">{alt.rationale}</p>
                      <div className="text-[11px] text-zinc-600">
                        <strong>Trade-offs:</strong> {alt.tradeOffs.join(' · ')}
                      </div>
                      <div className="text-[11px] text-zinc-600">
                        <strong>Assumptions:</strong> {alt.assumptions.join(' · ')}
                      </div>
                      <div className="pt-2 border-t border-zinc-200/80 flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono text-zinc-500">
                          Linked evidence: {alt.supportingEvidenceIds.length} citation(s)
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCreateTask(activeRun.id, idx)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#111210] hover:bg-zinc-800 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Convert to Execution Task</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Verified Evidence & On-Demand Monitoring */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 bg-white border border-zinc-200 rounded-2xl p-5 shadow-2xs space-y-3">
                  <h5 className="text-xs font-bold text-zinc-900">
                    Traceable Evidence Citations ({activeRun.evidence.length})
                  </h5>
                  {activeRun.evidence.length === 0 ? (
                    <p className="text-xs text-zinc-500">No external citations required for this memory-backed deterministic summary.</p>
                  ) : (
                    <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                      {activeRun.evidence.map((ev) => (
                        <div key={ev.id} className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/80 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-zinc-900 truncate">{ev.title}</span>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white border border-zinc-200 shrink-0">
                              {ev.providerId}
                            </span>
                          </div>
                          <p className="text-zinc-700 text-[11px] leading-snug">{ev.claim}</p>
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-500 pt-1">
                            <span>{ev.licenseTag}</span>
                            <a
                              href={ev.sourceUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[#0B5D4B] font-semibold hover:underline"
                            >
                              <span>Verify Source</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* On-Demand Bounded Monitoring Controls */}
                <div className="lg:col-span-5 bg-white border border-zinc-200 rounded-2xl p-5 shadow-2xs space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h5 className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-[#0B5D4B]" />
                      <span>Monitoring Targets ({monitors.length})</span>
                    </h5>
                    <button
                      type="button"
                      onClick={handleSweepMonitors}
                      disabled={sweeping}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 rounded-lg text-[11px] font-semibold cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${sweeping ? 'animate-spin' : ''}`} />
                      <span>{sweeping ? 'Sweeping...' : 'On-Demand Sweep'}</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-zinc-500">
                    Executes bounded HTTP 304 / SHA-256 diff checks cleanly (manual/on-demand on serverless or via scheduled GitHub Actions).
                  </p>
                  {monitors.length === 0 ? (
                    <div className="p-4 rounded-xl bg-zinc-50 border border-dashed border-zinc-200 text-[11px] text-zinc-500 text-center">
                      No monitoring targets registered yet. Launch a run with competitor URLs to auto-watch pricing/positioning changes.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {monitors.slice(0, 5).map((m) => (
                        <div key={m.id} className="p-2.5 rounded-xl bg-zinc-50 border border-zinc-200 flex items-center justify-between gap-2 text-[11px]">
                          <div className="min-w-0">
                            <div className="font-bold text-zinc-900 truncate">{m.label || m.targetUrl}</div>
                            <div className="text-[10px] text-zinc-500 truncate">{m.targetUrl}</div>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-white border border-zinc-200 font-mono text-[10px] font-semibold shrink-0">
                            {m.lastStatus}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {activeRun.report.limitations.length > 0 && (
                <div className="p-4 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-900 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4" />
                    <span>Honest Limitations &amp; Partial Failures ($0 Policy)</span>
                  </div>
                  {activeRun.report.limitations.map((lim, i) => (
                    <div key={i} className="text-[11px]">• {lim}</div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
