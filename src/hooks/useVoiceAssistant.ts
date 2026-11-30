import { useCallback, useEffect, useRef, useState } from 'react';
import { getLanguageOption, getUiCopy } from '../lib/i18n.ts';
import type { LanguageCode } from '../types/health.ts';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onaudiostart: (() => void) | null;
  onaudioend: (() => void) | null;
  onsoundstart: (() => void) | null;
  onsoundend: (() => void) | null;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onnomatch: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

declare global {
  interface Window {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  }
}

interface UseVoiceAssistantOptions {
  language: LanguageCode;
  aiConfigured: boolean;
  onTranscriptFinal: (transcript: string) => void;
}

function pickSupportedRecorderMime(): { mimeType: string; extension: string } {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: '', extension: 'webm' };
  }
  const candidates: Array<{ mimeType: string; extension: string }> = [
    { mimeType: 'audio/webm;codecs=opus', extension: 'webm' },
    { mimeType: 'audio/webm', extension: 'webm' },
    { mimeType: 'audio/mp4', extension: 'mp4' },
    { mimeType: 'audio/ogg;codecs=opus', extension: 'ogg' },
    { mimeType: 'audio/ogg', extension: 'ogg' },
  ];
  for (const item of candidates) {
    if (MediaRecorder.isTypeSupported(item.mimeType)) {
      return item;
    }
  }
  return { mimeType: '', extension: 'webm' };
}

export function useVoiceAssistant({
  language,
  aiConfigured,
  onTranscriptFinal,
}: UseVoiceAssistantOptions) {
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [speechDetected, setSpeechDetected] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const meterContextRef = useRef<AudioContext | null>(null);
  const meterIntervalRef = useRef<number | null>(null);
  const maxListenTimerRef = useRef<number | null>(null);

  const permissionStateRef = useRef<PermissionState | 'unknown'>('unknown');
  const sessionTapAtRef = useRef(0);
  const finalTranscriptRef = useRef('');
  const latestInterimRef = useRef('');
  const gotAnyResultRef = useRef(false);
  const audioStartedRef = useRef(false);
  const soundStartedRef = useRef(false);
  const speechStartedRef = useRef(false);
  const errorHandledRef = useRef(false);
  const speechStartedAtRef = useRef(0);
  const speechRecBrokenRef = useRef(false);
  const noSpeechAbortRef = useRef(false);
  const serverTtsUnavailableRef = useRef(false);
  const onTranscriptFinalRef = useRef(onTranscriptFinal);

  useEffect(() => {
    onTranscriptFinalRef.current = onTranscriptFinal;
  }, [onTranscriptFinal]);

  const logVoice = useCallback(
    (level: 'info' | 'warn' | 'error', event: string, details?: Record<string, unknown>) => {
      const elapsedMs = sessionTapAtRef.current ? Date.now() - sessionTapAtRef.current : 0;
      const payload = {
        elapsedMs,
        language,
        ...details,
      };
      const tag = `[SwasthVaani:Voice] ${event}`;
      if (level === 'error') {
        console.error(tag, payload);
      } else if (level === 'warn') {
        console.warn(tag, payload);
      } else {
        console.info(tag, payload);
      }
    },
    [language],
  );

  // Passively observe browser microphone permission without touching/locking the audio device
  useEffect(() => {
    let active = true;
    let permStatus: PermissionStatus | null = null;

    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((status) => {
          if (!active) return;
          permStatus = status;
          permissionStateRef.current = status.state;
          logVoice('info', 'permission:initial', { state: status.state });
          status.onchange = () => {
            permissionStateRef.current = status.state;
            logVoice('info', 'permission:changed', { state: status.state });
          };
        })
        .catch((err) => {
          logVoice('info', 'permission:query_unsupported', {
            reason: err instanceof Error ? err.message : String(err),
          });
        });
    }

    return () => {
      active = false;
      if (permStatus) {
        permStatus.onchange = null;
      }
    };
  }, [logVoice]);

  const supportsBrowserStt =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  const supportsMediaRecorder =
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  const supportsBrowserTts =
    typeof window !== 'undefined' && 'speechSynthesis' in window;

  const clearTimers = useCallback(() => {
    if (maxListenTimerRef.current !== null) {
      window.clearTimeout(maxListenTimerRef.current);
      maxListenTimerRef.current = null;
    }
  }, []);

  const stopMeter = useCallback(() => {
    if (meterIntervalRef.current !== null) {
      window.clearInterval(meterIntervalRef.current);
      meterIntervalRef.current = null;
    }
    if (meterContextRef.current) {
      void meterContextRef.current.close().catch(() => {});
      meterContextRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const cleanupMediaStream = useCallback(() => {
    stopMeter();
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
  }, [stopMeter]);

  const stopSpeaking = useCallback(() => {
    const hadActiveAudio =
      Boolean(activeAudioRef.current) ||
      (typeof window !== 'undefined' &&
        'speechSynthesis' in window &&
        window.speechSynthesis.speaking);

    if (activeAudioRef.current) {
      activeAudioRef.current.pause();
      activeAudioRef.current.src = '';
      activeAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && hadActiveAudio) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const stopListening = useCallback(() => {
    logVoice('info', 'listening:stop_requested', {
      hasRecognition: Boolean(recognitionRef.current),
      recorderState: mediaRecorderRef.current?.state ?? 'none',
    });
    clearTimers();
    stopMeter();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore if already stopped
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // Ignore if already stopped
      }
    }
    setIsListening(false);
    setSpeechDetected(false);
  }, [clearTimers, logVoice, stopMeter]);

  useEffect(() => {
    return () => {
      stopListening();
      stopSpeaking();
      cleanupMediaStream();
    };
  }, [stopListening, stopSpeaking, cleanupMediaStream]);

  const startMediaRecorderFallback = useCallback(async () => {
    const copy = getUiCopy(language);
    const langMeta = getLanguageOption(language);

    logVoice('info', 'mediarecorder:fallback_start', {
      supportsMediaRecorder,
      permissionState: permissionStateRef.current,
    });

    if (!supportsMediaRecorder) {
      logVoice('error', 'mediarecorder:unsupported');
      setVoiceError(copy.voiceNotSupported);
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch (constraintErr) {
        logVoice('warn', 'mediarecorder:constraints_fallback', {
          error: constraintErr instanceof Error ? constraintErr.message : String(constraintErr),
        });
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }

      permissionStateRef.current = 'granted';
      const audioTrack = stream.getAudioTracks()[0];
      logVoice('info', 'mediarecorder:stream_ready', {
        trackCount: stream.getAudioTracks().length,
        label: audioTrack?.label ?? 'unknown',
        enabled: audioTrack?.enabled ?? false,
        muted: audioTrack?.muted ?? false,
        readyState: audioTrack?.readyState ?? 'unknown',
      });

      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      noSpeechAbortRef.current = false;

      const { mimeType, extension } = pickSupportedRecorderMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        clearTimers();
        setIsListening(false);
        setSpeechDetected(false);
        cleanupMediaStream();

        if (noSpeechAbortRef.current) {
          noSpeechAbortRef.current = false;
          logVoice('warn', 'mediarecorder:aborted_no_speech');
          setVoiceError(copy.voiceNoSpeech);
          return;
        }

        const actualMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: actualMime });
        logVoice('info', 'mediarecorder:stopped', {
          chunkCount: audioChunksRef.current.length,
          blobSize: blob.size,
          mimeType: actualMime,
        });

        if (blob.size < 200) {
          setVoiceError(copy.voiceNoSpeech);
          return;
        }

        setIsTranscribing(true);
        try {
          const form = new FormData();
          form.append('audio', blob, `question.${extension}`);
          form.append('language', langMeta.code);

          const res = await fetch('/api/transcribe', {
            method: 'POST',
            body: form,
          });
          const data = (await res.json()) as { transcript?: string; error?: string };
          logVoice(res.ok ? 'info' : 'error', 'mediarecorder:transcribe_response', {
            status: res.status,
            hasTranscript: Boolean(data.transcript?.trim()),
            error: data.error,
          });
          if (!res.ok) {
            setVoiceError(copy.voiceTranscribeFailed);
          } else if (!data.transcript || !data.transcript.trim()) {
            setVoiceError(copy.voiceNoSpeech);
          } else {
            onTranscriptFinalRef.current(data.transcript.trim());
          }
        } catch (err) {
          logVoice('error', 'mediarecorder:transcribe_network_error', {
            error: err instanceof Error ? err.message : String(err),
          });
          setVoiceError(copy.voiceTranscribeFailed);
        } finally {
          setIsTranscribing(false);
        }
      };

      setIsListening(true);
      setSpeechDetected(false);
      recorder.start(250);
      logVoice('info', 'mediarecorder:recording_started', {
        mimeType: recorder.mimeType || mimeType || 'default',
      });

      // Attach live volume meter + silence auto-stop (VAD)
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        meterContextRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        source.connect(analyser);

        const dataArray = new Float32Array(analyser.fftSize);
        const startedAt = Date.now();
        let hasSpoken = false;
        let speechFrames = 0;
        let lastSpeechAt = startedAt;

        meterIntervalRef.current = window.setInterval(() => {
          if (mediaRecorderRef.current?.state !== 'recording') return;
          analyser.getFloatTimeDomainData(dataArray);
          let sumSq = 0;
          for (let i = 0; i < dataArray.length; i++) {
            sumSq += dataArray[i] * dataArray[i];
          }
          const rms = Math.sqrt(sumSq / dataArray.length);
          const normalized = Math.min(1, rms * 10);
          setMicLevel(normalized);

          const now = Date.now();
          if (rms > 0.018) {
            speechFrames += 1;
            if (speechFrames === 2 && !hasSpoken) {
              hasSpoken = true;
              setSpeechDetected(true);
              logVoice('info', 'mediarecorder:vad_speech_detected', { rms: Number(rms.toFixed(4)) });
            }
            lastSpeechAt = now;
          } else if (hasSpoken && now - lastSpeechAt > 1600) {
            logVoice('info', 'mediarecorder:vad_silence_autostop', {
              recordedMs: now - startedAt,
            });
            if (mediaRecorderRef.current?.state === 'recording') {
              mediaRecorderRef.current.stop();
            }
          } else if (!hasSpoken && now - startedAt > 10000) {
            noSpeechAbortRef.current = true;
            if (mediaRecorderRef.current?.state === 'recording') {
              mediaRecorderRef.current.stop();
            }
          }
        }, 70);
      } catch (meterErr) {
        logVoice('warn', 'mediarecorder:meter_unavailable', {
          error: meterErr instanceof Error ? meterErr.message : String(meterErr),
        });
      }

      maxListenTimerRef.current = window.setTimeout(() => {
        if (mediaRecorderRef.current?.state === 'recording') {
          logVoice('info', 'mediarecorder:max_duration_stop');
          mediaRecorderRef.current.stop();
        }
      }, 18000);
    } catch (err) {
      setIsListening(false);
      setSpeechDetected(false);
      cleanupMediaStream();
      const errName = err instanceof Error ? err.name : '';
      const errMsg = err instanceof Error ? err.message : String(err);
      logVoice('error', 'mediarecorder:getUserMedia_failed', { errName, errMsg });
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        permissionStateRef.current = 'denied';
      }
      if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setVoiceError(copy.voiceNotSupported);
      } else {
        setVoiceError(copy.voiceMicBlocked);
      }
    }
  }, [cleanupMediaStream, clearTimers, language, logVoice, supportsMediaRecorder]);

  const startListening = useCallback(() => {
    const copy = getUiCopy(language);
    sessionTapAtRef.current = Date.now();
    setVoiceError(null);

    if (isListening) {
      stopListening();
      return;
    }

    stopSpeaking();

    const langMeta = getLanguageOption(language);
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;

    logVoice('info', 'mic:tap_init', {
      bcp47: langMeta.bcp47,
      supportsBrowserStt,
      supportsMediaRecorder,
      aiConfigured,
      permissionState: permissionStateRef.current,
      speechRecBroken: speechRecBrokenRef.current,
      isSecureContext: typeof window !== 'undefined' ? window.isSecureContext : false,
      inIframe: typeof window !== 'undefined' ? window.self !== window.top : false,
    });

    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.enumerateDevices) {
      navigator.mediaDevices
        .enumerateDevices()
        .then((devices) => {
          const audioInputs = devices.filter((d) => d.kind === 'audioinput');
          logVoice('info', 'devices:audio_inputs', {
            count: audioInputs.length,
            hasLabels: audioInputs.some((d) => Boolean(d.label)),
          });
        })
        .catch(() => {});
    }

    if (permissionStateRef.current === 'denied') {
      logVoice('warn', 'mic:blocked_by_permission_state');
      setVoiceError(copy.voiceMicBlocked);
      return;
    }

    if (!SpeechRec || (speechRecBrokenRef.current && aiConfigured && supportsMediaRecorder)) {
      if (aiConfigured && supportsMediaRecorder) {
        void startMediaRecorderFallback();
      } else if (!SpeechRec) {
        logVoice('error', 'speechrec:unavailable_no_fallback');
        setVoiceError(copy.voiceNotSupported);
      }
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognitionRef.current = recognition;
      finalTranscriptRef.current = '';
      latestInterimRef.current = '';
      gotAnyResultRef.current = false;
      audioStartedRef.current = false;
      soundStartedRef.current = false;
      speechStartedRef.current = false;
      errorHandledRef.current = false;
      speechStartedAtRef.current = Date.now();
      setInterimTranscript('');
      setSpeechDetected(false);
      setMicLevel(0.15);

      // Single-utterance mode (continuous=false) avoids Android Chrome result duplication/stalling,
      // while interimResults=true streams live words and preserves partial speech if onend fires early.
      recognition.lang = langMeta.bcp47;
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 3;

      recognition.onstart = () => {
        speechStartedAtRef.current = Date.now();
        setIsListening(true);
        logVoice('info', 'speechrec:onstart', {
          lang: recognition.lang,
          continuous: recognition.continuous,
          interimResults: recognition.interimResults,
        });
        maxListenTimerRef.current = window.setTimeout(() => {
          if (recognitionRef.current === recognition) {
            logVoice('warn', 'speechrec:max_timeout_stop');
            try {
              recognition.stop();
            } catch {
              // Ignore
            }
          }
        }, 15000);
      };

      recognition.onaudiostart = () => {
        audioStartedRef.current = true;
        logVoice('info', 'speechrec:onaudiostart');
      };

      recognition.onsoundstart = () => {
        soundStartedRef.current = true;
        setSpeechDetected(true);
        setMicLevel(0.45);
        logVoice('info', 'speechrec:onsoundstart');
      };

      recognition.onspeechstart = () => {
        speechStartedRef.current = true;
        setSpeechDetected(true);
        setMicLevel(0.65);
        logVoice('info', 'speechrec:onspeechstart');
      };

      recognition.onspeechend = () => {
        logVoice('info', 'speechrec:onspeechend');
      };

      recognition.onsoundend = () => {
        logVoice('info', 'speechrec:onsoundend');
      };

      recognition.onaudioend = () => {
        logVoice('info', 'speechrec:onaudioend');
      };

      recognition.onresult = (event) => {
        let finalText = '';
        let interim = '';

        for (let i = 0; i < event.results.length; i++) {
          const res = event.results[i];
          const txt = res[0]?.transcript ?? '';
          if (res.isFinal) {
            finalText += (finalText ? ' ' : '') + txt.trim();
          } else {
            interim += (interim ? ' ' : '') + txt.trim();
          }
        }

        finalTranscriptRef.current = finalText;
        const combined = (finalText + ' ' + interim).trim();
        latestInterimRef.current = combined;
        setInterimTranscript(combined);

        const lastResult = event.results[event.results.length - 1];
        logVoice('info', 'speechrec:onresult', {
          resultIndex: event.resultIndex,
          resultsLength: event.results.length,
          isFinal: Boolean(lastResult?.isFinal),
          confidence: lastResult?.[0]?.confidence,
          combinedLength: combined.length,
          preview: combined.slice(0, 60),
        });

        if (combined) {
          gotAnyResultRef.current = true;
          setSpeechDetected(true);
          setMicLevel(lastResult?.isFinal ? 0.55 : 0.8);
        }
      };

      recognition.onnomatch = (event) => {
        logVoice('warn', 'speechrec:onnomatch', {
          resultsLength: event.results?.length ?? 0,
        });
      };

      recognition.onerror = (event) => {
        clearTimers();
        setIsListening(false);
        setSpeechDetected(false);
        setMicLevel(0);
        recognitionRef.current = null;
        errorHandledRef.current = true;

        const elapsed = Date.now() - speechStartedAtRef.current;
        logVoice('error', 'speechrec:onerror', {
          error: event.error,
          message: event.message,
          elapsed,
          audioStarted: audioStartedRef.current,
          soundStarted: soundStartedRef.current,
          speechStarted: speechStartedRef.current,
          gotAnyResult: gotAnyResultRef.current,
        });

        if (event.error === 'not-allowed') {
          permissionStateRef.current = 'denied';
          setVoiceError(copy.voiceMicBlocked);
          return;
        }

        if (gotAnyResultRef.current) {
          const captured = (finalTranscriptRef.current || latestInterimRef.current).trim();
          finalTranscriptRef.current = '';
          latestInterimRef.current = '';
          setInterimTranscript('');
          if (captured) {
            onTranscriptFinalRef.current(captured);
            return;
          }
        }

        const shouldFallbackToRecorder =
          aiConfigured &&
          supportsMediaRecorder &&
          (event.error === 'network' ||
            event.error === 'service-not-allowed' ||
            event.error === 'language-not-supported' ||
            event.error === 'audio-capture' ||
            (event.error === 'no-speech' && (!audioStartedRef.current || elapsed < 3000)));

        if (shouldFallbackToRecorder) {
          if (
            event.error === 'network' ||
            event.error === 'service-not-allowed' ||
            event.error === 'language-not-supported'
          ) {
            speechRecBrokenRef.current = true;
          }
          void startMediaRecorderFallback();
          return;
        }

        if (event.error === 'no-speech') {
          setVoiceError(copy.voiceNoSpeech);
        } else if (event.error !== 'aborted') {
          setVoiceError(copy.voiceTranscribeFailed);
        }
      };

      recognition.onend = () => {
        clearTimers();
        setIsListening(false);
        setSpeechDetected(false);
        setMicLevel(0);
        recognitionRef.current = null;

        const elapsed = Date.now() - speechStartedAtRef.current;
        const captured = (finalTranscriptRef.current || latestInterimRef.current).trim();
        finalTranscriptRef.current = '';
        latestInterimRef.current = '';
        setInterimTranscript('');

        logVoice('info', 'speechrec:onend', {
          elapsed,
          capturedLength: captured.length,
          errorHandled: errorHandledRef.current,
          audioStarted: audioStartedRef.current,
          soundStarted: soundStartedRef.current,
          speechStarted: speechStartedRef.current,
        });

        if (captured) {
          onTranscriptFinalRef.current(captured);
          return;
        }

        if (errorHandledRef.current) {
          return;
        }

        if (
          (!audioStartedRef.current || elapsed < 1800) &&
          aiConfigured &&
          supportsMediaRecorder
        ) {
          speechRecBrokenRef.current = true;
          void startMediaRecorderFallback();
          return;
        }

        setVoiceError(copy.voiceNoSpeech);
      };

      logVoice('info', 'speechrec:calling_start', { lang: recognition.lang });
      recognition.start();
    } catch (startErr) {
      clearTimers();
      setIsListening(false);
      setSpeechDetected(false);
      setMicLevel(0);
      logVoice('error', 'speechrec:start_threw', {
        error: startErr instanceof Error ? startErr.message : String(startErr),
      });
      if (aiConfigured && supportsMediaRecorder) {
        speechRecBrokenRef.current = true;
        void startMediaRecorderFallback();
      } else {
        setVoiceError(copy.voiceNotSupported);
      }
    }
  }, [
    aiConfigured,
    clearTimers,
    isListening,
    language,
    logVoice,
    startMediaRecorderFallback,
    stopListening,
    stopSpeaking,
    supportsBrowserStt,
    supportsMediaRecorder,
  ]);

  const speakWithBrowserSynthesis = useCallback(
    (text: string, langCode: LanguageCode) => {
      if (!supportsBrowserTts) {
        setIsSpeaking(false);
        return;
      }

      const langMeta = getLanguageOption(langCode);
      window.speechSynthesis.cancel();

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = langMeta.bcp47;
      utterance.rate = 0.95;
      utterance.pitch = 1;

      const voices = window.speechSynthesis.getVoices();
      const exactVoice =
        voices.find((v) => v.lang.toLowerCase() === langMeta.bcp47.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(langCode.toLowerCase()));
      if (exactVoice) {
        utterance.voice = exactVoice;
      }

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);

      setIsSpeaking(true);
      window.speechSynthesis.speak(utterance);
    },
    [supportsBrowserTts],
  );

  const speakResponse = useCallback(
    async (text: string, langCode: LanguageCode, cachedBase64?: string): Promise<string | undefined> => {
      stopSpeaking();
      if (!text.trim()) return undefined;

      const playWavBase64 = (base64: string) =>
        new Promise<void>((resolve, reject) => {
          const audio = new Audio(`data:audio/wav;base64,${base64}`);
          activeAudioRef.current = audio;
          audio.onplay = () => setIsSpeaking(true);
          audio.onended = () => {
            activeAudioRef.current = null;
            setIsSpeaking(false);
            resolve();
          };
          audio.onerror = () => {
            activeAudioRef.current = null;
            setIsSpeaking(false);
            reject(new Error('Audio playback error'));
          };
          audio.play().catch((err) => {
            activeAudioRef.current = null;
            setIsSpeaking(false);
            reject(err);
          });
        });

      if (cachedBase64) {
        try {
          await playWavBase64(cachedBase64);
          return cachedBase64;
        } catch {
          speakWithBrowserSynthesis(text, langCode);
          return undefined;
        }
      }

      if (aiConfigured && !serverTtsUnavailableRef.current) {
        try {
          setIsSpeaking(true);
          const res = await fetch('/api/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text, language: langCode }),
          });
          const data = (await res.json()) as { available?: boolean; audioBase64?: string | null };
          if (data.available && data.audioBase64) {
            await playWavBase64(data.audioBase64);
            return data.audioBase64;
          }
          serverTtsUnavailableRef.current = true;
        } catch {
          serverTtsUnavailableRef.current = true;
        }
      }

      speakWithBrowserSynthesis(text, langCode);
      return undefined;
    },
    [aiConfigured, speakWithBrowserSynthesis, stopSpeaking],
  );

  return {
    isListening,
    isTranscribing,
    isSpeaking,
    interimTranscript,
    voiceError,
    micLevel,
    speechDetected,
    clearVoiceError: () => setVoiceError(null),
    supportsBrowserStt,
    supportsBrowserTts,
    startListening,
    stopListening,
    speakResponse,
    stopSpeaking,
  };
}
