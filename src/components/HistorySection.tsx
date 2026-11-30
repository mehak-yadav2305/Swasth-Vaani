import React from 'react';
import { ArrowRight, FileText, History, MessageCircle, Trash2, Upload } from 'lucide-react';
import { getLanguageOption, getUiCopy } from '../lib/i18n.ts';
import type { LanguageCode, ReportHistoryEntry } from '../types/health.ts';
import { IllustrationCard } from './IllustrationCard.tsx';

interface HistorySectionProps {
  language: LanguageCode;
  entries: ReportHistoryEntry[];
  onOpenEntry: (entry: ReportHistoryEntry) => void;
  onDeleteEntry: (id: string) => void;
  onClearAll: () => void;
  onGoToUpload: () => void;
}

function formatSavedDate(iso: string, bcp47: string): string {
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return '';
    return dt.toLocaleString(bcp47, {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const HistorySection: React.FC<HistorySectionProps> = ({
  language,
  entries,
  onOpenEntry,
  onDeleteEntry,
  onClearAll,
  onGoToUpload,
}) => {
  const copy = getUiCopy(language);
  const langOption = getLanguageOption(language);

  return (
    <section
      aria-label={copy.historyTitle}
      className="max-w-5xl mx-auto w-full py-5 sm:py-8 pb-28 flex flex-col gap-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#E6F4F1] text-[#0F766E] flex items-center justify-center shrink-0 mt-0.5">
            <History className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1C2B24] tracking-tight">
              {copy.historyTitle}
            </h1>
            <p className="text-[18px] text-[#4A5D54] mt-1">{copy.historySubtitle}</p>
          </div>
        </div>

        {entries.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="min-h-[48px] px-4 py-2 rounded-2xl bg-white hover:bg-[#FEF2F2] border-2 border-[#E6DFD3] hover:border-[#FCA5A5] text-[#991B1B] text-[18px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors self-start sm:self-auto shrink-0"
          >
            <Trash2 className="w-5 h-5" />
            <span>{copy.historyClearAllBtn}</span>
          </button>
        )}
      </div>

      {entries.length === 0 ? (
        <div className="bg-white border-2 border-[#E6DFD3] rounded-3xl p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-6 items-center shadow-sm">
          <div className="md:col-span-5 aspect-[4/3] rounded-2xl overflow-hidden bg-[#F4F9F7] border border-[#E6DFD3]">
            <IllustrationCard
              src="/src/assets/images/voice_care_companion_1796041496815.jpg"
              alt={copy.voiceCompanionAlt}
              fallbackVariant="voice"
            />
          </div>
          <div className="md:col-span-7 flex flex-col items-start gap-4">
            <h2 className="text-2xl font-extrabold text-[#1C2B24] leading-snug">
              {copy.historyEmptyTitle}
            </h2>
            <p className="text-[18px] text-[#4A5D54] leading-relaxed">{copy.historyEmptyHint}</p>
            <button
              type="button"
              onClick={onGoToUpload}
              className="min-h-[56px] px-6 py-3.5 rounded-2xl bg-[#0F766E] hover:bg-[#115E59] text-white text-[18px] font-bold inline-flex items-center gap-2.5 cursor-pointer transition-transform active:scale-[0.98]"
            >
              <Upload className="w-5 h-5" />
              <span>{copy.historyUploadNowBtn}</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {entries.map((entry) => {
            const title = entry.report.reportType || entry.report.fileName;
            const dateLabel = formatSavedDate(entry.savedAt, langOption.bcp47);
            const userQuestionCount = entry.messages.filter((m) => m.role === 'user').length;
            const latestQuestion = [...entry.messages]
              .reverse()
              .find((m) => m.role === 'user')?.text;

            return (
              <article
                key={entry.id}
                className="bg-white border-2 border-[#E6DFD3] hover:border-[#0F766E]/60 rounded-3xl p-5 flex flex-col justify-between gap-4 transition-colors shadow-sm"
              >
                <div className="flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <span className="w-11 h-11 rounded-2xl bg-[#E6F4F1] text-[#0F766E] flex items-center justify-center shrink-0 mt-0.5">
                        <FileText className="w-6 h-6" />
                      </span>
                      <div className="min-w-0">
                        <h2 className="text-xl font-extrabold text-[#1C2B24] leading-snug break-words">
                          {title}
                        </h2>
                        <p className="text-base font-medium text-[#5C6F66] mt-0.5 flex flex-wrap items-center gap-x-2">
                          {dateLabel && <span>{dateLabel}</span>}
                          {dateLabel && <span aria-hidden="true">·</span>}
                          <span>{copy.historyTestsLabel(entry.report.findings.length)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{copy.historyQuestionsLabel(userQuestionCount)}</span>
                        </p>
                      </div>
                    </div>
                  </div>

                  {entry.report.summaryPlain && (
                    <p className="text-[18px] text-[#33413A] leading-relaxed line-clamp-2">
                      {entry.report.summaryPlain}
                    </p>
                  )}

                  {latestQuestion && (
                    <div className="rounded-2xl bg-[#FAF7F2] border border-[#E6DFD3] px-3.5 py-2.5 text-[18px] text-[#283B32] flex items-start gap-2">
                      <MessageCircle className="w-5 h-5 text-[#0F766E] shrink-0 mt-1" />
                      <p className="line-clamp-1 font-medium">“{latestQuestion}”</p>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => onOpenEntry(entry)}
                    className="flex-1 min-h-[56px] px-5 py-3 rounded-2xl bg-[#0F766E] hover:bg-[#115E59] text-white text-[18px] font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-[0.98]"
                  >
                    <span>{copy.historyOpenBtn}</span>
                    <ArrowRight className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteEntry(entry.id)}
                    aria-label={copy.historyDeleteAria}
                    className="min-h-[56px] min-w-[56px] rounded-2xl bg-[#FAF7F2] hover:bg-[#FEF2F2] border-2 border-[#E6DFD3] hover:border-[#FCA5A5] text-[#5C6F66] hover:text-[#DC2626] inline-flex items-center justify-center cursor-pointer transition-colors shrink-0"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
