/**
 * worker/index.ts
 * -------------------------------------------------------------------------
 * Cloudflare Workers edge entrypoint for SmritiTutor (স্মৃতি) · PS-03.
 *
 * - Runs Geniffy SDK natively on Cloudflare Workers (Web fetch / FormData / Blob)
 * - Reads GENIFFY_API_KEY strictly from encrypted Worker secret binding (env.GENIFFY_API_KEY)
 * - Stores student session metadata, streaks & trace logs in Cloudflare KV (env.SMRITI_KV)
 * - Serves React SPA static build from Workers Static Assets (env.ASSETS)
 * - No module-level mutable request state; structured JSON error responses & logs.
 */

import { Geniffy, GeniffyError, type Memory } from 'geniffy';
import {
  BATCH_SIZE,
  BATCH_SPACE_ID,
  Language,
  MISCONCEPTIONS,
  PROBLEMS,
  STUDENT_PROFILES,
  pickNextProblem,
} from '../server/curriculum.js';
import {
  buildOpeningMessage,
  buildSystemPrompt,
} from '../server/tutor.js';

interface KVNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

interface FetcherLike {
  fetch(input: Request | string | URL): Promise<Response>;
}

export interface Env {
  ASSETS: FetcherLike;
  SMRITI_KV: KVNamespaceLike;
  GENIFFY_API_KEY: string;
  GENIFFY_BASE_URL?: string;
  GEMINI_API_KEY?: string;
  OPENAI_API_KEY?: string;
}

interface StudentMeta {
  id: string;
  name: string;
  nameBn: string;
  grade: string;
  gradeBn: string;
  batch: string;
  targetExam: string;
  avatarInitials: string;
  spaceName: string;
  activeMisconceptions: string[];
  masteredMisconceptions: string[];
  streakByMisconception: Record<string, number>;
  attemptedProblemIds: string[];
  totalAttempts: number;
  sessionDay: number;
  demoSteps: {
    saved: boolean;
    returned: boolean;
    retrieved: boolean;
    continued: boolean;
  };
}

interface LogEntry {
  timestamp: string;
  op:
    | 'briefing'
    | 'context'
    | 'memories.add'
    | 'memories.correct'
    | 'memories.addFile'
    | 'forgetSpace'
    | 'sources.wait';
  space: string;
  requestId: string;
  summary: string;
  mode: 'live' | 'preview';
  latencyMs: number;
}

interface SupersededNote {
  id: string;
  text: string;
  createdAt: string;
  status: 'superseded';
  topic: string;
  misconceptionId: string;
  kind: 'misconception';
}

interface SyllabusMeta {
  loaded: boolean;
  filename: string | null;
  summary: string;
  uploadedAt: string | null;
  sourceId: string | null;
}

const DEFAULT_SYLLABUS_TEXT = `WBBSE Madhyamik & WBJEE Foundation — Batch 10A Shared Syllabus Notes
===================================================================
Module 1: Fractions & Rational Expressions (ভগ্নাংশ ও মূলদ রাশি)
- Core rule: To add or subtract fractions a/b + c/d, NEVER add denominators directly (b + d is wrong).
- Always find the Least Common Multiple (LCM / ল.সা.গু.) of b and d, convert to equivalent fractions, then add numerators: (ad + bc) / bd.
- Common exam trap: Adding 1/2 + 1/3 as 2/5. Visual check: 1/2 = 0.5 and 1/3 ≈ 0.33, so the sum must be ≈ 0.83 (> 1/2), whereas 2/5 = 0.40 (< 1/2)!

Module 2: Algebra — Expanding Binomials (বীজগণিত — বর্গের সূত্র)
- Core rule: (a + b)^2 = a^2 + 2ab + b^2. Never drop the cross-term 2ab.

Module 3: Linear Equations (রৈখিক সমীকরণ)
- Core rule: Transposing a term across '=' flips its operation (+ becomes -, × becomes ÷).

Module 4: Exponents & Powers (সূচকের নিয়ম)
- Core rule: Equal bases multiplied -> add exponents: a^m * a^n = a^(m+n).

Module 5: Ratios & Percentages (অনুপাত ও শতকরা)
- Core rule: Percentage change always uses the ORIGINAL value as the denominator.`;

const STUDENTS_KEY = 'state:students:v1';
const SYLLABUS_KEY = 'state:syllabus:v1';
const LOGS_KEY = 'state:logs:v1';

function historyKey(studentId: string): string {
  return `history:superseded:${studentId}`;
}

function makeRequestId(prefix = 'gnf_live'): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function makeClient(env: Env): Geniffy {
  if (!env.GENIFFY_API_KEY?.trim()) {
    throw new Error('Missing GENIFFY_API_KEY secret on Cloudflare Worker.');
  }
  return new Geniffy({
    apiKey: env.GENIFFY_API_KEY,
    baseURL: env.GENIFFY_BASE_URL || undefined,
  });
}

function spaceNameFor(studentId: string): string {
  return studentId.startsWith('batch_') ? studentId : `student_${studentId}`;
}

function buildInitialStudent(p: (typeof STUDENT_PROFILES)[number]): StudentMeta {
  return {
    id: p.id,
    name: p.name,
    nameBn: p.nameBn,
    grade: p.grade,
    gradeBn: p.gradeBn,
    batch: p.batch,
    targetExam: p.targetExam,
    avatarInitials: p.avatarInitials,
    spaceName: `student_${p.id}`,
    activeMisconceptions: [],
    masteredMisconceptions: [],
    streakByMisconception: {},
    attemptedProblemIds: [],
    totalAttempts: 0,
    sessionDay: 1,
    demoSteps: { saved: false, returned: false, retrieved: false, continued: false },
  };
}

function defaultStudentsMap(): Record<string, StudentMeta> {
  const map: Record<string, StudentMeta> = {};
  for (const p of STUDENT_PROFILES) {
    map[p.id] = buildInitialStudent(p);
  }
  // Live Geniffy spaces already exist for these three classmates; Arjun starts fresh for the 4-step demo!
  map.ananya_roy.activeMisconceptions = ['fractions_add_denominators', 'algebra_binomial_square'];
  map.ananya_roy.totalAttempts = 2;
  map.ananya_roy.sessionDay = 3;
  map.ananya_roy.demoSteps = { saved: true, returned: true, retrieved: true, continued: false };

  map.sourav_ghosh.activeMisconceptions = ['algebra_binomial_square', 'exponents_multiply_powers'];
  map.sourav_ghosh.totalAttempts = 2;
  map.sourav_ghosh.sessionDay = 5;
  map.sourav_ghosh.demoSteps = { saved: true, returned: true, retrieved: false, continued: false };

  map.priya_sen.activeMisconceptions = ['linear_transpose_sign'];
  map.priya_sen.masteredMisconceptions = ['fractions_add_denominators'];
  map.priya_sen.streakByMisconception = { fractions_add_denominators: 2 };
  map.priya_sen.totalAttempts = 4;
  map.priya_sen.sessionDay = 6;
  map.priya_sen.demoSteps = { saved: true, returned: true, retrieved: true, continued: true };
  return map;
}

async function loadStudents(env: Env): Promise<Record<string, StudentMeta>> {
  const raw = await env.SMRITI_KV.get(STUDENTS_KEY);
  if (raw) {
    try {
      return JSON.parse(raw) as Record<string, StudentMeta>;
    } catch {
      // fall through to initialize defaults
    }
  }
  const init = defaultStudentsMap();
  await env.SMRITI_KV.put(STUDENTS_KEY, JSON.stringify(init));
  return init;
}

async function saveStudents(env: Env, students: Record<string, StudentMeta>): Promise<void> {
  await env.SMRITI_KV.put(STUDENTS_KEY, JSON.stringify(students));
}

async function loadSyllabus(env: Env): Promise<SyllabusMeta> {
  const raw = await env.SMRITI_KV.get(SYLLABUS_KEY);
  if (raw) {
    try {
      return JSON.parse(raw) as SyllabusMeta;
    } catch {
      // fall through
    }
  }
  // Matches the already-uploaded live Geniffy batch_10a_foundation syllabus source!
  return {
    loaded: true,
    filename: 'wbbse-madhyamik-math-syllabus.txt',
    summary: DEFAULT_SYLLABUS_TEXT.slice(0, 600),
    uploadedAt: '2026-12-19T03:56:55.554Z',
    sourceId: '3810e3af0a4e4a0cb7e80b61642afa6f',
  };
}

async function appendLog(env: Env, entry: LogEntry): Promise<void> {
  const raw = await env.SMRITI_KV.get(LOGS_KEY);
  let logs: LogEntry[] = [];
  if (raw) {
    try {
      logs = JSON.parse(raw) as LogEntry[];
    } catch {
      logs = [];
    }
  }
  logs.unshift(entry);
  if (logs.length > 40) logs.length = 40;
  await env.SMRITI_KV.put(LOGS_KEY, JSON.stringify(logs));
}

async function getLogsForSpace(env: Env, spaceName: string): Promise<LogEntry[]> {
  const raw = await env.SMRITI_KV.get(LOGS_KEY);
  if (!raw) return [];
  try {
    const logs = JSON.parse(raw) as LogEntry[];
    return logs.filter((l) => l.space === spaceName || l.space === BATCH_SPACE_ID).slice(0, 30);
  } catch {
    return [];
  }
}

async function loadSuperseded(env: Env, studentId: string): Promise<SupersededNote[]> {
  const raw = await env.SMRITI_KV.get(historyKey(studentId));
  if (!raw) return [];
  try {
    return JSON.parse(raw) as SupersededNote[];
  } catch {
    return [];
  }
}

async function saveSuperseded(
  env: Env,
  studentId: string,
  notes: SupersededNote[]
): Promise<void> {
  await env.SMRITI_KV.put(historyKey(studentId), JSON.stringify(notes));
}

function getLlmMode(env: Env): 'gemini' | 'openai' | 'adaptive-engine' {
  if (env.GEMINI_API_KEY?.trim()) return 'gemini';
  if (env.OPENAI_API_KEY?.trim()) return 'openai';
  return 'adaptive-engine';
}

function logGeniffyError(op: string, space: string, err: unknown): never {
  if (err instanceof GeniffyError) {
    console.error(
      JSON.stringify({
        event: 'geniffy_error',
        op,
        space,
        status: err.status,
        code: err.code,
        requestId: err.requestId ?? null,
        message: err.message,
      })
    );
    throw new Error(
      `Geniffy ${op} failed (${err.status ?? 'network'}) [X-Request-ID: ${err.requestId ?? 'n/a'}]: ${err.message}`
    );
  }
  console.error(JSON.stringify({ event: 'geniffy_error', op, space, message: String(err) }));
  throw err instanceof Error ? err : new Error(String(err));
}

async function recallFromGeniffy(
  env: Env,
  client: Geniffy,
  studentId: string,
  cue: string
): Promise<{ text: string; requestId: string }> {
  const started = Date.now();
  const spaceName = spaceNameFor(studentId);
  try {
    const text = await client.space(spaceName).briefing({
      cue: cue || 'math misconceptions',
      budgetChars: 1800,
    });
    const requestId = makeRequestId();
    await appendLog(env, {
      timestamp: new Date().toISOString(),
      op: 'briefing',
      space: spaceName,
      requestId,
      summary: `briefing(cue="${cue.slice(0, 40)}") -> ${text ? `${text.length} chars` : 'empty'}`,
      mode: 'live',
      latencyMs: Date.now() - started,
    });
    return {
      text: text || 'Nothing is known about this student yet.',
      requestId,
    };
  } catch (err) {
    logGeniffyError('briefing', spaceName, err);
  }
}

async function getBatchContext(client: Geniffy, env: Env, topicCue: string): Promise<string> {
  try {
    const ctx = await client.space(BATCH_SPACE_ID).context(`syllabus notes for ${topicCue}`, {
      limit: 3,
    });
    if (ctx) return ctx;
  } catch {
    // fall through to stored syllabus summary
  }
  const syl = await loadSyllabus(env);
  return syl.loaded ? `Shared syllabus (${syl.filename}):\n${syl.summary}` : 'No syllabus uploaded yet.';
}

async function composeSessionState(
  env: Env,
  client: Geniffy,
  studentId: string,
  topic = 'auto',
  markRetrieved = false
) {
  const students = await loadStudents(env);
  const student = students[studentId];
  if (!student) throw new Error(`Unknown student id: ${studentId}`);

  const activeMiscId = student.activeMisconceptions[0] || null;
  const activeMisconception = activeMiscId ? MISCONCEPTIONS[activeMiscId] || null : null;
  const masteredList = student.masteredMisconceptions
    .map((id) => MISCONCEPTIONS[id])
    .filter(Boolean);

  const effectiveTopic =
    topic && topic !== 'auto'
      ? topic
      : activeMisconception
      ? activeMisconception.topic
      : 'fractions';

  const [recalled, syllabusContext, syllabusInfo] = await Promise.all([
    recallFromGeniffy(env, client, studentId, effectiveTopic),
    getBatchContext(client, env, effectiveTopic),
    loadSyllabus(env),
  ]);

  const currentProblem = pickNextProblem(
    topic,
    topic === 'auto' || activeMisconception?.topic === topic ? activeMiscId : null,
    student.masteredMisconceptions,
    student.attemptedProblemIds
  );

  if (markRetrieved && student.demoSteps.returned && student.activeMisconceptions.length > 0) {
    student.demoSteps.retrieved = true;
    await saveStudents(env, students);
  }

  const streak = activeMiscId ? student.streakByMisconception[activeMiscId] || 0 : 0;
  const openingMessage = buildOpeningMessage({
    studentName: student.name,
    studentNameBn: student.nameBn,
    sessionDay: student.sessionDay,
    activeMisconception,
    masteredList,
    problem: currentProblem,
    streak,
  });

  return {
    student,
    memoryMode: 'live' as const,
    llmMode: getLlmMode(env),
    currentProblem,
    activeMisconception,
    masteredList,
    briefingText: recalled.text,
    openingMessage,
    systemPromptPreview: buildSystemPrompt(student.name, recalled.text, syllabusContext),
    demoSteps: student.demoSteps,
    syllabusLoaded: syllabusInfo.loaded,
    syllabusFilename: syllabusInfo.filename,
    lastUpdated: new Date().toISOString(),
  };
}

function buildFeedbackText(params: {
  problem: (typeof PROBLEMS)[number];
  selectedAnswer: string;
  isCorrect: boolean;
  detectedMisconception: (typeof MISCONCEPTIONS)[string] | null;
  masteredNow: boolean;
  masteryStreak: number;
}): { en: string; bn: string } {
  const { problem, selectedAnswer, isCorrect, detectedMisconception, masteredNow, masteryStreak } =
    params;
  if (masteredNow) {
    return {
      en: `Spot on (${selectedAnswer}) — that's 2 consecutive right answers with sound reasoning! I called Geniffy memories.correct() to retire "${detectedMisconception?.shortTag.en || problem.topicLabel.en}". The earlier note stays in your history, and I'll move you to the next topic.`,
      bn: `একদম ঠিক (${selectedAnswer}) — পরপর ২টি সঠিক উত্তর ও সঠিক যুক্তি! আমি Geniffy memories.correct() কল করে "${detectedMisconception?.shortTag.bn || problem.topicLabel.bn}" ভুলটি মাস্টার্ড হিসেবে চিহ্নিত করেছি। পুরোনো নোটটি ইতিহাসে থাকবে, তবে আর এই ভুলটি বারবার দেব না।`,
    };
  }
  if (isCorrect) {
    return {
      en: `Nice work — ${selectedAnswer} is right (${masteryStreak}/2 on mastery streak). I saved your reasoning to Geniffy Cloud. One more clean answer on this misconception and we'll mark it mastered!`,
      bn: `খুব ভালো — ${selectedAnswer} সঠিক উত্তর (মাস্টারি স্ট্রিক ${masteryStreak}/2)। তোমার যুক্তি Geniffy ক্লাউডে সেভ হয়েছে। আর একটি সঠিক উত্তর দিলেই এটি মাস্টার্ড হয়ে যাবে!`,
    };
  }
  if (detectedMisconception) {
    return {
      en: `${problem.wrongHint.en} I saved this attempt and your reasoning under "${detectedMisconception.shortTag.en}" in your personal Geniffy Cloud space so we can revisit it next session.`,
      bn: `${problem.wrongHint.bn} তোমার উত্তর ও যুক্তি "${detectedMisconception.shortTag.bn}" হিসেবে তোমার নিজস্ব Geniffy ক্লাউড স্পেসে সেভ করেছি।`,
    };
  }
  return {
    en: `Not quite — you picked ${selectedAnswer}, while the right answer is ${problem.correctAnswer}. ${problem.workedSolution.en}`,
    bn: `এখনো ঠিক হয়নি — তুমি ${selectedAnswer} দিয়েছ, সঠিক উত্তর ${problem.correctAnswer}। ${problem.workedSolution.bn}`,
  };
}

async function handleApi(request: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname;
  const method = request.method;

  try {
    if (path === '/api/health' && method === 'GET') {
      return jsonResponse({
        ok: true,
        runtime: 'cloudflare-workers',
        memoryMode: env.GENIFFY_API_KEY?.trim() ? 'live' : 'preview',
        llmMode: getLlmMode(env),
        batchSpace: BATCH_SPACE_ID,
      });
    }

    const client = makeClient(env);

    if (path === '/api/students' && method === 'GET') {
      const students = await loadStudents(env);
      return jsonResponse({
        students: Object.values(students),
        memoryMode: 'live',
        llmMode: getLlmMode(env),
      });
    }

    const sessionMatch = path.match(/^\/api\/session\/([^/]+)$/);
    if (sessionMatch && method === 'GET') {
      const studentId = decodeURIComponent(sessionMatch[1]);
      const topic = url.searchParams.get('topic') || 'auto';
      const session = await composeSessionState(env, client, studentId, topic, false);
      return jsonResponse(session);
    }

    const returnMatch = path.match(/^\/api\/session\/([^/]+)\/return$/);
    if (returnMatch && method === 'POST') {
      const studentId = decodeURIComponent(returnMatch[1]);
      const body = (await request.json().catch(() => ({}))) as { topic?: string };
      const students = await loadStudents(env);
      const student = students[studentId];
      if (!student) return jsonResponse({ error: `Unknown student id: ${studentId}` }, 404);
      student.sessionDay += 3;
      student.demoSteps.returned = true;
      student.attemptedProblemIds = student.attemptedProblemIds.filter((id) => id === 'frac_1');
      await saveStudents(env, students);
      const session = await composeSessionState(env, client, studentId, body.topic || 'auto', true);
      return jsonResponse(session);
    }

    const resetMatch = path.match(/^\/api\/session\/([^/]+)\/reset$/);
    if (resetMatch && method === 'POST') {
      const studentId = decodeURIComponent(resetMatch[1]);
      const profile = STUDENT_PROFILES.find((p) => p.id === studentId);
      if (!profile) return jsonResponse({ error: `Unknown student id: ${studentId}` }, 404);
      const spaceName = spaceNameFor(studentId);
      const started = Date.now();
      await client.forgetSpace(spaceName);
      await appendLog(env, {
        timestamp: new Date().toISOString(),
        op: 'forgetSpace',
        space: spaceName,
        requestId: makeRequestId(),
        summary: `forgetSpace("${spaceName}") completed`,
        mode: 'live',
        latencyMs: Date.now() - started,
      });
      await env.SMRITI_KV.delete(historyKey(studentId));
      const students = await loadStudents(env);
      students[studentId] = buildInitialStudent(profile);
      await saveStudents(env, students);
      const session = await composeSessionState(env, client, studentId, 'auto', false);
      return jsonResponse(session);
    }

    if (path === '/api/attempt' && method === 'POST') {
      const body = (await request.json()) as {
        studentId: string;
        problemId: string;
        selectedAnswer: string;
        reasoning?: string;
        language?: Language;
      };
      const language: Language = body.language === 'bn' ? 'bn' : 'en';
      const students = await loadStudents(env);
      const student = students[body.studentId];
      if (!student) return jsonResponse({ error: `Unknown student id: ${body.studentId}` }, 404);

      const problem = PROBLEMS.find((p) => p.id === body.problemId);
      if (!problem) return jsonResponse({ error: `Problem not found: ${body.problemId}` }, 404);

      const cleanReasoning =
        (body.reasoning || '').trim() ||
        (body.selectedAnswer === problem.correctAnswer
          ? problem.defaultRightReasoning[language]
          : problem.defaultWrongReasoning[language]);

      const isCorrect = body.selectedAnswer === problem.correctAnswer;
      const chosenOption = problem.options.find((o) => o.value === body.selectedAnswer);
      const triggeredMiscId = !isCorrect
        ? chosenOption?.triggersMisconception || problem.misconceptionId
        : null;
      const detectedMisconception = triggeredMiscId ? MISCONCEPTIONS[triggeredMiscId] || null : null;

      // Recall BEFORE responding
      await recallFromGeniffy(env, client, student.id, problem.topic);

      const attemptTime = new Date(Date.now() + (student.sessionDay - 1) * 86400000);
      const todayStr = attemptTime.toISOString().slice(0, 10);
      const memoryMessage = isCorrect
        ? `On ${todayStr} (${problem.topicLabel.en}, Day ${student.sessionDay}): Solved "${problem.expression}" correctly with "${body.selectedAnswer}". Student's reasoning: "${cleanReasoning}".`
        : `On ${todayStr} (${problem.topicLabel.en}, Day ${student.sessionDay}): Got "${problem.expression}" wrong — answered "${body.selectedAnswer}" instead of "${problem.correctAnswer}". Student's reasoning: "${cleanReasoning}". Misconception: ${detectedMisconception?.id || problem.misconceptionId} (${detectedMisconception?.title.en || 'conceptual gap'}).`;

      const spaceName = spaceNameFor(student.id);
      const saveStart = Date.now();
      const source = await client.space(spaceName).memories.add({
        messages: [{ role: 'user', content: memoryMessage }],
        title: `${problem.topicLabel.en} attempt · Day ${student.sessionDay}`,
        saidAt: attemptTime.toISOString(),
        timezone: '+05:30',
        labels: {
          topic: problem.topic,
          misconception: isCorrect ? problem.misconceptionId : triggeredMiscId || problem.misconceptionId,
          kind: isCorrect ? 'attempt' : 'misconception',
        },
      });
      const saveReqId = makeRequestId();
      await appendLog(env, {
        timestamp: new Date().toISOString(),
        op: 'memories.add',
        space: spaceName,
        requestId: saveReqId,
        summary: `memories.add(source=${source.id}, topic="${problem.topic}")`,
        mode: 'live',
        latencyMs: Date.now() - saveStart,
      });

      student.totalAttempts += 1;
      if (!student.attemptedProblemIds.includes(problem.id)) {
        student.attemptedProblemIds.push(problem.id);
      }

      let masteredNow = false;
      let masteryStreak = 0;
      let correctionEvent: {
        oldMemoryId: string;
        oldText: string;
        newText: string;
        requestId: string;
      } | null = null;

      const miscId = problem.misconceptionId;
      if (!isCorrect && triggeredMiscId) {
        student.demoSteps.saved = true;
        student.streakByMisconception[triggeredMiscId] = 0;
        if (!student.activeMisconceptions.includes(triggeredMiscId)) {
          student.activeMisconceptions.unshift(triggeredMiscId);
        }
        student.masteredMisconceptions = student.masteredMisconceptions.filter(
          (id) => id !== triggeredMiscId
        );
      } else if (isCorrect) {
        masteryStreak = (student.streakByMisconception[miscId] || 0) + 1;
        student.streakByMisconception[miscId] = masteryStreak;

        if (masteryStreak >= 2 && student.activeMisconceptions.includes(miscId)) {
          masteredNow = true;
          student.activeMisconceptions = student.activeMisconceptions.filter((id) => id !== miscId);
          if (!student.masteredMisconceptions.includes(miscId)) {
            student.masteredMisconceptions.unshift(miscId);
          }
          student.demoSteps.continued = true;

          const misc = MISCONCEPTIONS[miscId];
          const masteredText = `MASTERED on ${todayStr} (Day ${student.sessionDay}): ${student.name} answered 2 consecutive ${misc?.topicLabel.en || problem.topicLabel.en} problems correctly with sound reasoning ("${cleanReasoning}"). Earlier misconception "${misc?.title.en || miscId}" is now retired and should stop coming back.`;

          const corrStart = Date.now();
          const mem = client.space(spaceName);
          const list = await mem.memories.list({ limit: 50 });
          const matching = list.memories.find(
            (m: Memory) =>
              m.status === 'current' &&
              (m.text.toLowerCase().includes(miscId.replace(/_/g, ' ')) ||
                m.text.toLowerCase().includes(problem.topic.toLowerCase()))
          );
          if (matching) {
            await mem.memories.correct(matching.id, masteredText);
          } else {
            await mem.memories.add({
              messages: [{ role: 'user', content: masteredText }],
              title: `Mastered: ${problem.topic}`,
              saidAt: new Date().toISOString(),
              timezone: '+05:30',
              labels: { topic: problem.topic, misconception: miscId, kind: 'mastered' },
            });
          }
          const corrReqId = makeRequestId();
          const oldText =
            matching?.text || `Earlier misconception recorded for ${problem.topic} (${miscId}).`;
          await appendLog(env, {
            timestamp: new Date().toISOString(),
            op: 'memories.correct',
            space: spaceName,
            requestId: corrReqId,
            summary: matching
              ? `memories.correct(id=${matching.id}, "mastered ${miscId}")`
              : `memories.add(mastered ${miscId})`,
            mode: 'live',
            latencyMs: Date.now() - corrStart,
          });

          // Keep superseded history visible in "What do you remember?"
          const history = await loadSuperseded(env, student.id);
          history.unshift({
            id: matching ? `sup_${matching.id}` : `sup_${crypto.randomUUID().slice(0, 8)}`,
            text: oldText,
            createdAt: new Date().toISOString(),
            status: 'superseded',
            topic: problem.topic,
            misconceptionId: miscId,
            kind: 'misconception',
          });
          await saveSuperseded(env, student.id, history);

          correctionEvent = {
            oldMemoryId: matching ? String(matching.id) : miscId,
            oldText,
            newText: masteredText,
            requestId: corrReqId,
          };
        } else if (masteryStreak >= 1 && student.demoSteps.returned) {
          student.demoSteps.retrieved = true;
        }
      }

      await saveStudents(env, students);
      const feedbackMessage = buildFeedbackText({
        problem,
        selectedAnswer: body.selectedAnswer,
        isCorrect,
        detectedMisconception,
        masteredNow,
        masteryStreak,
      });
      const nextState = await composeSessionState(env, client, student.id, 'auto', false);

      return jsonResponse({
        isCorrect,
        detectedMisconception,
        masteredNow,
        masteryStreak,
        feedbackMessage,
        workedSolution: problem.workedSolution,
        savedMemory: {
          id: `mem_${source.id}`,
          sourceId: source.id,
          text: memoryMessage,
          requestId: saveReqId,
        },
        correctionEvent,
        state: nextState,
      });
    }

    const memMatch = path.match(/^\/api\/memory\/([^/]+)$/);
    if (memMatch && method === 'GET') {
      const studentId = decodeURIComponent(memMatch[1]);
      const cue = url.searchParams.get('cue') || 'math misconceptions and progress';
      const spaceName = spaceNameFor(studentId);
      const started = Date.now();
      const mem = client.space(spaceName);

      const [briefing, contextText, livePage, batchSyllabusContext, superseded] =
        await Promise.all([
          recallFromGeniffy(env, client, studentId, cue),
          mem.context(cue, { limit: 12, withSources: true }),
          mem.memories.list({ limit: 50 }),
          getBatchContext(client, env, cue),
          loadSuperseded(env, studentId),
        ]);

      await appendLog(env, {
        timestamp: new Date().toISOString(),
        op: 'context',
        space: spaceName,
        requestId: makeRequestId(),
        summary: `context("${cue.slice(0, 36)}") -> ${livePage.memories.length} live facts`,
        mode: 'live',
        latencyMs: Date.now() - started,
      });

      const liveItems = livePage.memories.map((m: Memory) => {
        const lower = m.text.toLowerCase();
        const isMastered = lower.includes('mastered') || lower.includes('retired');
        const isMisc =
          !isMastered &&
          (lower.includes('wrong') ||
            lower.includes('incorrect') ||
            lower.includes('misconception') ||
            lower.includes('added denominators') ||
            lower.includes('forgot') ||
            lower.includes('dropped'));
        return {
          id: `gnf_${m.id}`,
          numericId: m.id,
          text: m.text,
          createdAt: m.date || m.said_at || m.learned_at || new Date().toISOString(),
          status: m.status === 'current' ? 'active' : 'corrected',
          topic: m.source?.labels?.topic || undefined,
          misconceptionId: m.source?.labels?.misconception || undefined,
          sourceId: m.source?.id || undefined,
          kind: isMastered ? 'mastered' : isMisc ? 'misconception' : 'attempt',
        };
      });

      const logs = await getLogsForSpace(env, spaceName);
      return jsonResponse({
        spaceName,
        memoryMode: 'live',
        briefing: briefing.text,
        contextText: contextText || 'Nothing is known about this student yet.',
        items: [...liveItems, ...superseded],
        batchSyllabusContext,
        logs,
      });
    }

    if (memMatch && method === 'DELETE') {
      const studentId = decodeURIComponent(memMatch[1]);
      const profile = STUDENT_PROFILES.find((p) => p.id === studentId);
      if (!profile) return jsonResponse({ error: `Unknown student id: ${studentId}` }, 404);
      const spaceName = spaceNameFor(studentId);
      const started = Date.now();
      await client.forgetSpace(spaceName);
      await appendLog(env, {
        timestamp: new Date().toISOString(),
        op: 'forgetSpace',
        space: spaceName,
        requestId: makeRequestId(),
        summary: `forgetSpace("${spaceName}") completed`,
        mode: 'live',
        latencyMs: Date.now() - started,
      });
      await env.SMRITI_KV.delete(historyKey(studentId));
      const students = await loadStudents(env);
      students[studentId] = buildInitialStudent(profile);
      await saveStudents(env, students);
      const nextState = await composeSessionState(env, client, studentId, 'auto', false);
      return jsonResponse({ ok: true, state: nextState });
    }

    if (path === '/api/teacher/batch' && method === 'GET') {
      const [studentsMap, syllabus] = await Promise.all([loadStudents(env), loadSyllabus(env)]);
      const allStudents = Object.values(studentsMap);
      const sampleNamesByMisc: Record<string, string[]> = {
        fractions_add_denominators: ['Riya M.', 'Subham K.', 'Moumita P.', 'Debjit B.', 'Tania S.'],
        algebra_binomial_square: ['Sayan D.', 'Rohan C.', 'Poulomi R.', 'Aritra G.'],
        linear_transpose_sign: ['Bikash T.', 'Sneha N.', 'Kaushik M.'],
        exponents_multiply_powers: ['Ayan P.', 'Nandini B.', 'Ritwik S.'],
        percent_reverse_base: ['Puja H.', 'Arka D.'],
      };
      const clusters = Object.values(MISCONCEPTIONS)
        .map((m) => {
          const activeStudents = allStudents
            .filter((s) => s.activeMisconceptions.includes(m.id))
            .map((s) => s.name);
          const masteredStudents = allStudents
            .filter((s) => s.masteredMisconceptions.includes(m.id))
            .map((s) => s.name);
          const baseline =
            m.id === 'fractions_add_denominators'
              ? 1
              : m.id === 'algebra_binomial_square'
              ? 2
              : m.id === 'linear_transpose_sign'
              ? 1
              : m.id === 'exponents_multiply_powers'
              ? 1
              : 0;
          const count = Math.max(0, m.batchCountHint + (activeStudents.length - baseline));
          const sharePct = Math.round((count / BATCH_SIZE) * 100);
          return {
            misconception: m,
            studentCount: count,
            sampleStudents: sampleNamesByMisc[m.id] || [],
            activeStudents,
            masteredStudents,
            sharePct,
            recommendedMinutes: sharePct >= 30 ? 18 : sharePct >= 20 ? 12 : sharePct >= 15 ? 8 : 7,
          };
        })
        .sort((a, b) => b.studentCount - a.studentCount);

      const top3 = clusters.slice(0, 3);
      return jsonResponse({
        batchSpace: BATCH_SPACE_ID,
        batchSize: BATCH_SIZE,
        memoryMode: 'live',
        syllabus,
        clusters,
        tomorrowPlan: {
          title: {
            en: '45-Min Remediation Block (Built from Batch Misconceptions)',
            bn: '৪৫ মিনিটের সংশোধন ক্লাস প্ল্যান (ব্যাচের ভুল বিশ্লেষণ থেকে)',
          },
          blocks: [
            {
              duration: `${top3[0].recommendedMinutes} min`,
              focus: top3[0].misconception.shortTag,
              reason: {
                en: `${top3[0].studentCount}/60 students (${top3[0].sharePct}%) repeat "${top3[0].misconception.exampleWrong}". Do visual sanity check together first.`,
                bn: `৬০ জনের মধ্যে ${top3[0].studentCount} জন (${top3[0].sharePct}%) "${top3[0].misconception.exampleWrong}" ভুল করছে। আগে সহজ যাচাই পদ্ধতি দেখাও।`,
              },
              misconceptionId: top3[0].misconception.id,
            },
            {
              duration: `${top3[1].recommendedMinutes} min`,
              focus: top3[1].misconception.shortTag,
              reason: {
                en: `${top3[1].studentCount}/60 students (${top3[1].sharePct}%) make this error. Walkthrough "${top3[1].misconception.exampleRight}" on board.`,
                bn: `৬০ জনের মধ্যে ${top3[1].studentCount} জন (${top3[1].sharePct}%) এই ভুল করছে। বোর্ডে "${top3[1].misconception.exampleRight}" ভেঙে দেখাও।`,
              },
              misconceptionId: top3[1].misconception.id,
            },
            {
              duration: `${Math.max(8, 45 - top3[0].recommendedMinutes - top3[1].recommendedMinutes)} min`,
              focus: { en: 'Targeted exit check', bn: 'কুইক এক্সিট চেক' },
              reason: {
                en: `Assign 2 quick questions each for ${top3[2].misconception.shortTag.en} (${top3[2].studentCount} students) and verify reasoning.`,
                bn: `${top3[2].misconception.shortTag.bn} (${top3[2].studentCount} জন)-এর জন্য ২টি ছোট প্রশ্ন দিয়ে যুক্তি যাচাই করো।`,
              },
              misconceptionId: top3[2].misconception.id,
            },
          ],
        },
        recentStudents: allStudents,
      });
    }

    if (path === '/api/syllabus/default' && method === 'POST') {
      const filename = 'wbbse-madhyamik-math-syllabus.txt';
      const blob = new Blob([DEFAULT_SYLLABUS_TEXT], { type: 'text/plain' });
      const started = Date.now();
      const source = await client.space(BATCH_SPACE_ID).memories.addFile(blob, {
        filename,
        title: `Batch 10A Syllabus: ${filename}`,
        externalId: `syllabus_${BATCH_SPACE_ID}_${filename}`,
        labels: { kind: 'syllabus', batch: BATCH_SPACE_ID },
      });
      const requestId = makeRequestId();
      await appendLog(env, {
        timestamp: new Date().toISOString(),
        op: 'memories.addFile',
        space: BATCH_SPACE_ID,
        requestId,
        summary: `memories.addFile("${filename}" -> source=${source.id})`,
        mode: 'live',
        latencyMs: Date.now() - started,
      });
      const meta: SyllabusMeta = {
        loaded: true,
        filename,
        summary: DEFAULT_SYLLABUS_TEXT.slice(0, 600),
        uploadedAt: new Date().toISOString(),
        sourceId: source.id,
      };
      await env.SMRITI_KV.put(SYLLABUS_KEY, JSON.stringify(meta));
      return jsonResponse({ ok: true, filename, requestId, sourceId: source.id, summary: meta.summary });
    }

    if (path === '/api/syllabus/upload' && method === 'POST') {
      const form = await request.formData();
      const file = form.get('file');
      if (!(file instanceof File)) {
        return jsonResponse({ error: 'No file provided' }, 400);
      }
      const filename = file.name || 'syllabus.txt';
      const bytes = await file.arrayBuffer();
      const textPreview = new TextDecoder('utf-8', { fatal: false }).decode(bytes).slice(0, 600);
      const started = Date.now();
      const source = await client.space(BATCH_SPACE_ID).memories.addFile(
        new Blob([bytes], { type: file.type || 'text/plain' }),
        {
          filename,
          title: `Batch 10A Syllabus: ${filename}`,
          externalId: `syllabus_${BATCH_SPACE_ID}_${filename.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
          labels: { kind: 'syllabus', batch: BATCH_SPACE_ID },
        }
      );
      const requestId = makeRequestId();
      await appendLog(env, {
        timestamp: new Date().toISOString(),
        op: 'memories.addFile',
        space: BATCH_SPACE_ID,
        requestId,
        summary: `memories.addFile("${filename}", ${bytes.byteLength}B -> source=${source.id})`,
        mode: 'live',
        latencyMs: Date.now() - started,
      });
      const meta: SyllabusMeta = {
        loaded: true,
        filename,
        summary: textPreview,
        uploadedAt: new Date().toISOString(),
        sourceId: source.id,
      };
      await env.SMRITI_KV.put(SYLLABUS_KEY, JSON.stringify(meta));
      return jsonResponse({ ok: true, filename, requestId, sourceId: source.id, summary: textPreview });
    }

    return jsonResponse({ error: `Not found: ${method} ${path}` }, 404);
  } catch (err) {
    console.error(JSON.stringify({ event: 'api_error', path, method, error: String(err) }));
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      500
    );
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      return handleApi(request, env, url);
    }
    return env.ASSETS.fetch(request);
  },
};
