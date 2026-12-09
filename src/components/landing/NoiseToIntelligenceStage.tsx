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
    summary: 'Pricing pages, legacy FAQs, changelogs, and forum notes land un-ordered across your desk.',
  },
  {
    index: '02',
    label: 'Verbatim Highlighting',
    summary: 'Marketing boilerplate recedes while exact quotes gather and illuminate with origin URLs.',
  },
  {
    index: '03',
    label: 'Contradiction Overlay',
    summary: 'Opposing $79 vs. $39 SSO claims lay cleanly over your notes—never averaged away.',
  },
  {
    index: '04',
    label: 'Structured Dossier',
    summary: 'Verified evidence resolves into a concrete 15–40 engineer positioning opportunity.',
  },
  {
    index: '05',
    label: 'Clean Executive Brief',
    summary: 'One crisp decision sheet rests squarely on top, ready to execute in your workspace.',
  },
];

export const NoiseToIntelligenceStage: React.FC<NoiseToIntelligenceStageProps> = ({
  onStartResearching,
  onExploreDemo,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [activeScene, setActiveScene] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      ScrollTrigger.refresh();
    }, 180);
    return () => clearTimeout(t);
  }, []);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      // Always-on pure scroll-driven choreography on Desktop & Mobile (sticky CSS track; works at ANY viewport height)
      mm.add('(prefers-reduced-motion: no-preference)', () => {
        if (!trackRef.current) return;
        setReducedMotion(false);

        const isNarrow = typeof window !== 'undefined' && window.innerWidth < 640;
        const scatterX = isNarrow ? 74 : 112;
        const scatterY = isNarrow ? 68 : 92;

        // Scene 01 initial scattered small un-ordered paper clippings
        gsap.set('.rf-slip-1', { x: -scatterX, y: -scatterY, rotate: -7.5, scale: 0.92, opacity: 1 });
        gsap.set('.rf-slip-2', { x: scatterX, y: -(scatterY - 8), rotate: 7.2, scale: 0.90, opacity: 1 });
        gsap.set('.rf-slip-3', { x: -(scatterX - 6), y: scatterY - 4, rotate: 6.0, scale: 0.91, opacity: 1 });
        gsap.set('.rf-slip-4', { x: scatterX - 4, y: scatterY - 8, rotate: -6.8, scale: 0.89, opacity: 1 });

        gsap.set('.rf-paper-noise', { opacity: 0.95 });
        gsap.set('.rf-ink-mark', {
          backgroundColor: 'rgba(11, 93, 75, 0.0)',
          borderColor: 'rgba(11, 93, 75, 0.0)',
        });

        gsap.set('.rf-sheet-conflict', { y: 300, x: -10, rotate: 3.5, scale: 1.04, opacity: 0 });
        gsap.set('.rf-sheet-opportunity', { y: 300, x: 10, rotate: -3.0, scale: 1.04, opacity: 0 });
        gsap.set('.rf-sheet-final', { y: 300, x: 0, rotate: 2.0, scale: 1.03, opacity: 0 });
        gsap.set('.rf-rail-progress', { scaleX: 0.06, transformOrigin: 'left center' });

        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: trackRef.current,
            start: 'top 64px',
            end: 'bottom bottom',
            scrub: 0.55,
            invalidateOnRefresh: true,
            onUpdate: (self) => {
              const p = self.progress;
              const idx = p < 0.18 ? 0 : p < 0.40 ? 1 : p < 0.62 ? 2 : p < 0.84 ? 3 : 4;
              setActiveScene(idx);
            },
          },
        });

        // Stage 01 -> 02 (0.00 -> 1.10): Scattered clippings gather into collated sheaf & Veridian highlight illuminates claims
        tl.to('.rf-slip-1', { x: -20, y: -28, rotate: -2.6, scale: 0.96, duration: 1, ease: 'power2.out' }, 0)
          .to('.rf-slip-2', { x: 20, y: -12, rotate: 2.1, scale: 0.96, duration: 1, ease: 'power2.out' }, 0.04)
          .to('.rf-slip-3', { x: -12, y: 12, rotate: -1.4, scale: 0.96, duration: 1, ease: 'power2.out' }, 0.08)
          .to('.rf-slip-4', { x: 14, y: 24, rotate: 1.6, scale: 0.96, duration: 1, ease: 'power2.out' }, 0.12)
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
          .to('.rf-rail-progress', { scaleX: 0.28, duration: 0.9 }, 0.1);

        // Stage 02 -> 03 (1.18 -> 2.18): Contradiction Audit vellum paper slides over gathered slips
        tl.to(
          ['.rf-slip-1', '.rf-slip-2', '.rf-slip-3', '.rf-slip-4'],
          { scale: 0.91, y: '-=14', duration: 0.75, ease: 'power2.out' },
          1.18
        )
          .to('.rf-sheet-conflict', { opacity: 1, duration: 0.2, ease: 'none' }, 1.2)
          .to(
            '.rf-sheet-conflict',
            { y: -8, x: -10, rotate: -2.0, scale: 1, duration: 0.95, ease: 'power3.out' },
            1.2
          )
          .to('.rf-rail-progress', { scaleX: 0.54, duration: 0.8 }, 1.25);

        // Stage 03 -> 04 (2.35 -> 3.35): Opportunity Dossier paper slides cleanly atop Conflict Memo
        tl.to(
          '.rf-sheet-conflict',
          { y: -20, x: -16, rotate: -3.0, scale: 0.96, duration: 0.85, ease: 'power2.out' },
          2.35
        )
          .to(
            ['.rf-slip-1', '.rf-slip-2', '.rf-slip-3', '.rf-slip-4'],
            { scale: 0.88, y: '-=8', opacity: 0.75, duration: 0.8 },
            2.35
          )
          .to('.rf-sheet-opportunity', { opacity: 1, duration: 0.2, ease: 'none' }, 2.4)
          .to(
            '.rf-sheet-opportunity',
            { y: -4, x: 10, rotate: 1.4, scale: 1, duration: 0.95, ease: 'power3.out' },
            2.4
          )
          .to('.rf-rail-progress', { scaleX: 0.78, duration: 0.8 }, 2.45);

        // Stage 04 -> 05 (3.55 -> 4.55): Clean white Executive Brief settles squarely at right side with peeking deck edges
        tl.to(
          '.rf-sheet-opportunity',
          { y: -12, x: 12, rotate: 2.2, scale: 0.98, duration: 0.85, ease: 'power2.out' },
          3.55
        )
          .to(
            '.rf-sheet-conflict',
            { y: -22, x: -16, rotate: -3.0, scale: 0.96, duration: 0.85, ease: 'power2.out' },
            3.55
          )
          .to('.rf-sheet-final', { opacity: 1, duration: 0.2, ease: 'none' }, 3.6)
          .to(
            '.rf-sheet-final',
            { y: 6, x: 0, rotate: 0, scale: 1, duration: 1.0, ease: 'power3.out' },
            3.6
          )
          .to('.rf-rail-progress', { scaleX: 1, duration: 0.85 }, 3.65);
      });

      // Strictly respect explicit OS reduced-motion setting: render finished clean brief resting atop deck without scroll trap
      mm.add('(prefers-reduced-motion: reduce)', () => {
        setReducedMotion(true);
        setActiveScene(4);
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
          { clearProps: 'all', opacity: 1 }
        );
      });

      return () => mm.revert();
    },
    { scope: containerRef }
  );

  return (
    <section
      id="signature-transform"
      ref={containerRef}
      className="bg-[#111210] text-[#F6F4EF] border-y border-white/10 scroll-mt-16"
    >
      {/* Long Sticky Scroll Track so pure scrolling drives every transition seamlessly across ALL screen heights */}
      <div
        ref={trackRef}
        className={`relative ${reducedMotion ? 'py-12' : 'h-[290vh] sm:h-[310vh]'}`}
      >
        <div
          className={
            reducedMotion
              ? 'w-full'
              : 'sticky top-16 h-[calc(100vh-4rem)] min-h-[470px] flex items-center overflow-hidden'
          }
        >
          <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-10 py-3 sm:py-5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-10 items-center">
              {/* LEFT: Scroll-Synchronized Editorial Narrative (No clickable tabs needed — scroll drives everything) */}
              <div className="lg:col-span-5 space-y-3 sm:space-y-4">
                <div className="space-y-1.5 sm:space-y-2">
                  <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#34D399]">
                    Signature Workflow · Scroll Story
                  </div>
                  <h2 className="ed-display text-2xl sm:text-3xl lg:text-[36px] font-normal leading-[1.06] text-white">
                    Watch scattered papers{' '}
                    <span className="italic text-[#A7F3D0]">resolve into decision.</span>
                  </h2>
                </div>

                {/* Hairline progress rail tied directly to scroll progress */}
                <div className="w-full h-[2px] bg-white/12 overflow-hidden">
                  <div
                    className="rf-rail-progress h-full bg-[#199E80]"
                    style={reducedMotion ? { transform: 'scaleX(1)' } : undefined}
                  />
                </div>

                {/* Desktop Synchronized 5-Stage Progress Readout */}
                <ol
                  className="hidden lg:block divide-y divide-white/10 border-y border-white/10"
                  aria-label="Paper resolution stages while scrolling"
                >
                  {SCENES.map((sc, idx) => {
                    const isActive = activeScene === idx;
                    const isPassed = idx < activeScene;
                    return (
                      <li
                        key={sc.index}
                        aria-current={isActive ? 'step' : undefined}
                        className={`py-2 px-2 transition-colors duration-200 ${
                          isActive ? 'bg-white/[0.04]' : ''
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className={`font-mono text-[11px] font-semibold shrink-0 ${
                                isActive
                                  ? 'text-[#34D399]'
                                  : isPassed
                                  ? 'text-[#199E80]/80'
                                  : 'text-[#78766E]'
                              }`}
                            >
                              {sc.index}
                            </span>
                            <span
                              className={`text-[13px] font-semibold truncate ${
                                isActive ? 'text-white' : isPassed ? 'text-[#C5C2BA]' : 'text-[#848279]'
                              }`}
                            >
                              {sc.label}
                            </span>
                          </div>
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 transition-opacity ${
                              isActive
                                ? 'bg-[#34D399] opacity-100'
                                : isPassed
                                ? 'bg-[#199E80]/60 opacity-80'
                                : 'bg-white/20 opacity-30'
                            }`}
                          />
                        </div>
                        {isActive && (
                          <p className="text-[12px] text-[#B8B5AC] leading-snug pl-7 pt-1">
                            {sc.summary}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ol>

                {/* Mobile Compact Live Scroll Readout */}
                <div className="lg:hidden py-2 px-3 rounded-[3px] bg-white/[0.04] border border-white/10 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-semibold text-[#34D399]">
                      {SCENES[activeScene].index} · {SCENES[activeScene].label}
                    </span>
                    <span className="font-mono text-[10px] text-[#A8A69E]">
                      {SCENES[activeScene].index} / 05
                    </span>
                  </div>
                  <p className="text-[11px] text-[#B8B5AC] leading-snug">
                    {SCENES[activeScene].summary}
                  </p>
                </div>

                {/* Action Row */}
                <div className="pt-0.5 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={onStartResearching}
                    className="min-h-[40px] px-5 rounded-[3px] bg-[#0B5D4B] hover:bg-[#084739] text-white text-xs font-semibold inline-flex items-center gap-2 transition-transform active:scale-[0.97] cursor-pointer"
                  >
                    <span>Start researching</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={onExploreDemo}
                    className="min-h-[40px] px-4 rounded-[3px] border border-white/20 hover:bg-white/8 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#34D399]" />
                    <span>Inspect live sandbox</span>
                  </button>
                </div>
              </div>

              {/* RIGHT: Archival Proofing Desk — Scroll scrubs papers cleanly from scattered -> stacked -> clean */}
              <div className="lg:col-span-7">
                <div className="relative w-full h-[clamp(350px,62vh,515px)] rounded-[4px] border border-white/12 bg-[#161714] overflow-hidden flex items-center justify-center select-none">
                  <span className="pointer-events-none absolute top-3 left-3 font-mono text-[10px] text-white/30">
                    + FOLIO DESK
                  </span>
                  <span className="pointer-events-none absolute top-3 right-3 font-mono text-[10px] text-[#34D399]/80">
                    SCENE {SCENES[activeScene].index} / 05
                  </span>
                  {activeScene < 3 && (
                    <span className="pointer-events-none absolute bottom-3 left-3 font-mono text-[10px] text-white/30 hidden sm:inline">
                      SCROLL TO COLLATE PAPER STACK ↓
                    </span>
                  )}
                  <span className="pointer-events-none absolute bottom-3 right-3 font-mono text-[10px] text-white/25">
                    +
                  </span>

                  {/* LAYER 1 & 2: Four Smaller Archival Source Paper Clippings */}
                  <article className="rf-slip-1 rf-paper-slip rf-paper-ruled rf-paper-fold absolute z-[11] w-[158px] sm:w-[232px] p-2.5 sm:p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#111210]/12 font-mono text-[9px] text-[#57564F]">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#111210] truncate">
                        <FileText className="w-3 h-3 text-[#0B5D4B] shrink-0" />
                        DOC-01 · PRICING
                      </span>
                      <span className="hidden sm:inline">Dec 8</span>
                    </div>
                    <p className="text-[10px] sm:text-[11px] leading-snug text-[#111210]">
                      <span className="rf-paper-noise">Includes webhook endpoints. </span>
                      <mark className="rf-ink-mark px-1 py-0.5 rounded-[2px] border-l-2 font-medium text-[#111210]">
                        “SAML SSO &amp; audit logs require Enterprise at $79/seat (10-seat min).”
                      </mark>
                    </p>
                  </article>

                  <article className="rf-slip-2 rf-paper-slip rf-paper-ruled rf-paper-fold absolute z-[12] w-[154px] sm:w-[228px] p-2.5 sm:p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#111210]/12 font-mono text-[9px] text-[#57564F]">
                      <span className="font-semibold text-[#111210] truncate">DOC-02 · HELP FAQ</span>
                      <span className="hidden sm:inline">Cached</span>
                    </div>
                    <p className="text-[10px] sm:text-[11px] leading-snug text-[#111210]">
                      <span className="rf-paper-noise">Settings &gt; Identity Provider. </span>
                      <mark className="rf-ink-mark px-1 py-0.5 rounded-[2px] border-l-2 font-medium text-[#111210]">
                        “Single Sign-On is active under $39/seat Growth annual plans.”
                      </mark>
                    </p>
                  </article>

                  <article className="rf-slip-3 rf-paper-slip rf-paper-ruled rf-paper-fold absolute z-[13] w-[152px] sm:w-[224px] p-2.5 sm:p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#111210]/12 font-mono text-[9px] text-[#57564F]">
                      <span className="font-semibold text-[#111210] truncate">DOC-03 · FORUM</span>
                      <span className="hidden sm:inline">Thread #402</span>
                    </div>
                    <p className="text-[10px] sm:text-[11px] leading-snug text-[#111210]">
                      <mark className="rf-ink-mark px-1 py-0.5 rounded-[2px] border-l-2 font-medium text-[#111210]">
                        “Sales quoted a $790/mo minimum floor just to check our SSO box.”
                      </mark>
                    </p>
                  </article>

                  <article className="rf-slip-4 rf-paper-slip rf-paper-ruled rf-paper-fold absolute z-[14] w-[150px] sm:w-[220px] p-2.5 sm:p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#111210]/12 font-mono text-[9px] text-[#57564F]">
                      <span className="font-semibold text-[#111210] truncate">DOC-04 · CHANGELOG</span>
                      <span className="hidden sm:inline">Oct Diff</span>
                    </div>
                    <p className="text-[10px] sm:text-[11px] leading-snug text-[#111210]">
                      <span className="rf-paper-noise">UI polish &amp; speed fixes. </span>
                      <mark className="rf-ink-mark px-1 py-0.5 rounded-[2px] border-l-2 font-medium text-[#111210]">
                        “Removed self-serve SAML toggle from mid-market tier documentation.”
                      </mark>
                    </p>
                  </article>

                  {/* LAYER 3 OVERLAY PAPER SHEET: Vellum Contradiction Audit Memo */}
                  <article
                    className={`rf-sheet-conflict rf-paper-vellum rf-paper-ruled rf-paper-fold absolute z-[20] w-[88%] max-w-[390px] p-3.5 sm:p-5 space-y-2.5 sm:space-y-3 ${
                      reducedMotion ? '-translate-y-4 -translate-x-3 -rotate-2 scale-95' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#78350F]/20">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold text-[#78350F] uppercase tracking-wider">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        Memo 03 · Contradiction Audit
                      </span>
                      <span className="rf-paper-stamp text-[9px] font-bold text-[#B45309]">
                        Conflict Preserved
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-[10px] sm:text-[11px]">
                      <div className="p-2 sm:p-2.5 bg-white/75 border border-[#78350F]/20 rounded-[2px] space-y-0.5">
                        <div className="font-mono text-[9px] text-[#57564F]">DOC-01 · PRICING</div>
                        <div className="font-bold text-[#111210]">$79/seat Enterprise</div>
                        <div className="text-[#57564F]">10-seat min ($790 floor)</div>
                      </div>
                      <div className="p-2 sm:p-2.5 bg-white/75 border border-[#78350F]/20 rounded-[2px] space-y-0.5">
                        <div className="font-mono text-[9px] text-[#57564F]">DOC-02 · HELP FAQ</div>
                        <div className="font-bold text-[#111210]">$39/seat Growth</div>
                        <div className="text-[#57564F]">Still lists SSO enabled</div>
                      </div>
                    </div>

                    <p className="text-[10px] sm:text-[11px] text-[#57564F] leading-snug pt-1 border-t border-[#78350F]/15">
                      Opposing statements are held side-by-side instead of silently averaged.
                    </p>
                  </article>

                  {/* LAYER 4 OVERLAY PAPER SHEET: Structured Opportunity Dossier */}
                  <article
                    className={`rf-sheet-opportunity rf-paper-slip rf-paper-ruled rf-paper-fold absolute z-[30] w-[89%] max-w-[405px] p-3.5 sm:p-5 space-y-2.5 sm:space-y-3 ${
                      reducedMotion ? '-translate-y-2 translate-x-2 rotate-1 scale-[0.98]' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#111210]/15">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold text-[#0B5D4B] uppercase tracking-wider">
                        <Scale className="w-3.5 h-3.5 shrink-0" />
                        Dossier 04 · Market Wedge
                      </span>
                      <span className="rf-paper-stamp text-[9px] font-bold text-[#0B5D4B]">
                        3 Sources Linked
                      </span>
                    </div>

                    <h3 className="ed-display text-base sm:text-[21px] font-normal text-[#111210] leading-snug">
                      Mid-market teams face an unannounced 2× cost jump for basic access controls.
                    </h3>

                    <p className="text-[11px] sm:text-xs text-[#57564F] leading-relaxed">
                      Engineering teams of 15–40 seats require predictable workspace governance without absorbing a $790/month Enterprise seat minimum.
                    </p>

                    <div className="pt-2 border-t border-[#111210]/12 flex items-center justify-between text-[10px] font-mono text-[#57564F]">
                      <span>PROVENANCE: DOC-01 + DOC-02 + DOC-03</span>
                      <span className="text-[#0B5D4B] font-semibold">HIGH LEVERAGE</span>
                    </div>
                  </article>

                  {/* LAYER 5 FINAL CLEAN WHITE PAPER CARD: Sits Squarely & Cleanly at Right Side */}
                  <article className="rf-sheet-final rf-paper-sheet absolute z-[40] w-[90%] max-w-[420px] p-4 sm:p-5 space-y-2.5 sm:space-y-3">
                    <div className="h-[3px] w-12 bg-[#0B5D4B]" aria-hidden="true" />

                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#DDD9CE]">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold text-[#0B5D4B] uppercase tracking-wider">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        Decision Logged to War Room
                      </span>
                      <span className="font-mono text-[9px] px-2 py-0.5 bg-[#0B5D4B]/10 text-[#0B5D4B] border border-[#0B5D4B]/25 rounded-[2px] font-bold">
                        READY
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="font-mono text-[10px] uppercase tracking-wider text-[#57564F]">
                        Executive Campaign Brief
                      </div>
                      <h3 className="ed-display text-lg sm:text-[22px] font-normal text-[#111210] leading-tight">
                        Transparent Access Governance Without the Enterprise Floor
                      </h3>
                      <p className="text-[11px] sm:text-xs text-[#57564F] leading-snug">
                        Clean comparison page &amp; outbound positioning anchored strictly to verified pricing &amp; documentation diffs.
                      </p>
                    </div>

                    <div className="p-2.5 bg-[#F6F4EF] border border-[#DDD9CE] rounded-[2px] space-y-0.5">
                      <div className="flex items-center justify-between text-[10px] font-mono">
                        <span className="font-bold text-[#111210]">NEXT KANBAN ACTION</span>
                        <span className="text-[#B45309] font-bold">HIGH PRIORITY</span>
                      </div>
                      <p className="text-[11px] text-[#57564F]">
                        Confirm Growth SSO legacy note before publishing competitive switcher sheet.
                      </p>
                    </div>

                    <div className="pt-0.5 flex items-center justify-between gap-3">
                      <span className="font-mono text-[10px] text-[#57564F]">
                        3 primary quotes · 1 conflict
                      </span>
                      <button
                        type="button"
                        onClick={onStartResearching}
                        className="px-3.5 py-2 rounded-[3px] bg-[#111210] hover:bg-[#0B5D4B] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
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
      </div>
    </section>
  );
};
