import React from 'react';
import { ExternalLink, Quote, CheckSquare, Search } from 'lucide-react';
import { Evidence } from '../../types';
import { StatusBadge } from './Badge';
import { formatDomain, formatHumanDate, humanizeConfidence, humanizeVerificationStatus } from '../../lib/formatters';

interface EvidenceCardProps {
  evidence: Evidence;
  onInspectSource?: (evidence: Evidence) => void;
  onCreateTask?: (evidence: Evidence) => void;
  onVerify?: (evidence: Evidence) => void;
}

export const EvidenceCard: React.FC<EvidenceCardProps> = ({
  evidence,
  onInspectSource,
  onCreateTask,
  onVerify,
}) => {
  const status = humanizeVerificationStatus(evidence.verificationStatus, evidence.isVerified);
  const conf = humanizeConfidence(evidence.confidence);

  return (
    <article className="bg-white border border-[#E2E8F0] rounded-xl p-4 space-y-3 hover:border-[#CBD5E1] transition-colors">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone={status.tone} title={status.explanation}>
            {status.label}
          </StatusBadge>
          <StatusBadge tone={conf.tone} title={conf.explanation} showIcon={false}>
            {conf.label}
          </StatusBadge>
          {evidence.category && (
            <span className="text-xs font-medium text-[#475569]">{evidence.category}</span>
          )}
        </div>
        <time className="text-xs text-[#64748B] tabular-nums" dateTime={evidence.retrievedAt}>
          {formatHumanDate(evidence.retrievedAt)}
        </time>
      </div>

      <p className="text-sm font-semibold text-[#0F172A] leading-snug">{evidence.claim}</p>

      {evidence.supportingText && (
        <blockquote className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg p-3 text-xs text-[#334155] leading-relaxed flex items-start gap-2">
          <Quote className="w-3.5 h-3.5 text-[#64748B] shrink-0 mt-0.5" aria-hidden="true" />
          <span className="line-clamp-3">"{evidence.supportingText}"</span>
        </blockquote>
      )}

      {evidence.verificationRationale && (
        <p className="text-xs text-[#475569]">{evidence.verificationRationale}</p>
      )}

      <div className="pt-2 border-t border-[#F1F5F9] flex flex-wrap items-center justify-between gap-2">
        {evidence.sourceUrl ? (
          <a
            href={evidence.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0B5D4B] hover:underline truncate max-w-xs"
          >
            <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{evidence.sourceTitle || formatDomain(evidence.sourceUrl)}</span>
          </a>
        ) : (
          <span className="text-xs text-[#64748B]">Internal synthesis (no origin URL)</span>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {onInspectSource && (
            <button
              type="button"
              onClick={() => onInspectSource(evidence)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#475569] hover:text-[#0F172A] cursor-pointer"
            >
              <Search className="w-3 h-3" />
              <span>Trace</span>
            </button>
          )}
          {onVerify && !evidence.isVerified && (
            <button
              type="button"
              onClick={() => onVerify(evidence)}
              className="text-xs font-semibold text-[#059669] hover:underline cursor-pointer"
            >
              Confirm Fact
            </button>
          )}
          {onCreateTask && (
            <button
              type="button"
              onClick={() => onCreateTask(evidence)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0B5D4B] hover:underline cursor-pointer"
            >
              <CheckSquare className="w-3 h-3" />
              <span>Create Task</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
