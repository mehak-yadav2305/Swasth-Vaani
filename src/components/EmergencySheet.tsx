import React from 'react';
import { AlertOctagon, PhoneCall, X } from 'lucide-react';
import { getUiCopy } from '../lib/i18n.ts';
import type { LanguageCode } from '../types/health.ts';

interface EmergencySheetProps {
  isOpen: boolean;
  language: LanguageCode;
  onClose: () => void;
}

export const EmergencySheet: React.FC<EmergencySheetProps> = ({ isOpen, language, onClose }) => {
  if (!isOpen) return null;

  const copy = getUiCopy(language);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={copy.emergencyTitle}
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
    >
      <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl border-2 border-[#FCA5A5] p-6 flex flex-col gap-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 text-[#DC2626]">
            <AlertOctagon className="w-8 h-8 shrink-0" />
            <h2 className="text-2xl font-extrabold">{copy.emergencyTitle}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={copy.closeBtn}
            className="min-h-[56px] min-w-[56px] rounded-2xl bg-[#F3EFE6] hover:bg-[#E6DFD3] text-[#1C2B24] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <p className="text-[18px] text-[#1C2B24] leading-relaxed">{copy.emergencyBody}</p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <a
            href="tel:108"
            className="min-h-[60px] px-5 py-3.5 rounded-2xl bg-[#DC2626] hover:bg-[#B91C1C] text-white text-xl font-bold inline-flex items-center justify-center gap-2.5"
          >
            <PhoneCall className="w-6 h-6" />
            <span>{copy.call108}</span>
          </a>

          <a
            href="tel:112"
            className="min-h-[60px] px-5 py-3.5 rounded-2xl bg-[#991B1B] hover:bg-[#7F1D1D] text-white text-xl font-bold inline-flex items-center justify-center gap-2.5"
          >
            <PhoneCall className="w-6 h-6" />
            <span>{copy.call112}</span>
          </a>
        </div>
      </div>
    </div>
  );
};
