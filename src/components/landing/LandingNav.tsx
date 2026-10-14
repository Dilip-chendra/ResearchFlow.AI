import React, { useState, useEffect } from 'react';
import { ArrowUpRight, X } from 'lucide-react';
import { BrandSymbol } from '../brand/BrandLogo';
import { useWorkspace } from '../../context/WorkspaceContext';

interface LandingNavProps {
  onSignIn: () => void;
  onGetStarted: () => void;
}

export const LandingNav: React.FC<LandingNavProps> = ({ onSignIn, onGetStarted }) => {
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { setIsPricingModalOpen } = useWorkspace();

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    const element = document.getElementById(id);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <header className="fixed top-0 left-0 right-0 z-50 flex justify-center px-4 sm:px-6 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] pointer-events-none">
      <nav
        className={`pointer-events-auto w-full max-w-5xl h-11 sm:h-12 px-4 sm:px-5 rounded-full flex items-center justify-between transition-all duration-300 ${
          scrolled
            ? 'bg-[#090D16]/90 backdrop-blur-xl border border-white/15 shadow-[0_8px_32px_rgba(0,0,0,0.7),0_0_0_1px_rgba(255,255,255,0.05)]'
            : 'bg-black/50 backdrop-blur-md border border-white/10 shadow-[0_4px_20px_rgba(0,0,0,0.4)]'
        }`}
        aria-label="Main Navigation"
      >
        {/* Brand Mark */}
        <button
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="flex items-center gap-2.5 text-left group focus:outline-none min-h-[40px]"
        >
          <BrandSymbol size={26} className="group-hover:scale-105 transition-transform" />
          <div className="flex items-center gap-1.5">
            <span className="text-[15px] font-sans font-bold tracking-tight text-white group-hover:text-white/95 transition-colors">
              Research<span className="text-zinc-400 font-semibold ml-0.5">Flow</span>
            </span>
            <span className="text-[9px] font-mono font-medium uppercase tracking-wider px-1.5 py-0.5 rounded-md border border-white/10 bg-white/[0.04] text-zinc-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
              AI
            </span>
          </div>
        </button>

        {/* Desktop Navigation Links */}
        <div className="hidden md:flex items-center gap-7 text-xs font-medium text-zinc-400">
          <button
            onClick={() => scrollToSection('problem')}
            className="hover:text-white transition-colors focus:outline-none py-1"
          >
            Problem
          </button>
          <button
            onClick={() => scrollToSection('pipeline')}
            className="hover:text-white transition-colors focus:outline-none py-1"
          >
            Pipeline
          </button>
          <button
            onClick={() => scrollToSection('evidence')}
            className="hover:text-white transition-colors focus:outline-none py-1"
          >
            Evidence
          </button>
          <button
            onClick={() => scrollToSection('intelligence')}
            className="hover:text-white transition-colors focus:outline-none py-1"
          >
            Intelligence
          </button>
          <button
            onClick={() => scrollToSection('architecture')}
            className="hover:text-white transition-colors focus:outline-none py-1"
          >
            Architecture
          </button>
          <button
            onClick={() => setIsPricingModalOpen(true)}
            className="text-zinc-200 hover:text-white font-semibold transition-colors focus:outline-none py-1 flex items-center gap-1 cursor-pointer"
          >
            Pricing
          </button>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 sm:gap-3">
          <button
            onClick={onSignIn}
            className="text-xs font-medium text-zinc-300 hover:text-white px-2.5 py-1.5 min-h-[36px] transition-colors focus:outline-none"
          >
            Sign in
          </button>

          <button
            onClick={onGetStarted}
            className="group relative inline-flex items-center gap-1.5 text-xs font-semibold bg-white text-zinc-950 px-4 py-1.5 rounded-full hover:bg-zinc-100 hover:shadow-[0_0_24px_rgba(255,255,255,0.35)] hover:scale-[1.02] active:scale-[0.98] min-h-[36px] transition-all focus:outline-none shadow-[0_1px_2px_rgba(0,0,0,0.1),inset_0_1px_0_rgba(255,255,255,0.8)]"
          >
            <span>Get started</span>
            <ArrowUpRight className="w-3 h-3 text-zinc-950 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
          </button>

          {/* Mobile menu toggle button */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden text-white/90 hover:text-white p-2 min-h-[44px] min-w-[44px] flex items-center justify-center focus:outline-none"
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? (
              <X className="w-5 h-5 text-white" />
            ) : (
              <div className="w-4 h-3 flex flex-col justify-between">
                <span className="h-0.5 bg-current rounded-full" />
                <span className="h-0.5 bg-current rounded-full" />
                <span className="h-0.5 bg-current rounded-full" />
              </div>
            )}
          </button>
        </div>
      </nav>

      {/* Mobile Drawer / Overlay Backdrop */}
      {mobileMenuOpen && (
        <div className="pointer-events-auto md:hidden fixed inset-0 z-50 flex flex-col bg-zinc-950/98 px-6 pt-[calc(5rem+env(safe-area-inset-top,0px))] pb-8 animate-in fade-in duration-200">
          <div className="flex items-center justify-between pb-6 border-b border-white/10">
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono uppercase tracking-widest text-zinc-400 font-bold">NAVIGATION</span>
            </div>
            <button
              onClick={() => setMobileMenuOpen(false)}
              className="p-2 text-white/80 hover:text-white min-h-[44px] min-w-[44px] flex items-center justify-center"
              aria-label="Close menu"
            >
              <X className="w-5 h-5 text-white" />
            </button>
          </div>

          <div className="flex flex-col gap-2 py-6 text-base font-sans font-medium text-white">
            <button
              onClick={() => scrollToSection('problem')}
              className="text-left py-3 px-3 rounded-lg hover:bg-white/10 text-zinc-300 hover:text-white min-h-[48px] flex items-center transition-colors"
            >
              The Problem
            </button>
            <button
              onClick={() => scrollToSection('pipeline')}
              className="text-left py-3 px-3 rounded-lg hover:bg-white/10 text-zinc-300 hover:text-white min-h-[48px] flex items-center transition-colors"
            >
              Intelligence Pipeline
            </button>
            <button
              onClick={() => scrollToSection('evidence')}
              className="text-left py-3 px-3 rounded-lg hover:bg-white/10 text-zinc-300 hover:text-white min-h-[48px] flex items-center transition-colors"
            >
              Evidence Provenance
            </button>
            <button
              onClick={() => scrollToSection('intelligence')}
              className="text-left py-3 px-3 rounded-lg hover:bg-white/10 text-zinc-300 hover:text-white min-h-[48px] flex items-center transition-colors"
            >
              Competitive Matrix
            </button>
            <button
              onClick={() => scrollToSection('architecture')}
              className="text-left py-3 px-3 rounded-lg hover:bg-white/10 text-zinc-300 hover:text-white min-h-[48px] flex items-center transition-colors"
            >
              Technical Architecture
            </button>
            <button
              onClick={() => {
                setMobileMenuOpen(false);
                setIsPricingModalOpen(true);
              }}
              className="text-left py-3 px-3 rounded-lg hover:bg-white/10 text-white font-semibold min-h-[48px] flex items-center transition-colors"
            >
              Pricing & Plans
            </button>
          </div>

          <div className="mt-auto pt-6 border-t border-white/10 flex flex-col gap-3">
            <button
              onClick={() => {
                setMobileMenuOpen(false);
                onGetStarted();
              }}
              className="w-full h-12 text-sm font-semibold text-zinc-950 bg-white rounded-xl flex items-center justify-center gap-2 hover:bg-zinc-100 transition-all shadow-[0_0_24px_rgba(255,255,255,0.25)]"
            >
              <span>Get started</span>
              <ArrowUpRight className="w-4 h-4 text-zinc-950" />
            </button>
            <button
              onClick={() => {
                setMobileMenuOpen(false);
                onSignIn();
              }}
              className="w-full h-12 text-sm text-zinc-300 border border-white/15 rounded-xl hover:bg-white/5 flex items-center justify-center transition-colors font-medium"
            >
              Sign in to workspace
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
