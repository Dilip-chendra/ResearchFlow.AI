import React, { useState, useEffect } from 'react';
import { Menu, X } from 'lucide-react';
import { BrandLogo, BrandSymbol } from '../brand/BrandLogo';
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
    const handleScroll = () => setScrolled(window.scrollY > 18);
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
          ? 'bg-[#F6F4EF]/95 backdrop-blur-md border-[#DDD9CE]'
          : 'bg-[#F6F4EF] border-[#DDD9CE]'
      }`}
    >
      <nav
        className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-4"
        aria-label="Primary Navigation"
      >
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0B5D4B] focus-visible:rounded min-h-[44px] flex items-center shrink-0"
          aria-label="ResearchFlow AI Home"
        >
          <span className="sm:hidden">
            <BrandLogo size="xs" variant="editorial" showBadge={false} />
          </span>
          <span className="hidden sm:inline-flex">
            <BrandLogo size="sm" variant="editorial" />
          </span>
        </button>

        {/* Desktop Nav */}
        <div className="hidden lg:flex items-center gap-8 text-[13px] font-medium text-[#57564F]">
          <button
            type="button"
            onClick={() => handleLink('problem-spread')}
            className="hover:text-[#111210] transition-colors cursor-pointer py-1"
          >
            Why Provenance
          </button>
          <button
            type="button"
            onClick={() => handleLink('signature-transform')}
            className="hover:text-[#111210] transition-colors cursor-pointer py-1"
          >
            How It Works
          </button>
          <button
            type="button"
            onClick={() => handleLink('product-in-action', 'features')}
            className="hover:text-[#111210] transition-colors cursor-pointer py-1"
          >
            Product
          </button>
          <button
            type="button"
            onClick={() => handleLink('pricing', 'pricing')}
            className="hover:text-[#111210] transition-colors cursor-pointer py-1"
          >
            Pricing
          </button>
          <button
            type="button"
            onClick={() => onNavigate?.('docs')}
            className="hover:text-[#111210] transition-colors cursor-pointer py-1"
          >
            Documentation
          </button>
        </div>

        {/* Desktop Actions */}
        <div className="hidden lg:flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onSignIn}
            className="h-10 px-4 text-[13px] font-semibold text-[#111210] hover:bg-[#EDEAE1] rounded-md transition-colors cursor-pointer"
          >
            Sign in
          </button>
          <button
            type="button"
            onClick={onGetStarted}
            className="h-10 px-5 rounded-md bg-[#0B5D4B] hover:bg-[#084739] text-white text-[13px] font-semibold transition-transform active:scale-[0.97] cursor-pointer"
          >
            Start researching
          </button>
        </div>

        {/* Mobile & Tablet Toggle */}
        <div className="flex lg:hidden items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onGetStarted}
            className="sm:inline-flex hidden h-10 px-4 items-center rounded-md bg-[#0B5D4B] text-white text-xs font-semibold cursor-pointer"
          >
            Start researching
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2 rounded-md text-[#111210] hover:bg-[#EDEAE1] min-w-[44px] min-h-[44px] flex items-center justify-center cursor-pointer"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </nav>

      {/* Mobile & Tablet Dropdown */}
      {mobileMenuOpen && (
        <div className="lg:hidden bg-[#F6F4EF] border-b border-[#DDD9CE] px-4 py-4 space-y-1.5">
          {[
            { label: 'Why Provenance', action: () => handleLink('problem-spread') },
            { label: 'From Noise to Intelligence', action: () => handleLink('signature-transform') },
            { label: 'Product Capabilities', action: () => handleLink('product-in-action', 'features') },
            { label: 'Pricing', action: () => handleLink('pricing', 'pricing') },
            { label: 'Documentation', action: () => { setMobileMenuOpen(false); onNavigate?.('docs'); } },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={item.action}
              className="w-full text-left px-3 py-2.5 rounded-md text-sm font-medium text-[#111210] hover:bg-[#EDEAE1] min-h-[44px] cursor-pointer"
            >
              {item.label}
            </button>
          ))}
          <div className="pt-3 border-t border-[#DDD9CE] flex flex-col gap-2">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onSignIn();
              }}
              className="w-full min-h-[44px] px-4 rounded-md border border-[#111210]/20 text-sm font-semibold text-[#111210] hover:bg-[#EDEAE1] cursor-pointer"
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onGetStarted();
              }}
              className="w-full min-h-[44px] px-4 rounded-md bg-[#0B5D4B] hover:bg-[#084739] text-white text-sm font-semibold cursor-pointer"
            >
              Start researching
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
