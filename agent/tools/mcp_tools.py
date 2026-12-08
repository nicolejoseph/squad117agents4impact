import os
import shutil

import google.auth
from google.auth.transport.requests import Request
from mcp import StdioServerParameters

from google.adk.tools.mcp_tool.mcp_session_manager import (
    StdioConnectionParams,
    StreamableHTTPConnectionParams,
)
from google.adk.tools.mcp_tool.mcp_toolset import McpToolset

# Keyless NYC Open Data / BoardStat tools from @betanyc/nyc-311-mcp (MIT license).
NYC311_KEYLESS_TOOLS = [
    "find_district",
    "still_open",
    "address_history",
    "find_requests",
    "district_summary",
    "top_addresses",
    "about_data",
]

# Additional reporting-help tools unlocked automatically if NYC_311_API_KEY is set.
NYC311_API_KEY_TOOLS = [
    "how_to_report",
    "draft_311_report",
    "get_service_request",
]


def get_auth_headers(context=None) -> dict[str, str]:

    credentials, default_project = google.auth.default(
        scopes=["https://www.googleapis.com/auth/cloud-platform"]
    )

    project_id = os.getenv("GOOGLE_CLOUD_PROJECT") or default_project

    if not project_id:
        raise ValueError("Google Cloud project is not set.")

    if not credentials.valid:
        credentials.refresh(Request())

    return {
        "Authorization": f"Bearer {credentials.token}",
        "x-goog-user-project": project_id,
    }


def get_bigquery_mcp_toolset() -> McpToolset:

    return McpToolset(
        connection_params=StreamableHTTPConnectionParams(
            url="https://bigquery.googleapis.com/mcp"
        ),
        header_provider=get_auth_headers,
        tool_filter=[
            "list_dataset_ids",
            "get_dataset_info",
            "list_table_ids",
            "get_table_info",
            "execute_sql_readonly",
        ],
    )


def get_nyc311_mcp_toolset() -> McpToolset:
    """Connect to the BetaNYC NYC 311 MCP server (`@betanyc/nyc-311-mcp`).

    Pulls live/nightly NYC Open Data 311 open requests, district summaries,
    and address histories via BoardStat (MIT-licensed, no API key required for
    district & open-request tools). Optionally unlocks `how_to_report`,
    `draft_311_report`, and `get_service_request` when `NYC_311_API_KEY` is set.
    """
    npx_bin = shutil.which("npx") or "npx"
    env = os.environ.copy()

    tool_filter = list(NYC311_KEYLESS_TOOLS)
    if env.get("NYC_311_API_KEY"):
        tool_filter.extend(NYC311_API_KEY_TOOLS)

    return McpToolset(
        connection_params=StdioConnectionParams(
            server_params=StdioServerParameters(
                command=npx_bin,
                args=["-y", "@betanyc/nyc-311-mcp"],
                env=env,
            ),
            timeout=60.0,
        ),
        tool_filter=tool_filter,
        tool_name_prefix="nyc311",
    )
