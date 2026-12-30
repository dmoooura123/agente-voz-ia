"use client";

import { useState, useRef, useCallback } from "react";

type CallStatus = "idle" | "connecting" | "active" | "ended" | "error";

export default function Home() {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [company, setCompany] = useState("");
  const [pain, setPain] = useState("");
  const [status, setStatus] = useState<CallStatus>("idle");
  const [error, setError] = useState("");
  const [duration, setDuration] = useState(0);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const sessionIdRef = useRef<string>("");
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef<number>(0);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const HARD_TIMEOUT = 420_000;
  const IDLE_TIMEOUT = 300_000;

  const cleanup = useCallback(async (sendEnd = true) => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);

    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }

    if (audioRef.current) {
      audioRef.current.srcObject = null;
    }

    const elapsed = startTimeRef.current
      ? Math.round((Date.now() - startTimeRef.current) / 1000)
      : 0;

    if (sendEnd && sessionIdRef.current) {
      try {
        await fetch("/api/voice-end", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: sessionIdRef.current,
            duration: elapsed,
          }),
        });
      } catch (e) {
        console.error("Erro ao encerrar sessão:", e);
      }
    }

    setStatus("ended");
  }, []);

  const resetIdleTimer = useCallback(() => {
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(() => {
      console.log("Idle timeout — encerrando");
      cleanup();
    }, IDLE_TIMEOUT);
  }, [cleanup]);

  const startCall = async () => {
    if (!name.trim() || !phone.trim()) {
      setError("Preencha seu nome e telefone.");
      return;
    }

    setError("");
    setStatus("connecting");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      const pc = new RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
      });
      pcRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.ontrack = (event) => {
        if (!audioRef.current) {
          audioRef.current = new Audio();
          audioRef.current.autoplay = true;
        }
        audioRef.current.srcObject = event.streams[0];
        resetIdleTimer();
      };

      pc.oniceconnectionstatechange = () => {
        if (
          pc.iceConnectionState === "disconnected" ||
          pc.iceConnectionState === "failed"
        ) {
          cleanup();
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const response = await fetch("/api/voice-session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sdpOffer: offer.sdp,
          name: name.trim(),
          phone: phone.trim(),
          company: company.trim() || undefined,
          pain: pain.trim() || undefined,
        }),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({ error: "Erro desconhecido" }));
        throw new Error(err.error || `HTTP ${response.status}`);
      }

      const sdpAnswer = await response.text();
      sessionIdRef.current = response.headers.get("X-Session-Id") || "";

      await pc.setRemoteDescription({
        type: "answer",
        sdp: sdpAnswer,
      });

      setStatus("active");
      startTimeRef.current = Date.now();

      timerRef.current = setInterval(() => {
        setDuration(Math.round((Date.now() - startTimeRef.current) / 1000));
      }, 1000);

      setTimeout(() => {
        console.log("Hard timeout — encerrando");
        cleanup();
      }, HARD_TIMEOUT);

      resetIdleTimer();
    } catch (err) {
      console.error("Erro ao iniciar chamada:", err);
      setError(err instanceof Error ? err.message : "Erro ao conectar");
      setStatus("error");
      cleanup(false);
    }
  };

  const endCall = () => cleanup();

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  return (
    <main className="min-h-screen bg-gradient-to-b from-gray-900 to-gray-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-gray-800 rounded-2xl shadow-2xl p-8">
        <h1 className="text-2xl font-bold text-white text-center mb-2">
          Fale com nosso Assistente
        </h1>
        <p className="text-gray-400 text-center text-sm mb-6">
          Preencha seus dados e clique para iniciar uma conversa por voz com nossa IA.
        </p>

        {status === "idle" || status === "error" ? (
          <div className="space-y-4">
            <div>
              <label className="block text-sm text-gray-300 mb-1">Nome *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Seu nome"
                className="w-full px-4 py-2 rounded-lg bg-gray-700 text-white border border-gray-600 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-300 mb-1">
                Telefone/WhatsApp *
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="(11) 99999-9999"
                className="w-full px-4 py-2 rounded-lg bg-gray-700 text-white border border-gray-600 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-300 mb-1">Empresa</label>
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="Nome da empresa (opcional)"
                className="w-full px-4 py-2 rounded-lg bg-gray-700 text-white border border-gray-600 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-300 mb-1">
                Qual sua maior dor?
              </label>
              <input
                type="text"
                value={pain}
                onChange={(e) => setPain(e.target.value)}
                placeholder="Ex.: preciso de mais clientes (opcional)"
                className="w-full px-4 py-2 rounded-lg bg-gray-700 text-white border border-gray-600 focus:border-blue-500 focus:outline-none"
              />
            </div>

            {error && (
              <p className="text-red-400 text-sm text-center">{error}</p>
            )}

            <button
              onClick={startCall}
              className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg transition-colors flex items-center justify-center gap-2"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-5 w-5"
                viewBox="0 0 20 20"
                fill="currentColor"
              >
                <path
                  fillRule="evenodd"
                  d="M7 4a3 3 0 016 0v4a3 3 0 11-6 0V4zm4 10.93A7.001 7.001 0 0017 8a1 1 0 10-2 0A5 5 0 015 8a1 1 0 00-2 0 7.001 7.001 0 006 6.93V17H6a1 1 0 100 2h8a1 1 0 100-2h-3v-2.07z"
                  clipRule="evenodd"
                />
              </svg>
              Falar com a IA
            </button>
          </div>
        ) : status === "connecting" ? (
          <div className="text-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mx-auto mb-4" />
            <p className="text-gray-300">Conectando...</p>
          </div>
        ) : status === "active" ? (
          <div className="text-center py-8 space-y-6">
            <div className="relative mx-auto w-24 h-24">
              <div className="absolute inset-0 bg-green-500/20 rounded-full animate-ping" />
              <div className="relative bg-green-500 rounded-full w-24 h-24 flex items-center justify-center">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  className="h-10 w-10 text-white"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                >
                  <path
                    fillRule="evenodd"
                    d="M7 4a3 3 0 016 0v4a3 3 0 11-6 0V4zm4 10.93A7.001 7.001 0 0017 8a1 1 0 10-2 0A5 5 0 015 8a1 1 0 00-2 0 7.001 7.001 0 006 6.93V17H6a1 1 0 100 2h8a1 1 0 100-2h-3v-2.07z"
                    clipRule="evenodd"
                  />
                </svg>
              </div>
            </div>
            <div>
              <p className="text-green-400 font-semibold text-lg">
                Chamada ativa
              </p>
              <p className="text-gray-400 text-2xl font-mono mt-1">
                {formatTime(duration)}
              </p>
            </div>
            <button
              onClick={endCall}
              className="px-8 py-3 bg-red-600 hover:bg-red-700 text-white font-semibold rounded-lg transition-colors"
            >
              Encerrar chamada
            </button>
          </div>
        ) : (
          <div className="text-center py-12 space-y-4">
            <div className="text-green-400 text-5xl">&#10003;</div>
            <p className="text-gray-300">Chamada encerrada</p>
            <p className="text-gray-500 text-sm">
              Duração: {formatTime(duration)}
            </p>
            <button
              onClick={() => {
                setStatus("idle");
                setDuration(0);
              }}
              className="px-6 py-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg transition-colors"
            >
              Nova chamada
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
