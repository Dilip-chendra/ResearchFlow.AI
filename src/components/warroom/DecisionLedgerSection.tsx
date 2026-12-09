import React, { useState, useEffect } from 'react';
import {
  FileCheck2,
  Clock,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  HelpCircle,
  Sparkles,
  BookOpen,
  ArrowRight,
  TrendingUp,
  RefreshCw,
  PlusCircle,
  MessageSquare,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useWorkspace } from '../../context/WorkspaceContext';
import { StrategicDecision } from '../../types';

interface DecisionLedgerSectionProps {
  onRefreshOverview?: () => void;
  onNavigateToTasks?: () => void;
  onNavigateToCampaigns?: () => void;
}

export const DecisionLedgerSection: React.FC<DecisionLedgerSectionProps> = ({
  onRefreshOverview,
  onNavigateToTasks,
  onNavigateToCampaigns,
}) => {
  const { activeWorkspace, addToast } = useWorkspace();
  const [decisions, setDecisions] = useState<StrategicDecision[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [filterStatus, setFilterStatus] = useState<string>('ALL');

  // Outcome Evaluation Modal
  const [evaluatingDecision, setEvaluatingDecision] = useState<StrategicDecision | null>(null);
  const [outcomeText, setOutcomeText] = useState<string>('');
  const [outcomeStatus, setOutcomeStatus] = useState<'SUCCESS' | 'MIXED' | 'FAILED'>('SUCCESS');
  const [learningNotes, setLearningNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  useEffect(() => {
    loadDecisions();
  }, [activeWorkspace?.id]);

  const loadDecisions = async () => {
    try {
      setLoading(true);
      const res = await api.getStrategicDecisions();
      setDecisions(res.decisions || []);
    } catch (err: any) {
      addToast(err.message || 'Failed to load strategic decisions', 'error');
    } finally {
      setLoading(false);
    }
  };

  const openEvaluationModal = (dec: StrategicDecision) => {
    setEvaluatingDecision(dec);
    setOutcomeText(dec.actualOutcome || '');
    setOutcomeStatus(dec.status === 'PENDING_EVALUATION' ? 'SUCCESS' : dec.status);
    setLearningNotes(dec.learningNotes || '');
  };

  const handleSaveOutcome = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!evaluatingDecision || !outcomeText.trim()) return;

    try {
      setIsSubmitting(true);
      await api.evaluateDecisionOutcome(evaluatingDecision.id, {
        actualOutcome: outcomeText.trim(),
        status: outcomeStatus,
        learningNotes: learningNotes.trim(),
      });

      addToast(
        `Decision outcome recorded: [${outcomeStatus}] Loop closed with institutional learnings.`,
        'success'
      );
      setEvaluatingDecision(null);
      await loadDecisions();
      if (onRefreshOverview) onRefreshOverview();
    } catch (err: any) {
      addToast(err.message || 'Failed to record decision outcome', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const filteredDecisions = decisions.filter((d) => {
    if (filterStatus === 'ALL') return true;
    return d.status === filterStatus;
  });

  const pendingCount = decisions.filter((d) => d.status === 'PENDING_EVALUATION').length;
  const closedCount = decisions.filter((d) => d.status !== 'PENDING_EVALUATION').length;

  return (
    <div className="space-y-4 min-w-0">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-1 rounded-md bg-emerald-50 text-[#0B5D4B] border border-emerald-100">
              <FileCheck2 className="w-4 h-4" />
            </span>
            <h2 className="text-base font-bold text-zinc-900 tracking-tight">
              Strategic Decision Ledger & Closed-Loop Outcomes
            </h2>
            {pendingCount > 0 && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold font-mono bg-amber-100 text-amber-800 border border-amber-200">
                {pendingCount} Awaiting Evaluation
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-500 mt-0.5">
            Audit trail of approved decisions, provable target metrics, measured outcomes, and institutional learnings.
          </p>
        </div>

        <button
          onClick={loadDecisions}
          disabled={loading}
          className="p-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-600 transition-all cursor-pointer self-start sm:self-auto"
          title="Refresh decisions"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin text-xs">
        <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider mr-1">
          Status:
        </span>
        {[
          { id: 'ALL', label: `All Decisions (${decisions.length})` },
          { id: 'PENDING_EVALUATION', label: `Pending Evaluation (${pendingCount})` },
          { id: 'SUCCESS', label: `Successful (${decisions.filter((d) => d.status === 'SUCCESS').length})` },
          { id: 'MIXED', label: `Mixed (${decisions.filter((d) => d.status === 'MIXED').length})` },
          { id: 'FAILED', label: `Failed (${decisions.filter((d) => d.status === 'FAILED').length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilterStatus(tab.id)}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all shrink-0 cursor-pointer ${
              filterStatus === tab.id
                ? 'bg-zinc-900 text-white font-semibold'
                : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Decisions List */}
      {loading ? (
        <div className="p-8 rounded-xl border border-zinc-200 bg-white text-center text-xs text-zinc-500 font-mono">
          Loading decision ledger...
        </div>
      ) : filteredDecisions.length === 0 ? (
        <div className="p-8 rounded-xl border border-dashed border-zinc-200 bg-zinc-50/50 text-center space-y-2">
          <BookOpen className="w-8 h-8 text-zinc-400 mx-auto" />
          <p className="text-xs font-semibold text-zinc-700">
            No decisions found in this view
          </p>
          <p className="text-[11px] text-zinc-500 max-w-sm mx-auto">
            Decisions are permanently logged here whenever you approve strategic recommendations or launch counter-moves in the War Room.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredDecisions.map((dec) => {
            const isPending = dec.status === 'PENDING_EVALUATION';
            const isSuccess = dec.status === 'SUCCESS';
            const isMixed = dec.status === 'MIXED';
            const isFailed = dec.status === 'FAILED';

            return (
              <div
                key={dec.id}
                className="p-4 sm:p-5 rounded-xl border border-zinc-200 bg-white shadow-2xs space-y-3.5 transition-all"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-[10px] font-bold font-mono uppercase px-2 py-0.5 rounded border ${
                        dec.decisionType === 'APPROVE'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : dec.decisionType === 'REJECT'
                          ? 'bg-rose-50 text-rose-800 border-rose-200'
                          : 'bg-purple-50 text-purple-800 border-purple-200'
                      }`}
                    >
                      {dec.decisionType}
                    </span>

                    <span
                      className={`text-[10px] font-bold font-mono uppercase px-2 py-0.5 rounded-full flex items-center gap-1 ${
                        isPending
                          ? 'bg-amber-100 text-amber-800'
                          : isSuccess
                          ? 'bg-emerald-100 text-emerald-800'
                          : isMixed
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {isPending && <Clock className="w-3 h-3 text-amber-600" />}
                      {isSuccess && <CheckCircle2 className="w-3 h-3 text-emerald-600" />}
                      {isMixed && <TrendingUp className="w-3 h-3 text-[#0B5D4B]" />}
                      {isFailed && <XCircle className="w-3 h-3 text-rose-600" />}
                      {dec.status.replace('_', ' ')}
                    </span>

                    <span className="text-[11px] text-zinc-500 font-medium">
                      By {dec.decidedByName || 'Founder'} · {new Date(dec.decidedAt).toLocaleDateString()}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-zinc-100">
                    <button
                      onClick={() => openEvaluationModal(dec)}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer flex items-center gap-1.5 ${
                        isPending
                          ? 'bg-[#0B5D4B] text-white hover:bg-[#084739]'
                          : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {isPending ? 'Record Measured Outcome' : 'Edit Outcome & Learnings'}
                    </button>
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-zinc-950">{dec.title}</h3>
                  <p className="text-xs text-zinc-600 mt-1 leading-relaxed">
                    <strong>Rationale:</strong> {dec.rationale}
                  </p>
                </div>

                {/* Live Execution Progress Bar */}
                {dec.tasksTotal !== undefined && dec.tasksTotal > 0 && (
                  <div className="p-2.5 rounded-lg bg-zinc-50 border border-zinc-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-bold font-mono uppercase text-zinc-500">
                        Execution Sprint:
                      </span>
                      <span className="font-bold text-zinc-800">
                        {dec.tasksCompleted || 0} / {dec.tasksTotal} Tasks Completed
                      </span>
                      <span className="text-[10px] font-mono text-zinc-400">
                        ({dec.executionProgress || 0}%)
                      </span>
                    </div>
                    <div className="w-full sm:w-36 h-2 rounded-full bg-zinc-200 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          (dec.executionProgress || 0) === 100
                            ? 'bg-emerald-500'
                            : (dec.executionProgress || 0) > 0
                            ? 'bg-emerald-600'
                            : 'bg-zinc-300'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, dec.executionProgress || 0))}%` }}
                      />
                    </div>
                  </div>
                )}

                {/* Target Outcome vs Actual Outcome Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-1">
                  <div className="p-3 rounded-lg bg-zinc-50 border border-zinc-200/80 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 block">
                      Target Evaluated Metric:
                    </span>
                    <p className="text-[11px] text-zinc-800 font-semibold break-words">
                      {dec.targetOutcome}
                    </p>
                  </div>

                  <div
                    className={`p-3 rounded-lg border space-y-1 ${
                      dec.actualOutcome
                        ? isSuccess
                          ? 'bg-emerald-50/50 border-emerald-200'
                          : isMixed
                          ? 'bg-emerald-50/50 border-emerald-200'
                          : 'bg-rose-50/50 border-rose-200'
                        : 'bg-zinc-50 border-zinc-200/80 text-zinc-400 italic'
                    }`}
                  >
                    <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-600 block">
                      Actual Measured Outcome:
                    </span>
                    <p className="text-[11px] text-zinc-800 font-medium break-words">
                      {dec.actualOutcome || 'Outcome has not been measured yet.'}
                    </p>
                  </div>
                </div>

                {/* Institutional Learning Notes */}
                {dec.learningNotes && (
                  <div className="p-3 rounded-lg bg-emerald-50/40 border border-emerald-100 text-xs space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-900 flex items-center gap-1">
                      <BookOpen className="w-3 h-3 text-[#0B5D4B]" />
                      Organizational Learning & Takeaway:
                    </span>
                    <p className="text-[11px] text-zinc-800 leading-relaxed break-words">
                      {dec.learningNotes}
                    </p>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Outcome Evaluation Modal */}
      {evaluatingDecision && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl border border-zinc-200 max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-[#0B5D4B]" />
                <h3 className="text-sm font-bold text-zinc-900">
                  Record Measured Outcome & Learnings
                </h3>
              </div>
              <button
                onClick={() => setEvaluatingDecision(null)}
                className="text-zinc-400 hover:text-zinc-600 text-xs font-mono"
              >
                ✕
              </button>
            </div>

            <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-100 text-xs space-y-1">
              <span className="text-[10px] font-bold text-zinc-500 uppercase">Decision:</span>
              <p className="font-bold text-zinc-900">{evaluatingDecision.title}</p>
              <p className="text-zinc-600 text-[11px]">
                <strong>Target Metric:</strong> {evaluatingDecision.targetOutcome}
              </p>
            </div>

            <form onSubmit={handleSaveOutcome} className="space-y-3.5 text-xs">
              <div>
                <label className="font-bold text-zinc-700 block mb-1">
                  Outcome Status Rating
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'SUCCESS', label: 'Success', color: 'border-emerald-500 text-emerald-700 bg-emerald-50' },
                    { id: 'MIXED', label: 'Mixed', color: 'border-[#0B5D4B] text-[#0B5D4B] bg-emerald-50' },
                    { id: 'FAILED', label: 'Failed', color: 'border-rose-500 text-rose-700 bg-rose-50' },
                  ].map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setOutcomeStatus(s.id as any)}
                      className={`py-2 px-3 rounded-lg border text-xs font-bold transition-all text-center cursor-pointer ${
                        outcomeStatus === s.id ? s.color + ' ring-1' : 'border-zinc-200 text-zinc-600 hover:bg-zinc-50'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="font-bold text-zinc-700 block mb-1">
                  Actual Measured Outcome (What happened?)
                </label>
                <textarea
                  rows={3}
                  value={outcomeText}
                  onChange={(e) => setOutcomeText(e.target.value)}
                  placeholder="e.g. Lifted win rate by +24% during competitor price drop. Prevented 12 customer churn risks."
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 focus:outline-none focus:ring-1 focus:ring-[#0B5D4B]"
                  required
                />
              </div>

              <div>
                <label className="font-bold text-zinc-700 block mb-1">
                  Institutional Learning & Post-Mortem Notes
                </label>
                <textarea
                  rows={3}
                  value={learningNotes}
                  onChange={(e) => setLearningNotes(e.target.value)}
                  placeholder="What did we learn from executing this action? How should future decisions be calibrated?"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 focus:outline-none focus:ring-1 focus:ring-[#0B5D4B]"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-100">
                <button
                  type="button"
                  onClick={() => setEvaluatingDecision(null)}
                  className="px-3 py-1.5 rounded-lg border border-zinc-200 text-zinc-600 hover:bg-zinc-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-1.5 rounded-lg bg-[#0B5D4B] hover:bg-[#084739] text-white font-bold transition-all shadow-xs"
                >
                  {isSubmitting ? 'Recording...' : 'Close The Loop'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
