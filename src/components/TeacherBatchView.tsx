import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  FileUp,
  Hash,
  History,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { api } from '../api';
import {
  Language,
  Misconception,
  Problem,
  ReviewQueueItem,
  StudentProfileData,
  TeacherBatchData,
} from '../types';
import { copy } from '../i18n';
import { formatNoteText, formatStudentSummary } from '../utils/humanizeNotes';

interface TeacherBatchViewProps {
  language: Language;
  data: TeacherBatchData;
  reviewQueue: ReviewQueueItem[];
  taxonomy: Misconception[];
  onLoadDefaultSyllabus: () => Promise<void>;
  onUploadSyllabusFile: (file: File) => Promise<void>;
  onRefreshAggregates: () => Promise<void>;
  onReviewAttempt: (
    attemptId: string,
    action: 'confirm' | 'override',
    overrideMisconceptionId?: string | null
  ) => Promise<void>;
  onReloadAll: () => Promise<void>;
}

type TeacherSection = 'overview' | 'reviews' | 'questions' | 'mistakes' | 'students';

export const TeacherBatchView: React.FC<TeacherBatchViewProps> = ({
  language,
  data,
  reviewQueue,
  taxonomy,
  onLoadDefaultSyllabus,
  onUploadSyllabusFile,
  onRefreshAggregates,
  onReviewAttempt,
  onReloadAll,
}) => {
  const t = copy[language];
  const [section, setSection] = useState<TeacherSection>('overview');
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Google Classroom-style student dropdown & profile view
  const [rosterOpen, setRosterOpen] = useState(false);
  const rosterRef = useRef<HTMLDivElement>(null);
  const [selectedProfile, setSelectedProfile] = useState<StudentProfileData | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      if (rosterRef.current && !rosterRef.current.contains(e.target as Node)) {
        setRosterOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, []);

  async function openStudentProfile(studentId: string) {
    setRosterOpen(false);
    setProfileLoading(true);
    try {
      const profile = await api.getStudentProfile(studentId);
      setSelectedProfile(profile);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load student profile.', 'err');
    } finally {
      setProfileLoading(false);
    }
  }

  // Syllabus upload
  const syllabusFileRef = useRef<HTMLInputElement>(null);

  // Review overrides
  const [overrides, setOverrides] = useState<Record<string, string>>({});

  // Questions & Answers state
  const [questions, setQuestions] = useState<Problem[]>([]);
  const [qTotal, setQTotal] = useState(0);
  const [qTopic, setQTopic] = useState('all');
  const [qSearch, setQSearch] = useState('');
  const qFileRef = useRef<HTMLInputElement>(null);
  const [qForm, setQForm] = useState({
    topic: 'fractions',
    misconceptionId: taxonomy[0]?.id || '',
    difficulty: 'target' as 'foundation' | 'target' | 'mastery-check',
    promptEn: 'Solve the problem and explain your reasoning:',
    expression: '',
    optA: '',
    optB: '',
    optC: '',
    optD: '',
    correctAnswer: '',
    workedSolutionEn: '',
    wrongHintEn: '',
  });

  // Common mistakes (taxonomy) state
  const [mForm, setMForm] = useState({
    topic: 'fractions',
    topicLabelEn: 'Fractions',
    shortTagEn: '',
    shortTagBn: '',
    titleEn: '',
    titleBn: '',
    exampleWrong: '',
    exampleRight: '',
    remediationTipEn: '',
  });

  // Students state
  const [sForm, setSForm] = useState({
    name: '',
    nameBn: '',
    phone: '',
    grade: 'Class 10 · Madhyamik',
    targetExam: 'Madhyamik',
    isMinor: true,
  });

  const topCluster = data.clusters[0];
  const taxMap = new Map(taxonomy.map((m) => [m.id, m]));
  const topicOptions = Array.from(new Set(taxonomy.map((m) => m.topic)));

  function notify(text: string, kind: 'ok' | 'err' = 'ok') {
    setToast({ kind, text });
    setTimeout(() => setToast(null), 5000);
  }

  async function loadQuestions() {
    try {
      const res = await api.getQuestions({ topic: qTopic, search: qSearch, limit: 25, offset: 0 });
      setQuestions(res.items);
      setQTotal(res.total);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load questions.', 'err');
    }
  }

  useEffect(() => {
    if (section === 'questions') {
      loadQuestions();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, qTopic]);

  useEffect(() => {
    const matching = taxonomy.find((m) => m.topic === qForm.topic);
    if (matching && !taxonomy.some((m) => m.id === qForm.misconceptionId && m.topic === qForm.topic)) {
      setQForm((prev) => ({ ...prev, misconceptionId: matching.id }));
    }
  }, [qForm.topic, qForm.misconceptionId, taxonomy]);

  async function handleDefaultSyllabus() {
    setBusy(true);
    try {
      await onLoadDefaultSyllabus();
      notify('WBBSE Madhyamik syllabus loaded for your class.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load syllabus.', 'err');
    } finally {
      setBusy(false);
    }
  }

  async function handleSyllabusUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      await onUploadSyllabusFile(file);
      notify(`Uploaded "${file.name}" for your class.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not upload syllabus file.', 'err');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  }

  async function handleCreateQuestion(e: React.FormEvent) {
    e.preventDefault();
    const options = [qForm.optA, qForm.optB, qForm.optC, qForm.optD]
      .map((v) => v.trim())
      .filter(Boolean)
      .map((value) => ({
        value,
        ...(value !== qForm.correctAnswer.trim() ? { triggersMisconception: qForm.misconceptionId } : {}),
      }));
    setBusy(true);
    try {
      await api.createQuestion({
        topic: qForm.topic,
        misconceptionId: qForm.misconceptionId,
        difficulty: qForm.difficulty,
        promptEn: qForm.promptEn,
        expression: qForm.expression,
        options,
        correctAnswer: qForm.correctAnswer.trim(),
        workedSolutionEn: qForm.workedSolutionEn,
        wrongHintEn: qForm.wrongHintEn,
      });
      notify('Question and answer added successfully.');
      setQForm((prev) => ({
        ...prev,
        expression: '',
        optA: '',
        optB: '',
        optC: '',
        optD: '',
        correctAnswer: '',
        workedSolutionEn: '',
        wrongHintEn: '',
      }));
      await loadQuestions();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save question.', 'err');
    } finally {
      setBusy(false);
    }
  }

  async function handleQuestionsUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const res = await api.uploadQuestionsFile(file);
      notify(
        `Imported ${res.imported} question(s)${res.skipped > 0 ? `, skipped ${res.skipped}` : ''}.`
      );
      await loadQuestions();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not upload questions file.', 'err');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  }

  function downloadCsvTemplate() {
    const firstMisc = taxonomy[0]?.id || 'fractions_add_denominators';
    const csv = [
      'topic,misconceptionId,difficulty,promptEn,expression,optionA,optionB,optionC,optionD,correctAnswer,workedSolutionEn,wrongHintEn',
      `fractions,${firstMisc},target,"Add the fractions:","1/2 + 1/4","2/6","3/4","1/8","2/4","3/4","Find LCM 4: 2/4 + 1/4 = 3/4","Find the common denominator first instead of adding denominators."`,
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'smrititutor-questions-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleCreateMistake(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.createTaxonomy(mForm);
      notify('New common mistake added to your curriculum.');
      setMForm({
        topic: 'fractions',
        topicLabelEn: 'Fractions',
        shortTagEn: '',
        shortTagBn: '',
        titleEn: '',
        titleBn: '',
        exampleWrong: '',
        exampleRight: '',
        remediationTipEn: '',
      });
      await onReloadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not add mistake.', 'err');
    } finally {
      setBusy(false);
    }
  }

  async function handleAddStudent(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.addStudent(sForm);
      notify(`Added ${sForm.name} to your class.`);
      setSForm({
        name: '',
        nameBn: '',
        phone: '',
        grade: 'Class 10 · Madhyamik',
        targetExam: 'Madhyamik',
        isMinor: true,
      });
      await onReloadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not add student.', 'err');
    } finally {
      setBusy(false);
    }
  }

  const navItems: Array<{ id: TeacherSection; label: string; badge?: number }> = [
    { id: 'overview', label: 'Class Overview' },
    { id: 'reviews', label: 'Review Queue', badge: data.pendingReviewCount },
    { id: 'questions', label: 'Questions & Answers' },
    { id: 'mistakes', label: 'Common Mistakes' },
    { id: 'students', label: 'Students', badge: data.batchSize },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="rounded-2xl border border-[#e6e1d6] bg-white p-4 shadow-xs sm:p-6">
        <div className="flex flex-col items-stretch justify-between gap-4 sm:flex-row sm:items-start">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-[#b45309]">
              <Users className="h-3.5 w-3.5" />
              {data.batchSize} Students · {data.batchName || 'My Class'}
            </span>
            <h2 className="font-display mt-2 text-xl font-bold text-[#171717] sm:text-2xl">
              {t.teacherTitle}
            </h2>
            <p className="mt-1 max-w-2xl text-xs text-[#64748b] sm:text-sm">{t.teacherSubtitle}</p>
          </div>

          <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:items-end">
            {/* Google Classroom-style scrollable student dropdown */}
            <div ref={rosterRef} className="relative">
              <button
                type="button"
                onClick={() => setRosterOpen((v) => !v)}
                className="inline-flex min-h-[40px] w-full items-center justify-between gap-2 rounded-xl border border-[#d8d0c0] bg-white px-4 py-2 text-xs font-semibold text-[#171717] shadow-xs transition hover:border-[#1e293b] hover:bg-[#faf8f4] sm:w-auto sm:justify-start"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Users className="h-4 w-4 shrink-0 text-[#b45309]" />
                  <span className="truncate">
                    {selectedProfile
                      ? `${language === 'bn' ? selectedProfile.student.nameBn : selectedProfile.student.name} (Roll ${selectedProfile.student.rollNumber ?? '—'})`
                      : `Students (${data.recentStudents.length})`}
                  </span>
                </span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[#64748b] transition-transform ${
                    rosterOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {rosterOpen && (
                <div className="absolute left-0 right-0 z-40 mt-2 overflow-hidden rounded-2xl border border-[#e6e1d6] bg-white shadow-xl sm:left-auto sm:right-0 sm:w-72">
                  <div className="border-b border-[#ece7dc] bg-[#faf8f4] px-3.5 py-2 text-[11px] font-bold uppercase tracking-wider text-[#64748b]">
                    {data.batchName || 'Class'} · Student Roster
                  </div>
                  <div className="subtle-scroll max-h-72 overflow-y-auto divide-y divide-[#f2eee6]">
                    {data.recentStudents.length === 0 ? (
                      <div className="p-4 text-center text-xs text-[#64748b]">
                        No students enrolled in this class yet.
                      </div>
                    ) : (
                      data.recentStudents.map((s) => {
                        const isSelected = selectedProfile?.student.id === s.id;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => openStudentProfile(s.id)}
                            className={`flex w-full items-center justify-between gap-2.5 px-3.5 py-2.5 text-left transition hover:bg-[#faf8f4] ${
                              isSelected ? 'bg-amber-50/70' : ''
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1e293b] text-xs font-bold text-white">
                                {s.avatarInitials}
                              </div>
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold text-[#171717]">
                                  {language === 'bn' ? s.nameBn : s.name}
                                </p>
                                <p className="text-[11px] text-[#64748b]">
                                  Roll #{s.rollNumber ?? '—'} ·{' '}
                                  {s.isRosterOnly ? 'Class list' : `${s.totalAttempts} answers`}
                                </p>
                              </div>
                            </div>
                            {s.activeMisconceptions.length > 0 && (
                              <span className="shrink-0 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                                {s.activeMisconceptions.length} focus
                              </span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[#e6e1d6] bg-[#faf8f4] px-4 py-2.5 text-left sm:text-right">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#64748b]">
                Top Class Gap
              </p>
              <p className="font-display text-xl font-bold text-rose-700">
                {topCluster?.sharePct ?? 0}% ({topCluster?.studentCount ?? 0}/{data.batchSize})
              </p>
              <p className="text-xs text-[#475569]">
                {topCluster ? topCluster.misconception.shortTag[language] : '—'}
              </p>
            </div>
            <button
              type="button"
              onClick={onRefreshAggregates}
              className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[#d8d0c0] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] hover:bg-[#faf8f4] sm:min-h-0"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh Summary
            </button>
          </div>
        </div>

        {/* Sub-navigation — horizontal scroll on mobile, wrap on desktop */}
        <div className="no-scrollbar mt-4 flex flex-nowrap gap-2 overflow-x-auto border-t border-[#ece7dc] pb-1 pt-3 sm:mt-5 sm:flex-wrap sm:overflow-visible sm:pb-0 sm:pt-4">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSelectedProfile(null);
                setSection(item.id);
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                !selectedProfile && section === item.id
                  ? 'bg-[#1e293b] text-white'
                  : 'border border-[#e6e1d6] bg-[#faf8f4] text-[#475569] hover:text-[#171717]'
              }`}
            >
              <span>{item.label}</span>
              {typeof item.badge === 'number' && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    !selectedProfile && section === item.id
                      ? 'bg-white/20 text-white'
                      : 'bg-white text-[#1e293b]'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {toast && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-medium ${
            toast.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* STUDENT PROFILE & FULL HISTORY PAGE (opened from Classroom dropdown or roster) */}
      {profileLoading && (
        <div className="rounded-2xl border border-[#e6e1d6] bg-white p-10 text-center text-sm text-[#64748b]">
          Loading student profile &amp; learning history...
        </div>
      )}

      {!profileLoading && selectedProfile && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[#e6e1d6] bg-white p-6 shadow-xs">
            <button
              type="button"
              onClick={() => setSelectedProfile(null)}
              className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#64748b] transition hover:text-[#171717]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Class Overview
            </button>

            <div className="flex flex-col items-stretch justify-between gap-4 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="flex items-center gap-3 sm:gap-4">
                {/* Profile Picture Avatar */}
                <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#1e293b] to-[#b45309] text-lg font-bold text-white shadow-sm ring-4 ring-amber-50 sm:h-16 sm:w-16 sm:text-xl">
                  {selectedProfile.student.avatarInitials}
                </div>
                <div className="min-w-0">
                  <h3 className="font-display truncate text-lg font-bold text-[#171717] sm:text-xl">
                    {language === 'bn'
                      ? selectedProfile.student.nameBn
                      : selectedProfile.student.name}
                  </h3>
                  <p className="text-xs text-[#64748b]">
                    {selectedProfile.student.batchName} · {selectedProfile.student.grade} · Day{' '}
                    {selectedProfile.student.sessionDay}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs font-medium text-[#334155] sm:gap-3">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#faf8f4] px-2.5 py-1 border border-[#e6e1d6]">
                      <Hash className="h-3.5 w-3.5 text-[#b45309]" />
                      Roll No. {selectedProfile.student.rollNumber ?? '—'}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#faf8f4] px-2.5 py-1 border border-[#e6e1d6]">
                      <Phone className="h-3.5 w-3.5 text-emerald-700" />
                      {selectedProfile.student.phone}
                    </span>
                  </div>
                </div>
              </div>

              <div className="grid w-full grid-cols-3 gap-2.5 text-center sm:w-auto sm:gap-3">
                <div className="rounded-xl border border-[#e6e1d6] bg-[#faf8f4] px-3 py-2">
                  <p className="font-display text-lg font-bold text-[#171717]">
                    {selectedProfile.attempts.length}
                  </p>
                  <p className="text-[10px] font-semibold text-[#64748b]">Answers</p>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2">
                  <p className="font-display text-lg font-bold text-rose-700">
                    {selectedProfile.states.filter((s) => s.status === 'active').length}
                  </p>
                  <p className="text-[10px] font-semibold text-rose-800">Active Focus</p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2">
                  <p className="font-display text-lg font-bold text-emerald-700">
                    {selectedProfile.states.filter((s) => s.status === 'retired').length}
                  </p>
                  <p className="text-[10px] font-semibold text-emerald-800">Mastered</p>
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left: All Answers, Explanations & Mistakes */}
            <div className="space-y-3 lg:col-span-7">
              <div className="rounded-2xl border border-[#e6e1d6] bg-white p-5 shadow-xs">
                <div className="mb-3 flex items-center gap-2">
                  <History className="h-4 w-4 text-[#b45309]" />
                  <h4 className="text-sm font-bold text-[#171717]">
                    Answers, Explanations &amp; Mistakes ({selectedProfile.attempts.length})
                  </h4>
                </div>

                {selectedProfile.attempts.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#d8d0c0] bg-[#faf8f4] p-6 text-center text-xs text-[#64748b]">
                    This student hasn’t submitted any answers yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {selectedProfile.attempts.map((a) => {
                      const misc = a.misconceptionId ? taxMap.get(a.misconceptionId) : null;
                      return (
                        <div
                          key={a.id}
                          className={`rounded-xl border p-3.5 text-xs ${
                            a.isCorrect
                              ? 'border-emerald-200 bg-emerald-50/50'
                              : 'border-rose-200 bg-rose-50/50'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                  a.isCorrect
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-rose-600 text-white'
                                }`}
                              >
                                {a.isCorrect ? 'Correct' : 'Mistake'}
                              </span>
                              <span className="font-bold text-[#171717]">{a.expression}</span>
                            </div>
                            <span className="text-[11px] text-[#64748b]">
                              Day {a.sessionDay} · {a.createdAt.slice(0, 10)}
                            </span>
                          </div>

                          <p className="mt-1.5 text-[#334155]">
                            Answered: <strong>{a.selectedAnswer}</strong>
                            {!a.isCorrect && (
                              <span className="ml-2 text-emerald-700">
                                (Correct: <strong>{a.correctAnswer}</strong>)
                              </span>
                            )}
                          </p>

                          <p className="mt-1 rounded-lg bg-white/80 px-2.5 py-1.5 text-[#1e293b]">
                            <strong>Explanation:</strong> “{a.reasoning || 'No explanation written'}”
                          </p>

                          {misc && !a.isCorrect && (
                            <p className="mt-1.5 text-[11px] font-semibold text-rose-800">
                              Concept gap: {misc.title[language]}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Right: Saved Learning Memory & Concept Progress */}
            <div className="space-y-4 lg:col-span-5">
              <div className="rounded-2xl border border-[#e6e1d6] bg-white p-5 shadow-xs">
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#64748b]">
                  Tutor Learning Memory Summary
                </h4>
                {(() => {
                  const bullets = formatStudentSummary(
                    selectedProfile.memorySummary,
                    selectedProfile.memoryItems
                  );
                  if (bullets.length === 0) {
                    return (
                      <p className="rounded-xl border border-[#ece7dc] bg-[#faf8f4] p-3.5 text-xs leading-relaxed text-[#64748b]">
                        No learning summary saved for this student yet.
                      </p>
                    );
                  }
                  return (
                    <ul className="space-y-2 rounded-xl border border-[#ece7dc] bg-[#faf8f4] p-3.5 text-xs leading-relaxed text-[#1e293b]">
                      {bullets.map((line, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#b45309]" />
                          <span>{line}</span>
                        </li>
                      ))}
                    </ul>
                  );
                })()}
              </div>

              <div className="rounded-2xl border border-[#e6e1d6] bg-white p-5 shadow-xs">
                <h4 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#64748b]">
                  Memory Conversation History ({selectedProfile.memoryItems.length})
                </h4>
                {selectedProfile.memoryItems.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-[#d8d0c0] bg-[#faf8f4] p-4 text-center text-xs text-[#64748b]">
                    No saved memory notes yet.
                  </p>
                ) : (
                  <div className="subtle-scroll max-h-96 space-y-2 overflow-y-auto pr-1">
                    {selectedProfile.memoryItems.map((m) => {
                      const isPast = m.status === 'superseded' || m.status === 'corrected';
                      return (
                        <div
                          key={m.id}
                          className={`rounded-xl border p-3 text-xs ${
                            m.kind === 'mastered'
                              ? 'border-emerald-200 bg-emerald-50/70'
                              : isPast
                              ? 'border-[#e6e1d6] bg-[#f5f2eb]/70 opacity-75'
                              : 'border-[#ece7dc] bg-[#faf8f4]'
                          }`}
                        >
                          <div className="mb-1 flex items-center justify-between text-[10px] text-[#64748b]">
                            <span className="font-bold uppercase">
                              {isPast ? 'Past' : m.kind === 'mastered' ? 'Mastered' : m.kind}
                            </span>
                            <span>{m.createdAt.slice(0, 10)}</span>
                          </div>
                          <p className={isPast ? 'line-through text-[#64748b]' : 'text-[#1e293b]'}>
                            {formatNoteText(m.text)}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 1: OVERVIEW */}
      {!profileLoading && !selectedProfile && section === 'overview' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div data-stagger className="in space-y-3 lg:col-span-7">
            {data.clusters.map((cluster, idx) => (
              <div
                key={cluster.misconception.id}
                style={{ '--i': Math.min(idx, 8) } as React.CSSProperties}
                className="smriti-card-hover rounded-2xl border border-[#e6e1d6] bg-white p-5 shadow-xs hover:border-[#d4cbbb]"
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
                    <p className="mt-1 text-xs text-rose-700">
                      ✗ {cluster.misconception.exampleWrong} &nbsp;→&nbsp;
                      <span className="text-emerald-700">✓ {cluster.misconception.exampleRight}</span>
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="font-display text-2xl font-bold text-[#171717]">
                      {cluster.studentCount}
                    </span>
                    <span className="ml-1 text-xs text-[#64748b]">
                      active ({cluster.sharePct}%)
                    </span>
                    <p className="text-[10px] text-[#64748b]">
                      {cluster.attemptErrorCount} errors · {cluster.recheckPendingCount} follow-up · {cluster.retiredCount} mastered
                    </p>
                  </div>
                </div>

                <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-[#f0ece3]">
                  <div
                    className={`h-full rounded-full transition-all ${
                      idx === 0 ? 'bg-rose-500' : idx === 1 ? 'bg-amber-500' : 'bg-[#334155]'
                    }`}
                    style={{ width: `${Math.min(100, cluster.sharePct)}%` }}
                  />
                </div>

                {(cluster.activeStudents.length > 0 || cluster.retiredStudents.length > 0) && (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]">
                    {cluster.activeStudents.map((name) => (
                      <span
                        key={`a-${name}`}
                        className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 font-semibold text-rose-800"
                      >
                        {name}
                      </span>
                    ))}
                    {cluster.retiredStudents.map((name) => (
                      <span
                        key={`r-${name}`}
                        className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800"
                      >
                        ✓ {name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div data-stagger className="in space-y-4 lg:col-span-5">
            {data.tomorrowPlan && (
              <div
                style={{ '--i': 0 } as React.CSSProperties}
                className="smriti-card-hover rounded-2xl border border-[#1e293b] bg-[#1e293b] p-5 text-white shadow-sm dark:border-amber-400/25 dark:bg-gradient-to-br dark:from-[#1b2434] dark:to-[#131924]"
              >
                <div className="mb-3 flex items-center gap-2 text-amber-300">
                  <Sparkles className="h-4 w-4" />
                  <h3 className="text-xs font-bold uppercase tracking-wider">{t.tomorrowPlanTitle}</h3>
                </div>
                <p className="font-display mb-4 text-lg font-bold">{data.tomorrowPlan.title[language]}</p>
                <div className="space-y-3">
                  {data.tomorrowPlan.blocks.map((block, i) => (
                    <div key={i} className="rounded-xl bg-white/10 p-3.5">
                      <div className="mb-1 flex items-center justify-between">
                        <span className="text-xs font-bold text-amber-200">{block.focus[language]}</span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[11px]">
                          <Clock className="h-3 w-3" />
                          {block.duration}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-slate-200">{block.reason[language]}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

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
                  <pre className="subtle-scroll mt-2 max-h-28 overflow-auto whitespace-pre-wrap text-[11px] leading-relaxed text-emerald-950/80">
                    {data.syllabus.summary}
                  </pre>
                </div>
              )}

              <div className="mt-4 flex flex-col gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDefaultSyllabus}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#b45309] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#92400e] disabled:opacity-50"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  {t.loadDefaultSyllabus}
                </button>
                <input
                  ref={syllabusFileRef}
                  type="file"
                  accept=".txt,.md,.csv,.pdf,.docx"
                  onChange={handleSyllabusUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => syllabusFileRef.current?.click()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#d8d0c0] bg-[#faf8f4] px-4 py-2.5 text-xs font-semibold text-[#334155] transition hover:border-[#1e293b]"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  {t.uploadCustomFile}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: REVIEW QUEUE */}
      {!profileLoading && !selectedProfile && section === 'reviews' && (
        <div className="rounded-2xl border border-[#e6e1d6] bg-white p-5 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-amber-600" />
              <h3 className="text-sm font-bold text-[#171717]">
                Student Explanations Waiting for Review ({data.pendingReviewCount})
              </h3>
            </div>
            <span className="text-xs text-[#64748b]">
              Unclear explanations wait here so you can confirm or correct the mistake label.
            </span>
          </div>

          {reviewQueue.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#d8d0c0] bg-[#faf8f4] p-6 text-center text-xs text-[#64748b]">
              All caught up! No student explanations need review right now.
            </p>
          ) : (
            <div className="space-y-3">
              {reviewQueue.map((item) => {
                const proposed = taxMap.get(item.reasoningTag);
                return (
                  <div
                    key={item.attemptId}
                    className="rounded-xl border border-[#e6e1d6] bg-[#faf8f4] p-4 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <strong className="text-[#171717]">
                          {language === 'bn' ? item.studentNameBn : item.studentName}
                        </strong>
                        <span className="mx-2 text-[#64748b]">{item.expression}</span>
                        <span className={item.isCorrect ? 'font-semibold text-emerald-700' : 'font-semibold text-rose-700'}>
                          answered {item.selectedAnswer} ({item.isCorrect ? 'right' : 'wrong'})
                        </span>
                      </div>
                      <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium capitalize text-[#475569]">
                        {item.reviewStatus}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[#334155]">“{item.reasoning || 'No explanation written'}”</p>
                    <p className="mt-1 text-[11px] text-[#64748b]">
                      Suggested label:{' '}
                      <strong>
                        {proposed ? proposed.shortTag[language] : item.isCorrect ? 'Sound reasoning' : 'Needs review'}
                      </strong>
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await onReviewAttempt(item.attemptId, 'confirm');
                          notify('Confirmed student label.');
                        }}
                        className="rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-800"
                      >
                        Confirm
                      </button>
                      <select
                        value={overrides[item.attemptId] ?? 'correct_concept'}
                        onChange={(e) =>
                          setOverrides((prev) => ({ ...prev, [item.attemptId]: e.target.value }))
                        }
                        className="rounded-lg border border-[#d8d0c0] bg-white px-2.5 py-1.5 text-[11px]"
                      >
                        <option value="correct_concept">Sound reasoning (no mistake)</option>
                        {taxonomy
                          .filter((m) => m.topic === item.topic)
                          .map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.shortTag[language]}
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        onClick={async () => {
                          await onReviewAttempt(
                            item.attemptId,
                            'override',
                            overrides[item.attemptId] ?? 'correct_concept'
                          );
                          notify('Updated label for this student.');
                        }}
                        className="rounded-lg bg-[#1e293b] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#0f172a]"
                      >
                        Change Label
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION 3: QUESTIONS & ANSWERS (WEB UPLOAD + FORM!) */}
      {!profileLoading && !selectedProfile && section === 'questions' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            {/* Bulk file upload */}
            <div className="rounded-2xl border border-[#e6e1d6] bg-white p-5 shadow-xs">
              <h3 className="text-sm font-bold text-[#171717]">Upload Questions &amp; Answers</h3>
              <p className="mt-1 text-xs text-[#64748b]">
                Upload a spreadsheet (.csv) or .json file to add many questions and answers at once.
              </p>
              <div className="mt-3 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={downloadCsvTemplate}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[#d8d0c0] bg-[#faf8f4] px-3 py-2 text-xs font-semibold text-[#334155] hover:border-[#1e293b]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download Sample CSV Template
                </button>
                <input
                  ref={qFileRef}
                  type="file"
                  accept=".csv,.json"
                  onChange={handleQuestionsUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => qFileRef.current?.click()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#b45309] px-3 py-2.5 text-xs font-semibold text-white hover:bg-[#92400e] disabled:opacity-50"
                >
                  <FileUp className="h-3.5 w-3.5" />
                  Upload Questions File (.csv / .json)
                </button>
              </div>
            </div>

            {/* Add single question form */}
            <form onSubmit={handleCreateQuestion} className="space-y-3 rounded-2xl border border-[#e6e1d6] bg-white p-5 shadow-xs">
              <div className="flex items-center gap-2">
                <Plus className="h-4 w-4 text-[#b45309]" />
                <h3 className="text-sm font-bold text-[#171717]">Add a Single Question</h3>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <select
                  value={qForm.topic}
                  onChange={(e) => setQForm((p) => ({ ...p, topic: e.target.value }))}
                  className="rounded-lg border border-[#d8d0c0] bg-[#faf8f4] px-2.5 py-2 text-xs"
                >
                  {topicOptions.map((topic) => (
                    <option key={topic} value={topic}>
                      {topic}
                    </option>
                  ))}
                </select>
                <select
                  value={qForm.difficulty}
                  onChange={(e) =>
                    setQForm((p) => ({
                      ...p,
                      difficulty: e.target.value as 'foundation' | 'target' | 'mastery-check',
                    }))
                  }
                  className="rounded-lg border border-[#d8d0c0] bg-[#faf8f4] px-2.5 py-2 text-xs"
                >
                  <option value="foundation">Foundation</option>
                  <option value="target">Practice</option>
                  <option value="mastery-check">Mastery Check</option>
                </select>
              </div>

              <select
                value={qForm.misconceptionId}
                onChange={(e) => setQForm((p) => ({ ...p, misconceptionId: e.target.value }))}
                className="w-full rounded-lg border border-[#d8d0c0] bg-[#faf8f4] px-2.5 py-2 text-xs"
              >
                {taxonomy
                  .filter((m) => m.topic === qForm.topic)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.shortTag[language]} — {m.exampleWrong}
                    </option>
                  ))}
              </select>

              <input
                type="text"
                required
                placeholder="Question prompt (e.g. Simplify the expression:)"
                value={qForm.promptEn}
                onChange={(e) => setQForm((p) => ({ ...p, promptEn: e.target.value }))}
                className="w-full rounded-lg border border-[#d8d0c0] px-3 py-2 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Math expression (e.g. 1/2 + 1/4)"
                value={qForm.expression}
                onChange={(e) => setQForm((p) => ({ ...p, expression: e.target.value }))}
                className="w-full rounded-lg border border-[#d8d0c0] px-3 py-2 text-xs font-semibold"
              />

              <div className="grid grid-cols-2 gap-2">
                <input required placeholder="Option A" value={qForm.optA} onChange={(e) => setQForm((p) => ({ ...p, optA: e.target.value }))} className="rounded-lg border border-[#d8d0c0] px-2.5 py-1.5 text-xs" />
                <input required placeholder="Option B" value={qForm.optB} onChange={(e) => setQForm((p) => ({ ...p, optB: e.target.value }))} className="rounded-lg border border-[#d8d0c0] px-2.5 py-1.5 text-xs" />
                <input placeholder="Option C" value={qForm.optC} onChange={(e) => setQForm((p) => ({ ...p, optC: e.target.value }))} className="rounded-lg border border-[#d8d0c0] px-2.5 py-1.5 text-xs" />
                <input placeholder="Option D" value={qForm.optD} onChange={(e) => setQForm((p) => ({ ...p, optD: e.target.value }))} className="rounded-lg border border-[#d8d0c0] px-2.5 py-1.5 text-xs" />
              </div>

              <input
                type="text"
                required
                placeholder="Exact correct answer (must match one option)"
                value={qForm.correctAnswer}
                onChange={(e) => setQForm((p) => ({ ...p, correctAnswer: e.target.value }))}
                className="w-full rounded-lg border border-emerald-300 bg-emerald-50/40 px-3 py-2 text-xs"
              />
              <textarea
                rows={2}
                placeholder="Worked solution shown after answering"
                value={qForm.workedSolutionEn}
                onChange={(e) => setQForm((p) => ({ ...p, workedSolutionEn: e.target.value }))}
                className="w-full rounded-lg border border-[#d8d0c0] px-3 py-2 text-xs"
              />
              <input
                type="text"
                placeholder="Hint shown if student gets it wrong"
                value={qForm.wrongHintEn}
                onChange={(e) => setQForm((p) => ({ ...p, wrongHintEn: e.target.value }))}
                className="w-full rounded-lg border border-[#d8d0c0] px-3 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-xl bg-[#1e293b] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0f172a] disabled:opacity-50"
              >
                Save Question &amp; Answer
              </button>
            </form>
          </div>

          <div className="space-y-3 lg:col-span-7">
            <div className="flex flex-col items-stretch justify-between gap-2.5 rounded-2xl border border-[#e6e1d6] bg-white p-3.5 shadow-xs sm:flex-row sm:flex-wrap sm:items-center sm:p-4">
              <div className="flex flex-1 flex-wrap items-center gap-2">
                <select
                  value={qTopic}
                  onChange={(e) => setQTopic(e.target.value)}
                  className="rounded-lg border border-[#d8d0c0] bg-[#faf8f4] px-2.5 py-1.5 text-xs"
                >
                  <option value="all">All topics</option>
                  {topicOptions.map((topic) => (
                    <option key={topic} value={topic}>
                      {topic}
                    </option>
                  ))}
                </select>
                <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-[#d8d0c0] bg-[#faf8f4] px-2.5 py-1.5 sm:max-w-[220px]">
                  <Search className="h-3.5 w-3.5 shrink-0 text-[#64748b]" />
                  <input
                    type="text"
                    placeholder="Search questions..."
                    value={qSearch}
                    onChange={(e) => setQSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') loadQuestions();
                    }}
                    className="w-full min-w-0 bg-transparent text-xs outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={loadQuestions}
                  className="rounded-lg border border-[#d8d0c0] px-2.5 py-1.5 text-xs font-semibold text-[#334155]"
                >
                  Search
                </button>
              </div>
              <span className="text-xs font-semibold text-[#64748b]">{qTotal} total questions</span>
            </div>

            <div className="space-y-2.5">
              {questions.map((q) => (
                <div
                  key={q.id}
                  className="flex items-start justify-between gap-3 rounded-2xl border border-[#e6e1d6] bg-white p-4 text-xs shadow-xs"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-[#faf8f4] px-2 py-0.5 text-[10px] font-bold uppercase text-[#b45309]">
                        {q.topicLabel[language]}
                      </span>
                      <span className="text-[10px] text-[#64748b] capitalize">{q.difficulty}</span>
                    </div>
                    <p className="mt-1 text-sm font-bold text-[#171717]">{q.expression}</p>
                    <p className="text-[#64748b]">{q.prompt[language]}</p>
                    <p className="mt-1 text-emerald-700">
                      Answer: <strong>{q.correctAnswer}</strong> · Options: {q.options.map((o) => o.value).join(', ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm('Delete this question?')) return;
                      try {
                        await api.deleteQuestion(q.id);
                        notify('Question removed.');
                        await loadQuestions();
                      } catch (err) {
                        notify(err instanceof Error ? err.message : 'Cannot delete question.', 'err');
                      }
                    }}
                    className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                    title="Delete question"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 4: COMMON MISTAKES (TAXONOMY) */}
      {!profileLoading && !selectedProfile && section === 'mistakes' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form onSubmit={handleCreateMistake} className="space-y-3 rounded-2xl border border-[#e6e1d6] bg-white p-5 shadow-xs lg:col-span-5">
            <h3 className="text-sm font-bold text-[#171717]">Add a Common Mistake</h3>
            <p className="text-xs text-[#64748b]">
              Define common errors in English and Bengali so questions and feedback stay tailored to your curriculum.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="Topic (e.g. fractions)"
                value={mForm.topic}
                onChange={(e) => setMForm((p) => ({ ...p, topic: e.target.value }))}
                className="rounded-lg border border-[#d8d0c0] px-2.5 py-2 text-xs"
              />
              <input
                required
                placeholder="Topic label (e.g. Fractions)"
                value={mForm.topicLabelEn}
                onChange={(e) => setMForm((p) => ({ ...p, topicLabelEn: e.target.value }))}
                className="rounded-lg border border-[#d8d0c0] px-2.5 py-2 text-xs"
              />
            </div>
            <input
              required
              placeholder="Short label (English)"
              value={mForm.shortTagEn}
              onChange={(e) => setMForm((p) => ({ ...p, shortTagEn: e.target.value }))}
              className="w-full rounded-lg border border-[#d8d0c0] px-3 py-2 text-xs"
            />
            <input
              placeholder="Short label (Bengali)"
              value={mForm.shortTagBn}
              onChange={(e) => setMForm((p) => ({ ...p, shortTagBn: e.target.value }))}
              className="w-full rounded-lg border border-[#d8d0c0] px-3 py-2 text-xs"
            />
            <input
              required
              placeholder="Full description (English)"
              value={mForm.titleEn}
              onChange={(e) => setMForm((p) => ({ ...p, titleEn: e.target.value }))}
              className="w-full rounded-lg border border-[#d8d0c0] px-3 py-2 text-xs"
            />
            <input
              placeholder="Full description (Bengali)"
              value={mForm.titleBn}
              onChange={(e) => setMForm((p) => ({ ...p, titleBn: e.target.value }))}
              className="w-full rounded-lg border border-[#d8d0c0] px-3 py-2 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="Wrong example"
                value={mForm.exampleWrong}
                onChange={(e) => setMForm((p) => ({ ...p, exampleWrong: e.target.value }))}
                className="rounded-lg border border-rose-200 px-2.5 py-2 text-xs"
              />
              <input
                required
                placeholder="Right example"
                value={mForm.exampleRight}
                onChange={(e) => setMForm((p) => ({ ...p, exampleRight: e.target.value }))}
                className="rounded-lg border border-emerald-200 px-2.5 py-2 text-xs"
              />
            </div>
            <textarea
              rows={2}
              placeholder="Teaching tip shown to students"
              value={mForm.remediationTipEn}
              onChange={(e) => setMForm((p) => ({ ...p, remediationTipEn: e.target.value }))}
              className="w-full rounded-lg border border-[#d8d0c0] px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#1e293b] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0f172a]"
            >
              Add Common Mistake
            </button>
          </form>

          <div className="space-y-2.5 lg:col-span-7">
            {taxonomy.map((m) => (
              <div
                key={m.id}
                className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-[#e6e1d6] bg-white p-4 text-xs shadow-xs sm:flex-row"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-amber-50 px-2 py-0.5 text-[10px] font-bold uppercase text-[#b45309]">
                      {m.topicLabel[language]}
                    </span>
                    <span className={`rounded px-2 py-0.5 text-[10px] font-semibold ${m.approved ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>
                      {m.approved ? 'Approved' : 'Draft'}
                    </span>
                  </div>
                  <p className="mt-1 font-bold text-[#171717]">{m.title[language]}</p>
                  <p className="mt-0.5 text-rose-700">
                    ✗ {m.exampleWrong} → <span className="text-emerald-700">✓ {m.exampleRight}</span>
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      await api.setTaxonomyApproval(m.id, !m.approved);
                      await onReloadAll();
                    }}
                    className="rounded-lg border border-[#d8d0c0] px-2.5 py-1 text-[11px] font-semibold text-[#334155] hover:bg-[#faf8f4]"
                  >
                    {m.approved ? 'Unapprove' : 'Approve'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm('Remove this common mistake?')) return;
                      try {
                        await api.deleteTaxonomy(m.id);
                        notify('Removed.');
                        await onReloadAll();
                      } catch (err) {
                        notify(err instanceof Error ? err.message : 'Cannot remove.', 'err');
                      }
                    }}
                    className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SECTION 5: STUDENTS */}
      {!profileLoading && !selectedProfile && section === 'students' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <form onSubmit={handleAddStudent} className="space-y-3 rounded-2xl border border-[#e6e1d6] bg-white p-5 shadow-xs lg:col-span-5">
            <div className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-[#b45309]" />
              <h3 className="text-sm font-bold text-[#171717]">Add Student to Your Class</h3>
            </div>
            <input
              required
              placeholder="Student full name (English)"
              value={sForm.name}
              onChange={(e) => setSForm((p) => ({ ...p, name: e.target.value }))}
              className="w-full rounded-lg border border-[#d8d0c0] px-3 py-2 text-xs"
            />
            <input
              placeholder="Student name (Bengali)"
              value={sForm.nameBn}
              onChange={(e) => setSForm((p) => ({ ...p, nameBn: e.target.value }))}
              className="w-full rounded-lg border border-[#d8d0c0] px-3 py-2 text-xs"
            />
            <input
              required
              type="tel"
              placeholder="Phone number (+91...)"
              value={sForm.phone}
              onChange={(e) => setSForm((p) => ({ ...p, phone: e.target.value }))}
              className="w-full rounded-lg border border-[#d8d0c0] px-3 py-2 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="Class / Grade"
                value={sForm.grade}
                onChange={(e) => setSForm((p) => ({ ...p, grade: e.target.value }))}
                className="rounded-lg border border-[#d8d0c0] px-2.5 py-2 text-xs"
              />
              <input
                placeholder="Target Exam"
                value={sForm.targetExam}
                onChange={(e) => setSForm((p) => ({ ...p, targetExam: e.target.value }))}
                className="rounded-lg border border-[#d8d0c0] px-2.5 py-2 text-xs"
              />
            </div>
            <label className="flex items-center gap-2 text-xs text-[#334155]">
              <input
                type="checkbox"
                checked={sForm.isMinor}
                onChange={(e) => setSForm((p) => ({ ...p, isMinor: e.target.checked }))}
              />
              Under 18 (requires parent/guardian permission before saving progress)
            </label>
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-xl bg-[#1e293b] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#0f172a]"
            >
              Add Student
            </button>
          </form>

          <div className="space-y-2.5 lg:col-span-7">
            {data.recentStudents.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between rounded-2xl border border-[#e6e1d6] bg-white p-4 text-xs shadow-xs"
              >
                <button
                  type="button"
                  onClick={() => openStudentProfile(s.id)}
                  className="flex flex-1 items-center gap-3 text-left"
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1e293b] font-bold text-white">
                    {s.avatarInitials}
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#171717] hover:underline">
                      {language === 'bn' ? s.nameBn : s.name}
                    </p>
                    <p className="text-[#64748b]">
                      Roll #{s.rollNumber ?? '—'} · {s.grade} ·{' '}
                      {s.isRosterOnly
                        ? s.details || 'Class list entry'
                        : `${s.totalAttempts} answers · ${s.activeMisconceptions.length} active focus area(s)`}
                    </p>
                  </div>
                </button>
                {!s.isRosterOnly && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm(`Remove ${s.name} from your class?`)) return;
                      await api.removeStudent(s.id);
                      notify(`Removed ${s.name}.`);
                      await onReloadAll();
                    }}
                    className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                    title="Remove student"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
