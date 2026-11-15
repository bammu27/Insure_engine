// frontend/src/components/ChatView.tsx
import React, { useState, useRef, useEffect } from 'react';
import {
  Send,
  Paperclip,
  Mic,
  Sparkles,
  ShieldCheck,
  ArrowUpRight,
  FileCheck,
  ExternalLink,
  Info,
  Clock,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check
} from 'lucide-react';
import type { ChatMessage, UserProfile } from '../types';
import { FormattedMessage } from './FormattedMessage';

interface ChatViewProps {
  messages: ChatMessage[];
  onSendMessage: (text: string) => void;
  onOpenVoiceMode: () => void;
  onOpenPolicyHub: (tab?: 'policies' | 'claims' | 'catalog') => void;
  user: UserProfile;
  isLoading: boolean;
}

export const ChatView: React.FC<ChatViewProps> = ({
  messages,
  onSendMessage,
  onOpenVoiceMode,
  onOpenPolicyHub,
  user,
  isLoading,
}) => {
  const [input, setInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleSend = () => {
    if (!input.trim() || isLoading) return;
    onSendMessage(input.trim());
    setInput('');
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const handleStarterPrompt = (prompt: string) => {
    onSendMessage(prompt);
  };

  const copyToClipboard = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const starterCards = [

  ];

  return (
    <div className="flex-1 flex flex-col h-[calc(100vh-3.5rem)] relative overflow-hidden bg-[#F9FAFB] dark:bg-[#0B0F19]">
      {/* Scrollable Conversation Stream */}
      <div className="flex-1 overflow-y-auto px-4 py-6 md:py-8">
        <div className="max-w-3xl mx-auto space-y-6">
          {/* Empty State / Welcome Screen */}
          {messages.length === 0 && (
            <div className="pt-6 sm:pt-12 pb-6 text-center space-y-6">
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-tr from-brand-500 to-teal-700 text-white shadow-lg shadow-brand-500/20 mb-2">
                <ShieldCheck className="w-8 h-8 text-white" />
              </div>
              <div className="space-y-2">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#111827] dark:text-white">
                  Welcome, {user.name.split(' ')[0]}
                </h1>
                <p className="text-md text-gray-600 dark:text-gray-700 max-w-md mx-auto leading-relaxed">
                  How can I assist you with your insurance policies, quotes, or claims today?
                </p>
              </div>

              {/* Starter Cards Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 text-left">
                {starterCards.map((card, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleStarterPrompt(card.prompt)}
                    className="p-4 rounded-xl bg-white dark:bg-[#111827] hover:bg-gray-50 dark:hover:bg-[#161F30] border border-[#E5E7EB] dark:border-[#1F2937] shadow-sm hover:shadow-md transition-all group flex flex-col justify-between"
                  >
                    <div>
                      <div className="text-xl mb-2">{card.icon}</div>
                      <div className="text-xs font-semibold text-[#111827] dark:text-white group-hover:text-brand-500 dark:group-hover:text-emerald-400 transition-colors">
                        {card.title}
                      </div>
                      <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 line-clamp-2">
                        {card.desc}
                      </div>
                    </div>
                    <div className="flex items-center text-[10px] text-brand-600 dark:text-emerald-400 font-semibold mt-3 group-hover:translate-x-0.5 transition-transform">
                      <span>Ask Halden AI</span>
                      <ArrowUpRight className="w-3 h-3 ml-0.5" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Render Messages */}
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'} space-y-1.5`}
            >
              <div className="flex items-center space-x-2 text-[11px] text-gray-400 px-1">
                <span className="font-medium text-gray-600 dark:text-gray-300">
                  {msg.role === 'user' ? 'You' : 'Halden AI Assistant'}
                </span>
                <span>•</span>
                <span>{msg.timestamp}</span>
              </div>

              <div className="flex items-start space-x-2.5 max-w-full">
                {msg.role === 'assistant' && (
                  <div className="w-7 h-7 rounded-lg bg-brand-500 text-white flex items-center justify-center font-bold text-xs flex-shrink-0 shadow-sm shadow-brand-500/20 mt-1">
                    <ShieldCheck className="w-4 h-4" />
                  </div>
                )}

                <div
                  className={`
                    p-4 rounded-2xl text-xs sm:text-sm leading-relaxed max-w-[90%] sm:max-w-2xl
                    ${msg.role === 'user'
                      ? 'bg-brand-500 text-white rounded-tr-sm shadow-sm'
                      : 'bg-white dark:bg-[#111827] text-[#111827] dark:text-gray-100 border border-[#E5E7EB] dark:border-[#1F2937] rounded-tl-sm shadow-sm'}
                  `}
                >
                  {/* Tool execution badge if present */}
                  {msg.tool_invocations && msg.tool_invocations.length > 0 && (
                    <div className="mb-3 space-y-1">
                      {msg.tool_invocations.map((t, tidx) => (
                        <div
                          key={tidx}
                          className="inline-flex items-center space-x-1.5 px-2 py-1 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-[10px] text-brand-700 dark:text-emerald-300 font-mono font-medium"
                        >
                          <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                          <span>Tool: {t.tool}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Main Text Content */}
                  <div className="font-sans">
                    <FormattedMessage
                      content={msg.content}
                      role={msg.role}
                      onOpenPolicyHub={onOpenPolicyHub}
                    />
                  </div>

                  {/* Inline Interactive Policy Card Recommendation */}
                  {msg.recommendation_card && (
                    <div className="mt-4 p-3.5 rounded-xl bg-gray-50 dark:bg-[#0B0F19] border border-gray-200 dark:border-gray-800 flex items-center justify-between">
                      <div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-brand-50 dark:bg-brand-950 text-brand-600 dark:text-emerald-400 border border-brand-200 dark:border-brand-800">
                          {msg.recommendation_card.tag}
                        </span>
                        <h4 className="text-xs font-bold text-[#111827] dark:text-white mt-1.5">
                          {msg.recommendation_card.name}
                        </h4>
                        <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">
                          Coverage: <span className="font-semibold text-gray-900 dark:text-gray-200">{msg.recommendation_card.cover}</span> • {msg.recommendation_card.premium}
                        </div>
                      </div>
                      <button
                        onClick={() => onOpenPolicyHub('catalog')}
                        className="px-3 py-1.5 rounded-lg bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold shadow-sm transition-all flex items-center space-x-1"
                      >
                        <span>View Details</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  {/* Source Citations */}
                  {msg.citations && msg.citations.length > 0 && (
                    <div className="mt-3.5 pt-3 border-t border-gray-100 dark:border-gray-800/80">
                      <div className="text-[10px] uppercase font-semibold text-gray-400 dark:text-gray-500 tracking-wider mb-1.5 flex items-center">
                        <FileCheck className="w-3 h-3 mr-1 text-emerald-500" />
                        Verified Policy Document Sources:
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {msg.citations.map((cite, cidx) => (
                          <span
                            key={cidx}
                            className="inline-flex items-center text-[10px] font-medium px-2 py-0.5 rounded-md bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300 border border-gray-200 dark:border-gray-700"
                          >
                            {cite}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Quick copy button */}
                {msg.role === 'assistant' && (
                  <button
                    onClick={() => copyToClipboard(msg.id, msg.content)}
                    className="p-1.5 rounded hover:bg-gray-200 dark:hover:bg-gray-800 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors"
                    title="Copy response"
                  >
                    {copiedId === msg.id ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                )}
              </div>
            </div>
          ))}

          {/* Assistant Loading Skeleton Indicator */}
          {isLoading && (
            <div className="flex items-start space-x-2.5">
              <div className="w-7 h-7 rounded-lg bg-brand-500 text-white flex items-center justify-center font-bold text-xs flex-shrink-0 animate-pulse">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div className="p-4 rounded-2xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#1F2937] rounded-tl-sm shadow-sm space-y-2 w-64">
                <div className="flex items-center space-x-1.5 text-xs text-brand-600 dark:text-emerald-400 font-medium">
                  <Sparkles className="w-3.5 h-3.5 animate-spin" />
                  <span>Searching policy clauses & rules...</span>
                </div>
                <div className="space-y-1.5">
                  <div className="h-2 bg-gray-200 dark:bg-gray-700 rounded animate-pulse w-full" />
                  <div className="h-2 bg-gray-200 dark:bg-gray-700 rounded animate-pulse w-4/5" />
                </div>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Floating Bottom Input Bar */}
      <div className="p-3 sm:p-4 bg-gradient-to-t from-[#F9FAFB] via-[#F9FAFB] to-transparent dark:from-[#0B0F19] dark:via-[#0B0F19] dark:to-transparent z-20">
        <div className="max-w-3xl mx-auto">
          <div className="relative flex items-end bg-white dark:bg-[#111827] rounded-2xl border border-[#E5E7EB] dark:border-[#1F2937] shadow-lg shadow-gray-200/50 dark:shadow-none p-1.5 transition-all focus-within:ring-2 focus-within:ring-brand-500/20 focus-within:border-brand-500">
            {/* Attachment Button */}
            <input
              type="file"
              ref={fileInputRef}
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files[0]) {
                  const fname = e.target.files[0].name;
                  onSendMessage(`I've uploaded document: ${fname}. Please analyze it for claim eligibility or coverage.`);
                }
              }}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              title="Attach Policy PDF or Damage Photo"
              className="p-2.5 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors flex-shrink-0"
            >
              <Paperclip className="w-5 h-5" />
            </button>

            {/* Auto-expanding Input Field */}
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
              }}
              onKeyDown={handleKeyDown}
              placeholder="Ask about covers, waiting periods, calculate premium, or file a claim..."
              className="flex-1 max-h-32 min-h-[44px] py-2.5 px-2 bg-transparent text-xs sm:text-sm text-[#111827] dark:text-white placeholder-gray-400 resize-none focus:outline-none"
            />

            {/* Controls Cluster: Voice Trigger + Send Button */}
            <div className="flex items-center space-x-1.5 flex-shrink-0 mb-0.5 mr-0.5">
              {/* Dedicated Voice Mode Trigger Button */}
              <button
                onClick={onOpenVoiceMode}
                title="Open Live Voice Mode"
                className="p-2 rounded-xl bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 dark:hover:bg-teal-900/60 text-brand-600 dark:text-emerald-400 border border-teal-200/60 dark:border-teal-800/60 transition-colors"
              >
                <Mic className="w-4 h-4 animate-pulse" />
              </button>

              {/* Send Button */}
              <button
                onClick={handleSend}
                disabled={!input.trim() || isLoading}
                className={`
                  p-2 rounded-xl font-medium transition-all shadow-sm
                  ${input.trim() && !isLoading
                    ? 'bg-brand-500 hover:bg-brand-600 text-white cursor-pointer'
                    : 'bg-gray-100 dark:bg-gray-800 text-gray-400 cursor-not-allowed'}
                `}
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Trust & Compliance Disclaimer Footer */}
          <div className="mt-2 text-center text-[10px] text-gray-400 dark:text-gray-500 flex items-center justify-center space-x-1">
            <Info className="w-3 h-3" />
            <span>Halden AI cites verified clauses from IRDAI registered policy documents. Local RAG verified.</span>
          </div>
        </div>
      </div>
    </div>
  );
};
