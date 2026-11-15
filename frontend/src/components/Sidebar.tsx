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
  LogOut
} from 'lucide-react';
import type { ConversationThread, UserProfile } from '../types';

interface SidebarProps {
  threads: ConversationThread[];
  activeThreadId: string | null;
  onSelectThread: (id: string) => void;
  onDeleteThread?: (id: string, e: React.MouseEvent) => void;
  onNewChat: () => void;
  onOpenPolicyHub: (tab?: 'policies' | 'claims' | 'catalog') => void;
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
  user,
  activePolicyCount,
  darkMode,
  onToggleDarkMode,
  isOpen,
  onCloseMobile,
  onLogout,
}) => {
  const todayThreads = threads.filter(t => t.category === 'today');
  const pastThreads = threads.filter(t => t.category === 'previous_7_days' || t.category === 'older');

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div 
          onClick={onCloseMobile}
          className="fixed inset-0 bg-black/40 z-40 md:hidden backdrop-blur-sm transition-opacity"
        />
      )}

      <aside className={`
        fixed md:static inset-y-0 left-0 z-50
        w-72 bg-[#F3F4F6] dark:bg-[#080C14]
        border-r border-[#E5E7EB] dark:border-[#1F2937]
        flex flex-col justify-between
        transform transition-transform duration-300 ease-in-out
        ${isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
      `}>
        {/* Top Header & New Chat */}
        <div className="p-3.5 space-y-3">
          <div className="flex items-center justify-between px-2 pt-1 pb-1">
            <div className="flex items-center space-x-2.5">
              <div className="w-8 h-8 rounded-lg bg-brand-500 text-white flex items-center justify-center font-bold shadow-sm shadow-brand-500/20">
                <ShieldCheck className="w-5 h-5 text-white" />
              </div>
              <div>
                <span className="font-semibold text-sm tracking-tight text-[#111827] dark:text-white">
                  Halden Assurance
                </span>
                <span className="block text-[11px] text-gray-500 dark:text-gray-400 font-medium">
                  AI Insurance Engine
                </span>
              </div>
            </div>
            <div className="flex items-center space-x-1">
              <button
                onClick={onToggleDarkMode}
                title="Toggle Dark Mode"
                className="p-1.5 rounded-md hover:bg-gray-200 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300 transition-colors"
              >
                {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-gray-600" />}
              </button>
            </div>
          </div>

          {/* New Chat Button */}
          <button
            onClick={() => {
              onNewChat();
              onCloseMobile();
            }}
            className="w-full flex items-center justify-between px-3.5 py-2.5 bg-white dark:bg-[#111827] hover:bg-gray-50 dark:hover:bg-[#161F30] border border-[#E5E7EB] dark:border-[#1F2937] rounded-xl text-sm font-medium text-[#111827] dark:text-white shadow-sm transition-all group"
          >
            <div className="flex items-center space-x-2.5">
              <Plus className="w-4 h-4 text-brand-500 transition-transform group-hover:rotate-90 duration-200" />
              <span>New Conversation</span>
            </div>
            <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-400">
              ⌘K
            </span>
          </button>

          {/* PROMINENT NAVIGATION: My Policies & Claims Hub */}
          <div className="pt-1">
            <button
              onClick={() => {
                onOpenPolicyHub('policies');
                onCloseMobile();
              }}
              className="w-full group relative overflow-hidden text-left p-3 rounded-xl bg-gradient-to-br from-brand-500 to-teal-800 text-white shadow-md shadow-brand-500/15 hover:shadow-lg hover:shadow-brand-500/25 transition-all duration-200"
            >
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center space-x-2">
                  <div className="p-1 rounded bg-white/20 text-white">
                    <Layers className="w-3.5 h-3.5" />
                  </div>
                  <span className="font-semibold text-xs tracking-tight text-white">
                    My Policies & Claims
                  </span>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-400/25 border border-emerald-300/30 text-emerald-100 tabular-nums">
                  {activePolicyCount} Active
                </span>
              </div>
              <p className="text-[11px] text-teal-100/90 leading-tight">
                Review covers, renewal calendar & track filed claims
              </p>
              <div className="flex items-center justify-end text-[11px] font-medium text-emerald-200 mt-2 group-hover:translate-x-0.5 transition-transform">
                <span>Open Policy Hub</span>
                <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
              </div>
            </button>
          </div>
        </div>

        {/* Middle: Categorized Chat History */}
        <div className="flex-1 overflow-y-auto px-3 py-1 space-y-4">
          {todayThreads.length > 0 && (
            <div>
              <div className="text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider px-2 mb-1">
                Today
              </div>
              <div className="space-y-0.5">
                {todayThreads.map((thread) => (
                  <div
                    key={thread.id}
                    className={`
                      w-full flex items-center justify-between px-2.5 py-1 rounded-lg text-xs font-medium text-left transition-colors group relative
                      ${activeThreadId === thread.id 
                        ? 'bg-white dark:bg-[#111827] text-brand-600 dark:text-emerald-400 shadow-sm border border-gray-200 dark:border-gray-800' 
                        : 'text-gray-700 dark:text-gray-300 hover:bg-gray-200/60 dark:hover:bg-gray-800/60'}
                    `}
                  >
                    <button
                      onClick={() => {
                        onSelectThread(thread.id);
                        onCloseMobile();
                      }}
                      className="flex items-center space-x-2.5 min-w-0 flex-1 py-1 text-left"
                    >
                      <MessageSquare className="w-3.5 h-3.5 flex-shrink-0 text-gray-400 group-hover:text-brand-500" />
                      <span className="truncate flex-1">{thread.title}</span>
                    </button>
                    {onDeleteThread && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteThread(thread.id, e);
                        }}
                        title="Delete conversation"
                        className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-950/60 text-gray-400 hover:text-rose-500 transition-all ml-1 flex-shrink-0"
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
              <div className="text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider px-2 mb-1">
                Previous 7 Days
              </div>
              <div className="space-y-0.5">
                {pastThreads.map((thread) => (
                  <div
                    key={thread.id}
                    className={`
                      w-full flex items-center justify-between px-2.5 py-1 rounded-lg text-xs font-medium text-left transition-colors group relative
                      ${activeThreadId === thread.id 
                        ? 'bg-white dark:bg-[#111827] text-brand-600 dark:text-emerald-400 shadow-sm border border-gray-200 dark:border-gray-800' 
                        : 'text-gray-700 dark:text-gray-300 hover:bg-gray-200/60 dark:hover:bg-gray-800/60'}
                    `}
                  >
                    <button
                      onClick={() => {
                        onSelectThread(thread.id);
                        onCloseMobile();
                      }}
                      className="flex items-center space-x-2.5 min-w-0 flex-1 py-1 text-left"
                    >
                      <MessageSquare className="w-3.5 h-3.5 flex-shrink-0 text-gray-400 group-hover:text-brand-500" />
                      <span className="truncate flex-1">{thread.title}</span>
                    </button>
                    {onDeleteThread && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteThread(thread.id, e);
                        }}
                        title="Delete conversation"
                        className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-950/60 text-gray-400 hover:text-rose-500 transition-all ml-1 flex-shrink-0"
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
        <div className="p-3 border-t border-[#E5E7EB] dark:border-[#1F2937] bg-white/50 dark:bg-[#0B0F19]/50">
          <div className="flex items-center justify-between p-2 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800/60 transition-colors group">
            <div className="flex items-center space-x-2.5 overflow-hidden">
              <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-slate-700 to-slate-900 text-white flex items-center justify-center font-bold text-xs ring-2 ring-emerald-500/20 flex-shrink-0">
                {user.name.split(' ').map(n => n[0]).join('')}
              </div>
              <div className="overflow-hidden">
                <div className="text-xs font-semibold text-[#111827] dark:text-white truncate">
                  {user.name}
                </div>
                <div className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                  {user.city}, {user.state}
                </div>
              </div>
            </div>
            <div className="flex items-center space-x-1">
              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 text-brand-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/50">
                Tier-1
              </span>
              {onLogout && (
                <button
                  onClick={onLogout}
                  title="Sign out"
                  className="ml-1 p-1.5 rounded-lg text-gray-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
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
