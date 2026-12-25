import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  Compass,
  Download,
  FileText,
  Lightbulb,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  BiFeedEventRecord,
  BiNlQueryResponse,
  BiWatchlistRecord,
  BiWatchlistTargetType,
  ExecutiveReportDocument,
  ExecutiveReportKind,
} from '../../types';

type BiHubTab = 'query' | 'feed' | 'watchlists' | 'radar' | 'decisions';

const SAMPLE_QUESTIONS = [
  'Who are my strongest competitors and how has their pricing changed?',
  'What problems are customers complaining about right now?',
  'Which strategic opportunities deserve priority?',
  'What should my team execute next?',
  'Which assumptions behind our strategy are unsupported?',
];

const REPORT_KINDS: Array<{ id: ExecutiveReportKind; label: string }> = [
  { id: 'EXECUTIVE_BRIEF', label: 'Executive BI Brief' },
  { id: 'COMPETITOR_INTELLIGENCE', label: 'Competitor Evolution Report' },
  { id: 'MARKET_OPPORTUNITY', label: 'Market Opportunity Report' },
  { id: 'CUSTOMER_DEMAND', label: 'Customer Demand Report' },
  { id: 'STRATEGIC_RECOMMENDATION', label: 'Strategic Recommendations' },
  { id: 'WEEKLY_DIGEST', label: 'Weekly Intelligence Digest' },
  { id: 'MONTHLY_REVIEW', label: 'Monthly Business Review' },
  { id: 'DECISION_EXECUTION_REVIEW', label: 'Decision-Execution Review' },
];

export const BiOperatingSystemView: React.FC = () => {
  const { activeWorkspace, setActiveView, addToast } = useWorkspace();
  const [tab, setTab] = useState<BiHubTab>('query');

  // 1. NL Query state
  const [queryText, setQueryText] = useState('');
  const [queryLoading, setQueryLoading] = useState(false);
  const [nlAnswer, setNlAnswer] = useState<BiNlQueryResponse | null>(null);

  // 2. Unified Feed state
  const [feedEvents, setFeedEvents] = useState<BiFeedEventRecord[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [feedCategory, setFeedCategory] = useState('ALL');
  const [unreadOnly, setUnreadOnly] = useState(false);

  // 3. Watchlists state
  const [watchlists, setWatchlists] = useState<BiWatchlistRecord[]>([]);
  const [newWatchType, setNewWatchType] = useState<BiWatchlistTargetType>('COMPETITOR');
  const [newWatchLabel, setNewWatchLabel] = useState('');
  const [newWatchUrl, setNewWatchUrl] = useState('');

  // 4. Radar state
  const [radar, setRadar] = useState<Awaited<ReturnType<typeof api.getBiRadar>>['radar'] | null>(null);

  // 5. Decisions & Executive Reports state
  const [decTitle, setDecTitle] = useState('');
  const [decRationale, setDecRationale] = useState('');
  const [decExpected, setDecExpected] = useState('');
  const [decAlternatives, setDecAlternatives] = useState('');
  const [createLinkedTask, setCreateLinkedTask] = useState(true);
  const [selectedReportKind, setSelectedReportKind] = useState<ExecutiveReportKind>('EXECUTIVE_BRIEF');
  const [reportDoc, setReportDoc] = useState<ExecutiveReportDocument | null>(null);

  const loadTabData = async (activeTab: BiHubTab) => {
    try {
      if (activeTab === 'feed') {
        const res = await api.getBiFeed({
          category: feedCategory === 'ALL' ? undefined : feedCategory,
          unreadOnly,
        });
        setFeedEvents(res.events || []);
        setUnreadCount(res.totalUnread || 0);
      } else if (activeTab === 'watchlists') {
        const res = await api.getBiWatchlists();
        setWatchlists(res.items || []);
      } else if (activeTab === 'radar') {
        const res = await api.getBiRadar();
        setRadar(res.radar);
      }
    } catch (err: any) {
      addToast(err?.message || 'Failed to load workspace BI module.', 'error');
    }
  };

  useEffect(() => {
    setNlAnswer(null);
    setReportDoc(null);
  }, [activeWorkspace?.id]);

  useEffect(() => {
    loadTabData(tab);
  }, [tab, feedCategory, unreadOnly, activeWorkspace?.id]);

  const handleAskQuestion = async (e?: React.FormEvent, preset?: string) => {
    if (e) e.preventDefault();
    const q = (preset ?? queryText).trim();
    if (q.length < 3) {
      addToast('Enter at least 3 characters to query workspace intelligence.', 'warning');
      return;
    }
    if (preset) setQueryText(preset);
    try {
      setQueryLoading(true);
      const res = await api.askBiQuery(q);
      setNlAnswer(res.answer);
    } catch (err: any) {
      addToast(err?.message || 'BI query failed.', 'error');
    } finally {
      setQueryLoading(false);
    }
  };

  const handleMarkRead = async (id: string) => {
    try {
      await api.markBiFeedRead(id);
      await loadTabData('feed');
    } catch (err: any) {
      addToast(err?.message || 'Could not update feed read status.', 'error');
    }
  };

  const handleAddWatchlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newWatchLabel.trim().length < 2) {
      addToast('Watchlist name must be at least 2 characters.', 'warning');
      return;
    }
    try {
      await api.addBiWatchlistItem({
        targetType: newWatchType,
        label: newWatchLabel.trim(),
        targetUrl: newWatchUrl.trim() || undefined,
        cadenceMinutes: 1440,
      });
      setNewWatchLabel('');
      setNewWatchUrl('');
      addToast('Added to unified workspace watchlist.', 'success');
      await loadTabData('watchlists');
    } catch (err: any) {
      addToast(err?.message || 'Failed to add watchlist target.', 'error');
    }
  };

  const handleRefreshWatchlist = async (id: string) => {
    try {
      const res = await api.refreshBiWatchlistItem(id);
      addToast(res.note, 'info');
      await loadTabData('watchlists');
    } catch (err: any) {
      addToast(err?.message || 'On-demand refresh failed.', 'error');
    }
  };

  const handleDeleteWatchlist = async (id: string) => {
    try {
      await api.deleteBiWatchlistItem(id);
      addToast('Removed watchlist target.', 'success');
      await loadTabData('watchlists');
    } catch (err: any) {
      addToast(err?.message || 'Remove failed.', 'error');
    }
  };

  const handleCreateDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!decTitle.trim() || !decRationale.trim() || !decExpected.trim()) {
      addToast('Provide Decision Title, Rationale, and Expected Outcome.', 'warning');
      return;
    }
    try {
      const res = await api.createBiDecision({
        title: decTitle.trim(),
        rationale: decRationale.trim(),
        targetOutcome: decExpected.trim(),
        alternativesRejected: decAlternatives
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        createTask: createLinkedTask,
      });
      setDecTitle('');
      setDecRationale('');
      setDecExpected('');
      setDecAlternatives('');
      addToast(
        res.linkedTaskId
          ? 'Decision recorded with linked Action Task in Execution!'
          : 'Strategic decision recorded in Decision Ledger.',
        'success'
      );
    } catch (err: any) {
      addToast(err?.message || 'Failed to record strategic decision.', 'error');
    }
  };

  const handleGenerateReport = async () => {
    try {
      const res = await api.getBiExecutiveReport(selectedReportKind);
      setReportDoc(res.report);
      addToast(`Generated ${res.report.title}.`, 'success');
    } catch (err: any) {
      addToast(err?.message || 'Failed to generate report.', 'error');
    }
  };

  const handleDownloadReportJson = () => {
    if (!reportDoc) return;
    const blob = new Blob([JSON.stringify(reportDoc, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `researchflow-${reportDoc.reportKind.toLowerCase()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b border-zinc-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900 inline-flex items-center gap-2">
            <Compass className="w-6 h-6 text-[#0B5D4B]" /> Business Intelligence Operating System
          </h1>
          <p className="text-sm text-zinc-600 mt-0.5">
            Query verified workspace knowledge, monitor watchlists &amp; intelligence feeds, assess risks, log decisions, and generate executive briefs.
          </p>
        </div>
      </div>

      {/* Sub-navigation Pills */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'query', label: 'Ask BI Copilot', icon: MessageSquare },
          { id: 'feed', label: `Intelligence Feed${unreadCount > 0 ? ` (${unreadCount})` : ''}`, icon: Bell },
          { id: 'watchlists', label: 'Unified Watchlists', icon: Activity },
          { id: 'radar', label: 'Opportunity & Risk Radar', icon: Lightbulb },
          { id: 'decisions', label: 'Decisions & Executive Reports', icon: FileText },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as BiHubTab)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                active ? 'bg-[#0B5D4B] text-white' : 'bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: NATURAL-LANGUAGE BI QUERY */}
      {tab === 'query' && (
        <div className="bg-white rounded-xl border border-zinc-200 p-5 space-y-4">
          <form onSubmit={handleAskQuestion} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Ask a strategic question (e.g., How has competitor pricing changed?)"
              className="flex-1 border border-zinc-300 rounded-lg px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#0B5D4B]"
            />
            <button
              type="submit"
              disabled={queryLoading}
              className="px-4 py-2.5 rounded-lg bg-[#0B5D4B] hover:bg-[#084739] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {queryLoading ? 'Analyzing...' : 'Query Intelligence'}
            </button>
          </form>

          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => handleAskQuestion(undefined, q)}
                className="text-[11px] px-2.5 py-1 rounded-full bg-zinc-100 hover:bg-zinc-200 text-zinc-700 cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>

          {nlAnswer && (
            <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-zinc-900">Intent: {nlAnswer.intent}</span>
                <span className="px-2 py-0.5 rounded bg-emerald-100 text-[#0B5D4B] font-semibold">
                  {nlAnswer.epistemicLabel} • {nlAnswer.evidenceUsedCount} citation(s) • $0 cost
                </span>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-zinc-800 leading-relaxed">{nlAnswer.answerSummary}</pre>
              {nlAnswer.citations.length > 0 && (
                <div className="space-y-1">
                  <div className="font-bold text-zinc-800">Grounded Citations:</div>
                  {nlAnswer.citations.map((c, i) => (
                    <div key={i} className="p-2 bg-white rounded border border-zinc-200">
                      <a href={c.url} target="_blank" rel="noreferrer" className="font-semibold text-[#0B5D4B] hover:underline">
                        {c.title}
                      </a>
                      <div className="text-zinc-600 mt-0.5">{c.snippet}</div>
                    </div>
                  ))}
                </div>
              )}
              <div className="text-[11px] text-amber-800 bg-amber-50 p-2 rounded border border-amber-200">
                <span className="font-bold">Uncertainty &amp; Gaps:</span> {nlAnswer.uncertaintyNote}{' '}
                {nlAnswer.knowledgeGaps.length > 0 && `Open gaps: ${nlAnswer.knowledgeGaps.join(' • ')}`}
              </div>
              {nlAnswer.recommendedNextSteps.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {nlAnswer.recommendedNextSteps.map((s, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveView(s.actionView)}
                      className="px-3 py-1.5 rounded-lg bg-[#0B5D4B] text-white text-xs font-semibold cursor-pointer"
                    >
                      {s.label} →
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: UNIFIED INTELLIGENCE FEED */}
      {tab === 'feed' && (
        <div className="bg-white rounded-xl border border-zinc-200 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-zinc-900">Verified Workspace Intelligence Feed</h3>
            <div className="flex items-center gap-2 text-xs">
              <select
                value={feedCategory}
                onChange={(e) => setFeedCategory(e.target.value)}
                className="border border-zinc-300 rounded-lg px-2.5 py-1.5 bg-white"
              >
                <option value="ALL">All Categories</option>
                <option value="COMPETITOR_PRICING">Competitor Pricing</option>
                <option value="FEATURE_CHANGE">Feature Shifts</option>
                <option value="CUSTOMER_TREND">Customer Trends</option>
                <option value="OPPORTUNITY">Opportunities</option>
                <option value="STRATEGIC_RISK">Strategic Risks</option>
                <option value="RESEARCH_COMPLETE">Research Completed</option>
                <option value="EXECUTION_MILESTONE">Execution Milestones</option>
              </select>
              <label className="inline-flex items-center gap-1 cursor-pointer">
                <input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} />
                <span>Unread only</span>
              </label>
            </div>
          </div>

          {feedEvents.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500 border border-dashed border-zinc-200 rounded-xl">
              No verified intelligence feed events match this filter yet. Run a Research Sprint, Competitor Scan, or Market Sizing analysis — zero artificial activity is generated.
            </div>
          ) : (
            <div className="space-y-2.5">
              {feedEvents.map((ev) => (
                <div
                  key={ev.id}
                  className={`p-3.5 rounded-xl border text-xs space-y-1.5 ${
                    ev.readAt ? 'bg-zinc-50 border-zinc-200 opacity-85' : 'bg-white border-emerald-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold text-zinc-900">
                      [{ev.category}] {ev.title}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-100 text-zinc-700">{ev.significance}</span>
                      {!ev.readAt && (
                        <button
                          type="button"
                          onClick={() => handleMarkRead(ev.id)}
                          className="text-[11px] font-semibold text-[#0B5D4B] hover:underline cursor-pointer"
                        >
                          Mark Read
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-zinc-700">{ev.summary}</p>
                  {ev.recommendedAction && (
                    <div className="text-[11px] text-[#0B5D4B] font-medium">Next action: {ev.recommendedAction}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: UNIFIED WATCHLISTS */}
      {tab === 'watchlists' && (
        <div className="bg-white rounded-xl border border-zinc-200 p-5 space-y-4">
          <form onSubmit={handleAddWatchlist} className="grid grid-cols-1 md:grid-cols-4 gap-2.5 text-xs">
            <select
              value={newWatchType}
              onChange={(e) => setNewWatchType(e.target.value as BiWatchlistTargetType)}
              className="border border-zinc-300 rounded-lg px-2.5 py-2 bg-white"
            >
              {[
                'COMPANY',
                'COMPETITOR',
                'PRODUCT',
                'MARKET',
                'INDUSTRY',
                'TECHNOLOGY',
                'CUSTOMER_PROBLEM',
                'ECONOMIC_INDICATOR',
                'OPPORTUNITY',
              ].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newWatchLabel}
              onChange={(e) => setNewWatchLabel(e.target.value)}
              placeholder="Label (e.g., Linear Pricing)"
              className="border border-zinc-300 rounded-lg px-2.5 py-2"
            />
            <input
              type="url"
              value={newWatchUrl}
              onChange={(e) => setNewWatchUrl(e.target.value)}
              placeholder="Optional public HTTPS URL"
              className="border border-zinc-300 rounded-lg px-2.5 py-2"
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-lg bg-[#0B5D4B] hover:bg-[#084739] text-white font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Follow Entity
            </button>
          </form>

          {watchlists.length === 0 ? (
            <div className="p-6 text-center text-xs text-zinc-500 border border-dashed border-zinc-200 rounded-xl">
              No watchlist targets added yet. Follow competitors, economic indicators, or markets with transparent on-demand refresh.
            </div>
          ) : (
            <div className="space-y-2">
              {watchlists.map((w) => (
                <div key={w.id} className="p-3 rounded-lg border border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold text-zinc-900">
                      [{w.targetType}] {w.label}{' '}
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-50 text-[#0B5D4B]">{w.status}</span>
                    </div>
                    <div className="text-[11px] text-zinc-500 mt-0.5">
                      {w.targetUrl || 'Conceptual / Indicator Watchlist'} • Last check: {w.lastCheckedAt ? w.lastCheckedAt.slice(0, 16).replace('T', ' ') : 'Not yet run'}
                    </div>
                    {w.providerLimitation && <div className="text-[10px] text-zinc-400 mt-0.5">{w.providerLimitation}</div>}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleRefreshWatchlist(w.id)}
                      className="px-2.5 py-1.5 rounded border border-zinc-300 hover:bg-zinc-50 font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" /> Check Now
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteWatchlist(w.id)}
                      className="p-1.5 text-zinc-400 hover:text-rose-600 cursor-pointer"
                      aria-label="Remove watchlist"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: UNIFIED OPPORTUNITY & RISK RADAR */}
      {tab === 'radar' && radar && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white rounded-xl border border-zinc-200 p-4 space-y-3">
            <h3 className="text-sm font-bold text-zinc-900">Scored Opportunities ({radar.opportunities.length})</h3>
            {radar.opportunities.length === 0 ? (
              <p className="text-xs text-zinc-500">No opportunities discovered yet. Complete Research or War Room mapping first.</p>
            ) : (
              radar.opportunities.map((op) => (
                <div key={op.opportunityId} className="p-3 rounded-lg border border-zinc-200 text-xs space-y-1">
                  <div className="flex items-center justify-between font-bold">
                    <span>{op.title}</span>
                    <span className="text-[#0B5D4B] font-mono">
                      {op.compositeScore}/100 ({Math.round(op.completenessRatio * 100)}% data)
                    </span>
                  </div>
                  <div className="text-zinc-600">{op.caveat}</div>
                  {op.cheapestValidationExperiment && (
                    <div className="text-[11px] text-zinc-500">
                      <span className="font-semibold">Validation step:</span> {op.cheapestValidationExperiment}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="bg-white rounded-xl border border-zinc-200 p-4 space-y-3">
            <h3 className="text-sm font-bold text-zinc-900 inline-flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" /> Active Risks &amp; Conflicts ({radar.risks.length})
            </h3>
            {radar.risks.length === 0 ? (
              <p className="text-xs text-zinc-500">Zero unresolved conflicts or predictive risk warnings active.</p>
            ) : (
              radar.risks.map((r) => (
                <div key={r.id} className="p-3 rounded-lg border border-amber-200 bg-amber-50/40 text-xs space-y-1">
                  <div className="flex items-center justify-between font-bold text-zinc-900">
                    <span>{r.title}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-amber-100 text-amber-900">{r.epistemicLabel}</span>
                  </div>
                  <div className="text-zinc-700">{r.detail}</div>
                  <div className="text-[11px] text-zinc-500">{r.uncertaintyNote} • {r.falsificationCriteria}</div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 5: STRATEGIC DECISION WORKSPACE & EXECUTIVE REPORTS */}
      {tab === 'decisions' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form onSubmit={handleCreateDecision} className="bg-white rounded-xl border border-zinc-200 p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold text-zinc-900 inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#0B5D4B]" /> Record Strategic Decision (Traceable to Execution)
            </h3>
            <input
              type="text"
              value={decTitle}
              onChange={(e) => setDecTitle(e.target.value)}
              placeholder="Decision Title (e.g., Launch Transparent $49/mo Pro Tier)"
              className="w-full border border-zinc-300 rounded-lg px-3 py-2"
            />
            <textarea
              value={decRationale}
              onChange={(e) => setDecRationale(e.target.value)}
              placeholder="Evidence-backed rationale..."
              rows={2}
              className="w-full border border-zinc-300 rounded-lg px-3 py-2"
            />
            <input
              type="text"
              value={decExpected}
              onChange={(e) => setDecExpected(e.target.value)}
              placeholder="Expected measurable outcome (e.g., +15% trial-to-paid in 30 days)"
              className="w-full border border-zinc-300 rounded-lg px-3 py-2"
            />
            <input
              type="text"
              value={decAlternatives}
              onChange={(e) => setDecAlternatives(e.target.value)}
              placeholder="Rejected alternatives (comma separated)"
              className="w-full border border-zinc-300 rounded-lg px-3 py-2"
            />
            <label className="inline-flex items-center gap-1.5 cursor-pointer text-zinc-700">
              <input type="checkbox" checked={createLinkedTask} onChange={(e) => setCreateLinkedTask(e.target.checked)} />
              <span>Automatically create linked Execution Task</span>
            </label>
            <div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#0B5D4B] hover:bg-[#084739] text-white font-semibold cursor-pointer"
              >
                Commit Decision to Ledger
              </button>
            </div>
          </form>

          <div className="bg-white rounded-xl border border-zinc-200 p-5 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-zinc-900 inline-flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[#0B5D4B]" /> Executive Reporting Center
              </h3>
              {reportDoc && (
                <button
                  type="button"
                  onClick={handleDownloadReportJson}
                  className="px-2.5 py-1 rounded border border-zinc-300 font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> Export JSON
                </button>
              )}
            </div>

            <div className="flex gap-2">
              <select
                value={selectedReportKind}
                onChange={(e) => setSelectedReportKind(e.target.value as ExecutiveReportKind)}
                className="flex-1 border border-zinc-300 rounded-lg px-2.5 py-2 bg-white"
              >
                {REPORT_KINDS.map((rk) => (
                  <option key={rk.id} value={rk.id}>
                    {rk.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleGenerateReport}
                className="px-3.5 py-2 rounded-lg bg-[#0B5D4B] hover:bg-[#084739] text-white font-semibold cursor-pointer"
              >
                Generate Report
              </button>
            </div>

            {reportDoc && (
              <div className="p-3.5 rounded-lg bg-zinc-50 border border-zinc-200 space-y-2 max-h-80 overflow-y-auto">
                <div className="font-bold text-zinc-900">{reportDoc.title}</div>
                <p className="text-zinc-700">{reportDoc.executiveSummary}</p>
                {reportDoc.keyFindings.length > 0 && (
                  <div>
                    <div className="font-semibold text-zinc-800">Key Findings:</div>
                    <ul className="list-disc pl-4 space-y-0.5 text-zinc-700">
                      {reportDoc.keyFindings.map((f, i) => (
                        <li key={i}>
                          [{f.epistemicLabel}] {f.text}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="text-[11px] text-amber-800 bg-amber-50 p-2 rounded border border-amber-200">
                  Limitations: {reportDoc.dataLimitations.join(' • ')}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
