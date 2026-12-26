import React from 'react';
import { Trash2, RefreshCw, Shield, History, BookOpen, Sparkles, CheckCircle2 } from 'lucide-react';
import { Language, MemoryInspectData } from '../types';
import { copy } from '../i18n';
import { formatClassNotes, formatNoteText, formatStudentSummary } from '../utils/humanizeNotes';

interface MemoryInspectorProps {
  language: Language;
  data: MemoryInspectData;
  onRefresh: () => void;
  onForget: () => Promise<void>;
}

export const MemoryInspector: React.FC<MemoryInspectorProps> = ({
  language,
  data,
  onRefresh,
  onForget,
}) => {
  const t = copy[language];
  const summaryBullets = formatStudentSummary(data.briefing, data.items);
  const classNotes = formatClassNotes(data.batchSyllabusContext);

  async function handleForgetClick() {
    if (window.confirm(t.forgetConfirm)) {
      await onForget();
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#e6e1d6] bg-white p-4 shadow-xs sm:flex-row sm:p-6">
        <div>
          <div className="flex items-center gap-2 text-emerald-700">
            <Shield className="h-4 w-4" />
            <span className="text-xs font-semibold">
              {language === 'bn' ? 'শুধুমাত্র তোমার অ্যাকাউন্টের জন্য সংরক্ষিত' : 'Private to your account'}
            </span>
          </div>
          <h2 className="font-display mt-1.5 text-xl font-bold text-[#171717] sm:text-2xl">
            {t.memoryTitle}
          </h2>
          <p className="mt-1 max-w-2xl text-xs text-[#64748b] sm:text-sm">{t.memorySubtitle}</p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#d8d0c0] bg-[#faf8f4] px-3 py-2 text-xs font-semibold text-[#334155] transition hover:bg-[#ece7dc] sm:flex-none"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {language === 'bn' ? 'রিফ্রেশ' : 'Refresh'}
          </button>
          <button
            type="button"
            onClick={handleForgetClick}
            className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-600 hover:text-white sm:flex-none"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {t.forgetBtn}
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          {/* Human-friendly Tutor Summary */}
          <div className="rounded-2xl border border-[#e6e1d6] bg-white p-5 shadow-xs">
            <div className="mb-3 flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-[#b45309]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748b]">
                {language === 'bn'
                  ? 'তোমার টিউটর এখন যা মনে রেখেছে'
                  : 'What your tutor remembers right now'}
              </h3>
            </div>

            {summaryBullets.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#d8d0c0] bg-[#faf8f4] p-4 text-sm text-[#64748b]">
                {t.emptyMemory}
              </div>
            ) : (
              <ul className="space-y-2.5 rounded-xl border border-[#ece7dc] bg-[#faf8f4] p-4">
                {summaryBullets.map((line, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-sm leading-relaxed text-[#1e293b]">
                    <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-[#b45309]" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Saved Notes & Progress */}
          <div className="rounded-2xl border border-[#e6e1d6] bg-white p-5 shadow-xs">
            <div className="mb-3 flex items-center gap-2">
              <History className="h-4 w-4 text-[#b45309]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748b]">
                {language === 'bn' ? 'সংরক্ষিত নোট ও অগ্রগতি' : 'Saved Notes & Progress'} ({data.items.length})
              </h3>
            </div>

            {data.items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#d8d0c0] bg-[#faf8f4] p-6 text-center text-xs text-[#64748b]">
                {t.emptyMemory}
              </div>
            ) : (
              <div data-stagger className="in space-y-2.5">
                {data.items.map((item, idx) => {
                  const isSuperseded = item.status === 'superseded' || item.status === 'corrected';
                  const isMastered = item.kind === 'mastered';
                  const badgeText = isSuperseded
                    ? language === 'bn'
                      ? 'পুরোনো'
                      : 'Past'
                    : isMastered
                    ? language === 'bn'
                      ? 'আয়ত্ত'
                      : 'Mastered'
                    : item.kind === 'misconception'
                    ? language === 'bn'
                      ? 'অনুশীলনের বিষয়'
                      : 'Focus area'
                    : language === 'bn'
                    ? 'অনুশীলন'
                    : 'Practice';
                  return (
                    <div
                      key={item.id}
                      style={{ '--i': Math.min(idx, 8) } as React.CSSProperties}
                      className={`smriti-card-hover rounded-xl border p-3.5 text-xs ${
                        isMastered
                          ? 'border-emerald-200 bg-emerald-50/70'
                          : isSuperseded
                          ? 'border-[#e6e1d6] bg-[#f5f2eb]/70 opacity-80'
                          : item.kind === 'misconception'
                          ? 'border-rose-200 bg-rose-50/60'
                          : 'border-[#ece7dc] bg-[#faf8f4]'
                      }`}
                    >
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                              isMastered
                                ? 'bg-emerald-600 text-white'
                                : isSuperseded
                                ? 'bg-slate-400 text-white'
                                : item.kind === 'misconception'
                                ? 'bg-rose-600 text-white'
                                : 'bg-[#1e293b] text-white'
                            }`}
                          >
                            {badgeText}
                          </span>
                          {item.topic && (
                            <span className="text-[11px] font-medium capitalize text-[#64748b]">
                              {item.topic}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-[#64748b]">
                          {item.createdAt.slice(0, 10)}
                        </span>
                      </div>

                      <p
                        className={`leading-relaxed text-[#1e293b] ${
                          isSuperseded ? 'line-through decoration-slate-400' : ''
                        }`}
                      >
                        {formatNoteText(item.text)}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Shared Class Study Notes */}
        <div className="space-y-4 lg:col-span-4">
          <div className="rounded-2xl border border-[#e6e1d6] bg-white p-5 shadow-xs">
            <div className="mb-3 flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[#b45309]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748b]">
                {t.batchContextTitle}
              </h3>
            </div>

            {classNotes.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[#d8d0c0] bg-[#faf8f4] p-4 text-xs text-[#64748b]">
                {language === 'bn'
                  ? 'তোমার শিক্ষক এখনো ক্লাস নোট আপলোড করেননি।'
                  : 'Your teacher has not uploaded class notes yet.'}
              </p>
            ) : (
              <ul className="subtle-scroll max-h-96 space-y-2.5 overflow-auto pr-1">
                {classNotes.map((note, i) => (
                  <li
                    key={i}
                    className="rounded-xl border border-[#ece7dc] bg-[#faf8f4] p-3 text-xs leading-relaxed text-[#334155]"
                  >
                    {note}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
