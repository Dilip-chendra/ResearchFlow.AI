import React, { useState, useEffect } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Command } from 'cmdk';
import {
  Search,
  LayoutDashboard,
  Building2,
  Target,
  Network,
  BrainCircuit,
  Database,
  Megaphone,
  CheckSquare,
  TestTube2,
  Settings,
  ShieldCheck,
  Plus,
  History,
  Layers,
  Loader2,
  ArrowRight,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { api } from '../../lib/api';
import { SearchResultItem } from '../../types';

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, onOpenChange }) => {
  const {
    user,
    activeWorkspace,
    setActiveView,
    setSelectedJobId,
    setIsNewResearchModalOpen,
    setIsOnboardingOpen,
  } = useWorkspace();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [searching, setSearching] = useState(false);

  const isPlatformAdmin =
    user?.role === 'SUPER_ADMIN' || user?.role === 'ADMIN' || Boolean(user?.isFounder);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.key === 'k' || e.key === 'K') && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [open, onOpenChange]);

  // Clear stale search results immediately when workspace switches or palette closes
  useEffect(() => {
    if (!open) {
      setQuery('');
      setResults([]);
    }
  }, [open, activeWorkspace?.id]);

  // Tenant-scoped live backend search
  useEffect(() => {
    const q = query.trim();
    if (!open || q.length < 2) {
      setResults([]);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.search(q, 'all');
        if (!cancelled) {
          setResults(res.results || []);
        }
      } catch {
        if (!cancelled) setResults([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, open, activeWorkspace?.id]);

  const go = (view: string, jobId: string | null = null) => {
    setSelectedJobId(jobId);
    setActiveView(view);
    onOpenChange(false);
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[#0A0B0F]/55 backdrop-blur-[2px]" />
        <Dialog.Content
          aria-label="Workspace Command Palette"
          className="fixed left-1/2 top-[12vh] -translate-x-1/2 z-50 w-[calc(100vw-2rem)] max-w-xl bg-white border border-[#E2E8F0] rounded-xl shadow-2xl overflow-hidden focus:outline-none"
        >
          <Dialog.Title className="sr-only">Workspace Command Palette</Dialog.Title>
          <Command label="Command Menu" className="flex flex-col" shouldFilter={query.trim().length < 2}>
            <div className="flex items-center gap-2.5 px-4 h-12 border-b border-[#E2E8F0]">
              {searching ? (
                <Loader2 className="w-4 h-4 text-[#1D4ED8] animate-spin shrink-0" />
              ) : (
                <Search className="w-4 h-4 text-[#64748B] shrink-0" />
              )}
              <Command.Input
                value={query}
                onValueChange={setQuery}
                placeholder={`Search ${activeWorkspace?.name || 'workspace'} or jump to view...`}
                className="flex-1 bg-transparent text-sm text-[#0F172A] placeholder:text-[#64748B] focus:outline-none"
              />
              <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono bg-[#F1F5F9] text-[#475569] rounded border border-[#E2E8F0]">
                ESC
              </kbd>
            </div>

            <Command.List className="max-h-[60vh] overflow-y-auto p-2 space-y-2">
              <Command.Empty className="py-8 text-center text-xs text-[#64748B]">
                No matching views, actions, or workspace records found.
              </Command.Empty>

              {results.length > 0 && (
                <Command.Group
                  heading="Workspace Search Matches"
                  className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-[#64748B]"
                >
                  {results.slice(0, 8).map((r) => (
                    <Command.Item
                      key={r.id}
                      value={`${r.title} ${r.snippet}`}
                      onSelect={() => {
                        const targetView =
                          r.type === 'task'
                            ? 'tasks'
                            : r.type === 'campaign'
                            ? 'campaigns'
                            : r.type === 'evidence'
                            ? 'evidence'
                            : 'research';
                        go(targetView, r.jobId || null);
                      }}
                      className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg text-xs text-[#0F172A] cursor-pointer aria-selected:bg-[#EFF6FF] aria-selected:text-[#1E3A8A]"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{r.title}</div>
                        <div className="text-[11px] text-[#475569] truncate">{r.snippet}</div>
                      </div>
                      <ArrowRight className="w-3.5 h-3.5 shrink-0 opacity-60" />
                    </Command.Item>
                  ))}
                </Command.Group>
              )}

              <Command.Group
                heading="Quick Actions"
                className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-[#64748B]"
              >
                <Command.Item
                  value="New Research Job Start Run"
                  onSelect={() => {
                    onOpenChange(false);
                    setIsNewResearchModalOpen(true);
                  }}
                  className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#0F172A] cursor-pointer aria-selected:bg-[#EFF6FF] aria-selected:text-[#1D4ED8]"
                >
                  <Plus className="w-4 h-4" />
                  <span>New Research Run</span>
                </Command.Item>
                <Command.Item
                  value="Create New Workspace"
                  onSelect={() => {
                    onOpenChange(false);
                    setIsOnboardingOpen(true);
                  }}
                  className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#0F172A] cursor-pointer aria-selected:bg-[#EFF6FF] aria-selected:text-[#1D4ED8]"
                >
                  <Building2 className="w-4 h-4" />
                  <span>Create New Workspace</span>
                </Command.Item>
              </Command.Group>

              <Command.Group
                heading="Navigation"
                className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-[#64748B]"
              >
                {[
                  { id: 'overview', label: 'Overview Command Center', icon: LayoutDashboard },
                  { id: 'company', label: 'Company Intelligence', icon: Building2 },
                  { id: 'research', label: 'Research Runs', icon: Search },
                  { id: 'evidence', label: 'Evidence Library', icon: Database },
                  { id: 'war-room', label: 'Market War Room', icon: Target },
                  { id: 'intelligence', label: 'Competitor Matrix', icon: BrainCircuit },
                  { id: 'advantage', label: 'Advantage Graph', icon: Network },
                  { id: 'campaigns', label: 'Campaign Briefs', icon: Megaphone },
                  { id: 'tasks', label: 'Action Tasks', icon: CheckSquare },
                  { id: 'evaluation', label: 'Benchmarks & Audit', icon: TestTube2 },
                  { id: 'audit', label: 'Audit Log', icon: History },
                  { id: 'architecture', label: 'System Architecture', icon: Layers },
                  { id: 'settings', label: 'Settings & Billing', icon: Settings },
                  ...(isPlatformAdmin ? [{ id: 'admin', label: 'Admin Control Center', icon: ShieldCheck }] : []),
                ].map((nav) => {
                  const Icon = nav.icon;
                  return (
                    <Command.Item
                      key={nav.id}
                      value={nav.label}
                      onSelect={() => go(nav.id, null)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#0F172A] cursor-pointer aria-selected:bg-[#EFF6FF] aria-selected:text-[#1D4ED8]"
                    >
                      <Icon className="w-4 h-4 text-[#475569]" />
                      <span>{nav.label}</span>
                    </Command.Item>
                  );
                })}
              </Command.Group>
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
