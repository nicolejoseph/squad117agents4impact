"""Custom BigQuery tools for Track 2: stabilization fund matching & Silent Block routing."""

from __future__ import annotations

from typing import Any


def _table_ref(table_name: str) -> str:
    """Return a backtick-quoted fully qualified BigQuery table reference."""
    from .bq_client import get_table_id

    return f"`{get_table_id(table_name)}`"


def _serialize_rows(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Convert date/datetime objects in BigQuery rows to ISO strings for JSON."""
    serialized: list[dict[str, Any]] = []
    for row in rows:
        record = dict(row)
        for key, value in record.items():
            if hasattr(value, "isoformat"):
                record[key] = value.isoformat()
        serialized.append(record)
    return serialized


def _classify_urgency(days_to_hearing: int) -> dict[str, Any]:
    """Classify pre-hearing urgency (<72h vs <=30d vs >30d) for fund weighting."""
    safe_days = max(0, int(days_to_hearing))
    if safe_days <= 3:
        return {
            "tier": "CRITICAL (<72h)",
            "days_to_hearing": safe_days,
            "guidance": (
                "Hearing is within 72 hours. Prioritize funds with expedited/emergency "
                "intake or direct legal-aid referral pathways before the 9:00 AM docket."
            ),
        }
    if safe_days <= 30:
        return {
            "tier": "STANDARD (<=30d)",
            "days_to_hearing": safe_days,
            "guidance": (
                "Hearing is within the 30-day relief cycle. Submit complete arrears "
                "and habitability documentation to maximize grant award size."
            ),
        }
    return {
        "tier": "PLANNING (>30d)",
        "days_to_hearing": safe_days,
        "guidance": (
            "More than 30 days until hearing. Standard application cycle applies; "
            "verify current fund cycle availability with administering agency."
        ),
    }


def _build_silent_block_checklist(hazard_summary: str) -> dict[str, Any]:
    """Return a structured 311 inspection-request and photo-evidence checklist."""
    summary_lower = (hazard_summary or "").lower()

    hazard_specific_photos: list[str] = []
    if any(k in summary_lower for k in ("heat", "radiator", "boiler", "cold")):
        hazard_specific_photos.append(
            "Timestamped photo of indoor thermometer showing ambient temperature next to radiator"
        )
    if any(k in summary_lower for k in ("water", "leak", "ceiling", "pipe", "sewage")):
        hazard_specific_photos.append(
            "Wide and close-up photos/video of active water intrusion, ceiling stains, or buckling plaster"
        )
    if any(k in summary_lower for k in ("electric", "breaker", "fuse", "wiring", "spark", "outlet")):
        hazard_specific_photos.append(
            "Safe-distance photo showing water proximity to breaker box, outlets, or exposed wiring"
        )
    if any(k in summary_lower for k in ("mold", "mildew", "pest", "rodent", "roach")):
        hazard_specific_photos.append(
            "Close-up photos with a size reference showing mold spread or pest infestation"
        )
    if not hazard_specific_photos:
        hazard_specific_photos.append(
            "Clear, timestamped wide and close-up photos/video of each active habitability hazard"
        )

    return {
        "reason": (
            "Silent Block: no open residential 311 complaint found on the 100-block. "
            "Filing a new NYC 311/HPD complaint immediately creates an official "
            "Service Request (SR) number that can unlock habitability-gated funds "
            "and support a Housing Court adjournment or HP action."
        ),
        "nyc_311_inspection_steps": [
            "Call NYC 311 (or submit via portal.311.nyc.gov / NYC 311 app) for an HPD Housing Maintenance complaint.",
            "Report each active hazard explicitly (e.g., No Heat/Hot Water, Water Leak, Electrical Hazard) and record the 311 Service Request (SR) number immediately.",
            "Request an expedited HPD inspection and note the upcoming Housing Court hearing date.",
            "Save the confirmation screenshot/email with timestamp for the paralegal intake packet.",
        ],
        "photo_and_document_checklist": [
            *hazard_specific_photos,
            "Photo of the Housing Court nonpayment petition / 14-day rent demand showing index number and hearing time.",
            "Copy of current lease, rent ledger, or proof of tenancy (utility bill or mail at the apartment address).",
            "Written log of prior landlord repair requests (texts, emails, certified letters) with dates.",
            "Proof of household income/benefits (pay stubs, SNAP/SSI/TANF award letter) for AMI eligibility verification.",
        ],
    }


def _score_program(
    program: dict[str, Any],
    has_open_residential_311: bool,
    urgency_tier: str,
) -> tuple[int, str]:
    """Compute a simple priority score and rationale for an eligible program."""
    requires_hab = bool(program.get("requires_open_habitability_case"))
    text = (
        f"{program.get('program_name', '')} "
        f"{program.get('funding_stream', '')} "
        f"{program.get('raw_bulletin_text', '')}"
    ).lower()

    is_expedited = any(
        kw in text
        for kw in ("emergency", "expedited", "72", "immediate", "urgent", "one-shot", "crisis", "eviction")
    )

    score = 50
    reasons: list[str] = []

    if requires_hab and has_open_residential_311:
        score += 30
        reasons.append("Unlocked by corroborated open residential 311 complaint")
    elif not requires_hab:
        score += 10
        reasons.append("General arrears/stabilization fund (no open 311 required)")

    if urgency_tier == "CRITICAL (<72h)":
        if is_expedited:
            score += 20
            reasons.append("Weighted higher for <72h pre-hearing emergency urgency")
        else:
            score += 5
            reasons.append("Standard turnaround — verify if expedited court-date review is available")
    elif urgency_tier == "STANDARD (<=30d)":
        score += 10
        reasons.append("Fits 30-day pre-hearing relief cycle")

    return score, "; ".join(reasons)


def evaluate_stabilization_funds(
    programs: list[dict[str, Any]],
    has_open_residential_311: bool,
    days_to_hearing: int = 3,
    hazard_summary: str = "",
    is_residential_tenant: bool = True,
) -> dict[str, Any]:
    """Pure evaluation logic for NYC stabilization funds (easily unit-tested offline)."""
    urgency = _classify_urgency(days_to_hearing)
    eligible: list[dict[str, Any]] = []
    blocked: list[dict[str, Any]] = []

    for prog in programs:
        requires_hab = bool(prog.get("requires_open_habitability_case"))
        res_only = bool(prog.get("residential_tenants_only"))

        block_reasons: list[str] = []
        if res_only and not is_residential_tenant:
            block_reasons.append(
                "Program is restricted to residential tenants (residential_tenants_only = TRUE)."
            )
        if requires_hab and not has_open_residential_311:
            block_reasons.append(
                "Requires an active, open residential 311 habitability complaint "
                "(requires_open_habitability_case = TRUE). Closed, commercial, or "
                "decoy records do not satisfy this rule."
            )

        base_entry = {
            "bulletin_id": prog.get("bulletin_id"),
            "program_name": prog.get("program_name"),
            "administering_agency": prog.get("administering_agency"),
            "funding_stream": prog.get("funding_stream"),
            "effective_date": prog.get("effective_date"),
            "requires_open_habitability_case": requires_hab,
            "residential_tenants_only": res_only,
            "intake_url": prog.get("intake_url"),
            "raw_bulletin_text": prog.get("raw_bulletin_text"),
            "data_provenance": prog.get("data_provenance"),
        }

        if block_reasons:
            blocked.append(
                {
                    **base_entry,
                    "blocked_reason": " ".join(block_reasons),
                }
            )
        else:
            priority_score, fit_rationale = _score_program(
                prog,
                has_open_residential_311=has_open_residential_311,
                urgency_tier=urgency["tier"],
            )
            eligible.append(
                {
                    **base_entry,
                    "priority_score": priority_score,
                    "fit_rationale": fit_rationale,
                    "fund_category": (
                        "Habitability-Gated Stabilization Fund"
                        if requires_hab
                        else "General Arrears / Stabilization Fund"
                    ),
                }
            )

    # Sort eligible programs highest priority first, then habitability-gated first.
    eligible.sort(
        key=lambda p: (p["priority_score"], p["requires_open_habitability_case"]),
        reverse=True,
    )

    is_silent_block = not has_open_residential_311
    result: dict[str, Any] = {
        "routing_mode": "SILENT_BLOCK" if is_silent_block else "HABITABILITY_UNLOCKED",
        "has_open_residential_311": has_open_residential_311,
        "is_residential_tenant": is_residential_tenant,
        "hazard_summary": hazard_summary or "Not specified",
        "urgency": urgency,
        "total_programs_evaluated": len(programs),
        "eligible_program_count": len(eligible),
        "blocked_program_count": len(blocked),
        "eligible_programs": eligible,
        "blocked_programs": blocked,
        "silent_block_checklist": (
            _build_silent_block_checklist(hazard_summary) if is_silent_block else None
        ),
        "provenance_note": (
            "Evaluated against curated benchmark NYC program bulletins in "
            "a4i_housing.rental_relief_program_bulletins. Program rules reflect "
            "structured eligibility flags (requires_open_habitability_case, "
            "residential_tenants_only) and bulletin text."
        ),
        "evidentiary_boundary": (
            "This match confirms program-level structural fit based on city 311 "
            "corroboration status and hearing urgency. It CANNOT verify individual "
            "household AMI/income, exact rent arrears, lease validity, or live "
            "municipal fund balance — the intake paralegal must verify those directly."
        ),
    }
    return result


def match_stabilization_funds(
    has_open_residential_311: bool,
    days_to_hearing: int = 3,
    hazard_summary: str = "",
    is_residential_tenant: bool = True,
) -> dict[str, Any]:
    """Evaluate all NYC stabilization funds in BigQuery against intake status and urgency.

    When `has_open_residential_311` is True, unlocks habitability-gated funds
    (`requires_open_habitability_case = TRUE`) alongside general arrears funds,
    weighted by pre-hearing urgency (`<72h` vs `<=30d`).

    When `has_open_residential_311` is False ("Silent Block"), blocks
    habitability-gated funds with explicit reasons, routes to general arrears
    funds (`requires_open_habitability_case = FALSE`), and returns a structured
    311 inspection-request and photo-evidence checklist.

    Args:
        has_open_residential_311: Whether Track 1 corroboration found at least
            one active, open residential 311 habitability complaint on the block.
        days_to_hearing: Calendar days remaining until the Housing Court hearing
            (e.g., 2 or 3 for a Monday 9:00 AM hearing from Thursday/Friday intake).
        hazard_summary: Short description of the tenant's reported hazards
            (e.g., 'no heat, ceiling water leak near electrical breaker box').
        is_residential_tenant: Whether the household is a residential tenant
            (defaults to True).

    Returns:
        Structured dictionary with routing mode, urgency tier, ranked eligible
        programs, blocked programs with reasons, optional Silent Block checklist,
        and provenance/evidentiary boundary notes.
    """
    from .bq_client import run_query

    bulletins_tbl = _table_ref("rental_relief_program_bulletins")
    sql = f"""
        SELECT
            bulletin_id,
            metro_area,
            state_code,
            service_region,
            program_name,
            administering_agency,
            funding_stream,
            effective_date,
            requires_open_habitability_case,
            residential_tenants_only,
            intake_url,
            raw_bulletin_text,
            data_provenance
        FROM {bulletins_tbl}
        ORDER BY requires_open_habitability_case DESC, bulletin_id ASC
    """
    programs = _serialize_rows(run_query(sql))
    return evaluate_stabilization_funds(
        programs=programs,
        has_open_residential_311=has_open_residential_311,
        days_to_hearing=days_to_hearing,
        hazard_summary=hazard_summary,
        is_residential_tenant=is_residential_tenant,
    )
