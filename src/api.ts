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

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include', // Always send HttpOnly session cookie
    ...init,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    const err = new Error(body.error || `HTTP ${res.status}`) as Error & {
      status?: number;
      code?: string;
    };
    err.status = res.status;
    err.code = body.code;
    throw err;
  }
  return res.json() as Promise<T>;
}

/**
 * All student-scoped endpoints derive identity strictly from the HttpOnly
 * session cookie on the server. studentId is NEVER sent in URLs or bodies.
 */
export const api = {
  // Auth
  getBatches: () =>
    request<{ batches: Array<{ id: string; name: string; board: string }> }>('/api/batches'),

  signup: (payload: {
    name: string;
    nameBn?: string;
    phone: string;
    role: 'student' | 'teacher';
    grade?: string;
    batchId?: string;
    newBatchName?: string;
    isMinor?: boolean;
  }) =>
    request<{ sent: boolean; expiresInSeconds: number; phone: string; batchId: string; devOtp?: string }>(
      '/api/auth/signup',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    ),

  requestOtp: (phone: string) =>
    request<{ sent: boolean; expiresInSeconds: number; devOtp?: string }>('/api/auth/request-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone }),
    }),

  verifyOtp: (phone: string, code: string) =>
    request<{ user: AuthUser; consent: ConsentRecord | null }>('/api/auth/verify-otp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, code }),
    }),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  me: () => request<{ user: AuthUser; consent: ConsentRecord | null }>('/api/auth/me'),

  // Consent
  grantConsent: (payload: {
    guardianName?: string;
    guardianPhone?: string;
    guardianRelation?: string;
    purpose?: string;
  }) =>
    request<{ consent: ConsentRecord }>('/api/consent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  withdrawConsent: () =>
    request<{ ok: boolean; status: string; forgetRequestId: string }>('/api/consent', {
      method: 'DELETE',
    }),

  // Student session (server resolves identity from session cookie)
  getSession: (topic = 'auto') =>
    request<SessionState>(`/api/session?topic=${encodeURIComponent(topic)}`),

  simulateReturn: (topic = 'auto', days = 3) =>
    request<SessionState>('/api/session/return', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic, days }),
    }),

  submitAttempt: (payload: {
    problemId: string;
    selectedAnswer: string;
    reasoning: string;
    language: Language;
  }) =>
    request<AttemptResult>('/api/attempt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  getMemory: (cue = 'math misconceptions') =>
    request<MemoryInspectData>(`/api/memory?cue=${encodeURIComponent(cue)}`),

  forgetSelf: () =>
    request<{ ok: boolean; state: SessionState }>('/api/memory', {
      method: 'DELETE',
    }),

  resetDemo: () =>
    request<SessionState>('/api/session/reset', {
      method: 'POST',
    }),

  // Teacher
  getTeacherBatch: () => request<TeacherBatchData>('/api/teacher/batch'),

  getStudentProfile: (studentId: string) =>
    request<import('./types').StudentProfileData>(
      `/api/teacher/students/${encodeURIComponent(studentId)}/profile`
    ),

  getReviewQueue: () => request<{ items: ReviewQueueItem[] }>('/api/teacher/review-queue'),

  submitReview: (
    attemptId: string,
    payload: { action: 'confirm' | 'override'; overrideMisconceptionId?: string | null }
  ) =>
    request<{ ok: boolean; action: string }>(
      `/api/teacher/review/${encodeURIComponent(attemptId)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    ),

  getTaxonomy: () => request<{ taxonomy: Misconception[] }>('/api/teacher/taxonomy'),

  createTaxonomy: (payload: {
    topic: string;
    topicLabelEn?: string;
    topicLabelBn?: string;
    titleEn: string;
    titleBn?: string;
    shortTagEn: string;
    shortTagBn?: string;
    exampleWrong: string;
    exampleRight: string;
    remediationTipEn?: string;
    remediationTipBn?: string;
  }) =>
    request<{ misconception: Misconception }>('/api/teacher/taxonomy', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  setTaxonomyApproval: (id: string, approved: boolean) =>
    request<{ misconception: Misconception }>(`/api/teacher/taxonomy/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approved }),
    }),

  deleteTaxonomy: (id: string) =>
    request<{ ok: boolean }>(`/api/teacher/taxonomy/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  getQuestions: (params?: { topic?: string; search?: string; limit?: number; offset?: number }) => {
    const qs = new URLSearchParams();
    if (params?.topic) qs.set('topic', params.topic);
    if (params?.search) qs.set('search', params.search);
    if (params?.limit) qs.set('limit', String(params.limit));
    if (params?.offset) qs.set('offset', String(params.offset));
    return request<{ items: import('./types').Problem[]; total: number; counts: Record<string, number> }>(
      `/api/teacher/questions?${qs.toString()}`
    );
  },

  createQuestion: (payload: {
    topic: string;
    misconceptionId: string;
    difficulty: 'foundation' | 'target' | 'mastery-check';
    promptEn: string;
    promptBn?: string;
    expression: string;
    options: Array<{ value: string; triggersMisconception?: string }>;
    correctAnswer: string;
    workedSolutionEn?: string;
    workedSolutionBn?: string;
    wrongHintEn?: string;
    wrongHintBn?: string;
    reasoningHintEn?: string;
    reasoningHintBn?: string;
  }) =>
    request<{ question: import('./types').Problem }>('/api/teacher/questions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  uploadQuestionsFile: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ ok: boolean; imported: number; skipped: number; errors: string[] }>(
      '/api/teacher/questions/upload',
      { method: 'POST', body: fd }
    );
  },

  deleteQuestion: (id: string) =>
    request<{ ok: boolean }>(`/api/teacher/questions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  addStudent: (payload: {
    name: string;
    nameBn?: string;
    phone: string;
    grade?: string;
    targetExam?: string;
    isMinor: boolean;
  }) =>
    request<{ student: { id: string; name: string; phone: string } }>('/api/teacher/students', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  removeStudent: (studentId: string) =>
    request<{ ok: boolean }>(`/api/teacher/students/${encodeURIComponent(studentId)}`, {
      method: 'DELETE',
    }),

  refreshAggregates: () =>
    request<{ ok: boolean; view: TeacherBatchData }>('/api/teacher/aggregate', {
      method: 'POST',
    }),

  loadDefaultSyllabus: () =>
    request<{ ok: boolean; filename: string; summary: string }>(
      '/api/syllabus/default',
      { method: 'POST' }
    ),

  uploadSyllabusFile: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ ok: boolean; filename: string; summary: string }>(
      '/api/syllabus/upload',
      { method: 'POST', body: fd }
    );
  },
};
