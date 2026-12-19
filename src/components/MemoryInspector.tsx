import React from 'react';
import { Trash2, RefreshCw, Shield, History, Terminal, BookOpen } from 'lucide-react';
import { Language, MemoryInspectData } from '../types';
import { copy } from '../i18n';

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

  async function handleForgetClick() {
    if (window.confirm(t.forgetConfirm)) {
      await onForget();
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-[#e6e1d6] bg-white p-6 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-emerald-700" />
            <span className="font-mono-code text-xs font-semibold text-emerald-800">
              {data.spaceName}
            </span>
          </div>
          <h2 className="font-display mt-1.5 text-2xl font-bold text-[#171717]">
            {t.memoryTitle}
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-[#64748b]">{t.memorySubtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#d8d0c0] bg-[#faf8f4] px-3 py-2 text-xs font-semibold text-[#334155] transition hover:bg-[#ece7dc]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleForgetClick}
            className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-600 hover:text-white"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {t.forgetBtn}
          </button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Briefing + Memory timeline with correction history */}
        <div className="space-y-4 lg:col-span-7">
          {/* Live briefing() output */}
          <div className="rounded-2xl border border-[#e6e1d6] bg-white p-5 shadow-xs">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748b]">
                briefing(cue) — Live Tutor Input
              </h3>
              <span className="font-mono-code rounded bg-[#faf8f4] px-2 py-0.5 text-[11px] text-[#475569]">
                mode: {data.memoryMode}
              </span>
            </div>
            <pre className="subtle-scroll max-h-44 overflow-auto whitespace-pre-wrap rounded-xl border border-[#ece7dc] bg-[#faf8f4] p-3.5 font-mono-code text-xs leading-relaxed text-[#1e293b]">
              {data.briefing || t.emptyMemory}
            </pre>
          </div>

          {/* Memory items with audit/correction history */}
          <div className="rounded-2xl border border-[#e6e1d6] bg-white p-5 shadow-xs">
            <div className="mb-3 flex items-center gap-2">
              <History className="h-4 w-4 text-[#b45309]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748b]">
                Memory Records &amp; Correction History ({data.items.length})
              </h3>
            </div>

            {data.items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#d8d0c0] bg-[#faf8f4] p-6 text-center text-xs text-[#64748b]">
                {t.emptyMemory}
              </div>
            ) : (
              <div className="space-y-2.5">
                {data.items.map((item) => {
                  const isSuperseded = item.status === 'superseded';
                  const isMastered = item.kind === 'mastered';
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border p-3.5 text-xs ${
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
                            {isSuperseded ? 'RETIRED · HISTORY' : item.kind}
                          </span>
                          {item.topic && (
                            <span className="font-mono-code text-[11px] text-[#64748b]">
                              {item.topic}
                            </span>
                          )}
                        </div>
                        <span className="font-mono-code text-[10px] text-[#64748b]">
                          {item.createdAt.slice(0, 10)}
                        </span>
                      </div>

                      <p
                        className={`leading-relaxed text-[#1e293b] ${
                          isSuperseded ? 'line-through decoration-slate-400' : ''
                        }`}
                      >
                        {item.text}
                      </p>

                      {item.previousText && (
                        <p className="mt-2 border-t border-emerald-200/80 pt-1.5 text-[11px] text-emerald-900">
                          <strong>{t.correctionHistoryLabel}:</strong>{' '}
                          <span className="line-through opacity-75">{item.previousText}</span>
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Shared batch context + Server API trace log */}
        <div className="space-y-4 lg:col-span-5">
          {/* Shared Batch Syllabus Context */}
          <div className="rounded-2xl border border-[#e6e1d6] bg-white p-5 shadow-xs">
            <div className="mb-2 flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[#b45309]" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748b]">
                {t.batchContextTitle}
              </h3>
            </div>
            <pre className="subtle-scroll max-h-40 overflow-auto whitespace-pre-wrap rounded-xl border border-[#ece7dc] bg-[#faf8f4] p-3 font-mono-code text-[11px] leading-relaxed text-[#334155]">
              {data.batchSyllabusContext}
            </pre>
          </div>

          {/* API Request Trace */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 text-slate-100 shadow-sm">
            <div className="mb-3 flex items-center gap-2 text-amber-300">
              <Terminal className="h-4 w-4" />
              <h3 className="text-xs font-bold uppercase tracking-wider">{t.requestLogTitle}</h3>
            </div>
            <div className="subtle-scroll max-h-80 space-y-2 overflow-auto">
              {data.logs.length === 0 ? (
                <p className="font-mono-code text-xs text-slate-400">No calls recorded yet.</p>
              ) : (
                data.logs.map((log, i) => (
                  <div
                    key={`${log.requestId}-${i}`}
                    className="rounded-lg border border-slate-700/80 bg-slate-800/70 p-2.5 font-mono-code text-[11px]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-emerald-300">{log.op}</span>
                      <span className="text-[10px] text-slate-400">{log.latencyMs}ms</span>
                    </div>
                    <p className="mt-1 text-slate-200">{log.summary}</p>
                    <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                      <span>{log.space}</span>
                      <span>{log.requestId}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
