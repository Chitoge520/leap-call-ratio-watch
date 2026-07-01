#!/usr/bin/env python3
"""Collect normalized public technology intelligence without browser automation."""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import re
import sys
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any
from urllib.parse import urlencode
from xml.etree import ElementTree

import requests


USER_AGENT = "LEAP-Info-Radar/1.0 (+local research workstation)"
TIMEOUT = 20

RSS_SOURCES = [
    {
        "key": "openai_news",
        "name": "OpenAI News",
        "url": "https://openai.com/news/rss.xml",
        "homepage": "https://openai.com/news/",
        "tier": "A",
        "region": "overseas",
        "category": "company",
        "language": "en",
    },
    {
        "key": "nvidia_blog",
        "name": "NVIDIA Blog",
        "url": "https://blogs.nvidia.com/feed/",
        "homepage": "https://blogs.nvidia.com/",
        "tier": "A",
        "region": "overseas",
        "category": "company",
        "language": "en",
    },
    {
        "key": "deepmind_blog",
        "name": "Google DeepMind",
        "url": "https://deepmind.google/blog/rss.xml",
        "homepage": "https://deepmind.google/discover/blog/",
        "tier": "A",
        "region": "overseas",
        "category": "company",
        "language": "en",
    },
]

THEMES = {
    "AI模型": ["artificial intelligence", " ai ", "llm", "model", "agent", "inference", "training", "deepseek"],
    "算力芯片": ["gpu", "accelerator", "chip", "semiconductor", "cuda", "hbm", "compute"],
    "数据中心": ["data center", "datacenter", "server", "networking", "liquid cooling", "power"],
    "机器人": ["robot", "robotics", "humanoid", "autonomous"],
    "先进材料": ["materials", " gan ", "gallium nitride", "silicon carbide", "bismuth telluride"],
    "开源生态": ["open source", "github", "repository", "developer", "framework"],
}

IMPACT_WORDS = [
    "launch", "release", "announc", "partnership", "acquisition", "investment",
    "funding", "regulation", "policy", "breakthrough", "production", "capacity",
    "contract", "order", "revenue", "guidance", "chip", "model", "platform",
]


def clean_text(value: Any) -> str:
    text = html.unescape(str(value or ""))
    text = re.sub(r"<[^>]+>", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def child_text(node: ElementTree.Element, names: tuple[str, ...]) -> str:
    for child in list(node):
        tag = child.tag.rsplit("}", 1)[-1].lower()
        if tag in names:
            if tag == "link" and child.attrib.get("href"):
                return child.attrib["href"]
            return "".join(child.itertext()).strip()
    return ""


def iso_date(value: str) -> str:
    if not value:
        return ""
    try:
        parsed = parsedate_to_datetime(value)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(timezone.utc).isoformat()
    except (TypeError, ValueError, OverflowError):
        pass
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc).isoformat()
    except ValueError:
        return ""


def classify(title: str, summary: str) -> tuple[list[str], int, int]:
    haystack = f" {title} {summary} ".lower()
    themes = [name for name, words in THEMES.items() if any(word in haystack for word in words)]
    relevance = min(100, 35 + len(themes) * 18 + (15 if any(x in haystack for x in ["china", "chinese", "asia"]) else 0))
    impact = min(100, 30 + sum(8 for word in IMPACT_WORDS if word in haystack))
    return themes[:4], relevance, impact


def item_hash(source_key: str, url: str, title: str) -> str:
    return hashlib.sha256(f"{source_key}|{url}|{title}".encode("utf-8")).hexdigest()


def fetch_rss(session: requests.Session, source: dict[str, str], limit: int) -> list[dict[str, Any]]:
    response = session.get(source["url"], timeout=TIMEOUT)
    response.raise_for_status()
    root = ElementTree.fromstring(response.content)
    nodes = [node for node in root.iter() if node.tag.rsplit("}", 1)[-1].lower() in {"item", "entry"}]
    items = []
    for node in nodes[:limit]:
        title = clean_text(child_text(node, ("title",)))
        url = clean_text(child_text(node, ("link", "id")))
        summary = clean_text(child_text(node, ("description", "summary", "content")))[:3000]
        published = iso_date(child_text(node, ("pubdate", "published", "updated", "date")))
        if not title or not url:
            continue
        themes, relevance, impact = classify(title, summary)
        items.append(make_item(source, title, url, summary, published, themes, relevance, impact))
    return items


def fetch_arxiv(session: requests.Session, limit: int) -> tuple[dict[str, str], list[dict[str, Any]]]:
    source = {
        "key": "arxiv_ai",
        "name": "arXiv AI / Systems",
        "url": "https://export.arxiv.org/api/query",
        "homepage": "https://arxiv.org/",
        "tier": "B",
        "region": "overseas",
        "category": "paper",
        "language": "en",
    }
    query = urlencode({
        "search_query": "cat:cs.AI OR cat:cs.LG OR cat:cs.DC OR cat:cond-mat.mtrl-sci",
        "start": 0,
        "max_results": limit,
        "sortBy": "submittedDate",
        "sortOrder": "descending",
    })
    response = session.get(f"{source['url']}?{query}", timeout=TIMEOUT)
    response.raise_for_status()
    root = ElementTree.fromstring(response.content)
    entries = [node for node in root if node.tag.rsplit("}", 1)[-1].lower() == "entry"]
    items = []
    for node in entries:
        title = clean_text(child_text(node, ("title",)))
        url = clean_text(child_text(node, ("id", "link")))
        summary = clean_text(child_text(node, ("summary",)))[:3000]
        published = iso_date(child_text(node, ("published", "updated")))
        themes, relevance, impact = classify(title, summary)
        items.append(make_item(source, title, url, summary, published, themes, relevance, impact))
    return source, items


def fetch_hacker_news(session: requests.Session, limit: int) -> tuple[dict[str, str], list[dict[str, Any]]]:
    source = {
        "key": "hacker_news",
        "name": "Hacker News",
        "url": "https://hacker-news.firebaseio.com/v0/topstories.json",
        "homepage": "https://news.ycombinator.com/",
        "tier": "C",
        "region": "overseas",
        "category": "community",
        "language": "en",
    }
    ids = session.get(source["url"], timeout=TIMEOUT).json()[: max(limit * 2, limit)]
    items = []
    for story_id in ids:
        story = session.get(f"https://hacker-news.firebaseio.com/v0/item/{story_id}.json", timeout=TIMEOUT).json() or {}
        title = clean_text(story.get("title"))
        url = story.get("url") or f"https://news.ycombinator.com/item?id={story_id}"
        themes, relevance, impact = classify(title, "")
        if not themes:
            continue
        score = int(story.get("score") or 0)
        impact = min(100, impact + min(25, score // 20))
        published = datetime.fromtimestamp(story.get("time", 0), tz=timezone.utc).isoformat() if story.get("time") else ""
        summary = f"Community signal with {score} points and {int(story.get('descendants') or 0)} comments."
        items.append(make_item(source, title, url, summary, published, themes, relevance, impact))
        if len(items) >= limit:
            break
    return source, items


def make_item(source, title, url, summary, published, themes, relevance, impact):
    reliability = {"S": 98, "A": 90, "B": 76, "C": 58, "D": 35}.get(source["tier"], 50)
    total = round(reliability * 0.45 + relevance * 0.3 + impact * 0.25)
    return {
        "item_hash": item_hash(source["key"], url, title),
        "source_key": source["key"],
        "title": title,
        "url": url,
        "summary": summary,
        "published_at": published,
        "language": source["language"],
        "themes": themes,
        "reliability_score": reliability,
        "relevance_score": relevance,
        "impact_score": impact,
        "total_score": total,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--limit", type=int, default=12)
    args = parser.parse_args()
    limit = max(1, min(30, args.limit))
    session = requests.Session()
    session.headers.update({"User-Agent": USER_AGENT, "Accept": "application/rss+xml, application/atom+xml, application/json, text/xml;q=0.9, */*;q=0.8"})
    sources: list[dict[str, str]] = []
    items: list[dict[str, Any]] = []
    errors = []

    for source in RSS_SOURCES:
        sources.append(source)
        try:
            items.extend(fetch_rss(session, source, limit))
        except Exception as exc:  # Keep other independent sources running.
            errors.append({"source_key": source["key"], "error": str(exc)[:500]})

    for fetcher in (fetch_arxiv, fetch_hacker_news):
        try:
            source, fetched = fetcher(session, limit)
            sources.append(source)
            items.extend(fetched)
        except Exception as exc:
            key = "arxiv_ai" if fetcher is fetch_arxiv else "hacker_news"
            errors.append({"source_key": key, "error": str(exc)[:500]})

    print(json.dumps({
        "collected_at": datetime.now(timezone.utc).isoformat(),
        "sources": sources,
        "items": items,
        "errors": errors,
    }, ensure_ascii=False))
    return 0 if items else 2


if __name__ == "__main__":
    sys.exit(main())
