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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
      <div className="animate-fade-up w-full max-w-3xl rounded-2xl border border-[#e6e1d6] bg-[#faf8f4] p-6 shadow-2xl">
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
                <strong>Day 1 (Save):</strong> Saves Arjun’s reasoning + date into isolated space <code className="rounded bg-emerald-100 px-1">student_arjun_das</code>.
              </li>
              <li>
                <strong>Day 4 (Return & Retrieve):</strong> <code className="rounded bg-emerald-100 px-1">briefing("fractions")</code> pulls the exact mistake into <code className="rounded bg-emerald-100 px-1">&lt;memory&gt;</code>. Tutor opens with <code className="rounded bg-emerald-100 px-1">1/4 + 1/3</code>!
              </li>
              <li>
                <strong>After 2 right answers (Continue):</strong> Calls <code className="rounded bg-emerald-100 px-1">correct()</code> to retire the mistake — history stays intact, question stops coming back.
              </li>
              <li>
                <strong>Teacher (Batch 10A):</strong> Instant cluster view + 45-min tomorrow’s lesson plan from real misconceptions.
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between rounded-xl border border-[#e6e1d6] bg-white px-4 py-3 text-xs text-[#475569]">
          <span>
            Who it helps: <strong>Madhyamik, HS, WBJEE, JEE &amp; NEET students</strong> + coaching teachers managing 60-student batches.
          </span>
          <button
            onClick={onClose}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#1e293b] px-3 py-1.5 font-semibold text-white hover:bg-[#0f172a]"
          >
            Try live demo <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
