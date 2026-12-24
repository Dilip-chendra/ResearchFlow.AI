import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  Globe,
  Layers,
  Loader2,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { api } from '../../lib/api';
import { CompetitorComparisonMatrixRow, CompetitorDossier } from '../../types';

export const CompetitorIntelligencePanel: React.FC = () => {
  const { activeWorkspace, addToast, setActiveView } = useWorkspace();
  const [dossiers, setDossiers] = useState<CompetitorDossier[]>([]);
  const [matrix, setMatrix] = useState<CompetitorComparisonMatrixRow[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);

  const [competitorName, setCompetitorName] = useState('');
  const [domainOrUrl, setDomainOrUrl] = useState('');
  const [includeWayback, setIncludeWayback] = useState(true);

  const loadCompetitors = async () => {
    try {
      setLoading(true);
      const res = await api.getCompetitors();
      setDossiers(res.dossiers || []);
      setMatrix(res.matrix || []);
      if (res.dossiers?.length && !selectedId) {
        setSelectedId(res.dossiers[0].id);
      }
    } catch (err: any) {
      addToast(err?.message || 'Failed to load competitor intelligence', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCompetitors();
  }, [activeWorkspace?.id]);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!competitorName.trim() || !domainOrUrl.trim()) {
      addToast('Enter both a competitor name and official domain/URL.', 'error');
      return;
    }
    try {
      setAnalyzing(true);
      const res = await api.analyzeCompetitor({
        competitorName: competitorName.trim(),
        domainOrUrl: domainOrUrl.trim(),
        includeWayback,
      });
      setDossiers((prev) => [res.dossier, ...prev.filter((d) => d.id !== res.dossier.id)]);
      setMatrix(res.matrix || []);
      setSelectedId(res.dossier.id);
      setCompetitorName('');
      setDomainOrUrl('');
      addToast(`Analyzed ${res.dossier.competitorName} ($0 external spend)`, 'success');
    } catch (err: any) {
      addToast(err?.message || 'Competitor analysis failed', 'error');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCreateTask = async (dossierId: string, opportunityIndex: number) => {
    try {
      await api.createTaskFromCompetitorOpportunity(dossierId, opportunityIndex);
      addToast('Created actionable execution task from competitor opportunity.', 'success');
    } catch (err: any) {
      addToast(err?.message || 'Failed to create task', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteCompetitor(id);
      const remaining = dossiers.filter((d) => d.id !== id);
      setDossiers(remaining);
      setMatrix((prev) => prev.filter((m) => m.competitorId !== id));
      if (selectedId === id) {
        setSelectedId(remaining[0]?.id || null);
      }
      addToast('Removed competitor dossier', 'success');
    } catch (err: any) {
      addToast(err?.message || 'Delete failed', 'error');
    }
  };

  const activeDossier = dossiers.find((d) => d.id === selectedId) || dossiers[0] || null;

  return (
    <div className="space-y-6">
      {/* Live Analyzer Card */}
      <form
        onSubmit={handleAnalyze}
        className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-2xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
              <Building2 className="w-4 h-4 text-[#0B5D4B]" />
              <span>Analyze Competitor Website &amp; Pricing History</span>
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Deterministic SSRF-pinned extraction, currency normalization, corporate entity resolution, and Internet Archive Wayback snapshots ($0 spend).
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[#0B5D4B] text-[10px] font-bold uppercase tracking-wider">
            $0 Free Intelligence
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4 space-y-1">
            <label className="block text-[11px] font-semibold text-zinc-700">Competitor Name</label>
            <input
              type="text"
              value={competitorName}
              onChange={(e) => setCompetitorName(e.target.value)}
              placeholder="e.g. Stripe, Linear, PostHog"
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#0B5D4B]"
            />
          </div>
          <div className="md:col-span-5 space-y-1">
            <label className="block text-[11px] font-semibold text-zinc-700">Official Domain or URL</label>
            <input
              type="text"
              value={domainOrUrl}
              onChange={(e) => setDomainOrUrl(e.target.value)}
              placeholder="e.g. https://posthog.com"
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#0B5D4B]"
            />
          </div>
          <div className="md:col-span-3 flex items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-[11px] text-zinc-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeWayback}
                onChange={(e) => setIncludeWayback(e.target.checked)}
                className="accent-[#0B5D4B]"
              />
              <span>Wayback History</span>
            </label>
            <button
              type="submit"
              disabled={analyzing}
              className="flex items-center gap-1.5 px-4 py-2 bg-[#0B5D4B] hover:bg-[#084739] disabled:opacity-60 text-white rounded-xl text-xs font-bold shadow-xs transition-colors cursor-pointer"
            >
              {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>{analyzing ? 'Analyzing...' : 'Analyze'}</span>
            </button>
          </div>
        </div>
      </form>

      {/* Side-by-Side Comparison Matrix */}
      <div className="bg-white border border-zinc-200 rounded-2xl overflow-hidden shadow-2xs">
        <div className="px-5 py-3.5 border-b border-zinc-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#0B5D4B]" />
            <h4 className="text-xs font-bold text-zinc-900 uppercase tracking-wider">
              Side-by-Side Comparison Matrix ({matrix.length})
            </h4>
          </div>
          {matrix.length > 0 && (
            <button
              type="button"
              onClick={() => setActiveView('tasks')}
              className="text-[11px] font-semibold text-[#0B5D4B] hover:underline cursor-pointer"
            >
              View Execution Tasks →
            </button>
          )}
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-zinc-500">Loading competitor dossiers...</div>
        ) : matrix.length === 0 ? (
          <div className="p-8 text-center text-xs text-zinc-500">
            No competitors analyzed in this workspace yet. Submit a competitor domain above to extract pricing tiers, features, segments, and historical observations.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-zinc-50 text-[10px] font-bold text-zinc-500 uppercase tracking-wider border-b border-zinc-100">
                  <th className="py-2.5 px-4">Competitor</th>
                  <th className="py-2.5 px-3">Pricing Model</th>
                  <th className="py-2.5 px-3">Entry $/mo (Est.)</th>
                  <th className="py-2.5 px-3">Target Segments</th>
                  <th className="py-2.5 px-3">Wayback Captures</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {matrix.map((row) => (
                  <tr
                    key={row.competitorId}
                    onClick={() => setSelectedId(row.competitorId)}
                    className={`cursor-pointer transition-colors ${
                      activeDossier?.id === row.competitorId ? 'bg-emerald-50/60' : 'hover:bg-zinc-50'
                    }`}
                  >
                    <td className="py-3 px-4 font-semibold text-zinc-900">
                      <div>{row.competitorName}</div>
                      <div className="text-[11px] font-mono text-zinc-500">{row.domain}</div>
                    </td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded bg-zinc-100 text-zinc-800 text-[10px] font-bold">
                        {row.pricingModel}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono">
                      {row.startingMonthlyUsd !== undefined ? `$${row.startingMonthlyUsd}/mo` : 'Custom / Unavailable'}
                    </td>
                    <td className="py-3 px-3 text-zinc-600">
                      {row.targetSegments.length ? row.targetSegments.slice(0, 2).join(', ') : 'Undisclosed'}
                    </td>
                    <td className="py-3 px-3 font-mono text-zinc-600">{row.waybackSnapshotsCount}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          handleDelete(row.competitorId);
                        }}
                        aria-label={`Remove ${row.competitorName}`}
                        className="p-1.5 text-zinc-400 hover:text-red-600 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Selected Dossier Inspector */}
      {activeDossier && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Pricing & Features */}
          <div className="lg:col-span-7 bg-white border border-zinc-200 rounded-2xl p-5 space-y-4 shadow-2xs">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-base font-bold text-zinc-900">{activeDossier.competitorName}</h4>
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500 mt-0.5">
                  <span className="flex items-center gap-1 font-mono">
                    <Globe className="w-3 h-3" /> {activeDossier.domain}
                  </span>
                  {activeDossier.identityResolution.wikidataQid && (
                    <span className="px-1.5 py-0.5 bg-zinc-100 rounded font-mono">
                      Wikidata {activeDossier.identityResolution.wikidataQid}
                    </span>
                  )}
                  {activeDossier.identityResolution.gleifLei && (
                    <span className="px-1.5 py-0.5 bg-zinc-100 rounded font-mono">
                      LEI {activeDossier.identityResolution.gleifLei}
                    </span>
                  )}
                </div>
              </div>
              <a
                href={activeDossier.canonicalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-[#0B5D4B] flex items-center gap-1 hover:underline"
              >
                <span>Official Site</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>

            {activeDossier.limitations.length > 0 && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-1">
                <div className="text-[11px] font-bold text-amber-900 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Transparent Source Limitations</span>
                </div>
                {activeDossier.limitations.map((lim, i) => (
                  <p key={i} className="text-[11px] text-amber-800 leading-snug">
                    • {lim}
                  </p>
                ))}
              </div>
            )}

            <div className="space-y-2">
              <h5 className="text-[11px] font-bold text-zinc-700 uppercase tracking-wider">
                Extracted Pricing Tiers ({activeDossier.pricingTiers.length})
              </h5>
              {activeDossier.pricingTiers.length === 0 ? (
                <p className="text-xs text-zinc-500 italic">
                  No structured public pricing tiers extracted from HTML/JSON-LD.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {activeDossier.pricingTiers.map((tier, idx) => (
                    <div key={idx} className="p-3 rounded-xl bg-zinc-50 border border-zinc-200 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-zinc-900">{tier.tierName}</span>
                        <span className="text-[11px] font-mono font-bold text-[#0B5D4B]">{tier.priceText}</span>
                      </div>
                      {tier.normalizedMonthlyUsd !== undefined && (
                        <p className="text-[10px] font-mono text-zinc-500">
                          Est. ${tier.normalizedMonthlyUsd}/mo · {tier.billingCycle}
                        </p>
                      )}
                      {tier.highlights.length > 0 && (
                        <ul className="text-[11px] text-zinc-600 space-y-0.5 pt-1">
                          {tier.highlights.slice(0, 3).map((h, hIdx) => (
                            <li key={hIdx} className="truncate">• {h}</li>
                          ))}
                        </ul>
                      )}
                      <a
                        href={tier.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[10px] text-[#0B5D4B] hover:underline pt-1"
                      >
                        <span>Verify source</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {activeDossier.features.length > 0 && (
              <div className="space-y-1.5">
                <h5 className="text-[11px] font-bold text-zinc-700 uppercase tracking-wider">
                  Extracted Product Capabilities
                </h5>
                <div className="flex flex-wrap gap-1.5">
                  {activeDossier.features.slice(0, 12).map((feat, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded-md bg-zinc-100 text-zinc-700 text-[11px] max-w-[260px] truncate"
                    >
                      {feat}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Strengths & Weaknesses */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="p-3 rounded-xl bg-emerald-50/50 border border-emerald-200/70 space-y-1.5">
                <div className="text-[11px] font-bold text-emerald-900 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Observed Strengths
                </div>
                {activeDossier.strengths.map((s, i) => (
                  <p key={i} className="text-[11px] text-zinc-700 leading-snug">• {s.claim}</p>
                ))}
              </div>
              <div className="p-3 rounded-xl bg-rose-50/50 border border-rose-200/70 space-y-1.5">
                <div className="text-[11px] font-bold text-rose-900 flex items-center gap-1">
                  <ShieldAlert className="w-3.5 h-3.5" /> Structural Gaps
                </div>
                {activeDossier.weaknessesOrGaps.length === 0 ? (
                  <p className="text-[11px] text-zinc-500">No structural pricing/gating gaps surfaced on scraped pages.</p>
                ) : (
                  activeDossier.weaknessesOrGaps.map((w, i) => (
                    <p key={i} className="text-[11px] text-zinc-700 leading-snug">• {w.claim}</p>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Opportunities & Historical Observations */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-3 shadow-2xs">
              <h5 className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#0B5D4B]" />
                <span>Evidence-Backed Opportunities (Decide → Execute)</span>
              </h5>
              <div className="space-y-2.5">
                {activeDossier.opportunities.map((opp, idx) => (
                  <div key={idx} className="p-3 rounded-xl bg-zinc-50 border border-zinc-200 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-zinc-900 leading-snug">{opp.title}</span>
                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-[#0B5D4B] text-[10px] font-bold shrink-0">
                        {opp.priority}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-600 leading-snug">{opp.rationale}</p>
                    <button
                      type="button"
                      onClick={() => handleCreateTask(activeDossier.id, idx)}
                      className="mt-1 inline-flex items-center gap-1 px-2.5 py-1 bg-[#111210] hover:bg-zinc-800 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Create Execution Task</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-3 shadow-2xs">
              <h5 className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-[#0B5D4B]" />
                <span>Historical Observations &amp; Wayback Snapshots</span>
              </h5>
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {activeDossier.historicalSnapshots.map((snap, idx) => (
                  <div key={idx} className="p-2.5 rounded-xl bg-zinc-50 border border-zinc-200 text-[11px] space-y-0.5">
                    <div className="flex items-center justify-between font-mono text-[10px] text-zinc-500">
                      <span>{snap.source}</span>
                      <span>{snap.capturedAt.slice(0, 10)}</span>
                    </div>
                    <p className="text-zinc-800 font-medium">{snap.summary}</p>
                    {snap.archiveUrl && (
                      <a
                        href={snap.archiveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[10px] text-[#0B5D4B] hover:underline"
                      >
                        <span>Open Archive Snapshot</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                  </div>
                ))}
              </div>

              {activeDossier.attributions.length > 0 && (
                <div className="pt-2 border-t border-zinc-100 text-[10px] text-zinc-500 space-y-0.5">
                  <div className="font-semibold text-zinc-700">Data Licensing &amp; Provenance:</div>
                  {activeDossier.attributions.map((att, idx) => (
                    <div key={idx}>
                      • {att.attributionText} ({att.licenseTag})
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
