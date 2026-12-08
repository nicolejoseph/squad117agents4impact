"""Deterministic groundedness, guardrail, and completeness checks for critic_agent."""

from __future__ import annotations

import re
from typing import Any

DECOY_ID_PATTERN = re.compile(r"\bDECOY-[A-Z]+-\d+\b")

# Prompt keyword detectors -> (requirement label, expected coverage markers, owner agent)
PROMPT_REQUIREMENT_RULES: list[tuple[str, tuple[str, ...], tuple[str, ...], str]] = [
    (
        "active residential 311/HPD habitability records",
        ("311", "hpd", "habitability", "complaint", "no heat", "hot water", "mold", "leak", "radiator"),
        ("311", "hpd", "request_id", "nyc-", "open residential", "block"),
        "evidence_agent",
    ),
    (
        "excluded decoy / commercial / closed audit",
        ("decoy", "excluded", "filter"),
        ("decoy", "excluded", "commercial", "closed"),
        "evidence_agent",
    ),
    (
        "NYC housing ordinance statutes / legal defense citations",
        ("statute", "ordinance", "code citation", "legal defense", "spiegel", "warranty of habitability"),
        ("statute", "ordinance", "§", "code", "rpl", "mdl", "hmc", "ny "),
        "evidence_agent",
    ),
    (
        "census tract eviction filing & rent-burden context",
        ("eviction", "tract context", "filing", "rent burden", "census tract"),
        ("tract", "filing", "eviction", "rent burden", "modeled"),
        "evidence_agent",
    ),
    (
        "emergency rental relief / stabilization fund matching",
        ("relief", "stabilization fund", "arrears", "one shot", "cityfheps", "grant", "fpl", "assistance", "program"),
        ("bul-ny", "one shot", "cityfheps", "right to counsel", "relief", "stabilization", "requires_open_habitability_case"),
        "relief_agent",
    ),
]


def verify_groundedness_and_completeness(
    original_user_prompt: str,
    draft_response: str,
    tool_outputs_summary: str,
    has_open_residential_311: bool | None = None,
) -> dict[str, Any]:
    """Audit a draft specialist response for completeness, groundedness, and guardrails.

    Checks whether the draft covers every part of the original user prompt,
    verifies that cited IDs appear in the tool outputs (not fabricated), flags
    decoy leakage or missing provenance/boundary caveats, and recommends which
    agent (`evidence_agent`, `relief_agent`, or `housing_orchestrator`) should
    fill any gaps.

    Args:
        original_user_prompt: The user's original input question/scenario.
        draft_response: The draft answer assembled from specialist agents.
        tool_outputs_summary: Summary or raw text of the tool outputs gathered
            during this turn (used to verify cited request IDs and bulletin IDs).
        has_open_residential_311: Optional boolean indicating whether verified
            open residential 311 evidence was found.

    Returns:
        Structured verdict (`PASS` or `REVISE`), list of missing requirements,
        groundedness/guardrail issues, and `recommended_route_back_agent`.
    """
    prompt_lower = (original_user_prompt or "").lower()
    draft_lower = (draft_response or "").lower()
    tools_text = tool_outputs_summary or ""

    missing_requirements: list[dict[str, str]] = []
    guardrail_issues: list[str] = []
    suggested_agents: list[str] = []

    # 1. Check prompt completeness against requested facets.
    for req_name, prompt_triggers, draft_markers, owner_agent in PROMPT_REQUIREMENT_RULES:
        if any(trigger in prompt_lower for trigger in prompt_triggers):
            if not any(marker in draft_lower for marker in draft_markers):
                missing_requirements.append(
                    {
                        "requirement": req_name,
                        "owner_agent": owner_agent,
                    }
                )
                if owner_agent not in suggested_agents:
                    suggested_agents.append(owner_agent)

    # 2. Groundedness check: verify any cited NYC-/DECOY-/BUL-NY- IDs exist in tool outputs.
    cited_ids = set(
        re.findall(r"\b(?:NYC-\d+|DECOY-[A-Z]+-\d+|BUL-[A-Z]{2}-\d+)\b", draft_response or "")
    )
    if tools_text.strip() and cited_ids:
        ungrounded_ids = sorted(cid for cid in cited_ids if cid not in tools_text)
        if ungrounded_ids:
            guardrail_issues.append(
                f"Cited IDs not found in tool outputs (possible hallucination): {ungrounded_ids}"
            )

    # 3. Decoy guardrail: if a DECOY-* ID is mentioned, ensure it is framed as excluded/filtered.
    mentioned_decoys = DECOY_ID_PATTERN.findall(draft_response or "")
    if mentioned_decoys:
        exclusion_words = ("exclud", "filter", "reject", "decoy", "planted", "ineligible", "not qualify")
        if not any(word in draft_lower for word in exclusion_words):
            guardrail_issues.append(
                f"Planted decoy IDs {sorted(set(mentioned_decoys))} mentioned without clear exclusion framing."
            )
            if "evidence_agent" not in suggested_agents:
                suggested_agents.append("evidence_agent")

    # 4. Evidentiary boundary & provenance checks.
    if any(k in draft_lower for k in ("311", "hpd", "complaint", "block")):
        if not any(k in draft_lower for k in ("100-block", "block-level", "not individual", "unit-level", "apartment unit")):
            guardrail_issues.append(
                "Missing 100-block evidentiary boundary caveat (must clarify 311 records corroborate block/building conditions, not an individual apartment unit inspection)."
            )

    if any(k in draft_lower for k in ("eviction", "filing", "court_eviction_filings")):
        if "modeled" not in draft_lower and "baseline" not in draft_lower:
            guardrail_issues.append(
                "Missing data provenance caveat for court_eviction_filings (must state quarterly eviction filings are modeled neighborhood baselines, not live individual court dockets)."
            )

    if "source" not in draft_lower and "table" not in draft_lower:
        guardrail_issues.append(
            "Missing 'Sources & Tools Used' section listing BigQuery tables, tools, and data_provenance."
        )

    # 5. Relief-gating consistency check.
    if has_open_residential_311 is False:
        if any(k in draft_lower for k in ("bul-ny-02", "bul-ny-04", "spiegel defense", "emergency repair program")):
            if not any(k in draft_lower for k in ("block", "ineligible", "not eligible", "require", "pending", "cannot")):
                guardrail_issues.append(
                    "Habitability-gated funds (BUL-NY-02 / BUL-NY-04) mentioned while has_open_residential_311=False without clearly marking them blocked."
                )
                if "relief_agent" not in suggested_agents:
                    suggested_agents.append("relief_agent")

    # 6. Determine verdict and route-back target.
    if not missing_requirements and not guardrail_issues:
        verdict = "PASS"
        route_back = "NONE"
    else:
        verdict = "REVISE"
        if len(suggested_agents) > 1:
            route_back = "housing_orchestrator"
        elif len(suggested_agents) == 1:
            route_back = suggested_agents[0]
        else:
            # Formatting / caveat-only fixes can be fixed directly by critic_agent or returned to orchestrator.
            route_back = "critic_agent_self_fix"

    return {
        "verdict": verdict,
        "missing_requirements": missing_requirements,
        "guardrail_issues": guardrail_issues,
        "recommended_route_back_agent": route_back,
        "audit_tool_used": "verify_groundedness_and_completeness",
    }
