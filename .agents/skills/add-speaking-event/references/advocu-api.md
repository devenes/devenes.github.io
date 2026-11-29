# Advocu Personal API Reference & Sync Guide

This document describes how to fetch GDE speaking and workshop activities from the Advocu Personal API and map them into [`data/events.json`](../../../data/events.json) and [`data/locations.json`](../../../data/locations.json).

---

## 1. Authentication & Secret Handling

> [!CAUTION]
> `devenes.github.io` is a **public** GitHub Pages repository. **Never** commit real API tokens to any tracked file, script, skill, or Astro source file, and never expose them in client-side bundles.

- **Environment variable:** `ADVOCU_API_TOKEN`
- **Local storage:** Store the token in `.env` at the repository root (already ignored by `.gitignore` via `.env` and `.env.*`, with `!.env.example` tracked as a template).
- **Optional macOS Keychain storage:**
  ```bash
  # Save once
  security add-generic-password -a "$USER" -s "advocu-gde-api" -w "<YOUR_TOKEN>"

  # Run sync without storing plaintext on disk
  ADVOCU_API_TOKEN="$(security find-generic-password -a "$USER" -s "advocu-gde-api" -w)" \
    python3 .agents/skills/add-speaking-event/scripts/fetch_advocu.py
  ```

---

## 2. API Endpoint & Rate Limits

- **Base URL:** `https://api.advocu.com/personal-api/v1/gde`
- **Endpoint:** `GET /activities`
- **Required Headers:**
  - `Content-Type: application/json`
  - `Authorization: Bearer <ADVOCU_API_TOKEN>`
- **Rate Limit:** `30` requests per minute per IP address (`HTTP 429` returned if exceeded).

### Query Parameters

| Parameter | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `from` | `string` | — | Filter by `submissionDate` from (inclusive), e.g. `2026-01-01T00:00:00Z` |
| `to` | `string` | — | Filter by `submissionDate` to (exclusive), e.g. `2026-01-01T00:00:00Z` |
| `updatedAfter` | `string` | — | Filter activities updated after timestamp, e.g. `2026-01-01T00:00:00Z` |
| `page` | `integer` | `0` | Zero-based page index |
| `size` | `integer` | `10` | Page size (`1`–`100`) |

### Response Shape

```json
{
  "content": [
    {
      "type": "public-speaking",
      "activityId": "...",
      "submissionDate": "2026-11-28T22:09:10.756Z",
      "updatedDate": "2026-11-28T22:09:47.780Z",
      "archiveDate": null,
      "data": {
        "title": "DevFest Skopje 2026 - ...",
        "description": "<p>...</p>",
        "description_plain_text": "...",
        "tags": ["AI", "Cloud - GKE"],
        "activityDate": "2026-11-28",
        "activityUrl": "https://gdg.community.dev/...",
        "eventFormat": "In-Person",
        "country": "North Macedonia",
        "countryIso": "MK",
        "city": "Skopje",
        "metrics": { "attendees": 200 },
        "private": false
      }
    }
  ]
}
```

---

## 3. Mapping Rules (`Advocu` → `data/events.json`)

1. **Activity Types:**
   - **Include:** `public-speaking`, `workshop`, and `mentoring` (set `"format": "mentor-judge"` for mentoring/hackathon jury activities).
   - **Exclude:** `content-creation` (articles/blogs) and `youtube-video` (standalone recordings).
2. **Excluded Fields:**
   - Do **not** store `metrics.attendees` or `eventFormat` as fields in `data/events.json`.
   - Use `eventFormat === "Virtual"` (or missing `city`/`country`) solely to set `"city": "Online"`.
3. **City & Coordinates:**
   - Format physical locations as `"<City>, <Country>"` matching `cityKey` in `data/locations.json` (e.g. `"Pristina, Kosovo"`, `"Istanbul, Türkiye"`).
   - If a new physical city appears, add its verified coordinates, `countryCode`, `flag`, and `regionId` (`turkiye`, `central-asia`, `mena`, `balkans-caucasus`) to `data/locations.json`.
4. **URL Mapping (`activityUrl`):**
   - `youtube.com` / `youtu.be` → `recordingUrl`
   - `linkedin.com` → `linkedinUrl`
   - All other event/community pages → `eventUrl`
5. **Title, Description & Ordering:**
   - Separate the conference name (`event`) from the session title (`talk`).
   - Do not copy generic Advocu event blurbs verbatim; write crisp, technically specific English descriptions (translating non-English text and matching the functional/architectural style in `src/data/sessionCatalog.ts`).
   - Keep `data/events.json` sorted in reverse chronological order (newest `date` first).

---

## 4. Running the Fetcher

```bash
# Reads ADVOCU_API_TOKEN from environment or .env
python3 .agents/skills/add-speaking-event/scripts/fetch_advocu.py

# Optional filters and custom JSON output path
python3 .agents/skills/add-speaking-event/scripts/fetch_advocu.py \
  --updated-after 2026-11-01T00:00:00Z \
  --out /tmp/advocu_activities.json
```
