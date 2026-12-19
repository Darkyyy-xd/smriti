import React, { useRef, useState } from 'react';
import { BookOpen, Clock, FileUp, Users, CheckCircle2, Sparkles } from 'lucide-react';
import { Language, TeacherBatchData } from '../types';
import { copy } from '../i18n';

interface TeacherBatchViewProps {
  language: Language;
  data: TeacherBatchData;
  onLoadDefaultSyllabus: () => Promise<void>;
  onUploadSyllabusFile: (file: File) => Promise<void>;
}

export const TeacherBatchView: React.FC<TeacherBatchViewProps> = ({
  language,
  data,
  onLoadDefaultSyllabus,
  onUploadSyllabusFile,
}) => {
  const t = copy[language];
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  async function handleDefault() {
    setUploading(true);
    try {
      await onLoadDefaultSyllabus();
      setToast('Shared syllabus loaded via Geniffy memories.addFile() into batch_10a_foundation.');
    } finally {
      setUploading(false);
    }
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      await onUploadSyllabusFile(file);
      setToast(`Uploaded ${file.name} via Geniffy memories.addFile()!`);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  return (
    <div className="space-y-6">
      {/* Header summary */}
      <div className="rounded-2xl border border-[#e6e1d6] bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-[#b45309]">
              <Users className="h-3.5 w-3.5" />
              {data.batchSize} Students · {data.batchSpace}
            </span>
            <h2 className="font-display mt-2 text-2xl font-bold text-[#171717]">
              {t.teacherTitle}
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-[#64748b]">{t.teacherSubtitle}</p>
          </div>
          <div className="rounded-xl border border-[#e6e1d6] bg-[#faf8f4] px-4 py-2.5 text-right">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748b]">
              Top Gap Across Batch
            </p>
            <p className="font-display text-xl font-bold text-rose-700">
              {data.clusters[0]?.sharePct}% ({data.clusters[0]?.studentCount}/60)
            </p>
            <p className="text-xs text-[#475569]">
              {data.clusters[0]?.misconception.shortTag[language]}
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Mistake Clusters */}
        <div className="space-y-3 lg:col-span-7">
          {data.clusters.map((cluster, idx) => (
            <div
              key={cluster.misconception.id}
              className="rounded-2xl border border-[#e6e1d6] bg-white p-5 shadow-xs transition hover:border-[#d4cbbb]"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#1e293b] text-xs font-bold text-white">
                      {idx + 1}
                    </span>
                    <span className="text-xs font-bold uppercase tracking-wide text-[#b45309]">
                      {cluster.misconception.topicLabel[language]}
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-sm font-bold text-[#171717]">
                    {cluster.misconception.title[language]}
                  </h3>
                  <p className="font-mono-code mt-1 text-xs text-rose-700">
                    ✗ {cluster.misconception.exampleWrong} &nbsp;→&nbsp;
                    <span className="text-emerald-700">✓ {cluster.misconception.exampleRight}</span>
                  </p>
                </div>

                <div className="text-right">
                  <span className="font-display text-2xl font-bold text-[#171717]">
                    {cluster.studentCount}
                  </span>
                  <span className="ml-1 text-xs text-[#64748b]">
                    {t.studentsAffected} ({cluster.sharePct}%)
                  </span>
                </div>
              </div>

              {/* Distribution Bar */}
              <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#f0ece3]">
                <div
                  className={`h-full rounded-full transition-all ${
                    idx === 0 ? 'bg-rose-500' : idx === 1 ? 'bg-amber-500' : 'bg-[#334155]'
                  }`}
                  style={{ width: `${Math.min(100, cluster.sharePct * 2)}%` }}
                />
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
                {cluster.activeStudents.map((name) => (
                  <span
                    key={`a-${name}`}
                    className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 font-semibold text-rose-800"
                  >
                    {name} ({t.activeNow})
                  </span>
                ))}
                {cluster.masteredStudents.map((name) => (
                  <span
                    key={`m-${name}`}
                    className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800"
                  >
                    ✓ {name} ({t.masteredInDemo})
                  </span>
                ))}
                {cluster.sampleStudents.slice(0, 3).map((name) => (
                  <span
                    key={`s-${name}`}
                    className="rounded-full border border-[#e6e1d6] bg-[#faf8f4] px-2 py-0.5 text-[#64748b]"
                  >
                    {name}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Right: Tomorrow's class plan + shared syllabus upload */}
        <div className="space-y-4 lg:col-span-5">
          {/* Tomorrow's 45-min plan */}
          <div className="rounded-2xl border border-[#1e293b] bg-[#1e293b] p-5 text-white shadow-sm">
            <div className="mb-3 flex items-center gap-2 text-amber-300">
              <Sparkles className="h-4 w-4" />
              <h3 className="text-xs font-bold uppercase tracking-wider">
                {t.tomorrowPlanTitle}
              </h3>
            </div>
            <p className="font-display mb-4 text-lg font-bold">
              {data.tomorrowPlan.title[language]}
            </p>
            <div className="space-y-3">
              {data.tomorrowPlan.blocks.map((block, i) => (
                <div key={i} className="rounded-xl bg-white/10 p-3.5 backdrop-blur-xs">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-xs font-bold text-amber-200">
                      {block.focus[language]}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 font-mono-code text-[11px]">
                      <Clock className="h-3 w-3" />
                      {block.duration}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-200">
                    {block.reason[language]}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Syllabus upload (memories.addFile) */}
          <div className="rounded-2xl border border-[#e6e1d6] bg-white p-5 shadow-xs">
            <div className="mb-2 flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-[#b45309]" />
              <h3 className="text-sm font-bold text-[#171717]">{t.syllabusUploadTitle}</h3>
            </div>
            <p className="text-xs leading-relaxed text-[#64748b]">{t.syllabusUploadDesc}</p>

            {data.syllabus.loaded && (
              <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{data.syllabus.filename}</span>
                </div>
                <pre className="subtle-scroll mt-2 max-h-28 overflow-auto whitespace-pre-wrap font-mono-code text-[10px] leading-relaxed text-emerald-950/80">
                  {data.syllabus.summary}
                </pre>
              </div>
            )}

            {toast && (
              <div className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
                {toast}
              </div>
            )}

            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                disabled={uploading}
                onClick={handleDefault}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#b45309] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#92400e] disabled:opacity-50"
              >
                <BookOpen className="h-3.5 w-3.5" />
                {t.loadDefaultSyllabus}
              </button>

              <input
                ref={fileRef}
                type="file"
                accept=".txt,.md,.csv,.pdf,.docx"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#d8d0c0] bg-[#faf8f4] px-4 py-2.5 text-xs font-semibold text-[#334155] transition hover:border-[#1e293b]"
              >
                <FileUp className="h-3.5 w-3.5" />
                {t.uploadCustomFile}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
