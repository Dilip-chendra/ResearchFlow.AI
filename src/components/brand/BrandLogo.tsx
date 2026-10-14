import React from 'react';

export interface BrandSymbolProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | number;
  variant?: 'dark' | 'light' | 'monochrome' | 'white' | 'gold';
  animated?: boolean;
  className?: string;
}

export const BrandSymbol: React.FC<BrandSymbolProps> = ({
  size = 'md',
  variant = 'gold',
  animated = false,
  className = '',
}) => {
  const sizeMap: Record<string, number> = {
    xs: 20,
    sm: 24,
    md: 32,
    lg: 42,
    xl: 56,
  };

  const px = typeof size === 'number' ? size : sizeMap[size] || 32;

  const isLight = variant === 'light';
  const isMono = variant === 'monochrome';
  const isWhite = variant === 'white';

  const strokePrimary = isWhite
    ? '#FFFFFF'
    : isMono
    ? 'currentColor'
    : isLight
    ? '#0F172A'
    : 'url(#rf-mark-primary)';

  const strokeAccent = isWhite
    ? '#E2E8F0'
    : isMono
    ? 'currentColor'
    : isLight
    ? '#4F46E5'
    : 'url(#rf-mark-accent)';

  const bgFill = isWhite
    ? 'rgba(255, 255, 255, 0.12)'
    : isLight
    ? '#F8FAFC'
    : '#090D16';

  const strokeBorder = isLight ? '#E2E8F0' : 'rgba(255, 255, 255, 0.12)';

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 select-none ${className}`}
      aria-label="ResearchFlow Symbol"
    >
      <defs>
        <linearGradient id="rf-mark-primary" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="60%" stopColor="#E2E8F0" />
          <stop offset="100%" stopColor="#94A3B8" />
        </linearGradient>

        <linearGradient id="rf-mark-accent" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#818CF8" />
          <stop offset="50%" stopColor="#6366F1" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>

        <linearGradient id="rf-mark-bg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1E293B" stopOpacity="0.8" />
          <stop offset="100%" stopColor="#090D16" stopOpacity="0.95" />
        </linearGradient>
      </defs>

      {/* High-Precision Squircle Backing */}
      <rect
        x="1.5"
        y="1.5"
        width="33"
        height="33"
        rx="9"
        fill={isLight || isWhite ? bgFill : 'url(#rf-mark-bg)'}
        stroke={strokeBorder}
        strokeWidth="1"
      />

      <g className={animated ? 'animate-pulse' : ''}>
        {/* Upper Confluence Loop: Flow Stream forming "R" Crown */}
        <path
          d="M10 22V13.5C10 11.0147 12.0147 9 14.5 9H20C23.0376 9 25.5 11.4624 25.5 14.5C25.5 17.5376 23.0376 20 20 20H13"
          stroke={strokePrimary}
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Dynamic Forward Momentum Vector: 45° Execution Arrow */}
        <path
          d="M17 18.5L25.5 27M25.5 27H19.5M25.5 27V21"
          stroke={strokeAccent}
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Specular Intelligence Core Node */}
        <circle cx="20" cy="14.5" r="1.6" fill={isLight ? '#4F46E5' : '#FFFFFF'} />
      </g>
    </svg>
  );
};

export interface BrandLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'dark' | 'light' | 'monochrome' | 'gold' | 'white';
  showBadge?: boolean;
  showTagline?: boolean;
  animated?: boolean;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  variant = 'gold',
  showBadge = true,
  showTagline = false,
  animated = false,
  className = '',
}) => {
  const isLight = variant === 'light';

  const fontSizes: Record<string, { main: string; badge: string }> = {
    xs: { main: 'text-[15px]', badge: 'text-[9px] px-1.5 py-0.5' },
    sm: { main: 'text-base', badge: 'text-[9px] px-1.5 py-0.5' },
    md: { main: 'text-lg sm:text-xl', badge: 'text-[10px] px-1.5 py-0.5' },
    lg: { main: 'text-xl sm:text-2xl', badge: 'text-[11px] px-2 py-0.5' },
    xl: { main: 'text-2xl sm:text-3xl', badge: 'text-xs px-2.5 py-1' },
  };

  const currentSize = fontSizes[size] || fontSizes.md;

  return (
    <div className={`inline-flex items-center gap-2.5 select-none group ${className}`}>
      <BrandSymbol size={size} variant={variant} animated={animated} />

      <div className="flex flex-col justify-center">
        <div className="flex items-center gap-1.5 leading-none">
          {/* Main Brand Typography */}
          <span className={`font-sans font-bold tracking-tight ${currentSize.main}`}>
            <span className={isLight ? 'text-slate-900' : 'text-white'}>
              Research
            </span>
            <span className={`font-semibold ml-0.5 ${isLight ? 'text-slate-500' : 'text-zinc-400'}`}>
              Flow
            </span>
          </span>

          {/* Minimalist Top MNC AI Pill Badge */}
          {showBadge && (
            <span
              className={`inline-flex items-center gap-1 font-mono font-medium uppercase tracking-wider rounded-md border shadow-2xs ${
                currentSize.badge
              } ${
                isLight
                  ? 'border-slate-200 bg-slate-100 text-slate-700'
                  : 'border-white/10 bg-white/[0.04] text-zinc-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
              }`}
            >
              <span className="w-1 h-1 rounded-full bg-emerald-400" />
              <span>AI</span>
            </span>
          )}
        </div>

        {showTagline && (
          <span
            className={`text-[9px] font-mono tracking-widest uppercase mt-1 ${
              isLight ? 'text-slate-500' : 'text-zinc-500'
            }`}
          >
            Market Intelligence Engine
          </span>
        )}
      </div>
    </div>
  );
};
