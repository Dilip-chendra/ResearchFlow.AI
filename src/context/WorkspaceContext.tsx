import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { Workspace, User, UserSubscription, SubscriptionPlan, QuotaUsageRecord } from '../types';
import { api, setActiveWorkspaceHeader, setAuthToken, setDemoModeHeader } from '../lib/api';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  text: string;
}

interface WorkspaceContextType {
  user: User | null;
  workspaces: Workspace[];
  activeWorkspace: Workspace | null;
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
  enterDemoMode: () => void;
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
  'war-room',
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
  password?: string;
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
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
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
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    setToasts(prev => [...prev, { id, type, text }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 4500);
  }, []);

  const removeToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const setActiveWorkspace = (ws: Workspace) => {
    setActiveWorkspaceState(ws);
    setActiveWorkspaceHeader(ws.id);
    addToast(`Active workspace: ${ws.name}`, 'info');
  };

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
        setWorkspaces(data.workspaces || []);
        if (data.workspaces && data.workspaces.length > 0) {
          const savedWsId = (() => {
            try { return localStorage.getItem('rf_workspace_id'); } catch { return null; }
          })();
          const preferredId = activeWorkspace?.id || savedWsId;
          const current = preferredId
            ? data.workspaces.find(w => w.id === preferredId) || data.workspaces[0]
            : data.workspaces[0];
          setActiveWorkspaceState(current);
          setActiveWorkspaceHeader(current.id);
        } else {
          // If no workspace exists for newly registered user, trigger onboarding
          setIsOnboardingOpen(true);
        }
      }
    } catch (err: any) {
      // Unauthenticated or network issue
      if (!isDemoMode) {
        const isAuthError = err?.message?.includes('401') || err?.message?.includes('Unauthenticated');
        if (isAuthError || !localStorage.getItem('rf_auth_token')) {
          setAuthToken(null);
          setIsAuthenticated(false);
          setUser(null);
          try {
            localStorage.removeItem('rf_user');
          } catch {}
        }
      }
    } finally {
      setIsLoading(false);
    }
  }, [activeWorkspace, isDemoMode]);

  const login = async (email: string, password?: string) => {
    setIsLoading(true);
    const normalizedEmail = email.trim().toLowerCase();
    const clientBackup = getClientAccountBackup(normalizedEmail);
    try {
      const res = await api.login({ email: normalizedEmail, password, clientAccountSync: clientBackup || undefined });

      setAuthToken(res.token);
      setDemoModeHeader(false);
      setIsDemoMode(false);
      setUser(res.user);
      setIsAuthenticated(true);
      setWorkspaces(res.workspaces);
      if (res.workspaces.length > 0) {
        setActiveWorkspace(res.workspaces[0]);
      } else {
        setIsOnboardingOpen(true);
      }

      // Refresh client vault
      saveClientAccountBackup({
        email: normalizedEmail,
        name: res.user.name,
        password: password || clientBackup?.password,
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
    workspaceName?: string;
    businessName?: string;
    industry?: string;
    targetAudience?: string;
  }) => {
    setIsLoading(true);
    const normalizedEmail = data.email.trim().toLowerCase();
    try {
      const res = await api.signup({
        ...data,
        email: normalizedEmail,
      });
      setAuthToken(res.token);
      setDemoModeHeader(false);
      setIsDemoMode(false);
      setUser(res.user);
      setIsAuthenticated(true);
      setWorkspaces(res.workspaces);
      if (res.workspaces.length > 0) {
        setActiveWorkspace(res.workspaces[0]);
      } else {
        setIsOnboardingOpen(true);
      }

      // Persist in client-side vault for seamless recovery across serverless restarts
      saveClientAccountBackup({
        email: normalizedEmail,
        name: data.name.trim(),
        password: data.password,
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
      const res = await api.googleLogin({ email, name });
      setAuthToken(res.token);
      setDemoModeHeader(false);
      setIsDemoMode(false);
      setUser(res.user);
      setIsAuthenticated(true);
      setWorkspaces(res.workspaces);
      if (res.workspaces.length > 0) {
        setActiveWorkspace(res.workspaces[0]);
      }
      addToast(`Signed in as ${res.user.name}`, 'success');
    } catch (err: any) {
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const loginWithSession = (sessionUser: User, token: string, userWorkspaces: Workspace[]) => {
    setAuthToken(token);
    setDemoModeHeader(false);
    setIsDemoMode(false);
    setUser(sessionUser);
    try {
      localStorage.setItem('rf_user', JSON.stringify(sessionUser));
    } catch {}
    setIsAuthenticated(true);
    setWorkspaces(userWorkspaces);
    if (userWorkspaces.length > 0) {
      setActiveWorkspace(userWorkspaces[0]);
    } else {
      setIsOnboardingOpen(true);
    }
  };

  const logout = async () => {
    try {
      await api.logout();
    } catch {
      // continue logout locally
    }
    setAuthToken(null);
    setActiveWorkspaceHeader(null);
    setDemoModeHeader(false);
    setIsDemoMode(false);
    setUser(null);
    try {
      localStorage.removeItem('rf_user');
    } catch {}
    setIsAuthenticated(false);
    setWorkspaces([]);
    setActiveWorkspaceState(null);
    addToast('Signed out successfully.', 'info');
  };

  const enterDemoMode = () => {
    setDemoModeHeader(true);
    setIsDemoMode(true);
    setIsAuthenticated(true);
    refreshWorkspaces();
    addToast('Demo Mode active: exploring sample sandbox.', 'info');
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
      refreshWorkspaces();
      refreshSubscription();
    } else {
      setIsLoading(false);
    }
  }, [refreshSubscription]);

  return (
    <WorkspaceContext.Provider
      value={{
        user,
        workspaces,
        activeWorkspace,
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
        toasts,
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
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
};

export const useWorkspace = () => {
  const context = useContext(WorkspaceContext);
  if (!context) {
    throw new Error('useWorkspace must be used within a WorkspaceProvider');
  }
  return context;
};

