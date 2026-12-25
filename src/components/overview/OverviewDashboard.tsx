import React, { Suspense, lazy, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  CheckSquare,
  Compass,
  Database,
  FileCheck2,
  GitBranch,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { api } from '../../lib/api';
import { PageHeader } from '../ui/PageHeader';
import { Button } from '../ui/Button';
import { StatusBadge as UiStatusBadge } from '../ui/Badge';
import { EmptyState, ErrorState, SkeletonBlock } from '../ui/States';
import { StatusBadge, EvidenceTypeBadge } from '../common/Badge';
import { formatHumanDate, formatDomain, humanizeVerificationStatus } from '../../lib/formatters';

const ResearchInsightsWidget = lazy(() =>
  import('./ResearchInsightsWidget').then((m) => ({ default: m.ResearchInsightsWidget }))
);
const CategoryDistributionWidget = lazy(() =>
  import('./CategoryDistributionWidget').then((m) => ({ default: m.CategoryDistributionWidget }))
);

export const OverviewDashboard: React.FC = () => {
  const {
    activeWorkspace,
    setActiveView,
    setSelectedJobId,
    setIsNewResearchModalOpen,
    refreshWorkspaces,
    addToast,
  } = useWorkspace();
  const queryClient = useQueryClient();
  const [loadingSample, setLoadingSample] = useState(false);

  const {
    data: summary,
    isLoading,
    isFetching,
    error,
    refetch,
  } = useQuery({
    queryKey: ['overview-summary', activeWorkspace?.id],
    queryFn: () => api.getOverviewSummary(),
    enabled: Boolean(activeWorkspace?.id),
    staleTime: 25_000,
    refetchInterval: (query) => ((query.state.data?.metrics?.activeJobsCount || 0) > 0 ? 5000 : false),
  });

  const loadDashboardData = async () => {
    await refetch();
  };

  const handleLoadSample = async () => {
    try {
      setLoadingSample(true);
      await api.seedDemo();
      addToast('Sample research pipeline loaded into this sandbox.', 'success');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['overview-summary', activeWorkspace?.id] }),
        queryClient.invalidateQueries({ queryKey: ['executive-summary', activeWorkspace?.id] }),
        refreshWorkspaces(),
      ]);
    } catch (err: any) {
      addToast(err?.message || 'Failed to load sample pipeline.', 'error');
    } finally {
      setLoadingSample(false);
    }
  };

  const loading = isLoading && !summary;
  const loadError = error && !summary ? 'Could not load workspace intelligence data. Check connectivity and retry.' : null;

  const metrics = summary?.metrics || {};
  const activeJobs = summary?.activeJobs || [];
  const reviewQueueJobs = summary?.reviewQueueJobs || [];
  const completedJobs = summary?.completedJobs || [];
  const recentMoves = summary?.recentMoves || [];
  const opportunities = summary?.opportunities || [];
  const threats = summary?.threats || [];
  const pendingDecisions = summary?.pendingDecisions || [];
  const pendingTasks = summary?.pendingTasks || [];
  const completedTasks = summary?.completedTasks || [];
  const conflictingEvidence = summary?.conflictingEvidence || [];
  const recentEvidence = summary?.recentEvidence || [];
  const activity = summary?.recentActivity || [];
  const biCommandSummary = summary?.biCommandSummary;

  const totalEvidenceCount = metrics.totalEvidenceCount ?? 0;
  const corroboratedEvidenceCount = metrics.corroboratedEvidenceCount ?? 0;
  const recentMovesCount = metrics.recentMovesCount ?? recentMoves.length;
  const threatsCount = metrics.threatsCount ?? threats.length;
  const opportunitiesCount = metrics.opportunitiesCount ?? opportunities.length;
  const reviewQueueCount = metrics.reviewQueueCount ?? reviewQueueJobs.length;
  const pendingDecisionsCount = metrics.pendingDecisionsCount ?? pendingDecisions.length;
  const closedDecisionsCount = metrics.closedDecisionsCount ?? 0;
  const totalTasksCount = metrics.totalTasksCount ?? 0;
  const pendingTasksCount = metrics.pendingTasksCount ?? pendingTasks.length;
  const completedTasksCount = metrics.completedTasksCount ?? completedTasks.length;
  const activityCount = metrics.activityCount ?? activity.length;

  const profilePct = metrics.profileCompleteness ?? 0;
  const isWorkspaceInitialized = Boolean(metrics.isWorkspaceInitialized);

  return (
    <div className="space-y-6 pb-12">
      <PageHeader
        title="Command Center"
        description={
          activeWorkspace?.name
            ? `Executive intelligence snapshot for ${activeWorkspace.name}. Every change, risk, and next action links directly to retrieved source evidence.`
            : 'Workspace market intelligence and strategic execution cockpit.'
        }
        meta={
          <div className="flex items-center gap-2">
            {activeWorkspace?.isDemo && <UiStatusBadge tone="gold">Demo Sandbox</UiStatusBadge>}
            {activeJobs.length > 0 && (
              <UiStatusBadge tone="info">
                {activeJobs.length} running pipeline{activeJobs.length > 1 ? 's' : ''}
              </UiStatusBadge>
            )}
          </div>
        }
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={loadDashboardData}
              leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />}
            >
              Refresh
            </Button>
            {profilePct < 100 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setActiveView('company')}
                leftIcon={<Building2 className="w-3.5 h-3.5" />}
              >
                Company Profile ({profilePct}%)
              </Button>
            )}
            <Button
              id="btn-overview-new-research"
              variant="primary"
              size="md"
              onClick={() => setIsNewResearchModalOpen(true)}
              leftIcon={<Plus className="w-4 h-4" />}
            >
              New Research
            </Button>
          </>
        }
      />

      {loadError && <ErrorState message={loadError} onRetry={loadDashboardData} />}

      {/* Progressive Immediate Skeleton Section Only When Initial Data Has Not Arrived */}
      {loading ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((idx) => (
              <div key={idx} className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
                <SkeletonBlock className="h-3.5 w-28" />
                <SkeletonBlock className="h-7 w-16" />
                <SkeletonBlock className="h-3 w-36" />
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SkeletonBlock className="h-56 w-full rounded-xl" />
            <SkeletonBlock className="h-56 w-full rounded-xl" />
          </div>
        </>
      ) : (
        <>
          {/* 1. Compact Telemetry Strip (Empirical counts only, zero fabricated numbers) */}
          {biCommandSummary && (
            <div className="bg-white border border-[#E2E8F0] rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-3 text-[#334155]">
                <span className="font-semibold text-[#0B5D4B] inline-flex items-center gap-1">
                  <Compass className="w-3.5 h-3.5" /> Focus: {String(biCommandSummary.industrySlug || 'b2b_saas').replace(/_/g, ' ')}
                </span>
                <span>• {biCommandSummary.activeWatchlistsCount || 0} Monitored Topics</span>
                <span>• {biCommandSummary.unreadFeedCount || 0} Unread Business Updates</span>
                {biCommandSummary.topOpportunity && (
                  <span className="text-[#0F172A] font-medium">
                    • Top Opportunity: {biCommandSummary.topOpportunity.title} ({biCommandSummary.topOpportunity.compositeScore}/100)
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveView('bi-hub')}
                className="px-3 py-1.5 rounded-lg bg-[#0B5D4B] hover:bg-[#084739] text-white font-semibold shrink-0 cursor-pointer"
              >
                Open Business Insights &amp; Monitors →
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <button
              type="button"
              onClick={() => setActiveView('evidence')}
              className="text-left bg-white border border-[#E2E8F0] hover:border-[#0B5D4B] rounded-xl p-4.5 transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between text-xs font-medium text-[#475569]">
                <span>Source-Supported Claims</span>
                <Database className="w-4 h-4 text-[#0B5D4B]" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-bold text-[#0F172A] tabular-nums">
                {corroboratedEvidenceCount}{' '}
                <span className="text-sm font-medium text-[#64748B]">/ {totalEvidenceCount}</span>
              </p>
              <p className="mt-1 text-xs text-[#64748B] flex items-center justify-between">
                <span>Inspect provenance library</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#0B5D4B] opacity-0 group-hover:opacity-100 transition-opacity" />
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveView('war-room')}
              className="text-left bg-white border border-[#E2E8F0] hover:border-[#0B5D4B] rounded-xl p-4.5 transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between text-xs font-medium text-[#475569]">
                <span>Market Signals &amp; Risks</span>
                <ShieldAlert className="w-4 h-4 text-[#D97706]" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-bold text-[#0F172A] tabular-nums">
                {recentMovesCount + threatsCount}
              </p>
              <p className="mt-1 text-xs text-[#64748B] flex items-center justify-between">
                <span>
                  {recentMovesCount} move{recentMovesCount === 1 ? '' : 's'} · {threatsCount} threat{threatsCount === 1 ? '' : 's'}
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-[#0B5D4B] opacity-0 group-hover:opacity-100 transition-opacity" />
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveView(reviewQueueCount > 0 ? 'research' : 'war-room')}
              className="text-left bg-white border border-[#E2E8F0] hover:border-[#0B5D4B] rounded-xl p-4.5 transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between text-xs font-medium text-[#475569]">
                <span>Pending Decisions</span>
                <FileCheck2 className="w-4 h-4 text-[#059669]" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-bold text-[#0F172A] tabular-nums">
                {pendingDecisionsCount + reviewQueueCount}
              </p>
              <p className="mt-1 text-xs text-[#64748B] flex items-center justify-between">
                <span>
                  {reviewQueueCount} campaign review · {pendingDecisionsCount} ledger
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-[#0B5D4B] opacity-0 group-hover:opacity-100 transition-opacity" />
              </p>
            </button>

            <button
              type="button"
              onClick={() => setActiveView('tasks')}
              className="text-left bg-white border border-[#E2E8F0] hover:border-[#0B5D4B] rounded-xl p-4.5 transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between text-xs font-medium text-[#475569]">
                <span>Execution Tasks Done</span>
                <CheckSquare className="w-4 h-4 text-[#059669]" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-bold text-[#0F172A] tabular-nums">
                {completedTasksCount}{' '}
                <span className="text-sm font-medium text-[#64748B]">/ {totalTasksCount}</span>
              </p>
              <p className="mt-1 text-xs text-[#64748B] flex items-center justify-between">
                <span>Open action checklist</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#0B5D4B] opacity-0 group-hover:opacity-100 transition-opacity" />
              </p>
            </button>
          </div>

      {/* 2. Uninitialized Empty State vs. Live 7-Question Executive Intelligence Grid */}
      {!isWorkspaceInitialized ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7">
            <EmptyState
              icon={<Target className="w-5 h-5 text-[#0B5D4B]" />}
              title="No market research runs in this workspace yet"
              description="Define your company positioning and launch a bounded research sprint against competitor URLs. ResearchFlow extracts verifiable claims, flags pricing conflicts, maps market gaps, and drafts execution tasks."
              actionLabel="Launch First Research Sprint"
              onAction={() => setIsNewResearchModalOpen(true)}
              secondaryAction={
                activeWorkspace?.isDemo ? (
                  <Button
                    variant="outline"
                    size="md"
                    onClick={handleLoadSample}
                    loading={loadingSample}
                    leftIcon={<Sparkles className="w-4 h-4" />}
                  >
                    Load Demo Dataset
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    size="md"
                    onClick={() => setActiveView('company')}
                    leftIcon={<Building2 className="w-4 h-4" />}
                  >
                    Set Up Company Profile
                  </Button>
                )
              }
            />
          </div>

          <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0F172A]">Workspace Readiness Checklist</h2>
              <span className="text-xs font-mono font-semibold text-[#475569] tabular-nums">
                {profilePct}%
              </span>
            </div>
            <p className="text-xs text-[#475569] leading-relaxed">
              Profile completeness strictly measures fields you have directly confirmed—no inferred placeholders are counted.
            </p>
            <div className="w-full h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#0B5D4B] transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, profilePct))}%` }}
              />
            </div>
            <ul className="space-y-2.5 text-xs pt-1">
              <li className="flex items-center justify-between p-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E8F0]">
                <span className="font-medium text-[#0F172A]">1. Company Identity &amp; Positioning</span>
                <button
                  type="button"
                  onClick={() => setActiveView('company')}
                  className="font-semibold text-[#0B5D4B] hover:underline"
                >
                  {profilePct > 0 ? `${profilePct}% Ready` : 'Initialize'}
                </button>
              </li>
              <li className="flex items-center justify-between p-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E8F0]">
                <span className="font-medium text-[#0F172A]">2. Run First Competitor Research</span>
                <button
                  type="button"
                  onClick={() => setIsNewResearchModalOpen(true)}
                  className="font-semibold text-[#0B5D4B] hover:underline"
                >
                  Start Run
                </button>
              </li>
              <li className="flex items-center justify-between p-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E8F0]">
                <span className="font-medium text-[#0F172A]">3. Map Market War Room</span>
                <button
                  type="button"
                  onClick={() => setActiveView('war-room')}
                  className="font-semibold text-[#0B5D4B] hover:underline"
                >
                  Open War Room
                </button>
              </li>
            </ul>
          </div>
        </div>
      ) : (
        <>
          {/* 7-Question Executive Grid */}
          <section aria-label="Executive Intelligence Questions" className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Q1 & Q2: What Changed & Why It Matters */}
            <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
                    <Activity className="w-4 h-4 text-[#0B5D4B]" aria-hidden="true" />
                    <span>What Changed &amp; Why It Matters</span>
                  </h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Observed competitor shifts and fresh evidence claims across monitored URLs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveView('war-room')}
                  className="text-xs font-semibold text-[#0B5D4B] hover:underline shrink-0"
                >
                  Open War Room
                </button>
              </div>

              {recentMoves.length === 0 && recentEvidence.length === 0 ? (
                <div className="p-5 bg-[#F7F8FA] rounded-lg border border-[#E2E8F0] text-xs text-[#64748B]">
                  No temporal market shifts recorded yet. Re-scan tracked competitors inside the War Room Change Radar to capture diffs over time.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {recentMoves.slice(0, 3).map((m: any) => (
                    <div
                      key={m.id}
                      className="p-3.5 rounded-lg bg-[#F7F8FA] border border-[#E2E8F0] space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <UiStatusBadge tone={m.significance === 'CRITICAL' || m.significance === 'HIGH' ? 'danger' : m.significance === 'MEDIUM' ? 'warning' : 'neutral'}>
                            {m.significance} impact
                          </UiStatusBadge>
                          <span className="text-xs font-semibold text-[#0F172A] truncate">
                            {m.competitorName}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-[#64748B]">
                          {formatHumanDate(m.detectedAt)}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-[#0F172A] leading-snug">{m.title || m.description}</p>
                      <p className="text-xs text-[#475569] leading-snug">
                        <strong className="font-semibold text-[#0F172A]">Why it matters:</strong> {m.whyThisMatters?.strategicImplication || m.description}
                      </p>
                    </div>
                  ))}

                  {recentMoves.length === 0 &&
                    recentEvidence.slice(0, 3).map((e: any) => {
                      const statusMeta = humanizeVerificationStatus(e.verificationStatus, e.isVerified);
                      return (
                        <div
                          key={e.id}
                          onClick={() => {
                            setSelectedJobId(e.researchJobId);
                            setActiveView('research');
                          }}
                          className="p-3.5 rounded-lg bg-[#F7F8FA] border border-[#E2E8F0] hover:border-[#0B5D4B] transition-colors cursor-pointer space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <EvidenceTypeBadge type={e.evidenceType} />
                              <UiStatusBadge tone={statusMeta.tone}>{statusMeta.label}</UiStatusBadge>
                            </div>
                            <span className="text-[11px] text-[#64748B] truncate max-w-[180px]">
                              {e.sourceTitle || formatDomain(e.sourceUrl)}
                            </span>
                          </div>
                          <p className="text-xs font-medium text-[#0F172A] leading-snug">{e.claim}</p>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            {/* Q3 & Q4: Opportunities & Risks Requiring Attention */}
            <div className="lg:col-span-5 space-y-5">
              {/* Opportunities */}
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-[#059669]" aria-hidden="true" />
                    <span>Opportunities Identified</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveView('war-room')}
                    className="text-xs font-semibold text-[#0B5D4B] hover:underline"
                  >
                    Explore ({opportunitiesCount})
                  </button>
                </div>

                {opportunities.length === 0 ? (
                  <p className="text-xs text-[#64748B] p-3.5 bg-[#F7F8FA] rounded-lg border border-[#E2E8F0]">
                    No validated market whitespace opportunities mapped yet. Open the Market War Room to synthesize opportunities from collected evidence.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {opportunities.slice(0, 2).map((opp) => (
                      <div
                        key={opp.id}
                        className="p-3 rounded-lg bg-[#ECFDF5]/40 border border-[#A7F3D0] space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold text-[#0F172A] leading-snug">
                            {opp.title}
                          </p>
                          <UiStatusBadge tone="success">{opp.targetSegment || opp.category}</UiStatusBadge>
                        </div>
                        <p className="text-xs text-[#475569] line-clamp-2">{opp.description}</p>
                        <div className="flex items-center gap-3 pt-1">
                          <button
                            type="button"
                            onClick={() => setActiveView('war-room')}
                            className="text-[11px] font-semibold text-[#047857] hover:underline"
                          >
                            Evaluate in War Room →
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Risks Requiring Attention */}
              <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-[#DC2626]" aria-hidden="true" />
                    <span>Risks &amp; Evidence Conflicts</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveView(conflictingEvidence.length > 0 ? 'evidence' : 'war-room')}
                    className="text-xs font-semibold text-[#0B5D4B] hover:underline"
                  >
                    Inspect
                  </button>
                </div>

                {threats.length === 0 && conflictingEvidence.length === 0 ? (
                  <p className="text-xs text-[#64748B] p-3.5 bg-[#F7F8FA] rounded-lg border border-[#E2E8F0]">
                    Zero unresolved source conflicts or high-severity competitive threats active right now.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {threats.slice(0, 2).map((t) => (
                      <div
                        key={t.id}
                        className="p-3 rounded-lg bg-[#FEF2F2]/60 border border-[#FECACA] space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#7F1D1D]">{t.title}</span>
                          <UiStatusBadge tone="danger">{t.severity} risk</UiStatusBadge>
                        </div>
                        <p className="text-xs text-[#991B1B] line-clamp-2">{t.description}</p>
                      </div>
                    ))}
                    {conflictingEvidence.slice(0, 2).map((ce) => (
                      <div
                        key={ce.id}
                        onClick={() => {
                          setSelectedJobId(ce.researchJobId);
                          setActiveView('research');
                        }}
                        className="p-3 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] cursor-pointer space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#92400E]">Conflicting Source Claim</span>
                          <UiStatusBadge tone="warning">Verify</UiStatusBadge>
                        </div>
                        <p className="text-xs text-[#78350F] line-clamp-2">{ce.claim}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Q5, Q6, Q7: Pending Decisions, Next Actions, Recently Completed */}
          <section aria-label="Decisions and Execution Loop" className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Q5: What decisions are pending */}
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
                  <GitBranch className="w-4 h-4 text-[#D97706]" aria-hidden="true" />
                  <span>Pending Decisions</span>
                </h2>
                <span className="text-xs font-mono text-[#64748B] tabular-nums">
                  {reviewQueueCount + pendingDecisionsCount}
                </span>
              </div>

              {reviewQueueJobs.length === 0 && pendingDecisions.length === 0 ? (
                <div className="p-4 bg-[#F7F8FA] rounded-lg border border-[#E2E8F0] text-xs text-[#64748B]">
                  No decisions queued. Research runs awaiting campaign approval or Decision Ledger items appear here.
                </div>
              ) : (
                <div className="space-y-2">
                  {reviewQueueJobs.slice(0, 3).map((j) => (
                    <div
                      key={j.id}
                      onClick={() => {
                        setSelectedJobId(j.id);
                        setActiveView('research');
                      }}
                      className="p-3 rounded-lg bg-[#FFFBEB]/60 border border-[#FDE68A] hover:border-[#D97706] cursor-pointer transition-colors space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#0F172A] truncate">{j.businessName}</span>
                        <StatusBadge status={j.status} />
                      </div>
                      <p className="text-xs text-[#475569] line-clamp-1">{j.campaignObjective}</p>
                      <span className="text-[11px] font-semibold text-[#B45309] inline-flex items-center gap-1">
                        <span>Inspect &amp; Approve</span>
                        <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  ))}
                  {pendingDecisions.slice(0, 2).map((d) => (
                    <div
                      key={d.id}
                      onClick={() => setActiveView('war-room')}
                      className="p-3 rounded-lg bg-[#F7F8FA] border border-[#E2E8F0] hover:border-[#0B5D4B] cursor-pointer transition-colors space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#0F172A] truncate">{d.title}</span>
                        <UiStatusBadge tone="warning">Pending Outcome</UiStatusBadge>
                      </div>
                      <p className="text-xs text-[#475569] line-clamp-1">{d.expectedOutcome}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Q6: What should the user do next */}
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
                  <Compass className="w-4 h-4 text-[#0B5D4B]" aria-hidden="true" />
                  <span>What to Do Next</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveView('tasks')}
                  className="text-xs font-semibold text-[#0B5D4B] hover:underline"
                >
                  All Tasks ({pendingTasksCount})
                </button>
              </div>

              {pendingTasks.length === 0 ? (
                <div className="p-4 bg-[#F7F8FA] rounded-lg border border-[#E2E8F0] text-xs text-[#64748B] space-y-2">
                  <p>No open execution tasks.</p>
                  <button
                    type="button"
                    onClick={() => setIsNewResearchModalOpen(true)}
                    className="font-semibold text-[#0B5D4B] hover:underline"
                  >
                    Launch a research sprint to generate verified action items →
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {pendingTasks.slice(0, 4).map((t) => (
                    <div
                      key={t.id}
                      onClick={() => setActiveView('tasks')}
                      className="p-3 rounded-lg bg-[#F7F8FA] border border-[#E2E8F0] hover:border-[#0B5D4B] cursor-pointer transition-colors space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#0F172A] line-clamp-1">{t.title}</span>
                        <UiStatusBadge tone={t.priority === 'URGENT' || t.priority === 'HIGH' ? 'danger' : 'neutral'}>
                          {t.priority}
                        </UiStatusBadge>
                      </div>
                      {t.suggestedOwner && (
                        <p className="text-[11px] text-[#64748B]">
                          Owner: {t.suggestedOwner} {t.dueDateRecommendation ? `· Target: ${t.dueDateRecommendation}` : ''}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Q7: What has already been completed */}
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#0F172A] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#059669]" aria-hidden="true" />
                  <span>Already Completed</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveView('audit')}
                  className="text-xs font-semibold text-[#0B5D4B] hover:underline"
                >
                  Audit Log ({activityCount})
                </button>
              </div>

              {completedTasksCount === 0 && completedJobs.length === 0 && closedDecisionsCount === 0 ? (
                <div className="p-4 bg-[#F7F8FA] rounded-lg border border-[#E2E8F0] text-xs text-[#64748B]">
                  Completed tasks, approved campaigns, and closed decision outcomes are logged here automatically.
                </div>
              ) : (
                <div className="space-y-2">
                  {completedJobs.slice(0, 2).map((j) => (
                    <div
                      key={j.id}
                      onClick={() => {
                        setSelectedJobId(j.id);
                        setActiveView('research');
                      }}
                      className="p-3 rounded-lg bg-[#ECFDF5]/40 border border-[#A7F3D0] cursor-pointer space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#065F46] truncate">
                          Run Completed: {j.businessName}
                        </span>
                        <span className="text-[11px] font-mono text-[#047857]">
                          {formatHumanDate(j.completedAt || j.createdAt)}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#047857]">
                        {j.evidenceCount || 0} claims verified · {j.sourcesCount || 0} sources
                      </p>
                    </div>
                  ))}
                  {completedTasks.slice(0, 2).map((t) => (
                    <div
                      key={t.id}
                      onClick={() => setActiveView('tasks')}
                      className="p-3 rounded-lg bg-[#F7F8FA] border border-[#E2E8F0] cursor-pointer space-y-0.5"
                    >
                      <p className="text-xs font-medium text-[#475569] line-through line-clamp-1">{t.title}</p>
                      <p className="text-[11px] text-[#64748B]">Task completed · {t.category}</p>
                    </div>
                  ))}
                  {activity.slice(0, 2).map((evt) => (
                    <div key={evt.id} className="p-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E8F0] space-y-0.5">
                      <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                        <span>{evt.eventType?.replace(/_/g, ' ').toLowerCase() || 'event'}</span>
                        <span className="font-mono">{formatHumanDate(evt.timestamp)}</span>
                      </div>
                      <p className="text-xs text-[#0F172A] line-clamp-1">{evt.summary}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* 3. Deferred Research Synthesis & Category Coverage (Recharts lazy-loaded below the fold) */}
          {totalEvidenceCount > 0 && (
            <div className="space-y-6">
              <Suspense fallback={<SkeletonBlock className="h-44 w-full rounded-2xl" />}>
                <ResearchInsightsWidget
                  onExploreEvidence={() => setActiveView('evidence')}
                  onViewCampaigns={() => setActiveView('campaigns')}
                />
              </Suspense>
              <Suspense fallback={<SkeletonBlock className="h-72 w-full rounded-2xl" />}>
                <CategoryDistributionWidget
                  precomputedDistribution={summary?.categoryDistribution}
                  onExploreCategory={() => setActiveView('evidence')}
                  onExploreAllEvidence={() => setActiveView('evidence')}
                />
              </Suspense>
            </div>
          )}
        </>
      )}
        </>
      )}
    </div>
  );
};
