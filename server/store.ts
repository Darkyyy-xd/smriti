/**
 * server/store.ts
 * -------------------------------------------------------------------------
 * Manages non-secret demo metadata (student roster, streak counters, session day,
 * teacher batch clustering). All actual memories live ONLY via server/memory.ts.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  BATCH_SIZE,
  BATCH_SPACE_ID,
  MISCONCEPTIONS,
  STUDENT_PROFILES,
} from './curriculum.js';
import { forget, getBatchSyllabusInfo, getMemoryMode, remember } from './memory.js';

export interface StudentMeta {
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

const DATA_DIR = path.join(process.cwd(), 'server', 'data');
const STATE_FILE = path.join(DATA_DIR, 'demo-state.json');

interface DemoStateShape {
  students: Record<string, StudentMeta>;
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

let cached: DemoStateShape | null = null;
let seededOnce = false;

export async function loadDemoState(): Promise<DemoStateShape> {
  if (cached) return cached;
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

  if (fs.existsSync(STATE_FILE)) {
    try {
      cached = JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8')) as DemoStateShape;
      return cached;
    } catch {
      // rebuild cleanly below
    }
  }

  const students: Record<string, StudentMeta> = {};
  for (const p of STUDENT_PROFILES) {
    students[p.id] = buildInitialStudent(p);
  }
  cached = { students };

  // Seed realistic prior mistakes for Ananya, Sourav, and Priya ONLY (test data).
  // Leave Arjun Das COMPLETELY FRESH so judges can run the 4-step demo from zero!
  if (!seededOnce) {
    seededOnce = true;
    await seedClassmates(cached);
  }

  saveDemoState(cached);
  return cached;
}

async function seedClassmates(state: DemoStateShape): Promise<void> {
  const mode = getMemoryMode();

  // Ananya: active fractions misconception + algebra misconception
  const ananya = state.students.ananya_roy;
  ananya.activeMisconceptions = ['fractions_add_denominators', 'algebra_binomial_square'];
  ananya.totalAttempts = 2;
  ananya.sessionDay = 3;
  ananya.demoSteps = { saved: true, returned: true, retrieved: true, continued: false };

  // Sourav: active algebra + exponents misconceptions
  const sourav = state.students.sourav_ghosh;
  sourav.activeMisconceptions = ['algebra_binomial_square', 'exponents_multiply_powers'];
  sourav.totalAttempts = 2;
  sourav.sessionDay = 5;
  sourav.demoSteps = { saved: true, returned: true, retrieved: false, continued: false };

  // Priya: active linear transpose sign error + mastered fractions
  const priya = state.students.priya_sen;
  priya.activeMisconceptions = ['linear_transpose_sign'];
  priya.masteredMisconceptions = ['fractions_add_denominators'];
  priya.streakByMisconception = { fractions_add_denominators: 2 };
  priya.totalAttempts = 4;
  priya.sessionDay = 6;
  priya.demoSteps = { saved: true, returned: true, retrieved: true, continued: true };

  // Only auto-seed classmate memory notes in preview mode so we don't spend live Geniffy tokens unexpectedly.
  if (mode === 'preview') {
    await remember(
      'ananya_roy',
      'On 2026-12-16 (Fractions): Answered 1/2 + 1/3 = 2/5. Reasoning: "I added numerators and denominators separately." Misconception: fractions_add_denominators.',
      { topic: 'fractions', misconceptionId: 'fractions_add_denominators', kind: 'misconception', saidAt: '2026-12-16T10:15:00Z' }
    );
    await remember(
      'sourav_ghosh',
      'On 2026-12-14 (Algebra): Answered (x+3)^2 = x^2 + 9. Reasoning: "Squared each term individually." Misconception: algebra_binomial_square.',
      { topic: 'algebra', misconceptionId: 'algebra_binomial_square', kind: 'misconception', saidAt: '2026-12-14T16:40:00Z' }
    );
    await remember(
      'priya_sen',
      'On 2026-12-13 (Linear Equations): Wrote 3x + 5 = 20 -> 3x = 25. Reasoning: "Moved +5 to the right and kept it positive." Misconception: linear_transpose_sign.',
      { topic: 'equations', misconceptionId: 'linear_transpose_sign', kind: 'misconception', saidAt: '2026-12-13T18:05:00Z' }
    );
  }
}

export function saveDemoState(state: DemoStateShape): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  cached = state;
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf-8');
}

export async function getStudentMeta(studentId: string): Promise<StudentMeta> {
  const state = await loadDemoState();
  const s = state.students[studentId];
  if (!s) throw new Error(`Unknown student id: ${studentId}`);
  return s;
}

export async function resetStudentMeta(studentId: string): Promise<StudentMeta> {
  const state = await loadDemoState();
  const profile = STUDENT_PROFILES.find((p) => p.id === studentId);
  if (!profile) throw new Error(`Unknown student id: ${studentId}`);
  await forget(studentId);
  state.students[studentId] = buildInitialStudent(profile);
  saveDemoState(state);
  return state.students[studentId];
}

export async function buildTeacherBatchView() {
  const state = await loadDemoState();
  const allStudents = Object.values(state.students);
  const syllabus = getBatchSyllabusInfo();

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

      // Reflect real live demo changes on top of the 60-student batch baseline!
      const liveDelta = activeStudents.length - (m.id === 'fractions_add_denominators' ? 1 : m.id === 'algebra_binomial_square' ? 2 : m.id === 'linear_transpose_sign' ? 1 : m.id === 'exponents_multiply_powers' ? 1 : 0);
      const count = Math.max(0, m.batchCountHint + liveDelta);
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
  const tomorrowPlan = {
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
          en: `Assign 2 quick questions each for ${top3[2].misconception.shortTag.en} (${top3[2].studentCount} students) and verify reasoning, not just answers.`,
          bn: `${top3[2].misconception.shortTag.bn} (${top3[2].studentCount} জন)-এর জন্য ২টি ছোট প্রশ্ন দিয়ে যুক্তি যাচাই করো।`,
        },
        misconceptionId: top3[2].misconception.id,
      },
    ],
  };

  return {
    batchSpace: BATCH_SPACE_ID,
    batchSize: BATCH_SIZE,
    memoryMode: getMemoryMode(),
    syllabus,
    clusters,
    tomorrowPlan,
    recentStudents: allStudents,
  };
}
