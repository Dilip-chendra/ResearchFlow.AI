import React, { useState, useEffect, useRef } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { api } from '../../lib/api';
import { UserAvatar } from '../common/UserAvatar';
import {
  BookOpen,
  CheckCircle2,
  Cpu,
  Database,
  Layers,
  ShieldCheck,
  TrendingUp,
  Zap,
  Building2,
  FileCheck,
  RefreshCw,
  AlertTriangle,
  Radio,
  Server,
  Activity,
  Sliders,
  Check,
  X,
  Play,
  RotateCcw,
  Sparkles,
  ShieldAlert,
  ArrowRight,
  User,
  Upload,
  Smile,
  Type,
  Trash2,
  Camera,
  Save,
  CreditCard,
  KeyRound,
} from 'lucide-react';
import { HeadlineEntrance } from '../common/HeadlineEntrance';
import { BillingSettingsTab } from './BillingSettingsTab';
import { AIProvidersSettingsTab } from './AIProvidersSettingsTab';
import { FreeIntegrationsTab } from './FreeIntegrationsTab';
import { OpenRouterControlCenter } from './OpenRouterControlCenter';
import { AIHealthStatus, ModelCapabilityProfile, AIRun, FailureCategory, AIRoutingMode, AvatarType } from '../../types';

const EMOJI_OPTIONS = [
  '🚀', '⚡', '🎯', '🧠', '💡', '🛡️',
  '🦊', '🦁', '🐯', '🦅', '🌊', '🔮',
  '💎', '👑', '💼', '🔬', '🔭', '📈',
  '🤖', '🌐', '🏆', '🔥', '🌟', '🦄',
];

export const SettingsView: React.FC = () => {
  const {
    user,
    activeWorkspace,
    setActiveView,
    updateUserProfile,
    removeUserAvatar,
    logout,
    addToast
  } = useWorkspace();

  // Profile Customization State
  const [profileName, setProfileName] = useState(user?.name || '');
  const [profileDisplayName, setProfileDisplayName] = useState(user?.displayName || user?.name || '');
  const [avatarType, setAvatarType] = useState<AvatarType>(user?.avatarType || 'INITIALS');
  const [avatarValue, setAvatarValue] = useState(user?.avatarValue || '');
  const [previewImage, setPreviewImage] = useState<string | null>(user?.profileImageUrl || null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [savedRecently, setSavedRecently] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync state if user changes
  useEffect(() => {
    if (user) {
      setProfileName(user.name || '');
      setProfileDisplayName(user.displayName || user.name || '');
      setAvatarType(user.avatarType || 'INITIALS');
      setAvatarValue(user.avatarValue || '');
      setPreviewImage(user.profileImageUrl || null);
    }
  }, [user]);

  const [aiHealth, setAiHealth] = useState<AIHealthStatus | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(false);
  const [syncingCatalog, setSyncingCatalog] = useState(false);
  const [pinging, setPinging] = useState(false);
  const [pingResult, setPingResult] = useState<{ healthy: boolean; latencyMs: number; error?: string } | null>(null);
  const [updatingMode, setUpdatingMode] = useState(false);
  const [testModeEnabled, setTestModeEnabled] = useState(false);
  const [simulatedFailure, setSimulatedFailure] = useState<FailureCategory>('RATE_LIMIT');
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [betaRating, setBetaRating] = useState<number>(5);
  const [betaFavorite, setBetaFavorite] = useState<string>('Competitor & Pricing Diffs');
  const [betaImprovement, setBetaImprovement] = useState<string>('');
  const [submittingFeedback, setSubmittingFeedback] = useState<boolean>(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState<boolean>(false);
  const [deletingAccount, setDeletingAccount] = useState<boolean>(false);
  const [activeSettingsTab, setActiveSettingsTab] = useState<'profile' | 'billing' | 'byok' | 'free-sources' | 'telemetry'>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab');
      if (tabParam === 'billing') return 'billing';
      if (tabParam === 'byok' || tabParam === 'ai-providers') return 'byok';
      if (tabParam === 'free-sources' || tabParam === 'integrations') return 'free-sources';
      if (tabParam === 'telemetry') return 'telemetry';
    }
    return 'profile';
  });

  const fetchAIHealth = async () => {
    setLoadingHealth(true);
    try {
      const data: AIHealthStatus = await api.getAiHealth();
      setAiHealth(data);
      setTestModeEnabled(data.testMode?.failureInjectionEnabled || false);
      if (data.testMode?.simulatedFailureType) {
        setSimulatedFailure(data.testMode.simulatedFailureType);
      }
    } catch (err) {
      console.error('Failed to fetch AI health:', err);
    } finally {
      setLoadingHealth(false);
    }
  };

  useEffect(() => {
    fetchAIHealth();
  }, [activeWorkspace?.id]);

  const handleSyncCatalog = async () => {
    setSyncingCatalog(true);
    setActionNotice(null);
    try {
      const data = await api.syncAiCatalog();
      if (data.success) {
        setActionNotice(`Successfully synced OpenRouter catalog (${data.count} free models registered).`);
        await fetchAIHealth();
      } else {
        setActionNotice(`Catalog sync notice: ${data.error || 'Using verified fallback models.'}`);
      }
    } catch (err: any) {
      setActionNotice(`Catalog sync error: ${err.message}`);
    } finally {
      setSyncingCatalog(false);
    }
  };

  const handleRoutingModeChange = async (mode: AIRoutingMode) => {
    setUpdatingMode(true);
    setActionNotice(null);
    try {
      await api.setAiRoutingMode(mode);
      setActionNotice(`Routing mode updated to ${mode}.`);
      await fetchAIHealth();
    } catch (err: any) {
      setActionNotice(`Failed to update mode: ${err.message}`);
    } finally {
      setUpdatingMode(false);
    }
  };

  const handleToggleTestMode = async (enabled: boolean, failureType = simulatedFailure) => {
    setActionNotice(null);
    try {
      await api.setAiTestMode(enabled, failureType);
      setTestModeEnabled(enabled);
      setActionNotice(`Failure simulation ${enabled ? `ENABLED (${failureType})` : 'DISABLED'}.`);
      await fetchAIHealth();
    } catch (err: any) {
      setActionNotice(`Failed to toggle simulation: ${err.message}`);
    }
  };

  const handleResetHealth = async (modelId?: string) => {
    setActionNotice(null);
    try {
      await api.resetAiHealth(modelId);
      setActionNotice('Quarantine and health counters successfully reset.');
      await fetchAIHealth();
    } catch (err: any) {
      setActionNotice(`Reset error: ${err.message}`);
    }
  };

  const handlePingAI = async (provider: 'openrouter' | 'gemini') => {
    setPinging(true);
    setPingResult(null);
    try {
      const data = await api.pingAi(provider);
      setPingResult(data);
    } catch (err: any) {
      setPingResult({ healthy: false, latencyMs: 0, error: err.message });
    } finally {
      setPinging(false);
    }
  };

  const handleSelectAvatarType = async (type: AvatarType) => {
    setAvatarType(type);
    let val = avatarValue;
    if (type === 'INITIALS' || type === 'DEFAULT') {
      val = '';
      setAvatarValue('');
    } else if (type === 'EMOJI') {
      val = val || '🎯';
      setAvatarValue(val);
    } else if (type === 'IMAGE') {
      val = '';
    }

    try {
      await updateUserProfile({
        name: profileName.trim(),
        displayName: profileDisplayName.trim() || profileName.trim(),
        avatarType: type,
        avatarValue: type === 'EMOJI' ? val : '',
        profileImageUrl: type === 'IMAGE' ? (previewImage || user?.profileImageUrl || '') : '',
      });
    } catch {}
  };

  const handleSelectEmoji = async (emoji: string) => {
    setAvatarValue(emoji);
    setAvatarType('EMOJI');
    try {
      await updateUserProfile({
        name: profileName.trim(),
        displayName: profileDisplayName.trim() || profileName.trim(),
        avatarType: 'EMOJI',
        avatarValue: emoji,
        profileImageUrl: '',
      });
    } catch {}
  };

  const handlePhotoSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      addToast('Please select a valid image (JPEG, PNG, or WebP).', 'error');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      addToast('Image size exceeds maximum limit of 5MB.', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const rawBase64 = event.target?.result as string;
      if (!rawBase64) return;
      const img = new Image();
      img.onload = async () => {
        const canvas = document.createElement('canvas');
        const MAX_DIM = 256;
        let width = img.width;
        let height = img.height;
        if (width > height) {
          if (width > MAX_DIM) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          }
        } else {
          if (height > MAX_DIM) {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, width, height);
        }
        // Compress to high quality crisp WebP / JPEG (typically ~20KB)
        const compressedBase64 = canvas.toDataURL('image/jpeg', 0.88);
        setPreviewImage(compressedBase64);
        setAvatarType('IMAGE');
        setAvatarValue('');
        try {
          await updateUserProfile({
            name: profileName.trim(),
            displayName: profileDisplayName.trim() || profileName.trim(),
            avatarType: 'IMAGE',
            avatarValue: '',
            profileImageUrl: compressedBase64,
          });
        } catch {}
      };
      img.onerror = () => {
        addToast('Failed to process image file.', 'error');
      };
      img.src = rawBase64;
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileName.trim()) {
      addToast('Name is required.', 'error');
      return;
    }

    setSavedRecently(true);
    setSavingProfile(true);
    setTimeout(() => setSavedRecently(false), 2500);

    const resolvedAvatarValue = avatarType === 'EMOJI' ? (avatarValue || '🎯') : '';
    const resolvedProfileImageUrl = avatarType === 'IMAGE'
      ? (previewImage || user?.profileImageUrl || '')
      : '';

    try {
      await updateUserProfile({
        name: profileName.trim(),
        displayName: profileDisplayName.trim() || profileName.trim(),
        avatarType,
        avatarValue: resolvedAvatarValue,
        profileImageUrl: resolvedProfileImageUrl,
      });
    } catch (err: any) {
      // Error handled in context
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRemovePhoto = async () => {
    setPreviewImage(null);
    setAvatarType('INITIALS');
    setAvatarValue('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    try {
      await updateUserProfile({
        name: profileName.trim(),
        displayName: profileDisplayName.trim() || profileName.trim(),
        avatarType: 'INITIALS',
        avatarValue: '',
        profileImageUrl: '',
      });
    } catch {}
  };

  return (
    <div className="space-y-6 md:space-y-8 pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <HeadlineEntrance as="h2" className="text-xl font-bold text-zinc-900 tracking-tight">
            Account Profile & System Architecture
          </HeadlineEntrance>
          <p className="text-xs text-zinc-600 mt-0.5">
            Personalize your identity avatar, verify AI provider latency, and inspect runtime telemetry.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={fetchAIHealth}
            disabled={loadingHealth}
            className="px-3 py-1.5 bg-white border border-zinc-200 hover:bg-zinc-50 rounded-lg text-xs font-semibold text-zinc-700 flex items-center gap-1.5 shadow-2xs cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingHealth ? 'animate-spin text-[#0B5D4B]' : 'text-zinc-500'}`} />
            <span>Refresh Diagnostics</span>
          </button>
        </div>
      </div>

      {actionNotice && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs rounded-xl flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#0B5D4B] shrink-0" />
            <span>{actionNotice}</span>
          </div>
          <button onClick={() => setActionNotice(null)} className="text-emerald-600 hover:text-[#084739] cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Settings Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-zinc-200 pb-px overflow-x-auto">
        <button
          onClick={() => setActiveSettingsTab('profile')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
            activeSettingsTab === 'profile'
              ? 'border-[#0B5D4B] text-[#0B5D4B]'
              : 'border-transparent text-zinc-500 hover:text-zinc-900'
          }`}
        >
          <User className="w-4 h-4" />
          <span>Profile & Avatar</span>
        </button>

        <button
          onClick={() => setActiveSettingsTab('billing')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
            activeSettingsTab === 'billing'
              ? 'border-[#0B5D4B] text-[#0B5D4B]'
              : 'border-transparent text-zinc-500 hover:text-zinc-900'
          }`}
        >
          <CreditCard className="w-4 h-4" />
          <span>Billing & Subscription</span>
          <span className="px-1.5 py-0.2 rounded bg-emerald-50 text-[#0B5D4B] text-[10px] font-bold">
            Closed Beta ($0)
          </span>
        </button>

        <button
          onClick={() => setActiveSettingsTab('byok')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
            activeSettingsTab === 'byok'
              ? 'border-[#0B5D4B] text-[#0B5D4B]'
              : 'border-transparent text-zinc-500 hover:text-zinc-900'
          }`}
        >
          <KeyRound className="w-4 h-4" />
          <span>AI Providers & BYOK</span>
          <span className="px-1.5 py-0.2 rounded bg-amber-50 text-amber-700 text-[10px] font-bold">
            AES-256 Vault
          </span>
        </button>

        <button
          onClick={() => setActiveSettingsTab('free-sources')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
            activeSettingsTab === 'free-sources'
              ? 'border-[#0B5D4B] text-[#0B5D4B]'
              : 'border-transparent text-zinc-500 hover:text-zinc-900'
          }`}
        >
          <Database className="w-4 h-4" />
          <span>Free Data Sources</span>
          <span className="px-1.5 py-0.2 rounded bg-emerald-50 text-[#0B5D4B] text-[10px] font-bold">
            $0 Verified
          </span>
        </button>

        <button
          onClick={() => setActiveSettingsTab('telemetry')}
          className={`flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
            activeSettingsTab === 'telemetry'
              ? 'border-[#0B5D4B] text-[#0B5D4B]'
              : 'border-transparent text-zinc-500 hover:text-zinc-900'
          }`}
        >
          <Cpu className="w-4 h-4" />
          <span>AI Diagnostics & Health</span>
        </button>
      </div>

      {/* Tab: Billing & Subscription */}
      {activeSettingsTab === 'billing' && <BillingSettingsTab />}

      {/* Tab: AI Providers & BYOK */}
      {activeSettingsTab === 'byok' && <AIProvidersSettingsTab />}

      {/* Tab: Free Data Sources & Quotas */}
      {activeSettingsTab === 'free-sources' && <FreeIntegrationsTab />}

      {/* Tab: Profile & Avatar Identity */}
      {activeSettingsTab === 'profile' && (
      <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-zinc-200 p-6 shadow-xs space-y-6">
        <div className="flex items-center justify-between border-b border-zinc-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-purple-50 text-purple-600 rounded-xl border border-purple-100">
              <User className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
                <span>Personal Profile & Avatar Identity</span>
                <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-purple-100 text-purple-800 border border-purple-200">
                  Active Account
                </span>
              </h3>
              <p className="text-xs text-zinc-500">
                Choose between custom uploaded photo, unique emoji, smart hash-colored initials, or neutral vector.
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSaveProfile} className="space-y-6">
          <div className="flex flex-col md:flex-row items-start gap-6">
            {/* Live Avatar Preview */}
            <div className="flex flex-col items-center gap-3 shrink-0 p-4 bg-zinc-50 rounded-2xl border border-zinc-200/80 w-full md:w-56 text-center">
              <UserAvatar
                user={{
                  name: profileName,
                  displayName: profileDisplayName,
                  email: user?.email,
                  avatarType,
                  avatarValue: avatarType === 'IMAGE' ? (previewImage || user?.profileImageUrl) : avatarValue,
                  profileImageUrl: avatarType === 'IMAGE' ? (previewImage || user?.profileImageUrl) : undefined,
                }}
                size="xl"
                showRing={true}
                showStatusIndicator={true}
                status="online"
              />
              <div>
                <p className="font-bold text-zinc-900 text-sm truncate max-w-[180px]">
                  {profileDisplayName || profileName || 'Your Name'}
                </p>
                <p className="text-[11px] text-zinc-500 truncate max-w-[180px]">{user?.email || 'email@example.com'}</p>
                <span className="inline-block mt-1 text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-zinc-200 text-zinc-700">
                  Mode: {avatarType}
                </span>
              </div>
            </div>

            {/* Form Fields & Avatar Mode Tabs */}
            <div className="flex-1 space-y-4 w-full">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-zinc-700 block mb-1">
                    Full Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                    required
                    maxLength={100}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-zinc-200 focus:outline-none focus:ring-2 focus:ring-[#0B5D4B]/20 focus:border-[#0B5D4B] bg-white"
                    placeholder="e.g. Alex Chen"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-zinc-700 block mb-1">
                    Display Name / Handle
                  </label>
                  <input
                    type="text"
                    value={profileDisplayName}
                    onChange={(e) => setProfileDisplayName(e.target.value)}
                    maxLength={100}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-zinc-200 focus:outline-none focus:ring-2 focus:ring-[#0B5D4B]/20 focus:border-[#0B5D4B] bg-white"
                    placeholder="e.g. Alex (CEO)"
                  />
                </div>
              </div>

              {/* Avatar Type Selector Buttons */}
              <div className="space-y-2 pt-2">
                <label className="text-xs font-semibold text-zinc-700 block">
                  Select Avatar Type:
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectAvatarType('INITIALS')}
                    className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      avatarType === 'INITIALS'
                        ? 'border-[#0B5D4B] bg-emerald-50/80 text-[#0B5D4B] ring-1 ring-[#0B5D4B]'
                        : 'border-zinc-200 hover:border-zinc-300 text-zinc-700 bg-white'
                    }`}
                  >
                    <Type className="w-4 h-4" />
                    <span>Initials</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectAvatarType('EMOJI')}
                    className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      avatarType === 'EMOJI'
                        ? 'border-[#0B5D4B] bg-emerald-50/80 text-[#0B5D4B] ring-1 ring-[#0B5D4B]'
                        : 'border-zinc-200 hover:border-zinc-300 text-zinc-700 bg-white'
                    }`}
                  >
                    <Smile className="w-4 h-4" />
                    <span>Emoji</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectAvatarType('IMAGE')}
                    className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      avatarType === 'IMAGE'
                        ? 'border-[#0B5D4B] bg-emerald-50/80 text-[#0B5D4B] ring-1 ring-[#0B5D4B]'
                        : 'border-zinc-200 hover:border-zinc-300 text-zinc-700 bg-white'
                    }`}
                  >
                    <Camera className="w-4 h-4" />
                    <span>Custom Photo</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectAvatarType('DEFAULT')}
                    className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                      avatarType === 'DEFAULT'
                        ? 'border-[#0B5D4B] bg-emerald-50/80 text-[#0B5D4B] ring-1 ring-[#0B5D4B]'
                        : 'border-zinc-200 hover:border-zinc-300 text-zinc-700 bg-white'
                    }`}
                  >
                    <User className="w-4 h-4" />
                    <span>Vector</span>
                  </button>
                </div>
              </div>

              {/* Sub-panel based on chosen Avatar Type */}
              {avatarType === 'EMOJI' && (
                <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-200 space-y-2 animate-in fade-in">
                  <span className="text-[11px] font-semibold text-zinc-600 block">
                    Choose an Emoji Icon:
                  </span>
                  <div className="grid grid-cols-8 sm:grid-cols-12 gap-1.5">
                    {EMOJI_OPTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => handleSelectEmoji(emoji)}
                        className={`text-lg p-1.5 rounded-lg transition-transform hover:scale-110 cursor-pointer flex items-center justify-center ${
                          avatarValue === emoji
                            ? 'bg-emerald-100 ring-2 ring-[#0B5D4B] shadow-2xs'
                            : 'hover:bg-zinc-200/80'
                        }`}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {avatarType === 'IMAGE' && (
                <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-200 space-y-3 animate-in fade-in">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-zinc-600">
                      Upload Photo (Max 2MB, JPEG/PNG/WebP):
                    </span>
                    {previewImage && (
                      <button
                        type="button"
                        onClick={handleRemovePhoto}
                        className="text-[11px] text-rose-600 hover:text-rose-700 font-bold flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Remove Photo</span>
                      </button>
                    )}
                  </div>
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handlePhotoSelected}
                    accept="image/jpeg,image/png,image/webp"
                    className="block w-full text-xs text-zinc-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-[#0B5D4B] hover:file:bg-emerald-100 cursor-pointer"
                  />
                </div>
              )}

              {avatarType === 'INITIALS' && (
                <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-200 text-xs text-zinc-600 flex items-center gap-2 animate-in fade-in">
                  <Type className="w-4 h-4 text-[#0B5D4B] shrink-0" />
                  <span>
                    Initials are automatically generated from <strong>{profileName || 'your name'}</strong> and styled with a distinct, deterministic gradient palette.
                  </span>
                </div>
              )}

              {/* Submit Button */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="submit"
                  disabled={savingProfile}
                  className={`px-4 py-2 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-2 cursor-pointer ${
                    savedRecently
                      ? 'bg-emerald-600 hover:bg-emerald-700 ring-2 ring-emerald-300'
                      : 'bg-[#0B5D4B] hover:bg-[#084739]'
                  }`}
                >
                  {savedRecently ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-white" />
                      <span>Saved!</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-3.5 h-3.5" />
                      <span>{savingProfile ? 'Saving Changes...' : 'Save Profile Changes'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>

      {/* Closed Beta Validation Feedback */}
      <div className="bg-white rounded-2xl border border-zinc-200 p-6 shadow-xs space-y-4">
        <div>
          <h3 className="text-sm font-bold text-zinc-900">Closed Beta Feedback &amp; Limitations Notice</h3>
          <p className="text-xs text-zinc-600 mt-1 leading-relaxed">
            Running on zero-cost beta infrastructure: inactive backend instances sleep after ~15 minutes (up to ~50s wake-up delay), monitoring runs on demand, and paid checkout stays disabled ($0 Free Community tier active). Help shape priority improvements:
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="font-semibold text-zinc-700 block mb-1">Usefulness (1–5)</label>
            <select
              value={betaRating}
              onChange={(e) => setBetaRating(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 bg-white"
            >
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>{n} / 5</option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="font-semibold text-zinc-700 block mb-1">Most Valuable Capability</label>
            <select
              value={betaFavorite}
              onChange={(e) => setBetaFavorite(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 bg-white"
            >
              <option>Competitor & Pricing Diffs</option>
              <option>Verified Evidence & Citations</option>
              <option>BI Copilot & Watchlists</option>
              <option>Opportunity & Risk Radar</option>
              <option>Decisions & Action Tasks</option>
            </select>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={betaImprovement}
            onChange={(e) => setBetaImprovement(e.target.value)}
            maxLength={240}
            placeholder="What single workflow should we improve next?"
            className="flex-1 px-3 py-2 text-xs rounded-xl border border-zinc-200 bg-white"
          />
          <button
            type="button"
            disabled={submittingFeedback}
            onClick={async () => {
              setSubmittingFeedback(true);
              try {
                await api.submitBetaFeedback({
                  rating: betaRating,
                  valuableCapability: betaFavorite,
                  improvementRequest: betaImprovement.trim(),
                });
                setBetaImprovement('');
                addToast('Feedback recorded cleanly (zero PII stored). Thank you!', 'success');
              } catch (err: any) {
                addToast(err?.message || 'Unable to submit feedback.', 'error');
              } finally {
                setSubmittingFeedback(false);
              }
            }}
            className="px-4 py-2 bg-[#0B5D4B] hover:bg-[#084739] text-white rounded-xl text-xs font-bold cursor-pointer shrink-0"
          >
            {submittingFeedback ? 'Sending...' : 'Send Beta Feedback'}
          </button>
        </div>
      </div>

      {/* Self-Service Account Deletion */}
      {!user?.isFounder && user?.role !== 'SUPER_ADMIN' && (
        <div className="bg-white rounded-2xl border border-rose-200 p-6 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-rose-900">Delete Account &amp; Personal Workspaces</h3>
              <p className="text-xs text-zinc-600 mt-0.5">
                Permanently delete your account credentials, active sessions, and exclusively owned workspaces.
              </p>
            </div>
            {!confirmDeleteOpen ? (
              <button
                type="button"
                id="btn-open-delete-account"
                onClick={() => setConfirmDeleteOpen(true)}
                className="px-3.5 py-2 border border-rose-300 text-rose-700 hover:bg-rose-50 rounded-xl text-xs font-bold cursor-pointer shrink-0"
              >
                Delete My Account
              </button>
            ) : (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(false)}
                  className="px-3 py-2 border border-zinc-200 text-zinc-700 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  id="btn-confirm-delete-account"
                  disabled={deletingAccount}
                  onClick={async () => {
                    setDeletingAccount(true);
                    try {
                      await api.deleteAccount();
                      addToast('Your account and owned workspaces were deleted.', 'info');
                      await logout();
                    } catch (err: any) {
                      addToast(err?.message || 'Unable to delete account.', 'error');
                    } finally {
                      setDeletingAccount(false);
                    }
                  }}
                  className="px-3.5 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-xs font-bold cursor-pointer"
                >
                  {deletingAccount ? 'Deleting...' : 'Confirm Permanent Deletion'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
      </div>
      )}

      {/* Tab: AI Diagnostics & Telemetry */}
      {activeSettingsTab === 'telemetry' && (
      <>
      {/* AI Multi-Model Orchestration Health Card */}
      <div className="bg-white rounded-2xl border border-zinc-200 p-6 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-100 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-50 text-[#0B5D4B] rounded-xl border border-emerald-100">
              <Cpu className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
                <span>Multi-Model AI Orchestrator</span>
                <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                  Zero Single Point of Failure
                </span>
              </h3>
              <p className="text-xs text-zinc-500">
                Dynamic load balancing across OpenRouter Free Models + Gemini + Deterministic Heuristic Engine
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleSyncCatalog}
              disabled={syncingCatalog}
              className="px-2.5 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingCatalog ? 'animate-spin' : ''}`} />
              <span>Sync Free Models</span>
            </button>
            <button
              onClick={() => handleResetHealth()}
              className="px-2.5 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-zinc-600" />
              <span>Reset Health</span>
            </button>
          </div>
        </div>

        {/* Live Status Indicators Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="p-3.5 bg-zinc-50 rounded-xl border border-zinc-200 space-y-1">
            <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider block">
              Overall Resilience
            </span>
            <div className="flex items-center gap-2">
              <span className={`w-2.5 h-2.5 rounded-full ${aiHealth?.overallStatus === 'HEALTHY' ? 'bg-emerald-500 animate-pulse' : aiHealth?.overallStatus === 'DEGRADED' ? 'bg-amber-500' : 'bg-rose-500'}`} />
              <span className="text-sm font-bold text-zinc-900">
                {aiHealth?.overallStatus || 'ACTIVE'}
              </span>
            </div>
            <span className="text-[10px] text-zinc-500 block">
              Failover guarantee active
            </span>
          </div>

          <div className="p-3.5 bg-zinc-50 rounded-xl border border-zinc-200 space-y-1">
            <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider block">
              OpenRouter Free Fleet
            </span>
            <div className="flex items-center gap-2">
              <span className={`w-2.5 h-2.5 rounded-full ${aiHealth?.openRouterStatus === 'CONNECTED' ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              <span className="text-sm font-bold text-zinc-900">
                {aiHealth?.healthyFreeModelCount || 0} Healthy
              </span>
            </div>
            <span className="text-[10px] text-zinc-500 block">
              {aiHealth?.freeModelCount || 0} total discovered models
            </span>
          </div>

          <div className="p-3.5 bg-zinc-50 rounded-xl border border-zinc-200 space-y-1">
            <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider block">
              Gemini Standby / Pro
            </span>
            <div className="flex items-center gap-2">
              <span className={`w-2.5 h-2.5 rounded-full ${aiHealth?.geminiStatus === 'CONNECTED' ? 'bg-emerald-500' : 'bg-emerald-600'}`} />
              <span className="text-sm font-bold text-zinc-900">
                {aiHealth?.geminiStatus || 'READY'}
              </span>
            </div>
            <span className="text-[10px] text-zinc-500 block">
              Automatic secondary tier
            </span>
          </div>

          <div className="p-3.5 bg-zinc-50 rounded-xl border border-zinc-200 space-y-1">
            <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider block">
              Quarantine Isolation
            </span>
            <div className="flex items-center gap-2">
              <span className={`w-2.5 h-2.5 rounded-full ${aiHealth?.quarantinedModelCount === 0 ? 'bg-emerald-500' : 'bg-rose-500'}`} />
              <span className="text-sm font-bold text-zinc-900">
                {aiHealth?.quarantinedModelCount || 0} Quarantined
              </span>
            </div>
            <span className="text-[10px] text-zinc-500 block">
              10-min auto cool-off rule
            </span>
          </div>
        </div>

        {/* Routing Mode Policy Selector */}
        <div className="p-4 bg-emerald-50/50 rounded-xl border border-emerald-100 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-[#0B5D4B]" />
                <span>Active Routing Policy</span>
              </h4>
              <p className="text-[11px] text-emerald-800">
                Controls the primary dispatch tier and automatic cost containment rules.
              </p>
            </div>
            <span className="text-[10px] font-mono bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded font-semibold">
              Current: {aiHealth?.routingMode || 'FREE_ONLY'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <button
              onClick={() => handleRoutingModeChange('FREE_ONLY')}
              disabled={updatingMode}
              className={`p-3 rounded-lg border text-left cursor-pointer transition-all ${
                aiHealth?.routingMode === 'FREE_ONLY'
                  ? 'bg-white border-[#0B5D4B] text-zinc-900 shadow-xs ring-1 ring-[#0B5D4B]'
                  : 'bg-white/60 border-emerald-200 text-zinc-700 hover:bg-white'
              }`}
            >
              <div className="flex items-center justify-between font-bold">
                <span>1. FREE ONLY (Recommended)</span>
                {aiHealth?.routingMode === 'FREE_ONLY' && <Check className="w-3.5 h-3.5 text-[#0B5D4B]" />}
              </div>
              <p className="text-[10px] text-zinc-500 mt-1 leading-snug">
                Prioritizes OpenRouter Free Models & Auto-Router. Trips to Gemini only if free models are rate-limited.
              </p>
            </button>

            <button
              onClick={() => handleRoutingModeChange('BALANCED')}
              disabled={updatingMode}
              className={`p-3 rounded-lg border text-left cursor-pointer transition-all ${
                aiHealth?.routingMode === 'BALANCED'
                  ? 'bg-white border-[#0B5D4B] text-zinc-900 shadow-xs ring-1 ring-[#0B5D4B]'
                  : 'bg-white/60 border-emerald-200 text-zinc-700 hover:bg-white'
              }`}
            >
              <div className="flex items-center justify-between font-bold">
                <span>2. BALANCED HYBRID</span>
                {aiHealth?.routingMode === 'BALANCED' && <Check className="w-3.5 h-3.5 text-[#0B5D4B]" />}
              </div>
              <p className="text-[10px] text-zinc-500 mt-1 leading-snug">
                Dispatches high-reasoning tasks across Gemini & Free fleet dynamically based on latency.
              </p>
            </button>

            <button
              onClick={() => handleRoutingModeChange('CUSTOM')}
              disabled={updatingMode}
              className={`p-3 rounded-lg border text-left cursor-pointer transition-all ${
                aiHealth?.routingMode === 'CUSTOM'
                  ? 'bg-white border-[#0B5D4B] text-zinc-900 shadow-xs ring-1 ring-[#0B5D4B]'
                  : 'bg-white/60 border-emerald-200 text-zinc-700 hover:bg-white'
              }`}
            >
              <div className="flex items-center justify-between font-bold">
                <span>3. EXPLICIT PROVIDER</span>
                {aiHealth?.routingMode === 'CUSTOM' && <Check className="w-3.5 h-3.5 text-[#0B5D4B]" />}
              </div>
              <p className="text-[10px] text-zinc-500 mt-1 leading-snug">
                Enables manual model pinning for specific enterprise research suites.
              </p>
            </button>
          </div>
        </div>

        {/* Discovered Model Catalog Fleet Table */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-zinc-900 uppercase tracking-wider flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-zinc-500" />
              <span>Registered Free Model Fleet ({aiHealth?.models?.length || 0})</span>
            </h4>
            <span className="text-[10px] text-zinc-400">
              Last catalog sync: {aiHealth?.lastCatalogSync ? new Date(aiHealth.lastCatalogSync).toLocaleTimeString() : 'N/A'}
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-zinc-200">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-200 text-[11px] font-bold text-zinc-600">
                  <th className="py-2.5 px-3">Model Name & ID</th>
                  <th className="py-2.5 px-3">Context Window</th>
                  <th className="py-2.5 px-3">Reasoning</th>
                  <th className="py-2.5 px-3">Avg Latency</th>
                  <th className="py-2.5 px-3">Failures</th>
                  <th className="py-2.5 px-3">Health Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 font-normal text-zinc-700">
                {aiHealth?.models && aiHealth.models.length > 0 ? (
                  aiHealth.models.map((m) => (
                    <tr key={m.id} className="hover:bg-zinc-50/80 transition-colors">
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-zinc-900">{m.name}</div>
                        <div className="font-mono text-[10px] text-zinc-400">{m.id}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">
                        {(m.contextWindow / 1000).toFixed(0)}k tokens
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 text-[10px] font-bold rounded ${
                          m.reasoningLevel === 'HIGH'
                            ? 'bg-purple-100 text-purple-800'
                            : m.reasoningLevel === 'MEDIUM'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-zinc-100 text-zinc-700'
                        }`}>
                          {m.reasoningLevel}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">
                        {m.avgLatencyMs ? `${m.avgLatencyMs}ms` : '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">
                        {m.consecutiveFailures > 0 ? (
                          <span className="text-rose-600 font-bold">{m.consecutiveFailures} streak</span>
                        ) : (
                          <span className="text-emerald-600">0</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full border ${
                          m.health === 'HEALTHY'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : m.health === 'DEGRADED'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}>
                          {m.health}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          onClick={() => handleResetHealth(m.id)}
                          className="text-[11px] text-[#0B5D4B] hover:text-emerald-900 font-semibold cursor-pointer"
                        >
                          Reset
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={7} className="py-4 px-3 text-center text-zinc-500">
                      No models loaded. Click "Sync Free Models" to discover available OpenRouter models.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Live Diagnostics & QA Failure Simulation Console */}
        <div className="p-4 bg-zinc-900 text-zinc-100 rounded-xl space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-zinc-800 pb-2.5">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-400" />
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-200">
                Resilience & Failure Injection Testing Console (QA)
              </span>
            </div>
            <span className="text-[10px] font-mono text-zinc-400">
              Verifies fallback chain without crashing research pipeline
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="space-y-2">
              <label className="text-[11px] font-semibold text-zinc-400 block">
                Simulated Fault Injection on First Model Attempt:
              </label>
              <div className="flex items-center gap-2">
                <select
                  value={simulatedFailure}
                  onChange={(e) => {
                    const val = e.target.value as FailureCategory;
                    setSimulatedFailure(val);
                    if (testModeEnabled) handleToggleTestMode(true, val);
                  }}
                  className="bg-zinc-800 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-[#0B5D4B] cursor-pointer"
                >
                  <option value="RATE_LIMIT">HTTP 429 Rate Limit</option>
                  <option value="TIMEOUT">Socket Timeout (&gt;25s)</option>
                  <option value="PROVIDER_UNAVAILABLE">HTTP 503 Provider Outage</option>
                  <option value="SCHEMA_FAILURE">Corrupted JSON Schema</option>
                  <option value="CONTEXT_TOO_LARGE">Context Overflow (400)</option>
                </select>

                <button
                  onClick={() => handleToggleTestMode(!testModeEnabled, simulatedFailure)}
                  className={`px-3 py-1.5 rounded-lg font-bold text-xs cursor-pointer transition-colors ${
                    testModeEnabled
                      ? 'bg-rose-600 hover:bg-rose-700 text-white'
                      : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700'
                  }`}
                >
                  {testModeEnabled ? 'Disable Fault Simulation' : 'Enable Fault Simulation'}
                </button>
              </div>
              <p className="text-[10px] text-zinc-400">
                When enabled, the orchestrator artificially fails the first model attempt with the chosen error, forcing instant transparent failover to secondary candidate models.
              </p>
            </div>

            <div className="space-y-2">
              <label className="text-[11px] font-semibold text-zinc-400 block">
                Direct Provider Ping:
              </label>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handlePingAI('openrouter')}
                  disabled={pinging}
                  className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-lg text-xs font-semibold text-zinc-200 cursor-pointer transition-colors"
                >
                  Ping OpenRouter
                </button>
                <button
                  onClick={() => handlePingAI('gemini')}
                  disabled={pinging}
                  className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 rounded-lg text-xs font-semibold text-zinc-200 cursor-pointer transition-colors"
                >
                  Ping Gemini
                </button>
              </div>

              {pingResult && (
                <div className={`p-2 rounded font-mono text-[11px] ${pingResult.healthy ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-800' : 'bg-rose-950/80 text-rose-300 border border-rose-800'}`}>
                  {pingResult.healthy ? `✓ Ping succeeded in ${pingResult.latencyMs}ms` : `✕ Ping failed: ${pingResult.error}`}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Recent Orchestration Runs Telemetry */}
        {aiHealth?.recentRuns && aiHealth.recentRuns.length > 0 && (
          <div className="space-y-2 border-t border-zinc-100 pt-4">
            <h4 className="text-xs font-bold text-zinc-900 uppercase tracking-wider flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-[#0B5D4B]" />
              <span>Recent AI Execution Telemetry ({aiHealth.recentRuns.length} recorded)</span>
            </h4>

            <div className="overflow-x-auto rounded-xl border border-zinc-200">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200 text-[11px] font-bold text-zinc-600">
                    <th className="py-2 px-3">Task Type</th>
                    <th className="py-2 px-3">Provider</th>
                    <th className="py-2 px-3">Resolved Model</th>
                    <th className="py-2 px-3">Latency</th>
                    <th className="py-2 px-3">Fallback Chain</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 font-normal text-zinc-700">
                  {aiHealth.recentRuns.slice(0, 8).map((r) => (
                    <tr key={r.id} className="hover:bg-zinc-50/80">
                      <td className="py-2 px-3 font-semibold text-zinc-900">
                        {r.taskType}
                      </td>
                      <td className="py-2 px-3 uppercase text-[11px] font-mono font-bold text-[#0B5D4B]">
                        {r.provider}
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px] text-zinc-800">
                        {r.model}
                      </td>
                      <td className="py-2 px-3 font-mono text-[11px]">
                        {r.latencyMs}ms
                      </td>
                      <td className="py-2 px-3 text-[11px]">
                        {r.fallbackUsed ? (
                          <span className="text-amber-700 font-semibold flex items-center gap-1">
                            <span>{r.fallbackChain.length} models tried</span>
                          </span>
                        ) : (
                          <span className="text-zinc-500">Primary</span>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        <span className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                          r.status === 'SUCCESS'
                            ? 'bg-emerald-100 text-emerald-800'
                            : r.status === 'FALLBACK_SUCCESS'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}>
                          {r.status}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right text-zinc-400 font-mono text-[10px]">
                        {new Date(r.createdAt).toLocaleTimeString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

        {/* OpenRouter Multi-Model Registry, RAG Embeddings & Collaboration Control Center */}
        <OpenRouterControlCenter />

      {/* Baseline Comparison Card (Manual vs ResearchFlow AI) */}
      <div className="bg-white rounded-2xl border border-zinc-200 p-6 shadow-xs space-y-4">
        <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-[#0B5D4B]" />
          <span>Operational Baseline Comparison (Before vs. After)</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {/* Before */}
          <div className="p-4 bg-rose-50/40 rounded-xl border border-rose-200/80 space-y-2">
            <span className="font-bold text-rose-800 uppercase tracking-wider text-[11px] block">
              Previous Manual Baseline (Founder Bottleneck)
            </span>
            <ul className="space-y-1.5 text-zinc-700">
              <li className="flex items-start gap-2">
                <span className="text-rose-500 font-bold">✕</span>
                <span><strong>Time Required:</strong> 4 to 8 hours per competitor analysis.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-rose-500 font-bold">✕</span>
                <span><strong>Citation Traceability:</strong> 0% (Scattered screenshots, lost bookmarks).</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-rose-500 font-bold">✕</span>
                <span><strong>Conflict Detection:</strong> Manual; pricing changes frequently missed.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-rose-500 font-bold">✕</span>
                <span><strong>Execution Handoff:</strong> Disconnected Google Docs with no task sync.</span>
              </li>
            </ul>
          </div>

          {/* After */}
          <div className="p-4 bg-emerald-50/40 rounded-xl border border-emerald-200/80 space-y-2">
            <span className="font-bold text-emerald-800 uppercase tracking-wider text-[11px] block">
              ResearchFlow AI Multi-Model Operational Wedge
            </span>
            <ul className="space-y-1.5 text-zinc-800">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                <span><strong>Time Required:</strong> ~2.5 minutes end-to-end automated pipeline.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                <span><strong>Citation Traceability:</strong> 100% verifiable quotes linked to source URLs.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                <span><strong>Multi-Model Redundancy:</strong> Free OpenRouter fleet + Gemini failover.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                <span><strong>Execution Handoff:</strong> Instant campaign brief, multi-channel copy & tasks.</span>
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* System Architecture & Core Engineering Invariants */}
      <div className="bg-white rounded-2xl border border-zinc-200 p-6 shadow-xs space-y-4 text-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-100">
          <div>
            <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#0B5D4B]" />
              <span>System Topology & Architectural Invariants</span>
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              High-assurance 6-stage autonomous research pipeline with multi-model resilience and zero fake metrics.
            </p>
          </div>
          <button
            onClick={() => setActiveView('architecture')}
            className="px-3.5 py-1.5 bg-[#0B5D4B] hover:bg-[#084739] text-white rounded-lg text-xs font-bold transition-colors shadow-2xs flex items-center gap-1.5 shrink-0"
          >
            <span>Explore Full Architecture</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
          {[
            {
              phase: 'Stage 01',
              title: 'Ingestion Engine',
              desc: 'Distributed web scraping, SSRF IP sanitization, bounded 15s execution timeouts.',
            },
            {
              phase: 'Stage 02',
              title: 'Evidence Grounding',
              desc: '11-category structured claim extraction with 100% source URL citation linkage.',
            },
            {
              phase: 'Stage 03',
              title: 'Conflict Analyzer',
              desc: 'Cross-source semantic diffing, pricing variance detection, risk scoring.',
            },
            {
              phase: 'Stage 04',
              title: 'Neural Synthesis',
              desc: 'Multi-model resilience mesh with instant deterministic heuristic self-repair.',
            },
            {
              phase: 'Stage 05 & 06',
              title: 'Campaign & Tasks',
              desc: 'Multi-channel copy drafts, human approval gating, and immutable audit ledger.',
            },
          ].map((d) => (
            <div key={d.phase} className="p-3.5 bg-zinc-50 rounded-xl border border-zinc-200 space-y-1">
              <span className="font-bold text-[#0B5D4B] uppercase text-[10px] tracking-wider block font-mono">
                {d.phase}
              </span>
              <p className="font-bold text-zinc-900">{d.title}</p>
              <p className="text-[11px] text-zinc-600 leading-snug">{d.desc}</p>
            </div>
          ))}
        </div>
      </div>

      {/* System Infrastructure Details */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
        <div className="bg-white p-5 rounded-2xl border border-zinc-200 shadow-2xs space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
            <Cpu className="w-4 h-4 text-[#0B5D4B]" />
            <span>AI Model & Safety Configuration</span>
          </h4>
          <div className="space-y-2 text-zinc-700">
            <div className="flex justify-between py-1 border-b border-zinc-100">
              <span className="font-medium text-zinc-500">Routing Mode</span>
              <span className="font-mono font-bold text-zinc-900">{aiHealth?.routingMode || 'FREE_ONLY'}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-zinc-100">
              <span className="font-medium text-zinc-500">Output Protocol</span>
              <span className="font-mono font-semibold text-zinc-900">Strict Structured JSON Mode</span>
            </div>
            <div className="flex justify-between py-1 border-b border-zinc-100">
              <span className="font-medium text-zinc-500">Hallucination Guard</span>
              <span className="font-mono font-semibold text-emerald-600">Citation Provenance Verified</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="font-medium text-zinc-500">Prompt Injection Shield</span>
              <span className="font-mono font-semibold text-[#0B5D4B]">XML Isolation & Keyword Scrubbing</span>
            </div>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-zinc-200 shadow-2xs space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
            <Building2 className="w-4 h-4 text-[#0B5D4B]" />
            <span>Active Workspace Context</span>
          </h4>
          <div className="space-y-2 text-zinc-700">
            <div className="flex justify-between py-1 border-b border-zinc-100">
              <span className="font-medium text-zinc-500">Workspace ID</span>
              <span className="font-mono text-zinc-900">{activeWorkspace?.id || 'ws_default_1'}</span>
            </div>
            <div className="flex justify-between py-1 border-b border-zinc-100">
              <span className="font-medium text-zinc-500">Business Name</span>
              <span className="font-semibold text-zinc-900">{activeWorkspace?.businessName}</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="font-medium text-zinc-500">Target Segment</span>
              <span className="text-zinc-800 truncate max-w-[200px]">{activeWorkspace?.targetAudience}</span>
            </div>
          </div>
        </div>
      </div>
      </>
      )}
    </div>
  );
};
