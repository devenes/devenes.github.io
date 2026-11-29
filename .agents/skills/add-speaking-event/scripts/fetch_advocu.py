#!/usr/bin/env python3
"""
Fetch GDE speaking and workshop activities from the Advocu Personal API
and compare them against data/events.json.

Reads ADVOCU_API_TOKEN from the process environment or a local .env file
(which must stay gitignored). Never hardcodes or prints the token.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from pathlib import Path

BASE_URL = "https://api.advocu.com/personal-api/v1/gde/activities"
REPO_ROOT = Path(__file__).resolve().parents[4]
EVENTS_JSON_PATH = REPO_ROOT / "data" / "events.json"
DEFAULT_OUT_PATH = Path("/tmp/advocu_activities.json")
EVENT_TYPES = ("public-speaking", "workshop", "mentoring")


def load_token(repo_root: Path) -> str:
    """Resolve ADVOCU_API_TOKEN from environment or gitignored .env."""
    env_token = os.environ.get("ADVOCU_API_TOKEN", "").strip()
    if env_token:
        return env_token

    dotenv_path = repo_root / ".env"
    if dotenv_path.exists():
        for raw_line in dotenv_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, val = line.split("=", 1)
            if key.strip() == "ADVOCU_API_TOKEN":
                cleaned = val.strip().strip('"').strip("'")
                if cleaned and cleaned != "your_advocu_personal_api_token":
                    return cleaned

    raise RuntimeError(
        "ADVOCU_API_TOKEN is not set. Add it to your gitignored .env file "
        "(see .env.example) or export ADVOCU_API_TOKEN in your shell."
    )


def fetch_activities(
    token: str,
    from_date: str | None = None,
    to_date: str | None = None,
    updated_after: str | None = None,
    page_size: int = 100,
) -> list[dict]:
    """Paginate through GET /activities respecting Advocu rate limits."""
    all_items: list[dict] = []
    page = 0

    while True:
        params: dict[str, str | int] = {"page": page, "size": page_size}
        if from_date:
            params["from"] = from_date
        if to_date:
            params["to"] = to_date
        if updated_after:
            params["updatedAfter"] = updated_after

        url = f"{BASE_URL}?{urllib.parse.urlencode(params)}"
        req = urllib.request.Request(
            url,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {token}",
                "User-Agent": "devenes-speaking-atlas-sync/1.0",
            },
            method="GET",
        )

        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                payload = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", errors="replace")
            if exc.code == 429:
                raise RuntimeError(
                    "Advocu API rate limit exceeded (HTTP 429, max 30 req/min). Wait and retry."
                ) from exc
            raise RuntimeError(f"Advocu API HTTP {exc.code} on page {page}: {body}") from exc

        content = payload.get("content", [])
        if not content:
            break

        all_items.extend(content)
        if len(content) < page_size:
            break

        page += 1
        time.sleep(0.5)

    return all_items


def find_unmatched_events(activities: list[dict], local_events: list[dict]) -> list[dict]:
    """Return Advocu speaking/workshop events not yet matched in data/events.json."""
    local_pairs = {
        (ev.get("date"), ev.get("eventUrl") or ev.get("recordingUrl") or ev.get("linkedinUrl"))
        for ev in local_events
    }
    unmatched = []
    for act in activities:
        if act.get("type") not in EVENT_TYPES:
            continue
        data = act.get("data", {})
        key = (data.get("activityDate"), data.get("activityUrl"))
        if key not in local_pairs:
            unmatched.append(act)
    unmatched.sort(key=lambda a: a.get("data", {}).get("activityDate", ""), reverse=True)
    return unmatched


def main() -> int:
    parser = argparse.ArgumentParser(description="Fetch Advocu GDE activities and diff with data/events.json.")
    parser.add_argument("--from", dest="from_date", help="Submission date from (ISO-8601 UTC)")
    parser.add_argument("--to", dest="to_date", help="Submission date to (ISO-8601 UTC)")
    parser.add_argument("--updated-after", dest="updated_after", help="Updated after timestamp (ISO-8601 UTC)")
    parser.add_argument("--size", type=int, default=100, help="Page size 1-100 (default: 100)")
    parser.add_argument(
        "--out",
        type=Path,
        default=DEFAULT_OUT_PATH,
        help=f"Path to write raw Advocu JSON (default: {DEFAULT_OUT_PATH})",
    )
    args = parser.parse_args()

    try:
        token = load_token(REPO_ROOT)
        activities = fetch_activities(
            token=token,
            from_date=args.from_date,
            to_date=args.to_date,
            updated_after=args.updated_after,
            page_size=max(1, min(100, args.size)),
        )
    except Exception as exc:
        print(f"[ERROR] {exc}", file=sys.stderr)
        return 1

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(activities, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    counts = Counter(a.get("type") for a in activities)
    print(f"Fetched {len(activities)} total activities -> {args.out}")
    print(f"Breakdown by type: {dict(counts)}")

    if EVENTS_JSON_PATH.exists():
        local_events = json.loads(EVENTS_JSON_PATH.read_text(encoding="utf-8"))
        unmatched = find_unmatched_events(activities, local_events)
        print(f"Local events.json entries: {len(local_events)}")
        print(f"Unmatched Advocu speaking/workshop events: {len(unmatched)}")
        for act in unmatched:
            d = act.get("data", {})
            loc = "Online" if d.get("eventFormat") == "Virtual" or not d.get("city") else f"{d.get('city')}, {d.get('country')}"
            print(f"  - [{d.get('activityDate')}] ({act.get('type')}) {d.get('title')} | {loc} | {d.get('activityUrl')}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
