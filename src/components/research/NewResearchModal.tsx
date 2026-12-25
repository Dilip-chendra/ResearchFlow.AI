import React, { useState, useRef, useEffect } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { api } from '../../lib/api';
import { VoiceDictationSection } from './VoiceDictationSection';
import {
  X,
  Sparkles,
  AlertCircle,
  Plus,
  Trash2,
  ArrowRight,
  Mic,
  ChevronDown,
  ChevronUp,
  FileText,
  Upload,
  FileSpreadsheet,
  Download,
  ClipboardPaste,
  Globe,
  Layers,
  Check,
  RefreshCw,
  Edit3
} from 'lucide-react';

type IngestionMode = 'file' | 'paste' | 'discover' | 'manual';

export const NewResearchModal: React.FC = () => {
  const {
    isNewResearchModalOpen,
    setIsNewResearchModalOpen,
    activeWorkspace,
    workspaces,
    addToast,
    setSelectedJobId,
    setActiveView,
    setIsOnboardingOpen,
    refreshActiveResearch
  } = useWorkspace();

  const [businessName, setBusinessName] = useState(activeWorkspace?.businessName || '');
  const [businessDescription, setBusinessDescription] = useState(
    activeWorkspace?.description || ''
  );
  const [campaignObjective, setCampaignObjective] = useState('');
  const [targetAudience, setTargetAudience] = useState(
    activeWorkspace?.targetAudience || ''
  );
  const [showSamplePresets, setShowSamplePresets] = useState(Boolean(activeWorkspace?.isDemo));
  const [researchNotes, setResearchNotes] = useState('');
  const [preferredModel, setPreferredModel] = useState<string>('deepseek/deepseek-v4.1-flash-1017');

  // Ingestion Mode State
  const [ingestionMode, setIngestionMode] = useState<IngestionMode>('file');

  const [competitorUrls, setCompetitorUrls] = useState<string[]>([
    'https://en.wikipedia.org/wiki/Resume',
    'https://news.ycombinator.com',
  ]);
  const [newCompetitorUrl, setNewCompetitorUrl] = useState('');

  // Bulk Paste State
  const [bulkPasteText, setBulkPasteText] = useState('');

  // File Upload State
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // AI Auto-Discovery State
  const [discovering, setDiscovering] = useState(false);
  const [discoveredCompetitors, setDiscoveredCompetitors] = useState<
    Array<{ name: string; url: string; reason?: string; selected: boolean }>
  >([]);

  const [submitting, setSubmitting] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [researchDepth, setResearchDepth] = useState<'quick' | 'detailed' | 'deep'>('detailed');
  const [showAdvancedModel, setShowAdvancedModel] = useState(false);
  const [showVoiceDictation, setShowVoiceDictation] = useState(false);
  const [activeDictationTarget, setActiveDictationTarget] = useState<
    'businessDescription' | 'campaignObjective' | 'targetAudience' | 'notes'
  >('notes');

  useEffect(() => {
    if (isNewResearchModalOpen && activeWorkspace) {
      if (activeWorkspace.businessName) setBusinessName(activeWorkspace.businessName);
      if (activeWorkspace.description) setBusinessDescription(activeWorkspace.description);
      if (activeWorkspace.targetAudience) setTargetAudience(activeWorkspace.targetAudience);
      api.getAIConfig()
        .then(res => {
          if (res?.config?.activeModel) {
            setPreferredModel(res.config.activeModel);
          }
        })
        .catch(() => {});
    }
  }, [isNewResearchModalOpen, activeWorkspace?.id]);

  if (!isNewResearchModalOpen) return null;

  const handleInsertDictatedText = (
    text: string,
    target: 'businessDescription' | 'campaignObjective' | 'targetAudience' | 'notes'
  ) => {
    if (!text.trim()) return;

    if (target === 'businessDescription') {
      setBusinessDescription(prev => (prev.trim() ? `${prev.trim()} ${text.trim()}` : text.trim()));
      addToast('Appended dictated notes to Business Value Proposition', 'success');
    } else if (target === 'campaignObjective') {
      setCampaignObjective(prev => (prev.trim() ? `${prev.trim()} ${text.trim()}` : text.trim()));
      addToast('Appended dictated notes to Campaign Objective', 'success');
    } else if (target === 'targetAudience') {
      setTargetAudience(prev => (prev.trim() ? `${prev.trim()} ${text.trim()}` : text.trim()));
      addToast('Appended dictated notes to Target Audience', 'success');
    } else if (target === 'notes') {
      setResearchNotes(prev => (prev.trim() ? `${prev.trim()}\n${text.trim()}` : text.trim()));
      addToast('Appended dictated notes to Research Directives', 'success');
    }
  };

  const handleStartFieldDictation = (field: 'businessDescription' | 'campaignObjective' | 'targetAudience' | 'notes') => {
    setActiveDictationTarget(field);
    setShowVoiceDictation(true);
  };

  // Helper to extract and normalize URLs from raw text
  const extractUrlsFromText = (text: string): string[] => {
    if (!text) return [];
    // Match http/https URLs or clean domain patterns
    const regex = /(https?:\/\/[^\s,;"'<>()\\]+)/gi;
    const matches = text.match(regex) || [];
    const cleanList: string[] = [];

    for (const raw of matches) {
      try {
        const cleaned = raw.trim().replace(/[.,;:]+$/, '');
        const parsed = new URL(cleaned);
        if (['http:', 'https:'].includes(parsed.protocol)) {
          cleanList.push(parsed.toString());
        }
      } catch {}
    }

    // Also look for line-separated naked domains (e.g. novoresume.com/pricing)
    const lines = text.split(/[\r\n,;]+/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
        if (/^[a-zA-Z0-9][-a-zA-Z0-9]*\.[a-zA-Z]{2,}(\/.*)?$/.test(trimmed)) {
          try {
            const url = new URL(`https://${trimmed}`);
            cleanList.push(url.toString());
          } catch {}
        }
      }
    }

    return Array.from(new Set(cleanList));
  };

  const appendUniqueUrls = (newUrls: string[]) => {
    if (newUrls.length === 0) return;
    const combined = [...competitorUrls];
    let addedCount = 0;

    for (const u of newUrls) {
      if (!combined.includes(u)) {
        combined.push(u);
        addedCount++;
      }
    }

    setCompetitorUrls(combined);
    if (addedCount > 0) {
      addToast(`Added ${addedCount} competitor URL(s) to research queue`, 'success');
      setValidationError(null);
    } else {
      addToast('All URLs were already in the queue (deduplicated)', 'info');
    }
  };

  // Single URL manual add
  const handleAddCompetitorUrl = () => {
    if (!newCompetitorUrl.trim()) return;
    const extracted = extractUrlsFromText(newCompetitorUrl.trim());
    if (extracted.length > 0) {
      appendUniqueUrls(extracted);
      setNewCompetitorUrl('');
    } else {
      setValidationError('Please enter a valid URL starting with https:// or http://');
    }
  };

  const handleRemoveCompetitorUrl = (index: number) => {
    setCompetitorUrls(competitorUrls.filter((_, i) => i !== index));
  };

  const handleClearAllUrls = () => {
    setCompetitorUrls([]);
    addToast('Cleared all competitor URLs', 'info');
  };

  // Handle Multi-line Paste
  const handleApplyBulkPaste = () => {
    if (!bulkPasteText.trim()) {
      addToast('Please paste one or more URLs into the text area', 'warning');
      return;
    }
    const extracted = extractUrlsFromText(bulkPasteText);
    if (extracted.length > 0) {
      appendUniqueUrls(extracted);
      setBulkPasteText('');
    } else {
      setValidationError('No valid URLs found in pasted text. Ensure URLs contain http:// or domain.com');
    }
  };

  // Handle File Upload (CSV, TXT, TSV)
  const processUploadedFile = (file: File) => {
    const validExtensions = ['.csv', '.txt', '.tsv', '.json'];
    const hasValidExt = validExtensions.some(ext => file.name.toLowerCase().endsWith(ext));

    if (!hasValidExt) {
      addToast('Please upload a .csv, .txt, .tsv, or .json file', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target?.result as string;
      if (!content) {
        addToast('File is empty', 'error');
        return;
      }

      const extracted = extractUrlsFromText(content);
      if (extracted.length > 0) {
        appendUniqueUrls(extracted);
        addToast(`Parsed ${extracted.length} valid URL(s) from "${file.name}"`, 'success');
      } else {
        setValidationError(`No valid URLs found in "${file.name}". Ensure columns contain full web addresses.`);
      }
    };
    reader.onerror = () => {
      addToast('Failed to read file', 'error');
    };
    reader.readAsText(file);
  };

  const handleFileDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      processUploadedFile(files[0]);
    }
  };

  // Sample CSV Template Downloader
  const handleDownloadSampleCsv = () => {
    const csvContent = `Competitor Name,Website URL,Category,Notes
Novoresume,https://novoresume.com/pricing,Direct Resume SaaS,Starter tier $19 billed annually
Kickresume,https://kickresume.com/pricing,AI Resume & ATS,Has free single-page tier
Teal,https://www.tealhq.com/features/ai-resume-builder,Career Tech Platform,Subscription based ATS optimizer
Rezi,https://www.rezi.ai/pricing,ATS Optimization AI,Monthly $29 subscription
Enhancv,https://enhancv.com/pricing,Visual Resume Builder,Popular for tech pivoters`;

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', 'researchflow_competitors_sample.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    addToast('Downloaded sample CSV competitor template', 'info');
  };

  // AI 1-Click Competitor Discovery
  const handleAutoDiscoverCompetitors = async () => {
    if (!businessName.trim() && !businessDescription.trim()) {
      addToast('Please enter your Product Name or Business Description first', 'warning');
      return;
    }

    setDiscovering(true);
    try {
      addToast('Scanning market landscape for top competitors...', 'info');
      const res = await api.discoverCompetitors({
        businessName,
        businessDescription,
        targetAudience,
      });

      if (res.competitors && res.competitors.length > 0) {
        const enriched = res.competitors.map(c => ({ ...c, selected: true }));
        setDiscoveredCompetitors(enriched);
        addToast(`Discovered ${res.competitors.length} relevant competitor websites!`, 'success');
      } else {
        addToast('No competitors discovered. Try expanding your business description.', 'warning');
      }
    } catch (err: any) {
      addToast(err.message || 'Failed to auto-discover competitors', 'error');
    } finally {
      setDiscovering(false);
    }
  };

  const handleAddSelectedDiscoveredCompetitors = () => {
    const selectedUrls = discoveredCompetitors.filter(c => c.selected).map(c => c.url);
    if (selectedUrls.length > 0) {
      appendUniqueUrls(selectedUrls);
      setDiscoveredCompetitors([]);
    }
  };

  const handleLoadSample = (preset: 'resume' | 'devtool' | 'water') => {
    if (preset === 'resume') {
      setBusinessName('NextGen Resume AI');
      setBusinessDescription('Evidence-backed resume intelligence calibrated to real hiring benchmarks.');
      setCampaignObjective('Fall Campus Recruiting: Acquire 1,000 university seniors and junior engineers.');
      setTargetAudience('College seniors in CS/Engineering and junior career changers.');
      setCompetitorUrls([
        'https://en.wikipedia.org/wiki/Resume',
        'https://news.ycombinator.com',
      ]);
    } else if (preset === 'devtool') {
      setBusinessName('CloudRunner CI');
      setBusinessDescription('High-speed distributed CI runners with instant caching.');
      setCampaignObjective('Migrate GitHub Actions users with 3x faster build times.');
      setTargetAudience('DevOps engineers and Lead Architects at high-growth startups.');
      setCompetitorUrls([
        'https://en.wikipedia.org/wiki/Continuous_integration',
        'https://github.com',
      ]);
    } else {
      setBusinessName('HydraFlow Sensors');
      setBusinessDescription('Ultrasonic flow meters for municipal wastewater infrastructure.');
      setCampaignObjective('Generate RFP demo requests from municipal water authorities.');
      setTargetAudience('Public works directors and utility managers.');
      setCompetitorUrls([
        'https://en.wikipedia.org/wiki/Flow_measurement',
      ]);
    }
    setValidationError(null);
    addToast(`Loaded ${preset.toUpperCase()} preset parameters`, 'info');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setValidationError(null);

    if (!activeWorkspace?.id) {
      setValidationError('Please finish setting up your workspace before starting research.');
      if (workspaces.length === 0) {
        setIsOnboardingOpen(true);
      }
      return;
    }
    if (!businessName.trim() || !businessDescription.trim()) {
      setValidationError('Please tell us your company, product, or research topic and brief overview.');
      return;
    }
    if (!campaignObjective.trim()) {
      setValidationError('Please enter the main question or goal you want this research to answer.');
      return;
    }
    if (competitorUrls.length === 0) {
      setValidationError('Please include at least one reference or competitor link (or use Auto-Discover below).');
      return;
    }

    try {
      setSubmitting(true);
      const depthLabel =
        researchDepth === 'quick'
          ? 'Quick overview'
          : researchDepth === 'deep'
          ? 'Deep analysis'
          : 'Detailed research';
      const combinedDescription = researchNotes.trim()
        ? `${businessDescription.trim()}\n\n[Research Depth: ${depthLabel}]\n${researchNotes.trim()}`
        : `${businessDescription.trim()}`;

      const job = await api.createResearchJob({
        businessName: businessName.trim(),
        businessDescription: combinedDescription,
        campaignObjective: campaignObjective.trim(),
        targetAudience: targetAudience.trim() || 'Target customers and decision makers',
        competitorUrls,
        preferredModel,
        researchDepth,
      });

      if (!job?.id) {
        throw new Error("We're having trouble saving your research right now. Please try again.");
      }

      let executionStarted = true;
      try {
        await api.runResearchJob(job.id, 'step');
      } catch (runErr: any) {
        executionStarted = false;
        console.warn('Initial stage start warning:', runErr?.message || runErr);
      }

      addToast(
        executionStarted
          ? `Research saved and started with ${competitorUrls.length} source(s).`
          : 'Research saved. Open it anytime to start or resume.',
        executionStarted ? 'success' : 'info'
      );
      setIsNewResearchModalOpen(false);
      setSelectedJobId(job.id);
      setActiveView('research');
      refreshActiveResearch().catch(() => {});
    } catch (err: any) {
      setValidationError(err.message || "We couldn't save your research right now. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-zinc-900/60 backdrop-blur-xs">
      <div className="bg-white w-full max-w-3xl rounded-2xl shadow-2xl border border-zinc-200 overflow-hidden flex flex-col max-h-[94vh] sm:max-h-[92vh]">
        {/* Modal Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-zinc-200 flex items-center justify-between bg-zinc-50/80">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm sm:text-base font-bold text-zinc-900">
                What would you like to research?
              </h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <Layers className="w-3 h-3 text-emerald-600" />
                Saved &amp; Traceable
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-zinc-600">
              Describe your business goal or competitors in plain English to uncover evidence-backed insights and next steps.
            </p>
          </div>
          <button
            onClick={() => setIsNewResearchModalOpen(false)}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-600 hover:bg-zinc-200/60 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1 text-xs">
          {/* Quick Presets (Expanded automatically only in Demo Sandbox) */}
          {!showSamplePresets ? (
            <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#F7F8FA] border border-[#E2E8F0] text-xs">
              <span className="text-[#475569]">Want to test the pipeline without typing competitor specs?</span>
              <button
                type="button"
                onClick={() => setShowSamplePresets(true)}
                className="font-semibold text-[#0B5D4B] hover:underline cursor-pointer shrink-0"
              >
                Load Sample Scenario
              </button>
            </div>
          ) : (
            <div className="p-3 bg-[#ECFDF5] rounded-xl border border-[#A7F3D0] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 text-[#084739] font-semibold text-xs shrink-0">
                <Sparkles className="w-4 h-4 text-[#0B5D4B] shrink-0" />
                <span>Sample Scenarios:</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => handleLoadSample('resume')}
                  className="px-2.5 py-1 bg-white hover:bg-[#ECFDF5] text-[#0B5D4B] font-semibold rounded-md border border-[#A7F3D0] text-[11px] transition-colors cursor-pointer"
                >
                  AI Resume Builder
                </button>
                <button
                  type="button"
                  onClick={() => handleLoadSample('devtool')}
                  className="px-2.5 py-1 bg-white hover:bg-[#ECFDF5] text-[#0B5D4B] font-semibold rounded-md border border-[#A7F3D0] text-[11px] transition-colors cursor-pointer"
                >
                  DevTool CI/CD
                </button>
                <button
                  type="button"
                  onClick={() => handleLoadSample('water')}
                  className="px-2.5 py-1 bg-white hover:bg-[#ECFDF5] text-[#0B5D4B] font-semibold rounded-md border border-[#A7F3D0] text-[11px] transition-colors cursor-pointer"
                >
                  Industrial Hardware
                </button>
              </div>
            </div>
          )}

          {validationError && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Business Name & Target Audience */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
            <div>
              <label className="block font-semibold text-zinc-800 mb-1">
                Product / Business Name *
              </label>
              <input
                type="text"
                value={businessName}
                onChange={e => setBusinessName(e.target.value)}
                placeholder="e.g., Your Product or Company Name"
                required
                className="w-full p-2.5 rounded-lg border border-zinc-300 focus:ring-2 focus:ring-[#0B5D4B] focus:border-[#0B5D4B] outline-none text-xs"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-semibold text-zinc-800">
                  Target Audience *
                </label>
                <button
                  type="button"
                  onClick={() => handleStartFieldDictation('targetAudience')}
                  className="inline-flex items-center gap-1 text-[10px] text-zinc-500 hover:text-[#0B5D4B] transition-colors"
                >
                  <Mic className="w-3 h-3 text-emerald-600" />
                  <span>Dictate</span>
                </button>
              </div>
              <input
                type="text"
                value={targetAudience}
                onChange={e => setTargetAudience(e.target.value)}
                placeholder="e.g., College CS seniors and career pivoters"
                required
                className="w-full p-2.5 rounded-lg border border-zinc-300 focus:ring-2 focus:ring-[#0B5D4B] focus:border-[#0B5D4B] outline-none text-xs"
              />
            </div>
          </div>

          {/* Business Value Proposition */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-semibold text-zinc-800">
                Business Value Proposition & Core Offering *
              </label>
              <button
                type="button"
                onClick={() => handleStartFieldDictation('businessDescription')}
                className="inline-flex items-center gap-1 text-[10px] text-zinc-500 hover:text-[#0B5D4B] transition-colors"
              >
                <Mic className="w-3 h-3 text-emerald-600" />
                <span>Dictate</span>
              </button>
            </div>
            <textarea
              rows={2}
              value={businessDescription}
              onChange={e => setBusinessDescription(e.target.value)}
              placeholder="Describe what your product does and how it differs from generic tools..."
              required
              className="w-full p-2.5 rounded-lg border border-zinc-300 focus:ring-2 focus:ring-[#0B5D4B] focus:border-[#0B5D4B] outline-none text-xs"
            />
          </div>

          {/* Campaign Objective */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-semibold text-zinc-800">
                Campaign Objective *
              </label>
              <button
                type="button"
                onClick={() => handleStartFieldDictation('campaignObjective')}
                className="inline-flex items-center gap-1 text-[10px] text-zinc-500 hover:text-[#0B5D4B] transition-colors"
              >
                <Mic className="w-3 h-3 text-emerald-600" />
                <span>Dictate</span>
              </button>
            </div>
            <input
              type="text"
              value={campaignObjective}
              onChange={e => setCampaignObjective(e.target.value)}
              placeholder="e.g., Fall Campus Recruiting: Acquire 1,000 university seniors"
              required
              className="w-full p-2.5 rounded-lg border border-zinc-300 focus:ring-2 focus:ring-[#0B5D4B] focus:border-[#0B5D4B] outline-none text-xs"
            />
          </div>

          {/* Optional Voice Dictation Drawer */}
          {showVoiceDictation && (
            <div className="p-3 bg-zinc-50 rounded-xl border border-zinc-200">
              <div className="flex items-center justify-between mb-2">
                <span className="font-bold text-zinc-800 text-xs flex items-center gap-1.5">
                  <Mic className="w-3.5 h-3.5 text-[#0B5D4B]" />
                  Voice Dictation (Target: {activeDictationTarget})
                </span>
                <button
                  type="button"
                  onClick={() => setShowVoiceDictation(false)}
                  className="text-zinc-400 hover:text-zinc-600"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <VoiceDictationSection
                activeFieldFocus={activeDictationTarget}
                onInsertText={handleInsertDictatedText}
              />
            </div>
          )}

          {/* Research Depth Cards + Progressive Disclosure for AI Model Routing */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="font-semibold text-zinc-800">Research Depth</label>
              <button
                type="button"
                onClick={() => setShowAdvancedModel(!showAdvancedModel)}
                className="text-[11px] font-semibold text-[#0B5D4B] hover:underline cursor-pointer"
              >
                {showAdvancedModel ? 'Hide advanced AI settings' : 'Advanced AI settings'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                { id: 'quick', title: 'Quick Overview', desc: 'Fast snapshot of key competitor facts & gaps.' },
                { id: 'detailed', title: 'Detailed Research', desc: 'Balanced source checks, findings, and recommendations.' },
                { id: 'deep', title: 'Deep Analysis', desc: 'Full source review, messaging, and execution plan.' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setResearchDepth(opt.id as any)}
                  className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                    researchDepth === opt.id
                      ? 'border-[#0B5D4B] bg-emerald-50/60 text-zinc-900'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-white'
                  }`}
                >
                  <div className="font-bold text-xs">{opt.title}</div>
                  <div className="text-[10px] text-zinc-500 mt-0.5">{opt.desc}</div>
                </button>
              ))}
            </div>

            {showAdvancedModel && (
              <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <label htmlFor="research-model-selector" className="font-bold text-zinc-800 text-xs block">
                    AI Model Preference
                  </label>
                  <span className="text-[11px] text-zinc-500">
                    Automatic free-tier failover is enabled by default.
                  </span>
                </div>
                <select
                  id="research-model-selector"
                  value={preferredModel}
                  onChange={(e) => setPreferredModel(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-zinc-300 bg-white text-xs font-semibold text-zinc-800 focus:outline-none focus:ring-2 focus:ring-[#0B5D4B]"
                >
                  <optgroup label="Default Free Multi-Model Routing">
                    <option value="deepseek/deepseek-v4.1-flash-1017">DeepSeek V4.1 Flash (Default)</option>
                    <option value="moonshotai/kimi-k3.1-pro">Kimi K3.1 Pro (Complex Reasoning)</option>
                    <option value="z-ai/glm-5.3-flash">GLM 5.3 Flash (Structured Extraction)</option>
                    <option value="tencent/hy4-flash">Hy4 Flash (Lightweight)</option>
                  </optgroup>
                  <optgroup label="Additional Configured Providers">
                    <option value="gemini-3-flash-preview">Gemini 3 Flash Preview</option>
                    <option value="openrouter/free">OpenRouter Free Auto-Router</option>
                    <option value="qwen4-max">BANSOS Qwen4 Max</option>
                  </optgroup>
                </select>
              </div>
            )}
          </div>

          {/* ========================================================= */}
          {/* BULK COMPETITOR INGESTION SUITE */}
          {/* ========================================================= */}
          <div className="pt-2 border-t border-zinc-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <label className="font-bold text-zinc-900 flex items-center gap-1.5 text-xs">
                  <Globe className="w-4 h-4 text-[#0B5D4B]" />
                  <span>Competitor Source Ingestion *</span>
                </label>
                <p className="text-[11px] text-zinc-500">
                  Import competitor websites via file upload, multi-line paste, AI discovery, or manual URL entry.
                </p>
              </div>

              {/* Mode Selector Tabs */}
              <div className="flex items-center bg-zinc-100 p-0.5 rounded-lg border border-zinc-200 text-[11px] self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setIngestionMode('file')}
                  className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                    ingestionMode === 'file'
                      ? 'bg-white text-[#0B5D4B] shadow-2xs'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  <Upload className="w-3 h-3" />
                  <span>Upload File</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIngestionMode('paste')}
                  className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                    ingestionMode === 'paste'
                      ? 'bg-white text-[#0B5D4B] shadow-2xs'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  <ClipboardPaste className="w-3 h-3" />
                  <span>Bulk Paste</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIngestionMode('discover')}
                  className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                    ingestionMode === 'discover'
                      ? 'bg-white text-[#0B5D4B] shadow-2xs'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  <Sparkles className="w-3 h-3 text-amber-500" />
                  <span>AI Discover</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIngestionMode('manual')}
                  className={`px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 transition-all cursor-pointer ${
                    ingestionMode === 'manual'
                      ? 'bg-white text-[#0B5D4B] shadow-2xs'
                      : 'text-zinc-600 hover:text-zinc-900'
                  }`}
                >
                  <Edit3 className="w-3 h-3" />
                  <span>Manual</span>
                </button>
              </div>
            </div>

            {/* TAB 1: FILE UPLOAD (CSV, TXT, TSV) */}
            {ingestionMode === 'file' && (
              <div className="space-y-2.5 animate-in fade-in">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.txt,.tsv,.json"
                  onChange={e => {
                    const file = e.target.files?.[0];
                    if (file) processUploadedFile(file);
                    e.target.value = '';
                  }}
                  className="hidden"
                />

                <div
                  onDragOver={e => {
                    e.preventDefault();
                    setIsDraggingFile(true);
                  }}
                  onDragLeave={() => setIsDraggingFile(false)}
                  onDrop={handleFileDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className={`p-6 border-2 border-dashed rounded-xl flex flex-col items-center justify-center text-center cursor-pointer transition-all ${
                    isDraggingFile
                      ? 'border-[#0B5D4B] bg-emerald-50/70 scale-[0.99]'
                      : 'border-zinc-300 hover:border-emerald-400 bg-zinc-50/50 hover:bg-zinc-50'
                  }`}
                >
                  <div className="p-2.5 bg-emerald-100 text-[#0B5D4B] rounded-full mb-2">
                    <FileSpreadsheet className="w-6 h-6" />
                  </div>
                  <p className="font-bold text-zinc-800 text-xs">
                    Drop your CSV, TXT, or Excel list here, or <span className="text-[#0B5D4B] underline">browse</span>
                  </p>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    Automatically extracts all competitor URLs from any column or rows (Up to 500 URLs).
                  </p>
                </div>

                <div className="flex items-center justify-between px-1">
                  <button
                    type="button"
                    onClick={handleDownloadSampleCsv}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B5D4B] hover:text-[#084739] cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Sample CSV Template</span>
                  </button>
                  <span className="text-[10px] text-zinc-400">Supports .csv, .txt, .tsv</span>
                </div>
              </div>
            )}

            {/* TAB 2: MULTI-LINE BULK PASTE */}
            {ingestionMode === 'paste' && (
              <div className="space-y-2 animate-in fade-in">
                <textarea
                  rows={4}
                  value={bulkPasteText}
                  onChange={e => setBulkPasteText(e.target.value)}
                  placeholder="Paste 1 to 500+ competitor URLs, one per line or separated by commas/spaces:&#10;https://novoresume.com/pricing&#10;https://kickresume.com/pricing&#10;https://tealhq.com/features"
                  className="w-full p-2.5 font-mono rounded-lg border border-zinc-300 focus:ring-2 focus:ring-[#0B5D4B] focus:border-[#0B5D4B] outline-none text-xs"
                />
                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-zinc-500">
                    URLs with or without http:// will be automatically normalized.
                  </span>
                  <button
                    type="button"
                    onClick={handleApplyBulkPaste}
                    className="px-3 py-1.5 bg-[#0B5D4B] hover:bg-[#084739] text-white rounded-lg font-bold text-xs flex items-center gap-1.5 shadow-2xs cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Extract & Append URLs</span>
                  </button>
                </div>
              </div>
            )}

            {/* TAB 3: 1-CLICK AI COMPETITOR DISCOVERY */}
            {ingestionMode === 'discover' && (
              <div className="space-y-3 animate-in fade-in bg-amber-50/40 p-4 rounded-xl border border-amber-200/70">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h4 className="font-bold text-amber-950 text-xs flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4 text-amber-600" />
                      <span>Autonomous Competitor Discovery</span>
                    </h4>
                    <p className="text-[11px] text-amber-900/80 mt-0.5">
                      AI scans live market signals to find the top 5–10 direct competitors for "{businessName || 'your business'}".
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={discovering}
                    onClick={handleAutoDiscoverCompetitors}
                    className="px-3.5 py-2 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs cursor-pointer shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${discovering ? 'animate-spin' : ''}`} />
                    <span>{discovering ? 'Scanning Market...' : '✨ Auto-Discover Competitors'}</span>
                  </button>
                </div>

                {discoveredCompetitors.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-amber-200/60">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-zinc-800 text-[11px]">
                        Discovered {discoveredCompetitors.length} Competitors:
                      </span>
                      <button
                        type="button"
                        onClick={handleAddSelectedDiscoveredCompetitors}
                        className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-bold text-[11px] flex items-center gap-1 shadow-2xs cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                        <span>Add Selected to Queue</span>
                      </button>
                    </div>

                    <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                      {discoveredCompetitors.map((item, idx) => (
                        <label
                          key={idx}
                          className="flex items-start gap-2 p-2 bg-white rounded-lg border border-amber-200/80 text-[11px] cursor-pointer hover:bg-amber-50/50"
                        >
                          <input
                            type="checkbox"
                            checked={item.selected}
                            onChange={e => {
                              const updated = [...discoveredCompetitors];
                              updated[idx].selected = e.target.checked;
                              setDiscoveredCompetitors(updated);
                            }}
                            className="mt-0.5 rounded text-[#0B5D4B] focus:ring-[#0B5D4B]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-zinc-900 truncate">{item.name}</span>
                              <span className="font-mono text-[10px] text-zinc-500 truncate max-w-[180px]">{item.url}</span>
                            </div>
                            {item.reason && (
                              <p className="text-[10px] text-zinc-600 mt-0.5 line-clamp-1">{item.reason}</p>
                            )}
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: MANUAL SINGLE URL INPUT */}
            {ingestionMode === 'manual' && (
              <div className="flex flex-col sm:flex-row gap-2 animate-in fade-in">
                <input
                  type="url"
                  value={newCompetitorUrl}
                  onChange={e => setNewCompetitorUrl(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCompetitorUrl();
                    }
                  }}
                  placeholder="https://competitor.com/pricing"
                  className="flex-1 p-2 rounded-lg border border-zinc-300 focus:ring-2 focus:ring-[#0B5D4B] focus:border-[#0B5D4B] outline-none text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddCompetitorUrl}
                  className="px-3 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 font-semibold rounded-lg text-xs flex items-center justify-center gap-1 border border-zinc-200 shrink-0 min-h-[38px] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add URL
                </button>
              </div>
            )}

            {/* ACTIVE SOURCES PREVIEW QUEUE */}
            <div className="pt-2 border-t border-zinc-200">
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-zinc-800 text-xs">
                    Configured Competitor Sources
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                    {competitorUrls.length} total
                  </span>
                </div>

                {competitorUrls.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAllUrls}
                    className="text-[10px] font-semibold text-rose-600 hover:text-rose-800 hover:underline cursor-pointer"
                  >
                    Clear All
                  </button>
                )}
              </div>

              {competitorUrls.length === 0 ? (
                <div className="p-4 bg-zinc-50 border border-zinc-200 rounded-xl text-center text-zinc-500 text-[11px]">
                  No competitor URLs added yet. Use File Upload, Bulk Paste, or AI Auto-Discover above.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                  {competitorUrls.map((url, idx) => (
                    <div
                      key={idx}
                      className="flex items-center justify-between px-3 py-1.5 bg-zinc-50 border border-zinc-200 rounded-lg text-[11px] hover:bg-zinc-100/70 transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0 mr-2">
                        <span className="text-[10px] font-bold text-zinc-400 shrink-0">{idx + 1}.</span>
                        <span className="font-mono text-zinc-700 truncate">{url}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveCompetitorUrl(idx)}
                        className="text-zinc-400 hover:text-rose-600 p-1 shrink-0 cursor-pointer"
                        aria-label="Remove URL"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Modal Footer */}
          <div className="pt-4 border-t border-zinc-200 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3">
            <span className="text-[11px] text-zinc-600 text-center sm:text-left">
              Ready to gather verified facts from {competitorUrls.length} source(s)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsNewResearchModalOpen(false)}
                className="flex-1 sm:flex-initial px-4 py-2 text-zinc-600 hover:bg-zinc-100 rounded-lg font-semibold min-h-[40px] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                id="btn-submit-research-job"
                disabled={submitting || competitorUrls.length === 0}
                className="flex-1 sm:flex-initial px-4 sm:px-5 py-2 bg-[#0B5D4B] hover:bg-[#084739] text-white rounded-lg font-bold shadow-sm flex items-center justify-center gap-1.5 disabled:opacity-50 min-h-[40px] cursor-pointer"
              >
                <span>{submitting ? 'Saving & Starting...' : `Start Research (${competitorUrls.length})`}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
