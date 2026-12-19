import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Code2,
  RotateCcw,
  Sparkles,
  Trophy,
  Wand2,
} from 'lucide-react';
import { AttemptResult, Language, SessionState } from '../types';
import { copy } from '../i18n';

interface StudentTutorViewProps {
  language: Language;
  session: SessionState;
  topicFilter: string;
  onChangeTopic: (topic: string) => void;
  onSubmitAttempt: (selectedAnswer: string, reasoning: string) => Promise<AttemptResult>;
  onResetDemo: () => Promise<void>;
  onInspectMemory: () => void;
  onLoadSyllabus: () => Promise<void>;
  onContinueNext: () => void;
}

export const StudentTutorView: React.FC<StudentTutorViewProps> = ({
  language,
  session,
  topicFilter,
  onChangeTopic,
  onSubmitAttempt,
  onResetDemo,
  onInspectMemory,
  onLoadSyllabus,
  onContinueNext,
}) => {
  const t = copy[language];
  const problem = session.currentProblem;

  const [selectedAnswer, setSelectedAnswer] = useState<string>('');
  const [reasoning, setReasoning] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [showPromptPeek, setShowPromptPeek] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setSelectedAnswer('');
    setReasoning('');
    setResult(null);
    setErrorMsg(null);
  }, [problem.id, session.student.id]);

  const activeMisc = session.activeMisconception;
  const activeStreak = activeMisc
    ? session.student.streakByMisconception[activeMisc.id] || 0
    : 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedAnswer) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await onSubmitAttempt(selectedAnswer, reasoning);
      setResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setSubmitting(false);
    }
  }

  function fillWrongSample() {
    const wrongOpt = problem.options.find((o) => o.triggersMisconception) || problem.options[0];
    setSelectedAnswer(wrongOpt.value);
    setReasoning(problem.defaultWrongReasoning[language]);
  }

  function fillRightSample() {
    setSelectedAnswer(problem.correctAnswer);
    setReasoning(problem.defaultRightReasoning[language]);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left main tutoring studio */}
      <div className="space-y-4 lg:col-span-8">
        {/* Active Tutor Opening Card (driven by recall() briefing) */}
        <div className="animate-fade-up rounded-2xl border border-[#e6e1d6] bg-white p-5 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-[#b45309]">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#171717]">{t.tutorHeading}</h2>
                <p className="font-mono-code text-[11px] text-[#64748b]">
                  {session.student.spaceName} · {t.dayPrefix} {session.student.sessionDay}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={topicFilter}
                onChange={(e) => onChangeTopic(e.target.value)}
                className="rounded-lg border border-[#e6e1d6] bg-[#faf8f4] px-2.5 py-1 text-xs font-medium text-[#334155] outline-none"
                aria-label={t.quickTopic}
              >
                <option value="auto">{t.topicAuto}</option>
                <option value="fractions">{t.topicFractions}</option>
                <option value="algebra">{t.topicAlgebra}</option>
                <option value="equations">{t.topicEquations}</option>
                <option value="exponents">{t.topicExponents}</option>
                <option value="percentages">{t.topicPercentages}</option>
              </select>

              <button
                type="button"
                onClick={() => setShowPromptPeek((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#e6e1d6] bg-white px-2.5 py-1 text-xs font-semibold text-[#475569] transition hover:bg-[#f5f2eb]"
              >
                <Code2 className="h-3.5 w-3.5" />
                &lt;memory&gt;
              </button>
            </div>
          </div>

          <p className="rounded-xl border border-[#ece7dc] bg-[#faf8f4] p-3.5 text-sm leading-relaxed text-[#1e293b]">
            {session.openingMessage[language]}
          </p>

          {showPromptPeek && (
            <div className="mt-3 rounded-xl border border-slate-700 bg-slate-900 p-3.5 text-slate-100">
              <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold text-amber-300">
                <span>{t.systemPromptLabel}</span>
                <span className="font-mono-code text-slate-400">recall() → briefing()</span>
              </div>
              <pre className="subtle-scroll max-h-48 overflow-auto whitespace-pre-wrap font-mono-code text-[11px] leading-relaxed text-slate-200">
                {session.systemPromptPreview}
              </pre>
            </div>
          )}
        </div>

        {/* Active Problem Card */}
        <div className="rounded-2xl border border-[#e6e1d6] bg-white p-6 shadow-xs">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-[#1e293b] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                {problem.topicLabel[language]}
              </span>
              <span className="rounded-full border border-[#e6e1d6] bg-[#faf8f4] px-2.5 py-0.5 text-[11px] font-medium text-[#475569]">
                {problem.difficulty === 'foundation'
                  ? 'Foundation'
                  : problem.difficulty === 'target'
                  ? 'Targeted Recall'
                  : 'Mastery Check'}
              </span>
            </div>

            {/* Demo quick-fill buttons for 3-minute hackathon demos */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={fillWrongSample}
                className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 transition hover:bg-rose-100"
              >
                <Wand2 className="h-3 w-3" />
                {t.useSampleWrong}
              </button>
              <button
                type="button"
                onClick={fillRightSample}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-100"
              >
                <Wand2 className="h-3 w-3" />
                {t.useSampleRight}
              </button>
            </div>
          </div>

          <p className="text-sm text-[#475569]">{problem.prompt[language]}</p>
          <div className="font-display my-4 rounded-2xl border border-[#ece7dc] bg-[#faf8f4] py-6 text-center text-3xl font-bold tracking-tight text-[#171717] sm:text-4xl">
            {problem.expression}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Options */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {problem.options.map((opt) => {
                const selected = selectedAnswer === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={Boolean(result)}
                    onClick={() => setSelectedAnswer(opt.value)}
                    className={`rounded-xl border-2 px-4 py-3 text-center text-base font-bold transition ${
                      selected
                        ? 'border-[#1e293b] bg-[#1e293b] text-white shadow-sm'
                        : 'border-[#e6e1d6] bg-white text-[#171717] hover:border-[#b45309] hover:bg-amber-50/40'
                    } ${result ? 'cursor-default opacity-80' : ''}`}
                  >
                    {opt.label[language]}
                  </button>
                );
              })}
            </div>

            {/* Reasoning input */}
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-[#334155]">
                {t.reasoningLabel}
              </label>
              <textarea
                rows={2}
                disabled={Boolean(result)}
                value={reasoning}
                onChange={(e) => setReasoning(e.target.value)}
                placeholder={`${t.reasoningPlaceholder} (${problem.expectedReasoningHint[language]})`}
                className="w-full rounded-xl border border-[#d8d0c0] bg-[#faf8f4] p-3 text-sm text-[#171717] outline-none transition focus:border-[#1e293b] focus:bg-white"
              />
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {errorMsg}
              </div>
            )}

            {!result && (
              <button
                type="submit"
                disabled={!selectedAnswer || submitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#1e293b] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0f172a] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? t.submitting : t.submitAttempt}
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </form>

          {/* Evaluation Result */}
          {result && (
            <div
              className={`animate-fade-up mt-5 rounded-2xl border p-4 ${
                result.masteredNow
                  ? 'border-amber-300 bg-amber-50/90'
                  : result.isCorrect
                  ? 'border-emerald-200 bg-emerald-50/80'
                  : 'border-rose-200 bg-rose-50/80'
              }`}
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {result.masteredNow ? (
                    <Trophy className="h-5 w-5 text-amber-600" />
                  ) : result.isCorrect ? (
                    <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="h-5 w-5 text-rose-600" />
                  )}
                  <span className="text-sm font-bold text-[#171717]">
                    {result.masteredNow
                      ? t.masteredNowTitle
                      : result.isCorrect
                      ? t.correctBadge
                      : t.wrongBadge}
                  </span>
                </div>

                <span className="font-mono-code rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-medium text-[#475569]">
                  {result.savedMemory.requestId}
                </span>
              </div>

              <p className="text-sm leading-relaxed text-[#1e293b]">
                {result.feedbackMessage[language]}
              </p>

              <div className="mt-3 rounded-xl border border-black/5 bg-white/75 p-3 text-xs text-[#334155]">
                <strong className="text-[#171717]">{t.workedSolution}: </strong>
                {result.workedSolution[language]}
              </div>

              {result.correctionEvent && (
                <div className="mt-3 rounded-xl border border-amber-200 bg-white p-3 text-xs">
                  <p className="font-bold text-amber-900">
                    ✓ Geniffy <code className="font-mono-code">memories.correct()</code> executed
                  </p>
                  <p className="mt-1 text-[#64748b] line-through">
                    Old note (kept in history): {result.correctionEvent.oldText}
                  </p>
                  <p className="mt-1 font-medium text-emerald-800">
                    New mastered note: {result.correctionEvent.newText}
                  </p>
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={onInspectMemory}
                  className="text-xs font-semibold text-[#334155] underline underline-offset-4 hover:text-[#171717]"
                >
                  {t.tabMemory} →
                </button>
                <button
                  type="button"
                  onClick={onContinueNext}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1e293b] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0f172a]"
                >
                  {t.nextQuestion}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right sidebar: Live memory state, mastery tracker & syllabus */}
      <aside className="space-y-4 lg:col-span-4">
        {/* Active Misconception Tracker */}
        <div className="rounded-2xl border border-[#e6e1d6] bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748b]">
              {t.activeMisconceptionBanner}
            </h3>
            <span className="font-mono-code text-[11px] text-[#64748b]">
              {session.student.totalAttempts} attempts
            </span>
          </div>

          {activeMisc ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3">
                <span className="inline-block rounded-md bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-800">
                  {activeMisc.shortTag[language]}
                </span>
                <p className="mt-1.5 text-xs font-semibold leading-snug text-[#171717]">
                  {activeMisc.title[language]}
                </p>
                <p className="font-mono-code mt-1.5 text-[11px] text-rose-700">
                  ✗ {activeMisc.exampleWrong}
                </p>
                <p className="font-mono-code text-[11px] text-emerald-700">
                  ✓ {activeMisc.exampleRight}
                </p>
              </div>

              {/* 2-step mastery meter */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#334155]">{t.streakLabel}</span>
                  <span className="font-mono-code font-bold text-[#1e293b]">{activeStreak} / 2</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <div
                    className={`h-2.5 rounded-full transition-all ${
                      activeStreak >= 1 ? 'bg-emerald-500' : 'bg-[#e6e1d6]'
                    }`}
                  />
                  <div
                    className={`h-2.5 rounded-full transition-all ${
                      activeStreak >= 2 ? 'bg-emerald-600' : 'bg-[#e6e1d6]'
                    }`}
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-[#64748b]">
                  {activeMisc.remediationTip[language]}
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[#d8d0c0] bg-[#faf8f4] p-4 text-center text-xs text-[#64748b]">
              No active misconception queued for {session.student.name}. Try filling the typical wrong reasoning on the left to trigger Step 1 (Save).
            </div>
          )}
        </div>

        {/* Mastered & Retired Mistakes */}
        <div className="rounded-2xl border border-[#e6e1d6] bg-white p-5 shadow-xs">
          <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#64748b]">
            {t.masteredBanner} ({session.masteredList.length})
          </h3>
          {session.masteredList.length === 0 ? (
            <p className="text-xs text-[#94a3b8]">
              Once a misconception gets 2 consecutive right answers, it moves here via <code className="font-mono-code">correct()</code> and stops coming back.
            </p>
          ) : (
            <div className="space-y-2">
              {session.masteredList.map((m) => (
                <div
                  key={m.id}
                  className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5"
                >
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <div>
                    <p className="text-xs font-bold text-emerald-900">{m.shortTag[language]}</p>
                    <p className="text-[11px] text-emerald-800/80">{m.topicLabel[language]} · retired</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Shared Batch Syllabus Card */}
        <div className="rounded-2xl border border-[#e6e1d6] bg-white p-5 shadow-xs">
          <div className="mb-2 flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[#b45309]" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#64748b]">
              {t.sharedSyllabus}
            </h3>
          </div>
          {session.syllabusLoaded ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 text-xs text-emerald-900">
              <p className="font-semibold">✓ {session.syllabusFilename}</p>
              <p className="mt-0.5 text-[11px] text-emerald-800">
                Shared in <code className="font-mono-code">batch_10a_foundation</code>
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-[#64748b]">
                Add the WBBSE Madhyamik syllabus once via <code className="font-mono-code">memories.addFile()</code> so all 60 students share the same notes.
              </p>
              <button
                type="button"
                onClick={onLoadSyllabus}
                className="w-full rounded-xl border border-[#1e293b] bg-white px-3 py-2 text-xs font-semibold text-[#1e293b] transition hover:bg-[#1e293b] hover:text-white"
              >
                {t.loadDefaultSyllabus}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onResetDemo}
            className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#e6e1d6] bg-[#faf8f4] px-3 py-2 text-xs font-semibold text-[#64748b] transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {t.resetDemo}
          </button>
        </div>
      </aside>
    </div>
  );
};
