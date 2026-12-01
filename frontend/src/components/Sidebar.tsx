// frontend/src/components/Sidebar.tsx
import React from 'react';
import {
  Plus,
  MessageSquare,
  ShieldCheck,
  ChevronRight,
  Moon,
  Sun,
  Trash2,
  Sparkles,
  Layers,
  FileText,
  LogOut,
  FolderLock,
  Search,
  ClipboardCheck,
} from 'lucide-react';
import type { ConversationThread, UserProfile } from '../types';

interface SidebarProps {
  threads: ConversationThread[];
  activeThreadId: string | null;
  onSelectThread: (id: string) => void;
  onDeleteThread?: (id: string, e: React.MouseEvent) => void;
  onNewChat: () => void;
  onOpenPolicyHub: (tab?: 'policies' | 'claims' | 'catalog') => void;
  onOpenAdminClaims?: () => void;
  user: UserProfile;
  activePolicyCount: number;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  isOpen: boolean;
  onCloseMobile: () => void;
  onLogout?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  threads,
  activeThreadId,
  onSelectThread,
  onDeleteThread,
  onNewChat,
  onOpenPolicyHub,
  onOpenAdminClaims,
  user,
  activePolicyCount,
  darkMode,
  onToggleDarkMode,
  isOpen,
  onCloseMobile,
  onLogout,
}) => {
  const todayThreads = threads.filter((t) => t.category === 'today');
  const pastThreads = threads.filter((t) => t.category === 'previous_7_days' || t.category === 'older');

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          onClick={onCloseMobile}
          className="fixed inset-0 bg-slate-900/50 z-40 md:hidden backdrop-blur-sm transition-opacity"
        />
      )}

      <aside
        className={`
          fixed md:static inset-y-0 left-0 z-50
          w-72 bg-[#F8F9FB] dark:bg-[#070A10]
          border-r border-slate-200/80 dark:border-white/[0.08]
          flex flex-col justify-between
          transform transition-transform duration-300 ease-in-out select-none
          ${isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
        `}
      >
        {/* Top Header & Actions */}
        <div className="p-3.5 space-y-3">
          {/* Logo & App Brand */}
          <div className="flex items-center justify-between px-2 pt-1">
            <div className="flex items-center space-x-2.5">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-brand-600 to-teal-500 text-white flex items-center justify-center font-bold shadow-md shadow-brand-500/20 ring-1 ring-white/20">
                <ShieldCheck className="w-4.5 h-4.5 text-white" />
              </div>
              <div>
                <span className="font-display font-bold text-sm tracking-tight text-slate-900 dark:text-white">
                  AssureAI
                </span>
                <span className="block text-[10px] text-slate-500 dark:text-slate-400 font-medium tracking-wide uppercase">
                  AI Insurance Engine
                </span>
              </div>
            </div>

            <button
              onClick={onToggleDarkMode}
              title="Toggle Theme"
              className="p-1.5 rounded-lg hover:bg-slate-200/60 dark:hover:bg-white/[0.06] text-slate-500 dark:text-slate-400 transition-colors"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
            </button>
          </div>

          {/* New Chat Button (Claude/ChatGPT inspired primary action) */}
          <button
            onClick={() => {
              onNewChat();
              onCloseMobile();
            }}
            className="w-full flex items-center justify-between px-3.5 py-2.5 bg-white dark:bg-[#121622] hover:bg-slate-50 dark:hover:bg-[#181F30] border border-slate-200/80 dark:border-white/[0.08] rounded-xl text-xs font-semibold text-slate-800 dark:text-slate-200 shadow-sm transition-all duration-150 group hover:border-brand-500/30"
          >
            <div className="flex items-center space-x-2.5">
              <div className="p-1 rounded-lg bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-teal-400 group-hover:scale-105 transition-transform">
                <Plus className="w-3.5 h-3.5" />
              </div>
              <span>New Consultation</span>
            </div>
            <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.06] text-slate-400 dark:text-slate-500">
              ⌘K
            </span>
          </button>

          {/* PROMINENT NAVIGATION: My Policies & Claims Hub Card */}
          <div className="pt-0.5">
            <button
              onClick={() => {
                onOpenPolicyHub('policies');
                onCloseMobile();
              }}
              className="w-full group relative overflow-hidden text-left p-3 rounded-2xl bg-gradient-to-br from-brand-600 via-teal-700 to-emerald-900 text-white shadow-md shadow-brand-500/20 hover:shadow-lg hover:shadow-brand-500/30 transition-all duration-200"
            >
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center space-x-2">
                  <div className="p-1 rounded-lg bg-white/20 text-white">
                    <Layers className="w-3.5 h-3.5" />
                  </div>
                  <span className="font-display font-bold text-xs tracking-tight">Portfolio Hub</span>
                </div>
                <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-[10px] font-bold tabular-nums">
                  {activePolicyCount} Active
                </span>
              </div>
              <p className="text-[11px] text-teal-100/90 leading-tight">
                Review policy terms, deductibles, riders, and live claims
              </p>
              <div className="mt-2 flex items-center text-[10px] font-semibold text-white/90 group-hover:translate-x-1 transition-transform">
                <span>Open Policy Dashboard</span>
                <ChevronRight className="w-3 h-3 ml-0.5" />
              </div>
            </button>
          </div>

          {/* ADMIN CLAIMS PORTAL BUTTON (Visible for admin accounts) */}
          {user.role === 'admin' && onOpenAdminClaims && (
            <button
              onClick={() => {
                onOpenAdminClaims();
                onCloseMobile();
              }}
              className="w-full flex items-center justify-between px-3.5 py-2.5 bg-white dark:bg-[#121622] hover:bg-emerald-50/70 dark:hover:bg-emerald-950/30 border border-brand-200/80 dark:border-brand-800/40 rounded-xl text-xs font-semibold text-brand-700 dark:text-teal-300 shadow-sm transition-all duration-150 group"
            >
              <div className="flex items-center space-x-2.5">
                <div className="p-1 rounded-lg bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-teal-400">
                  <ClipboardCheck className="w-3.5 h-3.5" />
                </div>
                <span>Admin Claims Console</span>
              </div>
              <ChevronRight className="w-3.5 h-3.5 text-brand-500 group-hover:translate-x-0.5 transition-transform" />
            </button>
          )}
        </div>

        {/* Scrollable Conversation Threads */}
        <div className="flex-1 overflow-y-auto px-3.5 py-2 space-y-4">
          {todayThreads.length > 0 && (
            <div>
              <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider px-2 mb-1.5">
                Today
              </div>
              <div className="space-y-1">
                {todayThreads.map((thread) => (
                  <div
                    key={thread.id}
                    className={`
                      w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs font-medium text-left transition-all group relative
                      ${
                        activeThreadId === thread.id
                          ? 'bg-white dark:bg-[#121622] text-brand-700 dark:text-teal-300 shadow-sm border border-slate-200/80 dark:border-white/[0.08]'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-white/[0.04]'
                      }
                    `}
                  >
                    <button
                      onClick={() => {
                        onSelectThread(thread.id);
                        onCloseMobile();
                      }}
                      className="flex items-center space-x-2.5 min-w-0 flex-1 py-0.5 text-left"
                    >
                      <MessageSquare
                        className={`w-3.5 h-3.5 flex-shrink-0 ${
                          activeThreadId === thread.id ? 'text-brand-500' : 'text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-200'
                        }`}
                      />
                      <span className="truncate flex-1 text-xs">{thread.title}</span>
                    </button>
                    {onDeleteThread && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteThread(thread.id, e);
                        }}
                        title="Delete conversation"
                        className="opacity-0 group-hover:opacity-100 p-1 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950/60 text-slate-400 hover:text-rose-600 transition-all ml-1 flex-shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {pastThreads.length > 0 && (
            <div>
              <div className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider px-2 mb-1.5">
                Previous Conversations
              </div>
              <div className="space-y-1">
                {pastThreads.map((thread) => (
                  <div
                    key={thread.id}
                    className={`
                      w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs font-medium text-left transition-all group relative
                      ${
                        activeThreadId === thread.id
                          ? 'bg-white dark:bg-[#121622] text-brand-700 dark:text-teal-300 shadow-sm border border-slate-200/80 dark:border-white/[0.08]'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-white/[0.04]'
                      }
                    `}
                  >
                    <button
                      onClick={() => {
                        onSelectThread(thread.id);
                        onCloseMobile();
                      }}
                      className="flex items-center space-x-2.5 min-w-0 flex-1 py-0.5 text-left"
                    >
                      <MessageSquare
                        className={`w-3.5 h-3.5 flex-shrink-0 ${
                          activeThreadId === thread.id ? 'text-brand-500' : 'text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-200'
                        }`}
                      />
                      <span className="truncate flex-1 text-xs">{thread.title}</span>
                    </button>
                    {onDeleteThread && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteThread(thread.id, e);
                        }}
                        title="Delete conversation"
                        className="opacity-0 group-hover:opacity-100 p-1 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950/60 text-slate-400 hover:text-rose-600 transition-all ml-1 flex-shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* User Profile Footer */}
        <div className="p-3 border-t border-slate-200/80 dark:border-white/[0.08] bg-white/40 dark:bg-[#070A10]/60">
          <div className="flex items-center justify-between p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.04] transition-colors group">
            <div className="flex items-center space-x-2.5 overflow-hidden">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-slate-800 to-slate-900 text-white flex items-center justify-center font-bold text-xs ring-1 ring-brand-500/30 flex-shrink-0 shadow-sm">
                {user.name.split(' ').map((n) => n[0]).join('')}
              </div>
              <div className="overflow-hidden">
                <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                  {user.name}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  {user.city}, {user.state}
                </div>
              </div>
            </div>
            <div className="flex items-center space-x-1">
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-800/50">
                {user.role === 'admin' ? 'Admin' : 'Tier-1'}
              </span>
              {onLogout && (
                <button
                  onClick={onLogout}
                  title="Sign out"
                  className="ml-1 p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};
