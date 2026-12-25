import { neon } from '@neondatabase/serverless';
import { ensureNeonDnsFallbackConfigured } from './neonDnsFallback';
import { logger } from '../utils/logger';
import {
  User,
  Workspace,
  WorkspaceMember,
  ResearchJob,
  ResearchSource,
  Evidence,
  CampaignBrief,
  CampaignAsset,
  ExecutionTask,
  UserSubscription,
  BYOKKeyRecord,
  WorkspaceAIConfig,
  AIProviderType,
  CompetitiveChangeItem,
  StrategicDecision,
  ResearchSchedule,
  IntelligenceEntityNode,
  IntelligenceEdge,
  MarketObservation,
  KnowledgeGapItem,
  SourceQualityProfile,
} from '../types';
import { UserAccount, UserSession } from './store';

export class NeonDatabaseAdapter {
  private sql: ReturnType<typeof neon> | null = null;
  private isInitialized = false;
  private schemaPromise: Promise<void> | null = null;
  private lastSchemaErrorAt = 0;
  private lastErrorMessage: string | null = null;
  private lastHealthyAt = 0;

  constructor() {
    ensureNeonDnsFallbackConfigured();
    const disableNeon = process.env.RF_DISABLE_NEON === 'true';
    const dbUrl = disableNeon ? '' : (process.env.DATABASE_URL || process.env.POSTGRES_URL);
    if (dbUrl) {
      try {
        this.sql = neon(dbUrl);
        logger.info('[NEON] Connected to Neon Serverless PostgreSQL');
      } catch (err: any) {
        this.lastErrorMessage = err?.message || 'Failed to initialize Neon client';
        logger.warn('[NEON] Failed to initialize Neon client:', err.message);
      }
    } else {
      logger.info('[NEON] No DATABASE_URL found; operating in file/memory mode.');
    }
  }

  public isConfigured(): boolean {
    return Boolean(this.sql);
  }

  public isAvailable(): boolean {
    if (!this.sql) return false;
    if (!this.isInitialized && this.lastSchemaErrorAt > 0 && Date.now() - this.lastSchemaErrorAt < 1000) {
      return false;
    }
    return true;
  }

  public getDiagnostics() {
    return {
      configured: Boolean(this.sql),
      initialized: this.isInitialized,
      lastError: this.lastErrorMessage,
      lastErrorAt: this.lastSchemaErrorAt ? new Date(this.lastSchemaErrorAt).toISOString() : null,
      lastHealthyAt: this.lastHealthyAt ? new Date(this.lastHealthyAt).toISOString() : null,
    };
  }

  /**
   * Initializes PostgreSQL schema tables if they do not exist.
   */
  public async ensureSchema(): Promise<void> {
    if (!this.sql || this.isInitialized) return;
    if (process.env.RF_SKIP_AUTO_DDL === 'true') {
      this.isInitialized = true;
      return;
    }
    if (this.lastSchemaErrorAt > 0 && Date.now() - this.lastSchemaErrorAt < 1000) return;
    if (this.schemaPromise) return this.schemaPromise;

    this.schemaPromise = (async () => {
      try {
      const schemaProbe = (await this.sql`
        SELECT
          to_regclass('public.app_entities') IS NOT NULL AS core_ready,
          to_regclass('public.app_research_jobs') IS NOT NULL AS jobs_ready,
          to_regclass('public.distributed_rate_limits') IS NOT NULL AS rate_ready,
          to_regclass('public.provider_response_cache') IS NOT NULL AS cache_ready,
          to_regclass('public.monitoring_snapshots') IS NOT NULL AS mon_ready,
          has_schema_privilege(current_user, 'public', 'CREATE') AS can_create_ddl
      `) as any[];
      const probe = schemaProbe[0];
      const allRuntimeTablesPresent = Boolean(
        probe?.core_ready && probe?.jobs_ready && probe?.rate_ready && probe?.cache_ready && probe?.mon_ready
      );
      if (allRuntimeTablesPresent && process.env.RF_FORCE_AUTO_DDL !== 'true') {
        this.isInitialized = true;
        this.lastErrorMessage = null;
        this.lastHealthyAt = Date.now();
        return;
      }
      if (probe?.core_ready && !probe?.can_create_ddl) {
        this.isInitialized = true;
        this.lastErrorMessage = null;
        this.lastHealthyAt = Date.now();
        return;
      }
      await this.sql`
        CREATE TABLE IF NOT EXISTS app_users (
          id TEXT PRIMARY KEY,
          email TEXT NOT NULL,
          name TEXT NOT NULL,
          display_name TEXT,
          avatar_type TEXT,
          avatar_value TEXT,
          avatar_url TEXT,
          profile_image_url TEXT,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        )
      `;

      await this.sql`
        CREATE TABLE IF NOT EXISTS app_user_accounts (
          email TEXT PRIMARY KEY,
          id TEXT NOT NULL,
          name TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          salt TEXT NOT NULL,
          reset_token TEXT,
          reset_token_expires BIGINT,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        )
      `;

      await this.sql`
        CREATE TABLE IF NOT EXISTS app_workspaces (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          business_name TEXT,
          description TEXT,
          industry TEXT,
          target_audience TEXT,
          owner_id TEXT NOT NULL,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        )
      `;

      await this.sql`
        CREATE TABLE IF NOT EXISTS app_workspace_members (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          name TEXT NOT NULL,
          email TEXT NOT NULL,
          role TEXT NOT NULL,
          title TEXT,
          department TEXT,
          joined_at TIMESTAMPTZ DEFAULT NOW()
        )
      `;

      await this.sql`
        CREATE TABLE IF NOT EXISTS app_sessions (
          token TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          expires_at TIMESTAMPTZ NOT NULL
        )
      `;

      await this.sql`
        CREATE TABLE IF NOT EXISTS app_research_jobs (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          status TEXT NOT NULL,
          query TEXT,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW(),
          data JSONB NOT NULL
        )
      `;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_research_jobs_ws ON app_research_jobs(workspace_id)`;

      await this.sql`
        CREATE TABLE IF NOT EXISTS app_sources (
          id TEXT PRIMARY KEY,
          job_id TEXT NOT NULL,
          workspace_id TEXT NOT NULL,
          url TEXT NOT NULL,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          data JSONB NOT NULL
        )
      `;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_sources_ws ON app_sources(workspace_id)`;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_sources_job ON app_sources(job_id)`;

      await this.sql`
        CREATE TABLE IF NOT EXISTS app_evidence (
          id TEXT PRIMARY KEY,
          job_id TEXT NOT NULL,
          workspace_id TEXT NOT NULL,
          source_id TEXT,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          data JSONB NOT NULL
        )
      `;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_evidence_ws ON app_evidence(workspace_id)`;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_evidence_job ON app_evidence(job_id)`;

      await this.sql`
        CREATE TABLE IF NOT EXISTS app_campaign_briefs (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          job_id TEXT,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          data JSONB NOT NULL
        )
      `;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_campaign_briefs_ws ON app_campaign_briefs(workspace_id)`;

      await this.sql`
        CREATE TABLE IF NOT EXISTS app_campaign_assets (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          brief_id TEXT,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          data JSONB NOT NULL
        )
      `;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_campaign_assets_ws ON app_campaign_assets(workspace_id)`;

      await this.sql`
        CREATE TABLE IF NOT EXISTS app_execution_tasks (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          status TEXT NOT NULL,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          data JSONB NOT NULL
        )
      `;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_execution_tasks_ws ON app_execution_tasks(workspace_id)`;

      await this.sql`
        CREATE TABLE IF NOT EXISTS app_user_subscriptions (
          user_id TEXT PRIMARY KEY,
          plan TEXT NOT NULL,
          status TEXT NOT NULL,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW(),
          data JSONB NOT NULL
        )
      `;

      await this.sql`
        CREATE TABLE IF NOT EXISTS app_byok_keys (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          provider TEXT NOT NULL,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          data JSONB NOT NULL
        )
      `;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_byok_keys_ws ON app_byok_keys(workspace_id)`;

      await this.sql`
        CREATE TABLE IF NOT EXISTS app_workspace_ai_configs (
          workspace_id TEXT PRIMARY KEY,
          updated_at TIMESTAMPTZ DEFAULT NOW(),
          data JSONB NOT NULL
        )
      `;

      await this.sql`
        CREATE TABLE IF NOT EXISTS app_change_radar (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          significance TEXT,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          data JSONB NOT NULL
        )
      `;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_change_radar_ws ON app_change_radar(workspace_id)`;

      await this.sql`
        CREATE TABLE IF NOT EXISTS app_strategic_decisions (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          status TEXT,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          data JSONB NOT NULL
        )
      `;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_strategic_decisions_ws ON app_strategic_decisions(workspace_id)`;

      await this.sql`
        CREATE TABLE IF NOT EXISTS app_schedules (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          data JSONB NOT NULL
        )
      `;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_schedules_ws ON app_schedules(workspace_id)`;

      await this.sql`
        CREATE TABLE IF NOT EXISTS app_entities (
          collection TEXT NOT NULL,
          id TEXT NOT NULL,
          workspace_id TEXT,
          updated_at TIMESTAMPTZ DEFAULT NOW(),
          deleted BOOLEAN DEFAULT FALSE,
          data JSONB NOT NULL,
          PRIMARY KEY (collection, id)
        )
      `;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_app_entities_updated ON app_entities(updated_at)`;

      // Ensure missing columns exist on existing tables if created prior to avatar customization
      await this.sql`ALTER TABLE app_users ADD COLUMN IF NOT EXISTS display_name TEXT`;
      await this.sql`ALTER TABLE app_users ADD COLUMN IF NOT EXISTS avatar_type TEXT`;
      await this.sql`ALTER TABLE app_users ADD COLUMN IF NOT EXISTS avatar_value TEXT`;
      await this.sql`ALTER TABLE app_users ADD COLUMN IF NOT EXISTS avatar_url TEXT`;
      await this.sql`ALTER TABLE app_users ADD COLUMN IF NOT EXISTS profile_image_url TEXT`;
      await this.sql`ALTER TABLE app_users ADD COLUMN IF NOT EXISTS role TEXT DEFAULT 'USER'`;
      await this.sql`ALTER TABLE app_users ADD COLUMN IF NOT EXISTS is_founder BOOLEAN DEFAULT FALSE`;
      await this.sql`ALTER TABLE app_users ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'ACTIVE'`;
      await this.sql`ALTER TABLE app_users ADD COLUMN IF NOT EXISTS auth_provider TEXT`;
      await this.sql`ALTER TABLE app_users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT FALSE`;
      await this.sql`ALTER TABLE app_users ADD COLUMN IF NOT EXISTS oauth_sub TEXT`;

      await this.sql`ALTER TABLE app_user_accounts ADD COLUMN IF NOT EXISTS display_name TEXT`;
      await this.sql`ALTER TABLE app_user_accounts ADD COLUMN IF NOT EXISTS avatar_type TEXT`;
      await this.sql`ALTER TABLE app_user_accounts ADD COLUMN IF NOT EXISTS avatar_value TEXT`;
      await this.sql`ALTER TABLE app_user_accounts ADD COLUMN IF NOT EXISTS avatar_url TEXT`;
      await this.sql`ALTER TABLE app_user_accounts ADD COLUMN IF NOT EXISTS profile_image_url TEXT`;
      await this.sql`ALTER TABLE app_user_accounts ADD COLUMN IF NOT EXISTS email_verified BOOLEAN DEFAULT FALSE`;
      await this.sql`ALTER TABLE app_user_accounts ADD COLUMN IF NOT EXISTS verification_token TEXT`;
      await this.sql`ALTER TABLE app_user_accounts ADD COLUMN IF NOT EXISTS verification_token_expires BIGINT`;
      await this.sql`ALTER TABLE app_user_accounts ADD COLUMN IF NOT EXISTS oauth_sub TEXT`;

      await this.sql`CREATE INDEX IF NOT EXISTS idx_members_ws ON app_workspace_members(workspace_id)`;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_sessions_user ON app_sessions(user_id, expires_at)`;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_app_entities_ws_col ON app_entities(workspace_id, collection)`;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_app_entities_ws_active_updated ON app_entities(workspace_id, updated_at DESC) WHERE deleted = FALSE`;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_research_jobs_ws_status ON app_research_jobs(workspace_id, status)`;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_research_jobs_ws_created ON app_research_jobs(workspace_id, created_at DESC)`;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_evidence_ws_job ON app_evidence(workspace_id, job_id)`;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_tasks_ws_status_created ON app_execution_tasks(workspace_id, status, created_at DESC)`;

      await this.sql`ALTER TABLE app_workspace_members ADD COLUMN IF NOT EXISTS avatar_type TEXT`;
      await this.sql`ALTER TABLE app_workspace_members ADD COLUMN IF NOT EXISTS avatar_value TEXT`;
      await this.sql`ALTER TABLE app_workspace_members ADD COLUMN IF NOT EXISTS avatar_url TEXT`;

      // Proprietary Moat Tables: ResearchFlow Intelligence Graph (RIG), Temporal Market Memory (TMM), Evidence Intelligence (EIE)
      await this.sql`
        CREATE TABLE IF NOT EXISTS rig_nodes (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          entity_type TEXT NOT NULL,
          canonical_key TEXT NOT NULL,
          label TEXT NOT NULL,
          confidence_score DOUBLE PRECISION DEFAULT 50,
          updated_at TIMESTAMPTZ DEFAULT NOW(),
          deleted BOOLEAN DEFAULT FALSE,
          data JSONB NOT NULL
        )
      `;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_rig_nodes_ws_key ON rig_nodes(workspace_id, entity_type, canonical_key)`;

      await this.sql`
        CREATE TABLE IF NOT EXISTS rig_edges (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          source_node_id TEXT NOT NULL,
          target_node_id TEXT NOT NULL,
          relation_type TEXT NOT NULL,
          updated_at TIMESTAMPTZ DEFAULT NOW(),
          deleted BOOLEAN DEFAULT FALSE,
          data JSONB NOT NULL
        )
      `;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_rig_edges_ws_src_tgt ON rig_edges(workspace_id, source_node_id, target_node_id)`;

      await this.sql`
        CREATE TABLE IF NOT EXISTS tmm_observations (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          entity_node_id TEXT NOT NULL,
          field_changed TEXT NOT NULL,
          recorded_at TIMESTAMPTZ DEFAULT NOW(),
          data JSONB NOT NULL
        )
      `;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_tmm_obs_ws_entity ON tmm_observations(workspace_id, entity_node_id, recorded_at DESC)`;

      await this.sql`
        CREATE TABLE IF NOT EXISTS eie_knowledge_gaps (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          status TEXT NOT NULL,
          updated_at TIMESTAMPTZ DEFAULT NOW(),
          data JSONB NOT NULL
        )
      `;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_eie_gaps_ws ON eie_knowledge_gaps(workspace_id, status)`;

      await this.sql`
        CREATE TABLE IF NOT EXISTS eie_source_profiles (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          domain TEXT NOT NULL,
          updated_at TIMESTAMPTZ DEFAULT NOW(),
          data JSONB NOT NULL
        )
      `;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_eie_sources_ws ON eie_source_profiles(workspace_id, domain)`;

      // Tenant-scoped PostgreSQL Row-Level Security (RLS) across workspace-owned tables
      const rlsTables = [
        'app_research_jobs',
        'app_sources',
        'app_evidence',
        'app_campaign_briefs',
        'app_campaign_assets',
        'app_execution_tasks',
        'app_byok_keys',
        'app_workspace_ai_configs',
        'app_change_radar',
        'app_strategic_decisions',
        'app_schedules',
        'rig_nodes',
        'rig_edges',
        'tmm_observations',
        'eie_knowledge_gaps',
        'eie_source_profiles',
        'free_provider_usage_log',
        'monitoring_snapshots',
        'user_documents_index',
      ];

      await this.sql`
        CREATE TABLE IF NOT EXISTS free_provider_registry (
          provider_id TEXT PRIMARY KEY,
          display_name TEXT NOT NULL,
          category TEXT NOT NULL,
          protocol TEXT NOT NULL,
          priority TEXT NOT NULL,
          approval_status TEXT NOT NULL,
          commercial_license TEXT NOT NULL,
          attribution_required BOOLEAN NOT NULL DEFAULT TRUE,
          credit_card_required BOOLEAN NOT NULL DEFAULT FALSE,
          base_url TEXT NOT NULL,
          mcp_tool_schema_sha256 TEXT,
          enabled BOOLEAN NOT NULL DEFAULT FALSE,
          last_health_status TEXT DEFAULT 'UNCHECKED',
          last_checked_at TIMESTAMPTZ,
          last_error TEXT,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;

      await this.sql`
        CREATE TABLE IF NOT EXISTS free_provider_quotas (
          provider_id TEXT NOT NULL,
          scope_key TEXT NOT NULL DEFAULT 'GLOBAL',
          window_type TEXT NOT NULL,
          window_start TIMESTAMPTZ NOT NULL,
          requests_used INTEGER NOT NULL DEFAULT 0,
          quota_limit INTEGER NOT NULL,
          units_used INTEGER NOT NULL DEFAULT 0,
          units_limit INTEGER,
          backoff_until TIMESTAMPTZ,
          last_request_at TIMESTAMPTZ,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          PRIMARY KEY (provider_id, scope_key, window_type)
        )
      `;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_free_quotas_backoff ON free_provider_quotas(provider_id, backoff_until)`;

      await this.sql`
        CREATE TABLE IF NOT EXISTS free_provider_usage_log (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          user_id TEXT,
          research_job_id TEXT,
          provider_id TEXT NOT NULL,
          cached BOOLEAN NOT NULL DEFAULT FALSE,
          success BOOLEAN NOT NULL DEFAULT TRUE,
          quota_units INTEGER NOT NULL DEFAULT 1,
          estimated_cost_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
          latency_ms INTEGER DEFAULT 0,
          error_code TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_free_usage_ws ON free_provider_usage_log(workspace_id, created_at DESC)`;

      await this.sql`
        CREATE TABLE IF NOT EXISTS provider_response_cache (
          cache_key TEXT PRIMARY KEY,
          provider_id TEXT NOT NULL,
          workspace_scope TEXT NOT NULL DEFAULT 'PUBLIC',
          request_url TEXT NOT NULL,
          etag TEXT,
          last_modified_header TEXT,
          license_tag TEXT NOT NULL,
          attribution_text TEXT,
          payload_json JSONB NOT NULL,
          payload_bytes INTEGER NOT NULL,
          negative BOOLEAN NOT NULL DEFAULT FALSE,
          fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          expires_at TIMESTAMPTZ NOT NULL
        )
      `;
      await this.sql`ALTER TABLE IF EXISTS provider_response_cache ADD COLUMN IF NOT EXISTS negative BOOLEAN NOT NULL DEFAULT FALSE`;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_provider_cache_expires ON provider_response_cache(expires_at)`;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_provider_cache_scope ON provider_response_cache(workspace_scope, provider_id)`;

      await this.sql`
        CREATE TABLE IF NOT EXISTS monitoring_snapshots (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          target_entity_id TEXT NOT NULL,
          provider_id TEXT NOT NULL,
          source_url TEXT NOT NULL,
          content_sha256 TEXT NOT NULL,
          normalized_summary TEXT NOT NULL,
          diff_status TEXT NOT NULL,
          diff_payload JSONB,
          fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_mon_snap_ws_entity ON monitoring_snapshots(workspace_id, target_entity_id, fetched_at DESC)`;

      await this.sql`
        CREATE TABLE IF NOT EXISTS user_documents_index (
          id TEXT PRIMARY KEY,
          workspace_id TEXT NOT NULL,
          file_name TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          byte_size INTEGER NOT NULL,
          content_sha256 TEXT NOT NULL,
          parser_engine TEXT NOT NULL,
          chunk_count INTEGER NOT NULL DEFAULT 0,
          extracted_summary TEXT,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          expires_at TIMESTAMPTZ
        )
      `;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_user_docs_ws ON user_documents_index(workspace_id, created_at DESC)`;

      await this.sql`
        CREATE TABLE IF NOT EXISTS distributed_rate_limits (
          bucket_key TEXT PRIMARY KEY,
          request_count INTEGER NOT NULL DEFAULT 1,
          reset_at TIMESTAMPTZ NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await this.sql`CREATE INDEX IF NOT EXISTS idx_dist_rl_reset ON distributed_rate_limits(reset_at)`;

      try {
        await this.sql.query(`ALTER TABLE app_entities ENABLE ROW LEVEL SECURITY`);
        await this.sql.query(`ALTER TABLE app_entities FORCE ROW LEVEL SECURITY`);
        await this.sql.query(`DROP POLICY IF EXISTS tenant_ws_isolation ON app_entities`);
        await this.sql.query(`DROP POLICY IF EXISTS tenant_ws_isolation_app_entities ON app_entities`);
        await this.sql.query(`
          CREATE POLICY tenant_ws_isolation_app_entities ON app_entities
          USING (
            workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')
            OR current_setting('app.rls_mode', true) = 'system_sync'
          )
          WITH CHECK (
            workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')
            OR current_setting('app.rls_mode', true) = 'system_sync'
          )
        `);
        await this.sql.query(`ALTER TABLE provider_response_cache ENABLE ROW LEVEL SECURITY`);
        await this.sql.query(`ALTER TABLE provider_response_cache FORCE ROW LEVEL SECURITY`);
        await this.sql.query(`DROP POLICY IF EXISTS tenant_ws_isolation ON provider_response_cache`);
        await this.sql.query(`DROP POLICY IF EXISTS tenant_ws_isolation_provider_cache ON provider_response_cache`);
        await this.sql.query(`
          CREATE POLICY tenant_ws_isolation_provider_cache ON provider_response_cache
          USING (
            current_setting('app.rls_mode', true) = 'system_sync'
            OR workspace_scope = 'PUBLIC'
            OR workspace_scope = NULLIF(current_setting('app.current_workspace_id', true), '')
          )
          WITH CHECK (
            current_setting('app.rls_mode', true) = 'system_sync'
            OR workspace_scope = NULLIF(current_setting('app.current_workspace_id', true), '')
          )
        `);
      } catch (rlsErr: any) {
        logger.warn(`[NEON] RLS policy setup warning on app_entities/cache: ${rlsErr?.message || rlsErr}`);
      }
      for (const tbl of rlsTables) {
        const policySuffix: Record<string, string> = {
          free_provider_usage_log: 'tenant_ws_isolation_free_usage',
          monitoring_snapshots: 'tenant_ws_isolation_mon_snap',
          user_documents_index: 'tenant_ws_isolation_user_docs',
        };
        const policyName = policySuffix[tbl] || 'tenant_ws_isolation';
        try {
          await this.sql.query(`ALTER TABLE ${tbl} ENABLE ROW LEVEL SECURITY`);
          await this.sql.query(`ALTER TABLE ${tbl} FORCE ROW LEVEL SECURITY`);
          await this.sql.query(`DROP POLICY IF EXISTS tenant_ws_isolation ON ${tbl}`);
          if (policySuffix[tbl]) {
            await this.sql.query(`DROP POLICY IF EXISTS ${policyName} ON ${tbl}`);
          }
          await this.sql.query(`
            CREATE POLICY ${policyName} ON ${tbl}
            USING (
              workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')
              OR current_setting('app.rls_mode', true) = 'system_sync'
            )
            WITH CHECK (
              workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')
              OR current_setting('app.rls_mode', true) = 'system_sync'
            )
          `);
        } catch (rlsErr: any) {
          logger.warn(`[NEON] RLS policy setup warning on ${tbl}: ${rlsErr?.message || rlsErr}`);
        }
      }

      this.isInitialized = true;
      this.lastErrorMessage = null;
      this.lastHealthyAt = Date.now();
      logger.info('[NEON] PostgreSQL schema initialized successfully.');
    } catch (err: any) {
      logger.warn('[NEON] Error initializing PostgreSQL schema:', err.message);
      this.lastErrorMessage = err?.message || 'Schema initialization failed';
      this.lastSchemaErrorAt = Date.now();
      this.schemaPromise = null;
      throw err;
    }
  })();

  return this.schemaPromise;
}

  /**
   * Loads all persistent user and account records from Neon Postgres into memory.
   */
  public async loadInitialRecords(): Promise<{
    users: User[];
    accounts: UserAccount[];
    workspaces: Workspace[];
    members: WorkspaceMember[];
  }> {
    if (!this.sql) return { users: [], accounts: [], workspaces: [], members: [] };

    try {
      await this.ensureSchema();

      const [usersRows, accountsRows, workspacesRows, membersRows] = (await Promise.all([
        this.sql`SELECT * FROM app_users`,
        this.sql`SELECT * FROM app_user_accounts`,
        this.sql`SELECT * FROM app_workspaces`,
        this.sql`SELECT * FROM app_workspace_members`,
      ])) as [any[], any[], any[], any[]];

      const users: User[] = usersRows.map((r: any) => ({
        id: r.id,
        email: r.email,
        name: r.name,
        displayName: r.display_name || r.name,
        avatarType: r.avatar_type || 'INITIALS',
        avatarValue: r.avatar_value || '',
        avatarUrl: r.avatar_url || '',
        profileImageUrl: r.profile_image_url || '',
        role: r.role || 'USER',
        isFounder: Boolean(r.is_founder),
        status: r.status || 'ACTIVE',
        authProvider: r.auth_provider || 'PASSWORD',
        emailVerified: Boolean(r.email_verified),
        oauthSub: r.oauth_sub || undefined,
        createdAt: new Date(r.created_at).toISOString(),
        updatedAt: new Date(r.updated_at).toISOString(),
      }));

      const accounts: UserAccount[] = accountsRows.map((r: any) => ({
        id: r.id,
        email: r.email,
        name: r.name,
        displayName: r.display_name || r.name,
        avatarType: r.avatar_type || 'INITIALS',
        avatarValue: r.avatar_value || '',
        avatarUrl: r.avatar_url || '',
        profileImageUrl: r.profile_image_url || '',
        passwordHash: r.password_hash,
        salt: r.salt,
        emailVerified: Boolean(r.email_verified),
        emailVerificationToken: r.verification_token || undefined,
        emailVerificationExpires: r.verification_token_expires ? Number(r.verification_token_expires) : undefined,
        oauthSub: r.oauth_sub || undefined,
        resetToken: r.reset_token || undefined,
        resetTokenExpires: r.reset_token_expires ? Number(r.reset_token_expires) : undefined,
        createdAt: new Date(r.created_at).toISOString(),
        updatedAt: new Date(r.updated_at).toISOString(),
      }));

      const workspaces: Workspace[] = workspacesRows.map((r: any) => ({
        id: r.id,
        name: r.name,
        businessName: r.business_name,
        description: r.description,
        industry: r.industry,
        targetAudience: r.target_audience,
        ownerId: r.owner_id,
        createdAt: new Date(r.created_at).toISOString(),
        updatedAt: new Date(r.updated_at).toISOString(),
      }));

      const members: WorkspaceMember[] = membersRows.map((r: any) => ({
        id: r.id,
        workspaceId: r.workspace_id,
        name: r.name,
        email: r.email,
        role: r.role,
        title: r.title,
        department: r.department,
        joinedAt: new Date(r.joined_at).toISOString(),
      }));

      this.lastHealthyAt = Date.now();
      this.lastErrorMessage = null;
      logger.info(`[NEON] Loaded ${users.length} users and ${workspaces.length} workspaces from Postgres.`);
      return { users, accounts, workspaces, members };
    } catch (err: any) {
      this.lastErrorMessage = err?.message || 'Failed to query initial records';
      this.lastSchemaErrorAt = Date.now();
      logger.warn('[NEON] Failed to fetch initial records from Postgres:', err.message);
      throw err;
    }
  }

  /**
   * Persists a user and user account record to Neon Postgres.
   */
  public async saveUserAndAccount(user: User, account: UserAccount): Promise<void> {
    if (!this.sql) return;

    try {
      await this.ensureSchema();
      await this.sql.transaction([
        this.sql`
          INSERT INTO app_users (id, email, name, display_name, avatar_type, avatar_value, avatar_url, profile_image_url, role, is_founder, status, auth_provider, email_verified, oauth_sub, created_at, updated_at)
          VALUES (${user.id}, ${user.email}, ${user.name}, ${user.displayName || user.name}, ${user.avatarType || 'INITIALS'}, ${user.avatarValue || ''}, ${user.avatarUrl || ''}, ${user.profileImageUrl || ''}, ${user.role || 'USER'}, ${Boolean(user.isFounder)}, ${user.status || 'ACTIVE'}, ${user.authProvider || 'PASSWORD'}, ${Boolean(user.emailVerified)}, ${user.oauthSub || null}, ${user.createdAt}, ${user.updatedAt || user.createdAt})
          ON CONFLICT (id) DO UPDATE SET
            email = EXCLUDED.email,
            name = EXCLUDED.name,
            display_name = EXCLUDED.display_name,
            avatar_type = EXCLUDED.avatar_type,
            avatar_value = EXCLUDED.avatar_value,
            avatar_url = EXCLUDED.avatar_url,
            profile_image_url = EXCLUDED.profile_image_url,
            role = EXCLUDED.role,
            is_founder = EXCLUDED.is_founder,
            status = EXCLUDED.status,
            auth_provider = COALESCE(EXCLUDED.auth_provider, app_users.auth_provider),
            email_verified = (app_users.email_verified OR EXCLUDED.email_verified),
            oauth_sub = COALESCE(EXCLUDED.oauth_sub, app_users.oauth_sub),
            updated_at = NOW()
        `,
        this.sql`
          INSERT INTO app_user_accounts (email, id, name, display_name, avatar_type, avatar_value, avatar_url, profile_image_url, password_hash, salt, reset_token, reset_token_expires, email_verified, verification_token, verification_token_expires, oauth_sub, created_at, updated_at)
          VALUES (${account.email.toLowerCase().trim()}, ${account.id}, ${account.name}, ${account.displayName || user.displayName || account.name}, ${account.avatarType || user.avatarType || 'INITIALS'}, ${account.avatarValue || user.avatarValue || ''}, ${account.avatarUrl || user.avatarUrl || ''}, ${account.profileImageUrl || user.profileImageUrl || ''}, ${account.passwordHash}, ${account.salt}, ${account.resetToken || null}, ${account.resetTokenExpires || null}, ${Boolean(account.emailVerified ?? user.emailVerified)}, ${account.emailVerificationToken || null}, ${account.emailVerificationExpires || null}, ${account.oauthSub || user.oauthSub || null}, ${account.createdAt}, ${account.updatedAt || account.createdAt})
          ON CONFLICT (email) DO UPDATE SET
            password_hash = EXCLUDED.password_hash,
            salt = EXCLUDED.salt,
            reset_token = EXCLUDED.reset_token,
            reset_token_expires = EXCLUDED.reset_token_expires,
            email_verified = (app_user_accounts.email_verified OR EXCLUDED.email_verified),
            verification_token = EXCLUDED.verification_token,
            verification_token_expires = EXCLUDED.verification_token_expires,
            oauth_sub = COALESCE(EXCLUDED.oauth_sub, app_user_accounts.oauth_sub),
            name = EXCLUDED.name,
            display_name = EXCLUDED.display_name,
            avatar_type = EXCLUDED.avatar_type,
            avatar_value = EXCLUDED.avatar_value,
            avatar_url = EXCLUDED.avatar_url,
            profile_image_url = EXCLUDED.profile_image_url,
            updated_at = NOW()
        `,
      ]);
    } catch (err: any) {
      logger.warn('[NEON] Failed to save user and account to Postgres:', err.message);
    }
  }

  /**
   * Persists user updates directly to Neon Postgres.
   */
  public async saveUser(user: User): Promise<void> {
    if (!this.sql) return;

    try {
      await this.ensureSchema();
      await this.sql`
        INSERT INTO app_users (id, email, name, display_name, avatar_type, avatar_value, avatar_url, profile_image_url, role, is_founder, status, auth_provider, email_verified, oauth_sub, created_at, updated_at)
        VALUES (${user.id}, ${user.email}, ${user.name}, ${user.displayName || user.name}, ${user.avatarType || 'INITIALS'}, ${user.avatarValue || ''}, ${user.avatarUrl || ''}, ${user.profileImageUrl || ''}, ${user.role || 'USER'}, ${Boolean(user.isFounder)}, ${user.status || 'ACTIVE'}, ${user.authProvider || 'PASSWORD'}, ${Boolean(user.emailVerified)}, ${user.oauthSub || null}, ${user.createdAt}, ${user.updatedAt || user.createdAt})
        ON CONFLICT (id) DO UPDATE SET
          email = EXCLUDED.email,
          name = EXCLUDED.name,
          display_name = EXCLUDED.display_name,
          avatar_type = EXCLUDED.avatar_type,
          avatar_value = EXCLUDED.avatar_value,
          avatar_url = EXCLUDED.avatar_url,
          profile_image_url = EXCLUDED.profile_image_url,
          role = EXCLUDED.role,
          is_founder = EXCLUDED.is_founder,
          status = EXCLUDED.status,
          auth_provider = COALESCE(EXCLUDED.auth_provider, app_users.auth_provider),
          email_verified = (app_users.email_verified OR EXCLUDED.email_verified),
          oauth_sub = COALESCE(EXCLUDED.oauth_sub, app_users.oauth_sub),
          updated_at = NOW()
      `;

      await this.sql`
        UPDATE app_user_accounts
        SET name = ${user.name},
            display_name = ${user.displayName || user.name},
            avatar_type = ${user.avatarType || 'INITIALS'},
            avatar_value = ${user.avatarValue || ''},
            avatar_url = ${user.avatarUrl || ''},
            profile_image_url = ${user.profileImageUrl || ''},
            updated_at = NOW()
        WHERE LOWER(TRIM(email)) = ${user.email.toLowerCase().trim()} OR id = ${user.id}
      `;
    } catch (err: any) {
      logger.warn('[NEON] Failed to save user to Postgres:', err.message);
    }
  }

  /**
   * Updates an account's password hash and salt in Neon Postgres.
   */
  public async updateAccountPassword(email: string, passwordHash: string, salt: string): Promise<void> {
    if (!this.sql) return;

    try {
      await this.ensureSchema();
      await this.sql`
        UPDATE app_user_accounts
        SET password_hash = ${passwordHash},
            salt = ${salt},
            reset_token = NULL,
            reset_token_expires = NULL,
            updated_at = NOW()
        WHERE email = ${email.toLowerCase().trim()}
      `;
    } catch (err: any) {
      logger.warn('[NEON] Failed to update password in Postgres:', err.message);
    }
  }

  /**
   * Updates a password reset token in Neon Postgres.
   */
  public async saveResetToken(email: string, token: string, expiresAt: number): Promise<void> {
    if (!this.sql) return;

    try {
      await this.ensureSchema();
      await this.sql`
        UPDATE app_user_accounts
        SET reset_token = ${token},
            reset_token_expires = ${expiresAt},
            updated_at = NOW()
        WHERE email = ${email.toLowerCase().trim()}
      `;
    } catch (err: any) {
      logger.warn('[NEON] Failed to save reset token to Postgres:', err.message);
    }
  }

  /**
   * Persists a workspace to Neon Postgres.
   */
  public async saveWorkspace(ws: Workspace): Promise<void> {
    if (!this.sql) return;

    try {
      await this.ensureSchema();
      await this.sql`
        INSERT INTO app_workspaces (id, name, business_name, description, industry, target_audience, owner_id, created_at, updated_at)
        VALUES (${ws.id}, ${ws.name}, ${ws.businessName || ''}, ${ws.description || ''}, ${ws.industry || ''}, ${ws.targetAudience || ''}, ${ws.ownerId}, ${ws.createdAt}, ${ws.updatedAt || ws.createdAt})
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          business_name = EXCLUDED.business_name,
          description = EXCLUDED.description,
          industry = EXCLUDED.industry,
          target_audience = EXCLUDED.target_audience,
          updated_at = COALESCE(EXCLUDED.updated_at, NOW())
      `;
    } catch (err: any) {
      logger.warn('[NEON] Failed to save workspace to Postgres:', err.message);
    }
  }

  /**
   * Persists a workspace member to Neon Postgres.
   */
  public async saveMember(m: WorkspaceMember): Promise<void> {
    if (!this.sql) return;

    try {
      await this.ensureSchema();
      await this.sql`
        INSERT INTO app_workspace_members (id, workspace_id, name, email, role, title, department, joined_at)
        VALUES (${m.id}, ${m.workspaceId}, ${m.name}, ${m.email}, ${m.role}, ${m.title || ''}, ${m.department || ''}, ${m.joinedAt})
        ON CONFLICT (id) DO UPDATE SET
          name = EXCLUDED.name,
          email = EXCLUDED.email,
          role = EXCLUDED.role,
          title = EXCLUDED.title,
          department = EXCLUDED.department
      `;
    } catch (err: any) {
      logger.warn('[NEON] Failed to save member to Postgres:', err.message);
    }
  }

  /**
   * Fetches a single user account and user by email from Neon Postgres.
   */
  public async getUserAccountByEmail(email: string): Promise<{ user?: User; account?: UserAccount } | null> {
    if (!this.sql) return null;
    try {
      await this.ensureSchema();
      const normalizedEmail = email.toLowerCase().trim();
      const rows = (await this.sql`
        SELECT
          a.*,
          u.id AS u_id,
          u.email AS u_email,
          u.name AS u_name,
          u.display_name AS u_display_name,
          u.avatar_type AS u_avatar_type,
          u.avatar_value AS u_avatar_value,
          u.avatar_url AS u_avatar_url,
          u.profile_image_url AS u_profile_image_url,
          u.role AS u_role,
          u.is_founder AS u_is_founder,
          u.status AS u_status,
          u.auth_provider AS u_auth_provider,
          u.email_verified AS u_email_verified,
          u.oauth_sub AS u_oauth_sub,
          u.created_at AS u_created_at,
          u.updated_at AS u_updated_at
        FROM app_user_accounts a
        LEFT JOIN app_users u ON u.id = a.id
        WHERE a.email = ${normalizedEmail}
        LIMIT 1
      `) as any[];
      if (!rows || rows.length === 0) return null;
      const accRow = rows[0];
      const account: UserAccount = {
        id: accRow.id,
        email: accRow.email,
        name: accRow.name,
        displayName: accRow.display_name || accRow.name,
        avatarType: accRow.avatar_type || 'INITIALS',
        avatarValue: accRow.avatar_value || '',
        avatarUrl: accRow.avatar_url || '',
        profileImageUrl: accRow.profile_image_url || '',
        passwordHash: accRow.password_hash,
        salt: accRow.salt,
        emailVerified: Boolean(accRow.email_verified),
        oauthSub: accRow.oauth_sub || undefined,
        resetToken: accRow.reset_token || undefined,
        resetTokenExpires: accRow.reset_token_expires ? Number(accRow.reset_token_expires) : undefined,
        createdAt: new Date(accRow.created_at).toISOString(),
        updatedAt: new Date(accRow.updated_at).toISOString(),
      };

      let user: User | undefined;
      if (accRow.u_id) {
        user = {
          id: accRow.u_id,
          email: accRow.u_email,
          name: accRow.u_name,
          displayName: accRow.u_display_name || account.displayName || accRow.u_name,
          avatarType: accRow.u_avatar_type || account.avatarType || 'INITIALS',
          avatarValue: accRow.u_avatar_value || account.avatarValue || '',
          avatarUrl: accRow.u_avatar_url || account.avatarUrl || '',
          profileImageUrl: accRow.u_profile_image_url || account.profileImageUrl || '',
          role: accRow.u_role || 'USER',
          isFounder: Boolean(accRow.u_is_founder),
          status: accRow.u_status || 'ACTIVE',
          authProvider: accRow.u_auth_provider || 'PASSWORD',
          emailVerified: Boolean(accRow.u_email_verified ?? account.emailVerified),
          oauthSub: accRow.u_oauth_sub || account.oauthSub || undefined,
          createdAt: new Date(accRow.u_created_at).toISOString(),
          updatedAt: new Date(accRow.u_updated_at).toISOString(),
        };
      }
      return { user, account };
    } catch (err: any) {
      logger.warn('[NEON] Failed to fetch account by email from Postgres:', err.message);
      return null;
    }
  }

  /**
   * Fetches account by password reset token.
   */
  public async getAccountByResetToken(token: string): Promise<{ user?: User; account?: UserAccount } | null> {
    if (!this.sql) return null;
    try {
      await this.ensureSchema();
      const accounts = (await this.sql`
        SELECT * FROM app_user_accounts WHERE reset_token = ${token.trim()} LIMIT 1
      `) as any[];
      if (!accounts || accounts.length === 0) return null;
      const accRow = accounts[0];
      const account: UserAccount = {
        id: accRow.id,
        email: accRow.email,
        name: accRow.name,
        displayName: accRow.display_name || accRow.name,
        avatarType: accRow.avatar_type || 'INITIALS',
        avatarValue: accRow.avatar_value || '',
        avatarUrl: accRow.avatar_url || '',
        profileImageUrl: accRow.profile_image_url || '',
        passwordHash: accRow.password_hash,
        salt: accRow.salt,
        emailVerified: Boolean(accRow.email_verified),
        oauthSub: accRow.oauth_sub || undefined,
        resetToken: accRow.reset_token || undefined,
        resetTokenExpires: accRow.reset_token_expires ? Number(accRow.reset_token_expires) : undefined,
        createdAt: new Date(accRow.created_at).toISOString(),
        updatedAt: new Date(accRow.updated_at).toISOString(),
      };

      const users = (await this.sql`
        SELECT * FROM app_users WHERE id = ${account.id} LIMIT 1
      `) as any[];
      let user: User | undefined;
      if (users && users.length > 0) {
        const uRow = users[0];
        user = {
          id: uRow.id,
          email: uRow.email,
          name: uRow.name,
          displayName: uRow.display_name || account.displayName || uRow.name,
          avatarType: uRow.avatar_type || account.avatarType || 'INITIALS',
          avatarValue: uRow.avatar_value || account.avatarValue || '',
          avatarUrl: uRow.avatar_url || account.avatarUrl || '',
          profileImageUrl: uRow.profile_image_url || account.profileImageUrl || '',
          role: uRow.role || 'USER',
          isFounder: Boolean(uRow.is_founder),
          status: uRow.status || 'ACTIVE',
          authProvider: uRow.auth_provider || 'PASSWORD',
          emailVerified: Boolean(uRow.email_verified ?? account.emailVerified),
          oauthSub: uRow.oauth_sub || account.oauthSub || undefined,
          createdAt: new Date(uRow.created_at).toISOString(),
          updatedAt: new Date(uRow.updated_at).toISOString(),
        };
      }
      return { user, account };
    } catch (err: any) {
      logger.warn('[NEON] Failed to fetch account by reset token from Postgres:', err.message);
      return null;
    }
  }

  /**
   * Fetches workspaces and members for a given user.
   */
  public async getWorkspacesAndMembersForUser(userId: string): Promise<{ workspaces: Workspace[]; members: WorkspaceMember[] }> {
    if (!this.sql) return { workspaces: [], members: [] };
    try {
      await this.ensureSchema();
      const [wsRows, memRows] = (await Promise.all([
        this.sql`SELECT * FROM app_workspaces WHERE owner_id = ${userId}`,
        this.sql`SELECT * FROM app_workspace_members WHERE workspace_id IN (SELECT id FROM app_workspaces WHERE owner_id = ${userId})`,
      ])) as [any[], any[]];

      const workspaces: Workspace[] = wsRows.map((r: any) => ({
        id: r.id,
        name: r.name,
        businessName: r.business_name,
        description: r.description,
        industry: r.industry,
        targetAudience: r.target_audience,
        ownerId: r.owner_id,
        createdAt: new Date(r.created_at).toISOString(),
        updatedAt: new Date(r.updated_at).toISOString(),
      }));

      const members: WorkspaceMember[] = memRows.map((r: any) => ({
        id: r.id,
        workspaceId: r.workspace_id,
        name: r.name,
        email: r.email,
        role: r.role,
        title: r.title,
        department: r.department,
        joinedAt: new Date(r.joined_at).toISOString(),
      }));

      return { workspaces, members };
    } catch (err: any) {
      logger.warn('[NEON] Failed to fetch workspaces for user from Postgres:', err.message);
      return { workspaces: [], members: [] };
    }
  }

  private requireWsId(workspaceId: string | undefined, op: string): string {
    const clean = (workspaceId || '').trim();
    if (!clean) {
      throw new Error(`[NEON] Tenant safety violation: missing workspaceId on ${op}`);
    }
    return clean;
  }

  public async saveSession(token: string, userId: string, expiresAt: string): Promise<void> {
    if (!this.sql) return;
    try {
      await this.ensureSchema();
      await this.sql`
        INSERT INTO app_sessions (token, user_id, created_at, expires_at)
        VALUES (${token}, ${userId}, NOW(), ${expiresAt}::timestamptz)
        ON CONFLICT (token) DO UPDATE SET expires_at = EXCLUDED.expires_at
      `;
    } catch (err: any) {
      logger.warn('[NEON] Failed to save session:', err.message);
    }
  }

  public async revokeSession(token: string): Promise<void> {
    if (!this.sql) return;
    try {
      await this.ensureSchema();
      await this.sql`DELETE FROM app_sessions WHERE token = ${token}`;
    } catch (err: any) {
      logger.warn('[NEON] Failed to revoke session:', err.message);
    }
  }

  /**
   * Persists a research job to Neon Postgres with strict workspace RLS scoping.
   */
  public async saveResearchJob(job: ResearchJob): Promise<void> {
    if (!this.sql) return;
    try {
      await this.ensureSchema();
      const wsId = this.requireWsId(job.workspaceId, 'saveResearchJob');
      await this.sql.transaction([
        this.sql`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
        this.sql`
          INSERT INTO app_research_jobs (id, workspace_id, status, query, created_at, updated_at, data)
          VALUES (
            ${job.id},
            ${wsId},
            ${job.status},
            ${job.businessName || ''},
            ${job.createdAt},
            ${job.startedAt || job.createdAt},
            ${JSON.stringify(job)}
          )
          ON CONFLICT (id) DO UPDATE SET
            status = EXCLUDED.status,
            query = EXCLUDED.query,
            updated_at = NOW(),
            data = CASE
              WHEN (app_research_jobs.data->>'executionLockToken') IS NOT NULL
                AND (app_research_jobs.data->>'executionLockToken') <> ''
                AND NULLIF(app_research_jobs.data->>'lockExpiresAt', '')::timestamptz > NOW()
                AND NULLIF(EXCLUDED.data->>'executionLockToken', '') IS NULL
              THEN EXCLUDED.data || jsonb_build_object(
                'executionLockToken', app_research_jobs.data->>'executionLockToken',
                'lockExpiresAt', app_research_jobs.data->>'lockExpiresAt'
              )
              ELSE EXCLUDED.data
            END
        `,
      ]);
    } catch (err: any) {
      logger.warn('[NEON] Failed to save research job to Postgres:', err.message);
    }
  }

  /**
   * Strictly persists a research job and rethrows any database failure so callers
   * never falsely report success when Postgres rejects a write.
   */
  public async saveResearchJobStrict(job: ResearchJob): Promise<void> {
    if (!this.sql) return;
    await this.ensureSchema();
    const wsId = this.requireWsId(job.workspaceId, 'saveResearchJobStrict');
    await this.sql.transaction([
      this.sql`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
      this.sql`
        INSERT INTO app_research_jobs (id, workspace_id, status, query, created_at, updated_at, data)
        VALUES (
          ${job.id},
          ${wsId},
          ${job.status},
          ${job.businessName || ''},
          ${job.createdAt},
          ${job.startedAt || job.createdAt},
          ${JSON.stringify(job)}
        )
        ON CONFLICT (id) DO UPDATE SET
          status = EXCLUDED.status,
          query = EXCLUDED.query,
          updated_at = NOW(),
          data = EXCLUDED.data
      `,
    ]);
  }

  /**
   * Persists a research source to Neon Postgres with strict workspace RLS scoping.
   */
  public async saveSource(source: ResearchSource): Promise<void> {
    if (!this.sql) return;
    try {
      await this.ensureSchema();
      const wsId = this.requireWsId(source.workspaceId, 'saveSource');
      await this.sql.transaction([
        this.sql`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
        this.sql`
          INSERT INTO app_sources (id, job_id, workspace_id, url, created_at, data)
          VALUES (
            ${source.id},
            ${source.jobId},
            ${wsId},
            ${source.url},
            ${source.retrievedAt || new Date().toISOString()},
            ${JSON.stringify(source)}
          )
          ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data
        `,
      ]);
    } catch (err: any) {
      logger.warn('[NEON] Failed to save source to Postgres:', err.message);
    }
  }

  /**
   * Persists evidence to Neon Postgres with strict workspace RLS scoping.
   */
  public async saveEvidence(evidence: Evidence): Promise<void> {
    if (!this.sql) return;
    try {
      await this.ensureSchema();
      const wsId = this.requireWsId(evidence.workspaceId, 'saveEvidence');
      await this.sql.transaction([
        this.sql`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
        this.sql`
          INSERT INTO app_evidence (id, job_id, workspace_id, source_id, created_at, data)
          VALUES (
            ${evidence.id},
            ${(evidence as any).researchJobId || (evidence as any).jobId || 'job_unknown'},
            ${wsId},
            ${evidence.sourceId || null},
            ${(evidence as any).capturedAt || (evidence as any).retrievedAt || (evidence as any).createdAt || new Date().toISOString()},
            ${JSON.stringify(evidence)}
          )
          ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data
        `,
      ]);
    } catch (err: any) {
      logger.warn('[NEON] Failed to save evidence to Postgres:', err.message);
    }
  }

  /**
   * Persists a campaign brief to Neon Postgres with strict workspace RLS scoping.
   */
  public async saveCampaignBrief(brief: CampaignBrief): Promise<void> {
    if (!this.sql) return;
    try {
      await this.ensureSchema();
      const wsId = this.requireWsId(brief.workspaceId, 'saveCampaignBrief');
      await this.sql.transaction([
        this.sql`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
        this.sql`
          INSERT INTO app_campaign_briefs (id, workspace_id, job_id, created_at, data)
          VALUES (
            ${brief.id},
            ${wsId},
            ${brief.jobId || null},
            ${brief.generatedAt || new Date().toISOString()},
            ${JSON.stringify(brief)}
          )
          ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data
        `,
      ]);
    } catch (err: any) {
      logger.warn('[NEON] Failed to save campaign brief to Postgres:', err.message);
    }
  }

  /**
   * Persists a campaign asset to Neon Postgres with strict workspace RLS scoping.
   */
  public async saveCampaignAsset(asset: CampaignAsset): Promise<void> {
    if (!this.sql) return;
    try {
      await this.ensureSchema();
      const wsId = this.requireWsId(asset.workspaceId, 'saveCampaignAsset');
      await this.sql.transaction([
        this.sql`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
        this.sql`
          INSERT INTO app_campaign_assets (id, workspace_id, brief_id, created_at, data)
          VALUES (
            ${asset.id},
            ${wsId},
            ${asset.briefId || null},
            ${asset.generatedAt || new Date().toISOString()},
            ${JSON.stringify(asset)}
          )
          ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data
        `,
      ]);
    } catch (err: any) {
      logger.warn('[NEON] Failed to save campaign asset to Postgres:', err.message);
    }
  }

  /**
   * Persists an execution task to Neon Postgres with strict workspace RLS scoping.
   */
  public async saveExecutionTask(task: ExecutionTask): Promise<void> {
    if (!this.sql) return;
    try {
      await this.ensureSchema();
      const wsId = this.requireWsId(task.workspaceId, 'saveExecutionTask');
      await this.sql.transaction([
        this.sql`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
        this.sql`
          INSERT INTO app_execution_tasks (id, workspace_id, status, created_at, data)
          VALUES (
            ${task.id},
            ${wsId},
            ${task.status},
            ${task.createdAt || new Date().toISOString()},
            ${JSON.stringify(task)}
          )
          ON CONFLICT (id) DO UPDATE SET
            status = EXCLUDED.status,
            data = EXCLUDED.data
        `,
      ]);
    } catch (err: any) {
      logger.warn('[NEON] Failed to save execution task to Postgres:', err.message);
    }
  }

  /**
   * Persists a user subscription to Neon Postgres.
   */
  public async saveSubscription(sub: UserSubscription): Promise<void> {
    if (!this.sql) return;
    try {
      await this.ensureSchema();
      await this.sql`
        INSERT INTO app_user_subscriptions (user_id, plan, status, created_at, updated_at, data)
        VALUES (
          ${sub.workspaceId || sub.userId || 'usr_unknown'},
          ${sub.planId || (sub as any).plan || sub.tier || 'free'},
          ${sub.status || 'ACTIVE'},
          ${sub.createdAt || new Date().toISOString()},
          ${sub.updatedAt || sub.createdAt || new Date().toISOString()},
          ${JSON.stringify(sub)}
        )
        ON CONFLICT (user_id) DO UPDATE SET
          plan = EXCLUDED.plan,
          status = EXCLUDED.status,
          updated_at = NOW(),
          data = EXCLUDED.data
      `;
    } catch (err: any) {
      logger.warn('[NEON] Failed to save subscription to Postgres:', err.message);
    }
  }

  /**
   * Persists a BYOK key record to Neon Postgres.
   */
  public async saveBYOKKey(key: BYOKKeyRecord): Promise<void> {
    if (!this.sql) return;
    try {
      await this.ensureSchema();
      const wsId = this.requireWsId(key.workspaceId, 'saveBYOKKey');
      await this.sql.transaction([
        this.sql`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
        this.sql`
          INSERT INTO app_byok_keys (id, workspace_id, provider, created_at, data)
          VALUES (
            ${key.id},
            ${wsId},
            ${key.provider},
            ${key.createdAt},
            ${JSON.stringify(key)}
          )
          ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data
        `,
      ]);
    } catch (err: any) {
      logger.warn('[NEON] Failed to save BYOK key to Postgres:', err.message);
    }
  }

  /**
   * Deletes a BYOK key from Neon Postgres.
   */
  public async deleteBYOKKey(workspaceId: string, provider: AIProviderType): Promise<void> {
    if (!this.sql) return;
    try {
      await this.ensureSchema();
      const wsId = this.requireWsId(workspaceId, 'deleteBYOKKey');
      await this.sql.transaction([
        this.sql`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
        this.sql`DELETE FROM app_byok_keys WHERE workspace_id = ${wsId} AND provider = ${provider}`,
      ]);
    } catch (err: any) {
      logger.warn('[NEON] Failed to delete BYOK key from Postgres:', err.message);
    }
  }

  /**
   * Persists workspace AI config to Neon Postgres.
   */
  public async saveWorkspaceAIConfig(config: WorkspaceAIConfig): Promise<void> {
    if (!this.sql) return;
    try {
      await this.ensureSchema();
      const wsId = this.requireWsId(config.workspaceId, 'saveWorkspaceAIConfig');
      await this.sql.transaction([
        this.sql`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
        this.sql`
          INSERT INTO app_workspace_ai_configs (workspace_id, updated_at, data)
          VALUES (
            ${wsId},
            ${config.updatedAt || new Date().toISOString()},
            ${JSON.stringify(config)}
          )
          ON CONFLICT (workspace_id) DO UPDATE SET
            updated_at = NOW(),
            data = EXCLUDED.data
        `,
      ]);
    } catch (err: any) {
      logger.warn('[NEON] Failed to save workspace AI config to Postgres:', err.message);
    }
  }

  /**
   * Persists a competitive change item to Neon Postgres.
   */
  public async saveChangeItem(item: CompetitiveChangeItem): Promise<void> {
    if (!this.sql) return;
    try {
      await this.ensureSchema();
      const wsId = this.requireWsId(item.workspaceId, 'saveChangeItem');
      await this.sql.transaction([
        this.sql`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
        this.sql`
          INSERT INTO app_change_radar (id, workspace_id, significance, created_at, data)
          VALUES (
            ${item.id},
            ${wsId},
            ${item.significance || 'MEDIUM'},
            ${item.detectedAt || new Date().toISOString()},
            ${JSON.stringify(item)}
          )
          ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data
        `,
      ]);
    } catch (err: any) {
      logger.warn('[NEON] Failed to save change item to Postgres:', err.message);
    }
  }

  /**
   * Persists a strategic decision to Neon Postgres.
   */
  public async saveStrategicDecision(decision: StrategicDecision): Promise<void> {
    if (!this.sql) return;
    try {
      await this.ensureSchema();
      const wsId = this.requireWsId(decision.workspaceId, 'saveStrategicDecision');
      await this.sql.transaction([
        this.sql`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
        this.sql`
          INSERT INTO app_strategic_decisions (id, workspace_id, status, created_at, data)
          VALUES (
            ${decision.id},
            ${wsId},
            ${decision.status || 'PENDING_EVALUATION'},
            ${decision.decidedAt || new Date().toISOString()},
            ${JSON.stringify(decision)}
          )
          ON CONFLICT (id) DO UPDATE SET
            status = EXCLUDED.status,
            data = EXCLUDED.data
        `,
      ]);
    } catch (err: any) {
      logger.warn('[NEON] Failed to save strategic decision to Postgres:', err.message);
    }
  }

  /**
   * Persists a research schedule to Neon Postgres.
   */
  public async saveSchedule(schedule: ResearchSchedule): Promise<void> {
    if (!this.sql) return;
    try {
      await this.ensureSchema();
      const wsId = this.requireWsId(schedule.workspaceId, 'saveSchedule');
      await this.sql.transaction([
        this.sql`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
        this.sql`
          INSERT INTO app_schedules (id, workspace_id, created_at, data)
          VALUES (
            ${schedule.id},
            ${wsId},
            ${schedule.createdAt || new Date().toISOString()},
            ${JSON.stringify(schedule)}
          )
          ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data
        `,
      ]);
    } catch (err: any) {
      logger.warn('[NEON] Failed to save schedule to Postgres:', err.message);
    }
  }

  /**
   * Loads all domain entities from Neon Postgres into memory.
   */
  public async loadInitialDomainRecords(throwOnError = false): Promise<{
    jobs: ResearchJob[];
    sources: ResearchSource[];
    evidence: Evidence[];
    campaignBriefs: CampaignBrief[];
    campaignAssets: CampaignAsset[];
    tasks: ExecutionTask[];
    subscriptions: UserSubscription[];
    byokKeys: BYOKKeyRecord[];
    aiConfigs: WorkspaceAIConfig[];
    changeItems: CompetitiveChangeItem[];
    strategicDecisions: StrategicDecision[];
    schedules: ResearchSchedule[];
  }> {
    if (!this.sql) {
      return {
        jobs: [],
        sources: [],
        evidence: [],
        campaignBriefs: [],
        campaignAssets: [],
        tasks: [],
        subscriptions: [],
        byokKeys: [],
        aiConfigs: [],
        changeItems: [],
        strategicDecisions: [],
        schedules: [],
      };
    }

    try {
      await this.ensureSchema();
      const [
        _rlsCfg,
        jobRows,
        sourceRows,
        evidenceRows,
        briefRows,
        assetRows,
        taskRows,
        subRows,
        byokRows,
        aiConfigRows,
        changeRows,
        decisionRows,
        scheduleRows,
      ] = (await this.sql.transaction([
        this.sql`SELECT set_config('app.rls_mode', 'system_sync', true)`,
        this.sql`SELECT data FROM app_research_jobs`,
        this.sql`SELECT data FROM app_sources`,
        this.sql`SELECT data FROM app_evidence`,
        this.sql`SELECT data FROM app_campaign_briefs`,
        this.sql`SELECT data FROM app_campaign_assets`,
        this.sql`SELECT data FROM app_execution_tasks`,
        this.sql`SELECT data FROM app_user_subscriptions`,
        this.sql`SELECT data FROM app_byok_keys`,
        this.sql`SELECT data FROM app_workspace_ai_configs`,
        this.sql`SELECT data FROM app_change_radar`,
        this.sql`SELECT data FROM app_strategic_decisions`,
        this.sql`SELECT data FROM app_schedules`,
      ])) as [any[], any[], any[], any[], any[], any[], any[], any[], any[], any[], any[], any[], any[]];

      const parseJson = (r: any) => (typeof r.data === 'string' ? JSON.parse(r.data) : r.data);

      return {
        jobs: jobRows.map(parseJson),
        sources: sourceRows.map(parseJson),
        evidence: evidenceRows.map(parseJson),
        campaignBriefs: briefRows.map(parseJson),
        campaignAssets: assetRows.map(parseJson),
        tasks: taskRows.map(parseJson),
        subscriptions: subRows.map(parseJson),
        byokKeys: byokRows.map(parseJson),
        aiConfigs: aiConfigRows.map(parseJson),
        changeItems: changeRows.map(parseJson),
        strategicDecisions: decisionRows.map(parseJson),
        schedules: scheduleRows.map(parseJson),
      };
    } catch (err: any) {
      logger.warn('[NEON] Failed to load domain records from Postgres:', err.message);
      if (throwOnError) throw err;
      return {
        jobs: [],
        sources: [],
        evidence: [],
        campaignBriefs: [],
        campaignAssets: [],
        tasks: [],
        subscriptions: [],
        byokKeys: [],
        aiConfigs: [],
        changeItems: [],
        strategicDecisions: [],
        schedules: [],
      };
    }
  }

  private static readonly GLOBAL_ENTITY_COLLECTIONS = new Set([
    'users',
    'evaluation_runs',
    'webhook_events',
    'bansos_models',
    'openrouter_control_configs',
    'security_events',
    'revoked_sessions',
  ]);

  /**
   * Upserts any domain entity into the unified app_entities table for durable persistence and cross-container sync.
   * Global collections are strictly allowlisted; tenant collections fail closed if workspaceId is missing.
   */
  public async upsertEntity(
    collection: string,
    id: string,
    workspaceId: string | null,
    data: any
  ): Promise<void> {
    if (!this.sql) return;
    const cleanWs = (workspaceId || '').trim();
    const isGlobal = NeonDatabaseAdapter.GLOBAL_ENTITY_COLLECTIONS.has(collection);
    if (!cleanWs && !isGlobal) {
      throw new Error(`[NEON] Tenant safety violation: missing workspaceId on upsertEntity(${collection}/${id})`);
    }
    try {
      await this.ensureSchema();
      const setRls = cleanWs
        ? this.sql`SELECT set_config('app.current_workspace_id', ${cleanWs}, true)`
        : this.sql`SELECT set_config('app.rls_mode', 'system_sync', true)`;
      await this.sql.transaction([
        setRls,
        this.sql`
          INSERT INTO app_entities (collection, id, workspace_id, updated_at, deleted, data)
          VALUES (
            ${collection},
            ${id},
            ${cleanWs || null},
            NOW(),
            FALSE,
            ${JSON.stringify(data)}
          )
          ON CONFLICT (collection, id) DO UPDATE SET
            workspace_id = EXCLUDED.workspace_id,
            updated_at = NOW(),
            deleted = FALSE,
            data = EXCLUDED.data
        `,
      ]);
    } catch (err: any) {
      logger.warn(`[NEON] Failed to upsert entity ${collection}/${id}:`, err?.message || err);
    }
  }

  /**
   * Tombstones an entity in app_entities using tenant-scoped RLS when workspaceId is provided
   * (scrubbing sensitive JSONB payload so tombstoned records never retain customer data).
   */
  public async deleteEntity(collection: string, id: string, workspaceId?: string | null): Promise<void> {
    if (!this.sql) return;
    const cleanWs = (workspaceId || '').trim();
    const isGlobal = NeonDatabaseAdapter.GLOBAL_ENTITY_COLLECTIONS.has(collection);
    if (!cleanWs && !isGlobal) {
      logger.warn(`[NEON] Refusing unscoped deleteEntity(${collection}/${id}) without workspaceId`);
      return;
    }
    try {
      await this.ensureSchema();
      const setRls = cleanWs
        ? this.sql`SELECT set_config('app.current_workspace_id', ${cleanWs}, true)`
        : this.sql`SELECT set_config('app.rls_mode', 'system_sync', true)`;
      await this.sql.transaction([
        setRls,
        this.sql`
          INSERT INTO app_entities (collection, id, workspace_id, updated_at, deleted, data)
          VALUES (${collection}, ${id}, ${cleanWs || null}, NOW(), TRUE, '{}'::jsonb)
          ON CONFLICT (collection, id) DO UPDATE SET
            updated_at = NOW(),
            deleted = TRUE,
            data = '{}'::jsonb
        `,
      ]);
    } catch (err: any) {
      logger.warn(`[NEON] Failed to delete entity ${collection}/${id}:`, err?.message || err);
    }
  }

  public async loadAllEntities(throwOnError = false): Promise<Array<{ collection: string; id: string; workspaceId: string | null; deleted: boolean; updatedAt: string; data: any }>> {
    if (!this.sql) return [];
    try {
      await this.ensureSchema();
      const [, rows] = (await this.sql.transaction([
        this.sql`SELECT set_config('app.rls_mode', 'system_sync', true)`,
        this.sql`
          SELECT collection, id, workspace_id, deleted, updated_at, data
          FROM app_entities
          WHERE deleted = FALSE
          ORDER BY updated_at ASC
        `,
      ])) as [any[], any[]];
      return rows.map((r: any) => ({
        collection: r.collection,
        id: r.id,
        workspaceId: r.workspace_id || null,
        deleted: Boolean(r.deleted),
        updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
        data: typeof r.data === 'string' ? JSON.parse(r.data) : r.data,
      }));
    } catch (err: any) {
      logger.warn('[NEON] Failed to load all entities from app_entities:', err?.message || err);
      if (throwOnError) throw err;
      return [];
    }
  }

  public async loadEntitiesUpdatedSince(
    sinceIso: string,
    collections?: string[]
  ): Promise<Array<{ collection: string; id: string; workspaceId: string | null; deleted: boolean; updatedAt: string; data: any }>> {
    if (!this.sql) return [];
    try {
      await this.ensureSchema();
      const [, rows] = (await this.sql.transaction([
        this.sql`SELECT set_config('app.rls_mode', 'system_sync', true)`,
        collections && collections.length > 0
          ? this.sql`
              SELECT collection, id, workspace_id, deleted, updated_at, data
              FROM app_entities
              WHERE updated_at >= ${sinceIso}::timestamptz
                AND collection = ANY(${collections}::text[])
              ORDER BY updated_at ASC
            `
          : this.sql`
              SELECT collection, id, workspace_id, deleted, updated_at, data
              FROM app_entities
              WHERE updated_at >= ${sinceIso}::timestamptz
              ORDER BY updated_at ASC
            `,
      ])) as [any[], any[]];
      return rows.map((r: any) => ({
        collection: r.collection,
        id: r.id,
        workspaceId: r.workspace_id || null,
        deleted: Boolean(r.deleted),
        updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
        data: typeof r.data === 'string' ? JSON.parse(r.data) : r.data,
      }));
    } catch (err: any) {
      logger.warn('[NEON] Failed to load incremental entities:', err?.message || err);
      return [];
    }
  }

  public async getEntityById(
    collection: string,
    id: string,
    workspaceId: string
  ): Promise<{ collection: string; id: string; workspaceId: string | null; deleted: boolean; updatedAt: string; data: any } | null> {
    if (!this.sql || !id || !workspaceId) return null;
    try {
      await this.ensureSchema();
      const [, rows] = (await this.sql.transaction([
        this.sql`SELECT set_config('app.current_workspace_id', ${workspaceId}, true)`,
        this.sql`
          SELECT collection, id, workspace_id, deleted, updated_at, data
          FROM app_entities
          WHERE collection = ${collection}
            AND id = ${id}
            AND workspace_id = ${workspaceId}
          LIMIT 1
        `,
      ])) as [any[], any[]];
      const r = rows?.[0];
      if (!r || r.deleted) return null;
      return {
        collection: r.collection,
        id: r.id,
        workspaceId: r.workspace_id || workspaceId,
        deleted: false,
        updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : new Date().toISOString(),
        data: typeof r.data === 'string' ? JSON.parse(r.data) : r.data,
      };
    } catch {
      return null;
    }
  }

  public async getResearchJobBundle(jobId: string): Promise<{
    job?: ResearchJob;
    sources: ResearchSource[];
    evidence: Evidence[];
    campaignBrief?: CampaignBrief;
    campaignAssets: CampaignAsset[];
    tasks: ExecutionTask[];
  }> {
    if (!this.sql) {
      return { sources: [], evidence: [], campaignAssets: [], tasks: [] };
    }
    try {
      await this.ensureSchema();
      const [_rlsCfg, jobRows, sourceRows, evidenceRows, briefRows, assetRows, taskRows] = (await this.sql.transaction([
        this.sql`SELECT set_config('app.rls_mode', 'system_sync', true)`,
        this.sql`SELECT data FROM app_research_jobs WHERE id = ${jobId}`,
        this.sql`SELECT data FROM app_sources WHERE job_id = ${jobId}`,
        this.sql`SELECT data FROM app_evidence WHERE job_id = ${jobId}`,
        this.sql`SELECT data FROM app_campaign_briefs WHERE job_id = ${jobId}`,
        this.sql`SELECT data FROM app_campaign_assets WHERE data->>'researchJobId' = ${jobId}`,
        this.sql`SELECT data FROM app_execution_tasks WHERE data->>'researchJobId' = ${jobId}`,
      ])) as [any[], any[], any[], any[], any[], any[], any[]];

      const parseJson = (r: any) => (typeof r.data === 'string' ? JSON.parse(r.data) : r.data);
      return {
        job: jobRows[0] ? parseJson(jobRows[0]) : undefined,
        sources: sourceRows.map(parseJson),
        evidence: evidenceRows.map(parseJson),
        campaignBrief: briefRows[0] ? parseJson(briefRows[0]) : undefined,
        campaignAssets: assetRows.map(parseJson),
        tasks: taskRows.map(parseJson),
      };
    } catch (err: any) {
      logger.warn(`[NEON] Failed getResearchJobBundle(${jobId}):`, err?.message || err);
      return { sources: [], evidence: [], campaignAssets: [], tasks: [] };
    }
  }

  public async deleteResearchJobCascade(jobId: string, workspaceId?: string): Promise<void> {
    if (!this.sql) return;
    const wsId = (workspaceId || '').trim();
    if (!wsId) {
      logger.warn(`[NEON] Refusing unscoped deleteResearchJobCascade(${jobId}) without workspaceId`);
      return;
    }
    try {
      await this.ensureSchema();
      await Promise.all([
        this.sql.transaction([
          this.sql`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
          this.sql`DELETE FROM app_research_jobs WHERE id = ${jobId} AND workspace_id = ${wsId}`,
          this.sql`DELETE FROM app_sources WHERE job_id = ${jobId} AND workspace_id = ${wsId}`,
          this.sql`DELETE FROM app_evidence WHERE job_id = ${jobId} AND workspace_id = ${wsId}`,
          this.sql`DELETE FROM app_campaign_briefs WHERE job_id = ${jobId} AND workspace_id = ${wsId}`,
          this.sql`DELETE FROM app_campaign_assets WHERE workspace_id = ${wsId} AND data->>'researchJobId' = ${jobId}`,
          this.sql`DELETE FROM app_execution_tasks WHERE workspace_id = ${wsId} AND data->>'researchJobId' = ${jobId}`,
        ]),
        this.deleteEntity('research_jobs', jobId, wsId),
      ]);
    } catch (err: any) {
      logger.warn(`[NEON] Failed deleteResearchJobCascade(${jobId}):`, err?.message || err);
    }
  }

  public async deleteCampaignBrief(id: string, workspaceId?: string): Promise<void> {
    if (!this.sql) return;
    const wsId = (workspaceId || '').trim();
    if (!wsId) return;
    try {
      await this.ensureSchema();
      await Promise.all([
        this.sql.transaction([
          this.sql`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
          this.sql`DELETE FROM app_campaign_briefs WHERE id = ${id} AND workspace_id = ${wsId}`,
        ]),
        this.deleteEntity('campaign_briefs', id, wsId),
      ]);
    } catch (err: any) {
      logger.warn(`[NEON] Failed deleteCampaignBrief(${id}):`, err?.message || err);
    }
  }

  public async deleteExecutionTask(id: string, workspaceId?: string): Promise<void> {
    if (!this.sql) return;
    const wsId = (workspaceId || '').trim();
    if (!wsId) return;
    try {
      await this.ensureSchema();
      await Promise.all([
        this.sql.transaction([
          this.sql`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
          this.sql`DELETE FROM app_execution_tasks WHERE id = ${id} AND workspace_id = ${wsId}`,
        ]),
        this.deleteEntity('tasks', id, wsId),
      ]);
    } catch (err: any) {
      logger.warn(`[NEON] Failed deleteExecutionTask(${id}):`, err?.message || err);
    }
  }

  public async deleteSchedule(id: string, workspaceId?: string): Promise<void> {
    if (!this.sql) return;
    const wsId = (workspaceId || '').trim();
    if (!wsId) return;
    try {
      await this.ensureSchema();
      await Promise.all([
        this.sql.transaction([
          this.sql`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
          this.sql`DELETE FROM app_schedules WHERE id = ${id} AND workspace_id = ${wsId}`,
        ]),
        this.deleteEntity('schedules', id, wsId),
      ]);
    } catch (err: any) {
      logger.warn(`[NEON] Failed deleteSchedule(${id}):`, err?.message || err);
    }
  }

  public async deleteWorkspaceMember(id: string, workspaceId?: string): Promise<void> {
    if (!this.sql) return;
    const wsId = (workspaceId || '').trim();
    if (!wsId) return;
    try {
      await this.ensureSchema();
      await Promise.all([
        this.sql`DELETE FROM app_workspace_members WHERE id = ${id} AND workspace_id = ${wsId}`,
        this.deleteEntity('members', id, wsId),
      ]);
    } catch (err: any) {
      logger.warn(`[NEON] Failed deleteWorkspaceMember(${id}):`, err?.message || err);
    }
  }

  private async execNeonWrite(label: string, fn: () => Promise<void>): Promise<void> {
    if (!this.sql) return;
    try {
      await this.ensureSchema();
      await fn();
    } catch (err: any) {
      logger.warn(`[NEON] Failed ${label}:`, err?.message || err);
    }
  }

  public saveRigNode(node: IntelligenceEntityNode): Promise<void> {
    return this.execNeonWrite(`saveRigNode(${node.id})`, async () => {
      const wsId = this.requireWsId(node.workspaceId, 'saveRigNode');
      await this.sql!.transaction([
        this.sql!`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
        this.sql!`
          INSERT INTO rig_nodes (id, workspace_id, entity_type, canonical_key, label, confidence_score, updated_at, deleted, data)
          VALUES (${node.id}, ${wsId}, ${node.entityType}, ${node.canonicalKey}, ${node.label}, ${node.confidenceScore}, ${node.updatedAt}, false, ${JSON.stringify(node)}::jsonb)
          ON CONFLICT (id) DO UPDATE SET
            label = EXCLUDED.label,
            confidence_score = EXCLUDED.confidence_score,
            updated_at = EXCLUDED.updated_at,
            deleted = false,
            data = EXCLUDED.data
        `,
      ]);
    });
  }

  public saveRigEdge(edge: IntelligenceEdge): Promise<void> {
    return this.execNeonWrite(`saveRigEdge(${edge.id})`, async () => {
      const wsId = this.requireWsId(edge.workspaceId, 'saveRigEdge');
      await this.sql!.transaction([
        this.sql!`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
        this.sql!`
          INSERT INTO rig_edges (id, workspace_id, source_node_id, target_node_id, relation_type, updated_at, deleted, data)
          VALUES (${edge.id}, ${wsId}, ${edge.sourceNodeId}, ${edge.targetNodeId}, ${edge.relationType}, ${edge.updatedAt}, false, ${JSON.stringify(edge)}::jsonb)
          ON CONFLICT (id) DO UPDATE SET
            updated_at = EXCLUDED.updated_at,
            deleted = false,
            data = EXCLUDED.data
        `,
      ]);
    });
  }

  public saveTmmObservation(obs: MarketObservation): Promise<void> {
    return this.execNeonWrite(`saveTmmObservation(${obs.id})`, async () => {
      const wsId = this.requireWsId(obs.workspaceId, 'saveTmmObservation');
      await this.sql!.transaction([
        this.sql!`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
        this.sql!`
          INSERT INTO tmm_observations (id, workspace_id, entity_node_id, field_changed, recorded_at, data)
          VALUES (${obs.id}, ${wsId}, ${obs.entityNodeId}, ${obs.fieldChanged}, ${obs.recordedAt}, ${JSON.stringify(obs)}::jsonb)
          ON CONFLICT (id) DO UPDATE SET
            data = EXCLUDED.data
        `,
      ]);
    });
  }

  public saveKnowledgeGap(gap: KnowledgeGapItem): Promise<void> {
    return this.execNeonWrite(`saveKnowledgeGap(${gap.id})`, async () => {
      const wsId = this.requireWsId(gap.workspaceId, 'saveKnowledgeGap');
      await this.sql!.transaction([
        this.sql!`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
        this.sql!`
          INSERT INTO eie_knowledge_gaps (id, workspace_id, status, updated_at, data)
          VALUES (${gap.id}, ${wsId}, ${gap.status}, ${gap.resolvedAt || gap.detectedAt}, ${JSON.stringify(gap)}::jsonb)
          ON CONFLICT (id) DO UPDATE SET
            status = EXCLUDED.status,
            updated_at = EXCLUDED.updated_at,
            data = EXCLUDED.data
        `,
      ]);
    });
  }

  public async upsertFreeProviderRegistry(entry: {
    providerId: string;
    displayName: string;
    category: string;
    protocol: string;
    priority: string;
    approvalStatus: string;
    commercialLicense: string;
    attributionRequired: boolean;
    creditCardRequired: boolean;
    baseUrl: string;
    enabled: boolean;
    lastHealthStatus?: string;
    lastError?: string;
  }): Promise<void> {
    if (!this.sql) return;
    try {
      await this.ensureSchema();
      await this.sql`
        INSERT INTO free_provider_registry (
          provider_id, display_name, category, protocol, priority, approval_status,
          commercial_license, attribution_required, credit_card_required, base_url,
          enabled, last_health_status, last_error, updated_at
        )
        VALUES (
          ${entry.providerId}, ${entry.displayName}, ${entry.category}, ${entry.protocol},
          ${entry.priority}, ${entry.approvalStatus}, ${entry.commercialLicense},
          ${entry.attributionRequired}, ${entry.creditCardRequired}, ${entry.baseUrl},
          ${entry.enabled}, ${entry.lastHealthStatus || 'UNCHECKED'}, ${entry.lastError || null}, NOW()
        )
        ON CONFLICT (provider_id) DO UPDATE SET
          display_name = EXCLUDED.display_name,
          category = EXCLUDED.category,
          priority = EXCLUDED.priority,
          approval_status = EXCLUDED.approval_status,
          enabled = EXCLUDED.enabled,
          last_health_status = EXCLUDED.last_health_status,
          last_error = EXCLUDED.last_error,
          updated_at = NOW()
      `;
    } catch (err: any) {
      logger.warn(`[NEON] Failed upsertFreeProviderRegistry(${entry.providerId}):`, err?.message || err);
    }
  }

  public async tryAcquireResearchJobLease(
    jobId: string,
    workspaceId: string,
    lockToken: string,
    ttlMs: number
  ): Promise<boolean> {
    if (!this.sql) return true; // Local file/memory mode
    if (!this.isInitialized) {
      await this.ensureSchema();
    }
    if (!this.isInitialized) {
      logger.warn(`[NEON] Rejecting lease acquire for ${jobId}: Postgres configured but schema uninitialized (fail-closed).`);
      return false;
    }
    try {
      const expiresAtIso = new Date(Date.now() + ttlMs).toISOString();
      const heartbeatIso = new Date().toISOString();
      const rows = (await this.sql.transaction([
        this.sql`SELECT set_config('app.current_workspace_id', ${workspaceId}, true)`,
        this.sql`
          UPDATE app_research_jobs
          SET
            data = jsonb_set(
              jsonb_set(
                jsonb_set(data, '{executionLockToken}', to_jsonb(${lockToken}::text), true),
                '{lockExpiresAt}', to_jsonb(${expiresAtIso}::text), true
              ),
              '{lastHeartbeatAt}', to_jsonb(${heartbeatIso}::text), true
            ),
            updated_at = NOW()
          WHERE id = ${jobId}
            AND workspace_id = ${workspaceId}
            AND (
              data->>'executionLockToken' IS NULL
              OR data->>'executionLockToken' = ''
              OR NULLIF(data->>'lockExpiresAt', '')::timestamptz < NOW()
            )
          RETURNING id
        `,
      ])) as any[];
      const updateResult = Array.isArray(rows) ? rows[1] : null;
      return Array.isArray(updateResult) && updateResult.length > 0;
    } catch (err: any) {
      logger.warn(`[NEON] Atomic lease claim error for job ${jobId}:`, err?.message || err);
      return false;
    }
  }

  public async releaseResearchJobLease(jobId: string, workspaceId: string, lockToken: string): Promise<void> {
    if (!this.sql || !this.isInitialized) return;
    try {
      await this.sql.transaction([
        this.sql`SELECT set_config('app.current_workspace_id', ${workspaceId}, true)`,
        this.sql`
          UPDATE app_research_jobs
          SET
            data = (data - 'executionLockToken' - 'lockExpiresAt'),
            updated_at = NOW()
          WHERE id = ${jobId}
            AND workspace_id = ${workspaceId}
            AND data->>'executionLockToken' = ${lockToken}
        `,
      ]);
    } catch (err: any) {
      logger.warn(`[NEON] Release lease warning for job ${jobId}:`, err?.message || err);
    }
  }

  /**
   * Atomically increments and checks a cross-instance distributed rate-limit counter in PostgreSQL.
   * Returns null when PostgreSQL is not configured (caller falls back to local dev counter);
   * fails CLOSED (allowed: false, failClosed: true) if PostgreSQL is configured but unavailable/failing.
   */
  public async checkDistributedRateLimit(
    bucketKey: string,
    maxRequests: number,
    windowMs: number
  ): Promise<{ allowed: boolean; retryAfterSec: number; failClosed?: boolean } | null> {
    if (!this.sql) return null;
    if (!this.isAvailable()) {
      await new Promise((r) => setTimeout(r, 200));
      if (!this.isAvailable()) {
        return { allowed: false, retryAfterSec: 30, failClosed: true };
      }
    }
    const safeWindowMs = Math.max(1000, Math.floor(windowMs));
    let lastErr: any;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        await this.ensureSchema();
        const rows = (await this.sql`
          INSERT INTO distributed_rate_limits (bucket_key, request_count, reset_at, updated_at)
          VALUES (${bucketKey}, 1, NOW() + (${safeWindowMs} * INTERVAL '1 millisecond'), NOW())
          ON CONFLICT (bucket_key) DO UPDATE SET
            request_count = CASE
              WHEN distributed_rate_limits.reset_at <= NOW() THEN 1
              ELSE distributed_rate_limits.request_count + 1
            END,
            reset_at = CASE
              WHEN distributed_rate_limits.reset_at <= NOW() THEN NOW() + (${safeWindowMs} * INTERVAL '1 millisecond')
              ELSE distributed_rate_limits.reset_at
            END,
            updated_at = NOW()
          RETURNING request_count, GREATEST(1, CEIL(EXTRACT(EPOCH FROM (reset_at - NOW()))))::integer AS retry_after_sec
        `) as any[];
        const row = rows?.[0];
        if (!row) {
          return { allowed: false, retryAfterSec: 30, failClosed: true };
        }
        const count = Number(row.request_count || 0);
        const retryAfterSec = Math.max(1, Number(row.retry_after_sec || 1));
        if (count > maxRequests) {
          return { allowed: false, retryAfterSec };
        }
        return { allowed: true, retryAfterSec: 0 };
      } catch (err: any) {
        lastErr = err;
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 150));
          continue;
        }
      }
    }
    logger.warn(`[NEON] Distributed rate limit fail-closed for ${bucketKey}:`, lastErr?.message || lastErr);
    return { allowed: false, retryAfterSec: 30, failClosed: true };
  }

  public saveSourceQualityProfile(profile: SourceQualityProfile): Promise<void> {
    return this.execNeonWrite(`saveSourceQualityProfile(${profile.id})`, async () => {
      const wsId = this.requireWsId(profile.workspaceId, 'saveSourceQualityProfile');
      await this.sql!.transaction([
        this.sql!`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
        this.sql!`
          INSERT INTO eie_source_profiles (id, workspace_id, domain, updated_at, data)
          VALUES (${profile.id}, ${wsId}, ${profile.domain}, ${profile.lastAuditedAt}, ${JSON.stringify(profile)}::jsonb)
          ON CONFLICT (id) DO UPDATE SET
            updated_at = EXCLUDED.updated_at,
            data = EXCLUDED.data
        `,
      ]);
    });
  }

  public async deleteUserAccountCascade(userId: string, email: string, ownedWorkspaceIds: string[]): Promise<void> {
    if (!this.sql) return;
    await this.execNeonWrite(`deleteUserAccountCascade(${userId})`, async () => {
      const normEmail = email.trim().toLowerCase();
      await this.sql!.transaction([
        this.sql!`DELETE FROM app_sessions WHERE user_id = ${userId}`,
        this.sql!`DELETE FROM app_user_accounts WHERE email = ${normEmail} OR id = ${userId}`,
        this.sql!`DELETE FROM app_users WHERE id = ${userId}`,
      ]);
      for (const wsId of ownedWorkspaceIds) {
        if (!wsId || wsId === 'ws_demo_sandbox' || wsId === 'ws_default_prod') continue;
        // Core guaranteed relational tables first so unmigrated schemas still delete cleanly
        await this.sql!.transaction([
          this.sql!`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
          this.sql!`DELETE FROM app_entities WHERE workspace_id = ${wsId}`,
          this.sql!`DELETE FROM app_workspace_members WHERE workspace_id = ${wsId}`,
          this.sql!`DELETE FROM app_workspaces WHERE id = ${wsId} AND owner_id = ${userId}`,
        ]);
        // Optional Phase 5 relational tables (ignore 42P01 when production runs base schema)
        for (const tbl of ['bi_watchlists', 'bi_feed_events'] as const) {
          try {
            await this.sql!.transaction([
              this.sql!`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
              tbl === 'bi_watchlists'
                ? this.sql!`DELETE FROM bi_watchlists WHERE workspace_id = ${wsId}`
                : this.sql!`DELETE FROM bi_feed_events WHERE workspace_id = ${wsId}`,
            ]);
          } catch (tblErr: any) {
            if (tblErr?.code !== '42P01' && !String(tblErr?.message || '').includes('does not exist')) {
              throw tblErr;
            }
          }
        }
      }
    });
  }

  /**
   * Purge expired synthetic demo workspaces (ws_demo_sess_*) older than ttlMinutes from Neon.
   * Never touches ws_demo_sandbox or authenticated user workspaces.
   */
  public async cleanupExpiredDemoWorkspaces(ttlMinutes = 120, batchLimit = 20): Promise<number> {
    if (!this.sql) return 0;
    const cutoffIso = new Date(Date.now() - Math.max(1, ttlMinutes) * 60_000).toISOString();
    let purgedCount = 0;
    try {
      const staleRows = (await this.sql`
        SELECT id
        FROM app_workspaces
        WHERE id LIKE 'ws_demo_sess_%'
          AND updated_at < ${cutoffIso}
        ORDER BY updated_at ASC
        LIMIT ${Math.max(1, Math.min(50, batchLimit))}
      `) as Array<{ id: string }>;

      for (const row of staleRows) {
        const wsId = row?.id;
        if (!wsId || !wsId.startsWith('ws_demo_sess_')) continue;
        await this.execNeonWrite(`cleanupExpiredDemoWorkspace(${wsId})`, async () => {
          await this.sql!.transaction([
            this.sql!`SELECT set_config('app.current_workspace_id', ${wsId}, true)`,
            this.sql!`DELETE FROM app_execution_tasks WHERE workspace_id = ${wsId}`,
            this.sql!`DELETE FROM app_campaign_assets WHERE workspace_id = ${wsId}`,
            this.sql!`DELETE FROM app_campaign_briefs WHERE workspace_id = ${wsId}`,
            this.sql!`DELETE FROM app_evidence WHERE workspace_id = ${wsId}`,
            this.sql!`DELETE FROM app_sources WHERE workspace_id = ${wsId}`,
            this.sql!`DELETE FROM app_research_jobs WHERE workspace_id = ${wsId}`,
            this.sql!`DELETE FROM app_entities WHERE workspace_id = ${wsId}`,
            this.sql!`DELETE FROM app_workspace_members WHERE workspace_id = ${wsId}`,
            this.sql!`DELETE FROM app_workspaces WHERE id = ${wsId}`,
          ]);
        });
        purgedCount++;
      }
    } catch (err: any) {
      logger.warn('[NEON] Expired demo workspace cleanup skipped:', err?.message || err);
    }
    return purgedCount;
  }
}

export const neonAdapter = new NeonDatabaseAdapter();
