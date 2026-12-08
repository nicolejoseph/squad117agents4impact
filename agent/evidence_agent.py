"""Track 1 Evidence Agent: queries BigQuery for corroborated 311 habitability evidence."""

from __future__ import annotations

import os

from google.adk.agents import LlmAgent

from .prompts import EVIDENCE_AGENT_INSTRUCTION
from .tools.evidence_tools import (
    count_open_311_complaints,
    search_habitability_evidence,
)
from .tools.mcp_tools import get_bigquery_mcp_toolset

MODEL_NAME = os.getenv("ADK_MODEL", "gemini-2.5-flash")

evidence_agent = LlmAgent(
    name="evidence_agent",
    model=MODEL_NAME,
    description=(
        "Retrieves and verifies open residential 311 housing complaints from "
        "BigQuery using structured borough/block counts, BigQuery Vector "
        "Search (AI.EMBED + VECTOR_SEARCH) with strict decoy post-filtering, "
        "and the Google-managed BigQuery MCP server."
    ),
    instruction=EVIDENCE_AGENT_INSTRUCTION,
    tools=[
        count_open_311_complaints,
        search_habitability_evidence,
        get_bigquery_mcp_toolset(),
    ],
)
