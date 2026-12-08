"""ADK entry point exposing root_agent.

Currently wired directly to `evidence_agent` for fast iteration and verification.
Will be promoted to the multi-agent Orchestrator once `relief_agent` and
`critic_agent` are added.
"""

from __future__ import annotations

from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent / ".env")
load_dotenv()

from .evidence_agent import evidence_agent

root_agent = evidence_agent
