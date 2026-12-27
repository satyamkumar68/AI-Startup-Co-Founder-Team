"""Run free retrieval separately from generation. Only public, fixed test queries are sent."""
import asyncio
import json
import os
from time import perf_counter


async def main():
    os.environ.update(TESTING="true", SEARCH_PROVIDER="duckduckgo")
    from backend.app.tools.search import WebSearchTool
    tool = WebSearchTool(provider="duckduckgo")
    for query in ("India dental clinics statistics government India", "dental appointment software pricing"):
        start = perf_counter()
        try:
            response = await asyncio.wait_for(tool.search(query, max_results=4), timeout=12)
        except TimeoutError:
            response = {"results": [], "low_confidence": True}
        links = [row["url"] for row in response["results"] if row.get("url", "").startswith("https://")]
        text = await tool.fetch_page_excerpt(links[0]) if links else ""
        print(json.dumps(dict(query=query, provider=tool.provider, links=len(links),
                              inspected_page_chars=len(text), low_confidence=response["low_confidence"],
                              elapsed_s=round(perf_counter()-start, 3))), flush=True)


if __name__ == "__main__":
    asyncio.run(main())
