import os

import google.auth
from google.auth.transport.requests import Request

from google.adk.tools.mcp_tool.mcp_toolset import McpToolset
from google.adk.tools.mcp_tool.mcp_session_manager import (
    StreamableHTTPConnectionParams,
)


def get_auth_headers(context=None) -> dict[str, str]:

    credentials, default_project = google.auth.default(
        scopes=["https://www.googleapis.com/auth/cloud-platform"]
    )

    project_id = (
        os.getenv("GOOGLE_CLOUD_PROJECT") or default_project
    )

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