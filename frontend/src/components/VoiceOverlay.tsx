
import React, { useCallback, useEffect, useRef, useState } from "react";

type VoiceStatus =
  | "disconnected"
  | "connecting"
  | "connected"
  | "listening"
  | "error";

const VoiceOverlay: React.FC<{ onClose?: () => void }> = ({
  onClose,
}) => {
  const [status, setStatus] = useState<VoiceStatus>("disconnected");
  const [error, setError] = useState("");
  const [micEnabled, setMicEnabled] = useState(false);
  const [receivedFrames, setReceivedFrames] = useState(0);

  const socketRef = useRef<WebSocket | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const audioContextRef = useRef<AudioContext | null>(null);
  const mountedRef = useRef(true);

  // Replace this with your existing token getter if it differs.
  const getToken = () => {
    return (
      localStorage.getItem("access_token") ||
      localStorage.getItem("token") ||
      ""
    );
  };

  const getWebSocketUrl = () => {
    const apiUrl =
      import.meta.env.VITE_API_BASE_URL || "http://localhost:8000";

    const wsUrl = apiUrl
      .replace(/^https:/, "wss:")
      .replace(/^http:/, "ws:")
      .replace(/\/$/, "");

    return `${wsUrl}/voice/ws`;
  };

  // Stop microphone and recorder.
  const stopMicrophone = useCallback(() => {
    if (recorderRef.current) {
      if (recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      recorderRef.current = null;
    }

    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;

    setMicEnabled(false);
  }, []);

  // Close WebSocket.
  const disconnect = useCallback(() => {
    stopMicrophone();

    const socket = socketRef.current;

    if (socket) {
      socketRef.current = null;

      if (
        socket.readyState === WebSocket.OPEN ||
        socket.readyState === WebSocket.CONNECTING
      ) {
        socket.close(1000, "User disconnected");
      }
    }

    setStatus("disconnected");
  }, [stopMicrophone]);

  // Connect to FastAPI WebSocket.
  const connect = useCallback(async () => {
    try {
      setError("");
      setStatus("connecting");

      const token = getToken();

      if (!token) {
        throw new Error("JWT token not found. Please log in.");
      }

      // Browser WebSocket cannot set Authorization headers.
      // This URL requires the backend query-token authentication
      // adjustment explained below.
      const url =
        `${getWebSocketUrl()}?token=${encodeURIComponent(token)}`;

      const socket = new WebSocket(url);

      socket.binaryType = "arraybuffer";
      socketRef.current = socket;

      socket.onopen = () => {
        console.log("[Voice WS] Connected");

        if (mountedRef.current) {
          setStatus("connected");
        }
      };

      socket.onmessage = async (event) => {
        // Backend currently sends binary audio frames.
        if (event.data instanceof ArrayBuffer) {
          console.log(
            "[Voice WS] Received audio frame:",
            event.data.byteLength
          );

          if (mountedRef.current) {
            setReceivedFrames((count) => count + 1);
          }

          // The audio format and sample rate must be agreed with
          // the backend before decoding or playing these frames.
          return;
        }

        console.log("[Voice WS] Server message:", event.data);
      };

      socket.onerror = () => {
        console.error("[Voice WS] Connection error");

        if (mountedRef.current) {
          setError("WebSocket connection failed.");
          setStatus("error");
        }
      };

      socket.onclose = (event) => {
        console.log(
          "[Voice WS] Disconnected:",
          event.code,
          event.reason
        );

        if (mountedRef.current) {
          setStatus("disconnected");
          setMicEnabled(false);
        }

        socketRef.current = null;
      };
    } catch (err: any) {
      console.error(err);

      setError(err.message || "Unable to connect.");
      setStatus("error");
    }
  }, []);

  // Start streaming microphone audio.
  const startMicrophone = useCallback(async () => {
    try {
      setError("");

      let socket = socketRef.current;

      if (!socket || socket.readyState !== WebSocket.OPEN) {
        throw new Error("Connect to the voice server first.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported(
        "audio/webm;codecs=opus"
      )
        ? "audio/webm;codecs=opus"
        : "audio/webm";

      const recorder = new MediaRecorder(stream, {
        mimeType,
        audioBitsPerSecond: 64000,
      });

      recorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (!event.data || event.data.size === 0) return;

        const currentSocket = socketRef.current;

        if (currentSocket?.readyState === WebSocket.OPEN) {
          // Send binary audio to FastAPI.
          currentSocket.send(event.data);
        }
      };

      recorder.onerror = (event) => {
        console.error("[Voice Recorder] Error:", event);
        setError("Microphone recording failed.");
      };

      // Send audio chunks every 250 milliseconds.
      recorder.start(250);

      setMicEnabled(true);
      setStatus("listening");

      console.log("[Voice] Microphone streaming started");
    } catch (err: any) {
      console.error(err);

      setError(err.message || "Could not access microphone.");
      setStatus("error");
    }
  }, []);

  const stopListening = useCallback(() => {
    stopMicrophone();

    if (socketRef.current?.readyState === WebSocket.OPEN) {
      setStatus("connected");
    }
  }, [stopMicrophone]);

  const handleClose = () => {
    disconnect();
    onClose?.();
  };

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      stopMicrophone();

      const socket = socketRef.current;
      socketRef.current = null;

      if (socket && socket.readyState < WebSocket.CLOSING) {
        socket.close(1000, "Component unmounted");
      }

      audioContextRef.current?.close();
    };
  }, [stopMicrophone]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-slate-900 p-6 text-white shadow-2xl">

        <div className="mb-6 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-semibold">
              Insurance Voice Assistant
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              Real-time microphone connection
            </p>
          </div>

          <button
            onClick={handleClose}
            className="rounded-lg px-3 py-2 text-slate-300 hover:bg-slate-800"
          >
            ✕
          </button>
        </div>

        <div className="mb-6 rounded-xl bg-slate-800 p-5 text-center">
          <div className="mb-3 text-4xl">
            {status === "listening" ? "🎙️" : "🔊"}
          </div>

          <p className="font-medium">
            {status === "connecting" && "Connecting to server..."}
            {status === "connected" && "Connected to voice server"}
            {status === "listening" && "Listening to your voice..."}
            {status === "disconnected" && "Disconnected"}
            {status === "error" && "Connection error"}
          </p>

          <p className="mt-2 text-xs text-slate-400">
            Status: {status}
          </p>
        </div>

        <div className="mb-5 grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-slate-800 p-3">
            <p className="text-xs text-slate-400">Microphone</p>
            <p className="mt-1 font-medium">
              {micEnabled ? "Active" : "Inactive"}
            </p>
          </div>

          <div className="rounded-xl bg-slate-800 p-3">
            <p className="text-xs text-slate-400">Audio frames received</p>
            <p className="mt-1 font-medium">{receivedFrames}</p>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded-lg bg-red-950 p-3 text-sm text-red-300">
            {error}
          </div>
        )}

        <div className="flex flex-wrap justify-center gap-3">
          {status === "disconnected" || status === "error" ? (
            <button
              onClick={connect}
              className="rounded-xl bg-blue-600 px-5 py-3 font-medium hover:bg-blue-700"
            >
              Connect
            </button>
          ) : null}

          {status === "connected" && !micEnabled && (
            <button
              onClick={startMicrophone}
              className="rounded-xl bg-green-600 px-5 py-3 font-medium hover:bg-green-700"
            >
              Start microphone
            </button>
          )}

          {micEnabled && (
            <button
              onClick={stopListening}
              className="rounded-xl bg-orange-600 px-5 py-3 font-medium hover:bg-orange-700"
            >
              Stop microphone
            </button>
          )}

          {status !== "disconnected" && (
            <button
              onClick={disconnect}
              className="rounded-xl bg-red-600 px-5 py-3 font-medium hover:bg-red-700"
            >
              Disconnect
            </button>
          )}
        </div>

        <p className="mt-5 text-center text-xs text-slate-500">
          Audio is streamed to your configured FastAPI voice endpoint.
        </p>
      </div>
    </div>
  );
};

export default VoiceOverlay;
