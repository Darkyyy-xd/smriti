/**
 * server/aggregator.ts
 * -------------------------------------------------------------------------
 * Scheduled batch aggregation job.
 * Computes misconception counts strictly from real stored Postgres attempts
 * and misconception_state rows per batch — zero batchCountHint, zero fake names!
 * Builds tomorrow's 45-min remediation class plan from the top real gaps.
 */

import { getDb } from './db.js';
import { getBatchSyllabusInfo, getMemoryMode } from './memory.js';
import { listStudentsInBatch, listTaxonomy } from './store.js';
import type { BilingualText, MisconceptionDef } from './types.js';

export interface BatchClusterView {
  misconception: MisconceptionDef;
  studentCount: number;
  recheckPendingCount: number;
  retiredCount: number;
  attemptErrorCount: number;
  sharePct: number;
  recommendedMinutes: number;
  activeStudents: string[];
  retiredStudents: string[];
}

export interface ClassPlanView {
  title: BilingualText;
  blocks: Array<{
    duration: string;
    focus: BilingualText;
    reason: BilingualText;
    misconceptionId: string;
  }>;
}

export async function runBatchAggregation(targetBatchId?: string): Promise<void> {
  const db = getDb();
  const batchesRes = targetBatchId
    ? await db.query<{ id: string }>('SELECT id FROM batches WHERE id = $1', [targetBatchId])
    : await db.query<{ id: string }>('SELECT id FROM batches');

  const taxonomy = await listTaxonomy();

  for (const batch of batchesRes.rows) {
    const batchId = batch.id;
    const totalRes = await db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM users WHERE role = 'student' AND batch_id = $1`,
      [batchId]
    );
    const totalStudents = Number(totalRes.rows[0]?.count || '0');

    const stateAggRes = await db.query<{
      misconception_id: string;
      active_cnt: string;
      recheck_cnt: string;
      retired_cnt: string;
    }>(
      `SELECT ms.misconception_id,
              COUNT(*) FILTER (WHERE ms.status = 'active')::text AS active_cnt,
              COUNT(*) FILTER (WHERE ms.status = 'recheck_pending')::text AS recheck_cnt,
              COUNT(*) FILTER (WHERE ms.status = 'retired')::text AS retired_cnt
       FROM misconception_state ms
       JOIN users u ON u.id = ms.user_id
       WHERE u.role = 'student' AND u.batch_id = $1
       GROUP BY ms.misconception_id`,
      [batchId]
    );

    const attemptAggRes = await db.query<{ misconception_id: string; err_cnt: string }>(
      `SELECT COALESCE(a.override_misconception_id, a.detected_misconception_id) AS misconception_id,
              COUNT(*)::text AS err_cnt
       FROM attempts a
       WHERE a.batch_id = $1
         AND (
           (a.is_correct = FALSE
            AND a.review_status IN ('auto', 'confirmed')
            AND a.detected_misconception_id IS NOT NULL)
           OR
           (a.review_status = 'overridden'
            AND a.override_misconception_id IS NOT NULL)
         )
       GROUP BY COALESCE(a.override_misconception_id, a.detected_misconception_id)`,
      [batchId]
    );

    const stateMap = new Map(stateAggRes.rows.map((r) => [r.misconception_id, r]));
    const errMap = new Map(attemptAggRes.rows.map((r) => [r.misconception_id, Number(r.err_cnt || '0')]));

    const ranked: Array<{
      m: MisconceptionDef;
      activeCnt: number;
      recheckCnt: number;
      retiredCnt: number;
      errCnt: number;
      sharePct: number;
      minutes: number;
    }> = [];

    for (const m of taxonomy) {
      const s = stateMap.get(m.id);
      const activeCnt = Number(s?.active_cnt || '0');
      const recheckCnt = Number(s?.recheck_cnt || '0');
      const retiredCnt = Number(s?.retired_cnt || '0');
      const errCnt = errMap.get(m.id) || 0;
      const sharePct = totalStudents > 0 ? Math.round((activeCnt / totalStudents) * 100) : 0;
      const minutes = activeCnt === 0 ? 0 : sharePct >= 50 ? 18 : sharePct >= 25 ? 12 : 8;

      await db.query(
        `INSERT INTO batch_aggregates (
           batch_id, misconception_id, affected_student_count, recheck_pending_count,
           retired_count, attempt_error_count, total_batch_students, share_pct,
           recommended_minutes, computed_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NOW())
         ON CONFLICT (batch_id, misconception_id) DO UPDATE SET
           affected_student_count = EXCLUDED.affected_student_count,
           recheck_pending_count = EXCLUDED.recheck_pending_count,
           retired_count = EXCLUDED.retired_count,
           attempt_error_count = EXCLUDED.attempt_error_count,
           total_batch_students = EXCLUDED.total_batch_students,
           share_pct = EXCLUDED.share_pct,
           recommended_minutes = EXCLUDED.recommended_minutes,
           computed_at = NOW()`,
        [batchId, m.id, activeCnt, recheckCnt, retiredCnt, errCnt, totalStudents, sharePct, minutes]
      );

      ranked.push({ m, activeCnt, recheckCnt, retiredCnt, errCnt, sharePct, minutes });
    }

    ranked.sort((a, b) => b.activeCnt - a.activeCnt || b.errCnt - a.errCnt);
    const activeTop = ranked.filter((r) => r.activeCnt > 0 || r.errCnt > 0).slice(0, 3);

    const plan: ClassPlanView =
      activeTop.length === 0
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
                  en: `Once students in ${batchId} submit attempts with reasoning, the scheduled aggregator will build tomorrow's remediation plan from real data.`,
                  bn: `${batchId}-এর শিক্ষার্থীরা যুক্তিসহ উত্তর জমা দিলে এই জবটি আসল ডেটা থেকে কালকের ক্লাস প্ল্যান তৈরি করবে।`,
                },
                misconceptionId: 'none',
              },
            ],
          }
        : {
            title: {
              en: '45-Min Remediation Plan (Aggregated from Stored Attempts)',
              bn: '৪৫ মিনিটের সংশোধন ক্লাস প্ল্যান (সংরক্ষিত প্রচেষ্টা থেকে তৈরি)',
            },
            blocks: activeTop.map((item, idx) => ({
              duration:
                idx === activeTop.length - 1
                  ? `${Math.max(
                      8,
                      45 -
                        activeTop
                          .slice(0, -1)
                          .reduce((sum, x) => sum + (x.minutes || 10), 0)
                    )} min`
                  : `${item.minutes || 12} min`,
              focus: item.m.shortTag,
              reason: {
                en: `${item.activeCnt}/${totalStudents} active (${item.sharePct}%), ${item.errCnt} recorded error attempt(s). Walk through "${item.m.exampleRight}" vs "${item.m.exampleWrong}".`,
                bn: `${totalStudents} জনের মধ্যে ${item.activeCnt} জন সক্রিয় (${item.sharePct}%), ${item.errCnt}টি ভুল প্রচেষ্টা। "${item.m.exampleWrong}" বনাম "${item.m.exampleRight}" বোর্ডে দেখাও।`,
              },
              misconceptionId: item.m.id,
            })),
          };

    await db.query(
      `INSERT INTO batch_class_plans (batch_id, plan, computed_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (batch_id) DO UPDATE SET
         plan = EXCLUDED.plan,
         computed_at = NOW()`,
      [batchId, JSON.stringify(plan)]
    );
  }
}

export async function getTeacherBatchView(batchId: string) {
  const db = getDb();
  const batchRes = await db.query<{ name: string }>('SELECT name FROM batches WHERE id = $1', [batchId]);
  const batchName = batchRes.rows[0]?.name || batchId;
  const syllabus = await getBatchSyllabusInfo(batchId);
  const students = await listStudentsInBatch(batchId);
  const taxonomy = await listTaxonomy();
  const taxMap = new Map(taxonomy.map((m) => [m.id, m]));

  // Ensure aggregates exist for this batch
  const aggCheck = await db.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM batch_aggregates WHERE batch_id = $1',
    [batchId]
  );
  if (Number(aggCheck.rows[0]?.count || '0') === 0) {
    await runBatchAggregation(batchId);
  }

  const aggRes = await db.query<Record<string, unknown>>(
    `SELECT * FROM batch_aggregates
     WHERE batch_id = $1
     ORDER BY affected_student_count DESC, attempt_error_count DESC, misconception_id ASC`,
    [batchId]
  );

  const planRes = await db.query<{ plan: ClassPlanView; computed_at: Date }>(
    'SELECT plan, computed_at FROM batch_class_plans WHERE batch_id = $1',
    [batchId]
  );

  const pendingReviewRes = await db.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM attempts
     WHERE batch_id = $1 AND needs_teacher_review = TRUE AND review_status = 'pending'`,
    [batchId]
  );

  const clusters: BatchClusterView[] = aggRes.rows
    .map((r) => {
      const miscId = String(r.misconception_id);
      const m = taxMap.get(miscId);
      if (!m) return null;
      return {
        misconception: m,
        studentCount: Number(r.affected_student_count || 0),
        recheckPendingCount: Number(r.recheck_pending_count || 0),
        retiredCount: Number(r.retired_count || 0),
        attemptErrorCount: Number(r.attempt_error_count || 0),
        sharePct: Number(r.share_pct || 0),
        recommendedMinutes: Number(r.recommended_minutes || 0),
        activeStudents: students
          .filter((s) => s.activeMisconceptions.includes(miscId))
          .map((s) => s.name),
        retiredStudents: students
          .filter((s) => s.retiredMisconceptions.includes(miscId))
          .map((s) => s.name),
      };
    })
    .filter((c): c is BatchClusterView => c !== null);

  return {
    batchSpace: batchId,
    batchName,
    batchSize: students.length,
    memoryMode: getMemoryMode(),
    syllabus,
    clusters,
    tomorrowPlan: planRes.rows[0]?.plan || null,
    lastAggregatedAt: planRes.rows[0]?.computed_at
      ? planRes.rows[0].computed_at.toISOString()
      : null,
    pendingReviewCount: Number(pendingReviewRes.rows[0]?.count || '0'),
    recentStudents: students,
  };
}

let intervalHandle: NodeJS.Timeout | null = null;

export function startAggregationScheduler(): void {
  if (intervalHandle) return;
  const intervalMs = Math.max(60_000, Number(process.env.AGGREGATION_INTERVAL_MS || 3_600_000));
  intervalHandle = setInterval(() => {
    runBatchAggregation().catch((err) => {
      console.error('[Aggregation Scheduler Error]', err);
    });
  }, intervalMs);
  // Allow Node to exit cleanly even if timer is active
  if (typeof intervalHandle.unref === 'function') intervalHandle.unref();
}
