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

interface VoiceOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  onSwitchToChat?: (transcriptPrompt?: string) => void;
}

type VoiceState = 'idle' | 'connecting' | 'listening' | 'thinking' | 'speaking' | 'muted' | 'error';
type VoiceMode = 'http' | 'websocket';

interface Turn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  audioBase64?: string;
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
  // 1. Strip markdown citations block
  s = s.replace(/\*\*Citations:\*\*[\s\S]*$/gi, '');
  s = s.replace(/Citations:[\s\S]*$/gi, '');
  // 2. Strip internal database metadata lines
  s = s.replace(/Product:\s*[^|\n]+/gi, '');
  s = s.replace(/Section:\s*[^|\n]+/gi, '');
  s = s.replace(/According to the [^:\n]+:/gi, '');
  // 3. Strip markdown links [label](url) -> label
  s = s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  // 4. Currency conversions to spoken words
  s = s.replace(/\bINR\s*(\d[\d,]*(?:\.\d+)?)/gi, '$1 rupees');
  s = s.replace(/₹\s*(\d[\d,]*(?:\.\d+)?)/g, '$1 rupees');
  // 5. Clean identifier prefixes
  s = s.replace(/#CLM-/gi, 'Claim ');
  s = s.replace(/#HAL-POL-/gi, 'Policy ');
  s = s.replace(/#(\d+)/g, 'number $1');
  // 6. Strip all formatting tokens (bold, italic, code, headers, bullets)
  s = s.replace(/\*{1,3}([^*]+)\*{1,3}/g, '$1');
  s = s.replace(/`([^`]+)`/g, '$1');
  s = s.replace(/^#+\s+/gm, '');
  s = s.replace(/^[•*\-\d.]+\s+/gm, '');
  // 7. Strip all remaining special characters that TTS synthesizers pronounce
  s = s.replace(/[*#`|_\~<>{}()\[\]\\]/g, ' ');
  // 8. Normalize spaces
  return s.replace(/\s+/g, ' ').trim();
}

/** Strip markdown/symbols from display text in the conversation log */
function cleanDisplayText(text: string): string {
  if (!text) return '';
  let s = text;
  // Remove citations block
  s = s.replace(/\*\*Citations:\*\*[\s\S]*$/gi, '');
  s = s.replace(/Citations:[\s\S]*$/gi, '');
  // Remove Product/Section metadata
  s = s.replace(/Product:\s*[^|\n]+\|?/gi, '');
  s = s.replace(/Section:\s*[^|\n]+/gi, '');
  // Remove "According to the..."
  s = s.replace(/According to the [^(:\n)]+[:)]/gi, '');
  // Convert bold/italic markdown to plain text
  s = s.replace(/\*{1,3}([^*]+)\*{1,3}/g, '$1');
  s = s.replace(/_([^_]+)_/g, '$1');
  s = s.replace(/`([^`]+)`/g, '$1');
  // Keep line breaks but normalize
  s = s.replace(/\n{3,}/g, '\n\n');
  return s.trim();
}

export const VoiceOverlay: React.FC<VoiceOverlayProps> = ({ isOpen, onClose, onSwitchToChat }) => {
  if (!isOpen) return null;
  return <VoiceOverlayInner isOpen={isOpen} onClose={onClose} onSwitchToChat={onSwitchToChat} />;
};

// ─────────────────────────────────────────────────────────────────────────────
// Inner Voice Component
// ─────────────────────────────────────────────────────────────────────────────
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
  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const speechRecognitionRef = useRef<any>(null);
  const httpSpeechRecRef = useRef<any>(null);
  const isMutedRef = useRef<boolean>(false);
  const isSpeakingRef = useRef<boolean>(false);
  const isProcessingRef = useRef<boolean>(false);
  const lastAssistantSpokenRef = useRef<string>('');
  const echoCooldownTimerRef = useRef<any>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const transcriptRef = useRef<string>('');

  isMutedRef.current = isMuted;

  // Auto-scroll
  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conversation, currentTranscript, state]);

  // Load voices
  useEffect(() => {
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.getVoices();
      window.speechSynthesis.onvoiceschanged = () => {
        window.speechSynthesis.getVoices();
      };
    }
  }, []);

  // ── Stop Audio Playback & Speech ──────────────────────────────────────────
  const stopAllSpeech = useCallback(() => {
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
  }, []);

  // ── Clean up all active listeners ────────────────────────────────────────
  const cleanup = useCallback(() => {
    stopAllSpeech();
    if (echoCooldownTimerRef.current) {
      clearTimeout(echoCooldownTimerRef.current);
      echoCooldownTimerRef.current = null;
    }
    // Mark HTTP listening ref as stopped so onend doesn't auto-restart
    if ((window as any).__httpListeningRef) {
      (window as any).__httpListeningRef.active = false;
    }
    if (speechRecognitionRef.current) {
      const rec = speechRecognitionRef.current;
      rec._isExplicitStop = true;
      try { rec.abort(); } catch (_) { }
      speechRecognitionRef.current = null;
    }
    if (httpSpeechRecRef.current) {
      httpSpeechRecRef.current._userStopped = true;
      try { httpSpeechRecRef.current.abort(); } catch (_) { }
      httpSpeechRecRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (processorRef.current) {
      try { processorRef.current.disconnect(); } catch (_) { }
      processorRef.current = null;
    }
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      try { audioContextRef.current.close(); } catch (_) { }
      audioContextRef.current = null;
    }
    if (socketRef.current) {
      const ws = socketRef.current;
      socketRef.current = null;
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close(1000, 'User closed voice');
      }
    }
    setIsHttpListening(false);
  }, [stopAllSpeech]);

  // ── Speech Synthesis Fallback ─────────────────────────────────────────────
  const fallbackSpeechSynthesis = useCallback(
    (text: string, onDone?: () => void) => {
      const clean = cleanSpokenText(text);
      if (!clean) {
        if (echoCooldownTimerRef.current) clearTimeout(echoCooldownTimerRef.current);
        echoCooldownTimerRef.current = setTimeout(() => {
          isSpeakingRef.current = false;
          setState('idle');
          onDone?.();
        }, 150);
        return;
      }

      if (typeof window !== 'undefined' && window.speechSynthesis) {
        try {
          window.speechSynthesis.cancel();
          window.speechSynthesis.resume();

          const utt = new SpeechSynthesisUtterance(clean);
          activeUtteranceRef.current = utt;
          utt.rate = 0.95;
          utt.pitch = 1.0;
          utt.volume = 1.0;

          const voice = pickNaturalVoice();
          if (voice) utt.voice = voice;

          utt.onend = () => {
            activeUtteranceRef.current = null;
            // Echo cooldown guard: 600ms grace period so room reverberations & speakers decay
            if (echoCooldownTimerRef.current) clearTimeout(echoCooldownTimerRef.current);
            echoCooldownTimerRef.current = setTimeout(() => {
              isSpeakingRef.current = false;
              setState('idle');
              onDone?.();
            }, 600);
          };
          utt.onerror = (e) => {
            console.warn('[Voice] SpeechSynthesis error:', e);
            activeUtteranceRef.current = null;
            if (echoCooldownTimerRef.current) clearTimeout(echoCooldownTimerRef.current);
            echoCooldownTimerRef.current = setTimeout(() => {
              isSpeakingRef.current = false;
              setState('idle');
              onDone?.();
            }, 300);
          };

          window.speechSynthesis.speak(utt);
          return;
        } catch (e) {
          console.warn('[Voice] SpeechSynthesis invocation failed:', e);
        }
      }
      if (echoCooldownTimerRef.current) clearTimeout(echoCooldownTimerRef.current);
      echoCooldownTimerRef.current = setTimeout(() => {
        isSpeakingRef.current = false;
        setState('idle');
        onDone?.();
      }, 300);
    },
    []
  );

  // ── Bulletproof Natural Voice Player ──────────────────────────────────────
  const playAssistantSpeech = useCallback(
    (text: string, base64Audio?: string, onDone?: () => void) => {
      stopAllSpeech();
      isSpeakingRef.current = true;
      setState('speaking');

      // Save spoken text for echo rejection
      if (text) {
        lastAssistantSpokenRef.current = cleanSpokenText(text).toLowerCase();
      }

      // Hard abort any active speech recognition so it NEVER hears the speaker
      if (speechRecognitionRef.current) {
        try {
          speechRecognitionRef.current._isExplicitStop = true;
          speechRecognitionRef.current.abort();
        } catch (_) { }
        speechRecognitionRef.current = null;
      }

      // 1. Prefer natural browser AI voice
      if (typeof window !== 'undefined' && window.speechSynthesis && text) {
        fallbackSpeechSynthesis(text, onDone);
        return;
      }

      // 2. Fallback to backend audio if SpeechSynthesis is unavailable
      if (base64Audio) {
        try {
          const audio = new Audio(`data:audio/wav;base64,${base64Audio}`);
          currentAudioRef.current = audio;

          audio.onended = () => {
            currentAudioRef.current = null;
            if (echoCooldownTimerRef.current) clearTimeout(echoCooldownTimerRef.current);
            echoCooldownTimerRef.current = setTimeout(() => {
              isSpeakingRef.current = false;
              setState('idle');
              onDone?.();
            }, 600);
          };

          audio.onerror = (err) => {
            console.warn('[Voice] Audio error, fallback to speech synthesis:', err);
            currentAudioRef.current = null;
            fallbackSpeechSynthesis(text, onDone);
          };

          audio.play().catch((playErr) => {
            console.warn('[Voice] Audio play error, fallback to speech synthesis:', playErr);
            fallbackSpeechSynthesis(text, onDone);
          });
          return;
        } catch (e) {
          console.warn('[Voice] Audio creation error:', e);
        }
      }

      fallbackSpeechSynthesis(text, onDone);
    },
    [stopAllSpeech, fallbackSpeechSynthesis]
  );

  const addTurn = (role: 'user' | 'assistant', text: string, audioBase64?: string) => {
    setConversation((prev) => [
      ...prev,
      {
        id: String(Date.now() + Math.random()),
        role,
        text,
        audioBase64,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  // ══════════════════════════════════════════════════════════════════════════
  //  HTTP MODE QUERY HANDLER
  // ══════════════════════════════════════════════════════════════════════════
  const handleHttpQuery = useCallback(
    async (queryText: string) => {
      const q = queryText.trim();
      if (!q || state === 'thinking') return;

      stopAllSpeech();
      setIsHttpListening(false);
      setCurrentTranscript('');
      transcriptRef.current = '';
      addTurn('user', q);
      setState('thinking');
      setErrorMessage(null);

      try {
        const result = await askVoiceHttpApi(q, httpConversationId);
        if (result.conversation_id) setHttpConversationId(result.conversation_id);

        const displayText = cleanDisplayText(result.reply);
        addTurn('assistant', displayText, result.audio_base64);

        const speechContent = result.spoken_reply || result.reply;
        playAssistantSpeech(speechContent, result.audio_base64, () => setState('idle'));
      } catch (err: any) {
        console.error('[Voice HTTP] Error:', err);
        setErrorMessage('Could not retrieve response from insurance backend. Is backend running on port 8000?');
        setState('error');
      }
    },
    [state, httpConversationId, stopAllSpeech, playAssistantSpeech]
  );

  // Toggle Mic Listening in HTTP Mode
  const toggleHttpListening = useCallback(() => {
    // ── STOP: user tapped orb while listening → submit whatever was captured ──
    if (isHttpListening) {
      const pendingText = transcriptRef.current.trim();
      if (httpSpeechRecRef.current) {
        httpSpeechRecRef.current._userStopped = true;
        try { httpSpeechRecRef.current.abort(); } catch (_) { }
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

    if (state === 'speaking') {
      stopAllSpeech();
      setState('idle');
      return;
    }

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setErrorMessage('Browser speech recognition not supported in this browser. Please use Google Chrome or Microsoft Edge.');
      return;
    }

    if (httpSpeechRecRef.current) {
      try { httpSpeechRecRef.current.abort(); } catch (_) { }
    }

    transcriptRef.current = '';
    setCurrentTranscript('');
    setIsHttpListening(true);
    setState('listening');
    setErrorMessage(null);

    const isListeningRef = { active: true };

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
        const liveText = (transcriptRef.current + ' ' + interim).trim();
        setCurrentTranscript(liveText);
      };

      rec.onerror = (ev: any) => {
        if (ev.error === 'aborted' || ev.error === 'no-speech') return;
        console.warn('[HTTP Voice Rec] Error:', ev.error);
      };

      rec.onend = () => {
        if (rec._userStopped) return;
        if (isListeningRef.active && httpSpeechRecRef.current === rec) {
          try {
            startRec();
          } catch (_) { }
        }
      };

      try {
        rec.start();
      } catch (e) {
        console.warn('[HTTP Voice Rec] Start failed:', e);
        setIsHttpListening(false);
        setState('idle');
      }
    };

    startRec();
    (window as any).__httpListeningRef = isListeningRef;
  }, [isHttpListening, state, stopAllSpeech, handleHttpQuery]);

  // ══════════════════════════════════════════════════════════════════════════
  //  WEBSOCKET (LIVE CONVERSATION) MODE HANDLER
  // ══════════════════════════════════════════════════════════════════════════
  const stopLiveRecognition = useCallback(() => {
    if (speechRecognitionRef.current) {
      const rec = speechRecognitionRef.current;
      rec._isExplicitStop = true;
      try { rec.abort(); } catch (_) { }
      speechRecognitionRef.current = null;
    }
  }, []);

  const startLiveRecognition = useCallback(() => {
    stopLiveRecognition();

    if (!isOpen || isMutedRef.current || isSpeakingRef.current || isProcessingRef.current) {
      return;
    }

    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setErrorMessage('Browser speech recognition not supported. Please use Google Chrome or Microsoft Edge.');
      return;
    }

    const rec = new SpeechRec();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';
    rec._isExplicitStop = false;
    speechRecognitionRef.current = rec;

    let wsCommitTimer: any = null;
    let wsAccumulated = '';

    rec.onresult = (event: any) => {
      // STRICT ECHO GUARD: Discard all audio if assistant is speaking or processing or muted
      if (isSpeakingRef.current || isProcessingRef.current || isMutedRef.current) {
        wsAccumulated = '';
        return;
      }

      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const piece = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          wsAccumulated = (wsAccumulated + ' ' + piece).trim();
        } else {
          interim += piece;
        }
      }

      const liveText = (wsAccumulated + ' ' + interim).trim();
      if (liveText) {
        setCurrentTranscript(liveText);
        setAudioEnergy(0.6);

        if (wsCommitTimer) clearTimeout(wsCommitTimer);
        // Smart debounce: 2200ms for short or trailing phrases, 1800ms for complete thoughts
        const words = liveText.trim().split(/\s+/);
        const lastWord = (words[words.length - 1] || '').toLowerCase();
        const incompleteTrailing = ['for', 'to', 'and', 'my', 'the', 'what', 'is', 'does', 'can', 'or', 'in', 'of', 'about', 'a', 'an'].includes(lastWord);
        const debounceMs = (words.length <= 3 || incompleteTrailing) ? 2200 : 1800;

        wsCommitTimer = setTimeout(() => {
          if (isSpeakingRef.current || isProcessingRef.current || isMutedRef.current) {
            wsAccumulated = '';
            return;
          }

          const finalSentence = (wsAccumulated || liveText).trim();
          wsAccumulated = '';

          // ACOUSTIC ECHO SUPPRESSION:
          // Check if candidate sentence is an echo of the assistant's own recent words
          const recentAssistant = (lastAssistantSpokenRef.current || '').toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
          const candidate = finalSentence.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();

          if (recentAssistant && candidate.length > 5) {
            if (recentAssistant.includes(candidate) || (candidate.length > 20 && candidate.includes(recentAssistant))) {
              console.warn('[Live Voice] Discarded acoustic echo of assistant speech:', finalSentence);
              setCurrentTranscript('');
              setAudioEnergy(0.0);
              return;
            }
          }

          if (finalSentence && finalSentence.length >= 3 && socketRef.current?.readyState === WebSocket.OPEN) {
            setCurrentTranscript('');
            setAudioEnergy(0.0);
            isProcessingRef.current = true;
            setState('thinking');
            stopLiveRecognition();
            socketRef.current.send(JSON.stringify({ type: 'commit_text', text: finalSentence }));
          }
        }, debounceMs);
      }
    };

    rec.onerror = (ev: any) => {
      if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
        console.warn('[Live Voice] Rec error:', ev.error);
      }
    };

    rec.onend = () => {
      setAudioEnergy(0.0);
      if (rec._isExplicitStop) return;
      if (isOpen && !isMutedRef.current && !isSpeakingRef.current && !isProcessingRef.current) {
        startLiveRecognition();
      }
    };

    try {
      rec.start();
    } catch (e) {
      console.warn('[Live Voice] Recognition start error:', e);
    }
  }, [isOpen, stopLiveRecognition]);

  const connectWebSocket = useCallback(async () => {
    setErrorMessage(null);
    setState('connecting');
    try {
      const ticket = await getVoiceTicketApi();
      const token = getStoredToken() || 'demo_mode';
      const authParam = ticket
        ? `ticket=${encodeURIComponent(ticket)}`
        : `token=${encodeURIComponent(token)}`;

      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${wsProtocol}//localhost:8000/voice/ws?${authParam}`;
      const socket = new WebSocket(wsUrl);
      socket.binaryType = 'arraybuffer';
      socketRef.current = socket;

      socket.onopen = () => console.log('[Voice WS] Connected');

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          switch (msg.type) {
            case 'ready':
              // Start Live Speech Recognition directly without getUserMedia hardware locking
              setState('listening');
              startLiveRecognition();
              break;
            case 'vad':
              if (typeof msg.energy === 'number' && !isSpeakingRef.current) {
                setAudioEnergy((prev) => Math.max(prev, msg.energy));
              }
              break;
            case 'state':
              if (['thinking', 'speaking', 'listening'].includes(msg.state)) {
                if (msg.state === 'speaking') isSpeakingRef.current = true;
                else if (msg.state === 'listening') isSpeakingRef.current = false;
                setState(msg.state);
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
                addTurn('assistant', displayText, msg.audio_base64);
                const spoken = msg.spoken_text || msg.text;

                // Stop live mic before speaking starts
                stopLiveRecognition();

                playAssistantSpeech(spoken, msg.audio_base64, () => {
                  if (socketRef.current?.readyState === WebSocket.OPEN) {
                    socketRef.current.send(JSON.stringify({ type: 'playback_done' }));
                  }
                  isProcessingRef.current = false;
                  isSpeakingRef.current = false;
                  if (!isMutedRef.current && isOpen) {
                    setState('listening');
                    startLiveRecognition();
                  } else {
                    setState('idle');
                  }
                });
              }
              break;
            case 'audio':
              // Attach audioBase64 to assistant message for the "Listen again" button.
              // DO NOT trigger playback here since 'response' already initiated speech synthesis!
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
              setState('listening');
              startLiveRecognition();
              break;
            default:
              break;
          }
        } catch (e) {
          console.warn('[Voice WS] Non-JSON frame:', e);
        }
      };

      socket.onerror = () => {
        setErrorMessage('Cannot connect to WebSocket. Switch to Tap to talk mode above to use voice assistance.');
        setState('error');
      };

      socket.onclose = () => {
        if (state !== 'error') setState('connecting');
      };
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to initialize WebSocket session');
      setState('error');
    }
  }, [playAssistantSpeech, stopLiveRecognition, startLiveRecognition, isOpen, state]);

  // Mode switcher
  const handleModeSwitch = useCallback(
    (newMode: VoiceMode) => {
      cleanup();
      setVoiceMode(newMode);
      setState('idle');
      setErrorMessage(null);
      setCurrentTranscript('');
      setAudioEnergy(0);
    },
    [cleanup]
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
    return () => { cleanup(); };
  }, [cleanup]);

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    isMutedRef.current = nextMuted;
    if (nextMuted) {
      stopLiveRecognition();
      setState('muted');
    } else {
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
      setState('listening');
      startLiveRecognition();
    } else {
      setState('idle');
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

  // Central Orb Click Handler
  const handleOrbClick = () => {
    if (state === 'speaking') {
      handleInterrupt();
      return;
    }
    if (state === 'thinking') return;

    if (voiceMode === 'http') {
      toggleHttpListening();
    } else {
      handleToggleMute();
    }
  };

  const isOrbListening = state === 'listening' || isHttpListening;
  const isOrbThinking = state === 'thinking';
  const isOrbSpeaking = state === 'speaking';

  // ── UI-only helpers ───────────────────────────────────────────────────────
  const ringTone = isOrbListening
    ? 'bg-teal-300/30'
    : isOrbSpeaking
      ? 'bg-sky-300/30'
      : isOrbThinking
        ? 'bg-violet-300/30'
        : 'bg-slate-200/40';

  const orbTone = isOrbListening
    ? 'bg-gradient-to-br from-teal-400 via-emerald-500 to-teal-600 shadow-teal-400/50 ring-8 ring-teal-100/80 scale-105'
    : isOrbSpeaking
      ? 'bg-gradient-to-br from-sky-400 via-blue-500 to-indigo-600 shadow-sky-400/50 ring-8 ring-sky-100/80 scale-105'
      : isOrbThinking
        ? 'bg-gradient-to-br from-violet-500 via-purple-600 to-indigo-600 shadow-violet-400/50 ring-8 ring-violet-100/80 cursor-wait'
        : isMuted
          ? 'bg-gradient-to-br from-slate-200 to-slate-300 shadow-slate-300/60 ring-8 ring-slate-100 text-slate-500'
          : 'bg-gradient-to-br from-teal-500 via-sky-500 to-blue-600 shadow-sky-300/50 ring-8 ring-sky-100 hover:scale-105 hover:shadow-sky-400/60';

  const dotTone = isOrbListening
    ? 'bg-teal-500 animate-ping'
    : isOrbSpeaking
      ? 'bg-sky-500 animate-pulse'
      : isOrbThinking
        ? 'bg-violet-500 animate-pulse'
        : 'bg-slate-300';

  const iconBtn =
    'p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-md p-4 animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-label="AssureAI voice assistant"
    >
      <div className="relative w-full max-w-2xl bg-white border border-slate-200/90 rounded-3xl shadow-2xl shadow-sky-950/15 overflow-hidden flex flex-col max-h-[92vh]">

        {/* ── Top Header ──────────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between px-6 py-3.5 border-b border-slate-100 bg-white/95">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500 to-teal-500 flex items-center justify-center text-white shadow-md shadow-sky-300/40">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-sm font-semibold text-slate-900 tracking-tight">
                  AssureAI Voice Assistant
                </h3>
                <span className={`inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-full border ${voiceMode === 'http'
                  ? 'bg-sky-50 text-sky-700 border-sky-200'
                  : 'bg-teal-50 text-teal-700 border-teal-200'
                  }`}>
                  {voiceMode === 'http' ? (
                    <><Wifi className="w-2.5 h-2.5 mr-1" />Tap to talk</>
                  ) : (
                    <><Radio className="w-2.5 h-2.5 mr-1 animate-pulse" />Live</>
                  )}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Direct AI access to your policies, claims, and coverage
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-1">
            <button
              onClick={() => setShowHelp(!showHelp)}
              title="Help"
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

        {/* ── Mode Toggle ───────────────────────────────────────────────────── */}
        <div className="px-6 pt-3 pb-1">
          <div className="flex items-center rounded-xl bg-slate-100/90 p-1" role="tablist" aria-label="Voice mode">
            <button
              role="tab"
              aria-selected={voiceMode === 'http'}
              onClick={() => handleModeSwitch('http')}
              className={`flex-1 flex items-center justify-center space-x-1.5 py-1.5 px-3 rounded-lg text-xs font-semibold transition-all focus:outline-none ${voiceMode === 'http'
                ? 'bg-white text-sky-700 shadow-sm shadow-slate-300/50'
                : 'text-slate-500 hover:text-slate-800'
                }`}
            >
              <Wifi className="w-3.5 h-3.5" />
              <span>Tap to talk</span>
            </button>
            <button
              role="tab"
              aria-selected={voiceMode === 'websocket'}
              onClick={() => handleModeSwitch('websocket')}
              className={`flex-1 flex items-center justify-center space-x-1.5 py-1.5 px-3 rounded-lg text-xs font-semibold transition-all focus:outline-none ${voiceMode === 'websocket'
                ? 'bg-white text-teal-700 shadow-sm shadow-slate-300/50'
                : 'text-slate-500 hover:text-slate-800'
                }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>Live conversation</span>
            </button>
          </div>
        </div>

        {/* ── Help Panel ───────────────────────────────────────────────────── */}
        {showHelp && (
          <div className="px-6 pt-2">
            <div className="p-3.5 bg-sky-50/80 rounded-2xl border border-sky-100 text-xs text-slate-600 space-y-1.5 animate-in slide-in-from-top duration-150">
              <div className="font-semibold text-slate-900 flex items-center space-x-1.5">
                <Sparkles className="w-3.5 h-3.5 text-sky-500" />
                <span>How to use Voice</span>
              </div>
              <ul className="list-disc list-inside space-y-1 text-slate-600 text-[11px]">
                <li>Tap the <strong className="text-slate-900">voice orb</strong> to start speaking your question.</li>
                <li>In <strong>Tap to talk</strong> mode, speak your complete query and tap the orb when done.</li>
                <li>In <strong>Live conversation</strong>, pause naturally and AssureAI will answer automatically.</li>
                <li>Tap the orb at any time to interrupt or ask a follow-up.</li>
              </ul>
            </div>
          </div>
        )}

        {/* ── Error Banner ─────────────────────────────────────────────────── */}
        {errorMessage && (
          <div
            role="alert"
            className="mx-6 mt-2 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between"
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
              className="ml-3 px-2.5 py-1 rounded-lg bg-white border border-rose-200 hover:bg-rose-100 text-rose-700 font-medium text-xs flex items-center transition-colors"
            >
              <RefreshCw className="w-3 h-3 mr-1" />
              Retry
            </button>
          </div>
        )}

        {/* ── Central Voice Interactive Area ───────────────────────────────── */}
        <div className="flex-1 overflow-y-auto px-6 py-4 flex flex-col items-center space-y-3 min-h-[260px] bg-gradient-to-b from-white via-sky-50/30 to-white">

          {/* Central Voice Orb */}
          <div className="relative flex flex-col items-center justify-center py-2 w-full">

            {/* Outer energy ripple */}
            <div
              className={`absolute top-2 rounded-full transition-all duration-300 pointer-events-none ${ringTone} ${isOrbListening || isOrbSpeaking ? 'animate-pulse' : ''
                }`}
              style={{
                width: `${140 + audioEnergy * 60}px`,
                height: `${140 + audioEnergy * 60}px`,
                marginTop: `${-(audioEnergy * 30)}px`,
              }}
            />

            {/* Middle decorative ring */}
            <div
              className={`absolute top-2 rounded-full border transition-all duration-300 pointer-events-none ${isOrbListening
                ? 'border-teal-300/80 scale-105'
                : isOrbSpeaking
                  ? 'border-sky-300/80 scale-105'
                  : isOrbThinking
                    ? 'border-violet-300/80 border-dashed animate-spin'
                    : 'border-slate-200/80'
                }`}
              style={{
                width: `${114 + audioEnergy * 30}px`,
                height: `${114 + audioEnergy * 30}px`,
                marginTop: `${13 - audioEnergy * 15}px`,
              }}
            />

            {/* Core Interactive Orb Button */}
            <button
              onClick={handleOrbClick}
              disabled={isOrbThinking}
              aria-label={
                isOrbSpeaking
                  ? 'Stop speaking'
                  : isOrbListening
                    ? 'Finish speaking'
                    : 'Start speaking'
              }
              className={`relative z-10 mt-3 w-22 h-22 rounded-full flex flex-col items-center justify-center text-white shadow-lg transition-all duration-300 cursor-pointer focus:outline-none ${orbTone}`}
            >
              {isOrbThinking ? (
                <Sparkles className="w-9 h-9 animate-spin text-white" />
              ) : isOrbSpeaking ? (
                <Volume2 className="w-9 h-9 animate-pulse text-white" />
              ) : isOrbListening ? (
                <Mic className="w-9 h-9 text-white animate-pulse" />
              ) : isMuted ? (
                <MicOff className="w-9 h-9 text-slate-500" />
              ) : (
                <Mic className="w-9 h-9 text-white" />
              )}
            </button>

            {/* ── Status Label below orb ─────────────────────────────────── */}
            <div className="mt-4 text-center w-full" aria-live="polite">

              {/* IDLE: "Tap to start speaking" prompt */}
              {state === 'idle' && !isHttpListening && (
                <div className="flex flex-col items-center space-y-0.5">
                  <p className="text-sm font-semibold text-slate-700">Tap to start speaking</p>
                  <p className="text-xs text-slate-400">Ask about your policies, claims, coverage, or recommendations</p>
                </div>
              )}

              {/* LISTENING: pulsing mic indicator */}
              {isOrbListening && (
                <div className="flex flex-col items-center space-y-1.5">
                  <div className="flex items-center space-x-2">
                    <span className="w-2 h-2 rounded-full bg-teal-500 animate-ping" />
                    <span className="text-sm font-semibold text-teal-700">Listening to you...</span>
                  </div>
                  {/* Waveform Equalizer */}
                  <div className="flex items-center justify-center space-x-1 h-5">
                    {[0.4, 0.9, 0.6, 1.0, 0.7, 0.5, 0.8, 0.3].map((height, i) => (
                      <span
                        key={i}
                        className="w-1 rounded-full transition-all duration-150 animate-pulse bg-teal-400"
                        style={{
                          height: `${Math.max(4, height * (12 + audioEnergy * 16))}px`,
                          animationDelay: `${i * 100}ms`,
                        }}
                      />
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {voiceMode === 'http' ? 'Tap the orb when done to submit' : 'Pause when done and AssureAI will answer'}
                  </p>
                </div>
              )}

              {/* THINKING: clean, elegant "Preparing the answer..." state */}
              {isOrbThinking && (
                <div className="flex flex-col items-center justify-center space-y-1.5 animate-in fade-in duration-200">
                  <div className="flex items-center space-x-2 px-4 py-1.5 rounded-full bg-violet-50/90 border border-violet-200 text-violet-800 shadow-sm shadow-violet-100">
                    <Sparkles className="w-3.5 h-3.5 text-violet-600 animate-spin" />
                    <span className="text-xs font-semibold tracking-tight">Preparing the answer...</span>
                    <span className="flex space-x-0.5 pl-0.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-violet-500 animate-bounce" style={{ animationDelay: '0ms' }} />
                      <span className="w-1.5 h-1.5 rounded-full bg-violet-500 animate-bounce" style={{ animationDelay: '150ms' }} />
                      <span className="w-1.5 h-1.5 rounded-full bg-violet-500 animate-bounce" style={{ animationDelay: '300ms' }} />
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">AssureAI is reviewing your policy information</p>
                </div>
              )}

              {/* SPEAKING: waveform indicator */}
              {isOrbSpeaking && (
                <div className="flex flex-col items-center space-y-1.5">
                  <div className="flex items-center space-x-2">
                    <Volume2 className="w-4 h-4 text-sky-600 animate-pulse" />
                    <span className="text-sm font-semibold text-sky-700">Speaking answer...</span>
                  </div>
                  <div className="flex items-center justify-center space-x-1 h-5">
                    {[0.5, 0.8, 0.6, 1.0, 0.7, 0.9, 0.4, 0.6].map((height, i) => (
                      <span
                        key={i}
                        className="w-1 rounded-full animate-pulse bg-sky-400"
                        style={{
                          height: `${Math.max(4, height * 18)}px`,
                          animationDelay: `${i * 80}ms`,
                        }}
                      />
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-400">Tap the orb to interrupt</p>
                </div>
              )}

              {/* CONNECTING */}
              {state === 'connecting' && (
                <div className="flex items-center justify-center space-x-2">
                  <RefreshCw className="w-3.5 h-3.5 text-sky-500 animate-spin" />
                  <span className="text-xs text-sky-600 font-medium">Connecting to voice service...</span>
                </div>
              )}

              {/* MUTED */}
              {state === 'muted' && (
                <p className="text-xs text-amber-700 font-medium">Microphone is muted</p>
              )}
            </div>

            {/* Live transcript text — clean modern card below orb */}
            {currentTranscript && isOrbListening && (
              <div className="w-full max-w-md mt-3 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-teal-50/90 to-sky-50/90 border border-teal-200/80 shadow-sm text-slate-800 animate-in fade-in duration-150">
                <div className="flex items-center space-x-1.5 mb-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-500 animate-ping" />
                  <span className="text-[10px] font-bold uppercase tracking-wider text-teal-600">You said</span>
                </div>
                <p className="text-xs font-semibold text-slate-900 leading-snug">
                  "{currentTranscript}"
                </p>
              </div>
            )}
          </div>

          {/* ── Conversation Log ─────────────────────────────────────────────── */}
          <div className="w-full bg-white rounded-2xl border border-slate-200/80 p-3.5 max-h-52 overflow-y-auto space-y-2.5 shadow-sm shadow-slate-100">

            {/* Empty state */}
            {conversation.length === 0 && !currentTranscript && !isOrbThinking && (
              <div className="text-center py-4">
                <p className="text-xs text-slate-400">
                  Your voice conversation transcript will appear here.
                </p>
              </div>
            )}

            {/* Conversation turns */}
            {conversation.map((turn) => (
              <div
                key={turn.id}
                className={`flex flex-col ${turn.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div className="text-[10px] text-slate-400 mb-0.5 px-1 flex items-center space-x-1.5">
                  <span className="font-medium">{turn.role === 'user' ? 'You' : 'AssureAI'} • {turn.timestamp}</span>
                  {turn.role === 'assistant' && (
                    <button
                      onClick={() => playAssistantSpeech(turn.text, turn.audioBase64)}
                      title="Listen again"
                      aria-label="Listen again"
                      className="text-slate-400 hover:text-sky-600 p-0.5 rounded transition-colors focus:outline-none"
                    >
                      <Volume2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
                <div
                  className={`px-3.5 py-2 rounded-2xl text-xs max-w-[90%] leading-relaxed whitespace-pre-line ${turn.role === 'user'
                    ? 'bg-gradient-to-br from-teal-500 to-sky-500 text-white rounded-tr-sm shadow-sm'
                    : 'bg-slate-50/90 text-slate-800 border border-slate-200/70 rounded-tl-sm'
                    }`}
                >
                  {turn.text}
                </div>
              </div>
            ))}

            {/* Thinking indicator in conversation */}
            {isOrbThinking && (
              <div className="flex flex-col items-start space-y-1 animate-in fade-in duration-200">
                <div className="text-[10px] text-violet-600 px-1 flex items-center font-medium">
                  <Sparkles className="w-3 h-3 animate-spin mr-1 text-violet-500" />
                  <span>AssureAI • Preparing the answer...</span>
                </div>
                <div className="px-3.5 py-2.5 rounded-2xl bg-violet-50/90 border border-violet-200/70 rounded-tl-sm flex items-center space-x-2 text-xs text-violet-900 shadow-sm">
                  <span className="w-1.5 h-1.5 rounded-full bg-violet-500 animate-bounce" style={{ animationDelay: '0ms' }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-violet-500 animate-bounce" style={{ animationDelay: '150ms' }} />
                  <span className="w-1.5 h-1.5 rounded-full bg-violet-500 animate-bounce" style={{ animationDelay: '300ms' }} />
                  <span className="text-[11px] font-medium text-violet-700 ml-1">Reviewing policy information...</span>
                </div>
              </div>
            )}

            <div ref={transcriptEndRef} />
          </div>

        </div>

        {/* ── Bottom Action Controls ────────────────────────────────────────── */}
        <div className="px-6 py-3 border-t border-slate-100 bg-white flex items-center justify-between">

          {/* Left: Switch to Chat */}
          <button
            onClick={handleSwitchToChat}
            className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 text-xs font-medium border border-slate-200 transition-colors focus:outline-none"
            title="Switch to typing in the standard chat window"
          >
            <MessageSquare className="w-3.5 h-3.5 text-slate-500" />
            <span className="hidden sm:inline">Switch to text chat</span>
          </button>

          {/* Center: Voice controls */}
          <div className="flex items-center space-x-2">
            {voiceMode === 'websocket' && (
              <button
                onClick={handleToggleMute}
                aria-label={isMuted ? 'Unmute microphone' : 'Mute microphone'}
                aria-pressed={isMuted}
                className={`p-2 rounded-xl transition-all border focus:outline-none ${isMuted
                  ? 'bg-amber-100 text-amber-800 border-amber-200'
                  : 'bg-white hover:bg-slate-50 text-slate-600 border-slate-200'
                  }`}
                title={isMuted ? 'Unmute Microphone' : 'Mute Microphone'}
              >
                {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
            )}

            {state === 'speaking' && (
              <button
                onClick={handleInterrupt}
                className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-medium shadow-sm transition-colors focus:outline-none"
              >
                <VolumeX className="w-3.5 h-3.5" />
                <span>Stop</span>
              </button>
            )}

            {/* End Call */}
            <button
              onClick={handleEndCall}
              className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-600 text-white text-xs font-semibold shadow-sm shadow-rose-200 transition-all focus:outline-none"
              title="Close Voice Assistant"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              <span>End</span>
            </button>
          </div>

          {/* Right: Status indicator */}
          <div className="flex items-center space-x-1.5 text-xs text-slate-500 min-w-[70px] justify-end">
            <span className={`w-2 h-2 rounded-full ${dotTone}`} />
            <span className="text-[11px] font-medium hidden sm:inline">
              {isOrbThinking
                ? 'Processing'
                : isOrbListening
                  ? 'Listening'
                  : isOrbSpeaking
                    ? 'Speaking'
                    : 'Ready'}
            </span>
          </div>

        </div>

      </div>
    </div>
  );
};

export default VoiceOverlay;
