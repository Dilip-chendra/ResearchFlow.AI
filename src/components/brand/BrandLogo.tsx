import React, { useId } from 'react';

export interface BrandSymbolProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | number;
  variant?: 'dark' | 'light' | 'monochrome' | 'white' | 'gold' | 'editorial' | 'editorial-dark';
  animated?: boolean;
  className?: string;
}

export const BrandSymbol: React.FC<BrandSymbolProps> = ({
  size = 'md',
  variant = 'editorial',
  animated = false,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const sizeMap: Record<string, number> = {
    xs: 18,
    sm: 24,
    md: 32,
    lg: 42,
    xl: 60,
  };

  const px = typeof size === 'number' ? size : sizeMap[size] || 32;

  const isDarkCanvas = variant === 'dark' || variant === 'editorial-dark' || variant === 'gold';
  const isMono = variant === 'monochrome';
  const isWhite = variant === 'white';

  const fillStyle = isWhite
    ? '#FFFFFF'
    : isMono
    ? 'currentColor'
    : isDarkCanvas
    ? `url(#rf-symbol-dark-${uid})`
    : `url(#rf-symbol-editorial-${uid})`;

  const thrustFill = isWhite
    ? '#FFFFFF'
    : isMono
    ? 'currentColor'
    : isDarkCanvas
    ? `url(#rf-thrust-dark-${uid})`
    : `url(#rf-thrust-editorial-${uid})`;

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 select-none ${className}`}
      aria-label="ResearchFlow Symbol"
    >
      <defs>
        <linearGradient id={`rf-symbol-editorial-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#111210" />
          <stop offset="55%" stopColor="#111210" />
          <stop offset="100%" stopColor="#0B5D4B" />
        </linearGradient>
        <linearGradient id={`rf-thrust-editorial-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#0B5D4B" />
          <stop offset="100%" stopColor="#199E80" />
        </linearGradient>

        <linearGradient id={`rf-symbol-dark-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#F6F4EF" />
          <stop offset="100%" stopColor="#A7F3D0" />
        </linearGradient>
        <linearGradient id={`rf-thrust-dark-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#199E80" />
          <stop offset="100%" stopColor="#34D399" />
        </linearGradient>
      </defs>

      <g className={animated ? 'animate-pulse' : ''}>
        {/* Signal 1: Upper Flow Ribbon (Crown of R & Top Bar of F) */}
        <path
          d="M8 14.5 C8 11.5 10.5 9 13.5 9 H36 C44.837 9 52 16.163 52 25 C52 33.837 44.837 41 36 41 H28 V 33 H36 C40.418 33 44 29.418 44 25 C44 20.582 40.418 17 36 17 H13.5 C10.5 17 8 14.5 8 14.5 Z"
          fill={fillStyle}
        />

        {/* Signal 2: Middle Flow Ribbon (Inflow & Center Alignment / F Crossbar) */}
        <rect x="8" y="22" width="16" height="7" rx="3.5" fill={fillStyle} />

        {/* Signal 3: Lower Inflow Ribbon */}
        <rect x="8" y="35" width="14" height="7" rx="3.5" fill={fillStyle} />

        {/* The Convergence Vector: Dynamic 45° Forward Execution Thrust (Leg of R & Directional Arrow) */}
        <path
          d="M26 31.5 L46.8 52.3 C48.4 53.9 51 53.9 52.6 52.3 C54.2 50.7 54.2 48.1 52.6 46.5 L34.5 28.4 C32 25.9 27.5 27.7 26 31.5 Z"
          fill={thrustFill}
        />
      </g>
    </svg>
  );
};

export interface BrandLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  variant?: 'dark' | 'light' | 'monochrome' | 'gold' | 'editorial' | 'editorial-dark';
  showBadge?: boolean;
  showTagline?: boolean;
  animated?: boolean;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'md',
  variant = 'editorial',
  showBadge = true,
  showTagline = false,
  animated = false,
  className = '',
}) => {
  const isDarkCanvas = variant === 'dark' || variant === 'editorial-dark' || variant === 'gold';

  const fontSizes: Record<string, string> = {
    xs: 'text-[15px]',
    sm: 'text-[17px]',
    md: 'text-xl',
    lg: 'text-2xl',
    xl: 'text-3xl sm:text-4xl',
  };

  const badgeSizes: Record<string, string> = {
    xs: 'text-[9px] px-1.5 py-0.5',
    sm: 'text-[10px] px-1.5 py-0.5',
    md: 'text-[11px] px-2 py-0.5',
    lg: 'text-xs px-2.5 py-1',
    xl: 'text-xs px-3 py-1',
  };

  return (
    <div className={`inline-flex items-center gap-2 select-none group ${className}`}>
      <BrandSymbol size={size} variant={variant} animated={animated} />

      <div className="flex flex-col justify-center">
        <div className="flex items-center gap-1.5 leading-none">
          {/* Main Brand Typography */}
          <span className={`font-black tracking-[-0.035em] ${fontSizes[size] || 'text-xl'}`}>
            <span className={isDarkCanvas ? 'text-white' : 'text-[#111210]'}>
              Research
            </span>
            <span className={isDarkCanvas ? 'text-[#199E80] font-black ml-px' : 'text-[#0B5D4B] font-black ml-px'}>
              Flow
            </span>
          </span>

          {/* Precision AI Pill Badge */}
          {showBadge && (
            <span
              className={`inline-flex items-center gap-1 font-mono font-bold rounded-full uppercase tracking-wider shadow-2xs transition-all ${
                badgeSizes[size]
              } ${
                isDarkCanvas
                  ? 'bg-[#0B5D4B]/25 text-[#34D399] border border-[#199E80]/40'
                  : 'bg-[#0B5D4B]/10 text-[#0B5D4B] border border-[#0B5D4B]/25'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isDarkCanvas ? 'bg-[#199E80]' : 'bg-[#0B5D4B]'
                }`}
              />
              <span>AI</span>
            </span>
          )}
        </div>

        {showTagline && (
          <span
            className={`text-[10px] font-semibold tracking-wider uppercase mt-1 ${
              isDarkCanvas ? 'text-[#A8A69E]' : 'text-[#57564F]'
            }`}
          >
            Market Intelligence OS
          </span>
        )}
      </div>
    </div>
  );
};
