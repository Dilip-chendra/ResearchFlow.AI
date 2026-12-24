import React, { useState, useEffect, useCallback } from 'react';
import {
  ShieldCheck,
  Users,
  Activity,
  Lock,
  RefreshCw,
  Search,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Crown,
  Server,
  Layers,
} from 'lucide-react';
import { api } from '../../lib/api';
import { useWorkspace } from '../../context/WorkspaceContext';
import { AdminSecurityEvent } from '../../types';

type AdminTab = 'overview' | 'users' | 'jobs' | 'security';

export const AdminControlCenterView: React.FC = () => {
  const { user, addToast } = useWorkspace();
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [overview, setOverview] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [userQuery, setUserQuery] = useState<string>('');
  const [jobs, setJobs] = useState<any[]>([]);
  const [securityEvents, setSecurityEvents] = useState<AdminSecurityEvent[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const isAuthorizedAdmin =
    user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN' || Boolean(user?.isFounder);
  const isFounder = user?.role === 'SUPER_ADMIN' || Boolean(user?.isFounder);

  const loadAllAdminData = useCallback(async () => {
    if (!isAuthorizedAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [ovRes, usrRes, jobRes, secRes] = await Promise.all([
        api.getAdminOverview(),
        api.getAdminUsers(userQuery.trim() || undefined),
        api.getAdminJobs(),
        api.getAdminSecurityEvents(),
      ]);
      setOverview(ovRes);
      setUsers(usrRes.users || []);
      setJobs(jobRes.jobs || []);
      setSecurityEvents(secRes.events || []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load platform administration telemetry.');
    } finally {
      setLoading(false);
    }
  }, [isAuthorizedAdmin, userQuery]);

  useEffect(() => {
    loadAllAdminData();
  }, [loadAllAdminData]);

  const handleToggleUserStatus = async (targetUser: any) => {
    if (!isFounder) {
      addToast('Founder SUPER_ADMIN privileges required for account state changes.', 'warning');
      return;
    }
    const nextStatus = targetUser.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    setBusyId(targetUser.id);
    try {
      const res = await api.updateAdminUser(targetUser.id, { status: nextStatus });
      setUsers((prev) =>
        prev.map((u) => (u.id === targetUser.id ? { ...u, status: res.user.status } : u))
      );
      addToast(`Updated ${targetUser.email} status to ${nextStatus}.`, 'success');
    } catch (err: any) {
      addToast(err?.message || 'Failed to update user status.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleUserRole = async (targetUser: any) => {
    if (!isFounder) {
      addToast('Founder SUPER_ADMIN privileges required to modify roles.', 'warning');
      return;
    }
    const nextRole = targetUser.role === 'ADMIN' ? 'USER' : 'ADMIN';
    setBusyId(targetUser.id);
    try {
      const res = await api.updateAdminUser(targetUser.id, { role: nextRole });
      setUsers((prev) =>
        prev.map((u) => (u.id === targetUser.id ? { ...u, role: res.user.role } : u))
      );
      addToast(`Updated ${targetUser.email} role to ${nextRole}.`, 'success');
    } catch (err: any) {
      addToast(err?.message || 'Failed to update user role.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelJob = async (jobId: string) => {
    setBusyId(jobId);
    try {
      await api.cancelAdminJob(jobId);
      addToast(`Job ${jobId} cancelled.`, 'info');
      await loadAllAdminData();
    } catch (err: any) {
      addToast(err?.message || 'Failed to cancel job.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRetryJob = async (jobId: string) => {
    setBusyId(jobId);
    try {
      await api.retryAdminJob(jobId);
      addToast(`Job ${jobId} retry scheduled.`, 'success');
      await loadAllAdminData();
    } catch (err: any) {
      addToast(err?.message || 'Failed to retry job.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  if (!isAuthorizedAdmin) {
    return (
      <div className="max-w-2xl mx-auto mt-12 p-8 bg-white border border-rose-200 rounded-2xl shadow-xs text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-zinc-900">Restricted Platform Governance</h2>
        <p className="text-sm text-zinc-600">
          This control center is reserved exclusively for verified platform administrators.
        </p>
      </div>
    );
  }

  const platform = overview?.platform;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white border border-zinc-200 rounded-2xl p-6 shadow-2xs">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold uppercase tracking-wider">
            <Crown className="w-3.5 h-3.5 text-amber-600" />
            <span>{isFounder ? 'Founder Super Admin' : 'Platform Admin'}</span>
          </div>
          <h1 className="text-2xl font-bold text-zinc-900 tracking-tight">
            Admin & Security Control Center
          </h1>
          <p className="text-xs text-zinc-600">
            Privacy-preserving operational governance, tenant isolation auditing, and AI pipeline diagnostics. Private workspace research content is never exposed here.
          </p>
        </div>

        <button
          onClick={loadAllAdminData}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold transition-all disabled:opacity-60 cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh Telemetry</span>
        </button>
      </div>

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-zinc-200 pb-3">
        {[
          { id: 'overview', label: 'Platform Health', icon: Activity },
          { id: 'users', label: `Users & Governance (${users.length})`, icon: Users },
          { id: 'jobs', label: `Pipeline Jobs (${jobs.length})`, icon: Layers },
          { id: 'security', label: `Security Audit (${securityEvents.length})`, icon: ShieldCheck },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as AdminTab)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                active
                  ? 'bg-zinc-900 text-white shadow-xs'
                  : 'bg-white text-zinc-600 border border-zinc-200 hover:bg-zinc-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Overview Tab */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Registered Accounts
              </div>
              <div className="text-2xl font-bold text-zinc-900">
                {platform?.totalUsers ?? '—'}
              </div>
              <div className="text-xs text-emerald-700 font-medium">
                {platform?.activeUsers ?? 0} active accounts
              </div>
            </div>

            <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Isolated Workspaces
              </div>
              <div className="text-2xl font-bold text-zinc-900">
                {platform?.totalWorkspaces ?? '—'}
              </div>
              <div className="text-xs text-zinc-500">Strict tenant header enforcement</div>
            </div>

            <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                Research Jobs &amp; Latency
              </div>
              <div className="text-2xl font-bold text-zinc-900">
                {platform?.jobStats?.total ?? '—'}
              </div>
              <div className="text-xs text-zinc-600">
                {platform?.jobStats?.completed ?? 0} done • {platform?.jobStats?.queued ?? 0} queued •{' '}
                {platform?.jobStats?.running ?? 0} active • {platform?.jobStats?.stalled ?? 0} stalled •{' '}
                {platform?.jobStats?.timedOut ?? 0} timed out
              </div>
              <div className="text-[11px] font-mono text-zinc-500">
                avg {platform?.jobStats?.avgDurationMs ? `${Math.round(platform.jobStats.avgDurationMs / 1000)}s` : '—'} • p95{' '}
                {platform?.jobStats?.p95DurationMs ? `${Math.round(platform.jobStats.p95DurationMs / 1000)}s` : '—'}
              </div>
            </div>

            <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-1">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                AI, DB &amp; Delivery Health
              </div>
              <div className="text-2xl font-bold text-zinc-900">
                {platform?.aiHealth?.healthyFreeModelCount ?? '—'} /{' '}
                {platform?.aiHealth?.freeModelCount ?? '—'}
              </div>
              <div className="text-xs text-zinc-600">
                DB: {platform?.databaseHealth?.healthy ? 'Healthy' : 'Degraded'} ({platform?.databaseHealth?.mode || '—'})
              </div>
              <div className="text-[11px] text-zinc-500">
                Webhook errs: {platform?.deliveryHealth?.webhookFailures ?? 0} • Email errs:{' '}
                {platform?.deliveryHealth?.emailFailures ?? 0} • 429s: {platform?.deliveryHealth?.rateLimitEvents ?? 0}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-zinc-900">
                <Server className="w-4 h-4 text-[#0B5D4B]" />
                <span>Plan Distribution (Sanitized Aggregate)</span>
              </div>
              <div className="space-y-2.5">
                {Object.entries(platform?.planDistribution || {}).map(([plan, count]: [string, any]) => (
                  <div
                    key={plan}
                    className="flex items-center justify-between p-3 rounded-xl bg-zinc-50 border border-zinc-100 text-xs"
                  >
                    <span className="font-semibold text-zinc-800 uppercase">{plan}</span>
                    <span className="font-mono font-bold text-zinc-900">{count} users</span>
                  </div>
                ))}
                {Object.keys(platform?.planDistribution || {}).length === 0 && (
                  <p className="text-xs text-zinc-500">No subscription records recorded yet.</p>
                )}
              </div>
            </div>

            <div className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-zinc-900">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Recent Security Guard Events</span>
              </div>
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {securityEvents.slice(0, 6).map((evt) => (
                  <div
                    key={evt.id}
                    className="p-3 rounded-xl bg-zinc-50 border border-zinc-100 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-zinc-900">{evt.type}</span>
                      <span className="text-[10px] font-mono text-zinc-500">
                        {new Date(evt.timestamp || (evt as any).createdAt || Date.now()).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-zinc-600">{evt.summary}</p>
                  </div>
                ))}
                {securityEvents.length === 0 && (
                  <p className="text-xs text-zinc-500">No security guard alerts logged.</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Users Tab */}
      {activeTab === 'users' && (
        <div className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userQuery}
                onChange={(e) => setUserQuery(e.target.value)}
                placeholder="Search sanitized accounts by name or masked email..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-zinc-200 text-xs focus:outline-none focus:ring-2 focus:ring-zinc-900/10"
              />
            </div>
            <span className="text-[11px] text-zinc-500">
              Only operational metadata shown; private keys & workspace research remain isolated.
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-[11px] uppercase tracking-wider text-zinc-500">
                  <th className="py-2.5 pr-4">User</th>
                  <th className="py-2.5 pr-4">Role</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 pr-4">Plan</th>
                  <th className="py-2.5 pr-4">Workspaces</th>
                  <th className="py-2.5 text-right">Governance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-zinc-50/70">
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-zinc-900">{u.name}</div>
                      <div className="text-[11px] text-zinc-500 font-mono">{u.email}</div>
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          u.role === 'SUPER_ADMIN'
                            ? 'bg-amber-100 text-amber-800'
                            : u.role === 'ADMIN'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-zinc-100 text-zinc-700'
                        }`}
                      >
                        {u.role || 'USER'}
                      </span>
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          u.status === 'ACTIVE'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {u.status || 'ACTIVE'}
                      </span>
                    </td>
                    <td className="py-3 pr-4 font-mono uppercase">{u.planId || 'free'}</td>
                    <td className="py-3 pr-4 font-mono">{u.workspaceCount ?? 0}</td>
                    <td className="py-3 text-right space-x-2">
                      {!u.isFounder && isFounder ? (
                        <>
                          <button
                            disabled={busyId === u.id}
                            onClick={() => handleToggleUserRole(u)}
                            className="px-2.5 py-1 rounded-lg border border-zinc-200 hover:bg-zinc-100 text-[11px] font-semibold text-zinc-700 cursor-pointer disabled:opacity-50"
                          >
                            {u.role === 'ADMIN' ? 'Demote' : 'Make Admin'}
                          </button>
                          <button
                            disabled={busyId === u.id}
                            onClick={() => handleToggleUserStatus(u)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${
                              u.status === 'ACTIVE'
                                ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                            }`}
                          >
                            {u.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                          </button>
                        </>
                      ) : (
                        <span className="text-[11px] text-zinc-400">
                          {u.isFounder ? 'Protected Founder' : 'View Only'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Jobs Tab */}
      {activeTab === 'jobs' && (
        <div className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-4">
          <div className="text-xs text-zinc-600">
            Operational queue health across workspaces (metadata-only view; evidence and reports stay tenant-isolated).
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-[11px] uppercase tracking-wider text-zinc-500">
                  <th className="py-2.5 pr-4">Job ID</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 pr-4">Stage / Progress</th>
                  <th className="py-2.5 pr-4">Created</th>
                  <th className="py-2.5 text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {jobs.map((job) => (
                  <tr key={job.id} className="hover:bg-zinc-50/70">
                    <td className="py-3 pr-4">
                      <div className="font-mono font-semibold text-zinc-900">{job.id}</div>
                      <div className="text-[11px] text-zinc-500">{job.workspaceId}</div>
                    </td>
                    <td className="py-3 pr-4">
                      <span className="px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-800 text-[10px] font-bold uppercase">
                        {job.status}
                      </span>
                    </td>
                    <td className="py-3 pr-4">
                      <div className="text-zinc-800 font-medium">{job.currentStage || '—'}</div>
                      <div className="text-[11px] text-zinc-500">{job.progress ?? 0}%</div>
                    </td>
                    <td className="py-3 pr-4 text-zinc-500">
                      {job.createdAt ? new Date(job.createdAt).toLocaleString() : '—'}
                    </td>
                    <td className="py-3 text-right space-x-2">
                      {['queued', 'validating', 'researching', 'extracting', 'normalizing', 'analyzing', 'generating', 'generating_tasks', 'quality_check'].includes(job.status) && (
                        <button
                          disabled={busyId === job.id}
                          onClick={() => handleCancelJob(job.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <XCircle className="w-3 h-3" />
                          <span>Cancel</span>
                        </button>
                      )}
                      {['failed', 'partial', 'cancelled'].includes(job.status) && (
                        <button
                          disabled={busyId === job.id}
                          onClick={() => handleRetryJob(job.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-[#0B5D4B] border border-emerald-200 hover:bg-emerald-100 text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Retry</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {jobs.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-zinc-500">
                      No research jobs logged yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Security Tab */}
      {activeTab === 'security' && (
        <div className="bg-white border border-zinc-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-zinc-900">Live Security & Tenant Boundary Log</h3>
            <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Fail-Closed Guard Active</span>
            </span>
          </div>
          <div className="space-y-2">
            {securityEvents.map((evt) => (
              <div
                key={evt.id}
                className="p-3.5 rounded-xl bg-zinc-50 border border-zinc-200/80 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-zinc-900 text-white text-[10px] font-mono font-bold">
                      {evt.type}
                    </span>
                    {evt.endpoint && (
                      <span className="font-mono text-[11px] text-zinc-500">{evt.endpoint}</span>
                    )}
                  </div>
                  <p className="text-zinc-700">{evt.summary}</p>
                </div>
                <div className="text-[11px] font-mono text-zinc-500 text-right shrink-0">
                  <div>{evt.actorEmailMasked || 'anonymous'}</div>
                  <div>{new Date(evt.timestamp || (evt as any).createdAt || Date.now()).toLocaleString()}</div>
                </div>
              </div>
            ))}
            {securityEvents.length === 0 && (
              <div className="py-8 text-center text-xs text-zinc-500">
                No security boundary events triggered yet.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
