import React from 'react';
import { BrandSymbol } from '../brand/BrandLogo';

interface CinematicFooterProps {
  onSignIn: () => void;
  onGetStarted: () => void;
}

export const CinematicFooter: React.FC<CinematicFooterProps> = ({
  onSignIn,
  onGetStarted,
}) => {
  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <footer className="relative border-t border-white/10 bg-[#07080C]/95 backdrop-blur-2xl text-xs font-mono text-zinc-400 pt-16 pb-[calc(4rem+env(safe-area-inset-bottom))] px-6 sm:px-12 mt-16 shadow-[0_-10px_40px_rgba(0,0,0,0.8)]">
      <div className="max-w-5xl mx-auto space-y-12">
        <div className="grid grid-cols-2 md:grid-cols-5 gap-8">
          {/* Brand Info */}
          <div className="col-span-2 space-y-3">
            <div className="flex items-center gap-2.5">
              <BrandSymbol size={24} />
              <div className="flex items-center gap-1.5">
                <span className="font-sans font-bold text-base text-white tracking-tight">
                  Research<span className="text-zinc-400 font-semibold ml-0.5">Flow</span>
                </span>
                <span className="text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded-md border border-white/10 bg-white/[0.04] text-zinc-300">
                  AI
                </span>
              </div>
            </div>
            <p className="text-[12px] text-zinc-400 max-w-sm leading-relaxed font-sans">
              Autonomous market and competitive intelligence system grounded in verifiable evidence.
            </p>
            <div className="pt-2 text-[10px] text-zinc-500">
              &copy; {new Date().getFullYear()} ResearchFlow AI. All rights reserved.
            </div>
          </div>

          {/* Product */}
          <div className="space-y-2.5">
            <div className="text-[11px] text-zinc-300 font-semibold uppercase tracking-wider">PRODUCT</div>
            <ul className="space-y-2 text-[11px] text-zinc-400">
              <li>
                <button onClick={() => scrollTo('pipeline')} className="hover:text-white transition-colors">
                  Research Engine
                </button>
              </li>
              <li>
                <button onClick={() => scrollTo('evidence')} className="hover:text-white transition-colors">
                  Evidence Library
                </button>
              </li>
              <li>
                <button onClick={() => scrollTo('intelligence')} className="hover:text-white transition-colors">
                  Market Matrix
                </button>
              </li>
              <li>
                <button onClick={() => scrollTo('pipeline')} className="hover:text-white transition-colors">
                  Campaign Studio
                </button>
              </li>
            </ul>
          </div>

          {/* System */}
          <div className="space-y-2.5">
            <div className="text-[11px] text-zinc-300 font-semibold uppercase tracking-wider">SYSTEM</div>
            <ul className="space-y-2 text-[11px] text-zinc-400">
              <li>
                <button onClick={() => scrollTo('pipeline')} className="hover:text-white transition-colors">
                  How It Works
                </button>
              </li>
              <li>
                <button onClick={() => scrollTo('architecture')} className="hover:text-white transition-colors">
                  Architecture
                </button>
              </li>
              <li>
                <button onClick={() => scrollTo('architecture')} className="hover:text-white transition-colors">
                  Security &amp; Isolation
                </button>
              </li>
              <li>
                <a
                  href="https://github.com/Dilip-chendra/ResearchFlow.AI"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-white transition-colors"
                >
                  GitHub Repository
                </a>
              </li>
            </ul>
          </div>

          {/* Account */}
          <div className="space-y-2.5">
            <div className="text-[11px] text-zinc-300 font-semibold uppercase tracking-wider">ACCOUNT</div>
            <ul className="space-y-2 text-[11px] text-zinc-400">
              <li>
                <button onClick={onSignIn} className="hover:text-white transition-colors">
                  Sign In
                </button>
              </li>
              <li>
                <button onClick={onGetStarted} className="text-white font-semibold hover:underline transition-all">
                  Get Started
                </button>
              </li>
              <li>
                <span className="text-zinc-500">Privacy Policy</span>
              </li>
              <li>
                <span className="text-zinc-500">Terms of Service</span>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </footer>
  );
};
