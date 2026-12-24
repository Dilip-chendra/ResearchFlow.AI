/**
 * ResearchFlow AI — Production Backup Snapshot & Isolated Recovery Rehearsal Script
 *
 * SAFETY:
 * - Read-only against source database (`--backup` creates an encrypted local AES-256-GCM snapshot + SHA-256 checksum).
 * - `--rehearse` requires `RF_RECOVERY_DATABASE_URL` + `RF_CONFIRM_RECOVERY_BRANCH=true` and strictly aborts
 *   if target hostname matches production `.env` host or isolated verification database host.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import dotenv from 'dotenv';
import { neon } from '@neondatabase/serverless';
import { ensureNeonDnsFallbackConfigured } from '../server/db/neonDnsFallback';

ensureNeonDnsFallbackConfigured();

const LEGACY_TABLES = [
  'app_users',
  'app_user_accounts',
  'app_workspaces',
  'app_workspace_members',
  'app_sessions',
  'app_research_jobs',
  'app_sources',
  'app_evidence',
  'app_campaign_briefs',
  'app_campaign_assets',
  'app_execution_tasks',
  'app_user_subscriptions',
  'app_byok_keys',
  'app_workspace_ai_configs',
  'app_change_radar',
  'app_strategic_decisions',
  'app_schedules',
  'app_entities',
  'eie_knowledge_gaps',
  'eie_source_profiles',
  'rig_nodes',
  'rig_edges',
  'tmm_observations',
];

async function runBackup(sourceUrl: string, encryptionKeyHex: string) {
  if (!/^[0-9a-fA-F]{64}$/.test(encryptionKeyHex)) {
    throw new Error('BACKUP_KEY (or AI_ENCRYPTION_KEY 64-char hex) required to encrypt logical backup.');
  }
  const sql = neon(sourceUrl);
  const dump: Record<string, any[]> = {};
  const counts: Record<string, number> = {};

  for (const tbl of LEGACY_TABLES) {
    const rows = (await sql.query(`SELECT * FROM "${tbl}"`, [])) as any[];
    dump[tbl] = rows;
    counts[tbl] = rows.length;
  }

  const payload = zlib.gzipSync(Buffer.from(JSON.stringify({ exportedAt: new Date().toISOString(), counts, dump }), 'utf8'));
  const key = Buffer.from(encryptionKeyHex, 'hex');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(payload), cipher.final()]);
  const tag = cipher.getAuthTag();

  const outDir = path.join(process.cwd(), '.backup');
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const outPath = path.join(outDir, `prod_snapshot_${stamp}.rfbak`);
  const fileBuf = Buffer.concat([iv, tag, encrypted]);
  fs.writeFileSync(outPath, fileBuf);
  const sha256 = crypto.createHash('sha256').update(fileBuf).digest('hex');

  console.log(JSON.stringify({
    mode: 'ENCRYPTED_LOGICAL_BACKUP',
    sourceHost: new URL(sourceUrl).hostname,
    outputFile: path.relative(process.cwd(), outPath),
    bytes: fileBuf.length,
    sha256,
    tableCounts: counts,
  }, null, 2));
}

async function runRehearsal(recoveryUrl: string, sourceProdUrl?: string) {
  if (process.env.RF_CONFIRM_RECOVERY_BRANCH !== 'true') {
    throw new Error('Set RF_CONFIRM_RECOVERY_BRANCH=true after provisioning a separate isolated recovery Neon branch.');
  }
  const targetHost = new URL(recoveryUrl).hostname;
  if (sourceProdUrl && new URL(sourceProdUrl).hostname === targetHost) {
    throw new Error('SAFETY ABORT: RF_RECOVERY_DATABASE_URL points to production host.');
  }
  const testEnv = fs.existsSync('.env.test.local') ? dotenv.parse(fs.readFileSync('.env.test.local')) : {};
  const verifyUrl = process.env.RF_TEST_DATABASE_URL || testEnv.RF_TEST_DATABASE_URL;
  if (verifyUrl && new URL(verifyUrl).hostname === targetHost) {
    throw new Error('SAFETY ABORT: Do not mix production data into isolated verification database.');
  }

  const sql = neon(recoveryUrl);
  const migDir = path.join(process.cwd(), 'server', 'db', 'migrations');
  const forwardFiles = fs
    .readdirSync(migDir)
    .filter((f) => /^\d{3}_.*\.sql$/.test(f) && !f.includes('rollback'))
    .sort();

  for (const file of forwardFiles) {
    const content = fs.readFileSync(path.join(migDir, file), 'utf8');
    await sql.query(content, []);
  }
  const tables = (await sql`SELECT relname, relrowsecurity, relforcerowsecurity FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r'`) as any[];
  console.log(JSON.stringify({
    mode: 'ISOLATED_RECOVERY_REHEARSAL',
    recoveryHost: targetHost,
    appliedMigrations: forwardFiles,
    totalTables: tables.length,
    forceRlsCount: tables.filter((t) => t.relforcerowsecurity).length,
  }, null, 2));
}

async function main() {
  const prodEnv = fs.existsSync('.env') ? dotenv.parse(fs.readFileSync('.env')) : {};
  const prodUrl = prodEnv.DATABASE_URL || prodEnv.POSTGRES_URL;
  const cmd = process.argv[2] || '--audit-only';

  if (cmd === '--backup') {
    if (!prodUrl) throw new Error('Source DATABASE_URL missing in .env');
    await runBackup(prodUrl, process.env.BACKUP_KEY || prodEnv.AI_ENCRYPTION_KEY || '');
  } else if (cmd === '--rehearse') {
    const recUrl = process.env.RF_RECOVERY_DATABASE_URL || '';
    if (!recUrl) throw new Error('RF_RECOVERY_DATABASE_URL missing.');
    await runRehearsal(recUrl, prodUrl);
  } else {
    console.log('Usage: npx tsx scripts/prod-migration-rehearsal.mjs [--backup | --rehearse]');
  }
}

main().catch((err) => {
  console.error('Rehearsal/Backup Error:', err?.message || err);
  process.exit(1);
});
