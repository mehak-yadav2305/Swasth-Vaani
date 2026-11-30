import React, { useEffect, useRef, useState } from 'react';
import {
  AlertOctagon,
  ExternalLink,
  Loader2,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Send,
  Square,
  Stethoscope,
  Volume2,
  X,
} from 'lucide-react';
import type { LiveConnectionState } from '../hooks/useLiveVoice.ts';
import { getUiCopy } from '../lib/i18n.ts';
import type { ChatMessage, LanguageCode } from '../types/health.ts';
import { IllustrationCard } from './IllustrationCard.tsx';

export type VoiceInteractionMode = 'live' | 'turn';

interface Step4VoiceOverlayProps {
  isOpen: boolean;
  language: LanguageCode;
  messages: ChatMessage[];
  isThinking: boolean;
  isListening: boolean;
  isTranscribing: boolean;
  isSpeaking: boolean;
  interimTranscript: string;
  voiceError: string | null;
  micLevel: number;
  speechDetected: boolean;
  liveVoiceAvailable: boolean;
  voiceMode: VoiceInteractionMode;
  onVoiceModeChange: (mode: VoiceInteractionMode) => void;
  liveState: LiveConnectionState;
  isLiveModelSpeaking: boolean;
  liveError: string | null;
  onClose: () => void;
  onLiveButtonClick: () => void;
  onMicClick: () => void;
  onStopSpeaking: () => void;
  onSendQuestion: (question: string, inputMethod: 'voice' | 'text') => void;
  onReplayAudio: (message: ChatMessage) => void;
}

export const Step4VoiceOverlay: React.FC<Step4VoiceOverlayProps> = ({
  isOpen,
  language,
  messages,
  isThinking,
  isListening,
  isTranscribing,
  isSpeaking,
  interimTranscript,
  voiceError,
  micLevel,
  speechDetected,
  liveVoiceAvailable,
  voiceMode,
  onVoiceModeChange,
  liveState,
  isLiveModelSpeaking,
  liveError,
  onClose,
  onLiveButtonClick,
  onMicClick,
  onStopSpeaking,
  onSendQuestion,
  onReplayAudio,
}) => {
  const copy = getUiCopy(language);
  const [typedText, setTypedText] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [isOpen, messages, isThinking]);

  useEffect(() => {
    if (isOpen && (voiceError || liveError)) {
      inputRef.current?.focus();
    }
  }, [isOpen, voiceError, liveError]);

  if (!isOpen) return null;

  const isLiveMode = liveVoiceAvailable && voiceMode === 'live';
  const activeError = isLiveMode ? liveError : voiceError || liveError;

  const turnStatus = isListening
    ? copy.listeningLabel
    : isTranscribing || isThinking
      ? copy.processingLabel
      : isSpeaking
        ? copy.speakingLabel
        : copy.tapToSpeak;

  const liveStatus =
    liveState === 'connecting'
      ? copy.connectingLiveLabel
      : liveState === 'active'
        ? isLiveModelSpeaking
          ? copy.speakingLabel
          : copy.activeLiveLabel
        : copy.startLiveBtn;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = typedText.trim();
    if (!clean || isThinking) return;
    setTypedText('');
    onSendQuestion(clean, 'text');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={copy.voicePanelTitle}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
    >
      <div className="w-full sm:max-w-2xl bg-[#FAF7F2] rounded-t-3xl sm:rounded-3xl border-2 border-[#E6DFD3] max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Overlay Header */}
        <div className="bg-white border-b border-[#E6DFD3] px-5 py-3.5 flex items-center justify-between gap-3">
          <h2 className="text-xl font-extrabold text-[#1C2B24] truncate">{copy.voicePanelTitle}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={copy.closeBtn}
            className="min-h-[56px] min-w-[56px] px-3 rounded-2xl bg-[#F3EFE6] hover:bg-[#E6DFD3] text-[#1C2B24] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Scrollable Chat & Mic Area */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 flex flex-col gap-4">
          {/* Mic Dock */}
          <div className="bg-white border-2 border-[#E6DFD3] rounded-2xl p-5 flex flex-col items-center text-center gap-4">
            {liveVoiceAvailable && (
              <div className="inline-flex items-center gap-1 p-1 bg-[#F3EFE6] rounded-2xl">
                <button
                  type="button"
                  onClick={() => onVoiceModeChange('live')}
                  className={`min-h-[48px] px-4 rounded-xl text-[18px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    isLiveMode ? 'bg-[#0F766E] text-white' : 'text-[#33413A]'
                  }`}
                >
                  {copy.liveModeLabel}
                </button>
                <button
                  type="button"
                  onClick={() => onVoiceModeChange('turn')}
                  className={`min-h-[48px] px-4 rounded-xl text-[18px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    !isLiveMode ? 'bg-[#0F766E] text-white' : 'text-[#33413A]'
                  }`}
                >
                  {copy.tapModeLabel}
                </button>
              </div>
            )}

            {isLiveMode ? (
              <>
                <div className="relative flex items-center justify-center">
                  {liveState === 'active' && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full bg-[#0F766E]/30 animate-voice-ring"
                    />
                  )}
                  <button
                    type="button"
                    onClick={onLiveButtonClick}
                    aria-label={liveState === 'active' ? copy.endLiveBtn : copy.startLiveBtn}
                    className={`relative z-10 w-24 h-24 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-95 ${
                      liveState === 'active'
                        ? 'bg-[#DC2626] text-white'
                        : 'bg-[#0F766E] hover:bg-[#115E59] text-white'
                    }`}
                  >
                    {liveState === 'connecting' ? (
                      <Loader2 className="w-10 h-10 animate-spin" />
                    ) : liveState === 'active' ? (
                      <PhoneOff className="w-10 h-10" />
                    ) : (
                      <PhoneCall className="w-10 h-10" />
                    )}
                  </button>
                </div>
                <p className="text-xl font-bold text-[#1C2B24]" aria-live="polite">
                  {liveStatus}
                </p>
              </>
            ) : (
              <>
                <div className="relative flex items-center justify-center">
                  {isListening && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full bg-[#0F766E]/30 animate-voice-ring"
                    />
                  )}
                  <button
                    type="button"
                    onClick={onMicClick}
                    disabled={isThinking || isTranscribing}
                    aria-label={isListening ? copy.stopListening : copy.tapToSpeak}
                    className={`relative z-10 w-24 h-24 rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-95 disabled:opacity-60 ${
                      isListening
                        ? 'bg-[#DC2626] text-white'
                        : 'bg-[#0F766E] hover:bg-[#115E59] text-white'
                    }`}
                  >
                    {isThinking || isTranscribing ? (
                      <Loader2 className="w-10 h-10 animate-spin" />
                    ) : isListening ? (
                      <MicOff className="w-10 h-10" />
                    ) : (
                      <Mic className="w-10 h-10" />
                    )}
                  </button>
                </div>

                <p className="text-xl font-bold text-[#1C2B24]" aria-live="polite">
                  {isListening && speechDetected ? copy.voiceHeardLabel : turnStatus}
                </p>

                {isListening && (
                  <div
                    aria-hidden="true"
                    className="h-8 flex items-center justify-center gap-1.5"
                  >
                    {[0.55, 0.85, 1, 0.85, 0.55].map((weight, idx) => {
                      const heightPx = Math.max(8, Math.round(8 + micLevel * 22 * weight));
                      return (
                        <span
                          key={idx}
                          style={{ height: `${heightPx}px` }}
                          className="w-2 rounded-full bg-[#0F766E] transition-all duration-75"
                        />
                      );
                    })}
                  </div>
                )}

                {interimTranscript && (
                  <p className="text-[18px] text-[#0F766E] font-semibold bg-[#F4F9F7] border border-[#CBE2DA] rounded-2xl px-4 py-2">
                    “{interimTranscript}”
                  </p>
                )}

                {isSpeaking && (
                  <button
                    type="button"
                    onClick={onStopSpeaking}
                    className="min-h-[56px] px-5 py-2.5 rounded-2xl bg-[#F3EFE6] border border-[#D8CFC0] text-[18px] font-bold text-[#1C2B24] inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Square className="w-5 h-5 fill-current" />
                    <span>{copy.stopBtn}</span>
                  </button>
                )}
              </>
            )}

            {activeError && (
              <div
                role="status"
                className="w-full rounded-2xl border border-[#F59E0B]/50 bg-[#FEF3C7] px-4 py-3 text-[18px] text-[#78350F]"
              >
                {activeError}
              </div>
            )}

            {/* Quick Voice Chips */}
            <div className="w-full pt-2 border-t border-[#E6DFD3]">
              <p className="text-[18px] font-semibold text-[#4A5D54] mb-2">{copy.suggestedTitle}</p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {copy.suggestedQuestions.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={isThinking}
                    onClick={() => onSendQuestion(q, 'voice')}
                    className="min-h-[56px] px-4 py-2.5 rounded-2xl bg-[#FAF7F2] hover:bg-[#E6F4F1] border border-[#D8CFC0] text-[18px] font-semibold text-[#1C2B24] cursor-pointer disabled:opacity-50"
                  >
                    “{q}”
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Conversation History */}
          <div className="flex flex-col gap-3" aria-live="polite">
            {messages.length === 0 ? (
              <div className="bg-white border-2 border-[#E6DFD3] rounded-2xl p-4 flex items-center gap-4">
                <div className="w-24 sm:w-28 aspect-[4/3] rounded-xl overflow-hidden bg-[#F4F9F7] shrink-0 border border-[#E6DFD3]">
                  <IllustrationCard
                    src="/src/assets/images/voice_care_companion_1796041496815.jpg"
                    alt={copy.voiceCompanionAlt}
                    fallbackVariant="voice"
                  />
                </div>
                <p className="text-[18px] text-[#4A5D54] leading-relaxed">{copy.emptyChatHint}</p>
              </div>
            ) : (
              messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col max-w-[92%] ${
                      isUser ? 'self-end items-end' : 'self-start items-start'
                    }`}
                  >
                    <div
                      className={`rounded-2xl px-4 py-3.5 text-[18px] leading-relaxed ${
                        isUser
                          ? 'bg-[#0F766E] text-white'
                          : msg.isEmergency
                            ? 'bg-[#FEF2F2] border-2 border-[#FCA5A5] text-[#7F1D1D]'
                            : 'bg-white border-2 border-[#E6DFD3] text-[#1C2B24]'
                      }`}
                    >
                      {msg.isEmergency && (
                        <div className="flex items-center gap-2 font-bold text-[#DC2626] mb-1.5">
                          <AlertOctagon className="w-5 h-5" />
                          <span>{copy.emergencyTitle}</span>
                        </div>
                      )}
                      <p className="whitespace-pre-line">{msg.text}</p>
                    </div>

                    {!isUser && msg.needsDoctor && (
                      <div className="mt-2.5 w-full rounded-2xl bg-[#FAF7F2] border-2 border-[#CBE2DA] p-4 flex flex-col gap-3">
                        <div className="flex items-center gap-2 text-[#0F766E] font-extrabold text-xl">
                          <Stethoscope className="w-6 h-6 shrink-0" />
                          <span>{copy.talkToDoctorTitle}</span>
                        </div>
                        <a
                          href="https://esanjeevani.mohfw.gov.in"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[56px] px-4 py-3 rounded-2xl bg-[#0F766E] hover:bg-[#115E59] text-white font-bold text-[18px] inline-flex items-center justify-center gap-2 transition-colors"
                        >
                          <span>{copy.esanjeevaniBtn}</span>
                          <ExternalLink className="w-5 h-5 shrink-0" />
                        </a>
                        <p className="text-[18px] text-[#283B32] font-medium leading-snug">
                          {copy.nearestPhcText}
                        </p>
                        <p className="text-[18px] font-bold text-[#DC2626] leading-snug">
                          {copy.emergencyLineText}
                        </p>
                      </div>
                    )}

                    <div className="mt-1 px-1 flex flex-wrap items-center gap-2 text-base text-[#5C6F66]">
                      <span>
                        {isUser
                          ? msg.inputMethod === 'voice'
                            ? copy.spokenTag
                            : copy.typedTag
                          : copy.appName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{msg.timestamp}</span>
                      {!isUser && (
                        <>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() => onReplayAudio(msg)}
                            className="min-h-[48px] px-3 rounded-xl bg-[#E6F4F1] text-[#0F766E] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Volume2 className="w-5 h-5" />
                            <span>{copy.playBtn}</span>
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {isThinking && (
              <div className="self-start rounded-2xl bg-white border-2 border-[#E6DFD3] px-4 py-3 text-[18px] text-[#4A5D54] inline-flex items-center gap-2.5">
                <Loader2 className="w-5 h-5 text-[#0F766E] animate-spin" />
                <span>{copy.processingLabel}</span>
              </div>
            )}
            <div ref={endRef} />
          </div>
        </div>

        {/* Text Fallback Input */}
        <form
          onSubmit={handleSubmit}
          className="bg-white border-t border-[#E6DFD3] p-3.5 flex items-center gap-2.5"
        >
          <input
            ref={inputRef}
            type="text"
            value={typedText}
            onChange={(e) => setTypedText(e.target.value)}
            placeholder={copy.typePlaceholder}
            className="flex-1 min-h-[56px] px-4 py-2.5 rounded-2xl border-2 border-[#D8CFC0] bg-[#FAF7F2] text-[18px] text-[#1C2B24] placeholder:text-[#5C6F66] focus:outline-none focus:border-[#0F766E]"
          />
          <button
            type="submit"
            disabled={!typedText.trim() || isThinking}
            className="min-h-[56px] px-5 py-2.5 rounded-2xl bg-[#1C2B24] hover:bg-[#2B4036] text-white text-[18px] font-bold inline-flex items-center gap-2 disabled:opacity-45 cursor-pointer shrink-0"
          >
            <Send className="w-5 h-5" />
            <span>{copy.sendBtn}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
