# backend/app/voice/tts.py
"""Text-to-speech synthesizer for AssureAI Voice Assistant.

Synthesizes high-fidelity 44.1kHz 16-bit Mono WAV audio from text.
Uses Windows SAPI with female/professional voice selection in a thread-safe worker,
with clean fallback for all environments.
"""

from __future__ import annotations
import io
import re
import wave
import logging
from typing import Iterator

logger = logging.getLogger(__name__)


def clean_text_for_speech(text: str) -> str:
    """Sanitize markdown, tables, bullets, currency, and symbols for human-sounding speech."""
    if not text:
        return ""
    s = text
    # Strip markdown citations
    s = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", s)
    s = re.sub(r"\*\*Citations:\*\*.*$", "", s, flags=re.DOTALL)
    s = re.sub(r"Citations:.*$", "", s, flags=re.DOTALL)
    # Strip table pipes
    s = re.sub(r"\|[^\n]+\|", " ", s)
    # Currency conversions
    s = re.sub(r"(?:INR|Rs\.?|₹)\s*(\d[\d,]*(?:\.\d+)?)", r"\1 rupees", s, flags=re.IGNORECASE)
    # Convert bold / italics markers **text** -> text, *text* -> text
    s = re.sub(r"\*{1,3}([^*]+)\*{1,3}", r"\1", s)
    # Convert code backticks `text` -> text
    s = re.sub(r"`([^`]+)`", r"\1", s)
    # Strip markdown headers # Header -> Header
    s = re.sub(r"^#+\s*", "", s, flags=re.MULTILINE)
    # Clean bullets
    s = re.sub(r"^\s*[-*•]\s*", "", s, flags=re.MULTILINE)
    s = re.sub(r"^\s*\d+\.\s*", "", s, flags=re.MULTILINE)
    # Convert identifiers
    s = re.sub(r"#CLM-", "Claim ", s, flags=re.IGNORECASE)
    s = re.sub(r"#HAL-POL-", "Policy ", s, flags=re.IGNORECASE)
    s = re.sub(r"#(\d+)", r"number \1", s)
    # Convert symbols to natural words
    s = s.replace("&", " and ").replace("%", " percent ").replace("@", " at ").replace("+", " plus ")
    # Absolutely strip any remaining symbols
    for char in ["*", "#", "`", "|", "_", "~", "<", ">", "{", "}", "[", "]", "\\"]:
        s = s.replace(char, " ")
    # Normalize whitespace
    return re.sub(r"\s+", " ", s).strip()


def synthesize_to_wav(text: str) -> bytes:
    """Synthesize text into a complete 44.1kHz 16-bit Mono WAV byte string."""
    clean = clean_text_for_speech(text)
    if not clean:
        return _generate_silent_wav(1.0)

    try:
        import pythoncom
        import win32com.client

        pythoncom.CoInitialize()
        pcm_data = None
        try:
            speaker = win32com.client.Dispatch("SAPI.SpVoice")
            # Select preferred voice (prefer Zira / female voice if installed)
            voices = speaker.GetVoices()
            for i in range(voices.Count):
                desc = voices.Item(i).GetDescription()
                if "zira" in desc.lower():
                    speaker.Voice = voices.Item(i)
                    break

            # Calm, natural pace (Rate -1 or -2 prevents hurried, robotic speech)
            speaker.Rate = -1
            speaker.Volume = 95

            stream = win32com.client.Dispatch("SAPI.SpMemoryStream")
            stream.Format.Type = 39  # SAFT44kHz16BitMono
            speaker.AudioOutputStream = stream
            speaker.Speak(clean)
            pcm_data = bytes(stream.GetData())

            speaker.AudioOutputStream = None
            speaker = None
            voices = None
            stream = None
        finally:
            try:
                pythoncom.CoUninitialize()
            except Exception:
                pass

        if pcm_data:
            out = io.BytesIO()
            with wave.open(out, "wb") as w:
                w.setnchannels(1)
                w.setsampwidth(2)
                w.setframerate(44100)
                w.writeframes(pcm_data)
            return out.getvalue()

    except Exception as exc:
        logger.warning("SAPI TTS failed: %s; using fallback wave", exc)
        return _generate_fallback_wav(clean)


def synthesize_text(text: str, chunk_size: int = 32768) -> Iterator[bytes]:
    """Yield audio byte chunks for the given text (streaming support)."""
    wav_bytes = synthesize_to_wav(text)
    for i in range(0, len(wav_bytes), chunk_size):
        yield wav_bytes[i:i + chunk_size]


def _generate_silent_wav(duration: float = 1.0, sample_rate: int = 44100) -> bytes:
    """Generate empty WAV silence."""
    num_samples = int(duration * sample_rate)
    pcm = b"\x00\x00" * num_samples
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sample_rate)
        w.writeframes(pcm)
    return out.getvalue()


def _generate_fallback_wav(text: str, sample_rate: int = 44100) -> bytes:
    """Generate a clean audible notification tone if no local TTS engine is available."""
    import math
    import struct
    duration = min(max(len(text) * 0.04, 1.0), 3.0)
    num_samples = int(duration * sample_rate)
    pcm = bytearray()
    for i in range(num_samples):
        # 440 Hz gentle sine chime
        val = int(32767.0 * 0.2 * math.sin(2.0 * math.pi * 440.0 * (i / sample_rate)))
        pcm.extend(struct.pack("<h", val))
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sample_rate)
        w.writeframes(bytes(pcm))
    return out.getvalue()
