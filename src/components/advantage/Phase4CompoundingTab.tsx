import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Database,
  Download,
  RefreshCw,
  Sliders,
  Trash2,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useWorkspace } from '../../context/WorkspaceContext';
import { IndustrySlug } from '../../types';

export const Phase4CompoundingTab: React.FC = () => {
  const { activeWorkspace, addToast } = useWorkspace();
  const [bundle, setBundle] = useState<
    Awaited<ReturnType<typeof api.getPhase4CompoundingBundle>>['bundle'] | null
  >(null);
  const [loading, setLoading] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);

  const [selectedIndustry, setSelectedIndustry] = useState<IndustrySlug>('b2b_saas');
  const [buyerSegment, setBuyerSegment] = useState('');
  const [positioning, setPositioning] = useState('');
  const [demandWeight, setDemandWeight] = useState(15);
  const [compGapWeight, setCompGapWeight] = useState(14);
  const [evidenceWeight, setEvidenceWeight] = useState(15);
  const [obsPage, setObsPage] = useState(0);

  const loadBundle = async () => {
    try {
      setLoading(true);
      const res = await api.getPhase4CompoundingBundle();
      setBundle(res.bundle);
      setSelectedIndustry(res.bundle.personalization.industrySlug);
      setBuyerSegment(res.bundle.personalization.primaryBuyerSegment);
      setPositioning(res.bundle.personalization.positioningStatement);
      setDemandWeight(res.bundle.personalization.opportunityWeights.customerDemandFrequency);
      setCompGapWeight(res.bundle.personalization.opportunityWeights.competitorWeaknessGap);
      setEvidenceWeight(res.bundle.personalization.opportunityWeights.evidenceStrength);
    } catch (err: any) {
      addToast(err?.message || 'Failed to load compounding intelligence state', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBundle();
  }, [activeWorkspace?.id]);

  const handleSavePersonalization = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSavingProfile(true);
      await api.savePhase4Personalization({
        industrySlug: selectedIndustry,
        primaryBuyerSegment: buyerSegment,
        positioningStatement: positioning,
        opportunityWeights: {
          ...(bundle?.personalization.opportunityWeights || {
            customerDemandFrequency: 15,
            problemSeverity: 14,
            evidenceStrength: 15,
            evidenceRecency: 10,
            competitorWeaknessGap: 14,
            marketGrowthMacro: 10,
            executionFeasibility: 11,
            strategicFit: 11,
            regulatoryComplexityPenalty: 6,
            uncertaintyPenalty: 8,
          }),
          customerDemandFrequency: demandWeight,
          competitorWeaknessGap: compGapWeight,
          evidenceStrength: evidenceWeight,
        },
      });
      addToast('Saved workspace industry blueprint & weighted opportunity preferences.', 'success');
      await loadBundle();
    } catch (err: any) {
      addToast(err?.message || 'Failed to save workspace preferences', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleExportJson = async () => {
    try {
      const res = await api.exportPhase4Intelligence();
      const blob = new Blob([JSON.stringify(res.exportBundle, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `researchflow-workspace-intelligence-${bundle?.workspaceId || 'export'}.json`;
      a.click();
      URL.revokeObjectURL(url);
      addToast('Exported workspace compounding intelligence JSON bundle.', 'success');
    } catch (err: any) {
      addToast(err?.message || 'Export failed', 'error');
    }
  };

  const handleDeleteObs = async (id: string) => {
    try {
      await api.deleteTemporalObservation(id);
      addToast('Deleted temporal observation cleanly.', 'success');
      await loadBundle();
    } catch (err: any) {
      addToast(err?.message || 'Delete failed', 'error');
    }
  };

  if (loading && !bundle) {
    return (
      <div className="bg-white rounded-xl border border-zinc-200 p-8 text-center text-xs text-zinc-500">
        <RefreshCw className="w-4 h-4 animate-spin inline mr-2" /> Loading Compounding Intelligence & Governance...
      </div>
    );
  }

  if (!bundle) return null;

  const pageSize = 8;
  const obsSlice = bundle.recentTemporalObservations.slice(obsPage * pageSize, (obsPage + 1) * pageSize);

  return (
    <div className="space-y-5">
      {/* 1. Industry Blueprint & Personalization Studio */}
      <form onSubmit={handleSavePersonalization} className="bg-white rounded-xl border border-zinc-200 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-100 pb-3">
          <div>
            <h3 className="text-sm font-bold text-zinc-900 inline-flex items-center gap-1.5">
              <Sliders className="w-4 h-4 text-[#0B5D4B]" /> Industry Intelligence Blueprint & Workspace Personalization
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Select from 10 reusable industry intelligence frameworks (prioritizing B2B SaaS & Marketing Agencies) and tune multi-factor opportunity scoring weights.
            </p>
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold bg-[#0B5D4B] text-white hover:bg-[#084739] disabled:opacity-50"
          >
            {savingProfile ? 'Saving...' : 'Save Context & Weights'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="font-semibold text-zinc-700 block mb-1">Industry Intelligence Framework</label>
            <select
              value={selectedIndustry}
              onChange={(e) => setSelectedIndustry(e.target.value as IndustrySlug)}
              className="w-full border border-zinc-300 rounded-lg px-2.5 py-2 bg-white"
            >
              {bundle.frameworks.map((fw) => (
                <option key={fw.slug} value={fw.slug}>
                  {fw.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="font-semibold text-zinc-700 block mb-1">Primary Target Buyer Segment</label>
            <input
              type="text"
              value={buyerSegment}
              onChange={(e) => setBuyerSegment(e.target.value)}
              className="w-full border border-zinc-300 rounded-lg px-2.5 py-2"
              placeholder="e.g. Series A DevOps & Engineering Leads"
            />
          </div>
          <div>
            <label className="font-semibold text-zinc-700 block mb-1">Positioning Context</label>
            <input
              type="text"
              value={positioning}
              onChange={(e) => setPositioning(e.target.value)}
              className="w-full border border-zinc-300 rounded-lg px-2.5 py-2"
              placeholder="Concise differentiation focus..."
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-1 text-xs">
          <label className="block">
            <span className="font-medium text-zinc-700">Customer Demand Weight: {demandWeight}</span>
            <input
              type="range"
              min={0}
              max={40}
              value={demandWeight}
              onChange={(e) => setDemandWeight(Number(e.target.value))}
              className="w-full accent-[#0B5D4B]"
            />
          </label>
          <label className="block">
            <span className="font-medium text-zinc-700">Competitor Gap Weight: {compGapWeight}</span>
            <input
              type="range"
              min={0}
              max={40}
              value={compGapWeight}
              onChange={(e) => setCompGapWeight(Number(e.target.value))}
              className="w-full accent-[#0B5D4B]"
            />
          </label>
          <label className="block">
            <span className="font-medium text-zinc-700">Evidence Strength Weight: {evidenceWeight}</span>
            <input
              type="range"
              min={0}
              max={40}
              value={evidenceWeight}
              onChange={(e) => setEvidenceWeight(Number(e.target.value))}
              className="w-full accent-[#0B5D4B]"
            />
          </label>
        </div>

        {bundle.activeFramework && (
          <div className="p-3 rounded-lg bg-zinc-50 border border-zinc-200 text-[11px] text-zinc-600">
            <span className="font-bold text-zinc-800">{bundle.activeFramework.name}:</span>{' '}
            Key metrics tracked: {bundle.activeFramework.keyMetricsDefinition.join(' • ')}.{' '}
            <span className="italic">{bundle.activeFramework.benchmarkPolicyNote}</span>
          </div>
        )}
      </form>

      {/* 2. Competitor Evolution, Pain Trends & Predictive Early-Warning Signals */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-xl border border-zinc-200 p-4 space-y-3">
          <h3 className="text-sm font-bold text-zinc-900">Competitor Packaging & Positioning Evolution</h3>
          {bundle.competitorEvolution.length === 0 ? (
            <p className="text-xs text-zinc-500">
              No competitor dossiers tracked yet. Run a Competitor Intelligence scan twice over time or enable Wayback snapshots to record diff transitions.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {bundle.competitorEvolution.map((comp) => (
                <div key={comp.competitorId} className="p-3 rounded-lg border border-zinc-200 bg-zinc-50/60 text-xs space-y-1.5">
                  <div className="flex items-center justify-between font-bold text-zinc-900">
                    <span>{comp.competitorName} ({comp.domain})</span>
                    <span className="text-[11px] font-mono text-zinc-500">{comp.snapshotsCount} snapshot(s)</span>
                  </div>
                  {comp.events.map((ev) => (
                    <div key={ev.id} className="p-2 rounded bg-white border border-zinc-200 space-y-0.5">
                      <div className="flex items-center justify-between text-[10px] font-bold">
                        <span className="text-[#0B5D4B]">{ev.moveKind}</span>
                        <span className="text-zinc-500">{ev.epistemicLabel}</span>
                      </div>
                      <div className="text-zinc-800"><span className="font-semibold">Observed:</span> {ev.observedFact}</div>
                      <div className="text-zinc-600"><span className="font-semibold">Interpretation:</span> {ev.analyticalInterpretation}</div>
                    </div>
                  ))}
                  {comp.missingDataCaveats.map((cav, i) => (
                    <div key={i} className="text-[11px] text-amber-700 bg-amber-50 p-2 rounded border border-amber-200">
                      {cav}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-zinc-200 p-4 space-y-3">
          <h3 className="text-sm font-bold text-zinc-900 inline-flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-600" /> Transparent Early-Warning Signals (Forecasts & Hypotheses)
          </h3>
          {bundle.predictiveSignals.length === 0 ? (
            <p className="text-xs text-zinc-500">
              No active early-warning triggers fired yet. Signals require real pricing shifts, accelerating pain trends, or unresolved source contradictions.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {bundle.predictiveSignals.map((sig) => (
                <div key={sig.id} className="p-3 rounded-lg border border-amber-200 bg-amber-50/40 text-xs space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-zinc-900">{sig.title}</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-900">{sig.epistemicLabel}</span>
                  </div>
                  <div className="text-zinc-700">{sig.triggerCondition}</div>
                  <div className="text-[11px] text-zinc-600"><span className="font-semibold">Range / Caveat:</span> {sig.directionalRange} — {sig.uncertaintyNote}</div>
                  <div className="text-[11px] text-zinc-500"><span className="font-semibold">Falsification:</span> {sig.falsificationCriteria}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 3. Weighted Opportunities & Longitudinal Pain Trends */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white rounded-xl border border-zinc-200 p-4 space-y-3">
          <h3 className="text-sm font-bold text-zinc-900">10-Factor Weighted Opportunity Ranking (Honest Missing Data)</h3>
          {bundle.weightedOpportunities.length === 0 ? (
            <p className="text-xs text-zinc-500">Run Opportunity Discovery to evaluate strategic wedges with missing-data preservation.</p>
          ) : (
            <div className="space-y-2">
              {bundle.weightedOpportunities.slice(0, 6).map((op) => (
                <div key={op.opportunityId} className="p-2.5 rounded-lg border border-zinc-200 text-xs">
                  <div className="flex items-center justify-between font-bold">
                    <span className="text-zinc-900">{op.title}</span>
                    <span className="text-[#0B5D4B] font-mono">Score {op.compositeScore}/100 ({Math.round(op.completenessRatio * 100)}% signals)</span>
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-1">{op.caveat}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-zinc-200 p-4 space-y-3">
          <h3 className="text-sm font-bold text-zinc-900 inline-flex items-center gap-1.5">
            <Activity className="w-4 h-4 text-[#0B5D4B]" /> Longitudinal Buyer Pain Trends (Anonymized)
          </h3>
          {bundle.customerPainEvolution.length === 0 ? (
            <p className="text-xs text-zinc-500">No anonymized buyer pain observations captured yet.</p>
          ) : (
            <div className="space-y-2">
              {bundle.customerPainEvolution.slice(0, 6).map((pt) => (
                <div key={pt.categoryKey} className="p-2.5 rounded-lg border border-zinc-200 text-xs">
                  <div className="flex items-center justify-between font-bold">
                    <span className="text-zinc-900">{pt.theme}</span>
                    <span className="text-[11px] font-mono text-[#0B5D4B]">
                      {pt.direction} ({pt.trendDeltaPct >= 0 ? '+' : ''}{pt.trendDeltaPct}%)
                    </span>
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-0.5">
                    {pt.totalMentions} total mentions across {pt.sourceDiversityCount} source(s). {pt.sampleBiasNote}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 4. Paginated Temporal Observations + Governance & Storage Capacity Projections */}
      <div className="bg-white rounded-xl border border-zinc-200 p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-100 pb-3">
          <div>
            <h3 className="text-sm font-bold text-zinc-900 inline-flex items-center gap-1.5">
              <Database className="w-4 h-4 text-[#0B5D4B]" /> Temporal Observation Ledger & Storage Governance
            </h3>
            <p className="text-[11px] text-zinc-500">
              {bundle.governance.observationsCount} / {bundle.governance.maxObservationsBudget} workspace cap • {(bundle.governance.estimatedStorageBytes / 1024).toFixed(1)} KB compact JSON •{' '}
              Claim benchmark: {bundle.claimBenchmark.passedCases}/{bundle.claimBenchmark.evaluatedCases} curated synthetic checks • {bundle.outcomeAnalytics.causalityDisclaimer}
            </p>
          </div>
          <button
            onClick={handleExportJson}
            className="px-3 py-1.5 rounded-lg border border-zinc-300 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" /> Export Workspace JSON
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          {bundle.governance.scaleProjections.map((proj) => (
            <div key={proj.workspaceCount} className="p-2.5 rounded-lg bg-zinc-50 border border-zinc-200">
              <div className="font-bold text-zinc-900">{proj.workspaceCount} Workspaces Projection</div>
              <div className="text-[#0B5D4B] font-mono text-[11px]">
                ~{proj.estimatedPostgresMb} MB / {proj.neonFreeLimitMb} MB ({proj.utilizationPct}%)
              </div>
              <div className="text-[11px] text-zinc-500 mt-0.5">{proj.recommendation}</div>
            </div>
          ))}
        </div>

        {obsSlice.length > 0 && (
          <div className="space-y-1.5">
            {obsSlice.map((obs) => (
              <div key={obs.id} className="flex items-center justify-between gap-2 p-2 rounded border border-zinc-200 text-[11px]">
                <div className="min-w-0">
                  <span className="font-bold text-zinc-800">[{obs.observationType}]</span>{' '}
                  <span className="text-zinc-700">{obs.summaryText}</span>
                  <span className="text-zinc-400 ml-2">
                    ({obs.epistemicLabel} • {obs.licenseTag} • {new Date(obs.observedAt).toISOString().slice(0, 10)})
                  </span>
                </div>
                <button
                  onClick={() => handleDeleteObs(obs.id)}
                  className="text-zinc-400 hover:text-rose-600 p-1 shrink-0"
                  title="Delete observation"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            <div className="flex items-center justify-end gap-2 pt-1 text-xs">
              <button
                onClick={() => setObsPage((p) => Math.max(0, p - 1))}
                disabled={obsPage === 0}
                className="px-2.5 py-1 rounded border border-zinc-300 disabled:opacity-40"
              >
                Prev
              </button>
              <span className="text-zinc-500">Page {obsPage + 1}</span>
              <button
                onClick={() => setObsPage((p) => ((p + 1) * pageSize < bundle.recentTemporalObservations.length ? p + 1 : p))}
                disabled={(obsPage + 1) * pageSize >= bundle.recentTemporalObservations.length}
                className="px-2.5 py-1 rounded border border-zinc-300 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
