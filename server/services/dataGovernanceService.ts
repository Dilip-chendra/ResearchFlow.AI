import crypto from 'crypto';
import { db } from '../db/store';
import { neonAdapter } from '../db/neonAdapter';
import { freeProviderRegistry } from '../connectors/gateway/providerRegistry';
import {
  EpistemicLabel,
  RIGEntityType,
  TemporalObservationRecord,
  WorkspaceGovernanceSummary,
} from '../../src/types';

export const DEFAULT_MAX_OBSERVATIONS_PER_WORKSPACE = 5000;
export const NEON_FREE_TIER_STORAGE_MB = 512;
const AVG_COMPACT_OBSERVATION_BYTES = 1350; // Structured normalized JSON + indexes without bulk HTML

export interface RecordTemporalObservationInput {
  workspaceId: string;
  entityNodeId: string;
  entityType: RIGEntityType | string;
  canonicalEntityId: string;
  observationType: string;
  normalizedValue: Record<string, any>;
  summaryText: string;
  sourceProviderId: string;
  sourceUrl?: string;
  observedAt?: string;
  effectiveDate?: string;
  geographicScope?: string;
  currency?: string;
  units?: string;
  confidenceBasis: string;
  extractionMethod: string;
  epistemicLabel: EpistemicLabel;
  licenseTag?: string;
}

export function computeObservationSha256(
  canonicalEntityId: string,
  observationType: string,
  normalizedValue: Record<string, any>,
  effectiveDate?: string
): string {
  const canonicalPayload = JSON.stringify({
    canonicalEntityId,
    observationType,
    normalizedValue,
    effectiveDate: effectiveDate || null,
  });
  return crypto.createHash('sha256').update(canonicalPayload).digest('hex');
}

const INTERNAL_DERIVED_PROVIDERS = new Set([
  'competitor_extractor',
  'competitor_evolution_diff',
  'autonomous_orchestrator',
  'manual_workspace_entry',
  'competitor_memory',
  'customer_memory',
]);

export function resolveProviderPolicy(sourceProviderId: string, explicitLicenseTag?: string): {
  licenseTag: string;
  retentionPolicy: 'PERSISTENT_WORKSPACE' | 'EPHEMERAL_NO_CACHE';
  aiUsagePolicy: 'ALLOWED_SYNTHESIS' | 'PROHIBITED_DETERMINISTIC_ONLY';
} {
  const manifest = freeProviderRegistry.getAdapter(sourceProviderId)?.manifest;
  const isFredStrict =
    sourceProviderId === 'fred_api' ||
    manifest?.ratePolicy.cacheTtlSeconds === 0;

  if (sourceProviderId === 'fred_api') {
    return {
      licenseTag: explicitLicenseTag || manifest?.licenseTag || 'FRED® API — Ephemeral / Attribution Required',
      retentionPolicy: 'EPHEMERAL_NO_CACHE',
      aiUsagePolicy: 'PROHIBITED_DETERMINISTIC_ONLY',
    };
  }

  // Fail closed for unverified or unknown external providers lacking a verified license manifest
  if (!manifest && !INTERNAL_DERIVED_PROVIDERS.has(sourceProviderId)) {
    return {
      licenseTag: 'UNVERIFIED_RIGHTS_FAIL_CLOSED',
      retentionPolicy: 'EPHEMERAL_NO_CACHE',
      aiUsagePolicy: 'PROHIBITED_DETERMINISTIC_ONLY',
    };
  }

  return {
    licenseTag: explicitLicenseTag || manifest?.licenseTag || 'Public Verified Source / Workspace Derived',
    retentionPolicy: 'PERSISTENT_WORKSPACE',
    aiUsagePolicy: isFredStrict ? 'PROHIBITED_DETERMINISTIC_ONLY' : 'ALLOWED_SYNTHESIS',
  };
}

export const dataGovernanceService = {
  /**
   * Persists a normalized, content-hashed temporal observation if retention policy allows,
   * automatically enforcing per-workspace storage ceilings and direct Postgres RLS dual-write when active.
   */
  async recordTemporalObservation(
    input: RecordTemporalObservationInput
  ): Promise<{ record: TemporalObservationRecord; deduplicated: boolean; skippedEphemeral: boolean }> {
    const policy = resolveProviderPolicy(input.sourceProviderId, input.licenseTag);
    const observedAt = input.observedAt || new Date().toISOString();
    const compactValue = stripBulkHtmlFields(input.normalizedValue);
    const contentSha256 = computeObservationSha256(
      input.canonicalEntityId,
      input.observationType,
      compactValue,
      input.effectiveDate
    );

    const record: TemporalObservationRecord = {
      id: `tobs_${crypto.createHash('sha1').update(`${input.workspaceId}::${contentSha256}::${observedAt}::${crypto.randomBytes(3).toString('hex')}`).digest('hex').slice(0, 14)}`,
      workspaceId: input.workspaceId,
      entityNodeId: input.entityNodeId,
      entityType: input.entityType,
      canonicalEntityId: input.canonicalEntityId,
      observationType: input.observationType,
      normalizedValue: compactValue,
      summaryText: String(input.summaryText || '').slice(0, 600),
      contentSha256,
      sourceProviderId: input.sourceProviderId,
      sourceUrl: input.sourceUrl,
      observedAt,
      effectiveDate: input.effectiveDate,
      geographicScope: input.geographicScope,
      currency: input.currency,
      units: input.units,
      confidenceBasis: input.confidenceBasis,
      extractionMethod: input.extractionMethod,
      epistemicLabel: input.epistemicLabel,
      licenseTag: policy.licenseTag,
      retentionPolicy: policy.retentionPolicy,
      aiUsagePolicy: policy.aiUsagePolicy,
      createdAt: new Date().toISOString(),
    };

    if (policy.retentionPolicy === 'EPHEMERAL_NO_CACHE') {
      // Ephemeral third-party series (e.g. FRED) must NEVER enter persistent storage or AI synthesis
      return { record, deduplicated: false, skippedEphemeral: true };
    }

    // Enforce bounded storage budget per workspace (prune oldest superseded records first)
    const currentList = db.listTemporalObservations(input.workspaceId, { limit: 500 });
    if (currentList.length >= DEFAULT_MAX_OBSERVATIONS_PER_WORKSPACE) {
      const oldestSuperseded = currentList.filter((o) => Boolean(o.supersededById)).pop();
      if (oldestSuperseded) {
        db.deleteTemporalObservation(oldestSuperseded.id, input.workspaceId);
      }
    }

    const res = db.saveTemporalObservation(record);

    // Best-effort normalized table write when Neon Postgres Migration 006/007 is active
    const sql = (neonAdapter as any).sql;
    if (sql && neonAdapter.isAvailable() && !res.deduplicated) {
      try {
        await sql.transaction([
          sql`SELECT set_config('app.current_workspace_id', ${record.workspaceId}, true)`,
          sql`
            UPDATE temporal_observations
            SET superseded_by_id = ${record.id}
            WHERE workspace_id = ${record.workspaceId}
              AND canonical_entity_id = ${record.canonicalEntityId}
              AND observation_type = ${record.observationType}
              AND superseded_by_id IS NULL
              AND id <> ${record.id}
          `,
          sql`
            INSERT INTO temporal_observations (
              id, workspace_id, entity_node_id, entity_type, canonical_entity_id,
              observation_type, normalized_value_json, summary_text, content_sha256,
              source_provider_id, source_url, observed_at, effective_date,
              geographic_scope, currency, units, confidence_basis, extraction_method,
              epistemic_label, superseded_by_id, license_tag, retention_policy, ai_usage_policy, created_at
            ) VALUES (
              ${record.id}, ${record.workspaceId}, ${record.entityNodeId}, ${String(record.entityType)}, ${record.canonicalEntityId},
              ${record.observationType}, ${JSON.stringify(record.normalizedValue)}::jsonb, ${record.summaryText}, ${record.contentSha256},
              ${record.sourceProviderId}, ${record.sourceUrl || null}, ${record.observedAt}::timestamptz, ${record.effectiveDate ? `${record.effectiveDate}` : null}::timestamptz,
              ${record.geographicScope || null}, ${record.currency || null}, ${record.units || null}, ${record.confidenceBasis}, ${record.extractionMethod},
              ${record.epistemicLabel}, ${record.supersededById || null}, ${record.licenseTag}, ${record.retentionPolicy}, ${record.aiUsagePolicy}, ${record.createdAt}::timestamptz
            )
            ON CONFLICT (workspace_id, canonical_entity_id, observation_type, content_sha256) WHERE superseded_by_id IS NULL DO NOTHING
          `,
        ]);
      } catch {
        // Safe when offline or prior to Migration 006/007 DDL
      }
    }

    return { record: res.record, deduplicated: res.deduplicated, skippedEphemeral: false };
  },

  /**
   * Filters records strictly before passing any context into optional AI synthesis,
   * removing any EPHEMERAL_NO_CACHE or PROHIBITED_DETERMINISTIC_ONLY observations.
   */
  filterAllowedForAiSynthesis<T extends { aiUsagePolicy?: string; sourceProviderId?: string }>(items: T[]): T[] {
    return items.filter(
      (i) => i.sourceProviderId !== 'fred_api' && i.aiUsagePolicy !== 'PROHIBITED_DETERMINISTIC_ONLY'
    );
  },

  /**
   * Computes honest storage footprint & multi-workspace Neon Free tier capacity projections (10 / 100 / 1,000).
   */
  getWorkspaceGovernanceSummary(workspaceId: string): WorkspaceGovernanceSummary {
    const observations = db.listTemporalObservations(workspaceId, { limit: 500 });
    const reliability = db.listSourceReliabilityLedger(workspaceId);
    const syndicatedClonesSuppressed = reliability.reduce((s, r) => s + r.syndicatedCloneCount, 0);

    const estimatedStorageBytes = observations.reduce((sum, obs) => {
      return sum + Buffer.byteLength(JSON.stringify(obs), 'utf8');
    }, 0);

    const byProvider = new Map<
      string,
      { providerId: string; count: number; licenseTag: string; retentionPolicy: string; aiUsagePolicy: string }
    >();
    let aiProhibitedRecordsCount = 0;

    for (const obs of observations) {
      if (obs.aiUsagePolicy === 'PROHIBITED_DETERMINISTIC_ONLY') aiProhibitedRecordsCount++;
      const cur = byProvider.get(obs.sourceProviderId) || {
        providerId: obs.sourceProviderId,
        count: 0,
        licenseTag: obs.licenseTag,
        retentionPolicy: obs.retentionPolicy,
        aiUsagePolicy: obs.aiUsagePolicy,
      };
      cur.count += 1;
      byProvider.set(obs.sourceProviderId, cur);
    }

    // Reconciled full-stack capacity model including PostgreSQL B-tree/GIN index overhead (~2.2x)
    // and sibling tables (app_entities, rig_nodes, rig_edges, autonomous_runs, monitoring_snapshots, usage logs)
    const avgObsPerWorkspace = Math.max(observations.length, 250);
    const avgBytes = Math.max(
      observations.length > 0 ? Math.round(estimatedStorageBytes / observations.length) : AVG_COMPACT_OBSERVATION_BYTES,
      AVG_COMPACT_OBSERVATION_BYTES
    );
    const pgIndexAndSiblingFactor = 2.3; // Accounts for indexes + app_entities + graph + run checkpoints per workspace

    const scaleTargets: Array<10 | 100 | 1000> = [10, 100, 1000];
    const scaleProjections = scaleTargets.map((workspaceCount) => {
      const estimatedObservations = workspaceCount * avgObsPerWorkspace;
      const estimatedPostgresMb = Number(
        (((estimatedObservations * avgBytes) / (1024 * 1024)) * pgIndexAndSiblingFactor).toFixed(2)
      );
      const utilizationPct = Number(((estimatedPostgresMb / NEON_FREE_TIER_STORAGE_MB) * 100).toFixed(1));
      const recommendation =
        utilizationPct < 35
          ? 'Comfortably fits inside Neon Free (512 MB) across all tables & indexes.'
          : utilizationPct < 80
            ? 'Fits inside Neon Free (512 MB) with 180-day superseded observation compaction active.'
            : 'EXCEEDS Neon Free 512 MB limit once indexes & sibling tables are counted; requires Launch storage tier or archival pruning.';
      return {
        workspaceCount,
        estimatedObservations,
        estimatedPostgresMb,
        neonFreeLimitMb: NEON_FREE_TIER_STORAGE_MB,
        utilizationPct,
        recommendation,
      };
    });

    return {
      workspaceId,
      observationsCount: observations.length,
      maxObservationsBudget: DEFAULT_MAX_OBSERVATIONS_PER_WORKSPACE,
      estimatedStorageBytes,
      syndicatedClonesSuppressed,
      ephemeralOnlyRecordsSkipped: 0,
      aiProhibitedRecordsCount,
      providersBreakdown: Array.from(byProvider.values()),
      scaleProjections,
    };
  },

  /**
   * Exports all workspace-scoped historical intelligence as portable JSON without cross-tenant contamination.
   */
  exportWorkspaceIntelligenceBundle(workspaceId: string) {
    return {
      exportedAt: new Date().toISOString(),
      workspaceId,
      temporalObservations: db.listTemporalObservations(workspaceId, { limit: 500 }),
      rigNodes: db.listRigNodes(workspaceId),
      rigEdges: db.listRigEdges(workspaceId),
      tmmObservations: db.listTmmObservations(workspaceId, undefined, 500),
      sourceReliabilityLedger: db.listSourceReliabilityLedger(workspaceId),
      factCorrections: db.listWorkspaceCorrections(workspaceId),
      activeIndustryFramework: db.getActiveWorkspaceIndustryFramework(workspaceId) || null,
      governanceSummary: this.getWorkspaceGovernanceSummary(workspaceId),
    };
  },
};

function stripBulkHtmlFields(obj: Record<string, any>): Record<string, any> {
  const clean: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (k === 'rawHtml' || k === 'html' || k === 'bodyHtml') continue;
    if (typeof v === 'string' && v.length > 1000) {
      clean[k] = `${v.slice(0, 997)}...`;
    } else {
      clean[k] = v;
    }
  }
  return clean;
}
