"""Critic Agent: verifies groundedness, correctness, and prompt completeness
after evidence_agent or relief_agent has generated its findings."""

from __future__ import annotations

import os

from google.adk.agents import LlmAgent

from .prompts import CRITIC_AGENT_INSTRUCTION
from .tools.audit_tools import verify_groundedness_and_completeness

MODEL_NAME = os.getenv("ADK_CRITIC_MODEL", os.getenv("ADK_MODEL", "gemini-3.8-flash"))


def build_critic_agent() -> LlmAgent:
    """Create a critic_agent instance to attach downstream of a specialist agent."""
    return LlmAgent(
        name="critic_agent",
        model=MODEL_NAME,
        description=(
            "Post-generation verification agent that checks the specialist "
            "agent's response for groundedness against tool outputs, factual "
            "correctness, decoy/eligibility guardrails, and full coverage of "
            "the input prompt. Routes back to evidence_agent, relief_agent, "
            "or housing_orchestrator if any part of the prompt was missed."
        ),
        instruction=CRITIC_AGENT_INSTRUCTION,
        tools=[verify_groundedness_and_completeness],
    )


critic_agent = build_critic_agent()
