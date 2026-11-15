# backend/app/voice/recognizer.py
"""Simple placeholder speech‑to‑text recogniser.

In a production system you would pipe the raw PCM/WAV bytes to an offline
engine such as Whisper‑cpp or Vosk.  For the purpose of this scaffold we just
accumulate bytes until a silence marker (here we use a zero‑length chunk) and
return a dummy transcription.

The class mimics a streaming recogniser with a ``feed`` method that returns a
string when a full utterance is ready, and a ``close`` method for cleanup.
"""

from __future__ import annotations

class Recognizer:
    def __init__(self) -> None:
        self._buffer = bytearray()
        self._closed = False

    def feed(self, chunk: bytes) -> str | None:
        """Consume an audio *chunk*.

        Returns a transcript string when an utterance boundary is detected.
        The placeholder treats a chunk of length 0 as the end‑of‑utterance
        signal.
        """
        if self._closed:
            raise RuntimeError("Recognizer is closed")
        if not chunk:
            # End of utterance – return a dummy transcript
            return "hello" if self._buffer else None
        self._buffer.extend(chunk)
        return None

    def close(self) -> None:
        self._closed = True
        self._buffer.clear()


def recognize_stream() -> Recognizer:
    """Factory used by the WebSocket router to obtain a new recogniser.
    """
    return Recognizer()

