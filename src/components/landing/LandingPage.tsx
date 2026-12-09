import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  Lock,
  Layers,
  GitBranch,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { LandingNav } from './LandingNav';
import { IntelligenceFlowDemo } from './IntelligenceFlowDemo';
import { BrandLogo } from '../brand/BrandLogo';
import { Button } from '../ui/Button';
import { useWorkspace } from '../../context/WorkspaceContext';
import type { PublicPageRoute } from './PublicPages';

interface LandingPageProps {
  onGetStarted: () => void;
  onSignIn: () => void;
  onNavigate?: (route: PublicPageRoute) => void;
}

const COMPETITOR_EXAMPLES = [
  {
    id: 'comp-sso',
    competitor: 'Sample Competitor A — Identity & Compliance Tiering',
    sourceUrl: 'sample-competitor.example/pricing & help.sample-competitor.example/sso',
    claimA: 'Pricing page lists SAML SSO & RBAC exclusively in Enterprise at $79/seat/mo (10-seat minimum).',
    claimB: 'Legacy FAQ article still describes SAML SSO as available on Growth ($39/seat/mo).',
    resolutionLabel: 'Flagged as Conflicting Evidence — awaiting secondary capture or human confirmation',
    recommendedMove: 'Highlight inclusive RBAC & predictable workspace pricing in switcher comparison briefs.',
  },
  {
    id: 'comp-ai',
    competitor: 'Sample Competitor B — AI Quota & Token Overages',
    sourceUrl: 'vendor-b.example/plans & docs.vendor-b.example/limits',
    claimA: 'Homepage advertises "Unlimited AI Briefs" for Marketing Teams ($99/mo).',
    claimB: 'API documentation specifies hard throttle at 150,000 tokens/month before overage billing.',
    resolutionLabel: 'Flagged as Contradiction + Packaging Fine Print',
    recommendedMove: 'Emphasize transparent Bring Your Own Key (BYOK) routing and real-time token metering.',
  },
];

const FAQS = [
  {
    q: 'How is ResearchFlow AI different from asking ChatGPT or Claude for market research?',
    a: 'General chat tools generate plausible summaries without persistent provenance or workspace memory. ResearchFlow retrieves public pages cleanly, separates verbatim source quotes from AI interpretations, flags contradicting sources side-by-side, links approved decisions to campaigns and Kanban tasks, and stores outcomes for future runs.',
  },
  {
    q: 'Does ResearchFlow invent customer data, scores, or statistics?',
    a: 'No. If no sources are connected or a company profile is uninitialized, ResearchFlow displays 0% rather than placeholder defaults. SHA-256 checksums track page capture integrity only and are never labeled as factual truth without corroboration or user confirmation.',
  },
  {
    q: 'How is workspace data isolated between accounts and visitors?',
    a: 'Every user workspace requires cryptographic session authentication, explicit workspace authorization checks, PostgreSQL Row-Level Security (RLS) policies on Neon, and private cache scoping. Interactive Demo Mode spins up ephemeral per-visitor sandboxes.',
  },
  {
    q: 'Can we use our own AI provider keys (BYOK)?',
    a: 'Yes. Workspaces support encrypted server-side BYOK keys for OpenRouter, Google Gemini, dl.new, and BANSOS.GRATIS with automatic fallback and circuit breakers.',
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  onGetStarted,
  onSignIn,
  onNavigate,
}) => {
  const { enterDemoMode } = useWorkspace();
  const [selectedExampleIdx, setSelectedExampleIdx] = useState(0);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as any });
  }, []);

  const activeExample = COMPETITOR_EXAMPLES[selectedExampleIdx];

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-[#0F172A] flex flex-col">
      <LandingNav onSignIn={onSignIn} onGetStarted={onGetStarted} onNavigate={onNavigate} />

      {/* 1. OBSIDIAN HERO + SIGNATURE INTELLIGENCE FLOW WALKTHROUGH */}
      <section className="bg-[#0A0B0F] text-white border-b border-white/10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-16 sm:pt-16 sm:pb-20 space-y-12">
          <div className="max-w-3xl space-y-6">
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-[1.1]">
              Turn live market evidence into verified decisions and executed work.
            </h1>
            <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl">
              ResearchFlow AI captures primary competitor sources, flags conflicting claims instead of guessing, links strategic decisions to campaigns and Kanban tasks, and compounds workspace memory over time.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button
                variant="primary"
                size="lg"
                onClick={onGetStarted}
                rightIcon={<ArrowRight className="w-4 h-4" />}
              >
                Create Private Workspace
              </Button>
              <button
                type="button"
                onClick={() => enterDemoMode()}
                className="h-11 px-5 rounded-lg bg-[#12141C] hover:bg-[#1B1F2B] border border-white/15 text-sm font-semibold text-white transition-colors cursor-pointer active:scale-[0.97]"
              >
                Explore Demo Sandbox
              </button>
              <button
                type="button"
                onClick={onSignIn}
                className="h-11 px-4 text-sm font-medium text-slate-300 hover:text-white cursor-pointer"
              >
                Sign In
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Isolated tenant workspaces · Ephemeral per-session demo sandbox · Free Community tier included
            </p>
          </div>

          <div id="intelligence-flow" className="scroll-mt-20">
            <IntelligenceFlowDemo onTryInteractive={() => enterDemoMode()} />
          </div>
        </div>
      </section>

      {/* 2. INTERACTIVE COMPETITOR CONFLICT ARENA */}
      <section id="conflict-detection" className="py-16 sm:py-20 px-4 sm:px-6 max-w-6xl mx-auto w-full scroll-mt-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-4">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0F172A]">
              Surfaces contradictions instead of picking a guess
            </h2>
            <p className="text-sm sm:text-base text-[#475569] leading-relaxed">
              When two competitor pages disagree on pricing, security gates, or usage limits, ordinary AI summaries silently average or pick one. ResearchFlow preserves both observations verbatim, distinguishes capture checksums from factual truth, and waits for corroboration or team confirmation.
            </p>
            <div className="flex flex-col gap-2 pt-2">
              {COMPETITOR_EXAMPLES.map((ex, idx) => (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => setSelectedExampleIdx(idx)}
                  className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                    selectedExampleIdx === idx
                      ? 'bg-white border-[#1D4ED8] shadow-xs text-[#0F172A]'
                      : 'bg-white/60 border-[#E2E8F0] text-[#475569] hover:bg-white'
                  }`}
                >
                  <div className="text-sm font-semibold">{ex.competitor}</div>
                  <div className="text-xs font-mono text-[#64748B] mt-0.5 truncate">{ex.sourceUrl}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-5 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#E2E8F0]">
              <span className="text-xs font-mono text-[#475569]">{activeExample.sourceUrl}</span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                <AlertTriangle className="w-3.5 h-3.5" />
                {activeExample.resolutionLabel}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] space-y-1.5">
                <div className="text-xs font-semibold text-[#0F172A]">Observation A (Primary Page)</div>
                <p className="text-sm text-[#334155] leading-relaxed">{activeExample.claimA}</p>
              </div>
              <div className="p-4 rounded-lg bg-amber-50/50 border border-amber-200 space-y-1.5">
                <div className="text-xs font-semibold text-amber-900">Observation B (Conflicting Source)</div>
                <p className="text-sm text-amber-950 leading-relaxed">{activeExample.claimB}</p>
              </div>
            </div>

            <div className="p-4 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] flex items-start gap-3">
              <CheckCircle2 className="w-4 h-4 text-[#1D4ED8] shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-[#1E3A8A]">Actionable Strategic Output</div>
                <p className="text-sm text-[#1E40AF]">{activeExample.recommendedMove}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. CORE INFRASTRUCTURE ARCHITECTURE */}
      <section id="security-architecture" className="bg-white border-y border-[#E2E8F0] py-16 sm:py-20 px-4 sm:px-6 scroll-mt-16">
        <div className="max-w-6xl mx-auto space-y-10">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0F172A]">
              Built as connected market intelligence infrastructure
            </h2>
            <p className="text-sm sm:text-base text-[#475569] leading-relaxed">
              Every module shares canonical workspace entities so insights flow cleanly into campaigns, tasks, and historical memory without copy-pasting JSON or losing citations.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 rounded-xl border border-[#E2E8F0] bg-[#F7F8FA] space-y-2.5">
              <Layers className="w-5 h-5 text-[#1D4ED8]" />
              <h3 className="text-base font-bold text-[#0F172A]">11-Stage Bounded Research</h3>
              <p className="text-sm text-[#475569] leading-relaxed">
                Concurrent Cheerio HTML extraction, Zod schema validation, bounded per-stage timeouts, and checkpointed recovery prevent stalled jobs.
              </p>
            </div>
            <div className="p-6 rounded-xl border border-[#E2E8F0] bg-[#F7F8FA] space-y-2.5">
              <GitBranch className="w-5 h-5 text-[#1D4ED8]" />
              <h3 className="text-base font-bold text-[#0F172A]">Temporal & Decision Memory</h3>
              <p className="text-sm text-[#475569] leading-relaxed">
                Tracks competitor changes over time, stores user-confirmed facts cleanly, and connects executed Kanban tasks to recorded business outcomes.
              </p>
            </div>
            <div className="p-6 rounded-xl border border-[#E2E8F0] bg-[#F7F8FA] space-y-2.5">
              <Lock className="w-5 h-5 text-[#059669]" />
              <h3 className="text-base font-bold text-[#0F172A]">Tenant & SSRF Isolation</h3>
              <p className="text-sm text-[#475569] leading-relaxed">
                Enforces fail-closed auth, Neon PostgreSQL Row-Level Security policies, redirect-checked SSRF validation, and encrypted server-side BYOK keys.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 4. TRANSPARENT PRICING */}
      <section id="pricing" className="py-16 sm:py-20 px-4 sm:px-6 max-w-6xl mx-auto w-full scroll-mt-16">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
          <div className="space-y-2">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#0F172A]">Simple plans aligned to usage</h2>
            <p className="text-sm sm:text-base text-[#475569]">
              Start free inside an isolated workspace or connect your own AI keys on Pro tiers.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate?.('pricing')}
            className="text-sm font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
          >
            Compare full plan limits
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {[
            {
              name: 'Free Community',
              price: '$0',
              summary: 'For individual evaluation & early product validation.',
              bullets: ['2 research runs / month', '5 competitor crawls', 'Full evidence trace & conflict detection'],
            },
            {
              name: 'Growth Pro',
              price: '$49',
              featured: true,
              summary: 'For founders & GTM teams running active competitive cycles.',
              bullets: ['50 research runs / month', 'Market War Room & Temporal Memory', 'Encrypted BYOK key routing'],
            },
            {
              name: 'Business Scale',
              price: '$149',
              summary: 'For multi-product organizations needing high throughput.',
              bullets: ['500 research runs / month', 'Automated change radar alerts', 'Executive exports & audit logs'],
            },
          ].map((plan) => (
            <div
              key={plan.name}
              className={`bg-white rounded-xl p-6 flex flex-col justify-between border ${
                plan.featured ? 'border-[#1D4ED8] shadow-md' : 'border-[#E2E8F0]'
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-[#0F172A]">{plan.name}</h3>
                  {plan.featured && (
                    <span className="px-2 py-0.5 rounded bg-[#EFF6FF] text-[#1D4ED8] text-[11px] font-semibold">
                      Recommended
                    </span>
                  )}
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="text-3xl font-extrabold text-[#0F172A] tabular-nums">{plan.price}</span>
                  <span className="text-xs text-[#475569]">/month</span>
                </div>
                <p className="text-xs text-[#475569] leading-relaxed">{plan.summary}</p>
                <ul className="space-y-2 text-sm text-[#334155]">
                  {plan.bullets.map((b) => (
                    <li key={b} className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Button
                variant={plan.featured ? 'primary' : 'outline'}
                size="md"
                onClick={onGetStarted}
                className="w-full mt-6"
              >
                Get Started
              </Button>
            </div>
          ))}
        </div>
      </section>

      {/* 5. FAQ */}
      <section className="bg-white border-t border-[#E2E8F0] py-16 px-4 sm:px-6">
        <div className="max-w-3xl mx-auto space-y-6">
          <h2 className="text-2xl font-bold text-[#0F172A]">Frequently Asked Questions</h2>
          <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl bg-white overflow-hidden">
            {FAQS.map((item, idx) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                    aria-expanded={isOpen}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left text-sm font-semibold text-[#0F172A] hover:bg-[#F8FAFC] cursor-pointer"
                  >
                    <span>{item.q}</span>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-[#64748B] shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#64748B] shrink-0" />
                    )}
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-sm text-[#475569] leading-relaxed">{item.a}</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6. FINAL CTA + COMPLETE PUBLIC FOOTER */}
      <section className="bg-[#0A0B0F] text-white py-14 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-6 pb-12 border-b border-white/10">
          <div className="space-y-2 max-w-xl">
            <h2 className="text-2xl sm:text-3xl font-bold text-white">
              Replace disconnected research chats with a verified workspace.
            </h2>
            <p className="text-sm text-slate-300">
              Create your private workspace in seconds or inspect the interactive sample sandbox first.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" size="lg" onClick={onGetStarted}>
              Create Workspace
            </Button>
            <button
              type="button"
              onClick={() => enterDemoMode()}
              className="h-11 px-5 rounded-lg bg-[#12141C] hover:bg-[#1B1F2B] border border-white/15 text-sm font-semibold text-white cursor-pointer"
            >
              Try Demo Sandbox
            </button>
          </div>
        </div>

        <footer className="max-w-6xl mx-auto pt-10 grid grid-cols-2 sm:grid-cols-4 gap-8 text-xs text-slate-400">
          <div className="col-span-2 sm:col-span-1 space-y-3">
            <BrandLogo size="sm" variant="gold" />
            <p className="leading-relaxed text-slate-400">
              Evidence Intelligence Workspace for founders, product strategists, and GTM teams.
            </p>
          </div>
          <div className="space-y-2">
            <div className="font-semibold text-white">Product</div>
            <ul className="space-y-1.5">
              <li><button type="button" onClick={() => onNavigate?.('features')} className="hover:text-white cursor-pointer">Features</button></li>
              <li><button type="button" onClick={() => onNavigate?.('pricing')} className="hover:text-white cursor-pointer">Pricing</button></li>
              <li><button type="button" onClick={() => onNavigate?.('security')} className="hover:text-white cursor-pointer">Security Architecture</button></li>
            </ul>
          </div>
          <div className="space-y-2">
            <div className="font-semibold text-white">Resources</div>
            <ul className="space-y-1.5">
              <li><button type="button" onClick={() => onNavigate?.('docs')} className="hover:text-white cursor-pointer">Documentation</button></li>
              <li><button type="button" onClick={() => onNavigate?.('help')} className="hover:text-white cursor-pointer">Help Center</button></li>
              <li><button type="button" onClick={() => onNavigate?.('about')} className="hover:text-white cursor-pointer">About</button></li>
              <li><button type="button" onClick={() => onNavigate?.('contact')} className="hover:text-white cursor-pointer">Contact Support</button></li>
            </ul>
          </div>
          <div className="space-y-2">
            <div className="font-semibold text-white">Account & Legal</div>
            <ul className="space-y-1.5">
              <li><button type="button" onClick={onSignIn} className="hover:text-white cursor-pointer">Sign In</button></li>
              <li><button type="button" onClick={onGetStarted} className="hover:text-white cursor-pointer">Create Account</button></li>
              <li><button type="button" onClick={() => onNavigate?.('privacy')} className="hover:text-white cursor-pointer">Privacy Policy</button></li>
              <li><button type="button" onClick={() => onNavigate?.('terms')} className="hover:text-white cursor-pointer">Terms of Service</button></li>
            </ul>
          </div>
        </footer>
        <div className="max-w-6xl mx-auto pt-8 mt-8 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>&copy; {new Date().getFullYear()} ResearchFlow AI.</span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#C9A227]" />
            Workspace data isolated with session authentication and Neon RLS policies.
          </span>
        </div>
      </section>
    </div>
  );
};
