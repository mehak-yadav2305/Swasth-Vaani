import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExtractedReport, LanguageCode } from '../types/health.ts';

function float32ToPcm16Base64(float32: Float32Array): string {
  const pcm16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const clamped = Math.max(-1, Math.min(1, float32[i]));
    pcm16[i] = clamped < 0 ? clamped * 32768 : clamped * 32767;
  }
  const bytes = new Uint8Array(pcm16.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64Pcm16ToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const int16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) {
    float32[i] = int16[i] / 32768;
  }
  return float32;
}

export type LiveConnectionState = 'idle' | 'connecting' | 'active';

interface UseLiveVoiceOptions {
  language: LanguageCode;
  report: ExtractedReport | null;
  onInputTranscript: (deltaText: string) => void;
  onOutputTranscript: (deltaText: string) => void;
  onTurnComplete: () => void;
  onUnavailable?: (reason: string) => void;
}

export function useLiveVoice({
  language,
  report,
  onInputTranscript,
  onOutputTranscript,
  onTurnComplete,
  onUnavailable,
}: UseLiveVoiceOptions) {
  const [liveState, setLiveState] = useState<LiveConnectionState>('idle');
  const [isModelSpeaking, setIsModelSpeaking] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const isReadyRef = useRef(false);

  const languageRef = useRef(language);
  const reportRef = useRef(report);
  const onInputTranscriptRef = useRef(onInputTranscript);
  const onOutputTranscriptRef = useRef(onOutputTranscript);
  const onTurnCompleteRef = useRef(onTurnComplete);
  const onUnavailableRef = useRef(onUnavailable);

  useEffect(() => {
    languageRef.current = language;
  }, [language]);
  useEffect(() => {
    reportRef.current = report;
  }, [report]);
  useEffect(() => {
    onInputTranscriptRef.current = onInputTranscript;
  }, [onInputTranscript]);
  useEffect(() => {
    onOutputTranscriptRef.current = onOutputTranscript;
  }, [onOutputTranscript]);
  useEffect(() => {
    onTurnCompleteRef.current = onTurnComplete;
  }, [onTurnComplete]);
  useEffect(() => {
    onUnavailableRef.current = onUnavailable;
  }, [onUnavailable]);

  const stopOutputPlayback = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // Ignore already stopped sources
      }
    }
    activeSourcesRef.current.clear();
    nextStartTimeRef.current = 0;
    setIsModelSpeaking(false);
  }, []);

  const stopLiveSession = useCallback(() => {
    isReadyRef.current = false;
    stopOutputPlayback();

    if (processorRef.current) {
      processorRef.current.onaudioprocess = null;
      processorRef.current.disconnect();
      processorRef.current = null;
    }
    if (sourceNodeRef.current) {
      sourceNodeRef.current.disconnect();
      sourceNodeRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      void outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }

    setLiveState('idle');
  }, [stopOutputPlayback]);

  useEffect(() => {
    return () => {
      stopLiveSession();
    };
  }, [stopLiveSession]);

  const scheduleAudioChunk = useCallback((base64Pcm: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;

    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const float32 = base64Pcm16ToFloat32(base64Pcm);
    if (float32.length === 0) return;

    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.getChannelData(0).set(float32);

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now, nextStartTimeRef.current);
    src.start(startAt);
    nextStartTimeRef.current = startAt + buffer.duration;

    activeSourcesRef.current.add(src);
    setIsModelSpeaking(true);

    src.onended = () => {
      activeSourcesRef.current.delete(src);
      if (activeSourcesRef.current.size === 0) {
        setIsModelSpeaking(false);
      }
    };
  }, []);

  const startLiveSession = useCallback(async () => {
    if (liveState !== 'idle') {
      stopLiveSession();
      return;
    }

    setLiveError(null);
    setLiveState('connecting');

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setLiveState('idle');
      setLiveError(
        languageRef.current === 'hi'
          ? 'इस ब्राउज़र में माइक्रोफोन एक्सेस उपलब्ध नहीं है।'
          : 'Microphone access is not available in this browser.',
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      mediaStreamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;

      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${wsProtocol}//${window.location.host}/api/live`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'init',
            language: languageRef.current,
            report: reportRef.current,
          }),
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type: string;
            data?: string;
            text?: string;
            message?: string;
            fallbackSuggested?: boolean;
          };

          if (msg.type === 'ready') {
            isReadyRef.current = true;
            setLiveState('active');
            return;
          }

          if (msg.type === 'audio' && msg.data) {
            scheduleAudioChunk(msg.data);
            return;
          }

          if (msg.type === 'interrupted') {
            stopOutputPlayback();
            return;
          }

          if (msg.type === 'inputTranscript' && msg.text) {
            onInputTranscriptRef.current(msg.text);
            return;
          }

          if (msg.type === 'outputTranscript' && msg.text) {
            onOutputTranscriptRef.current(msg.text);
            return;
          }

          if (msg.type === 'turnComplete') {
            onTurnCompleteRef.current();
            return;
          }

          if (msg.type === 'error') {
            const errMsg =
              msg.message ||
              (languageRef.current === 'hi'
                ? 'लाइव वॉइस कनेक्शन में समस्या आई।'
                : 'Live voice session encountered an error.');
            setLiveError(errMsg);
            stopLiveSession();
            if (msg.fallbackSuggested) {
              onUnavailableRef.current?.(errMsg);
            }
          }
        } catch {
          // Ignore malformed frames
        }
      };

      ws.onerror = () => {
        setLiveError(
          languageRef.current === 'hi'
            ? 'लाइव वॉइस सर्वर से जुड़ने में दिक्कत हुई।'
            : 'Could not connect to the Live voice server.',
        );
        stopLiveSession();
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          stopLiveSession();
        }
      };

      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      sourceNodeRef.current = source;
      processorRef.current = processor;

      // Connect through a zero-gain node to prevent mic self-echo while keeping processor active
      const silentGain = inputCtx.createGain();
      silentGain.gain.value = 0;
      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(inputCtx.destination);

      processor.onaudioprocess = (e) => {
        const socket = wsRef.current;
        if (!socket || socket.readyState !== WebSocket.OPEN || !isReadyRef.current) {
          return;
        }
        const channel = e.inputBuffer.getChannelData(0);
        const base64 = float32ToPcm16Base64(channel);
        socket.send(JSON.stringify({ type: 'audio', data: base64 }));
      };
    } catch {
      setLiveError(
        languageRef.current === 'hi'
          ? 'माइक्रोफोन शुरू नहीं हो सका। कृपया अनुमति दें या "Tap & Ask" मोड चुनें।'
          : 'Could not start microphone. Please allow mic permission or use Tap & Ask mode.',
      );
      stopLiveSession();
    }
  }, [liveState, scheduleAudioChunk, stopLiveSession, stopOutputPlayback]);

  const sendTextToLive = useCallback((text: string): boolean => {
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN || !isReadyRef.current) {
      return false;
    }
    socket.send(JSON.stringify({ type: 'text', text }));
    return true;
  }, []);

  const syncContextToLive = useCallback(
    (nextReport: ExtractedReport | null, nextLang: LanguageCode) => {
      const socket = wsRef.current;
      if (!socket || socket.readyState !== WebSocket.OPEN || !isReadyRef.current) {
        return;
      }
      socket.send(
        JSON.stringify({
          type: 'context',
          report: nextReport,
          language: nextLang,
        }),
      );
    },
    [],
  );

  return {
    liveState,
    isModelSpeaking,
    liveError,
    clearLiveError: () => setLiveError(null),
    startLiveSession,
    stopLiveSession,
    sendTextToLive,
    syncContextToLive,
  };
}
