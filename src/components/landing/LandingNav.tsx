import React, { useState, useEffect } from 'react';
import { Menu, X } from 'lucide-react';
import { BrandLogo } from '../brand/BrandLogo';
import { Button } from '../ui/Button';
import type { PublicPageRoute } from './PublicPages';

interface LandingNavProps {
  onSignIn: () => void;
  onGetStarted: () => void;
  onNavigate?: (route: PublicPageRoute) => void;
}

export const LandingNav: React.FC<LandingNavProps> = ({
  onSignIn,
  onGetStarted,
  onNavigate,
}) => {
  const [scrolled, setScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const handleLink = (sectionId: string, pageRoute?: PublicPageRoute) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    if (pageRoute && onNavigate) {
      onNavigate(pageRoute);
    }
  };

  return (
    <header
      className={`sticky top-0 z-50 transition-colors duration-200 border-b ${
        scrolled
          ? 'bg-[#0A0B0F]/95 backdrop-blur-md border-white/12'
          : 'bg-[#0A0B0F] border-white/8'
      }`}
    >
      <nav
        className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4"
        aria-label="Primary Navigation"
      >
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="cursor-pointer focus:outline-none min-h-[40px] flex items-center"
          aria-label="ResearchFlow AI Home"
        >
          <BrandLogo size="sm" variant="gold" />
        </button>

        {/* Desktop Nav */}
        <div className="hidden lg:flex items-center gap-7 text-[13px] font-medium text-slate-300">
          <button
            type="button"
            onClick={() => handleLink('intelligence-flow')}
            className="hover:text-white transition-colors cursor-pointer py-1"
          >
            Intelligence Flow
          </button>
          <button
            type="button"
            onClick={() => handleLink('conflict-detection', 'features')}
            className="hover:text-white transition-colors cursor-pointer py-1"
          >
            Evidence Engine
          </button>
          <button
            type="button"
            onClick={() => handleLink('security-architecture', 'security')}
            className="hover:text-white transition-colors cursor-pointer py-1"
          >
            Architecture
          </button>
          <button
            type="button"
            onClick={() => handleLink('pricing', 'pricing')}
            className="hover:text-white transition-colors cursor-pointer py-1"
          >
            Pricing
          </button>
          <button
            type="button"
            onClick={() => onNavigate?.('docs')}
            className="hover:text-white transition-colors cursor-pointer py-1"
          >
            Docs
          </button>
        </div>

        {/* Desktop Actions */}
        <div className="hidden lg:flex items-center gap-2.5">
          <button
            type="button"
            onClick={onSignIn}
            className="h-9 px-3.5 text-[13px] font-semibold text-slate-200 hover:text-white rounded-lg transition-colors cursor-pointer"
          >
            Sign In
          </button>
          <Button variant="primary" size="md" onClick={onGetStarted}>
            Start Workspace
          </Button>
        </div>

        {/* Mobile & Tablet Toggle */}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="lg:hidden p-2 rounded-lg text-slate-200 hover:bg-white/10 min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
          aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={mobileMenuOpen}
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </nav>

      {/* Mobile & Tablet Dropdown */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-[#12141C] border-b border-white/10 px-4 py-4 space-y-2">
          {[
            { label: 'Intelligence Flow', action: () => handleLink('intelligence-flow') },
            { label: 'Evidence Engine', action: () => handleLink('conflict-detection', 'features') },
            { label: 'Security Architecture', action: () => handleLink('security-architecture', 'security') },
            { label: 'Pricing', action: () => handleLink('pricing', 'pricing') },
            { label: 'Documentation', action: () => { setMobileMenuOpen(false); onNavigate?.('docs'); } },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={item.action}
              className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-200 hover:bg-white/10 min-h-[44px] cursor-pointer"
            >
              {item.label}
            </button>
          ))}
          <div className="pt-3 border-t border-white/10 flex flex-col gap-2">
            <Button variant="outline" size="lg" onClick={() => { setMobileMenuOpen(false); onSignIn(); }} className="w-full">
              Sign In
            </Button>
            <Button variant="primary" size="lg" onClick={() => { setMobileMenuOpen(false); onGetStarted(); }} className="w-full">
              Start Free Workspace
            </Button>
          </div>
        </div>
      )}
    </header>
  );
};
