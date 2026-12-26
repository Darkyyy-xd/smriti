import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import {
  canTeacherAccessStudent,
  clearSessionCookie,
  getActiveConsentForUser,
  normalizePhone,
  rejectOtherStudentId,
  requestOtpChallenge,
  requireAuth,
  requireConsent,
  requireRole,
  revokeSession,
  SESSION_COOKIE_NAME,
  setSessionCookie,
  verifyOtpAndCreateSession,
} from './auth.js';
import {
  getTeacherBatchView,
  runBatchAggregation,
  startAggregationScheduler,
} from './aggregator.js';
import { getDb, initDb } from './db.js';
import { getItemBankSummary } from './itemBank.js';
import {
  addBatchSyllabusFile,
  correctMisconception,
  getBatchSyllabusContext,
  getBatchSyllabusInfo,
  getMemoryContext,
  getMemoryLogs,
  getMemoryMode,
  recall,
  remember,
} from './memory.js';
import {
  advanceStudentSessionDay,
  createProblemItem,
  createStudentInBatch,
  createTaxonomyItem,
  deleteProblemItem,
  deleteTaxonomyItem,
  getNextRollNumber,
  getProblemById,
  getRosterEntryForTeacher,
  getSimulatedNow,
  getStudentProfileDetails,
  getTaxonomyById,
  getUserMisconceptionStates,
  getUserTotalAttempts,
  grantConsent,
  listProblemItems,
  listStudentsInBatch,
  listTaxonomy,
  pickNextProblemForUser,
  recordConceptMatchedCorrect,
  recordMisconceptionFailure,
  removeStudentFromBatch,
  resetStudentProgress,
  setTaxonomyApproval,
  updateDemoFlags,
  withdrawConsentAndForget,
} from './store.js';
import {
  analyzeReasoning,
  buildDelimitedUserContext,
  buildOpeningMessage,
  buildStaticSystemPrompt,
  generateTutorFeedback,
  getLlmMode,
} from './tutor.js';
import type { AuthUser, Language } from './types.js';

export const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  })
);
app.use(cookieParser());
app.use(express.json({ limit: '1mb' }));

async function composeSessionState(
  user: AuthUser,
  topic = 'auto',
  opts?: { forceRecall?: boolean; skipRecall?: boolean; cachedBriefing?: string; cachedSyllabus?: string }
) {
  const states = await getUserMisconceptionStates(user.id);
  const taxonomy = await listTaxonomy();
  const taxMap = new Map(taxonomy.map((m) => [m.id, m]));
  const totalAttempts = await getUserTotalAttempts(user.id);
  const consent = await getActiveConsentForUser(user.id);

  const { problem, focusState, isRecheckDue } = await pickNextProblemForUser(user.id, topic);
  const effectiveTopic = topic && topic !== 'auto' ? topic : problem.topic;

  // Per-session cached briefing & per-topic cached syllabus context (cuts Geniffy calls per answer!)
  let briefingText = opts?.cachedBriefing ?? '';
  if (!opts?.skipRecall) {
    const recalled = await recall(user.id, effectiveTopic, {
      forceRefresh: opts?.forceRecall,
      cacheScope: user.id,
    });
    briefingText = recalled.text;
  }

  const syllabusContext =
    opts?.cachedSyllabus ?? (await getBatchSyllabusContext(user.batchId, effectiveTopic));
  const syllabusInfo = await getBatchSyllabusInfo(user.batchId);

  const activeMisconception = focusState ? taxMap.get(focusState.misconceptionId) || null : null;
  const activeIds = states.filter((s) => s.status === 'active').map((s) => s.misconceptionId);
  const recheckIds = states
    .filter((s) => s.status === 'recheck_pending')
    .map((s) => s.misconceptionId);
  const retiredIds = states.filter((s) => s.status === 'retired').map((s) => s.misconceptionId);
  const streakByMisconception: Record<string, number> = {};
  for (const s of states) streakByMisconception[s.misconceptionId] = s.streak;

  if (opts?.forceRecall && user.demoSteps.returned && activeIds.length > 0) {
    await updateDemoFlags(user.id, { retrieved: true });
    user.demoSteps.retrieved = true;
  }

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

  // Preview shows static system prompt + delimited user context (NO untrusted notes inside system prompt)
  const promptPreview = [
    '=== SYSTEM (static) ===',
    buildStaticSystemPrompt(),
    '',
    '=== USER CONTEXT (delimited, escaped, capped) ===',
    buildDelimitedUserContext({
      studentName: user.name,
      briefingText,
      syllabusContext,
    }),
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
      totalAttempts,
      sessionDay: user.sessionDay,
    },
    consent,
    memoryMode: getMemoryMode(),
    llmMode: getLlmMode(),
    currentProblem: problem,
    activeMisconception,
    isRecheckDue,
    recheckStage: focusState?.recheckStage || 0,
    masteredList: retiredIds.map((id) => taxMap.get(id)).filter(Boolean),
    briefingText,
    openingMessage,
    systemPromptPreview: promptPreview,
    demoSteps: user.demoSteps,
    syllabusLoaded: syllabusInfo.loaded,
    syllabusFilename: syllabusInfo.filename,
    lastUpdated: new Date().toISOString(),
  };
}

// ---------- Public health & DPDP compliance notice ----------

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    memoryMode: getMemoryMode(),
    llmMode: getLlmMode(),
    itemBankCounts: getItemBankSummary(),
  });
});

app.get('/api/legal/dpdp', (_req, res) => {
  res.json({
    dataFiduciary: process.env.DATA_FIDUCIARY_NAME || 'PENDING_COUNSEL_CONFIRMATION',
    retentionDays: Number(process.env.DATA_RETENTION_DAYS || 365),
    counselReviewStatus: process.env.COUNSEL_REVIEW_STATUS || 'pending',
    reviewChecklist: 'docs/DPDP_LEGAL_REVIEW.md',
    minorConsentRequiredUnderAge: 18,
    withdrawalTriggersForgetSpace: true,
  });
});

// ---------- Authentication (school/centre-issued accounts + phone OTP + HttpOnly cookie) ----------

app.get('/api/batches', async (_req: Request, res: Response) => {
  try {
    const db = getDb();
    const r = await db.query<{ id: string; name: string; board: string }>(
      'SELECT id, name, board FROM batches ORDER BY created_at ASC, name ASC'
    );
    res.json({ batches: r.rows });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list batches' });
  }
});

app.post('/api/auth/signup', async (req: Request, res: Response) => {
  try {
    const {
      name,
      nameBn,
      phone,
      role = 'student',
      grade,
      batchId: requestedBatchId,
      newBatchName,
      isMinor = true,
    } = req.body as {
      name?: string;
      nameBn?: string;
      phone?: string;
      role?: 'student' | 'teacher';
      grade?: string;
      batchId?: string;
      newBatchName?: string;
      isMinor?: boolean;
    };

    if (!name?.trim() || !phone?.trim()) {
      res.status(400).json({ error: 'Name and phone number are required.' });
      return;
    }
    const safeRole: 'student' | 'teacher' = role === 'teacher' ? 'teacher' : 'student';
    const normalized = normalizePhone(phone);
    if (!normalized || normalized.length < 8) {
      res.status(400).json({ error: 'Please enter a valid phone number.' });
      return;
    }

    const db = getDb();

    // Resolve or create batch
    let batchId = (requestedBatchId || 'batch_10a_foundation').trim();
    if (safeRole === 'teacher' && newBatchName?.trim()) {
      const cleanBatchSlug = newBatchName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 28);
      batchId = `batch_${cleanBatchSlug || crypto.randomBytes(3).toString('hex')}`;
      await db.query(
        `INSERT INTO batches (id, name, board)
         VALUES ($1, $2, 'WBBSE Madhyamik')
         ON CONFLICT (id) DO NOTHING`,
        [batchId, newBatchName.trim()]
      );
    } else {
      const batchCheck = await db.query('SELECT id FROM batches WHERE id = $1', [batchId]);
      if (batchCheck.rows.length === 0) {
        res.status(400).json({ error: 'Selected class/batch does not exist.' });
        return;
      }
    }

    const existing = await db.query<{ id: string; phone_verified: boolean }>(
      'SELECT id, phone_verified FROM users WHERE phone = $1',
      [normalized]
    );

    if (existing.rows.length > 0 && existing.rows[0].phone_verified) {
      res.status(409).json({
        error: 'An account with this phone number already exists. Please sign in.',
      });
      return;
    }

    if (existing.rows.length > 0 && !existing.rows[0].phone_verified) {
      // Update unverified registration & resend OTP
      const existingId = existing.rows[0].id;
      const geniffySpace = safeRole === 'student' ? `student_${existingId}` : batchId;
      await db.query(
        `UPDATE users
         SET role = $2, name = $3, name_bn = $4, grade = $5, batch_id = $6,
             is_minor = $7, geniffy_space = $8
         WHERE id = $1`,
        [
          existingId,
          safeRole,
          name.trim(),
          (nameBn || name).trim(),
          (grade || (safeRole === 'teacher' ? 'Maths Teacher' : 'Class 10 · Madhyamik')).trim(),
          batchId,
          safeRole === 'student' ? Boolean(isMinor) : false,
          geniffySpace,
        ]
      );
    } else {
      const slug = name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '')
        .slice(0, 28);
      const id = `${slug || safeRole}_${crypto.randomBytes(3).toString('hex')}`;
      const initials =
        name
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((w) => w[0]?.toUpperCase() || '')
          .join('') || (safeRole === 'teacher' ? 'TR' : 'ST');
      const geniffySpace = safeRole === 'student' ? `student_${id}` : batchId;
      const rollNumber = safeRole === 'student' ? await getNextRollNumber(batchId) : null;

      await db.query(
        `INSERT INTO users (
           id, phone, role, name, name_bn, grade, grade_bn, batch_id, target_exam,
           avatar_initials, roll_number, is_minor, phone_verified, geniffy_space
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,FALSE,$13)`,
        [
          id,
          normalized,
          safeRole,
          name.trim(),
          (nameBn || name).trim(),
          (grade || (safeRole === 'teacher' ? 'Maths Teacher' : 'Class 10 · Madhyamik')).trim(),
          safeRole === 'teacher' ? 'গণিত শিক্ষক' : 'দশম শ্রেণি · মাধ্যমিক',
          batchId,
          safeRole === 'teacher' ? 'WBBSE Madhyamik' : 'Madhyamik',
          initials,
          rollNumber,
          safeRole === 'student' ? Boolean(isMinor) : false,
          geniffySpace,
        ]
      );
    }

    await runBatchAggregation(batchId).catch(() => {});
    const otpRes = await requestOtpChallenge(normalized);
    res.status(201).json({ ...otpRes, phone: normalized, batchId });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Sign up failed' });
  }
});

app.post('/api/auth/request-otp', async (req: Request, res: Response) => {
  try {
    const phone = String(req.body?.phone || '');
    const result = await requestOtpChallenge(phone);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'OTP request failed' });
  }
});

app.post('/api/auth/verify-otp', async (req: Request, res: Response) => {
  try {
    const phone = String(req.body?.phone || '');
    const code = String(req.body?.code || '');
    const { user, rawToken } = await verifyOtpAndCreateSession(phone, code);
    setSessionCookie(res, rawToken);
    const consent = await getActiveConsentForUser(user.id);
    res.json({ user, consent });
  } catch (err) {
    res.status(401).json({ error: err instanceof Error ? err.message : 'OTP verification failed' });
  }
});

app.post('/api/auth/logout', async (req: Request, res: Response) => {
  try {
    await revokeSession(req.cookies?.[SESSION_COOKIE_NAME] as string | undefined);
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch {
    clearSessionCookie(res);
    res.json({ ok: true });
  }
});

app.get('/api/auth/me', requireAuth, async (req: Request, res: Response) => {
  const consent = await getActiveConsentForUser(req.user!.id);
  res.json({ user: req.user, consent });
});

// ---------- Consent (DPDP parental consent gate + withdrawal triggers forgetSpace) ----------

app.get('/api/consent', requireAuth, async (req: Request, res: Response) => {
  const consent = await getActiveConsentForUser(req.user!.id);
  res.json({ consent, isMinor: req.user!.isMinor });
});

app.post('/api/consent', requireAuth, async (req: Request, res: Response) => {
  try {
    const user = req.user!;
    if (rejectOtherStudentId(req, res, req.body?.studentId)) return;

    const { guardianName, guardianPhone, guardianRelation, purpose } = req.body as {
      guardianName?: string;
      guardianPhone?: string;
      guardianRelation?: string;
      purpose?: string;
    };

    const cleanPurpose =
      (purpose || '').trim() ||
      'Adaptive mathematics tutoring, misconception memory tracking, and anonymised batch-level teacher remediation planning.';

    if (user.isMinor) {
      if (!guardianName?.trim() || !guardianPhone?.trim()) {
        res.status(400).json({
          error: 'Guardian name and phone are required for under-18 parental consent.',
        });
        return;
      }
    }

    const ipHash = req.ip
      ? crypto.createHash('sha256').update(req.ip).digest('hex').slice(0, 16)
      : null;

    const consent = await grantConsent({
      userId: user.id,
      guardianName: user.isMinor ? guardianName!.trim() : null,
      guardianPhone: user.isMinor ? guardianPhone!.trim() : null,
      guardianRelation: user.isMinor ? (guardianRelation || 'parent').trim() : null,
      purpose: cleanPurpose,
      isMinorConsent: user.isMinor,
      ipHash,
      userAgent: String(req.headers['user-agent'] || '').slice(0, 200) || null,
    });

    res.status(201).json({ consent });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to record consent' });
  }
});

async function handleWithdrawConsent(req: Request, res: Response) {
  try {
    if (rejectOtherStudentId(req, res, req.body?.studentId)) return;
    const result = await withdrawConsentAndForget(req.user!.id);
    res.json({ ok: true, status: 'withdrawn', forgetRequestId: result.requestId });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Consent withdrawal failed' });
  }
}

app.delete('/api/consent', requireAuth, handleWithdrawConsent);
app.post('/api/consent/withdraw', requireAuth, handleWithdrawConsent);

// ---------- Student Session Routes (identity derived strictly from cookie!) ----------

app.get('/api/session', requireAuth, requireRole('student'), async (req: Request, res: Response) => {
  try {
    if (rejectOtherStudentId(req, res, req.query.studentId ? String(req.query.studentId) : undefined)) {
      return;
    }
    const topic = String(req.query.topic || 'auto');
    const session = await composeSessionState(req.user!, topic, { forceRecall: false });
    res.json(session);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to load session' });
  }
});

app.post(
  '/api/session/return',
  requireAuth,
  requireRole('student'),
  async (req: Request, res: Response) => {
    try {
      if (rejectOtherStudentId(req, res, req.body?.studentId)) return;
      const days = Math.max(1, Math.min(14, Number(req.body?.days || 3)));
      const newDay = await advanceStudentSessionDay(req.user!.id, days);
      req.user!.sessionDay = newDay;
      req.user!.demoSteps.returned = true;
      const topic = String(req.body?.topic || 'auto');
      const session = await composeSessionState(req.user!, topic, { forceRecall: true });
      res.json(session);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to advance day' });
    }
  }
);

app.post(
  '/api/session/reset',
  requireAuth,
  requireRole('student'),
  async (req: Request, res: Response) => {
    try {
      if (rejectOtherStudentId(req, res, req.body?.studentId)) return;
      await resetStudentProgress(req.user!.id);
      req.user!.sessionDay = 1;
      req.user!.demoSteps = { saved: false, returned: false, retrieved: false, continued: false };
      const session = await composeSessionState(req.user!, 'auto', { forceRecall: true });
      res.json(session);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to reset session' });
    }
  }
);

// Audited legacy path patterns: ALWAYS enforce ownership (403 for any other student ID!)
app.get('/api/session/:studentId', requireAuth, async (req: Request, res: Response) => {
  const targetId = String(req.params.studentId);
  if (req.user!.id !== targetId) {
    const allowed = await canTeacherAccessStudent(req.user!, targetId);
    if (!allowed) {
      res.status(403).json({ error: 'Forbidden: cannot access another student session.' });
      return;
    }
    const db = getDb();
    const uRes = await db.query<Record<string, unknown>>('SELECT * FROM users WHERE id = $1', [
      targetId,
    ]);
    const row = uRes.rows[0];
    if (!row) {
      res.status(404).json({ error: 'Student not found' });
      return;
    }
    const targetUser: AuthUser = {
      id: String(row.id),
      phone: String(row.phone),
      role: 'student',
      name: String(row.name),
      nameBn: String(row.name_bn),
      grade: String(row.grade || ''),
      gradeBn: String(row.grade_bn || ''),
      batchId: String(row.batch_id),
      targetExam: String(row.target_exam || ''),
      avatarInitials: String(row.avatar_initials || ''),
      isMinor: Boolean(row.is_minor),
      geniffySpace: String(row.geniffy_space),
      sessionDay: Number(row.session_day || 1),
      demoSteps: {
        saved: Boolean(row.demo_saved),
        returned: Boolean(row.demo_returned),
        retrieved: Boolean(row.demo_retrieved),
        continued: Boolean(row.demo_continued),
      },
    };
    const session = await composeSessionState(targetUser, String(req.query.topic || 'auto'));
    res.json(session);
    return;
  }
  const session = await composeSessionState(req.user!, String(req.query.topic || 'auto'));
  res.json(session);
});

app.post('/api/session/:studentId/return', requireAuth, async (req: Request, res: Response) => {
  if (rejectOtherStudentId(req, res, String(req.params.studentId))) return;
  res.status(400).json({ error: 'Use POST /api/session/return without studentId in path.' });
});

app.post('/api/session/:studentId/reset', requireAuth, async (req: Request, res: Response) => {
  if (rejectOtherStudentId(req, res, String(req.params.studentId))) return;
  res.status(400).json({ error: 'Use POST /api/session/reset without studentId in path.' });
});

// ---------- Core Attempt Route (auth + student role + IDOR check + CONSENT GATE!) ----------

app.post(
  '/api/attempt',
  requireAuth,
  requireRole('student'),
  requireConsent,
  async (req: Request, res: Response) => {
    try {
      const user = req.user!;
      if (rejectOtherStudentId(req, res, req.body?.studentId)) return;

      const { problemId, selectedAnswer, reasoning, language = 'en' } = req.body as {
        problemId?: string;
        selectedAnswer?: string;
        reasoning?: string;
        language?: Language;
      };

      if (!problemId || !selectedAnswer) {
        res.status(400).json({ error: 'problemId and selectedAnswer are required.' });
        return;
      }

      const problem = await getProblemById(problemId);
      if (!problem) {
        res.status(404).json({ error: `Problem not found: ${problemId}` });
        return;
      }

      const isCorrect = selectedAnswer === problem.correctAnswer;
      const cleanReasoning = String(reasoning || '').trim();
      const topicTaxonomy = await listTaxonomy(problem.topic);

      // 1. Analyze free-text reasoning against taxonomy with confidence score
      const analysis = await analyzeReasoning({
        problem,
        selectedAnswer,
        isCorrectAnswer: isCorrect,
        reasoning: cleanReasoning,
        topicTaxonomy,
      });

      const chosenOption = problem.options.find((o) => o.value === selectedAnswer);
      const triggeredMiscId = !isCorrect
        ? analysis.tag !== 'correct_concept' && analysis.tag !== 'unclear'
          ? analysis.tag
          : chosenOption?.triggersMisconception || problem.misconceptionId
        : null;
      const detectedMisconception = triggeredMiscId
        ? await getTaxonomyById(triggeredMiscId)
        : null;

      // 2. Use CACHED briefing & syllabus context (zero extra recall calls!)
      const recalled = await recall(user.id, problem.topic, {
        forceRefresh: false,
        cacheScope: user.id,
      });
      const syllabusContext = await getBatchSyllabusContext(user.batchId, problem.topic);

      const simulatedNow = await getSimulatedNow(user.id);
      const todayStr = simulatedNow.toISOString().slice(0, 10);
      const safeSaidAt = new Date(Math.min(simulatedNow.getTime(), Date.now() - 1000)).toISOString();

      // 3. Only save confirmed facts to Geniffy! Low-confidence tags go to teacher review queue instead.
      let savedMemory: { id: string; memoryId: number | null; sourceId: string; requestId: string } | null =
        null;

      if (!analysis.needsTeacherReview) {
        const memoryMessage = isCorrect
          ? `On ${todayStr} (${problem.topicLabel.en}, Day ${user.sessionDay}): Solved "${problem.expression}" correctly with concept-matched reasoning: "${cleanReasoning}".`
          : `On ${todayStr} (${problem.topicLabel.en}, Day ${user.sessionDay}): Got "${problem.expression}" wrong (${selectedAnswer} vs ${problem.correctAnswer}). Reasoning: "${cleanReasoning}". Misconception: ${detectedMisconception?.id || problem.misconceptionId}.`;

        savedMemory = await remember(user.id, memoryMessage, {
          topic: problem.topic,
          misconceptionId: isCorrect ? problem.misconceptionId : triggeredMiscId || problem.misconceptionId,
          kind: isCorrect ? 'attempt' : 'misconception',
          title: `${problem.topicLabel.en} attempt · Day ${user.sessionDay}`,
          saidAt: safeSaidAt,
        });
      }

      // 4. Update mastery state (2 correct with concept-matched reasoning + 3-day & 7-day re-checks)
      let masteryStatus = 'active';
      let masteryStreak = 0;
      let recheckStage = 0;
      let masteredNow = false;
      let correctionEvent: {
        oldMemoryId: string;
        newSourceId: string | null;
        requestId: string;
        correctedExact: boolean;
      } | null = null;

      if (!analysis.needsTeacherReview) {
        if (!isCorrect && triggeredMiscId) {
          await recordMisconceptionFailure({
            userId: user.id,
            misconceptionId: triggeredMiscId,
            topic: problem.topic,
            geniffySourceId: savedMemory?.sourceId || null,
            geniffyMemoryId: savedMemory?.memoryId ?? null,
            seenAt: simulatedNow,
          });
          await updateDemoFlags(user.id, { saved: true });
          user.demoSteps.saved = true;
          masteryStatus = 'active';
        } else if (isCorrect && analysis.isCorrectConcept) {
          const transition = await recordConceptMatchedCorrect({
            userId: user.id,
            misconceptionId: problem.misconceptionId,
            topic: problem.topic,
            simulatedNow,
          });
          if (transition.state) {
            masteryStatus = transition.state.status;
            masteryStreak = transition.state.streak;
            recheckStage = transition.state.recheckStage;
            if (transition.state.status === 'recheck_pending' && user.demoSteps.returned) {
              await updateDemoFlags(user.id, { retrieved: true });
            }
            if (transition.transitionedToRetired) {
              masteredNow = true;
              await updateDemoFlags(user.id, { continued: true });
              user.demoSteps.continued = true;

              const misc = await getTaxonomyById(problem.misconceptionId);
              const retiredText = `RETIRED on ${todayStr} (Day ${user.sessionDay}): ${user.name} passed 2 consecutive concept-matched checks plus 3-day and 7-day spaced re-checks for "${misc?.title.en || problem.misconceptionId}".`;
              const corrected = await correctMisconception({
                userId: user.id,
                misconceptionId: problem.misconceptionId,
                topic: problem.topic,
                newText: retiredText,
                targetMemoryId: transition.previousMemoryId,
                targetSourceId: transition.previousSourceId,
              });
              correctionEvent = {
                oldMemoryId: corrected.oldMemoryId,
                newSourceId: corrected.newSourceId,
                requestId: corrected.requestId,
                correctedExact: corrected.correctedExact,
              };
            }
          }
        }
      }

      // 5. Persist attempt row in Postgres (no Geniffy memory text mirror!)
      const db = getDb();
      const attemptId = `att_${crypto.randomBytes(8).toString('hex')}`;
      await db.query(
        `INSERT INTO attempts (
           id, user_id, batch_id, problem_id, topic, selected_answer, is_correct,
           reasoning, detected_misconception_id, reasoning_tag, reasoning_is_correct_concept,
           reasoning_confidence, reasoning_provider, reasoning_rationale,
           needs_teacher_review, review_status, geniffy_source_id, geniffy_memory_id, session_day
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)`,
        [
          attemptId,
          user.id,
          user.batchId,
          problem.id,
          problem.topic,
          selectedAnswer,
          isCorrect,
          cleanReasoning,
          triggeredMiscId,
          analysis.tag,
          analysis.isCorrectConcept,
          analysis.confidence,
          analysis.provider,
          analysis.rationale,
          analysis.needsTeacherReview,
          analysis.needsTeacherReview ? 'pending' : 'auto',
          savedMemory?.sourceId || null,
          savedMemory?.memoryId ?? null,
          user.sessionDay,
        ]
      );

      // Update batch aggregate quietly so teacher view stays fresh
      runBatchAggregation(user.batchId).catch(() => {});

      const feedbackMessage = await generateTutorFeedback({
        studentName: user.name,
        studentNameBn: user.nameBn,
        problem,
        selectedAnswer,
        reasoning: cleanReasoning,
        isCorrect,
        detectedMisconception,
        masteryStatus,
        masteryStreak,
        recheckStage,
        queuedForReview: analysis.needsTeacherReview,
        briefingText: recalled.text,
        syllabusContext,
        language,
      });

      // Skip the second Geniffy recall after mastery/attempt! Reuse cached briefing + syllabus.
      const nextState = await composeSessionState(user, 'auto', {
        skipRecall: true,
        cachedBriefing: recalled.text,
        cachedSyllabus: syllabusContext,
      });

      res.json({
        attemptId,
        isCorrect,
        detectedMisconception,
        reasoningAnalysis: analysis,
        queuedForReview: analysis.needsTeacherReview,
        masteredNow,
        masteryStatus,
        masteryStreak,
        recheckStage,
        feedbackMessage,
        workedSolution: problem.workedSolution,
        savedMemory: savedMemory
          ? {
              id: savedMemory.id,
              sourceId: savedMemory.sourceId,
              memoryId: savedMemory.memoryId,
              requestId: savedMemory.requestId,
            }
          : null,
        correctionEvent,
        state: nextState,
      });
    } catch (err) {
      console.error('[Attempt error]', err);
      res.status(500).json({ error: err instanceof Error ? err.message : 'Attempt failed' });
    }
  }
);

// ---------- Memory Inspector & Erasure Routes (auth + self/batch checks!) ----------

app.get('/api/memory', requireAuth, requireRole('student'), async (req: Request, res: Response) => {
  try {
    if (rejectOtherStudentId(req, res, req.query.studentId ? String(req.query.studentId) : undefined)) {
      return;
    }
    const cue = String(req.query.cue || 'math misconceptions and progress');
    const [briefing, ctx, batchSyllabusContext, logs] = await Promise.all([
      recall(req.user!.id, cue, { forceRefresh: false, cacheScope: req.user!.id }),
      getMemoryContext(req.user!.id, cue),
      getBatchSyllabusContext(req.user!.batchId, cue),
      getMemoryLogs(req.user!.geniffySpace),
    ]);
    res.json({
      spaceName: req.user!.geniffySpace,
      memoryMode: getMemoryMode(),
      briefing: briefing.text,
      contextText: ctx.contextText,
      items: ctx.items,
      batchSyllabusContext,
      logs,
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Memory inspection failed' });
  }
});

app.delete('/api/memory', requireAuth, requireRole('student'), async (req: Request, res: Response) => {
  try {
    if (rejectOtherStudentId(req, res, req.body?.studentId)) return;
    await resetStudentProgress(req.user!.id);
    req.user!.sessionDay = 1;
    req.user!.demoSteps = { saved: false, returned: false, retrieved: false, continued: false };
    const nextState = await composeSessionState(req.user!, 'auto', { forceRecall: true });
    res.json({ ok: true, state: nextState });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Forget failed' });
  }
});

// Audited legacy path patterns: strictly reject other students with 403!
app.get('/api/memory/:studentId', requireAuth, async (req: Request, res: Response) => {
  const targetId = String(req.params.studentId);
  if (req.user!.id !== targetId) {
    const allowed = await canTeacherAccessStudent(req.user!, targetId);
    if (!allowed) {
      res.status(403).json({ error: 'Forbidden: cannot read another student memory space.' });
      return;
    }
  }
  const db = getDb();
  const uRes = await db.query<{ batch_id: string; geniffy_space: string }>(
    'SELECT batch_id, geniffy_space FROM users WHERE id = $1',
    [targetId]
  );
  const target = uRes.rows[0];
  if (!target) {
    res.status(404).json({ error: 'Student not found' });
    return;
  }
  const cue = String(req.query.cue || 'math misconceptions and progress');
  const [briefing, ctx, batchSyllabusContext, logs] = await Promise.all([
    recall(targetId, cue, { forceRefresh: false, cacheScope: targetId }),
    getMemoryContext(targetId, cue),
    getBatchSyllabusContext(target.batch_id, cue),
    getMemoryLogs(target.geniffy_space),
  ]);
  res.json({
    spaceName: target.geniffy_space,
    memoryMode: getMemoryMode(),
    briefing: briefing.text,
    contextText: ctx.contextText,
    items: ctx.items,
    batchSyllabusContext,
    logs,
  });
});

app.delete('/api/memory/:studentId', requireAuth, async (req: Request, res: Response) => {
  const targetId = String(req.params.studentId);
  if (req.user!.id !== targetId) {
    res.status(403).json({ error: 'Forbidden: cannot erase another student memory space.' });
    return;
  }
  await resetStudentProgress(targetId);
  res.json({ ok: true });
});

// ---------- Teacher Routes (batch-scoped RBAC; students & teachers only) ----------

app.get(
  '/api/students',
  requireAuth,
  requireRole('teacher'),
  async (req: Request, res: Response) => {
    const requestedBatch = req.query.batchId ? String(req.query.batchId) : req.user!.batchId;
    if (requestedBatch !== req.user!.batchId) {
      res.status(403).json({ error: 'Forbidden: teachers may only list students in their own batch.' });
      return;
    }
    const students = await listStudentsInBatch(requestedBatch);
    res.json({ students, memoryMode: getMemoryMode(), llmMode: getLlmMode() });
  }
);

app.get(
  '/api/teacher/batch',
  requireAuth,
  requireRole('teacher'),
  async (req: Request, res: Response) => {
    try {
      const requestedBatch = req.query.batchId ? String(req.query.batchId) : req.user!.batchId;
      if (requestedBatch !== req.user!.batchId) {
        res.status(403).json({
          error: 'Forbidden: teachers may only access aggregates for their own batch.',
        });
        return;
      }
      const data = await getTeacherBatchView(requestedBatch);
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Teacher view failed' });
    }
  }
);

app.get(
  '/api/teacher/students/:studentId',
  requireAuth,
  requireRole('teacher'),
  async (req: Request, res: Response) => {
    const targetId = String(req.params.studentId);
    const allowed = await canTeacherAccessStudent(req.user!, targetId);
    if (!allowed) {
      res.status(403).json({
        error: 'Forbidden: teachers may only inspect students in their own batch.',
      });
      return;
    }
    const states = await getUserMisconceptionStates(targetId);
    res.json({ studentId: targetId, states });
  }
);

app.get(
  '/api/teacher/students/:studentId/profile',
  requireAuth,
  requireRole('teacher'),
  async (req: Request, res: Response) => {
    try {
      const targetId = String(req.params.studentId);
      if (targetId.startsWith('roster_')) {
        const rosterProfile = await getRosterEntryForTeacher(targetId, req.user!.batchId);
        if (rosterProfile === 'FORBIDDEN') {
          res.status(403).json({
            error: 'Forbidden: teachers may only view students in their own class.',
          });
          return;
        }
        if (!rosterProfile) {
          res.status(404).json({ error: 'Student not found.' });
          return;
        }
        res.json(rosterProfile);
        return;
      }

      const allowed = await canTeacherAccessStudent(req.user!, targetId);
      if (!allowed) {
        res.status(403).json({
          error: 'Forbidden: teachers may only view students in their own class.',
        });
        return;
      }

      const [details, memoryBriefing, memoryCtx] = await Promise.all([
        getStudentProfileDetails(targetId),
        recall(targetId, 'math misconceptions, reasoning, and progress', {
          forceRefresh: true,
          cacheScope: targetId,
        }),
        getMemoryContext(targetId, 'All student attempts, explanations, mistakes, and mastery history'),
      ]);

      if (!details) {
        res.status(404).json({ error: 'Student not found.' });
        return;
      }

      res.json({
        ...details,
        memorySummary: memoryBriefing.text,
        memoryContextText: memoryCtx.contextText,
        memoryItems: memoryCtx.items,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load student profile' });
    }
  }
);

app.post(
  '/api/teacher/students',
  requireAuth,
  requireRole('teacher'),
  async (req: Request, res: Response) => {
    try {
      const { name, nameBn, phone, grade, targetExam, isMinor = true } = req.body as {
        name?: string;
        nameBn?: string;
        phone?: string;
        grade?: string;
        targetExam?: string;
        isMinor?: boolean;
      };
      if (!name?.trim() || !phone?.trim()) {
        res.status(400).json({ error: 'Student name and phone number are required.' });
        return;
      }
      const normalized = normalizePhone(phone);
      const created = await createStudentInBatch({
        name: name.trim(),
        nameBn: nameBn?.trim(),
        phone: normalized,
        grade: grade?.trim(),
        targetExam: targetExam?.trim(),
        isMinor: Boolean(isMinor),
        batchId: req.user!.batchId,
      });
      await runBatchAggregation(req.user!.batchId);
      res.status(201).json({ student: created });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to add student';
      res.status(msg.includes('unique') || msg.includes('duplicate') ? 409 : 400).json({
        error: msg.includes('unique') || msg.includes('duplicate')
          ? 'A user with that phone number already exists.'
          : msg,
      });
    }
  }
);

app.delete(
  '/api/teacher/students/:studentId',
  requireAuth,
  requireRole('teacher'),
  async (req: Request, res: Response) => {
    const result = await removeStudentFromBatch(String(req.params.studentId), req.user!.batchId);
    if (!result.removed) {
      res.status(404).json({ error: 'Student not found in your batch.' });
      return;
    }
    await runBatchAggregation(req.user!.batchId);
    res.json({ ok: true });
  }
);

app.get(
  '/api/teacher/review-queue',
  requireAuth,
  requireRole('teacher'),
  async (req: Request, res: Response) => {
    const batchId = req.user!.batchId;
    if (req.query.batchId && String(req.query.batchId) !== req.user!.batchId) {
      res.status(403).json({ error: 'Forbidden: cross-batch review queue access denied.' });
      return;
    }
    const db = getDb();
    const q = await db.query<Record<string, unknown>>(
      `SELECT a.id, a.user_id, u.name AS student_name, u.name_bn AS student_name_bn,
              a.problem_id, ib.expression, a.topic, a.selected_answer, ib.correct_answer,
              a.is_correct, a.reasoning, a.detected_misconception_id,
              a.reasoning_tag, a.reasoning_confidence, a.reasoning_rationale,
              a.needs_teacher_review, a.review_status, a.created_at
       FROM attempts a
       JOIN users u ON u.id = a.user_id
       JOIN item_bank ib ON ib.id = a.problem_id
       WHERE a.batch_id = $1
         AND (a.review_status = 'pending' OR a.created_at > NOW() - INTERVAL '7 days')
       ORDER BY (a.review_status = 'pending') DESC, a.created_at DESC
       LIMIT 50`,
      [batchId]
    );
    res.json({
      items: q.rows.map((r) => ({
        attemptId: String(r.id),
        studentName: String(r.student_name),
        studentNameBn: String(r.student_name_bn),
        problemId: String(r.problem_id),
        expression: String(r.expression),
        topic: String(r.topic),
        selectedAnswer: String(r.selected_answer),
        correctAnswer: String(r.correct_answer),
        isCorrect: Boolean(r.is_correct),
        reasoning: String(r.reasoning),
        detectedMisconceptionId: r.detected_misconception_id ? String(r.detected_misconception_id) : null,
        reasoningTag: String(r.reasoning_tag),
        reasoningConfidence: Number(r.reasoning_confidence),
        reasoningRationale: r.reasoning_rationale ? String(r.reasoning_rationale) : '',
        needsTeacherReview: Boolean(r.needs_teacher_review),
        reviewStatus: String(r.review_status),
        createdAt: new Date(String(r.created_at)).toISOString(),
      })),
    });
  }
);

app.post(
  '/api/teacher/review/:attemptId',
  requireAuth,
  requireRole('teacher'),
  async (req: Request, res: Response) => {
    try {
      const attemptId = String(req.params.attemptId);
      const { action, overrideMisconceptionId } = req.body as {
        action?: 'confirm' | 'override';
        overrideMisconceptionId?: string | null;
      };
      if (action !== 'confirm' && action !== 'override') {
        res.status(400).json({ error: 'action must be "confirm" or "override".' });
        return;
      }

      const db = getDb();
      const attRes = await db.query<Record<string, unknown>>(
        'SELECT * FROM attempts WHERE id = $1',
        [attemptId]
      );
      const att = attRes.rows[0];
      if (!att) {
        res.status(404).json({ error: 'Attempt not found.' });
        return;
      }
      if (String(att.batch_id) !== req.user!.batchId) {
        res.status(403).json({ error: 'Forbidden: attempt belongs to another batch.' });
        return;
      }

      const studentId = String(att.user_id);
      const topic = String(att.topic);
      const oldMiscId = att.detected_misconception_id ? String(att.detected_misconception_id) : null;
      let correctionRequestId: string | null = null;

      if (action === 'confirm') {
        await db.query(
          `UPDATE attempts
           SET review_status = 'confirmed', reviewed_by = $2, reviewed_at = NOW(), needs_teacher_review = FALSE
           WHERE id = $1`,
          [attemptId, req.user!.id]
        );
        if (!att.is_correct && oldMiscId) {
          const saved = await remember(
            studentId,
            `Teacher confirmed misconception (${oldMiscId}) on ${topic} attempt ${attemptId}. Reasoning: "${String(att.reasoning)}".`,
            { topic, misconceptionId: oldMiscId, kind: 'misconception', title: `Teacher confirmed · ${topic}` }
          );
          await recordMisconceptionFailure({
            userId: studentId,
            misconceptionId: oldMiscId,
            topic,
            geniffySourceId: saved.sourceId,
            geniffyMemoryId: saved.memoryId,
            seenAt: new Date(),
          });
        }
      } else {
        const newTag = overrideMisconceptionId ? String(overrideMisconceptionId).trim() : null;
        if (newTag && newTag !== 'correct_concept') {
          const valid = await getTaxonomyById(newTag);
          if (!valid) {
            res.status(400).json({ error: `Unknown misconception ID: ${newTag}` });
            return;
          }
        }
        await db.query(
          `UPDATE attempts
           SET review_status = 'overridden',
               override_misconception_id = $2,
               reviewed_by = $3,
               reviewed_at = NOW(),
               needs_teacher_review = FALSE
           WHERE id = $1`,
          [attemptId, newTag === 'correct_concept' ? null : newTag, req.user!.id]
        );

        // Feed teacher override back to Geniffy as a correction using the exact stored memory ID!
        const msRes = oldMiscId
          ? await db.query<{ geniffy_memory_id: number | null; geniffy_source_id: string | null }>(
              `SELECT geniffy_memory_id, geniffy_source_id FROM misconception_state
               WHERE user_id = $1 AND misconception_id = $2`,
              [studentId, oldMiscId]
            )
          : { rows: [] };
        const correctionText =
          newTag === 'correct_concept' || !newTag
            ? `Teacher override on attempt ${attemptId}: student reasoning was actually sound (not ${oldMiscId || 'a misconception'}).`
            : `Teacher override on attempt ${attemptId}: corrected misconception tag from "${oldMiscId || 'unclear'}" to "${newTag}".`;
        const corr = await correctMisconception({
          userId: studentId,
          misconceptionId: newTag && newTag !== 'correct_concept' ? newTag : oldMiscId || 'general',
          topic,
          newText: correctionText,
          targetMemoryId: msRes.rows[0]?.geniffy_memory_id ?? null,
          targetSourceId: msRes.rows[0]?.geniffy_source_id ?? null,
        });
        correctionRequestId = corr.requestId;

        if (newTag && newTag !== 'correct_concept') {
          await recordMisconceptionFailure({
            userId: studentId,
            misconceptionId: newTag,
            topic,
            geniffySourceId: corr.newSourceId,
            geniffyMemoryId: corr.newMemoryId,
            seenAt: new Date(),
          });
        }
      }

      await runBatchAggregation(String(att.batch_id));
      res.json({ ok: true, action, correctionRequestId });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Review failed' });
    }
  }
);

app.get(
  '/api/teacher/taxonomy',
  requireAuth,
  requireRole('teacher'),
  async (req: Request, res: Response) => {
    const items = await listTaxonomy(req.query.topic ? String(req.query.topic) : undefined);
    res.json({ taxonomy: items });
  }
);

app.post(
  '/api/teacher/taxonomy',
  requireAuth,
  requireRole('teacher'),
  async (req: Request, res: Response) => {
    try {
      const body = req.body as {
        topic?: string;
        topicLabelEn?: string;
        topicLabelBn?: string;
        titleEn?: string;
        titleBn?: string;
        shortTagEn?: string;
        shortTagBn?: string;
        exampleWrong?: string;
        exampleRight?: string;
        remediationTipEn?: string;
        remediationTipBn?: string;
      };
      if (!body.topic?.trim() || !body.titleEn?.trim() || !body.shortTagEn?.trim() || !body.exampleWrong?.trim() || !body.exampleRight?.trim()) {
        res.status(400).json({ error: 'Topic, title, short label, wrong example, and right example are required.' });
        return;
      }
      const created = await createTaxonomyItem({
        topic: body.topic,
        topicLabelEn: body.topicLabelEn || body.topic,
        topicLabelBn: body.topicLabelBn,
        titleEn: body.titleEn,
        titleBn: body.titleBn,
        shortTagEn: body.shortTagEn,
        shortTagBn: body.shortTagBn,
        exampleWrong: body.exampleWrong,
        exampleRight: body.exampleRight,
        remediationTipEn: body.remediationTipEn,
        remediationTipBn: body.remediationTipBn,
        teacherId: req.user!.id,
      });
      await runBatchAggregation(req.user!.batchId);
      res.status(201).json({ misconception: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create misconception.' });
    }
  }
);

app.patch(
  '/api/teacher/taxonomy/:id',
  requireAuth,
  requireRole('teacher'),
  async (req: Request, res: Response) => {
    const updated = await setTaxonomyApproval(
      String(req.params.id),
      Boolean(req.body?.approved),
      req.user!.id
    );
    if (!updated) {
      res.status(404).json({ error: 'Misconception not found.' });
      return;
    }
    res.json({ misconception: updated });
  }
);

app.delete(
  '/api/teacher/taxonomy/:id',
  requireAuth,
  requireRole('teacher'),
  async (req: Request, res: Response) => {
    const result = await deleteTaxonomyItem(String(req.params.id));
    if (!result.deleted) {
      res.status(400).json({ error: result.reason || 'Could not delete misconception.' });
      return;
    }
    res.json({ ok: true });
  }
);

// ---------- Teacher Question & Answer Bank Management (no coding required!) ----------

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

app.get(
  '/api/teacher/questions',
  requireAuth,
  requireRole('teacher'),
  async (req: Request, res: Response) => {
    const data = await listProblemItems({
      topic: req.query.topic ? String(req.query.topic) : undefined,
      search: req.query.search ? String(req.query.search) : undefined,
      limit: Number(req.query.limit || 25),
      offset: Number(req.query.offset || 0),
    });
    res.json({ ...data, counts: getItemBankSummary() });
  }
);

app.post(
  '/api/teacher/questions',
  requireAuth,
  requireRole('teacher'),
  async (req: Request, res: Response) => {
    try {
      const b = req.body as {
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
        res.status(400).json({ error: 'Topic, misconception, expression, at least 2 options, and the correct answer are required.' });
        return;
      }
      const misc = await getTaxonomyById(b.misconceptionId.trim());
      if (!misc) {
        res.status(400).json({ error: `Unknown misconception: ${b.misconceptionId}` });
        return;
      }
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
        res.status(400).json({ error: 'The correct answer must match one of the options.' });
        return;
      }
      const id = b.id?.trim() || `tq_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      const saved = await createProblemItem({
        id,
        topic: b.topic.trim().toLowerCase(),
        topicLabel: {
          en: (b.topicLabelEn || misc.topicLabel.en).trim(),
          bn: (b.topicLabelBn || misc.topicLabel.bn).trim(),
        },
        misconceptionId: misc.id,
        difficulty: b.difficulty || 'target',
        prompt: {
          en: (b.promptEn || 'Solve the problem and explain your reasoning:').trim(),
          bn: (b.promptBn || b.promptEn || 'সমস্যাটি সমাধান করো এবং যুক্তি লেখো:').trim(),
        },
        expression: b.expression.trim(),
        options: cleanOpts,
        correctAnswer: b.correctAnswer.trim(),
        expectedReasoningHint: {
          en: (b.reasoningHintEn || misc.remediationTip.en).trim(),
          bn: (b.reasoningHintBn || misc.remediationTip.bn).trim(),
        },
        workedSolution: {
          en: (b.workedSolutionEn || `Correct answer: ${b.correctAnswer.trim()}.`).trim(),
          bn: (b.workedSolutionBn || b.workedSolutionEn || `সঠিক উত্তর: ${b.correctAnswer.trim()}।`).trim(),
        },
        wrongHint: {
          en: (b.wrongHintEn || misc.remediationTip.en).trim(),
          bn: (b.wrongHintBn || misc.remediationTip.bn).trim(),
        },
        defaultWrongReasoning: {
          en: (b.defaultWrongReasoningEn || misc.exampleWrong).trim(),
          bn: (b.defaultWrongReasoningEn || misc.exampleWrong).trim(),
        },
        defaultRightReasoning: {
          en: (b.defaultRightReasoningEn || misc.exampleRight).trim(),
          bn: (b.defaultRightReasoningEn || misc.exampleRight).trim(),
        },
      });
      res.status(201).json({ question: saved });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save question.' });
    }
  }
);

app.post(
  '/api/teacher/questions/upload',
  requireAuth,
  requireRole('teacher'),
  upload.single('file'),
  async (req: Request, res: Response) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Please choose a .csv or .json file to upload.' });
        return;
      }
      const raw = req.file.buffer.toString('utf-8').trim();
      const filename = (req.file.originalname || '').toLowerCase();
      const taxonomy = await listTaxonomy();
      const taxMap = new Map(taxonomy.map((m) => [m.id, m]));

      let rows: Array<Record<string, unknown>> = [];
      if (filename.endsWith('.json') || raw.startsWith('[') || raw.startsWith('{')) {
        const parsed = JSON.parse(raw) as unknown;
        rows = Array.isArray(parsed)
          ? (parsed as Array<Record<string, unknown>>)
          : ((parsed as { questions?: Array<Record<string, unknown>> }).questions || []);
      } else {
        const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
        if (lines.length < 2) {
          res.status(400).json({ error: 'CSV must include a header row and at least one question row.' });
          return;
        }
        const headers = parseCsvLine(lines[0]).map((h) => h.trim());
        rows = lines.slice(1).map((line) => {
          const vals = parseCsvLine(line);
          const obj: Record<string, unknown> = {};
          headers.forEach((h, i) => {
            obj[h] = vals[i] ?? '';
          });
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
          : [r.optionA, r.optionB, r.optionC, r.optionD]
              .map((v) => String(v || '').trim())
              .filter(Boolean)
              .map((v) => ({ value: v }));

        const dedup = new Map<string, { value: string; triggersMisconception?: string }>();
        for (const o of optValues) {
          if (o.value && !dedup.has(o.value)) dedup.set(o.value, o);
        }
        if (!dedup.has(correctAnswer) || dedup.size < 2) {
          errors.push(`Row ${i + 1}: options must include at least 2 distinct values including correctAnswer.`);
          continue;
        }

        const id = String(r.id || `up_${Date.now()}_${i}`).trim();
        await createProblemItem({
          id,
          topic: String(r.topic || misc.topic).trim().toLowerCase(),
          topicLabel: misc.topicLabel,
          misconceptionId: misc.id,
          difficulty:
            r.difficulty === 'foundation' || r.difficulty === 'mastery-check'
              ? r.difficulty
              : 'target',
          prompt: {
            en: String(r.promptEn || r.prompt || 'Solve the problem:').trim(),
            bn: String(r.promptBn || r.promptEn || r.prompt || 'সমস্যাটি সমাধান করো:').trim(),
          },
          expression,
          options: Array.from(dedup.values()).map((o) => ({
            value: o.value,
            label: { en: o.value, bn: o.value },
            ...(o.value !== correctAnswer
              ? { triggersMisconception: o.triggersMisconception || misc.id }
              : {}),
          })),
          correctAnswer,
          expectedReasoningHint: {
            en: String(r.reasoningHintEn || misc.remediationTip.en).trim(),
            bn: String(r.reasoningHintBn || misc.remediationTip.bn).trim(),
          },
          workedSolution: {
            en: String(r.workedSolutionEn || r.workedSolution || `Answer: ${correctAnswer}`).trim(),
            bn: String(r.workedSolutionBn || r.workedSolutionEn || r.workedSolution || `উত্তর: ${correctAnswer}`).trim(),
          },
          wrongHint: {
            en: String(r.wrongHintEn || misc.remediationTip.en).trim(),
            bn: String(r.wrongHintBn || misc.remediationTip.bn).trim(),
          },
          defaultWrongReasoning: {
            en: misc.exampleWrong,
            bn: misc.exampleWrong,
          },
          defaultRightReasoning: {
            en: misc.exampleRight,
            bn: misc.exampleRight,
          },
        });
        imported++;
      }

      res.json({ ok: true, imported, skipped: errors.length, errors: errors.slice(0, 10) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Question upload failed.' });
    }
  }
);

app.delete(
  '/api/teacher/questions/:id',
  requireAuth,
  requireRole('teacher'),
  async (req: Request, res: Response) => {
    const result = await deleteProblemItem(String(req.params.id));
    if (!result.deleted) {
      res.status(400).json({ error: result.reason || 'Could not delete question.' });
      return;
    }
    res.json({ ok: true });
  }
);

app.post(
  '/api/teacher/aggregate',
  requireAuth,
  requireRole('teacher'),
  async (req: Request, res: Response) => {
    await runBatchAggregation(req.user!.batchId);
    const view = await getTeacherBatchView(req.user!.batchId);
    res.json({ ok: true, view });
  }
);

// ---------- Syllabus Routes (STRICTLY teacher-only!) ----------

app.post(
  '/api/syllabus/default',
  requireAuth,
  requireRole('teacher'),
  async (req: Request, res: Response) => {
    try {
      const filePath = path.join(process.cwd(), 'docs', 'wbbse-madhyamik-math-syllabus.txt');
      const buffer = fs.readFileSync(filePath);
      const result = await addBatchSyllabusFile(
        req.user!.batchId,
        'wbbse-madhyamik-math-syllabus.txt',
        buffer,
        'text/plain',
        req.user!.id
      );
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Syllabus load failed' });
    }
  }
);

app.post(
  '/api/syllabus/upload',
  requireAuth,
  requireRole('teacher'),
  upload.single('file'),
  async (req: Request, res: Response) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'No file provided' });
        return;
      }
      const result = await addBatchSyllabusFile(
        req.user!.batchId,
        req.file.originalname || 'syllabus.txt',
        req.file.buffer,
        req.file.mimetype || 'text/plain',
        req.user!.id
      );
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'File upload failed' });
    }
  }
);

// Serve built frontend in production
const distDir = path.join(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get(/^(?!\/api).*/, (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

async function start() {
  await initDb();
  await runBatchAggregation().catch((err) => {
    console.warn('[Initial aggregation warning]', err);
  });
  startAggregationScheduler();

  const PORT = Number(process.env.PORT || 3001);
  app.listen(PORT, () => {
    console.log(
      `[SmritiTutor API] http://localhost:${PORT} | Memory mode: ${getMemoryMode().toUpperCase()} | LLM: ${getLlmMode()} | DB: Postgres`
    );
  });
}

// Allow importing `app` in tests without auto-listening
if (process.env.SMRITI_SKIP_LISTEN !== 'true') {
  start().catch((err) => {
    console.error('[Startup fatal]', err);
    process.exit(1);
  });
}
