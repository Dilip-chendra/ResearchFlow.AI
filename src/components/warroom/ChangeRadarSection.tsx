import React, { useState, useEffect } from 'react';
import {
  Radio,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Filter,
  Sparkles,
  RefreshCw,
  ExternalLink,
  ShieldAlert,
  Zap,
  TrendingDown,
  ChevronRight,
  PlusCircle,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useWorkspace } from '../../context/WorkspaceContext';
import { CompetitiveChangeItem } from '../../types';

interface ChangeRadarSectionProps {
  onRefreshOverview?: () => void;
  onNavigateToTasks?: () => void;
}

export const ChangeRadarSection: React.FC<ChangeRadarSectionProps> = ({
  onRefreshOverview,
  onNavigateToTasks,
}) => {
  const { activeWorkspace, addToast } = useWorkspace();
  const [items, setItems] = useState<CompetitiveChangeItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [filterType, setFilterType] = useState<string>('ALL');
  const [actioningId, setActioningId] = useState<string | null>(null);

  // Simulation test state
  const [showSimulateModal, setShowSimulateModal] = useState<boolean>(false);
  const [simUrl, setSimUrl] = useState<string>('https://competitor.com/pricing');
  const [simTitle, setSimTitle] = useState<string>('Rival SaaS Pricing');
  const [simPrev, setSimPrev] = useState<string>('Starter tier starts at $99/mo.');
  const [simCurr, setSimCurr] = useState<string>('Starter tier slashed to $49/mo with free unlimited migrations.');
  const [isDetecting, setIsDetecting] = useState<boolean>(false);

  useEffect(() => {
    loadRadar();
  }, [activeWorkspace?.id]);

  const loadRadar = async () => {
    try {
      setLoading(true);
      const data = await api.getChangeRadar();
      setItems(Array.isArray(data) ? data : []);
    } catch (err: any) {
      addToast(err.message || 'Failed to load change radar', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleCounterMove = async (itemId: string) => {
    try {
      setActioningId(itemId);
      const res = await api.convertChangeItemToCounterMove(itemId);
      addToast(
        `Counter-move created: "${res.recommendation.title}". Linked execution task provisioned!`,
        'success'
      );
      await loadRadar();
      if (onRefreshOverview) onRefreshOverview();
    } catch (err: any) {
      addToast(err.message || 'Failed to formulate counter-move', 'error');
    } finally {
      setActioningId(null);
    }
  };

  const handleAcknowledge = async (itemId: string) => {
    try {
      setActioningId(itemId);
      await api.actionChangeRadarItem(itemId);
      addToast('Market signal acknowledged.', 'info');
      await loadRadar();
    } catch (err: any) {
      addToast(err.message || 'Failed to acknowledge signal', 'error');
    } finally {
      setActioningId(null);
    }
  };

  const handleSimulateDetection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!simUrl.trim() || !simCurr.trim()) return;

    try {
      setIsDetecting(true);
      const res = await api.detectChangeRadar({
        sourceUrl: simUrl.trim(),
        sourceTitle: simTitle.trim() || simUrl.trim(),
        previousSnippet: simPrev.trim(),
        currentSnippet: simCurr.trim(),
      });

      if (res.hasMeaningfulChange) {
        addToast(
          `Shift detected! [${res.changeItem.significance}] ${res.changeItem.changeDescription}`,
          'success'
        );
        setShowSimulateModal(false);
        await loadRadar();
        if (onRefreshOverview) onRefreshOverview();
      } else {
        addToast('No substantive strategic shift detected (filtered as noise).', 'info');
      }
    } catch (err: any) {
      addToast(err.message || 'Signal detection failed', 'error');
    } finally {
      setIsDetecting(false);
    }
  };

  const filteredItems = items.filter((item) => {
    if (filterType === 'ALL') return true;
    if (filterType === 'CRITICAL') return item.significance === 'CRITICAL';
    if (filterType === 'PRICING') return item.changeType === 'PRICING';
    if (filterType === 'FEATURE') return item.changeType === 'FEATURE';
    if (filterType === 'POSITIONING') return item.changeType === 'POSITIONING';
    return true;
  });

  const criticalCount = items.filter((i) => i.significance === 'CRITICAL' && !i.isActioned).length;

  return (
    <div className="space-y-4 min-w-0">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1 rounded-md bg-rose-50 text-rose-600 border border-rose-100">
              <Radio className="w-4 h-4 animate-pulse" />
            </span>
            <h2 className="text-base font-bold text-zinc-900 tracking-tight">
              Competitive Change Radar & Live Signal Stream
            </h2>
            {criticalCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-rose-600 text-white animate-bounce">
                {criticalCount} Critical
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-500 mt-0.5">
            Noise-filtered continuous intelligence: Pricing cuts, feature launches, upmarket moves, and messaging shifts.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setShowSimulateModal(true)}
            className="px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100 text-xs font-semibold text-indigo-900 transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
          >
            <Zap className="w-3.5 h-3.5 text-indigo-600" />
            Simulate Signal Scan
          </button>
          <button
            onClick={loadRadar}
            disabled={loading}
            className="p-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-600 transition-all cursor-pointer"
            title="Refresh signals"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin text-xs">
        <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider mr-1">
          Filter:
        </span>
        {[
          { id: 'ALL', label: `All Signals (${items.length})` },
          { id: 'CRITICAL', label: `Critical (${items.filter((i) => i.significance === 'CRITICAL').length})` },
          { id: 'PRICING', label: `Pricing (${items.filter((i) => i.changeType === 'PRICING').length})` },
          { id: 'FEATURE', label: `Features (${items.filter((i) => i.changeType === 'FEATURE').length})` },
          { id: 'POSITIONING', label: `Positioning (${items.filter((i) => i.changeType === 'POSITIONING').length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilterType(tab.id)}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all shrink-0 cursor-pointer ${
              filterType === tab.id
                ? 'bg-zinc-900 text-white font-semibold'
                : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Signals List */}
      {loading ? (
        <div className="p-8 rounded-xl border border-zinc-200 bg-white text-center text-xs text-zinc-500 font-mono">
          Scanning continuous signal radar...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-zinc-200 bg-zinc-50/50 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
          <p className="text-xs font-semibold text-zinc-700">
            No active competitive alerts in this filter view
          </p>
          <p className="text-[11px] text-zinc-500 max-w-sm mx-auto">
            ResearchFlow continuously checks monitored sources. Click "Simulate Signal Scan" to test real-time change detection.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => {
            const isCritical = item.significance === 'CRITICAL';
            const isHigh = item.significance === 'HIGH';
            const badgeBg = isCritical
              ? 'bg-rose-100 text-rose-800 border-rose-200'
              : isHigh
              ? 'bg-amber-100 text-amber-800 border-amber-200'
              : 'bg-zinc-100 text-zinc-800 border-zinc-200';

            return (
              <div
                key={item.id}
                className={`p-4 sm:p-5 rounded-xl border transition-all shadow-2xs space-y-3 ${
                  isCritical
                    ? 'bg-rose-50/30 border-rose-200'
                    : item.isActioned
                    ? 'bg-zinc-50/60 border-zinc-200 opacity-80'
                    : 'bg-white border-zinc-200'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`text-[10px] font-bold font-mono uppercase px-2 py-0.5 rounded border ${badgeBg}`}>
                      {item.significance} · {item.changeType}
                    </span>
                    <a
                      href={item.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-bold text-zinc-900 hover:text-indigo-600 transition-colors inline-flex items-center gap-1"
                    >
                      {item.sourceTitle || item.sourceUrl}
                      <ExternalLink className="w-3 h-3 text-zinc-400" />
                    </a>
                    <span className="text-[11px] text-zinc-400 font-mono">
                      {new Date(item.detectedAt).toLocaleDateString()}
                    </span>
                    {item.isActioned && (
                      <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                        Counter-Move Formulated
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-zinc-100">
                    {!item.isActioned && (
                      <>
                        <button
                          onClick={() => handleCounterMove(item.id)}
                          disabled={actioningId === item.id}
                          className="px-3 py-1 rounded-lg text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-all flex items-center gap-1.5 shadow-2xs cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          Formulate Counter-Move
                        </button>
                        <button
                          onClick={() => handleAcknowledge(item.id)}
                          disabled={actioningId === item.id}
                          className="px-2.5 py-1 rounded-lg text-xs font-medium text-zinc-600 hover:bg-zinc-100 border border-zinc-200 transition-all cursor-pointer"
                        >
                          Acknowledge
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <p className="text-xs font-semibold text-zinc-900">
                  {item.changeDescription}
                </p>

                {/* Before / After Evidence Comparison Snippet */}
                {(item.beforeSnippet || item.afterSnippet) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs pt-1">
                    {item.beforeSnippet && (
                      <div className="p-2.5 rounded-lg bg-zinc-50 border border-zinc-200/80 space-y-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 block">
                          Observed Previous State:
                        </span>
                        <p className="text-[11px] text-zinc-600 italic break-words">
                          "{item.beforeSnippet}"
                        </p>
                      </div>
                    )}
                    {item.afterSnippet && (
                      <div className="p-2.5 rounded-lg bg-rose-50/40 border border-rose-200/60 space-y-1">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-rose-700 block">
                          Current Detected Shift:
                        </span>
                        <p className="text-[11px] text-zinc-800 font-medium break-words">
                          "{item.afterSnippet}"
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Simulation Modal */}
      {showSimulateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl border border-zinc-200 max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Zap className="w-4 h-4 text-indigo-600" />
                <h3 className="text-sm font-bold text-zinc-900">
                  Simulate Market Signal Detection
                </h3>
              </div>
              <button
                onClick={() => setShowSimulateModal(false)}
                className="text-zinc-400 hover:text-zinc-600 text-xs font-mono"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-zinc-600">
              Test how ResearchFlow's continuous intelligence engine extracts substantive pricing and feature shifts while discarding noise.
            </p>

            <form onSubmit={handleSimulateDetection} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-zinc-700 block mb-1">Source URL</label>
                <input
                  type="text"
                  value={simUrl}
                  onChange={(e) => setSimUrl(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  required
                />
              </div>

              <div>
                <label className="font-bold text-zinc-700 block mb-1">Competitor / Product Name</label>
                <input
                  type="text"
                  value={simTitle}
                  onChange={(e) => setSimTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  required
                />
              </div>

              <div>
                <label className="font-bold text-zinc-700 block mb-1">Previous Baseline Snippet</label>
                <textarea
                  rows={2}
                  value={simPrev}
                  onChange={(e) => setSimPrev(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="font-bold text-zinc-700 block mb-1">Newly Observed Text (Current)</label>
                <textarea
                  rows={2}
                  value={simCurr}
                  onChange={(e) => setSimCurr(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100">
                <button
                  type="button"
                  onClick={() => setShowSimulateModal(false)}
                  className="px-3 py-1.5 rounded-lg border border-zinc-200 text-zinc-600 hover:bg-zinc-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isDetecting}
                  className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold transition-all shadow-xs"
                >
                  {isDetecting ? 'Analyzing...' : 'Run Signal Detection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
