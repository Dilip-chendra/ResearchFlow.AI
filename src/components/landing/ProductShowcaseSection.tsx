import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  CheckSquare,
  Compass,
  Database,
  ExternalLink,
  KeyRound,
  Megaphone,
} from 'lucide-react';

interface ProductShowcaseSectionProps {
  onStartResearching: () => void;
  onExploreDemo: () => void;
}

type ModuleKey = 'evidence' | 'warroom' | 'company' | 'execution';

const MODULES: Array<{
  key: ModuleKey;
  index: string;
  outcomeHeading: string;
  capabilityName: string;
  description: string;
  highlightNote: string;
}> = [
  {
    key: 'evidence',
    index: '01',
    outcomeHeading: 'Trace insights back to their original source',
    capabilityName: 'Evidence Library & Conflict Detection',
    description:
      'Every extracted claim remains attached to the retrieved web page, verbatim quotation, capture date, and explicit verification status—clearly separating corroborated facts from unconfirmed inferences.',
    highlightNote: 'Contradictions are flagged side-by-side instead of silently averaged.',
  },
  {
    key: 'warroom',
    index: '02',
    outcomeHeading: 'Compare positioning shifts before buyers notice',
    capabilityName: 'Market War Room & Competitor Matrix',
    description:
      'Track competitor pricing moves, packaging gates, and feature gaps over time inside a structured strategic model rather than re-reading old slide decks.',
    highlightNote: 'Historical snapshots stay preserved whenever competitor pages change.',
  },
  {
    key: 'company',
    index: '03',
    outcomeHeading: 'Keep market analysis anchored to what you actually sell',
    capabilityName: 'Company Intelligence & Readiness Truth',
    description:
      'Establish your real product footprint, target segments, and objectives once. ResearchFlow displays true readiness (0% until entered) rather than counting placeholder guesses.',
    highlightNote: 'Workspace intelligence compounds with every research sprint you run.',
  },
  {
    key: 'execution',
    index: '04',
    outcomeHeading: 'Move from research notes to campaigns and tasks',
    capabilityName: 'Campaign Briefs, Action Tasks & Decision Memory',
    description:
      'Convert high-leverage market wedges into channel-specific briefs and Kanban action items while logging what actually happened so future strategy improves.',
    highlightNote: 'Works with Managed AI credits or your own encrypted API keys.',
  },
];

export const ProductShowcaseSection: React.FC<ProductShowcaseSectionProps> = ({
  onStartResearching,
  onExploreDemo,
}) => {
  const [selected, setSelected] = useState<ModuleKey>('evidence');
  const activeMod = MODULES.find((m) => m.key === selected) || MODULES[0];

  return (
    <section
      id="product-in-action"
      className="py-20 sm:py-28 px-4 sm:px-6 lg:px-10 max-w-7xl mx-auto w-full scroll-mt-16"
    >
      {/* Editorial Section Intro */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pb-12 ed-rule-b items-end">
        <div className="lg:col-span-7 space-y-3">
          <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#57564F]">
            Inside the Workspace · Authentic Demonstration Views
          </div>
          <h2 className="ed-display text-3xl sm:text-5xl font-normal text-[#111210] leading-[1.08]">
            One connected system from{' '}
            <span className="italic text-[#0B5D4B]">source capture</span> to team execution.
          </h2>
        </div>
        <div className="lg:col-span-5 lg:text-right">
          <p className="text-sm sm:text-base text-[#57564F] leading-relaxed lg:ml-auto max-w-md">
            Switch views below to inspect how the ResearchFlow workspace organizes live competitive findings without fabricated scores or dead charts.
          </p>
        </div>
      </div>

      {/* Interactive Split: Outcome Rows Left + Live Calibrated Workspace Specimen Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 pt-10 items-start">
        {/* Left Navigation List (Clean Editorial Rows, NO Icon Boxes) */}
        <div className="lg:col-span-5 divide-y divide-[#DDD9CE] border-y border-[#DDD9CE]">
          {MODULES.map((mod) => {
            const isSelected = mod.key === selected;
            return (
              <button
                key={mod.key}
                type="button"
                onClick={() => setSelected(mod.key)}
                className={`w-full text-left py-5 px-2 sm:px-3 transition-colors cursor-pointer flex items-start gap-4 ${
                  isSelected ? 'bg-[#FFFFFF]' : 'hover:bg-[#EDEAE1]/60'
                }`}
              >
                <span
                  className={`font-mono text-xs pt-1 shrink-0 ${
                    isSelected ? 'text-[#0B5D4B] font-bold' : 'text-[#57564F]'
                  }`}
                >
                  {mod.index}
                </span>
                <div className="space-y-1.5 min-w-0">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[#57564F]">
                    {mod.capabilityName}
                  </div>
                  <h3
                    className={`text-base sm:text-lg font-semibold leading-snug ${
                      isSelected ? 'text-[#111210]' : 'text-[#57564F]'
                    }`}
                  >
                    {mod.outcomeHeading}
                  </h3>
                  {isSelected && (
                    <p className="text-sm text-[#57564F] leading-relaxed pt-1">{mod.description}</p>
                  )}
                </div>
              </button>
            );
          })}

          <div className="py-5 px-2 sm:px-3 flex flex-wrap items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-xs text-[#57564F]">
              <KeyRound className="w-3.5 h-3.5 text-[#0B5D4B]" />
              Choose how you power research: Managed AI or BYOK
            </span>
            <button
              type="button"
              onClick={onExploreDemo}
              className="text-xs font-semibold text-[#0B5D4B] hover:underline inline-flex items-center gap-1 cursor-pointer min-h-[40px]"
            >
              <span>Open interactive sandbox</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Right: Authentic Product Workspace Frame */}
        <div className="lg:col-span-7">
          <div className="bg-white border border-[#DDD9CE] rounded-lg shadow-[0_20px_50px_-15px_rgba(17,18,16,0.09)] overflow-hidden">
            {/* Minimal Workspace Header Mirror */}
            <div className="px-4 sm:px-6 py-3.5 bg-[#F7F8FA] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs">
                <span className="font-semibold text-[#0F172A]">Sample Sandbox Workspace</span>
                <span className="text-[#94A3B8]">/</span>
                <span className="text-[#475569] font-medium">{activeMod.capabilityName}</span>
              </div>
              <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[#FAF6E8] text-[#7A5D0A] border border-[#E5D395] font-semibold">
                ILLUSTRATIVE SPECIMEN
              </span>
            </div>

            {/* Dynamic Live HTML Views Faithful to ResearchFlow Components */}
            <div className="p-5 sm:p-7 space-y-5 min-h-[380px] flex flex-col justify-between bg-[#FFFFFF]">
              {selected === 'evidence' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                      <Database className="w-4 h-4 text-[#0B5D4B]" />
                      <span>Evidence Base Explorer · Cross-Source Check</span>
                    </div>
                    <span className="font-mono text-[11px] text-[#B45309] font-semibold">
                      1 Pricing Conflict Open
                    </span>
                  </div>

                  {/* Faithfully Styled Conflict Banner Specimen */}
                  <div className="rounded-lg border border-[#F59E0B]/50 bg-[#FFFBEB]/70 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#92400E]">
                        <AlertTriangle className="w-3.5 h-3.5 text-[#D97706]" />
                        Conflict Detected: Identity &amp; Compliance Packaging
                      </span>
                      <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-white border border-[#FDE68A] text-[#92400E]">
                        UNRESOLVED
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="bg-white p-3 rounded border border-[#E2E8F0] space-y-1">
                        <div className="font-mono text-[10px] text-[#57564F]">
                          competitor.example/pricing
                        </div>
                        <p className="text-[#0F172A] font-medium">
                          “SAML SSO and Audit Logs require Enterprise at $79/seat.”
                        </p>
                      </div>
                      <div className="bg-white p-3 rounded border border-[#FDE68A] space-y-1">
                        <div className="font-mono text-[10px] text-[#92400E]">
                          help.competitor.example/sso
                        </div>
                        <p className="text-[#0F172A] font-medium">
                          “Activate SAML SSO on Growth annual plans ($39/seat).”
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Verification Distinction Notice */}
                  <div className="p-3.5 rounded-lg bg-[#F7F8FA] border border-[#E2E8F0] text-xs space-y-1">
                    <div className="font-semibold text-[#0F172A]">
                      Verification distinction preserved
                    </div>
                    <p className="text-[#475569] leading-relaxed">
                      Content integrity digests confirm a captured page did not change after retrieval. Factual truth requires corroborating URLs or explicit team confirmation.
                    </p>
                  </div>
                </div>
              )}

              {selected === 'warroom' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                      <Compass className="w-4 h-4 text-[#0B5D4B]" />
                      <span>Market War Room · Change Radar &amp; Opportunities</span>
                    </div>
                    <span className="font-mono text-[11px] text-[#0B5D4B] font-semibold">
                      Temporal Memory Active
                    </span>
                  </div>

                  <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-lg">
                    <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#F8FAFC]">
                      <div className="space-y-1">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-[#B45309] font-semibold">
                          Competitor Move · Packaging Shift
                        </span>
                        <h4 className="text-sm font-semibold text-[#0F172A]">
                          Rival SaaS removed SSO from Growth ($39 → $79 Enterprise floor)
                        </h4>
                        <p className="text-xs text-[#475569]">
                          Detected by comparing archived capture against latest public pricing page.
                        </p>
                      </div>
                      <span className="font-mono text-[11px] text-[#475569] shrink-0">
                        2 Sources
                      </span>
                    </div>

                    <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white">
                      <div className="space-y-1">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-[#0B5D4B] font-semibold">
                          Opportunity Wedge · Mid-Market Engineering
                        </span>
                        <h4 className="text-sm font-semibold text-[#0F172A]">
                          Publish verifiable pricing comparison targeting 15–40 engineer teams
                        </h4>
                        <p className="text-xs text-[#475569]">
                          Grounded in pricing discrepancy and recurring security-gate buyer frustration.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={onStartResearching}
                        className="px-3 py-1.5 rounded bg-[#0B5D4B] hover:bg-[#084739] text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                      >
                        Build Campaign
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {selected === 'company' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                      <Building2 className="w-4 h-4 text-[#0B5D4B]" />
                      <span>Company Intelligence · Honest Readiness Accounting</span>
                    </div>
                    <span className="font-mono text-[11px] text-[#475569]">Tenant Isolated</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3.5 rounded-lg bg-[#F7F8FA] border border-[#E2E8F0] space-y-1">
                      <div className="text-[11px] font-semibold text-[#475569]">
                        New Workspace State
                      </div>
                      <div className="text-lg font-bold text-[#0F172A] tabular-nums">0% Uninitialized</div>
                      <p className="text-[#475569]">
                        Empty accounts never show inflated completeness percentages from boilerplate defaults.
                      </p>
                    </div>
                    <div className="p-3.5 rounded-lg bg-[#ECFDF5]/60 border border-[#A7F3D0] space-y-1">
                      <div className="text-[11px] font-semibold text-[#065F46]">
                        Confirmed Footprint Metrics
                      </div>
                      <div className="text-lg font-bold text-[#065F46] tabular-nums">
                        5 Separate Signals
                      </div>
                      <p className="text-[#047857]">
                        Profile readiness, source connectivity, evidence coverage, corroboration, and freshness.
                      </p>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-lg border border-[#E2E8F0] bg-white text-xs text-[#475569] leading-relaxed">
                    Once initialized with your real URL and ICP, every research sprint automatically evaluates competitor gaps against your actual product strengths.
                  </div>
                </div>
              )}

              {selected === 'execution' && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                      <CheckSquare className="w-4 h-4 text-[#0B5D4B]" />
                      <span>Campaign Strategy &amp; Action Task Loop</span>
                    </div>
                    <span className="font-mono text-[11px] text-[#0B5D4B] font-semibold">
                      Outcome Tracked
                    </span>
                  </div>

                  <div className="space-y-3 text-xs">
                    <div className="p-3.5 rounded-lg border border-[#E2E8F0] bg-[#F7F8FA] space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
                          <Megaphone className="w-3.5 h-3.5 text-[#0B5D4B]" />
                          Channel Brief · Comparison &amp; Outbound Narrative
                        </span>
                        <span className="font-mono text-[10px] text-[#0B5D4B] font-semibold">
                          SOURCE-LINKED
                        </span>
                      </div>
                      <p className="text-[#475569]">
                        Generates messaging grounded in extracted competitor differentiators rather than generic copywriting.
                      </p>
                    </div>

                    <div className="p-3.5 rounded-lg border border-[#E2E8F0] bg-white flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="font-semibold text-[#0F172A]">
                          Task: Audit secondary docs &amp; launch mid-market switcher page
                        </div>
                        <p className="text-[#475569]">
                          Linked directly to War Room Decision Ledger so team results feed back into future runs.
                        </p>
                      </div>
                      <CheckCircle2 className="w-4 h-4 text-[#0B5D4B] shrink-0 mt-0.5" />
                    </div>
                  </div>
                </div>
              )}

              {/* Bottom Specimen Caption Bar */}
              <div className="pt-4 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="text-[#57564F] font-medium">{activeMod.highlightNote}</span>
                <button
                  type="button"
                  onClick={onStartResearching}
                  className="font-semibold text-[#0B5D4B] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Create private workspace</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
