/**
 * server/store.ts
 * -------------------------------------------------------------------------
 * PostgreSQL-backed repositories for SmritiTutor.
 * Replaces all local JSON state files (server/data/*.json).
 *
 * Implements:
 * - Mastery rule: 2 correct answers WITH concept-matched reasoning ->
 *   3-day spaced re-check -> 7-day spaced re-check -> retired.
 * - Question selection: weights active misconceptions, recency, fail_count,
 *   and due spaced re-checks; EXCLUDES retired misconceptions.
 * - Consent lifecycle: log who consented, when, purpose; withdrawal triggers forgetSpace().
 */

import crypto from 'node:crypto';
import { getDb } from './db.js';
import { forget } from './memory.js';
import type {
  AuthUser,
  ConsentRecord,
  MisconceptionDef,
  MisconceptionStateRow,
  ProblemDef,
} from './types.js';

function mapTaxonomyRow(r: Record<string, unknown>): MisconceptionDef {
  return {
    id: String(r.id),
    topic: String(r.topic),
    topicLabel: r.topic_label as MisconceptionDef['topicLabel'],
    title: r.title as MisconceptionDef['title'],
    summary: r.summary as MisconceptionDef['summary'],
    shortTag: r.short_tag as MisconceptionDef['shortTag'],
    whyItMatters: r.why_it_matters as MisconceptionDef['whyItMatters'],
    exampleWrong: String(r.example_wrong),
    exampleRight: String(r.example_right),
    remediationTip: r.remediation_tip as MisconceptionDef['remediationTip'],
    correctConceptKeywords: (r.correct_concept_keywords as string[]) || [],
    wrongReasoningKeywords: (r.wrong_reasoning_keywords as string[]) || [],
    approved: Boolean(r.approved),
    approvedBy: r.approved_by ? String(r.approved_by) : null,
    approvedAt: r.approved_at ? new Date(String(r.approved_at)).toISOString() : null,
  };
}

function mapProblemRow(r: Record<string, unknown>): ProblemDef {
  return {
    id: String(r.id),
    topic: String(r.topic),
    topicLabel: r.topic_label as ProblemDef['topicLabel'],
    misconceptionId: String(r.misconception_id),
    difficulty: r.difficulty as ProblemDef['difficulty'],
    prompt: r.prompt as ProblemDef['prompt'],
    expression: String(r.expression),
    options: r.options as ProblemDef['options'],
    correctAnswer: String(r.correct_answer),
    expectedReasoningHint: r.expected_reasoning_hint as ProblemDef['expectedReasoningHint'],
    workedSolution: r.worked_solution as ProblemDef['workedSolution'],
    wrongHint: r.wrong_hint as ProblemDef['wrongHint'],
    defaultWrongReasoning: r.default_wrong_reasoning as ProblemDef['defaultWrongReasoning'],
    defaultRightReasoning: r.default_right_reasoning as ProblemDef['defaultRightReasoning'],
  };
}

function mapMiscStateRow(r: Record<string, unknown>): MisconceptionStateRow {
  return {
    userId: String(r.user_id),
    misconceptionId: String(r.misconception_id),
    topic: String(r.topic),
    status: r.status as MisconceptionStateRow['status'],
    streak: Number(r.streak || 0),
    failCount: Number(r.fail_count || 0),
    recheckStage: Number(r.recheck_stage || 0) as 0 | 3 | 7,
    recheckDueAt: r.recheck_due_at ? new Date(String(r.recheck_due_at)).toISOString() : null,
    geniffySourceId: r.geniffy_source_id ? String(r.geniffy_source_id) : null,
    geniffyMemoryId:
      r.geniffy_memory_id !== null && r.geniffy_memory_id !== undefined
        ? Number(r.geniffy_memory_id)
        : null,
    lastSeenAt: new Date(String(r.last_seen_at)).toISOString(),
    updatedAt: new Date(String(r.updated_at)).toISOString(),
  };
}

export async function listTaxonomy(topic?: string): Promise<MisconceptionDef[]> {
  const db = getDb();
  const res = topic
    ? await db.query<Record<string, unknown>>(
        'SELECT * FROM misconception_taxonomy WHERE topic = $1 ORDER BY id',
        [topic]
      )
    : await db.query<Record<string, unknown>>(
        'SELECT * FROM misconception_taxonomy ORDER BY topic, id'
      );
  return res.rows.map(mapTaxonomyRow);
}

export async function getTaxonomyById(id: string): Promise<MisconceptionDef | null> {
  const db = getDb();
  const res = await db.query<Record<string, unknown>>(
    'SELECT * FROM misconception_taxonomy WHERE id = $1',
    [id]
  );
  return res.rows[0] ? mapTaxonomyRow(res.rows[0]) : null;
}

export async function setTaxonomyApproval(
  id: string,
  approved: boolean,
  teacherId: string
): Promise<MisconceptionDef | null> {
  const db = getDb();
  const res = await db.query<Record<string, unknown>>(
    `UPDATE misconception_taxonomy
     SET approved = $2,
         approved_by = CASE WHEN $2 THEN $3 ELSE NULL END,
         approved_at = CASE WHEN $2 THEN NOW() ELSE NULL END,
         updated_at = NOW()
     WHERE id = $1
     RETURNING *`,
    [id, approved, teacherId]
  );
  return res.rows[0] ? mapTaxonomyRow(res.rows[0]) : null;
}

export async function getProblemById(problemId: string): Promise<ProblemDef | null> {
  const db = getDb();
  const res = await db.query<Record<string, unknown>>(
    'SELECT * FROM item_bank WHERE id = $1',
    [problemId]
  );
  return res.rows[0] ? mapProblemRow(res.rows[0]) : null;
}

export async function getUserMisconceptionStates(userId: string): Promise<MisconceptionStateRow[]> {
  const db = getDb();
  const res = await db.query<Record<string, unknown>>(
    `SELECT * FROM misconception_state
     WHERE user_id = $1
     ORDER BY last_seen_at DESC`,
    [userId]
  );
  return res.rows.map(mapMiscStateRow);
}

export async function getAttemptedProblemIds(userId: string, limit = 100): Promise<string[]> {
  const db = getDb();
  const res = await db.query<{ problem_id: string }>(
    `SELECT DISTINCT problem_id FROM (
       SELECT problem_id, created_at FROM attempts
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2
     ) sub`,
    [userId, limit]
  );
  return res.rows.map((r) => r.problem_id);
}

export async function getUserTotalAttempts(userId: string): Promise<number> {
  const db = getDb();
  const res = await db.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM attempts WHERE user_id = $1',
    [userId]
  );
  return Number(res.rows[0]?.count || '0');
}

export async function getSimulatedNow(userId: string): Promise<Date> {
  const db = getDb();
  const res = await db.query<{ session_day: number }>('SELECT session_day FROM users WHERE id = $1', [
    userId,
  ]);
  const day = Number(res.rows[0]?.session_day || 1);
  return new Date(Date.now() + Math.max(0, day - 1) * 86400000);
}

/**
 * Weighted adaptive question selection:
 *   1. Due spaced re-checks (recheck_pending AND recheck_due_at <= simulatedNow)
 *   2. Active misconceptions weighted by recency & failCount
 *   3. Fresh unseen problems from non-retired misconceptions
 *   EXCLUDES retired misconceptions completely!
 */
export async function pickNextProblemForUser(
  userId: string,
  topicFilter = 'auto'
): Promise<{ problem: ProblemDef; focusState: MisconceptionStateRow | null; isRecheckDue: boolean }> {
  const db = getDb();
  const states = await getUserMisconceptionStates(userId);
  const attempted = await getAttemptedProblemIds(userId, 200);
  const simulatedNow = await getSimulatedNow(userId);

  const retiredIds = states.filter((s) => s.status === 'retired').map((s) => s.misconceptionId);

  // Filter by topic if requested
  const topicScoped = (s: MisconceptionStateRow) =>
    !topicFilter || topicFilter === 'auto' || s.topic === topicFilter;

  // 1. Due spaced re-checks (3-day or 7-day)
  const dueRechecks = states
    .filter(
      (s) =>
        s.status === 'recheck_pending' &&
        topicScoped(s) &&
        s.recheckDueAt !== null &&
        new Date(s.recheckDueAt).getTime() <= simulatedNow.getTime()
    )
    .sort((a, b) => new Date(a.recheckDueAt!).getTime() - new Date(b.recheckDueAt!).getTime());

  let targetState: MisconceptionStateRow | null = null;
  let isRecheckDue = false;

  if (dueRechecks.length > 0) {
    targetState = dueRechecks[0];
    isRecheckDue = true;
  } else {
    // 2. Active misconceptions weighted by failCount + recency
    const active = states.filter((s) => s.status === 'active' && topicScoped(s));
    if (active.length > 0) {
      const scored = active
        .map((s) => {
          const ageHours = Math.max(0, (simulatedNow.getTime() - new Date(s.lastSeenAt).getTime()) / 3600000);
          const recencyWeight = 1 / (1 + ageHours / 48);
          const weight = (1 + s.failCount * 1.5) * (0.5 + recencyWeight);
          return { s, weight };
        })
        .sort((a, b) => b.weight - a.weight);
      targetState = scored[0].s;
    }
  }

  if (targetState) {
    const freshTargeted = await db.query<Record<string, unknown>>(
      `SELECT * FROM item_bank
       WHERE misconception_id = $1
         AND NOT (id = ANY($2::text[]))
       ORDER BY difficulty = 'mastery-check' DESC, RANDOM()
       LIMIT 1`,
      [targetState.misconceptionId, attempted]
    );
    if (freshTargeted.rows[0]) {
      return {
        problem: mapProblemRow(freshTargeted.rows[0]),
        focusState: targetState,
        isRecheckDue,
      };
    }
    const anyTargeted = await db.query<Record<string, unknown>>(
      `SELECT * FROM item_bank WHERE misconception_id = $1 ORDER BY RANDOM() LIMIT 1`,
      [targetState.misconceptionId]
    );
    if (anyTargeted.rows[0]) {
      return {
        problem: mapProblemRow(anyTargeted.rows[0]),
        focusState: targetState,
        isRecheckDue,
      };
    }
  }

  // 3. Otherwise pick an unattempted problem from non-retired misconceptions
  const hasTopic = topicFilter && topicFilter !== 'auto';
  const freshGeneral = await db.query<Record<string, unknown>>(
    `SELECT * FROM item_bank
     WHERE NOT (misconception_id = ANY($1::text[]))
       AND NOT (id = ANY($2::text[]))
       ${hasTopic ? 'AND topic = $3' : ''}
     ORDER BY difficulty = 'foundation' DESC, RANDOM()
     LIMIT 1`,
    hasTopic ? [retiredIds, attempted, topicFilter] : [retiredIds, attempted]
  );
  if (freshGeneral.rows[0]) {
    return { problem: mapProblemRow(freshGeneral.rows[0]), focusState: null, isRecheckDue: false };
  }

  // Fallback: any non-retired problem
  const anyNonRetired = await db.query<Record<string, unknown>>(
    `SELECT * FROM item_bank
     WHERE NOT (misconception_id = ANY($1::text[]))
       ${hasTopic ? 'AND topic = $2' : ''}
     ORDER BY RANDOM()
     LIMIT 1`,
    hasTopic ? [retiredIds, topicFilter] : [retiredIds]
  );
  if (anyNonRetired.rows[0]) {
    return { problem: mapProblemRow(anyNonRetired.rows[0]), focusState: null, isRecheckDue: false };
  }

  const last = await db.query<Record<string, unknown>>('SELECT * FROM item_bank LIMIT 1');
  if (!last.rows[0]) throw new Error('Item bank is empty.');
  return { problem: mapProblemRow(last.rows[0]), focusState: null, isRecheckDue: false };
}

/**
 * Records a confirmed misconception mistake in misconception_state, storing
 * Geniffy sourceId & memoryId (NO memory text stored in Postgres!).
 */
export async function recordMisconceptionFailure(params: {
  userId: string;
  misconceptionId: string;
  topic: string;
  geniffySourceId: string | null;
  geniffyMemoryId: number | null;
  seenAt: Date;
}): Promise<MisconceptionStateRow> {
  const db = getDb();
  const res = await db.query<Record<string, unknown>>(
    `INSERT INTO misconception_state (
       user_id, misconception_id, topic, status, streak, fail_count,
       recheck_stage, recheck_due_at, geniffy_source_id, geniffy_memory_id,
       last_seen_at, updated_at
     ) VALUES ($1,$2,$3,'active',0,1,0,NULL,$4,$5,$6,NOW())
     ON CONFLICT (user_id, misconception_id) DO UPDATE SET
       status = 'active',
       streak = 0,
       fail_count = misconception_state.fail_count + 1,
       recheck_stage = 0,
       recheck_due_at = NULL,
       geniffy_source_id = COALESCE(EXCLUDED.geniffy_source_id, misconception_state.geniffy_source_id),
       geniffy_memory_id = COALESCE(EXCLUDED.geniffy_memory_id, misconception_state.geniffy_memory_id),
       last_seen_at = EXCLUDED.last_seen_at,
       updated_at = NOW()
     RETURNING *`,
    [
      params.userId,
      params.misconceptionId,
      params.topic,
      params.geniffySourceId,
      params.geniffyMemoryId,
      params.seenAt.toISOString(),
    ]
  );
  return mapMiscStateRow(res.rows[0]);
}

/**
 * Applies the mastery rule on a correct answer WITH matching concept reasoning:
 *   - streak 1 -> stays 'active' (needs 2)
 *   - streak >= 2 & stage 0 -> 'recheck_pending', stage=3, due in +3 days
 *   - due stage 3 passed -> 'recheck_pending', stage=7, due in +7 days
 *   - due stage 7 passed -> 'retired', due=null (caller calls memories.correct on exact ID!)
 */
export async function recordConceptMatchedCorrect(params: {
  userId: string;
  misconceptionId: string;
  topic: string;
  simulatedNow: Date;
}): Promise<{ state: MisconceptionStateRow | null; transitionedToRetired: boolean; previousMemoryId: number | null; previousSourceId: string | null }> {
  const db = getDb();
  const existingRes = await db.query<Record<string, unknown>>(
    `SELECT * FROM misconception_state WHERE user_id = $1 AND misconception_id = $2`,
    [params.userId, params.misconceptionId]
  );
  const existingRow = existingRes.rows[0];
  if (!existingRow) {
    return { state: null, transitionedToRetired: false, previousMemoryId: null, previousSourceId: null };
  }

  const current = mapMiscStateRow(existingRow);
  if (current.status === 'retired') {
    return {
      state: current,
      transitionedToRetired: false,
      previousMemoryId: current.geniffyMemoryId,
      previousSourceId: current.geniffySourceId,
    };
  }

  let newStatus: MisconceptionStateRow['status'] = current.status;
  let newStreak = current.streak + 1;
  let newStage: 0 | 3 | 7 = current.recheckStage;
  let newDue: string | null = current.recheckDueAt;
  let transitionedToRetired = false;

  if (current.status === 'active') {
    if (newStreak >= 2) {
      newStatus = 'recheck_pending';
      newStage = 3;
      newDue = new Date(params.simulatedNow.getTime() + 3 * 86400000).toISOString();
    }
  } else if (current.status === 'recheck_pending') {
    const isDue =
      current.recheckDueAt !== null &&
      new Date(current.recheckDueAt).getTime() <= params.simulatedNow.getTime();
    if (isDue && current.recheckStage === 3) {
      newStatus = 'recheck_pending';
      newStage = 7;
      newDue = new Date(params.simulatedNow.getTime() + 7 * 86400000).toISOString();
    } else if (isDue && current.recheckStage === 7) {
      newStatus = 'retired';
      newStage = 7;
      newDue = null;
      transitionedToRetired = true;
    }
  }

  const updated = await db.query<Record<string, unknown>>(
    `UPDATE misconception_state
     SET status = $3,
         streak = $4,
         recheck_stage = $5,
         recheck_due_at = $6,
         last_seen_at = $7,
         updated_at = NOW()
     WHERE user_id = $1 AND misconception_id = $2
     RETURNING *`,
    [
      params.userId,
      params.misconceptionId,
      newStatus,
      newStreak,
      newStage,
      newDue,
      params.simulatedNow.toISOString(),
    ]
  );

  return {
    state: mapMiscStateRow(updated.rows[0]),
    transitionedToRetired,
    previousMemoryId: current.geniffyMemoryId,
    previousSourceId: current.geniffySourceId,
  };
}

export async function updateMisconceptionGeniffyIds(
  userId: string,
  misconceptionId: string,
  sourceId: string | null,
  memoryId: number | null
): Promise<void> {
  const db = getDb();
  await db.query(
    `UPDATE misconception_state
     SET geniffy_source_id = COALESCE($3, geniffy_source_id),
         geniffy_memory_id = COALESCE($4, geniffy_memory_id),
         updated_at = NOW()
     WHERE user_id = $1 AND misconception_id = $2`,
    [userId, misconceptionId, sourceId, memoryId]
  );
}

export async function grantConsent(params: {
  userId: string;
  guardianName: string | null;
  guardianPhone: string | null;
  guardianRelation: string | null;
  purpose: string;
  isMinorConsent: boolean;
  ipHash: string | null;
  userAgent: string | null;
}): Promise<ConsentRecord> {
  const db = getDb();
  const id = `cns_${crypto.randomBytes(8).toString('hex')}`;
  const res = await db.query<Record<string, unknown>>(
    `INSERT INTO consents (
       id, user_id, guardian_name, guardian_phone, guardian_relation,
       purpose, is_minor_consent, status, ip_hash, user_agent
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,'active',$8,$9)
     RETURNING *`,
    [
      id,
      params.userId,
      params.guardianName,
      params.guardianPhone,
      params.guardianRelation,
      params.purpose,
      params.isMinorConsent,
      params.ipHash,
      params.userAgent,
    ]
  );
  const r = res.rows[0];
  return {
    id: String(r.id),
    userId: String(r.user_id),
    guardianName: r.guardian_name ? String(r.guardian_name) : null,
    guardianPhone: r.guardian_phone ? String(r.guardian_phone) : null,
    guardianRelation: r.guardian_relation ? String(r.guardian_relation) : null,
    purpose: String(r.purpose),
    isMinorConsent: Boolean(r.is_minor_consent),
    consentVersion: String(r.consent_version),
    status: 'active',
    grantedAt: new Date(String(r.granted_at)).toISOString(),
    withdrawnAt: null,
  };
}

/**
 * Withdraws consent and IMMEDIATELY triggers Geniffy forgetSpace() + clears student's local state.
 */
export async function withdrawConsentAndForget(userId: string): Promise<{ requestId: string }> {
  const db = getDb();
  await db.query(
    `UPDATE consents
     SET status = 'withdrawn', withdrawn_at = NOW()
     WHERE user_id = $1 AND status = 'active'`,
    [userId]
  );
  const forgetRes = await forget(userId);
  await db.query('DELETE FROM misconception_state WHERE user_id = $1', [userId]);
  await db.query('DELETE FROM attempts WHERE user_id = $1', [userId]);
  await db.query(
    `UPDATE users
     SET session_day = 1, demo_saved = FALSE, demo_returned = FALSE, demo_retrieved = FALSE, demo_continued = FALSE
     WHERE id = $1`,
    [userId]
  );
  return forgetRes;
}

export async function resetStudentProgress(userId: string): Promise<void> {
  const db = getDb();
  await forget(userId);
  await db.query('DELETE FROM misconception_state WHERE user_id = $1', [userId]);
  await db.query('DELETE FROM attempts WHERE user_id = $1', [userId]);
  await db.query(
    `UPDATE users
     SET session_day = 1, demo_saved = FALSE, demo_returned = FALSE, demo_retrieved = FALSE, demo_continued = FALSE
     WHERE id = $1`,
    [userId]
  );
}

export async function advanceStudentSessionDay(userId: string, days = 3): Promise<number> {
  const db = getDb();
  const res = await db.query<{ session_day: number }>(
    `UPDATE users
     SET session_day = session_day + $2,
         demo_returned = TRUE
     WHERE id = $1
     RETURNING session_day`,
    [userId, days]
  );
  return Number(res.rows[0]?.session_day || 1);
}

export async function updateDemoFlags(
  userId: string,
  patch: Partial<AuthUser['demoSteps']>
): Promise<void> {
  const db = getDb();
  await db.query(
    `UPDATE users
     SET demo_saved = COALESCE($2, demo_saved),
         demo_returned = COALESCE($3, demo_returned),
         demo_retrieved = COALESCE($4, demo_retrieved),
         demo_continued = COALESCE($5, demo_continued)
     WHERE id = $1`,
    [
      userId,
      patch.saved ?? null,
      patch.returned ?? null,
      patch.retrieved ?? null,
      patch.continued ?? null,
    ]
  );
}

export async function getNextRollNumber(batchId: string): Promise<number> {
  const db = getDb();
  const res = await db.query<{ next_roll: number }>(
    `SELECT COALESCE(MAX(roll_number), 0) + 1 AS next_roll
     FROM users
     WHERE role = 'student' AND batch_id = $1`,
    [batchId]
  );
  return Number(res.rows[0]?.next_roll || 1);
}

export async function listStudentsInBatch(batchId: string): Promise<Array<{
  id: string;
  name: string;
  nameBn: string;
  phone: string;
  rollNumber: number | null;
  grade: string;
  batchId: string;
  avatarInitials: string;
  sessionDay: number;
  activeMisconceptions: string[];
  recheckPending: string[];
  retiredMisconceptions: string[];
  totalAttempts: number;
  isRosterOnly?: boolean;
  details?: string;
}>> {
  const db = getDb();
  const usersRes = await db.query<Record<string, unknown>>(
    `SELECT u.id, u.name, u.name_bn, u.phone, u.roll_number, u.grade, u.batch_id, u.avatar_initials, u.session_day,
            (SELECT COUNT(*) FROM attempts a WHERE a.user_id = u.id)::int AS total_attempts
     FROM users u
     WHERE u.role = 'student' AND u.batch_id = $1
     ORDER BY u.roll_number ASC NULLS LAST, u.name ASC`,
    [batchId]
  );

  const statesRes = await db.query<{ user_id: string; misconception_id: string; status: string }>(
    `SELECT ms.user_id, ms.misconception_id, ms.status
     FROM misconception_state ms
     JOIN users u ON u.id = ms.user_id
     WHERE u.batch_id = $1`,
    [batchId]
  );

  const byUser = new Map<string, { active: string[]; recheck: string[]; retired: string[] }>();
  for (const s of statesRes.rows) {
    const bucket = byUser.get(s.user_id) || { active: [], recheck: [], retired: [] };
    if (s.status === 'active') bucket.active.push(s.misconception_id);
    else if (s.status === 'recheck_pending') bucket.recheck.push(s.misconception_id);
    else if (s.status === 'retired') bucket.retired.push(s.misconception_id);
    byUser.set(s.user_id, bucket);
  }

  const realStudents = usersRes.rows.map((u) => {
    const b = byUser.get(String(u.id)) || { active: [], recheck: [], retired: [] };
    return {
      id: String(u.id),
      name: String(u.name),
      nameBn: String(u.name_bn),
      phone: String(u.phone),
      rollNumber: u.roll_number !== null && u.roll_number !== undefined ? Number(u.roll_number) : null,
      grade: String(u.grade || ''),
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

  const rosterRes = await db.query<Record<string, unknown>>(
    `SELECT id, batch_id, roll_number, name, name_bn, avatar_initials, grade, details
     FROM class_roster_entries
     WHERE batch_id = $1
     ORDER BY roll_number ASC, name ASC`,
    [batchId]
  );

  const rosterStudents = rosterRes.rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    nameBn: String(r.name_bn),
    phone: 'Not registered',
    rollNumber: Number(r.roll_number),
    grade: String(r.grade || 'Class 10 · Madhyamik'),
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

  return [...realStudents, ...rosterStudents];
}

export async function getRosterEntryForTeacher(
  rosterId: string,
  teacherBatchId: string
) {
  const db = getDb();
  const res = await db.query<Record<string, unknown>>(
    `SELECT r.id, r.batch_id, b.name AS batch_name, r.roll_number, r.name, r.name_bn,
            r.avatar_initials, r.grade, r.details, r.created_at
     FROM class_roster_entries r
     JOIN batches b ON b.id = r.batch_id
     WHERE r.id = $1`,
    [rosterId]
  );
  const r = res.rows[0];
  if (!r) return null;
  if (String(r.batch_id) !== teacherBatchId) return 'FORBIDDEN' as const;
  return {
    student: {
      id: String(r.id),
      name: String(r.name),
      nameBn: String(r.name_bn),
      phone: 'Class list entry (no login account)',
      rollNumber: Number(r.roll_number),
      grade: String(r.grade || 'Class 10 · Madhyamik'),
      gradeBn: 'দশম শ্রেণি · মাধ্যমিক',
      batchId: String(r.batch_id),
      batchName: String(r.batch_name || r.batch_id),
      targetExam: 'Madhyamik',
      avatarInitials: String(r.avatar_initials || ''),
      isMinor: true,
      sessionDay: 1,
      joinedAt: new Date(String(r.created_at)).toISOString(),
      isRosterOnly: true,
      details: String(r.details || ''),
    },
    states: [],
    attempts: [],
    memorySummary: String(r.details || 'Class roster entry — this student has not created a login account yet.'),
    memoryContextText: '',
    memoryItems: [],
  };
}

export async function getStudentProfileDetails(studentId: string) {
  const db = getDb();
  const userRes = await db.query<Record<string, unknown>>(
    `SELECT u.id, u.name, u.name_bn, u.phone, u.roll_number, u.grade, u.grade_bn,
            u.batch_id, b.name AS batch_name, u.target_exam, u.avatar_initials,
            u.is_minor, u.session_day, u.created_at
     FROM users u
     JOIN batches b ON b.id = u.batch_id
     WHERE u.id = $1 AND u.role = 'student'`,
    [studentId]
  );
  const u = userRes.rows[0];
  if (!u) return null;

  const states = await getUserMisconceptionStates(studentId);
  const attemptsRes = await db.query<Record<string, unknown>>(
    `SELECT a.id, a.problem_id, ib.expression, ib.prompt, ib.correct_answer,
            a.topic, a.selected_answer, a.is_correct, a.reasoning,
            a.detected_misconception_id, a.override_misconception_id,
            a.reasoning_tag, a.reasoning_confidence, a.review_status,
            a.session_day, a.created_at
     FROM attempts a
     JOIN item_bank ib ON ib.id = a.problem_id
     WHERE a.user_id = $1
     ORDER BY a.created_at DESC
     LIMIT 100`,
    [studentId]
  );

  return {
    student: {
      id: String(u.id),
      name: String(u.name),
      nameBn: String(u.name_bn),
      phone: String(u.phone),
      rollNumber: u.roll_number !== null && u.roll_number !== undefined ? Number(u.roll_number) : null,
      grade: String(u.grade || ''),
      gradeBn: String(u.grade_bn || ''),
      batchId: String(u.batch_id),
      batchName: String(u.batch_name || u.batch_id),
      targetExam: String(u.target_exam || ''),
      avatarInitials: String(u.avatar_initials || ''),
      isMinor: Boolean(u.is_minor),
      sessionDay: Number(u.session_day || 1),
      joinedAt: new Date(String(u.created_at)).toISOString(),
    },
    states,
    attempts: attemptsRes.rows.map((r) => ({
      id: String(r.id),
      problemId: String(r.problem_id),
      expression: String(r.expression),
      prompt: r.prompt as ProblemDef['prompt'],
      correctAnswer: String(r.correct_answer),
      topic: String(r.topic),
      selectedAnswer: String(r.selected_answer),
      isCorrect: Boolean(r.is_correct),
      reasoning: String(r.reasoning),
      misconceptionId: r.override_misconception_id
        ? String(r.override_misconception_id)
        : r.detected_misconception_id
        ? String(r.detected_misconception_id)
        : null,
      reasoningTag: String(r.reasoning_tag),
      reasoningConfidence: Number(r.reasoning_confidence || 0),
      reviewStatus: String(r.review_status),
      sessionDay: Number(r.session_day || 1),
      createdAt: new Date(String(r.created_at)).toISOString(),
    })),
  };
}

export async function getBatchDisplayName(batchId: string): Promise<string> {
  const db = getDb();
  const res = await db.query<{ name: string }>('SELECT name FROM batches WHERE id = $1', [batchId]);
  return res.rows[0]?.name || batchId;
}

export async function createTaxonomyItem(input: {
  id?: string;
  topic: string;
  topicLabelEn: string;
  topicLabelBn?: string;
  titleEn: string;
  titleBn?: string;
  summaryEn?: string;
  summaryBn?: string;
  shortTagEn: string;
  shortTagBn?: string;
  exampleWrong: string;
  exampleRight: string;
  remediationTipEn?: string;
  remediationTipBn?: string;
  correctConceptKeywords?: string[];
  wrongReasoningKeywords?: string[];
  teacherId: string;
}): Promise<MisconceptionDef> {
  const db = getDb();
  const topicSlug = input.topic.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  const baseSlug = (input.id || `${topicSlug}_${input.shortTagEn}`)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 60);
  const id = baseSlug || `misc_${crypto.randomBytes(4).toString('hex')}`;

  const res = await db.query<Record<string, unknown>>(
    `INSERT INTO misconception_taxonomy (
       id, topic, topic_label, title, summary, short_tag, why_it_matters,
       example_wrong, example_right, remediation_tip,
       correct_concept_keywords, wrong_reasoning_keywords,
       approved, approved_by, approved_at
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,TRUE,$13,NOW())
     RETURNING *`,
    [
      id,
      topicSlug,
      JSON.stringify({ en: input.topicLabelEn.trim(), bn: (input.topicLabelBn || input.topicLabelEn).trim() }),
      JSON.stringify({ en: input.titleEn.trim(), bn: (input.titleBn || input.titleEn).trim() }),
      JSON.stringify({
        en: (input.summaryEn || input.titleEn).trim(),
        bn: (input.summaryBn || input.titleBn || input.titleEn).trim(),
      }),
      JSON.stringify({ en: input.shortTagEn.trim(), bn: (input.shortTagBn || input.shortTagEn).trim() }),
      JSON.stringify({ en: 'Teacher-added curriculum focus area.', bn: 'শিক্ষক-যোগকৃত পাঠ্যক্রমের গুরুত্বপূর্ণ অংশ।' }),
      input.exampleWrong.trim(),
      input.exampleRight.trim(),
      JSON.stringify({
        en: (input.remediationTipEn || `Review: ${input.exampleRight}`).trim(),
        bn: (input.remediationTipBn || `পুনর্বিবেচনা: ${input.exampleRight}`).trim(),
      }),
      JSON.stringify(input.correctConceptKeywords || []),
      JSON.stringify(input.wrongReasoningKeywords || []),
      input.teacherId,
    ]
  );
  return mapTaxonomyRow(res.rows[0]);
}

export async function deleteTaxonomyItem(id: string): Promise<{ deleted: boolean; reason?: string }> {
  const db = getDb();
  const usedQ = await db.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM item_bank WHERE misconception_id = $1',
    [id]
  );
  if (Number(usedQ.rows[0]?.count || '0') > 0) {
    return { deleted: false, reason: 'This misconception is linked to existing questions. Delete those questions first.' };
  }
  const usedS = await db.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM misconception_state WHERE misconception_id = $1',
    [id]
  );
  if (Number(usedS.rows[0]?.count || '0') > 0) {
    return { deleted: false, reason: 'This misconception is linked to student learning progress.' };
  }
  await db.query('DELETE FROM batch_aggregates WHERE misconception_id = $1', [id]);
  const res = await db.query('DELETE FROM misconception_taxonomy WHERE id = $1', [id]);
  return { deleted: (res.rowCount || 0) > 0 };
}

export async function listProblemItems(opts: {
  topic?: string;
  search?: string;
  limit?: number;
  offset?: number;
}): Promise<{ items: ProblemDef[]; total: number }> {
  const db = getDb();
  const clauses: string[] = [];
  const params: unknown[] = [];

  if (opts.topic && opts.topic !== 'all') {
    params.push(opts.topic);
    clauses.push(`topic = $${params.length}`);
  }
  if (opts.search?.trim()) {
    params.push(`%${opts.search.trim()}%`);
    clauses.push(`(expression ILIKE $${params.length} OR prompt->>'en' ILIKE $${params.length} OR id ILIKE $${params.length})`);
  }

  const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const countRes = await db.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM item_bank ${where}`, params);
  const total = Number(countRes.rows[0]?.count || '0');

  const limit = Math.max(1, Math.min(100, Number(opts.limit || 25)));
  const offset = Math.max(0, Number(opts.offset || 0));
  params.push(limit, offset);

  const res = await db.query<Record<string, unknown>>(
    `SELECT * FROM item_bank ${where} ORDER BY id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return { items: res.rows.map(mapProblemRow), total };
}

export async function createProblemItem(p: ProblemDef): Promise<ProblemDef> {
  const db = getDb();
  const res = await db.query<Record<string, unknown>>(
    `INSERT INTO item_bank (
       id, topic, topic_label, misconception_id, difficulty, prompt, expression,
       options, correct_answer, expected_reasoning_hint, worked_solution,
       wrong_hint, default_wrong_reasoning, default_right_reasoning
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
     ON CONFLICT (id) DO UPDATE SET
       topic = EXCLUDED.topic,
       topic_label = EXCLUDED.topic_label,
       misconception_id = EXCLUDED.misconception_id,
       difficulty = EXCLUDED.difficulty,
       prompt = EXCLUDED.prompt,
       expression = EXCLUDED.expression,
       options = EXCLUDED.options,
       correct_answer = EXCLUDED.correct_answer,
       expected_reasoning_hint = EXCLUDED.expected_reasoning_hint,
       worked_solution = EXCLUDED.worked_solution,
       wrong_hint = EXCLUDED.wrong_hint,
       default_wrong_reasoning = EXCLUDED.default_wrong_reasoning,
       default_right_reasoning = EXCLUDED.default_right_reasoning
     RETURNING *`,
    [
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
      JSON.stringify(p.defaultRightReasoning),
    ]
  );
  return mapProblemRow(res.rows[0]);
}

export async function deleteProblemItem(id: string): Promise<{ deleted: boolean; reason?: string }> {
  const db = getDb();
  const used = await db.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM attempts WHERE problem_id = $1',
    [id]
  );
  if (Number(used.rows[0]?.count || '0') > 0) {
    return { deleted: false, reason: 'This question already has student attempts and cannot be deleted.' };
  }
  const res = await db.query('DELETE FROM item_bank WHERE id = $1', [id]);
  return { deleted: (res.rowCount || 0) > 0 };
}

export async function createStudentInBatch(input: {
  name: string;
  nameBn?: string;
  phone: string;
  grade?: string;
  gradeBn?: string;
  targetExam?: string;
  isMinor: boolean;
  batchId: string;
}): Promise<{ id: string; name: string; nameBn: string; phone: string; grade: string; batchId: string; isMinor: boolean }> {
  const db = getDb();
  const slug = input.name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 30);
  const id = `${slug || 'student'}_${crypto.randomBytes(3).toString('hex')}`;
  const initials = input.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('') || 'ST';

  const rollNumber = await getNextRollNumber(input.batchId);

  const res = await db.query<Record<string, unknown>>(
    `INSERT INTO users (
       id, phone, role, name, name_bn, grade, grade_bn, batch_id, target_exam,
       avatar_initials, roll_number, is_minor, geniffy_space
     ) VALUES ($1,$2,'student',$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
     RETURNING id, name, name_bn, phone, roll_number, grade, batch_id, is_minor`,
    [
      id,
      input.phone,
      input.name.trim(),
      (input.nameBn || input.name).trim(),
      (input.grade || 'Class 10 · Madhyamik').trim(),
      (input.gradeBn || 'দশম শ্রেণি · মাধ্যমিক').trim(),
      input.batchId,
      (input.targetExam || 'Madhyamik').trim(),
      initials,
      rollNumber,
      input.isMinor,
      `student_${id}`,
    ]
  );
  const r = res.rows[0];
  return {
    id: String(r.id),
    name: String(r.name),
    nameBn: String(r.name_bn),
    phone: String(r.phone),
    grade: String(r.grade),
    batchId: String(r.batch_id),
    isMinor: Boolean(r.is_minor),
  };
}

export async function removeStudentFromBatch(
  studentId: string,
  batchId: string
): Promise<{ removed: boolean }> {
  const db = getDb();
  const check = await db.query<{ batch_id: string; role: string }>(
    'SELECT batch_id, role FROM users WHERE id = $1',
    [studentId]
  );
  const row = check.rows[0];
  if (!row || row.role !== 'student' || row.batch_id !== batchId) {
    return { removed: false };
  }
  await forget(studentId);
  await db.query('DELETE FROM users WHERE id = $1', [studentId]);
  return { removed: true };
}
