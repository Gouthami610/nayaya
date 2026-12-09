import React from 'react';
import { Globe } from 'lucide-react';
import { SupportedLang } from '../data/legalCorpus';
import { LANGUAGE_OPTIONS } from '../lib/i18n';

interface LanguageSelectorProps {
  questionLang: SupportedLang;
  answerLang: SupportedLang;
  onChangeQuestionLang: (lang: SupportedLang) => void;
  onChangeAnswerLang: (lang: SupportedLang) => void;
  compact?: boolean;
}

export const LanguageSelector: React.FC<LanguageSelectorProps> = ({
  questionLang,
  answerLang,
  onChangeQuestionLang,
  onChangeAnswerLang,
  compact = false,
}) => {
  return (
    <div className={`flex flex-wrap items-center gap-4 ${compact ? 'text-xs' : 'text-sm'}`}>
      <div className="flex items-center gap-2">
        <Globe className="w-4 h-4 text-blue-900 shrink-0" />
        <label htmlFor="question-lang-select" className="font-medium text-zinc-700 whitespace-nowrap">
          Question language
        </label>
        <select
          id="question-lang-select"
          value={questionLang}
          onChange={(e) => onChangeQuestionLang(e.target.value as SupportedLang)}
          className="min-h-[40px] px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-zinc-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-900"
        >
          {LANGUAGE_OPTIONS.map((opt) => (
            <option key={opt.code} value={opt.code}>
              {opt.nativeLabel} ({opt.label})
            </option>
          ))}
        </select>
      </div>

      <div className="flex items-center gap-2">
        <label htmlFor="answer-lang-select" className="font-medium text-zinc-700 whitespace-nowrap">
          Answer language
        </label>
        <select
          id="answer-lang-select"
          value={answerLang}
          onChange={(e) => onChangeAnswerLang(e.target.value as SupportedLang)}
          className="min-h-[40px] px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-zinc-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-900"
        >
          {LANGUAGE_OPTIONS.map((opt) => (
            <option key={opt.code} value={opt.code}>
              {opt.nativeLabel} ({opt.label})
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};
