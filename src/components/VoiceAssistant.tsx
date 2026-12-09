import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Pause, Play, Square, Volume2, AlertCircle, Loader2 } from 'lucide-react';
import { SupportedLang } from '../data/legalCorpus';
import { LANGUAGE_OPTIONS } from '../lib/i18n';
import { apiClient, extractApiErrorMessage } from '../lib/apiClient';

interface VoiceInputProps {
  language: SupportedLang;
  onTranscriptReady: (text: string) => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionInstanceLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export const VoiceInputControl: React.FC<VoiceInputProps> = ({ language, onTranscriptReady }) => {
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const speechAvailable = typeof window !== 'undefined' && Boolean(getSpeechRecognitionCtor());
  const mediaRecorderAvailable =
    typeof window !== 'undefined' && typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined';

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore cleanup
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const bcp47 = LANGUAGE_OPTIONS.find((l) => l.code === language)?.bcp47 || 'en-IN';

  const startRecordingFallback = async () => {
    setVoiceError(null);
    setStatusNote(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size < 200) {
          setVoiceError('No clear audio was captured. Please try again or type your question.');
          return;
        }
        setIsTranscribing(true);
        try {
          const form = new FormData();
          form.append('audio', blob, 'question.webm');
          form.append('language', bcp47);
          const { data } = await apiClient.post<{ transcript: string }>('/voice/transcribe', form);
          if (data.transcript) {
            onTranscriptReady(data.transcript);
            setStatusNote('Speech recognized. Review or edit the text below before sending.');
          } else {
            setVoiceError('Could not detect speech in the recording. Please type your question.');
          }
        } catch (err) {
          setVoiceError(extractApiErrorMessage(err, 'Audio transcription failed. Please type your question instead.'));
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsListening(true);
      setStatusNote(`Recording in ${bcp47}. Tap Stop when finished speaking.`);
    } catch {
      setVoiceError('Microphone permission was denied or unavailable. You can type your question in the box below.');
    }
  };

  const handleToggleListening = () => {
    setVoiceError(null);
    if (isListening) {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      setIsListening(false);
      return;
    }

    const SpeechCtor = getSpeechRecognitionCtor();
    if (SpeechCtor) {
      try {
        const rec = new SpeechCtor();
        rec.lang = bcp47;
        rec.continuous = true;
        rec.interimResults = true;
        let finalBuffer = '';

        rec.onresult = (event) => {
          let interim = '';
          for (let i = event.resultIndex; i < event.results.length; i++) {
            const txt = event.results[i][0].transcript;
            if (event.results[i].isFinal) {
              finalBuffer += `${txt} `;
            } else {
              interim += txt;
            }
          }
          const combined = `${finalBuffer}${interim}`.trim();
          if (combined) {
            onTranscriptReady(combined);
          }
        };

        rec.onerror = (ev) => {
          setIsListening(false);
          if (ev.error === 'not-allowed') {
            setVoiceError('Microphone access was blocked by the browser. Please allow microphone access or type your question.');
          } else if (mediaRecorderAvailable) {
            setVoiceError(`Browser speech recognition unavailable (${ev.error || 'error'}). Switching to audio recording fallback.`);
            void startRecordingFallback();
          } else {
            setVoiceError('Speech recognition failed. Please type your question directly.');
          }
        };

        rec.onend = () => {
          setIsListening(false);
          setStatusNote('Speech captured. You can edit the text before submitting.');
        };

        recognitionRef.current = rec;
        rec.start();
        setIsListening(true);
        setStatusNote(`Listening in ${bcp47}... Speak clearly, then press Stop.`);
        return;
      } catch {
        // Fall through to MediaRecorder fallback
      }
    }

    if (mediaRecorderAvailable) {
      void startRecordingFallback();
    } else {
      setVoiceError('Your browser does not support voice input. Please use the text box below to type your question.');
    }
  };

  if (!speechAvailable && !mediaRecorderAvailable) {
    return (
      <div className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
        <AlertCircle className="w-4 h-4 shrink-0" />
        <span>Voice input is not supported in this browser. Please type your legal question below.</span>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={handleToggleListening}
          disabled={isTranscribing}
          className={`min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
            isListening
              ? 'bg-red-700 text-white hover:bg-red-800'
              : 'bg-blue-950 text-white hover:bg-blue-900'
          } disabled:opacity-60`}
        >
          {isTranscribing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              Transcribing Audio...
            </>
          ) : isListening ? (
            <>
              <MicOff className="w-4 h-4" />
              Stop Listening
            </>
          ) : (
            <>
              <Mic className="w-4 h-4" />
              Speak Question ({LANGUAGE_OPTIONS.find((l) => l.code === language)?.nativeLabel})
            </>
          )}
        </button>

        {statusNote && !voiceError && (
          <span className="text-xs text-zinc-600">{statusNote}</span>
        )}
      </div>

      {voiceError && (
        <div className="flex items-start gap-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{voiceError}</span>
        </div>
      )}
    </div>
  );
};

interface VoiceOutputProps {
  text: string;
  language: SupportedLang;
}

export const VoiceOutputControl: React.FC<VoiceOutputProps> = ({ text, language }) => {
  const [playbackState, setPlaybackState] = useState<'idle' | 'playing' | 'paused' | 'loading'>('idle');
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState<string>('auto');
  const [ttsError, setTtsError] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const bcp47 = LANGUAGE_OPTIONS.find((l) => l.code === language)?.bcp47 || 'en-IN';
  const langPrefix = language;
  const synthAvailable = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    if (!synthAvailable) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.cancel();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, [synthAvailable]);

  const matchingVoices = voices.filter((v) => v.lang.toLowerCase().startsWith(langPrefix));

  const handlePlay = async () => {
    setTtsError(null);

    if (playbackState === 'paused') {
      if (audioRef.current) {
        await audioRef.current.play();
        setPlaybackState('playing');
        return;
      }
      if (synthAvailable && window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
        setPlaybackState('playing');
        return;
      }
    }

    handleStop();

    // Prefer native browser speechSynthesis if matching regional voice is available and user didn't pick server TTS
    const chosenVoice =
      selectedVoiceURI !== 'server-gemini'
        ? matchingVoices.find((v) => v.voiceURI === selectedVoiceURI) || matchingVoices[0]
        : undefined;

    if (synthAvailable && chosenVoice && selectedVoiceURI !== 'server-gemini') {
      const utter = new SpeechSynthesisUtterance(text);
      utter.voice = chosenVoice;
      utter.lang = chosenVoice.lang || bcp47;
      utter.rate = 0.95;
      utter.onend = () => setPlaybackState('idle');
      utter.onerror = () => {
        setPlaybackState('idle');
        setTtsError('Browser speech playback stopped. Try switching to Cloud Voice.');
      };
      window.speechSynthesis.speak(utter);
      setPlaybackState('playing');
      return;
    }

    // Server-side Gemini TTS fallback for crisp Telugu/Hindi/Kannada/English voice
    setPlaybackState('loading');
    try {
      const { data } = await apiClient.post<{ audioBase64: string; mimeType: string }>('/voice/tts', {
        text,
        lang: language,
      });
      const audio = new Audio(`data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`);
      audioRef.current = audio;
      audio.onended = () => setPlaybackState('idle');
      audio.onerror = () => {
        setPlaybackState('idle');
        setTtsError('Unable to play generated audio on this device.');
      };
      await audio.play();
      setPlaybackState('playing');
    } catch (err) {
      setPlaybackState('idle');
      setTtsError(extractApiErrorMessage(err, 'Speech output is unavailable right now.'));
    }
  };

  const handlePause = () => {
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
      setPlaybackState('paused');
      return;
    }
    if (synthAvailable && window.speechSynthesis.speaking) {
      window.speechSynthesis.pause();
      setPlaybackState('paused');
    }
  };

  const handleStop = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (synthAvailable) {
      window.speechSynthesis.cancel();
    }
    setPlaybackState('idle');
  };

  return (
    <div className="flex flex-col gap-2 pt-2 border-t border-stone-200">
      <div className="flex flex-wrap items-center gap-2">
        <Volume2 className="w-4 h-4 text-blue-900 shrink-0" />
        <span className="text-xs font-medium text-zinc-700 mr-1">Listen to answer:</span>

        {(playbackState === 'idle' || playbackState === 'paused' || playbackState === 'loading') && (
          <button
            type="button"
            onClick={handlePlay}
            disabled={playbackState === 'loading'}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-blue-950 text-white text-xs font-medium hover:bg-blue-900 transition-colors cursor-pointer disabled:opacity-60"
          >
            {playbackState === 'loading' ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Preparing Audio...
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                {playbackState === 'paused' ? 'Resume' : 'Play'}
              </>
            )}
          </button>
        )}

        {playbackState === 'playing' && (
          <button
            type="button"
            onClick={handlePause}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-stone-200 text-zinc-900 text-xs font-medium hover:bg-stone-300 transition-colors cursor-pointer"
          >
            <Pause className="w-3.5 h-3.5" />
            Pause
          </button>
        )}

        {(playbackState === 'playing' || playbackState === 'paused') && (
          <button
            type="button"
            onClick={handleStop}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-stone-300 bg-white text-zinc-800 text-xs font-medium hover:bg-stone-100 transition-colors cursor-pointer"
          >
            <Square className="w-3 h-3" />
            Stop
          </button>
        )}

        <select
          aria-label="Select voice"
          value={selectedVoiceURI}
          onChange={(e) => setSelectedVoiceURI(e.target.value)}
          className="min-h-[36px] px-2.5 py-1 rounded-md border border-stone-300 bg-white text-xs text-zinc-700"
        >
          <option value="auto">Auto Voice ({bcp47})</option>
          {matchingVoices.map((v) => (
            <option key={v.voiceURI} value={v.voiceURI}>
              {v.name}
            </option>
          ))}
          <option value="server-gemini">Natural Cloud Voice ({language.toUpperCase()})</option>
        </select>
      </div>

      {ttsError && (
        <p className="text-xs text-red-700 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          {ttsError}
        </p>
      )}
    </div>
  );
};
