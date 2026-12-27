import os
import hashlib
import time
import json
import logging
import asyncio
from typing import List, Dict, Any, Optional
import httpx

from backend.app.core.config import settings

logger = logging.getLogger(__name__)

# In-memory cache fallback when Redis is not available
_IN_MEMORY_CACHE: Dict[str, Dict[str, Any]] = {}
_REDIS_RETRY_AT = 0.0
_REDIS_FAIL_COUNT: int = 0
_MAX_IN_MEMORY_CACHE: int = 500


def canonical_url(value):
    from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode
    try:
        parts = urlsplit(value.strip())
        if parts.scheme != "https" or not parts.hostname or parts.username is not None or parts.port not in (None, 443):
            return None
        if "\\" in value or any(c.isspace() or ord(c) < 32 for c in value):
            return None
        params = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True)
                  if not k.lower().startswith("utm_") and k.lower() not in ("fbclid", "gclid")]
        return urlunsplit(("https", parts.netloc.lower(), parts.path, urlencode(params), ""))
    except (ValueError, AttributeError):
        return None


def usable_results(results):
    seen_urls, seen_text = set(), set()
    for row in results:
        if not isinstance(row, dict):
            continue
        url = canonical_url(row.get("url") or row.get("href"))
        snippet = row.get("snippet") or row.get("body") or ""
        if not isinstance(snippet, str):
            continue
        content = " ".join(snippet.casefold().split())
        if not url or url in seen_urls or (len(content) > 80 and content in seen_text):
            continue
        seen_urls.add(url)
        seen_text.add(content)
        yield {**row, "url": url}


class WebSearchTool:
    """Web search tool supporting DuckDuckGo, Tavily, and SerpAPI.
    
    Includes 24-hour result caching and fallback to low-confidence output on failure
    (as specified in ARCHITECTURE.md §6 and AGENTS.md §Failure Handling).
    """

    def __init__(self, provider: Optional[str] = None, api_key: Optional[str] = None):
        self.owner_scope = ""
        self.provider = provider or settings.SEARCH_PROVIDER
        self.api_key = api_key or settings.SEARCH_API_KEY

    def _hash_query(self, query: str) -> str:
        """Create cache key hash from search query."""
        return hashlib.sha256(query.strip().lower().encode("utf-8")).hexdigest()

    async def _get_from_cache(self, query_hash: str) -> Optional[List[Dict[str, str]]]:
        """Try retrieving results from Redis or in-memory cache."""
        global _REDIS_RETRY_AT, _REDIS_FAIL_COUNT
        # 1. Try Redis (skip in testing or when unreachable)
        if time.monotonic() >= _REDIS_RETRY_AT and settings.REDIS_URL and os.environ.get("TESTING") != "true":
            r = None
            try:
                import redis.asyncio as aioredis
                r = aioredis.from_url(settings.REDIS_URL, socket_connect_timeout=0.1, socket_timeout=0.1, decode_responses=True)
                cached = await asyncio.wait_for(r.get(f"search:{query_hash}"), timeout=0.1)
                _REDIS_FAIL_COUNT = 0
                if cached:
                    logger.info(f"Search cache HIT (Redis): {query_hash}")
                    return json.loads(cached)
            except Exception:
                _REDIS_FAIL_COUNT += 1
                if _REDIS_FAIL_COUNT >= 5:
                    _REDIS_RETRY_AT = time.monotonic() + 30
                    logger.warning("Pausing Redis for 30 seconds after five failures.")
            finally:
                if r is not None:
                    try:
                        await r.aclose()
                    except Exception:
                        pass

        # 2. Try in-memory fallback
        cached = _IN_MEMORY_CACHE.get(query_hash)
        if cached and cached.get("expires_at", 0) <= time.monotonic():
            _IN_MEMORY_CACHE.pop(query_hash, None)
            return None
        if cached:
            logger.info(f"Search cache HIT (Memory): {query_hash}")
            return _IN_MEMORY_CACHE[query_hash]["data"]

        return None

    async def _save_to_cache(self, query_hash: str, data: List[Dict[str, str]]) -> None:
        """Store results in Redis (24h TTL) and in-memory cache."""
        global _REDIS_RETRY_AT, _REDIS_FAIL_COUNT
        # Bound in-memory cache to prevent unbounded growth
        if len(_IN_MEMORY_CACHE) >= _MAX_IN_MEMORY_CACHE:
            oldest_key = next(iter(_IN_MEMORY_CACHE))
            del _IN_MEMORY_CACHE[oldest_key]
        _IN_MEMORY_CACHE[query_hash] = {"data": data, "expires_at": time.monotonic() + 86400}
        if time.monotonic() >= _REDIS_RETRY_AT and settings.REDIS_URL and os.environ.get("TESTING") != "true":
            r = None
            try:
                import redis.asyncio as aioredis
                r = aioredis.from_url(settings.REDIS_URL, socket_connect_timeout=0.1, socket_timeout=0.1, decode_responses=True)
                await asyncio.wait_for(r.setex(f"search:{query_hash}", 86400, json.dumps(data)), timeout=0.1)
                _REDIS_FAIL_COUNT = 0
            except Exception:
                _REDIS_FAIL_COUNT += 1
                if _REDIS_FAIL_COUNT >= 5:
                    _REDIS_RETRY_AT = time.monotonic() + 30
            finally:
                if r is not None:
                    try:
                        await r.aclose()
                    except Exception:
                        pass

    async def search(self, query: str, max_results: int = 5) -> Dict[str, Any]:
        """Execute web search with caching, retry, and low_confidence fallback."""
        if settings.LOCAL_ONLY:
            return {"results": [], "low_confidence": True, "cached": False}
        from backend.app.core.security import strip_prompt_delimiters
        query = strip_prompt_delimiters(query) or query
        query_hash = self._hash_query(f"v5:{self.owner_scope}:{self.provider}:{max_results}:{' '.join(query.split())}")
        cached_results = await self._get_from_cache(query_hash)
        if cached_results is not None:
            if isinstance(cached_results, list):
                valid = list(usable_results(cached_results))[:max_results]
                if valid:
                    return {"results": valid, "low_confidence": False, "cached": True}

        # Attempt search with retry
        for attempt in range(2):
            try:
                raw = await asyncio.wait_for(self._execute_search(query, max_results), timeout=7)
                results = list(usable_results(raw))[:max_results]
                if results:
                    from datetime import datetime, timezone
                    for row in results:
                        row["retrieved_at"] = datetime.now(timezone.utc).isoformat()
                    await self._save_to_cache(query_hash, results)
                    return {"results": results, "low_confidence": False, "cached": False}
                # An empty response is a valid outcome. Do not repeat an identical query.
                break
            except httpx.HTTPStatusError as err:
                if err.response.status_code < 500:
                    break
            except Exception as err:
                logger.warning("Search attempt %s failed (%s)", attempt + 1, type(err).__name__)
                if attempt == 0:
                    await asyncio.sleep(0.5)
        return {"results": [], "low_confidence": True, "cached": False}

    async def _execute_search(self, query: str, max_results: int) -> List[Dict[str, str]]:
        """Dispatch to chosen provider."""
        if self.provider == "duckduckgo":
            return await self._search_duckduckgo(query, max_results)
        elif self.provider == "tavily":
            return await self._search_tavily(query, max_results)
        return []

    async def _search_duckduckgo(self, query: str, max_results: int) -> List[Dict[str, str]]:
        """Perform search using duckduckgo_search or direct HTML fallback."""
        try:
            try:
                from ddgs import DDGS
            except ImportError:
                from duckduckgo_search import DDGS
            # Run blocking DDGS in thread pool with strict timeout
            loop = asyncio.get_event_loop()
            results = await asyncio.wait_for(
                loop.run_in_executor(
                    None,
                    lambda: list(DDGS(timeout=3).text(query, max_results=max_results))
                ),
                timeout=3.0
            )
            cleaned = []
            for item in results:
                link = item.get("href", item.get("link", item.get("url", "")))
                snip = item.get("body", item.get("snippet", ""))
                cleaned.append({
                    "title": item.get("title", ""),
                    "href": link,
                    "url": link,
                    "body": snip,
                    "snippet": snip
                })
            return cleaned if list(usable_results(cleaned)) else await self._search_ddg_lite_html(query, max_results)
        except Exception as err:
            logger.warning("DDGS failed (%s), trying Lite", type(err).__name__)
            return await self._search_ddg_lite_html(query, max_results)

    async def _search_ddg_lite_html(self, query: str, max_results: int) -> List[Dict[str, str]]:
        """Lightweight httpx HTML fallback via DuckDuckGo Lite when ddgs fails."""
        from html.parser import HTMLParser
        async with httpx.AsyncClient(timeout=4) as client:
            response = await client.get("https://lite.duckduckgo.com/lite/", params={"q": query})
            response.raise_for_status()
        from urllib.parse import parse_qs, urlsplit
        rows = []
        class ResultsParser(HTMLParser):
            target = None

            def handle_starttag(self, tag, attrs):
                if tag != "a":
                    return
                fields = dict(attrs)
                self.target = None
                if "result-link" in (fields.get("class") or "").split():
                    link = fields.get("href") or ""
                    self.target = parse_qs(urlsplit(link).query).get("uddg", [link])[0]
                    self.title = []

            def handle_data(self, data):
                if self.target:
                    self.title.append(data)

            def handle_endtag(self, tag):
                if tag == "a" and self.target:
                    if self.target.startswith("https://"):
                        rows.append({"url": self.target, "snippet": "".join(self.title).strip()})
                    self.target = None

        ResultsParser().feed(response.text)
        return rows[:max_results]

    async def fetch_page_excerpt(self, url: str, max_chars: int = 800) -> str:
        import re
        from html import unescape
        if settings.LOCAL_ONLY:
            return ""
        import ipaddress
        import socket
        try:
            target = httpx.URL(url)
            if target.scheme != "https" or target.userinfo or target.port not in (None, 443):
                return ""
            host = target.raw_host.decode("ascii")
            async with asyncio.timeout(6):
                addresses = await asyncio.get_running_loop().getaddrinfo(host, 443, type=socket.SOCK_STREAM)
                ips = [ipaddress.ip_address(row[4][0]) for row in addresses]
                if not ips or any(not ip.is_global or ip.is_multicast for ip in ips):
                    return ""
                # Pin the checked address while retaining hostname verification.
                async with httpx.AsyncClient(trust_env=False, follow_redirects=False) as client:
                    async with client.stream("GET", target.copy_with(host=str(ips[0])),
                                             headers={"Host": host, "Accept-Encoding": "identity"},
                                             extensions={"sni_hostname": host}) as response:
                        mime = response.headers.get("content-type", "").split(";")[0].lower()
                        if response.status_code != 200 or mime not in ("text/html", "text/plain"):
                            return ""
                        data = bytearray()
                        async for part in response.aiter_raw():
                            if len(data) + len(part) > 256_000:
                                return ""
                            data.extend(part)
            text = re.sub(r"<(script|style)[^>]*>[\s\S]*?</\1>", " ", data.decode(errors="replace"), flags=re.I)
            return " ".join(unescape(re.sub(r"<[^>]+>", " ", text)).split())[:max_chars]
        except (ValueError, OSError, httpx.HTTPError, httpx.InvalidURL, TimeoutError):
            return ""

    async def _search_tavily(self, query: str, max_results: int) -> List[Dict[str, str]]:
        """Search via Tavily API."""
        if not self.api_key:
            return []

        url = "https://api.tavily.com/search"
        payload = {
            "api_key": self.api_key,
            "query": query,
            "max_results": max_results,
            "include_raw_content": False
        }
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(url, json=payload)
            resp.raise_for_status()
            data = resp.json()
            return [
                {
                    "title": r.get("title", ""),
                    "href": r.get("url", ""),
                    "url": r.get("url", ""),
                    "body": r.get("content", ""),
                    "snippet": r.get("content", "")
                }
                for r in data.get("results", [])
            ]
