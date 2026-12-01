# backend/app/api/routers/voice.py
"""Real-time voice router for AssureAI AI Assistant.

Provides:
- POST /voice/ticket : generates a secure, short-lived, single-use ticket for WebSocket auth.
- WebSocket /voice/ws : full duplex audio streaming, VAD, Speech-to-Text,
                        agent integration via app.agent.loop, and Text-to-Speech synthesis.
"""

from __future__ import annotations
import asyncio
import base64
import json
import logging
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Response, Security, WebSocket, WebSocketDisconnect, status
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.orm import Session
from pydantic import BaseModel

from app.core.deps import get_current_user, bearer_scheme, get_db
from app.core.security import decode_token
from app.db.models.user import User
from app.voice.ticket import create_voice_ticket, validate_and_consume_ticket
from app.voice.recognizer import recognize_stream
from app.voice.tts import synthesize_to_wav
from app.agent.loop import run_agent_query

logger = logging.getLogger(__name__)
router = APIRouter()


class TicketResponse(BaseModel):
    ticket: str
    expires_in: int = 60
    user_id: int


class TTSRequest(BaseModel):
    text: str
    format: Optional[str] = "audio"  # "audio" for direct WAV bytes, "json" for base64


class TTSJsonResponse(BaseModel):
    text: str
    audio_base64: str
    format: str = "audio/wav"
    sample_rate: int = 44100


class VoiceChatRequest(BaseModel):
    query: str
    conversation_id: Optional[int] = None
    fast_mode: bool = True


class VoiceChatResponse(BaseModel):
    reply: str
    spoken_reply: str
    audio_base64: str
    conversation_id: int
    citations: list[str] = []
    tools_executed: list[str] = []
    recommendation_card: Optional[dict] = None


@router.post("/tts")
def synthesize_tts_post(req: TTSRequest):
    """HTTP Text-To-Speech synthesis endpoint (POST). Returns WAV audio stream or JSON."""
    wav_bytes = synthesize_to_wav(req.text)
    if req.format == "json":
        b64 = base64.b64encode(wav_bytes).decode("ascii")
        return TTSJsonResponse(text=req.text, audio_base64=b64)
    return Response(
        content=wav_bytes,
        media_type="audio/wav",
        headers={"Content-Disposition": "inline; filename=speech.wav"},
    )


@router.get("/tts")
def synthesize_tts_get(
    text: str = Query(..., description="Text to synthesize into spoken audio"),
    format: str = Query("audio", description="'audio' for WAV bytes, 'json' for base64"),
):
    """HTTP Text-To-Speech synthesis endpoint (GET). Useful for <audio src='/voice/tts?text=...'>."""
    wav_bytes = synthesize_to_wav(text)
    if format == "json":
        b64 = base64.b64encode(wav_bytes).decode("ascii")
        return TTSJsonResponse(text=text, audio_base64=b64)
    return Response(
        content=wav_bytes,
        media_type="audio/wav",
        headers={"Content-Disposition": "inline; filename=speech.wav"},
    )


@router.post("/chat", response_model=VoiceChatResponse)
def voice_chat_http(
    req: VoiceChatRequest,
    credentials: Optional[HTTPAuthorizationCredentials] = Security(bearer_scheme),
    db: Session = Depends(get_db),
):
    """HTTP Voice Assistant query. Runs insurance AI agent and synthesizes speech via HTTP."""
    user_id = 9  # Default demo profile (Alexander Stone)
    if credentials and credentials.credentials:
        token = credentials.credentials
        if token not in ("demo_mode", "mock_jwt_token", "guest"):
            payload = decode_token(token)
            if payload and payload.get("type") == "access" and payload.get("sub"):
                try:
                    uid = int(payload["sub"])
                    user = db.query(User).filter(User.id == uid).first()
                    if user:
                        user_id = user.id
                except (ValueError, TypeError):
                    pass

    # 3. Run insurance AI agent with full LLM, tool calls, and RAG
    result = run_agent_query(
        req.query,
        user_id=user_id,
        conversation_id=req.conversation_id,
        fast_mode=False,
    )
    reply_text = result.get("reply", "")
    spoken_text = result.get("spoken_reply") or reply_text
    wav_bytes = synthesize_to_wav(spoken_text)
    b64_audio = base64.b64encode(wav_bytes).decode("ascii")
    tools_list = [t.get("tool") for t in result.get("tool_executions", []) if t.get("tool")]

    return VoiceChatResponse(
        reply=reply_text,
        spoken_reply=spoken_text,
        audio_base64=b64_audio,
        conversation_id=result.get("conversation_id", 0),
        citations=result.get("citations", []),
        tools_executed=tools_list,
        recommendation_card=result.get("recommendation_card"),
    )


@router.post("/ticket", response_model=TicketResponse)
def get_voice_ticket(
    credentials: Optional[HTTPAuthorizationCredentials] = Security(bearer_scheme),
    db: Session = Depends(get_db),
):
    """Generate a single-use, 60-second valid ticket for WebSocket voice connection."""
    user_id = 9  # Default demo profile (Alexander Stone)
    if credentials and credentials.credentials:
        token = credentials.credentials
        if token not in ("demo_mode", "mock_jwt_token", "guest"):
            payload = decode_token(token)
            if payload and payload.get("type") == "access" and payload.get("sub"):
                try:
                    uid = int(payload["sub"])
                    user = db.query(User).filter(User.id == uid).first()
                    if user:
                        user_id = user.id
                except (ValueError, TypeError):
                    pass
    ticket = create_voice_ticket(user_id)
    return TicketResponse(ticket=ticket, expires_in=60, user_id=user_id)


def _authenticate_ws_token(token_or_ticket: str) -> Optional[int]:
    """Validate ticket or JWT token and return user_id."""
    if not token_or_ticket:
        return 9

    # Handle demo tokens
    if token_or_ticket in ("demo_mode", "mock_jwt_token", "guest", "default"):
        return 9

    # 1. Try single-use ticket first (preferred for security)
    user_id = validate_and_consume_ticket(token_or_ticket)
    if user_id is not None:
        return user_id

    # 2. Fallback: decode JWT access token
    payload = decode_token(token_or_ticket)
    if payload and payload.get("type") == "access" and payload.get("sub"):
        try:
            return int(payload["sub"])
        except (ValueError, TypeError):
            return 9

    return 9


@router.websocket("/ws")
async def voice_websocket_endpoint(ws: WebSocket):
    """Real-time bidirectional WebSocket voice assistant."""
    await ws.accept()

    # 1. Authenticate connection
    user_id: Optional[int] = None
    query_param = ws.query_params.get("ticket") or ws.query_params.get("token")
    if query_param:
        user_id = _authenticate_ws_token(query_param)

    if user_id is None:
        # Wait up to 5 seconds for first auth frame: {"type": "auth", "token": "..."}
        try:
            init_msg = await asyncio.wait_for(ws.receive_text(), timeout=5.0)
            data = json.loads(init_msg)
            if data.get("type") == "auth":
                user_id = _authenticate_ws_token(data.get("ticket") or data.get("token") or "")
        except Exception:
            user_id = None

    if user_id is None:
        await ws.send_text(json.dumps({"type": "error", "message": "Authentication failed: invalid or expired token"}))
        await ws.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    # Notify client that auth succeeded and connection is ready
    await ws.send_text(json.dumps({
        "type": "ready",
        "user_id": user_id,
        "message": "AssureAI Real-Time Voice Engine Connected"
    }))

    recognizer = recognize_stream()
    conversation_id: Optional[int] = None
    processing_task: Optional[asyncio.Task] = None
    last_vad_send = 0.0
    last_assistant_spoken: str = ""

    async def process_utterance(utterance_text: str):
        """Run AI agent query and synthesize speech in background thread."""
        nonlocal conversation_id, last_assistant_spoken
        clean_text = utterance_text.strip()
        # Ignore empty or tiny noise artifacts (e.g. ambient pops, coughs, single letters)
        if not clean_text or len(clean_text) < 3 or clean_text.lower() in ("um", "uh", "ah", "the", "a", "so"):
            await ws.send_text(json.dumps({"type": "state", "state": "listening"}))
            return

        # Server-side acoustic echo filter: discard if client mic picked up assistant's own recent answer
        if last_assistant_spoken:
            import re
            norm_in = re.sub(r"[^a-zA-Z0-9 ]", "", clean_text.lower()).strip()
            norm_prev = re.sub(r"[^a-zA-Z0-9 ]", "", last_assistant_spoken.lower()).strip()
            if norm_in and len(norm_in) > 6:
                if norm_in in norm_prev or (len(norm_in) > 20 and norm_prev in norm_in):
                    logger.warning("Dropped acoustic echo matching last assistant speech: %s", clean_text)
                    await ws.send_text(json.dumps({"type": "state", "state": "listening"}))
                    return

        try:
            # 1. Send recognized transcript
            await ws.send_text(json.dumps({
                "type": "transcript",
                "role": "user",
                "text": clean_text,
                "is_final": True
            }))

            # 2. Stage: Reading tool & database
            await ws.send_text(json.dumps({
                "type": "stage",
                "stage": "reading_tool",
                "detail": "Reading insurance database tools & policy terms..."
            }))
            await ws.send_text(json.dumps({"type": "state", "state": "thinking"}))

            # 3. Run full insurance AI agent (LLM + tools + RAG + conversation memory)
            result = await asyncio.to_thread(
                run_agent_query,
                clean_text,
                user_id=user_id,
                conversation_id=conversation_id,
                fast_mode=False,
            )

            if result.get("conversation_id"):
                conversation_id = result["conversation_id"]

            reply_text = result.get("reply", "")
            spoken_text = result.get("spoken_reply") or reply_text
            last_assistant_spoken = spoken_text

            # Stage: Synthesizing voice response
            await ws.send_text(json.dumps({
                "type": "stage",
                "stage": "synthesizing",
                "detail": "Synthesizing natural voice answer..."
            }))

            # 4. Send structured response text
            await ws.send_text(json.dumps({
                "type": "response",
                "role": "assistant",
                "text": reply_text,
                "spoken_text": spoken_text,
                "conversation_id": conversation_id,
                "citations": result.get("citations", []),
                "recommendation_card": result.get("recommendation_card"),
            }))

            # 5. Synthesize speech audio in thread pool
            await ws.send_text(json.dumps({"type": "state", "state": "speaking"}))
            wav_bytes = await asyncio.to_thread(synthesize_to_wav, spoken_text)

            # Send audio payload as base64 in JSON event
            b64_audio = base64.b64encode(wav_bytes).decode("ascii")
            await ws.send_text(json.dumps({
                "type": "audio",
                "audio_base64": b64_audio,
                "format": "audio/wav",
                "sample_rate": 44100,
            }))

        except asyncio.CancelledError:
            logger.info("Voice processing task was cancelled.")
        except Exception as exc:
            logger.exception("Error during voice turn processing: %s", exc)
            await ws.send_text(json.dumps({
                "type": "error",
                "message": "I encountered an error processing your query. Please try again."
            }))
            await ws.send_text(json.dumps({"type": "state", "state": "listening"}))

    try:
        while True:
            msg = await ws.receive()
            if msg.get("type") == "websocket.disconnect":
                break

            # A) Binary audio frame (continuous mic stream)
            if "bytes" in msg and msg["bytes"]:
                chunk = msg["bytes"]
                rms, is_speaking = recognizer.feed(chunk)

                # Send throttled VAD event (at most 5 times a second)
                now = asyncio.get_event_loop().time()
                if now - last_vad_send > 0.2:
                    last_vad_send = now
                    normalized_energy = min(rms / 4000.0, 1.0)
                    await ws.send_text(json.dumps({
                        "type": "vad",
                        "energy": round(normalized_energy, 3),
                        "speaking": is_speaking
                    }))

                # Note: Speech recognition is performed natively and reliably in the browser
                # via SpeechRecognition API (which has zero network DNS latency and exact accuracy).
                # We avoid calling recognize_google on raw PCM background noise chunks here.

            # B) Text / JSON control frames
            elif "text" in msg and msg["text"]:
                try:
                    payload = json.loads(msg["text"])
                    p_type = payload.get("type")

                    if p_type in ("commit_text", "query"):
                        # User spoke (via browser speech recognition) or clicked a prompt chip
                        text_val = payload.get("text", "").strip()
                        if text_val and (processing_task is None or processing_task.done()):
                            processing_task = asyncio.create_task(process_utterance(text_val))

                    elif p_type == "commit":
                        # If commit includes text payload, use it
                        text_val = payload.get("text", "").strip()
                        if text_val and (processing_task is None or processing_task.done()):
                            processing_task = asyncio.create_task(process_utterance(text_val))

                    elif p_type == "interrupt":
                        # User interrupted assistant playback
                        if processing_task and not processing_task.done():
                            processing_task.cancel()
                        recognizer.reset()
                        last_assistant_spoken = ""
                        await ws.send_text(json.dumps({"type": "state", "state": "listening"}))

                    elif p_type == "start":
                        if payload.get("conversation_id"):
                            conversation_id = int(payload["conversation_id"])

                    elif p_type == "playback_done":
                        await ws.send_text(json.dumps({"type": "state", "state": "listening"}))

                    elif p_type == "ping":
                        await ws.send_text(json.dumps({"type": "pong"}))

                except json.JSONDecodeError:
                    pass

    except WebSocketDisconnect:
        logger.info("Voice WebSocket disconnected for user %s", user_id)
    except Exception as exc:
        logger.warning("Voice WebSocket exception: %s", exc)
    finally:
        if processing_task and not processing_task.done():
            processing_task.cancel()
        recognizer.close()
