import React, { useState, useEffect, Suspense, lazy } from 'react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { UserAvatar } from '../common/UserAvatar';

const CommandPalette = lazy(() =>
  import('./CommandPalette').then((m) => ({ default: m.CommandPalette }))
);
import {
  Plus,
  Building2,
  ChevronDown,
  Check,
  ShieldCheck,
  Menu,
  X,
  LogOut,
  Bell,
  CheckCheck,
  AlertTriangle,
  Info,
  TrendingUp,
  Search,
  ChevronRight,
} from 'lucide-react';
import { api } from '../../lib/api';
import { BrandLogo, BrandSymbol } from '../brand/BrandLogo';
import { titleManager } from '../../lib/titleManager';
import { formatHumanDate } from '../../lib/formatters';

const VIEW_LABELS: Record<string, string> = {
  overview: 'Overview',
  company: 'Company Intelligence',
  research: 'Research Runs',
  evidence: 'Evidence Library',
  'war-room': 'Market War Room',
  intelligence: 'Competitor Matrix',
  advantage: 'Advantage Graph',
  campaigns: 'Campaign Briefs',
  tasks: 'Action Tasks',
  evaluation: 'Benchmarks & Audit',
  audit: 'Audit Log',
  architecture: 'System Architecture',
  settings: 'Settings & Billing',
  pricing: 'Settings & Billing',
  admin: 'Admin Control Center',
};

export const Navbar: React.FC = () => {
  const {
    user,
    workspaces,
    activeWorkspace,
    activeResearchJob,
    setActiveWorkspace,
    setIsNewResearchModalOpen,
    setIsOnboardingOpen,
    isDemoMode,
    logout,
    addToast,
    activeView,
    selectedJobId,
    setSelectedJobId,
    setActiveView,
    isMobileNavOpen,
    setIsMobileNavOpen,
  } = useWorkspace();

  const [isWsDropdownOpen, setIsWsDropdownOpen] = useState(false);
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [isCmdOpen, setIsCmdOpen] = useState(false);
  const [notifications, setNotifications] = useState<any[]>([]);

  const fetchNotifications = async () => {
    try {
      const data = await api.getNotifications();
      const list = data || [];
      setNotifications(list);
      if (typeof document !== 'undefined' && document.hidden) {
        const unread = list.filter((n: any) => !n.read);
        unread.forEach((n: any) => {
          titleManager.notifyHiddenEvent({
            id: `notif_${n.id}`,
            label: n.title || 'Review Needed',
          });
        });
      }
    } catch {
      // fail quietly on poll
    }
  };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setIsCmdOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, []);

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        fetchNotifications();
      }
    }, 45_000);
    return () => clearInterval(interval);
  }, [activeWorkspace?.id]);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleMarkAllRead = async () => {
    try {
      await api.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      addToast('Marked all notifications as read', 'info');
    } catch (err: any) {
      addToast(err.message, 'error');
    }
  };

  const handleNotificationClick = async (notif: any) => {
    try {
      if (!notif.read) {
        await api.markNotificationRead(notif.id);
        setNotifications((prev) =>
          prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n))
        );
      }
      setIsNotifOpen(false);
      if (notif.researchJobId) {
        setSelectedJobId(notif.researchJobId);
        setActiveView('research');
      } else if (notif.category === 'COMPETITIVE_CHANGE') {
        setActiveView('war-room');
      } else if (notif.category === 'REVIEW_REQUESTED') {
        setActiveView('campaigns');
      }
    } catch {
      // ignore
    }
  };

  return (
    <>
      <header className="h-16 border-b border-[#E2E8F0] bg-white sticky top-0 z-30 px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-2 sm:gap-4">
        {/* Left: Mobile Menu Toggle + Brand + Workspace Switcher + Breadcrumb */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            id="btn-mobile-nav-toggle"
            onClick={() => setIsMobileNavOpen(!isMobileNavOpen)}
            className="md:hidden p-2 rounded-lg text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] min-w-[44px] min-h-[44px] flex items-center justify-center shrink-0 cursor-pointer"
            aria-label={isMobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {isMobileNavOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectedJobId(null);
              setActiveView('overview');
              setIsMobileNavOpen(false);
            }}
            className="cursor-pointer select-none shrink-0 flex items-center"
            aria-label="Go to Overview"
          >
            <span className="sm:hidden">
              <BrandSymbol size={24} variant="editorial" />
            </span>
            <span className="hidden sm:inline-flex">
              <BrandLogo size="xs" variant="editorial" />
            </span>
          </button>

          <span className="hidden sm:inline text-[#CBD5E1] select-none">/</span>

          {/* Workspace Switcher */}
          <div className="relative min-w-0 shrink">
            <button
              type="button"
              id="btn-workspace-switcher"
              onClick={() => {
                setIsWsDropdownOpen(!isWsDropdownOpen);
                setIsNotifOpen(false);
                setIsUserMenuOpen(false);
              }}
              className="flex items-center gap-1.5 h-9 px-2 sm:px-2.5 rounded-lg border border-[#E2E8F0] hover:border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-xs font-semibold text-[#0F172A] transition-colors cursor-pointer max-w-[138px] sm:max-w-[200px]"
            >
              <Building2 className="w-3.5 h-3.5 text-[#475569] shrink-0" />
              <span className="truncate">
                {activeWorkspace?.name || 'Workspace'}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
            </button>

            {isWsDropdownOpen && (
              <div className="absolute top-full left-0 mt-1.5 w-[calc(100vw-2rem)] sm:w-64 max-w-xs bg-white rounded-xl border border-[#E2E8F0] shadow-xl py-1.5 z-50">
                <div className="px-3 py-1.5 text-[11px] font-semibold text-[#64748B]">
                  Switch Workspace
                </div>
                {workspaces.map((ws) => (
                  <button
                    key={ws.id}
                    type="button"
                    onClick={() => {
                      setActiveWorkspace(ws);
                      setIsWsDropdownOpen(false);
                    }}
                    className="w-full text-left px-3 py-2 text-xs flex items-center justify-between hover:bg-[#F8FAFC] text-[#0F172A] cursor-pointer"
                  >
                    <div className="truncate pr-2">
                      <p className="font-semibold truncate">{ws.name}</p>
                      {ws.businessName && (
                        <p className="text-[11px] text-[#64748B] truncate">{ws.businessName}</p>
                      )}
                    </div>
                    {activeWorkspace?.id === ws.id && (
                      <Check className="w-4 h-4 text-[#0B5D4B] shrink-0" />
                    )}
                  </button>
                ))}
                {!isDemoMode && (
                  <div className="border-t border-[#E2E8F0] mt-1 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setIsWsDropdownOpen(false);
                        setIsOnboardingOpen(true);
                      }}
                      className="w-full text-left px-3 py-2 text-xs font-semibold text-[#0B5D4B] hover:bg-[#0B5D4B]/10 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>New Workspace</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Contextual Breadcrumb */}
          <div className="hidden lg:flex items-center gap-1.5 text-xs text-[#64748B] min-w-0">
            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
            <button
              type="button"
              onClick={() => {
                setSelectedJobId(null);
                setActiveView(activeView);
              }}
              className="font-medium text-[#334155] hover:text-[#0F172A] truncate cursor-pointer"
            >
              {VIEW_LABELS[activeView] || 'Workspace'}
            </button>
            {selectedJobId && (
              <>
                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                <span className="font-medium text-[#0F172A] truncate max-w-[140px]">
                  Run Detail
                </span>
              </>
            )}
          </div>
        </div>

        {/* Right: Active Research Indicator + Search/Command Palette + Primary CTA + Notifications + User Menu */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {activeResearchJob && !(activeView === 'research' && selectedJobId === activeResearchJob.id) && (
            <button
              type="button"
              id="btn-navbar-active-research"
              onClick={() => {
                setSelectedJobId(activeResearchJob.id);
                setActiveView('research');
              }}
              className="hidden md:inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-xs font-semibold text-[#0B5D4B] transition-colors cursor-pointer max-w-[220px]"
              title={`Open "${activeResearchJob.businessName}"`}
            >
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  activeResearchJob.status === 'awaiting_review'
                    ? 'bg-amber-500'
                    : activeResearchJob.status === 'paused'
                    ? 'bg-zinc-400'
                    : 'bg-[#0B5D4B] animate-pulse'
                }`}
              />
              <span className="truncate">
                {activeResearchJob.status === 'awaiting_review'
                  ? `Review: ${activeResearchJob.businessName}`
                  : activeResearchJob.status === 'paused'
                  ? `Paused: ${activeResearchJob.businessName}`
                  : `${activeResearchJob.businessName} · ${activeResearchJob.progressPercent || 0}%`}
              </span>
            </button>
          )}
          <button
            type="button"
            id="btn-command-palette"
            onClick={() => setIsCmdOpen(true)}
            className="h-9 px-2.5 sm:px-3 rounded-lg border border-[#E2E8F0] hover:border-[#CBD5E1] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-xs text-[#475569] flex items-center gap-2 cursor-pointer"
            aria-label="Open global workspace search and commands"
          >
            <Search className="w-3.5 h-3.5 text-[#64748B]" />
            <span className="hidden sm:inline">Search workspace...</span>
            <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono bg-white border border-[#E2E8F0] rounded text-[#475569]">
              ⌘K
            </kbd>
          </button>

          <button
            type="button"
            onClick={() => setIsNewResearchModalOpen(true)}
            className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3.5 rounded-lg bg-[#0B5D4B] hover:bg-[#084739] text-white text-xs font-semibold transition-transform active:scale-[0.97] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Research</span>
          </button>

          {/* Notifications Bell */}
          <div className="relative">
            <button
              type="button"
              id="btn-notifications-toggle"
              onClick={() => {
                setIsNotifOpen(!isNotifOpen);
                setIsWsDropdownOpen(false);
                setIsUserMenuOpen(false);
              }}
              className="relative p-2 rounded-lg text-[#475569] hover:text-[#0F172A] hover:bg-[#F1F5F9] min-w-[36px] min-h-[36px] flex items-center justify-center cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-[#0B5D4B]" />
              )}
            </button>

            {isNotifOpen && (
              <div className="absolute top-full right-0 mt-1.5 w-[calc(100vw-1.5rem)] sm:w-88 max-w-sm bg-white rounded-xl border border-[#E2E8F0] shadow-xl z-50 overflow-hidden">
                <div className="px-3.5 py-2.5 border-b border-[#E2E8F0] flex items-center justify-between bg-[#F8FAFC]">
                  <span className="font-semibold text-xs text-[#0F172A]">
                    Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
                  </span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={handleMarkAllRead}
                      className="text-xs text-[#0B5D4B] hover:underline font-medium flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCheck className="w-3 h-3" />
                      <span>Mark all read</span>
                    </button>
                  )}
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-[#E2E8F0]">
                  {notifications.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#64748B]">
                      No notifications in this workspace.
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <button
                        type="button"
                        key={n.id}
                        onClick={() => handleNotificationClick(n)}
                        className={`w-full text-left p-3 text-xs hover:bg-[#F8FAFC] flex items-start gap-2.5 cursor-pointer ${
                          !n.read ? 'bg-[#0B5D4B]/5' : ''
                        }`}
                      >
                        <div className="mt-0.5 shrink-0">
                          {n.category === 'COMPETITIVE_CHANGE' ? (
                            <TrendingUp className="w-3.5 h-3.5 text-[#D97706]" />
                          ) : n.category === 'SOURCE_HEALTH' ? (
                            <AlertTriangle className="w-3.5 h-3.5 text-[#DC2626]" />
                          ) : (
                            <Info className="w-3.5 h-3.5 text-[#0B5D4B]" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-[#0F172A] truncate">{n.title}</p>
                          <p className="text-[#475569] text-[11px] mt-0.5 line-clamp-2">{n.message}</p>
                          <p className="text-[11px] text-[#64748B] mt-1 tabular-nums">
                            {formatHumanDate(n.createdAt, true)}
                          </p>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          {/* User Account Menu */}
          <div className="relative">
            <button
              type="button"
              id="btn-user-profile-menu"
              onClick={() => {
                setIsUserMenuOpen(!isUserMenuOpen);
                setIsWsDropdownOpen(false);
                setIsNotifOpen(false);
              }}
              className="flex items-center gap-1.5 p-1 rounded-lg hover:bg-[#F1F5F9] cursor-pointer"
              aria-label="Open account menu"
            >
              <UserAvatar user={user} size="sm" />
              <ChevronDown className="w-3.5 h-3.5 text-[#64748B] hidden sm:block" />
            </button>

            {isUserMenuOpen && (
              <div className="absolute top-full right-0 mt-1.5 w-64 bg-white rounded-xl border border-[#E2E8F0] shadow-xl py-2 z-50 text-xs">
                <div className="px-3.5 py-2.5 border-b border-[#E2E8F0] flex items-center gap-3">
                  <UserAvatar user={user} size="md" />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-[#0F172A] truncate">
                      {user?.displayName || user?.name || 'Workspace User'}
                    </p>
                    <p className="text-[11px] text-[#64748B] truncate">
                      {user?.email || 'No email on file'}
                    </p>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {isDemoMode && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                          Demo Sandbox
                        </span>
                      )}
                      {user?.isFounder && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#FAF6E8] text-[#7A5D0A] border border-[#E5D395]">
                          <ShieldCheck className="w-3 h-3 text-[#C9A227]" />
                          Founder Super Admin
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="py-1">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveView('settings');
                      setIsUserMenuOpen(false);
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-[#F8FAFC] text-[#334155] hover:text-[#0F172A] font-medium cursor-pointer"
                  >
                    Profile, Avatar & BYOK Settings
                  </button>
                  {!isDemoMode && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsOnboardingOpen(true);
                        setIsUserMenuOpen(false);
                      }}
                      className="w-full text-left px-3.5 py-2 hover:bg-[#F8FAFC] text-[#334155] hover:text-[#0F172A] font-medium cursor-pointer"
                    >
                      Create New Workspace
                    </button>
                  )}
                </div>

                <div className="border-t border-[#E2E8F0] pt-1 mt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      logout();
                    }}
                    className="w-full text-left px-3.5 py-2 hover:bg-[#FEF2F2] text-[#B91C1C] font-semibold flex items-center gap-2 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{isDemoMode ? 'Exit Demo Sandbox' : 'Sign Out'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {isCmdOpen && (
        <Suspense fallback={null}>
          <CommandPalette open={isCmdOpen} onOpenChange={setIsCmdOpen} />
        </Suspense>
      )}
    </>
  );
};
