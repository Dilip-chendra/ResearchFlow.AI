import React, { useState } from 'react';
import {
  Globe,
  FileSearch,
  Activity,
  Lightbulb,
  Target,
  Scale,
  Compass,
  Megaphone,
  CheckSquare,
  TrendingUp,
  History,
  ExternalLink,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { cn } from '../../lib/cn';

interface FlowStageDemo {
  id: string;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
  originLabel: string;
  originDate: string;
  verificationBadge: { text: string; tone: 'success' | 'warning' | 'info' };
  excerptTitle: string;
  excerptQuote: string;
  corroborationNote: string;
  conflictNote?: string;
  whyItMatters: string;
  recommendedAction: string;
  linkedArtifact: string;
}

const SAMPLE_FLOW_STAGES: FlowStageDemo[] = [
  {
    id: 'source',
    label: 'Source',
    shortLabel: 'Source',
    icon: Globe,
    originLabel: 'sample-competitor.example/pricing',
    originDate: 'Captured Dec 8, 2026 · 14:22 UTC',
    verificationBadge: { text: 'Source Retrieved', tone: 'info' },
    excerptTitle: 'Public pricing & packaging capture',
    excerptQuote: 'Captured HTML body and JSON-LD pricing block ($79/seat/month Enterprise tier, minimum 10 seats). Boilerplate navigation removed.',
    corroborationNote: 'Page availability confirmed (HTTP 200). Redirects validated against SSRF rules.',
    whyItMatters: 'Establishes a timestamped primary baseline before any AI synthesis runs.',
    recommendedAction: 'Extract pricing claims and compare against historical snapshots.',
    linkedArtifact: 'Source Capture #SC-401',
  },
  {
    id: 'evidence',
    label: 'Evidence',
    shortLabel: 'Evidence',
    icon: FileSearch,
    originLabel: 'sample-competitor.example/pricing',
    originDate: 'Extracted Dec 8, 2026',
    verificationBadge: { text: 'Source Supported', tone: 'info' },
    excerptTitle: 'Verbatim pricing & SSO gate statement',
    excerptQuote: '"SAML SSO and Role-Based Access Controls are exclusively bundled inside Enterprise ($79/seat) and removed from Pro ($39/seat)."',
    corroborationNote: 'Supported directly by quoted documentation text; SHA-256 checksum recorded for capture integrity.',
    conflictNote: 'Help Center FAQ still lists SSO under Pro annual plans — flagged as conflicting claim.',
    whyItMatters: 'Pinpoints an exact commercial friction point rather than relying on vague model guesses.',
    recommendedAction: 'Verify against secondary review or documentation URL before publishing comparison.',
    linkedArtifact: 'Evidence Record #EV-118',
  },
  {
    id: 'signal',
    label: 'Signal',
    shortLabel: 'Signal',
    icon: Activity,
    originLabel: 'Temporal Market Memory diff',
    originDate: 'Detected Dec 8, 2026',
    verificationBadge: { text: 'Conflicting Evidence', tone: 'warning' },
    excerptTitle: 'Packaging regression signal detected',
    excerptQuote: 'Historical capture from Oct 14 priced Pro at $35/seat with SAML SSO included. Dec 8 capture narrows Pro features and raises Enterprise floor.',
    corroborationNote: 'Detected by comparing Oct 14 and Dec 8 snapshots in Temporal Market Memory.',
    conflictNote: 'Pricing table vs Help FAQ conflict requires analyst or founder verification.',
    whyItMatters: 'Competitor mid-market customers now face a 2x upgrade wall just for SSO.',
    recommendedAction: 'Prioritize signal for Market War Room opportunity evaluation.',
    linkedArtifact: 'Market Signal #SIG-09',
  },
  {
    id: 'insight',
    label: 'Insight',
    shortLabel: 'Insight',
    icon: Lightbulb,
    originLabel: 'Synthesized from EV-118 + SIG-09',
    originDate: 'Analyzed Dec 8, 2026',
    verificationBadge: { text: 'Corroborated', tone: 'success' },
    excerptTitle: 'Mid-market security buyer alienation',
    excerptQuote: 'Teams of 15–40 engineers evaluating security compliance face a $790+/mo minimum entry barrier on Competitor A.',
    corroborationNote: 'Corroborated by 2 pricing pages and 3 public buyer complaints on comparison forums.',
    whyItMatters: 'Creates an immediate switching wedge without discounting core product pricing.',
    recommendedAction: 'Create structured Opportunity Brief around affordable team SSO.',
    linkedArtifact: 'Competitor Insight #INS-24',
  },
  {
    id: 'opportunity',
    label: 'Opportunity',
    shortLabel: 'Opportunity',
    icon: Target,
    originLabel: 'Opportunity Discovery Engine',
    originDate: 'Scored Dec 8, 2026',
    verificationBadge: { text: 'Source Supported', tone: 'info' },
    excerptTitle: 'Launch Transparent SSO Switcher Wedge',
    excerptQuote: 'Position ResearchFlow Growth ($49/seat with included SSO & workspace isolation) directly against Competitor A Enterprise gate.',
    corroborationNote: 'Backed by pricing differential + verified feature gap.',
    whyItMatters: 'Addresses an urgent security buyer objection backed by primary competitor pricing.',
    recommendedAction: 'Approve validation experiment and GTM comparison page.',
    linkedArtifact: 'Opportunity #OPP-04',
  },
  {
    id: 'decision',
    label: 'Decision',
    shortLabel: 'Decision',
    icon: Scale,
    originLabel: 'Decision Intelligence Loop',
    originDate: 'Recorded Dec 8, 2026',
    verificationBadge: { text: 'User Confirmed', tone: 'success' },
    excerptTitle: 'Leadership Decision: Approved Switcher Wedge',
    excerptQuote: 'Founder approved 14-day targeted switcher campaign for security-sensitive engineering teams; hypothesis logged with expected SQL conversion target.',
    corroborationNote: 'Confirmed by Workspace Owner; linked immutably to OPP-04 and EV-118.',
    whyItMatters: 'Captures strategic rationale and assumptions before execution begins.',
    recommendedAction: 'Generate multi-channel campaign brief anchored to verified quote EV-118.',
    linkedArtifact: 'Strategic Decision #DEC-12',
  },
  {
    id: 'strategy',
    label: 'Strategy',
    shortLabel: 'Strategy',
    icon: Compass,
    originLabel: 'Campaign Strategy Engine',
    originDate: 'Generated Dec 8, 2026',
    verificationBadge: { text: 'Source Supported', tone: 'info' },
    excerptTitle: 'Positioning: Zero Security Tax for Growing Teams',
    excerptQuote: 'Lead with transparent pricing comparison, verifiable source links, and live security isolation walkthrough.',
    corroborationNote: 'Grounded strictly in approved decision DEC-12 and verified company profile context.',
    whyItMatters: 'Prevents generic marketing copy by anchoring every claim to audited facts.',
    recommendedAction: 'Produce LinkedIn, Outbound Email, and Comparison SEO drafts.',
    linkedArtifact: 'Strategy Angle #STR-07',
  },
  {
    id: 'campaign',
    label: 'Campaign',
    shortLabel: 'Campaign',
    icon: Megaphone,
    originLabel: 'Campaign Briefs Studio',
    originDate: 'Drafted Dec 8, 2026',
    verificationBadge: { text: 'User Confirmed', tone: 'success' },
    excerptTitle: '3-Channel Synchronized Asset Pack',
    excerptQuote: 'LinkedIn executive breakdown + 3-step engineering leader email + comparison landing outline, each citing EV-118.',
    corroborationNote: 'Every statistic and competitor reference passes fact-trace audit.',
    whyItMatters: 'Teams review and deploy ready-to-run messaging with zero manual prompt copying.',
    recommendedAction: 'Publish comparison page and assign outbound execution tasks.',
    linkedArtifact: 'Campaign Brief #CMP-19',
  },
  {
    id: 'task',
    label: 'Task',
    shortLabel: 'Task',
    icon: CheckSquare,
    originLabel: 'Action Task Board',
    originDate: 'Assigned Dec 8, 2026',
    verificationBadge: { text: 'Source Supported', tone: 'info' },
    excerptTitle: 'Ship Pricing Comparison + Switcher Outreach',
    excerptQuote: 'Owner: Product Marketing · Acceptance criteria: Publish comparison matrix with live citation links and contact 25 qualified accounts.',
    corroborationNote: 'Preserves deep links back to Campaign CMP-19, Decision DEC-12, and Evidence EV-118.',
    whyItMatters: 'Converts market insight into tracked team execution.',
    recommendedAction: 'Execute task and log observed market outcome upon completion.',
    linkedArtifact: 'Action Task #TSK-51',
  },
  {
    id: 'outcome',
    label: 'Outcome',
    shortLabel: 'Outcome',
    icon: TrendingUp,
    originLabel: 'Outcome Ledger',
    originDate: 'Measured Dec 22, 2026',
    verificationBadge: { text: 'User Confirmed', tone: 'success' },
    excerptTitle: 'Observed Result Recorded Against Hypothesis',
    excerptQuote: 'Logged 18% reply rate from comparison outreach; SSO parity objection validated as primary buyer trigger.',
    corroborationNote: 'Actual business result recorded alongside original decision DEC-12.',
    whyItMatters: 'Stops repeating unvalidated assumptions across future quarters.',
    recommendedAction: 'Index validated outcome back into Historical Market Memory.',
    linkedArtifact: 'Outcome Record #OUT-08',
  },
  {
    id: 'learning',
    label: 'Historical Learning',
    shortLabel: 'Memory',
    icon: History,
    originLabel: 'ResearchFlow Intelligence Graph',
    originDate: 'Compounded Continuously',
    verificationBadge: { text: 'Corroborated', tone: 'success' },
    excerptTitle: 'Compounding Workspace Memory Updated',
    excerptQuote: 'Next research run automatically prioritizes security-tier packaging shifts and cites OUT-08 confidence weightings.',
    corroborationNote: 'Full lineage preserved: Source -> Evidence -> Conflict -> Decision -> Outcome.',
    whyItMatters: 'Your market intelligence compounds with every cycle instead of starting from a blank prompt.',
    recommendedAction: 'Monitor next scheduled sweep for competitor counter-moves.',
    linkedArtifact: 'Intelligence Graph Node #RIG-302',
  },
];

export const IntelligenceFlowDemo: React.FC<{
  onTryInteractive?: () => void;
}> = ({ onTryInteractive }) => {
  const [selectedIdx, setSelectedIdx] = useState(1); // Start focused on Evidence trace-back
  const stage = SAMPLE_FLOW_STAGES[selectedIdx];
  const Icon = stage.icon;

  return (
    <div className="bg-[#12141C] border border-white/12 rounded-xl overflow-hidden shadow-2xl">
      {/* Top Bar */}
      <div className="px-4 sm:px-6 py-3 bg-[#0A0B0F] border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-block w-2 h-2 rounded-full bg-[#C9A227]" />
          <span className="text-xs font-semibold text-slate-200">
            Interactive Walkthrough — Illustrative Market Scenario
          </span>
        </div>
        <span className="text-[11px] font-mono text-slate-400">
          Step {selectedIdx + 1} of {SAMPLE_FLOW_STAGES.length} · Click any node to trace provenance
        </span>
      </div>

      {/* Horizontal Scrollable Node Rail */}
      <div className="px-4 sm:px-6 py-4 border-b border-white/10 overflow-x-auto bg-[#0E1017]">
        <div className="flex items-center gap-1.5 min-w-max">
          {SAMPLE_FLOW_STAGES.map((item, idx) => {
            const StepIcon = item.icon;
            const isSelected = idx === selectedIdx;
            const isPassed = idx < selectedIdx;
            return (
              <React.Fragment key={item.id}>
                <button
                  type="button"
                  onClick={() => setSelectedIdx(idx)}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-all duration-150 ease-out cursor-pointer active:scale-[0.97]',
                    isSelected
                      ? 'bg-[#0B5D4B] text-white shadow-sm'
                      : isPassed
                      ? 'bg-white/10 text-slate-200 hover:bg-white/15'
                      : 'bg-white/5 text-slate-400 hover:text-slate-200 hover:bg-white/10'
                  )}
                >
                  <StepIcon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.shortLabel}</span>
                </button>
                {idx < SAMPLE_FLOW_STAGES.length - 1 && (
                  <span className="text-slate-600 text-xs select-none" aria-hidden="true">
                    →
                  </span>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Provenance Detail Inspector */}
      <div className="p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-[#0B5D4B]/20 border border-[#0B5D4B]/40 text-[#6EE7B7] flex items-center justify-center shrink-0">
                <Icon className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs text-slate-400">{stage.label} Stage</div>
                <h3 className="text-base font-bold text-white leading-snug">{stage.excerptTitle}</h3>
              </div>
            </div>
            <span
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[11px] font-semibold border',
                stage.verificationBadge.tone === 'success'
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : stage.verificationBadge.tone === 'warning'
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                  : 'bg-emerald-600/15 text-emerald-300 border-[#0B5D4B]/30'
              )}
            >
              {stage.verificationBadge.tone === 'warning' ? (
                <AlertTriangle className="w-3 h-3" />
              ) : (
                <CheckCircle2 className="w-3 h-3" />
              )}
              <span>{stage.verificationBadge.text}</span>
            </span>
          </div>

          <blockquote className="bg-[#0A0B0F] border border-white/10 rounded-lg p-4 text-sm text-slate-200 leading-relaxed">
            {stage.excerptQuote}
          </blockquote>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-mono text-slate-300">
              <ExternalLink className="w-3.5 h-3.5 text-[#6EE7B7]" />
              {stage.originLabel}
            </span>
            <span className="tabular-nums">{stage.originDate}</span>
            <span className="font-mono text-[#E2E8F0]">{stage.linkedArtifact}</span>
          </div>

          {stage.conflictNote && (
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>
                <strong className="font-semibold">Conflict Flagged:</strong> {stage.conflictNote}
              </span>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-[#0A0B0F] border border-white/10 rounded-lg p-4 space-y-4">
          <div className="space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Corroboration & Integrity
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">{stage.corroborationNote}</p>
          </div>
          <div className="space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Why This Matters
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">{stage.whyItMatters}</p>
          </div>
          <div className="space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Recommended Next Step
            </div>
            <p className="text-xs text-[#6EE7B7] font-medium leading-relaxed">{stage.recommendedAction}</p>
          </div>
          <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setSelectedIdx((selectedIdx + 1) % SAMPLE_FLOW_STAGES.length)}
              className="text-xs font-semibold text-white hover:text-[#6EE7B7] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Next in flow</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            {onTryInteractive && (
              <button
                type="button"
                onClick={onTryInteractive}
                className="text-xs font-semibold text-[#F5D77F] hover:underline cursor-pointer"
              >
                Open your live workspace
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
