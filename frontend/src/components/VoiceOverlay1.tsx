import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
    Mic,
    MicOff,
    MessageSquare,
    X,
    Sparkles,
    ShieldCheck,
    PhoneOff,
    Volume2,
    VolumeX,
    Eye,
    EyeOff,
    Send,
    Sparkle,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { askAssistantApi } from '../services/api';

// ─── Types ───────────────────────────────────────────────────────────────────

interface VoiceOverlayProps {
    isOpen: boolean;
    onClose: () => void;
    onSwitchToChat: (transcriptPrompt?: string) => void;
}

type VoiceState = 'greeting' | 'listening' | 'thinking' | 'speaking' | 'muted' | 'unsupported';

interface Turn {
    role: 'user' | 'agent';
    text: string;
    isError?: boolean;
    detail?: string;
}

// ─── Browser Speech API types ─────────────────────────────────────────────────

interface SpeechRecognitionEvent extends Event {
    results: SpeechRecognitionResultList;
    resultIndex: number;
}
interface SpeechRecognitionResult {
    isFinal: boolean;
    [index: number]: { transcript: string };
}
interface SpeechRecognitionResultList {
    length: number;
    [index: number]: SpeechRecognitionResult;
}
interface SpeechRecognitionInstance extends EventTarget {
    lang: string;
    continuous: boolean;
    interimResults: boolean;
    maxAlternatives: number;
    start(): void;
    stop(): void;
    abort(): void;
    onstart: ((e: Event) => void) | null;
    onend: ((e: Event) => void) | null;
    onerror: ((e: Event & { error: string }) => void) | null;
    onresult: ((e: SpeechRecognitionEvent) => void) | null;
}

declare global {
    interface Window {
        SpeechRecognition: new () => SpeechRecognitionInstance;
        webkitSpeechRecognition: new () => SpeechRecognitionInstance;
    }
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const GREETING = "Hello! I'm your Halden Assurance AI concierge. How can I help you today?";

const PREFERRED_VOICES = [
    'Google UK English Female',
    'Google US English Female',
    'Microsoft Zira Desktop - English (United States)',
    'Microsoft Zira - English (United States)',
    'Samantha',
    'Google UK English Male',
    'Google US English',
];

function pickVoice(): SpeechSynthesisVoice | null {
    if (!window.speechSynthesis) return null;
    const voices = window.speechSynthesis.getVoices();
    for (const name of PREFERRED_VOICES) {
        const v = voices.find((v) => v.name === name);
        if (v) return v;
    }
    return voices.find((v) => v.lang.startsWith('en')) ?? voices[0] ?? null;
}

function cleanSpokenText(text: string): string {
    if (!text) return '';
    return text
        .replace(/\*\*(.*?)\*\*/g, '$1')
        .replace(/\*(.*?)\*/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .replace(/#+\s/g, '')
        .replace(/\bINR\s*(\d[\d,]*(?:\.\d+)?)/gi, '$1 rupees')
        .replace(/₹\s*(\d[\d,]*(?:\.\d+)?)/g, '$1 rupees')
        .replace(/\|/g, ' ')
        .replace(/\n{2,}/g, '. ')
        .replace(/\n/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function speakText(text: string, onEnd?: () => void): void {
    if (!window.speechSynthesis) {
        onEnd?.();
        return;
    }
    window.speechSynthesis.cancel();
    const clean = cleanSpokenText(text);

    const utt = new SpeechSynthesisUtterance(clean);
    utt.rate = 1.0;
    utt.pitch = 1.05;
    utt.volume = 1.0;
    const voice = pickVoice();
    if (voice) utt.voice = voice;
    utt.onend = () => onEnd?.();
    utt.onerror = () => onEnd?.();
    window.speechSynthesis.speak(utt);
}

// ─── Small UI pieces ──────────────────────────────────────────────────────────

const TypingDots: React.FC = () => (
    <span className="inline-flex items-center space-x-1 h-5">
        {[0, 1, 2].map((i) => (
            <span
                key={i}
                className="w-1.5 h-1.5 rounded-full bg-current animate-bounce"
                style={{ animationDelay: `${i * 150}ms` }}
            />
        ))}
    </span>
);

const renderInline = (s: string) =>
    s.split(/(\*\*[^*]+\*\*)/g).map((p, i) =>
        p.length > 4 && p.startsWith('**') && p.endsWith('**') ? (
            <strong key={i} className="font-semibold text-white">
                {p.slice(2, -2)}
            </strong>
        ) : (
            <React.Fragment key={i}>{p}</React.Fragment>
        )
    );

// Light markdown renderer: paragraphs, bullets, numbered lists, headings, tables, bold
const RichText: React.FC<{ text?: string }> = ({ text }) => {
    const lines = (text ?? '')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);

    return (
        <div className="space-y-2.5">
            {lines.map((line, i) => {
                // table separator row like |---|---|
                if (/^\|?[\s:-]+(\|[\s:-]+)+\|?$/.test(line)) return null;

                // table row -> inline cells
                if (line.includes('|')) {
                    const cells = line.split('|').map((c) => c.trim()).filter(Boolean);
                    return (
                        <div key={i} className="flex flex-wrap gap-x-4 gap-y-0.5">
                            {cells.map((c, j) => (
                                <span key={j} className={j === 0 ? 'font-semibold text-white' : 'text-slate-200'}>
                                    {renderInline(c)}
                                </span>
                            ))}
                        </div>
                    );
                }

                const heading = line.match(/^#+\s+(.*)/);
                if (heading) {
                    return (
                        <div key={i} className="font-semibold text-white">
                            {renderInline(heading[1])}
                        </div>
                    );
                }

                const bullet = line.match(/^[-*•]\s+(.*)/);
                if (bullet) {
                    return (
                        <div key={i} className="flex gap-2.5">
                            <span className="text-emerald-400 shrink-0">•</span>
                            <span>{renderInline(bullet[1])}</span>
                        </div>
                    );
                }

                const num = line.match(/^(\d+)[.)]\s+(.*)/);
                if (num) {
                    return (
                        <div key={i} className="flex gap-2.5">
                            <span className="text-emerald-400 shrink-0 font-medium">{num[1]}.</span>
                            <span>{renderInline(num[2])}</span>
                        </div>
                    );
                }

                return <p key={i}>{renderInline(line)}</p>;
            })}
        </div>
    );
};

const AgentAvatar: React.FC<{ active?: boolean }> = ({ active }) => (
    <div
        className={`shrink-0 w-8 h-8 rounded-full flex items-center justify-center border transition-all ${active
            ? 'bg-emerald-500/30 border-emerald-400/60 shadow-lg shadow-emerald-500/30'
            : 'bg-emerald-500/15 border-emerald-500/30'
            }`}
    >
        <Sparkle className="w-4 h-4 text-emerald-300" />
    </div>
);

// ─── Component ────────────────────────────────────────────────────────────────

export const VoiceOverlay: React.FC<VoiceOverlayProps> = ({ isOpen, onClose, onSwitchToChat }) => {
    const [voiceState, setVoiceState] = useState<VoiceState>('greeting');
    const [interimText, setInterimText] = useState('');
    const [turns, setTurns] = useState<Turn[]>([]);
    const [showText, setShowText] = useState(true);
    const [isSpeakerMuted, setIsSpeakerMuted] = useState(false);
    const [isMicMuted, setIsMicMuted] = useState(false);
    const [lastUserQuery, setLastUserQuery] = useState('');
    const [conversationId, setConversationId] = useState<number | undefined>();

    const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
    const shouldListenRef = useRef(false);
    const isBusyRef = useRef(false); // true while thinking or speaking
    const isMicMutedRef = useRef(false);
    const isSpeakerMutedRef = useRef(false);
    const convIdRef = useRef<number | undefined>(undefined);
    const transcriptRef = useRef<HTMLDivElement>(null);
    const silenceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const lastInterimRef = useRef<string>('');

    useEffect(() => { isMicMutedRef.current = isMicMuted; }, [isMicMuted]);
    useEffect(() => { isSpeakerMutedRef.current = isSpeakerMuted; }, [isSpeakerMuted]);
    useEffect(() => { convIdRef.current = conversationId; }, [conversationId]);

    // Scroll: a new agent reply starts at its first line; live speech and thinking go to the bottom
    useEffect(() => {
        const el = transcriptRef.current;
        if (!el) return;
        const last = turns[turns.length - 1];
        if (last?.role === 'agent' && !interimText && voiceState !== 'thinking') {
            const node = el.querySelector<HTMLElement>(`[data-turn="${turns.length - 1}"]`);
            if (node) {
                el.scrollTo({ top: Math.max(node.offsetTop - 12, 0), behavior: 'smooth' });
                return;
            }
        }
        el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
    }, [turns, interimText, voiceState, showText]);

    // ── Recognition control ────────────────────────────────────────────────────

    const stopRecognition = useCallback(() => {
        const r = recognitionRef.current;
        recognitionRef.current = null; // marks it stale so its handlers are ignored
        try { r?.abort(); } catch { }
    }, []);

    const startListening = useCallback(() => {
        if (isMicMutedRef.current || !shouldListenRef.current || isBusyRef.current) return;

        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            setVoiceState('unsupported');
            return;
        }

        stopRecognition();

        const recognition = new SpeechRecognition();
        recognition.lang = 'en-IN';
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.maxAlternatives = 1;
        recognitionRef.current = recognition;

        recognition.onstart = () => {
            if (recognitionRef.current !== recognition) return;
            setVoiceState('listening');
            setInterimText('');
            lastInterimRef.current = '';
        };

        recognition.onresult = (e: SpeechRecognitionEvent) => {
            if (recognitionRef.current !== recognition) return;
            let interim = '';
            let final = '';
            for (let i = e.resultIndex; i < e.results.length; i++) {
                const t = e.results[i][0].transcript;
                if (e.results[i].isFinal) final += t;
                else interim += t;
            }
            if (interim) {
                setInterimText(interim);
                lastInterimRef.current = interim;

                // Auto-send after 1.4s of silence
                if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
                silenceTimerRef.current = setTimeout(() => {
                    const commitText = lastInterimRef.current.trim();
                    if (commitText.length > 2) handleUserUtterance(commitText);
                }, 1400);
            }
            if (final.trim()) {
                if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
                handleUserUtterance(final.trim());
            }
        };

        recognition.onerror = (e) => {
            if (recognitionRef.current !== recognition) return;
            if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
                shouldListenRef.current = false;
                setVoiceState('unsupported');
            } else if (e.error !== 'no-speech' && e.error !== 'aborted') {
                console.warn('SpeechRecognition error:', e.error);
            }
        };

        recognition.onend = () => {
            if (recognitionRef.current !== recognition) return;
            recognitionRef.current = null;
            // Restart only when idle (not thinking or speaking)
            if (shouldListenRef.current && !isMicMutedRef.current && !isBusyRef.current) {
                setTimeout(() => startListening(), 300);
            }
        };

        try {
            recognition.start();
        } catch {
            // already active
        }
    }, [stopRecognition]); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Speech finished -> back to listening ───────────────────────────────────

    const finishSpeaking = useCallback(() => {
        isBusyRef.current = false;
        if (!shouldListenRef.current) return;
        if (isMicMutedRef.current) {
            setVoiceState('muted');
            return;
        }
        setTimeout(() => startListening(), 300);
    }, [startListening]);

    // ── Speak AI reply and show it in the transcript ───────────────────────────

    const speakReply = useCallback(
        (reply: string, isError = false, detail?: string) => {
            setVoiceState('speaking');
            setTurns((prev) => [...prev, { role: 'agent', text: reply, isError, detail }]);

            if (isSpeakerMutedRef.current) {
                finishSpeaking();
                return;
            }
            speakText(reply, finishSpeaking);
        },
        [finishSpeaking]
    );

    // ── Handle completed user utterance ────────────────────────────────────────

    const handleUserUtterance = useCallback(async (text: string) => {
        const clean = text.trim();
        if (!clean || isBusyRef.current) return; // ignore duplicates while busy
        isBusyRef.current = true;

        if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
        stopRecognition();

        setLastUserQuery(clean);
        setInterimText('');
        lastInterimRef.current = '';
        setVoiceState('thinking');
        setTurns((prev) => [...prev, { role: 'user', text: clean }]);

        try {
            const result = await askAssistantApi(clean, convIdRef.current, true);
            if (!shouldListenRef.current) return; // overlay was closed meanwhile
            if (result.conversation_id) setConversationId(result.conversation_id);
            speakReply(result.reply);
        } catch (err) {
            console.error('[VoiceOverlay] backend call failed:', err);
            if (!shouldListenRef.current) return;
            speakReply(
                "I'm having trouble connecting right now. Please try again.",
                true,
                err instanceof Error ? err.message : String(err)
            );
        }
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Send current interim speech manually ───────────────────────────────────

    const handleManualSendInterim = () => {
        const textToSend = (interimText || lastInterimRef.current).trim();
        if (textToSend) handleUserUtterance(textToSend);
    };

    // ── Lifecycle ──────────────────────────────────────────────────────────────

    useEffect(() => {
        if (!isOpen) {
            shouldListenRef.current = false;
            isBusyRef.current = false;
            if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
            stopRecognition();
            window.speechSynthesis?.cancel();
            setTurns([]);
            setInterimText('');
            lastInterimRef.current = '';
            setConversationId(undefined);
            setIsMicMuted(false);
            setIsSpeakerMuted(false);
            setVoiceState('greeting');
            return;
        }

        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            setVoiceState('unsupported');
            return;
        }

        shouldListenRef.current = true;
        isBusyRef.current = true; // greeting counts as busy
        setVoiceState('greeting');

        let greeted = false;
        const doGreet = () => {
            if (greeted) return;
            greeted = true;
            setTurns([{ role: 'agent', text: GREETING }]);
            speakText(GREETING, () => {
                isBusyRef.current = false;
                if (shouldListenRef.current) startListening();
            });
        };

        if (window.speechSynthesis) {
            const voices = window.speechSynthesis.getVoices();
            if (voices.length > 0) {
                doGreet();
            } else {
                window.speechSynthesis.onvoiceschanged = () => {
                    window.speechSynthesis.onvoiceschanged = null;
                    doGreet();
                };
                setTimeout(doGreet, 600);
            }
        } else {
            greeted = true;
            isBusyRef.current = false;
            setTurns([{ role: 'agent', text: GREETING }]);
            startListening();
        }

        return () => {
            shouldListenRef.current = false;
            if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
            stopRecognition();
            window.speechSynthesis?.cancel();
        };
    }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Controls ───────────────────────────────────────────────────────────────

    const toggleMic = () => {
        const next = !isMicMuted;
        setIsMicMuted(next);
        isMicMutedRef.current = next;
        if (next) {
            stopRecognition();
            window.speechSynthesis?.cancel();
            setInterimText('');
            setVoiceState('muted');
        } else if (!isBusyRef.current) {
            startListening();
        }
    };

    const toggleSpeaker = () => {
        const next = !isSpeakerMuted;
        setIsSpeakerMuted(next);
        isSpeakerMutedRef.current = next;
        if (next) window.speechSynthesis?.cancel();
    };

    const handleOrbClick = () => {
        if (interimText) handleManualSendInterim();
        else if (voiceState === 'speaking') window.speechSynthesis?.cancel(); // skip speaking, go back to listening
    };

    const handleSwitchToChat = () => {
        shouldListenRef.current = false;
        stopRecognition();
        window.speechSynthesis?.cancel();
        onSwitchToChat(lastUserQuery || undefined);
    };

    if (!isOpen) return null;

    // ── Visual themes per state ────────────────────────────────────────────────

    const orbGradient: Record<VoiceState, string> = {
        greeting: 'from-teal-600 via-emerald-600 to-cyan-600',
        listening: 'from-teal-600 via-emerald-600 to-cyan-600',
        thinking: 'from-indigo-600 via-purple-600 to-blue-600',
        speaking: 'from-emerald-500 via-teal-400 to-cyan-400',
        muted: 'from-rose-950 via-slate-900 to-slate-900',
        unsupported: 'from-gray-700 via-gray-800 to-gray-900',
    };

    const orbShadow: Record<VoiceState, string> = {
        greeting: 'shadow-teal-500/40 ring-4 ring-emerald-400/20',
        listening: 'shadow-teal-500/40 ring-4 ring-emerald-400/20',
        thinking: 'shadow-indigo-500/40 ring-4 ring-purple-400/20',
        speaking: 'shadow-emerald-400/50 ring-4 ring-emerald-300/30',
        muted: 'shadow-rose-900/30 ring-4 ring-rose-500/20',
        unsupported: 'shadow-gray-700/30 ring-4 ring-gray-500/20',
    };

    const stateBadge: Record<VoiceState, string> = {
        greeting: 'Greeting…',
        listening: 'Listening (Live)',
        thinking: 'Checking Halden records…',
        speaking: 'Halden Agent Speaking',
        muted: 'Microphone Muted',
        unsupported: 'Voice Unsupported',
    };

    const dotClass: Record<VoiceState, string> = {
        greeting: 'bg-teal-400 animate-pulse',
        listening: 'bg-emerald-400 animate-pulse',
        thinking: 'bg-indigo-400 animate-spin',
        speaking: 'bg-cyan-400 animate-ping',
        muted: 'bg-rose-400',
        unsupported: 'bg-gray-400',
    };

    const hintText: Record<VoiceState, string> = {
        greeting: 'Getting ready…',
        listening: 'Ask about policies, claims, quotes, or terms',
        thinking: 'Checking Halden records…',
        speaking: 'Tap the orb to skip speaking, or mute the speaker to read at your own pace',
        muted: 'Microphone is off. Tap the mic to turn it on',
        unsupported: '',
    };

    // Compact orb when text is shown, so the transcript gets most of the screen
    const orbSize = showText ? 'w-14 h-14 sm:w-16 sm:h-16' : 'w-36 h-36 sm:w-44 sm:h-44';
    const ringSize = showText ? 'w-20 h-20 sm:w-24 sm:h-24' : 'w-52 h-52 sm:w-64 sm:h-64';
    const glowSize = showText ? 'w-32 h-32' : 'w-72 h-72 sm:w-96 sm:h-96';
    const iconSize = showText ? 'w-6 h-6' : 'w-12 h-12';

    return (
        <AnimatePresence>
            <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-50 bg-[#070B14]/98 backdrop-blur-2xl flex flex-col gap-2 p-3 sm:p-6 select-none text-white overflow-hidden"
            >
                {/* ── Top Bar ── */}
                <div className="shrink-0 flex items-center justify-between max-w-4xl w-full mx-auto">
                    <div className="flex items-center space-x-2.5">
                        <div className="w-8 h-8 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center shadow-sm shadow-emerald-500/20">
                            <ShieldCheck className="w-5 h-5" />
                        </div>
                        <div>
                            <span className="font-semibold text-sm tracking-tight text-white">Halden Real-Time Voice</span>
                            <span className="block text-[11px] text-emerald-400 font-mono">Voice & Text</span>
                        </div>
                    </div>

                    <div className="flex items-center space-x-2">
                        <button
                            onClick={() => setShowText(!showText)}
                            className={`px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center space-x-1.5 transition-all ${showText
                                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 shadow-sm shadow-emerald-500/20'
                                : 'bg-white/5 border-white/10 text-gray-400 hover:text-white'
                                }`}
                            title={showText ? 'Hide text' : 'Show text'}
                        >
                            {showText ? <Eye className="w-4 h-4 text-emerald-400" /> : <EyeOff className="w-4 h-4 text-gray-400" />}
                            <span className="hidden sm:inline">{showText ? 'Hide Text' : 'Show Text'}</span>
                        </button>

                        <button
                            onClick={toggleSpeaker}
                            title={isSpeakerMuted ? 'Unmute Speaker' : 'Mute Speaker (read only)'}
                            className={`p-2 rounded-xl border transition-colors ${isSpeakerMuted
                                ? 'bg-amber-500/10 border-amber-500/30 text-amber-300'
                                : 'bg-white/5 border-white/10 text-gray-400 hover:text-white'
                                }`}
                        >
                            {isSpeakerMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                        </button>

                        <button
                            onClick={onClose}
                            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white border border-white/10 transition-colors"
                        >
                            <X className="w-5 h-5" />
                        </button>
                    </div>
                </div>

                {/* ── Main Voice Stage ── */}
                <div className="flex-1 min-h-0 flex flex-col items-center w-full max-w-3xl mx-auto py-2">
                    {/* Orb */}
                    <div
                        className={`relative flex items-center justify-center shrink-0 transition-all duration-500 ${showText ? 'h-24 sm:h-28' : 'h-72 sm:h-80 my-auto'
                            }`}
                    >
                        <motion.div
                            animate={{
                                scale: voiceState === 'speaking' ? [1, 1.45, 1] : voiceState === 'listening' ? [1, 1.25, 1] : [1, 1.05, 1],
                                opacity: voiceState === 'speaking' ? [0.35, 0.75, 0.35] : [0.15, 0.35, 0.15],
                            }}
                            transition={{ repeat: Infinity, duration: voiceState === 'speaking' ? 1.2 : 2.6, ease: 'easeInOut' }}
                            className={`absolute ${glowSize} rounded-full bg-gradient-to-tr from-teal-500/20 via-emerald-500/10 to-blue-500/20 blur-3xl pointer-events-none`}
                        />

                        <motion.div
                            animate={{ rotate: 360, scale: voiceState === 'thinking' ? [1, 1.15, 1] : 1 }}
                            transition={{ repeat: Infinity, duration: voiceState === 'thinking' ? 2.5 : 20, ease: 'linear' }}
                            className={`absolute ${ringSize} rounded-full border border-emerald-500/30 border-dashed pointer-events-none`}
                        />

                        <motion.button
                            onClick={handleOrbClick}
                            animate={{
                                scale:
                                    voiceState === 'speaking' ? [1, 1.12, 0.98, 1.06, 1]
                                        : voiceState === 'listening' ? [1, 1.06, 1]
                                            : [1, 1.02, 1],
                            }}
                            transition={{ repeat: Infinity, duration: voiceState === 'speaking' ? 1.1 : 2.2, ease: 'easeInOut' }}
                            className={`${orbSize} rounded-full flex items-center justify-center relative shadow-2xl transition-all duration-300 bg-gradient-to-tr ${orbGradient[voiceState]} ${orbShadow[voiceState]} focus:outline-none cursor-pointer`}
                            title={
                                interimText
                                    ? 'Tap to send your question immediately'
                                    : voiceState === 'speaking'
                                        ? 'Tap to skip speaking'
                                        : undefined
                            }
                        >
                            {voiceState === 'muted' ? (
                                <MicOff className={`${iconSize} text-rose-300`} />
                            ) : voiceState === 'thinking' ? (
                                <Sparkles className={`${iconSize} text-indigo-100 animate-spin`} />
                            ) : voiceState === 'speaking' ? (
                                <div className="flex items-end space-x-1">
                                    {[10, 20, 30, 18, 8].map((h, i) => (
                                        <span
                                            key={i}
                                            className="w-1.5 bg-white rounded-full animate-bounce"
                                            style={{ height: `${h * (showText ? 0.6 : 1.5)}px`, animationDelay: `${i * 120}ms` }}
                                        />
                                    ))}
                                </div>
                            ) : voiceState === 'unsupported' ? (
                                <MicOff className={`${iconSize} text-gray-400`} />
                            ) : (
                                <Mic className={`${iconSize} text-white animate-pulse`} />
                            )}
                        </motion.button>
                    </div>

                    {/* Status badge + hint */}
                    <div className="flex flex-col items-center shrink-0 mt-1">
                        <div className="inline-flex items-center space-x-2 px-3.5 py-1.5 rounded-full bg-white/10 text-xs font-semibold tracking-wide uppercase backdrop-blur-md border border-white/10">
                            <span className={`w-2 h-2 rounded-full ${dotClass[voiceState]}`} />
                            <span>{stateBadge[voiceState]}</span>
                        </div>
                        {(!showText || turns.length <= 1) && hintText[voiceState] && (
                            <p className="mt-2 text-[11px] sm:text-xs text-gray-400 text-center px-4">{hintText[voiceState]}</p>
                        )}
                    </div>

                    {/* ── Transcript panel ── */}
                    {showText ? (
                        <div className="flex-1 min-h-0 w-full mt-3">
                            {voiceState === 'unsupported' ? (
                                <p className="text-amber-300 text-sm font-medium text-center px-4">
                                    Voice needs Chrome or Edge with microphone access turned on.
                                </p>
                            ) : (
                                <div
                                    ref={transcriptRef}
                                    className="relative h-full overflow-y-auto px-1 sm:px-2 py-3 space-y-4 scroll-smooth scrollbar-thin scrollbar-thumb-white/20"
                                >
                                    {turns.map((t, i) => {
                                        const isLast = i === turns.length - 1;
                                        const isActive = isLast && t.role === 'agent' && voiceState === 'speaking';

                                        return t.role === 'user' ? (
                                            <motion.div
                                                key={i}
                                                data-turn={i}
                                                initial={{ opacity: 0, y: 10 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                className="flex justify-end"
                                            >
                                                <div className="max-w-[92%] sm:max-w-[85%] px-4 py-3 rounded-2xl rounded-br-md bg-emerald-700/50 border border-emerald-500/40 text-white text-base sm:text-[17px] leading-7 shadow-md">
                                                    <RichText text={t.text} />
                                                </div>
                                            </motion.div>
                                        ) : (
                                            <motion.div
                                                key={i}
                                                data-turn={i}
                                                initial={{ opacity: 0, y: 10 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                className="flex items-start space-x-2.5"
                                            >
                                                <AgentAvatar active={isActive} />
                                                <div
                                                    className={`max-w-[92%] sm:max-w-[88%] px-4 py-3 rounded-2xl rounded-tl-md text-base sm:text-[17px] leading-7 border transition-all duration-300 ${t.isError
                                                        ? 'bg-rose-950/60 border-rose-500/40 text-rose-50'
                                                        : isActive
                                                            ? 'bg-emerald-900/40 border-emerald-400/50 text-white shadow-lg shadow-emerald-500/10'
                                                            : 'bg-slate-800/80 border-slate-600/60 text-slate-50'
                                                        }`}
                                                >
                                                    <RichText text={t.text} />
                                                    {t.isError && t.detail && import.meta.env.DEV && (
                                                        <div className="mt-2 text-xs font-mono text-rose-300/80 break-words">{t.detail}</div>
                                                    )}
                                                </div>
                                            </motion.div>
                                        );
                                    })}

                                    {/* Live: what the user is saying right now */}
                                    {interimText && (
                                        <motion.div
                                            initial={{ opacity: 0 }}
                                            animate={{ opacity: 1 }}
                                            className="flex flex-col items-end space-y-1.5"
                                        >
                                            <div className="max-w-[92%] sm:max-w-[85%] px-4 py-3 rounded-2xl rounded-br-md border border-dashed border-emerald-400/50 bg-emerald-500/10 text-emerald-50 text-base sm:text-[17px] leading-7">
                                                {interimText}
                                                <span className="inline-block w-0.5 h-5 ml-1 align-middle bg-emerald-300 animate-pulse" />
                                            </div>
                                            <button
                                                onClick={handleManualSendInterim}
                                                className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-medium transition-all"
                                            >
                                                <Send className="w-3 h-3" />
                                                <span>Send now</span>
                                            </button>
                                        </motion.div>
                                    )}

                                    {/* Live: agent is thinking */}
                                    {voiceState === 'thinking' && (
                                        <motion.div
                                            initial={{ opacity: 0 }}
                                            animate={{ opacity: 1 }}
                                            className="flex items-start space-x-2.5"
                                        >
                                            <AgentAvatar active />
                                            <div className="px-4 py-3 rounded-2xl rounded-tl-md bg-indigo-500/15 border border-indigo-400/40 text-indigo-100">
                                                <TypingDots />
                                            </div>
                                        </motion.div>
                                    )}
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="shrink-0 mt-4">
                            <button
                                onClick={() => setShowText(true)}
                                className="px-4 py-2 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-gray-400 hover:text-emerald-300 flex items-center space-x-2 transition-all cursor-pointer"
                                title="Click to show text"
                            >
                                <Eye className="w-3.5 h-3.5 text-emerald-400" />
                                <span>Text hidden • Click to show</span>
                            </button>
                        </div>
                    )}
                </div>

                {/* ── Bottom Control Bar ── */}
                <div className="shrink-0 max-w-md w-full mx-auto flex items-center justify-center space-x-5 pt-1">
                    <button
                        onClick={toggleMic}
                        title={isMicMuted ? 'Unmute Microphone' : 'Mute Microphone'}
                        className={`p-4 rounded-full border transition-all transform hover:scale-105 active:scale-95 ${isMicMuted
                            ? 'bg-rose-600 border-rose-500 text-white shadow-lg shadow-rose-600/30'
                            : 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
                            }`}
                    >
                        {isMicMuted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
                    </button>

                    <button
                        onClick={handleSwitchToChat}
                        className="flex items-center space-x-2 px-5 py-3 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold transition-all transform hover:scale-105"
                        title="Transfer conversation to chat window"
                    >
                        <MessageSquare className="w-4 h-4 text-emerald-400" />
                        <span>Switch to Chat</span>
                    </button>

                    <button
                        onClick={onClose}
                        className="p-4 rounded-full bg-rose-500/20 hover:bg-rose-600 border border-rose-500/40 text-rose-300 hover:text-white transition-all transform hover:scale-105 active:scale-95 shadow-lg shadow-rose-900/20"
                        title="End Voice Call"
                    >
                        <PhoneOff className="w-6 h-6" />
                    </button>
                </div>
            </motion.div>
        </AnimatePresence>
    );
};