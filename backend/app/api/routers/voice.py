# backend/app/api/routers/voice.py
"""Real‑time voice router.

*WebSocket* endpoint at ``/voice/ws`` accepts binary audio chunks (e.g., 16‑bit PCM
WAV).  Each chunk is fed to the STT recogniser (Whisper‑cpp or Vosk).  The
transcribed text is sent to the LLM agent loop (via ``app.agent.loop``).  The
LLM answer is then passed through the TTS wrapper and streamed back as binary
audio frames.

This is a **minimal stub** – the heavy‑lifting functions are in
``app.voice.recognizer`` and ``app.voice.tts``.  The router wires the async
WebSocket lifecycle.
"""

import json
from typing import AsyncGenerator

from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

from app.core.deps import get_current_user
from app.voice.recognizer import recognize_stream
from app.voice.tts import synthesize_text
from app.agent.loop import run_agent_query

router = APIRouter()

# Simple bearer auth for the WebSocket – reuse the same JWT logic as HTTP routes
bearer = HTTPBearer(auto_error=False)

async def get_user_from_ws(ws: WebSocket) -> int:
    token = ws.query_params.get("token")

    if not token:
        raise HTTPException(
            status_code=401,
            detail="Missing token"
        )

    from app.core.security import decode_token

    payload = decode_token(token)

    if not payload or payload.get("type") != "access":
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired token"
        )

    return int(payload["sub"])
    

@router.websocket("/ws")
async def voice_endpoint(ws: WebSocket, user_id: int = Depends(get_user_from_ws)):
    await ws.accept()
    recogniser = recognize_stream()
    try:
        async for audio_chunk in ws.iter_bytes():
            # Feed audio to STT recogniser; it yields partial transcripts when ready
            transcript = recogniser.feed(audio_chunk)
            if transcript:
                # Send transcript to the LLM agent loop (synchronously for now)
                response_text = run_agent_query(transcript, user_id)
                # Convert response to audio and stream back
                for audio_bytes in synthesize_text(response_text):
                    await ws.send_bytes(audio_bytes)
    except WebSocketDisconnect:
        pass
    finally:
        recogniser.close()

