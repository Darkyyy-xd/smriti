/**
 * server/memory.ts
 * -------------------------------------------------------------------------
 * THE ONLY FILE IN THIS PROJECT THAT TALKS TO GENIFFY (server-side only).
 *
 * Security & correctness invariants:
 * - Reads GENIFFY_API_KEY strictly from server env (never exposed to browser)
 * - Derives Geniffy space strictly from server-verified userId/batchId
 * - NO local JSON files (server/data/*.json removed completely)
 * - NO local mirror of memory text in live mode (only IDs, op, status, latency)
 * - correctMisconception() corrects the EXACT stored Geniffy memory ID
 *   (or resolves it strictly by exact source.id — never by fuzzy topic/word match!)
 * - Per-session briefing cache + per-topic syllabus cache cut calls per answer
 *   from 4–7 down to 1 (or 2 when correcting a retired misconception).
 */

import crypto from 'node:crypto';
import { Geniffy, GeniffyError, type Memory, type Source } from 'geniffy';
import { getDb } from './db.js';
import { DEFAULT_BATCH_ID } from './taxonomy.js';

export type MemoryMode = 'live' | 'preview';

export interface MemoryItemView {
  id: string;
  numericId?: number;
  text: string;
  createdAt: string;
  status: 'active' | 'corrected' | 'superseded';
  topic?: string;
  misconceptionId?: string;
  sourceId?: string;
  kind: 'attempt' | 'misconception' | 'mastered' | 'syllabus' | 'note';
}

export interface MemoryLogEntry {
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
  mode: MemoryMode;
  latencyMs: number;
}

const HAS_LIVE_KEY = Boolean(process.env.GENIFFY_API_KEY && process.env.GENIFFY_API_KEY.trim().length > 0);
const MODE: MemoryMode = HAS_LIVE_KEY ? 'live' : 'preview';

const client: Geniffy | null = HAS_LIVE_KEY
  ? new Geniffy({
      apiKey: process.env.GENIFFY_API_KEY,
      baseURL: process.env.GENIFFY_BASE_URL || undefined,
    })
  : null;

// --- Caches to cut Geniffy calls per answer ---
// Briefing cached per session (key: `${sessionKey}:${cue}`), TTL 15 min
const BRIEFING_TTL_MS = 15 * 60 * 1000;
const briefingCache = new Map<string, { text: string; requestId: string; expiresAt: number }>();

// Syllabus context cached once per batch+topic (invalidated when teacher uploads new syllabus)
const SYLLABUS_TTL_MS = 60 * 60 * 1000;
const syllabusContextCache = new Map<string, { text: string; expiresAt: number }>();

// Volatile in-memory preview store used ONLY when GENIFFY_API_KEY is absent (never persisted to disk).
interface PreviewMemoryEntry {
  id: string;
  numericId: number;
  text: string;
  createdAt: string;
  status: 'active' | 'superseded';
  topic?: string;
  misconceptionId?: string;
  sourceId: string;
  kind: MemoryItemView['kind'];
}
let previewSeq = 1000;
const previewSpaces = new Map<string, PreviewMemoryEntry[]>();
const previewSyllabusText = new Map<string, { filename: string; text: string; uploadedAt: string; sourceId: string }>();

function makeRequestId(prefix = 'req'): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

async function recordAuditLog(entry: MemoryLogEntry): Promise<void> {
  // Never store raw memory text in the audit log — only op, space, requestId, summary of IDs/counts, latency.
  try {
    const db = getDb();
    await db.query(
      `INSERT INTO memory_audit_log (space, op, request_id, summary, mode, latency_ms)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [entry.space, entry.op, entry.requestId, entry.summary, entry.mode, entry.latencyMs]
    );
  } catch {
    // Non-fatal in smoke tests without DB initialized
  }
}

function logGeniffyError(op: string, space: string, err: unknown): never {
  if (err instanceof GeniffyError) {
    console.error(
      `[Geniffy ERROR] op=${op} space=${space} status=${err.status} code=${err.code} X-Request-ID=${err.requestId || 'none'} msg=${err.message}`
    );
    throw new Error(
      `Geniffy ${op} failed (${err.status ?? 'network'}) [X-Request-ID: ${err.requestId ?? 'n/a'}]: ${err.message}`
    );
  }
  console.error(`[Geniffy ERROR] op=${op} space=${space}`, err);
  throw err instanceof Error ? err : new Error(String(err));
}

export function getMemoryMode(): MemoryMode {
  return MODE;
}

export async function getMemoryLogs(spaceFilter: string): Promise<MemoryLogEntry[]> {
  try {
    const db = getDb();
    const res = await db.query<{
      created_at: Date;
      op: MemoryLogEntry['op'];
      space: string;
      request_id: string;
      summary: string;
      mode: MemoryMode;
      latency_ms: number;
    }>(
      `SELECT created_at, op, space, request_id, summary, mode, latency_ms
       FROM memory_audit_log
       WHERE space = $1
       ORDER BY created_at DESC
       LIMIT 30`,
      [spaceFilter]
    );
    return res.rows.map((r) => ({
      timestamp: r.created_at.toISOString(),
      op: r.op,
      space: r.space,
      requestId: r.request_id,
      summary: r.summary,
      mode: r.mode,
      latencyMs: r.latency_ms,
    }));
  } catch {
    return [];
  }
}

/**
 * Core Buildathon Function #1: space_for
 * Returns the bound Geniffy client scoped strictly to one student's isolated space (or batch space).
 */
export function space_for(idOrBatch: string) {
  const spaceName = idOrBatch.startsWith('batch_') ? idOrBatch : `student_${idOrBatch}`;
  return {
    spaceName,
    client: client ? client.space(spaceName) : null,
  };
}

export function invalidateSessionBriefing(userId: string): void {
  const prefix = `${userId}:`;
  for (const key of briefingCache.keys()) {
    if (key.startsWith(prefix)) briefingCache.delete(key);
  }
}

export function invalidateSyllabusCache(batchId?: string): void {
  if (!batchId) {
    syllabusContextCache.clear();
    return;
  }
  const prefix = `${batchId}:`;
  for (const key of syllabusContextCache.keys()) {
    if (key.startsWith(prefix)) syllabusContextCache.delete(key);
  }
}

/**
 * Core Buildathon Function #2: recall
 * Calls briefing(cue) and caches per user session+cue unless forceRefresh is set.
 */
export async function recall(
  user_id: string,
  cue: string,
  opts?: { forceRefresh?: boolean; cacheScope?: string }
): Promise<{ text: string; requestId: string; cached: boolean }> {
  const normalizedCue = (cue || 'math misconceptions').trim().toLowerCase();
  const cacheKey = `${opts?.cacheScope || user_id}:${normalizedCue}`;
  const now = Date.now();

  if (!opts?.forceRefresh) {
    const hit = briefingCache.get(cacheKey);
    if (hit && hit.expiresAt > now) {
      return { text: hit.text, requestId: hit.requestId, cached: true };
    }
  }

  const started = Date.now();
  const { spaceName, client: mem } = space_for(user_id);

  if (MODE === 'live' && mem) {
    try {
      const briefingText = await mem.briefing({
        cue: normalizedCue,
        budgetChars: 1600,
      });
      const requestId = makeRequestId('gnf_live');
      const text = briefingText || 'Nothing is known about this student yet.';
      briefingCache.set(cacheKey, { text, requestId, expiresAt: now + BRIEFING_TTL_MS });
      await recordAuditLog({
        timestamp: new Date().toISOString(),
        op: 'briefing',
        space: spaceName,
        requestId,
        summary: `briefing(cue="${normalizedCue.slice(0, 40)}") -> ${text.length} chars`,
        mode: 'live',
        latencyMs: Date.now() - started,
      });
      return { text, requestId, cached: false };
    } catch (err) {
      logGeniffyError('briefing', spaceName, err);
    }
  }

  // Volatile in-memory preview fallback (no disk mirror)
  const records = (previewSpaces.get(spaceName) || []).filter((r) => r.status === 'active');
  const prioritized = [
    ...records.filter(
      (r) =>
        r.topic?.toLowerCase().includes(normalizedCue) ||
        r.text.toLowerCase().includes(normalizedCue)
    ),
    ...records.filter(
      (r) =>
        !r.topic?.toLowerCase().includes(normalizedCue) &&
        !r.text.toLowerCase().includes(normalizedCue)
    ),
  ].slice(0, 8);

  const text =
    prioritized.length === 0
      ? 'Nothing is known about this student yet.'
      : prioritized
          .map((r) => `- [${r.createdAt.slice(0, 10)}] (${r.kind}${r.topic ? ` · ${r.topic}` : ''}) ${r.text}`)
          .join('\n');

  const requestId = makeRequestId('prv');
  briefingCache.set(cacheKey, { text, requestId, expiresAt: now + BRIEFING_TTL_MS });
  await recordAuditLog({
    timestamp: new Date().toISOString(),
    op: 'briefing',
    space: spaceName,
    requestId,
    summary: `briefing(cue="${normalizedCue.slice(0, 40)}") -> ${prioritized.length} active notes`,
    mode: 'preview',
    latencyMs: Date.now() - started,
  });

  return { text, requestId, cached: false };
}

/**
 * Core Buildathon Function #3: remember
 * Saves a student's own attempt/reasoning to Geniffy.
 * In LIVE mode: does NOT write memory text anywhere locally (no Postgres text mirror, no JSON file).
 * Returns { sourceId, memoryId (when resolved/learned), requestId }.
 */
export async function remember(
  user_id: string,
  user_message: string,
  meta?: {
    topic?: string;
    misconceptionId?: string;
    kind?: MemoryItemView['kind'];
    title?: string;
    saidAt?: string;
  }
): Promise<{ id: string; memoryId: number | null; sourceId: string; requestId: string }> {
  const started = Date.now();
  const { spaceName, client: mem } = space_for(user_id);
  const rawMs = meta?.saidAt ? Date.parse(meta.saidAt) : Date.now() - 1000;
  // Geniffy requires said_at to be in the past (never a future simulated date).
  const safeMs = Number.isFinite(rawMs) ? Math.min(rawMs, Date.now() - 1000) : Date.now() - 1000;
  const createdAt = new Date(safeMs).toISOString();

  // Invalidate cached briefing for this student since state changed
  invalidateSessionBriefing(user_id);

  if (MODE === 'live' && mem) {
    try {
      const source: Source = await mem.memories.add({
        messages: [{ role: 'user', content: user_message }],
        title: meta?.title || `Student attempt · ${meta?.topic || 'math'}`,
        saidAt: createdAt,
        timezone: '+05:30',
        labels: {
          ...(meta?.topic ? { topic: meta.topic } : {}),
          ...(meta?.misconceptionId ? { misconception: meta.misconceptionId } : {}),
          ...(meta?.kind ? { kind: meta.kind } : {}),
        },
      });
      const requestId = makeRequestId('gnf_live');

      // If Geniffy already learned this source synchronously, grab its exact numeric memory ID.
      let memoryId: number | null = null;
      if (source.status === 'learned') {
        const listed = await mem.memories.list({
          limit: 10,
          labels: meta?.misconceptionId ? { misconception: meta.misconceptionId } : undefined,
        });
        const exact = listed.memories.find((m: Memory) => m.source?.id === source.id);
        if (exact) memoryId = exact.id;
      }

      await recordAuditLog({
        timestamp: new Date().toISOString(),
        op: 'memories.add',
        space: spaceName,
        requestId,
        summary: `memories.add(source=${source.id}, memId=${memoryId ?? 'pending'}, topic="${meta?.topic || 'general'}")`,
        mode: 'live',
        latencyMs: Date.now() - started,
      });

      return {
        id: memoryId !== null ? String(memoryId) : `src_${source.id}`,
        memoryId,
        sourceId: source.id,
        requestId,
      };
    } catch (err) {
      logGeniffyError('memories.add', spaceName, err);
    }
  }

  // Volatile preview mode fallback (in-memory only, never written to disk)
  const numericId = ++previewSeq;
  const sourceId = `src_${crypto.randomBytes(5).toString('hex')}`;
  const recId = `mem_${numericId}`;
  const list = previewSpaces.get(spaceName) || [];
  list.unshift({
    id: recId,
    numericId,
    text: user_message,
    createdAt,
    status: 'active',
    topic: meta?.topic,
    misconceptionId: meta?.misconceptionId,
    sourceId,
    kind: meta?.kind || 'attempt',
  });
  previewSpaces.set(spaceName, list);

  const requestId = makeRequestId('prv');
  await recordAuditLog({
    timestamp: new Date().toISOString(),
    op: 'memories.add',
    space: spaceName,
    requestId,
    summary: `memories.add(source=${sourceId}, memId=${numericId}, topic="${meta?.topic || 'general'}")`,
    mode: 'preview',
    latencyMs: Date.now() - started,
  });

  return { id: recId, memoryId: numericId, sourceId, requestId };
}

/**
 * Core Buildathon Function #4: forget
 * Permanently erases a student's memory space ("Forget me" / consent withdrawal).
 */
export async function forget(user_id: string): Promise<{ requestId: string }> {
  const started = Date.now();
  const { spaceName } = space_for(user_id);
  invalidateSessionBriefing(user_id);

  if (MODE === 'live' && client) {
    try {
      await client.forgetSpace(spaceName);
      const requestId = makeRequestId('gnf_live');
      await recordAuditLog({
        timestamp: new Date().toISOString(),
        op: 'forgetSpace',
        space: spaceName,
        requestId,
        summary: `forgetSpace("${spaceName}") completed`,
        mode: 'live',
        latencyMs: Date.now() - started,
      });
      return { requestId };
    } catch (err) {
      logGeniffyError('forgetSpace', spaceName, err);
    }
  }

  previewSpaces.delete(spaceName);
  const requestId = makeRequestId('prv');
  await recordAuditLog({
    timestamp: new Date().toISOString(),
    op: 'forgetSpace',
    space: spaceName,
    requestId,
    summary: `forgetSpace("${spaceName}") cleared`,
    mode: 'preview',
    latencyMs: Date.now() - started,
  });
  return { requestId };
}

/**
 * Corrects the EXACT Geniffy memory ID stored when the misconception was saved.
 * Never guesses by substring matching a topic word or scanning unrelated memories!
 *
 * Resolution order in live mode:
 *   1. Use stored numeric `targetMemoryId` directly -> mem.memories.correct(targetMemoryId, text)
 *   2. If extraction was still pending when saved, look up ONLY by exact `m.source?.id === targetSourceId`
 *      filtered by misconception label.
 *   3. If neither ID exists yet, append a clearly labeled new memory instead of corrupting another memory!
 */
export async function correctMisconception(params: {
  userId: string;
  misconceptionId: string;
  topic: string;
  newText: string;
  targetMemoryId: number | null;
  targetSourceId: string | null;
}): Promise<{
  oldMemoryId: string;
  newMemoryId: number | null;
  newSourceId: string | null;
  requestId: string;
  correctedExact: boolean;
}> {
  const { userId, misconceptionId, topic, newText, targetMemoryId, targetSourceId } = params;
  const started = Date.now();
  const { spaceName, client: mem } = space_for(userId);
  const nowIso = new Date().toISOString();
  invalidateSessionBriefing(userId);

  if (MODE === 'live' && mem) {
    try {
      let resolvedId: number | null = targetMemoryId;

      if (resolvedId === null && targetSourceId) {
        const listed = await mem.memories.list({
          limit: 50,
          labels: { misconception: misconceptionId },
        });
        const exactMatch = listed.memories.find(
          (m: Memory) => m.status === 'current' && m.source?.id === targetSourceId
        );
        if (exactMatch) resolvedId = exactMatch.id;
      }

      if (resolvedId !== null) {
        const res = await mem.memories.correct(resolvedId, newText);
        const requestId = makeRequestId('gnf_live');
        await recordAuditLog({
          timestamp: nowIso,
          op: 'memories.correct',
          space: spaceName,
          requestId,
          summary: `memories.correct(id=${resolvedId}, exact=true, misc="${misconceptionId}")`,
          mode: 'live',
          latencyMs: Date.now() - started,
        });
        return {
          oldMemoryId: String(resolvedId),
          newMemoryId: null,
          newSourceId: res.source.id,
          requestId,
          correctedExact: true,
        };
      }

      // Safe fallback: record an explicit new mastery/override note without touching any unrelated memory
      const added = await mem.memories.add({
        messages: [{ role: 'user', content: newText }],
        title: `Update: ${misconceptionId}`,
        saidAt: nowIso,
        timezone: '+05:30',
        labels: { topic, misconception: misconceptionId, kind: 'mastered' },
      });
      const requestId = makeRequestId('gnf_live');
      await recordAuditLog({
        timestamp: nowIso,
        op: 'memories.add',
        space: spaceName,
        requestId,
        summary: `memories.add(correction_note for ${misconceptionId}; exact memId not yet learned)`,
        mode: 'live',
        latencyMs: Date.now() - started,
      });
      return {
        oldMemoryId: targetSourceId || 'pending',
        newMemoryId: null,
        newSourceId: added.id,
        requestId,
        correctedExact: false,
      };
    } catch (err) {
      logGeniffyError('memories.correct', spaceName, err);
    }
  }

  // Volatile preview mode fallback — match ONLY exact numericId or exact sourceId
  const list = previewSpaces.get(spaceName) || [];
  const exact = list.find(
    (r) =>
      r.status === 'active' &&
      ((targetMemoryId !== null && r.numericId === targetMemoryId) ||
        (targetSourceId !== null && r.sourceId === targetSourceId))
  );

  const newNumericId = ++previewSeq;
  const newSourceId = `src_${crypto.randomBytes(5).toString('hex')}`;
  if (exact) exact.status = 'superseded';
  list.unshift({
    id: `mem_${newNumericId}`,
    numericId: newNumericId,
    text: newText,
    createdAt: nowIso,
    status: 'active',
    topic,
    misconceptionId,
    sourceId: newSourceId,
    kind: 'mastered',
  });
  previewSpaces.set(spaceName, list);

  const requestId = makeRequestId('prv');
  await recordAuditLog({
    timestamp: nowIso,
    op: 'memories.correct',
    space: spaceName,
    requestId,
    summary: `memories.correct(id=${exact ? exact.numericId : 'none'}, exact=${Boolean(exact)})`,
    mode: 'preview',
    latencyMs: Date.now() - started,
  });

  return {
    oldMemoryId: exact ? String(exact.numericId) : 'none',
    newMemoryId: newNumericId,
    newSourceId,
    requestId,
    correctedExact: Boolean(exact),
  };
}

/**
 * Uploads syllabus file to the batch's shared Geniffy space via memories.addFile().
 * Metadata only is stored in Postgres `syllabus_files`.
 */
export async function addBatchSyllabusFile(
  batchId: string,
  filename: string,
  buffer: Buffer,
  mimeType = 'text/plain',
  uploadedBy: string
): Promise<{ sourceId: string; requestId: string; summary: string; filename: string }> {
  const started = Date.now();
  const safeBatch = batchId || DEFAULT_BATCH_ID;
  const { spaceName, client: mem } = space_for(safeBatch);
  const summary = buffer.toString('utf-8').slice(0, 600).trim();
  const uploadedAt = new Date().toISOString();

  invalidateSyllabusCache(safeBatch);

  if (MODE === 'live' && mem) {
    try {
      const blob = new Blob([new Uint8Array(buffer)], { type: mimeType });
      const source = await mem.memories.addFile(blob, {
        filename,
        title: `Syllabus (${safeBatch}): ${filename}`,
        externalId: `syllabus_${safeBatch}_${filename.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
        labels: { kind: 'syllabus', batch: safeBatch },
      });
      const requestId = makeRequestId('gnf_live');
      const db = getDb();
      await db.query(
        `INSERT INTO syllabus_files (batch_id, filename, source_id, uploaded_by, summary)
         VALUES ($1,$2,$3,$4,$5)`,
        [safeBatch, filename, source.id, uploadedBy, summary]
      );
      await recordAuditLog({
        timestamp: uploadedAt,
        op: 'memories.addFile',
        space: spaceName,
        requestId,
        summary: `memories.addFile("${filename}", ${buffer.byteLength}B -> source=${source.id})`,
        mode: 'live',
        latencyMs: Date.now() - started,
      });
      return { sourceId: source.id, requestId, summary, filename };
    } catch (err) {
      logGeniffyError('memories.addFile', spaceName, err);
    }
  }

  const sourceId = `src_file_${crypto.randomBytes(4).toString('hex')}`;
  previewSyllabusText.set(safeBatch, {
    filename,
    text: buffer.toString('utf-8'),
    uploadedAt,
    sourceId,
  });
  try {
    const db = getDb();
    await db.query(
      `INSERT INTO syllabus_files (batch_id, filename, source_id, uploaded_by, summary)
       VALUES ($1,$2,$3,$4,$5)`,
      [safeBatch, filename, sourceId, uploadedBy, summary]
    );
  } catch {
    // non-fatal
  }

  const requestId = makeRequestId('prv');
  await recordAuditLog({
    timestamp: uploadedAt,
    op: 'memories.addFile',
    space: spaceName,
    requestId,
    summary: `memories.addFile("${filename}", ${buffer.byteLength}B -> source=${sourceId})`,
    mode: 'preview',
    latencyMs: Date.now() - started,
  });
  return { sourceId, requestId, summary, filename };
}

export async function getBatchSyllabusInfo(batchId: string): Promise<{
  loaded: boolean;
  filename: string | null;
  summary: string;
  uploadedAt: string | null;
}> {
  try {
    const db = getDb();
    const res = await db.query<{ filename: string; summary: string; uploaded_at: Date }>(
      `SELECT filename, summary, uploaded_at
       FROM syllabus_files
       WHERE batch_id = $1
       ORDER BY uploaded_at DESC
       LIMIT 1`,
      [batchId]
    );
    const row = res.rows[0];
    if (!row) return { loaded: false, filename: null, summary: '', uploadedAt: null };
    return {
      loaded: true,
      filename: row.filename,
      summary: row.summary,
      uploadedAt: row.uploaded_at.toISOString(),
    };
  } catch {
    return { loaded: false, filename: null, summary: '', uploadedAt: null };
  }
}

/**
 * Fetches syllabus context ONCE per batch+topic and caches it in memory.
 */
export async function getBatchSyllabusContext(batchId: string, topicCue: string): Promise<string> {
  const safeBatch = batchId || DEFAULT_BATCH_ID;
  const normalizedTopic = (topicCue || 'general').trim().toLowerCase();
  const key = `${safeBatch}:${normalizedTopic}`;
  const now = Date.now();
  const hit = syllabusContextCache.get(key);
  if (hit && hit.expiresAt > now) return hit.text;

  const { client: mem } = space_for(safeBatch);
  if (MODE === 'live' && mem) {
    try {
      const ctx = await mem.context(`syllabus notes for ${normalizedTopic}`, { limit: 3 });
      if (ctx) {
        const capped = ctx.slice(0, 1200);
        syllabusContextCache.set(key, { text: capped, expiresAt: now + SYLLABUS_TTL_MS });
        return capped;
      }
    } catch {
      // fall back to DB summary metadata
    }
  }

  const preview = previewSyllabusText.get(safeBatch);
  if (preview) {
    const capped = `Shared syllabus (${preview.filename}):\n${preview.text.slice(0, 1000)}`;
    syllabusContextCache.set(key, { text: capped, expiresAt: now + SYLLABUS_TTL_MS });
    return capped;
  }

  const info = await getBatchSyllabusInfo(safeBatch);
  const text = info.loaded
    ? `Shared syllabus (${info.filename}):\n${info.summary.slice(0, 1000)}`
    : 'No shared batch syllabus uploaded yet.';
  syllabusContextCache.set(key, { text, expiresAt: now + SYLLABUS_TTL_MS });
  return text;
}

/**
 * "What do you remember?" inspector helper.
 * In live mode, reads directly from Geniffy — NEVER merges with a local mirror of memory text.
 */
export async function getMemoryContext(
  user_id: string,
  question: string
): Promise<{ contextText: string; items: MemoryItemView[]; requestId: string }> {
  const started = Date.now();
  const { spaceName, client: mem } = space_for(user_id);

  if (MODE === 'live' && mem) {
    try {
      const [contextText, livePage] = await Promise.all([
        mem.context(question || 'What misconceptions and progress are saved?', {
          limit: 12,
          withSources: true,
        }),
        mem.memories.list({ limit: 50 }),
      ]);
      const requestId = makeRequestId('gnf_live');
      await recordAuditLog({
        timestamp: new Date().toISOString(),
        op: 'context',
        space: spaceName,
        requestId,
        summary: `context("${question.slice(0, 40)}") -> ${contextText.length} chars, ${livePage.memories.length} live facts`,
        mode: 'live',
        latencyMs: Date.now() - started,
      });

      const items: MemoryItemView[] = livePage.memories.map((m: Memory) => {
        const labelKind = m.source?.labels?.kind;
        const kind: MemoryItemView['kind'] =
          labelKind === 'mastered' || labelKind === 'misconception' || labelKind === 'attempt'
            ? labelKind
            : 'note';
        return {
          id: `gnf_${m.id}`,
          numericId: m.id,
          text: m.text,
          createdAt: m.date || m.said_at || m.learned_at || new Date().toISOString(),
          status: m.status === 'current' ? 'active' : 'corrected',
          topic: m.source?.labels?.topic || undefined,
          misconceptionId: m.source?.labels?.misconception || undefined,
          sourceId: m.source?.id || undefined,
          kind,
        };
      });

      return {
        contextText: contextText || 'Nothing is known about this student yet.',
        items,
        requestId,
      };
    } catch (err) {
      logGeniffyError('context', spaceName, err);
    }
  }

  const local = previewSpaces.get(spaceName) || [];
  const active = local.filter((r) => r.status === 'active');
  const superseded = local.filter((r) => r.status !== 'active');
  const contextText =
    active.length === 0 && superseded.length === 0
      ? 'Nothing is known about this student yet.'
      : [
          `Active memories (${active.length}):`,
          ...active.map((r) => `• [${r.createdAt.slice(0, 10)}] (${r.kind}) ${r.text}`),
          ...(superseded.length > 0
            ? [`\nSuperseded / History (${superseded.length}):`, ...superseded.map((r) => `• [RETIRED] ${r.text}`)]
            : []),
        ].join('\n');

  const requestId = makeRequestId('prv');
  await recordAuditLog({
    timestamp: new Date().toISOString(),
    op: 'context',
    space: spaceName,
    requestId,
    summary: `context("${question.slice(0, 40)}") -> ${active.length} active, ${superseded.length} history`,
    mode: 'preview',
    latencyMs: Date.now() - started,
  });

  return {
    contextText,
    items: local.map((r) => ({
      id: r.id,
      numericId: r.numericId,
      text: r.text,
      createdAt: r.createdAt,
      status: r.status,
      topic: r.topic,
      misconceptionId: r.misconceptionId,
      sourceId: r.sourceId,
      kind: r.kind,
    })),
    requestId,
  };
}

export async function waitForSource(user_id: string, sourceId: string): Promise<Source | null> {
  const { spaceName, client: mem } = space_for(user_id);
  if (MODE === 'live' && mem) {
    const started = Date.now();
    const res = await mem.sources.wait(sourceId, { timeoutMs: 60000 });
    await recordAuditLog({
      timestamp: new Date().toISOString(),
      op: 'sources.wait',
      space: spaceName,
      requestId: makeRequestId('gnf_live'),
      summary: `sources.wait(${sourceId}) -> ${res.status}`,
      mode: 'live',
      latencyMs: Date.now() - started,
    });
    return res;
  }
  return null;
}
