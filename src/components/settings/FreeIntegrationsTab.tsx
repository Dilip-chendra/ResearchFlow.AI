import React, { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useWorkspace } from '../../context/WorkspaceContext';
import { FreeProviderRuntimeStatus, ZeroPaidPolicySnapshot } from '../../types';
import {
  ShieldCheck,
  ShieldAlert,
  Play,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Ban,
  Database,
  Globe,
  Clock,
  Lock,
  Search,
} from 'lucide-react';

const STATE_BADGES: Record<string, string> = {
  OPERATIONAL: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  CONFIGURED: 'bg-teal-50 text-teal-800 border-teal-200',
  TESTING: 'bg-sky-50 text-sky-800 border-sky-200',
  CONFIGURATION_REQUIRED: 'bg-amber-50 text-amber-800 border-amber-200',
  RATE_LIMITED: 'bg-amber-50 text-amber-900 border-amber-300',
  QUOTA_EXHAUSTED: 'bg-rose-50 text-rose-800 border-rose-200',
  DEGRADED: 'bg-rose-50 text-rose-800 border-rose-200',
  DISABLED: 'bg-zinc-100 text-zinc-700 border-zinc-200',
  BLOCKED: 'bg-rose-50 text-rose-900 border-rose-300',
  COMMERCIALLY_RESTRICTED: 'bg-rose-50 text-rose-900 border-rose-300',
};

export const FreeIntegrationsTab: React.FC = () => {
  const { user, activeWorkspace, addToast } = useWorkspace();
  const [providers, setProviders] = useState<FreeProviderRuntimeStatus[]>([]);
  const [policy, setPolicy] = useState<ZeroPaidPolicySnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [probeQuery, setProbeQuery] = useState('Stripe');
  const [probeObjective, setProbeObjective] = useState<'AUTO' | 'COUNTRY_MARKET_ANALYSIS' | 'PUBLIC_COMPANY_ANALYSIS' | 'TECHNOLOGY_INTELLIGENCE'>('AUTO');
  const [probing, setProbing] = useState(false);
  const [probeResults, setProbeResults] = useState<any[] | null>(null);

  const isSuperAdmin =
    user?.role === 'SUPER_ADMIN' &&
    user?.isFounder === true &&
    user?.email?.trim().toLowerCase() === 'dilip.madagari@gmail.com';

  const loadProviders = async () => {
    setLoading(true);
    try {
      const data = await api.getFreeIntegrations();
      setProviders(data.providers || []);
      setPolicy(data.policy || null);
    } catch (err: any) {
      addToast(`Failed to load free provider registry: ${err.message}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProviders();
  }, [activeWorkspace?.id]);

  const handleTest = async (providerId: string) => {
    setTestingId(providerId);
    try {
      const res = await api.testFreeIntegration(providerId);
      if (res.success) {
        addToast(
          `${providerId} live check succeeded (${res.result?.observations?.length || 0} claims in ${res.result?.latencyMs}ms)`,
          'success'
        );
      } else {
        addToast(`${providerId} check: ${res.result?.error || 'Unavailable'}`, 'warning');
      }
      await loadProviders();
    } catch (err: any) {
      addToast(`Test failed for ${providerId}: ${err.message}`, 'error');
    } finally {
      setTestingId(null);
    }
  };

  const handleToggle = async (providerId: string, nextEnabled: boolean) => {
    try {
      const res = await api.toggleFreeIntegration(providerId, nextEnabled);
      if (res.success) {
        addToast(`${providerId} ${nextEnabled ? 'enabled' : 'disabled'}`, 'success');
      }
      await loadProviders();
    } catch (err: any) {
      addToast(`Toggle blocked: ${err.message}`, 'error');
    }
  };

  const handleRunProbe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!probeQuery.trim()) return;
    setProbing(true);
    try {
      const res = await api.queryFreeIntelligence({
        businessName: probeQuery.trim(),
        objective: `${probeQuery.trim()} market & technical intelligence`,
        objectiveType: probeObjective,
      });
      setProbeResults(res.observations || []);
      addToast(
        `Deterministic probe fetched ${res.observations?.length || 0} claims at $0.00 ($0 external spend)`,
        'success'
      );
      await loadProviders();
    } catch (err: any) {
      addToast(`Probe error: ${err.message}`, 'error');
    } finally {
      setProbing(false);
    }
  };

  const activeProviders = providers.filter((p) => !['BLOCKED', 'COMMERCIALLY_RESTRICTED'].includes(p.state));
  const blockedProviders = providers.filter((p) => ['BLOCKED', 'COMMERCIALLY_RESTRICTED'].includes(p.state));

  return (
    <div className="space-y-6">
      {/* Zero-Paid Governance Banner */}
      <div className="bg-white rounded-2xl border border-zinc-200 p-5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="p-1.5 rounded-lg bg-emerald-50 text-[#0B5D4B] border border-emerald-200">
              <ShieldCheck className="w-4 h-4" />
            </span>
            <h3 className="text-sm font-bold text-zinc-900">
              Free Autonomous Intelligence Gateway ($0 Spend Policy)
            </h3>
            <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-emerald-50 text-[#0B5D4B] border border-emerald-200">
              {policy?.zeroPaidPolicyEnforced !== false ? 'STRICT $0 ENFORCED' : 'CUSTOM'}
            </span>
          </div>
          <p className="text-xs text-zinc-600">
            All external data sources pass commercial-license verification, SSRF fail-closed checks, and atomic quota caps.
            Paid scrapers and non-commercial APIs remain permanently disabled.
          </p>
        </div>

        <button
          onClick={loadProviders}
          disabled={loading}
          className="px-3 py-1.5 bg-white border border-zinc-200 hover:bg-zinc-50 rounded-lg text-xs font-semibold text-zinc-700 flex items-center gap-1.5 cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#0B5D4B]' : ''}`} />
          <span>Refresh Registry</span>
        </button>
      </div>

      {/* Deterministic Signal Explorer */}
      <div className="bg-white rounded-2xl border border-zinc-200 p-5 shadow-2xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-xs font-bold text-zinc-900 uppercase tracking-wider">
              Live Deterministic Query Verification ($0 LLM Tokens)
            </h4>
            <p className="text-xs text-zinc-500 mt-0.5">
              Test real primary data retrieval via World Bank, SEC EDGAR, GLEIF, Wikidata, OpenAlex, GitHub, Hacker News & Frankfurter.
            </p>
          </div>
        </div>

        <form onSubmit={handleRunProbe} className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={probeQuery}
              onChange={(e) => setProbeQuery(e.target.value)}
              placeholder="Company, country, or technology topic (e.g., Apple, India GDP, vector databases)"
              className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-zinc-200 focus:outline-none focus:border-[#0B5D4B]"
            />
          </div>
          <select
            value={probeObjective}
            onChange={(e) => setProbeObjective(e.target.value as any)}
            className="px-3 py-2 text-xs rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-800 font-medium"
          >
            <option value="AUTO">Auto-Detect Workflow</option>
            <option value="COUNTRY_MARKET_ANALYSIS">Country Macro & FX</option>
            <option value="PUBLIC_COMPANY_ANALYSIS">Public Company & LEI</option>
            <option value="TECHNOLOGY_INTELLIGENCE">Tech, OpenAlex & HN</option>
          </select>
          <button
            type="submit"
            disabled={probing}
            className="px-4 py-2 bg-[#0B5D4B] hover:bg-[#084739] text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            <Play className="w-3.5 h-3.5" />
            <span>{probing ? 'Querying...' : 'Run Free Probe'}</span>
          </button>
        </form>

        {probeResults && (
          <div className="space-y-2 max-h-64 overflow-y-auto pt-1">
            {probeResults.length === 0 ? (
              <p className="text-xs text-zinc-500 italic">No claims returned for this query.</p>
            ) : (
              probeResults.slice(0, 8).map((obs) => (
                <div key={obs.evidenceId} className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/80 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-[#0B5D4B] border border-emerald-200">
                      {obs.providerId} · {obs.licenseRestrictions}
                    </span>
                    <a
                      href={obs.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-semibold text-[#0B5D4B] hover:underline truncate max-w-[200px]"
                    >
                      Source Link
                    </a>
                  </div>
                  <p className="font-semibold text-zinc-900">{obs.claim}</p>
                  <p className="text-[11px] text-zinc-500">{obs.attribution}</p>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Approved & Configured P0 Providers */}
      <div className="space-y-3">
        <h4 className="text-xs font-bold text-zinc-900 uppercase tracking-wider flex items-center gap-1.5">
          <Database className="w-3.5 h-3.5 text-[#0B5D4B]" />
          <span>Verified Free Providers ({activeProviders.length})</span>
        </h4>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {activeProviders.map((p) => {
            const pct = p.quota.dailyLimit > 0 ? Math.min(100, Math.round((p.quota.dailyUsed / p.quota.dailyLimit) * 100)) : 0;
            return (
              <div key={p.providerId} className="bg-white rounded-2xl border border-zinc-200 p-4 shadow-2xs space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-zinc-900">{p.manifest.name}</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700">
                        {p.manifest.priority}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          STATE_BADGES[p.state] || 'bg-zinc-100 text-zinc-700 border-zinc-200'
                        }`}
                      >
                        {p.state}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      {p.manifest.category} · {p.manifest.licenseTag}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => handleTest(p.providerId)}
                      disabled={testingId === p.providerId || !p.configured || !p.enabled}
                      className="px-2.5 py-1 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-[11px] font-semibold text-zinc-800 cursor-pointer disabled:opacity-40"
                    >
                      {testingId === p.providerId ? 'Testing...' : 'Test Live'}
                    </button>
                    {isSuperAdmin && (
                      <button
                        onClick={() => handleToggle(p.providerId, !p.enabled)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                          p.enabled
                            ? 'bg-zinc-900 text-white hover:bg-zinc-800'
                            : 'bg-[#0B5D4B] text-white hover:bg-[#084739]'
                        }`}
                      >
                        {p.enabled ? 'Disable' : 'Enable'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Quota & Usage Meter */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] text-zinc-600">
                    <span>
                      Daily Quota: <strong>{p.quota.dailyUsed}</strong> / {p.quota.dailyLimit}
                      <span className="ml-1 text-[10px] text-zinc-400">
                        ({p.quota.isEstimated ? 'Local Counter' : 'Distributed DB Mode'})
                      </span>
                    </span>
                    <span className="font-mono text-[10px] text-zinc-500">
                      Cache Hits: {p.cachedHits}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-zinc-100 rounded-full overflow-hidden">
                    <div className="h-full bg-[#0B5D4B] transition-all" style={{ width: `${pct}%` }} />
                  </div>
                </div>

                {/* Capabilities & Auth Notes */}
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-100 font-medium">
                    {p.manifest.zeroCostClassification}
                  </span>
                  {p.manifest.requiresKey && (
                    <span className="px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-700 inline-flex items-center gap-1">
                      <Lock className="w-2.5 h-2.5" />
                      {p.manifest.requiredEnvVars.join(', ')}: {p.configured ? 'Configured' : 'Missing'}
                    </span>
                  )}
                  <span className="px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-600 inline-flex items-center gap-1">
                    <Globe className="w-2.5 h-2.5" />
                    {p.manifest.mappedFeatures.join(' · ')}
                  </span>
                </div>

                {/* Real Verification / Error Output */}
                <div className="pt-2 border-t border-zinc-100 flex items-center justify-between text-[11px] text-zinc-500">
                  <span className="inline-flex items-center gap-1 truncate max-w-[70%]">
                    {p.lastError ? (
                      <>
                        <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                        <span className="text-amber-800 truncate" title={p.lastError}>{p.lastError}</span>
                      </>
                    ) : p.lastSuccessfulRequestAt ? (
                      <>
                        <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                        <span>Verified {new Date(p.lastSuccessfulRequestAt).toLocaleString()} ({p.lastLatencyMs}ms)</span>
                      </>
                    ) : (
                      <>
                        <Clock className="w-3 h-3 text-zinc-400 shrink-0" />
                        <span>Awaiting first live verification check</span>
                      </>
                    )}
                  </span>
                  <a
                    href={p.manifest.docsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#0B5D4B] font-semibold hover:underline"
                  >
                    Docs
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Explicitly Blocked / Paid / Commercially Restricted Providers */}
      <div className="space-y-3">
        <h4 className="text-xs font-bold text-rose-900 uppercase tracking-wider flex items-center gap-1.5">
          <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
          <span>Blocked Under $0 Commercial Policy ({blockedProviders.length})</span>
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {blockedProviders.map((b) => (
            <div key={b.providerId} className="bg-rose-50/40 rounded-xl border border-rose-200 p-3.5 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-zinc-900 flex items-center gap-1.5">
                  <Ban className="w-3.5 h-3.5 text-rose-600" />
                  {b.manifest.name}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-900 border border-rose-200">
                  {b.state}
                </span>
              </div>
              <p className="text-[11px] text-rose-900/90">{b.manifest.disabledReason || b.lastError}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
