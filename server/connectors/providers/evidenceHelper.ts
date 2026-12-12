import crypto from 'crypto';
import {
  FreeProviderManifest,
  ProviderQueryContext,
  UnifiedEvidenceBasis,
  UnifiedEvidenceObservation,
} from '../gateway/types';
import { ConfidenceLevel, EvidenceType, ResearchCategory } from '../../types';

export function buildObservation(params: {
  manifest: FreeProviderManifest;
  ctx: ProviderQueryContext;
  sourceUrl: string;
  sourceTitle: string;
  sourcePublicationDate?: string;
  entityIdentity?: string;
  geographicScope?: string;
  category: ResearchCategory;
  evidenceType?: EvidenceType;
  confidence?: ConfidenceLevel;
  claim: string;
  supportingText: string;
  numericalValue?: number;
  originalUnits?: string;
  originalCurrency?: string;
  normalizedValue?: string;
  confidenceBasis: UnifiedEvidenceBasis;
  confidenceMethodology: string;
  dataFreshness?: string;
}): UnifiedEvidenceObservation {
  const now = new Date().toISOString();
  const contentHash = crypto
    .createHash('sha256')
    .update(`${params.manifest.providerId}::${params.sourceUrl}::${params.claim}::${params.supportingText}`)
    .digest('hex');

  return {
    evidenceId: `ev_${params.manifest.providerId}_${contentHash.slice(0, 12)}`,
    workspaceId: params.ctx.workspaceId,
    researchJobId: params.ctx.researchJobId,
    providerId: params.manifest.providerId,
    sourceUrl: params.sourceUrl,
    sourceTitle: params.sourceTitle,
    sourcePublicationDate: params.sourcePublicationDate,
    retrievalTimestamp: now,
    entityIdentity: params.entityIdentity,
    geographicScope: params.geographicScope,
    category: params.category,
    evidenceType: params.evidenceType || 'FACT',
    confidence: params.confidence || 'HIGH',
    claim: params.claim,
    supportingText: params.supportingText,
    numericalValue: params.numericalValue,
    originalUnits: params.originalUnits,
    originalCurrency: params.originalCurrency,
    normalizedValue: params.normalizedValue,
    dataFreshness: params.dataFreshness || `Retrieved ${now.slice(0, 10)}`,
    attribution: params.manifest.attributionTemplate,
    licenseRestrictions: params.manifest.licenseTag,
    contentHash,
    confidenceBasis: params.confidenceBasis,
    confidenceMethodology: params.confidenceMethodology,
    retrievalCostUsd: 0,
  };
}

export function padCik(cik: string | number): string {
  const digits = String(cik).replace(/\D/g, '');
  return digits.padStart(10, '0');
}
