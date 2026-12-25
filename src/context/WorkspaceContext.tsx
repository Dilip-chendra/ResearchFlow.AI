import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Workspace, User, UserSubscription, SubscriptionPlan, QuotaUsageRecord, ResearchJob } from '../types';
import { api, setActiveWorkspaceHeader, setAuthToken, setDemoModeHeader } from '../lib/api';
import { clearWorkspaceQueryCache, queryClient } from '../lib/queryClient';

export type WorkspaceLifecycleStatus =
  | 'initializing'
  | 'auth_required'
  | 'onboarding_required'
  | 'ready'
  | 'error';

export function humanizeUserError(raw?: string): string {
  const msg = String(raw || '').trim();
  if (!msg) return 'Something went wrong. Please try again.';
  const lower = msg.toLowerCase();
  if (lower.includes('db_unavailable') || lower.includes('database unavailable') || lower.includes('pgrst') || lower.includes('neon')) {
    return "We're having trouble saving or loading your information. Please try again.";
  }
  if (lower.includes('rate_limit_unavailable') || lower.includes('too many') || lower.includes('rate limit')) {
    return 'The service is temporarily busy. Please try again shortly.';
  }
  if (lower.includes('research job') && lower.includes('not found')) {
    return 'We could not find this research project in your current workspace. Try refreshing or checking your active workspace.';
  }
  return msg;
}

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  text: string;
}

const ToastListContext = createContext<{ toasts: ToastMessage[]; removeToast: (id: string) => void }>({
  toasts: [],
  removeToast: () => {},
});

export const useToastList = () => useContext(ToastListContext);

interface WorkspaceContextType {
  user: User | null;
  workspaces: Workspace[];
  activeWorkspace: Workspace | null;
  workspaceStatus: WorkspaceLifecycleStatus;
  activeResearchJob: ResearchJob | null;
  refreshActiveResearch: () => Promise<void>;
  setActiveWorkspace: (ws: Workspace) => void;
  createWorkspace: (data: Partial<Workspace>) => Promise<Workspace>;
  isLoading: boolean;
  isAuthenticated: boolean;
  isDemoMode: boolean;
  login: (email: string, password?: string) => Promise<void>;
  signup: (data: {
    email: string;
    password?: string;
    name: string;
    workspaceName?: string;
    businessName?: string;
    industry?: string;
    targetAudience?: string;
  }) => Promise<void>;
  googleLogin: (email: string, name?: string) => Promise<void>;
  loginWithSession: (sessionUser: User, token: string, userWorkspaces: Workspace[]) => void;
  logout: () => Promise<void>;
  enterDemoMode: () => Promise<void> | void;
  exitDemoMode: () => void;
  refreshWorkspaces: () => Promise<void>;
  updateUserProfile: (data: {
    name?: string;
    displayName?: string;
    avatarType?: 'IMAGE' | 'EMOJI' | 'INITIALS' | 'DEFAULT';
    avatarValue?: string;
    profileImageUrl?: string;
  }) => Promise<void>;
  uploadUserAvatar: (imageBase64: string, mimeType?: string) => Promise<void>;
  removeUserAvatar: () => Promise<void>;
  toasts: ToastMessage[];
  addToast: (text: string, type?: 'success' | 'error' | 'info' | 'warning') => void;
  removeToast: (id: string) => void;
  activeView: string;
  setActiveView: (view: string) => void;
  selectedJobId: string | null;
  setSelectedJobId: (id: string | null) => void;
  isNewResearchModalOpen: boolean;
  setIsNewResearchModalOpen: (open: boolean) => void;
  isOnboardingOpen: boolean;
  setIsOnboardingOpen: (open: boolean) => void;
  isMobileNavOpen: boolean;
  setIsMobileNavOpen: (open: boolean) => void;
  subscription: UserSubscription | null;
  subscriptionPlan: SubscriptionPlan | null;
  quotaUsage: QuotaUsageRecord | null;
  refreshSubscription: () => Promise<void>;
  isPricingModalOpen: boolean;
  setIsPricingModalOpen: (open: boolean) => void;
}

const WorkspaceContext = createContext<WorkspaceContextType | undefined>(undefined);

export const VALID_VIEWS = [
  'overview',
  'company',
  'war-room',
  'advantage',
  'research',
  'evidence',
  'intelligence',
  'campaigns',
  'tasks',
  'evaluation',
  'audit',
  'settings',
  'architecture',
  'pricing',
  'admin',
];

const CLIENT_VAULT_KEY = 'rf_client_vault';

export interface ClientAccountBackup {
  email: string;
  name: string;
  displayName?: string;
  avatarType?: 'IMAGE' | 'EMOJI' | 'INITIALS' | 'DEFAULT';
  avatarValue?: string;
  avatarUrl?: string;
  profileImageUrl?: string;
  workspaceName?: string;
  businessName?: string;
  industry?: string;
  updatedAt: string;
}

export function getClientAccountBackup(email: string): ClientAccountBackup | null {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CLIENT_VAULT_KEY);
    if (!raw) return null;
    const accounts: Record<string, ClientAccountBackup> = JSON.parse(raw);
    return accounts[email.trim().toLowerCase()] || null;
  } catch {
    return null;
  }
}

export function saveClientAccountBackup(account: ClientAccountBackup) {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(CLIENT_VAULT_KEY);
    const accounts: Record<string, ClientAccountBackup> = raw ? JSON.parse(raw) : {};
    accounts[account.email.trim().toLowerCase()] = account;
    localStorage.setItem(CLIENT_VAULT_KEY, JSON.stringify(accounts));
  } catch {}
}

export function parseRouteFromLocation(): { view: string; jobId: string | null } {
  if (typeof window === 'undefined') {
    return { view: 'overview', jobId: null };
  }

  const rawPath = window.location.pathname.replace(/^\/+/, '').split('/');
  const searchParams = new URLSearchParams(window.location.search);
  const hash = window.location.hash.replace(/^#/, '').toLowerCase();

  const primaryPath = rawPath[0]?.toLowerCase() || '';
  const secondaryPath = rawPath[1] || null;
  const queryJobId = searchParams.get('jobId') || searchParams.get('id') || secondaryPath;
  const queryView = searchParams.get('view')?.toLowerCase();

  if (VALID_VIEWS.includes(primaryPath)) {
    return { view: primaryPath, jobId: queryJobId };
  }

  if (queryView && VALID_VIEWS.includes(queryView)) {
    return { view: queryView, jobId: queryJobId };
  }

  if (hash && VALID_VIEWS.includes(hash)) {
    return { view: hash, jobId: queryJobId };
  }

  return { view: 'overview', jobId: queryJobId };
}

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => {
    try {
      const saved = localStorage.getItem('rf_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspace, setActiveWorkspaceState] = useState<Workspace | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return !!localStorage.getItem('rf_auth_token') || localStorage.getItem('rf_demo_mode') === 'true';
  });
  const [isLoading, setIsLoading] = useState<boolean>(() => {
    return !!localStorage.getItem('rf_auth_token') || localStorage.getItem('rf_demo_mode') === 'true';
  });
  const [isDemoMode, setIsDemoMode] = useState<boolean>(() => localStorage.getItem('rf_demo_mode') === 'true');
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Initial Route Restoration from URL / Search / Pathname
  const [activeView, setActiveViewState] = useState<string>(() => parseRouteFromLocation().view);
  const [selectedJobId, setSelectedJobIdState] = useState<string | null>(() => parseRouteFromLocation().jobId);
  const [isNewResearchModalOpen, setIsNewResearchModalOpen] = useState<boolean>(false);
  const [isOnboardingOpen, setIsOnboardingOpen] = useState<boolean>(false);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState<boolean>(false);
  const [subscription, setSubscription] = useState<UserSubscription | null>(null);
  const [subscriptionPlan, setSubscriptionPlan] = useState<SubscriptionPlan | null>(null);
  const [quotaUsage, setQuotaUsage] = useState<QuotaUsageRecord | null>(null);
  const [isPricingModalOpen, setIsPricingModalOpen] = useState<boolean>(false);
  const [workspaceStatus, setWorkspaceStatus] = useState<WorkspaceLifecycleStatus>(() =>
    localStorage.getItem('rf_auth_token') || localStorage.getItem('rf_demo_mode') === 'true'
      ? 'initializing'
      : 'auth_required'
  );
  const [activeResearchJob, setActiveResearchJob] = useState<ResearchJob | null>(null);
  const recentToastsRef = useRef<Map<string, number>>(new Map());
  const isNewResearchModalOpenRef = useRef<boolean>(false);
  isNewResearchModalOpenRef.current = isNewResearchModalOpen;
  const activeWorkspaceRef = useRef<Workspace | null>(null);
  activeWorkspaceRef.current = activeWorkspace;

  const refreshSubscription = useCallback(async () => {
    try {
      const res = await api.getSubscription();
      if (res.success) {
        setSubscription(res.subscription);
        setSubscriptionPlan(res.plan);
        setQuotaUsage(res.usage);
      }
    } catch {
      // Fail quietly when session is loading
    }
  }, []);

  const syncBrowserUrl = useCallback((view: string, jobId: string | null) => {
    if (typeof window === 'undefined') return;

    let targetPath = `/${view}`;
    if (jobId && ['research', 'intelligence', 'campaigns'].includes(view)) {
      targetPath = `/${view}/${encodeURIComponent(jobId)}`;
    } else if (jobId && view === 'tasks') {
      targetPath = `/tasks?jobId=${encodeURIComponent(jobId)}`;
    }

    const currentFull = `${window.location.pathname}${window.location.search}`;
    if (currentFull !== targetPath && window.location.pathname !== targetPath) {
      window.history.pushState({ view, jobId }, '', targetPath);
    }
  }, []);

  const setActiveView = useCallback((view: string) => {
    setActiveViewState(view);
    syncBrowserUrl(view, selectedJobId);
  }, [selectedJobId, syncBrowserUrl]);

  const setSelectedJobId = useCallback((jobId: string | null) => {
    setSelectedJobIdState(jobId);
    syncBrowserUrl(activeView, jobId);
  }, [activeView, syncBrowserUrl]);

  // Handle browser Back & Forward navigation (popstate)
  useEffect(() => {
    const handlePopState = () => {
      const { view, jobId } = parseRouteFromLocation();
      setActiveViewState(view);
      setSelectedJobIdState(jobId);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const addToast = useCallback((text: string, type: 'success' | 'error' | 'info' | 'warning' = 'info') => {
    const cleanText = type === 'error' ? humanizeUserError(text) : String(text || '');
    const dedupeKey = `${type}:${cleanText.toLowerCase()}`;
    const now = Date.now();
    const lastSeen = recentToastsRef.current.get(dedupeKey) || 0;
    if (now - lastSeen < 4000) return;
    recentToastsRef.current.set(dedupeKey, now);
    const id = `toast_${now}_${Math.random().toString(36).slice(2, 5)}`;
    setToasts(prev => [...prev, { id, type, text: cleanText }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4500);
  }, []);

  const refreshActiveResearch = useCallback(async () => {
    if (!activeWorkspaceRef.current?.id) {
      setActiveResearchJob(null);
      return;
    }
    try {
      const list = await api.getResearchJobs();
      const candidate =
        list.find((j) =>
          [
            'queued',
            'validating',
            'researching',
            'extracting',
            'normalizing',
            'analyzing',
            'generating',
            'generating_tasks',
            'quality_check',
            'validating_output',
            'paused',
          ].includes(j.status)
        ) ||
        list.find((j) => j.status === 'awaiting_review') ||
        null;
      setActiveResearchJob(candidate);
    } catch {
      // Quietly ignore polling blip on secondary research activity bar
    }
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const setActiveWorkspace = useCallback((ws: Workspace) => {
    clearWorkspaceQueryCache();
    setSelectedJobIdState(null);
    setActiveResearchJob(null);
    setActiveWorkspaceState(ws);
    setActiveWorkspaceHeader(ws.id);
    setWorkspaceStatus('ready');
    addToast(`Active workspace: ${ws.name}`, 'info');
  }, [addToast]);

  const refreshWorkspaces = useCallback(async () => {
    try {
      const data = await api.getMe();
      if (data.user) {
        const resolvedUser: User = { ...data.user };
        try {
          const cachedRaw = localStorage.getItem('rf_user');
          if (cachedRaw) {
            const cachedUser: User = JSON.parse(cachedRaw);
            if (cachedUser && cachedUser.id === data.user.id) {
              if (data.user.avatarType === 'IMAGE' && (!data.user.profileImageUrl || data.user.profileImageUrl.length === 0) && cachedUser.profileImageUrl) {
                resolvedUser.profileImageUrl = cachedUser.profileImageUrl;
                resolvedUser.avatarUrl = cachedUser.avatarUrl || cachedUser.profileImageUrl;
                resolvedUser.avatarValue = cachedUser.avatarValue || cachedUser.profileImageUrl;
              }
            }
          }
        } catch {}

        setUser(resolvedUser);
        try {
          localStorage.setItem('rf_user', JSON.stringify(resolvedUser));
        } catch {
          try {
            const safeResolved = {
              ...resolvedUser,
              avatarValue: resolvedUser.avatarType === 'EMOJI' ? resolvedUser.avatarValue : '',
              avatarUrl: '',
              profileImageUrl: '',
            };
            localStorage.setItem('rf_user', JSON.stringify(safeResolved));
          } catch {}
        }
        setIsAuthenticated(true);
        let fetchedWorkspaces = data.workspaces || [];
        if (fetchedWorkspaces.length === 0 && !isDemoMode) {
          // Cross-instance consistency retry right after signup/workspace creation before concluding empty
          await new Promise((r) => setTimeout(r, 500));
          const retryMe = await api.getMe().catch(() => null);
          if (retryMe?.workspaces && retryMe.workspaces.length > 0) {
            fetchedWorkspaces = retryMe.workspaces;
          }
        }
        setWorkspaces(fetchedWorkspaces);
        if (fetchedWorkspaces.length > 0) {
          const savedWsId = (() => {
            try { return localStorage.getItem('rf_workspace_id'); } catch { return null; }
          })();
          const preferredId = activeWorkspaceRef.current?.id || savedWsId;
          const current = preferredId
            ? fetchedWorkspaces.find(w => w.id === preferredId) || fetchedWorkspaces[0]
            : fetchedWorkspaces[0];
          setActiveWorkspaceState(current);
          setActiveWorkspaceHeader(current.id);
          setWorkspaceStatus('ready');
          setIsOnboardingOpen(false);
        } else if (!activeWorkspaceRef.current && !isDemoMode) {
          setWorkspaceStatus('onboarding_required');
          if (!isNewResearchModalOpenRef.current) {
            setIsOnboardingOpen(true);
          }
        }
      }
    } catch (err: any) {
      // Unauthenticated or network issue
      const isAuthError =
        err?.status === 401 ||
        err?.status === 403 ||
        err?.message?.includes('401') ||
        err?.message?.toLowerCase().includes('unauthenticated') ||
        err?.message?.toLowerCase().includes('authentication required');
      if (isAuthError || (!isDemoMode && !localStorage.getItem('rf_auth_token'))) {
        setAuthToken(null);
        setActiveWorkspaceHeader(null);
        setDemoModeHeader(false);
        setIsDemoMode(false);
        setIsAuthenticated(false);
        setUser(null);
        setWorkspaces([]);
        setActiveWorkspaceState(null);
        try {
          localStorage.removeItem('rf_user');
          localStorage.removeItem('rf_workspace_id');
          localStorage.removeItem('rf_demo_mode');
        } catch {}
        setWorkspaceStatus('auth_required');
      } else {
        setWorkspaceStatus(activeWorkspaceRef.current ? 'ready' : 'error');
      }
    } finally {
      setIsLoading(false);
    }
  }, [activeWorkspace, isDemoMode]);

  const clearScopedClientSession = useCallback(() => {
    clearWorkspaceQueryCache();
    setAuthToken(null);
    setActiveWorkspaceHeader(null);
    setDemoModeHeader(false);
    setIsDemoMode(false);
    setSelectedJobIdState(null);
    setActiveViewState('overview');
    setWorkspaces([]);
    setActiveWorkspaceState(null);
    setSubscription(null);
    setSubscriptionPlan(null);
    setQuotaUsage(null);
    try {
      localStorage.removeItem('rf_user');
      localStorage.removeItem('rf_workspace_id');
      localStorage.removeItem('rf_demo_mode');
      localStorage.removeItem('rf_onboarding_draft_v2');
    } catch {}
  }, []);

  const applyAuthenticatedSession = useCallback((
    sessionUser: User,
    token: string,
    userWorkspaces: Workspace[],
    preferredWorkspaceId?: string,
    isDemo = false
  ) => {
    setSelectedJobIdState(null);
    setActiveViewState('overview');
    setAuthToken(token);
    setDemoModeHeader(isDemo);
    setIsDemoMode(isDemo);
    setUser(sessionUser);
    try {
      localStorage.setItem('rf_user', JSON.stringify(sessionUser));
    } catch {}
    setIsAuthenticated(true);
    setWorkspaces(userWorkspaces || []);
    if (userWorkspaces && userWorkspaces.length > 0) {
      const targetWs =
        (preferredWorkspaceId && userWorkspaces.find(w => w.id === preferredWorkspaceId)) ||
        userWorkspaces[0];
      setActiveWorkspaceState(targetWs);
      setActiveWorkspaceHeader(targetWs.id);
      setWorkspaceStatus('ready');
      setIsOnboardingOpen(false);
    } else {
      setActiveWorkspaceState(null);
      setActiveWorkspaceHeader(null);
      setWorkspaceStatus('onboarding_required');
      setIsOnboardingOpen(true);
    }
    syncBrowserUrl('overview', null);
  }, [syncBrowserUrl]);

  const login = async (email: string, password?: string) => {
    setIsLoading(true);
    const normalizedEmail = email.trim().toLowerCase();
    const clientBackup = getClientAccountBackup(normalizedEmail);
    const sanitizedBackup = clientBackup
      ? {
          email: clientBackup.email,
          name: clientBackup.name,
          displayName: clientBackup.displayName,
          avatarType: clientBackup.avatarType,
          avatarValue: clientBackup.avatarValue,
          avatarUrl: clientBackup.avatarUrl,
          profileImageUrl: clientBackup.profileImageUrl,
          workspaceName: clientBackup.workspaceName,
          businessName: clientBackup.businessName,
          industry: clientBackup.industry,
          updatedAt: clientBackup.updatedAt,
        }
      : undefined;
    try {
      clearScopedClientSession();
      const res = await api.login({ email: normalizedEmail, password, clientAccountSync: sanitizedBackup });
      applyAuthenticatedSession(res.user, res.token, res.workspaces, res.activeWorkspaceId, false);

      // Refresh non-sensitive display metadata backup only (never store password in browser storage)
      saveClientAccountBackup({
        email: normalizedEmail,
        name: res.user.name,
        displayName: res.user.displayName,
        avatarType: res.user.avatarType,
        avatarValue: res.user.avatarValue,
        avatarUrl: res.user.avatarUrl,
        profileImageUrl: res.user.profileImageUrl,
        workspaceName: res.workspaces[0]?.name,
        businessName: res.workspaces[0]?.businessName,
        industry: res.workspaces[0]?.industry,
        updatedAt: new Date().toISOString(),
      });

      addToast(`Welcome back, ${res.user.name}!`, 'success');
    } catch (err: any) {
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const signup = async (data: {
    email: string;
    password?: string;
    name: string;
    inviteCode?: string;
    workspaceName?: string;
    businessName?: string;
    industry?: string;
    targetAudience?: string;
  }) => {
    setIsLoading(true);
    const normalizedEmail = data.email.trim().toLowerCase();
    try {
      clearScopedClientSession();
      const res = await api.signup({
        ...data,
        email: normalizedEmail,
      });
      applyAuthenticatedSession(res.user, res.token, res.workspaces, res.activeWorkspaceId, false);

      saveClientAccountBackup({
        email: normalizedEmail,
        name: data.name.trim(),
        workspaceName: data.workspaceName,
        businessName: data.businessName,
        industry: data.industry,
        updatedAt: new Date().toISOString(),
      });

      addToast(`Account created! Welcome to ResearchFlow, ${res.user.name}.`, 'success');
    } catch (err: any) {
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const googleLogin = async (email: string, name?: string) => {
    setIsLoading(true);
    try {
      clearScopedClientSession();
      const res = await api.googleLogin({ email, name });
      applyAuthenticatedSession(res.user, res.token, res.workspaces, res.activeWorkspaceId, false);
      addToast(`Signed in as ${res.user.name}`, 'success');
    } catch (err: any) {
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const loginWithSession = (sessionUser: User, token: string, userWorkspaces: Workspace[]) => {
    clearScopedClientSession();
    applyAuthenticatedSession(sessionUser, token, userWorkspaces, userWorkspaces[0]?.id, false);
  };

  const logout = async () => {
    try {
      await api.logout();
    } catch {
      // continue logout locally
    }
    clearScopedClientSession();
    setUser(null);
    setIsAuthenticated(false);
    setWorkspaceStatus('auth_required');
    setActiveResearchJob(null);
    syncBrowserUrl('overview', null);
    addToast('Signed out successfully.', 'info');
  };

  const enterDemoMode = async () => {
    setIsLoading(true);
    try {
      const res = await api.enterDemoSession();
      clearScopedClientSession();
      applyAuthenticatedSession(res.user, res.token, res.workspaces, res.activeWorkspaceId, true);
      addToast('Demo Mode active: exploring isolated sample sandbox.', 'info');
    } catch (err: any) {
      addToast(err?.message || 'Unable to enter demo sandbox.', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const exitDemoMode = () => {
    logout();
  };

  const updateUserProfile = async (data: {
    name?: string;
    displayName?: string;
    avatarType?: 'IMAGE' | 'EMOJI' | 'INITIALS' | 'DEFAULT';
    avatarValue?: string;
    profileImageUrl?: string;
  }) => {
    const updatedUser: User = {
      ...(user || {
        id: 'usr_default_user',
        email: 'user@company.com',
        createdAt: new Date().toISOString(),
      }),
      name: data.name?.trim() || user?.name || 'User',
      displayName: data.displayName?.trim() || data.name?.trim() || user?.displayName || user?.name || 'User',
      avatarType: data.avatarType || user?.avatarType || 'INITIALS',
      avatarValue: data.avatarValue !== undefined ? data.avatarValue : (user?.avatarValue || ''),
      profileImageUrl: data.profileImageUrl !== undefined ? data.profileImageUrl : (user?.profileImageUrl || ''),
      avatarUrl: data.profileImageUrl !== undefined ? data.profileImageUrl : (user?.avatarUrl || ''),
      updatedAt: new Date().toISOString(),
    };

    // 1. Instant optimistic update for 0ms visual latency
    setUser(updatedUser);
    try {
      localStorage.setItem('rf_user', JSON.stringify(updatedUser));
    } catch {
      try {
        const safeOptimistic = {
          ...updatedUser,
          avatarValue: updatedUser.avatarType === 'EMOJI' ? updatedUser.avatarValue : '',
          avatarUrl: '',
          profileImageUrl: '',
        };
        localStorage.setItem('rf_user', JSON.stringify(safeOptimistic));
      } catch {}
    }

    try {
      if (updatedUser.email) {
        const existing = getClientAccountBackup(updatedUser.email);
        if (existing) {
          saveClientAccountBackup({
            ...existing,
            name: updatedUser.name,
            displayName: updatedUser.displayName,
            avatarType: updatedUser.avatarType,
            avatarValue: updatedUser.avatarType === 'EMOJI' ? updatedUser.avatarValue : '',
            avatarUrl: '',
            profileImageUrl: '',
            updatedAt: new Date().toISOString(),
          });
        }
      }
    } catch {}

    // 2. Persist to server in background
    try {
      const res = await api.updateProfile(data);
      if (res.token) {
        setAuthToken(res.token);
      }
      if (res.user) {
        const finalUser: User = {
          ...res.user,
          avatarType: res.user.avatarType || updatedUser.avatarType,
          avatarValue: res.user.avatarValue || updatedUser.avatarValue,
          profileImageUrl: res.user.profileImageUrl || updatedUser.profileImageUrl,
          avatarUrl: res.user.avatarUrl || updatedUser.avatarUrl,
        };
        setUser(finalUser);
        try {
          localStorage.setItem('rf_user', JSON.stringify(finalUser));
        } catch {
          try {
            const safeFinal = {
              ...finalUser,
              avatarValue: finalUser.avatarType === 'EMOJI' ? finalUser.avatarValue : '',
              avatarUrl: '',
              profileImageUrl: '',
            };
            localStorage.setItem('rf_user', JSON.stringify(safeFinal));
          } catch {}
        }
      }
      addToast('Profile updated successfully.', 'success');
    } catch (err: any) {
      console.warn('Background sync error:', err.message);
      addToast(err?.message || 'Failed to update profile on server.', 'error');
    }
  };

  const uploadUserAvatar = async (imageBase64: string, mimeType?: string) => {
    try {
      const res = await api.uploadAvatar(imageBase64, mimeType);
      if (res.token) {
        setAuthToken(res.token);
      }
      if (res.user) {
        setUser(res.user);
        try {
          localStorage.setItem('rf_user', JSON.stringify(res.user));
        } catch {}
        addToast('Profile photo updated!', 'success');
      }
    } catch (err: any) {
      addToast(err.message || 'Failed to upload profile photo', 'error');
      throw err;
    }
  };

  const removeUserAvatar = async () => {
    try {
      const res = await api.removeAvatar();
      if (res.token) {
        setAuthToken(res.token);
      }
      if (res.user) {
        setUser(res.user);
        try {
          localStorage.setItem('rf_user', JSON.stringify(res.user));
        } catch {}
        addToast('Profile photo removed. Switched to smart initials avatar.', 'info');
      }
    } catch (err: any) {
      addToast(err.message || 'Failed to remove avatar', 'error');
      throw err;
    }
  };

  const createWorkspace = async (data: Partial<Workspace>): Promise<Workspace> => {
    const ws = await api.createWorkspace(data);
    setWorkspaces(prev => [ws, ...prev]);
    setActiveWorkspace(ws);
    addToast(`Created workspace "${ws.name}"`, 'success');
    return ws;
  };

  useEffect(() => {
    const hasSession =
      typeof localStorage !== 'undefined' &&
      (Boolean(localStorage.getItem('rf_auth_token')) || localStorage.getItem('rf_demo_mode') === 'true');
    if (hasSession) {
      // Preload shell & Overview chunk + cached workspace overview in parallel with auth/me verification
      import('../components/layout/AuthenticatedShell').catch(() => {});
      import('../components/overview/OverviewDashboard').catch(() => {});
      const savedWsId = (() => {
        try {
          return localStorage.getItem('rf_workspace_id');
        } catch {
          return null;
        }
      })();
      if (savedWsId) {
        queryClient
          .prefetchQuery({
            queryKey: ['overview-summary', savedWsId],
            queryFn: () => api.getOverviewSummary(),
            staleTime: 25_000,
          })
          .catch(() => {});
      }
      refreshWorkspaces();
      refreshSubscription();
    } else {
      setWorkspaceStatus('auth_required');
      setIsLoading(false);
    }
  }, [refreshSubscription]);

  // Keep navbar active research status synchronized across screens
  useEffect(() => {
    if (!isAuthenticated || !activeWorkspace?.id) return;
    refreshActiveResearch();
    const isRunning = activeResearchJob && [
      'queued', 'validating', 'researching', 'extracting', 'normalizing',
      'analyzing', 'generating', 'generating_tasks', 'quality_check', 'validating_output',
    ].includes(activeResearchJob.status);
    if (!isRunning) return;
    const timer = setInterval(refreshActiveResearch, 5000);
    return () => clearInterval(timer);
  }, [isAuthenticated, activeWorkspace?.id, activeResearchJob?.id, activeResearchJob?.status, refreshActiveResearch]);

  const toastCtxValue = useMemo(() => ({ toasts, removeToast }), [toasts, removeToast]);

  const workspaceCtxValue = useMemo(
    () => ({
      user,
      workspaces,
      activeWorkspace,
      workspaceStatus,
      activeResearchJob,
      refreshActiveResearch,
      setActiveWorkspace,
      createWorkspace,
      isLoading,
      isAuthenticated,
      isDemoMode,
      login,
      signup,
      googleLogin,
      loginWithSession,
      logout,
      enterDemoMode,
      exitDemoMode,
      refreshWorkspaces,
      updateUserProfile,
      uploadUserAvatar,
      removeUserAvatar,
      toasts: [] as ToastMessage[],
      addToast,
      removeToast,
      activeView,
      setActiveView,
      selectedJobId,
      setSelectedJobId,
      isNewResearchModalOpen,
      setIsNewResearchModalOpen,
      isOnboardingOpen,
      setIsOnboardingOpen,
      isMobileNavOpen,
      setIsMobileNavOpen,
      subscription,
      subscriptionPlan,
      quotaUsage,
      refreshSubscription,
      isPricingModalOpen,
      setIsPricingModalOpen,
    }),
    [
      user,
      workspaces,
      activeWorkspace,
      workspaceStatus,
      activeResearchJob,
      refreshActiveResearch,
      setActiveWorkspace,
      isLoading,
      isAuthenticated,
      isDemoMode,
      refreshWorkspaces,
      addToast,
      removeToast,
      activeView,
      setActiveView,
      selectedJobId,
      setSelectedJobId,
      isNewResearchModalOpen,
      isOnboardingOpen,
      isMobileNavOpen,
      subscription,
      subscriptionPlan,
      quotaUsage,
      refreshSubscription,
      isPricingModalOpen,
    ]
  );

  return (
    <ToastListContext.Provider value={toastCtxValue}>
      <WorkspaceContext.Provider value={workspaceCtxValue}>
        {children}
      </WorkspaceContext.Provider>
    </ToastListContext.Provider>
  );
};

export const useWorkspace = () => {
  const context = useContext(WorkspaceContext);
  if (!context) {
    throw new Error('useWorkspace must be used within a WorkspaceProvider');
  }
  return context;
};

