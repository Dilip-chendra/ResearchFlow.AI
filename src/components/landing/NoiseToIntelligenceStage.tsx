import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { useGSAP } from '@gsap/react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ExternalLink,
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
    title: 'Fragmented information',
    summary: 'Raw competitor pricing tables, outdated FAQs, changelogs, and buyer notes arrive scattered with zero hierarchy.',
  },
  {
    index: '02',
    title: 'Verbatim evidence extraction',
    summary: 'Nonessential marketing boilerplate recedes while verifiable claims stay tethered directly to their origin URLs.',
  },
  {
    index: '03',
    title: 'Conflict & uncertainty surfaced',
    summary: 'Opposing statements are held side-by-side as explicit conflicts rather than collapsed into an unverified average.',
  },
  {
    index: '04',
    title: 'Structured intelligence',
    summary: 'Evidence aligns into a clear positioning wedge ranked by strategic leverage and supporting source strength.',
  },
  {
    index: '05',
    title: 'Decision & execution',
    summary: 'Approved insight converts straight into a campaign brief and tracked execution tasks inside the workspace.',
  },
];

export const NoiseToIntelligenceStage: React.FC<NoiseToIntelligenceStageProps> = ({
  onStartResearching,
  onExploreDemo,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const pinRef = useRef<HTMLDivElement>(null);
  const [activeScene, setActiveScene] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => {
      ScrollTrigger.refresh();
    }, 120);
    return () => clearTimeout(t);
  }, []);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();

      // Pinned multi-scene scrubbed choreography only when viewport height fits the entire stage without clipping
      mm.add('(min-width: 1024px) and (min-height: 660px) and (prefers-reduced-motion: no-preference)', () => {
        if (!pinRef.current) return;

        // Initial offsets representing Scene 1 fragmentation (keeps crisp contrast on all panels; uses spatial depth instead of dim opacity)
        gsap.set('.rf-frag-1', { x: -14, y: 4, rotate: -1.4, opacity: 1 });
        gsap.set('.rf-frag-2', { x: 14, y: 8, rotate: 1.3, opacity: 1 });
        gsap.set('.rf-frag-3', { x: -10, y: 10, rotate: -1.0, opacity: 1 });
        gsap.set('.rf-noise-filler', { opacity: 0.95 });
        gsap.set('.rf-highlight-span', { backgroundColor: 'rgba(182, 139, 46, 0.0)', color: '#FFFFFF' });
        gsap.set('.rf-conflict-callout', { opacity: 1, y: 10, scale: 0.97, borderColor: 'rgba(180, 83, 9, 0.35)' });
        gsap.set('.rf-synthesis-panel', { opacity: 1, y: 12, scale: 0.96, borderColor: 'rgba(255, 255, 255, 0.14)' });
        gsap.set('.rf-execution-panel', { opacity: 1, y: 14, scale: 0.96 });
        gsap.set('.rf-rail-progress', { scaleX: 0.08, transformOrigin: 'left center' });

        // Scene 1 -> 2: Fragments align gently onto archival grid; boilerplate recedes; quotes illuminate
        const tl = gsap.timeline({
          scrollTrigger: {
            trigger: pinRef.current,
            start: 'top 64px',
            end: '+=1050',
            pin: true,
            scrub: 0.6,
            anticipatePin: 1,
            onUpdate: (self) => {
              const p = self.progress;
              const idx = p < 0.2 ? 0 : p < 0.42 ? 1 : p < 0.64 ? 2 : p < 0.84 ? 3 : 4;
              setActiveScene(idx);
            },
          },
        });

        tl.to(['.rf-frag-1', '.rf-frag-2', '.rf-frag-3'], {
          x: 0,
          y: 0,
          rotate: 0,
          opacity: 1,
          duration: 1.1,
          ease: 'power2.out',
          stagger: 0.08,
        })
          .to(
            '.rf-noise-filler',
            {
              opacity: 0.78,
              duration: 0.8,
            },
            '<0.15'
          )
          .to(
            '.rf-highlight-span',
            {
              backgroundColor: 'rgba(11, 93, 75, 0.45)',
              color: '#FFFFFF',
              duration: 0.8,
            },
            '<0.15'
          )
          .to('.rf-rail-progress', { scaleX: 0.35, duration: 0.7 }, '<');

        // Scene 3: Conflict callout illuminates between Primary Pricing & Legacy FAQ
        tl.to('.rf-conflict-callout', {
          opacity: 1,
          y: 0,
          scale: 1,
          borderColor: 'rgba(245, 158, 11, 0.85)',
          duration: 0.9,
          ease: 'power2.out',
        }).to('.rf-rail-progress', { scaleX: 0.6, duration: 0.7 }, '<');

        // Scene 4: Structured Intelligence Opportunity consolidates cleanly
        tl.to('.rf-synthesis-panel', {
          opacity: 1,
          y: 0,
          scale: 1,
          borderColor: 'rgba(25, 158, 128, 0.65)',
          duration: 0.9,
          ease: 'power2.out',
        }).to('.rf-rail-progress', { scaleX: 0.82, duration: 0.7 }, '<');

        // Scene 5: Final Strategic Decision + Campaign + Action Task output resolves
        tl.to('.rf-execution-panel', {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 0.9,
          ease: 'power2.out',
        }).to('.rf-rail-progress', { scaleX: 1, duration: 0.7 }, '<');
      });

      // Reduced motion, mobile/tablet, OR short laptop viewports (<660px): keep every scene element cleanly visible with zero clipping or scroll trap
      mm.add('(max-width: 1023px), (max-height: 659px), (prefers-reduced-motion: reduce)', () => {
        gsap.set(
          [
            '.rf-frag-1',
            '.rf-frag-2',
            '.rf-frag-3',
            '.rf-conflict-callout',
            '.rf-synthesis-panel',
            '.rf-execution-panel',
          ],
          { clearProps: 'transform', opacity: 1, y: 0, scale: 1 }
        );
        gsap.set('.rf-noise-filler', { opacity: 0.78 });
        gsap.set('.rf-highlight-span', { backgroundColor: 'rgba(11, 93, 75, 0.38)', color: '#FFFFFF' });
        gsap.set('.rf-rail-progress', { scaleX: 1 });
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
      <div ref={pinRef} className="w-full bg-[#111210] text-[#F6F4EF]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-8 lg:py-7">
        {/* Top Choreography Strip */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-4 border-b border-white/12">
          <div className="space-y-1.5 max-w-xl">
            <div className="font-mono text-[10px] uppercase tracking-[0.18em] text-[#B68B2E]">
              Signature Workflow · Sample Demonstration
            </div>
            <h2 className="ed-display text-2xl sm:text-3xl lg:text-[34px] font-normal leading-[1.08] text-white">
              Watch fragmented market sources resolve into{' '}
              <span className="italic text-[#E8DFC8]">verifiable strategy.</span>
            </h2>
          </div>

          {/* Interactive Scene Stepper (works on click + highlights as user scrolls) */}
          <div
            className="flex items-center gap-1.5 overflow-x-auto pb-1 shrink-0"
            role="tablist"
            aria-label="Intelligence transformation scenes"
          >
            {SCENES.map((sc, idx) => (
              <button
                key={sc.index}
                type="button"
                role="tab"
                aria-selected={activeScene === idx}
                onClick={() => {
                  setActiveScene(idx);
                  if (
                    typeof window !== 'undefined' &&
                    window.innerWidth >= 1024 &&
                    window.innerHeight >= 660 &&
                    containerRef.current
                  ) {
                    const top = containerRef.current.getBoundingClientRect().top + window.scrollY - 64;
                    const offsets = [0, 260, 520, 780, 1020];
                    window.scrollTo({ top: top + (offsets[idx] || 0), behavior: 'smooth' });
                  }
                }}
                className={`px-2.5 py-1.5 rounded-md text-xs font-mono transition-colors cursor-pointer min-h-[36px] shrink-0 border ${
                  activeScene === idx
                    ? 'bg-[#0B5D4B] border-[#13896E] text-white font-semibold'
                    : 'bg-[#181917] border-white/10 text-[#A8A69E] hover:text-white'
                }`}
              >
                {sc.index} · {sc.title.split(' ')[0]}
              </button>
            ))}
          </div>
        </div>

        {/* Active Scene Caption & Hairline Rail Progress */}
        <div className="py-3 space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-[#B68B2E] font-semibold">
                SCENE {SCENES[activeScene].index} / 05
              </span>
              <span className="text-white font-semibold">{SCENES[activeScene].title}</span>
            </div>
            <p className="text-[#B8B5AC] max-w-xl">{SCENES[activeScene].summary}</p>
          </div>
          <div className="w-full h-[2px] bg-white/10 overflow-hidden">
            <div className="rf-rail-progress h-full bg-[#199E80] transition-transform duration-300" />
          </div>
        </div>

        {/* Visual Composition Grid: Left = Source Documents -> Middle = Conflict Isolation -> Right = Decision & Action */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 pt-2 items-stretch">
          {/* STAGE 1-2: Fragmented Captured Sources -> Illuminated Quotations */}
          <div className="lg:col-span-4 space-y-2.5 flex flex-col justify-between">
            <div className="font-mono text-[10px] uppercase tracking-widest text-[#A8A69E]">
              1 · Retrieved Primary Documents
            </div>

            <article className="rf-frag-1 bg-[#181917] border border-white/12 rounded-lg p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#A8A69E]">
                <span className="inline-flex items-center gap-1.5 text-[#E8DFC8] truncate">
                  <FileText className="w-3.5 h-3.5 text-[#B68B2E] shrink-0" />
                  competitor.example/pricing
                </span>
                <span>Captured Dec 8</span>
              </div>
              <p className="text-xs leading-relaxed text-[#D6D3CD]">
                <span className="rf-noise-filler">Built for high-velocity teams. Includes custom webhooks. </span>
                <mark className="rf-highlight-span px-1 py-0.5 rounded-xs font-medium text-white">
                  “SAML SSO and Audit Logs require Enterprise at $79/seat (10-seat minimum).”
                </mark>
                <span className="rf-noise-filler"> Annual commitment discounts available on request.</span>
              </p>
            </article>

            <article className="rf-frag-2 bg-[#181917] border border-white/12 rounded-lg p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#A8A69E]">
                <span className="inline-flex items-center gap-1.5 text-[#E8DFC8] truncate">
                  <ExternalLink className="w-3.5 h-3.5 text-[#B68B2E] shrink-0" />
                  help.competitor.example/sso
                </span>
                <span>Legacy FAQ</span>
              </div>
              <p className="text-xs leading-relaxed text-[#D6D3CD]">
                <span className="rf-noise-filler">Navigate to Workspace &gt; Identity Provider. </span>
                <mark className="rf-highlight-span px-1 py-0.5 rounded-xs font-medium text-white">
                  “Single Sign-On can be activated under Growth tier ($39/seat) annual plans.”
                </mark>
              </p>
            </article>

            <article className="rf-frag-3 bg-[#181917] border border-white/12 rounded-lg p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#A8A69E]">
                <span>buyer-forum.example/thread-402</span>
                <span>Public Discussion</span>
              </div>
              <p className="text-xs leading-relaxed text-[#D6D3CD]">
                <mark className="rf-highlight-span px-1 py-0.5 rounded-xs font-medium text-white">
                  “Sales quoted a $790/mo floor just to satisfy our security checklist.”
                </mark>
              </p>
            </article>
          </div>

          {/* STAGE 3-4: Explicit Conflict Detection + Structured Opportunity Synthesis */}
          <div className="lg:col-span-4 space-y-2.5 flex flex-col">
            <div className="font-mono text-[10px] uppercase tracking-widest text-[#A8A69E]">
              2 · Contradiction &amp; Opportunity Mapping
            </div>

            <div className="rf-conflict-callout bg-[#1E1A14] border border-[#B45309]/50 rounded-lg p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FBBF24]">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Conflicting Claims Detected
                </span>
                <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[#B45309]/25 text-[#FDE68A]">
                  NEEDS VERIFICATION
                </span>
              </div>
              <p className="text-xs text-[#E5E0D5] leading-relaxed">
                Pricing table gates SSO at <strong>$79/seat</strong> while Help FAQ still cites Growth at{' '}
                <strong>$39/seat</strong>. ResearchFlow preserves both side-by-side instead of guessing.
              </p>
            </div>

            <div className="rf-synthesis-panel bg-[#181917] border border-white/15 rounded-lg p-3.5 space-y-2 flex-1 flex flex-col justify-between">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-mono uppercase tracking-wider text-[#34D399]">
                    Synthesized Market Wedge
                  </span>
                  <span className="font-mono text-[#A8A69E]">3 Sources Linked</span>
                </div>
                <h3 className="text-[15px] font-semibold text-white leading-snug">
                  Mid-market teams face an unannounced 2× cost jump for basic access controls
                </h3>
                <p className="text-xs text-[#B8B5AC] leading-relaxed">
                  Teams with 15–40 engineers want workspace governance without committing to 10-seat enterprise
                  minimums.
                </p>
              </div>
              <div className="pt-2.5 border-t border-white/10 flex items-center justify-between text-[11px] font-mono text-[#A8A69E]">
                <span>Type: Analytical Inference + Quoted Fact</span>
                <Scale className="w-3.5 h-3.5 text-[#34D399]" />
              </div>
            </div>
          </div>

          {/* STAGE 5: Decision, Campaign Brief & Action Task Resolution */}
          <div className="lg:col-span-4 space-y-2.5 flex flex-col">
            <div className="font-mono text-[10px] uppercase tracking-widest text-[#A8A69E]">
              3 · Strategic Execution Output
            </div>

            <div className="rf-execution-panel bg-[#F6F4EF] text-[#111210] rounded-lg p-3.5 space-y-3 flex-1 flex flex-col justify-between border border-[#DDD9CE]">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#DDD9CE]">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B5D4B]">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    Decision Logged to War Room
                  </span>
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[#0B5D4B]/10 text-[#0B5D4B] font-semibold">
                    READY FOR EXECUTION
                  </span>
                </div>

                <div className="space-y-1">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[#57564F]">
                    Campaign Brief Generated
                  </div>
                  <div className="text-sm font-bold text-[#111210]">
                    Transparent Access Governance Without the Enterprise Floor
                  </div>
                  <p className="text-xs text-[#57564F] leading-relaxed">
                    Comparison brief and outbound sequence anchored strictly to verified packaging differences.
                  </p>
                </div>

                <div className="p-2.5 rounded-md bg-white border border-[#DDD9CE] space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-[#111210]">Kanban Action Task Created</span>
                    <span className="font-mono text-[10px] text-[#B45309] font-semibold">HIGH PRIORITY</span>
                  </div>
                  <p className="text-xs text-[#57564F]">
                    Verify competitor annual Pro SSO status via secondary docs before publishing switcher page.
                  </p>
                </div>
              </div>

              <div className="pt-1 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onExploreDemo}
                  className="flex-1 min-h-[38px] px-3.5 rounded-md bg-[#0B5D4B] hover:bg-[#084739] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-transform active:scale-[0.97] cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Inspect live sandbox</span>
                </button>
                <button
                  type="button"
                  onClick={onStartResearching}
                  className="min-h-[38px] px-3 rounded-md border border-[#111210]/20 text-xs font-semibold text-[#111210] hover:bg-[#EDEAE1] inline-flex items-center gap-1 cursor-pointer"
                >
                  <span>Start</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
        </div>
      </div>
    </section>
  );
};
