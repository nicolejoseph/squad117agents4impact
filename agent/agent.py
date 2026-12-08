"""ADK entry point exposing the root Orchestrator agent (`root_agent`).

Graph architecture:
  housing_orchestrator
    ├── evidence_agent ──► critic_agent
    └── relief_agent   ──► critic_agent

`housing_orchestrator` NEVER connects directly to `critic_agent` on first pass;
`critic_agent` only runs after `evidence_agent` or `relief_agent` has generated
its response.
"""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent / ".env")
load_dotenv()

from google.adk.agents import BaseAgent, LlmAgent

from .evidence_agent import evidence_agent
from .prompts import ORCHESTRATOR_INSTRUCTION
from .relief_agent import relief_agent

ORCHESTRATOR_MODEL = os.getenv(
    "ADK_ORCHESTRATOR_MODEL",
    os.getenv("ADK_MODEL", "gemini-3.8-flash"),
)


def _build_sub_agents() -> list[BaseAgent]:
    """Register Track 1 and Track 2 specialist sub-agents under the orchestrator.

    Note: `critic_agent` is intentionally attached downstream of `evidence_agent`
    and `relief_agent` (not directly on `housing_orchestrator`) so the orchestrator
    never routes to `critic_agent` on the first pass.
    """
    return [evidence_agent, relief_agent]


orchestrator_agent = LlmAgent(
    name="housing_orchestrator",
    model=ORCHESTRATOR_MODEL,
    description=(
        "Root orchestrator for the Affordable Housing Stability & Eviction "
        "Prevention Navigator. Classifies incoming user queries and routes "
        "them on first pass strictly to Track 1 (`evidence_agent`) or Track 2 "
        "(`relief_agent`)."
    ),
    instruction=ORCHESTRATOR_INSTRUCTION,
    sub_agents=_build_sub_agents(),
)

root_agent = orchestrator_agent
