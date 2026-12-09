import React, { useEffect, useRef, useState, Suspense, lazy } from 'react';
import {
  ArrowRight,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { BrandLogo } from '../brand/BrandLogo';
import { LandingNav } from './LandingNav';
import { DEFAULT_PUBLIC_PLANS, formatINR, SharedAIMode } from '../../../shared/publicPlans';
import type { PublicPageRoute } from './PublicPages';

const NoiseToIntelligenceStage = lazy(() =>
  import('./NoiseToIntelligenceStage').then((m) => ({ default: m.NoiseToIntelligenceStage }))
);
const ProductShowcaseSection = lazy(() =>
  import('./ProductShowcaseSection').then((m) => ({ default: m.ProductShowcaseSection }))
);

interface LandingPageProps {
  onGetStarted: () => void;
  onSignIn: () => void;
  onNavigate?: (route: PublicPageRoute) => void;
}

const ROLE_WORKFLOWS = [
  {
    role: 'Founders',
    question: 'Where are competitors squeezing buyers right now?',
    workflow:
      'Compare competitor pricing pages and user friction points side-by-side without hiring an analyst to stitch spreadsheets together.',
    output: 'Prioritized War Room opportunities & clear strategic bets',
  },
  {
    role: 'Product Strategists',
    question: 'Which feature gaps reflect real buyer complaints vs. noise?',
    workflow:
      'Separate verbatim source evidence from speculative synthesis so roadmap decisions rest on traceably backed signals.',
    output: 'Evidence-weighted gap radar & tracked Decision Ledger',
  },
  {
    role: 'Growth & PMM',
    question: 'How do we ship sharp positioning without generic AI fluff?',
    workflow:
      'Ground comparison pages, landing copy, and channel outreach directly in verified packaging shifts and documented weaknesses.',
    output: 'Channel campaign briefs linked straight to Kanban tasks',
  },
  {
    role: 'Market Researchers',
    question: 'What actually changed since last quarter?',
    workflow:
      'Preserve historical competitor captures instead of overwriting past baselines, flagging unresolved conflicts transparently.',
    output: 'Searchable Evidence Library & longitudinal market memory',
  },
];

const FAQS = [
  {
    q: 'How is ResearchFlow AI different from prompting ChatGPT or Claude?',
    a: 'General chat assistants produce a fluent paragraph that blends assumptions with facts and forgets everything next week. ResearchFlow retrieves primary web pages, attaches verbatim quotations to origin URLs, preserves contradicting claims side-by-side instead of picking one guess, and pushes decisions directly into campaigns, tasks, and workspace memory.',
  },
  {
    q: 'Does ResearchFlow guarantee that retrieved claims are factually true?',
    a: 'No automated tool guarantees truth alone. ResearchFlow distinguishes raw retrieved text, source-supported quotations, content integrity digests (proving a page did not drift after capture), conflicting observations, and human-confirmed facts so your team always sees what needs verification.',
  },
  {
    q: 'Can we inspect how the product works before creating an account?',
    a: 'Yes. Selecting Explore the product or the Demo Sandbox provisions an isolated temporary sandbox workspace preloaded with an illustrative market case—kept completely separate from private customer workspaces.',
  },
  {
    q: 'Can teams bring their own AI API keys (BYOK)?',
    a: 'Yes. Plans support Managed AI credits as well as Bring Your Own Key (BYOK) plans starting at ₹399/month where keys stay encrypted server-side across OpenAI, Anthropic, Google Gemini, OpenRouter, and compatible providers.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  onGetStarted,
  onSignIn,
  onNavigate,
}) => {
  const { enterDemoMode } = useWorkspace();

  const [aiMode, setAiMode] = useState<SharedAIMode>('MANAGED');
  const [annualBilling, setAnnualBilling] = useState<boolean>(false);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [mountStages, setMountStages] = useState<boolean>(false);
  const stageSentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as any });
    const el = stageSentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setMountStages(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setMountStages(true);
          io.disconnect();
        }
      },
      { rootMargin: '1200px 0px' }
    );
    io.observe(el);
    const eagerTimer = setTimeout(() => setMountStages(true), 250);
    const onHashOrScroll = () => {
      if (window.scrollY > 40 || ['#signature-transform', '#product-in-action'].includes(window.location.hash)) {
        setMountStages(true);
      }
    };
    window.addEventListener('scroll', onHashOrScroll, { passive: true, once: true });
    return () => {
      clearTimeout(eagerTimer);
      io.disconnect();
      window.removeEventListener('scroll', onHashOrScroll);
    };
  }, []);

  const visiblePlans = DEFAULT_PUBLIC_PLANS.filter((p) =>
    p.tier === 'FREE' ? true : p.aiMode === aiMode
  );

  const scrollToProduct = () => {
    setMountStages(true);
    setTimeout(() => {
      const el = document.getElementById('signature-transform');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth' });
      }
    }, 60);
  };

  return (
    <div className="rf-editorial min-h-screen flex flex-col overflow-x-clip">
      <LandingNav onSignIn={onSignIn} onGetStarted={onGetStarted} onNavigate={onNavigate} />

      {/* 01 · OPENING STATEMENT & AUTHENTIC HERO SPECIMEN */}
      <section
        className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-10 pt-10 pb-16 sm:pt-16 sm:pb-24"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left Typography & Outcome Core (6 cols) */}
          <div className="lg:col-span-6 space-y-6">
            <h1 className="rf-hero-stagger ed-display text-[42px] sm:text-[58px] lg:text-[64px] font-normal text-[#111210] leading-[1.03]">
              Know your market. Know your{' '}
              <span className="italic text-[#0B5D4B]">next move.</span>
            </h1>

            <p className="rf-hero-stagger text-base sm:text-[18px] text-[#57564F] leading-[1.6] max-w-xl">
              ResearchFlow AI turns fragmented market research, competitor activity, and source evidence into intelligence you can act on.
            </p>

            <div className="rf-hero-stagger flex flex-wrap items-center gap-3.5 pt-2">
              <button
                type="button"
                id="btn-hero-start-researching"
                onClick={onGetStarted}
                className="min-h-[48px] px-6 rounded-md bg-[#0B5D4B] hover:bg-[#084739] text-white text-sm font-semibold inline-flex items-center gap-2 transition-transform active:scale-[0.97] cursor-pointer"
              >
                <span>Start researching</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                id="btn-hero-explore-product"
                onClick={scrollToProduct}
                className="min-h-[48px] px-5 rounded-md border border-[#111210]/20 bg-white hover:bg-[#EDEAE1] text-[#111210] text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                Explore the product
              </button>
            </div>

            <div className="rf-hero-stagger pt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#57564F]">
              <button
                type="button"
                onClick={() => enterDemoMode()}
                className="font-semibold text-[#111210] underline underline-offset-4 hover:text-[#0B5D4B] cursor-pointer min-h-[36px]"
              >
                Open isolated live sandbox
              </button>
              <span aria-hidden="true">·</span>
              <span>Free tier starts at ₹0/month with zero credit card required</span>
            </div>
          </div>

          {/* Right: Layered Editorial Evidence-to-Action Paper Dossier (6 cols) */}
          <div className="rf-hero-stagger lg:col-span-6 relative">
            <div className="relative rf-paper-sheet rf-paper-ruled rounded-[3px] p-5 sm:p-6 space-y-4">
              {/* Top Specimen Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 border-b border-[#DDD9CE]">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[#0B5D4B]" aria-hidden="true" />
                  <span className="font-mono text-[11px] font-semibold text-[#111210]">
                    EVIDENCE DOSSIER · SAMPLE WORKSPACE
                  </span>
                </div>
                <span className="font-mono text-[10px] text-[#57564F]">
                  Captured Dec 8 · 2 opposing sources
                </span>
              </div>

              {/* Layer 1: Primary Extracted Quote */}
              <div className="p-4 rounded-[3px] bg-[#F6F4EF] border border-[#DDD9CE] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-mono text-[#57564F]">
                  <span className="truncate">competitor.example/pricing</span>
                  <span className="text-[#0B5D4B] font-semibold whitespace-nowrap">PRIMARY QUOTE</span>
                </div>
                <blockquote className="text-sm text-[#111210] font-medium leading-relaxed border-l-2 border-[#0B5D4B] pl-3">
                  “SAML SSO and workspace audit logs are exclusive to Enterprise ($79/seat, 10-seat minimum).”
                </blockquote>
              </div>

              {/* Layer 2: Explicit Conflict Callout */}
              <div className="p-3.5 rounded-[3px] bg-[#FDF6E9] border border-[#B45309]/40 flex items-start gap-3">
                <AlertTriangle className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <div className="font-semibold text-[#78350F]">
                    Contradiction preserved — not averaged away
                  </div>
                  <p className="text-[#92400E] leading-relaxed">
                    Help center documentation still lists SSO under $39 Growth plans. Flagged for team confirmation before publishing comparison brief.
                  </p>
                </div>
              </div>

              {/* Calibrated provenance connector */}
              <div className="flex items-center gap-3 px-2">
                <div className="h-5 w-px bg-[#DDD9CE] ml-2" aria-hidden="true" />
                <span className="font-mono text-[10px] uppercase tracking-wider text-[#57564F]">
                  Resolves into War Room Opportunity &rarr; Execution
                </span>
              </div>

              {/* Layer 3: Grounded Next Move */}
              <div className="p-4 rounded-[3px] bg-[#111210] text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[#34D399]">
                    Recommended Action Task
                  </div>
                  <div className="text-sm font-semibold">
                    Position predictable team security against $790/mo Enterprise floor
                  </div>
                </div>
                <button
                  type="button"
                  id="btn-hero-open-brief"
                  onClick={onSignIn}
                  className="px-3.5 py-2 rounded-[3px] bg-[#0B5D4B] hover:bg-[#084739] text-white text-xs font-semibold shrink-0 cursor-pointer transition-colors"
                >
                  Open Brief
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 02 · RESEARCH FRAGMENTATION PROBLEM (Asymmetric Editorial Spread) */}
      <section
        id="problem-spread"
        className="border-t border-[#DDD9CE] bg-white py-20 sm:py-24 px-4 sm:px-6 lg:px-10 scroll-mt-16"
      >
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          <div className="lg:col-span-5 space-y-5">
            <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#57564F]">
              Why Standard AI Summarizers Fail Decisions
            </div>
            <h2 className="ed-display text-3xl sm:text-[42px] font-normal text-[#111210] leading-[1.08]">
              Fluency without provenance hides the{' '}
              <span className="italic">riskiest edge cases.</span>
            </h2>
            <p className="text-sm sm:text-base text-[#57564F] leading-relaxed">
              When two competitor pages disagree on pricing, limits, or packaging, ordinary research prompts quietly smooth over the mismatch with confident prose—and forget everything the moment you close the tab.
            </p>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
            {/* Contrast Column A */}
            <div className="p-6 rounded-lg bg-[#F6F4EF] border border-[#DDD9CE] space-y-4">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#57564F]">
                Typical AI Summary
              </div>
              <p className="ed-display italic text-lg text-[#57564F] leading-relaxed border-l-2 border-[#DDD9CE] pl-3.5">
                “Competitor X offers SSO on mid-tier plans around $49/month with standard enterprise analytics.”
              </p>
              <ul className="space-y-2 text-xs text-[#57564F] pt-2 border-t border-[#DDD9CE]">
                <li>• Silently averages conflicting pricing tiers</li>
                <li>• Zero link to exact supporting sentence</li>
                <li>• Disappears after the conversation ends</li>
              </ul>
            </div>

            {/* Contrast Column B */}
            <div className="p-6 rounded-lg bg-[#111210] text-[#F6F4EF] space-y-4">
              <div className="font-mono text-[11px] uppercase tracking-wider text-[#34D399]">
                ResearchFlow Evidence Model
              </div>
              <p className="text-sm text-white leading-relaxed border-l-2 border-[#0B5D4B] pl-3.5">
                Retains both verbatim claims ($79 Enterprise floor vs. $39 legacy FAQ), marks status as conflicting until verified, and updates your living market record.
              </p>
              <ul className="space-y-2 text-xs text-[#D6D3CD] pt-2 border-t border-white/12">
                <li>• Primary quotes linked to retrieved pages</li>
                <li>• Uncertainty visible before teams ship copy</li>
                <li>• Historical pricing &amp; product diffs preserved</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* 03 · SIGNATURE 5-SCENE GSAP SCROLL EXPERIENCE (Mounted cleanly on scroll approach to keep LCP fast) */}
      <div ref={stageSentinelRef}>
        {mountStages ? (
          <Suspense fallback={<div id="signature-transform" className="min-h-[640px] bg-[#111210]" />}>
            <NoiseToIntelligenceStage
              onStartResearching={onGetStarted}
              onExploreDemo={() => enterDemoMode()}
            />
          </Suspense>
        ) : (
          <div id="signature-transform" className="min-h-[640px] bg-[#111210]" aria-hidden="true" />
        )}
      </div>

      {/* 04 · THE PRODUCT IN ACTION (Interactive Workspace Specimens) */}
      {mountStages ? (
        <Suspense fallback={<div id="product-in-action" className="min-h-[540px] bg-[#F6F4EF]" />}>
          <ProductShowcaseSection
            onStartResearching={onGetStarted}
            onExploreDemo={() => enterDemoMode()}
          />
        </Suspense>
      ) : (
        <div id="product-in-action" className="min-h-[540px] bg-[#F6F4EF]" aria-hidden="true" />
      )}

      {/* 05 · OUTCOMES & WHO IT IS FOR (Editorial Role Matrix — Zero Icon Tiles) */}
      <section className="border-y border-[#DDD9CE] bg-white py-20 sm:py-24 px-4 sm:px-6 lg:px-10">
        <div className="max-w-7xl mx-auto space-y-12">
          <div className="max-w-2xl space-y-3">
            <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#57564F]">
              Built for Decision Owners
            </div>
            <h2 className="ed-display text-3xl sm:text-5xl font-normal text-[#111210] leading-[1.08]">
              From solitary research notes to shared organizational memory.
            </h2>
          </div>

          <div className="divide-y divide-[#DDD9CE] border-y border-[#DDD9CE]">
            {ROLE_WORKFLOWS.map((item) => (
              <div
                key={item.role}
                className="py-6 sm:py-7 grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-8 items-start"
              >
                <div className="md:col-span-3">
                  <h3 className="text-base sm:text-lg font-bold text-[#111210]">{item.role}</h3>
                  <p className="text-xs text-[#0B5D4B] font-medium mt-1">{item.question}</p>
                </div>
                <div className="md:col-span-6 text-sm text-[#57564F] leading-relaxed">
                  {item.workflow}
                </div>
                <div className="md:col-span-3 md:text-right">
                  <span className="inline-block text-xs font-semibold text-[#111210] bg-[#F6F4EF] border border-[#DDD9CE] px-3 py-1.5 rounded">
                    {item.output}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 06 · TRANSPARENT PRICING (Single Source of Truth: shared/publicPlans.ts) */}
      <section
        id="pricing"
        className="py-20 sm:py-28 px-4 sm:px-6 lg:px-10 max-w-7xl mx-auto w-full scroll-mt-16"
      >
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-10">
          <div className="space-y-2.5 max-w-xl">
            <div className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#57564F]">
              Authoritative Workspace Plans
            </div>
            <h2 className="ed-display text-3xl sm:text-5xl font-normal text-[#111210] leading-[1.08]">
              Choose Managed AI or bring your own API keys.
            </h2>
          </div>

          {/* Interactive Managed vs BYOK + Monthly vs Annual Controls */}
          <div className="flex flex-wrap items-center gap-3">
            <div
              className="inline-flex p-1 rounded-md bg-[#EDEAE1] border border-[#DDD9CE]"
              role="group"
              aria-label="Select AI key mode"
            >
              {(['MANAGED', 'BYOK'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setAiMode(mode)}
                  className={`px-3.5 py-2 rounded text-xs font-semibold transition-colors cursor-pointer min-h-[38px] ${
                    aiMode === mode
                      ? 'bg-[#111210] text-white'
                      : 'text-[#57564F] hover:text-[#111210]'
                  }`}
                >
                  {mode === 'MANAGED' ? 'Managed AI' : 'BYOK (Direct Keys)'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setAnnualBilling((v) => !v)}
              className="px-3.5 py-2 rounded-md bg-white border border-[#DDD9CE] text-xs font-semibold text-[#111210] hover:bg-[#EDEAE1] cursor-pointer min-h-[42px]"
            >
              {annualBilling ? 'Billing: Annual (Save 2 months)' : 'Billing: Monthly'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {visiblePlans.map((plan) => {
            const displayPrice = annualBilling
              ? Math.round(plan.yearlyPriceINR / 12)
              : plan.monthlyPriceINR;
            return (
              <div
                key={plan.id}
                className={`rounded-lg p-6 flex flex-col justify-between bg-white border ${
                  plan.highlighted
                    ? 'border-[#0B5D4B] ring-1 ring-[#0B5D4B]/20'
                    : 'border-[#DDD9CE]'
                }`}
              >
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    {plan.badge && (
                      <span
                        className={`inline-block font-mono text-[10px] px-2 py-0.5 rounded uppercase font-semibold whitespace-nowrap ${
                          plan.highlighted
                            ? 'bg-[#0B5D4B]/10 text-[#0B5D4B]'
                            : 'bg-[#F6F4EF] text-[#57564F]'
                        }`}
                      >
                        {plan.badge}
                      </span>
                    )}
                    <h3 className="text-base font-bold text-[#111210]">{plan.name}</h3>
                  </div>

                  <div className="space-y-0.5">
                    <div className="flex items-baseline gap-1">
                      <span className="text-3xl font-extrabold text-[#111210] tabular-nums">
                        {formatINR(displayPrice)}
                      </span>
                      <span className="text-xs text-[#57564F]">/month</span>
                    </div>
                    {annualBilling && plan.yearlyPriceINR > 0 && (
                      <div className="font-mono text-[11px] text-[#0B5D4B]">
                        Billed {formatINR(plan.yearlyPriceINR)} yearly
                      </div>
                    )}
                  </div>

                  <p className="text-xs text-[#57564F] leading-relaxed">{plan.description}</p>

                  <div className="pt-2 border-t border-[#DDD9CE] font-mono text-[11px] text-[#111210] space-y-1">
                    <div>Runs: {plan.quotas.monthlyResearchRuns}/mo</div>
                    <div>Pages: {plan.quotas.monthlyCompetitorCrawls}/mo</div>
                  </div>

                  <ul className="space-y-2 text-xs text-[#111210]">
                    {plan.features.slice(0, 5).map((feat) => (
                      <li key={feat} className="flex items-start gap-2">
                        <Check className="w-3.5 h-3.5 text-[#0B5D4B] shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={onGetStarted}
                  className={`mt-6 w-full min-h-[44px] rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                    plan.highlighted
                      ? 'bg-[#0B5D4B] hover:bg-[#084739] text-white'
                      : 'bg-[#F6F4EF] hover:bg-[#EDEAE1] text-[#111210] border border-[#DDD9CE]'
                  }`}
                >
                  Start researching
                </button>
              </div>
            );
          })}
        </div>

        {/* Concise FAQ Strip */}
        <div className="mt-16 pt-14 border-t border-[#DDD9CE] grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-4 space-y-2">
            <h3 className="ed-display text-2xl sm:text-3xl font-normal text-[#111210]">
              Common questions
            </h3>
            <p className="text-xs sm:text-sm text-[#57564F]">
              Clear answers on evidence reliability, workspace isolation, and pricing modes.
            </p>
          </div>
          <div className="lg:col-span-8 divide-y divide-[#DDD9CE] border-y border-[#DDD9CE] bg-white rounded-lg px-5">
            {FAQS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full py-4 flex items-center justify-between gap-4 text-left text-sm font-semibold text-[#111210] cursor-pointer min-h-[48px]"
                  >
                    <span>{item.q}</span>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-[#57564F] shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#57564F] shrink-0" />
                    )}
                  </button>
                  {isOpen && (
                    <div className="pb-4 text-sm text-[#57564F] leading-relaxed">{item.a}</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 07 · CLOSING CONVERSION BAND & EDITORIAL FOOTER */}
      <section className="bg-[#111210] text-[#F6F4EF] pt-16 pb-12 px-4 sm:px-6 lg:px-10 mt-auto">
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-end justify-between gap-8 pb-14 border-b border-white/12">
          <div className="space-y-3 max-w-2xl">
            <h2 className="ed-display text-3xl sm:text-5xl font-normal text-white leading-[1.08]">
              Every competitor move leaves a trace.{' '}
              <span className="italic text-[#E8DFC8]">Turn it into your next step.</span>
            </h2>
            <p className="text-sm sm:text-base text-[#B8B5AC]">
              Open your private workspace in seconds or examine the live interactive sandbox first.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onGetStarted}
              className="min-h-[48px] px-6 rounded-md bg-[#0B5D4B] hover:bg-[#084739] text-white text-sm font-semibold inline-flex items-center gap-2 transition-transform active:scale-[0.97] cursor-pointer"
            >
              <span>Start researching</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => enterDemoMode()}
              className="min-h-[48px] px-5 rounded-md border border-white/20 text-sm font-semibold text-white hover:bg-white/8 transition-colors cursor-pointer"
            >
              Explore Demo Sandbox
            </button>
          </div>
        </div>

        <footer className="max-w-7xl mx-auto pt-12 grid grid-cols-2 sm:grid-cols-4 gap-8 text-xs text-[#A8A69E]">
          <div className="col-span-2 sm:col-span-1 space-y-3">
            <BrandLogo size="sm" variant="editorial-dark" />
            <p className="leading-relaxed">
              Evidence-linked market intelligence &amp; decision execution workspace.
            </p>
          </div>
          <div className="space-y-2.5">
            <div className="font-semibold text-white">Product</div>
            <ul className="space-y-2">
              <li><button type="button" onClick={() => onNavigate?.('features')} className="hover:text-white cursor-pointer">Capabilities</button></li>
              <li><button type="button" onClick={() => onNavigate?.('pricing')} className="hover:text-white cursor-pointer">Pricing</button></li>
              <li><button type="button" onClick={() => onNavigate?.('security')} className="hover:text-white cursor-pointer">Security</button></li>
            </ul>
          </div>
          <div className="space-y-2.5">
            <div className="font-semibold text-white">Resources</div>
            <ul className="space-y-2">
              <li><button type="button" onClick={() => onNavigate?.('docs')} className="hover:text-white cursor-pointer">Documentation</button></li>
              <li><button type="button" onClick={() => onNavigate?.('help')} className="hover:text-white cursor-pointer">Help Center</button></li>
              <li><button type="button" onClick={() => onNavigate?.('about')} className="hover:text-white cursor-pointer">About</button></li>
              <li><button type="button" onClick={() => onNavigate?.('contact')} className="hover:text-white cursor-pointer">Contact</button></li>
            </ul>
          </div>
          <div className="space-y-2.5">
            <div className="font-semibold text-white">Account &amp; Legal</div>
            <ul className="space-y-2">
              <li><button type="button" onClick={onSignIn} className="hover:text-white cursor-pointer">Sign in</button></li>
              <li><button type="button" onClick={onGetStarted} className="hover:text-white cursor-pointer">Create workspace</button></li>
              <li><button type="button" onClick={() => onNavigate?.('privacy')} className="hover:text-white cursor-pointer">Privacy</button></li>
              <li><button type="button" onClick={() => onNavigate?.('terms')} className="hover:text-white cursor-pointer">Terms</button></li>
            </ul>
          </div>
        </footer>

        <div className="max-w-7xl mx-auto pt-8 mt-10 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-[#A8A69E]">
          <span>&copy; {new Date().getFullYear()} ResearchFlow AI · Fonts: Newsreader, Plus Jakarta Sans &amp; JetBrains Mono (SIL OFL)</span>
          <span className="inline-flex items-center gap-1.5 text-[#A8A69E]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#B68B2E]" />
            Isolated workspaces &amp; ephemeral demo sandboxes
          </span>
        </div>
      </section>
    </div>
  );
};
