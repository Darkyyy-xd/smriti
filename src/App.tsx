import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { api } from './api';
import {
  AttemptResult,
  AuthUser,
  ConsentRecord,
  Language,
  MemoryInspectData,
  Misconception,
  ReviewQueueItem,
  SessionState,
  TeacherBatchData,
} from './types';
import { TopBar } from './components/TopBar';
import { FourStepBanner } from './components/FourStepBanner';
import { ConsentPanel } from './components/ConsentPanel';
import { useTheme } from './hooks/useTheme';

const IntroLandingPage = lazy(() =>
  import('./components/IntroLandingPage').then((m) => ({ default: m.IntroLandingPage }))
);
const SignInView = lazy(() =>
  import('./components/SignInView').then((m) => ({ default: m.SignInView }))
);
const StudentTutorView = lazy(() =>
  import('./components/StudentTutorView').then((m) => ({ default: m.StudentTutorView }))
);
const TeacherBatchView = lazy(() =>
  import('./components/TeacherBatchView').then((m) => ({ default: m.TeacherBatchView }))
);
const MemoryInspector = lazy(() =>
  import('./components/MemoryInspector').then((m) => ({ default: m.MemoryInspector }))
);
const BeforeAfterModal = lazy(() =>
  import('./components/BeforeAfterModal').then((m) => ({ default: m.BeforeAfterModal }))
);

type PublicView = 'intro' | 'signin' | 'signup';

function getInitialPublicView(): PublicView {
  const path = window.location.pathname;
  if (path === '/signin') return 'signin';
  if (path === '/signup') return 'signup';
  return 'intro';
}

function ViewFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center text-sm text-[#64748b]">
      Loading…
    </div>
  );
}

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [language, setLanguage] = useState<Language>('en');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [consent, setConsent] = useState<ConsentRecord | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [publicView, setPublicView] = useState<PublicView>(getInitialPublicView);

  useEffect(() => {
    const onPopState = () => {
      setPublicView(getInitialPublicView());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigatePublic = useCallback((view: PublicView) => {
    const targetPath = view === 'intro' ? '/' : `/${view}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ view }, '', targetPath);
    }
    setPublicView(view);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, []);

  const [activeTab, setActiveTab] = useState<'tutor' | 'teacher' | 'memory'>('tutor');
  const [topicFilter, setTopicFilter] = useState<string>('auto');
  const [session, setSession] = useState<SessionState | null>(null);
  const [teacherData, setTeacherData] = useState<TeacherBatchData | null>(null);
  const [reviewQueue, setReviewQueue] = useState<ReviewQueueItem[]>([]);
  const [taxonomy, setTaxonomy] = useState<Misconception[]>([]);
  const [memoryData, setMemoryData] = useState<MemoryInspectData | null>(null);
  const [impactOpen, setImpactOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSession = useCallback(async (topic = 'auto') => {
    const s = await api.getSession(topic);
    setSession(s);
    setConsent(s.consent);
  }, []);

  const loadTeacher = useCallback(async () => {
    const [batch, queue, tax] = await Promise.all([
      api.getTeacherBatch(),
      api.getReviewQueue(),
      api.getTaxonomy(),
    ]);
    setTeacherData(batch);
    setReviewQueue(queue.items);
    setTaxonomy(tax.taxonomy);
  }, []);

  const loadMemory = useCallback(async () => {
    const data = await api.getMemory();
    setMemoryData(data);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await api.me();
        setUser(res.user);
        setConsent(res.consent);
        if (res.user.role === 'student') {
          setActiveTab('tutor');
          await loadSession('auto');
        } else {
          setActiveTab('teacher');
          await loadTeacher();
        }
      } catch {
        setUser(null);
      } finally {
        setAuthChecked(true);
      }
    })();
  }, [loadSession, loadTeacher]);

  async function handleSignedIn(nextUser: AuthUser, nextConsent: ConsentRecord | null) {
    setUser(nextUser);
    setConsent(nextConsent);
    setError(null);
    if (window.location.pathname === '/signin' || window.location.pathname === '/signup') {
      window.history.replaceState(null, '', '/');
    }
    if (nextUser.role === 'student') {
      setActiveTab('tutor');
      await loadSession('auto');
    } else {
      setActiveTab('teacher');
      await loadTeacher();
    }
  }

  async function handleLogout() {
    await api.logout();
    setUser(null);
    setSession(null);
    setTeacherData(null);
    setMemoryData(null);
    navigatePublic('intro');
  }

  useEffect(() => {
    if (!user) return;
    if (user.role === 'student' && activeTab === 'memory') loadMemory().catch(() => {});
    if (user.role !== 'student' && activeTab === 'teacher') loadTeacher().catch(() => {});
  }, [activeTab, user, loadMemory, loadTeacher]);

  if (!authChecked) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-[#64748b] dark:text-slate-400">
        Checking session…
      </div>
    );
  }

  if (!user) {
    return (
      <Suspense fallback={<ViewFallback />}>
        {publicView === 'intro' ? (
          <IntroLandingPage
            theme={theme}
            onToggleTheme={toggleTheme}
            onSignIn={() => navigatePublic('signin')}
            onSignUp={() => navigatePublic('signup')}
          />
        ) : (
          <SignInView
            theme={theme}
            onToggleTheme={toggleTheme}
            initialMode={publicView}
            onSignedIn={handleSignedIn}
            onBack={() => navigatePublic('intro')}
            onModeChange={(nextMode) => navigatePublic(nextMode)}
          />
        )}
      </Suspense>
    );
  }

  async function handleChangeTopic(topic: string) {
    setTopicFilter(topic);
    await loadSession(topic);
  }

  async function handleSimulateReturn() {
    const updated = await api.simulateReturn(topicFilter, 3);
    setSession(updated);
    setActiveTab('tutor');
  }

  async function handleSubmitAttempt(
    selectedAnswer: string,
    reasoning: string
  ): Promise<AttemptResult> {
    if (!session) throw new Error('No active session');
    const res = await api.submitAttempt({
      problemId: session.currentProblem.id,
      selectedAnswer,
      reasoning,
      language,
    });
    return res;
  }

  async function handleContinueNext() {
    await loadSession('auto');
    setTopicFilter('auto');
  }

  async function handleResetDemo() {
    const fresh = await api.resetDemo();
    setSession(fresh);
    setTopicFilter('auto');
    if (activeTab === 'memory') await loadMemory();
  }

  async function handleForgetStudent() {
    const res = await api.forgetSelf();
    setSession(res.state);
    await loadMemory();
  }

  return (
    <div className="min-h-screen">
      <TopBar
        theme={theme}
        onToggleTheme={toggleTheme}
        language={language}
        onToggleLanguage={setLanguage}
        activeTab={activeTab}
        onChangeTab={setActiveTab}
        user={user}
        memoryMode={session?.memoryMode || teacherData?.memoryMode || 'preview'}
        sessionDay={session?.student.sessionDay || user.sessionDay}
        onOpenImpact={() => setImpactOpen(true)}
        onLogout={handleLogout}
      />

      <main className="mx-auto max-w-7xl space-y-4 px-3 py-4 sm:space-y-5 sm:px-6 sm:py-6">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        {user.role === 'student' && (
          <ConsentPanel
            user={user}
            consent={consent}
            onConsentChange={(next) => {
              setConsent(next);
              loadSession(topicFilter).catch(() => {});
            }}
          />
        )}

        {user.role === 'student' && session && (
          <FourStepBanner
            language={language}
            steps={session.demoSteps}
            canSimulateReturn={session.demoSteps.saved && !session.demoSteps.continued}
            onSimulateReturn={handleSimulateReturn}
          />
        )}

        <Suspense fallback={<ViewFallback />}>
          {user.role === 'student' && activeTab === 'tutor' && session && (
            <StudentTutorView
              language={language}
              session={session}
              topicFilter={topicFilter}
              onChangeTopic={handleChangeTopic}
              onSubmitAttempt={handleSubmitAttempt}
              onResetDemo={handleResetDemo}
              onInspectMemory={() => setActiveTab('memory')}
              onLoadSyllabus={async () => {}}
              onContinueNext={handleContinueNext}
            />
          )}

          {user.role === 'student' && activeTab === 'memory' && memoryData && (
            <MemoryInspector
              language={language}
              data={memoryData}
              onRefresh={loadMemory}
              onForget={handleForgetStudent}
            />
          )}

          {user.role === 'teacher' && teacherData && (
            <TeacherBatchView
              language={language}
              data={teacherData}
              reviewQueue={reviewQueue}
              taxonomy={taxonomy}
              onLoadDefaultSyllabus={async () => {
                await api.loadDefaultSyllabus();
                await loadTeacher();
              }}
              onUploadSyllabusFile={async (file) => {
                await api.uploadSyllabusFile(file);
                await loadTeacher();
              }}
              onRefreshAggregates={async () => {
                await api.refreshAggregates();
                await loadTeacher();
              }}
              onReviewAttempt={async (attemptId, action, overrideId) => {
                await api.submitReview(attemptId, {
                  action,
                  overrideMisconceptionId: overrideId,
                });
                await loadTeacher();
              }}
              onReloadAll={loadTeacher}
            />
          )}
        </Suspense>
      </main>

      <footer className="mx-auto max-w-7xl px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-2 text-center text-[11px] text-[#94a3b8] sm:px-6">
        Smriti স্মৃতি · Adaptive Mathematics Tutoring for Students &amp; Teachers
      </footer>

      {impactOpen && (
        <Suspense fallback={null}>
          <BeforeAfterModal open={impactOpen} onClose={() => setImpactOpen(false)} language={language} />
        </Suspense>
      )}
    </div>
  );
}
