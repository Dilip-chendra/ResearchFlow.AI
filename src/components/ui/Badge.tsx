import React from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Info, CircleDot, ShieldCheck } from 'lucide-react';
import { cn } from '../../lib/cn';

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'gold';

export interface StatusBadgeProps {
  tone?: StatusTone;
  children: React.ReactNode;
  title?: string;
  showIcon?: boolean;
  className?: string;
}

const toneStyles: Record<StatusTone, string> = {
  neutral: 'bg-slate-100 text-slate-700 border-slate-200',
  info: 'bg-[#0B5D4B]/10 text-[#0B5D4B] border-[#0B5D4B]/25',
  success: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  danger: 'bg-rose-50 text-rose-800 border-rose-200',
  gold: 'bg-[#FAF6E8] text-[#7A5D0A] border-[#E5D395]',
};

const ToneIcon: React.FC<{ tone: StatusTone }> = ({ tone }) => {
  switch (tone) {
    case 'success':
      return <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />;
    case 'warning':
      return <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />;
    case 'danger':
      return <XCircle className="w-3 h-3 shrink-0" aria-hidden="true" />;
    case 'info':
      return <Info className="w-3 h-3 shrink-0" aria-hidden="true" />;
    case 'gold':
      return <ShieldCheck className="w-3 h-3 shrink-0 text-[#C9A227]" aria-hidden="true" />;
    default:
      return <CircleDot className="w-3 h-3 shrink-0" aria-hidden="true" />;
  }
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  tone = 'neutral',
  children,
  title,
  showIcon = true,
  className,
}) => {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border text-[11px] font-semibold leading-tight',
        toneStyles[tone],
        className
      )}
    >
      {showIcon && <ToneIcon tone={tone} />}
      <span>{children}</span>
    </span>
  );
};
