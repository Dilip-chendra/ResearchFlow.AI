import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Loader2,
  MessageSquare,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { api } from '../../lib/api';
import { CustomerIntelligenceDossier } from '../../types';

export const CustomerIntelligencePanel: React.FC = () => {
  const { activeWorkspace, addToast, setActiveView } = useWorkspace();
  const [dossiers, setDossiers] = useState<CustomerIntelligenceDossier[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [topic, setTopic] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        const res = await api.getVoiceOfCustomerDossiers();
        if (!active) return;
        setDossiers(res.dossiers || []);
        if (res.dossiers?.length) {
          setSelectedId(res.dossiers[0].id);
        }
      } catch (err: any) {
        if (active) addToast(err?.message || 'Failed to load customer intelligence', 'error');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [activeWorkspace?.id]);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (topic.trim().length < 2) {
      addToast('Enter a product, competitor, or customer pain topic (2+ characters).', 'error');
      return;
    }
    try {
      setAnalyzing(true);
      const res = await api.analyzeVoiceOfCustomer({ topic: topic.trim() });
      setDossiers((prev) => [res.dossier, ...prev.filter((d) => d.id !== res.dossier.id)]);
      setSelectedId(res.dossier.id);
      setTopic('');
      addToast(`Collected ${res.dossier.signals.length} anonymized community signals ($0)`, 'success');
    } catch (err: any) {
      addToast(err?.message || 'Customer signal scan failed', 'error');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCreateTask = async (dossierId: string, idx: number) => {
    try {
      await api.createTaskFromVocCluster(dossierId, idx);
      addToast('Created execution task from Voice-of-Customer pain cluster.', 'success');
    } catch (err: any) {
      addToast(err?.message || 'Failed to create execution task', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteVoiceOfCustomerDossier(id);
      const remaining = dossiers.filter((d) => d.id !== id);
      setDossiers(remaining);
      if (selectedId === id) setSelectedId(remaining[0]?.id || null);
      addToast('Deleted customer intelligence dossier.', 'success');
    } catch (err: any) {
      addToast(err?.message || 'Failed to delete dossier', 'error');
    }
  };

  const activeDossier = dossiers.find((d) => d.id === selectedId) || dossiers[0] || null;

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleAnalyze}
        className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-2xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#0B5D4B]" />
              <span>Voice of Customer &amp; Pain-Point Clustering</span>
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Queries Bluesky AT Protocol, Stack Exchange (CC BY-SA 4.0), and Hacker News at $0 spend with automatic PII/handle anonymization and bias disclosure.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[#0B5D4B] text-[10px] font-bold uppercase tracking-wider">
            PII-Anonymized · $0
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1 relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. Stripe billing webhooks, developer onboarding, SaaS seat pricing"
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-zinc-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#0B5D4B]"
            />
          </div>
          <button
            type="submit"
            disabled={analyzing}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#0B5D4B] hover:bg-[#084739] disabled:opacity-60 text-white rounded-xl text-xs font-bold cursor-pointer"
          >
            {analyzing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>{analyzing ? 'Scanning...' : 'Scan Buyer Signals'}</span>
          </button>
        </div>
      </form>

      {loading ? (
        <div className="p-10 text-center text-xs text-zinc-500 bg-white border border-zinc-200 rounded-2xl">
          Loading customer intelligence dossiers...
        </div>
      ) : dossiers.length === 0 ? (
        <div className="p-10 text-center text-xs text-zinc-500 bg-white border border-zinc-200 rounded-2xl">
          No Voice-of-Customer scans yet. Enter a topic above to cluster verified discussions and convert pain themes directly into execution tasks.
        </div>
      ) : (
        <div className="space-y-5">
          {dossiers.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {dossiers.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setSelectedId(d.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                    d.id === activeDossier?.id
                      ? 'bg-[#111210] text-white border-[#111210]'
                      : 'bg-white text-zinc-700 border-zinc-200 hover:border-emerald-300'
                  }`}
                >
                  {d.topic} ({d.clusters.length})
                </button>
              ))}
            </div>
          )}

          {activeDossier && (
            <div className="space-y-5">
              {/* Compliance & Bias Banner */}
              <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-4 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-zinc-900">
                    <ShieldCheck className="w-4 h-4 text-[#0B5D4B]" />
                    <span>Topic: {activeDossier.topic}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setActiveView('tasks')}
                      className="text-[11px] font-semibold text-[#0B5D4B] hover:underline cursor-pointer"
                    >
                      View Execution Tasks →
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(activeDossier.id)}
                      className="text-zinc-400 hover:text-rose-600 cursor-pointer"
                      title="Delete dossier"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <p className="text-[11px] text-zinc-600">{activeDossier.blockedSourcesNotice}</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {activeDossier.biasSummary.map((b, i) => (
                    <span key={i} className="px-2 py-0.5 rounded bg-white border border-zinc-200 text-[10px] text-zinc-600">
                      Bias note: {b}
                    </span>
                  ))}
                </div>
              </div>

              {activeDossier.limitations.length > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-[11px] text-amber-900 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Upstream Source Notices (Zero Fabrication)</span>
                  </div>
                  {activeDossier.limitations.map((lim, i) => (
                    <div key={i}>• {lim}</div>
                  ))}
                </div>
              )}

              {/* Pain Clusters */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {activeDossier.clusters.map((cluster, idx) => (
                  <div
                    key={cluster.id}
                    className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-2xs space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-mono uppercase text-zinc-500">
                          {cluster.mentionCount} signals · {cluster.providers.join(', ')}
                        </span>
                        <h4 className="text-sm font-bold text-zinc-900 mt-0.5">{cluster.theme}</h4>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-[#0B5D4B] text-[10px] font-bold">
                        {cluster.severity}
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      {cluster.representativeClaims.map((c, ci) => (
                        <div key={ci} className="p-2.5 rounded-xl bg-zinc-50 border border-zinc-200/70 text-[11px] text-zinc-700">
                          <p className="leading-snug">"{c.text}"</p>
                          <a
                            href={c.sourceUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 mt-1 text-[10px] font-semibold text-[#0B5D4B] hover:underline"
                          >
                            <span>Source ({c.providerId})</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        </div>
                      ))}
                    </div>

                    <div className="pt-2 border-t border-zinc-100 flex items-center justify-between gap-2">
                      <p className="text-[11px] text-zinc-600 leading-snug flex-1">{cluster.recommendedAction}</p>
                      <button
                        type="button"
                        onClick={() => handleCreateTask(activeDossier.id, idx)}
                        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#111210] hover:bg-zinc-800 text-white rounded-lg text-[10px] font-bold cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Create Task</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* License Attribution Footer */}
              {activeDossier.attributions.length > 0 && (
                <div className="p-3 bg-white border border-zinc-200 rounded-xl flex flex-wrap gap-2 text-[10px] text-zinc-500">
                  {activeDossier.attributions.map((attr, idx) => (
                    <span key={idx} className="px-2 py-0.5 bg-zinc-50 border border-zinc-200 rounded">
                      {attr.attributionText} ({attr.licenseTag})
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
