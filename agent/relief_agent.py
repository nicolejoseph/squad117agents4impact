"""Track 2 Relief Agent: matches NYC stabilization funds and handles Silent Block routing."""

from __future__ import annotations

import os

from google.adk.agents import LlmAgent

from .critic_agent import build_critic_agent
from .prompts import RELIEF_AGENT_INSTRUCTION
from .tools.mcp_tools import get_bigquery_mcp_toolset
from .tools.relief_tools import match_stabilization_funds

MODEL_NAME = os.getenv("ADK_MODEL", "gemini-3.8-flash")

relief_agent = LlmAgent(
    name="relief_agent",
    model=MODEL_NAME,
    description=(
        "Evaluates all NYC emergency rental stabilization funds in BigQuery "
        "(`rental_relief_program_bulletins`) against active residential 311 "
        "corroboration status and pre-hearing urgency (<72h vs <=30d). Unlocks "
        "habitability-gated funds when corroborated, or blocks them and routes "
        "to general arrears funds plus a 311 + photo-evidence checklist on a "
        "Silent Block."
    ),
    instruction=RELIEF_AGENT_INSTRUCTION,
    tools=[
        match_stabilization_funds,
        get_bigquery_mcp_toolset(),
    ],
    sub_agents=[build_critic_agent()],
)
