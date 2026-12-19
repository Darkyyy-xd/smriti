/**
 * server/test-memory.ts
 * -------------------------------------------------------------------------
 * Official Buildathon verification test:
 *   1. Write a student misconception note to an isolated test space
 *   2. Wait with mem.sources.wait(source.id) (when GENIFFY_API_KEY is set)
 *   3. Check briefing(cue) retrieves the note
 *   4. Erase the test space with forgetSpace()
 *
 * Run: npm run test:memory
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { forget, getMemoryMode, recall, remember, waitForSource } from './memory.js';
async function main() {
    const testUser = `buildathon_smoke_${Date.now()}`;
    const mode = getMemoryMode();
    console.log(`Running Geniffy memory roundtrip test (mode=${mode}, space=student_${testUser})...`);
    const note = 'On 2026-12-19 (Fractions): Student got 1/2 + 1/3 wrong with answer 2/5 because they added denominators directly instead of taking LCM.';
    try {
        // 1. Write note
        const saved = await remember(testUser, note, {
            topic: 'fractions',
            misconceptionId: 'fractions_add_denominators',
            kind: 'misconception',
            title: 'Smoke test misconception',
        });
        console.log(`✓ Saved source=${saved.sourceId} (requestId=${saved.requestId})`);
        // 2. Wait for learning in live mode
        if (mode === 'live') {
            console.log('  Waiting for Geniffy to finish learning (mem.sources.wait)...');
            const learned = await waitForSource(testUser, saved.sourceId);
            console.log(`✓ Source status: ${learned?.status ?? 'unknown'}`);
        }
        else {
            console.log('  Preview mode: skipping network sources.wait()');
        }
        // 3. Recall with briefing()
        const recalled = await recall(testUser, 'fractions');
        console.log(`✓ briefing("fractions"):\n${recalled.text}\n`);
        assert.ok(recalled.text.toLowerCase().includes('denominator') ||
            recalled.text.toLowerCase().includes('fractions') ||
            recalled.text.toLowerCase().includes('2/5'), 'Expected briefing() to mention the saved fractions misconception');
        console.log('✓ Assertion passed: briefing() retrieved the saved misconception!');
    }
    finally {
        // 4. Always clean up the test space!
        await forget(testUser);
        console.log(`✓ Erased test space student_${testUser} via forgetSpace()`);
    }
}
main().catch((err) => {
    console.error('✗ Memory roundtrip test failed:', err);
    process.exit(1);
});
