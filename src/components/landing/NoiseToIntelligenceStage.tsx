import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileText,
  Scale,
  Sparkles,
} from 'lucide-react';

gsap.registerPlugin(ScrollTrigger, useGSAP);

interface NoiseToIntelligenceStageProps {
  onStartResearching: () => void;
  onExploreDemo: () => void;
}

const SCENES = [
  {
    index: '01',
    label: 'Scattered Clippings',
    title: 'Raw documents arrive scattered without order',
    summary: 'Pricing pages, legacy FAQs, changelogs, and forum notes land as disconnected fragments.',
    progressStop: 0.0,
  },
  {
    index: '02',
    label: 'Verbatim Highlighting',
    title: 'Key claims gather & highlight directly on source paper',
    summary: 'Marketing filler recedes while exact quotes stay stamped with origin URLs.',
    progressStop: 0.23,
  },
  {
    index: '03',
    label: 'Contradiction Overlay',
    title: 'Conflicting pricing claims surface side-by-side',
    summary: 'Opposing $79 vs. $39 SSO claims lay cleanly over your notes—never averaged away.',
    progressStop: 0.49,
  },
  {
    index: '04',
    label: 'Structured Dossier',
    title: 'Evidence consolidates into a ranked market wedge',
    summary: 'Verified quotes resolve into a concrete 15–40 engineer positioning opportunity.',
    progressStop: 0.72,
  },
  {
    index: '05',
    label: 'Clean Executive Brief',
    title: 'Finished brief rests ready for workspace execution',
    summary: 'Approved insight converts straight into a campaign brief and prioritized Kanban task.',
    progressStop: 1.0,
  },
];

export const NoiseToIntelligenceStage: React.FC<NoiseToIntelligenceStageProps> = ({
  onStartResearching,
  onExploreDemo,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const pinRef = useRef<HTMLDivElement>(null);
  const stRef = useRef<ScrollTrigger | null>(null);
  const [activeScene, setActiveScene] = useState(0);
  const [isInteractiveFallback, setIsInteractiveFallback] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      ScrollTrigger.refresh();
    }, 150);
    return () => clearTimeout(t);
  }, []);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      // Desktop scrubbed stack animation when viewport fits pinned stage without clipping
      mm.add('(min-width: 1024px) and (min-height: 620px) and (prefers-reduced-motion: no-preference)', () => {
        if (!pinRef.current) return;
        setIsInteractiveFallback(false);

        // Scene 01 initial state: 4 scattered, tilted small paper clippings; upper sheets parked cleanly off-stage
        gsap.set('.rf-slip-1', { x: -106, y: -92, rotate: -7.5, scale: 0.92, opacity: 1 });
        gsap.set('.rf-slip-2', { x: 108, y: -84, rotate: 7.2, scale: 0.90, opacity: 1 });
        gsap.set('.rf-slip-3', { x: -100, y: 90, rotate: 6.0, scale: 0.91, opacity: 1 });
        gsap.set('.rf-slip-4', { x: 102, y: 86, rotate: -6.8, scale: 0.89, opacity: 1 });

        gsap.set('.rf-paper-noise', { opacity: 0.95 });
        gsap.set('.rf-ink-mark', {
          backgroundColor: 'rgba(11, 93, 75, 0.0)',
          borderColor: 'rgba(11, 93, 75, 0.0)',
        });

        gsap.set('.rf-sheet-conflict', { y: 260, x: -10, rotate: 3.5, scale: 1.04, opacity: 0 });
        gsap.set('.rf-sheet-opportunity', { y: 260, x: 10, rotate: -3.0, scale: 1.04, opacity: 0 });
        gsap.set('.rf-sheet-final', { y: 260, x: 0, rotate: 2.0, scale: 1.03, opacity: 0 });
        gsap.set('.rf-rail-progress', { scaleX: 0.08, transformOrigin: 'left center' });

        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: pinRef.current,
            start: 'top 64px',
            end: '+=1900',
            pin: true,
            scrub: 0.65,
            anticipatePin: 1,
            onRefresh: (self) => {
              stRef.current = self;
            },
            onUpdate: (self) => {
              stRef.current = self;
              const p = self.progress;
              const idx = p < 0.18 ? 0 : p < 0.40 ? 1 : p < 0.60 ? 2 : p < 0.84 ? 3 : 4;
              setActiveScene(idx);
            },
          },
        });
        stRef.current = tl.scrollTrigger || null;

        // 01 -> 02: Scattered clippings gather into collated sheaf; noise dims; Veridian highlighter illuminates claims
        tl.to('.rf-slip-1', { x: -24, y: -32, rotate: -2.6, scale: 0.96, duration: 1, ease: 'power2.out' }, 0)
          .to('.rf-slip-2', { x: 24, y: -14, rotate: 2.1, scale: 0.96, duration: 1, ease: 'power2.out' }, 0.04)
          .to('.rf-slip-3', { x: -14, y: 12, rotate: -1.4, scale: 0.96, duration: 1, ease: 'power2.out' }, 0.08)
          .to('.rf-slip-4', { x: 16, y: 28, rotate: 1.6, scale: 0.96, duration: 1, ease: 'power2.out' }, 0.12)
          .to('.rf-paper-noise', { opacity: 0.42, duration: 0.7 }, 0.25)
          .to(
            '.rf-ink-mark',
            {
              backgroundColor: 'rgba(11, 93, 75, 0.18)',
              borderColor: 'rgba(11, 93, 75, 0.8)',
              duration: 0.7,
            },
            0.3
          )
          .to('.rf-rail-progress', { scaleX: 0.3, duration: 0.9 }, 0.1);

        // 02 -> 03: Conflict Memo rapidly becomes opaque and overlays across the collated slips
        tl.to(
          ['.rf-slip-1', '.rf-slip-2', '.rf-slip-3', '.rf-slip-4'],
          { scale: 0.91, y: '-=16', duration: 0.75, ease: 'power2.out' },
          1.15
        )
          .to('.rf-sheet-conflict', { opacity: 1, duration: 0.22, ease: 'none' }, 1.2)
          .to(
            '.rf-sheet-conflict',
            { y: -10, x: -10, rotate: -2.0, scale: 1, duration: 0.95, ease: 'power3.out' },
            1.2
          )
          .to('.rf-rail-progress', { scaleX: 0.56, duration: 0.8 }, 1.25);

        // 03 -> 04: Opportunity Dossier overlays cleanly over Conflict Memo
        tl.to(
          '.rf-sheet-conflict',
          { y: -22, x: -18, rotate: -3.2, scale: 0.96, duration: 0.85, ease: 'power2.out' },
          2.35
        )
          .to(
            ['.rf-slip-1', '.rf-slip-2', '.rf-slip-3', '.rf-slip-4'],
            { scale: 0.88, y: '-=8', opacity: 0.75, duration: 0.8 },
            2.35
          )
          .to('.rf-sheet-opportunity', { opacity: 1, duration: 0.22, ease: 'none' }, 2.4)
          .to(
            '.rf-sheet-opportunity',
            { y: -6, x: 10, rotate: 1.4, scale: 1, duration: 0.95, ease: 'power3.out' },
            2.4
          )
          .to('.rf-rail-progress', { scaleX: 0.8, duration: 0.8 }, 2.45);

        // 04 -> 05: Final crisp white Executive Brief lands squarely (0deg) on top at the right side with lower papers peeking
        tl.to(
          '.rf-sheet-opportunity',
          { y: -14, x: 14, rotate: 2.2, scale: 0.98, duration: 0.85, ease: 'power2.out' },
          3.55
        )
          .to(
            '.rf-sheet-conflict',
            { y: -24, x: -18, rotate: -3.0, scale: 0.96, duration: 0.85, ease: 'power2.out' },
            3.55
          )
          .to('.rf-sheet-final', { opacity: 1, duration: 0.22, ease: 'none' }, 3.6)
          .to(
            '.rf-sheet-final',
            { y: 12, x: 0, rotate: 0, scale: 1, duration: 1.0, ease: 'power3.out' },
            3.6
          )
          .to('.rf-rail-progress', { scaleX: 1, duration: 0.85 }, 3.65);
      });

      // Mobile / short laptop / reduced-motion fallback: clean interactive click-to-inspect deck
      mm.add('(max-width: 1023px), (max-height: 619px), (prefers-reduced-motion: reduce)', () => {
        setIsInteractiveFallback(true);
        stRef.current = null;
        gsap.set(
          [
            '.rf-slip-1',
            '.rf-slip-2',
            '.rf-slip-3',
            '.rf-slip-4',
            '.rf-sheet-conflict',
            '.rf-sheet-opportunity',
            '.rf-sheet-final',
          ],
          { clearProps: 'all' }
        );
      });

      return () => {
        stRef.current = null;
        mm.revert();
      };
    },
    { scope: containerRef }
  );

  const handleSelectScene = (idx: number) => {
    setActiveScene(idx);
    const st = stRef.current;
    if (!isInteractiveFallback && st && typeof window !== 'undefined') {
      const targetScroll = st.start + (st.end - st.start) * (SCENES[idx]?.progressStop ?? 0);
      window.scrollTo({ top: targetScroll, behavior: 'smooth' });
    }
  };

  // Helper styles for fallback mode so mobile / reduced-motion users can inspect all 5 stages cleanly
  const slipFallbackStyle = (i: number): React.CSSProperties | undefined => {
    if (!isInteractiveFallback) return undefined;
    const scattered = [
      { transform: 'translate(-44%, -46%) rotate(-6deg) scale(0.9)', opacity: 1 },
      { transform: 'translate(44%, -42%) rotate(6deg) scale(0.88)', opacity: 1 },
      { transform: 'translate(-42%, 44%) rotate(5deg) scale(0.89)', opacity: 1 },
      { transform: 'translate(44%, 44%) rotate(-6deg) scale(0.87)', opacity: 1 },
    ];
    const gathered = [
      { transform: 'translate(-6%, -10%) rotate(-2deg) scale(0.92)', opacity: activeScene <= 1 ? 1 : 0.7 },
      { transform: 'translate(6%, -4%) rotate(1.5deg) scale(0.92)', opacity: activeScene <= 1 ? 1 : 0.7 },
      { transform: 'translate(-4%, 6%) rotate(-1deg) scale(0.92)', opacity: activeScene <= 1 ? 1 : 0.7 },
      { transform: 'translate(5%, 10%) rotate(1.5deg) scale(0.92)', opacity: activeScene <= 1 ? 1 : 0.7 },
    ];
    return activeScene === 0 ? scattered[i] : gathered[i];
  };

  return (
    <section
      id="signature-transform"
      ref={containerRef}
      className="bg-[#111210] text-[#F6F4EF] border-y border-white/10 scroll-mt-16"
    >
      <div ref={pinRef} className="w-full bg-[#111210] text-[#F6F4EF]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-6 lg:py-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-center">
            {/* LEFT: Sticky Editorial Narrative & Synchronized 5-Stage Dossier Index */}
            <div className="lg:col-span-5 space-y-4">
              <div className="space-y-2">
                <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#34D399]">
                  Signature Workflow · Paper-to-Decision Stack
                </div>
                <h2 className="ed-display text-2xl sm:text-3xl lg:text-[38px] font-normal leading-[1.06] text-white">
                  Watch scattered papers{' '}
                  <span className="italic text-[#A7F3D0]">resolve into decision.</span>
                </h2>
              </div>

              {/* Continuous scrub rail */}
              <div className="w-full h-[2px] bg-white/12 overflow-hidden">
                <div
                  className="rf-rail-progress h-full bg-[#199E80] transition-transform duration-300"
                  style={
                    isInteractiveFallback
                      ? {
                          transform: `scaleX(${Math.max(0.15, (activeScene + 1) / SCENES.length)})`,
                          transformOrigin: 'left center',
                        }
                      : undefined
                  }
                />
              </div>

              {/* 5-Stage Vertical Interactive Ledger */}
              <div
                className="divide-y divide-white/10 border-y border-white/10"
                role="tablist"
                aria-label="Intelligence paper transformation stages"
              >
                {SCENES.map((sc, idx) => {
                  const isActive = activeScene === idx;
                  return (
                    <button
                      key={sc.index}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => handleSelectScene(idx)}
                      className={`w-full text-left py-2.5 px-2 transition-colors cursor-pointer group ${
                        isActive ? 'bg-white/[0.04]' : 'hover:bg-white/[0.02]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`font-mono text-[11px] font-semibold shrink-0 ${
                              isActive ? 'text-[#34D399]' : 'text-[#78766E] group-hover:text-[#A8A69E]'
                            }`}
                          >
                            {sc.index}
                          </span>
                          <span
                            className={`text-xs sm:text-[13px] font-semibold truncate ${
                              isActive ? 'text-white' : 'text-[#A8A69E] group-hover:text-white'
                            }`}
                          >
                            {sc.label}
                          </span>
                        </div>
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 transition-opacity ${
                            isActive ? 'bg-[#34D399] opacity-100' : 'bg-white/20 opacity-40'
                          }`}
                        />
                      </div>
                      {isActive && (
                        <p className="text-[12px] text-[#B8B5AC] leading-relaxed pl-7 pt-1">
                          {sc.summary}
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Action Row */}
              <div className="pt-1 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onStartResearching}
                  className="min-h-[42px] px-5 rounded-[3px] bg-[#0B5D4B] hover:bg-[#084739] text-white text-xs font-semibold inline-flex items-center gap-2 transition-transform active:scale-[0.97] cursor-pointer"
                >
                  <span>Start researching</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onExploreDemo}
                  className="min-h-[42px] px-4 rounded-[3px] border border-white/20 hover:bg-white/8 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#34D399]" />
                  <span>Inspect live sandbox</span>
                </button>
              </div>
            </div>

            {/* RIGHT: Archival Proofing Desk — Scattered Slips -> Overlaid Paper Stack -> Clean Final Paper */}
            <div className="lg:col-span-7">
              <div className="relative w-full h-[510px] lg:h-[520px] rounded-[4px] border border-white/12 bg-[#161714] overflow-hidden flex items-center justify-center select-none">
                {/* Editorial printmaker registration corners */}
                <span className="pointer-events-none absolute top-3 left-3 font-mono text-[10px] text-white/30">
                  + FOLIO DESK
                </span>
                <span className="pointer-events-none absolute top-3 right-3 font-mono text-[10px] text-[#34D399]/80">
                  SCENE {SCENES[activeScene].index} / 05
                </span>
                <span className="pointer-events-none absolute bottom-3 left-3 font-mono text-[10px] text-white/25 hidden sm:inline">
                  {isInteractiveFallback ? 'TAP STAGES TO INSPECT STACK' : 'SCROLL TO COLLATE STACK'}
                </span>
                <span className="pointer-events-none absolute bottom-3 right-3 font-mono text-[10px] text-white/25">
                  +
                </span>

                {/* LAYER 1 & 2: Four Smaller Archival Source Paper Clippings (Initially Scattered Unordered) */}
                {/* Paper Slip 1: Official Pricing Page Clipping */}
                <article
                  className="rf-slip-1 rf-paper-slip rf-paper-ruled rf-paper-fold absolute z-[11] w-[158px] sm:w-[238px] p-2.5 sm:p-3.5 space-y-1.5 sm:space-y-2 transition-all duration-500 lg:transition-none"
                  style={slipFallbackStyle(0)}
                >
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#111210]/12 font-mono text-[9px] text-[#57564F]">
                    <span className="inline-flex items-center gap-1 font-semibold text-[#111210] truncate">
                      <FileText className="w-3 h-3 text-[#0B5D4B] shrink-0" />
                      DOC-01 · PRICING
                    </span>
                    <span className="hidden sm:inline">Dec 8</span>
                  </div>
                  <p className="text-[10px] sm:text-[11px] leading-snug text-[#111210]">
                    <span className="rf-paper-noise">Includes webhook endpoints. </span>
                    <mark
                      className={`rf-ink-mark px-1 py-0.5 rounded-[2px] border-l-2 font-medium text-[#111210] ${
                        isInteractiveFallback && activeScene >= 1
                          ? 'bg-[#0B5D4B]/18 border-[#0B5D4B]'
                          : 'bg-transparent border-transparent'
                      }`}
                    >
                      “SAML SSO &amp; audit logs require Enterprise at $79/seat (10-seat min).”
                    </mark>
                  </p>
                </article>

                {/* Paper Slip 2: Legacy Help Center FAQ Clipping */}
                <article
                  className="rf-slip-2 rf-paper-slip rf-paper-ruled rf-paper-fold absolute z-[12] w-[156px] sm:w-[232px] p-2.5 sm:p-3.5 space-y-1.5 sm:space-y-2 transition-all duration-500 lg:transition-none"
                  style={slipFallbackStyle(1)}
                >
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#111210]/12 font-mono text-[9px] text-[#57564F]">
                    <span className="font-semibold text-[#111210] truncate">DOC-02 · HELP FAQ</span>
                    <span className="hidden sm:inline">Cached</span>
                  </div>
                  <p className="text-[10px] sm:text-[11px] leading-snug text-[#111210]">
                    <span className="rf-paper-noise">Settings &gt; Identity Provider. </span>
                    <mark
                      className={`rf-ink-mark px-1 py-0.5 rounded-[2px] border-l-2 font-medium text-[#111210] ${
                        isInteractiveFallback && activeScene >= 1
                          ? 'bg-[#0B5D4B]/18 border-[#0B5D4B]'
                          : 'bg-transparent border-transparent'
                      }`}
                    >
                      “Single Sign-On is active under $39/seat Growth annual plans.”
                    </mark>
                  </p>
                </article>

                {/* Paper Slip 3: Buyer Discussion Note Clipping */}
                <article
                  className="rf-slip-3 rf-paper-slip rf-paper-ruled rf-paper-fold absolute z-[13] w-[154px] sm:w-[228px] p-2.5 sm:p-3.5 space-y-1.5 sm:space-y-2 transition-all duration-500 lg:transition-none"
                  style={slipFallbackStyle(2)}
                >
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#111210]/12 font-mono text-[9px] text-[#57564F]">
                    <span className="font-semibold text-[#111210] truncate">DOC-03 · FORUM</span>
                    <span className="hidden sm:inline">Thread #402</span>
                  </div>
                  <p className="text-[10px] sm:text-[11px] leading-snug text-[#111210]">
                    <mark
                      className={`rf-ink-mark px-1 py-0.5 rounded-[2px] border-l-2 font-medium text-[#111210] ${
                        isInteractiveFallback && activeScene >= 1
                          ? 'bg-[#0B5D4B]/18 border-[#0B5D4B]'
                          : 'bg-transparent border-transparent'
                      }`}
                    >
                      “Sales quoted a $790/mo minimum floor just to check our SSO box.”
                    </mark>
                  </p>
                </article>

                {/* Paper Slip 4: Changelog Diff Tear-Sheet */}
                <article
                  className="rf-slip-4 rf-paper-slip rf-paper-ruled rf-paper-fold absolute z-[14] w-[152px] sm:w-[224px] p-2.5 sm:p-3.5 space-y-1.5 sm:space-y-2 transition-all duration-500 lg:transition-none"
                  style={slipFallbackStyle(3)}
                >
                  <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#111210]/12 font-mono text-[9px] text-[#57564F]">
                    <span className="font-semibold text-[#111210] truncate">DOC-04 · CHANGELOG</span>
                    <span className="hidden sm:inline">Oct Diff</span>
                  </div>
                  <p className="text-[10px] sm:text-[11px] leading-snug text-[#111210]">
                    <span className="rf-paper-noise">UI polish &amp; speed fixes. </span>
                    <mark
                      className={`rf-ink-mark px-1 py-0.5 rounded-[2px] border-l-2 font-medium text-[#111210] ${
                        isInteractiveFallback && activeScene >= 1
                          ? 'bg-[#0B5D4B]/18 border-[#0B5D4B]'
                          : 'bg-transparent border-transparent'
                      }`}
                    >
                      “Removed self-serve SAML toggle from mid-market tier documentation.”
                    </mark>
                  </p>
                </article>

                {/* LAYER 3 OVERLAY PAPER SHEET: Vellum Contradiction Audit Memo */}
                <article
                  className={`rf-sheet-conflict rf-paper-vellum rf-paper-ruled rf-paper-fold absolute z-[20] w-[88%] max-w-[395px] p-4 sm:p-5 space-y-3 transition-all duration-500 lg:transition-none ${
                    isInteractiveFallback
                      ? activeScene >= 2
                        ? 'opacity-100 translate-y-[-10px] -translate-x-2 -rotate-2 scale-95'
                        : 'opacity-0 translate-y-16 pointer-events-none'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#78350F]/20">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold text-[#78350F] uppercase tracking-wider">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      Memo 03 · Contradiction Audit
                    </span>
                    <span className="rf-paper-stamp text-[9px] font-bold text-[#B45309]">
                      Conflict Preserved
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                    <div className="p-2.5 bg-white/75 border border-[#78350F]/20 rounded-[2px] space-y-1">
                      <div className="font-mono text-[9px] text-[#57564F]">DOC-01 · PRICING</div>
                      <div className="font-bold text-[#111210]">$79/seat Enterprise</div>
                      <div className="text-[#57564F]">10-seat minimum ($790 floor)</div>
                    </div>
                    <div className="p-2.5 bg-white/75 border border-[#78350F]/20 rounded-[2px] space-y-1">
                      <div className="font-mono text-[9px] text-[#57564F]">DOC-02 · HELP FAQ</div>
                      <div className="font-bold text-[#111210]">$39/seat Growth</div>
                      <div className="text-[#57564F]">Still lists SSO enabled</div>
                    </div>
                  </div>

                  <p className="text-[11px] text-[#57564F] leading-relaxed pt-1 border-t border-[#78350F]/15">
                    Opposing statements are held side-by-side in your dossier instead of collapsing into an invented average.
                  </p>
                </article>

                {/* LAYER 4 OVERLAY PAPER SHEET: Structured Opportunity Dossier */}
                <article
                  className={`rf-sheet-opportunity rf-paper-slip rf-paper-ruled rf-paper-fold absolute z-[30] w-[89%] max-w-[410px] p-4 sm:p-5 space-y-3 transition-all duration-500 lg:transition-none ${
                    isInteractiveFallback
                      ? activeScene >= 3
                        ? 'opacity-100 translate-y-[-4px] translate-x-2 rotate-1 scale-[0.98]'
                        : 'opacity-0 translate-y-16 pointer-events-none'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#111210]/15">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold text-[#0B5D4B] uppercase tracking-wider">
                      <Scale className="w-3.5 h-3.5 shrink-0" />
                      Dossier 04 · Market Wedge
                    </span>
                    <span className="rf-paper-stamp text-[9px] font-bold text-[#0B5D4B]">
                      3 Sources Linked
                    </span>
                  </div>

                  <h3 className="ed-display text-lg sm:text-[21px] font-normal text-[#111210] leading-snug">
                    Mid-market teams face an unannounced 2× cost jump for basic access controls.
                  </h3>

                  <p className="text-xs text-[#57564F] leading-relaxed">
                    Engineering teams of 15–40 seats require predictable workspace governance without absorbing a $790/month Enterprise seat minimum.
                  </p>

                  <div className="pt-2 border-t border-[#111210]/12 flex items-center justify-between text-[10px] font-mono text-[#57564F]">
                    <span>PROVENANCE: DOC-01 + DOC-02 + DOC-03</span>
                    <span className="text-[#0B5D4B] font-semibold">HIGH LEVERAGE</span>
                  </div>
                </article>

                {/* LAYER 5 FINAL CLEAN WHITE PAPER CARD: Sits Squarely & Cleanly at Right Side */}
                <article
                  className={`rf-sheet-final rf-paper-sheet absolute z-[40] w-[90%] max-w-[420px] p-4 sm:p-6 space-y-3 sm:space-y-3.5 transition-all duration-500 lg:transition-none ${
                    isInteractiveFallback
                      ? activeScene >= 4
                        ? 'opacity-100 translate-y-0 rotate-0 scale-100'
                        : 'opacity-0 translate-y-16 pointer-events-none'
                      : ''
                  }`}
                >
                  {/* Clean Veridian top stationery accent hairline */}
                  <div className="h-[3px] w-12 bg-[#0B5D4B]" aria-hidden="true" />

                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#DDD9CE]">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold text-[#0B5D4B] uppercase tracking-wider">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      Decision Logged to War Room
                    </span>
                    <span className="font-mono text-[9px] px-2 py-0.5 bg-[#0B5D4B]/10 text-[#0B5D4B] border border-[#0B5D4B]/25 rounded-[2px] font-bold">
                      READY
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    <div className="font-mono text-[10px] uppercase tracking-wider text-[#57564F]">
                      Executive Campaign Brief
                    </div>
                    <h3 className="ed-display text-xl sm:text-[23px] font-normal text-[#111210] leading-tight">
                      Transparent Access Governance Without the Enterprise Floor
                    </h3>
                    <p className="text-xs text-[#57564F] leading-relaxed">
                      Clean comparison page &amp; outbound positioning anchored strictly to verified pricing &amp; documentation diffs.
                    </p>
                  </div>

                  <div className="p-3 bg-[#F6F4EF] border border-[#DDD9CE] rounded-[2px] space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-mono">
                      <span className="font-bold text-[#111210]">NEXT KANBAN ACTION</span>
                      <span className="text-[#B45309] font-bold">HIGH PRIORITY</span>
                    </div>
                    <p className="text-xs text-[#57564F]">
                      Confirm Growth SSO legacy note before publishing competitive switcher sheet.
                    </p>
                  </div>

                  <div className="pt-1 flex items-center justify-between gap-3">
                    <span className="font-mono text-[10px] text-[#57564F]">
                      3 primary quotes · 1 conflict
                    </span>
                    <button
                      type="button"
                      onClick={onStartResearching}
                      className="px-4 py-2 rounded-[3px] bg-[#111210] hover:bg-[#0B5D4B] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <span>Open in Workspace</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
