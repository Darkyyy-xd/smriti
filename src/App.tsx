import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import {
  AttemptResult,
  Language,
  MemoryInspectData,
  SessionState,
  StudentSummary,
  TeacherBatchData,
} from './types';
import { TopBar } from './components/TopBar';
import { FourStepBanner } from './components/FourStepBanner';
import { StudentTutorView } from './components/StudentTutorView';
import { TeacherBatchView } from './components/TeacherBatchView';
import { MemoryInspector } from './components/MemoryInspector';
import { BeforeAfterModal } from './components/BeforeAfterModal';

export default function App() {
  const [language, setLanguage] = useState<Language>('en');
  const [activeTab, setActiveTab] = useState<'tutor' | 'teacher' | 'memory'>('tutor');
  const [students, setStudents] = useState<StudentSummary[]>([]);
  const [activeStudentId, setActiveStudentId] = useState<string>('arjun_das');
  const [topicFilter, setTopicFilter] = useState<string>('auto');
  const [session, setSession] = useState<SessionState | null>(null);
  const [teacherData, setTeacherData] = useState<TeacherBatchData | null>(null);
  const [memoryData, setMemoryData] = useState<MemoryInspectData | null>(null);
  const [impactOpen, setImpactOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshStudents = useCallback(async () => {
    const res = await api.getStudents();
    setStudents(res.students);
  }, []);

  const loadSession = useCallback(async (studentId: string, topic = 'auto') => {
    const s = await api.getSession(studentId, topic);
    setSession(s);
  }, []);

  const loadTeacher = useCallback(async () => {
    const data = await api.getTeacherBatch();
    setTeacherData(data);
  }, []);

  const loadMemory = useCallback(async (studentId: string) => {
    const data = await api.getMemory(studentId);
    setMemoryData(data);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        await refreshStudents();
        await loadSession('arjun_das', 'auto');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to connect to backend server.');
      } finally {
        setLoading(false);
      }
    })();
  }, [refreshStudents, loadSession]);

  useEffect(() => {
    if (activeTab === 'teacher') loadTeacher();
    if (activeTab === 'memory') loadMemory(activeStudentId);
  }, [activeTab, activeStudentId, loadTeacher, loadMemory]);

  async function handleSelectStudent(studentId: string) {
    setActiveStudentId(studentId);
    setTopicFilter('auto');
    await loadSession(studentId, 'auto');
    if (activeTab === 'memory') await loadMemory(studentId);
  }

  async function handleChangeTopic(topic: string) {
    setTopicFilter(topic);
    await loadSession(activeStudentId, topic);
  }

  async function handleSimulateReturn() {
    const updated = await api.simulateReturn(activeStudentId, topicFilter);
    setSession(updated);
    await refreshStudents();
    setActiveTab('tutor');
  }

  async function handleSubmitAttempt(
    selectedAnswer: string,
    reasoning: string
  ): Promise<AttemptResult> {
    if (!session) throw new Error('No active session');
    const res = await api.submitAttempt({
      studentId: activeStudentId,
      problemId: session.currentProblem.id,
      selectedAnswer,
      reasoning,
      language,
    });
    await refreshStudents();
    return res;
  }

  async function handleContinueNext() {
    await loadSession(activeStudentId, 'auto');
    setTopicFilter('auto');
  }

  async function handleResetDemo() {
    const fresh = await api.resetDemo(activeStudentId);
    setSession(fresh);
    setTopicFilter('auto');
    await refreshStudents();
    if (activeTab === 'memory') await loadMemory(activeStudentId);
    if (activeTab === 'teacher') await loadTeacher();
  }

  async function handleForgetStudent() {
    const res = await api.forgetStudent(activeStudentId);
    setSession(res.state);
    await refreshStudents();
    await loadMemory(activeStudentId);
  }

  async function handleLoadDefaultSyllabus() {
    await api.loadDefaultSyllabus();
    await loadSession(activeStudentId, topicFilter);
    if (activeTab === 'teacher') await loadTeacher();
    if (activeTab === 'memory') await loadMemory(activeStudentId);
  }

  async function handleUploadSyllabusFile(file: File) {
    await api.uploadSyllabusFile(file);
    await loadSession(activeStudentId, topicFilter);
    await loadTeacher();
  }

  return (
    <div className="min-h-screen">
      <TopBar
        language={language}
        onToggleLanguage={setLanguage}
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        students={students}
        activeStudentId={activeStudentId}
        onSelectStudent={handleSelectStudent}
        memoryMode={session?.memoryMode || 'preview'}
        sessionDay={session?.student.sessionDay || 1}
        onOpenImpact={() => setImpactOpen(true)}
      />

      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        {session?.memoryMode === 'preview' && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-2 text-xs text-amber-900">
            <span>
              <strong>Local Preview Mode:</strong> Add your <code className="font-mono-code rounded bg-amber-100 px-1">GENIFFY_API_KEY</code> to <code className="font-mono-code rounded bg-amber-100 px-1">.env</code> and restart to switch <code className="font-mono-code">server/memory.ts</code> to live Geniffy Cloud.
            </span>
            <a
              href="https://geniffy.com/app/keys"
              target="_blank"
              rel="noreferrer"
              className="font-semibold underline underline-offset-2 hover:text-amber-950"
            >
              Get API key →
            </a>
          </div>
        )}

        {session && (
          <FourStepBanner
            language={language}
            steps={session.demoSteps}
            canSimulateReturn={session.demoSteps.saved && !session.demoSteps.continued}
            onSimulateReturn={handleSimulateReturn}
          />
        )}

        {loading || !session ? (
          <div className="rounded-2xl border border-[#e6e1d6] bg-white p-12 text-center text-sm text-[#64748b]">
            Loading SmritiTutor...
          </div>
        ) : activeTab === 'tutor' ? (
          <StudentTutorView
            language={language}
            session={session}
            topicFilter={topicFilter}
            onChangeTopic={handleChangeTopic}
            onSubmitAttempt={handleSubmitAttempt}
            onResetDemo={handleResetDemo}
            onInspectMemory={() => setActiveTab('memory')}
            onLoadSyllabus={handleLoadDefaultSyllabus}
            onContinueNext={handleContinueNext}
          />
        ) : activeTab === 'teacher' && teacherData ? (
          <TeacherBatchView
            language={language}
            data={teacherData}
            onLoadDefaultSyllabus={handleLoadDefaultSyllabus}
            onUploadSyllabusFile={handleUploadSyllabusFile}
          />
        ) : activeTab === 'memory' && memoryData ? (
          <MemoryInspector
            language={language}
            data={memoryData}
            onRefresh={() => loadMemory(activeStudentId)}
            onForget={handleForgetStudent}
          />
        ) : (
          <div className="rounded-2xl border border-[#e6e1d6] bg-white p-12 text-center text-sm text-[#64748b]">
            Loading view...
          </div>
        )}
      </main>

      <footer className="mx-auto max-w-7xl px-4 pb-8 pt-2 text-center text-[11px] text-[#94a3b8] sm:px-6">
        SmritiTutor · Studio1 Buildathon 2026 (PS-03: Adaptive Tutoring from Past Mistakes) · Test data only · Server-side Geniffy memory isolated per student
      </footer>

      <BeforeAfterModal
        open={impactOpen}
        onClose={() => setImpactOpen(false)}
        language={language}
      />
    </div>
  );
}
