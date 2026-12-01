// frontend/src/components/ChatView.tsx
import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Send,
  Paperclip,
  Mic,
  ShieldCheck,
  ArrowUpRight,
  FileCheck,
  Info,
  Copy,
  Check,
  Volume2,
  VolumeX,
  FileText,
  Car,
  Activity,
  HeartHandshake,
  ChevronDown,
} from 'lucide-react';
import type { ChatMessage, UserProfile } from '../types';
import { FormattedMessage } from './FormattedMessage';
import { fetchHttpTTSBlob } from '../services/api';

interface ChatViewProps {
  messages: ChatMessage[];
  onSendMessage: (text: string) => void;
  onOpenVoiceMode: () => void;
  onOpenPolicyHub: (tab?: 'policies' | 'claims' | 'catalog') => void;
  user: UserProfile;
  isLoading: boolean;
}

const STARTER_PROMPTS = [
  {
    icon: Car,
    title: 'Vehicle Coverage',
    description: 'What does my private car comprehensive policy cover?',
    query: 'What does my private car comprehensive policy cover and what are the exclusions?',
    badge: 'Policy #8',
  },
  {
    icon: Activity,
    title: 'Health Waiting Periods',
    description: 'Waiting periods for pre-existing diseases & day-care limits',
    query: 'What is the waiting period for pre-existing diseases and what are my health exclusions?',
    badge: 'Policy #7',
  },
  {
    icon: FileText,
    title: 'Claim Process',
    description: 'Step-by-step guidance to file a cashless or reimbursement claim',
    query: 'How do I file a claim for my vehicle or hospital hospitalization?',
    badge: 'Claims Guide',
  },
  {
    icon: HeartHandshake,
    title: 'Policy Recommendations',
    description: 'Explore tailored add-ons and riders for your profile',
    query: 'Recommend vehicle insurance policies and add-ons tailored to my profile.',
    badge: 'Tailored',
  },
];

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
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Auto-scroll on new message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  // Track scroll position to show/hide floating scroll-down arrow (↓)
  const handleScroll = useCallback(() => {
    if (!scrollContainerRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current;
    const distanceToBottom = scrollHeight - scrollTop - clientHeight;
    setShowScrollBottom(distanceToBottom > 120);
  }, []);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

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

  const handleStarterPrompt = (promptQuery: string) => {
    onSendMessage(promptQuery);
  };

  const copyToClipboard = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handlePlayTTS = async (id: string, text: string) => {
    if (playingAudioId === id) {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current = null;
      }
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel();
      }
      setPlayingAudioId(null);
      return;
    }

    try {
      setPlayingAudioId(id);
      const cleanText = text
        .replace(/\*\*Citations:\*\*[\s\S]*$/gi, '')
        .replace(/[*#`_~>]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

      const audioBlob = await fetchHttpTTSBlob(cleanText);
      if (audioBlob) {
        const url = URL.createObjectURL(audioBlob);
        const audio = new Audio(url);
        audioPlayerRef.current = audio;
        audio.onended = () => {
          setPlayingAudioId(null);
          audioPlayerRef.current = null;
        };
        audio.onerror = () => {
          setPlayingAudioId(null);
          audioPlayerRef.current = null;
        };
        await audio.play();
        return;
      }
    } catch {
      // Fallback to browser SpeechSynthesis
    }

    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
      const clean = text.replace(/[*#`_~>]/g, ' ').slice(0, 300);
      const utter = new SpeechSynthesisUtterance(clean);
      utter.rate = 1.05;
      utter.onend = () => setPlayingAudioId(null);
      utter.onerror = () => setPlayingAudioId(null);
      window.speechSynthesis.speak(utter);
    } else {
      setPlayingAudioId(null);
    }
  };

  const firstName = user.name.split(' ')[0] || 'there';

  return (
    <div className="flex-1 flex flex-col h-[calc(100vh-3.5rem)] relative overflow-hidden bg-[#FBFBFD] dark:bg-[#0A0D14] transition-colors">
      {/* Scrollable Conversation Stream */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 md:py-8"
      >
        <div className="max-w-3xl mx-auto space-y-6 sm:space-y-8">
          {/* Welcome Screen (when no messages) */}
          {messages.length === 0 && (
            <div className="pt-6 sm:pt-12 pb-6 space-y-8 animate-in fade-in duration-300">
              <div className="text-center space-y-3">
                <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-tr from-brand-600 via-teal-600 to-emerald-500 text-white shadow-lg shadow-brand-500/25 mb-1 ring-4 ring-brand-500/10">
                  <ShieldCheck className="w-7 h-7 text-white" />
                </div>
                <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-slate-900 dark:text-white">
                  Good day, {firstName}
                </h1>
                <p className="text-sm text-slate-500 dark:text-slate-400 max-w-lg mx-auto leading-relaxed">
                  I am your AssureAI Concierge. I can help you evaluate policy terms, verify deductibles, calculate premium quotes, or file and track claims.
                </p>
              </div>

              {/* Starter Question Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                {STARTER_PROMPTS.map((p, idx) => {
                  const Icon = p.icon;
                  return (
                    <button
                      key={idx}
                      onClick={() => handleStarterPrompt(p.query)}
                      className="group flex flex-col items-start p-4 rounded-2xl bg-white dark:bg-[#121622] border border-slate-200/80 dark:border-white/[0.08] hover:border-brand-500/40 dark:hover:border-teal-500/40 shadow-sm hover:shadow-md transition-all duration-200 text-left relative overflow-hidden"
                    >
                      <div className="flex items-center justify-between w-full mb-2">
                        <div className="p-2 rounded-xl bg-slate-100 dark:bg-white/[0.06] text-brand-600 dark:text-teal-400 group-hover:bg-brand-50 dark:group-hover:bg-brand-950/60 transition-colors">
                          <Icon className="w-4 h-4" />
                        </div>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 dark:bg-white/[0.06] text-slate-500 dark:text-slate-400 border border-slate-200/60 dark:border-white/[0.06]">
                          {p.badge}
                        </span>
                      </div>
                      <span className="font-display font-semibold text-xs text-slate-900 dark:text-white group-hover:text-brand-600 dark:group-hover:text-teal-300 transition-colors">
                        {p.title}
                      </span>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                        {p.description}
                      </p>
                      <div className="mt-3 flex items-center text-[10px] font-semibold text-brand-600 dark:text-teal-400 opacity-0 group-hover:opacity-100 transition-opacity">
                        <span>Ask this query</span>
                        <ArrowUpRight className="w-3 h-3 ml-0.5" />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Render Conversation Turns (Claude-style open canvas without enclosing box) */}
          {messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="flex justify-end w-full my-3 text-[12px]">
                  <div className="max-w-[85%] sm:max-w-xl px-4 py-2.5 rounded-2xl rounded-tr-md bg-[#F3F4F6] text-slate-900 dark:bg-white/[0.08] dark:text-slate-100 text-[14px] sm:text-[15px] leading-relaxed shadow-none">
                    {msg.content}
                  </div>
                </div>
              );
            }

            // ASSISTANT: NO SEPARATE BOX. Text flows directly on the page background!
            return (
              <div key={msg.id} className="w-full my-6 sm:my-8 space-y-3 animate-in fade-in duration-150 text-[12px]">
                {/* Formatted Markdown Message Body - Directly on canvas! */}
                <div className="text-[13px] sm:text-sm text-slate-800 dark:text-slate-100 leading-relaxed font-sans">
                  <FormattedMessage
                    content={msg.content}
                    role={msg.role}
                    onOpenPolicyHub={onOpenPolicyHub}
                  />
                </div>

                {/* Policy Recommendation Card */}
                {msg.recommendation_card && (
                  <div className="mt-3 p-4 rounded-2xl bg-gradient-to-br from-white to-teal-50/40 dark:from-[#121622] dark:to-teal-950/20 border border-teal-200/70 dark:border-teal-800/40 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-brand-500 flex-shrink-0" />
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {msg.recommendation_card.name}
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/50">
                          {msg.recommendation_card.tag}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300">
                        Recommended Cover: <span className="font-semibold text-slate-900 dark:text-white">{msg.recommendation_card.cover}</span> • Starting <span className="font-semibold text-brand-600 dark:text-emerald-400">{msg.recommendation_card.premium}</span>
                      </div>
                    </div>

                    <button
                      onClick={() => onOpenPolicyHub('catalog')}
                      className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#0B0F19] hover:bg-teal-50 dark:hover:bg-teal-950/40 text-brand-700 dark:text-emerald-300 border border-teal-200/80 dark:border-teal-800/50 text-xs font-semibold transition-all flex items-center space-x-1 self-start sm:self-auto"
                    >
                      <span>View in Catalog</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Policy Citation Pills */}
                {msg.citations && msg.citations.length > 0 && (
                  <div className="pt-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] text-slate-400 dark:text-slate-500 font-semibold uppercase tracking-wider mr-1 flex items-center">
                      <FileCheck className="w-3 h-3 mr-1 text-emerald-500" />
                      Verified Sources:
                    </span>
                    {msg.citations.map((cite, i) => (
                      <button
                        key={i}
                        onClick={() => onOpenPolicyHub('policies')}
                        className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] text-slate-600 dark:text-slate-300 border border-slate-200/60 dark:border-white/[0.06] transition-colors"
                      >
                        {cite}
                      </button>
                    ))}
                  </div>
                )}

                {/* Assistant Action Bar: Copy & Speech TTS (Discreet row below response) */}
                <div className="pt-2 flex items-center space-x-2 text-slate-400">
                  <button
                    onClick={() => copyToClipboard(msg.id, msg.content)}
                    title="Copy response"
                    className="p-1 rounded-md hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
                  >
                    {copiedId === msg.id ? (
                      <span className="flex items-center text-emerald-600 dark:text-emerald-400 text-[11px] font-medium">
                        <Check className="w-3.5 h-3.5 mr-1" /> Copied
                      </span>
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>

                  <button
                    onClick={() => handlePlayTTS(msg.id, msg.content)}
                    title={playingAudioId === msg.id ? 'Stop listening' : 'Listen to response'}
                    className={`p-1 rounded-md transition-colors ${playingAudioId === msg.id
                      ? 'text-teal-600 dark:text-teal-400 bg-teal-50 dark:bg-teal-950/40'
                      : 'hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-700 dark:hover:text-slate-200'
                      }`}
                  >
                    {playingAudioId === msg.id ? (
                      <VolumeX className="w-3.5 h-3.5" />
                    ) : (
                      <Volume2 className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}

          {/* Thinking / Streaming Indicator (No box, clean inline text) */}
          {isLoading && (
            <div className="w-full my-6 py-2 flex items-center space-x-2 text-xs text-slate-500 dark:text-slate-400 animate-in fade-in duration-200">
              <span className="w-2 h-2 rounded-full bg-brand-500 animate-pulse" />
              <span>AssureAI is reviewing policy documents & clauses...</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Floating Scroll to Bottom Button (↓) as seen in Claude/ChatGPT */}
      {showScrollBottom && (
        <button
          onClick={scrollToBottom}
          className="absolute bottom-24 right-1/2 translate-x-1/2 p-2 rounded-full bg-white dark:bg-[#121622] border border-slate-200/80 dark:border-white/[0.1] shadow-md text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-all z-30 animate-in fade-in duration-150"
          title="Scroll to bottom"
          aria-label="Scroll to bottom"
        >
          <ChevronDown className="w-4 h-4" />
        </button>
      )}

      {/* Floating Bottom Input Bar */}
      <div className="p-3 sm:p-4 bg-gradient-to-t from-[#FBFBFD] via-[#FBFBFD]/95 to-transparent dark:from-[#0A0D14] dark:via-[#0A0D14]/95 dark:to-transparent z-20">
        <div className="max-w-3xl mx-auto">
          <div className="relative flex items-end bg-white/95 dark:bg-[#121622]/95 backdrop-blur-xl rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-white/[0.1] shadow-lg shadow-slate-900/[0.04] dark:shadow-none p-1.5 transition-all duration-200 focus-within:ring-2 focus-within:ring-brand-500/30 focus-within:border-brand-500/80">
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
              title="Attach Policy PDF or Claim Bill"
              className="p-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors flex-shrink-0"
            >
              <Paperclip className="w-4.5 h-4.5" />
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
              placeholder="Ask about policy clauses, calculate premiums, or file a claim..."
              className="flex-1 max-h-32 min-h-[44px] py-2.5 px-2 bg-transparent text-xs sm:text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 resize-none focus:outline-none"
            />

            {/* Controls Cluster: Voice Trigger + Send Button */}
            <div className="flex items-center space-x-1.5 flex-shrink-0 mb-0.5 mr-0.5">
              {/* Dedicated Voice Mode Trigger Button */}
              <button
                onClick={onOpenVoiceMode}
                title="Start Voice Consultation"
                className="p-2 rounded-xl bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 dark:hover:bg-teal-900/60 text-brand-600 dark:text-teal-400 border border-teal-200/60 dark:border-teal-800/60 transition-colors"
              >
                <Mic className="w-4 h-4 animate-pulse" />
              </button>

              {/* Send Button */}
              <button
                onClick={handleSend}
                disabled={!input.trim() || isLoading}
                aria-label="Send message"
                className={`
                  p-2 rounded-xl font-medium transition-all shadow-sm
                  ${input.trim() && !isLoading
                    ? 'bg-brand-600 hover:bg-brand-500 text-white cursor-pointer hover:shadow-brand-500/30'
                    : 'bg-slate-100 dark:bg-white/[0.06] text-slate-400 cursor-not-allowed'
                  }
                `}
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Trust & Compliance Disclaimer Footer */}
          <div className="mt-2 text-center text-[10px] text-slate-400 dark:text-slate-500 flex items-center justify-center space-x-1.5">
            <Info className="w-3 h-3 text-slate-400" />
            <span>AssureAI is grounded in verified IRDAI policy contracts. Answers are authenticated via local RAG.</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ChatView;
