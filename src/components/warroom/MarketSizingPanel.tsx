import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calculator,
  ExternalLink,
  Globe,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { api } from '../../lib/api';
import { MarketSizingReport } from '../../types';

export const MarketSizingPanel: React.FC = () => {
  const { activeWorkspace, addToast, setActiveView } = useWorkspace();
  const [reports, setReports] = useState<MarketSizingReport[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [computing, setComputing] = useState(false);

  const [marketName, setMarketName] = useState('B2B SaaS DevTools & Analytics');
  const [regions, setRegions] = useState('USA, IND, DEU');
  const [currency, setCurrency] = useState('USD');
  const [totalAccounts, setTotalAccounts] = useState(50000);
  const [annualAcvNative, setAnnualAcvNative] = useState(2400);
  const [addressablePct, setAddressablePct] = useState(35);
  const [targetSharePct, setTargetSharePct] = useState(4);
  const [horizonYears, setHorizonYears] = useState(3);
  const [baselineRev, setBaselineRev] = useState('');
  const [targetRev, setTargetRev] = useState('');

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        const res = await api.getMarketSizingReports();
        if (!active) return;
        setReports(res.reports || []);
        if (res.reports?.length) setSelectedId(res.reports[0].id);
      } catch (err: any) {
        if (active) addToast(err?.message || 'Failed to load market sizing models', 'error');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [activeWorkspace?.id]);

  const handleCalculate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setComputing(true);
      const regionCodes = regions
        .split(',')
        .map((r) => r.trim().toUpperCase())
        .filter(Boolean)
        .slice(0, 5);
      const res = await api.calculateMarketSizing({
        marketName,
        regionCodes: regionCodes.length ? regionCodes : ['USA', 'IND'],
        currency,
        totalAccounts,
        annualAcvNative,
        addressablePct,
        targetSharePct,
        horizonYears,
        baselineAnnualRevenueUsd: baselineRev ? Number(baselineRev) : undefined,
        targetEndRevenueUsd: targetRev ? Number(targetRev) : undefined,
        includeLiveMacro: true,
      });
      setReports((prev) => [res.report, ...prev.filter((r) => r.id !== res.report.id)]);
      setSelectedId(res.report.id);
      addToast('Computed deterministic TAM/SAM/SOM & official macro benchmarks (0 LLM tokens, $0)', 'success');
    } catch (err: any) {
      addToast(err?.message || 'Failed to calculate market size', 'error');
    } finally {
      setComputing(false);
    }
  };

  const handleCreateTask = async (id: string) => {
    try {
      await api.createTaskFromMarketSizing(id);
      addToast('Created GTM validation task from Market Sizing model.', 'success');
    } catch (err: any) {
      addToast(err?.message || 'Failed to create task', 'error');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteMarketSizingReport(id);
      const remaining = reports.filter((r) => r.id !== id);
      setReports(remaining);
      if (selectedId === id) setSelectedId(remaining[0]?.id || null);
      addToast('Deleted market sizing report.', 'success');
    } catch (err: any) {
      addToast(err?.message || 'Delete failed', 'error');
    }
  };

  const active = reports.find((r) => r.id === selectedId) || reports[0] || null;

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleCalculate}
        className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-2xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
              <Calculator className="w-4 h-4 text-[#0B5D4B]" />
              <span>Deterministic Bottom-Up TAM / SAM / SOM &amp; Macro Benchmarks</span>
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              100% deterministic TypeScript arithmetic (0 LLM tokens) paired with live IMF WEO, World Bank, Eurostat &amp; Frankfurter FX rates.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[#0B5D4B] text-[10px] font-bold uppercase tracking-wider">
            0 LLM Tokens · $0
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-zinc-700">Segment Name</label>
            <input
              type="text"
              value={marketName}
              onChange={(e) => setMarketName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#0B5D4B]"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-zinc-700">ISO-3 Regions (e.g. USA, IND, DEU)</label>
            <input
              type="text"
              value={regions}
              onChange={(e) => setRegions(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#0B5D4B]"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-zinc-700">Total Accounts (TAM Universe)</label>
            <input
              type="number"
              min={1}
              value={totalAccounts}
              onChange={(e) => setTotalAccounts(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#0B5D4B]"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2 space-y-1">
              <label className="block text-[11px] font-semibold text-zinc-700">Annual ACV</label>
              <input
                type="number"
                min={1}
                value={annualAcvNative}
                onChange={(e) => setAnnualAcvNative(Number(e.target.value))}
                className="w-full px-2.5 py-2 rounded-xl border border-zinc-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#0B5D4B]"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-zinc-700">CCY</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value)}
                className="w-full px-2 py-2 rounded-xl border border-zinc-200 text-xs bg-white"
              >
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
                <option value="INR">INR</option>
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-zinc-700">Addressable SAM (%)</label>
            <input
              type="number"
              min={0.1}
              max={100}
              step="0.1"
              value={addressablePct}
              onChange={(e) => setAddressablePct(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-zinc-700">Target Share SOM (% of SAM)</label>
            <input
              type="number"
              min={0.01}
              max={100}
              step="0.1"
              value={targetSharePct}
              onChange={(e) => setTargetSharePct(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 text-xs"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-zinc-700">Horizon Years &amp; Rev CAGR</label>
            <div className="grid grid-cols-3 gap-1.5">
              <input
                type="number"
                min={1}
                max={10}
                value={horizonYears}
                onChange={(e) => setHorizonYears(Number(e.target.value))}
                title="Horizon Years"
                className="px-2 py-2 rounded-xl border border-zinc-200 text-xs"
              />
              <input
                type="number"
                placeholder="Start $"
                value={baselineRev}
                onChange={(e) => setBaselineRev(e.target.value)}
                className="px-2 py-2 rounded-xl border border-zinc-200 text-xs"
              />
              <input
                type="number"
                placeholder="End $"
                value={targetRev}
                onChange={(e) => setTargetRev(e.target.value)}
                className="px-2 py-2 rounded-xl border border-zinc-200 text-xs"
              />
            </div>
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={computing}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#0B5D4B] hover:bg-[#084739] disabled:opacity-60 text-white rounded-xl text-xs font-bold cursor-pointer"
            >
              {computing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BarChart3 className="w-3.5 h-3.5" />}
              <span>{computing ? 'Calculating...' : 'Calculate & Fetch Macro'}</span>
            </button>
          </div>
        </div>
      </form>

      {loading ? (
        <div className="p-10 text-center text-xs text-zinc-500 bg-white border border-zinc-200 rounded-2xl">
          Loading market sizing reports...
        </div>
      ) : !active ? (
        <div className="p-10 text-center text-xs text-zinc-500 bg-white border border-zinc-200 rounded-2xl">
          Run the deterministic calculator above to model TAM/SAM/SOM alongside live official macro benchmarks.
        </div>
      ) : (
        <div className="space-y-5">
          {reports.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {reports.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedId(r.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border cursor-pointer ${
                    r.id === active.id
                      ? 'bg-[#111210] text-white border-[#111210]'
                      : 'bg-white text-zinc-700 border-zinc-200 hover:border-emerald-300'
                  }`}
                >
                  {r.marketName} (${Math.round(r.somUsd).toLocaleString()})
                </button>
              ))}
            </div>
          )}

          {/* Top KPI Funnel */}
          <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-2xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-base font-bold text-zinc-900">{active.marketName}</h4>
                <p className="text-[11px] text-zinc-500">
                  Regions: {active.regionCodes.join(', ')} · ACV: {active.annualAcvNative} {active.currency} (USD ${active.annualAcvUsd.toLocaleString()}, FX={active.fxRateToUsd}) · LLM tokens: {active.llmTokensUsed}
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => handleCreateTask(active.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#111210] hover:bg-zinc-800 text-white rounded-lg text-[11px] font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create GTM Task</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('tasks')}
                  className="text-[11px] font-semibold text-[#0B5D4B] hover:underline cursor-pointer"
                >
                  Tasks →
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(active.id)}
                  className="text-zinc-400 hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200">
                <div className="text-[10px] font-mono uppercase text-zinc-500">Total Addressable (TAM)</div>
                <div className="text-lg font-extrabold text-zinc-950 mt-1">${active.tamUsd.toLocaleString()}</div>
              </div>
              <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200">
                <div className="text-[10px] font-mono uppercase text-zinc-500">Serviceable (SAM · {active.addressablePct}%)</div>
                <div className="text-lg font-extrabold text-zinc-950 mt-1">${active.samUsd.toLocaleString()}</div>
              </div>
              <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200">
                <div className="text-[10px] font-mono uppercase text-[#0B5D4B]">Obtainable (SOM · {active.targetSharePct}%)</div>
                <div className="text-lg font-extrabold text-[#0B5D4B] mt-1">${active.somUsd.toLocaleString()}</div>
              </div>
              <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200">
                <div className="text-[10px] font-mono uppercase text-zinc-500">Applied Growth ({active.horizonYears}y)</div>
                <div className="text-lg font-extrabold text-zinc-950 mt-1">{active.cagrPct}% CAGR</div>
              </div>
            </div>

            {/* Transparent Formula Audits */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {active.formulaAudits.map((f, idx) => (
                <div key={idx} className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/80 text-[11px] space-y-1">
                  <div className="flex items-center justify-between font-bold text-zinc-900">
                    <span>{f.metric} Formula Audit</span>
                    <span className="font-mono text-[#0B5D4B]">{f.resultDisplay}</span>
                  </div>
                  <div className="font-mono text-[10px] text-zinc-600">{f.formulaExpression}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Live Official Macro Benchmarks & Projection */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 bg-white border border-zinc-200 rounded-2xl p-5 shadow-2xs space-y-3">
              <h5 className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
                <Globe className="w-4 h-4 text-[#0B5D4B]" />
                <span>Official Macro Context (Separate from Company Projections)</span>
              </h5>
              {active.macroBenchmarks.length === 0 ? (
                <p className="text-xs text-zinc-500">No external macro benchmarks returned for this offline/limited run.</p>
              ) : (
                <div className="space-y-2">
                  {active.macroBenchmarks.map((b, i) => (
                    <div key={i} className="p-3 rounded-xl bg-zinc-50 border border-zinc-200 flex items-start justify-between gap-3 text-xs">
                      <div>
                        <div className="font-bold text-zinc-900">{b.indicatorTitle}</div>
                        <div className="text-[10px] text-zinc-500 mt-0.5">
                          {b.attributionText} · {b.licenseTag} · Period: {b.period}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-mono font-bold text-[#0B5D4B]">
                          {b.value}
                          {b.units === '%' ? '%' : ''}
                        </div>
                        <a
                          href={b.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-0.5 text-[10px] text-zinc-500 hover:text-[#0B5D4B]"
                        >
                          <span>Verify</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 bg-white border border-zinc-200 rounded-2xl p-5 shadow-2xs space-y-3">
              <h5 className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#0B5D4B]" />
                <span>Multi-Year SOM Trajectory ({active.cagrPct}% p.a.)</span>
              </h5>
              <div className="space-y-1.5">
                {active.projectionSeries.map((p) => (
                  <div key={p.year} className="flex items-center justify-between p-2.5 rounded-lg bg-zinc-50 border border-zinc-200/70 text-xs">
                    <span className="font-mono font-semibold text-zinc-700">{p.year}</span>
                    <span className="font-mono font-bold text-zinc-950">${p.somProjectedUsd.toLocaleString()} USD</span>
                  </div>
                ))}
              </div>
              {active.limitations.length > 0 && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{active.limitations.join(' ')}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
