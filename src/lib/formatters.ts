import type { EvidenceVerificationStatus, JobStatus, ConfidenceLevel, ConflictStatus } from '../types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Formats timestamps into clear human-readable labels.
 * Switches cleanly from relative time (< 7 days) to crisp absolute date (>= 7 days).
 * Never emits "Invalid Date", "NaN", or "340 days ago".
 */
export function formatHumanDate(input?: string | number | null, includeTime = false): string {
  if (input === undefined || input === null || input === '') return 'Not recorded';
  const d = new Date(input);
  if (Number.isNaN(d.getTime())) return 'Not recorded';

  const diffMs = Date.now() - d.getTime();
  const absMins = Math.round(Math.abs(diffMs) / 60_000);
  const absHours = Math.round(Math.abs(diffMs) / 3_600_000);
  const absDays = Math.round(Math.abs(diffMs) / 86_400_000);

  if (!includeTime && diffMs >= 0 && absDays < 7) {
    if (absMins < 1) return 'Just now';
    if (absMins < 60) return `${absMins}m ago`;
    if (absHours < 24) return `${absHours}h ago`;
    return `${absDays}d ago`;
  }

  const base = `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
  if (!includeTime) return base;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${base} · ${hh}:${mm}`;
}

export function formatCount(count: number | undefined | null, singular: string, plural?: string): string {
  const safe = typeof count === 'number' && Number.isFinite(count) ? Math.max(0, Math.round(count)) : 0;
  const p = plural || `${singular}s`;
  return `${safe.toLocaleString()} ${safe === 1 ? singular : p}`;
}

export function safeNumber(val: any, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

export function formatDomain(url?: string | null): string {
  if (!url) return 'Unknown source';
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url.replace(/^https?:\/\//, '').split('/')[0] || 'External source';
  }
}

export function humanizeJobStatus(status?: JobStatus | string): {
  label: string;
  tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger';
  description: string;
} {
  switch (status) {
    case 'queued':
      return { label: 'Queued', tone: 'neutral', description: 'Waiting in the execution queue.' };
    case 'validating':
      return { label: 'Checking Sources', tone: 'info', description: 'Verifying target URLs and campaign parameters.' };
    case 'researching':
      return { label: 'Collecting Sources', tone: 'info', description: 'Retrieving live public pages.' };
    case 'extracting':
      return { label: 'Extracting Claims', tone: 'info', description: 'Pulling verbatim facts and figures.' };
    case 'normalizing':
      return { label: 'Checking Conflicts', tone: 'info', description: 'Comparing claims across sources.' };
    case 'analyzing':
      return { label: 'Synthesizing Market', tone: 'info', description: 'Mapping positioning gaps and opportunities.' };
    case 'generating':
      return { label: 'Drafting Strategy', tone: 'info', description: 'Building evidence-backed campaign assets.' };
    case 'generating_tasks':
      return { label: 'Planning Actions', tone: 'info', description: 'Generating actionable execution tasks.' };
    case 'quality_check':
    case 'validating_output':
      return { label: 'Quality Check', tone: 'info', description: 'Auditing traceability before completion.' };
    case 'awaiting_review':
      return { label: 'Ready for Review', tone: 'success', description: 'Research completed and ready for inspection.' };
    case 'approved':
    case 'completed':
      return { label: 'Completed', tone: 'success', description: 'Verified and approved for execution.' };
    case 'partial':
      return { label: 'Partially Completed', tone: 'warning', description: 'Some sources or AI providers timed out; available findings saved.' };
    case 'paused':
      return { label: 'Waiting for Provider', tone: 'warning', description: 'Paused awaiting AI capacity or manual resume.' };
    case 'failed':
      return { label: 'Failed', tone: 'danger', description: 'Operation could not complete; inspect logs to retry.' };
    case 'cancelled':
      return { label: 'Cancelled', tone: 'neutral', description: 'Stopped at user request.' };
    case 'archived':
      return { label: 'Archived', tone: 'neutral', description: 'Stored in historical archive.' };
    default:
      return { label: 'Draft', tone: 'neutral', description: 'Configured and ready to launch.' };
  }
}

export function humanizeVerificationStatus(status?: EvidenceVerificationStatus | string, isVerified?: boolean): {
  label: string;
  tone: 'success' | 'info' | 'warning' | 'danger' | 'neutral';
  explanation: string;
} {
  if (status === 'USER_CONFIRMED' || isVerified) {
    return {
      label: 'User Confirmed',
      tone: 'success',
      explanation: 'Confirmed directly by a workspace team member against primary material.',
    };
  }
  switch (status) {
    case 'CORROBORATED':
      return {
        label: 'Corroborated',
        tone: 'success',
        explanation: 'Supported independently by two or more retrieved sources.',
      };
    case 'SOURCE_SUPPORTED':
      return {
        label: 'Source Supported',
        tone: 'info',
        explanation: 'Backed by an exact verbatim quote from a retrieved URL.',
      };
    case 'CONTENT_INTEGRITY_CHECKED':
      return {
        label: 'Content Integrity Checked',
        tone: 'neutral',
        explanation: 'SHA-256 checksum verified the page capture did not drift; does not verify factual truth alone.',
      };
    case 'SOURCE_RETRIEVED':
      return {
        label: 'Source Retrieved',
        tone: 'neutral',
        explanation: 'Page text was captured from the origin URL; claim not yet cross-checked.',
      };
    case 'CONFLICTING':
      return {
        label: 'Conflicting Evidence',
        tone: 'warning',
        explanation: 'Two or more sources report contradicting figures or statements.',
      };
    case 'AI_INTERPRETATION':
      return {
        label: 'AI Interpretation',
        tone: 'neutral',
        explanation: 'Analytical synthesis inferred from source context; treat as a hypothesis until confirmed.',
      };
    case 'UNVERIFIED_INFERENCE':
    default:
      return {
        label: 'Unverified Inference',
        tone: 'danger',
        explanation: 'Missing verbatim source support; verify externally before acting.',
      };
  }
}

export function humanizeConfidence(confidence?: ConfidenceLevel | string): {
  label: string;
  explanation: string;
  tone: 'success' | 'warning' | 'danger';
} {
  switch (confidence) {
    case 'HIGH':
      return {
        label: 'High Support',
        tone: 'success',
        explanation: 'Direct quote and clear provenance from primary source text.',
      };
    case 'MEDIUM':
      return {
        label: 'Moderate Support',
        tone: 'warning',
        explanation: 'Supported by partial source context; secondary corroboration helpful.',
      };
    case 'LOW':
    default:
      return {
        label: 'Low Support',
        tone: 'danger',
        explanation: 'Sparse source backing or conflicting signals; human verification advised.',
      };
  }
}

export function humanizeConflictStatus(status?: ConflictStatus | string): {
  label: string;
  tone: 'warning' | 'success' | 'neutral';
} {
  if (status === 'HUMAN_VERIFIED') return { label: 'Resolved by User', tone: 'success' };
  if (status === 'DISMISSED') return { label: 'Dismissed', tone: 'neutral' };
  return { label: 'Unresolved Conflict', tone: 'warning' };
}
