import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, History, Mic, PhoneCall } from 'lucide-react';
import { EmergencySheet } from './components/EmergencySheet.tsx';
import { HistorySection } from './components/HistorySection.tsx';
import { Step1LanguagePicker } from './components/Step1LanguagePicker.tsx';
import { Step2UploadScreen } from './components/Step2UploadScreen.tsx';
import { Step3ResultScreen } from './components/Step3ResultScreen.tsx';
import {
  Step4VoiceOverlay,
  type VoiceInteractionMode,
} from './components/Step4VoiceOverlay.tsx';
import { useLiveVoice } from './hooks/useLiveVoice.ts';
import { useVoiceAssistant } from './hooks/useVoiceAssistant.ts';
import {
  clearReportHistory,
  deleteHistoryEntry,
  loadReportHistory,
  upsertHistoryEntry,
} from './lib/historyStorage.ts';
import { getUiCopy } from './lib/i18n.ts';
import { processAndCheckImage } from './lib/imageBlurCheck.ts';
import type {
  ChatMessage,
  ExtractedReport,
  LanguageCode,
  ReportHistoryEntry,
  SystemCapabilities,
} from './types/health.ts';

function formatNowTime(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

type FlowStep = 1 | 2 | 3 | 'history';

export default function App() {
  const [step, setStep] = useState<FlowStep>(1);
  const [isVoiceOpen, setIsVoiceOpen] = useState(false);
  const [isEmergencyOpen, setIsEmergencyOpen] = useState(false);

  const [language, setLanguage] = useState<LanguageCode>('hi');
  const [capabilities, setCapabilities] = useState<SystemCapabilities>({
    status: 'ok',
    aiConfigured: false,
    features: {
      visionExtraction: false,
      aiChat: false,
      serverTts: false,
      serverStt: false,
      liveVoice: false,
    },
  });

  const [voiceMode, setVoiceMode] = useState<VoiceInteractionMode>('turn');
  const [liveVoiceUnsupported, setLiveVoiceUnsupported] = useState(false);
  const [report, setReport] = useState<ExtractedReport | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [blurFailed, setBlurFailed] = useState(false);
  const [blurFailCount, setBlurFailCount] = useState(0);
  const [isAiSlow, setIsAiSlow] = useState(false);
  const [lastUploadedFile, setLastUploadedFile] = useState<File | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isThinking, setIsThinking] = useState(false);
  const [speakingCardId, setSpeakingCardId] = useState<string | null>(null);
  const [historyEntries, setHistoryEntries] = useState<ReportHistoryEntry[]>(() =>
    loadReportHistory(),
  );
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);

  const activeLiveUserIdRef = useRef<string | null>(null);
  const activeLiveAssistantIdRef = useRef<string | null>(null);
  const copy = getUiCopy(language);

  useEffect(() => {
    if (!report || report.needsReupload || !activeHistoryId) return;
    setHistoryEntries((prev) =>
      upsertHistoryEntry(prev, {
        id: activeHistoryId,
        language,
        report,
        messages,
      }),
    );
  }, [activeHistoryId, language, messages, report]);

  useEffect(() => {
    fetch('/api/health')
      .then((res) => res.json())
      .then((data: SystemCapabilities) => {
        if (data && typeof data.aiConfigured === 'boolean') {
          setCapabilities(data);
        }
      })
      .catch(() => {
        // Keep defaults if offline
      });
  }, []);

  const handleSendQuestionRef = useRef<(q: string, method: 'voice' | 'text') => void>(() => {});

  const voice = useVoiceAssistant({
    language,
    aiConfigured: capabilities.aiConfigured,
    onTranscriptFinal: (transcript) => {
      handleSendQuestionRef.current(transcript, 'voice');
    },
  });

  useEffect(() => {
    if (!voice.isSpeaking) {
      setSpeakingCardId(null);
    }
  }, [voice.isSpeaking]);

  const appendLiveTranscript = useCallback(
    (role: 'user' | 'assistant', deltaText: string) => {
      if (!deltaText) return;
      const activeRef = role === 'user' ? activeLiveUserIdRef : activeLiveAssistantIdRef;
      if (role === 'assistant') {
        activeLiveUserIdRef.current = null;
      }

      setMessages((prev) => {
        const existingId = activeRef.current;
        if (existingId) {
          return prev.map((m) => (m.id === existingId ? { ...m, text: m.text + deltaText } : m));
        }
        const newId = `live-${role}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        activeRef.current = newId;
        const newMsg: ChatMessage = {
          id: newId,
          role,
          text: deltaText.trimStart(),
          language,
          timestamp: formatNowTime(),
          inputMethod: role === 'user' ? 'voice' : undefined,
          sourceMode: role === 'assistant' ? 'gemini-live' : undefined,
        };
        return [...prev, newMsg];
      });
    },
    [language],
  );

  const handleLiveTurnComplete = useCallback(() => {
    activeLiveUserIdRef.current = null;
    activeLiveAssistantIdRef.current = null;
  }, []);

  const liveVoice = useLiveVoice({
    language,
    report,
    onInputTranscript: (delta) => appendLiveTranscript('user', delta),
    onOutputTranscript: (delta) => appendLiveTranscript('assistant', delta),
    onTurnComplete: handleLiveTurnComplete,
    onUnavailable: () => {
      setLiveVoiceUnsupported(true);
      setVoiceMode('turn');
    },
  });

  const handleSelectLanguage = useCallback(
    (nextLang: LanguageCode) => {
      setLanguage(nextLang);
      if (liveVoice.liveState === 'active') {
        liveVoice.syncContextToLive(report, nextLang);
      }
      setStep(2);
    },
    [liveVoice, report],
  );

  const handleVoiceModeChange = useCallback(
    (nextMode: VoiceInteractionMode) => {
      if (nextMode === 'turn') {
        liveVoice.stopLiveSession();
      } else {
        voice.stopListening();
        voice.stopSpeaking();
      }
      setVoiceMode(nextMode);
    },
    [liveVoice, voice],
  );

  const handleSendQuestion = useCallback(
    async (question: string, inputMethod: 'voice' | 'text') => {
      const clean = question.trim();
      if (!clean) return;

      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: clean,
        language,
        timestamp: formatNowTime(),
        inputMethod,
      };

      if (voiceMode === 'live' && liveVoice.liveState === 'active') {
        activeLiveUserIdRef.current = null;
        activeLiveAssistantIdRef.current = null;
        setMessages((prev) => [...prev, userMsg]);
        const sent = liveVoice.sendTextToLive(clean);
        if (sent) return;
      }

      const nextHistory = [...messages, userMsg];
      setMessages(nextHistory);
      setIsThinking(true);

      try {
        const sanitizedHistory = nextHistory.map(({ audioBase64: _audio, ...rest }) => rest);
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question: clean,
            report,
            history: sanitizedHistory,
            language,
          }),
        });

        const rawText = await res.text();
        const data = (rawText ? JSON.parse(rawText) : {}) as {
          answer?: string;
          emergencyAlert?: boolean;
          needsDoctor?: boolean;
          needsReupload?: boolean;
          sourceMode?: 'gemini' | 'local-fallback';
          error?: string;
        };

        if (!res.ok && !data.answer) {
          throw new Error(data.error || `Request failed with ${res.status}`);
        }

        const answerText = data.answer || data.error || copy.chatErrorText;
        const assistantId = `a-${Date.now()}`;
        const assistantMsg: ChatMessage = {
          id: assistantId,
          role: 'assistant',
          text: answerText,
          language,
          timestamp: formatNowTime(),
          sourceMode: data.sourceMode ?? 'local-fallback',
          isEmergency: Boolean(data.emergencyAlert),
          needsDoctor: Boolean(data.needsDoctor),
        };

        setMessages((prev) => [...prev, assistantMsg]);
        setIsThinking(false);

        const cachedAudio = await voice.speakResponse(answerText, language);
        if (cachedAudio) {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, audioBase64: cachedAudio } : m)),
          );
        }
      } catch (err) {
        console.error('Chat request error:', err);
        setIsThinking(false);
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            text: copy.chatErrorText,
            language,
            timestamp: formatNowTime(),
            sourceMode: 'local-fallback',
          },
        ]);
      }
    },
    [copy.chatErrorText, language, liveVoice, messages, report, voice, voiceMode],
  );

  useEffect(() => {
    handleSendQuestionRef.current = handleSendQuestion;
  }, [handleSendQuestion]);

  const handleUploadFile = async (file: File, skipBlur = false) => {
    if (file.size > 10 * 1024 * 1024) {
      setUploadError(copy.fileTooLargeError);
      return;
    }

    setUploadError(null);
    setBlurFailed(false);
    setIsAiSlow(false);
    setLastUploadedFile(file);
    voice.stopSpeaking();

    let fileToUpload = file;

    if (file.type.startsWith('image/')) {
      const processed = await processAndCheckImage(file);
      fileToUpload = processed.file;
      if (processed.isBlurry && !skipBlur) {
        setBlurFailCount((prev) => prev + 1);
        setBlurFailed(true);
        void voice.speakResponse(copy.photoNotClearTitle, language);
        return;
      }
    }

    setBlurFailCount(0);
    setIsUploading(true);

    try {
      const form = new FormData();
      form.append('file', fileToUpload);
      form.append('language', language);

      const res = await fetch('/api/report/analyze', {
        method: 'POST',
        body: form,
      });

      const data = (await res.json()) as {
        report?: ExtractedReport;
        aiUnavailable?: boolean;
        error?: string;
      };

      if (!res.ok || !data.report) {
        setUploadError(data.error || copy.unreadableTitle);
        return;
      }

      if (data.aiUnavailable) {
        setIsAiSlow(true);
      }

      setReport(data.report);
      setMessages([]);
      setActiveHistoryId(
        data.report.needsReupload ? null : data.report.id || `rep-${Date.now()}`,
      );
      if (liveVoice.liveState === 'active') {
        liveVoice.syncContextToLive(data.report, language);
      }
      setStep(3);

      if (data.report.needsReupload) {
        const spokenReupload = data.report.retakeReason
          ? `${copy.photoNotClearTitle}. ${data.report.retakeReason}`
          : copy.photoNotClearTitle;
        void voice.speakResponse(spokenReupload, language);
      } else if (data.aiUnavailable) {
        void voice.speakResponse(copy.aiServiceSlowTitle, language);
      }
    } catch {
      setUploadError(copy.unreadableTitle);
    } finally {
      setIsUploading(false);
    }
  };

  const handleSkipBlur = () => {
    if (lastUploadedFile) {
      void handleUploadFile(lastUploadedFile, true);
    }
  };

  const handleRetryUpload = () => {
    if (lastUploadedFile) {
      void handleUploadFile(lastUploadedFile, true);
    }
  };

  const handleTryDemo = async () => {
    setUploadError(null);
    setBlurFailed(false);
    setIsUploading(true);
    voice.stopSpeaking();

    try {
      const res = await fetch('/api/report/sample', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language }),
      });
      const data = (await res.json()) as { report: ExtractedReport };
      setReport(data.report);
      setMessages([]);
      setActiveHistoryId(`sample-${language}-${Date.now()}`);
      if (liveVoice.liveState === 'active') {
        liveVoice.syncContextToLive(data.report, language);
      }
      setStep(3);
    } catch {
      setUploadError(copy.unreadableTitle);
    } finally {
      setIsUploading(false);
    }
  };

  const handleOpenHistoryEntry = (entry: ReportHistoryEntry) => {
    voice.stopSpeaking();
    setSpeakingCardId(null);
    setBlurFailed(false);
    setUploadError(null);
    setReport(entry.report);
    setMessages(entry.messages);
    setActiveHistoryId(entry.id);
    if (liveVoice.liveState === 'active') {
      liveVoice.syncContextToLive(entry.report, language);
    }
    setStep(3);
  };

  const handleDeleteHistoryEntry = (id: string) => {
    setHistoryEntries((prev) => deleteHistoryEntry(prev, id));
    if (activeHistoryId === id) {
      setActiveHistoryId(null);
    }
  };

  const handleClearHistory = () => {
    setHistoryEntries(clearReportHistory());
    setActiveHistoryId(null);
  };

  const handlePlayCardAudio = (cardId: string, text: string) => {
    setSpeakingCardId(cardId);
    void voice.speakResponse(text, language);
  };

  const handleStopCardAudio = () => {
    voice.stopSpeaking();
    setSpeakingCardId(null);
  };

  const handleReplayMessage = (msg: ChatMessage) => {
    void voice.speakResponse(msg.text, msg.language, msg.audioBase64);
  };

  const activeStepNumber = isVoiceOpen ? 4 : step === 'history' ? 3 : step;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF7F2] text-[#1C2B24]">
      {/* Translated Sticky Top Header */}
      <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-md border-b border-[#E6DFD3]">
        <div className="max-w-5xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 min-w-0">
            {step !== 1 && (
              <button
                type="button"
                onClick={() => {
                  setBlurFailed(false);
                  setStep(step === 3 ? 2 : 1);
                }}
                aria-label={copy.backBtn}
                className="min-h-[48px] min-w-[48px] px-2 rounded-xl hover:bg-[#F3EFE6] text-[#1C2B24] inline-flex items-center justify-center cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-6 h-6" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setBlurFailed(false);
                setStep(1);
              }}
              className="text-lg sm:text-xl font-extrabold tracking-tight text-[#1C2B24] whitespace-nowrap truncate cursor-pointer"
            >
              {copy.appName}
            </button>
          </div>

          <nav className="flex items-center gap-1 sm:gap-2" aria-label={copy.stepOf(activeStepNumber, 4)}>
            <button
              type="button"
              onClick={() => {
                setBlurFailed(false);
                setStep(1);
              }}
              className={`min-h-[44px] px-2.5 sm:px-3 rounded-xl text-sm sm:text-base font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                step === 1
                  ? 'bg-[#E6F4F1] text-[#0F766E]'
                  : 'text-[#4A5D54] hover:text-[#1C2B24] hover:bg-[#F3EFE6]'
              }`}
            >
              {copy.navLanguage}
            </button>
            <button
              type="button"
              onClick={() => {
                setBlurFailed(false);
                setStep(2);
              }}
              className={`min-h-[44px] px-2.5 sm:px-3 rounded-xl text-sm sm:text-base font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                step === 2
                  ? 'bg-[#E6F4F1] text-[#0F766E]'
                  : 'text-[#4A5D54] hover:text-[#1C2B24] hover:bg-[#F3EFE6]'
              }`}
            >
              {copy.navUpload}
            </button>
            {report && (
              <button
                type="button"
                onClick={() => setStep(3)}
                className={`hidden sm:inline-flex items-center min-h-[44px] px-3 rounded-xl text-base font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  step === 3
                    ? 'bg-[#E6F4F1] text-[#0F766E]'
                    : 'text-[#4A5D54] hover:text-[#1C2B24] hover:bg-[#F3EFE6]'
                }`}
              >
                {copy.navResults}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setBlurFailed(false);
                setStep('history');
              }}
              className={`min-h-[44px] px-2.5 sm:px-3 rounded-xl text-sm sm:text-base font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                step === 'history'
                  ? 'bg-[#E6F4F1] text-[#0F766E]'
                  : 'text-[#4A5D54] hover:text-[#1C2B24] hover:bg-[#F3EFE6]'
              }`}
            >
              <History className="w-4 h-4 shrink-0" />
              <span>
                {copy.navHistory}
                {historyEntries.length > 0 ? ` · ${historyEntries.length}` : ''}
              </span>
            </button>
          </nav>

          <span className="hidden md:inline-block text-base font-semibold text-[#5C6F66] whitespace-nowrap shrink-0">
            {copy.stepOf(activeStepNumber, 4)}
          </span>
        </div>
      </header>

      <main className="flex-1 w-full px-4 sm:px-6">
        {step === 1 && (
          <Step1LanguagePicker
            selectedLanguage={language}
            historyCount={historyEntries.length}
            onSelectLanguage={handleSelectLanguage}
            onOpenHistory={() => setStep('history')}
          />
        )}

        {step === 2 && (
          <Step2UploadScreen
            language={language}
            isUploading={isUploading}
            uploadError={uploadError}
            blurFailed={blurFailed}
            blurFailCount={blurFailCount}
            isAiSlow={isAiSlow}
            historyCount={historyEntries.length}
            onSelectFile={handleUploadFile}
            onSkipBlur={handleSkipBlur}
            onRetry={handleRetryUpload}
            onTryDemo={handleTryDemo}
            onOpenHistory={() => setStep('history')}
          />
        )}

        {step === 3 && report && (
          <Step3ResultScreen
            language={language}
            report={report}
            blurFailed={blurFailed}
            speakingCardId={speakingCardId}
            onPlayAudio={handlePlayCardAudio}
            onStopAudio={handleStopCardAudio}
            onUploadAnother={() => {
              setBlurFailed(false);
              setStep(2);
            }}
            onSelectFile={handleUploadFile}
          />
        )}

        {step === 'history' && (
          <HistorySection
            language={language}
            entries={historyEntries}
            onOpenEntry={handleOpenHistoryEntry}
            onDeleteEntry={handleDeleteHistoryEntry}
            onClearAll={handleClearHistory}
            onGoToUpload={() => {
              setBlurFailed(false);
              setStep(2);
            }}
          />
        )}
      </main>

      {/* Sticky Red 108 / 112 Emergency Button */}
      <button
        type="button"
        onClick={() => setIsEmergencyOpen(true)}
        className="fixed bottom-4 left-4 z-40 min-h-[56px] px-4 py-3 rounded-2xl bg-[#DC2626] hover:bg-[#B91C1C] text-white font-bold text-[18px] shadow-lg inline-flex items-center gap-2 cursor-pointer transition-transform active:scale-95"
      >
        <PhoneCall className="w-5 h-5 shrink-0" />
        <span className="whitespace-nowrap">{copy.emergencyShort}</span>
      </button>

      {/* Step 4: Floating Large Mic Button on Result Screen */}
      {step === 3 && report && (
        <button
          type="button"
          onClick={() => {
            voice.stopSpeaking();
            setSpeakingCardId(null);
            setIsVoiceOpen(true);
          }}
          aria-label={copy.askMicFabLabel}
          className="fixed bottom-4 right-4 z-40 min-h-[64px] px-5 py-3 rounded-full bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-[18px] shadow-xl inline-flex items-center gap-2.5 cursor-pointer transition-transform active:scale-95"
        >
          <Mic className="w-7 h-7 shrink-0" />
          <span className="whitespace-nowrap">{copy.askMicFabLabel}</span>
        </button>
      )}

      {/* Step 4 Voice Follow-Up Overlay */}
      <Step4VoiceOverlay
        isOpen={isVoiceOpen}
        language={language}
        messages={messages}
        isThinking={isThinking}
        isListening={voice.isListening}
        isTranscribing={voice.isTranscribing}
        isSpeaking={voice.isSpeaking}
        interimTranscript={voice.interimTranscript}
        voiceError={voice.voiceError}
        micLevel={voice.micLevel}
        speechDetected={voice.speechDetected}
        liveVoiceAvailable={capabilities.features.liveVoice && !liveVoiceUnsupported}
        voiceMode={voiceMode}
        onVoiceModeChange={handleVoiceModeChange}
        liveState={liveVoice.liveState}
        isLiveModelSpeaking={liveVoice.isModelSpeaking}
        liveError={liveVoice.liveError}
        onClose={() => {
          liveVoice.stopLiveSession();
          voice.stopListening();
          voice.stopSpeaking();
          setIsVoiceOpen(false);
        }}
        onLiveButtonClick={() => {
          void liveVoice.startLiveSession();
        }}
        onMicClick={() => {
          liveVoice.clearLiveError();
          void voice.startListening();
        }}
        onStopSpeaking={voice.stopSpeaking}
        onSendQuestion={handleSendQuestion}
        onReplayAudio={handleReplayMessage}
      />

      {/* Emergency Call Sheet */}
      <EmergencySheet
        isOpen={isEmergencyOpen}
        language={language}
        onClose={() => setIsEmergencyOpen(false)}
      />
    </div>
  );
}
