import asyncio
import os
from pathlib import Path

import httpx
from dotenv import load_dotenv
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

load_dotenv(Path(__file__).parent / ".env")

from tools.mcp_tools import get_auth_headers


async def main():

    project_id = os.environ["GOOGLE_CLOUD_PROJECT"]

    async with httpx.AsyncClient(
        headers=get_auth_headers(),
        timeout=httpx.Timeout(30.0, read=300.0),
    ) as http_client:

        async with streamable_http_client(
            url="https://bigquery.googleapis.com/mcp",
            http_client=http_client,
        ) as streams:

            read_stream, write_stream = streams[:2]

            async with ClientSession(
                read_stream, write_stream
            ) as session:

                await session.initialize()

                # Test 1: Discover available tools
                print("\n--- Available MCP tools ---")

                tools = await session.list_tools()

                for tool in tools.tools:
                    print(tool.name)

                # Test 2: Execute basic SQL
                print("\n--- Basic SQL test ---")

                result = await session.call_tool(
                    "execute_sql_readonly",
                    arguments={
                        "project_id": project_id,
                        "query": "SELECT 1 AS test_value",
                    },
                )

                print(result.model_dump_json(indent=2))

                assert not result.is_error, "MCP SQL test failed"

                print("\nMCP SQL test passed!")


if __name__ == "__main__":
    asyncio.run(main())