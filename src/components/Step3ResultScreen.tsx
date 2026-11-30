import React from 'react';
import { AlertTriangle, CheckCircle2, PhoneCall, Square, Upload, Volume2 } from 'lucide-react';
import { getUiCopy } from '../lib/i18n.ts';
import type { ExtractedReport, LabFinding, LanguageCode } from '../types/health.ts';
import { IllustrationCard } from './IllustrationCard.tsx';
import { RetakePhotoCard } from './RetakePhotoCard.tsx';

interface Step3ResultScreenProps {
  language: LanguageCode;
  report: ExtractedReport;
  blurFailed?: boolean;
  speakingCardId: string | null;
  onPlayAudio: (cardId: string, text: string) => void;
  onStopAudio: () => void;
  onUploadAnother: () => void;
  onSelectFile: (file: File) => void;
}

type VisualTier = 'green' | 'yellow' | 'red';

function computeTierAndPosition(finding: LabFinding): {
  tier: VisualTier;
  markerPercent: number;
} {
  const num = Number.parseFloat(finding.value.replace(/,/g, ''));
  const rangeMatch = finding.referenceRange.match(
    /(\d+(?:,\d+)*(?:\.\d+)?)\s*[-–to]+\s*(\d+(?:,\d+)*(?:\.\d+)?)/i,
  );

  let low = rangeMatch ? Number.parseFloat(rangeMatch[1].replace(/,/g, '')) : NaN;
  let high = rangeMatch ? Number.parseFloat(rangeMatch[2].replace(/,/g, '')) : NaN;

  if (!Number.isFinite(low) || !Number.isFinite(high)) {
    const upperOnly = finding.referenceRange.match(/<\s*(\d+(?:,\d+)*(?:\.\d+)?)/);
    if (upperOnly) {
      low = 0;
      high = Number.parseFloat(upperOnly[1].replace(/,/g, ''));
    }
  }

  let markerPercent = 50;
  if (Number.isFinite(num) && Number.isFinite(low) && Number.isFinite(high) && high > low) {
    const span = high - low;
    if (num < low) {
      const deficitRatio = Math.min(1, (low - num) / (span * 0.8 + low * 0.25));
      markerPercent = Math.max(6, 25 - deficitRatio * 19);
    } else if (num > high) {
      const excessRatio = Math.min(1, (num - high) / (span * 0.8 + high * 0.25));
      markerPercent = Math.min(94, 75 + excessRatio * 19);
    } else {
      const inRangeRatio = (num - low) / span;
      markerPercent = 28 + inRangeRatio * 44;
    }
  } else if (finding.status === 'low') {
    markerPercent = 16;
  } else if (finding.status === 'high') {
    markerPercent = 84;
  }

  if (finding.status === 'normal') {
    return { tier: 'green', markerPercent };
  }

  if (finding.status === 'low') {
    if (Number.isFinite(num) && Number.isFinite(low) && low > 0 && num < low * 0.78) {
      return { tier: 'red', markerPercent };
    }
    return { tier: 'yellow', markerPercent };
  }

  if (finding.status === 'high') {
    if (Number.isFinite(num) && Number.isFinite(high) && high > 0 && num > high * 1.3) {
      return { tier: 'red', markerPercent };
    }
    return { tier: 'yellow', markerPercent };
  }

  return { tier: 'yellow', markerPercent };
}

function getOneLineNote(note: string): string {
  const clean = note.trim();
  if (!clean) return '';
  const firstSentence = clean.split(/(?<=[.।!?])\s+/)[0] ?? clean;
  return firstSentence;
}

export const Step3ResultScreen: React.FC<Step3ResultScreenProps> = ({
  language,
  report,
  blurFailed = false,
  speakingCardId,
  onPlayAudio,
  onStopAudio,
  onUploadAnother,
  onSelectFile,
}) => {
  const copy = getUiCopy(language);
  const summarySpeaking = speakingCardId === 'summary';
  const showRetakeCard = blurFailed || report.needsReupload;
  const hasAbnormalFinding = report.findings.some(
    (f) => f.status === 'high' || f.status === 'low',
  );

  const metaParts = [report.reportType, report.reportDate, report.labName]
    .map((p) => p?.trim())
    .filter((p) => Boolean(p) && p !== 'Not specified');

  return (
    <section aria-label={copy.resultsTitle} className="max-w-4xl mx-auto w-full py-4 pb-28 flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1C2B24] tracking-tight">
          {copy.resultsTitle}
        </h1>
        {metaParts.length > 0 && (
          <p className="text-base font-semibold text-[#0F766E] flex flex-wrap items-center gap-x-2">
            {metaParts.map((part, i) => (
              <React.Fragment key={`${part}-${i}`}>
                {i > 0 && <span aria-hidden="true">·</span>}
                <span>{part}</span>
              </React.Fragment>
            ))}
          </p>
        )}
        <p className="text-[18px] text-[#4A5D54]">{copy.disclaimerShort}</p>
      </div>

      {report.isSample && (
        <div className="rounded-2xl border-2 border-[#F59E0B]/40 bg-[#FEF3C7] px-4 py-3 text-[18px] font-semibold text-[#78350F]">
          {copy.sampleWarning}
        </div>
      )}

      {showRetakeCard && (
        <RetakePhotoCard
          language={language}
          retakeReason={
            blurFailed
              ? undefined
              : report.retakeReason || report.unreadableOrMissingNotes || undefined
          }
          onSelectFile={onSelectFile}
        />
      )}

      {/* Talk to a Doctor (eSanjeevani) card when any finding is high or low */}
      {hasAbnormalFinding && !showRetakeCard && (
        <div className="bg-[#FEF3C7] border-2 border-[#F59E0B]/60 rounded-3xl p-6 flex flex-col sm:flex-row items-center justify-between gap-5 shadow-sm">
          <div className="flex items-center gap-4 text-center sm:text-left">
            <span className="w-14 h-14 rounded-2xl bg-[#F59E0B]/30 text-[#92400E] flex items-center justify-center shrink-0 mx-auto sm:mx-0">
              <PhoneCall className="w-7 h-7" />
            </span>
            <div className="flex flex-col gap-1">
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#78350F]">
                {copy.talkToDoctorTitle}
              </h2>
              <p className="text-[18px] text-[#92400E] leading-relaxed">
                {copy.nearestPhcText}
              </p>
            </div>
          </div>
          <a
            href="https://esanjeevani.mohfw.gov.in"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[56px] px-6 py-3.5 rounded-2xl bg-[#D97706] hover:bg-[#B45309] text-white text-xl font-bold inline-flex items-center justify-center gap-2.5 transition-colors shrink-0 shadow-sm w-full sm:w-auto"
          >
            <span>{copy.esanjeevaniBtn}</span>
          </a>
        </div>
      )}

      {/* Plain Summary Card */}
      {!showRetakeCard && report.summaryPlain && (
        <div className="bg-white border-2 border-[#E6DFD3] rounded-3xl p-5 flex flex-col sm:flex-row gap-4 sm:gap-5 items-stretch shadow-sm">
          <div className="hidden sm:block w-36 shrink-0 rounded-2xl overflow-hidden bg-[#F4F9F7] border border-[#E6DFD3]">
            <IllustrationCard
              src="/src/assets/images/voice_care_companion_1796041496815.jpg"
              alt={copy.voiceCompanionAlt}
              fallbackVariant="voice"
            />
          </div>
          <div className="flex-1 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-xl font-bold text-[#1C2B24]">{copy.summaryTitle}</h2>
              <button
                type="button"
                onClick={() =>
                  summarySpeaking
                    ? onStopAudio()
                    : onPlayAudio('summary', report.summaryPlain)
                }
                className={`min-h-[56px] px-5 py-2.5 rounded-2xl font-bold text-[18px] inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  summarySpeaking
                    ? 'bg-[#B91C1C] text-white'
                    : 'bg-[#0F766E] hover:bg-[#115E59] text-white'
                }`}
              >
                {summarySpeaking ? <Square className="w-5 h-5 fill-current" /> : <Volume2 className="w-6 h-6" />}
                <span>{summarySpeaking ? copy.stopBtn : copy.playBtn}</span>
              </button>
            </div>
            <p className="text-[18px] text-[#283B32] leading-relaxed">{report.summaryPlain}</p>
          </div>
        </div>
      )}

      {/* Unreadable or Partial Warning */}
      {report.findings.length === 0 ? (
        !showRetakeCard && (
          <div className="bg-white border-2 border-[#FCA5A5] rounded-2xl p-6 flex flex-col items-start gap-4 shadow-sm">
            <div className="flex items-center gap-3 text-[#991B1B]">
              <AlertTriangle className="w-8 h-8 shrink-0" />
              <h2 className="text-xl font-bold">{copy.unreadableTitle}</h2>
            </div>
            {report.unreadableOrMissingNotes && (
              <p className="text-[18px] text-[#33413A] leading-relaxed">
                {report.unreadableOrMissingNotes}
              </p>
            )}
            <button
              type="button"
              onClick={onUploadAnother}
              className="min-h-[56px] px-6 py-3 rounded-2xl bg-[#0F766E] hover:bg-[#115E59] text-white text-[18px] font-bold inline-flex items-center gap-2.5 cursor-pointer"
            >
              <Upload className="w-5 h-5" />
              <span>{copy.tryAgainBtn}</span>
            </button>
          </div>
        )
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {report.findings.map((finding, idx) => {
            const cardId = `lab-${idx}`;
            const isSpeaking = speakingCardId === cardId;
            const { tier, markerPercent } = computeTierAndPosition(finding);
            const statusText = copy.statusLabels[finding.status] ?? copy.statusLabels.unknown;
            const shortLine = getOneLineNote(finding.simpleNote);
            const spokenText = `${finding.testName}: ${finding.value} ${finding.unit}. ${statusText}. ${shortLine}`;

            const statusBadgeClass =
              tier === 'green'
                ? 'bg-[#DCFCE7] text-[#166534] border border-[#86EFAC]'
                : tier === 'red'
                  ? 'bg-[#FEE2E2] text-[#991B1B] border border-[#FCA5A5]'
                  : 'bg-[#FEF3C7] text-[#92400E] border border-[#FCD34D]';

            const statusDotClass =
              tier === 'green'
                ? 'bg-[#16A34A]'
                : tier === 'red'
                  ? 'bg-[#DC2626]'
                  : 'bg-[#D97706]';

            return (
              <article
                key={`${finding.testName}-${idx}`}
                className="bg-white border-2 border-[#E6DFD3] rounded-2xl p-5 flex flex-col justify-between gap-4 shadow-sm"
              >
                <div className="flex flex-col gap-3">
                  {/* Test Name + Green/Yellow/Red Status */}
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-xl font-bold text-[#1C2B24] leading-snug">
                      {finding.testName}
                    </h2>
                    <span
                      className={`px-3 py-1.5 rounded-xl text-[18px] font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 ${statusBadgeClass}`}
                    >
                      {tier === 'green' ? (
                        <CheckCircle2 className="w-5 h-5 shrink-0" />
                      ) : (
                        <span className={`w-3.5 h-3.5 rounded-full shrink-0 ${statusDotClass}`} />
                      )}
                      <span>{statusText}</span>
                    </span>
                  </div>

                  {/* Numeric Value */}
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-3xl font-extrabold font-mono tabular-nums text-[#1C2B24]">
                      {finding.value}
                    </span>
                    <span className="text-[18px] font-medium text-[#4A5D54]">{finding.unit}</span>
                    <span className="text-[18px] text-[#5C6F66] ml-auto">
                      {copy.refPrefix} {finding.referenceRange}
                    </span>
                  </div>

                  {/* Visual Range Bar */}
                  <div className="pt-1 pb-2" aria-hidden="true">
                    <div className="relative h-4 rounded-full overflow-hidden flex bg-[#E5E7EB]">
                      <div className="w-[10%] bg-[#FCA5A5]" />
                      <div className="w-[15%] bg-[#FDE68A]" />
                      <div className="w-[50%] bg-[#86EFAC]" />
                      <div className="w-[15%] bg-[#FDE68A]" />
                      <div className="w-[10%] bg-[#FCA5A5]" />
                    </div>
                    <div className="relative h-0">
                      <div
                        style={{ left: `${markerPercent}%` }}
                        className="absolute -top-5 -translate-x-1/2 w-6 h-6 rounded-full bg-[#1C2B24] border-4 border-white shadow-md"
                      />
                    </div>
                  </div>

                  {/* One-line Plain Explanation */}
                  {shortLine && (
                    <p className="text-[18px] text-[#33413A] leading-relaxed">{shortLine}</p>
                  )}
                </div>

                {/* Big Play Button */}
                <button
                  type="button"
                  onClick={() => (isSpeaking ? onStopAudio() : onPlayAudio(cardId, spokenText))}
                  className={`min-h-[56px] w-full px-4 py-3 rounded-2xl font-bold text-[18px] inline-flex items-center justify-center gap-2.5 transition-colors cursor-pointer ${
                    isSpeaking
                      ? 'bg-[#B91C1C] text-white'
                      : 'bg-[#F4F9F7] hover:bg-[#E6F4F1] border-2 border-[#CBE2DA] text-[#0F766E]'
                  }`}
                >
                  {isSpeaking ? (
                    <Square className="w-5 h-5 fill-current" />
                  ) : (
                    <Volume2 className="w-6 h-6" />
                  )}
                  <span>{isSpeaking ? copy.stopBtn : copy.playBtn}</span>
                </button>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
