import React, { useState } from 'react';
import { ArrowRight, ChevronDown, Shield, Globe, FileText, CheckCircle2, Copy, Check, Zap } from 'lucide-react';
import { Typewriter } from './Typewriter';
import { HeadlineEntrance } from '../common/HeadlineEntrance';

interface CinematicHeroProps {
  onGetStarted: () => void;
  onExploreClick?: () => void;
}

export const CinematicHero: React.FC<CinematicHeroProps> = ({ onGetStarted, onExploreClick }) => {
  const [activeTab, setActiveTab] = useState<'radar' | 'evidence' | 'battlecard' | 'campaign'>('radar');
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const scrollToNext = () => {
    if (onExploreClick) {
      onExploreClick();
    } else {
      const problem = document.getElementById('problem');
      problem?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <section className="relative min-h-[92vh] flex flex-col justify-between pt-[clamp(6.5rem,13vh,8.5rem)] pb-12 px-5 sm:px-10 md:px-12 max-w-6xl mx-auto w-full">
      {/* Top spacer for navigation alignment */}
      <div />

      {/* Hero Narrative Core */}
      <div className="max-w-4xl space-y-6 sm:space-y-8">
        {/* Top Announcement Pill */}
        <div
          className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] hover:border-white/20 backdrop-blur-xl shadow-[0_0_24px_rgba(0,0,0,0.6)] transition-all cursor-pointer group"
          onClick={scrollToNext}
        >
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
          </span>
          <span className="text-xs font-sans text-zinc-300 font-medium">
            Autonomous Radar 2.0 Live <span className="mx-1.5 text-zinc-600">&bull;</span> <span className="text-white font-semibold group-hover:text-indigo-300 transition-colors inline-flex items-center gap-1">Zero-Hallucination Evidence Engine <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" /></span>
          </span>
        </div>

        {/* Master Headline with Top MNC Modern Typography & Dynamic Typewriter */}
        <HeadlineEntrance
          as="h1"
          className="text-[clamp(2.75rem,7vw,5.5rem)] font-sans font-extrabold tracking-[-0.04em] text-white leading-[1.04] drop-shadow-[0_8px_40px_rgba(0,0,0,0.9)]"
        >
          <span className="block text-white">Know your market.</span>
          <span className="block bg-gradient-to-r from-zinc-100 via-zinc-200 to-zinc-400 bg-clip-text text-transparent min-h-[1.12em] mt-1 sm:mt-2">
            <Typewriter
              words={[
                'Before competitors adapt.',
                'Before pricing shifts.',
                'Before features ship.',
                'With verified evidence.',
                'Before market moves.',
              ]}
              typingSpeed={45}
              deletingSpeed={22}
              pauseDuration={2400}
              className="inline-flex items-baseline"
              textClassName="bg-gradient-to-r from-white via-zinc-200 to-zinc-400 bg-clip-text text-transparent"
              cursorClassName="h-[0.85em] w-[2.5px] ml-1.5 bg-indigo-400 rounded-full animate-pulse shadow-[0_0_8px_rgba(99,102,241,0.8)]"
            />
          </span>
        </HeadlineEntrance>

        {/* High-Impact Value Proposition */}
        <div className="space-y-3 max-w-2xl">
          <p className="text-lg sm:text-xl font-sans text-zinc-300 leading-relaxed">
            Stop drowning in competitor tabs, stale spreadsheets, and AI hallucinations. ResearchFlow autonomously crawls, extracts verbatim evidence, detects positioning conflicts, and generates executable GTM campaigns in minutes.
          </p>
          <div className="flex flex-wrap items-center gap-2 pt-1 text-xs font-mono text-zinc-400">
            <span className="px-2.5 py-1 rounded-full border border-white/10 bg-white/[0.03] text-zinc-300">Autonomous Crawl</span>
            <span className="text-zinc-600">&bull;</span>
            <span className="px-2.5 py-1 rounded-full border border-white/10 bg-white/[0.03] text-zinc-300">Verbatim Grounding</span>
            <span className="text-zinc-600">&bull;</span>
            <span className="px-2.5 py-1 rounded-full border border-white/10 bg-white/[0.03] text-zinc-300">Conflict Radar</span>
            <span className="text-zinc-600">&bull;</span>
            <span className="px-2.5 py-1 rounded-full border border-white/10 bg-white/[0.03] text-zinc-300">Instant Execution</span>
          </div>
        </div>

        {/* Primary Action Controls */}
        <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5 sm:gap-4 max-w-sm sm:max-w-none">
          <button
            onClick={onGetStarted}
            className="group h-12 px-8 rounded-full bg-white hover:bg-zinc-100 text-zinc-950 font-bold text-sm inline-flex items-center justify-center gap-2 hover:shadow-[0_0_35px_rgba(255,255,255,0.4)] hover:scale-[1.02] active:scale-[0.98] transition-all min-h-[48px] shadow-[0_1px_3px_rgba(0,0,0,0.3),inset_0_1px_0_rgba(255,255,255,0.8)]"
          >
            <span>Start Free Trial</span>
            <ArrowRight className="w-4 h-4 text-zinc-950 group-hover:translate-x-0.5 transition-transform" />
          </button>

          <button
            onClick={scrollToNext}
            className="h-12 px-6 rounded-full bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 hover:border-white/20 text-zinc-200 hover:text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-all min-h-[48px] backdrop-blur-md shadow-sm"
          >
            <span>Explore live platform</span>
            <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
          </button>
        </div>

        {/* Micro Trust Pills */}
        <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-400 font-mono pt-1">
          <span className="flex items-center gap-1.5 text-zinc-300">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            No credit card required
          </span>
          <span className="text-zinc-600">&bull;</span>
          <span className="flex items-center gap-1.5 text-zinc-300">
            <Zap className="w-3.5 h-3.5 text-indigo-400" />
            14-day free trial
          </span>
          <span className="text-zinc-600">&bull;</span>
          <span className="flex items-center gap-1.5 text-zinc-300">
            <Shield className="w-3.5 h-3.5 text-cyan-400" />
            100% Verifiable evidence
          </span>
        </div>

        {/* Social Proof Trust Bar / Logo Cloud */}
        <div className="pt-4 space-y-3">
          <div className="text-[11px] font-mono uppercase tracking-widest text-zinc-500 font-semibold">
            Trusted by founders, growth leaders, and PMMs at forward-thinking companies
          </div>
          <div className="flex flex-wrap items-center gap-6 sm:gap-10 text-zinc-500 text-xs font-mono font-bold tracking-widest">
            <span className="hover:text-zinc-300 transition-colors">SYNTHETIX</span>
            <span className="hover:text-zinc-300 transition-colors">NEXUS LABS</span>
            <span className="hover:text-zinc-300 transition-colors">HYPERSCALE</span>
            <span className="hover:text-zinc-300 transition-colors">VELOCE AI</span>
            <span className="hover:text-zinc-300 transition-colors">OMNICLOUD</span>
            <span className="hover:text-zinc-300 transition-colors">ACROBATIX</span>
          </div>
        </div>
      </div>

      {/* Extraordinary Interactive Live Product Cockpit Sandbox */}
      <div className="relative pt-12 sm:pt-16 pb-4 w-full">
        <div className="relative rounded-2xl sm:rounded-3xl border border-white/10 bg-[#090D16]/85 backdrop-blur-2xl p-3 sm:p-5 shadow-[0_24px_80px_rgba(0,0,0,0.9),0_0_80px_rgba(255,255,255,0.02)] overflow-hidden">
          {/* Cockpit Window Chrome & Interactive Mode Switcher */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/10 mb-3 text-[11px] font-mono">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80 shadow-[0_0_6px_rgba(244,63,94,0.6)]" />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500/80 shadow-[0_0_6px_rgba(245,158,11,0.6)]" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/80 shadow-[0_0_6px_rgba(16,185,129,0.6)]" />
              <span className="ml-2 font-bold text-zinc-200 tracking-wider">RESEARCHFLOW COCKPIT &bull; INTERACTIVE DEMO</span>
            </div>

            {/* Interactive Live Tabs */}
            <div className="flex items-center gap-1.5 p-1 rounded-xl bg-white/[0.03] border border-white/10 text-xs">
              <button
                onClick={() => setActiveTab('radar')}
                className={`px-3 py-1 rounded-lg transition-all ${
                  activeTab === 'radar'
                    ? 'bg-white/10 text-white font-semibold border border-white/20 shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                1. Radar Stream
              </button>
              <button
                onClick={() => setActiveTab('evidence')}
                className={`px-3 py-1 rounded-lg transition-all ${
                  activeTab === 'evidence'
                    ? 'bg-white/10 text-white font-semibold border border-white/20 shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                2. Evidence Graph
              </button>
              <button
                onClick={() => setActiveTab('battlecard')}
                className={`px-3 py-1 rounded-lg transition-all ${
                  activeTab === 'battlecard'
                    ? 'bg-white/10 text-white font-semibold border border-white/20 shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                3. GTM Battlecard
              </button>
              <button
                onClick={() => setActiveTab('campaign')}
                className={`px-3 py-1 rounded-lg transition-all ${
                  activeTab === 'campaign'
                    ? 'bg-white/10 text-white font-semibold border border-white/20 shadow-sm'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                4. Generated Campaign
              </button>
            </div>
          </div>

          {/* Dynamic Cockpit Content Preview */}
          <div className="rounded-xl sm:rounded-2xl bg-black/40 border border-white/10 p-4 sm:p-6 min-h-[340px] flex flex-col justify-between font-mono text-xs">
            {/* TAB 1: RADAR STREAM */}
            {activeTab === 'radar' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-white/10 text-zinc-400">
                  <span className="flex items-center gap-2 text-emerald-400 font-semibold">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                    AUTONOMOUS RADAR &bull; 42 MONITORED TARGETS
                  </span>
                  <span className="text-zinc-400">CRAWL INTERVAL: 60 MIN</span>
                </div>

                <div className="space-y-2">
                  <div className="p-3 rounded-xl bg-white/[0.02] border border-white/10 hover:border-white/20 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-zinc-200">
                      <Globe className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="font-semibold">klue.com/pricing</span>
                      <span className="text-[10px] text-zinc-500 hidden sm:inline">&bull; 200 OK (114ms)</span>
                    </div>
                    <span className="text-[11px] text-rose-400 font-semibold bg-rose-500/10 px-2.5 py-0.5 rounded-md border border-rose-500/20">
                      🚨 Detected unannounced $5k onboarding fee
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-white/[0.02] border border-white/10 hover:border-white/20 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-zinc-200">
                      <Globe className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="font-semibold">crayon.co/product-tracking</span>
                      <span className="text-[10px] text-zinc-500 hidden sm:inline">&bull; 200 OK (89ms)</span>
                    </div>
                    <span className="text-[11px] text-indigo-300 font-semibold bg-indigo-500/10 px-2.5 py-0.5 rounded-md border border-indigo-500/20">
                      ⚡ Repositioned messaging from &quot;Battlecards&quot; to &quot;AI Radar&quot;
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-white/[0.02] border border-white/10 hover:border-white/20 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-zinc-200">
                      <Globe className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span className="font-semibold">alpha-sense.com/enterprise</span>
                      <span className="text-[10px] text-zinc-500 hidden sm:inline">&bull; 200 OK (145ms)</span>
                    </div>
                    <span className="text-[11px] text-emerald-400 font-semibold bg-emerald-500/10 px-2.5 py-0.5 rounded-md border border-emerald-500/20 inline-flex items-center gap-1.5">
                      <Check className="w-3 h-3 shrink-0" />
                      <span>142 Claims extracted &bull; 99.8% Grounding score</span>
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: EVIDENCE GRAPH */}
            {activeTab === 'evidence' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-white/10 text-zinc-400">
                  <span className="text-zinc-200 font-semibold flex items-center gap-2">
                    <Shield className="w-4 h-4 text-emerald-400" />
                    CRYPTOGRAPHIC CLAIM PROVENANCE &bull; ZERO HALLUCINATION
                  </span>
                  <span className="text-emerald-400">GROUNDING: 99.8%</span>
                </div>

                <div className="p-4 rounded-xl bg-white/[0.02] border border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px] text-zinc-300">
                    <span className="font-semibold text-white">CLAIM #EV-9204: ENTERPRISE COMMITMENT CLAUSE</span>
                    <span className="text-zinc-500">SHA-256: 7f8a...c91e</span>
                  </div>
                  <p className="text-zinc-300 italic bg-white/[0.03] p-3 rounded-lg border border-white/10 leading-relaxed font-sans text-xs">
                    &ldquo;All Enterprise tier agreements are subject to a minimum 12-month commitment. Cancelation prior to term expiration incurs 100% remaining balance penalty.&rdquo;
                  </p>
                  <div className="flex items-center justify-between text-[11px] text-zinc-400 pt-1">
                    <span>Source: https://competitor.com/terms#section-4</span>
                    <span className="text-emerald-400 font-semibold inline-flex items-center gap-1">
                      <Check className="w-3 h-3 shrink-0" />
                      <span>Verbatim Match Verified</span>
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: BATTLECARD */}
            {activeTab === 'battlecard' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-white/10 text-zinc-400">
                  <span className="text-zinc-200 font-semibold">EXECUTIVE BATTLECARD: LEGACY CI VS. RESEARCHFLOW</span>
                  <span className="text-emerald-400 font-semibold">WIN RATE: +42%</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 space-y-1">
                    <span className="text-[10px] text-rose-300 font-bold uppercase">Their Landmine</span>
                    <p className="text-zinc-300 text-xs font-sans">Locks customers into $25k-$45k annual contracts with mandatory onboarding fee.</p>
                  </div>
                  <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/25 space-y-1">
                    <span className="text-[10px] text-indigo-300 font-bold uppercase">Our Counter-Angle</span>
                    <p className="text-zinc-300 text-xs font-sans">Deliver autonomous real-time evidence grounding on self-serve transparent pricing.</p>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 space-y-1">
                    <span className="text-[10px] text-emerald-300 font-bold uppercase">Trap Question for Reps</span>
                    <p className="text-zinc-300 text-xs font-sans">&ldquo;How many hours a week does your team spend manually verifying battlecards?&rdquo;</p>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: GENERATED CAMPAIGN */}
            {activeTab === 'campaign' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-white/10 text-zinc-400">
                  <span className="text-zinc-200 font-semibold">AUTONOMOUS GTM CAMPAIGN &bull; LINKEDIN &amp; COLD OUTREACH</span>
                  <button
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 text-xs text-zinc-300 hover:text-white transition-colors"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copied' : 'Copy Brief'}</span>
                  </button>
                </div>

                <div className="p-4 rounded-xl bg-white/[0.02] border border-white/10 space-y-2 text-xs">
                  <p className="text-white font-semibold">Campaign Hook: &ldquo;The $45,000 Static Battlecard Tax&rdquo;</p>
                  <p className="text-zinc-300 font-sans leading-relaxed">
                    Target: Enterprise PMMs &amp; Heads of Growth currently paying five figures for legacy tools. Position ResearchFlow AI as the zero-hallucination evidence engine with automated Kanban task handoff.
                  </p>
                  <div className="p-2 rounded bg-white/[0.04] border border-white/10 text-[11px] text-zinc-300">
                    Auto-Generated Deliverables: [1x LinkedIn Executive Hook] [3-Touch Cold Email Sequence] [1x Switcher Battlecard]
                  </div>
                </div>
              </div>
            )}

            {/* Bottom Cockpit Action Bar */}
            <div className="pt-3 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-zinc-400">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>Zero Hallucinations Verified &bull; Multi-Tenant Isolated</span>
              </div>
              <button
                onClick={onGetStarted}
                className="text-white font-semibold hover:text-indigo-300 flex items-center gap-1 transition-colors self-start sm:self-auto cursor-pointer"
              >
                <span>Launch in your workspace &rarr;</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
