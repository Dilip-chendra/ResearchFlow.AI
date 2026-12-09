import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Button } from './Button';
import { cn } from '../../lib/cn';

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryAction?: React.ReactNode;
  className?: string;
}> = ({ icon, title, description, actionLabel, onAction, secondaryAction, className }) => {
  return (
    <div
      className={cn(
        'bg-white border border-[#E2E8F0] rounded-xl p-8 sm:p-10 text-center flex flex-col items-center justify-center gap-3',
        className
      )}
    >
      {icon && (
        <div className="w-11 h-11 rounded-lg bg-[#F1F5F9] border border-[#E2E8F0] flex items-center justify-center text-[#475569]">
          {icon}
        </div>
      )}
      <div className="space-y-1 max-w-md">
        <h3 className="text-base font-semibold text-[#0F172A]">{title}</h3>
        <p className="text-sm text-[#475569] leading-relaxed">{description}</p>
      </div>
      {(actionLabel && onAction) || secondaryAction ? (
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          {actionLabel && onAction && (
            <Button variant="primary" size="md" onClick={onAction}>
              {actionLabel}
            </Button>
          )}
          {secondaryAction}
        </div>
      ) : null}
    </div>
  );
};

export const ErrorState: React.FC<{
  title?: string;
  message: string;
  onRetry?: () => void;
  className?: string;
}> = ({ title = 'Unable to load section', message, onRetry, className }) => {
  return (
    <div
      role="alert"
      className={cn(
        'bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4',
        className
      )}
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-0.5">
          <h3 className="text-sm font-semibold text-[#7F1D1D]">{title}</h3>
          <p className="text-xs text-[#991B1B] leading-relaxed">{message}</p>
        </div>
      </div>
      {onRetry && (
        <Button
          variant="outline"
          size="sm"
          onClick={onRetry}
          leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
        >
          Retry
        </Button>
      )}
    </div>
  );
};

export const SkeletonBlock: React.FC<{ className?: string }> = ({ className }) => (
  <div className={cn('animate-pulse bg-[#E2E8F0]/70 rounded-md', className)} aria-hidden="true" />
);
