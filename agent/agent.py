"""ADK entry point exposing the root Orchestrator agent (`root_agent`)."""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent / ".env")
load_dotenv()

from google.adk.agents import BaseAgent, LlmAgent

from .evidence_agent import evidence_agent
from .prompts import ORCHESTRATOR_INSTRUCTION

ORCHESTRATOR_MODEL = os.getenv(
    "ADK_ORCHESTRATOR_MODEL",
    os.getenv("ADK_MODEL", "gemini-2.5-flash"),
)


def _build_sub_agents() -> list[BaseAgent]:
    """Register all available specialist sub-agents so the ADK graph shows
    the full hierarchy (orchestrator -> specialist agents -> their tools)."""
    sub_agents: list[BaseAgent] = [evidence_agent]

    # Automatically attach Track 2 relief_agent once implemented in agent/relief_agent.py
    try:
        from .relief_agent import relief_agent  # type: ignore[attr-defined]

        sub_agents.append(relief_agent)
    except (ImportError, AttributeError):
        pass

    # Automatically attach critic_agent once implemented in agent/critic_agent.py
    try:
        from .critic_agent import critic_agent  # type: ignore[attr-defined]

        sub_agents.append(critic_agent)
    except (ImportError, AttributeError):
        pass

    return sub_agents


orchestrator_agent = LlmAgent(
    name="housing_orchestrator",
    model=ORCHESTRATOR_MODEL,
    description=(
        "Root orchestrator for the Affordable Housing Stability & Eviction "
        "Prevention Navigator. Classifies incoming user queries and routes "
        "them across Track 1 (evidence_agent), Track 2 (relief_agent), and "
        "groundedness verification (critic_agent)."
    ),
    instruction=ORCHESTRATOR_INSTRUCTION,
    sub_agents=_build_sub_agents(),
)

root_agent = orchestrator_agent
