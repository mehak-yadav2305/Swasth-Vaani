import React, { useRef } from 'react';
import { AlertTriangle, Camera, Clock, FileUp, Maximize2, RefreshCw, Smartphone, Sun } from 'lucide-react';
import { getUiCopy } from '../lib/i18n.ts';
import type { LanguageCode } from '../types/health.ts';

interface RetakePhotoCardProps {
  language: LanguageCode;
  retakeReason?: string;
  isAiSlow?: boolean;
  blurFailCount?: number;
  onSelectFile: (file: File) => void;
  onSkipBlur?: () => void;
  onRetry?: () => void;
}

export const RetakePhotoCard: React.FC<RetakePhotoCardProps> = ({
  language,
  retakeReason,
  isAiSlow = false,
  blurFailCount = 0,
  onSelectFile,
  onSkipBlur,
  onRetry,
}) => {
  const copy = getUiCopy(language);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 10 * 1024 * 1024) {
        alert(copy.fileTooLargeError);
        e.target.value = '';
        return;
      }
      onSelectFile(file);
      e.target.value = '';
    }
  };

  if (isAiSlow) {
    return (
      <div
        role="alert"
        className="bg-white border-2 border-[#F59E0B]/60 rounded-3xl p-6 flex flex-col gap-5 shadow-sm"
      >
        <div className="flex items-start gap-3 text-[#92400E]">
          <Clock className="w-8 h-8 shrink-0 mt-0.5" />
          <div className="flex flex-col gap-1">
            <h2 className="text-xl sm:text-2xl font-extrabold leading-snug">
              {copy.aiServiceSlowTitle}
            </h2>
            <p className="text-[18px] text-[#4A5D54] leading-relaxed">
              {copy.unreadableTitle}
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="min-h-[60px] px-6 py-3.5 rounded-2xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xl font-bold inline-flex items-center justify-center gap-2.5 cursor-pointer shadow-sm"
            >
              <RefreshCw className="w-6 h-6 shrink-0" />
              <span>{copy.retryBtn}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[60px] px-6 py-3.5 rounded-2xl bg-white hover:bg-[#F3EFE6] border-2 border-[#D8CFC0] text-[#1C2B24] text-xl font-bold inline-flex items-center justify-center gap-2.5 cursor-pointer"
          >
            <FileUp className="w-6 h-6 text-[#0F766E] shrink-0" />
            <span>{copy.uploadFileBtn}</span>
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,image/*,.txt"
          onChange={handleFileChange}
          className="sr-only"
          aria-label={copy.uploadFileBtn}
        />
      </div>
    );
  }

  return (
    <div
      role="alert"
      className="bg-white border-2 border-[#FCA5A5] rounded-3xl p-6 flex flex-col gap-5 shadow-sm"
    >
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileChange}
        className="sr-only"
        aria-label={copy.takePhotoAgainBtn}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,image/*,.txt"
        onChange={handleFileChange}
        className="sr-only"
        aria-label={copy.uploadFileBtn}
      />

      <div className="flex items-start gap-3 text-[#991B1B]">
        <AlertTriangle className="w-8 h-8 shrink-0 mt-0.5" />
        <div className="flex flex-col gap-1">
          <h2 className="text-xl sm:text-2xl font-extrabold leading-snug">
            {copy.photoNotClearTitle}
          </h2>
          {retakeReason && (
            <p className="text-[18px] text-[#4A5D54] leading-relaxed">{retakeReason}</p>
          )}
        </div>
      </div>

      {/* 3 Clear Photo Tips */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-2xl bg-[#FAF7F2] border border-[#E6DFD3] p-4 flex items-center gap-3">
          <Sun className="w-7 h-7 text-[#D97706] shrink-0" />
          <span className="text-[18px] font-semibold text-[#1C2B24] leading-snug">
            {copy.photoTipLight}
          </span>
        </div>
        <div className="rounded-2xl bg-[#FAF7F2] border border-[#E6DFD3] p-4 flex items-center gap-3">
          <Smartphone className="w-7 h-7 text-[#0F766E] shrink-0" />
          <span className="text-[18px] font-semibold text-[#1C2B24] leading-snug">
            {copy.photoTipSteady}
          </span>
        </div>
        <div className="rounded-2xl bg-[#FAF7F2] border border-[#E6DFD3] p-4 flex items-center gap-3">
          <Maximize2 className="w-7 h-7 text-[#0F766E] shrink-0" />
          <span className="text-[18px] font-semibold text-[#1C2B24] leading-snug">
            {copy.photoTipFrame}
          </span>
        </div>
      </div>

      {/* Re-upload Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => cameraInputRef.current?.click()}
          className="min-h-[60px] px-5 py-3.5 rounded-2xl bg-[#0F766E] hover:bg-[#115E59] text-white text-xl font-bold inline-flex items-center justify-center gap-2.5 cursor-pointer shadow-sm"
        >
          <Camera className="w-6 h-6 shrink-0" />
          <span>{copy.takePhotoAgainBtn}</span>
        </button>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="min-h-[60px] px-5 py-3.5 rounded-2xl bg-white hover:bg-[#F3EFE6] border-2 border-[#D8CFC0] text-[#1C2B24] text-xl font-bold inline-flex items-center justify-center gap-2.5 cursor-pointer"
        >
          <FileUp className="w-6 h-6 text-[#0F766E] shrink-0" />
          <span>{copy.uploadFileBtn}</span>
        </button>
      </div>

      {/* If blur check failed twice, show "Use this photo anyway" button */}
      {blurFailCount >= 2 && onSkipBlur && (
        <div className="pt-2 border-t border-[#FCA5A5]/40 flex justify-center">
          <button
            type="button"
            onClick={onSkipBlur}
            className="min-h-[52px] px-6 py-3 rounded-2xl bg-[#FEF3C7] hover:bg-[#FDE68A] border-2 border-[#F59E0B] text-[#78350F] text-lg font-bold inline-flex items-center gap-2 cursor-pointer transition-colors shadow-sm"
          >
            <span>{copy.skipBlurBtn}</span>
          </button>
        </div>
      )}
    </div>
  );
};
