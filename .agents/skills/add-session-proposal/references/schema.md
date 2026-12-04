# Session Proposal Schema & Catalog Reference

This reference documents the `SessionProposal` data model, track registry, validation invariants, and automated downstream pages for **Session Proposals & Topics** (`/sessions/`) on [devenes.github.io](https://devenes.github.io).

---

## 1. TypeScript Interface (`src/data/sessionCatalog.ts`)

```ts
export type SessionTrackId =
  | 'gke-platform'
  | 'ai-agents'
  | 'mlops-serving'
  | 'genai-serverless'
  | 'cloud-sre'
  | 'tech-careers';

export type SessionFormatKind = 'Talk' | 'Workshop' | 'Keynote';

export interface SessionProposal {
  id: string;
  title: string;
  trackId: SessionTrackId;
  trackLabel: string;
  formats: SessionFormatKind[];
  durationLabel: string;
  participation: 'In-person, Virtual' | 'In-person';
  audienceLevels: string;
  featuredOnKit?: boolean;
  abstract: string[];
  shortVersion?: string;
  keyTakeaways: string[];
  whoShouldAttend: string[];
  prerequisites?: string;
  topics: string[];
}
```

### Field Rules & Unit-Test Invariants (`tests/unit/sessions.test.ts`)

| Field | Required | Constraints | Notes |
| :--- | :--- | :--- | :--- |
| `id` | **Yes** | Unique, matches `/^[a-z0-9-]+$/` | Becomes `/sessions/<id>/` and `#<id>` redirect |
| `title` | **Yes** | Unique non-empty string | Used in `<h1>`/`<h2>`, `<title>`, and JSON-LD |
| `trackId` | **Yes** | Must exist in `SESSION_TRACKS` | Controls track filter chip `data-track` |
| `trackLabel` | **Yes** | Matches `SESSION_TRACKS` label | Displayed in card metadata and breadcrumb |
| `formats` | **Yes** | `>= 1` of `Talk`, `Workshop`, `Keynote` | `Workshop` renders as `"Hands-On Workshop"` badge |
| `durationLabel` | **Yes** | Human-readable slot length | e.g., `"35–45 min"`, `"90–120 min hands-on lab"` |
| `participation` | **Yes** | `'In-person, Virtual'` or `'In-person'` | `"Virtual"` enables the `Available Virtually` filter |
| `audienceLevels` | **Yes** | Comma-separated levels | e.g., `"All Levels"`, `"Intermediate"` |
| `featuredOnKit` | No | `boolean` | Optional metadata flag |
| `abstract` | **Yes** | `>= 2` paragraphs (`string[]`) | `abstract[0]` is used as `<meta name="description">` |
| `shortVersion` | No | Single blurb string | Shown in expandable card details & upfront on `/sessions/<id>/` |
| `keyTakeaways` | **Yes** | `>= 3` items (`string[]`) | Bulleted list inside card & detail page |
| `whoShouldAttend` | **Yes** | `>= 1` item (`string[]`) | Bulleted target audience list |
| `prerequisites` | No | Single string | Shown under `Who Should Attend` when defined |
| `topics` | **Yes** | `>= 5` tags (`string[]`) | Topic pills, search index, and JSON-LD keywords |

---

## 2. Active Tracks (`SESSION_TRACKS`)

| `id` | `label` |
| :--- | :--- |
| `gke-platform` | `Kubernetes & GKE` |
| `ai-agents` | `AI Agents, ADK & MCP` |
| `mlops-serving` | `MLOps & Model Serving` |
| `genai-serverless` | `GenAI & Serverless` |
| `cloud-sre` | `Cloud Architecture & SRE` |
| `tech-careers` | `Tech Careers & Community` |

---

## 3. Downstream Pages & Automated Wiring

| File | Behavior |
| :--- | :--- |
| `src/pages/sessions/index.astro` | Renders all `SESSION_PROPOSALS` cards, format/delivery/track filters, search blob (including `shortVersion`), and copy buttons (`Copy full proposal`, `Copy share link`, `Copy title`, `Copy abstract`, and `Copy short version` when present). Redirects legacy `/sessions/#<id>` URLs to `/sessions/<id>/`. |
| `src/pages/sessions/[id].astro` | Generates one static page per proposal via `getStaticPaths()`, with canonical URL, OpenGraph tags, `CreativeWork` JSON-LD, upfront takeaways/audience, optional `shortVersion` card, and speaker snapshot. |
| `src/pages/sitemap.xml.ts` | Emits `/sessions/` and every `/sessions/<id>/` route automatically. |
| `src/pages/index.astro` | Displays dynamic `{SESSION_PROPOSALS.length}` count in Resources card and footer. |
| `src/pages/speaker.astro` | Displays dynamic `{SESSION_PROPOSALS.length}` count in header/footer links (note: `additionalHighlights` picks 3 cards by explicit `id`). |

---

## 4. Starter Template

```ts
  {
    id: 'your-session-slug',
    title: 'Your Session Title',
    trackId: 'ai-agents',
    trackLabel: 'AI Agents, ADK & MCP',
    formats: ['Talk'],
    durationLabel: '35–45 min',
    participation: 'In-person, Virtual',
    audienceLevels: 'Intermediate',
    abstract: [
      'First paragraph opening hook (also serves as SEO meta description on /sessions/<id>/).',
      'Second paragraph explaining the architecture, topics covered, and practical outcomes.',
    ],
    // Optional: poster / Telegram / social announcement blurb
    shortVersion:
      'Optional concise promo blurb for event posters, Telegram, or quick announcements.',
    keyTakeaways: [
      'First concrete takeaway for attendees.',
      'Second concrete takeaway for attendees.',
      'Third concrete takeaway for attendees.',
    ],
    whoShouldAttend: [
      'Primary target audience role or experience profile.',
      'Secondary target audience role.',
    ],
    prerequisites: 'Optional laptop, cloud, or prior-knowledge requirements.',
    topics: [
      'Topic Tag 1',
      'Topic Tag 2',
      'Topic Tag 3',
      'Topic Tag 4',
      'Topic Tag 5',
    ],
  },
```
