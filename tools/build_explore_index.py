#!/usr/bin/env python3
"""Build the OpenShelf explore index (explore-index.json).

Why this exists
---------------
Explore/search used to call the GitHub Search API from every user's device.
Unauthenticated search is limited per IP (10 requests/minute), so a category
page could come back empty with a 403 "API limit" error.

Instead, this script runs server-side in GitHub Actions on the OpenShelf
repository itself, using the workflow's automatic GITHUB_TOKEN (no user
account, no password, no personal token anywhere).  It queries the Search
API once per store category, trims the results to public descriptive
metadata only (name, description, stars, licence, language, topics,
publisher avatar, dates, inferred platforms), and publishes one static
JSON file in the repository.  The apps download that file and do all
searching/filtering/sorting locally, so exploring never touches the
Search API and cannot hit its per-IP limit.

Safety properties
-----------------
* The index is data only.  Nothing in it is executed; the apps escape every
  field before rendering, and installing still goes through the existing
  per-project release checks and user confirmation.
* Being listed in the index does NOT mean a project is safe.  It is a
  popularity-sorted snapshot of public GitHub metadata, nothing more.
* A failed or suspiciously small generation never replaces the last good
  index: the new file is written to a temporary file, validated, and only
  then atomically moved over the old one.  Any error exits non-zero and
  leaves the previous index untouched, so the workflow commits nothing.
* If the regenerated content is identical to the existing index, the file
  is left as-is (no daily no-op commits).

Usage:
    python3 tools/build_explore_index.py [--output explore-index.json]
    python3 tools/build_explore_index.py --check explore-index.json

The token is read from GITHUB_TOKEN (or GH_TOKEN) in the environment and is
never printed or written anywhere.  Without a token it still works, it just
waits out the smaller unauthenticated search quota between queries.
"""
import argparse
import datetime
import json
import os
import re
import sys
import time
import urllib.error as urlerror
import urllib.parse as urlparse
import urllib.request as urlrequest
from pathlib import Path

INDEX_VERSION = 1
API = "https://api.github.com/search/repositories"

# Every category shown in either app.  `topic` is the GitHub topic the apps
# already used for that category; `platforms` says which app shows it.
# Shared categories are queried twice (once plain, once with the `android`
# keyword the Android app always appended) so Android results stay
# Android-related while Ubuntu keeps the wider set.
CATEGORIES = [
    # Ubuntu categories (Ubuntu/ui.js `cats`)
    dict(id="productivity", label="إنتاجية", topic="productivity", platforms=["ubuntu", "android"]),
    dict(id="graphics", label="تصميم", topic="graphics", platforms=["ubuntu"]),
    dict(id="developer-tools", label="تطوير", topic="developer-tools", platforms=["ubuntu"]),
    dict(id="music", label="صوتيات", topic="music", platforms=["ubuntu"]),
    dict(id="video-editor", label="مونتاج", topic="video-editor", platforms=["ubuntu"]),
    dict(id="gaming", label="ألعاب", topic="gaming", platforms=["ubuntu"]),
    dict(id="system-monitor", label="أدوات النظام", topic="system-monitor", platforms=["ubuntu"]),
    dict(id="artificial-intelligence", label="ذكاء اصطناعي", topic="artificial-intelligence", platforms=["ubuntu"]),
    dict(id="browser", label="متصفحات", topic="browser", platforms=["ubuntu", "android"]),
    dict(id="education", label="تعليم", topic="education", platforms=["ubuntu", "android"]),
    dict(id="file-manager", label="ملفات", topic="file-manager", platforms=["ubuntu", "android"]),
    dict(id="database", label="قواعد البيانات", topic="database", platforms=["ubuntu"]),
    dict(id="android-tools", label="موبايل", topic="android-tools", platforms=["ubuntu"]),
    # Android-only categories (Android/assets/store.js `topics`)
    dict(id="gallery", label="صور", topic="gallery", platforms=["android"]),
    dict(id="music-player", label="موسيقى", topic="music-player", platforms=["android"]),
    dict(id="video-player", label="فيديو", topic="video-player", platforms=["android"]),
    dict(id="game", label="ألعاب", topic="game", platforms=["android"]),
    dict(id="notes", label="ملاحظات", topic="notes", platforms=["android"]),
    dict(id="maps", label="خرائط", topic="maps", platforms=["android"]),
    dict(id="privacy", label="خصوصية", topic="privacy", platforms=["android"]),
]

# Topic -> platform hints.  Inference only: it drives the "likely Ubuntu"
# filter and the Android subset, never an install decision.
PLATFORM_TOPICS = {
    "android": "android", "android-app": "android",
    "linux": "ubuntu", "ubuntu": "ubuntu", "debian": "ubuntu",
    "linux-desktop": "ubuntu", "desktop-app": "ubuntu",
    "windows": "windows", "macos": "macos", "osx": "macos",
}

REPO_RE = re.compile(r"[A-Za-z0-9_-][\w.-]*/[A-Za-z0-9_-][\w.-]*\Z", re.ASCII)


class IndexError_(RuntimeError):
    pass


def queries(per_category, today=None):
    """Yield (query_string, category_id_or_None, platform_tag_or_None)."""
    today = today or datetime.date.today()
    for cat in CATEGORIES:
        base = f"topic:{cat['topic']} archived:false fork:false"
        if "ubuntu" in cat["platforms"]:
            yield base, cat["id"], None
        if "android" in cat["platforms"]:
            # The Android app always appended the `android` keyword.
            yield base + " android", cat["id"], "android"
    # Home-page "discover more" strip on Ubuntu.
    yield "topic:linux topic:desktop-app archived:false fork:false", None, "ubuntu"
    # Recent projects so the "new"/"rising this month" sorts have content;
    # they join categories through their topics when merged.
    since = (today - datetime.timedelta(days=30)).isoformat()
    yield f"created:>{since} stars:>50 archived:false fork:false", None, None


def _wait_seconds(headers, now):
    retry = headers.get("Retry-After") if headers else None
    if retry and str(retry).isdigit():
        return min(int(retry) + 1, 300)
    reset = headers.get("X-RateLimit-Reset") if headers else None
    if reset and str(reset).isdigit():
        return max(1, min(int(reset) - int(now) + 1, 300))
    return 60


def fetch_search(query, per_page, token="", opener=None, sleep=time.sleep, now=time.time):
    """One Search API call, waiting out the quota instead of failing on it.

    Returns (items, headers).  Raises IndexError_ on any other failure so the
    caller aborts and the previous index survives.
    """
    opener = opener or urlrequest.urlopen
    params = urlparse.urlencode(
        dict(q=query, sort="stars", order="desc", per_page=per_page, page=1))
    url = API + "?" + params
    for attempt in range(4):
        headers = {"Accept": "application/vnd.github+json",
                   "User-Agent": "OpenShelf-explore-index",
                   "X-GitHub-Api-Version": "2022-11-28"}
        if token:
            headers["Authorization"] = "Bearer " + token
        req = urlrequest.Request(url, headers=headers)
        try:
            with opener(req, timeout=30) as res:
                data = json.loads(res.read(16_000_000))
                res_headers = res.headers
        except urlerror.HTTPError as e:
            limited = e.code in (403, 429) and (
                (e.headers and e.headers.get("X-RateLimit-Remaining") == "0")
                or (e.headers and e.headers.get("Retry-After")))
            if limited and attempt < 3:
                wait = _wait_seconds(e.headers, now())
                print(f"search quota reached; waiting {wait}s", file=sys.stderr)
                sleep(wait)
                continue
            raise IndexError_(f"GitHub search failed with HTTP {e.code} for {query!r}") from e
        except (OSError, ValueError) as e:
            raise IndexError_(f"GitHub search failed for {query!r}: {e}") from e
        if data.get("incomplete_results"):
            if attempt < 1:
                sleep(5)
                continue
            raise IndexError_(f"GitHub returned incomplete results for {query!r}")
        items = data.get("items")
        if not isinstance(items, list):
            raise IndexError_(f"unexpected GitHub response for {query!r}")
        return items, res_headers
    raise IndexError_(f"GitHub search quota did not recover for {query!r}")


def trim(raw, category_id, platform_tag):
    """Reduce one search result to the public metadata the cards need."""
    full = raw.get("full_name") or ""
    if not REPO_RE.fullmatch(full) or raw.get("archived") or raw.get("fork"):
        return None
    topics = [t for t in (raw.get("topics") or []) if isinstance(t, str)][:14]
    platforms = {PLATFORM_TOPICS[t] for t in topics if t in PLATFORM_TOPICS}
    if platform_tag:
        platforms.add(platform_tag)
    owner = raw.get("owner") or {}
    return dict(
        id=full,
        desc=(raw.get("description") or "")[:300] or None,
        stars=int(raw.get("stargazers_count") or 0),
        forks=int(raw.get("forks_count") or 0),
        license=(raw.get("license") or {}).get("spdx_id"),
        language=raw.get("language"),
        topics=topics,
        categories=[category_id] if category_id else [],
        platforms=sorted(platforms),
        avatar=owner.get("avatar_url"),
        branch=raw.get("default_branch"),
        created=raw.get("created_at"),
        updated=raw.get("pushed_at"),
    )


def build(per_category=60, token="", opener=None, sleep=time.sleep, now=time.time,
          today=None):
    merged = {}
    plan = list(queries(per_category, today=today))
    topic_to_category = {c["topic"]: c["id"] for c in CATEGORIES}
    for i, (query, category_id, platform_tag) in enumerate(plan):
        items, headers = fetch_search(query, per_category, token, opener, sleep, now)
        print(f"[{i + 1}/{len(plan)}] {query} -> {len(items)}", file=sys.stderr)
        for raw in items:
            item = trim(raw, category_id, platform_tag)
            if not item:
                continue
            # Recent/featured finds join every category their topics name.
            for topic in item["topics"]:
                cid = topic_to_category.get(topic)
                if cid and cid not in item["categories"]:
                    item["categories"].append(cid)
            old = merged.get(item["id"])
            if old is None:
                merged[item["id"]] = item
            else:
                for key in ("categories", "platforms", "topics"):
                    old[key] = sorted(set(old[key]) | set(item[key]))
                if item["stars"] > old["stars"]:
                    keep = {k: old[k] for k in ("categories", "platforms", "topics")}
                    old.update(item)
                    old.update(keep)
        # Stay inside the search quota instead of discovering it via 403.
        remaining = headers.get("X-RateLimit-Remaining") if headers else None
        if remaining is not None and str(remaining).isdigit() \
                and int(remaining) <= 1 and i + 1 < len(plan):
            wait = _wait_seconds(headers, now())
            print(f"search quota nearly used; waiting {wait}s", file=sys.stderr)
            sleep(wait)
    items = sorted(merged.values(), key=lambda x: (-x["stars"], x["id"].lower()))
    for item in items:
        item["categories"] = sorted(item["categories"])
    return dict(
        version=INDEX_VERSION,
        generated_at=datetime.datetime.now(datetime.timezone.utc)
            .replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        source="GitHub Search API snapshot built by the OpenShelf repository workflow",
        note=("Public descriptive metadata only. Listing here is not a safety "
              "guarantee; review each project and its releases before installing."),
        categories=[dict(id=c["id"], label=c["label"], topic=c["topic"],
                         platforms=c["platforms"]) for c in CATEGORIES],
        items=items,
    )


def validate(index, min_items=400, min_per_category=10):
    """Raise IndexError_ unless `index` is complete enough to publish."""
    if not isinstance(index, dict) or index.get("version") != INDEX_VERSION:
        raise IndexError_("index version missing or unsupported")
    cats = index.get("categories")
    items = index.get("items")
    if not isinstance(cats, list) or not isinstance(items, list):
        raise IndexError_("index categories/items missing")
    known = {c["id"] for c in CATEGORIES}
    present = {c.get("id") for c in cats if isinstance(c, dict)}
    if present != known:
        raise IndexError_(f"index categories incomplete: missing {sorted(known - present)}")
    if len(items) < min_items:
        raise IndexError_(f"index has only {len(items)} items (< {min_items})")
    counts = {cid: 0 for cid in known}
    seen = set()
    for item in items:
        if not isinstance(item, dict) or not REPO_RE.fullmatch(item.get("id") or ""):
            raise IndexError_(f"bad item id: {item!r:.120}")
        if item["id"] in seen:
            raise IndexError_(f"duplicate item {item['id']}")
        seen.add(item["id"])
        if not isinstance(item.get("stars"), int):
            raise IndexError_(f"bad stars for {item['id']}")
        for cid in item.get("categories") or []:
            if cid not in known:
                raise IndexError_(f"unknown category {cid} on {item['id']}")
            counts[cid] += 1
    thin = {cid: n for cid, n in counts.items() if n < min_per_category}
    if thin:
        raise IndexError_(f"categories too thin to publish: {thin}")
    return counts


def publish(index, output, min_items=400, min_per_category=10):
    """Validate then atomically replace `output`; keep the old file on error.

    Returns True if the file changed.  Identical content (ignoring the
    timestamp) leaves the existing file untouched.
    """
    validate(index, min_items, min_per_category)
    output = Path(output)
    if output.exists():
        try:
            old = json.loads(output.read_text(encoding="utf-8"))
            validate(old, min_items=1, min_per_category=0)
        except (OSError, ValueError, IndexError_):
            old = None
        if old is not None:
            if len(index["items"]) < len(old["items"]) // 2:
                raise IndexError_(
                    f"new index has {len(index['items'])} items vs "
                    f"{len(old['items'])} before; refusing to shrink it")
            same = (old.get("items") == index["items"]
                    and old.get("categories") == index["categories"])
            if same:
                print("index unchanged; keeping existing file", file=sys.stderr)
                return False
    text = json.dumps(index, ensure_ascii=False, separators=(",", ":")) + "\n"
    tmp = output.with_name(output.name + ".tmp")
    try:
        with tmp.open("w", encoding="utf-8") as f:
            f.write(text)
            f.flush()
            os.fsync(f.fileno())
        # Re-read what would be published and validate that exact content.
        validate(json.loads(tmp.read_text(encoding="utf-8")),
                 min_items, min_per_category)
        os.replace(tmp, output)
    finally:
        tmp.unlink(missing_ok=True)
    return True


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--output", default="explore-index.json")
    ap.add_argument("--per-category", type=int, default=60)
    ap.add_argument("--min-items", type=int, default=400)
    ap.add_argument("--min-per-category", type=int, default=10)
    ap.add_argument("--check", metavar="FILE",
                    help="only validate an existing index file")
    args = ap.parse_args(argv)
    try:
        if args.check:
            index = json.loads(Path(args.check).read_text(encoding="utf-8"))
            counts = validate(index, args.min_items, args.min_per_category)
            print(f"{args.check}: {len(index['items'])} items, "
                  f"generated {index.get('generated_at')}")
            for cid in sorted(counts):
                print(f"  {cid}: {counts[cid]}")
            return 0
        token = os.environ.get("GITHUB_TOKEN") or os.environ.get("GH_TOKEN") or ""
        index = build(per_category=args.per_category, token=token)
        changed = publish(index, args.output, args.min_items, args.min_per_category)
        counts = validate(index, args.min_items, args.min_per_category)
        print(f"{args.output}: {len(index['items'])} items "
              f"({'updated' if changed else 'unchanged'}), "
              f"generated {index['generated_at']}")
        for cid in sorted(counts):
            print(f"  {cid}: {counts[cid]}")
        return 0
    except IndexError_ as e:
        print(f"explore index NOT updated: {e}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
