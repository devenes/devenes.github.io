---
name: add-session-proposal
description: >-
  Add, update, or organize talk, keynote, and workshop proposals in the "Session Proposals & Topics"
  catalog (/sessions/ and /sessions/<id>/) in the devenes.github.io repository. Use when the user asks
  to add a new CFP proposal, session template, workshop draft, or talk abstract to /sessions/, update
  existing session catalog entries or tracks, or add short promotional blurbs. Handles TypeScript catalog
  editing in src/data/sessionCatalog.ts, track assignment, optional shortVersion blurbs, unit and E2E test
  count updates, and Astro build verification.
---

# Add Session Proposal Skill

Use this runbook to add or update ready-to-schedule talk, keynote, and workshop templates on the **Session Proposals & Topics** (`/sessions/`) catalog and standalone organizer brief pages (`/sessions/<id>/`) in [devenes.github.io](https://devenes.github.io).

All session proposals live in [`src/data/sessionCatalog.ts`](../../../src/data/sessionCatalog.ts) (`SESSION_PROPOSALS` and `SESSION_TRACKS`). Astro dynamically generates `/sessions/`, every standalone `/sessions/<id>/` page, `/sitemap.xml`, legacy `/sessions/#<id>` hash redirects, and proposal counters on `/` and `/speaker/` from this single source of truth.

> **Note:** To add a past or scheduled speaking appearance to the Global Speaking Atlas (`/` and `/map/`), use the sibling [`add-speaking-event`](../add-speaking-event/SKILL.md) skill instead.

---

## Workflow Steps

### Step 1: Parse & Normalize Proposal Fields

Extract or clarify the following fields (check [`references/schema.md`](./references/schema.md) for the exact TypeScript interface and track IDs):

- **ID Slug (`id`):** Unique lowercase kebab-case slug matching `/^[a-z0-9-]+$/` (e.g., `"global-tech-careers-beyond-the-hoodie"`). Determines the canonical route `/sessions/<id>/` and legacy `/sessions/#<id>` redirect.
- **Title (`title`):** Concise, unique English session title.
- **Track (`trackId` & `trackLabel`):** Pick a matching entry from `SESSION_TRACKS` in [`src/data/sessionCatalog.ts`](../../../src/data/sessionCatalog.ts):
  - `'gke-platform'` → `'Kubernetes & GKE'`
  - `'ai-agents'` → `'AI Agents, ADK & MCP'`
  - `'mlops-serving'` → `'MLOps & Model Serving'`
  - `'genai-serverless'` → `'GenAI & Serverless'`
  - `'cloud-sre'` → `'Cloud Architecture & SRE'`
  - `'tech-careers'` → `'Tech Careers & Community'`
  - If the topic does not fit any existing track, add a new ID to `SessionTrackId` and entry to `SESSION_TRACKS` (rendered as a filter chip in `/sessions/`).
- **Formats (`formats`):** Non-empty array of `'Talk' | 'Workshop' | 'Keynote'`.
- **Duration (`durationLabel`):** Standard conference/lab timing (e.g., `'30–40 min'`, `'35–45 min'`, `'40–50 min'`, `'90–120 min hands-on lab'`).
- **Participation (`participation`):** `'In-person, Virtual'` or `'In-person'`.
- **Audience Level (`audienceLevels`):** e.g., `'All Levels'`, `'Beginner, Intermediate'`, `'Intermediate'`, or `'Intermediate, Advanced'`.
- **Abstract (`abstract`):** Array of **at least 2** narrative English paragraphs. Avoid promising unverified live stage demos unless explicitly requested. Note that `abstract[0]` also populates `<meta name="description">` on `/sessions/<id>/`.
- **Short Version (`shortVersion`, optional):** Short announcement blurb for posters, Telegram, or social promos. Automatically rendered with a **Copy short version** button inside the disclosure on `/sessions/`, upfront on `/sessions/<id>/`, and appended to `formatProposalCopyPayload()`.
- **Key Takeaways (`keyTakeaways`):** **At least 3** actionable bullets.
- **Who Should Attend (`whoShouldAttend`):** **At least 1** audience bullet (typically 2–3).
- **Prerequisites (`prerequisites`, optional):** Laptop, lab, or prior-knowledge requirements (or `"No laptop or coding setup required..."`).
- **Topics (`topics`):** **At least 5** searchable topic tags (used in topic pills, search indexing, and JSON-LD `keywords`).

### Step 2: Choose Placement & Edit `src/data/sessionCatalog.ts`

`SESSION_PROPOSALS` array order controls card order on `/sessions/` and listing order in `/sitemap.xml`:
- **Top:** Flagship or priority CFP proposals.
- **Middle:** Insert around `Math.floor(SESSION_PROPOSALS.length / 2)` when requested (`"into middle"`).
- **End:** Append after the last existing proposal.

Verify `trackLabel` matches the selected entry in `SESSION_TRACKS`.

### Step 3: Check Optional Cross-Page Copy

Most cross-links update automatically via `SESSION_PROPOSALS.length`. Check these only if adding a brand-new track or changing highlighted talks:
- [`src/pages/sessions/index.astro`](../../../src/pages/sessions/index.astro): Intro paragraph, search `placeholder`, and track filter group `aria-label` if a new track changes catalog scope.
- [`src/pages/speaker.astro`](../../../src/pages/speaker.astro): `additionalHighlights` filters by explicit IDs (`gke-ai-infrastructure-next-gen`, `adk-agents-skills-tools`, `from-cloud-to-code-2026`); update only if swapping highlighted cards on `/speaker/`.

### Step 4: Update Unit & E2E Tests

Update hardcoded catalog expectations in both test suites:
1. **[`tests/unit/sessions.test.ts`](../../../tests/unit/sessions.test.ts)**:
   - Update `expect(SESSION_PROPOSALS).toHaveLength(<N>)`.
   - If adding or removing a `'Workshop'`, update `expect(workshops).toHaveLength(<W>)`.
   - Optionally assert placement or `formatProposalCopyPayload()` output for new optional fields.
2. **[`tests/e2e/orbit.spec.ts`](../../../tests/e2e/orbit.spec.ts)** (Test 8 & Test 10):
   - Update `visibleCards`, `openDetails`, and `Showing X of <N>` count assertions.
   - Update `track-chip-ai-agents` or `Workshop` counts if changed, and consider adding an assertion for a new track filter chip or `/sessions/<new-id>/` standalone route.

### Step 5: Validate, Build & Verify

Run the full typecheck, unit tests, static Astro build, and Playwright E2E suite:

```bash
npm run check
npm test
```

Confirm:
- `astro check && tsc --noEmit` exits with 0 errors.
- `vitest run` passes all unit tests.
- `astro build` emits `dist/sessions/<id>/index.html` and includes `/sessions/<id>/` in `dist/sitemap.xml`.
- `playwright test` passes all E2E tests (including 320px/390px mobile overflow checks and clipboard copy tests).

---

## Detailed Reference
- Schema fields, existing tracks, validation invariants, and copy-paste template: [`references/schema.md`](./references/schema.md)
