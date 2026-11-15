// frontend/src/components/Header.tsx
import React from 'react';
import { Menu, Mic, Layers, Shield, Sparkles, Moon, Sun, LogOut } from 'lucide-react';
import type { UserProfile } from '../types';

interface HeaderProps {
  onToggleMobileSidebar: () => void;
  onOpenVoiceMode: () => void;
  onOpenPolicyHub: (tab?: 'policies' | 'claims' | 'catalog') => void;
  activeView: 'chat' | 'policy_hub';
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
  activeView,
  activePolicyCount,
  darkMode,
  onToggleDarkMode,
  onLogout,
  user,
}) => {
  return (
    <header className="h-14 border-b border-[#E5E7EB] dark:border-[#1F2937] bg-white/80 dark:bg-[#0B0F19]/80 backdrop-blur-md px-4 flex items-center justify-between z-30 select-none">
      <div className="flex items-center space-x-3">
        <button
          onClick={onToggleMobileSidebar}
          className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-600 dark:text-gray-300 md:hidden"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center space-x-2">
          <div className="flex items-center space-x-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-xs font-semibold text-[#111827] dark:text-white">
              {activeView === 'chat' ? 'Conversational AI Assistant' : 'My Policies & Claims Hub'}
            </span>
          </div>
          <span className="hidden sm:inline-block text-xs text-gray-400">|</span>
          <span className="hidden sm:inline-flex items-center text-[11px] text-gray-500 dark:text-gray-400 font-medium">
            <Shield className="w-3 h-3 text-brand-500 mr-1" />
            Halden Assurance • 256-bit Encrypted
          </span>
        </div>
      </div>

      <div className="flex items-center space-x-2 sm:space-x-3">
        {/* Prominent Header Hub Button */}
        {activeView === 'chat' ? (
          <button
            onClick={() => onOpenPolicyHub('policies')}
            className="flex items-center space-x-2 px-3 py-1.5 rounded-lg bg-gray-100 dark:bg-[#111827] hover:bg-gray-200 dark:hover:bg-gray-800 text-gray-900 dark:text-white border border-[#E5E7EB] dark:border-[#1F2937] text-xs font-medium transition-all shadow-sm group"
          >
            <Layers className="w-3.5 h-3.5 text-brand-500" />
            <span className="hidden sm:inline">My Policies &amp; Claims</span>
            <span className="sm:hidden">Policies</span>
            <span className="px-1.5 py-0.2 rounded-full bg-brand-50 dark:bg-brand-950 text-brand-600 dark:text-emerald-400 text-[10px] font-bold tabular-nums">
              {activePolicyCount}
            </span>
          </button>
        ) : (
          <button
            onClick={() => onOpenPolicyHub(undefined)}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-sm transition-all"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Back to AI Assistant</span>
          </button>
        )}

        {/* Voice Mode Trigger Button */}
        <button
          onClick={onOpenVoiceMode}
          title="Start Live Voice Consultation"
          className="flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 text-white text-xs font-semibold shadow-sm shadow-emerald-500/20 transition-all transform hover:scale-[1.02] active:scale-[0.98]"
        >
          <Mic className="w-3.5 h-3.5 text-emerald-200 animate-pulse" />
          <span className="hidden sm:inline">Voice Mode</span>
        </button>

        {/* Dark/Light toggle */}
        <button
          onClick={onToggleDarkMode}
          className="hidden md:flex p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-500 dark:text-gray-400 transition-colors"
          title="Toggle Theme"
        >
          {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-gray-600" />}
        </button>

        {/* User avatar + Logout (desktop) */}
        {user && onLogout && (
          <div className="hidden md:flex items-center space-x-1.5">
            <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-slate-700 to-slate-900 text-white flex items-center justify-center font-bold text-[10px] ring-2 ring-emerald-500/20 flex-shrink-0">
              {user.name.split(' ').map(n => n[0]).join('')}
            </div>
            <button
              onClick={onLogout}
              title="Sign out"
              className="p-1.5 rounded-lg text-gray-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
