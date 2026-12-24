import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckCircle2, RotateCcw } from 'lucide-react';

interface NosePinchExperimentProps {
  playChime?: (success?: boolean) => void;
  triggerConfetti?: () => void;
  embedded?: boolean;
}

interface SyllableExample {
  word: string;
  before: string;
  target: string;
  theme: 'emerald' | 'amber' | 'contrast';
}

const GHUNNAH_SYLLABLES: SyllableExample[] = [
  { word: 'أَنَّ', before: 'أَ', target: 'نَّ', theme: 'emerald' },
  { word: 'أَمَّ', before: 'أَ', target: 'مَّ', theme: 'amber' },
];

const ORAL_SYLLABLES: SyllableExample[] = [
  { word: 'أَوَّ', before: 'أَ', target: 'وَّ', theme: 'contrast' },
  { word: 'أَتَّ', before: 'أَ', target: 'تَّ', theme: 'contrast' },
];

type ObservationAnswer = 'diff' | 'same';

export const NosePinchExperiment: React.FC<NosePinchExperimentProps> = ({
  playChime,
  triggerConfetti,
  embedded = false,
}) => {
  const [selectedAnswer, setSelectedAnswer] = useState<ObservationAnswer | null>(null);

  const handleSelect = (answer: ObservationAnswer) => {
    setSelectedAnswer(answer);
    if (answer === 'diff') {
      playChime?.(true);
      triggerConfetti?.();
    } else {
      playChime?.(false);
    }
  };

  const renderSyllableCard = (item: SyllableExample) => {
    const baseBg =
      item.theme === 'emerald'
        ? 'bg-[#F4FDF7] border-[#BBF7D0] text-[#064E3B]'
        : item.theme === 'amber'
        ? 'bg-[#FFFDF4] border-[#FDE68A] text-[#78350F]'
        : 'bg-white border-slate-200 text-slate-800';

    const targetColor =
      item.theme === 'emerald'
        ? 'text-[#059669]'
        : item.theme === 'amber'
        ? 'text-[#D97706]'
        : 'text-[#E11D48]';

    return (
      <div
        key={item.word}
        className={`w-full min-h-[68px] px-4 rounded-xl border inline-flex items-center justify-center ${baseBg}`}
        dir="rtl"
      >
        <span
          className="text-[32px] sm:text-[36px] font-bold leading-none select-none"
          style={{
            fontFamily: "'Noto Naskh Arabic', 'IBM Plex Sans Arabic', sans-serif",
            fontFeatureSettings: '"liga" 1, "calt" 1, "kern" 1, "curs" 1, "mark" 1, "mkmk" 1',
          }}
        >
          {item.before}
          <span className={targetColor}>{item.target}</span>
        </span>
      </div>
    );
  };

  return (
    <section
      id="noon-meem-nose-experiment"
      aria-labelledby="nose-exp-title"
      className={
        embedded
          ? 'is-embedded flex-1 flex flex-col justify-between overflow-hidden rounded-[22px] border border-emerald-500/[0.22] bg-white shadow-[0_4px_20px_-2px_rgba(16,185,129,0.08),0_2px_6px_rgba(15,23,42,0.03)] transition-all duration-250 hover:border-emerald-500/[0.38] hover:shadow-[0_8px_28px_-2px_rgba(16,185,129,0.12),0_3px_8px_rgba(15,23,42,0.04)]'
          : 'mt-6 flex flex-col overflow-hidden rounded-[22px] border-[1.5px] border-[#E2E8F0] bg-white shadow-[0_10px_30px_-5px_rgba(0,20,80,0.05),0_2px_6px_rgba(0,0,0,0.02)]'
      }
    >
      {/* Centered Main Area: Single Crisp Instruction + 2 vs 2 Symmetrical Comparison */}
      <div className="flex-1 flex flex-col items-center justify-center gap-5 px-5 py-6 sm:px-7 sm:py-7 text-center">
        {!embedded && (
          <div className="subheading-prominent theme-emerald !mb-0">
            <span className="subheading-accent-bar" aria-hidden="true" />
            <h3 id="nose-exp-title" className="subheading-text m-0">
              تجربة إغلاق الأنف
            </h3>
          </div>
        )}

        <p
          className="nose-embedded-instruction text-center font-semibold text-slate-700 m-0 max-w-[420px]"
          style={{ fontFamily: "'IBM Plex Sans Arabic', 'Cairo', sans-serif" }}
        >
          اقفل أنفك بصباعك وانطق:{' '}
          <span
            className="font-bold text-emerald-700 inline-block px-0.5 text-[1.15em]"
            style={{
              fontFamily: "'Noto Naskh Arabic', 'Amiri', serif",
              fontFeatureSettings: '"liga" 1, "calt" 1, "kern" 1, "curs" 1, "mark" 1, "mkmk" 1',
            }}
          >
            أَنَّ ، أَمَّ
          </span>
          ، وبعدين انطق:{' '}
          <span
            className="font-bold text-rose-600 inline-block px-0.5 text-[1.15em]"
            style={{
              fontFamily: "'Noto Naskh Arabic', 'Amiri', serif",
              fontFeatureSettings: '"liga" 1, "calt" 1, "kern" 1, "curs" 1, "mark" 1, "mkmk" 1',
            }}
          >
            أَوَّ ، أَتَّ
          </span>
          .
        </p>

        {/* Symmetrical 2 vs 2 Stage */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-stretch max-w-[440px] w-full mx-auto">
          {/* Group 1: Ghunnah */}
          <div className="rounded-2xl border border-emerald-200/75 bg-[#F3FAF6] p-3 flex flex-col gap-2.5">
            <div className="flex items-center justify-center gap-1.5 text-[13px] font-bold text-emerald-800 whitespace-nowrap">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-600 text-white text-[11px] font-black shrink-0 leading-none">
                ١
              </span>
              <span>النون والميم</span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 flex-1">
              {GHUNNAH_SYLLABLES.map((item) => renderSyllableCard(item))}
            </div>
          </div>

          {/* Group 2: Oral */}
          <div className="rounded-2xl border border-slate-200/80 bg-[#F8FAFC] p-3 flex flex-col gap-2.5">
            <div className="flex items-center justify-center gap-1.5 text-[13px] font-bold text-slate-700 whitespace-nowrap">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-slate-600 text-white text-[11px] font-black shrink-0 leading-none">
                ٢
              </span>
              <span>حروف أخرى</span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 flex-1">
              {ORAL_SYLLABLES.map((item) => renderSyllableCard(item))}
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Question Footer Strip */}
      <div className="border-t border-emerald-500/[0.16] bg-gradient-to-b from-[#F6FBF8] to-[#EFF8F3] px-5 py-4 sm:px-6 text-center flex flex-col items-center gap-3">
        <p
          className="text-[14.5px] font-bold text-[#064E3B] m-0"
          style={{ fontFamily: "'IBM Plex Sans Arabic', 'Cairo', sans-serif" }}
        >
          ماذا لاحظت عند إغلاق الأنف؟
        </p>

        <div className="flex flex-col gap-2 w-full max-w-[420px]">
          <button
            type="button"
            onClick={() => handleSelect('diff')}
            aria-pressed={selectedAnswer === 'diff'}
            className={`min-h-[44px] px-4 py-2.5 rounded-xl border text-[13.5px] font-semibold inline-flex items-center justify-center gap-2 transition-all cursor-pointer leading-relaxed text-center ${
              selectedAnswer === 'diff'
                ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                : 'bg-white border-emerald-200/90 text-slate-800 hover:border-emerald-400 hover:bg-emerald-50/60'
            }`}
            style={{ fontFamily: "'IBM Plex Sans Arabic', 'Cairo', sans-serif" }}
          >
            {selectedAnswer === 'diff' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>الصوت اتحبس في (أَنَّ، أَمَّ) وخرج عادي في (أَوَّ، أَتَّ)</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelect('same')}
            aria-pressed={selectedAnswer === 'same'}
            className={`min-h-[44px] px-4 py-2 rounded-xl border text-[13.5px] font-semibold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              selectedAnswer === 'same'
                ? 'bg-amber-50 border-amber-400 text-amber-950 shadow-2xs'
                : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-300 hover:bg-white'
            }`}
            style={{ fontFamily: "'IBM Plex Sans Arabic', 'Cairo', sans-serif" }}
          >
            <span>مفيش فرق</span>
          </button>
        </div>

        <AnimatePresence mode="wait">
          {selectedAnswer === 'diff' && (
            <motion.div
              key="answer-diff"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="flex flex-col items-center gap-1.5 max-w-[420px]"
            >
              <p
                className="nose-conclusion-text text-[#064E3B] font-semibold m-0 text-center"
                style={{ fontFamily: "'IBM Plex Sans Arabic', 'Cairo', sans-serif" }}
              >
                <strong className="text-[#047857]">صح!</strong> الصوت اتحبس مع النون والميم، لأن الغنّة بتطلع من{' '}
                <strong className="text-[#047857]">الأنف</strong>.
              </p>
              <button
                type="button"
                onClick={() => setSelectedAnswer(null)}
                className="inline-flex items-center gap-1 text-[12px] font-semibold text-slate-500 hover:text-slate-700 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>إعادة</span>
              </button>
            </motion.div>
          )}

          {selectedAnswer === 'same' && (
            <motion.div
              key="answer-same"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              className="flex flex-col items-center gap-1.5 max-w-[420px]"
            >
              <p
                className="nose-conclusion-text text-amber-800 font-semibold m-0"
                style={{ fontFamily: "'IBM Plex Sans Arabic', 'Cairo', sans-serif" }}
              >
                اقفل أنفك كويس وطوّل الشدّة في (أَنَّ، أَمَّ)، وهتحس بالصوت بيتحبس فورًا.
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
};
