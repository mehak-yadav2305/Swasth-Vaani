import React from 'react';
import { Check, History, Languages } from 'lucide-react';
import { getUiCopy, LANGUAGES } from '../lib/i18n.ts';
import type { LanguageCode } from '../types/health.ts';
import { IllustrationCard } from './IllustrationCard.tsx';

interface Step1LanguagePickerProps {
  selectedLanguage: LanguageCode;
  historyCount: number;
  onSelectLanguage: (code: LanguageCode) => void;
  onOpenHistory: () => void;
}

export const Step1LanguagePicker: React.FC<Step1LanguagePickerProps> = ({
  selectedLanguage,
  historyCount,
  onSelectLanguage,
  onOpenHistory,
}) => {
  const copy = getUiCopy(selectedLanguage);

  return (
    <section
      aria-label={copy.chooseLanguageTitle}
      className="min-h-[calc(100vh-140px)] flex flex-col justify-center max-w-5xl mx-auto w-full py-4 sm:py-8 pb-24 gap-6 sm:gap-8"
    >
      {/* Warm Welcoming Hero Card */}
      <div className="bg-white border-2 border-[#E6DFD3] rounded-3xl overflow-hidden shadow-sm grid grid-cols-1 md:grid-cols-12 items-center">
        <div className="md:col-span-6 aspect-[16/9] md:aspect-auto md:h-full min-h-[200px] sm:min-h-[240px] bg-[#F4F9F7]">
          <IllustrationCard
            src="/src/assets/images/welcome_health_hero_1796041495286.jpg"
            alt={copy.welcomeHeroAlt}
            fallbackVariant="welcome"
          />
        </div>

        <div className="md:col-span-6 p-5 sm:p-7 flex flex-col items-start gap-3">
          <div className="inline-flex items-center gap-2.5 text-[#0F766E] font-bold text-[18px]">
            <span className="w-10 h-10 rounded-xl bg-[#E6F4F1] flex items-center justify-center shrink-0">
              <Languages className="w-6 h-6" />
            </span>
            <span>{copy.appName}</span>
          </div>

          <h1 className="text-2xl sm:text-4xl font-extrabold text-[#1C2B24] tracking-tight text-balance">
            {copy.chooseLanguageTitle}
          </h1>

          <p className="text-[18px] text-[#4A5D54] leading-relaxed">{copy.welcomeHeroTagline}</p>

          {historyCount > 0 && (
            <button
              type="button"
              onClick={onOpenHistory}
              className="mt-1 min-h-[52px] px-4 py-2.5 rounded-2xl bg-[#FAF7F2] hover:bg-[#E6F4F1] border-2 border-[#D8CFC0] hover:border-[#0F766E] text-[#1C2B24] text-[18px] font-bold inline-flex items-center gap-2.5 cursor-pointer transition-colors"
            >
              <History className="w-5 h-5 text-[#0F766E]" />
              <span>
                {copy.navHistory} · {historyCount}
              </span>
            </button>
          )}
        </div>
      </div>

      <p className="text-[18px] sm:text-xl font-semibold text-[#33413A] text-center -mb-2">
        {copy.chooseLanguageHint}
      </p>

      {/* Native Script Language Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
        {LANGUAGES.map((lang) => {
          const isSelected = lang.code === selectedLanguage;
          return (
            <button
              key={lang.code}
              type="button"
              onClick={() => onSelectLanguage(lang.code)}
              aria-pressed={isSelected}
              className={`min-h-[84px] sm:min-h-[92px] px-5 py-4 rounded-2xl border-2 text-left transition-all active:scale-[0.98] flex items-center justify-between gap-3 cursor-pointer ${
                isSelected
                  ? 'bg-[#0F766E] border-[#0F766E] text-white shadow-md'
                  : 'bg-white border-[#E6DFD3] hover:border-[#0F766E] hover:shadow-sm text-[#1C2B24]'
              }`}
            >
              <div className="flex flex-col">
                <span className="text-2xl font-bold leading-snug">{lang.nativeName}</span>
                {lang.nativeName !== lang.name && (
                  <span
                    className={`text-[18px] leading-tight mt-0.5 ${
                      isSelected ? 'text-[#CCFBF1]' : 'text-[#5C6F66]'
                    }`}
                  >
                    {lang.name}
                  </span>
                )}
              </div>

              {isSelected && (
                <span className="w-10 h-10 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                  <Check className="w-6 h-6" />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
};
