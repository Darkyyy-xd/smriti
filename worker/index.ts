/**
 * worker/index.ts
 * -------------------------------------------------------------------------
 * Cloudflare Workers + D1 deployment entrypoint for SmritiTutor (স্মৃতি).
 * Mirrors every security, RBAC, DPDP consent, Geniffy memory, and adaptivity
 * invariant from server/ so https://smriti.smrititutor.workers.dev/ runs the
 * exact current product natively on Cloudflare's edge.
 */

import { Geniffy, GeniffyError, type Memory, type Source } from 'geniffy';
import { DEFAULT_BATCH_ID, INITIAL_TAXONOMY, REVIEW_CONFIDENCE_THRESHOLD } from '../server/taxonomy.js';
import { buildFullItemBank, getItemBankSummary } from '../server/itemBank.js';
import {
  buildDelimitedUserContext,
  buildOpeningMessage,
  buildStaticSystemPrompt,
  sanitizeForPrompt,
} from '../server/tutor.js';
import type {
  AuthUser,
  BilingualText,
  ConsentRecord,
  Language,
  MisconceptionDef,
  MisconceptionStateRow,
  ProblemDef,
  ReasoningAnalysis,
} from '../server/types.js';

interface D1Prepared {
  bind(...values: unknown[]): D1Prepared;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ success: boolean; meta: { changes?: number } }>;
}

interface D1DatabaseLike {
  prepare(sql: string): D1Prepared;
  batch(statements: D1Prepared[]): Promise<unknown[]>;
}

interface FetcherLike {
  fetch(input: Request | string | URL): Promise<Response>;
}

export interface Env {
  ASSETS: FetcherLike;
  DB: D1DatabaseLike;
  GENIFFY_API_KEY: string;
  GENIFFY_BASE_URL?: string;
  OTP_HMAC_SECRET?: string;
  OTP_DEV_ECHO?: string;
  GEMINI_API_KEY?: string;
  OPENAI_API_KEY?: string;
  DATA_FIDUCIARY_NAME?: string;
  DATA_RETENTION_DAYS?: string;
  COUNSEL_REVIEW_STATUS?: string;
}

const SESSION_COOKIE_NAME = 'smriti_session';
const SESSION_TTL_HOURS = 24;
const OTP_TTL_MINUTES = 5;
const OTP_MAX_ATTEMPTS = 5;

const DEFAULT_SYLLABUS_TEXT = `WBBSE Madhyamik & WBJEE Foundation — Shared Syllabus Notes
===================================================================
Module 1: Fractions & Rational Expressions (ভগ্নাংশ ও মূলদ রাশি)
- Core rule: To add or subtract fractions a/b + c/d, NEVER add denominators directly (b + d is wrong).
- Always find the LCM (ল.সা.গু.) of b and d, convert to equivalent fractions, then add numerators: (ad + bc) / bd.

Module 2: Algebra — Expanding Binomials (বীজগণিত — বর্গের সূত্র)
- Core rule: (a + b)^2 = a^2 + 2ab + b^2. Never drop the cross-term 2ab.

Module 3: Linear Equations (রৈখিক সমীকরণ)
- Core rule: Transposing a term across '=' flips its operation (+ becomes -, × becomes ÷).

Module 4: Exponents & Powers (সূচকের নিয়ম)
- Core rule: Equal bases multiplied -> add exponents: a^m * a^n = a^(m+n).

Module 5: Ratios & Percentages (অনুপাত ও শতকরা)
- Core rule: Percentage change always uses the CURRENT value at that step as the base.`;

// Lightweight per-isolate caches (cut Geniffy calls per answer)
const briefingCache = new Map<string, { text: string; requestId: string; expiresAt: number }>();
const syllabusCache = new Map<string, { text: string; expiresAt: number }>();
let seededIsolate = false;

function json(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function getCookie(req: Request, name: string): string | null {
  const header = req.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return null;
}

function makeSessionCookie(rawToken: string): string {
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=${SESSION_TTL_HOURS * 3600}`;
}

function clearSessionCookie(): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=0`;
}

function randomHex(bytes = 16): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function hmacHex(secret: string, input: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(input));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('');
}

function normalizePhone(raw: string): string {
  const cleaned = String(raw || '').replace(/[\s\-()]/g, '');
  if (cleaned.startsWith('+')) return cleaned;
  if (/^\d{10}$/.test(cleaned)) return `+91${cleaned}`;
  return cleaned;
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return (raw as T) ?? fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function mapUser(r: Record<string, unknown>): AuthUser {
  return {
    id: String(r.id),
    phone: String(r.phone),
    role: r.role as 'student' | 'teacher',
    name: String(r.name),
    nameBn: String(r.name_bn),
    grade: String(r.grade || ''),
    gradeBn: String(r.grade_bn || ''),
    batchId: String(r.batch_id),
    targetExam: String(r.target_exam || ''),
    avatarInitials: String(r.avatar_initials || ''),
    isMinor: Boolean(Number(r.is_minor)),
    geniffySpace: String(r.geniffy_space),
    sessionDay: Number(r.session_day || 1),
    demoSteps: {
      saved: Boolean(Number(r.demo_saved)),
      returned: Boolean(Number(r.demo_returned)),
      retrieved: Boolean(Number(r.demo_retrieved)),
      continued: Boolean(Number(r.demo_continued)),
    },
  };
}

function mapTaxonomy(r: Record<string, unknown>): MisconceptionDef {
  return {
    id: String(r.id),
    topic: String(r.topic),
    topicLabel: parseJson(r.topic_label, { en: '', bn: '' }),
    title: parseJson(r.title, { en: '', bn: '' }),
    summary: parseJson(r.summary, { en: '', bn: '' }),
    shortTag: parseJson(r.short_tag, { en: '', bn: '' }),
    whyItMatters: parseJson(r.why_it_matters, { en: '', bn: '' }),
    exampleWrong: String(r.example_wrong),
    exampleRight: String(r.example_right),
    remediationTip: parseJson(r.remediation_tip, { en: '', bn: '' }),
    correctConceptKeywords: parseJson(r.correct_concept_keywords, []),
    wrongReasoningKeywords: parseJson(r.wrong_reasoning_keywords, []),
    approved: Boolean(Number(r.approved)),
    approvedBy: r.approved_by ? String(r.approved_by) : null,
    approvedAt: r.approved_at ? String(r.approved_at) : null,
  };
}

function mapProblem(r: Record<string, unknown>): ProblemDef {
  return {
    id: String(r.id),
    topic: String(r.topic),
    topicLabel: parseJson(r.topic_label, { en: '', bn: '' }),
    misconceptionId: String(r.misconception_id),
    difficulty: r.difficulty as ProblemDef['difficulty'],
    prompt: parseJson(r.prompt, { en: '', bn: '' }),
    expression: String(r.expression),
    options: parseJson(r.options, []),
    correctAnswer: String(r.correct_answer),
    expectedReasoningHint: parseJson(r.expected_reasoning_hint, { en: '', bn: '' }),
    workedSolution: parseJson(r.worked_solution, { en: '', bn: '' }),
    wrongHint: parseJson(r.wrong_hint, { en: '', bn: '' }),
    defaultWrongReasoning: parseJson(r.default_wrong_reasoning, { en: '', bn: '' }),
    defaultRightReasoning: parseJson(r.default_right_reasoning, { en: '', bn: '' }),
  };
}

function mapMiscState(r: Record<string, unknown>): MisconceptionStateRow {
  return {
    userId: String(r.user_id),
    misconceptionId: String(r.misconception_id),
    topic: String(r.topic),
    status: r.status as MisconceptionStateRow['status'],
    streak: Number(r.streak || 0),
    failCount: Number(r.fail_count || 0),
    recheckStage: Number(r.recheck_stage || 0) as 0 | 3 | 7,
    recheckDueAt: r.recheck_due_at ? String(r.recheck_due_at) : null,
    geniffySourceId: r.geniffy_source_id ? String(r.geniffy_source_id) : null,
    geniffyMemoryId:
      r.geniffy_memory_id !== null && r.geniffy_memory_id !== undefined
        ? Number(r.geniffy_memory_id)
        : null,
    lastSeenAt: String(r.last_seen_at),
    updatedAt: String(r.updated_at),
  };
}

// ---------- Idempotent D1 Seeding (runs once when DB is empty) ----------

async function ensureSeeded(db: D1DatabaseLike): Promise<void> {
  if (seededIsolate) return;
  const check = await db.prepare('SELECT COUNT(*) AS c FROM batches').first<{ c: number }>();
  if ((check?.c || 0) >= 3) {
    const itemCheck = await db.prepare('SELECT COUNT(*) AS c FROM item_bank').first<{ c: number }>();
    if ((itemCheck?.c || 0) >= 1600) {
      seededIsolate = true;
      return;
    }
  }

  await db.batch([
    db.prepare(`INSERT OR IGNORE INTO batches (id, name, board) VALUES ('batch_10a_foundation', 'Class 10A', 'WBBSE Madhyamik')`),
    db.prepare(`INSERT OR IGNORE INTO batches (id, name, board) VALUES ('batch_10b_evening', 'Class 10B', 'WBBSE Madhyamik')`),
    db.prepare(`INSERT OR IGNORE INTO batches (id, name, board) VALUES ('batch_10c', 'Class 10C', 'WBBSE Madhyamik')`),
    db.prepare(`INSERT OR IGNORE INTO users (id, phone, role, name, name_bn, grade, grade_bn, batch_id, target_exam, avatar_initials, roll_number, is_minor, phone_verified, geniffy_space) VALUES ('arjun_das', '+919000000001', 'student', 'Arjun Das', 'অর্জুন দাস', 'Class 10 · Madhyamik', 'দশম শ্রেণি · মাধ্যমিক', 'batch_10a_foundation', 'Madhyamik + WBJEE Foundation', 'AD', 1, 1, 1, 'student_arjun_das')`),
    db.prepare(`INSERT OR IGNORE INTO users (id, phone, role, name, name_bn, grade, grade_bn, batch_id, target_exam, avatar_initials, roll_number, is_minor, phone_verified, geniffy_space) VALUES ('ananya_roy', '+919000000002', 'student', 'Ananya Roy', 'অনন্যা রায়', 'Class 10 · Madhyamik', 'দশম শ্রেণি · মাধ্যমিক', 'batch_10a_foundation', 'Madhyamik', 'AR', 2, 1, 1, 'student_ananya_roy')`),
    db.prepare(`INSERT OR IGNORE INTO users (id, phone, role, name, name_bn, grade, grade_bn, batch_id, target_exam, avatar_initials, roll_number, is_minor, phone_verified, geniffy_space) VALUES ('sourav_ghosh', '+919000000003', 'student', 'Sourav Ghosh', 'সৌরভ ঘোষ', 'Class 10 · Madhyamik', 'দশম শ্রেণি · মাধ্যমিক', 'batch_10b_evening', 'Madhyamik', 'SG', 1, 1, 1, 'student_sourav_ghosh')`),
    db.prepare(`INSERT OR IGNORE INTO users (id, phone, role, name, name_bn, grade, grade_bn, batch_id, target_exam, avatar_initials, roll_number, is_minor, phone_verified, geniffy_space) VALUES ('subject_teacher_subhasish', '+919000000101', 'teacher', 'Subhasish Banerjee', 'শুভাশিস ব্যানার্জি', 'Maths Teacher', 'গণিত শিক্ষক', 'batch_10a_foundation', 'WBBSE Madhyamik', 'SB', NULL, 0, 1, 'batch_10a_foundation')`),
    db.prepare(`INSERT OR IGNORE INTO users (id, phone, role, name, name_bn, grade, grade_bn, batch_id, target_exam, avatar_initials, roll_number, is_minor, phone_verified, geniffy_space) VALUES ('teacher_batch_b', '+919000000102', 'teacher', 'Mita Chatterjee', 'মিতা চ্যাটার্জি', 'Maths Teacher', 'গণিত শিক্ষক', 'batch_10b_evening', 'WBBSE Madhyamik', 'MC', NULL, 0, 1, 'batch_10b_evening')`),
  ]);

  // 15 display-only roster students per class (10A, 10B, 10C)
  const rosterCheck = await db.prepare('SELECT COUNT(*) AS c FROM class_roster_entries').first<{ c: number }>();
  if ((rosterCheck?.c || 0) < 45) {
    const rosterByBatch: Record<string, Array<[string, string, string]>> = {
      batch_10a_foundation: [
        ['Riya Mukherjee', 'রিয়া মুখার্জি', 'Strong in geometry; revising fraction LCM steps.'],
        ['Subham Kar', 'শুভম কর', 'Regular attendee; practicing binomial expansion.'],
        ['Moumita Pal', 'মৌমিতা পাল', 'Enjoys word problems; double-checking transpose signs.'],
        ['Debjit Biswas', 'দেবজিৎ বিশ্বাস', 'Preparing for Madhyamik + WBJEE foundation.'],
        ['Tania Sarkar', 'তানিয়া সরকার', 'Consistent in classwork; reviewing exponent laws.'],
        ['Sayan Dutta', 'সায়ন দত্ত', 'Quick with mental arithmetic; working on neat steps.'],
        ['Poulomi Roy', 'পৌলমী রায়', 'Prefers Bengali explanations for percentage sums.'],
        ['Aritra Ghosh', 'অরিত্র ঘোষ', 'Active in class board work; revising linear equations.'],
        ['Sneha Nandi', 'স্নেহা নন্দী', 'Steady progress across algebra and ratios.'],
        ['Kaushik Mondal', 'কৌশিক মণ্ডল', 'Practicing rational expressions and sign rules.'],
        ['Nandini Basu', 'নন্দিনী বসু', 'Top scorer in unit test 1; exploring challenge sets.'],
        ['Ritwik Sen', 'ঋত্বিক সেন', 'Working on avoiding careless bracket sign errors.'],
        ['Puja Halder', 'পূজা হালদার', 'Attentive note-taker; revising profit & loss.'],
        ['Arka Dasgupta', 'অর্ক দাশগুপ্ত', 'Improving speed in algebraic simplification.'],
        ['Ishita Chakraborty', 'ঈশিতা চক্রবর্তী', 'Interested in Mensuration and Madhyamik mock papers.'],
      ],
      batch_10b_evening: [
        ['Anirban Saha', 'অনির্বাণ সাহা', 'Evening batch monitor; strong in linear equations.'],
        ['Sohini Paul', 'সোহিনী পাল', 'Practicing fraction subtraction and LCM.'],
        ['Pratik Bhowmik', 'প্রতীক ভৌমিক', 'Revising laws of indices and zero exponents.'],
        ['Adrija Dey', 'অদ্রিজা দে', 'Consistent homework; working on percentage base.'],
        ['Rohan Chatterjee', 'রোহন চ্যাটার্জি', 'Good conceptual grasp; writing fuller explanations.'],
        ['Shreya Banerjee', 'শ্রেয়া ব্যানার্জি', 'Preparing WBBSE sample papers in Bengali medium.'],
        ['Abhishek Majumdar', 'অভিষেক মজুমদার', 'Practicing (a - b)² sign accuracy.'],
        ['Deboleena Mitra', 'দেবলীনা মিত্র', 'Strong in arithmetic; revising algebraic terms.'],
        ['Tanmoy Kundu', 'তন্ময় কুণ্ডু', 'Steady improvement in equation transposition.'],
        ['Rupsa Bhattacharya', 'রূপসা ভট্টাচার্য', 'Enjoys step-by-step worked examples.'],
        ['Dipanjan Bose', 'দীপাঞ্জন বোস', 'Focusing on exponents and scientific notation.'],
        ['Koyel Bagchi', 'কোয়েল বাগচী', 'Practicing successive discount problems.'],
        ['Saurabh Patra', 'সৌরভ পাত্র', 'Checking common factors before cancelling fractions.'],
        ['Megha Samanta', 'মেঘা সামন্ত', 'Active in doubt-clearing sessions.'],
        ['Indranil Roy', 'ইন্দ্রনীল রায়', 'Revising quadratic & binomial foundations.'],
      ],
      batch_10c: [
        ['Anwesha Sengupta', 'অন্বেষা সেনগুপ্ত', 'Class 10C representative; strong in percentages.'],
        ['Rishav Verma', 'ঋষভ ভার্মা', 'Practicing fraction multiplication vs division.'],
        ['Srijita Das', 'শ্রীজিতা দাস', 'Careful step-writer; revising negative coefficients.'],
        ['Pritam Mondal', 'প্রীতম মণ্ডল', 'Building speed in linear equation solving.'],
        ['Oishani Guha', 'ঐশানী গুহ', 'Enjoys algebra puzzles and binomial grids.'],
        ['Suvamoy Paul', 'শুভময় পাল', 'Reviewing decimal shifts in percentage sums.'],
        ['Tiyasha Hazra', 'তিয়াশা হাজরা', 'Regular participant in weekly practice tests.'],
        ['Koustav Jana', 'কৌস্তভ জানা', 'Practicing power-of-a-power exponent rules.'],
        ['Bidisha Karmakar', 'বিদিশা কর্মকার', 'Strong in geometry; working on algebra signs.'],
        ['Sagnik Mukherjee', 'সাগ্নিক মুখার্জি', 'Preparing for Madhyamik board mock series.'],
        ['Ankita Maity', 'অঙ্কিতা মাইতি', 'Revising cost-price vs selling-price profit %.'],
        ['Niladri Ghosh', 'নীলাদ্রি ঘোষ', 'Focusing on like vs unlike algebraic terms.'],
        ['Prarthana Roy', 'প্রার্থনা রায়', 'Prefers bilingual English + Bengali hints.'],
        ['Saptarshi Dutta', 'সপ্তর্ষি দত্ত', 'Working on partial division errors in equations.'],
        ['Madhurima Sen', 'মধুরিমা সেন', 'Consistent in daily practice exercises.'],
      ],
    };
    const rStmts: D1Prepared[] = [];
    for (const [bId, entries] of Object.entries(rosterByBatch)) {
      entries.forEach(([name, nameBn, details], idx) => {
        const initials = name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('');
        rStmts.push(
          db
            .prepare(
              `INSERT OR IGNORE INTO class_roster_entries (id, batch_id, roll_number, name, name_bn, avatar_initials, grade, details)
               VALUES (?, ?, ?, ?, ?, ?, 'Class 10 · Madhyamik', ?)`
            )
            .bind(`roster_${bId}_${idx + 1}`, bId, idx + 101, name, nameBn, initials, details)
        );
      });
    }
    await db.batch(rStmts);
  }

  // Seed 20 misconception taxonomy entries
  const taxStmts = INITIAL_TAXONOMY.map((m) =>
    db
      .prepare(
        `INSERT OR IGNORE INTO misconception_taxonomy (
           id, topic, topic_label, title, summary, short_tag, why_it_matters,
           example_wrong, example_right, remediation_tip,
           correct_concept_keywords, wrong_reasoning_keywords,
           approved, approved_by, approved_at
         ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      )
      .bind(
        m.id,
        m.topic,
        JSON.stringify(m.topicLabel),
        JSON.stringify(m.title),
        JSON.stringify(m.summary),
        JSON.stringify(m.shortTag),
        JSON.stringify(m.whyItMatters),
        m.exampleWrong,
        m.exampleRight,
        JSON.stringify(m.remediationTip),
        JSON.stringify(m.correctConceptKeywords),
        JSON.stringify(m.wrongReasoningKeywords),
        m.approved ? 1 : 0,
        m.approvedBy,
        m.approvedAt
      )
  );
  await db.batch(taxStmts);

  // Seed 1,600 item bank questions in batches of 80
  const itemCheck = await db.prepare('SELECT COUNT(*) AS c FROM item_bank').first<{ c: number }>();
  if ((itemCheck?.c || 0) < 1600) {
    const items = buildFullItemBank();
    for (let i = 0; i < items.length; i += 80) {
      const slice = items.slice(i, i + 80);
      await db.batch(
        slice.map((p) =>
          db
            .prepare(
              `INSERT OR IGNORE INTO item_bank (
                 id, topic, topic_label, misconception_id, difficulty, prompt, expression,
                 options, correct_answer, expected_reasoning_hint, worked_solution,
                 wrong_hint, default_wrong_reasoning, default_right_reasoning
               ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
            )
            .bind(
              p.id,
              p.topic,
              JSON.stringify(p.topicLabel),
              p.misconceptionId,
              p.difficulty,
              JSON.stringify(p.prompt),
              p.expression,
              JSON.stringify(p.options),
              p.correctAnswer,
              JSON.stringify(p.expectedReasoningHint),
              JSON.stringify(p.workedSolution),
              JSON.stringify(p.wrongHint),
              JSON.stringify(p.defaultWrongReasoning),
              JSON.stringify(p.defaultRightReasoning)
            )
        )
      );
    }
  }

  seededIsolate = true;
}

// ---------- Geniffy helpers (server-side secret only, said_at clamped to past!) ----------

function makeGeniffy(env: Env): Geniffy | null {
  if (!env.GENIFFY_API_KEY?.trim()) return null;
  return new Geniffy({
    apiKey: env.GENIFFY_API_KEY,
    baseURL: env.GENIFFY_BASE_URL || undefined,
  });
}

function spaceNameFor(idOrBatch: string): string {
  return idOrBatch.startsWith('batch_') ? idOrBatch : `student_${idOrBatch}`;
}

async function auditLog(
  db: D1DatabaseLike,
  space: string,
  op: string,
  requestId: string,
  summary: string,
  mode: string,
  latencyMs: number
) {
  try {
    await db
      .prepare(
        `INSERT INTO memory_audit_log (space, op, request_id, summary, mode, latency_ms) VALUES (?,?,?,?,?,?)`
      )
      .bind(space, op, requestId, summary, mode, latencyMs)
      .run();
  } catch {
    // non-fatal
  }
}

async function recall(
  env: Env,
  userId: string,
  cue: string,
  opts?: { forceRefresh?: boolean }
): Promise<{ text: string; requestId: string }> {
  const norm = (cue || 'math misconceptions').trim().toLowerCase();
  const key = `${userId}:${norm}`;
  if (!opts?.forceRefresh) {
    const hit = briefingCache.get(key);
    if (hit && hit.expiresAt > Date.now()) return { text: hit.text, requestId: hit.requestId };
  }
  const started = Date.now();
  const g = makeGeniffy(env);
  const space = spaceNameFor(userId);
  if (g) {
    const text = (await g.space(space).briefing({ cue: norm, budgetChars: 1600 })) || 'Nothing is known about this student yet.';
    const requestId = `gnf_live_${randomHex(6)}`;
    briefingCache.set(key, { text, requestId, expiresAt: Date.now() + 15 * 60 * 1000 });
    await auditLog(env.DB, space, 'briefing', requestId, `briefing(cue="${norm.slice(0, 36)}") -> ${text.length} chars`, 'live', Date.now() - started);
    return { text, requestId };
  }
  return { text: 'Nothing is known about this student yet.', requestId: `prv_${randomHex(4)}` };
}

function invalidateBriefing(userId: string) {
  const prefix = `${userId}:`;
  for (const k of briefingCache.keys()) {
    if (k.startsWith(prefix)) briefingCache.delete(k);
  }
}

async function remember(
  env: Env,
  userId: string,
  message: string,
  meta: { topic: string; misconceptionId: string; kind: string; title: string; saidAtMs?: number }
): Promise<{ id: string; sourceId: string; memoryId: number | null; requestId: string }> {
  const started = Date.now();
  const g = makeGeniffy(env);
  const space = spaceNameFor(userId);
  invalidateBriefing(userId);
  // Geniffy strictly requires said_at in the past — clamp even during simulated future sessions!
  const safeMs = Math.min(meta.saidAtMs ?? Date.now() - 1000, Date.now() - 1000);
  const saidAt = new Date(safeMs).toISOString();

  if (g) {
    const mem = g.space(space);
    const source: Source = await mem.memories.add({
      messages: [{ role: 'user', content: message }],
      title: meta.title,
      saidAt,
      timezone: '+05:30',
      labels: { topic: meta.topic, misconception: meta.misconceptionId, kind: meta.kind },
    });
    let memoryId: number | null = null;
    if (source.status === 'learned') {
      const listed = await mem.memories.list({ limit: 10, labels: { misconception: meta.misconceptionId } });
      const exact = listed.memories.find((m: Memory) => m.source?.id === source.id);
      if (exact) memoryId = exact.id;
    }
    const requestId = `gnf_live_${randomHex(6)}`;
    await auditLog(env.DB, space, 'memories.add', requestId, `memories.add(source=${source.id}, memId=${memoryId ?? 'pending'})`, 'live', Date.now() - started);
    return { id: memoryId !== null ? String(memoryId) : `src_${source.id}`, sourceId: source.id, memoryId, requestId };
  }
  const srcId = `src_${randomHex(5)}`;
  return { id: srcId, sourceId: srcId, memoryId: null, requestId: `prv_${randomHex(4)}` };
}

async function correctMisconception(
  env: Env,
  params: {
    userId: string;
    misconceptionId: string;
    topic: string;
    newText: string;
    targetMemoryId: number | null;
    targetSourceId: string | null;
  }
) {
  const started = Date.now();
  const g = makeGeniffy(env);
  const space = spaceNameFor(params.userId);
  invalidateBriefing(params.userId);
  if (g) {
    const mem = g.space(space);
    let resolvedId = params.targetMemoryId;
    if (resolvedId === null && params.targetSourceId) {
      const listed = await mem.memories.list({ limit: 50, labels: { misconception: params.misconceptionId } });
      const exact = listed.memories.find((m: Memory) => m.status === 'current' && m.source?.id === params.targetSourceId);
      if (exact) resolvedId = exact.id;
    }
    if (resolvedId !== null) {
      const res = await mem.memories.correct(resolvedId, params.newText);
      const requestId = `gnf_live_${randomHex(6)}`;
      await auditLog(env.DB, space, 'memories.correct', requestId, `memories.correct(id=${resolvedId}, exact=true)`, 'live', Date.now() - started);
      return { oldMemoryId: String(resolvedId), newSourceId: res.source.id, newMemoryId: null, requestId, correctedExact: true };
    }
    const added = await mem.memories.add({
      messages: [{ role: 'user', content: params.newText }],
      title: `Update: ${params.misconceptionId}`,
      saidAt: new Date(Date.now() - 1000).toISOString(),
      timezone: '+05:30',
      labels: { topic: params.topic, misconception: params.misconceptionId, kind: 'mastered' },
    });
    const requestId = `gnf_live_${randomHex(6)}`;
    await auditLog(env.DB, space, 'memories.add', requestId, `memories.add(update=${params.misconceptionId})`, 'live', Date.now() - started);
    return { oldMemoryId: params.targetSourceId || 'pending', newSourceId: added.id, newMemoryId: null, requestId, correctedExact: false };
  }
  return { oldMemoryId: 'none', newSourceId: null, newMemoryId: null, requestId: `prv_${randomHex(4)}`, correctedExact: false };
}

async function forgetSpace(env: Env, userId: string): Promise<string> {
  const g = makeGeniffy(env);
  const space = spaceNameFor(userId);
  invalidateBriefing(userId);
  if (g) {
    await g.forgetSpace(space);
    return `gnf_live_${randomHex(6)}`;
  }
  return `prv_${randomHex(4)}`;
}

async function getMemoryInspector(env: Env, userId: string, cue: string) {
  const g = makeGeniffy(env);
  const space = spaceNameFor(userId);
  if (!g) {
    return { contextText: 'Nothing is known about this student yet.', items: [] };
  }
  const mem = g.space(space);
  const [contextText, livePage] = await Promise.all([
    mem.context(cue || 'What misconceptions and progress are saved?', { limit: 12, withSources: true }),
    mem.memories.list({ limit: 50 }),
  ]);
  const items = livePage.memories.map((m: Memory) => {
    const lk = m.source?.labels?.kind;
    return {
      id: `gnf_${m.id}`,
      numericId: m.id,
      text: m.text,
      createdAt: m.date || m.said_at || m.learned_at || new Date().toISOString(),
      status: m.status === 'current' ? 'active' : 'corrected',
      topic: m.source?.labels?.topic || undefined,
      misconceptionId: m.source?.labels?.misconception || undefined,
      sourceId: m.source?.id || undefined,
      kind: lk === 'mastered' || lk === 'misconception' || lk === 'attempt' ? lk : 'note',
    };
  });
  return { contextText: contextText || 'Nothing is known about this student yet.', items };
}

async function getBatchSyllabusContext(env: Env, batchId: string, topic: string): Promise<string> {
  const key = `${batchId}:${topic.toLowerCase()}`;
  const hit = syllabusCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.text;
  const g = makeGeniffy(env);
  if (g) {
    try {
      const ctx = await g.space(batchId).context(`syllabus notes for ${topic}`, { limit: 3 });
      if (ctx) {
        const capped = ctx.slice(0, 1200);
        syllabusCache.set(key, { text: capped, expiresAt: Date.now() + 60 * 60 * 1000 });
        return capped;
      }
    } catch {
      // fall through
    }
  }
  const row = await env.DB
    .prepare('SELECT filename, summary FROM syllabus_files WHERE batch_id = ? ORDER BY uploaded_at DESC LIMIT 1')
    .bind(batchId)
    .first<{ filename: string; summary: string }>();
  const text = row ? `Shared syllabus (${row.filename}):\n${row.summary.slice(0, 1000)}` : 'No shared batch syllabus uploaded yet.';
  syllabusCache.set(key, { text, expiresAt: Date.now() + 60 * 60 * 1000 });
  return text;
}

// ---------- Reasoning Analysis (Heuristic fallback matching server/tutor.ts) ----------

function analyzeReasoning(
  problem: ProblemDef,
  selectedAnswer: string,
  isCorrectAnswer: boolean,
  reasoning: string,
  topicTaxonomy: MisconceptionDef[]
): ReasoningAnalysis {
  const clean = String(reasoning || '').trim();
  if (clean.length < 6) {
    return {
      tag: isCorrectAnswer ? 'unclear' : problem.misconceptionId,
      isCorrectConcept: false,
      confidence: 0.35,
      rationale: 'Reasoning text is too short or empty to verify conceptually.',
      provider: 'heuristic',
      needsTeacherReview: true,
    };
  }
  const lower = clean.toLowerCase();
  const targetMisc = topicTaxonomy.find((m) => m.id === problem.misconceptionId) || topicTaxonomy[0];
  const chosenOpt = problem.options.find((o) => o.value === selectedAnswer);
  const optMiscId = !isCorrectAnswer ? chosenOpt?.triggersMisconception || problem.misconceptionId : null;

  if (isCorrectAnswer) {
    const hits = (targetMisc?.correctConceptKeywords || []).filter((kw) => lower.includes(kw.toLowerCase()));
    if (hits.length > 0) {
      return {
        tag: 'correct_concept',
        isCorrectConcept: true,
        confidence: hits.length >= 2 ? 0.88 : 0.74,
        rationale: `Matched concept keyword(s): ${hits.slice(0, 3).join(', ')}.`,
        provider: 'heuristic',
        needsTeacherReview: false,
      };
    }
    return {
      tag: 'unclear',
      isCorrectConcept: false,
      confidence: 0.45,
      rationale: 'Correct answer selected, but reasoning did not clearly cite the underlying concept.',
      provider: 'heuristic',
      needsTeacherReview: true,
    };
  }

  for (const m of topicTaxonomy) {
    const hits = m.wrongReasoningKeywords.filter((kw) => lower.includes(kw.toLowerCase()));
    if (hits.length > 0) {
      return {
        tag: m.id,
        isCorrectConcept: false,
        confidence: hits.length >= 2 ? 0.86 : 0.75,
        rationale: `Matched misconception phrase(s) for ${m.id}.`,
        provider: 'heuristic',
        needsTeacherReview: false,
      };
    }
  }

  if (optMiscId) {
    const conf = clean.split(/\s+/).length >= 5 ? 0.62 : 0.5;
    return {
      tag: optMiscId,
      isCorrectConcept: false,
      confidence: conf,
      rationale: `Wrong option maps to ${optMiscId}; waiting for teacher confirmation.`,
      provider: 'heuristic',
      needsTeacherReview: conf < REVIEW_CONFIDENCE_THRESHOLD,
    };
  }

  return {
    tag: 'unclear',
    isCorrectConcept: false,
    confidence: 0.4,
    rationale: 'Unable to map reasoning confidently.',
    provider: 'heuristic',
    needsTeacherReview: true,
  };
}

function buildFeedback(params: {
  problem: ProblemDef;
  selectedAnswer: string;
  isCorrect: boolean;
  detectedMisconception: MisconceptionDef | null;
  masteryStatus: string;
  masteryStreak: number;
  recheckStage: number;
  queuedForReview: boolean;
}): BilingualText {
  const { problem, selectedAnswer, isCorrect, detectedMisconception, masteryStatus, masteryStreak, recheckStage, queuedForReview } = params;
  if (masteryStatus === 'retired') {
    return {
      en: `Excellent (${selectedAnswer})! You passed both the 3-day and 7-day check-ins with sound reasoning. This mistake is now marked mastered and will stop coming back.`,
      bn: `অসাধারণ (${selectedAnswer})! ৩ দিন ও ৭ দিনের উভয় স্পেসড রি-চেক সঠিক যুক্তিসহ উত্তীর্ণ হয়েছ। এই ভুলটি এখন আয়ত্ত হিসেবে চিহ্নিত হয়েছে।`,
    };
  }
  if (masteryStatus === 'recheck_pending' && recheckStage === 7) {
    return {
      en: `Great recall (${selectedAnswer})! You passed the 3-day check-in. One final 7-day check-in is scheduled before marking this mastered.`,
      bn: `দারুণ মনে রেখেছ (${selectedAnswer})! ৩-দিনের রি-চেক উত্তীর্ণ। চূড়ান্ত ৭-দিনের রি-চেক নির্ধারিত হয়েছে।`,
    };
  }
  if (masteryStatus === 'recheck_pending' && recheckStage === 3) {
    return {
      en: `Well done (${selectedAnswer}) — 2 correct answers with clear reasoning! Check-ins are scheduled at 3 and 7 days before marking this mastered.`,
      bn: `খুব ভালো (${selectedAnswer}) — সঠিক যুক্তিসহ পরপর ২টি সঠিক উত্তর! ৩ ও ৭ দিনের রি-চেক নির্ধারিত হয়েছে।`,
    };
  }
  if (queuedForReview) {
    return {
      en: isCorrect
        ? `Right answer (${selectedAnswer})! Your teacher will quickly review your reasoning before it counts toward mastery.`
        : `${problem.wrongHint.en} Your explanation has been sent to your teacher to review so we tag the right concept.`,
      bn: isCorrect
        ? `উত্তর সঠিক (${selectedAnswer})! শিক্ষকের যাচাইয়ের পর এটি অগ্রগতিতে যুক্ত হবে।`
        : `${problem.wrongHint.bn} তোমার ব্যাখ্যা শিক্ষকের যাচাইয়ের জন্য পাঠানো হয়েছে।`,
    };
  }
  if (isCorrect) {
    return {
      en: `Nice work — ${selectedAnswer} is right with clear reasoning (${masteryStreak}/2).`,
      bn: `খুব ভালো — ${selectedAnswer} সঠিক উত্তর ও সঠিক যুক্তি (${masteryStreak}/2)।`,
    };
  }
  if (detectedMisconception) {
    return {
      en: `${problem.wrongHint.en} We noted "${detectedMisconception.shortTag.en}" so we can practice it again next session.`,
      bn: `${problem.wrongHint.bn} "${detectedMisconception.shortTag.bn}" ভুলটি মনে রাখা হয়েছে, যাতে পরের সেশনে আবার অনুশীলন করা যায়।`,
    };
  }
  return {
    en: `Not quite — you chose ${selectedAnswer}; the correct answer is ${problem.correctAnswer}. ${problem.workedSolution.en}`,
    bn: `এখনো ঠিক হয়নি — তুমি ${selectedAnswer} দিয়েছ, সঠিক উত্তর ${problem.correctAnswer}। ${problem.workedSolution.bn}`,
  };
}

// ---------- DB helpers ----------

async function getActiveConsent(db: D1DatabaseLike, userId: string): Promise<ConsentRecord | null> {
  const r = await db
    .prepare(`SELECT * FROM consents WHERE user_id = ? AND status = 'active' ORDER BY granted_at DESC LIMIT 1`)
    .bind(userId)
    .first<Record<string, unknown>>();
  if (!r) return null;
  return {
    id: String(r.id),
    userId: String(r.user_id),
    guardianName: r.guardian_name ? String(r.guardian_name) : null,
    guardianPhone: r.guardian_phone ? String(r.guardian_phone) : null,
    guardianRelation: r.guardian_relation ? String(r.guardian_relation) : null,
    purpose: String(r.purpose),
    isMinorConsent: Boolean(Number(r.is_minor_consent)),
    consentVersion: String(r.consent_version),
    status: r.status as 'active' | 'withdrawn',
    grantedAt: String(r.granted_at),
    withdrawnAt: r.withdrawn_at ? String(r.withdrawn_at) : null,
  };
}

async function getAuthUser(req: Request, env: Env): Promise<AuthUser | null> {
  const rawToken = getCookie(req, SESSION_COOKIE_NAME);
  if (!rawToken) return null;
  const hash = await sha256Hex(rawToken);
  const row = await env.DB
    .prepare(`SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`)
    .bind(hash)
    .first<Record<string, unknown>>();
  if (!row) return null;
  if (Date.parse(String(row.expires_at)) < Date.now()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(hash).run();
    return null;
  }
  return mapUser(row);
}

async function getNextRollNumber(db: D1DatabaseLike, batchId: string): Promise<number> {
  const r = await db
    .prepare(`SELECT COALESCE(MAX(roll_number), 0) + 1 AS next_roll FROM users WHERE role = 'student' AND batch_id = ?`)
    .bind(batchId)
    .first<{ next_roll: number }>();
  return Number(r?.next_roll || 1);
}

async function listTaxonomy(db: D1DatabaseLike, topic?: string): Promise<MisconceptionDef[]> {
  const res = topic
    ? await db.prepare('SELECT * FROM misconception_taxonomy WHERE topic = ? ORDER BY id').bind(topic).all()
    : await db.prepare('SELECT * FROM misconception_taxonomy ORDER BY topic, id').all();
  return res.results.map(mapTaxonomy);
}

async function getUserStates(db: D1DatabaseLike, userId: string): Promise<MisconceptionStateRow[]> {
  const res = await db
    .prepare('SELECT * FROM misconception_state WHERE user_id = ? ORDER BY last_seen_at DESC')
    .bind(userId)
    .all();
  return res.results.map(mapMiscState);
}

async function pickNextProblem(db: D1DatabaseLike, user: AuthUser, topicFilter = 'auto') {
  const states = await getUserStates(db, user.id);
  const simulatedNowMs = Date.now() + Math.max(0, user.sessionDay - 1) * 86400000;
  const retiredIds = new Set(states.filter((s) => s.status === 'retired').map((s) => s.misconceptionId));
  const attemptedRes = await db
    .prepare('SELECT DISTINCT problem_id FROM attempts WHERE user_id = ? ORDER BY created_at DESC LIMIT 200')
    .bind(user.id)
    .all<{ problem_id: string }>();
  const attempted = new Set(attemptedRes.results.map((r) => r.problem_id));

  const topicScoped = (s: MisconceptionStateRow) =>
    !topicFilter || topicFilter === 'auto' || s.topic === topicFilter;

  const dueRechecks = states
    .filter((s) => s.status === 'recheck_pending' && topicScoped(s) && s.recheckDueAt && Date.parse(s.recheckDueAt) <= simulatedNowMs)
    .sort((a, b) => Date.parse(a.recheckDueAt!) - Date.parse(b.recheckDueAt!));

  let target: MisconceptionStateRow | null = null;
  let isRecheckDue = false;
  if (dueRechecks.length > 0) {
    target = dueRechecks[0];
    isRecheckDue = true;
  } else {
    const active = states.filter((s) => s.status === 'active' && topicScoped(s));
    if (active.length > 0) {
      active.sort((a, b) => b.failCount - a.failCount || Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt));
      target = active[0];
    }
  }

  if (target) {
    const candidates = await db
      .prepare('SELECT * FROM item_bank WHERE misconception_id = ? LIMIT 80')
      .bind(target.misconceptionId)
      .all();
    const fresh = candidates.results.filter((r) => !attempted.has(String(r.id)));
    const pool = fresh.length > 0 ? fresh : candidates.results;
    if (pool.length > 0) {
      const picked = pool[Math.floor(Math.random() * pool.length)];
      return { problem: mapProblem(picked), focusState: target, isRecheckDue };
    }
  }

  const hasTopic = topicFilter && topicFilter !== 'auto';
  const gen = hasTopic
    ? await db.prepare('SELECT * FROM item_bank WHERE topic = ? LIMIT 150').bind(topicFilter).all()
    : await db.prepare('SELECT * FROM item_bank LIMIT 200').all();
  const nonRetired = gen.results.filter((r) => !retiredIds.has(String(r.misconception_id)));
  const freshGen = nonRetired.filter((r) => !attempted.has(String(r.id)));
  const pool = freshGen.length > 0 ? freshGen : nonRetired.length > 0 ? nonRetired : gen.results;
  const picked = pool[Math.floor(Math.random() * pool.length)];
  return { problem: mapProblem(picked), focusState: null, isRecheckDue: false };
}

async function runAggregation(env: Env, batchId: string) {
  const db = env.DB;
  const taxonomy = await listTaxonomy(db);
  const totalRes = await db
    .prepare(`SELECT COUNT(*) AS c FROM users WHERE role = 'student' AND batch_id = ?`)
    .bind(batchId)
    .first<{ c: number }>();
  const totalStudents = Number(totalRes?.c || 0);

  const statesRes = await db
    .prepare(
      `SELECT ms.misconception_id,
              SUM(CASE WHEN ms.status = 'active' THEN 1 ELSE 0 END) AS active_cnt,
              SUM(CASE WHEN ms.status = 'recheck_pending' THEN 1 ELSE 0 END) AS recheck_cnt,
              SUM(CASE WHEN ms.status = 'retired' THEN 1 ELSE 0 END) AS retired_cnt
       FROM misconception_state ms
       JOIN users u ON u.id = ms.user_id
       WHERE u.role = 'student' AND u.batch_id = ?
       GROUP BY ms.misconception_id`
    )
    .bind(batchId)
    .all<{ misconception_id: string; active_cnt: number; recheck_cnt: number; retired_cnt: number }>();

  const errRes = await db
    .prepare(
      `SELECT COALESCE(override_misconception_id, detected_misconception_id) AS misconception_id,
              COUNT(*) AS err_cnt
       FROM attempts
       WHERE batch_id = ?
         AND ((is_correct = 0 AND review_status IN ('auto','confirmed') AND detected_misconception_id IS NOT NULL)
              OR (review_status = 'overridden' AND override_misconception_id IS NOT NULL))
       GROUP BY COALESCE(override_misconception_id, detected_misconception_id)`
    )
    .bind(batchId)
    .all<{ misconception_id: string; err_cnt: number }>();

  const stateMap = new Map(statesRes.results.map((r) => [r.misconception_id, r]));
  const errMap = new Map(errRes.results.map((r) => [r.misconception_id, Number(r.err_cnt || 0)]));

  const ranked = taxonomy.map((m) => {
    const s = stateMap.get(m.id);
    const activeCnt = Number(s?.active_cnt || 0);
    const recheckCnt = Number(s?.recheck_cnt || 0);
    const retiredCnt = Number(s?.retired_cnt || 0);
    const errCnt = errMap.get(m.id) || 0;
    const sharePct = totalStudents > 0 ? Math.round((activeCnt / totalStudents) * 100) : 0;
    const minutes = activeCnt === 0 ? 0 : sharePct >= 50 ? 18 : sharePct >= 25 ? 12 : 8;
    return { m, activeCnt, recheckCnt, retiredCnt, errCnt, sharePct, minutes };
  });

  await db.batch(
    ranked.map((r) =>
      db
        .prepare(
          `INSERT INTO batch_aggregates (
             batch_id, misconception_id, affected_student_count, recheck_pending_count,
             retired_count, attempt_error_count, total_batch_students, share_pct,
             recommended_minutes, computed_at
           ) VALUES (?,?,?,?,?,?,?,?,?, datetime('now'))
           ON CONFLICT(batch_id, misconception_id) DO UPDATE SET
             affected_student_count = excluded.affected_student_count,
             recheck_pending_count = excluded.recheck_pending_count,
             retired_count = excluded.retired_count,
             attempt_error_count = excluded.attempt_error_count,
             total_batch_students = excluded.total_batch_students,
             share_pct = excluded.share_pct,
             recommended_minutes = excluded.recommended_minutes,
             computed_at = datetime('now')`
        )
        .bind(batchId, r.m.id, r.activeCnt, r.recheckCnt, r.retiredCnt, r.errCnt, totalStudents, r.sharePct, r.minutes)
    )
  );

  ranked.sort((a, b) => b.activeCnt - a.activeCnt || b.errCnt - a.errCnt);
  const top = ranked.filter((r) => r.activeCnt > 0 || r.errCnt > 0).slice(0, 3);
  const plan =
    top.length === 0
      ? {
          title: {
            en: 'No Active Misconceptions Recorded Yet',
            bn: 'এখনো কোনো সক্রিয় ভুল ধারণা নথিবদ্ধ হয়নি',
          },
          blocks: [
            {
              duration: '45 min',
              focus: { en: 'Baseline diagnostic practice', bn: 'বেসলাইন যাচাই অনুশীলন' },
              reason: {
                en: 'Once students submit answers with explanations, tomorrow’s remediation plan builds automatically here.',
                bn: 'শিক্ষার্থীরা যুক্তিসহ উত্তর জমা দিলে কালকের ক্লাস প্ল্যান স্বয়ংক্রিয়ভাবে এখানে তৈরি হবে।',
              },
              misconceptionId: 'none',
            },
          ],
        }
      : {
          title: {
            en: '45-Min Remediation Plan (Aggregated from Stored Attempts)',
            bn: '৪৫ মিনিটের সংশোধন ক্লাস প্ল্যান',
          },
          blocks: top.map((item, idx) => ({
            duration:
              idx === top.length - 1
                ? `${Math.max(8, 45 - top.slice(0, -1).reduce((sum, x) => sum + (x.minutes || 10), 0))} min`
                : `${item.minutes || 12} min`,
            focus: item.m.shortTag,
            reason: {
              en: `${item.activeCnt}/${totalStudents} active (${item.sharePct}%), ${item.errCnt} error attempt(s). Walk through "${item.m.exampleRight}" vs "${item.m.exampleWrong}".`,
              bn: `${totalStudents} জনের মধ্যে ${item.activeCnt} জন সক্রিয় (${item.sharePct}%), ${item.errCnt}টি ভুল প্রচেষ্টা।`,
            },
            misconceptionId: item.m.id,
          })),
        };

  await db
    .prepare(
      `INSERT INTO batch_class_plans (batch_id, plan, computed_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(batch_id) DO UPDATE SET plan = excluded.plan, computed_at = datetime('now')`
    )
    .bind(batchId, JSON.stringify(plan))
    .run();
}

async function listStudentsInBatch(db: D1DatabaseLike, batchId: string) {
  const usersRes = await db
    .prepare(
      `SELECT u.id, u.name, u.name_bn, u.phone, u.roll_number, u.grade, u.batch_id, u.avatar_initials, u.session_day,
              (SELECT COUNT(*) FROM attempts a WHERE a.user_id = u.id) AS total_attempts
       FROM users u
       WHERE u.role = 'student' AND u.batch_id = ?
       ORDER BY (u.roll_number IS NULL) ASC, u.roll_number ASC, u.name ASC`
    )
    .bind(batchId)
    .all<Record<string, unknown>>();

  const statesRes = await db
    .prepare(
      `SELECT ms.user_id, ms.misconception_id, ms.status
       FROM misconception_state ms
       JOIN users u ON u.id = ms.user_id
       WHERE u.batch_id = ?`
    )
    .bind(batchId)
    .all<{ user_id: string; misconception_id: string; status: string }>();

  const byUser = new Map<string, { active: string[]; recheck: string[]; retired: string[] }>();
  for (const s of statesRes.results) {
    const b = byUser.get(s.user_id) || { active: [], recheck: [], retired: [] };
    if (s.status === 'active') b.active.push(s.misconception_id);
    else if (s.status === 'recheck_pending') b.recheck.push(s.misconception_id);
    else if (s.status === 'retired') b.retired.push(s.misconception_id);
    byUser.set(s.user_id, b);
  }

  const real = usersRes.results.map((u) => {
    const b = byUser.get(String(u.id)) || { active: [], recheck: [], retired: [] };
    return {
      id: String(u.id),
      name: String(u.name),
      nameBn: String(u.name_bn),
      phone: String(u.phone),
      rollNumber: u.roll_number !== null && u.roll_number !== undefined ? Number(u.roll_number) : null,
      grade: String(u.grade || ''),
      batch: String(u.batch_id),
      batchId: String(u.batch_id),
      avatarInitials: String(u.avatar_initials || ''),
      sessionDay: Number(u.session_day || 1),
      activeMisconceptions: b.active,
      recheckPending: b.recheck,
      retiredMisconceptions: b.retired,
      totalAttempts: Number(u.total_attempts || 0),
      isRosterOnly: false,
    };
  });

  const rosterRes = await db
    .prepare(
      `SELECT id, batch_id, roll_number, name, name_bn, avatar_initials, grade, details
       FROM class_roster_entries WHERE batch_id = ? ORDER BY roll_number ASC, name ASC`
    )
    .bind(batchId)
    .all<Record<string, unknown>>();

  const roster = rosterRes.results.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    nameBn: String(r.name_bn),
    phone: 'Not registered',
    rollNumber: Number(r.roll_number),
    grade: String(r.grade || 'Class 10 · Madhyamik'),
    batch: String(r.batch_id),
    batchId: String(r.batch_id),
    avatarInitials: String(r.avatar_initials || ''),
    sessionDay: 1,
    activeMisconceptions: [],
    recheckPending: [],
    retiredMisconceptions: [],
    totalAttempts: 0,
    isRosterOnly: true,
    details: String(r.details || ''),
  }));

  return [...real, ...roster];
}

async function getTeacherBatchView(env: Env, batchId: string) {
  const db = env.DB;
  const batchRow = await db.prepare('SELECT name FROM batches WHERE id = ?').bind(batchId).first<{ name: string }>();
  const batchName = batchRow?.name || batchId;
  const syl = await db
    .prepare('SELECT filename, summary, uploaded_at FROM syllabus_files WHERE batch_id = ? ORDER BY uploaded_at DESC LIMIT 1')
    .bind(batchId)
    .first<{ filename: string; summary: string; uploaded_at: string }>();
  const students = await listStudentsInBatch(db, batchId);
  const taxonomy = await listTaxonomy(db);
  const taxMap = new Map(taxonomy.map((m) => [m.id, m]));

  const aggCheck = await db.prepare('SELECT COUNT(*) AS c FROM batch_aggregates WHERE batch_id = ?').bind(batchId).first<{ c: number }>();
  if ((aggCheck?.c || 0) === 0) await runAggregation(env, batchId);

  const aggRes = await db
    .prepare('SELECT * FROM batch_aggregates WHERE batch_id = ? ORDER BY affected_student_count DESC, attempt_error_count DESC, misconception_id ASC')
    .bind(batchId)
    .all<Record<string, unknown>>();
  const planRes = await db.prepare('SELECT plan, computed_at FROM batch_class_plans WHERE batch_id = ?').bind(batchId).first<{ plan: string; computed_at: string }>();
  const pendingRes = await db
    .prepare(`SELECT COUNT(*) AS c FROM attempts WHERE batch_id = ? AND needs_teacher_review = 1 AND review_status = 'pending'`)
    .bind(batchId)
    .first<{ c: number }>();

  const clusters = aggRes.results
    .map((r) => {
      const m = taxMap.get(String(r.misconception_id));
      if (!m) return null;
      return {
        misconception: m,
        studentCount: Number(r.affected_student_count || 0),
        recheckPendingCount: Number(r.recheck_pending_count || 0),
        retiredCount: Number(r.retired_count || 0),
        attemptErrorCount: Number(r.attempt_error_count || 0),
        sharePct: Number(r.share_pct || 0),
        recommendedMinutes: Number(r.recommended_minutes || 0),
        activeStudents: students.filter((s) => s.activeMisconceptions.includes(m.id)).map((s) => s.name),
        retiredStudents: students.filter((s) => s.retiredMisconceptions.includes(m.id)).map((s) => s.name),
      };
    })
    .filter(Boolean);

  return {
    batchSpace: batchId,
    batchName,
    batchSize: students.length,
    memoryMode: env.GENIFFY_API_KEY?.trim() ? 'live' : 'preview',
    syllabus: syl
      ? { loaded: true, filename: syl.filename, summary: syl.summary, uploadedAt: syl.uploaded_at }
      : { loaded: false, filename: null, summary: '', uploadedAt: null },
    clusters,
    tomorrowPlan: planRes ? parseJson(planRes.plan, null) : null,
    lastAggregatedAt: planRes?.computed_at || null,
    pendingReviewCount: Number(pendingRes?.c || 0),
    recentStudents: students,
  };
}

async function composeSession(env: Env, user: AuthUser, topic = 'auto', opts?: { forceRecall?: boolean; skipRecall?: boolean; cachedBriefing?: string; cachedSyllabus?: string }) {
  const db = env.DB;
  const states = await getUserStates(db, user.id);
  const taxonomy = await listTaxonomy(db);
  const taxMap = new Map(taxonomy.map((m) => [m.id, m]));
  const totalRes = await db.prepare('SELECT COUNT(*) AS c FROM attempts WHERE user_id = ?').bind(user.id).first<{ c: number }>();
  const consent = await getActiveConsent(db, user.id);
  const { problem, focusState, isRecheckDue } = await pickNextProblem(db, user, topic);
  const effectiveTopic = topic && topic !== 'auto' ? topic : problem.topic;

  let briefingText = opts?.cachedBriefing ?? '';
  if (!opts?.skipRecall) {
    const r = await recall(env, user.id, effectiveTopic, { forceRefresh: opts?.forceRecall });
    briefingText = r.text;
  }
  const syllabusContext = opts?.cachedSyllabus ?? (await getBatchSyllabusContext(env, user.batchId, effectiveTopic));
  const sylRow = await db.prepare('SELECT filename FROM syllabus_files WHERE batch_id = ? ORDER BY uploaded_at DESC LIMIT 1').bind(user.batchId).first<{ filename: string }>();

  const activeMisconception = focusState ? taxMap.get(focusState.misconceptionId) || null : null;
  const activeIds = states.filter((s) => s.status === 'active').map((s) => s.misconceptionId);
  const recheckIds = states.filter((s) => s.status === 'recheck_pending').map((s) => s.misconceptionId);
  const retiredIds = states.filter((s) => s.status === 'retired').map((s) => s.misconceptionId);
  const streakByMisconception: Record<string, number> = {};
  for (const s of states) streakByMisconception[s.misconceptionId] = s.streak;

  const openingMessage = buildOpeningMessage({
    studentName: user.name,
    studentNameBn: user.nameBn,
    sessionDay: user.sessionDay,
    activeMisconception,
    isRecheckDue,
    recheckStage: focusState?.recheckStage || 0,
    retiredCount: retiredIds.length,
    problem,
    streak: focusState?.streak || 0,
  });

  const promptPreview = [
    buildStaticSystemPrompt(),
    '',
    buildDelimitedUserContext({ studentName: user.name, briefingText, syllabusContext }),
  ].join('\n');

  return {
    student: {
      id: user.id,
      name: user.name,
      nameBn: user.nameBn,
      grade: user.grade,
      gradeBn: user.gradeBn,
      batch: user.batchId,
      targetExam: user.targetExam,
      avatarInitials: user.avatarInitials,
      isMinor: user.isMinor,
      spaceName: user.geniffySpace,
      activeMisconceptions: activeIds,
      recheckPendingMisconceptions: recheckIds,
      masteredMisconceptions: retiredIds,
      streakByMisconception,
      totalAttempts: Number(totalRes?.c || 0),
      sessionDay: user.sessionDay,
    },
    consent,
    memoryMode: env.GENIFFY_API_KEY?.trim() ? 'live' : 'preview',
    llmMode: env.GEMINI_API_KEY?.trim() ? 'gemini' : env.OPENAI_API_KEY?.trim() ? 'openai' : 'adaptive-engine',
    currentProblem: problem,
    activeMisconception,
    isRecheckDue,
    recheckStage: focusState?.recheckStage || 0,
    masteredList: retiredIds.map((id) => taxMap.get(id)).filter(Boolean),
    briefingText,
    openingMessage,
    systemPromptPreview: promptPreview,
    demoSteps: user.demoSteps,
    syllabusLoaded: Boolean(sylRow),
    syllabusFilename: sylRow?.filename || null,
    lastUpdated: new Date().toISOString(),
  };
}

// ---------- Main Fetch Router ----------

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const p = url.pathname;
    const method = request.method.toUpperCase();

    if (!p.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    try {
      await ensureSeeded(env.DB);
      const otpSecret = env.OTP_HMAC_SECRET?.trim() || 'smriti-worker-otp-secret-v1';
      const allowDevEcho = env.OTP_DEV_ECHO === 'true';

      // Public endpoints
      if (method === 'GET' && p === '/api/health') {
        return json({
          ok: true,
          memoryMode: env.GENIFFY_API_KEY?.trim() ? 'live' : 'preview',
          llmMode: env.GEMINI_API_KEY?.trim() ? 'gemini' : env.OPENAI_API_KEY?.trim() ? 'openai' : 'adaptive-engine',
          itemBankCounts: getItemBankSummary(),
        });
      }

      if (method === 'GET' && p === '/api/legal/dpdp') {
        return json({
          dataFiduciary: env.DATA_FIDUCIARY_NAME || 'PENDING_COUNSEL_CONFIRMATION',
          retentionDays: Number(env.DATA_RETENTION_DAYS || 365),
          counselReviewStatus: env.COUNSEL_REVIEW_STATUS || 'pending',
          minorConsentRequiredUnderAge: 18,
          withdrawalTriggersForgetSpace: true,
        });
      }

      if (method === 'GET' && p === '/api/batches') {
        const res = await env.DB.prepare('SELECT id, name, board FROM batches ORDER BY created_at ASC, name ASC').all();
        return json({ batches: res.results });
      }

      // Auth: signup
      if (method === 'POST' && p === '/api/auth/signup') {
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        const name = String(body.name || '').trim();
        const phone = normalizePhone(String(body.phone || ''));
        const role: 'student' | 'teacher' = body.role === 'teacher' ? 'teacher' : 'student';
        const grade = String(body.grade || (role === 'teacher' ? 'Maths Teacher' : 'Class 10 · Madhyamik')).trim();
        const isMinor = role === 'student' ? body.isMinor !== false : false;
        let batchId = String(body.batchId || DEFAULT_BATCH_ID).trim();
        const newBatchName = String(body.newBatchName || '').trim();

        if (!name || phone.length < 8) return json({ error: 'Name and valid phone number are required.' }, 400);

        if (role === 'teacher' && newBatchName) {
          const slug = newBatchName.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 28);
          batchId = `batch_${slug || randomHex(3)}`;
          await env.DB.prepare(`INSERT OR IGNORE INTO batches (id, name, board) VALUES (?, ?, 'WBBSE Madhyamik')`).bind(batchId, newBatchName).run();
        } else {
          const b = await env.DB.prepare('SELECT id FROM batches WHERE id = ?').bind(batchId).first();
          if (!b) return json({ error: 'Selected class does not exist.' }, 400);
        }

        const existing = await env.DB.prepare('SELECT id, phone_verified FROM users WHERE phone = ?').bind(phone).first<{ id: string; phone_verified: number }>();
        if (existing && Number(existing.phone_verified) === 1) {
          return json({ error: 'An account with this phone number already exists. Please sign in.' }, 409);
        }
        if (existing) {
          await env.DB
            .prepare(`UPDATE users SET role=?, name=?, name_bn=?, grade=?, batch_id=?, is_minor=?, geniffy_space=? WHERE id=?`)
            .bind(role, name, String(body.nameBn || name), grade, batchId, isMinor ? 1 : 0, role === 'student' ? `student_${existing.id}` : batchId, existing.id)
            .run();
        } else {
          const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 28);
          const id = `${slug || role}_${randomHex(3)}`;
          const initials = name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || (role === 'teacher' ? 'TR' : 'ST');
          const roll = role === 'student' ? await getNextRollNumber(env.DB, batchId) : null;
          await env.DB
            .prepare(
              `INSERT INTO users (id, phone, role, name, name_bn, grade, grade_bn, batch_id, target_exam, avatar_initials, roll_number, is_minor, phone_verified, geniffy_space)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0,?)`
            )
            .bind(id, phone, role, name, String(body.nameBn || name), grade, role === 'teacher' ? 'গণিত শিক্ষক' : 'দশম শ্রেণি · মাধ্যমিক', batchId, role === 'teacher' ? 'WBBSE Madhyamik' : 'Madhyamik', initials, roll, isMinor ? 1 : 0, role === 'student' ? `student_${id}` : batchId)
            .run();
        }

        const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
        const codeHash = await hmacHex(otpSecret, `${phone}:${code}`);
        const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000).toISOString();
        await env.DB.prepare('INSERT INTO otp_challenges (phone, code_hash, expires_at) VALUES (?,?,?)').bind(phone, codeHash, expiresAt).run();
        await runAggregation(env, batchId).catch(() => {});
        return json({ sent: true, expiresInSeconds: OTP_TTL_MINUTES * 60, phone, batchId, ...(allowDevEcho ? { devOtp: code } : {}) }, 201);
      }

      // Auth: request OTP
      if (method === 'POST' && p === '/api/auth/request-otp') {
        const body = (await request.json().catch(() => ({}))) as { phone?: string };
        const phone = normalizePhone(String(body.phone || ''));
        if (phone.length < 8) return json({ error: 'Valid phone number is required.' }, 400);
        const existing = await env.DB.prepare('SELECT id FROM users WHERE phone = ?').bind(phone).first();
        if (!existing) return json({ sent: true, expiresInSeconds: OTP_TTL_MINUTES * 60 });
        const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
        const codeHash = await hmacHex(otpSecret, `${phone}:${code}`);
        const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000).toISOString();
        await env.DB.prepare('INSERT INTO otp_challenges (phone, code_hash, expires_at) VALUES (?,?,?)').bind(phone, codeHash, expiresAt).run();
        return json({ sent: true, expiresInSeconds: OTP_TTL_MINUTES * 60, ...(allowDevEcho ? { devOtp: code } : {}) });
      }

      // Auth: verify OTP
      if (method === 'POST' && p === '/api/auth/verify-otp') {
        const body = (await request.json().catch(() => ({}))) as { phone?: string; code?: string };
        const phone = normalizePhone(String(body.phone || ''));
        const code = String(body.code || '').trim();
        if (!phone || !/^\d{6}$/.test(code)) return json({ error: 'Invalid phone or 6-digit code.' }, 401);

        const ch = await env.DB
          .prepare('SELECT * FROM otp_challenges WHERE phone = ? ORDER BY created_at DESC, id DESC LIMIT 1')
          .bind(phone)
          .first<{ id: number; code_hash: string; attempts: number; expires_at: string; consumed_at: string | null }>();
        if (!ch || ch.consumed_at) return json({ error: 'Code expired or not found. Request a new code.' }, 401);
        if (Date.parse(ch.expires_at) < Date.now()) return json({ error: 'Code expired. Request a new code.' }, 401);
        if (ch.attempts >= OTP_MAX_ATTEMPTS) return json({ error: 'Too many failed attempts.' }, 401);

        const expected = await hmacHex(otpSecret, `${phone}:${code}`);
        if (expected !== ch.code_hash) {
          await env.DB.prepare('UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ?').bind(ch.id).run();
          return json({ error: 'Incorrect verification code.' }, 401);
        }

        await env.DB.prepare(`UPDATE otp_challenges SET consumed_at = datetime('now') WHERE id = ?`).bind(ch.id).run();
        const uRow = await env.DB
          .prepare(`UPDATE users SET phone_verified = 1, last_login_at = datetime('now') WHERE phone = ? RETURNING *`)
          .bind(phone)
          .first<Record<string, unknown>>();
        if (!uRow) return json({ error: 'Account not found.' }, 401);

        const user = mapUser(uRow);
        const rawToken = randomHex(32);
        const tokenHash = await sha256Hex(rawToken);
        const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 3600 * 1000).toISOString();
        await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?,?,?)').bind(tokenHash, user.id, expiresAt).run();
        const consent = await getActiveConsent(env.DB, user.id);
        return json({ user, consent }, 200, { 'Set-Cookie': makeSessionCookie(rawToken) });
      }

      if (method === 'POST' && p === '/api/auth/logout') {
        const rawToken = getCookie(request, SESSION_COOKIE_NAME);
        if (rawToken) {
          await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256Hex(rawToken)).run();
        }
        return json({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie() });
      }

      // Everything below requires valid session cookie
      const user = await getAuthUser(request, env);
      if (!user) return json({ error: 'Authentication required. Please sign in.' }, 401);

      if (method === 'GET' && p === '/api/auth/me') {
        return json({ user, consent: await getActiveConsent(env.DB, user.id) });
      }

      // Consent routes
      if (method === 'GET' && p === '/api/consent') {
        return json({ consent: await getActiveConsent(env.DB, user.id), isMinor: user.isMinor });
      }
      if (method === 'POST' && p === '/api/consent') {
        const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
        if (body.studentId && String(body.studentId) !== user.id) return json({ error: 'Forbidden' }, 403);
        if (user.isMinor && (!String(body.guardianName || '').trim() || !String(body.guardianPhone || '').trim())) {
          return json({ error: 'Guardian name and phone are required for under-18 parental consent.' }, 400);
        }
        const id = `cns_${randomHex(8)}`;
        const purpose = String(body.purpose || 'Adaptive mathematics tutoring, misconception tracking, and batch-level remediation planning.');
        await env.DB
          .prepare(`INSERT INTO consents (id, user_id, guardian_name, guardian_phone, guardian_relation, purpose, is_minor_consent, status) VALUES (?,?,?,?,?,?,?,'active')`)
          .bind(id, user.id, user.isMinor ? String(body.guardianName).trim() : null, user.isMinor ? String(body.guardianPhone).trim() : null, user.isMinor ? String(body.guardianRelation || 'parent').trim() : null, purpose, user.isMinor ? 1 : 0)
          .run();
        return json({ consent: await getActiveConsent(env.DB, user.id) }, 201);
      }
      if ((method === 'DELETE' && p === '/api/consent') || (method === 'POST' && p === '/api/consent/withdraw')) {
        await env.DB.prepare(`UPDATE consents SET status = 'withdrawn', withdrawn_at = datetime('now') WHERE user_id = ? AND status = 'active'`).bind(user.id).run();
        const forgetReq = await forgetSpace(env, user.id);
        await env.DB.batch([
          env.DB.prepare('DELETE FROM misconception_state WHERE user_id = ?').bind(user.id),
          env.DB.prepare('DELETE FROM attempts WHERE user_id = ?').bind(user.id),
          env.DB.prepare('UPDATE users SET session_day = 1, demo_saved = 0, demo_returned = 0, demo_retrieved = 0, demo_continued = 0 WHERE id = ?').bind(user.id),
        ]);
        return json({ ok: true, status: 'withdrawn', forgetRequestId: forgetReq });
      }

      // Student session routes
      if (method === 'GET' && p === '/api/session') {
        if (user.role !== 'student') return json({ error: 'Forbidden' }, 403);
        return json(await composeSession(env, user, url.searchParams.get('topic') || 'auto'));
      }
      if (method === 'POST' && p === '/api/session/return') {
        if (user.role !== 'student') return json({ error: 'Forbidden' }, 403);
        const body = (await request.json().catch(() => ({}))) as { topic?: string; days?: number };
        const days = Math.max(1, Math.min(14, Number(body.days || 3)));
        const r = await env.DB
          .prepare('UPDATE users SET session_day = session_day + ?, demo_returned = 1 WHERE id = ? RETURNING session_day')
          .bind(days, user.id)
          .first<{ session_day: number }>();
        user.sessionDay = Number(r?.session_day || user.sessionDay + days);
        user.demoSteps.returned = true;
        return json(await composeSession(env, user, body.topic || 'auto', { forceRecall: true }));
      }
      if (method === 'POST' && p === '/api/session/reset') {
        if (user.role !== 'student') return json({ error: 'Forbidden' }, 403);
        await forgetSpace(env, user.id);
        await env.DB.batch([
          env.DB.prepare('DELETE FROM misconception_state WHERE user_id = ?').bind(user.id),
          env.DB.prepare('DELETE FROM attempts WHERE user_id = ?').bind(user.id),
          env.DB.prepare('UPDATE users SET session_day = 1, demo_saved = 0, demo_returned = 0, demo_retrieved = 0, demo_continued = 0 WHERE id = ?').bind(user.id),
        ]);
        user.sessionDay = 1;
        user.demoSteps = { saved: false, returned: false, retrieved: false, continued: false };
        return json(await composeSession(env, user, 'auto', { forceRecall: true }));
      }

      // Attempt submission (consent gated + exact ID correction + past saidAt clamp!)
      if (method === 'POST' && p === '/api/attempt') {
        if (user.role !== 'student') return json({ error: 'Forbidden' }, 403);
        const body = (await request.json().catch(() => ({}))) as {
          studentId?: string;
          problemId?: string;
          selectedAnswer?: string;
          reasoning?: string;
          language?: Language;
        };
        if (body.studentId && body.studentId !== user.id) return json({ error: 'Forbidden: cannot access another student account.' }, 403);
        const consent = await getActiveConsent(env.DB, user.id);
        if (!consent || (user.isMinor && !consent.isMinorConsent)) {
          return json({ error: 'Parental/guardian consent is required before saving attempts.', code: 'CONSENT_REQUIRED', isMinor: user.isMinor }, 403);
        }
        const probRow = await env.DB.prepare('SELECT * FROM item_bank WHERE id = ?').bind(String(body.problemId || '')).first<Record<string, unknown>>();
        if (!probRow) return json({ error: 'Problem not found.' }, 404);
        const problem = mapProblem(probRow);
        const selectedAnswer = String(body.selectedAnswer || '');
        const cleanReasoning = String(body.reasoning || '').trim();
        const isCorrect = selectedAnswer === problem.correctAnswer;
        const topicTax = await listTaxonomy(env.DB, problem.topic);
        const analysis = analyzeReasoning(problem, selectedAnswer, isCorrect, cleanReasoning, topicTax);

        const chosenOpt = problem.options.find((o) => o.value === selectedAnswer);
        const triggeredMiscId = !isCorrect
          ? analysis.tag !== 'correct_concept' && analysis.tag !== 'unclear'
            ? analysis.tag
            : chosenOpt?.triggersMisconception || problem.misconceptionId
          : null;
        const detectedMisc = triggeredMiscId ? topicTax.find((m) => m.id === triggeredMiscId) || null : null;

        const recalled = await recall(env, user.id, problem.topic);
        const syllabusCtx = await getBatchSyllabusContext(env, user.batchId, problem.topic);
        const simulatedNowMs = Date.now() + Math.max(0, user.sessionDay - 1) * 86400000;
        const todayStr = new Date(simulatedNowMs).toISOString().slice(0, 10);

        let savedMemory: { id: string; sourceId: string; memoryId: number | null; requestId: string } | null = null;
        if (!analysis.needsTeacherReview) {
          const msg = isCorrect
            ? `On ${todayStr} (${problem.topicLabel.en}, Day ${user.sessionDay}): Solved "${problem.expression}" correctly with concept-matched reasoning: "${cleanReasoning}".`
            : `On ${todayStr} (${problem.topicLabel.en}, Day ${user.sessionDay}): Got "${problem.expression}" wrong (${selectedAnswer} vs ${problem.correctAnswer}). Reasoning: "${cleanReasoning}". Misconception: ${detectedMisc?.id || problem.misconceptionId}.`;
          savedMemory = await remember(env, user.id, msg, {
            topic: problem.topic,
            misconceptionId: isCorrect ? problem.misconceptionId : triggeredMiscId || problem.misconceptionId,
            kind: isCorrect ? 'attempt' : 'misconception',
            title: `${problem.topicLabel.en} attempt · Day ${user.sessionDay}`,
            saidAtMs: simulatedNowMs,
          });
        }

        let masteryStatus = 'active';
        let masteryStreak = 0;
        let recheckStage = 0;
        let masteredNow = false;
        let correctionEvent: { oldMemoryId: string; newSourceId: string | null; requestId: string; correctedExact: boolean } | null = null;

        if (!analysis.needsTeacherReview) {
          if (!isCorrect && triggeredMiscId) {
            await env.DB
              .prepare(
                `INSERT INTO misconception_state (user_id, misconception_id, topic, status, streak, fail_count, recheck_stage, recheck_due_at, geniffy_source_id, geniffy_memory_id, last_seen_at, updated_at)
                 VALUES (?,?,?,'active',0,1,0,NULL,?,?,?, datetime('now'))
                 ON CONFLICT(user_id, misconception_id) DO UPDATE SET
                   status='active', streak=0, fail_count=fail_count+1, recheck_stage=0, recheck_due_at=NULL,
                   geniffy_source_id=COALESCE(excluded.geniffy_source_id, geniffy_source_id),
                   geniffy_memory_id=COALESCE(excluded.geniffy_memory_id, geniffy_memory_id),
                   last_seen_at=excluded.last_seen_at, updated_at=datetime('now')`
              )
              .bind(user.id, triggeredMiscId, problem.topic, savedMemory?.sourceId || null, savedMemory?.memoryId ?? null, new Date(simulatedNowMs).toISOString())
              .run();
            await env.DB.prepare('UPDATE users SET demo_saved = 1 WHERE id = ?').bind(user.id).run();
            user.demoSteps.saved = true;
          } else if (isCorrect && analysis.isCorrectConcept) {
            const ex = await env.DB
              .prepare('SELECT * FROM misconception_state WHERE user_id = ? AND misconception_id = ?')
              .bind(user.id, problem.misconceptionId)
              .first<Record<string, unknown>>();
            if (ex) {
              const cur = mapMiscState(ex);
              let nextStatus = cur.status;
              let nextStreak = cur.streak + 1;
              let nextStage = cur.recheckStage;
              let nextDue = cur.recheckDueAt;
              let retiredNow = false;
              if (cur.status === 'active' && nextStreak >= 2) {
                nextStatus = 'recheck_pending';
                nextStage = 3;
                nextDue = new Date(simulatedNowMs + 3 * 86400000).toISOString();
              } else if (cur.status === 'recheck_pending' && cur.recheckDueAt && Date.parse(cur.recheckDueAt) <= simulatedNowMs) {
                if (cur.recheckStage === 3) {
                  nextStage = 7;
                  nextDue = new Date(simulatedNowMs + 7 * 86400000).toISOString();
                } else if (cur.recheckStage === 7) {
                  nextStatus = 'retired';
                  nextDue = null;
                  retiredNow = true;
                }
              }
              await env.DB
                .prepare(`UPDATE misconception_state SET status=?, streak=?, recheck_stage=?, recheck_due_at=?, last_seen_at=?, updated_at=datetime('now') WHERE user_id=? AND misconception_id=?`)
                .bind(nextStatus, nextStreak, nextStage, nextDue, new Date(simulatedNowMs).toISOString(), user.id, problem.misconceptionId)
                .run();
              masteryStatus = nextStatus;
              masteryStreak = nextStreak;
              recheckStage = nextStage;
              if (retiredNow) {
                masteredNow = true;
                await env.DB.prepare('UPDATE users SET demo_continued = 1 WHERE id = ?').bind(user.id).run();
                user.demoSteps.continued = true;
                const corr = await correctMisconception(env, {
                  userId: user.id,
                  misconceptionId: problem.misconceptionId,
                  topic: problem.topic,
                  newText: `RETIRED on ${todayStr} (Day ${user.sessionDay}): ${user.name} mastered "${problem.misconceptionId}" after 2 concept-matched answers plus 3-day and 7-day check-ins.`,
                  targetMemoryId: cur.geniffyMemoryId,
                  targetSourceId: cur.geniffySourceId,
                });
                correctionEvent = { oldMemoryId: corr.oldMemoryId, newSourceId: corr.newSourceId, requestId: corr.requestId, correctedExact: corr.correctedExact };
              }
            }
          }
        }

        const attemptId = `att_${randomHex(8)}`;
        await env.DB
          .prepare(
            `INSERT INTO attempts (
               id, user_id, batch_id, problem_id, topic, selected_answer, is_correct,
               reasoning, detected_misconception_id, reasoning_tag, reasoning_is_correct_concept,
               reasoning_confidence, reasoning_provider, reasoning_rationale,
               needs_teacher_review, review_status, geniffy_source_id, geniffy_memory_id, session_day
             ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
          )
          .bind(
            attemptId, user.id, user.batchId, problem.id, problem.topic, selectedAnswer, isCorrect ? 1 : 0,
            cleanReasoning, triggeredMiscId, analysis.tag, analysis.isCorrectConcept ? 1 : 0,
            analysis.confidence, analysis.provider, analysis.rationale,
            analysis.needsTeacherReview ? 1 : 0, analysis.needsTeacherReview ? 'pending' : 'auto',
            savedMemory?.sourceId || null, savedMemory?.memoryId ?? null, user.sessionDay
          )
          .run();

        await runAggregation(env, user.batchId).catch(() => {});
        const feedbackMessage = buildFeedback({ problem, selectedAnswer, isCorrect, detectedMisconception: detectedMisc, masteryStatus, masteryStreak, recheckStage, queuedForReview: analysis.needsTeacherReview });
        const nextState = await composeSession(env, user, 'auto', { skipRecall: true, cachedBriefing: recalled.text, cachedSyllabus: syllabusCtx });
        return json({ attemptId, isCorrect, detectedMisconception: detectedMisc, reasoningAnalysis: analysis, queuedForReview: analysis.needsTeacherReview, masteredNow, masteryStatus, masteryStreak, recheckStage, feedbackMessage, workedSolution: problem.workedSolution, savedMemory, correctionEvent, state: nextState });
      }

      // Student memory routes
      if (method === 'GET' && p === '/api/memory') {
        if (user.role !== 'student') return json({ error: 'Forbidden' }, 403);
        const cue = url.searchParams.get('cue') || 'math misconceptions and progress';
        const [b, ctx, sylCtx] = await Promise.all([recall(env, user.id, cue), getMemoryInspector(env, user.id, cue), getBatchSyllabusContext(env, user.batchId, cue)]);
        return json({ spaceName: user.geniffySpace, memoryMode: env.GENIFFY_API_KEY?.trim() ? 'live' : 'preview', briefing: b.text, contextText: ctx.contextText, items: ctx.items, batchSyllabusContext: sylCtx, logs: [] });
      }
      if (method === 'DELETE' && p === '/api/memory') {
        if (user.role !== 'student') return json({ error: 'Forbidden' }, 403);
        await forgetSpace(env, user.id);
        await env.DB.batch([
          env.DB.prepare('DELETE FROM misconception_state WHERE user_id = ?').bind(user.id),
          env.DB.prepare('DELETE FROM attempts WHERE user_id = ?').bind(user.id),
          env.DB.prepare('UPDATE users SET session_day = 1, demo_saved = 0, demo_returned = 0, demo_retrieved = 0, demo_continued = 0 WHERE id = ?').bind(user.id),
        ]);
        user.sessionDay = 1;
        user.demoSteps = { saved: false, returned: false, retrieved: false, continued: false };
        return json({ ok: true, state: await composeSession(env, user, 'auto', { forceRecall: true }) });
      }

      // IDOR guards for legacy parameterized paths
      const memMatch = p.match(/^\/api\/memory\/([^/]+)$/);
      if (memMatch) {
        const targetId = decodeURIComponent(memMatch[1]);
        if (user.id !== targetId) return json({ error: 'Forbidden: cannot access another student memory space.' }, 403);
        return json({ error: 'Use /api/memory without studentId in path.' }, 400);
      }

      // ---------- Teacher-only routes ----------
      if (p.startsWith('/api/teacher/') || p.startsWith('/api/syllabus/') || p === '/api/students') {
        if (user.role !== 'teacher') return json({ error: 'Forbidden: requires role teacher' }, 403);
      }

      if (method === 'GET' && p === '/api/students') {
        return json({ students: await listStudentsInBatch(env.DB, user.batchId), memoryMode: env.GENIFFY_API_KEY?.trim() ? 'live' : 'preview', llmMode: 'adaptive-engine' });
      }

      if (method === 'GET' && p === '/api/teacher/batch') {
        const requestedBatch = url.searchParams.get('batchId') || user.batchId;
        if (requestedBatch !== user.batchId) return json({ error: 'Forbidden: cross-batch access denied.' }, 403);
        return json(await getTeacherBatchView(env, user.batchId));
      }

      if (method === 'POST' && p === '/api/teacher/aggregate') {
        await runAggregation(env, user.batchId);
        return json({ ok: true, view: await getTeacherBatchView(env, user.batchId) });
      }

      const profMatch = p.match(/^\/api\/teacher\/students\/([^/]+)\/profile$/);
      if (method === 'GET' && profMatch) {
        const targetId = decodeURIComponent(profMatch[1]);
        if (targetId.startsWith('roster_')) {
          const r = await env.DB
            .prepare(`SELECT r.*, b.name AS batch_name FROM class_roster_entries r JOIN batches b ON b.id = r.batch_id WHERE r.id = ?`)
            .bind(targetId)
            .first<Record<string, unknown>>();
          if (!r) return json({ error: 'Student not found.' }, 404);
          if (String(r.batch_id) !== user.batchId) return json({ error: 'Forbidden: cross-class access denied.' }, 403);
          return json({
            student: {
              id: String(r.id), name: String(r.name), nameBn: String(r.name_bn),
              phone: 'Class list entry (no login account)', rollNumber: Number(r.roll_number),
              grade: String(r.grade), gradeBn: 'দশম শ্রেণি · মাধ্যমিক', batchId: String(r.batch_id),
              batchName: String(r.batch_name), targetExam: 'Madhyamik', avatarInitials: String(r.avatar_initials),
              isMinor: true, sessionDay: 1, joinedAt: String(r.created_at), isRosterOnly: true, details: String(r.details || ''),
            },
            states: [], attempts: [], memorySummary: String(r.details || ''), memoryContextText: '', memoryItems: [],
          });
        }
        const stu = await env.DB
          .prepare(`SELECT u.*, b.name AS batch_name FROM users u JOIN batches b ON b.id = u.batch_id WHERE u.id = ? AND u.role = 'student'`)
          .bind(targetId)
          .first<Record<string, unknown>>();
        if (!stu) return json({ error: 'Student not found.' }, 404);
        if (String(stu.batch_id) !== user.batchId) return json({ error: 'Forbidden: cross-class access denied.' }, 403);
        const [states, attRes, b, ctx] = await Promise.all([
          getUserStates(env.DB, targetId),
          env.DB
            .prepare(`SELECT a.*, ib.expression, ib.prompt, ib.correct_answer FROM attempts a JOIN item_bank ib ON ib.id = a.problem_id WHERE a.user_id = ? ORDER BY a.created_at DESC LIMIT 100`)
            .bind(targetId)
            .all<Record<string, unknown>>(),
          recall(env, targetId, 'math misconceptions, reasoning, and progress', { forceRefresh: true }),
          getMemoryInspector(env, targetId, 'All student attempts, explanations, mistakes, and mastery history'),
        ]);
        return json({
          student: {
            id: String(stu.id), name: String(stu.name), nameBn: String(stu.name_bn),
            phone: String(stu.phone), rollNumber: stu.roll_number !== null ? Number(stu.roll_number) : null,
            grade: String(stu.grade), gradeBn: String(stu.grade_bn), batchId: String(stu.batch_id),
            batchName: String(stu.batch_name), targetExam: String(stu.target_exam),
            avatarInitials: String(stu.avatar_initials), isMinor: Boolean(Number(stu.is_minor)),
            sessionDay: Number(stu.session_day || 1), joinedAt: String(stu.created_at),
          },
          states,
          attempts: attRes.results.map((r) => ({
            id: String(r.id), problemId: String(r.problem_id), expression: String(r.expression),
            prompt: parseJson(r.prompt, { en: '', bn: '' }), correctAnswer: String(r.correct_answer),
            topic: String(r.topic), selectedAnswer: String(r.selected_answer), isCorrect: Boolean(Number(r.is_correct)),
            reasoning: String(r.reasoning), misconceptionId: r.override_misconception_id ? String(r.override_misconception_id) : r.detected_misconception_id ? String(r.detected_misconception_id) : null,
            reasoningTag: String(r.reasoning_tag), reasoningConfidence: Number(r.reasoning_confidence || 0),
            reviewStatus: String(r.review_status), sessionDay: Number(r.session_day || 1), createdAt: String(r.created_at),
          })),
          memorySummary: b.text,
          memoryContextText: ctx.contextText,
          memoryItems: ctx.items,
        });
      }

      if (method === 'GET' && p === '/api/teacher/review-queue') {
        const res = await env.DB
          .prepare(
            `SELECT a.id, u.name AS student_name, u.name_bn AS student_name_bn, a.problem_id, ib.expression,
                    a.topic, a.selected_answer, ib.correct_answer, a.is_correct, a.reasoning,
                    a.detected_misconception_id, a.reasoning_tag, a.reasoning_confidence,
                    a.reasoning_rationale, a.needs_teacher_review, a.review_status, a.created_at
             FROM attempts a JOIN users u ON u.id = a.user_id JOIN item_bank ib ON ib.id = a.problem_id
             WHERE a.batch_id = ? ORDER BY (a.review_status = 'pending') DESC, a.created_at DESC LIMIT 50`
          )
          .bind(user.batchId)
          .all<Record<string, unknown>>();
        return json({
          items: res.results.map((r) => ({
            attemptId: String(r.id), studentName: String(r.student_name), studentNameBn: String(r.student_name_bn),
            problemId: String(r.problem_id), expression: String(r.expression), topic: String(r.topic),
            selectedAnswer: String(r.selected_answer), correctAnswer: String(r.correct_answer),
            isCorrect: Boolean(Number(r.is_correct)), reasoning: String(r.reasoning),
            detectedMisconceptionId: r.detected_misconception_id ? String(r.detected_misconception_id) : null,
            reasoningTag: String(r.reasoning_tag), reasoningConfidence: Number(r.reasoning_confidence || 0),
            reasoningRationale: String(r.reasoning_rationale || ''), needsTeacherReview: Boolean(Number(r.needs_teacher_review)),
            reviewStatus: String(r.review_status), createdAt: String(r.created_at),
          })),
        });
      }

      const revMatch = p.match(/^\/api\/teacher\/review\/([^/]+)$/);
      if (method === 'POST' && revMatch) {
        const attemptId = decodeURIComponent(revMatch[1]);
        const body = (await request.json().catch(() => ({}))) as { action?: string; overrideMisconceptionId?: string | null };
        const att = await env.DB.prepare('SELECT * FROM attempts WHERE id = ?').bind(attemptId).first<Record<string, unknown>>();
        if (!att) return json({ error: 'Attempt not found.' }, 404);
        if (String(att.batch_id) !== user.batchId) return json({ error: 'Forbidden' }, 403);
        if (body.action === 'confirm') {
          await env.DB.prepare(`UPDATE attempts SET review_status='confirmed', reviewed_by=?, reviewed_at=datetime('now'), needs_teacher_review=0 WHERE id=?`).bind(user.id, attemptId).run();
        } else if (body.action === 'override') {
          const newTag = body.overrideMisconceptionId && body.overrideMisconceptionId !== 'correct_concept' ? String(body.overrideMisconceptionId) : null;
          await env.DB.prepare(`UPDATE attempts SET review_status='overridden', override_misconception_id=?, reviewed_by=?, reviewed_at=datetime('now'), needs_teacher_review=0 WHERE id=?`).bind(newTag, user.id, attemptId).run();
          await correctMisconception(env, {
            userId: String(att.user_id),
            misconceptionId: newTag || String(att.detected_misconception_id || 'general'),
            topic: String(att.topic),
            newText: newTag ? `Teacher override: tagged attempt ${attemptId} as "${newTag}".` : `Teacher override: student reasoning on ${attemptId} was sound.`,
            targetMemoryId: att.geniffy_memory_id !== null ? Number(att.geniffy_memory_id) : null,
            targetSourceId: att.geniffy_source_id ? String(att.geniffy_source_id) : null,
          });
        }
        await runAggregation(env, user.batchId);
        return json({ ok: true, action: body.action });
      }

      if (method === 'GET' && p === '/api/teacher/taxonomy') {
        return json({ taxonomy: await listTaxonomy(env.DB, url.searchParams.get('topic') || undefined) });
      }

      if (method === 'POST' && p === '/api/teacher/taxonomy') {
        const b = (await request.json().catch(() => ({}))) as Record<string, string>;
        if (!b.topic || !b.titleEn || !b.shortTagEn || !b.exampleWrong || !b.exampleRight) {
          return json({ error: 'All required fields must be filled.' }, 400);
        }
        const topicSlug = b.topic.toLowerCase().replace(/[^a-z0-9]+/g, '_');
        const id = `${topicSlug}_${b.shortTagEn.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 36)}_${randomHex(2)}`;
        await env.DB
          .prepare(
            `INSERT INTO misconception_taxonomy (id, topic, topic_label, title, summary, short_tag, why_it_matters, example_wrong, example_right, remediation_tip, correct_concept_keywords, wrong_reasoning_keywords, approved, approved_by, approved_at)
             VALUES (?,?,?,?,?,?,?,?,?,?,'[]','[]',1,?,datetime('now'))`
          )
          .bind(id, topicSlug, JSON.stringify({ en: b.topicLabelEn || b.topic, bn: b.topicLabelBn || b.topicLabelEn || b.topic }), JSON.stringify({ en: b.titleEn, bn: b.titleBn || b.titleEn }), JSON.stringify({ en: b.titleEn, bn: b.titleBn || b.titleEn }), JSON.stringify({ en: b.shortTagEn, bn: b.shortTagBn || b.shortTagEn }), JSON.stringify({ en: 'Teacher-added curriculum focus.', bn: 'শিক্ষক-যোগকৃত।' }), b.exampleWrong, b.exampleRight, JSON.stringify({ en: b.remediationTipEn || b.exampleRight, bn: b.remediationTipBn || b.exampleRight }), user.id)
          .run();
        const created = await env.DB.prepare('SELECT * FROM misconception_taxonomy WHERE id = ?').bind(id).first<Record<string, unknown>>();
        return json({ misconception: created ? mapTaxonomy(created) : null }, 201);
      }

      const taxIdMatch = p.match(/^\/api\/teacher\/taxonomy\/([^/]+)$/);
      if (method === 'PATCH' && taxIdMatch) {
        const id = decodeURIComponent(taxIdMatch[1]);
        const b = (await request.json().catch(() => ({}))) as { approved?: boolean };
        await env.DB
          .prepare(`UPDATE misconception_taxonomy SET approved = ?, approved_by = ?, approved_at = datetime('now') WHERE id = ?`)
          .bind(b.approved ? 1 : 0, user.id, id)
          .run();
        const updated = await env.DB.prepare('SELECT * FROM misconception_taxonomy WHERE id = ?').bind(id).first<Record<string, unknown>>();
        if (!updated) return json({ error: 'Misconception not found.' }, 404);
        return json({ misconception: mapTaxonomy(updated) });
      }

      if (method === 'DELETE' && taxIdMatch) {
        const id = decodeURIComponent(taxIdMatch[1]);
        const used = await env.DB.prepare('SELECT COUNT(*) AS c FROM item_bank WHERE misconception_id = ?').bind(id).first<{ c: number }>();
        if (Number(used?.c || 0) > 0) {
          return json({ error: 'Cannot delete a misconception that is linked to existing questions.' }, 400);
        }
        const del = await env.DB.prepare('DELETE FROM misconception_taxonomy WHERE id = ?').bind(id).run();
        if (!del.meta.changes) return json({ error: 'Misconception not found.' }, 404);
        return json({ ok: true });
      }

      if (method === 'GET' && p === '/api/teacher/questions') {
        const topic = url.searchParams.get('topic') || 'all';
        const search = (url.searchParams.get('search') || '').trim();
        const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit') || 25)));
        const offset = Math.max(0, Number(url.searchParams.get('offset') || 0));
        const res =
          topic !== 'all'
            ? await env.DB.prepare('SELECT * FROM item_bank WHERE topic = ? ORDER BY id DESC LIMIT ? OFFSET ?').bind(topic, limit, offset).all()
            : await env.DB.prepare('SELECT * FROM item_bank ORDER BY id DESC LIMIT ? OFFSET ?').bind(limit, offset).all();
        const countRes = await env.DB.prepare('SELECT COUNT(*) AS c FROM item_bank').first<{ c: number }>();
        const filtered = search
          ? res.results.filter((r) => String(r.expression).toLowerCase().includes(search.toLowerCase()))
          : res.results;
        return json({ items: filtered.map(mapProblem), total: Number(countRes?.c || 0), counts: getItemBankSummary() });
      }

      if (method === 'POST' && p === '/api/teacher/questions') {
        const b = (await request.json().catch(() => ({}))) as {
          id?: string;
          topic?: string;
          topicLabelEn?: string;
          topicLabelBn?: string;
          misconceptionId?: string;
          difficulty?: 'foundation' | 'target' | 'mastery-check';
          promptEn?: string;
          promptBn?: string;
          expression?: string;
          options?: Array<{ value: string; triggersMisconception?: string }>;
          correctAnswer?: string;
          workedSolutionEn?: string;
          workedSolutionBn?: string;
          wrongHintEn?: string;
          wrongHintBn?: string;
          reasoningHintEn?: string;
          reasoningHintBn?: string;
          defaultWrongReasoningEn?: string;
          defaultRightReasoningEn?: string;
        };
        if (!b.topic?.trim() || !b.misconceptionId?.trim() || !b.expression?.trim() || !b.correctAnswer?.trim() || !Array.isArray(b.options) || b.options.length < 2) {
          return json({ error: 'Topic, misconception, expression, at least 2 options, and the correct answer are required.' }, 400);
        }
        const miscRow = await env.DB.prepare('SELECT * FROM misconception_taxonomy WHERE id = ?').bind(b.misconceptionId.trim()).first<Record<string, unknown>>();
        if (!miscRow) return json({ error: `Unknown misconception: ${b.misconceptionId}` }, 400);
        const misc = mapTaxonomy(miscRow);
        const cleanOpts = b.options
          .filter((o) => o && String(o.value || '').trim())
          .map((o) => {
            const val = String(o.value).trim();
            return {
              value: val,
              label: { en: val, bn: val },
              ...(val !== b.correctAnswer!.trim() && o.triggersMisconception
                ? { triggersMisconception: String(o.triggersMisconception).trim() }
                : {}),
            };
          });
        if (!cleanOpts.some((o) => o.value === b.correctAnswer!.trim())) {
          return json({ error: 'The correct answer must match one of the options.' }, 400);
        }
        const id = b.id?.trim() || `tq_${Date.now()}_${randomHex(2)}`;
        const topicSlug = b.topic.trim().toLowerCase();
        await env.DB
          .prepare(
            `INSERT INTO item_bank (id, topic, topic_label, misconception_id, difficulty, prompt, expression, options, correct_answer, expected_reasoning_hint, worked_solution, wrong_hint, default_wrong_reasoning, default_right_reasoning)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
          )
          .bind(
            id,
            topicSlug,
            JSON.stringify({ en: (b.topicLabelEn || misc.topicLabel.en).trim(), bn: (b.topicLabelBn || misc.topicLabel.bn).trim() }),
            misc.id,
            b.difficulty || 'target',
            JSON.stringify({ en: (b.promptEn || 'Solve the problem and explain your reasoning:').trim(), bn: (b.promptBn || b.promptEn || 'সমস্যাটি সমাধান করো এবং যুক্তি লেখো:').trim() }),
            b.expression.trim(),
            JSON.stringify(cleanOpts),
            b.correctAnswer.trim(),
            JSON.stringify({ en: (b.reasoningHintEn || misc.remediationTip.en).trim(), bn: (b.reasoningHintBn || misc.remediationTip.bn).trim() }),
            JSON.stringify({ en: (b.workedSolutionEn || `Correct answer: ${b.correctAnswer.trim()}.`).trim(), bn: (b.workedSolutionBn || b.workedSolutionEn || `সঠিক উত্তর: ${b.correctAnswer.trim()}।`).trim() }),
            JSON.stringify({ en: (b.wrongHintEn || misc.remediationTip.en).trim(), bn: (b.wrongHintBn || misc.remediationTip.bn).trim() }),
            JSON.stringify({ en: (b.defaultWrongReasoningEn || misc.exampleWrong).trim(), bn: (b.defaultWrongReasoningEn || misc.exampleWrong).trim() }),
            JSON.stringify({ en: (b.defaultRightReasoningEn || misc.exampleRight).trim(), bn: (b.defaultRightReasoningEn || misc.exampleRight).trim() })
          )
          .run();
        const saved = await env.DB.prepare('SELECT * FROM item_bank WHERE id = ?').bind(id).first<Record<string, unknown>>();
        return json({ question: saved ? mapProblem(saved) : null }, 201);
      }

      if (method === 'POST' && p === '/api/teacher/questions/upload') {
        const fd = await request.formData();
        const file = fd.get('file');
        if (!(file instanceof File)) return json({ error: 'Please choose a .csv or .json file to upload.' }, 400);
        const raw = (await file.text()).trim();
        const filename = (file.name || '').toLowerCase();
        const taxonomy = await listTaxonomy(env.DB);
        const taxMap = new Map(taxonomy.map((m) => [m.id, m]));
        const parseCsvLine = (line: string): string[] => {
          const out: string[] = [];
          let cur = '';
          let inQ = false;
          for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (ch === '"') {
              if (inQ && line[i + 1] === '"') { cur += '"'; i++; } else inQ = !inQ;
            } else if (ch === ',' && !inQ) { out.push(cur.trim()); cur = ''; } else cur += ch;
          }
          out.push(cur.trim());
          return out;
        };
        let rows: Array<Record<string, unknown>> = [];
        if (filename.endsWith('.json') || raw.startsWith('[') || raw.startsWith('{')) {
          const parsed = JSON.parse(raw) as unknown;
          rows = Array.isArray(parsed)
            ? (parsed as Array<Record<string, unknown>>)
            : ((parsed as { questions?: Array<Record<string, unknown>> }).questions || []);
        } else {
          const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
          if (lines.length < 2) return json({ error: 'CSV must include a header row and at least one question row.' }, 400);
          const headers = parseCsvLine(lines[0]).map((h) => h.trim());
          rows = lines.slice(1).map((line) => {
            const vals = parseCsvLine(line);
            const obj: Record<string, unknown> = {};
            headers.forEach((h, i) => { obj[h] = vals[i] ?? ''; });
            return obj;
          });
        }
        let imported = 0;
        const errors: string[] = [];
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          const miscId = String(r.misconceptionId || r.misconception_id || '').trim();
          const misc = taxMap.get(miscId);
          const expression = String(r.expression || '').trim();
          const correctAnswer = String(r.correctAnswer || r.correct_answer || '').trim();
          if (!misc || !expression || !correctAnswer) {
            errors.push(`Row ${i + 1}: missing valid misconceptionId, expression, or correctAnswer.`);
            continue;
          }
          const optValues = Array.isArray(r.options)
            ? (r.options as Array<string | { value: string; triggersMisconception?: string }>).map((o) =>
                typeof o === 'string' ? { value: o.trim() } : { value: String(o.value || '').trim(), triggersMisconception: o.triggersMisconception }
              )
            : [r.optionA, r.optionB, r.optionC, r.optionD].map((v) => String(v || '').trim()).filter(Boolean).map((v) => ({ value: v }));
          const dedup = new Map<string, { value: string; triggersMisconception?: string }>();
          for (const o of optValues) { if (o.value && !dedup.has(o.value)) dedup.set(o.value, o); }
          if (!dedup.has(correctAnswer) || dedup.size < 2) {
            errors.push(`Row ${i + 1}: options must include at least 2 distinct values including correctAnswer.`);
            continue;
          }
          const id = String(r.id || `up_${Date.now()}_${i}`).trim();
          await env.DB
            .prepare(
              `INSERT OR REPLACE INTO item_bank (id, topic, topic_label, misconception_id, difficulty, prompt, expression, options, correct_answer, expected_reasoning_hint, worked_solution, wrong_hint, default_wrong_reasoning, default_right_reasoning)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
            )
            .bind(
              id,
              String(r.topic || misc.topic).trim().toLowerCase(),
              JSON.stringify(misc.topicLabel),
              misc.id,
              r.difficulty === 'foundation' || r.difficulty === 'mastery-check' ? r.difficulty : 'target',
              JSON.stringify({ en: String(r.promptEn || r.prompt || 'Solve the problem:').trim(), bn: String(r.promptBn || r.promptEn || r.prompt || 'সমস্যাটি সমাধান করো:').trim() }),
              expression,
              JSON.stringify(Array.from(dedup.values()).map((o) => ({ value: o.value, label: { en: o.value, bn: o.value }, ...(o.value !== correctAnswer ? { triggersMisconception: o.triggersMisconception || misc.id } : {}) }))),
              correctAnswer,
              JSON.stringify({ en: String(r.reasoningHintEn || misc.remediationTip.en).trim(), bn: String(r.reasoningHintBn || misc.remediationTip.bn).trim() }),
              JSON.stringify({ en: String(r.workedSolutionEn || r.workedSolution || `Answer: ${correctAnswer}`).trim(), bn: String(r.workedSolutionBn || r.workedSolutionEn || r.workedSolution || `উত্তর: ${correctAnswer}`).trim() }),
              JSON.stringify({ en: String(r.wrongHintEn || misc.remediationTip.en).trim(), bn: String(r.wrongHintBn || misc.remediationTip.bn).trim() }),
              JSON.stringify({ en: misc.exampleWrong, bn: misc.exampleWrong }),
              JSON.stringify({ en: misc.exampleRight, bn: misc.exampleRight })
            )
            .run();
          imported++;
        }
        return json({ ok: true, imported, skipped: errors.length, errors: errors.slice(0, 10) });
      }

      const delQMatch = p.match(/^\/api\/teacher\/questions\/([^/]+)$/);
      if (method === 'DELETE' && delQMatch) {
        const id = decodeURIComponent(delQMatch[1]);
        const del = await env.DB.prepare('DELETE FROM item_bank WHERE id = ?').bind(id).run();
        if (!del.meta.changes) return json({ error: 'Question not found.' }, 404);
        return json({ ok: true });
      }

      if (method === 'POST' && p === '/api/syllabus/default') {
        const g = makeGeniffy(env);
        const buf = new TextEncoder().encode(DEFAULT_SYLLABUS_TEXT);
        let sourceId = `src_syl_${randomHex(4)}`;
        if (g) {
          const src = await g.space(user.batchId).memories.addFile(new Blob([buf], { type: 'text/plain' }), {
            filename: 'wbbse-madhyamik-math-syllabus.txt',
            title: `Syllabus: ${user.batchId}`,
            labels: { kind: 'syllabus', batch: user.batchId },
          });
          sourceId = src.id;
        }
        syllabusCache.clear();
        await env.DB
          .prepare('INSERT INTO syllabus_files (batch_id, filename, source_id, uploaded_by, summary) VALUES (?,?,?,?,?)')
          .bind(user.batchId, 'wbbse-madhyamik-math-syllabus.txt', sourceId, user.id, DEFAULT_SYLLABUS_TEXT.slice(0, 600))
          .run();
        return json({ ok: true, filename: 'wbbse-madhyamik-math-syllabus.txt', sourceId, summary: DEFAULT_SYLLABUS_TEXT.slice(0, 600) });
      }

      if (method === 'POST' && p === '/api/syllabus/upload') {
        const fd = await request.formData();
        const file = fd.get('file');
        if (!(file instanceof File)) return json({ error: 'No file provided.' }, 400);
        const text = await file.text();
        const g = makeGeniffy(env);
        let sourceId = `src_syl_${randomHex(4)}`;
        if (g) {
          const src = await g.space(user.batchId).memories.addFile(file, {
            filename: file.name,
            title: `Syllabus: ${file.name}`,
            labels: { kind: 'syllabus', batch: user.batchId },
          });
          sourceId = src.id;
        }
        syllabusCache.clear();
        await env.DB
          .prepare('INSERT INTO syllabus_files (batch_id, filename, source_id, uploaded_by, summary) VALUES (?,?,?,?,?)')
          .bind(user.batchId, file.name, sourceId, user.id, text.slice(0, 600))
          .run();
        return json({ ok: true, filename: file.name, sourceId, summary: text.slice(0, 600) });
      }

      if (method === 'POST' && p === '/api/teacher/students') {
        const b = (await request.json().catch(() => ({}))) as { name?: string; nameBn?: string; phone?: string; grade?: string; targetExam?: string; isMinor?: boolean };
        if (!b.name?.trim() || !b.phone?.trim()) return json({ error: 'Student name and phone are required.' }, 400);
        const id = `${b.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 28)}_${randomHex(3)}`;
        const initials = b.name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || '').join('') || 'ST';
        const roll = await getNextRollNumber(env.DB, user.batchId);
        await env.DB
          .prepare(`INSERT INTO users (id, phone, role, name, name_bn, grade, grade_bn, batch_id, target_exam, avatar_initials, roll_number, is_minor, phone_verified, geniffy_space) VALUES (?,?,'student',?,?,?,?,?,?,?,?,?,1,?)`)
          .bind(id, normalizePhone(b.phone), b.name.trim(), (b.nameBn || b.name).trim(), b.grade || 'Class 10 · Madhyamik', 'দশম শ্রেণি · মাধ্যমিক', user.batchId, b.targetExam || 'Madhyamik', initials, roll, b.isMinor !== false ? 1 : 0, `student_${id}`)
          .run();
        await runAggregation(env, user.batchId);
        return json({ student: { id, name: b.name.trim(), phone: normalizePhone(b.phone), rollNumber: roll } }, 201);
      }

      const delStuMatch = p.match(/^\/api\/teacher\/students\/([^/]+)$/);
      if (method === 'DELETE' && delStuMatch) {
        const sid = decodeURIComponent(delStuMatch[1]);
        const check = await env.DB.prepare('SELECT batch_id FROM users WHERE id = ? AND role = \'student\'').bind(sid).first<{ batch_id: string }>();
        if (!check || check.batch_id !== user.batchId) return json({ error: 'Student not found in your class.' }, 404);
        await forgetSpace(env, sid);
        await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(sid).run();
        await runAggregation(env, user.batchId);
        return json({ ok: true });
      }

      return json({ error: `Not found: ${method} ${p}` }, 404);
    } catch (err) {
      if (err instanceof GeniffyError) {
        console.error(JSON.stringify({ level: 'error', op: p, status: err.status, requestId: err.requestId, msg: err.message }));
        return json({ error: `Geniffy failed (${err.status ?? 'network'}): ${err.message}` }, 502);
      }
      console.error(JSON.stringify({ level: 'error', path: p, msg: err instanceof Error ? err.message : String(err) }));
      return json({ error: err instanceof Error ? err.message : 'Internal server error' }, 500);
    }
  },
};
