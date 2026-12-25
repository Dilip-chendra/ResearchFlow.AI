import React from 'react';
import { ConfidenceLevel, EvidenceType, JobStatus, ConflictSeverity, ResearchCategory } from '../../types';
import {
  CheckCircle2,
  Clock,
  Loader2,
  XCircle,
  CircleDashed,
  ShieldCheck,
  ShieldAlert,
  ShieldX,
  Check,
  BrainCircuit,
  AlertTriangle,
  Sparkles,
  AlertOctagon,
  Info,
  Package,
  DollarSign,
  Compass,
  Users,
  MessageSquare,
  MousePointerClick,
  Target,
  AlertCircle,
  Lightbulb,
  Tag
} from 'lucide-react';

export const getCategoryIcon = (category: ResearchCategory | string) => {
  switch (category) {
    case 'Product':
      return Package;
    case 'Pricing':
      return DollarSign;
    case 'Features':
      return Sparkles;
    case 'Positioning':
      return Compass;
    case 'Audience':
      return Users;
    case 'Messaging':
      return MessageSquare;
    case 'Call To Action':
      return MousePointerClick;
    case 'Differentiators':
      return Target;
    case 'Pain Points':
      return AlertCircle;
    case 'Potential Gaps':
      return Lightbulb;
    case 'Trust Signals':
      return ShieldCheck;
    default:
      return Tag;
  }
};

export const CategoryBadge: React.FC<{ category: ResearchCategory | string }> = ({ category }) => {
  const Icon = getCategoryIcon(category);
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-zinc-100/90 text-zinc-800 border border-zinc-200 shadow-2xs">
      <Icon className="w-3.5 h-3.5 text-[#0B5D4B] shrink-0" />
      <span>{category}</span>
    </span>
  );
};

export const StatusBadge: React.FC<{ status: JobStatus | string }> = ({ status }) => {
  const normStatus = (status || '').toLowerCase();

  const getStyles = () => {
    switch (normStatus) {
      case 'approved':
      case 'completed':
        return 'bg-emerald-50 text-emerald-800 border-emerald-200';
      case 'awaiting_review':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'researching':
      case 'extracting':
      case 'normalizing':
      case 'analyzing':
      case 'generating':
      case 'generating_tasks':
      case 'quality_check':
      case 'validating':
      case 'validating_output':
        return 'bg-[#111210] text-white border-[#27272A] animate-pulse';
      case 'paused':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'partial':
        return 'bg-orange-50 text-orange-800 border-orange-200';
      case 'failed':
      case 'rejected':
      case 'cancelled':
        return 'bg-rose-50 text-rose-800 border-rose-200';
      case 'queued':
      case 'draft':
      default:
        return 'bg-zinc-100 text-zinc-700 border-zinc-200';
    }
  };

  const getIcon = () => {
    switch (normStatus) {
      case 'approved':
      case 'completed':
        return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />;
      case 'awaiting_review':
        return <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />;
      case 'researching':
      case 'extracting':
      case 'normalizing':
      case 'analyzing':
      case 'generating':
      case 'generating_tasks':
      case 'quality_check':
      case 'validating':
      case 'validating_output':
        return <Loader2 className="w-3.5 h-3.5 text-[#34D399] shrink-0 animate-spin" />;
      case 'failed':
      case 'rejected':
      case 'cancelled':
        return <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />;
      default:
        return <CircleDashed className="w-3.5 h-3.5 text-zinc-500 shrink-0" />;
    }
  };

    const humanized = (() => {
      switch (normStatus) {
        case 'queued': return 'Queued';
        case 'validating': return 'Preparing';
        case 'researching': return 'Collecting Info';
        case 'extracting': return 'Gathering Facts';
        case 'normalizing': return 'Checking Accuracy';
        case 'analyzing': return 'Analyzing Evidence';
        case 'generating': return 'Preparing Recommendations';
        case 'generating_tasks': return 'Creating Action Plan';
        case 'quality_check':
        case 'validating_output': return 'Finalizing Report';
        case 'awaiting_review': return 'Ready for Review';
        case 'approved':
        case 'completed': return 'Completed';
        case 'partial': return 'Partial Results';
        case 'paused': return 'Paused (Saved)';
        case 'failed': return 'Needs Attention';
        case 'rejected': return 'Needs Changes';
        case 'cancelled': return 'Cancelled';
        case 'archived': return 'Archived';
        default: return (status || 'Draft').replace(/_/g, ' ');
      }
    })();

  return (
    <span
      id={`badge-status-${normStatus || 'unknown'}`}
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border tracking-wide whitespace-nowrap shadow-2xs ${getStyles()}`}
    >
      {getIcon()}
      <span>{humanized}</span>
    </span>
  );
};

export const ConfidenceBadge: React.FC<{ level: ConfidenceLevel | string }> = ({ level }) => {
  const isHigh = level?.toUpperCase() === 'HIGH';
  const isMed = level?.toUpperCase() === 'MEDIUM';

  const getStyles = () => {
    if (isHigh) return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    if (isMed) return 'bg-amber-50 text-amber-800 border-amber-200';
    return 'bg-rose-50 text-rose-800 border-rose-200';
  };

  const getIcon = () => {
    if (isHigh) return <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />;
    if (isMed) return <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />;
    return <ShieldX className="w-3.5 h-3.5 text-rose-600 shrink-0" />;
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold border uppercase tracking-wider shadow-2xs ${getStyles()}`}
    >
      {getIcon()}
      <span>{level} CONFIDENCE</span>
    </span>
  );
};

export const EvidenceTypeBadge: React.FC<{ type: EvidenceType | string }> = ({ type }) => {
  const getStyles = () => {
    switch (type) {
      case 'FACT':
        return 'bg-emerald-50 text-[#0B5D4B] border-emerald-200';
      case 'INFERENCE':
        return 'bg-violet-50 text-violet-700 border-violet-200';
      case 'WARNING':
        return 'bg-rose-50 text-rose-700 border-rose-200';
      case 'RECOMMENDATION':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200';
      default:
        return 'bg-zinc-50 text-zinc-700 border-zinc-200';
    }
  };

  const getIcon = () => {
    switch (type) {
      case 'FACT':
        return <Check className="w-3 h-3 text-[#0B5D4B] shrink-0" />;
      case 'INFERENCE':
        return <BrainCircuit className="w-3 h-3 text-violet-600 shrink-0" />;
      case 'WARNING':
        return <AlertTriangle className="w-3 h-3 text-rose-600 shrink-0" />;
      case 'RECOMMENDATION':
        return <Sparkles className="w-3 h-3 text-emerald-600 shrink-0" />;
      default:
        return <Tag className="w-3 h-3 text-zinc-500 shrink-0" />;
    }
  };

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border tracking-wider uppercase shadow-2xs ${getStyles()}`}
    >
      {getIcon()}
      <span>{type}</span>
    </span>
  );
};

export const SeverityBadge: React.FC<{ severity: ConflictSeverity | string }> = ({ severity }) => {
  const isHigh = severity === 'HIGH';
  const isMed = severity === 'MEDIUM';

  const getStyles = () => {
    if (isHigh) return 'bg-rose-50 text-rose-800 border-rose-300';
    if (isMed) return 'bg-amber-50 text-amber-800 border-amber-300';
    return 'bg-emerald-50 text-emerald-800 border-emerald-300';
  };

  const getIcon = () => {
    if (isHigh) return <AlertOctagon className="w-3 h-3 text-rose-600 shrink-0" />;
    if (isMed) return <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />;
    return <Info className="w-3 h-3 text-[#0B5D4B] shrink-0" />;
  };

  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border uppercase shadow-2xs ${getStyles()}`}>
      {getIcon()}
      <span>{severity} SEVERITY</span>
    </span>
  );
};

export const ClaimTypeBadge: React.FC<{ claimType?: 'VERBATIM_FACT' | 'INFERRED_SYNTHESIS' | 'PRICING_QUOTE' | 'ANNOUNCEMENT' | string }> = ({ claimType }) => {
  if (!claimType) return null;
  const getStyles = () => {
    switch (claimType) {
      case 'VERBATIM_FACT':
        return 'bg-emerald-50 text-emerald-800 border-emerald-200';
      case 'INFERRED_SYNTHESIS':
        return 'bg-emerald-50 text-emerald-800 border-emerald-200';
      case 'PRICING_QUOTE':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'ANNOUNCEMENT':
        return 'bg-sky-50 text-sky-800 border-sky-200';
      default:
        return 'bg-zinc-50 text-zinc-700 border-zinc-200';
    }
  };
  const formatText = () => {
    switch (claimType) {
      case 'VERBATIM_FACT':
        return 'Verbatim Fact';
      case 'INFERRED_SYNTHESIS':
        return 'Inferred Synthesis';
      case 'PRICING_QUOTE':
        return 'Pricing Quote';
      case 'ANNOUNCEMENT':
        return 'Announcement';
      default:
        return claimType.replace(/_/g, ' ');
    }
  };
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold border shadow-2xs ${getStyles()}`}>
      <span>{formatText()}</span>
    </span>
  );
};

export const VerificationStatusBadge: React.FC<{
  isVerified?: boolean;
  reviewStatus?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'FLAGGED' | string;
}> = ({ isVerified, reviewStatus }) => {
  const verified = isVerified || reviewStatus === 'APPROVED';
  if (verified) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-2xs">
        <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
        <span>Verified</span>
      </span>
    );
  }
  if (reviewStatus === 'FLAGGED') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 shadow-2xs">
        <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
        <span>Flagged</span>
      </span>
    );
  }
  if (reviewStatus === 'REJECTED') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 shadow-2xs">
        <XCircle className="w-3 h-3 text-rose-600 shrink-0" />
        <span>Rejected</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-zinc-50 text-zinc-600 border border-zinc-200 shadow-2xs">
      <Clock className="w-3 h-3 text-zinc-400 shrink-0" />
      <span>Unreviewed</span>
    </span>
  );
};
