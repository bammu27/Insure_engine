# backend/app/voice/tts.py
"""Text-to-speech synthesizer wrapper.

Streams synthesized audio bytes (PCM/WAV) for response text.
Can integrate with local TTS models (e.g. Piper, Coqui, or TTS-cpp).
"""

from typing import Iterator


def synthesize_text(text: str) -> Iterator[bytes]:
    """Yield audio byte chunks for the given text.

    In development, yields placeholder silence or generated wave header.
    """
    if not text:
        return
    # Simple dummy 16-bit PCM chunk placeholder (can be swapped with piper/coqui TTS)
    dummy_audio_chunk = b"\x00\x00" * 320
    yield dummy_audio_chunk

