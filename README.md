# Smriti · স্মৃতি — Adaptive Math Tutoring from Past Mistakes

**Live Demo:** [https://smriti.smrititutor.workers.dev/](https://smriti.smrititutor.workers.dev/)  
**Track:** Studio1 Buildathon 2026 · PS-03 (Education)

A bilingual (**English / বাংলা**) adaptive tutoring web app for WBBSE Madhyamik mathematics, powered by **[Geniffy](https://docs.geniffy.com)** memory and deployed on **Cloudflare Workers + D1**.

> **Why it matters:** Most practice apps only track *marks*, not *why* a student got a question wrong. A student who writes `1/2 + 1/3 = 2/5` repeats that exact error for months — and a teacher handling 60 students can't spot shared gaps from red marks alone. **Smriti remembers each student's reasoning, targets the exact misconception on return, retires it after mastery + spaced re-checks, and builds tomorrow's 45-minute class plan for the teacher.**

---

## Core Features

### For Students
- **Phone OTP Sign-In** with SHA-256 hashed `HttpOnly` cookie sessions (`smriti_session`) and strict server-side identity derivation.
- **Under-18 Parental Consent (DPDP-aligned):** Collects parent/guardian permission before saving the first attempt. Withdrawing consent calls Geniffy `forgetSpace()` to erase saved memory.
- **Adaptive Practice (EN / বাংলা):** Choose an answer and explain *how* you thought about it. Questions target active misconceptions, recency, and spaced re-checks while excluding retired mistakes.
- **Mastery & Spaced Re-Checks:** Requires 2 concept-matched right answers, followed by **3-day and 7-day re-checks** before retiring a misconception via exact `memories.correct(id)`.
- **Human-Friendly Learning Notes:** Translates raw tutor memory into clear, plain-language takeaways, saved note history, and shared class study notes — plus one-click history reset.
- **Modern Bilingual UI:** Warm paper light mode & editorial obsidian dark mode with animated radial View-Transition toggle, smooth scroll reveals, `TechText`, interactive Three.js `PaperCrumple`, `GooeyNav`, and `BorderGlow`.

### For Teachers (No Coding Needed)
- **Class-Scoped Dashboard (`10A`, `10B`, `10C`):** Teachers choose their class at sign-up and can only view/manage students inside their own batch (`403` on cross-class access).
- **Classroom-Style Student Roster:** Dropdown menu (`Students (N)`) opens each student's full profile (avatar, roll number, phone, answers, explanations, mistakes, and learning memory history). Also includes 15 display-only sample roster entries per class (`class_roster_entries`) separate from login accounts.
- **Top Class Gaps & Tomorrow's 45-Min Class Plan:** Aggregates real stored attempts and builds a prioritized remediation plan for the next class.
- **Review Queue:** Low-confidence reasoning tags (`< 0.65`) wait here instead of being saved as fact. Teachers confirm or override in one click.
- **Syllabus Upload:** Upload class notes once via Geniffy `memories.addFile()` into the batch's shared space.
- **Question & Mistake Management:** Add single questions, bulk-import CSV/JSON question banks, download a sample CSV template, and add/approve bilingual common mistakes right from the website.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Three.js (`PaperCrumple`), Lucide Icons |
| **Production Backend** | Cloudflare Workers (`worker/index.ts`) + Cloudflare D1 (`smriti-db`, 14 tables) |
| **Local Dev Backend** | Express 5 (`server/`) + PostgreSQL |
| **Memory Layer** | [Geniffy SDK](https://docs.geniffy.com) (`briefing`, `context`, `memories.add`, `memories.correct`, `memories.addFile`, `forgetSpace`) |
| **Curriculum Data** | 20 bilingual Madhyamik misconceptions · 1,600 tagged practice questions (320 × 5 core topics) · 30-chapter *Ganit Prakash* syllabus overview |

---

## Where & How Geniffy Is Used

| Capability | Local Server (`server/`) | Cloudflare Worker (`worker/`) |
| --- | --- | --- |
| Isolated space per student (`student_<id>`) | `space_for()` in `server/memory.ts` | `studentSpace()` in `worker/index.ts` |
| Shared batch syllabus (`memories.addFile()`) | `addBatchSyllabusFile()` in `server/memory.ts` | `POST /api/syllabus/upload` & `/default` |
| Session-cached `briefing(topic)` before tutoring | `recall()` in `server/memory.ts` | `recall()` in `worker/index.ts` |
| Save student's own reasoning + past-clamped `saidAt` | `remember()` in `server/memory.ts` | `remember()` in `worker/index.ts` |
| Exact `memories.correct(id)` on mastery (history kept) | `correctMisconception()` in `server/memory.ts` | `correctMemory()` in `worker/index.ts` |
| Parental consent withdrawal / erasure (`forgetSpace`) | `forget()` in `server/memory.ts` | `forgetSpace()` in `worker/index.ts` |
| Prompt safety (XML-escaped, capped, delimited data) | `server/tutor.ts` | `worker/index.ts` |
| Roundtrip verification script | `server/test-memory.ts` | — |
| Security & adaptivity test suite | `server/test-security-and-adaptivity.ts` | — |

---

## Security & Privacy Highlights
- **Zero `studentId` trust in paths/bodies:** Identity is resolved solely from the signed-in `HttpOnly` session cookie; cross-student and cross-batch requests return `403`.
- **Two roles only (`student`, `teacher`):** No `admin` role in database constraints or UI.
- **No duplicate memory text in live mode:** Only memory IDs and mastery status are stored locally in Postgres/D1; personal memory text lives in Geniffy.
- **DPDP documentation:** See [`docs/DPDP_LEGAL_REVIEW.md`](docs/DPDP_LEGAL_REVIEW.md) for draft data fiduciary, retention, and consent notes.

---

## Local Setup & Development

### 1. Install & Configure
```bash
npm install
cp .env.example .env
```
Fill in your `.env` values (never commit `.env`):
```env
GENIFFY_API_KEY=your_geniffy_key_here
OTP_HMAC_SECRET=replace_with_a_long_random_secret
DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/smrititutor
OTP_DEV_ECHO=true
```
> Without `GENIFFY_API_KEY`, the app runs in labeled **Practice Mode** with an in-memory fallback.

### 2. Run Locally
```bash
# Terminal 1: API server (http://localhost:3001)
npm run dev:server

# Terminal 2: Vite frontend (http://localhost:5173)
npm run dev:client
```

### 3. Build & Verify
```bash
npm run build
npm run test:memory
```

---

## Deploy to Cloudflare Workers + D1

Configured in [`wrangler.jsonc`](wrangler.jsonc) with static asset caching in [`public/_headers`](public/_headers) and observability logs/traces enabled.

```bash
npm run build
npx esbuild worker/index.ts --bundle --format=esm --target=es2022 --platform=browser --conditions=workerd,worker,browser,module,import --minify --outfile=dist-worker/worker.min.js
npx wrangler login
npx wrangler deploy
```

Set Worker secrets once:
```bash
npx wrangler secret put GENIFFY_API_KEY
npx wrangler secret put OTP_HMAC_SECRET
```

> **Note:** `OTP_DEV_ECHO` is `"true"` in `wrangler.jsonc` for demo/judging without an SMS gateway. Set it to `"false"` before attaching a production SMS provider.

---

## Demo Accounts (Test Data Only)
| Role | Class | Phone |
| --- | --- | --- |
| Student | Class 10A | `+919000000001` |
| Student | Class 10A | `+919000000002` |
| Teacher | Class 10A | `+919000000101` |

*(You can also sign up fresh student or teacher accounts for `10A`, `10B`, or `10C` directly from `/signup`.)*

---

## Practical Roadmap
1. **SMS OTP + Rate Limiting:** Integrate a DLT-compliant Indian SMS gateway (MSG91 / Fast2SMS), disable `OTP_DEV_ECHO`, and add per-phone/IP rate limits.
2. **LLM Reasoning Classifier:** Upgrade keyword grading to handle Banglish/Hinglish student notes (*"cross multiply korlam"*, *"lcm nilam"*) while preserving the `< 0.65` teacher Review Queue.
3. **All 30 *Ganit Prakash* Chapters:** Expand the 1,600-item bank across Geometry, Mensuration, Trigonometry, and Statistics with inline SVG diagrams.
4. **Nightly Cron Class Plans:** Add a Cloudflare Cron Trigger so teachers receive a fresh morning remediation plan automatically.
5. **Notebook Photo Upload & Offline PWA:** Support handwritten step-by-step error detection and offline question queueing for low-connectivity towns.

---

## License
Built for Studio1 Buildathon 2026 (PS-03). All student names and phone numbers in seed data are fictional test data.
