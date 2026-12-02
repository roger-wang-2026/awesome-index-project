"""Refresh independent discovery snapshots, retaining the last good copy."""

import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from html import unescape
from pathlib import Path
from urllib.request import Request, urlopen

DATA_DIR = Path(__file__).resolve().parents[1] / "data"
HN = "https://hacker-news.firebaseio.com/v0"


def fetch(url):
    request = Request(url, headers={"User-Agent": "awesome-index-site"})
    with urlopen(request, timeout=15) as response:
        return response.read().decode("utf-8")


def plain(html):
    return " ".join(unescape(re.sub(r"<[^>]*>", "", html)).split())


def trending(period):
    html = fetch(f"https://github.com/trending?since={period}")
    rows = []
    for article in re.findall(r'<article\b[^>]*\bBox-row\b[^>]*>(.*?)</article>', html, re.S):
        name = re.search(r'<h2\b[^>]*>\s*<a\b[^>]*href="/([\w.-]+/[\w.-]+)"', article)
        stars = re.search(r'([\d,]+)\s+stars?\s+(?:today|this week)', article)
        description = re.search(r'<p\b[^>]*>(.*?)</p>', article, re.S)
        if name and stars:
            rows.append({
                "name": name[1], "url": f"https://github.com/{name[1]}",
                "desc": plain(description[1]) if description else "",
                "metric": f"+{stars[1]} ★",
            })
    return rows


def stories(feed):
    ids = json.loads(fetch(f"{HN}/{feed}.json"))[:40]
    with ThreadPoolExecutor(max_workers=8) as pool:
        items = list(pool.map(lambda item: json.loads(fetch(f"{HN}/item/{item}.json")), ids))
    rows = []
    for item in items:
        if not item or not item.get("title") or item.get("dead") or item.get("deleted"):
            continue
        discussion = f"https://news.ycombinator.com/item?id={item['id']}"
        rows.append({
            "name": unescape(item["title"]), "url": item.get("url") or discussion,
            "discussion": discussion, "comments": item.get("descendants", 0),
            "desc": item.get("by", ""), "metric": f"{item.get('score', 0)} 分",
        })
    return rows[:30]


def models():
    url = "https://huggingface.co/api/models?sort=trendingScore&direction=-1&limit=30"
    return [{
        "name": item["id"], "url": f"https://huggingface.co/{item['id']}",
        "desc": item.get("pipeline_tag") or "", "metric": f"{item.get('likes', 0):,} 赞",
    } for item in json.loads(fetch(url))]


def main():
    loaders = {
        "daily": lambda: trending("daily"),
        "weekly": lambda: trending("weekly"),
        "hn": lambda: stories("topstories"),
        "show": lambda: stories("showstories"),
        "models": models,
    }
    failed = False
    with ThreadPoolExecutor(max_workers=len(loaders)) as pool:
        for name, future in [(name, pool.submit(load)) for name, load in loaders.items()]:
            try:
                items = future.result()
                if not items:
                    raise ValueError("empty upstream list")
                snapshot = {"generated_at": datetime.now(timezone.utc).isoformat(), "items": items}
                (DATA_DIR / f"board-{name}.json").write_text(
                    json.dumps(snapshot, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
                )
                print(f"{name}: {len(items)} entries")
            except Exception as error:
                failed = True
                print(f"{name}: {error}", file=sys.stderr)
    return int(failed)


if __name__ == "__main__":
    sys.exit(main())
