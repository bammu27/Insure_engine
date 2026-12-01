// frontend/src/components/VoiceOverlay.tsx
import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  PhoneOff,
  MessageSquare,
  X,
  Sparkles,
  ShieldCheck,
  AlertCircle,
  RefreshCw,
  HelpCircle,
  Radio,
  Wifi,
} from 'lucide-react';
import { getStoredToken, getVoiceTicketApi, askVoiceHttpApi } from '../services/api';
import { FormattedMessage } from './FormattedMessage';

interface VoiceOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  onSwitchToChat?: (transcriptPrompt?: string) => void;
}

type VoiceState = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking' | 'muted' | 'error';
type VoiceMode = 'http' | 'websocket';

interface RecommendationCard {
  slug: string;
  name: string;
  cover: string;
  premium: string;
  tag: string;
}

interface Turn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  audioBase64?: string;
  recommendation_card?: RecommendationCard | null;
  timestamp: string;
}

const PREFERRED_VOICES = [
  'Google UK English Female',
  'Google US English Female',
  'Microsoft Jenny Online (Natural) - English (United States)',
  'Microsoft Aria Online (Natural) - English (United States)',
  'Microsoft Zira Desktop - English (United States)',
  'Microsoft Zira - English (United States)',
  'Samantha',
  'Google UK English Male',
  'Google US English',
];

const QUICK_VOICE_PROMPTS = [
  'What policies do I have?',
  'Check my claim status',
  'What does my car policy cover?',
];

const API_BASE_URL: string =
  (import.meta as any).env?.VITE_API_URL ?? 'http://localhost:8000';

function getVoiceWsBaseUrl(): string {
  try {
    const parsed = new URL(API_BASE_URL);
    const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProto}//${parsed.host}`;
  } catch {
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${wsProto}//localhost:8000`;
  }
}

function pickNaturalVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices();
  for (const name of PREFERRED_VOICES) {
    const v = voices.find((item) => item.name.toLowerCase().includes(name.toLowerCase()));
    if (v) return v;
  }
  return voices.find((v) => v.lang.startsWith('en')) ?? voices[0] ?? null;
}

function cleanSpokenText(text: string): string {
  if (!text) return '';
  let s = text;
  s = s.replace(/\*\*Citations:\*\*[\s\S]*$/gi, '');
  s = s.replace(/Citations:[\s\S]*$/gi, '');
  s = s.replace(/Product:\s*[^|\n]+/gi, '');
  s = s.replace(/Section:\s*[^|\n]+/gi, '');
  s = s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  s = s.replace(/\bINR\s*(\d[\d,]*(?:\.\d+)?)/gi, '$1 rupees');
  s = s.replace(/₹\s*(\d[\d,]*(?:\.\d+)?)/g, '$1 rupees');
  s = s.replace(/#CLM-/gi, 'Claim ');
  s = s.replace(/#HAL-POL-/gi, 'Policy ');
  s = s.replace(/#(\d+)/g, 'number $1');
  s = s.replace(/\*{1,3}([^*]+)\*{1,3}/g, '$1');
  s = s.replace(/`([^`]+)`/g, '$1');
  s = s.replace(/^#+\s+/gm, '');
  s = s.replace(/^[•*\-\d.]+\s+/gm, '');
  s = s.replace(/[*#`|_~<>{}()\[\]\\]/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}

function cleanDisplayText(text: string): string {
  if (!text) return '';
  let s = text;
  s = s.replace(/\*\*Citations:\*\*[\s\S]*$/gi, '');
  s = s.replace(/Citations:[\s\S]*$/gi, '');
  s = s.replace(/Product:\s*[^|\n]+\|?/gi, '');
  s = s.replace(/Section:\s*[^|\n]+/gi, '');
  s = s.replace(/\n{3,}/g, '\n\n');
  return s.trim();
}

export const VoiceOverlay: React.FC<VoiceOverlayProps> = ({ isOpen, onClose, onSwitchToChat }) => {
  if (!isOpen) return null;
  return <VoiceOverlayInner isOpen={isOpen} onClose={onClose} onSwitchToChat={onSwitchToChat} />;
};

const VoiceOverlayInner: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onSwitchToChat?: (transcriptPrompt?: string) => void;
}> = ({ isOpen, onClose, onSwitchToChat }) => {
  const [voiceMode, setVoiceMode] = useState<VoiceMode>('http');
  const [state, setState] = useState<VoiceState>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [audioEnergy, setAudioEnergy] = useState<number>(0.0);
  const [conversation, setConversation] = useState<Turn[]>([]);
  const [currentTranscript, setCurrentTranscript] = useState<string>('');
  const [showHelp, setShowHelp] = useState<boolean>(false);
  const [httpConversationId, setHttpConversationId] = useState<number | undefined>(undefined);
  const [isHttpListening, setIsHttpListening] = useState<boolean>(false);

  const socketRef = useRef<WebSocket | null>(null);
  const isIntentionalCloseRef = useRef<boolean>(false);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const speechRecognitionRef = useRef<any>(null);
  const httpSpeechRecRef = useRef<any>(null);

  const wsCommitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wsAccumulatedRef = useRef<string>('');
  const speechWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speechKeepaliveRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const echoCooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isMutedRef = useRef<boolean>(false);
  const isSpeakingRef = useRef<boolean>(false);
  const isProcessingRef = useRef<boolean>(false);
  const voiceModeRef = useRef<VoiceMode>(voiceMode);
  const stateRef = useRef<VoiceState>(state);
  const isOpenRef = useRef<boolean>(isOpen);
  const lastAssistantSpokenRef = useRef<string>('');
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const transcriptRef = useRef<string>('');

  isMutedRef.current = isMuted;
  voiceModeRef.current = voiceMode;
  stateRef.current = state;
  isOpenRef.current = isOpen;

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conversation, currentTranscript, state]);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => {
        window.speechSynthesis.getVoices();
      };
    }
  }, []);

  const clearSpeechTimers = useCallback(() => {
    if (speechWatchdogRef.current) {
      clearTimeout(speechWatchdogRef.current);
      speechWatchdogRef.current = null;
    }
    if (speechKeepaliveRef.current) {
      clearInterval(speechKeepaliveRef.current);
      speechKeepaliveRef.current = null;
    }
  }, []);

  const stopAllSpeech = useCallback(() => {
    clearSpeechTimers();
    if (currentAudioRef.current) {
      currentAudioRef.current.pause();
      currentAudioRef.current.currentTime = 0;
      currentAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    activeUtteranceRef.current = null;
    isSpeakingRef.current = false;
  }, [clearSpeechTimers]);

  const stopLiveRecognition = useCallback(() => {
    if (wsCommitTimerRef.current) {
      clearTimeout(wsCommitTimerRef.current);
      wsCommitTimerRef.current = null;
    }
    wsAccumulatedRef.current = '';
    if (speechRecognitionRef.current) {
      const rec = speechRecognitionRef.current;
      rec._isExplicitStop = true;
      try {
        rec.abort();
      } catch {
        // ignore abort errors
      }
      speechRecognitionRef.current = null;
    }
  }, []);

  const cleanup = useCallback(() => {
    isIntentionalCloseRef.current = true;
    stopAllSpeech();
    stopLiveRecognition();

    if (echoCooldownTimerRef.current) {
      clearTimeout(echoCooldownTimerRef.current);
      echoCooldownTimerRef.current = null;
    }
    if ((window as any).__httpListeningRef) {
      (window as any).__httpListeningRef.active = false;
    }
    if (httpSpeechRecRef.current) {
      httpSpeechRecRef.current._userStopped = true;
      try {
        httpSpeechRecRef.current.abort();
      } catch {
        // ignore
      }
      httpSpeechRecRef.current = null;
    }
    if (socketRef.current) {
      const ws = socketRef.current;
      socketRef.current = null;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close(1000, 'User closed voice');
      }
    }
    isProcessingRef.current = false;
    isSpeakingRef.current = false;
    setIsHttpListening(false);
  }, [stopAllSpeech, stopLiveRecognition]);

  const fallbackSpeechSynthesis = useCallback(
    (text: string, onDone?: () => void) => {
      const clean = cleanSpokenText(text);
      const finishTurn = (delayMs: number) => {
        clearSpeechTimers();
        if (echoCooldownTimerRef.current) clearTimeout(echoCooldownTimerRef.current);
        echoCooldownTimerRef.current = setTimeout(() => {
          isSpeakingRef.current = false;
          if (voiceModeRef.current === 'http') {
            setState('idle');
          }
          onDone?.();
        }, delayMs);
      };

      if (!clean) {
        finishTurn(150);
        return;
      }

      if (typeof window !== 'undefined' && window.speechSynthesis) {
        try {
          window.speechSynthesis.cancel();
          window.speechSynthesis.resume();

          const utt = new SpeechSynthesisUtterance(clean);
          activeUtteranceRef.current = utt;
          utt.rate = 0.98;
          utt.pitch = 1.0;
          utt.volume = 1.0;

          const voice = pickNaturalVoice();
          if (voice) utt.voice = voice;

          let settled = false;
          const settle = (delayMs: number) => {
            if (settled) return;
            settled = true;
            activeUtteranceRef.current = null;
            finishTurn(delayMs);
          };

          utt.onend = () => settle(650);
          utt.onerror = () => settle(300);

          // Chromium workaround: keep synthesis alive & guard against dropped onend
          speechKeepaliveRef.current = setInterval(() => {
            if (window.speechSynthesis.speaking) {
              window.speechSynthesis.resume();
            }
          }, 4000);

          const wordCount = clean.split(/\s+/).length;
          const maxWaitMs = Math.min(Math.max(5000, wordCount * 550 + 3000), 60000);
          speechWatchdogRef.current = setTimeout(() => {
            if (!settled) {
              try {
                window.speechSynthesis.cancel();
              } catch {
                // ignore
              }
              settle(400);
            }
          }, maxWaitMs);

          window.speechSynthesis.speak(utt);
          return;
        } catch (e) {
          console.warn('[Voice] SpeechSynthesis invocation failed:', e);
        }
      }
      finishTurn(300);
    },
    [clearSpeechTimers]
  );

  const playAssistantSpeech = useCallback(
    (text: string, base64Audio?: string, onDone?: () => void) => {
      stopAllSpeech();
      stopLiveRecognition();
      isSpeakingRef.current = true;
      setState('speaking');

      if (text) {
        lastAssistantSpokenRef.current = cleanSpokenText(text).toLowerCase();
      }

      if (typeof window !== 'undefined' && window.speechSynthesis && text) {
        fallbackSpeechSynthesis(text, onDone);
        return;
      }

      if (base64Audio) {
        try {
          const audio = new Audio(`data:audio/wav;base64,${base64Audio}`);
          currentAudioRef.current = audio;

          audio.onended = () => {
            currentAudioRef.current = null;
            if (echoCooldownTimerRef.current) clearTimeout(echoCooldownTimerRef.current);
            echoCooldownTimerRef.current = setTimeout(() => {
              isSpeakingRef.current = false;
              if (voiceModeRef.current === 'http') setState('idle');
              onDone?.();
            }, 650);
          };

          audio.onerror = () => {
            currentAudioRef.current = null;
            fallbackSpeechSynthesis(text, onDone);
          };

          audio.play().catch(() => {
            fallbackSpeechSynthesis(text, onDone);
          });
          return;
        } catch (e) {
          console.warn('[Voice] Audio creation error:', e);
        }
      }

      fallbackSpeechSynthesis(text, onDone);
    },
    [stopAllSpeech, stopLiveRecognition, fallbackSpeechSynthesis]
  );

  const addTurn = useCallback(
    (
      role: 'user' | 'assistant',
      text: string,
      audioBase64?: string,
      recommendationCard?: RecommendationCard | null
    ) => {
      setConversation((prev) => [
        ...prev,
        {
          id: String(Date.now() + Math.random()),
          role,
          text,
          audioBase64,
          recommendation_card: recommendationCard,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    },
    []
  );

  // ══════════════════════════════════════════════════════════════════════════
  //  TAP TO TALK (HTTP) MODE
  // ══════════════════════════════════════════════════════════════════════════
  const handleHttpQuery = useCallback(
    async (queryText: string) => {
      const q = queryText.trim();
      if (!q || isProcessingRef.current) return;

      stopAllSpeech();
      setIsHttpListening(false);
      setCurrentTranscript('');
      transcriptRef.current = '';
      isProcessingRef.current = true;
      addTurn('user', q);
      setState('thinking');
      setErrorMessage(null);

      try {
        const result = await askVoiceHttpApi(q, httpConversationId);
        if (result.conversation_id) setHttpConversationId(result.conversation_id);

        const displayText = cleanDisplayText(result.reply);
        addTurn('assistant', displayText, result.audio_base64, result.recommendation_card);

        const speechContent = result.spoken_reply || result.reply;
        playAssistantSpeech(speechContent, result.audio_base64, () => {
          isProcessingRef.current = false;
          setState('idle');
        });
      } catch (err) {
        console.error('[Voice HTTP] Error:', err);
        isProcessingRef.current = false;
        setErrorMessage('Could not reach AssureAI voice backend. Please ensure the backend server is running.');
        setState('error');
      }
    },
    [httpConversationId, stopAllSpeech, addTurn, playAssistantSpeech]
  );

  const toggleHttpListening = useCallback(() => {
    if (isHttpListening) {
      const pendingText = transcriptRef.current.trim();
      if ((window as any).__httpListeningRef) {
        (window as any).__httpListeningRef.active = false;
      }
      if (httpSpeechRecRef.current) {
        httpSpeechRecRef.current._userStopped = true;
        try {
          httpSpeechRecRef.current.abort();
        } catch {
          // ignore
        }
        httpSpeechRecRef.current = null;
      }
      setIsHttpListening(false);
      setCurrentTranscript('');
      transcriptRef.current = '';
      if (pendingText) {
        handleHttpQuery(pendingText);
      } else {
        setState('idle');
      }
      return;
    }

    if (stateRef.current === 'speaking') {
      stopAllSpeech();
      setState('idle');
      return;
    }

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setErrorMessage('Browser speech recognition is not supported here. Please use Chrome or Edge.');
      return;
    }

    if (httpSpeechRecRef.current) {
      try {
        httpSpeechRecRef.current.abort();
      } catch {
        // ignore
      }
    }

    transcriptRef.current = '';
    setCurrentTranscript('');
    setIsHttpListening(true);
    setState('listening');
    setErrorMessage(null);

    const isListeningRef = { active: true };
    (window as any).__httpListeningRef = isListeningRef;

    const startRec = () => {
      const rec = new SpeechRec();
      rec.lang = 'en-US';
      rec.interimResults = true;
      rec.continuous = true;
      rec.maxAlternatives = 1;
      rec._userStopped = false;
      httpSpeechRecRef.current = rec;

      rec.onresult = (event: any) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          const piece = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            transcriptRef.current = (transcriptRef.current + ' ' + piece).trim();
          } else {
            interim += piece;
          }
        }
        setCurrentTranscript((transcriptRef.current + ' ' + interim).trim());
      };

      rec.onerror = (ev: any) => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          isListeningRef.active = false;
          setIsHttpListening(false);
          setState('error');
          setErrorMessage('Microphone access was blocked. Please allow microphone permission in your browser.');
        }
      };

      rec.onend = () => {
        if (rec._userStopped) return;
        if (isListeningRef.active && httpSpeechRecRef.current === rec) {
          try {
            startRec();
          } catch {
            // ignore
          }
        }
      };

      try {
        rec.start();
      } catch {
        setIsHttpListening(false);
        setState('idle');
      }
    };

    startRec();
  }, [isHttpListening, stopAllSpeech, handleHttpQuery]);

  // ══════════════════════════════════════════════════════════════════════════
  //  LIVE CONVERSATION (WEBSOCKET) MODE
  // ══════════════════════════════════════════════════════════════════════════
  const startLiveRecognition = useCallback(() => {
    stopLiveRecognition();

    if (
      !isOpenRef.current ||
      voiceModeRef.current !== 'websocket' ||
      isMutedRef.current ||
      isSpeakingRef.current ||
      isProcessingRef.current ||
      socketRef.current?.readyState !== WebSocket.OPEN
    ) {
      return;
    }

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setErrorMessage('Browser speech recognition is not supported here. Please use Chrome or Edge.');
      setState('error');
      return;
    }

    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';
    rec._isExplicitStop = false;
    speechRecognitionRef.current = rec;

    const commitCurrentUtterance = (fallbackText = '') => {
      if (wsCommitTimerRef.current) {
        clearTimeout(wsCommitTimerRef.current);
        wsCommitTimerRef.current = null;
      }

      if (isSpeakingRef.current || isProcessingRef.current || isMutedRef.current) {
        wsAccumulatedRef.current = '';
        return;
      }

      const finalSentence = (wsAccumulatedRef.current || fallbackText).trim();
      wsAccumulatedRef.current = '';

      // Echo guard against recent assistant output
      const recentAssistant = (lastAssistantSpokenRef.current || '')
        .toLowerCase()
        .replace(/[^a-z0-9 ]/g, '')
        .trim();
      const candidate = finalSentence.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();

      if (recentAssistant && candidate.length > 5) {
        if (recentAssistant.includes(candidate) || (candidate.length > 20 && candidate.includes(recentAssistant))) {
          setCurrentTranscript('');
          setAudioEnergy(0.0);
          return;
        }
      }

      if (finalSentence.length >= 2 && socketRef.current?.readyState === WebSocket.OPEN) {
        setCurrentTranscript('');
        setAudioEnergy(0.0);
        isProcessingRef.current = true;
        setState('thinking');
        stopLiveRecognition();
        socketRef.current.send(JSON.stringify({ type: 'commit_text', text: finalSentence }));
      }
    };

    rec.onresult = (event: any) => {
      if (isSpeakingRef.current || isProcessingRef.current || isMutedRef.current) {
        wsAccumulatedRef.current = '';
        return;
      }

      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const piece = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          wsAccumulatedRef.current = (wsAccumulatedRef.current + ' ' + piece).trim();
        } else {
          interim += piece;
        }
      }

      const liveText = (wsAccumulatedRef.current + ' ' + interim).trim();
      if (liveText) {
        setCurrentTranscript(liveText);
        setAudioEnergy(0.65);

        if (wsCommitTimerRef.current) clearTimeout(wsCommitTimerRef.current);
        const words = liveText.split(/\s+/);
        const lastWord = (words[words.length - 1] || '').toLowerCase();
        const incompleteTrailing = [
          'for', 'to', 'and', 'my', 'the', 'what', 'is', 'does', 'can', 'or', 'in', 'of', 'about', 'a', 'an',
        ].includes(lastWord);
        const debounceMs = words.length <= 3 || incompleteTrailing ? 2000 : 1500;

        wsCommitTimerRef.current = setTimeout(() => {
          commitCurrentUtterance(liveText);
        }, debounceMs);
      }
    };

    rec.onerror = (ev: any) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        rec._isExplicitStop = true;
        setErrorMessage('Microphone access was blocked. Please allow microphone permission in your browser.');
        setState('error');
      } else if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
        console.warn('[Live Voice] Rec error:', ev.error);
      }
    };

    rec.onend = () => {
      setAudioEnergy(0.0);
      if (rec._isExplicitStop) return;
      // Flush any finalized text if speech recognition ended naturally before debounce elapsed
      if (wsAccumulatedRef.current.trim().length >= 2) {
        commitCurrentUtterance();
        return;
      }
      if (
        isOpenRef.current &&
        voiceModeRef.current === 'websocket' &&
        !isMutedRef.current &&
        !isSpeakingRef.current &&
        !isProcessingRef.current &&
        socketRef.current?.readyState === WebSocket.OPEN
      ) {
        startLiveRecognition();
      }
    };

    try {
      rec.start();
    } catch (e) {
      console.warn('[Live Voice] Recognition start error:', e);
    }
  }, [stopLiveRecognition]);

  const connectWebSocket = useCallback(async () => {
    isIntentionalCloseRef.current = false;
    setErrorMessage(null);
    setState('connecting');
    isProcessingRef.current = false;
    isSpeakingRef.current = false;

    try {
      const ticket = await getVoiceTicketApi();
      const token = getStoredToken() || 'demo_mode';
      const authParam = ticket
        ? `ticket=${encodeURIComponent(ticket)}`
        : `token=${encodeURIComponent(token)}`;

      const wsUrl = `${getVoiceWsBaseUrl()}/voice/ws?${authParam}`;
      const socket = new WebSocket(wsUrl);
      socket.binaryType = 'arraybuffer';
      socketRef.current = socket;

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          switch (msg.type) {
            case 'ready':
              isProcessingRef.current = false;
              isSpeakingRef.current = false;
              setState(isMutedRef.current ? 'muted' : 'listening');
              if (!isMutedRef.current) startLiveRecognition();
              break;

            case 'vad':
              if (typeof msg.energy === 'number' && !isSpeakingRef.current) {
                setAudioEnergy((prev) => Math.max(prev, msg.energy));
              }
              break;

            case 'state':
              if (msg.state === 'thinking') {
                isProcessingRef.current = true;
                setState('thinking');
              } else if (msg.state === 'speaking') {
                isSpeakingRef.current = true;
                setState('speaking');
              } else if (msg.state === 'listening') {
                isProcessingRef.current = false;
                isSpeakingRef.current = false;
                if (isMutedRef.current) {
                  setState('muted');
                } else {
                  setState('listening');
                  startLiveRecognition();
                }
              }
              break;

            case 'transcript':
              if (msg.text) {
                setConversation((prev) => {
                  const last = prev[prev.length - 1];
                  if (last && last.role === 'user' && last.text.trim().toLowerCase() === msg.text.trim().toLowerCase()) {
                    return prev;
                  }
                  return [
                    ...prev,
                    {
                      id: String(Date.now() + Math.random()),
                      role: 'user',
                      text: msg.text,
                      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    },
                  ];
                });
                setCurrentTranscript('');
              }
              break;

            case 'response':
              if (msg.text) {
                const displayText = cleanDisplayText(msg.text);
                addTurn('assistant', displayText, msg.audio_base64, msg.recommendation_card);
                const spoken = msg.spoken_text || msg.text;

                playAssistantSpeech(spoken, msg.audio_base64, () => {
                  isProcessingRef.current = false;
                  isSpeakingRef.current = false;
                  if (socketRef.current?.readyState === WebSocket.OPEN) {
                    socketRef.current.send(JSON.stringify({ type: 'playback_done' }));
                  }
                  if (!isMutedRef.current && isOpenRef.current && voiceModeRef.current === 'websocket') {
                    setState('listening');
                    startLiveRecognition();
                  } else {
                    setState(isMutedRef.current ? 'muted' : 'idle');
                  }
                });
              }
              break;

            case 'audio':
              if (msg.audio_base64) {
                setConversation((prev) => {
                  const copy = [...prev];
                  const lastIdx = copy.length - 1;
                  if (lastIdx >= 0 && copy[lastIdx].role === 'assistant') {
                    copy[lastIdx] = { ...copy[lastIdx], audioBase64: msg.audio_base64 };
                  }
                  return copy;
                });
              }
              break;

            case 'error':
              setErrorMessage(msg.message || 'Voice error occurred');
              isProcessingRef.current = false;
              isSpeakingRef.current = false;
              setState(isMutedRef.current ? 'muted' : 'listening');
              if (!isMutedRef.current) startLiveRecognition();
              break;

            default:
              break;
          }
        } catch (e) {
          console.warn('[Voice WS] Non-JSON frame:', e);
        }
      };

      socket.onerror = () => {
        setErrorMessage('Cannot connect to Live Voice WebSocket. Please verify the backend is running on port 8000.');
        setState('error');
      };

      socket.onclose = () => {
        stopLiveRecognition();
        if (!isIntentionalCloseRef.current && voiceModeRef.current === 'websocket' && isOpenRef.current) {
          setErrorMessage('Live voice connection closed. Click Retry to reconnect.');
          setState('error');
        }
      };
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to initialize Live Voice session');
      setState('error');
    }
  }, [addTurn, playAssistantSpeech, startLiveRecognition, stopLiveRecognition]);

  const handleModeSwitch = useCallback(
    (newMode: VoiceMode) => {
      if (newMode === voiceMode) return;
      cleanup();
      setVoiceMode(newMode);
      setState('idle');
      setErrorMessage(null);
      setCurrentTranscript('');
      setAudioEnergy(0);
    },
    [cleanup, voiceMode]
  );

  useEffect(() => {
    if (voiceMode === 'websocket') {
      connectWebSocket();
    }
    return () => {
      if (voiceMode === 'websocket') cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voiceMode]);

  useEffect(() => {
    return () => {
      cleanup();
    };
  }, [cleanup]);

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    isMutedRef.current = nextMuted;
    if (nextMuted) {
      stopLiveRecognition();
      setState('muted');
    } else if (!isSpeakingRef.current && !isProcessingRef.current) {
      setState('listening');
      startLiveRecognition();
    }
  };

  const handleInterrupt = () => {
    stopAllSpeech();
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({ type: 'interrupt' }));
    }
    isProcessingRef.current = false;
    isSpeakingRef.current = false;
    if (voiceMode === 'websocket') {
      setState(isMutedRef.current ? 'muted' : 'listening');
      if (!isMutedRef.current) startLiveRecognition();
    } else {
      setState('idle');
    }
  };

  const handleQuickPrompt = (promptText: string) => {
    if (isProcessingRef.current || isSpeakingRef.current) return;
    if (voiceMode === 'websocket' && socketRef.current?.readyState === WebSocket.OPEN) {
      stopLiveRecognition();
      isProcessingRef.current = true;
      setState('thinking');
      socketRef.current.send(JSON.stringify({ type: 'commit_text', text: promptText }));
    } else {
      handleHttpQuery(promptText);
    }
  };

  const handleSwitchToChat = () => {
    const lastUserTurn = [...conversation].reverse().find((t) => t.role === 'user');
    const prompt = lastUserTurn?.text || currentTranscript || undefined;
    cleanup();
    onClose();
    if (onSwitchToChat) onSwitchToChat(prompt);
  };

  const handleEndCall = () => {
    cleanup();
    onClose();
  };

  const handleOrbClick = () => {
    if (state === 'speaking') {
      handleInterrupt();
      return;
    }
    if (state === 'thinking' || state === 'connecting') return;

    if (voiceMode === 'http') {
      toggleHttpListening();
    } else {
      handleToggleMute();
    }
  };

  const isOrbListening = state === 'listening' || isHttpListening;
  const isOrbThinking = state === 'thinking';
  const isOrbSpeaking = state === 'speaking';

  // Cohesive AssureAI Pine Teal + Emerald palette
  const ringTone = isOrbListening
    ? 'bg-brand-400/25 dark:bg-brand-500/20'
    : isOrbSpeaking
      ? 'bg-emerald-400/25 dark:bg-emerald-500/20'
      : isOrbThinking
        ? 'bg-teal-400/25 dark:bg-teal-500/20'
        : 'bg-slate-200/50 dark:bg-white/[0.04]';

  const orbTone = isOrbListening
    ? 'bg-gradient-to-br from-brand-500 via-teal-600 to-emerald-600 shadow-glow-brand ring-8 ring-brand-100/80 dark:ring-brand-900/40 scale-105'
    : isOrbSpeaking
      ? 'bg-gradient-to-br from-emerald-500 via-teal-600 to-brand-700 shadow-glow-brand ring-8 ring-emerald-100/80 dark:ring-emerald-900/40 scale-105'
      : isOrbThinking
        ? 'bg-gradient-to-br from-brand-600 to-slate-800 shadow-glow-brand ring-8 ring-brand-100/60 dark:ring-brand-900/30 cursor-wait'
        : isMuted
          ? 'bg-slate-200 dark:bg-slate-800 ring-8 ring-slate-100 dark:ring-white/[0.04] text-slate-500 dark:text-slate-400'
          : 'bg-gradient-to-br from-brand-500 to-teal-700 shadow-lg shadow-brand-500/25 ring-8 ring-brand-50 dark:ring-brand-950/50 hover:scale-105';

  const dotTone = isOrbListening
    ? 'bg-brand-500 animate-ping'
    : isOrbSpeaking
      ? 'bg-emerald-500 animate-pulse'
      : isOrbThinking
        ? 'bg-teal-500 animate-pulse'
        : state === 'error'
          ? 'bg-rose-500'
          : 'bg-slate-300 dark:bg-slate-600';

  const iconBtn =
    'p-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors focus:outline-none';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-md p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-label="AssureAI voice assistant"
    >
      <div className="relative w-full max-w-2xl bg-[#FBFBFD] dark:bg-[#0A0D14] border border-slate-200/80 dark:border-white/[0.08] rounded-3xl shadow-float dark:shadow-dark-float overflow-hidden flex flex-col max-h-[92vh]">

        {/* ── Top Header (matches Header.tsx) ──────────────────────────────── */}
        <div className="flex items-center justify-between px-6 py-3.5 border-b border-slate-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-[#0A0D14]/90 backdrop-blur-xl">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-brand-600 to-teal-500 flex items-center justify-center text-white shadow-md shadow-brand-500/20 ring-1 ring-white/20">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white tracking-tight">
                  AssureAI Voice Concierge
                </h3>
                <span className="inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-full border bg-emerald-50/80 dark:bg-emerald-950/40 text-brand-700 dark:text-emerald-300 border-emerald-200/60 dark:border-emerald-800/50">
                  {voiceMode === 'http' ? (
                    <>
                      <Wifi className="w-2.5 h-2.5 mr-1" />
                      Tap to talk
                    </>
                  ) : (
                    <>
                      <Radio className="w-2.5 h-2.5 mr-1 animate-pulse" />
                      Live
                    </>
                  )}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Real-time AI voice access to your policies, claims &amp; coverage
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-1">
            <button
              onClick={() => setShowHelp(!showHelp)}
              title="How voice mode works"
              aria-label="Help"
              aria-expanded={showHelp}
              className={iconBtn}
            >
              <HelpCircle className="w-4 h-4" />
            </button>
            <button
              onClick={handleEndCall}
              title="Close Voice Assistant"
              aria-label="Close voice assistant"
              className={iconBtn}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* ── Segmented Mode Toggle (matches Header.tsx tabs) ───────────────── */}
        <div className="px-6 pt-3.5 pb-1">
          <div
            className="flex items-center p-1 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-slate-200/60 dark:border-white/[0.06]"
            role="tablist"
            aria-label="Voice mode"
          >
            <button
              role="tab"
              aria-selected={voiceMode === 'http'}
              onClick={() => handleModeSwitch('http')}
              className={`flex-1 flex items-center justify-center space-x-1.5 py-1.5 px-3 rounded-lg text-xs font-semibold transition-all focus:outline-none ${
                voiceMode === 'http'
                  ? 'bg-white dark:bg-[#121622] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Wifi className={`w-3.5 h-3.5 ${voiceMode === 'http' ? 'text-brand-500' : ''}`} />
              <span>Tap to talk</span>
            </button>
            <button
              role="tab"
              aria-selected={voiceMode === 'websocket'}
              onClick={() => handleModeSwitch('websocket')}
              className={`flex-1 flex items-center justify-center space-x-1.5 py-1.5 px-3 rounded-lg text-xs font-semibold transition-all focus:outline-none ${
                voiceMode === 'websocket'
                  ? 'bg-white dark:bg-[#121622] text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Radio className={`w-3.5 h-3.5 ${voiceMode === 'websocket' ? 'text-brand-500' : ''}`} />
              <span>Live conversation</span>
            </button>
          </div>
        </div>

        {/* ── Help Panel ────────────────────────────────────────────────────── */}
        {showHelp && (
          <div className="px-6 pt-2">
            <div className="p-3.5 bg-white dark:bg-[#121622] rounded-2xl border border-slate-200/80 dark:border-white/[0.08] text-xs text-slate-600 dark:text-slate-300 space-y-1.5 animate-in fade-in duration-150">
              <div className="font-semibold text-slate-900 dark:text-white flex items-center space-x-1.5">
                <Sparkles className="w-3.5 h-3.5 text-brand-500" />
                <span>How to use Voice Mode</span>
              </div>
              <ul className="list-disc list-inside space-y-1 text-[11px]">
                <li>
                  <strong>Tap to talk:</strong> Tap the orb, ask your full question, and tap again to send.
                </li>
                <li>
                  <strong>Live conversation:</strong> Speak naturally—AssureAI detects when you finish and responds automatically.
                </li>
                <li>Tap the orb while AssureAI is speaking to interrupt anytime.</li>
              </ul>
            </div>
          </div>
        )}

        {/* ── Error Banner ──────────────────────────────────────────────────── */}
        {errorMessage && (
          <div
            role="alert"
            className="mx-6 mt-2 p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/50 text-rose-800 dark:text-rose-200 text-xs flex items-center justify-between"
          >
            <div className="flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 text-rose-500 flex-shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button
              onClick={() => {
                setErrorMessage(null);
                if (voiceMode === 'websocket') connectWebSocket();
                else setState('idle');
              }}
              className="ml-3 px-2.5 py-1 rounded-lg bg-white dark:bg-[#121622] border border-rose-200 dark:border-rose-800 hover:bg-rose-100 dark:hover:bg-rose-950 text-rose-700 dark:text-rose-300 font-medium text-xs flex items-center transition-colors"
            >
              <RefreshCw className="w-3 h-3 mr-1" />
              Retry
            </button>
          </div>
        )}

        {/* ── Central Interactive Voice Area ────────────────────────────────── */}
        <div className="flex-1 overflow-y-auto px-6 py-4 flex flex-col items-center space-y-4 min-h-[280px]">

          {/* Orb Stage */}
          <div className="relative flex flex-col items-center justify-center py-2 w-full">
            <div
              className={`absolute top-2 rounded-full transition-all duration-300 pointer-events-none ${ringTone} ${
                isOrbListening || isOrbSpeaking ? 'animate-pulse' : ''
              }`}
              style={{
                width: `${144 + audioEnergy * 52}px`,
                height: `${144 + audioEnergy * 52}px`,
                marginTop: `${-(audioEnergy * 26)}px`,
              }}
            />

            <div
              className={`absolute top-2 rounded-full border transition-all duration-300 pointer-events-none ${
                isOrbListening
                  ? 'border-brand-400/70 scale-105'
                  : isOrbSpeaking
                    ? 'border-emerald-400/70 scale-105'
                    : isOrbThinking
                      ? 'border-brand-500/70 border-dashed animate-spin'
                      : 'border-slate-200/80 dark:border-white/[0.08]'
              }`}
              style={{
                width: `${118 + audioEnergy * 28}px`,
                height: `${118 + audioEnergy * 28}px`,
                marginTop: `${13 - audioEnergy * 14}px`,
              }}
            />

            {/* Main Orb Button */}
            <button
              onClick={handleOrbClick}
              disabled={isOrbThinking || state === 'connecting'}
              aria-label={
                isOrbSpeaking
                  ? 'Stop speaking'
                  : isOrbListening
                    ? 'Finish speaking'
                    : 'Start speaking'
              }
              className={`relative z-10 mt-3 w-24 h-24 rounded-full flex items-center justify-center text-white shadow-lg transition-all duration-300 cursor-pointer focus:outline-none ${orbTone}`}
            >
              {isOrbThinking ? (
                <Sparkles className="w-8 h-8 animate-spin text-white" />
              ) : isOrbSpeaking ? (
                <Volume2 className="w-8 h-8 animate-pulse text-white" />
              ) : isOrbListening ? (
                <Mic className="w-8 h-8 text-white animate-pulse" />
              ) : isMuted ? (
                <MicOff className="w-8 h-8 text-slate-500 dark:text-slate-400" />
              ) : (
                <Mic className="w-8 h-8 text-white" />
              )}
            </button>

            {/* Status Text */}
            <div className="mt-4 text-center w-full" aria-live="polite">
              {state === 'idle' && !isHttpListening && (
                <div className="space-y-0.5">
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    Tap to start speaking
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Ask about your policies, claims, quotes, or coverage
                  </p>
                </div>
              )}

              {isOrbListening && (
                <div className="flex flex-col items-center space-y-1.5">
                  <div className="flex items-center space-x-2">
                    <span className="w-2 h-2 rounded-full bg-brand-500 animate-ping" />
                    <span className="text-sm font-semibold text-brand-700 dark:text-teal-300">
                      Listening...
                    </span>
                  </div>
                  <div className="flex items-center justify-center space-x-1 h-4">
                    {[0.4, 0.9, 0.6, 1.0, 0.7, 0.5, 0.8, 0.3].map((height, i) => (
                      <span
                        key={i}
                        className="w-1 rounded-full transition-all duration-150 animate-pulse bg-brand-500 dark:bg-teal-400"
                        style={{
                          height: `${Math.max(4, height * (10 + audioEnergy * 14))}px`,
                          animationDelay: `${i * 100}ms`,
                        }}
                      />
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {voiceMode === 'http'
                      ? 'Tap the orb when finished to send'
                      : 'Pause naturally when finished—AssureAI will answer'}
                  </p>
                </div>
              )}

              {isOrbThinking && (
                <div className="flex flex-col items-center space-y-1.5 animate-in fade-in duration-150">
                  <div className="inline-flex items-center space-x-2 px-3.5 py-1.5 rounded-full bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200/70 dark:border-emerald-800/50 text-brand-700 dark:text-teal-300">
                    <span className="w-2 h-2 rounded-full bg-brand-500 animate-pulse" />
                    <span className="text-xs font-semibold">Preparing the answer...</span>
                  </div>
                </div>
              )}

              {isOrbSpeaking && (
                <div className="flex flex-col items-center space-y-1.5">
                  <div className="flex items-center space-x-2">
                    <Volume2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 animate-pulse" />
                    <span className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                      Speaking answer...
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Tap the orb to interrupt
                  </p>
                </div>
              )}

              {state === 'connecting' && (
                <div className="flex items-center justify-center space-x-2">
                  <RefreshCw className="w-3.5 h-3.5 text-brand-500 animate-spin" />
                  <span className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                    Connecting live voice session...
                  </span>
                </div>
              )}

              {state === 'muted' && (
                <p className="text-xs text-amber-600 dark:text-amber-400 font-medium">
                  Microphone is muted — tap the orb or unmute to speak
                </p>
              )}
            </div>

            {/* Live Interim Transcript Pill */}
            {currentTranscript && isOrbListening && (
              <div className="w-full max-w-md mt-3 px-4 py-2.5 rounded-2xl bg-white dark:bg-[#121622] border border-brand-200/80 dark:border-brand-800/50 shadow-subtle animate-in fade-in duration-150">
                <div className="flex items-center space-x-1.5 mb-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-brand-500 animate-ping" />
                  <span className="text-[10px] font-bold uppercase tracking-wider text-brand-600 dark:text-teal-400">
                    Hearing
                  </span>
                </div>
                <p className="text-xs font-medium text-slate-800 dark:text-slate-100 leading-snug">
                  &ldquo;{currentTranscript}&rdquo;
                </p>
              </div>
            )}
          </div>

          {/* Conversation Transcript Area (matches ChatView open-canvas style) */}
          <div className="w-full bg-white dark:bg-[#121622] rounded-2xl border border-slate-200/80 dark:border-white/[0.08] p-4 max-h-56 overflow-y-auto space-y-3 shadow-subtle">
            {conversation.length === 0 && !currentTranscript && !isOrbThinking ? (
              <div className="text-center py-3 space-y-2.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Your live voice transcript will appear here. Try asking:
                </p>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {QUICK_VOICE_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => handleQuickPrompt(q)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200/80 dark:bg-white/[0.05] dark:hover:bg-white/[0.1] text-[11px] font-medium text-slate-700 dark:text-slate-300 border border-slate-200/60 dark:border-white/[0.06] transition-colors"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              conversation.map((turn) => (
                <div
                  key={turn.id}
                  className={`flex flex-col ${turn.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div className="text-[10px] text-slate-400 dark:text-slate-500 mb-1 px-1 flex items-center space-x-1.5">
                    <span className="font-medium">
                      {turn.role === 'user' ? 'You' : 'AssureAI'} • {turn.timestamp}
                    </span>
                    {turn.role === 'assistant' && (
                      <button
                        onClick={() => playAssistantSpeech(turn.text, turn.audioBase64)}
                        title="Listen again"
                        aria-label="Listen again"
                        className="text-slate-400 hover:text-brand-600 dark:hover:text-teal-400 p-0.5 rounded transition-colors focus:outline-none"
                      >
                        <Volume2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  {turn.role === 'user' ? (
                    <div className="px-3.5 py-2 rounded-2xl rounded-tr-md bg-[#F3F4F6] dark:bg-white/[0.08] text-slate-900 dark:text-slate-100 text-[13px] max-w-[85%] leading-relaxed">
                      {turn.text}
                    </div>
                  ) : (
                    <div className="w-full space-y-2 text-[13px] text-slate-800 dark:text-slate-100 leading-relaxed font-sans">
                      <FormattedMessage content={turn.text} role="assistant" />
                      {turn.recommendation_card && (
                        <div className="p-3 rounded-xl bg-teal-50/50 dark:bg-teal-950/25 border border-teal-200/70 dark:border-teal-800/40 flex items-center justify-between gap-2">
                          <div>
                            <div className="text-xs font-bold text-slate-900 dark:text-white">
                              {turn.recommendation_card.name}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300">
                              Cover: {turn.recommendation_card.cover} • {turn.recommendation_card.premium}
                            </div>
                          </div>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/50">
                            {turn.recommendation_card.tag}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}

            {isOrbThinking && (
              <div className="flex items-center space-x-2 py-1 text-xs text-slate-500 dark:text-slate-400">
                <span className="w-2 h-2 rounded-full bg-brand-500 animate-pulse" />
                <span>AssureAI is reviewing policy documents &amp; clauses...</span>
              </div>
            )}

            <div ref={transcriptEndRef} />
          </div>
        </div>

        {/* ── Bottom Footer Controls ────────────────────────────────────────── */}
        <div className="px-6 py-3 border-t border-slate-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-[#0A0D14]/90 backdrop-blur-xl flex items-center justify-between">
          <button
            onClick={handleSwitchToChat}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-white dark:bg-[#121622] hover:bg-slate-50 dark:hover:bg-[#181F30] text-slate-700 dark:text-slate-200 text-xs font-medium border border-slate-200/80 dark:border-white/[0.08] transition-colors focus:outline-none"
            title="Switch to text chat"
          >
            <MessageSquare className="w-3.5 h-3.5 text-brand-500" />
            <span className="hidden sm:inline">Switch to text chat</span>
          </button>

          <div className="flex items-center space-x-2">
            {voiceMode === 'websocket' && (
              <button
                onClick={handleToggleMute}
                aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                aria-pressed={isMuted}
                className={`p-2 rounded-xl transition-all border focus:outline-none ${
                  isMuted
                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/50'
                    : 'bg-white dark:bg-[#121622] hover:bg-slate-50 dark:hover:bg-[#181F30] text-slate-600 dark:text-slate-300 border-slate-200/80 dark:border-white/[0.08]'
                }`}
                title={isMuted ? 'Unmute Microphone' : 'Mute Microphone'}
              >
                {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            )}

            {state === 'speaking' && (
              <button
                onClick={handleInterrupt}
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-xs font-medium shadow-sm transition-colors focus:outline-none"
              >
                <VolumeX className="w-3.5 h-3.5" />
                <span>Stop</span>
              </button>
            )}

            <button
              onClick={handleEndCall}
              className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-semibold shadow-sm transition-all focus:outline-none"
              title="Close Voice Assistant"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              <span>End</span>
            </button>
          </div>

          <div className="flex items-center space-x-1.5 text-xs text-slate-500 dark:text-slate-400 min-w-[75px] justify-end">
            <span className={`w-2 h-2 rounded-full ${dotTone}`} />
            <span className="text-[11px] font-medium hidden sm:inline">
              {isOrbThinking
                ? 'Processing'
                : isOrbListening
                  ? 'Listening'
                  : isOrbSpeaking
                    ? 'Speaking'
                    : state === 'muted'
                      ? 'Muted'
                      : 'Ready'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default VoiceOverlay;
