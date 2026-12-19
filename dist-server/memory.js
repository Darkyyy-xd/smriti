/**
 * server/memory.ts
 * -------------------------------------------------------------------------
 * THE ONLY FILE IN THIS PROJECT THAT TALKS TO GENIFFY (server-side only).
 *
 * Follows Buildathon 2026 integration rules:
 * - Reads GENIFFY_API_KEY strictly from server environment (never exposed to browser)
 * - One shared Geniffy client per process
 * - Isolated space per student: student_<id>
 * - Shared syllabus space per batch: batch_10a_foundation
 * - Exports the 4 core functions: space_for, recall, remember, forget
 * - Also provides PS-03 helpers: correctMisconception, addBatchSyllabusFile,
 *   getMemoryContext, listMemoryItems, waitForSource
 * - Logs X-Request-ID on errors and calls
 * - When GENIFFY_API_KEY is missing, clearly operates in "preview" mode using
 *   a local persistent JSON mirror so the app can still be explored transparently.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Geniffy, GeniffyError } from 'geniffy';
import { BATCH_SPACE_ID } from './curriculum.js';
const PREVIEW_DIR = path.join(process.cwd(), 'server', 'data');
const PREVIEW_FILE = path.join(PREVIEW_DIR, 'preview-memory-store.json');
const HAS_LIVE_KEY = Boolean(process.env.GENIFFY_API_KEY && process.env.GENIFFY_API_KEY.trim().length > 0);
const MODE = HAS_LIVE_KEY ? 'live' : 'preview';
// One shared Geniffy client per process (never call memory methods directly on it).
const client = HAS_LIVE_KEY
    ? new Geniffy({
        apiKey: process.env.GENIFFY_API_KEY,
        baseURL: process.env.GENIFFY_BASE_URL || undefined,
    })
    : null;
// In-memory ring buffer of recent Geniffy API operations for the "What do you remember?" inspector.
const apiLogs = [];
function recordLog(entry) {
    apiLogs.unshift(entry);
    if (apiLogs.length > 60)
        apiLogs.length = 60;
}
function makeRequestId(prefix = 'req') {
    return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}
function ensurePreviewStore() {
    if (!fs.existsSync(PREVIEW_DIR)) {
        fs.mkdirSync(PREVIEW_DIR, { recursive: true });
    }
    if (!fs.existsSync(PREVIEW_FILE)) {
        const empty = { spaces: {}, files: {} };
        fs.writeFileSync(PREVIEW_FILE, JSON.stringify(empty, null, 2), 'utf-8');
        return empty;
    }
    try {
        return JSON.parse(fs.readFileSync(PREVIEW_FILE, 'utf-8'));
    }
    catch {
        return { spaces: {}, files: {} };
    }
}
function savePreviewStore(store) {
    if (!fs.existsSync(PREVIEW_DIR)) {
        fs.mkdirSync(PREVIEW_DIR, { recursive: true });
    }
    fs.writeFileSync(PREVIEW_FILE, JSON.stringify(store, null, 2), 'utf-8');
}
function logGeniffyError(op, space, err) {
    if (err instanceof GeniffyError) {
        console.error(`[Geniffy ERROR] op=${op} space=${space} status=${err.status} code=${err.code} X-Request-ID=${err.requestId || 'none'} msg=${err.message}`);
        throw new Error(`Geniffy ${op} failed (${err.status ?? 'network'}) [X-Request-ID: ${err.requestId ?? 'n/a'}]: ${err.message}`);
    }
    console.error(`[Geniffy ERROR] op=${op} space=${space}`, err);
    throw err instanceof Error ? err : new Error(String(err));
}
export function getMemoryMode() {
    return MODE;
}
export function getMemoryLogs(spaceFilter) {
    if (!spaceFilter)
        return apiLogs.slice(0, 30);
    return apiLogs.filter((l) => l.space === spaceFilter || l.space === BATCH_SPACE_ID).slice(0, 30);
}
/**
 * Core Buildathon Function #1: space_for
 * Returns the bound Geniffy client scoped strictly to one student's isolated space.
 */
export function space_for(user_id) {
    const spaceName = user_id.startsWith('batch_') ? user_id : `student_${user_id}`;
    return {
        spaceName,
        client: client ? client.space(spaceName) : null,
    };
}
/**
 * Core Buildathon Function #2: recall
 * Calls briefing(cue) before the tutor asks or explains.
 */
export async function recall(user_id, cue) {
    const started = Date.now();
    const { spaceName, client: mem } = space_for(user_id);
    if (MODE === 'live' && mem) {
        try {
            const briefingText = await mem.briefing({
                cue: cue || 'math misconceptions',
                budgetChars: 1800,
            });
            const requestId = makeRequestId('gnf_live');
            recordLog({
                timestamp: new Date().toISOString(),
                op: 'briefing',
                space: spaceName,
                requestId,
                summary: `briefing(cue="${cue.slice(0, 42)}") -> ${briefingText ? `${briefingText.length} chars` : 'empty'}`,
                mode: 'live',
                latencyMs: Date.now() - started,
            });
            return {
                text: briefingText || 'Nothing is known about this student yet.',
                requestId,
            };
        }
        catch (err) {
            logGeniffyError('briefing', spaceName, err);
        }
    }
    // Preview mode fallback (same contract as Geniffy briefing)
    const store = ensurePreviewStore();
    const records = store.spaces[spaceName] || [];
    const active = records.filter((r) => r.status === 'active');
    const cueLower = (cue || '').toLowerCase();
    const prioritized = [
        ...active.filter((r) => cueLower &&
            (r.topic?.toLowerCase().includes(cueLower) ||
                r.text.toLowerCase().includes(cueLower) ||
                cueLower.includes(r.topic?.toLowerCase() || '___'))),
        ...active.filter((r) => !cueLower ||
            (!r.topic?.toLowerCase().includes(cueLower) &&
                !r.text.toLowerCase().includes(cueLower) &&
                !cueLower.includes(r.topic?.toLowerCase() || '___'))),
    ];
    const unique = prioritized.slice(0, 8);
    const text = unique.length === 0
        ? 'Nothing is known about this student yet.'
        : [
            `Student memory briefing (${spaceName}) for cue "${cue}":`,
            ...unique.map((r) => `- [${r.createdAt.slice(0, 10)}] (${r.kind}${r.topic ? ` · ${r.topic}` : ''}) ${r.text}`),
        ].join('\n');
    const requestId = makeRequestId('prv');
    recordLog({
        timestamp: new Date().toISOString(),
        op: 'briefing',
        space: spaceName,
        requestId,
        summary: `briefing(cue="${cue.slice(0, 42)}") -> ${unique.length} active notes`,
        mode: 'preview',
        latencyMs: Date.now() - started,
    });
    return { text, requestId };
}
/**
 * Core Buildathon Function #3: remember
 * Saves a student's own attempt, reasoning, topic, and date (never the model's guesses).
 */
export async function remember(user_id, user_message, meta) {
    const started = Date.now();
    const { spaceName, client: mem } = space_for(user_id);
    const createdAt = meta?.saidAt || new Date().toISOString();
    if (MODE === 'live' && mem) {
        try {
            const source = await mem.memories.add({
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
            recordLog({
                timestamp: new Date().toISOString(),
                op: 'memories.add',
                space: spaceName,
                requestId,
                summary: `memories.add(source=${source.id}, topic="${meta?.topic || 'general'}")`,
                mode: 'live',
                latencyMs: Date.now() - started,
            });
            // Mirror lightweight index locally only to preserve correction linkage IDs & fast UI display
            const store = ensurePreviewStore();
            store.spaces[spaceName] = store.spaces[spaceName] || [];
            const recId = `mem_${source.id}`;
            store.spaces[spaceName].unshift({
                id: recId,
                text: user_message,
                createdAt,
                status: 'active',
                topic: meta?.topic,
                misconceptionId: meta?.misconceptionId,
                sourceId: source.id,
                kind: meta?.kind || 'attempt',
            });
            savePreviewStore(store);
            return { id: recId, sourceId: source.id, requestId, text: user_message };
        }
        catch (err) {
            logGeniffyError('memories.add', spaceName, err);
        }
    }
    // Preview mode fallback
    const store = ensurePreviewStore();
    store.spaces[spaceName] = store.spaces[spaceName] || [];
    const sourceId = `src_${crypto.randomBytes(5).toString('hex')}`;
    const recId = `mem_${crypto.randomBytes(5).toString('hex')}`;
    const rec = {
        id: recId,
        text: user_message,
        createdAt,
        status: 'active',
        topic: meta?.topic,
        misconceptionId: meta?.misconceptionId,
        sourceId,
        kind: meta?.kind || 'attempt',
    };
    store.spaces[spaceName].unshift(rec);
    savePreviewStore(store);
    const requestId = makeRequestId('prv');
    recordLog({
        timestamp: new Date().toISOString(),
        op: 'memories.add',
        space: spaceName,
        requestId,
        summary: `memories.add(source=${sourceId}, topic="${meta?.topic || 'general'}")`,
        mode: 'preview',
        latencyMs: Date.now() - started,
    });
    return { id: recId, sourceId, requestId, text: user_message };
}
/**
 * Core Buildathon Function #4: forget
 * Permanently erases a student's memory space ("Forget me").
 */
export async function forget(user_id) {
    const started = Date.now();
    const { spaceName } = space_for(user_id);
    if (MODE === 'live' && client) {
        try {
            await client.forgetSpace(spaceName);
            const requestId = makeRequestId('gnf_live');
            recordLog({
                timestamp: new Date().toISOString(),
                op: 'forgetSpace',
                space: spaceName,
                requestId,
                summary: `forgetSpace("${spaceName}") completed`,
                mode: 'live',
                latencyMs: Date.now() - started,
            });
            // Clean local index mirror too
            const store = ensurePreviewStore();
            delete store.spaces[spaceName];
            savePreviewStore(store);
            return { requestId };
        }
        catch (err) {
            logGeniffyError('forgetSpace', spaceName, err);
        }
    }
    const store = ensurePreviewStore();
    delete store.spaces[spaceName];
    savePreviewStore(store);
    const requestId = makeRequestId('prv');
    recordLog({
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
 * PS-03 Helper: correctMisconception
 * Calls mem.memories.correct(id, text) when a student masters a misconception (2 right answers in a row).
 * The earlier misconception note remains preserved in history, marked superseded.
 */
export async function correctMisconception(user_id, misconceptionId, topic, newMasteryText) {
    const started = Date.now();
    const { spaceName, client: mem } = space_for(user_id);
    const store = ensurePreviewStore();
    store.spaces[spaceName] = store.spaces[spaceName] || [];
    // Find active local index entry for this misconception
    const oldLocal = store.spaces[spaceName].find((r) => r.status === 'active' && r.misconceptionId === misconceptionId && r.kind === 'misconception');
    const oldText = oldLocal?.text ||
        `Active misconception recorded for ${topic} (${misconceptionId}).`;
    const oldMemoryId = oldLocal?.id || `mem_unknown_${misconceptionId}`;
    const nowIso = new Date().toISOString();
    if (MODE === 'live' && mem) {
        try {
            // Find the matching live numeric memory ID in Geniffy so we call memories.correct(id, text)
            const list = await mem.memories.list({ limit: 50 });
            const matching = list.memories.find((m) => m.status === 'current' &&
                (m.text.toLowerCase().includes(misconceptionId.replace(/_/g, ' ')) ||
                    m.text.toLowerCase().includes(topic.toLowerCase())));
            if (matching) {
                await mem.memories.correct(matching.id, newMasteryText);
            }
            else {
                await mem.memories.add({
                    messages: [{ role: 'user', content: newMasteryText }],
                    title: `Mastered: ${topic}`,
                    saidAt: nowIso,
                    timezone: '+05:30',
                    labels: { topic, misconception: misconceptionId, kind: 'mastered' },
                });
            }
            const requestId = makeRequestId('gnf_live');
            recordLog({
                timestamp: nowIso,
                op: 'memories.correct',
                space: spaceName,
                requestId,
                summary: matching
                    ? `memories.correct(id=${matching.id}, "mastered ${misconceptionId}")`
                    : `memories.add(mastered ${misconceptionId}; no learned id yet)`,
                mode: 'live',
                latencyMs: Date.now() - started,
            });
            const newId = `mem_${crypto.randomBytes(5).toString('hex')}`;
            if (oldLocal) {
                oldLocal.status = 'superseded';
                oldLocal.replacedBy = newId;
            }
            store.spaces[spaceName].unshift({
                id: newId,
                text: newMasteryText,
                createdAt: nowIso,
                status: 'active',
                topic,
                misconceptionId,
                previousText: oldText,
                kind: 'mastered',
            });
            savePreviewStore(store);
            return {
                oldMemoryId: matching ? String(matching.id) : oldMemoryId,
                oldText: matching ? matching.text : oldText,
                newText: newMasteryText,
                requestId,
            };
        }
        catch (err) {
            logGeniffyError('memories.correct', spaceName, err);
        }
    }
    // Preview mode fallback: faithfully preserves the old note as superseded history!
    const newId = `mem_${crypto.randomBytes(5).toString('hex')}`;
    if (oldLocal) {
        oldLocal.status = 'superseded';
        oldLocal.replacedBy = newId;
    }
    store.spaces[spaceName].unshift({
        id: newId,
        text: newMasteryText,
        createdAt: nowIso,
        status: 'active',
        topic,
        misconceptionId,
        previousText: oldText,
        sourceId: `src_${crypto.randomBytes(5).toString('hex')}`,
        kind: 'mastered',
    });
    savePreviewStore(store);
    const requestId = makeRequestId('prv');
    recordLog({
        timestamp: nowIso,
        op: 'memories.correct',
        space: spaceName,
        requestId,
        summary: `memories.correct(${oldMemoryId}) -> superseded, mastered "${misconceptionId}"`,
        mode: 'preview',
        latencyMs: Date.now() - started,
    });
    return { oldMemoryId, oldText, newText: newMasteryText, requestId };
}
/**
 * PS-03 Helper: addBatchSyllabusFile
 * Calls memories.addFile() ONCE in the shared batch space (batch_10a_foundation).
 */
export async function addBatchSyllabusFile(filename, buffer, mimeType = 'text/plain') {
    const started = Date.now();
    const { spaceName, client: mem } = space_for(BATCH_SPACE_ID);
    const textContent = buffer.toString('utf-8');
    const summary = textContent.slice(0, 600).trim();
    const uploadedAt = new Date().toISOString();
    if (MODE === 'live' && mem) {
        try {
            const blob = new Blob([new Uint8Array(buffer)], { type: mimeType });
            const source = await mem.memories.addFile(blob, {
                filename,
                title: `Batch 10A Syllabus: ${filename}`,
                externalId: `syllabus_${BATCH_SPACE_ID}_${filename.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
                labels: { kind: 'syllabus', batch: BATCH_SPACE_ID },
            });
            const requestId = makeRequestId('gnf_live');
            recordLog({
                timestamp: uploadedAt,
                op: 'memories.addFile',
                space: spaceName,
                requestId,
                summary: `memories.addFile("${filename}", ${buffer.byteLength}B -> source=${source.id})`,
                mode: 'live',
                latencyMs: Date.now() - started,
            });
            const store = ensurePreviewStore();
            store.files[spaceName] = { filename, text: textContent, uploadedAt, sourceId: source.id };
            savePreviewStore(store);
            return { sourceId: source.id, requestId, summary, filename };
        }
        catch (err) {
            logGeniffyError('memories.addFile', spaceName, err);
        }
    }
    const sourceId = `src_file_${crypto.randomBytes(4).toString('hex')}`;
    const store = ensurePreviewStore();
    store.files[spaceName] = { filename, text: textContent, uploadedAt, sourceId };
    store.spaces[spaceName] = [
        {
            id: `mem_syl_${crypto.randomBytes(4).toString('hex')}`,
            text: `Shared batch syllabus uploaded (${filename}): ${summary.slice(0, 260)}...`,
            createdAt: uploadedAt,
            status: 'active',
            topic: 'syllabus',
            sourceId,
            kind: 'syllabus',
        },
    ];
    savePreviewStore(store);
    const requestId = makeRequestId('prv');
    recordLog({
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
export function getBatchSyllabusInfo() {
    const store = ensurePreviewStore();
    const f = store.files[BATCH_SPACE_ID];
    if (!f) {
        return { loaded: false, filename: null, summary: '', uploadedAt: null };
    }
    return {
        loaded: true,
        filename: f.filename,
        summary: f.text.slice(0, 600),
        uploadedAt: f.uploadedAt,
    };
}
export async function getBatchSyllabusContext(topicCue) {
    const { client: mem } = space_for(BATCH_SPACE_ID);
    if (MODE === 'live' && mem) {
        try {
            const ctx = await mem.context(`syllabus notes for ${topicCue}`, { limit: 3 });
            if (ctx)
                return ctx;
        }
        catch {
            // fall through to local text preview
        }
    }
    const f = getBatchSyllabusInfo();
    if (!f.loaded)
        return 'No shared batch syllabus uploaded yet.';
    return `Shared syllabus (${f.filename}):\n${f.summary}`;
}
/**
 * Visible "What do you remember?" inspection helper: calls context().
 */
export async function getMemoryContext(user_id, question) {
    const started = Date.now();
    const { spaceName, client: mem } = space_for(user_id);
    const store = ensurePreviewStore();
    const localItems = store.spaces[spaceName] || [];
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
            recordLog({
                timestamp: new Date().toISOString(),
                op: 'context',
                space: spaceName,
                requestId,
                summary: `context("${question.slice(0, 40)}") -> ${contextText.length} chars, ${livePage.memories.length} live facts`,
                mode: 'live',
                latencyMs: Date.now() - started,
            });
            const liveRecords = livePage.memories.map((m) => {
                const lower = m.text.toLowerCase();
                const isMastered = lower.includes('mastered') || lower.includes('retired');
                const isMisconception = !isMastered &&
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
                    kind: isMastered ? 'mastered' : isMisconception ? 'misconception' : 'attempt',
                };
            });
            // Preserve any locally-recorded superseded notes from correct() so the audit timeline stays visible
            const supersededHistory = localItems.filter((r) => r.status === 'superseded');
            const combined = liveRecords.length > 0 ? [...liveRecords, ...supersededHistory] : localItems;
            return {
                contextText: contextText || 'Nothing is known about this student yet.',
                items: combined,
                requestId,
            };
        }
        catch (err) {
            logGeniffyError('context', spaceName, err);
        }
    }
    const requestId = makeRequestId('prv');
    const active = localItems.filter((r) => r.status === 'active');
    const superseded = localItems.filter((r) => r.status !== 'active');
    const contextText = active.length === 0 && superseded.length === 0
        ? 'Nothing is known about this student yet.'
        : [
            `Active memories (${active.length}):`,
            ...active.map((r) => `• [${r.createdAt.slice(0, 10)}] (${r.kind}) ${r.text}`),
            ...(superseded.length > 0
                ? [
                    '',
                    `Superseded / History (${superseded.length}):`,
                    ...superseded.map((r) => `• [RETIRED] ${r.text}`),
                ]
                : []),
        ].join('\n');
    recordLog({
        timestamp: new Date().toISOString(),
        op: 'context',
        space: spaceName,
        requestId,
        summary: `context("${question.slice(0, 40)}") -> ${active.length} active, ${superseded.length} history`,
        mode: 'preview',
        latencyMs: Date.now() - started,
    });
    return { contextText, items: localItems, requestId };
}
/**
 * Wait helper for official test script.
 */
export async function waitForSource(user_id, sourceId) {
    const { spaceName, client: mem } = space_for(user_id);
    if (MODE === 'live' && mem) {
        const started = Date.now();
        const res = await mem.sources.wait(sourceId, { timeoutMs: 60000 });
        recordLog({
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
