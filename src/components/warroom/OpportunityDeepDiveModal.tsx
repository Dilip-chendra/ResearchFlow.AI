import React from 'react';
import {
  X,
  Sparkles,
  TrendingUp,
  AlertTriangle,
  FlaskConical,
  ArrowRight,
  ShieldAlert,
  Users,
  DollarSign,
  Scale,
  Zap,
  Target,
  CheckCircle2
} from 'lucide-react';
import { MarketOpportunity } from '../../types';

interface OpportunityDeepDiveModalProps {
  isOpen: boolean;
  onClose: () => void;
  opportunity: MarketOpportunity | null;
  onLaunchExperiment: (oppId: string) => Promise<void>;
  onConvertToCampaign: (oppId: string) => Promise<void>;
  isLaunchingExperiment?: boolean;
}

export const OpportunityDeepDiveModal: React.FC<OpportunityDeepDiveModalProps> = ({
  isOpen,
  onClose,
  opportunity,
  onLaunchExperiment,
  onConvertToCampaign,
  isLaunchingExperiment = false,
}) => {
  if (!isOpen || !opportunity) return null;

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-in fade-in">
      <div className="bg-white w-full max-w-3xl rounded-2xl border border-zinc-200 shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-zinc-200 flex items-start justify-between bg-zinc-50/50">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 flex items-center justify-center text-white shrink-0 mt-0.5 shadow-xs">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className="text-[10px] font-bold px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-md font-mono uppercase tracking-wider">
                  {opportunity.category.replace(/_/g, ' ')}
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 bg-zinc-100 text-zinc-700 rounded-md font-mono">
                  Confidence: {opportunity.confidenceScore}%
                </span>
                {opportunity.experimentLaunched && (
                  <span className="text-[10px] font-bold px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-md font-mono flex items-center gap-1">
                    <FlaskConical className="w-3 h-3" />
                    Validation Sprint Active
                  </span>
                )}
              </div>
              <h2 className="text-base font-bold text-zinc-900 leading-snug">
                {opportunity.title}
              </h2>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 shrink-0 ml-2"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 overflow-y-auto flex-1 space-y-5 text-xs text-zinc-700">
          {/* Executive Summary & Expected Impact */}
          <div className="p-4 rounded-xl bg-emerald-50/40 border border-emerald-200/60 space-y-2">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-emerald-900 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
              Strategic Opportunity Statement
            </h4>
            <p className="text-xs text-zinc-800 leading-relaxed font-medium">
              {opportunity.description}
            </p>
            <div className="pt-1.5 flex items-center gap-2 text-[11px] text-emerald-800 font-semibold">
              <span>Expected Impact:</span>
              <span className="text-zinc-900 font-normal">{opportunity.expectedImpact}</span>
            </div>
          </div>

          {/* Decision Dimensions Grid */}
          <div>
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-3">
              Decision Analysis Dimensions
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Target Segment */}
              <div className="p-3.5 rounded-xl border border-zinc-200 bg-white space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1">
                  <Users className="w-3 h-3 text-[#0B5D4B]" />
                  Target Customer Segment
                </span>
                <p className="text-xs text-zinc-800 font-medium">
                  {opportunity.targetSegment || 'High-growth B2B product marketing, founders, and intelligence leads'}
                </p>
              </div>

              {/* Problem Severity */}
              <div className="p-3.5 rounded-xl border border-zinc-200 bg-white space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1">
                  <Target className="w-3 h-3 text-rose-600" />
                  Problem Severity
                </span>
                <span className="inline-block px-2 py-0.5 bg-rose-50 text-rose-700 border border-rose-200 rounded font-bold text-[10px] uppercase font-mono">
                  {opportunity.problemSeverity || 'HIGH'}
                </span>
              </div>

              {/* Current Workaround */}
              <div className="p-3.5 rounded-xl border border-zinc-200 bg-white space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1">
                  <Scale className="w-3 h-3 text-amber-600" />
                  Current Workaround
                </span>
                <p className="text-xs text-zinc-800">
                  {opportunity.currentWorkaround || 'Manual scraping, ad-hoc spreadsheet updates, and disconnected Notion battlecards.'}
                </p>
              </div>

              {/* Competitor Alternatives */}
              <div className="p-3.5 rounded-xl border border-zinc-200 bg-white space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1">
                  <Zap className="w-3 h-3 text-purple-600" />
                  Competitor Alternatives
                </span>
                <p className="text-xs text-zinc-800">
                  {opportunity.competitorAlternatives && opportunity.competitorAlternatives.length > 0
                    ? opportunity.competitorAlternatives.join(', ')
                    : 'Legacy enterprise CI suites ($30k+/yr), manual Google Alerts, generic AI wrappers.'}
                </p>
              </div>

              {/* Core Unmet Need */}
              <div className="p-3.5 rounded-xl border border-zinc-200 bg-white space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-emerald-600" />
                  Core Unmet Need
                </span>
                <p className="text-xs text-zinc-800">
                  {opportunity.unmetNeed || opportunity.description}
                </p>
              </div>

              {/* Willingness to Pay Evidence */}
              <div className="p-3.5 rounded-xl border border-zinc-200 bg-white space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1">
                  <DollarSign className="w-3 h-3 text-emerald-600" />
                  Willingness-to-Pay Evidence
                </span>
                <p className="text-xs text-zinc-800">
                  {opportunity.willingnessToPayEvidence || 'Strong customer willingness for autonomous end-to-end execution vs $20k+ annual platform seat fees.'}
                </p>
              </div>

              {/* Estimated Cost to Deliver */}
              <div className="p-3.5 rounded-xl border border-zinc-200 bg-white space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                  Estimated Cost to Deliver
                </span>
                <p className="text-xs text-zinc-800 font-mono font-semibold">
                  {opportunity.estimatedCostToDeliver || 'Low-to-Medium (1 sprint, minimal external API overhead)'}
                </p>
              </div>

              {/* Distribution Channel */}
              <div className="p-3.5 rounded-xl border border-zinc-200 bg-white space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                  Distribution Channel
                </span>
                <p className="text-xs text-zinc-800">
                  {opportunity.distributionChannel || 'Product-led inbound conversion, targeted founder outbound, and public comparison pages.'}
                </p>
              </div>
            </div>
          </div>

          {/* Falsification Criteria & Guardrails */}
          <div className="p-4 rounded-xl bg-amber-50/50 border border-amber-200 space-y-2">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
              Falsification Criteria & What Would Disprove This
            </h4>
            <p className="text-xs text-zinc-800 leading-relaxed">
              {opportunity.falsificationCriteria || 'If a 5-day targeted validation test yields <10% CTR or target buyers confirm they prefer manual PMM battlecard updates, discard this hypothesis.'}
            </p>
          </div>

          {/* Validation Experiment Protocol */}
          <div className="p-4 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-emerald-900 flex items-center gap-1.5">
                <FlaskConical className="w-3.5 h-3.5 text-[#0B5D4B]" />
                Cheapest Validation Experiment Protocol
              </h4>
              {opportunity.experimentLaunched && (
                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  Sprint Initialized
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-800 leading-relaxed bg-white p-3 rounded-lg border border-emerald-100">
              {opportunity.cheapestValidationExperiment || 'Deploy a focused landing page test and run 50 personalized founder emails comparing current workflow vs autonomous AI execution.'}
            </p>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-zinc-200 flex flex-col sm:flex-row items-center justify-between gap-3 bg-zinc-50/50">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-4 py-2 border border-zinc-300 hover:bg-zinc-100 rounded-lg text-xs font-semibold text-zinc-700"
          >
            Close
          </button>

          <div className="flex flex-col sm:flex-row items-center gap-2 w-full sm:w-auto">
            <button
              onClick={() => onConvertToCampaign(opportunity.id)}
              className="w-full sm:w-auto px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center justify-center gap-1.5"
            >
              <span>Convert to Campaign</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>

            {!opportunity.experimentLaunched ? (
              <button
                onClick={() => onLaunchExperiment(opportunity.id)}
                disabled={isLaunchingExperiment}
                className="w-full sm:w-auto px-4 py-2 bg-[#0B5D4B] hover:bg-[#084739] disabled:opacity-50 text-white rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center justify-center gap-1.5"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>{isLaunchingExperiment ? 'Launching...' : '⚡ Launch Validation Sprint'}</span>
              </button>
            ) : (
              <span className="w-full sm:w-auto px-4 py-2 bg-zinc-100 text-zinc-600 border border-zinc-200 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Experiment Active in Backlog</span>
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
