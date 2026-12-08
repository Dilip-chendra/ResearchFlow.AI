import React, { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useWorkspace } from '../../context/WorkspaceContext';
import { DlNewModelMetadata, DlNewRateLimitState, DlNewStatusResponse } from '../../types';
import {
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Send,
  Clock,
  ArrowRightLeft,
  Radio,
} from 'lucide-react';

interface RateLimitBannerState {
  modelId: string;
  message: string;
  resetAtUtc: string;
  suggestedFallbackModel?: string;
}

export const DlNewControlPanel: React.FC<{ onStatusRefresh?: () => void }> = ({ onStatusRefresh }) => {
  const { activeWorkspace, addToast } = useWorkspace();
  const [status, setStatus] = useState<DlNewStatusResponse | null>(null);
  const [selectedModel, setSelectedModel] = useState<string>('deepseek/deepseek-v4.1-flash-1017');
  const [loading, setLoading] = useState(true);
  const [activating, setActivating] = useState(false);

  // Live SSE streaming research/chat test state
  const [prompt, setPrompt] = useState('List 3 sharp B2B differentiation angles for an AI competitive intelligence platform in bullet points.');
  const [streaming, setStreaming] = useState(false);
  const [streamedText, setStreamedText] = useState('');
  const [reasoningPreview, setReasoningPreview] = useState('');
  const [planNotice, setPlanNotice] = useState<string | null>(null);
  const [streamMeta, setStreamMeta] = useState<{ model?: string; latencyMs?: number } | null>(null);
  const [rateLimitBanner, setRateLimitBanner] = useState<RateLimitBannerState | null>(null);

  const loadStatus = async () => {
    setLoading(true);
    try {
      const res = await api.getDlNewStatus();
      setStatus(res);
      setSelectedModel(res.activeModel || res.defaultModel || 'deepseek/deepseek-v4.1-flash-1017');
      const pausedState = res.rateLimitStates.find((r) => r.paused);
      if (pausedState) {
        setRateLimitBanner({
          modelId: pausedState.modelId,
          message: pausedState.message,
          resetAtUtc: pausedState.resetAtUtc,
        });
      }
    } catch (err: any) {
      console.error('Failed to load dl.new status:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, [activeWorkspace?.id]);

  const handleSelectActiveModel = async (modelId: string) => {
    setSelectedModel(modelId);
    setActivating(true);
    try {
      await api.updateAIConfig({
        activeProvider: 'DL_NEW',
        activeModel: modelId,
      });
      addToast(`Active model switched to ${modelId} (dl.new)`, 'success');
      setRateLimitBanner(null);
      await loadStatus();
      onStatusRefresh?.();
    } catch (err: any) {
      addToast(err.message || 'Failed to switch dl.new active model', 'error');
    } finally {
      setActivating(false);
    }
  };

  const handleRunStream = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!prompt.trim() || streaming) return;

    setStreaming(true);
    setStreamedText('');
    setReasoningPreview('');
    setPlanNotice(null);
    setStreamMeta(null);
    setRateLimitBanner(null);

    try {
      await api.streamDlNewChat(
        { prompt: prompt.trim(), modelId: selectedModel },
        {
          onNotice: (msg) => setPlanNotice(msg),
          onReasoning: (chunk) => setReasoningPreview((prev) => (prev + chunk).slice(-320)),
          onDelta: (chunk) => setStreamedText((prev) => prev + chunk),
          onDone: (meta) => {
            setStreamMeta(meta);
            addToast(`Stream completed via ${meta.model || selectedModel} (${meta.latencyMs || 0}ms)`, 'success');
          },
          onRateLimit: (info) => {
            setRateLimitBanner({
              modelId: selectedModel,
              message: info.error,
              resetAtUtc: info.resetAtUtc,
              suggestedFallbackModel: info.suggestedFallbackModel,
            });
          },
        }
      );
    } catch (err: any) {
      if (err?.status === 429 || err?.code === 'DL_NEW_WEEKLY_RATE_LIMIT') {
        setRateLimitBanner({
          modelId: selectedModel,
          message: err.message,
          resetAtUtc: err.resetAtUtc || status?.nextMondayResetUtc || 'Monday 00:00 UTC',
          suggestedFallbackModel: err.suggestedFallbackModel,
        });
        addToast('dl.new weekly rate limit paused (HTTP 429). Switch models or wait until Monday 00:00 UTC.', 'error');
      } else {
        addToast(err.message || 'Streaming error from dl.new', 'error');
      }
    } finally {
      setStreaming(false);
    }
  };

  const handleClearPause = async () => {
    try {
      await api.resetDlNewPause();
      setRateLimitBanner(null);
      await loadStatus();
      addToast('Cleared local dl.new weekly pause state.', 'info');
    } catch (err: any) {
      addToast(err.message || 'Failed to clear pause state', 'error');
    }
  };

  const models: DlNewModelMetadata[] = status?.models || [];
  const rateMap = new Map<string, DlNewRateLimitState>(
    (status?.rateLimitStates || []).map((r) => [r.modelId, r])
  );

  return (
    <div id="dlnew-control-panel" className="bg-white rounded-2xl border border-zinc-200 p-6 shadow-2xs space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-100 pb-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-100 text-sky-600">
            <Radio className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-bold text-zinc-900">dl.new Multi-Model Gateway & Live Streaming</h4>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                  status?.configured
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-zinc-100 text-zinc-600 border-zinc-200'
                }`}
              >
                {status?.configured ? 'Ready (Server / BYOK)' : 'Unconfigured'}
              </span>
            </div>
            <p className="text-xs text-zinc-500 mt-0.5">
              OpenAI-compatible endpoint (<code className="text-[11px] font-mono text-zinc-700">https://api.dl.new/v1</code>) routing DeepSeek, Kimi, GLM, and Hy4 with SSE streaming.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={loadStatus}
          disabled={loading}
          className="px-3 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-700 flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Weekly HTTP 429 Rate-Limit Pause Alert */}
      {rateLimitBanner && (
        <div
          id="dlnew-rate-limit-banner"
          className="p-4 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 space-y-2.5"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs space-y-1 flex-1">
              <p className="font-bold text-amber-900">
                Weekly Rate-Limit Paused (HTTP 429) &bull; Resets Monday 00:00 UTC
              </p>
              <p className="leading-relaxed text-amber-900/90">{rateLimitBanner.message}</p>
              <p className="text-[11px] font-mono text-amber-800 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                <span>Next Weekly Reset: {rateLimitBanner.resetAtUtc}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pl-6">
            {rateLimitBanner.suggestedFallbackModel &&
              models.some((m) => m.id === rateLimitBanner.suggestedFallbackModel) && (
                <button
                  type="button"
                  onClick={() => handleSelectActiveModel(rateLimitBanner.suggestedFallbackModel!)}
                  className="px-3 py-1.5 rounded-lg bg-amber-900 text-white hover:bg-amber-800 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowRightLeft className="w-3 h-3" />
                  <span>Switch to {rateLimitBanner.suggestedFallbackModel}</span>
                </button>
              )}
            <button
              type="button"
              onClick={handleClearPause}
              className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white hover:bg-amber-100/60 text-[11px] font-semibold text-amber-900 cursor-pointer"
            >
              Clear Pause Status
            </button>
          </div>
        </div>
      )}

      {/* 4 Registered Model Selector Cards */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <label className="text-xs font-bold text-zinc-800">dl.new Model Selector</label>
          <span className="text-[11px] text-zinc-500">
            Default: <code className="font-mono text-zinc-700">deepseek/deepseek-v4.1-flash-1017</code>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {models.map((m) => {
            const isSelected = selectedModel === m.id;
            const pauseState = rateMap.get(m.id);
            const isPaused = Boolean(pauseState?.paused);

            return (
              <button
                key={m.id}
                type="button"
                disabled={activating}
                onClick={() => handleSelectActiveModel(m.id)}
                data-dlnew-model={m.id}
                className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                  isSelected
                    ? 'border-sky-600 bg-sky-50/40 ring-2 ring-sky-500/20 shadow-2xs'
                    : 'border-zinc-200 bg-white hover:border-zinc-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
                    {isSelected && <CheckCircle2 className="w-3.5 h-3.5 text-sky-600 shrink-0" />}
                    <span>{m.shortLabel}</span>
                  </span>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                      isPaused
                        ? 'bg-amber-100 text-amber-800'
                        : m.isDefault
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-zinc-100 text-zinc-700'
                    }`}
                  >
                    {isPaused ? '429 Paused' : m.tierLabel}
                  </span>
                </div>
                <p className="text-[11px] font-mono text-zinc-500 truncate">{m.id}</p>
                <p className="text-[11px] text-zinc-600 mt-1 leading-relaxed">{m.description}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Streaming Research & Chat Test Console */}
      <form onSubmit={handleRunStream} className="p-4 rounded-xl bg-zinc-50 border border-zinc-200 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-zinc-800 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-sky-600" />
            <span>Live SSE Streaming Test ({selectedModel})</span>
          </span>
          {streamMeta && (
            <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
              Completed in {streamMeta.latencyMs || 0}ms
            </span>
          )}
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ask a market research question to test dl.new streaming..."
            className="flex-1 px-3 py-2 bg-white border border-zinc-200 rounded-xl text-xs text-zinc-900 focus:outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
          />
          <button
            type="submit"
            id="btn-dlnew-stream-test"
            disabled={streaming || !prompt.trim()}
            className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{streaming ? 'Streaming...' : 'Stream Response'}</span>
          </button>
        </div>

        {planNotice && (
          <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg">
            {planNotice}
          </p>
        )}

        {(streamedText || reasoningPreview || streaming) && (
          <div
            id="dlnew-stream-output"
            className="p-3 bg-white border border-zinc-200 rounded-xl text-xs text-zinc-800 whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto font-sans"
          >
            {streamedText ? (
              streamedText
            ) : reasoningPreview ? (
              <span className="text-zinc-500 italic">Thinking: {reasoningPreview}</span>
            ) : (
              'Waiting for first token chunk...'
            )}
          </div>
        )}
      </form>
    </div>
  );
};
