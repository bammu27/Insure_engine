// frontend/src/components/Header.tsx
import React from 'react';
import { Menu, Mic, Layers, ShieldCheck, Sparkles, Moon, Sun, LogOut, ClipboardCheck } from 'lucide-react';
import type { UserProfile } from '../types';

interface HeaderProps {
  onToggleMobileSidebar: () => void;
  onOpenVoiceMode: () => void;
  onOpenPolicyHub: (tab?: 'policies' | 'claims' | 'catalog') => void;
  onOpenAdminClaims?: () => void;
  onBackToChat?: () => void;
  activeView: 'chat' | 'policy_hub' | 'admin';
  activePolicyCount: number;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onLogout?: () => void;
  user?: UserProfile;
}

export const Header: React.FC<HeaderProps> = ({
  onToggleMobileSidebar,
  onOpenVoiceMode,
  onOpenPolicyHub,
  onOpenAdminClaims,
  onBackToChat,
  activeView,
  activePolicyCount,
  darkMode,
  onToggleDarkMode,
  onLogout,
  user,
}) => {
  const isAdmin = user?.role === 'admin';
  return (
    <header className="h-14 border-b border-slate-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-[#0A0D14]/80 backdrop-blur-xl px-4 sm:px-6 flex items-center justify-between z-30 select-none transition-colors">
      {/* Left: Mobile Toggle & Brand / Mode Indicator */}
      <div className="flex items-center space-x-3">
        <button
          onClick={onToggleMobileSidebar}
          aria-label="Open sidebar menu"
          className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-600 dark:text-slate-300 md:hidden transition-colors"
        >
          <Menu className="w-5 h-5" />
        </button>

        {/* View Switcher Tabs (Claude/ChatGPT inspired segmented navigation) */}
        <div className="flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-slate-200/60 dark:border-white/[0.06]">
          <button
            onClick={() => activeView !== 'chat' && onBackToChat?.()}
            className={`
              flex items-center space-x-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-all duration-200
              ${activeView === 'chat'
                ? 'bg-white dark:bg-[#121622] text-slate-900 dark:text-white shadow-sm shadow-slate-950/5'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'}
            `}
          >
            <Sparkles className={`w-3.5 h-3.5 ${activeView === 'chat' ? 'text-brand-500' : 'text-slate-400'}`} />
            <span>AI</span>
          </button>

          <button
            onClick={() => onOpenPolicyHub('policies')}
            className={`
              flex items-center space-x-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-all duration-200
              ${activeView === 'policy_hub'
                ? 'bg-white dark:bg-[#121622] text-slate-900 dark:text-white shadow-sm shadow-slate-950/5'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'}
            `}
          >
            <Layers className={`w-3.5 h-3.5 ${activeView === 'policy_hub' ? 'text-brand-500' : 'text-slate-400'}`} />
            <span>Portfolio &amp; Claims</span>
            <span className="ml-1 px-1.5 py-0.2 rounded-full bg-brand-50 dark:bg-brand-950/60 text-brand-600 dark:text-teal-400 text-[10px] font-bold tabular-nums border border-brand-200/50 dark:border-brand-800/50">
              {activePolicyCount}
            </span>
          </button>

          {isAdmin && onOpenAdminClaims && (
            <button
              onClick={onOpenAdminClaims}
              className={`
                flex items-center space-x-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-all duration-200
                ${activeView === 'admin'
                  ? 'bg-white dark:bg-[#121622] text-slate-900 dark:text-white shadow-sm shadow-slate-950/5'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'}
              `}
            >
              <ClipboardCheck className={`w-3.5 h-3.5 ${activeView === 'admin' ? 'text-brand-500' : 'text-slate-400'}`} />
              <span>Admin Claims</span>
            </button>
          )}
        </div>

        {/* IRDAI Verified Chip (Desktop) */}
        <div className="hidden lg:flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-emerald-50/80 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/40 text-[11px] font-medium">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>IRDAI Verified</span>
        </div>
      </div>

      {/* Right: Voice Assistant Pill, Theme Switcher & Profile */}
      <div className="flex items-center space-x-2 sm:space-x-3">
        {/* Live Voice Consultation Button */}
        <button
          onClick={onOpenVoiceMode}
          title="Start Live Voice Consultation"
          className="flex items-center space-x-2 px-3 py-1.5 rounded-xl bg-gradient-to-r from-brand-600 to-teal-600 hover:from-brand-500 hover:to-teal-500 text-white text-xs font-semibold shadow-sm shadow-brand-500/25 transition-all duration-200 hover:shadow-md hover:shadow-brand-500/30 active:scale-[0.98] group"
        >
          <div className="relative flex items-center justify-center">
            <Mic className="w-3.5 h-3.5 text-teal-100 group-hover:scale-110 transition-transform" />
            <span className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-white animate-ping" />
          </div>
          <span className="hidden sm:inline tracking-tight">Voice Mode</span>
          <span className="sm:hidden tracking-tight">Voice</span>
        </button>

        {/* Theme Toggle Button */}
        <button
          onClick={onToggleDarkMode}
          className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-500 dark:text-slate-400 transition-colors"
          title="Toggle color theme"
          aria-label="Toggle color theme"
        >
          {darkMode ? (
            <Sun className="w-4 h-4 text-amber-400 hover:rotate-45 transition-transform" />
          ) : (
            <Moon className="w-4 h-4 text-slate-600 hover:-rotate-12 transition-transform" />
          )}
        </button>

        {/* User Avatar + Sign out (Desktop) */}
        {user && onLogout && (
          <div className="hidden sm:flex items-center space-x-2 pl-1 border-l border-slate-200/70 dark:border-white/[0.08]">
            <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-slate-800 to-slate-900 text-white flex items-center justify-center font-bold text-[10px] ring-2 ring-brand-500/30 flex-shrink-0 shadow-sm">
              {user.name.split(' ').map((n) => n[0]).join('')}
            </div>
            <button
              onClick={onLogout}
              title="Sign out of account"
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
