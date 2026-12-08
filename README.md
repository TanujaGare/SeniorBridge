# SeniorBridge: Campus Intelligence Network

**Discover knowledge. Build the right skills. Find opportunities.**

SeniorBridge turns a campus's scattered experience into a connected intelligence network. A **Campus Knowledge Graph** links students, skills, projects, internships, hackathons, preserved knowledge and opportunities through real database relationships. Three engines work on top of it: a **Goal-to-Achievement Navigator**, **Opportunity Intelligence** and **Campus Knowledge Memory**. They are connected, so one career goal produces skill gaps, a roadmap, campus knowledge, relevant seniors and matching opportunities. **Every recommendation explains why it was made.** Mentorship (matching, requests, sessions and recognition) is the human layer on top.

|                       |                                                                                                 |
| --------------------- | ----------------------------------------------------------------------------------------------- |
| **Chosen vertical**   | **Campus**                                                                                      |
| **Live application**  | **https://seniorbridge.vercel.app**                                                             |
| **GitHub repository** | https://github.com/TanujaGare/SeniorBridge                                                      |
| **Demo access**       | One-click **Junior / Senior / Admin** demo buttons on the landing and login pages (sample data) |

---

## 1. Problem statement

A college has hundreds of experienced seniors, but juniors don't know:

- which senior has real experience in their area of interest (ML, DSA, web, core branches…)
- whom to approach for internships, placements or hackathons
- whether that senior is available, or how to approach them without feeling awkward
- which seniors have **actual** experience rather than just claiming expertise

Today this happens through scattered WhatsApp groups, personal contacts and clubs. Seniors get random messages with no structure, and they get nothing back for the time they give.

Worse, **campus knowledge disappears every year**. Interview questions, internship experiences, hackathon learnings and project know-how leave with each graduating batch. Students also have no way to see which skills they are missing for a goal, or which campus opportunities fit them and why.

**Core problem:** there is no organised, intelligent campus system that helps students _discover knowledge_, _build the right skills_ and _find opportunities_ based on real campus experience.

## 2. Target audience and personas

| Persona                           | Need                                                                                                                          |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Riya**, 2nd-year CSE junior     | Knows basic Python and wants ML guidance, a first hackathon team and internship advice. Hesitant to message seniors directly. |
| **Aditya**, final-year CSE senior | Has ML projects and an internship. Wants to help, but on structured terms, and wants recognition for it.                      |
| **Campus admin / T&P cell**       | Wants a safe platform: verified mentors, moderation, and analytics on where mentors are needed.                               |

## 3. Proposed solution

A two-sided platform with three roles (**Junior, Senior, Admin**):

- **Everyone** explores the **Campus Knowledge Graph** and searches **Campus Knowledge Memory**.
- **Juniors** set a career goal in the **Goal-to-Achievement Navigator** (gaps → roadmap → resources → seniors → projects → opportunities), get **Opportunity Intelligence** with reasons and missing requirements, describe needs in plain language, get ranked and explained mentor recommendations, send requests (optionally anonymously), book real time slots, ask anonymous questions, find skill gaps and apply to opportunities.
- **Seniors and alumni** preserve knowledge in Campus Memory, build a portfolio, receive _relevant_ requests, schedule sessions, answer routed questions, post opportunities, and earn credits, levels and badges from **confirmed** sessions.
- **Admins** verify Campus Memory entries, opportunities and mentor portfolios, moderate reports, monitor unanswered requests and inactive mentors, manage categories, and see demand-vs-supply analytics.

### 3.1 How each part of the problem is solved

| Problem (section 1)                                     | What SeniorBridge does                                                                                                           | Where                                                             | Verified by                                                 |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------------- |
| Juniors don't know which senior has relevant experience | NL request parsing plus a weighted, explained match score; graph search on real projects and internships                         | `services/parser.ts`, `services/matching.ts`, `services/graph.ts` | engines, api, services tests                                |
| Claimed vs **actual** experience                        | Admin verification of portfolio entries, Memory and opportunities. Verified evidence outweighs self-reported evidence in ranking | `routes/admin.ts`, `routes/intelligence.ts`                       | intelligence and services tests                             |
| Hesitation to approach seniors                          | Anonymous requests and questions, with structured request states                                                                 | `routes/requests.ts`, `routes/community.ts`                       | api tests                                                   |
| Senior availability                                     | Weekly slots, 14-day openings, double-booking prevention (app check plus unique index)                                           | `routes/sessions.ts`, `services/time.ts`                          | api tests (409 on double booking)                           |
| Seniors get nothing back                                | Credits only from **two-party confirmed** sessions, levels, badges, leaderboards                                                 | `services/rewards.ts`                                             | engines and api tests                                       |
| Knowledge disappears every batch                        | **Campus Knowledge Memory**, searchable, explained and auto-linked into the graph                                                | `services/memory.ts`                                              | intelligence and services tests                             |
| No view of missing skills for a goal                    | **Goal-to-Achievement Navigator**: gap → roadmap → resources → seniors → projects → opportunities                                | `services/navigator.ts`, `services/insights.ts`                   | intelligence tests (roadmap changes after learning a skill) |
| No idea which opportunities fit and why                 | **Opportunity Intelligence**: fit score, reasons, missing requirements, verified badge                                           | `services/navigator.ts`, `services/insights.ts`                   | intelligence tests                                          |
| Safety and moderation                                   | Reports, abuse filter, audit-logged admin actions, suspension                                                                    | `routes/admin.ts`, `routes/community.ts`                          | api tests                                                   |

## 4. Campus intelligence engines (the core differentiator)

All engines read live database records. Recommendations change as soon as a profile, a Campus Memory entry or an opportunity changes. Verified items (reviewed by a campus admin) are labelled **Verified**; everything else is labelled **Unverified** or **Self-reported**.

### 4.1 Campus Knowledge Graph (`server/services/graph.ts`, page `/graph`)

Built on demand from relational tables, with nodes for **people** (seniors plus the viewer; juniors are never exposed), **skills**, **experiences**, **Campus Memory entries** and **opportunities**:

```
person ─knows→ skill                       (user_skills)
person ─built / interned at / competed in→ experience ─uses→ skill
person ─wrote→ knowledge ─covers→ skill
person ─posted→ opportunity ─requires→ skill
```

Skill edges for experiences, knowledge and opportunities live in one `entity_skills` table. They are created from explicit tags **plus skills detected in the text** each time an item is written, so new content joins the graph immediately. The explorer runs a 2-hop breadth-first search from any node and shows a radial view plus an accessible list. **Every related node shows the path that links it**, e.g. `Riya (you) → knows → python → used in → Placement analytics dashboard → built by → Aditya Patil`.

### 4.2 Goal-to-Achievement Navigator (`/navigator`)

The student enters a goal (_"data analyst internship"_). The goal is mapped to one of 11 transparent goal paths and saved to the profile. Then:

1. **Skill gap**: owned, related and missing requirements, plus a readiness %.
2. **Personalised roadmap**: one step per gap, in the goal's order. Each step shows **why** it matters, the top **Campus Memory resources** covering that skill (verified first), and **seniors found through the graph** with evidence (_"project 'Placement analytics dashboard' uses pandas (verified)"_).
3. **"I've learned this"**: adds the skill to the profile, and every engine recalculates immediately.
4. **Recommended projects**: templates ranked by how many gap skills they practise and which of your skills they build on, plus **real senior projects** that used the goal's skills.
5. **Seniors to connect with**: the mentor-matching engine run on the gap skills and the goal category.
6. **Opportunities** (from Opportunity Intelligence) boosted when they practise a gap skill, and **knowledge from past batches**.

### 4.3 Opportunity Intelligence (`/opportunities`, dashboard, navigator)

Internships, hackathons, workshops, hackathon teams, projects, open source, research and learning groups. Each is scored per student: skills 60% (exact skill 1, related 0.5, _interest only_ 0.5), eligibility 20% (year/branch), deadline urgency 10%, openings left 10%. There is a +12 bonus per goal-gap skill the opportunity practises (capped at 100). In the Navigator and on the dashboard, eligible opportunities that practise the most gap skills are listed first. **Why it matches** and **missing requirements** (e.g. `Skill: excel`, `Eligibility: year 3+`) are listed for every opportunity. Postings reviewed by the admin/T&P cell show **Verified by campus**.

### 4.4 Campus Knowledge Memory (`/memory`)

Seniors and alumni preserve internship experiences, interview tips, placement experiences, hackathon learnings, project docs and resources, with company/event, batch year, link and skills. Search uses transparent relevance (skill matches ×5, title ×3, organisation ×2, body ×1, verified +2, helpful votes) and shows **why each result matched**. Students mark entries helpful (no self-votes), entries can be reported, and admins verify them. Each entry also shows related items found through the knowledge graph. The demo includes knowledge from a **graduated 2025-batch alumna** who no longer mentors.

### 4.5 Cross-engine intelligence

`server/routes/intelligence.ts → navigate()` composes all engines for one goal: skill gap → roadmap → Memory resources → graph-based senior evidence → mentor ranking → project recommendations → Opportunity Intelligence → related Memory. The junior dashboard also shows _"Opportunities picked for you"_ using the saved goal.

## 5. Core platform features (all implemented and working)

1. **Intelligent mentor matching engine**: natural-language parsing plus a transparent weighted score (0–100) with a per-criterion breakdown and plain-language reasons.
2. **Smart guidance requests**: statuses `pending → accepted → scheduled → completed` (plus `rejected` / `cancelled`). Mentors can accept, decline, ask for clarification, or suggest another mentor (picked from the engine's ranked list). Duplicate open requests are blocked.
3. **Anonymous questions**: routed to mentors in that category, identity hidden from everyone, follow-ups by the asker, abuse/spam filter, rate limits, reporting. An admin can reveal identity **only for reported questions**, and every reveal is audit-logged.
4. **Mentor portfolio**: skills, categories, projects, internships, hackathons, certifications, achievements, availability, history and ratings. **Verified** badges appear only on entries an admin has reviewed.
5. **Rewards and recognition**: credits (configurable: 15 for project/hackathon guidance, 10 otherwise), 4 mentor levels, 6 badges, Mentor of the Month, top-rated and most-active leaderboards, and certificate eligibility (platform-issued, not official college credit).
6. **Opportunity and collaboration hub**: hackathon teams, open source, study groups, research and more. Juniors see a personal fit score. Owners review applicants sorted by skill match. Positions are enforced and the post auto-closes when full.
7. **Availability and scheduling**: weekly slots in campus time (IST), concrete openings for the next 14 days, booking, rescheduling and cancelling, **double-booking prevention** (application check plus a database unique index).
8. **Feedback and trust**: 4-dimension ratings, one review per completed session, mentors can't rate themselves, mentors can reply, and reviews can be reported.
9. **Skill-gap analysis** (powers the Goal Navigator, section 4.2).
10. **Notifications, settings and account deactivation** (personal data anonymised).
11. **Admin console**: analytics, user management (suspend/reactivate), portfolio verification, moderation queue, 48-hour unanswered monitor, inactive mentors, categories and audit log.

## 6. Intelligent matching algorithm

### 5.1 Understanding the request (rule-based NLP, `server/services/parser.ts`)

Free text is mapped with a curated knowledge base (`server/services/knowledge.ts`):

- **Skills**: 40+ canonical skills with aliases (`ml` → _machine learning_, `reactjs` → _react_, `dbms` → _sql_). Matching is token-safe (`html` does not match `ml`, and `c++` is handled correctly).
- **Guidance categories**: from keywords (_internship_, _hackathon_, _GATE_…) and inferred from skill clusters.
- **Branch and year**: e.g. "second-year computer science" becomes year 2, CSE.
- **Communication preference**: in-person, video call or chat.
- **Career goal**: used by the skill-gap engine.

Structured filters on the form and the junior's saved profile (branch, year) fill in anything the text doesn't mention.

### 5.2 Scoring (`server/services/matching.ts`)

| Criterion                  | Weight | How the 0–1 sub-score is computed                                                                      |
| -------------------------- | ------ | ------------------------------------------------------------------------------------------------------ |
| Skill relevance            | 30%    | exact skill = 1, related skill in the same cluster = 0.5, averaged over requested skills               |
| Guidance category          | 20%    | mentor guides in the category = 1, related category = 0.5                                              |
| Project experience         | 15%    | 0.5 per _relevant_ project (mentions a requested skill or topic) + 0.15 per other project, capped at 1 |
| Internships and hackathons | 10%    | internships weigh more for internship/placement requests, hackathons more for hackathon requests       |
| Branch relevance           | 10%    | same branch 1, related branch (e.g. CSE/IT/AI&DS) 0.6, other 0.2                                       |
| Availability               | 10%    | weekly slots (4+ = full) × load factor (active mentees / max mentees)                                  |
| Communication              | 5%     | 1 if the mentor offers the preferred method                                                            |

```
score = Σ (weight_i / Σ applicable weights) × 100 × subscore_i
```

- **Missing information is handled**: a criterion the junior didn't specify (e.g. no preferred communication) is left out, and the remaining weights are re-normalised to 100.
- **Trust weighting**: self-reported portfolio entries count ×0.75, and admin-verified entries count in full.
- **Hard exclusions**: inactive accounts, mentors marked unavailable, and seniors who are not ahead of the junior's year.
- **Threshold**: results under 35 are hidden. If nothing qualifies, the UI suggests categories that do have available mentors, and offers anonymous questions instead.
- Every result shows its **reasons** ("Built 2 relevant projects", "Interned at…", "Same branch") and an expandable **points breakdown**.
- The score is **compatibility, not a guarantee of mentorship quality**, and the UI says so.

### 5.3 Other intelligent mechanisms

- **Skill-gap identification** (`server/services/insights.ts`): 11 predefined goal paths, each requirement satisfiable by any one of several alternatives (e.g. _C++ / Java / Python_). Coverage = owned (1) + related-but-specialised (0.25) over the number of requirements. General foundations such as Python do **not** count as partial knowledge of specialised skills.
- **Opportunity matching**: skills 60%, eligibility 20% (year/branch), deadline urgency 10%, openings left 10%. Ineligible opportunities are flagged and capped at 30.
- **Applicant ranking** for opportunity owners by skill overlap.
- **Demand-vs-supply analytics** for admins (requests + questions per category against available mentors), highlighting mentor shortages.

No paid AI API is used. All intelligence is deterministic, explainable and works offline.

## 7. System architecture

```
Browser (React + Vite + Tailwind, TypeScript)
        │  JSON over HTTPS, httpOnly session cookie
        ▼
Express API (Node 24, TypeScript run natively)
  ├─ http.ts        auth, RBAC guards, validation helper, rate limiter, errors
  ├─ routes/        auth · profile · mentors · requests · sessions · community · opportunities · admin · platform
  ├─ routes/intelligence.ts  thin HTTP layer over the intelligence engines
  ├─ services/      parser · matching · insights · graph · navigator · memory · rewards · time
  └─ db.ts          SQLite via built-in node:sqlite (WAL, FKs, prepared-statement cache)
        ▼
SQLite database file (auto-created and seeded on first start)
```

### Performance and efficiency

- **Read-model cache**: the knowledge graph, mentor candidates and Campus Memory are built once and memoised (`DB.memo`). Any write that changes rows bumps a version counter, which invalidates the cache, so results are always fresh without being rebuilt on every request.
- **Indexed SQL**: 11 secondary indexes cover every hot lookup (skills, sessions, feedback, applications, open opportunities). Aggregates use grouped `LEFT JOIN`s rather than per-row subqueries, and every statement is prepared once and reused.
- **Lean client**: every page is lazy-loaded. React and the icons are split into long-lived vendor chunks, and hashed assets are served with `Cache-Control: immutable`. Search boxes are debounced (300 ms), a newer request aborts the stale one (`AbortController`), and notification polling is throttled.
- **Small server bundle**: the API is bundled and minified by esbuild into a single serverless function.

### Code quality

- Strict TypeScript end to end, with **no untyped API data**: every response the client reads has a declared contract in `client/src/lib/types.ts`. Shapes computed by server engines (matching, skill gap, navigator, graph, memory, rewards) are imported from the server with type-only imports, so the two sides can't drift apart. The API helpers default to `unknown`, so an untyped call site fails the build.
- **ESLint** (typescript-eslint + react-hooks rules) passes with zero errors and zero warnings; `any` is banned outside two documented places (the raw SQL row type and raw JSON bodies in integration tests). **Prettier** formats the whole codebase.
- The business logic lives in pure, unit-tested services. Routes only validate (zod), authorise and delegate.
- **CI** (`.github/workflows/ci.yml`) runs a dependency audit (fails on any high-severity advisory), typecheck, lint (`--max-warnings=0`), format check, the 71 tests with coverage, and a production build on every push.

On Vercel, the React build is served from the CDN and the whole API runs as one serverless function on the same domain, so there's no CORS. Locally, `npm start` serves both from one Node process.

## 8. Database structure

22 relational tables with primary keys, foreign keys (`ON DELETE CASCADE`), `CHECK` constraints, unique constraints and indexes (see `server/db.ts`):

`users`, `skills`, `user_skills`, `entity_skills` (knowledge-graph edges), `knowledge_entries`, `knowledge_helpful`, `categories`, `mentor_profiles`, `mentor_categories`, `mentor_experiences`, `availability_slots`, `mentorship_requests`, `sessions`, `mentor_credits`, `feedback`, `questions`, `answers`, `opportunities`, `applications`, `notifications`, `reports`, `admin_actions`.

Integrity rules enforced **by the database** as well as the API:

- `sessions`: partial unique indexes on `(mentor_id, starts_at)` and `(junior_id, starts_at)` WHERE `status='scheduled'`, so no double booking
- `mentor_credits.session_id UNIQUE`: credits can't be awarded twice for one session
- `feedback.session_id UNIQUE` and `CHECK (junior_id <> mentor_id)`: one review per session, no self-rating
- `applications UNIQUE (opportunity_id, applicant_id)` and `reports UNIQUE (reporter_id, target_type, target_id)`

## 9. Technology stack

| Layer      | Choice                                                                                  | Why                                                                    |
| ---------- | --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Frontend   | React 18, Vite 6, TypeScript, Tailwind CSS 4, React Router 7, lucide-react              | fast, typed, accessible UI with a small bundle (pages are lazy-loaded) |
| Backend    | Node.js + Express 4 (TypeScript; run natively locally, bundled with esbuild for Vercel) | one codebase for local server and serverless                           |
| Database   | SQLite (`node:sqlite`, built into Node)                                                 | zero external services, relational constraints, fast                   |
| Auth       | bcrypt password hashes + JWT in an httpOnly, SameSite=Lax cookie                        | no tokens readable by JavaScript                                       |
| Validation | zod                                                                                     | every request body is validated on the server                          |
| Security   | helmet (CSP and headers), custom rate limiter, JSON-only CSRF guard                     |                                                                        |
| Testing    | Node's built-in test runner (`node --test`)                                             | no extra test dependencies                                             |

Runtime dependencies: only 6 (`express`, `bcryptjs`, `jsonwebtoken`, `zod`, `cookie-parser`, `helmet`).

## 10. Main workflows

1. **Junior finds a mentor**: _Find mentors_ → describe the need → see what was understood → ranked, explained mentors → _View profile_ / _Request guidance_ (form pre-filled).
2. **Request lifecycle**: junior sends (optionally anonymously) → mentor is notified → accept / decline / ask for clarification / suggest a better mentor → junior books a slot → session `scheduled`.
3. **Completion and credits**: after the start time, **both** participants confirm → session `completed`, request `completed`, credits awarded once → junior leaves feedback → mentor stats, level and leaderboard update.
4. **Opportunities**: senior posts → juniors see a personal fit score and apply → owner accepts or rejects (positions enforced) → applicants are notified.
5. **Anonymous Q&A**: junior asks → routed to up to 5 available mentors in that category → seniors answer → asker follows up → anyone can report.
6. **Admin**: verify portfolios → moderate reports (hide content, suspend, reveal anonymous author with a logged reason) → monitor stale requests and inactive mentors.

## 11. How to use (demo script for judges)

Open the live URL and use the one-click demo buttons. All demo people and records are fictional sample data, marked with a _Demo_ badge.

1. **Junior demo** → _Goal Navigator_ (goal pre-loaded: _Machine learning internship_): readiness %, roadmap steps with Campus Memory resources and seniors found through the graph, projects, opportunities with missing requirements. Click **I've learned numpy** and watch the roadmap and readiness update. Try the goal _Data analyst internship_.
2. _Knowledge Graph_ → search `sql` → click nodes and read the explanation paths. _Campus Memory_ → search `sql interview` → read "why it matched" and toggle _Verified only_.
3. _Find mentors_ → click **Use example text** → **Find matching seniors**. See the parsed requirement, ranked mentors, reasons and "Why this score?" breakdown.
   Click **Request guidance** on Aditya Patil → submit.
4. _Sessions_ → **Confirm it happened** on "Guidance on my first ML project" (the senior already confirmed it) → session completes and **15 credits** are awarded → **Give feedback**.
5. _Opportunities_ → see opportunities ranked by fit → **Apply**. _Ask seniors_ → post an anonymous question.
6. Log out → **Senior demo** → _Requests_ → open the new request → **Accept** → pick a slot to schedule. Check _Recognition_ for level, badges and credit history. _Opportunities → Post & manage_ to review applicants.
7. Log out → **Admin demo** → _Verification_ (verify Memory entries and opportunities), _Overview_ (demand vs supply), _Users_ → **Review** a senior → verify entries, _Moderation_ → handle the sample report.

## 12. Local setup

Requirements: **Node.js 22.18+** (24 recommended; it provides `node:sqlite` and native TypeScript execution).

```bash
git clone https://github.com/TanujaGare/SeniorBridge.git
cd SeniorBridge
npm install
cp .env.example .env        # optional for local dev
npm run build               # builds the React app into dist/
npm start                   # http://localhost:3001 (API + app), DB seeded automatically
```

Development with hot reload (two terminals):

```bash
npm run dev          # API on :3001 (restarts on change)
npm run dev:client   # Vite on :5173, proxies /api to :3001
```

To reset the demo data, delete the `data/` folder and restart.

## 13. Environment variables

| Variable        | Required              | Example / default        | Purpose                                                                    |
| --------------- | --------------------- | ------------------------ | -------------------------------------------------------------------------- |
| `JWT_SECRET`    | **yes in production** | `<long random string>`   | signs session tokens. The server refuses to start in production without it |
| `NODE_ENV`      | recommended           | `production`             | enables secure cookies                                                     |
| `PORT`          | no                    | `3001`                   | HTTP port                                                                  |
| `DATABASE_PATH` | no                    | `./data/seniorbridge.db` | SQLite file location                                                       |
| `DEMO_MODE`     | no                    | `true`                   | enables the one-click demo logins (`false` disables them)                  |

No secrets are committed. `.env` is git-ignored, and only `.env.example` (placeholders) is in the repo.

## 14. Deployment

The app is deployed on **Vercel** (`vercel.json`):

- `npm run build` builds the React app into `dist/` (served from Vercel's CDN) and bundles the Express API with esbuild into `dist-server/app.cjs`.
- `api/index.mjs` is a single Vercel serverless function that handles every `/api/*` route. All other paths fall back to `index.html` (SPA routing).
- The database is SQLite in the function's writable `/tmp` directory, created and seeded with the demo data on each cold start.

Steps:

1. Import the GitHub repo at [vercel.com/new](https://vercel.com/new) (framework preset: _Other_; build settings come from `vercel.json`), **or** run `npx vercel --prod` from the repo.
2. Add environment variables `JWT_SECRET` (a long random string) and `NODE_ENV=production` (plus optionally `DEMO_MODE=true`).
3. Open the URL. `/api/health` should return `{"ok":true}`.

Any Node 22.18+ server can also run it as one long-lived process (`npm run build && npm start`). That keeps a persistent SQLite file in `./data/`.

## 15. Security and privacy

- Passwords are hashed with **bcrypt**. Sessions live in **httpOnly, SameSite=Lax, Secure** cookies (7-day expiry). The user is re-loaded on every request, so suspensions apply immediately.
- **Role-based access control on the server** (`requireRole`) plus **ownership checks** on every mutation (only the requested mentor can respond, only participants can book or confirm, only owners manage opportunities, only mentees review). The UI hiding buttons is never the only protection.
- **Server-side validation** of every input with zod (lengths, enums, dates, ranges). Parameterised SQL everywhere, with no string-built user input.
- **CSRF**: state-changing `/api` calls must be `application/json`, which a cross-site form cannot send.
- **Rate limits** on login/registration, requests, questions, answers, reports and opportunity posts. Abuse and spam filter on user content.
- **helmet** security headers with a strict Content-Security-Policy (no `unsafe-inline`, `frame-ancestors 'none'`), HSTS preload, COOP/CORP, a restrictive `Permissions-Policy` and `Cache-Control: no-store` on every API response. The same headers are applied to static pages on Vercel.
- **Login hardening**: rate limits per IP **and** per account, and unknown emails cost the same bcrypt time as wrong passwords, with the same message, so accounts can't be enumerated. See [SECURITY.md](SECURITY.md) for the full threat/control table and how to report a vulnerability. Body size limit of 50 KB. Generic 500 messages with no stack traces sent to clients.
- **Privacy**: email hidden unless the user opts in. Anonymous identities are never sent to other users, and an admin reveal requires a report and a reason and is audit-logged. **Account deactivation** erases name, email, bio, skills and slots and cancels open work.
- Admins cannot be self-registered.
- **Dependencies**: `npm audit` reports **0 known vulnerabilities**. CI fails on any high-severity advisory. Dependencies are pinned in `package-lock.json`. The JWT secret is required in production and is never committed (`.env.example` only).
- Honest data: unverified achievements are labelled _Self-reported_. Recognition is described as platform-issued. Sample data is clearly marked as demo data.

## 15.1 Accessibility (WCAG 2.1 AA practices)

- Semantic landmarks, `lang="en"`, and a **skip-to-content** link. Every form control has a programmatic label, with hints and errors linked by `aria-describedby`; required and invalid fields expose `aria-required`/`aria-invalid`, and errors are announced with `role="alert"`.
- Every page has its own descriptive `<title>`, and after client-side navigation focus moves to the new page's `<main>` so screen readers announce it.
- Visible `:focus-visible` outlines. Everything works by keyboard: modals are native `<dialog>` elements (focus trap, Escape to close), Escape closes the mobile menu, and **knowledge-graph nodes are focusable buttons** (Enter or Space to explore).
- The graph SVG is never the only view: the same nodes, with their explanation paths, are also given as a grouped list. The current node is marked with `aria-current`.
- Live results use `aria-live` regions. The star rating is a labelled `radiogroup` with one tab stop and arrow/Home/End keys, like native radios. Icons are `aria-hidden`, and status is never shown by colour alone (text badges such as _Verified_, _Unverified_, _Not eligible yet_).
- `prefers-reduced-motion` disables animations and smooth scrolling. The layout is responsive down to 320 px.

## 16. Testing

```bash
npm test               # 71 automated tests (node:test), API tests use an in-memory database
npm run test:coverage  # same suite with a coverage report (~99% of lines)
npm run audit          # dependency vulnerability check
npm run typecheck
npm run lint           # ESLint, zero warnings
npm run format:check   # Prettier
```

**Engine unit tests** (`server/tests/engines.test.ts`): NL parsing of the example requirement, `html`≠`ml`, alias normalisation, ranking order, score = sum of breakdown, perfect/empty profiles, weight re-normalisation for missing criteria, exclusion of unavailable, inactive and non-senior mentors, partial credit for related skills, skill gap (including unknown goals), opportunity eligibility, level rules (low ratings can't level up).

**API integration tests** (`server/tests/api.test.ts`): registration validation (weak password, self-registering as admin), login/logout/duplicate email/wrong password, CSRF guard, RBAC (junior → admin/senior endpoints = 403, anonymous = 401), NL matching from the DB (ranked, explained, unavailable mentors excluded), no-match suggestions, empty input, skill gap. The **full workflow**: request → duplicate blocked → anonymous identity hidden → booking before acceptance blocked → another junior can't respond → accept → book → **double booking blocked (409)** → wrong weekday rejected → early completion blocked. **Two-party confirmation** awards 15 credits exactly once; outsiders get 403; mentors can't review themselves; invalid ratings rejected; duplicate reviews blocked. Anonymous Q&A privacy, abuse filter, juniors can't answer, admin reveal requires a report and is logged. Opportunities: past deadline rejected, duplicate application blocked, non-owner can't decide, positions enforced. Deactivation: wrong password rejected, data anonymised, login blocked; demo accounts protected.

**Intelligence tests** (`server/tests/intelligence.test.ts`): the graph contains all 5 node types with an explanation path on every related node, juniors are never exposed in the graph, the navigator composes gap, roadmap, memory, graph seniors, projects and opportunities (all with reasons), **recommendations change after "I've learned SQL"** (SQL disappears from the roadmap and readiness rises), the goal is persisted, Memory search explains matches and the verified filter works, juniors can't post, new entries are auto-tagged into the graph, no self-upvotes, only admins verify, and opportunity missing requirements and newly posted opportunities are scored immediately.

**Platform and admin tests** (`server/tests/platform.test.ts`): every admin endpoint (suspend/restore with immediate effect, admins protected, mentor and portfolio verification, reports resolved with content hidden or dismissed exactly once, category create/duplicate/toggle, audit log, monitor); notifications (single and read-all, unread count); rewards are senior-only and the leaderboard is computed; dashboards for all three roles; mentor directory filters, profile and openings; skill gap for known and unknown goals; profile, portfolio and slot management with validation; request clarify → edit → decline, redirect to another mentor, cancellation and outsider 403s; session reschedule → cancel → rebook; feedback replies by the reviewed mentor only; opportunity close/reopen, application tracking and withdrawal; anonymous follow-ups stay unnamed. **Security** checks: strict CSP without `unsafe-inline`, `frame-ancestors 'none'`, `no-store` on the API, Permissions-Policy, the **per-account login limiter (429 after 10 tries)** and identical errors for unknown emails.

**Service and hardening tests** (`server/tests/services.test.ts`): the read-model cache is reused until a write changes rows, then recomputed; Memory ranking (skill/title beat body hits, verified and helpful only break ties, capped bonus); graph edges are bidirectional with explanation paths; verified experience outranks bare claims; security headers (CSP, nosniff, no `x-powered-by`); httpOnly/SameSite cookie; malformed (400) and oversized (413) bodies; SQL metacharacters treated as data.

**Client helper tests** (`client/src/lib/format.test.ts`): dates always render in campus time (IST) whatever the viewer's timezone, date-only values never shift a day, relative times, and slug/year labels.

Latest local run: **71 passed, 0 failed**, with about **99% line coverage** (server and client helpers); typecheck, ESLint and Prettier are all clean. The deployed app was also checked end to end on 8 Dec 2026: health check, SPA routes, demo login, NL matching, and register → request → accept → book (status `scheduled`).

## 17. Assumptions and limitations

- Single campus, single time zone (IST). Slots are weekly recurring times in campus time.
- **Storage on Vercel is ephemeral**: serverless instances keep SQLite in `/tmp`, so records created on the live demo can reset to the seed data when Vercel starts a new instance, and two concurrent instances don't share writes. Demo accounts and seed data are identical on every instance. Session tokens bind user id _and_ email, so a token never maps to a different user. For a real campus rollout, swap `server/db.ts` for a hosted database (Turso/libSQL keeps the same SQL, or Postgres), or run the single-process server (`npm start`) with a persistent disk.
- Notifications are in-app only (no email or calendar integration). Session meeting links are arranged by participants.
- The NLP is rule-based with a curated vocabulary. Unknown terms are kept as custom skills but get no alias or cluster understanding.
- Skill-gap paths are a predefined, editable knowledge map, **not** derived from live industry data.
- Verification depends on an administrator reviewing evidence offline. College email ownership is not verified by OTP in this version.
- Credits, levels and certificates are platform recognition, not official college credit.
- The in-memory rate limiter assumes a single instance.

## 18. Project structure

```
server/
  index.ts            entry: open DB, seed, serve API + dist/
  app.ts              express app, security middleware, routes, error handler
  db.ts               schema + typed SQLite wrapper
  http.ts             auth/RBAC, validation, rate limiter, errors
  repo.ts             shared queries (candidates, stats, skills, notifications)
  seed.ts             demo data (clearly marked)
  routes/             one file per domain: auth, profile, mentors (+insights), requests, sessions (+feedback),
                      community (Q&A, reports), opportunities, admin, platform (meta, notifications, rewards, dashboards)
  services/           knowledge, parser, matching, insights, graph (knowledge graph), navigator (cross-engine goal engine), memory (Campus Memory search), rewards, time
  routes/intelligence.ts  thin HTTP layer: graph explorer, Goal Navigator, Opportunity Intelligence, Campus Memory, verification
  tests/              engines, services, api, platform and intelligence suites + shared HTTP harness
.github/workflows/ci.yml  audit + typecheck + lint + format + tests + build on every push
SECURITY.md           vulnerability reporting and threat/control table
client/
  src/lib/            API client (abortable, debounced), auth context, shared response types
  src/main.tsx        router and role guards
  src/components/     Layout, UI kit, SlotPicker
  src/pages/          19 pages (Landing, Auth, Dashboard, Navigator, KnowledgeGraph, Memory, Match, Mentor*, Requests, Sessions, Questions, Opportunities, Achievements, Notifications, Profile, Settings, Admin)
```
