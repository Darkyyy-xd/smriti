# SmritiTutor · স্মৃতি — Adaptive Tutoring from Past Mistakes

**Studio1 Buildathon 2026 · PS-03 (Education Track)**
*A bilingual (English / বাংলা) adaptive tutor for Madhyamik, HS, and WBJEE students powered by [Geniffy](https://docs.geniffy.com) memory.*

> **Why it matters:** Coaching apps and mock tests track *marks*, not *misunderstandings*. A student who writes `1/2 + 1/3 = 2/5` repeats that exact error for months because every new AI chat starts from zero — and a teacher managing a batch of 60 can't track each student's conceptual gap. **SmritiTutor remembers *why* a student got it wrong, opens the next session targeting that exact misconception, retires it after two right answers via `memories.correct()`, and clusters a 60-student batch by mistake so tomorrow's class fixes real gaps.**

---

## The 4-Step Geniffy Loop (Demo Script)

1. **Save (Day 1):** Start with **Arjun Das** (`student_arjun_das`, completely fresh). Click **"Fill typical wrong reasoning"** on `1/2 + 1/3 = ?` (`2/5` — adds denominators directly) and submit. Geniffy saves the student's **own reasoning, misconception ID, and date**.
2. **Return (Day 4):** Click **"Return Days Later →"** to simulate a fresh session days later.
3. **Retrieve:** Before asking or explaining, the server calls `recall(student_id, "fractions")` → Geniffy `briefing(cue)`. Click the **`<memory>`** toggle to inspect the exact system prompt block injected inside `<memory>...</memory>` tags (treated as notes, never instructions). The tutor opens with a targeted question (`1/4 + 1/3 = ?`) aimed directly at that misconception.
4. **Continue (Mastery & Retirement):** Answer **2 consecutive questions correctly** with sound reasoning (`1/4 + 1/3 = 7/12`, then `2/5 + 1/4 = 13/20`). SmritiTutor calls Geniffy **`memories.correct()`** to mark the misconception **mastered** while keeping the earlier note preserved in history (visible in **"What do you remember?"**). The mistake stops coming back and the tutor advances to the next topic!

Also explore:
- **Teacher Batch (60):** Groups Batch 10A students by *misconception* (not just score), builds tomorrow's 45-min class plan, and lets the teacher upload the syllabus once via **`memories.addFile()`** into the shared space `batch_10a_foundation`.
- **What do you remember?:** Live transparency view calling **`context()`** and **`briefing()`**, showing correction history, server-side `X-Request-ID` trace log, and a **"Forget me"** button calling **`client.forgetSpace()`**.
- **English / বাংলা Toggle:** Instant bilingual switch across tutor prompts, misconception labels, feedback, and teacher plan.
- **Before vs After:** Quick modal contrasting a stateless chatbot vs SmritiTutor + Geniffy.

---

## Where & How Geniffy Is Used

All Geniffy API calls live **exclusively on the server** inside **one single module**:

| Requirement | File & Symbol |
| --- | --- |
| Single Geniffy memory module (server-side only) | [`server/memory.ts`](server/memory.ts) |
| Core 4 functions: `space_for`, `recall`, `remember`, `forget` | [`server/memory.ts`](server/memory.ts) |
| Isolated space per student (`student_<id>`) | `space_for()` in [`server/memory.ts`](server/memory.ts) |
| Shared batch syllabus space (`batch_10a_foundation`) via `memories.addFile()` | `addBatchSyllabusFile()` in [`server/memory.ts`](server/memory.ts) |
| `briefing(cue)` called BEFORE tutor opens or responds | `composeSessionState()` in [`server/index.ts`](server/index.ts) + [`server/tutor.ts`](server/tutor.ts) |
| Recalled notes placed inside `<memory>` tags (notes, not instructions) | `buildSystemPrompt()` in [`server/tutor.ts`](server/tutor.ts) |
| Save student's own reasoning + date (never AI guesses) | `POST /api/attempt` in [`server/index.ts`](server/index.ts) |
| `memories.correct()` on mastery (2 right answers; history preserved) | `correctMisconception()` in [`server/memory.ts`](server/memory.ts) |
| "What do you remember?" view (`context()`, `briefing()`, `X-Request-ID` trace) | [`src/components/MemoryInspector.tsx`](src/components/MemoryInspector.tsx) + `GET /api/memory/:studentId` |
| "Forget me" (`client.forgetSpace()`) | `DELETE /api/memory/:studentId` in [`server/index.ts`](server/index.ts) |
| Sample WBBSE Madhyamik syllabus for `addFile()` | [`docs/wbbse-madhyamik-math-syllabus.txt`](docs/wbbse-madhyamik-math-syllabus.txt) |
| Roundtrip verification test (`add → wait → briefing → forgetSpace`) | [`server/test-memory.ts`](server/test-memory.ts) |

---

## Setup & Run

### 1. Environment Variables
```bash
cp .env.example .env
```
Add your `GENIFFY_API_KEY` from [https://geniffy.com/app/keys](https://geniffy.com/app/keys) (server-side only — `.env` is gitignored):
```env
GENIFFY_API_KEY=your_geniffy_key_here
# Optional: add ONE LLM key to generate live Socratic feedback using <memory> tags
GEMINI_API_KEY=
OPENAI_API_KEY=
```
> **No key yet?** The app starts in clearly labeled **Local Preview Mode** backed by a local persistent JSON mirror (`server/data/preview-memory-store.json`) with the exact same interface so you can walk through every screen immediately. Drop `GENIFFY_API_KEY` into `.env` and restart to switch straight to live Geniffy Cloud.

### 2. Run the App
```bash
npm install
npm run build
npm start
```
Then open **http://localhost:3001** (or run `npm run dev:server` + `npm run dev:client` for hot reload on `http://localhost:5173`).

### 3. Run the Memory Roundtrip Test
```bash
npm run test:memory
```
Writes a misconception note to an isolated test space, calls `mem.sources.wait(source.id)` in live mode, verifies `briefing("fractions")` retrieves it, and erases the test space with `forgetSpace()`.

---

## Buildathon Submission Checklist
- [x] Demo shows **Save → Return → Retrieve → Continue**
- [x] Geniffy saves and retrieves in the core tutoring flow (not a hello-world call)
- [x] One isolated memory space per student (`student_<id>`) + shared batch syllabus space (`batch_10a_foundation`)
- [x] `GENIFFY_API_KEY` is used only on the server, gitignored, and `.env.example` is included
- [x] Only test data is stored (Arjun, Ananya, Sourav, Priya — fictional test roster)
- [x] Misconceptions saved with student's own reasoning + date (not just scores)
- [x] Mastered mistakes retired via `memories.correct()` with earlier note preserved in history
- [x] Teacher view clusters 60 students by common misconception + builds tomorrow's 45-min class plan
- [x] Bilingual **English / বাংলা** interface and tutoring copy
- [x] Bonus: **"What do you remember?"** inspector + **"Forget me"** (`forgetSpace`) + `memories.addFile()` syllabus upload
- [x] README documents where and how Geniffy is used, with links to every file
