import React, { Suspense, useEffect, useState } from 'react';
import {
  Network,
  Clock,
  ShieldCheck,
  Lightbulb,
  GitBranch,
  Play,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Search,
  FlaskConical,
  ArrowRight,
  Database,
  Layers,
  Sparkles,
  ExternalLink,
  Sliders,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  CompetitorHistoryComparison,
  Evidence,
  IntelligenceCenterOverview,
  IntelligenceEdge,
  IntelligenceEntityNode,
  MarketObservation,
  MoatBenchmarkMetrics,
  OutcomeRetrievalMatch,
  RIGEntityType,
} from '../../types';
import { HeadlineEntrance } from '../common/HeadlineEntrance';

type AdvantageTab = 'graph' | 'timeline' | 'evidence' | 'opportunities' | 'learning' | 'compounding' | 'demo';

const LazyPhase4CompoundingTab = React.lazy(() =>
  import('./Phase4CompoundingTab').then((m) => ({ default: m.Phase4CompoundingTab }))
);

const ENTITY_COLORS: Record<string, string> = {
  COMPANY: 'bg-[#111210] text-white border-zinc-800',
  COMPETITOR: 'bg-rose-600 text-white border-rose-700',
  PRICING_CHANGE: 'bg-amber-500 text-zinc-950 border-amber-600',
  PRODUCT_LAUNCH: 'bg-sky-600 text-white border-sky-700',
  CLAIM: 'bg-emerald-600 text-white border-emerald-700',
  EVIDENCE_SOURCE: 'bg-zinc-700 text-white border-zinc-800',
  OPPORTUNITY: 'bg-violet-600 text-white border-violet-700',
  THREAT: 'bg-orange-600 text-white border-orange-700',
  DECISION: 'bg-[#084739] text-white border-[#084739]',
  ACTION: 'bg-teal-600 text-white border-teal-700',
  OUTCOME: 'bg-emerald-700 text-white border-emerald-800',
};

const INVESTOR_DEMO_STEPS: { step: number; title: string; focus: string }[] = [
  { step: 1, title: 'Initialize Company & Market Baseline', focus: 'RIG Company, Market & Segment anchors' },
  { step: 2, title: 'Capture Competitor Baseline (T-30d)', focus: 'Captured Competitor Baseline ($49/mo Pro Tier + 14-day trial)' },
  { step: 3, title: 'Collapse Duplicate Claim Across Sources', focus: 'EIE canonical hashing suppresses G2 paraphrase' },
  { step: 4, title: 'Log Temporal Pricing Shift (Today)', focus: 'TMM diffs $49/mo -> $79/mo (paid only)' },
  { step: 5, title: 'Classify Cross-Source Contradiction', focus: 'Preserves $79 official vs $59 partner review' },
  { step: 6, title: 'Rank Market Signal & Filter Noise', focus: 'SIE scores pricing +61% #1; suppresses copy tweak' },
  { step: 7, title: 'Discover Structured Opportunity', focus: 'ODE separates Observed Facts vs Hypothesis' },
  { step: 8, title: 'Propose Grounded Strategic Move', focus: 'Linked evidence recommendation for switchers' },
  { step: 9, title: 'Provision & Complete Execution Action', focus: 'War Room action sprint executed with trace' },
  { step: 10, title: 'Log Real-World Decision Outcomes', focus: 'Records FAILED discount blitz & SUCCEEDED sandbox' },
  { step: 11, title: 'Auto-Calibrate Next Strategy Brief', focus: 'DIL lowers discount confidence & boosts sandbox' },
];

export const IntelligenceAdvantageCenterView: React.FC = () => {
  const { activeWorkspace, addToast } = useWorkspace();
  const [overview, setOverview] = useState<IntelligenceCenterOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<AdvantageTab>('graph');

  // Graph Explorer state
  const [entityFilter, setEntityFilter] = useState<RIGEntityType | 'ALL'>('ALL');
  const [selectedNodeDetail, setSelectedNodeDetail] = useState<{
    node: IntelligenceEntityNode;
    edges: IntelligenceEdge[];
    neighbors: IntelligenceEntityNode[];
    timeline: MarketObservation[];
    supportingEvidence: Evidence[];
  } | null>(null);

  // Competitor comparison state
  const [selectedCompName, setSelectedCompName] = useState<string>('');
  const [compComparison, setCompComparison] = useState<CompetitorHistoryComparison | null>(null);

  // DIL query state
  const [dilQuery, setDilQuery] = useState('Match competitor 20% discount vs instant sandbox');
  const [dilMatches, setDilMatches] = useState<OutcomeRetrievalMatch[]>([]);
  const [benchmark, setBenchmark] = useState<MoatBenchmarkMetrics | null>(null);
  const [runningStep, setRunningStep] = useState<number | null>(null);
  const [lastStepLog, setLastStepLog] = useState<{ title: string; summary: string } | null>(null);

  const loadOverview = async () => {
    try {
      setLoading(true);
      const res = await api.getIntelligenceCenterOverview();
      setOverview(res.overview);
      setDilMatches(res.overview.decisionIntelligence.topLessons || []);

      const firstComp = res.overview.graph.nodes.find(n => n.entityType === 'COMPETITOR');
      if (firstComp && !selectedCompName) {
        setSelectedCompName(firstComp.label);
      }
      if (!selectedNodeDetail && res.overview.graph.nodes.length > 0) {
        inspectNode(res.overview.graph.nodes[0].id);
      }
    } catch (err: any) {
      addToast(err.message || 'Failed to load Intelligence Advantage Center', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, [activeWorkspace?.id]);

  const inspectNode = async (nodeId: string) => {
    try {
      const res = await api.getRigEntityDetail(nodeId);
      setSelectedNodeDetail({
        node: res.node,
        edges: res.edges,
        neighbors: res.neighbors,
        timeline: res.timeline,
        supportingEvidence: res.supportingEvidence,
      });
    } catch (err: any) {
      addToast(err.message || 'Failed to inspect entity node', 'error');
    }
  };

  const handleCompareCompetitor = async (compName: string) => {
    setSelectedCompName(compName);
    if (!compName) return;
    try {
      const res = await api.compareCompetitorHistory(compName);
      setCompComparison(res.comparison);
    } catch (err: any) {
      addToast(err.message || 'Failed to load competitor history diff', 'error');
    }
  };

  const handleEvaluateEvidence = async () => {
    try {
      await api.evaluateWorkspaceEvidence();
      addToast('Evidence Quality, Dedup & Knowledge Gaps refreshed.', 'success');
      await loadOverview();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleResolveGap = async (gapId: string) => {
    try {
      await api.resolveKnowledgeGap(gapId);
      addToast('Knowledge gap marked resolved.', 'success');
      await loadOverview();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleDiscoverOpportunities = async () => {
    try {
      await api.discoverStructuredOpportunities();
      addToast('Structured opportunities derived from Intelligence Graph.', 'success');
      await loadOverview();
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleSearchLearnings = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    try {
      const res = await api.retrieveDecisionLearnings(dilQuery);
      setDilMatches(res.topLessons || []);
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleRunBenchmark = async () => {
    try {
      const res = await api.runMoatBenchmark();
      setBenchmark(res.metrics);
      addToast(`Benchmark suite complete: ${res.metrics.overallCompositeScore}% pass across ${res.metrics.datasetSize} cases.`, 'success');
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleRunDemoStep = async (step: number) => {
    try {
      setRunningStep(step);
      const res = await api.runInvestorDemoStep(step);
      setOverview(res.overview);
      setDilMatches(res.overview.decisionIntelligence.topLessons || []);
      setLastStepLog({ title: res.title, summary: res.summary });
      addToast(res.title, 'success');
      const firstComp = res.overview.graph.nodes.find(n => n.entityType === 'COMPETITOR');
      if (firstComp) {
        setSelectedCompName(firstComp.label);
        handleCompareCompetitor(firstComp.label).catch(() => {});
      }
    } catch (err: any) {
      addToast(err.message || 'Demo step failed', 'error');
    } finally {
      setRunningStep(null);
    }
  };

  if (loading && !overview) {
    return (
      <div className="flex items-center justify-center h-64 text-zinc-500 text-sm">
        <RefreshCw className="w-4 h-4 animate-spin mr-2" /> Synchronizing ResearchFlow Intelligence Graph...
      </div>
    );
  }

  const m = overview?.compoundingMetrics;
  const filteredNodes = (overview?.graph.nodes || []).filter(
    n => entityFilter === 'ALL' || n.entityType === entityFilter
  );
  const compNodes = (overview?.graph.nodes || []).filter(n => n.entityType === 'COMPETITOR');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <HeadlineEntrance
            as="h1"
            className="text-2xl font-bold tracking-tight text-zinc-900"
          >
            Intelligence Advantage Center
          </HeadlineEntrance>
          <p className="text-sm text-zinc-600 mt-1">
            Persistent ResearchFlow Intelligence Graph (RIG), Temporal Market Memory (TMM), Evidence Provenance, and Closed-Loop Decision Learning for{' '}
            <span className="font-semibold text-zinc-800">{overview?.workspaceName || activeWorkspace?.name}</span>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={loadOverview}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Sync Graph
          </button>
          <button
            onClick={() => setActiveTab('demo')}
            className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0B5D4B] hover:bg-[#084739] text-white inline-flex items-center gap-1.5 shadow-sm"
          >
            <Play className="w-3.5 h-3.5" />
            11-Step Investor Demo
          </button>
        </div>
      </div>

      {/* Real DB Compounding KPI Row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Graph Entities', value: m?.entitiesCount ?? 0, sub: `${m?.edgesCount ?? 0} typed edges` },
          { label: 'Temporal Snapshots', value: m?.observationsCount ?? 0, sub: 'immutable state diffs' },
          { label: 'Unique Claims', value: m?.uniqueClaimsCount ?? 0, sub: `${m?.duplicatesCollapsedCount ?? 0} dups collapsed` },
          { label: 'Evidence Grounded', value: `${m?.evidenceGroundedRatio ?? 0}%`, sub: `avg fresh ${m?.avgFreshnessScore ?? 0}/100` },
          { label: 'Open Knowledge Gaps', value: m?.openKnowledgeGapsCount ?? 0, sub: `${m?.unresolvedConflictsCount ?? 0} open conflicts` },
          { label: 'Decisions Evaluated', value: m?.evaluatedDecisionsCount ?? 0, sub: `${m?.successfulDecisionsCount ?? 0} wins fed back` },
        ].map(kpi => (
          <div key={kpi.label} className="bg-white rounded-xl border border-zinc-200 p-3.5 shadow-xs">
            <div className="text-[11px] font-medium text-zinc-500 uppercase tracking-wide">{kpi.label}</div>
            <div className="text-xl font-bold text-zinc-900 mt-1">{kpi.value}</div>
            <div className="text-[11px] text-zinc-500 mt-0.5">{kpi.sub}</div>
          </div>
        ))}
      </div>

      <div className="text-[11px] text-zinc-500 bg-zinc-50 border border-zinc-200 rounded-lg px-3 py-1.5 flex items-center justify-between">
        <span>
          <strong>Epistemic Transparency:</strong> Confidence and trust scores are deterministic workspace heuristics weighted by source authority and recency — not statistical probabilities.
        </span>
        <span className="hidden sm:inline text-zinc-400">Workspace-isolated ({overview?.workspaceId})</span>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-zinc-200 pb-2">
        {[
          { id: 'graph', label: 'Entity Graph (RIG)', icon: Network },
          { id: 'timeline', label: 'Market Timeline & Diff (TMM)', icon: Clock },
          { id: 'evidence', label: 'Evidence & Gaps (EIE)', icon: ShieldCheck },
          { id: 'opportunities', label: 'Opportunities & Signals (ODE/SIE)', icon: Lightbulb },
          { id: 'learning', label: 'Decision Loop & Benchmark (DIL)', icon: GitBranch },
          { id: 'compounding', label: 'Compounding & Personalization', icon: Sliders },
          { id: 'demo', label: '11-Step Investor Walkthrough', icon: Sparkles },
        ].map(t => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id as AdvantageTab)}
              className={`px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                active
                  ? 'bg-zinc-900 text-white'
                  : 'bg-white text-zinc-600 border border-zinc-200 hover:bg-zinc-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: RIG Entity Explorer */}
      {activeTab === 'graph' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-white rounded-xl border border-zinc-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-zinc-900">Graph Entities ({filteredNodes.length})</h3>
              <select
                value={entityFilter}
                onChange={e => setEntityFilter(e.target.value as any)}
                className="text-xs border border-zinc-200 rounded-lg px-2.5 py-1.5 bg-zinc-50"
              >
                <option value="ALL">All Entity Types</option>
                {['COMPANY', 'COMPETITOR', 'PRICING_CHANGE', 'PRODUCT_LAUNCH', 'CLAIM', 'EVIDENCE_SOURCE', 'OPPORTUNITY', 'THREAT', 'DECISION', 'ACTION', 'OUTCOME'].map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>

            {filteredNodes.length === 0 ? (
              <div className="text-center py-10 text-xs text-zinc-500">
                No entities recorded yet in this workspace. Run a Research Job, map your War Room market, or run the 11-Step Investor Walkthrough.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[460px] overflow-y-auto pr-1">
                {filteredNodes.map(node => {
                  const isSel = selectedNodeDetail?.node.id === node.id;
                  const badgeStyle = ENTITY_COLORS[node.entityType] || 'bg-zinc-700 text-white border-zinc-800';
                  return (
                    <button
                      key={node.id}
                      onClick={() => inspectNode(node.id)}
                      className={`text-left p-3 rounded-lg border transition-all ${
                        isSel
                          ? 'border-[#0B5D4B] bg-emerald-50/40 ring-1 ring-[#0B5D4B]'
                          : 'border-zinc-200 hover:border-zinc-300 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${badgeStyle}`}>
                          {node.entityType}
                        </span>
                        <span className="text-[10px] font-semibold text-zinc-500">
                          {node.epistemicStatus} · {node.confidenceScore}/100
                        </span>
                      </div>
                      <div className="text-xs font-bold text-zinc-900 mt-1.5 line-clamp-1">{node.label}</div>
                      <div className="text-[11px] text-zinc-600 mt-0.5 line-clamp-2">{node.summary}</div>
                      <div className="text-[10px] text-zinc-400 mt-1.5 flex items-center justify-between">
                        <span>v{node.version} · {node.observationCount} obs</span>
                        <span>freshness {node.freshnessScore}%</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 bg-white rounded-xl border border-zinc-200 p-4 space-y-4">
            <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-[#0B5D4B]" />
              Node Relationships & Evidence Lineage
            </h3>
            {!selectedNodeDetail ? (
              <div className="text-xs text-zinc-500 py-8 text-center">Select any graph node to inspect its connected relationships and observation history.</div>
            ) : (
              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-lg bg-zinc-50 border border-zinc-200">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-zinc-900 text-sm">{selectedNodeDetail.node.label}</span>
                    <span className="px-2 py-0.5 rounded bg-zinc-200 text-zinc-800 text-[10px] font-semibold">
                      {selectedNodeDetail.node.epistemicStatus}
                    </span>
                  </div>
                  <p className="text-zinc-600 mt-1">{selectedNodeDetail.node.summary}</p>
                  <div className="text-[11px] text-zinc-500 mt-2">
                    First seen: {selectedNodeDetail.node.firstObservedAt.slice(0, 10)} · Updated: {selectedNodeDetail.node.lastObservedAt.slice(0, 10)}
                  </div>
                </div>

                <div>
                  <div className="font-semibold text-zinc-700 mb-1.5">
                    Connected Graph Edges ({selectedNodeDetail.edges.length})
                  </div>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto">
                    {selectedNodeDetail.edges.map(edge => {
                      const otherId = edge.sourceNodeId === selectedNodeDetail.node.id ? edge.targetNodeId : edge.sourceNodeId;
                      const other = selectedNodeDetail.neighbors.find(n => n.id === otherId);
                      const dir = edge.sourceNodeId === selectedNodeDetail.node.id ? '->' : '<-';
                      return (
                        <button
                          key={edge.id}
                          onClick={() => other && inspectNode(other.id)}
                          className="w-full text-left px-2.5 py-1.5 rounded border border-zinc-200 hover:bg-zinc-50 flex items-center justify-between gap-2"
                        >
                          <span className="truncate">
                            <span className="font-mono text-[10px] text-[#0B5D4B] font-semibold">{dir} {edge.relationType}</span>{' '}
                            <span className="font-medium text-zinc-800">{other?.label || otherId}</span>
                          </span>
                          <span className="text-[10px] text-zinc-400 shrink-0">{edge.confidenceScore}%</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="font-semibold text-zinc-700 mb-1.5">
                    Node Temporal History ({selectedNodeDetail.timeline.length})
                  </div>
                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {selectedNodeDetail.timeline.length === 0 ? (
                      <div className="text-zinc-400">No field mutations logged yet.</div>
                    ) : (
                      selectedNodeDetail.timeline.map(obs => (
                        <div key={obs.id} className="p-2 rounded bg-amber-50/50 border border-amber-200/60 text-[11px]">
                          <div className="font-semibold text-zinc-800">{obs.fieldChanged}: {obs.changeSummary}</div>
                          <div className="text-zinc-500 mt-0.5">{obs.recordedAt.slice(0, 16).replace('T', ' ')}</div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Temporal Market Memory & Competitor History Diff */}
      {activeTab === 'timeline' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 bg-white rounded-xl border border-zinc-200 p-4 space-y-3">
            <h3 className="text-sm font-bold text-zinc-900">Competitor Historical State Comparison</h3>
            <div className="flex items-center gap-2">
              <select
                value={selectedCompName}
                onChange={e => handleCompareCompetitor(e.target.value)}
                className="flex-1 text-xs border border-zinc-200 rounded-lg px-3 py-2 bg-zinc-50"
              >
                <option value="">Select a tracked competitor...</option>
                {compNodes.map(c => (
                  <option key={c.id} value={c.label}>{c.label}</option>
                ))}
              </select>
              <button
                onClick={() => selectedCompName && handleCompareCompetitor(selectedCompName)}
                className="px-3 py-2 text-xs font-semibold rounded-lg bg-zinc-900 text-white"
              >
                Compare History
              </button>
            </div>

            {compComparison ? (
              <div className="space-y-3 text-xs">
                <div className="p-3 rounded-lg bg-zinc-50 border border-zinc-200">
                  <div className="font-bold text-zinc-900">{compComparison.competitorName}</div>
                  <div className="text-zinc-500 mt-0.5">
                    Window: {compComparison.fromTimestamp.slice(0, 10)} {'->'} {compComparison.toTimestamp.slice(0, 10)} · {compComparison.totalObservations} observations
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="font-semibold text-zinc-700">Detected Field Transitions ({compComparison.changedFields.length})</div>
                  {compComparison.changedFields.length === 0 ? (
                    <div className="text-zinc-500 p-3 border border-dashed border-zinc-200 rounded-lg">
                      No field mutations detected between historical baseline and current state yet.
                    </div>
                  ) : (
                    compComparison.changedFields.map((diff, i) => (
                      <div key={i} className="p-3 rounded-lg border border-amber-200 bg-amber-50/40 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-zinc-900 uppercase text-[11px]">{diff.field}</span>
                          <span className="text-[10px] text-zinc-500">{diff.observedAt.slice(0, 10)} · conf {diff.confidenceScore}%</span>
                        </div>
                        <div className="text-rose-700 line-through">Previous: {String(diff.previousValue ?? 'None')}</div>
                        <div className="text-emerald-800 font-medium">Current: {String(diff.currentValue)}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            ) : (
              <div className="text-xs text-zinc-500 py-8 text-center">Select a competitor and click Compare History to inspect longitudinal state transitions.</div>
            )}
          </div>

          <div className="lg:col-span-6 bg-white rounded-xl border border-zinc-200 p-4 space-y-3">
            <h3 className="text-sm font-bold text-zinc-900">Workspace Market Observation Ledger ({overview?.recentTimeline.length || 0})</h3>
            <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
              {(overview?.recentTimeline || []).map(obs => (
                <div key={obs.id} className="p-3 rounded-lg border border-zinc-200 bg-zinc-50/40 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-zinc-900">{obs.entityLabel}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-zinc-200 text-zinc-700 font-semibold">
                      {obs.verificationState} · {obs.fieldChanged}
                    </span>
                  </div>
                  <p className="text-zinc-700 mt-1">{obs.changeSummary}</p>
                  <div className="text-[10px] text-zinc-500 mt-1 flex items-center justify-between">
                    <span>{obs.recordedAt.slice(0, 16).replace('T', ' ')}</span>
                    {obs.sourceUrl && (
                      <span className="inline-flex items-center gap-1 text-[#0B5D4B] truncate max-w-[220px]">
                        {obs.sourceUrl} <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Evidence Intelligence Engine (EIE) */}
      {activeTab === 'evidence' && overview && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="text-xs text-zinc-600">
              Source authority heuristics, canonical deduplication, conflict classification, and uncertainty audit.
            </div>
            <button
              onClick={handleEvaluateEvidence}
              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-zinc-900 text-white hover:bg-zinc-800"
            >
              Re-Run EIE Audit
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
            <div className="bg-white p-3.5 rounded-xl border border-zinc-200">
              <div className="text-zinc-500">Avg Source Trust Score</div>
              <div className="text-xl font-bold text-zinc-900 mt-1">{overview.evidenceQuality.avgTrustScore}/100</div>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-zinc-200">
              <div className="text-zinc-500">Duplicates Collapsed</div>
              <div className="text-xl font-bold text-emerald-700 mt-1">{overview.evidenceQuality.duplicatesCollapsedCount}</div>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-zinc-200">
              <div className="text-zinc-500">Concurrent Contradictions</div>
              <div className="text-xl font-bold text-rose-700 mt-1">{overview.evidenceQuality.conflictBreakdown.concurrentContradictions}</div>
            </div>
            <div className="bg-white p-3.5 rounded-xl border border-zinc-200">
              <div className="text-zinc-500">Temporal Price/Policy Shifts</div>
              <div className="text-xl font-bold text-amber-700 mt-1">{overview.evidenceQuality.conflictBreakdown.temporalStateChanges}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-white rounded-xl border border-zinc-200 p-4 space-y-3">
              <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                Detected Knowledge Gaps ({overview.evidenceQuality.knowledgeGaps.length})
              </h3>
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {overview.evidenceQuality.knowledgeGaps.length === 0 ? (
                  <div className="text-xs text-zinc-500 py-6 text-center">No open knowledge gaps flagged.</div>
                ) : (
                  overview.evidenceQuality.knowledgeGaps.map(gap => (
                    <div key={gap.id} className="p-3 rounded-lg border border-zinc-200 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-zinc-900">{gap.topic}</span>
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          gap.severity === 'HIGH' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
                        }`}>{gap.severity}</span>
                      </div>
                      <p className="text-zinc-600">{gap.gapDescription}</p>
                      <div className="text-[11px] text-[#0B5D4B] bg-emerald-50 px-2 py-1 rounded">
                        Verify: {gap.recommendedVerificationQuery}
                      </div>
                      {gap.status === 'OPEN' && (
                        <button
                          onClick={() => handleResolveGap(gap.id)}
                          className="text-[11px] font-semibold text-emerald-700 hover:underline mt-1"
                        >
                          Mark Resolved
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-zinc-200 p-4 space-y-3">
              <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-1.5">
                <Database className="w-4 h-4 text-[#0B5D4B]" />
                Domain Source Authority Profiles ({overview.evidenceQuality.sourceProfiles.length})
              </h3>
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {overview.evidenceQuality.sourceProfiles.map(prof => (
                  <div key={prof.id} className="p-2.5 rounded-lg border border-zinc-200 text-xs flex items-center justify-between gap-3">
                    <div>
                      <div className="font-bold text-zinc-900">{prof.domain}</div>
                      <div className="text-[11px] text-zinc-500">{prof.sourceType} · avg age {prof.avgFreshnessDays}d · conflict rate {Math.round(prof.conflictRate * 100)}%</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold text-[#0B5D4B]">{prof.baseTrustScore}/100</div>
                      <div className="text-[10px] text-zinc-400">trust heuristic</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Structured Opportunities & Signal Ranking (ODE + SIE) */}
      {activeTab === 'opportunities' && overview && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-zinc-900">Structured Market Opportunities ({overview.structuredOpportunities.length})</h3>
              <button
                onClick={handleDiscoverOpportunities}
                className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-violet-600 text-white hover:bg-violet-700"
              >
                Re-Derive from Graph
              </button>
            </div>
            {overview.structuredOpportunities.map(opp => (
              <div key={opp.id} className="bg-white rounded-xl border border-zinc-200 p-4 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm text-zinc-900">{opp.title}</span>
                  <span className="px-2 py-0.5 rounded bg-violet-100 text-violet-800 font-bold text-[10px]">
                    {opp.epistemicStatus} · {opp.confidenceScore}/100
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="p-2.5 rounded bg-emerald-50/60 border border-emerald-200/70">
                    <div className="font-bold text-emerald-900 mb-1">Observed Facts</div>
                    <ul className="list-disc pl-4 space-y-0.5 text-emerald-900">
                      {opp.observedFacts.map((f, i) => <li key={i}>{f}</li>)}
                    </ul>
                  </div>
                  <div className="p-2.5 rounded bg-sky-50/60 border border-sky-200/70">
                    <div className="font-bold text-sky-900 mb-1">Inferences & Unvalidated Hypotheses</div>
                    <ul className="list-disc pl-4 space-y-0.5 text-sky-900">
                      {opp.analyticalInferences.map((inf, i) => <li key={`i-${i}`}>{inf}</li>)}
                      {opp.unvalidatedHypotheses.map((h, i) => <li key={`h-${i}`} className="italic">Hypothesis: {h}</li>)}
                    </ul>
                  </div>
                </div>
                {opp.missingInformation.length > 0 && (
                  <div className="p-2 rounded bg-amber-50 border border-amber-200 text-amber-900">
                    <strong>Missing Info:</strong> {opp.missingInformation.join(' ')}
                  </div>
                )}
                <div className="text-[11px] text-zinc-600 pt-1 border-t border-zinc-100">
                  <strong>Validation Experiment:</strong> {opp.cheapestValidationExperiment}
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-5 bg-white rounded-xl border border-zinc-200 p-4 space-y-3 h-fit">
            <h3 className="text-sm font-bold text-zinc-900">Ranked Competitive Signals ({overview.rankedSignals.length})</h3>
            <div className="space-y-2 max-h-[520px] overflow-y-auto">
              {overview.rankedSignals.length === 0 ? (
                <div className="text-xs text-zinc-500 py-8 text-center">No competitive change alerts logged yet.</div>
              ) : (
                overview.rankedSignals.map(sig => (
                  <div
                    key={sig.id}
                    className={`p-3 rounded-lg border text-xs ${
                      sig.isNoiseFiltered ? 'bg-zinc-50 border-zinc-200 opacity-65' : 'bg-white border-zinc-200'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-zinc-900">{sig.competitorName} · {sig.changeType}</span>
                      <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                        sig.isNoiseFiltered ? 'bg-zinc-200 text-zinc-700' : 'bg-emerald-100 text-emerald-800'
                      }`}>
                        {sig.isNoiseFiltered ? 'NOISE FILTERED' : `Rank Score ${sig.compositeRankScore}/100`}
                      </span>
                    </div>
                    <div className="text-zinc-700 mt-1">{sig.title}</div>
                    <div className="text-[10px] text-zinc-500 mt-1.5 flex flex-wrap gap-2">
                      <span>Novelty {sig.noveltyScore}</span>
                      <span>Source {sig.sourceQualityScore}</span>
                      <span>Evidence {sig.evidenceStrengthScore}</span>
                      <span>Relevance {sig.objectiveRelevanceScore}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Decision Intelligence Loop & Reproducible Benchmark */}
      {activeTab === 'learning' && overview && (
        <div className="space-y-5">
          <div className="bg-white rounded-xl border border-zinc-200 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-zinc-900">Decision Intelligence Loop (Outcome Retrieval)</h3>
                <p className="text-xs text-zinc-500">
                  Queries past strategic outcomes inside your workspace and adjusts confidence heuristics on matching proposals.
                </p>
              </div>
              <form onSubmit={handleSearchLearnings} className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2.5" />
                  <input
                    value={dilQuery}
                    onChange={e => setDilQuery(e.target.value)}
                    placeholder="Test strategy query..."
                    className="pl-8 pr-3 py-1.5 text-xs border border-zinc-200 rounded-lg w-64"
                  />
                </div>
                <button type="submit" className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-zinc-900 text-white">
                  Retrieve Lessons
                </button>
              </form>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {dilMatches.length === 0 ? (
                <div className="text-zinc-500 py-4 col-span-2 text-center">
                  No evaluated decision outcomes logged yet. Evaluate an outcome in War Room or run Step 10 of the Investor Demo.
                </div>
              ) : (
                dilMatches.map(match => (
                  <div key={match.decisionId} className="p-3 rounded-lg border border-zinc-200 bg-zinc-50/50 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-zinc-900">{match.title}</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        match.status === 'SUCCESS'
                          ? 'bg-emerald-100 text-emerald-800'
                          : match.status === 'FAILED'
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-amber-100 text-amber-800'
                      }`}>
                        {match.status} ({match.confidenceAdjustment >= 0 ? `+${match.confidenceAdjustment}` : match.confidenceAdjustment} pts)
                      </span>
                    </div>
                    <div className="text-zinc-600">Target: {match.targetOutcome}</div>
                    <div className="text-zinc-800 font-medium">Observed: {match.actualOutcome}</div>
                    {match.learningNotes && <div className="text-[#0B5D4B] italic">Lesson: {match.learningNotes}</div>}
                    <div className="text-[10px] text-zinc-400">
                      Similarity {(match.similarityScore * 100).toFixed(0)}% · Matched terms: {match.matchedTerms.join(', ') || 'context'}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white rounded-xl border border-zinc-200 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-1.5">
                  <FlaskConical className="w-4 h-4 text-[#0B5D4B]" />
                  Reproducible Moat Evaluation Benchmark
                </h3>
                <p className="text-xs text-zinc-500">
                  Measures deterministic fidelity across provenance, dedup P/R, contradictions vs temporal shifts, entity resolution, outcome retrieval@3, and noise filtering.
                </p>
              </div>
              <button
                onClick={handleRunBenchmark}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#0B5D4B] text-white hover:bg-[#084739]"
              >
                Run Benchmark Suite
              </button>
            </div>

            {benchmark && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-lg bg-zinc-50 border border-zinc-200">
                    <div className="text-zinc-500">Composite Pass Rate</div>
                    <div className="text-lg font-bold text-[#0B5D4B]">{benchmark.overallCompositeScore}% ({benchmark.datasetSize} cases)</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-zinc-50 border border-zinc-200">
                    <div className="text-zinc-500">Dedup Precision / Recall</div>
                    <div className="text-lg font-bold text-zinc-900">
                      {Math.round(benchmark.duplicateDetectionPrecision * 100)}% / {Math.round(benchmark.duplicateDetectionRecall * 100)}%
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-zinc-50 border border-zinc-200">
                    <div className="text-zinc-500">Entity Resolution Acc</div>
                    <div className="text-lg font-bold text-zinc-900">{Math.round(benchmark.entityResolutionAccuracy * 100)}%</div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-zinc-50 border border-zinc-200">
                    <div className="text-zinc-500">Outcome Retrieval@3</div>
                    <div className="text-lg font-bold text-zinc-900">{Math.round(benchmark.outcomeRetrievalRelevanceAt3 * 100)}%</div>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
                  {benchmark.caseResults.map(c => (
                    <div key={c.caseId} className="p-2 rounded border border-zinc-200 flex items-start justify-between gap-2">
                      <div>
                        <span className="font-bold text-zinc-800">{c.caseId} ({c.category}):</span> {c.description}
                        <div className="text-zinc-500 mt-0.5">Actual: {c.actual}</div>
                      </div>
                      <CheckCircle2 className={`w-4 h-4 shrink-0 ${c.passed ? 'text-emerald-600' : 'text-rose-600'}`} />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: Phase 4 Compounding & Personalization (Lazy-Loaded) */}
      {activeTab === 'compounding' && (
        <Suspense
          fallback={
            <div className="bg-white rounded-xl border border-zinc-200 p-8 text-center text-xs text-zinc-500">
              <RefreshCw className="w-4 h-4 animate-spin inline mr-2" /> Loading Compounding Intelligence...
            </div>
          }
        >
          <LazyPhase4CompoundingTab />
        </Suspense>
      )}

      {/* TAB 7: 11-Step Interactive Investor Demo Runner */}
      {activeTab === 'demo' && (
        <div className="bg-white rounded-xl border border-zinc-200 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-200 pb-4">
            <div>
              <h3 className="text-base font-bold text-zinc-900">11-Step Live Investor Walkthrough</h3>
              <p className="text-xs text-zinc-600 mt-0.5">
                Executes genuine database transitions in your active workspace demonstrating why ResearchFlow compounds over time instead of resetting like a stateless prompt.
              </p>
            </div>
            <button
              onClick={() => handleRunDemoStep(0)}
              disabled={runningStep !== null}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#0B5D4B] hover:bg-[#084739] text-white inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
            >
              <Play className="w-3.5 h-3.5" />
              {runningStep === 0 ? 'Running All 11 Steps...' : 'Execute Full 11-Step Flow'}
            </button>
          </div>

          {lastStepLog && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              <div className="font-bold">{lastStepLog.title}</div>
              <div className="mt-0.5">{lastStepLog.summary}</div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {INVESTOR_DEMO_STEPS.map(s => (
              <div key={s.step} className="p-3.5 rounded-xl border border-zinc-200 bg-zinc-50/50 flex flex-col justify-between gap-2.5">
                <div>
                  <div className="text-[10px] font-bold uppercase text-[#0B5D4B]">Stage {s.step} of 11</div>
                  <div className="text-xs font-bold text-zinc-900 mt-0.5">{s.title}</div>
                  <div className="text-[11px] text-zinc-600 mt-1">{s.focus}</div>
                </div>
                <button
                  onClick={() => handleRunDemoStep(s.step)}
                  disabled={runningStep !== null}
                  className="w-full py-1.5 px-2.5 text-xs font-semibold rounded-lg border border-zinc-300 bg-white hover:bg-zinc-100 text-zinc-800 inline-flex items-center justify-center gap-1 disabled:opacity-50"
                >
                  Run Step {s.step} <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
