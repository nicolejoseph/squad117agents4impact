"""Smoke test for the BetaNYC NYC 311 Portal MCP server (`get_nyc311_mcp_toolset`)."""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from agent.tools.mcp_tools import get_nyc311_mcp_toolset


async def main() -> None:
    toolset = get_nyc311_mcp_toolset()
    try:
        tools = await toolset.get_tools_with_prefix()
        tool_names = [t.name for t in tools]
        print("Loaded NYC 311 MCP tools (prefixed):", tool_names)
        assert "nyc311_still_open" in tool_names, "Expected nyc311_still_open tool"
        assert "nyc311_find_district" in tool_names, "Expected nyc311_find_district tool"

        # Query open HPD requests in Bronx Community District 5 (BX05)
        still_open_tool = next(t for t in tools if t.name == "nyc311_still_open")
        result = await still_open_tool.run_async(
            args={"community_district": "BX05", "agency": "HPD", "limit": 5},
            tool_context=None,
        )
        print("\n=== Live nyc311_still_open (BX05, HPD) ===")
        print(str(result)[:1200])
        print("\nNYC 311 MCP test passed!")
    finally:
        await toolset.close()


if __name__ == "__main__":
    asyncio.run(main())
