# backend/app/voice/recognizer.py
"""Streaming speech-to-text recognizer for AssureAI Voice Assistant.

Processes incoming audio chunks (raw 16-bit 16kHz mono PCM, WebM, or WAV),
computes live RMS audio energy for Voice Activity Detection (VAD),
and transcribes user speech using SpeechRecognition.
"""

from __future__ import annotations
import io
import math
import struct
import time
import wave
import logging
from typing import Optional

logger = logging.getLogger(__name__)

# Try importing av for container decoding (WebM / Opus / OGG)
try:
    import av
    HAS_AV = True
except ImportError:
    HAS_AV = False

import speech_recognition as sr


def decode_to_pcm16k(audio_bytes: bytes) -> bytes:
    """Decode any input audio (WebM, Opus, WAV, or raw PCM) into standard 16-bit 16kHz Mono PCM."""
    if not audio_bytes:
        return b""

    # 1. If it's a RIFF/WAV file, read frames directly if 16kHz mono
    if audio_bytes.startswith(b"RIFF"):
        try:
            with wave.open(io.BytesIO(audio_bytes), "rb") as w:
                if w.getnchannels() == 1 and w.getsampwidth() == 2 and w.getframerate() == 16000:
                    return w.readframes(w.getnframes())
        except Exception:
            pass

    # 2. Try PyAV to decode containers (WebM/Opus, OGG, WAV, etc.) and resample to 16kHz Mono
    if HAS_AV:
        try:
            container = av.open(io.BytesIO(audio_bytes))
            resampler = av.AudioResampler(format="s16", layout="mono", rate=16000)
            pcm_parts = []
            for frame in container.decode(audio=0):
                for r_frame in resampler.resample(frame):
                    pcm_parts.append(r_frame.to_ndarray().tobytes())
            if pcm_parts:
                return b"".join(pcm_parts)
        except Exception:
            pass

    # 3. Default: Assume audio_bytes is already raw 16-bit 16kHz mono PCM
    return audio_bytes


def compute_pcm_rms(pcm_bytes: bytes) -> float:
    """Compute Root Mean Square (RMS) audio energy from 16-bit PCM bytes."""
    if len(pcm_bytes) < 2:
        return 0.0
    count = len(pcm_bytes) // 2
    try:
        shorts = struct.unpack(f"<{count}h", pcm_bytes[:count * 2])
        sum_squares = sum(s * s for s in shorts)
        return math.sqrt(sum_squares / count)
    except Exception:
        return 0.0


class StreamRecognizer:
    """Consumes audio chunks, tracks voice activity, and transcribes speech."""

    def __init__(
        self,
        sample_rate: int = 16000,
        silence_threshold: float = 120.0,
        silence_duration: float = 0.75,
        max_utterance_duration: float = 6.0,
    ) -> None:
        self.sample_rate = sample_rate
        self.silence_threshold = silence_threshold
        self.silence_duration = silence_duration
        self.max_utterance_duration = max_utterance_duration

        self.buffer = bytearray()
        self.has_speech = False
        self.speech_start_time: Optional[float] = None
        self.last_speech_time: Optional[float] = None
        self.sr_recognizer = sr.Recognizer()
        self.sr_recognizer.energy_threshold = 200
        self.sr_recognizer.dynamic_energy_threshold = False
        self._closed = False

    def feed(self, raw_chunk: bytes) -> tuple[float, bool]:
        """Feed an audio chunk. Returns (energy, is_speaking)."""
        if self._closed or not raw_chunk:
            return 0.0, False

        pcm = decode_to_pcm16k(raw_chunk)
        if not pcm:
            return 0.0, False

        self.buffer.extend(pcm)
        rms = compute_pcm_rms(pcm)
        now = time.time()

        if rms >= self.silence_threshold:
            if not self.has_speech:
                self.speech_start_time = now
            self.has_speech = True
            self.last_speech_time = now

        is_speaking = self.has_speech and (self.last_speech_time is not None) and ((now - self.last_speech_time) < self.silence_duration)
        return rms, is_speaking

    def should_transcribe(self) -> bool:
        """True if user spoke and paused, or hit maximum utterance duration."""
        if not self.has_speech or not self.last_speech_time:
            return False
        now = time.time()
        elapsed_since_speech = now - self.last_speech_time
        # Min 0.3s of speech buffer (9600 bytes at 16kHz 16-bit mono)
        min_bytes = int(self.sample_rate * 2 * 0.3)

        # 1. Normal silence pause after speaking
        if elapsed_since_speech >= self.silence_duration and len(self.buffer) >= min_bytes:
            return True

        # 2. Maximum utterance length reached (e.g. continuous speech without long pause)
        if self.speech_start_time and (now - self.speech_start_time >= self.max_utterance_duration):
            return True

        return False

    def transcribe(self) -> Optional[str]:
        """Convert buffered audio to WAV and transcribe. Clears buffer."""
        min_bytes = int(self.sample_rate * 2 * 0.3)
        if len(self.buffer) < min_bytes or not self.has_speech:
            self.reset()
            return None

        pcm_data = bytes(self.buffer)
        self.reset()

        bio = io.BytesIO()
        with wave.open(bio, "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(self.sample_rate)
            w.writeframes(pcm_data)
        bio.seek(0)

        try:
            with sr.AudioFile(bio) as source:
                audio = self.sr_recognizer.record(source)
            text = self.sr_recognizer.recognize_google(audio)
            return text.strip() if text else None
        except sr.UnknownValueError:
            return None
        except Exception as exc:
            logger.warning("Speech recognition error: %s", exc)
            return None

    def reset(self) -> None:
        """Clear the current speech buffer."""
        self.buffer.clear()
        self.has_speech = False
        self.speech_start_time = None
        self.last_speech_time = None

    def close(self) -> None:
        """Release recognizer resources."""
        self._closed = True
        self.reset()


def recognize_stream() -> StreamRecognizer:
    """Factory creating a new StreamRecognizer instance."""
    return StreamRecognizer()
