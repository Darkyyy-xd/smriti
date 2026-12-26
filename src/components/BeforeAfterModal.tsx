import React from 'react';
import { X, AlertCircle, CheckCircle2, ArrowRight } from 'lucide-react';
import { Language } from '../types';
import { copy } from '../i18n';

interface BeforeAfterModalProps {
  open: boolean;
  onClose: () => void;
  language: Language;
}

export const BeforeAfterModal: React.FC<BeforeAfterModalProps> = ({ open, onClose, language }) => {
  if (!open) return null;
  const t = copy[language];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-3 backdrop-blur-xs sm:p-4">
      <div className="animate-fade-up max-h-[90dvh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[#e6e1d6] bg-[#faf8f4] p-4 shadow-2xl sm:p-6">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-[#b45309]">
              PS-03 · Real Impact
            </span>
            <h2 className="font-display mt-1 text-2xl font-bold text-[#171717]">
              {t.beforeAfterTitle}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#64748b] transition hover:bg-[#e6e1d6] hover:text-[#171717]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          {/* Without Memory */}
          <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4">
            <div className="mb-3 flex items-center gap-2 text-rose-800">
              <AlertCircle className="h-4 w-4" />
              <h3 className="text-sm font-bold">{t.withoutMemoryTitle}</h3>
            </div>
            <ul className="space-y-2.5 text-xs leading-relaxed text-rose-950">
              <li>
                <strong>Day 1:</strong> Arjun answers <code className="rounded bg-rose-100 px-1">1/2 + 1/3 = 2/5</code>. App logs <em>“Score: 0/1”</em>. Reason lost.
              </li>
              <li>
                <strong>Day 4:</strong> New chat starts from zero. Tutor says: <em>“Hi! What would you like to practice today?”</em>
              </li>
              <li>
                <strong>Month 3 (Madhyamik mock):</strong> Arjun still adds denominators on algebraic fractions.
              </li>
              <li>
                <strong>Teacher (60 students):</strong> Sees only red marks — no clue 24 students share the exact same misconception.
              </li>
            </ul>
          </div>

          {/* With Geniffy */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4">
            <div className="mb-3 flex items-center gap-2 text-emerald-900">
              <CheckCircle2 className="h-4 w-4" />
              <h3 className="text-sm font-bold">{t.withMemoryTitle}</h3>
            </div>
            <ul className="space-y-2.5 text-xs leading-relaxed text-emerald-950">
              <li>
                <strong>Day 1 (Practice):</strong> Saves the student’s explanation privately so the tutor knows how they think.
              </li>
              <li>
                <strong>Later session (Review):</strong> Picks up the exact mistake and starts with a targeted follow-up question.
              </li>
              <li>
                <strong>After mastery:</strong> 2 right answers with clear reasoning plus spaced check-ins mark it mastered so it stops repeating.
              </li>
              <li>
                <strong>Teacher view:</strong> Instant class breakdown + tomorrow’s 45-min lesson plan from real mistakes.
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-5 flex flex-col items-start justify-between gap-3 rounded-xl border border-[#e6e1d6] bg-white px-4 py-3 text-xs text-[#475569] sm:flex-row sm:items-center">
          <span>
            Who it helps: <strong>Madhyamik, HS, WBJEE, JEE &amp; NEET students</strong> + coaching teachers managing 60-student batches.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[38px] w-full shrink-0 items-center justify-center gap-1 rounded-lg bg-[#1e293b] px-4 py-2 font-semibold text-white hover:bg-[#0f172a] sm:w-auto sm:px-3 sm:py-1.5"
          >
            Try live demo <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
