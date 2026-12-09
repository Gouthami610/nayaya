import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Languages,
  Loader2,
  Mic,
  PhoneCall,
  Radio,
  Square,
  Volume2,
} from 'lucide-react';
import { SupportedLang } from '../data/legalCorpus';
import { LANGUAGE_OPTIONS } from '../lib/i18n';

interface LiveVoiceStudioProps {
  defaultLang: SupportedLang;
}

type LiveMode = 'voice' | 'translate';

interface TranscriptEntry {
  id: string;
  speaker: 'user' | 'assistant';
  text: string;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export const LiveVoiceStudio: React.FC<LiveVoiceStudioProps> = ({ defaultLang }) => {
  const [mode, setMode] = useState<LiveMode>('voice');
  const [targetLang, setTargetLang] = useState<SupportedLang>(defaultLang);
  const [status, setStatus] = useState<'idle' | 'connecting' | 'live'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [transcripts, setTranscripts] = useState<TranscriptEntry[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activePlaybackNodesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  useEffect(() => {
    setTargetLang(defaultLang);
  }, [defaultLang]);

  const stopPlaybackQueue = () => {
    for (const node of activePlaybackNodesRef.current) {
      try {
        node.stop();
      } catch {
        // Ignore already stopped audio nodes
      }
    }
    activePlaybackNodesRef.current.clear();
    if (outputAudioCtxRef.current) {
      nextStartTimeRef.current = outputAudioCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  };

  const cleanupSession = () => {
    stopPlaybackQueue();

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {
        // Ignore disconnect failure
      }
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }

    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {
        // Ignore
      }
      sourceNodeRef.current = null;
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }

    if (inputAudioCtxRef.current) {
      inputAudioCtxRef.current.close().catch(() => {});
      inputAudioCtxRef.current = null;
    }

    if (outputAudioCtxRef.current) {
      outputAudioCtxRef.current.close().catch(() => {});
      outputAudioCtxRef.current = null;
    }

    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING) {
          wsRef.current.close();
        }
      } catch {
        // Ignore close failure
      }
      wsRef.current = null;
    }

    setStatus('idle');
  };

  useEffect(() => {
    return () => {
      cleanupSession();
    };
  }, []);

  const appendTranscript = (speaker: 'user' | 'assistant', chunk: string) => {
    const clean = chunk;
    if (!clean.trim()) return;
    setTranscripts((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.speaker === speaker) {
        const updated = [...prev];
        updated[updated.length - 1] = {
          ...last,
          text: `${last.text}${last.text.endsWith(' ') || clean.startsWith(' ') ? '' : ' '}${clean}`.trim(),
        };
        return updated;
      }
      return [...prev, { id: `tr_${Date.now()}_${Math.random()}`, speaker, text: clean.trim() }];
    });
  };

  const schedulePcmPlayback = (base64Pcm24k: string) => {
    const ctx = outputAudioCtxRef.current;
    if (!ctx) return;

    const pcmBytes = base64ToUint8Array(base64Pcm24k);
    const sampleCount = Math.floor(pcmBytes.byteLength / 2);
    if (sampleCount <= 0) return;

    const view = new DataView(pcmBytes.buffer, pcmBytes.byteOffset, pcmBytes.byteLength);
    const float32 = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i++) {
      float32[i] = view.getInt16(i * 2, true) / 32768;
    }

    const audioBuffer = ctx.createBuffer(1, sampleCount, 24000);
    audioBuffer.copyToChannel(float32, 0);

    const srcNode = ctx.createBufferSource();
    srcNode.buffer = audioBuffer;
    srcNode.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now, nextStartTimeRef.current);
    srcNode.start(startAt);
    nextStartTimeRef.current = startAt + audioBuffer.duration;

    activePlaybackNodesRef.current.add(srcNode);
    srcNode.onended = () => {
      activePlaybackNodesRef.current.delete(srcNode);
    };
  };

  const handleStartSession = async () => {
    if (status !== 'idle') return;
    setErrorMsg(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Your browser does not support live microphone capture.');
      return;
    }

    setStatus('connecting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      mediaStreamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputAudioCtxRef.current = inputCtx;
      outputAudioCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      if (inputCtx.state === 'suspended') await inputCtx.resume();
      if (outputCtx.state === 'suspended') await outputCtx.resume();

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const endpointPath = mode === 'translate' ? '/ws/live-translate' : '/ws/live-voice';
      const wsUrl = `${protocol}//${window.location.host}${endpointPath}?lang=${encodeURIComponent(targetLang)}`;

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            ready?: boolean;
            inputTranscript?: string;
            outputTranscript?: string;
            audio?: string;
            interrupted?: boolean;
            error?: string;
          };

          if (msg.error) {
            setErrorMsg(msg.error);
            cleanupSession();
            return;
          }

          if (msg.ready) {
            setStatus('live');
            const source = inputCtx.createMediaStreamSource(stream);
            const processor = inputCtx.createScriptProcessor(4096, 1, 1);
            sourceNodeRef.current = source;
            processorRef.current = processor;

            processor.onaudioprocess = (ev) => {
              const activeWs = wsRef.current;
              if (!activeWs || activeWs.readyState !== WebSocket.OPEN) return;
              const floatData = ev.inputBuffer.getChannelData(0);
              const pcmBuffer = new ArrayBuffer(floatData.length * 2);
              const view = new DataView(pcmBuffer);
              for (let i = 0; i < floatData.length; i++) {
                const s = Math.max(-1, Math.min(1, floatData[i]));
                view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
              }
              activeWs.send(JSON.stringify({ audio: arrayBufferToBase64(pcmBuffer) }));
            };

            source.connect(processor);
            processor.connect(inputCtx.destination);
          }

          if (msg.interrupted) {
            stopPlaybackQueue();
          }

          if (msg.inputTranscript) {
            appendTranscript('user', msg.inputTranscript);
          }

          if (msg.outputTranscript) {
            appendTranscript('assistant', msg.outputTranscript);
          }

          if (msg.audio) {
            schedulePcmPlayback(msg.audio);
          }
        } catch {
          // Ignore malformed control packet
        }
      };

      ws.onerror = () => {
        setErrorMsg('Live voice WebSocket connection failed. Please try again.');
        cleanupSession();
      };

      ws.onclose = () => {
        cleanupSession();
      };
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Microphone permission was denied or unavailable.'
      );
      cleanupSession();
    }
  };

  return (
    <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 pb-4">
        <div>
          <h3 className="font-serif text-xl font-semibold text-zinc-950">
            Real-Time Voice Legal Conversation & Live Translator
          </h3>
          <p className="text-xs text-zinc-600 mt-1">
            Speak naturally using your microphone for two-way spoken Indian legal information or instant speech-to-speech translation.
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FAF8F5] border border-stone-200 text-xs font-medium text-blue-950 shrink-0">
          <PhoneCall className="w-3.5 h-3.5" />
          <span>Emergency: 112 · Women: 181 · Legal Aid: 15100</span>
        </div>
      </div>

      {/* Mode Selection */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          type="button"
          disabled={status !== 'idle'}
          onClick={() => setMode('voice')}
          className={`text-left p-4 rounded-xl border transition-colors cursor-pointer disabled:opacity-60 ${
            mode === 'voice'
              ? 'border-blue-950 bg-blue-950/5'
              : 'border-stone-200 bg-[#FAF8F5] hover:border-stone-300'
          }`}
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950">
            <Volume2 className="w-4 h-4 text-blue-900" />
            <span>Live Voice Legal Dialogue</span>
          </div>
          <p className="text-xs text-zinc-600 mt-1 leading-relaxed">
            Have a hands-free spoken legal rights conversation in simple language (PWDVA, Dowry Law, Maintenance, Zero FIR, NALSA).
          </p>
        </button>

        <button
          type="button"
          disabled={status !== 'idle'}
          onClick={() => setMode('translate')}
          className={`text-left p-4 rounded-xl border transition-colors cursor-pointer disabled:opacity-60 ${
            mode === 'translate'
              ? 'border-blue-950 bg-blue-950/5'
              : 'border-stone-200 bg-[#FAF8F5] hover:border-stone-300'
          }`}
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-zinc-950">
            <Languages className="w-4 h-4 text-blue-900" />
            <span>Live Speech-to-Speech Translator</span>
          </div>
          <p className="text-xs text-zinc-600 mt-1 leading-relaxed">
            Speak in your language and hear real-time spoken translation in your chosen target language (useful at clinics, desks, or with counselors).
          </p>
        </button>
      </div>

      {/* Language & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 bg-[#FAF8F5] border border-stone-200 rounded-xl p-4">
        <div className="flex-1 max-w-xs">
          <label htmlFor="live-target-lang" className="block text-xs font-semibold text-zinc-700 mb-1.5">
            {mode === 'voice' ? 'Spoken Assistant Language' : 'Target Output Translation Language'}
          </label>
          <select
            id="live-target-lang"
            disabled={status !== 'idle'}
            value={targetLang}
            onChange={(e) => setTargetLang(e.target.value as SupportedLang)}
            className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-stone-300 bg-white text-sm text-zinc-900 disabled:opacity-60"
          >
            {LANGUAGE_OPTIONS.map((l) => (
              <option key={l.code} value={l.code}>
                {l.nativeLabel} ({l.label})
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {status === 'idle' ? (
            <button
              type="button"
              onClick={handleStartSession}
              className="min-h-[46px] inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-950 text-white text-sm font-semibold hover:bg-blue-900 transition-colors cursor-pointer"
            >
              <Mic className="w-4 h-4" />
              <span>
                {mode === 'voice' ? 'Start Live Voice Session' : 'Start Live Translator'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={cleanupSession}
              className="min-h-[46px] inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-red-700 text-white text-sm font-semibold hover:bg-red-800 transition-colors cursor-pointer"
            >
              <Square className="w-4 h-4 fill-current" />
              <span>Stop Live Session</span>
            </button>
          )}

          {transcripts.length > 0 && status === 'idle' && (
            <button
              type="button"
              onClick={() => setTranscripts([])}
              className="min-h-[44px] px-4 py-2 rounded-lg border border-stone-300 bg-white text-xs font-medium text-zinc-700 hover:bg-stone-100 cursor-pointer"
            >
              Clear Transcript
            </button>
          )}
        </div>
      </div>

      {/* Connection Banner */}
      {status === 'connecting' && (
        <div className="p-3.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-950 flex items-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Connecting microphone and opening real-time audio stream...</span>
        </div>
      )}

      {status === 'live' && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-center gap-2">
          <Radio className="w-4 h-4 text-emerald-700 animate-pulse" />
          <span>
            <strong>Microphone Live:</strong> Speak clearly now. You can interrupt the voice assistant anytime by speaking, or press Stop when done.
          </span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Live Transcripts */}
      <div className="space-y-3">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          Live Spoken Transcript
        </h4>
        {transcripts.length === 0 ? (
          <div className="rounded-xl border border-stone-200 bg-[#FAF8F5] p-6 text-center text-xs text-zinc-600">
            Press “Start Live Voice Session” above and speak in Telugu, Hindi, Kannada, or English. Written transcripts of both sides will appear here automatically.
          </div>
        ) : (
          <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
            {transcripts.map((entry) => (
              <div
                key={entry.id}
                className={`p-4 rounded-xl border text-sm ${
                  entry.speaker === 'user'
                    ? 'bg-[#F3EFE9] border-stone-200 text-zinc-950'
                    : 'bg-white border-stone-200 text-zinc-900'
                }`}
              >
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-1">
                  {entry.speaker === 'user'
                    ? 'You Spoke'
                    : mode === 'voice'
                    ? 'NyayaSahaya Spoken Guidance'
                    : 'Translated Speech'}
                </p>
                <p className="leading-relaxed">{entry.text}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
