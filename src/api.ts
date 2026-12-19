import {
  AttemptResult,
  Language,
  MemoryInspectData,
  SessionState,
  StudentSummary,
  TeacherBatchData,
} from './types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(body.error || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getStudents: () => request<{ students: StudentSummary[]; memoryMode: 'live' | 'preview'; llmMode: string }>('/api/students'),

  getSession: (studentId: string, topic = 'auto') =>
    request<SessionState>(`/api/session/${encodeURIComponent(studentId)}?topic=${encodeURIComponent(topic)}`),

  simulateReturn: (studentId: string, topic = 'auto') =>
    request<SessionState>(`/api/session/${encodeURIComponent(studentId)}/return`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic }),
    }),

  submitAttempt: (payload: {
    studentId: string;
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

  getMemory: (studentId: string, cue = 'math misconceptions') =>
    request<MemoryInspectData>(`/api/memory/${encodeURIComponent(studentId)}?cue=${encodeURIComponent(cue)}`),

  forgetStudent: (studentId: string) =>
    request<{ ok: boolean; state: SessionState }>(`/api/memory/${encodeURIComponent(studentId)}`, {
      method: 'DELETE',
    }),

  resetDemo: (studentId: string) =>
    request<SessionState>(`/api/session/${encodeURIComponent(studentId)}/reset`, {
      method: 'POST',
    }),

  getTeacherBatch: () => request<TeacherBatchData>('/api/teacher/batch'),

  loadDefaultSyllabus: () =>
    request<{ ok: boolean; filename: string; requestId: string; sourceId: string; summary: string }>(
      '/api/syllabus/default',
      { method: 'POST' }
    ),

  uploadSyllabusFile: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<{ ok: boolean; filename: string; requestId: string; sourceId: string; summary: string }>(
      '/api/syllabus/upload',
      { method: 'POST', body: fd }
    );
  },
};
