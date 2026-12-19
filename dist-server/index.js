import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import { BATCH_SPACE_ID, MISCONCEPTIONS, PROBLEMS, pickNextProblem, } from './curriculum.js';
import { addBatchSyllabusFile, correctMisconception, getBatchSyllabusContext, getBatchSyllabusInfo, getMemoryContext, getMemoryLogs, getMemoryMode, recall, remember, } from './memory.js';
import { buildTeacherBatchView, getStudentMeta, loadDemoState, resetStudentMeta, saveDemoState, } from './store.js';
import { buildOpeningMessage, buildSystemPrompt, generateTutorFeedback, getLlmMode, } from './tutor.js';
const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });
app.use(cors());
app.use(express.json({ limit: '2mb' }));
async function composeSessionState(studentId, topic = 'auto', markRetrieved = false) {
    const student = await getStudentMeta(studentId);
    const activeMiscId = student.activeMisconceptions[0] || null;
    const activeMisconception = activeMiscId ? MISCONCEPTIONS[activeMiscId] || null : null;
    const masteredList = student.masteredMisconceptions
        .map((id) => MISCONCEPTIONS[id])
        .filter(Boolean);
    const effectiveTopic = topic && topic !== 'auto'
        ? topic
        : activeMisconception
            ? activeMisconception.topic
            : 'fractions';
    // ALWAYS call recall(student_id, cue) BEFORE composing the tutor response!
    const recalled = await recall(studentId, effectiveTopic);
    const syllabusContext = await getBatchSyllabusContext(effectiveTopic);
    // Choose next problem guided by active memory + mastered exclusions
    const currentProblem = pickNextProblem(topic, topic === 'auto' || activeMisconception?.topic === topic ? activeMiscId : null, student.masteredMisconceptions, student.attemptedProblemIds);
    if (markRetrieved && student.demoSteps.returned && student.activeMisconceptions.length > 0) {
        student.demoSteps.retrieved = true;
        const state = await loadDemoState();
        saveDemoState(state);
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
    const syllabusInfo = getBatchSyllabusInfo();
    return {
        student,
        memoryMode: getMemoryMode(),
        llmMode: getLlmMode(),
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
// Health & config status (never returns any API key!)
app.get('/api/health', (_req, res) => {
    res.json({
        ok: true,
        memoryMode: getMemoryMode(),
        llmMode: getLlmMode(),
        batchSpace: BATCH_SPACE_ID,
    });
});
// List demo students
app.get('/api/students', async (_req, res) => {
    try {
        const state = await loadDemoState();
        res.json({
            students: Object.values(state.students),
            memoryMode: getMemoryMode(),
            llmMode: getLlmMode(),
        });
    }
    catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Server error' });
    }
});
// Get current tutoring session (calls recall / briefing BEFORE responding)
app.get('/api/session/:studentId', async (req, res) => {
    try {
        const topic = String(req.query.topic || 'auto');
        const session = await composeSessionState(req.params.studentId, topic, false);
        res.json(session);
    }
    catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to load session' });
    }
});
// Step 2 & 3: Simulate returning days later (fresh session -> calls briefing(cue)!)
app.post('/api/session/:studentId/return', async (req, res) => {
    try {
        const student = await getStudentMeta(req.params.studentId);
        student.sessionDay += 3; // e.g., Day 1 -> Day 4
        student.demoSteps.returned = true;
        // Allow re-practicing targeted problems on the new day
        student.attemptedProblemIds = student.attemptedProblemIds.filter((id) => id === 'frac_1');
        const state = await loadDemoState();
        saveDemoState(state);
        const topic = String(req.body?.topic || 'auto');
        const session = await composeSessionState(req.params.studentId, topic, true);
        res.json(session);
    }
    catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to simulate return' });
    }
});
// Reset a student's demo cleanly (calls forgetSpace!)
app.post('/api/session/:studentId/reset', async (req, res) => {
    try {
        await resetStudentMeta(req.params.studentId);
        const session = await composeSessionState(req.params.studentId, 'auto', false);
        res.json(session);
    }
    catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to reset student' });
    }
});
// Core tutoring action: evaluate attempt, SAVE student's reasoning, and CORRECT when mastered!
app.post('/api/attempt', async (req, res) => {
    try {
        const { studentId, problemId, selectedAnswer, reasoning, language = 'en' } = req.body;
        const student = await getStudentMeta(studentId);
        const problem = PROBLEMS.find((p) => p.id === problemId);
        if (!problem) {
            res.status(404).json({ error: `Problem not found: ${problemId}` });
            return;
        }
        const cleanReasoning = (reasoning || '').trim() || (selectedAnswer === problem.correctAnswer
            ? problem.defaultRightReasoning[language]
            : problem.defaultWrongReasoning[language]);
        const isCorrect = selectedAnswer === problem.correctAnswer;
        const chosenOption = problem.options.find((o) => o.value === selectedAnswer);
        const triggeredMiscId = !isCorrect ? chosenOption?.triggersMisconception || problem.misconceptionId : null;
        const detectedMisconception = triggeredMiscId ? MISCONCEPTIONS[triggeredMiscId] || null : null;
        // Recall BEFORE generating tutor feedback
        const recalled = await recall(studentId, problem.topic);
        const syllabusContext = await getBatchSyllabusContext(problem.topic);
        const todayStr = new Date(Date.now() + (student.sessionDay - 1) * 86400000)
            .toISOString()
            .slice(0, 10);
        // Save the student's OWN reasoning & date (never save AI replies as facts!)
        const memoryMessage = isCorrect
            ? `On ${todayStr} (${problem.topicLabel.en}, Day ${student.sessionDay}): Solved "${problem.expression}" correctly with "${selectedAnswer}". Student's reasoning: "${cleanReasoning}".`
            : `On ${todayStr} (${problem.topicLabel.en}, Day ${student.sessionDay}): Got "${problem.expression}" wrong — answered "${selectedAnswer}" instead of "${problem.correctAnswer}". Student's reasoning: "${cleanReasoning}". Misconception: ${detectedMisconception?.id || problem.misconceptionId} (${detectedMisconception?.title.en || 'conceptual gap'}).`;
        const savedMemory = await remember(studentId, memoryMessage, {
            topic: problem.topic,
            misconceptionId: isCorrect ? problem.misconceptionId : triggeredMiscId || problem.misconceptionId,
            kind: isCorrect ? 'attempt' : 'misconception',
            title: `${problem.topicLabel.en} attempt · Day ${student.sessionDay}`,
            saidAt: new Date(Date.now() + (student.sessionDay - 1) * 86400000).toISOString(),
        });
        student.totalAttempts += 1;
        if (!student.attemptedProblemIds.includes(problem.id)) {
            student.attemptedProblemIds.push(problem.id);
        }
        let masteredNow = false;
        let masteryStreak = 0;
        let correctionEvent = null;
        const miscId = problem.misconceptionId;
        if (!isCorrect && triggeredMiscId) {
            student.demoSteps.saved = true;
            student.streakByMisconception[triggeredMiscId] = 0;
            if (!student.activeMisconceptions.includes(triggeredMiscId)) {
                student.activeMisconceptions.unshift(triggeredMiscId);
            }
            student.masteredMisconceptions = student.masteredMisconceptions.filter((id) => id !== triggeredMiscId);
        }
        else if (isCorrect) {
            masteryStreak = (student.streakByMisconception[miscId] || 0) + 1;
            student.streakByMisconception[miscId] = masteryStreak;
            // Two right answers in a row -> call memories.correct() to retire the misconception!
            if (masteryStreak >= 2 && student.activeMisconceptions.includes(miscId)) {
                masteredNow = true;
                student.activeMisconceptions = student.activeMisconceptions.filter((id) => id !== miscId);
                if (!student.masteredMisconceptions.includes(miscId)) {
                    student.masteredMisconceptions.unshift(miscId);
                }
                student.demoSteps.continued = true;
                const misc = MISCONCEPTIONS[miscId];
                const masteredText = `MASTERED on ${todayStr} (Day ${student.sessionDay}): ${student.name} answered 2 consecutive ${misc?.topicLabel.en || problem.topicLabel.en} problems correctly with sound reasoning ("${cleanReasoning}"). Earlier misconception "${misc?.title.en || miscId}" is now retired and should stop coming back.`;
                correctionEvent = await correctMisconception(studentId, miscId, problem.topic, masteredText);
            }
            else if (masteryStreak >= 1 && student.demoSteps.returned) {
                student.demoSteps.retrieved = true;
            }
        }
        const state = await loadDemoState();
        saveDemoState(state);
        const feedbackMessage = await generateTutorFeedback({
            studentName: student.name,
            studentNameBn: student.nameBn,
            problem,
            selectedAnswer,
            reasoning: cleanReasoning,
            isCorrect,
            detectedMisconception,
            masteredNow,
            masteryStreak,
            briefingText: recalled.text,
            syllabusContext,
            language,
        });
        const nextState = await composeSessionState(studentId, 'auto', false);
        res.json({
            isCorrect,
            detectedMisconception,
            masteredNow,
            masteryStreak,
            feedbackMessage,
            workedSolution: problem.workedSolution,
            savedMemory: {
                id: savedMemory.id,
                sourceId: savedMemory.sourceId,
                text: savedMemory.text,
                requestId: savedMemory.requestId,
            },
            correctionEvent,
            state: nextState,
        });
    }
    catch (err) {
        console.error('[Attempt error]', err);
        res.status(500).json({ error: err instanceof Error ? err.message : 'Attempt failed' });
    }
});
// "What do you remember?" inspector endpoint
app.get('/api/memory/:studentId', async (req, res) => {
    try {
        const cue = String(req.query.cue || 'math misconceptions and progress');
        const student = await getStudentMeta(req.params.studentId);
        const [briefing, ctx, batchSyllabusContext] = await Promise.all([
            recall(req.params.studentId, cue),
            getMemoryContext(req.params.studentId, cue),
            getBatchSyllabusContext(cue),
        ]);
        res.json({
            spaceName: student.spaceName,
            memoryMode: getMemoryMode(),
            briefing: briefing.text,
            contextText: ctx.contextText,
            items: ctx.items,
            batchSyllabusContext,
            logs: getMemoryLogs(student.spaceName),
        });
    }
    catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Memory inspection failed' });
    }
});
// "Forget me" endpoint (calls client.forgetSpace)
app.delete('/api/memory/:studentId', async (req, res) => {
    try {
        await resetStudentMeta(req.params.studentId);
        const nextState = await composeSessionState(req.params.studentId, 'auto', false);
        res.json({ ok: true, state: nextState });
    }
    catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Forget failed' });
    }
});
// Teacher batch view (60 students grouped by misconception)
app.get('/api/teacher/batch', async (_req, res) => {
    try {
        const data = await buildTeacherBatchView();
        res.json(data);
    }
    catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Teacher view failed' });
    }
});
// Load bundled WBBSE Madhyamik syllabus once via memories.addFile()
app.post('/api/syllabus/default', async (_req, res) => {
    try {
        const filePath = path.join(process.cwd(), 'docs', 'wbbse-madhyamik-math-syllabus.txt');
        const buffer = fs.readFileSync(filePath);
        const result = await addBatchSyllabusFile('wbbse-madhyamik-math-syllabus.txt', buffer, 'text/plain');
        res.json({ ok: true, ...result });
    }
    catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'Syllabus load failed' });
    }
});
// Upload custom syllabus file into shared batch space via memories.addFile()
app.post('/api/syllabus/upload', upload.single('file'), async (req, res) => {
    try {
        if (!req.file) {
            res.status(400).json({ error: 'No file provided' });
            return;
        }
        const result = await addBatchSyllabusFile(req.file.originalname || 'syllabus.txt', req.file.buffer, req.file.mimetype || 'text/plain');
        res.json({ ok: true, ...result });
    }
    catch (err) {
        res.status(500).json({ error: err instanceof Error ? err.message : 'File upload failed' });
    }
});
// Serve built frontend in production
const distDir = path.join(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
    });
}
const PORT = Number(process.env.PORT || 3001);
app.listen(PORT, () => {
    console.log(`[SmritiTutor API] http://localhost:${PORT} | Memory mode: ${getMemoryMode().toUpperCase()} | LLM: ${getLlmMode()}`);
    if (getMemoryMode() === 'preview') {
        console.log('[SmritiTutor] No GENIFFY_API_KEY found in .env — running in transparent Local Preview Mode. Add GENIFFY_API_KEY to .env to switch to live Geniffy Cloud.');
    }
});
