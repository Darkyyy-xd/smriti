/**
 * server/db.ts
 * -------------------------------------------------------------------------
 * PostgreSQL database layer for SmritiTutor.
 * Replaces all local JSON files (server/data/*.json).
 *
 * Stores:
 *   - batches, users (school/centre-issued accounts), sessions, otp_challenges
 *   - consents (parental/guardian & learner consent audit trail)
 *   - misconception_taxonomy (20 bilingual WBBSE Madhyamik misconceptions)
 *   - item_bank (320+ tagged MCQs per topic)
 *   - attempts (with reasoning analysis tag, confidence & teacher overrides)
 *   - misconception_state (status, streak, spaced recheck dates, Geniffy IDs ONLY)
 *   - batch_aggregates & batch_class_plans (output of scheduled aggregation job)
 *   - syllabus_files (metadata only)
 *   - memory_audit_log (op/IDs/latency ONLY — NO memory text in live mode)
 */

import pg from 'pg';
import { DEFAULT_BATCH_ID, INITIAL_TAXONOMY } from './taxonomy.js';
import { buildFullItemBank } from './itemBank.js';

const { Pool } = pg;

let pool: pg.Pool | null = null;

export function getDb(): pg.Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL?.trim();
    if (!connectionString) {
      throw new Error(
        'DATABASE_URL is required. Configure PostgreSQL connection string in .env (see .env.example).'
      );
    }
    pool = new Pool({
      connectionString,
      max: 15,
      idleTimeoutMillis: 30000,
    });
  }
  return pool;
}

export async function closeDb(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS batches (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  board TEXT NOT NULL DEFAULT 'WBBSE Madhyamik',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  phone TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('student', 'teacher')),
  name TEXT NOT NULL,
  name_bn TEXT NOT NULL,
  grade TEXT NOT NULL DEFAULT '',
  grade_bn TEXT NOT NULL DEFAULT '',
  batch_id TEXT NOT NULL REFERENCES batches(id),
  target_exam TEXT NOT NULL DEFAULT 'Madhyamik',
  avatar_initials TEXT NOT NULL,
  roll_number INTEGER,
  is_minor BOOLEAN NOT NULL DEFAULT TRUE,
  date_of_birth DATE,
  phone_verified BOOLEAN NOT NULL DEFAULT FALSE,
  last_login_at TIMESTAMPTZ,
  geniffy_space TEXT NOT NULL,
  session_day INTEGER NOT NULL DEFAULT 1,
  demo_saved BOOLEAN NOT NULL DEFAULT FALSE,
  demo_returned BOOLEAN NOT NULL DEFAULT FALSE,
  demo_retrieved BOOLEAN NOT NULL DEFAULT FALSE,
  demo_continued BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS otp_challenges (
  id BIGSERIAL PRIMARY KEY,
  phone TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_otp_phone ON otp_challenges(phone, created_at DESC);

CREATE TABLE IF NOT EXISTS consents (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  guardian_name TEXT,
  guardian_phone TEXT,
  guardian_relation TEXT,
  purpose TEXT NOT NULL,
  is_minor_consent BOOLEAN NOT NULL,
  consent_version TEXT NOT NULL DEFAULT 'v1-dpdp-2023',
  status TEXT NOT NULL CHECK (status IN ('active', 'withdrawn')) DEFAULT 'active',
  ip_hash TEXT,
  user_agent TEXT,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  withdrawn_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_consents_user_status ON consents(user_id, status);

CREATE TABLE IF NOT EXISTS misconception_taxonomy (
  id TEXT PRIMARY KEY,
  topic TEXT NOT NULL,
  topic_label JSONB NOT NULL,
  title JSONB NOT NULL,
  summary JSONB NOT NULL,
  short_tag JSONB NOT NULL,
  why_it_matters JSONB NOT NULL,
  example_wrong TEXT NOT NULL,
  example_right TEXT NOT NULL,
  remediation_tip JSONB NOT NULL,
  correct_concept_keywords JSONB NOT NULL,
  wrong_reasoning_keywords JSONB NOT NULL,
  approved BOOLEAN NOT NULL DEFAULT FALSE,
  approved_by TEXT,
  approved_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS item_bank (
  id TEXT PRIMARY KEY,
  topic TEXT NOT NULL,
  topic_label JSONB NOT NULL,
  misconception_id TEXT NOT NULL REFERENCES misconception_taxonomy(id),
  difficulty TEXT NOT NULL CHECK (difficulty IN ('foundation', 'target', 'mastery-check')),
  prompt JSONB NOT NULL,
  expression TEXT NOT NULL,
  options JSONB NOT NULL,
  correct_answer TEXT NOT NULL,
  expected_reasoning_hint JSONB NOT NULL,
  worked_solution JSONB NOT NULL,
  wrong_hint JSONB NOT NULL,
  default_wrong_reasoning JSONB NOT NULL,
  default_right_reasoning JSONB NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_item_bank_topic_misc ON item_bank(topic, misconception_id);

CREATE TABLE IF NOT EXISTS attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  batch_id TEXT NOT NULL REFERENCES batches(id),
  problem_id TEXT NOT NULL REFERENCES item_bank(id),
  topic TEXT NOT NULL,
  selected_answer TEXT NOT NULL,
  is_correct BOOLEAN NOT NULL,
  reasoning TEXT NOT NULL,
  detected_misconception_id TEXT,
  reasoning_tag TEXT NOT NULL,
  reasoning_is_correct_concept BOOLEAN NOT NULL DEFAULT FALSE,
  reasoning_confidence DOUBLE PRECISION NOT NULL,
  reasoning_provider TEXT NOT NULL,
  reasoning_rationale TEXT,
  needs_teacher_review BOOLEAN NOT NULL DEFAULT FALSE,
  review_status TEXT NOT NULL DEFAULT 'auto' CHECK (review_status IN ('auto', 'pending', 'confirmed', 'overridden')),
  reviewed_by TEXT REFERENCES users(id),
  reviewed_at TIMESTAMPTZ,
  override_misconception_id TEXT,
  geniffy_source_id TEXT,
  geniffy_memory_id BIGINT,
  session_day INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_attempts_user_time ON attempts(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_attempts_batch_review ON attempts(batch_id, needs_teacher_review, review_status);
CREATE INDEX IF NOT EXISTS idx_attempts_batch_misc ON attempts(batch_id, detected_misconception_id);

CREATE TABLE IF NOT EXISTS misconception_state (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  misconception_id TEXT NOT NULL REFERENCES misconception_taxonomy(id),
  topic TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'recheck_pending', 'retired')) DEFAULT 'active',
  streak INTEGER NOT NULL DEFAULT 0,
  fail_count INTEGER NOT NULL DEFAULT 0,
  recheck_stage INTEGER NOT NULL DEFAULT 0 CHECK (recheck_stage IN (0, 3, 7)),
  recheck_due_at TIMESTAMPTZ,
  geniffy_source_id TEXT,
  geniffy_memory_id BIGINT,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, misconception_id)
);
CREATE INDEX IF NOT EXISTS idx_misc_state_due ON misconception_state(user_id, status, recheck_due_at);

CREATE TABLE IF NOT EXISTS batch_aggregates (
  batch_id TEXT NOT NULL REFERENCES batches(id),
  misconception_id TEXT NOT NULL REFERENCES misconception_taxonomy(id),
  affected_student_count INTEGER NOT NULL DEFAULT 0,
  recheck_pending_count INTEGER NOT NULL DEFAULT 0,
  retired_count INTEGER NOT NULL DEFAULT 0,
  attempt_error_count INTEGER NOT NULL DEFAULT 0,
  total_batch_students INTEGER NOT NULL DEFAULT 0,
  share_pct INTEGER NOT NULL DEFAULT 0,
  recommended_minutes INTEGER NOT NULL DEFAULT 0,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (batch_id, misconception_id)
);

CREATE TABLE IF NOT EXISTS batch_class_plans (
  batch_id TEXT PRIMARY KEY REFERENCES batches(id),
  plan JSONB NOT NULL,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS syllabus_files (
  id BIGSERIAL PRIMARY KEY,
  batch_id TEXT NOT NULL REFERENCES batches(id),
  filename TEXT NOT NULL,
  source_id TEXT NOT NULL,
  uploaded_by TEXT REFERENCES users(id),
  summary TEXT NOT NULL DEFAULT '',
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS memory_audit_log (
  id BIGSERIAL PRIMARY KEY,
  space TEXT NOT NULL,
  op TEXT NOT NULL,
  request_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  mode TEXT NOT NULL,
  latency_ms INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_space ON memory_audit_log(space, created_at DESC);

CREATE TABLE IF NOT EXISTS class_roster_entries (
  id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  roll_number INTEGER NOT NULL,
  name TEXT NOT NULL,
  name_bn TEXT NOT NULL,
  avatar_initials TEXT NOT NULL,
  grade TEXT NOT NULL DEFAULT 'Class 10 · Madhyamik',
  details TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_roster_batch ON class_roster_entries(batch_id, roll_number);
`;

export async function initDb(): Promise<void> {
  const db = getDb();
  await db.query(SCHEMA_SQL);
  // Migrate away from legacy admin role if an older DB already exists
  await db.query(`DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role NOT IN ('student', 'teacher'))`);
  await db.query(`DELETE FROM users WHERE role NOT IN ('student', 'teacher')`);
  await db.query(`ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check`);
  await db.query(`ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('student', 'teacher'))`);
  await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_verified BOOLEAN NOT NULL DEFAULT TRUE`);
  await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ`);
  await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS roll_number INTEGER`);
  await seedBatchesAndUsers(db);
  await seedClassRosterEntries(db);
  await db.query(`
    WITH numbered AS (
      SELECT id, ROW_NUMBER() OVER (PARTITION BY batch_id ORDER BY created_at ASC, id ASC) AS rn
      FROM users
      WHERE role = 'student' AND roll_number IS NULL
    )
    UPDATE users u
    SET roll_number = COALESCE(
      (SELECT MAX(roll_number) FROM users u2 WHERE u2.batch_id = u.batch_id AND u2.role = 'student'),
      0
    ) + n.rn
    FROM numbered n
    WHERE u.id = n.id
  `);
  await seedTaxonomy(db);
  await seedItemBank(db);
}

async function seedBatchesAndUsers(db: pg.Pool): Promise<void> {
  await db.query(
    `INSERT INTO batches (id, name, board)
     VALUES ($1, $2, $3), ($4, $5, $6), ($7, $8, $9)
     ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name`,
    [
      DEFAULT_BATCH_ID,
      'Class 10A',
      'WBBSE Madhyamik',
      'batch_10b_evening',
      'Class 10B',
      'WBBSE Madhyamik',
      'batch_10c',
      'Class 10C',
      'WBBSE Madhyamik',
    ]
  );

  // School/centre-issued accounts (sign in via phone OTP).
  // Distinct batches let authorization tests prove cross-batch teacher isolation returns 403.
  const accounts = [
    {
      id: 'arjun_das',
      phone: '+919000000001',
      role: 'student',
      name: 'Arjun Das',
      nameBn: 'অর্জুন দাস',
      grade: 'Class 10 · Madhyamik',
      gradeBn: 'দশম শ্রেণি · মাধ্যমিক',
      batchId: DEFAULT_BATCH_ID,
      targetExam: 'Madhyamik + WBJEE Foundation',
      initials: 'AD',
      isMinor: true,
      dob: '2010-05-14',
    },
    {
      id: 'ananya_roy',
      phone: '+919000000002',
      role: 'student',
      name: 'Ananya Roy',
      nameBn: 'অনন্যা রায়',
      grade: 'Class 10 · Madhyamik',
      gradeBn: 'দশম শ্রেণি · মাধ্যমিক',
      batchId: DEFAULT_BATCH_ID,
      targetExam: 'Madhyamik',
      initials: 'AR',
      isMinor: true,
      dob: '2010-08-22',
    },
    {
      id: 'sourav_ghosh',
      phone: '+919000000003',
      role: 'student',
      name: 'Sourav Ghosh',
      nameBn: 'সৌরভ ঘোষ',
      grade: 'Class 10 · Madhyamik',
      gradeBn: 'দশম শ্রেণি · মাধ্যমিক',
      batchId: 'batch_10b_evening',
      targetExam: 'Madhyamik',
      initials: 'SG',
      isMinor: true,
      dob: '2010-11-03',
    },
    {
      id: 'subject_teacher_subhasish',
      phone: '+919000000101',
      role: 'teacher',
      name: 'Subhasish Banerjee',
      nameBn: 'শুভাশিস ব্যানার্জি',
      grade: 'Maths Teacher',
      gradeBn: 'গণিত শিক্ষক',
      batchId: DEFAULT_BATCH_ID,
      targetExam: 'WBBSE Madhyamik',
      initials: 'SB',
      isMinor: false,
      dob: '1988-02-10',
    },
    {
      id: 'teacher_batch_b',
      phone: '+919000000102',
      role: 'teacher',
      name: 'Mita Chatterjee',
      nameBn: 'মিতা চ্যাটার্জি',
      grade: 'Maths Teacher',
      gradeBn: 'গণিত শিক্ষক',
      batchId: 'batch_10b_evening',
      targetExam: 'WBBSE Madhyamik',
      initials: 'MC',
      isMinor: false,
      dob: '1990-07-19',
    },
  ];

  for (const a of accounts) {
    await db.query(
      `INSERT INTO users (
         id, phone, role, name, name_bn, grade, grade_bn, batch_id, target_exam,
         avatar_initials, is_minor, date_of_birth, geniffy_space
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       ON CONFLICT (id) DO NOTHING`,
      [
        a.id,
        a.phone,
        a.role,
        a.name,
        a.nameBn,
        a.grade,
        a.gradeBn,
        a.batchId,
        a.targetExam,
        a.initials,
        a.isMinor,
        a.dob,
        a.role === 'student' ? `student_${a.id}` : a.batchId,
      ]
    );
  }
}

async function seedClassRosterEntries(db: pg.Pool): Promise<void> {
  const existing = await db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM class_roster_entries');
  if (Number(existing.rows[0]?.count || '0') >= 45) return;

  const rosterByBatch: Record<
    string,
    Array<{ name: string; nameBn: string; details: string }>
  > = {
    batch_10a_foundation: [
      { name: 'Riya Mukherjee', nameBn: 'রিয়া মুখার্জি', details: 'Strong in geometry; revising fraction LCM steps.' },
      { name: 'Subham Kar', nameBn: 'শুভম কর', details: 'Regular attendee; practicing binomial expansion.' },
      { name: 'Moumita Pal', nameBn: 'মৌমিতা পাল', details: 'Enjoys word problems; double-checking transpose signs.' },
      { name: 'Debjit Biswas', nameBn: 'দেবজিৎ বিশ্বাস', details: 'Preparing for Madhyamik + WBJEE foundation.' },
      { name: 'Tania Sarkar', nameBn: 'তানিয়া সরকার', details: 'Consistent in classwork; reviewing exponent laws.' },
      { name: 'Sayan Dutta', nameBn: 'সায়ন দত্ত', details: 'Quick with mental arithmetic; working on neat steps.' },
      { name: 'Poulomi Roy', nameBn: 'পৌলমী রায়', details: 'Prefers Bengali explanations for percentage sums.' },
      { name: 'Aritra Ghosh', nameBn: 'অরিত্র ঘোষ', details: 'Active in class board work; revising linear equations.' },
      { name: 'Sneha Nandi', nameBn: 'স্নেহা নন্দী', details: 'Steady progress across algebra and ratios.' },
      { name: 'Kaushik Mondal', nameBn: 'কৌশিক মণ্ডল', details: 'Practicing rational expressions and sign rules.' },
      { name: 'Nandini Basu', nameBn: 'নন্দিনী বসু', details: 'Top scorer in unit test 1; exploring challenge sets.' },
      { name: 'Ritwik Sen', nameBn: 'ঋত্বিক সেন', details: 'Working on avoiding careless bracket sign errors.' },
      { name: 'Puja Halder', nameBn: 'পূজা হালদার', details: 'Attentive note-taker; revising profit & loss.' },
      { name: 'Arka Dasgupta', nameBn: 'অর্ক দাশগুপ্ত', details: 'Improving speed in algebraic simplification.' },
      { name: 'Ishita Chakraborty', nameBn: 'ঈশিতা চক্রবর্তী', details: 'Interested in Mensuration and Madhyamik mock papers.' },
    ],
    batch_10b_evening: [
      { name: 'Anirban Saha', nameBn: 'অনির্বাণ সাহা', details: 'Evening batch monitor; strong in linear equations.' },
      { name: 'Sohini Paul', nameBn: 'সোহিনী পাল', details: 'Practicing fraction subtraction and LCM.' },
      { name: 'Pratik Bhowmik', nameBn: 'প্রতীক ভৌমিক', details: 'Revising laws of indices and zero exponents.' },
      { name: 'Adrija Dey', nameBn: 'অদ্রিজা দে', details: 'Consistent homework; working on percentage base.' },
      { name: 'Rohan Chatterjee', nameBn: 'রোহন চ্যাটার্জি', details: 'Good conceptual grasp; writing fuller explanations.' },
      { name: 'Shreya Banerjee', nameBn: 'শ্রেয়া ব্যানার্জি', details: 'Preparing WBBSE sample papers in Bengali medium.' },
      { name: 'Abhishek Majumdar', nameBn: 'অভিষেক মজুমদার', details: 'Practicing (a - b)² sign accuracy.' },
      { name: 'Deboleena Mitra', nameBn: 'দেবলীনা মিত্র', details: 'Strong in arithmetic; revising algebraic terms.' },
      { name: 'Tanmoy Kundu', nameBn: 'তন্ময় কুণ্ডু', details: 'Steady improvement in equation transposition.' },
      { name: 'Rupsa Bhattacharya', nameBn: 'রূপসা ভট্টাচার্য', details: 'Enjoys step-by-step worked examples.' },
      { name: 'Dipanjan Bose', nameBn: 'দীপাঞ্জন বোস', details: 'Focusing on exponents and scientific notation.' },
      { name: 'Koyel Bagchi', nameBn: 'কোয়েল বাগচী', details: 'Practicing successive discount problems.' },
      { name: 'Saurabh Patra', nameBn: 'সৌরভ পাত্র', details: 'Checking common factors before cancelling fractions.' },
      { name: 'Megha Samanta', nameBn: 'মেঘা সামন্ত', details: 'Active in doubt-clearing sessions.' },
      { name: 'Indranil Roy', nameBn: 'ইন্দ্রনীল রায়', details: 'Revising quadratic & binomial foundations.' },
    ],
    batch_10c: [
      { name: 'Anwesha Sengupta', nameBn: 'অন্বেষা সেনগুপ্ত', details: 'Class 10C representative; strong in percentages.' },
      { name: 'Rishav Verma', nameBn: 'ঋষভ ভার্মা', details: 'Practicing fraction multiplication vs division.' },
      { name: 'Srijita Das', nameBn: 'শ্রীজিতা দাস', details: 'Careful step-writer; revising negative coefficients.' },
      { name: 'Pritam Mondal', nameBn: 'প্রীতম মণ্ডল', details: 'Building speed in linear equation solving.' },
      { name: 'Oishani Guha', nameBn: 'ঐশানী গুহ', details: 'Enjoys algebra puzzles and binomial grids.' },
      { name: 'Suvamoy Paul', nameBn: 'শুভময় পাল', details: 'Reviewing decimal shifts in percentage sums.' },
      { name: 'Tiyasha Hazra', nameBn: 'তিয়াশা হাজরা', details: 'Regular participant in weekly practice tests.' },
      { name: 'Koustav Jana', nameBn: 'কৌস্তভ জানা', details: 'Practicing power-of-a-power exponent rules.' },
      { name: 'Bidisha Karmakar', nameBn: 'বিদিশা কর্মকার', details: 'Strong in geometry; working on algebra signs.' },
      { name: 'Sagnik Mukherjee', nameBn: 'সাগ্নিক মুখার্জি', details: 'Preparing for Madhyamik board mock series.' },
      { name: 'Ankita Maity', nameBn: 'অঙ্কিতা মাইতি', details: 'Revising cost-price vs selling-price profit %.' },
      { name: 'Niladri Ghosh', nameBn: 'নীলাদ্রি ঘোষ', details: 'Focusing on like vs unlike algebraic terms.' },
      { name: 'Prarthana Roy', nameBn: 'প্রার্থনা রায়', details: 'Prefers bilingual English + Bengali hints.' },
      { name: 'Saptarshi Dutta', nameBn: 'সপ্তর্ষি দত্ত', details: 'Working on partial division errors in equations.' },
      { name: 'Madhurima Sen', nameBn: 'মধুরিমা সেন', details: 'Consistent in daily practice exercises.' },
    ],
  };

  for (const [batchId, entries] of Object.entries(rosterByBatch)) {
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      const initials = e.name
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() || '')
        .join('');
      const id = `roster_${batchId}_${i + 1}`;
      await db.query(
        `INSERT INTO class_roster_entries (
           id, batch_id, roll_number, name, name_bn, avatar_initials, grade, details
         ) VALUES ($1,$2,$3,$4,$5,$6,'Class 10 · Madhyamik',$7)
         ON CONFLICT (id) DO NOTHING`,
        [id, batchId, i + 101, e.name, e.nameBn, initials, e.details]
      );
    }
  }
}

async function seedTaxonomy(db: pg.Pool): Promise<void> {
  for (const m of INITIAL_TAXONOMY) {
    await db.query(
      `INSERT INTO misconception_taxonomy (
         id, topic, topic_label, title, summary, short_tag, why_it_matters,
         example_wrong, example_right, remediation_tip,
         correct_concept_keywords, wrong_reasoning_keywords,
         approved, approved_by, approved_at
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       ON CONFLICT (id) DO NOTHING`,
      [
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
        m.approved,
        m.approvedBy,
        m.approvedAt,
      ]
    );
  }
}

async function seedItemBank(db: pg.Pool): Promise<void> {
  const countRes = await db.query<{ count: string }>('SELECT COUNT(*)::text AS count FROM item_bank');
  const existing = Number(countRes.rows[0]?.count || '0');
  const items = buildFullItemBank();
  if (existing >= items.length) return;

  const CHUNK = 100;
  for (let i = 0; i < items.length; i += CHUNK) {
    const slice = items.slice(i, i + CHUNK);
    const values: unknown[] = [];
    const placeholders = slice.map((p, idx) => {
      const base = idx * 14;
      values.push(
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
      );
      return `($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5},$${base + 6},$${base + 7},$${base + 8},$${base + 9},$${base + 10},$${base + 11},$${base + 12},$${base + 13},$${base + 14})`;
    });
    await db.query(
      `INSERT INTO item_bank (
         id, topic, topic_label, misconception_id, difficulty, prompt, expression,
         options, correct_answer, expected_reasoning_hint, worked_solution,
         wrong_hint, default_wrong_reasoning, default_right_reasoning
       ) VALUES ${placeholders.join(',')}
       ON CONFLICT (id) DO NOTHING`,
      values
    );
  }
}
