import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  CheckSquare,
  Compass,
  Database,
  ExternalLink,
  FileCheck2,
  GitBranch,
  Layers,
  Plus,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { api } from '../../lib/api';
import {
  AuditEvent,
  CompanyProfile,
  Evidence,
  ExecutionTask,
  ResearchJob,
  StrategicDecision,
  WarRoomOverviewResponse,
} from '../../types';
import { PageHeader } from '../ui/PageHeader';
import { Button } from '../ui/Button';
import { StatusBadge as UiStatusBadge } from '../ui/Badge';
import { EmptyState, ErrorState, SkeletonBlock } from '../ui/States';
import { StatusBadge, EvidenceTypeBadge } from '../common/Badge';
import { formatHumanDate, formatDomain, humanizeVerificationStatus } from '../../lib/formatters';
import { ResearchInsightsWidget } from './ResearchInsightsWidget';
import { CategoryDistributionWidget } from './CategoryDistributionWidget';

export const OverviewDashboard: React.FC = () => {
  const {
    activeWorkspace,
    setActiveView,
    setSelectedJobId,
    setIsNewResearchModalOpen,
    refreshWorkspaces,
    addToast,
  } = useWorkspace();

  const [jobs, setJobs] = useState<ResearchJob[]>([]);
  const [tasks, setTasks] = useState<ExecutionTask[]>([]);
  const [allEvidence, setAllEvidence] = useState<Evidence[]>([]);
  const [activity, setActivity] = useState<AuditEvent[]>([]);
  const [warRoom, setWarRoom] = useState<WarRoomOverviewResponse | null>(null);
  const [decisions, setDecisions] = useState<StrategicDecision[]>([]);
  const [companyProfile, setCompanyProfile] = useState<CompanyProfile | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);

  const loadDashboardData = async () => {
    if (!activeWorkspace) return;
    try {
      setLoading(true);
      setLoadError(null);
      const [
        jobsRes,
        tasksRes,
        evidenceRes,
        activityRes,
        warRoomRes,
        decisionsRes,
        companyRes,
      ] = await Promise.allSettled([
        api.getResearchJobs(),
        api.getTasks(),
        api.getAllEvidence(),
        api.getActivity(20),
        api.getWarRoomOverview(),
        api.getStrategicDecisions(),
        api.getCompanyProfile(),
      ]);

      if (jobsRes.status === 'fulfilled') setJobs(jobsRes.value || []);
      if (tasksRes.status === 'fulfilled') setTasks(tasksRes.value || []);
      if (evidenceRes.status === 'fulfilled') setAllEvidence(evidenceRes.value || []);
      if (activityRes.status === 'fulfilled') setActivity(activityRes.value || []);
      if (warRoomRes.status === 'fulfilled') setWarRoom(warRoomRes.value || null);
      if (decisionsRes.status === 'fulfilled') setDecisions(decisionsRes.value?.decisions || []);
      if (companyRes.status === 'fulfilled') setCompanyProfile(companyRes.value?.profile || null);

      const coreFailed =
        jobsRes.status === 'rejected' &&
        tasksRes.status === 'rejected' &&
        evidenceRes.status === 'rejected';
      if (coreFailed) {
        setLoadError('Could not load workspace intelligence data. Check connectivity and retry.');
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Unexpected error while loading workspace data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboardData();
  }, [activeWorkspace?.id]);

  const handleLoadSample = async () => {
    try {
      setLoadingSample(true);
      await api.seedDemo();
      addToast('Sample research pipeline loaded into this sandbox.', 'success');
      await Promise.all([loadDashboardData(), refreshWorkspaces()]);
    } catch (err: any) {
      addToast(err?.message || 'Failed to load sample pipeline.', 'error');
    } finally {
      setLoadingSample(false);
    }
  };

  if (loading && jobs.length === 0) {
    return (
      <div className="space-y-6">
        <div className="space-y-2 pb-5 border-b border-[#E2E8F0]">
          <SkeletonBlock className="h-8 w-56" />
          <SkeletonBlock className="h-4 w-96" />
        </div>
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
      </div>
    );
  }

  // Derived workspace intelligence
  const reviewQueueJobs = jobs.filter((j) => j.status === 'awaiting_review');
  const activeJobs = jobs.filter((j) =>
    ['queued', 'validating', 'researching', 'extracting', 'normalizing', 'analyzing', 'generating', 'generating_tasks', 'quality_check', 'validating_output'].includes(j.status)
  );
  const completedJobs = jobs.filter((j) => j.status === 'completed' || j.status === 'approved');

  const corroboratedEvidenceCount = allEvidence.filter(
    (e) =>
      e.isVerified ||
      e.verificationStatus === 'USER_CONFIRMED' ||
      e.verificationStatus === 'CORROBORATED' ||
      e.verificationStatus === 'SOURCE_SUPPORTED'
  ).length;
  const conflictingEvidence = allEvidence.filter((e) => e.verificationStatus === 'CONFLICTING');

  const recentMoves = warRoom?.recentMoves || [];
  const opportunities = warRoom?.opportunities || [];
  const threats = warRoom?.threats || [];
  const pendingDecisions = decisions.filter((d) => d.status === 'PENDING_EVALUATION');
  const closedDecisions = decisions.filter((d) => d.status !== 'PENDING_EVALUATION');

  const pendingTasks = tasks.filter((t) => t.status !== 'COMPLETED');
  const completedTasks = tasks.filter((t) => t.status === 'COMPLETED');

  const profilePct = companyProfile?.profileCompleteness ?? 0;
  const isWorkspaceInitialized =
    jobs.length > 0 || allEvidence.length > 0 || Boolean(warRoom?.marketModel);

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
              leftIcon={<RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />}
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
              New Research Sprint
            </Button>
          </>
        }
      />

      {loadError && <ErrorState message={loadError} onRetry={loadDashboardData} />}

      {/* 1. Compact Telemetry Strip (Empirical counts only, zero fabricated numbers) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => setActiveView('evidence')}
          className="text-left bg-white border border-[#E2E8F0] hover:border-[#1D4ED8] rounded-xl p-4.5 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#475569]">
            <span>Source-Supported Claims</span>
            <Database className="w-4 h-4 text-[#1D4ED8]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#0F172A] tabular-nums">
            {corroboratedEvidenceCount}{' '}
            <span className="text-sm font-medium text-[#64748B]">/ {allEvidence.length}</span>
          </p>
          <p className="mt-1 text-xs text-[#64748B] flex items-center justify-between">
            <span>Inspect provenance library</span>
            <ArrowRight className="w-3.5 h-3.5 text-[#1D4ED8] opacity-0 group-hover:opacity-100 transition-opacity" />
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('war-room')}
          className="text-left bg-white border border-[#E2E8F0] hover:border-[#1D4ED8] rounded-xl p-4.5 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#475569]">
            <span>Market Signals &amp; Risks</span>
            <ShieldAlert className="w-4 h-4 text-[#D97706]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#0F172A] tabular-nums">
            {recentMoves.length + threats.length}
          </p>
          <p className="mt-1 text-xs text-[#64748B] flex items-center justify-between">
            <span>
              {recentMoves.length} move{recentMoves.length === 1 ? '' : 's'} · {threats.length} threat{threats.length === 1 ? '' : 's'}
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-[#1D4ED8] opacity-0 group-hover:opacity-100 transition-opacity" />
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveView(reviewQueueJobs.length > 0 ? 'research' : 'war-room')}
          className="text-left bg-white border border-[#E2E8F0] hover:border-[#1D4ED8] rounded-xl p-4.5 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#475569]">
            <span>Pending Decisions</span>
            <FileCheck2 className="w-4 h-4 text-[#059669]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#0F172A] tabular-nums">
            {pendingDecisions.length + reviewQueueJobs.length}
          </p>
          <p className="mt-1 text-xs text-[#64748B] flex items-center justify-between">
            <span>
              {reviewQueueJobs.length} campaign review · {pendingDecisions.length} ledger
            </span>
            <ArrowRight className="w-3.5 h-3.5 text-[#1D4ED8] opacity-0 group-hover:opacity-100 transition-opacity" />
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveView('tasks')}
          className="text-left bg-white border border-[#E2E8F0] hover:border-[#1D4ED8] rounded-xl p-4.5 transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between text-xs font-medium text-[#475569]">
            <span>Execution Tasks Done</span>
            <CheckSquare className="w-4 h-4 text-[#059669]" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#0F172A] tabular-nums">
            {completedTasks.length}{' '}
            <span className="text-sm font-medium text-[#64748B]">/ {tasks.length}</span>
          </p>
          <p className="mt-1 text-xs text-[#64748B] flex items-center justify-between">
            <span>Open action checklist</span>
            <ArrowRight className="w-3.5 h-3.5 text-[#1D4ED8] opacity-0 group-hover:opacity-100 transition-opacity" />
          </p>
        </button>
      </div>

      {/* 2. Uninitialized Empty State vs. Live 7-Question Executive Intelligence Grid */}
      {!isWorkspaceInitialized ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7">
            <EmptyState
              icon={<Target className="w-5 h-5 text-[#1D4ED8]" />}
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
                className="h-full bg-[#1D4ED8] transition-all duration-300"
                style={{ width: `${Math.min(100, Math.max(0, profilePct))}%` }}
              />
            </div>
            <ul className="space-y-2.5 text-xs pt-1">
              <li className="flex items-center justify-between p-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E8F0]">
                <span className="font-medium text-[#0F172A]">1. Company Identity &amp; Positioning</span>
                <button
                  type="button"
                  onClick={() => setActiveView('company')}
                  className="font-semibold text-[#1D4ED8] hover:underline"
                >
                  {profilePct > 0 ? `${profilePct}% Ready` : 'Initialize'}
                </button>
              </li>
              <li className="flex items-center justify-between p-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E8F0]">
                <span className="font-medium text-[#0F172A]">2. Run First Competitor Research</span>
                <button
                  type="button"
                  onClick={() => setIsNewResearchModalOpen(true)}
                  className="font-semibold text-[#1D4ED8] hover:underline"
                >
                  Start Run
                </button>
              </li>
              <li className="flex items-center justify-between p-2.5 rounded-lg bg-[#F7F8FA] border border-[#E2E8F0]">
                <span className="font-medium text-[#0F172A]">3. Map Market War Room</span>
                <button
                  type="button"
                  onClick={() => setActiveView('war-room')}
                  className="font-semibold text-[#1D4ED8] hover:underline"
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
                    <Activity className="w-4 h-4 text-[#1D4ED8]" aria-hidden="true" />
                    <span>What Changed &amp; Why It Matters</span>
                  </h2>
                  <p className="text-xs text-[#64748B] mt-0.5">
                    Observed competitor shifts and fresh evidence claims across monitored URLs.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveView('war-room')}
                  className="text-xs font-semibold text-[#1D4ED8] hover:underline shrink-0"
                >
                  Open War Room
                </button>
              </div>

              {recentMoves.length === 0 && allEvidence.length === 0 ? (
                <div className="p-5 bg-[#F7F8FA] rounded-lg border border-[#E2E8F0] text-xs text-[#64748B]">
                  No temporal market shifts recorded yet. Re-scan tracked competitors inside the War Room Change Radar to capture diffs over time.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {recentMoves.slice(0, 3).map((m) => (
                    <div
                      key={m.id}
                      className="p-3.5 rounded-lg bg-[#F7F8FA] border border-[#E2E8F0] space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <UiStatusBadge tone={m.impactLevel === 'HIGH' ? 'danger' : m.impactLevel === 'MEDIUM' ? 'warning' : 'neutral'}>
                            {m.impactLevel} impact
                          </UiStatusBadge>
                          <span className="text-xs font-semibold text-[#0F172A] truncate">
                            {m.competitorName}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-[#64748B]">
                          {formatHumanDate(m.observedAt)}
                        </span>
                      </div>
                      <p className="text-xs font-medium text-[#0F172A] leading-snug">{m.summary}</p>
                      <p className="text-xs text-[#475569] leading-snug">
                        <strong className="font-semibold text-[#0F172A]">Why it matters:</strong> {m.strategicImplication}
                      </p>
                    </div>
                  ))}

                  {recentMoves.length === 0 &&
                    allEvidence.slice(0, 3).map((e) => {
                      const statusMeta = humanizeVerificationStatus(e.verificationStatus, e.isVerified);
                      return (
                        <div
                          key={e.id}
                          onClick={() => {
                            setSelectedJobId(e.researchJobId);
                            setActiveView('research');
                          }}
                          className="p-3.5 rounded-lg bg-[#F7F8FA] border border-[#E2E8F0] hover:border-[#1D4ED8] transition-colors cursor-pointer space-y-1.5"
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
                    className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                  >
                    Explore ({opportunities.length})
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
                        <p className="text-xs text-[#475569] line-clamp-2">{opp.summary}</p>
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
                    className="text-xs font-semibold text-[#1D4ED8] hover:underline"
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
                  {reviewQueueJobs.length + pendingDecisions.length}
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
                      className="p-3 rounded-lg bg-[#F7F8FA] border border-[#E2E8F0] hover:border-[#1D4ED8] cursor-pointer transition-colors space-y-1"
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
                  <Compass className="w-4 h-4 text-[#1D4ED8]" aria-hidden="true" />
                  <span>What to Do Next</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveView('tasks')}
                  className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                >
                  All Tasks ({pendingTasks.length})
                </button>
              </div>

              {pendingTasks.length === 0 ? (
                <div className="p-4 bg-[#F7F8FA] rounded-lg border border-[#E2E8F0] text-xs text-[#64748B] space-y-2">
                  <p>No open execution tasks.</p>
                  <button
                    type="button"
                    onClick={() => setIsNewResearchModalOpen(true)}
                    className="font-semibold text-[#1D4ED8] hover:underline"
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
                      className="p-3 rounded-lg bg-[#F7F8FA] border border-[#E2E8F0] hover:border-[#1D4ED8] cursor-pointer transition-colors space-y-1"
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
                  className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                >
                  Audit Log ({activity.length})
                </button>
              </div>

              {completedTasks.length === 0 && completedJobs.length === 0 && closedDecisions.length === 0 ? (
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
                          {formatHumanDate(j.updatedAt)}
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

          {/* 3. Deep Research Synthesis & Category Coverage */}
          {allEvidence.length > 0 && (
            <div className="space-y-6">
              <ResearchInsightsWidget
                onExploreEvidence={() => setActiveView('evidence')}
                onViewCampaigns={() => setActiveView('campaigns')}
              />
              <CategoryDistributionWidget
                evidence={allEvidence}
                jobs={jobs}
                onExploreCategory={() => setActiveView('evidence')}
                onExploreAllEvidence={() => setActiveView('evidence')}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
};
