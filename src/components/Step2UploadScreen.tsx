import React, { useRef } from 'react';
import {
  AlertTriangle,
  Camera,
  Download,
  FileUp,
  FlaskConical,
  History,
  Loader2,
} from 'lucide-react';
import { getUiCopy } from '../lib/i18n.ts';
import type { LanguageCode } from '../types/health.ts';
import { IllustrationCard } from './IllustrationCard.tsx';
import { RetakePhotoCard } from './RetakePhotoCard.tsx';

interface Step2UploadScreenProps {
  language: LanguageCode;
  isUploading: boolean;
  uploadError: string | null;
  blurFailed: boolean;
  blurFailCount: number;
  isAiSlow: boolean;
  historyCount: number;
  onSelectFile: (file: File) => void;
  onSkipBlur: () => void;
  onRetry: () => void;
  onTryDemo: () => void;
  onOpenHistory: () => void;
}

export const Step2UploadScreen: React.FC<Step2UploadScreenProps> = ({
  language,
  isUploading,
  uploadError,
  blurFailed,
  blurFailCount,
  isAiSlow,
  historyCount,
  onSelectFile,
  onSkipBlur,
  onRetry,
  onTryDemo,
  onOpenHistory,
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

  return (
    <section
      aria-label={copy.uploadStepTitle}
      className="min-h-[calc(100vh-140px)] flex flex-col justify-center max-w-4xl mx-auto w-full py-4 sm:py-8 pb-24"
    >
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileChange}
        className="sr-only"
        aria-label={copy.takePhotoBtn}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,image/*,.txt"
        onChange={handleFileChange}
        className="sr-only"
        aria-label={copy.uploadFileBtn}
      />

      <div className="text-center mb-5 sm:mb-7 flex flex-col items-center gap-2">
        <h1 className="text-2xl sm:text-4xl font-extrabold text-[#1C2B24] tracking-tight text-balance">
          {copy.uploadStepTitle}
        </h1>
        <p className="text-[18px] sm:text-xl text-[#4A5D54] leading-relaxed">
          {copy.uploadStepHint}
        </p>
      </div>

      {isUploading ? (
        <div className="bg-white border-2 border-[#E6DFD3] rounded-3xl p-10 flex flex-col items-center justify-center gap-4 text-center min-h-[280px] shadow-sm">
          <Loader2 className="w-14 h-14 text-[#0F766E] animate-spin" />
          <p className="text-xl font-bold text-[#1C2B24]">{copy.readingReportLabel}</p>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {isAiSlow ? (
            <RetakePhotoCard
              language={language}
              isAiSlow={true}
              onSelectFile={onSelectFile}
              onRetry={onRetry}
            />
          ) : blurFailed ? (
            <RetakePhotoCard
              language={language}
              blurFailCount={blurFailCount}
              onSelectFile={onSelectFile}
              onSkipBlur={onSkipBlur}
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {/* Visual Scanning Guide Card */}
              <div className="lg:col-span-5 bg-white border-2 border-[#E6DFD3] rounded-3xl overflow-hidden flex flex-col shadow-sm">
                <div className="aspect-[4/3] bg-[#F4F9F7]">
                  <IllustrationCard
                    src="/src/assets/images/scan_report_guide_1796041495434.jpg"
                    alt={copy.scanGuideAlt}
                    fallbackVariant="scan"
                  />
                </div>
                <div className="p-4 text-center flex-1 flex items-center justify-center bg-[#FAF7F2]/60 border-t border-[#E6DFD3]">
                  <p className="text-[18px] font-semibold text-[#283B32] leading-snug">
                    {copy.scanGuideTip}
                  </p>
                </div>
              </div>

              {/* Primary Two Big Action Buttons */}
              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="min-h-[144px] sm:min-h-[164px] p-6 rounded-3xl bg-[#0F766E] hover:bg-[#115E59] text-white flex flex-col sm:flex-row lg:flex-row items-center justify-center gap-4 text-center sm:text-left transition-transform active:scale-[0.98] cursor-pointer shadow-sm"
                >
                  <span className="w-16 h-16 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
                    <Camera className="w-9 h-9" />
                  </span>
                  <span className="text-xl sm:text-2xl font-bold leading-snug">
                    {copy.takePhotoBtn}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[144px] sm:min-h-[164px] p-6 rounded-3xl bg-white hover:bg-[#F3EFE6] border-2 border-[#D8CFC0] hover:border-[#0F766E] text-[#1C2B24] flex flex-col sm:flex-row lg:flex-row items-center justify-center gap-4 text-center sm:text-left transition-transform active:scale-[0.98] cursor-pointer shadow-sm"
                >
                  <span className="w-16 h-16 rounded-2xl bg-[#E6F4F1] text-[#0F766E] flex items-center justify-center shrink-0">
                    <FileUp className="w-9 h-9" />
                  </span>
                  <span className="text-xl sm:text-2xl font-bold leading-snug">
                    {copy.uploadFileBtn}
                  </span>
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={onTryDemo}
              className={`min-h-[64px] px-6 py-4 rounded-2xl bg-[#FEF3C7] hover:bg-[#FDE68A] border-2 border-[#F59E0B]/40 text-[#78350F] text-xl font-bold flex items-center justify-center gap-3 transition-colors cursor-pointer shadow-sm ${
                historyCount === 0 ? 'sm:col-span-2' : ''
              }`}
            >
              <FlaskConical className="w-7 h-7 shrink-0" />
              <span>{copy.tryDemoBtn}</span>
            </button>

            {historyCount > 0 && (
              <button
                type="button"
                onClick={onOpenHistory}
                className="min-h-[64px] px-6 py-4 rounded-2xl bg-white hover:bg-[#E6F4F1] border-2 border-[#CBE2DA] text-[#0F766E] text-xl font-bold flex items-center justify-center gap-3 transition-colors cursor-pointer shadow-sm"
              >
                <History className="w-6 h-6 shrink-0" />
                <span>
                  {copy.navHistory} · {historyCount}
                </span>
              </button>
            )}
          </div>

          <div className="flex justify-center pt-1">
            <a
              href="/api/sample-report/pdf"
              download="swasth_vaani_sample_report_fictional.pdf"
              className="min-h-[56px] px-4 py-2 text-[18px] font-semibold text-[#0F766E] hover:underline inline-flex items-center gap-2"
            >
              <Download className="w-5 h-5" />
              <span>{copy.downloadSamplePdf}</span>
            </a>
          </div>
        </div>
      )}

      {uploadError && (
        <div
          role="alert"
          className="mt-5 rounded-2xl border-2 border-[#FCA5A5] bg-[#FEF2F2] p-4 text-[18px] text-[#991B1B] flex items-start gap-3 shadow-sm"
        >
          <AlertTriangle className="w-6 h-6 shrink-0 mt-1" />
          <span>{uploadError}</span>
        </div>
      )}
    </section>
  );
};
