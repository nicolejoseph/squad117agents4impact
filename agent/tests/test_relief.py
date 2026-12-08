"""Tests for Track 2 stabilization fund matching (`relief_tools.py`).

Run offline unit tests (no GCP credentials required):
    python3 agent/tests/test_relief.py

Run live BigQuery smoke test (requires ADC + GOOGLE_CLOUD_PROJECT):
    python3 agent/tests/test_relief.py --live
"""

from __future__ import annotations

import importlib.util
import json
import sys
import unittest
from pathlib import Path

AGENT_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = AGENT_DIR.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))


def _load_relief_tools():
    """Load relief_tools cleanly, even in environments without google-adk installed."""
    try:
        from agent.tools import relief_tools  # type: ignore

        return relief_tools
    except ModuleNotFoundError:
        spec = importlib.util.spec_from_file_location(
            "relief_tools",
            AGENT_DIR / "tools" / "relief_tools.py",
        )
        assert spec and spec.loader
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        return mod


_relief_tools = _load_relief_tools()
evaluate_stabilization_funds = _relief_tools.evaluate_stabilization_funds
match_stabilization_funds = _relief_tools.match_stabilization_funds

SAMPLE_NYC_PROGRAMS = [
    {
        "bulletin_id": "NY-REL-01",
        "metro_area": "New York",
        "state_code": "NY",
        "service_region": "New York City (Five Boroughs)",
        "program_name": "NYC Emergency One-Shot Deal Arrears Grant",
        "administering_agency": "NYC Human Resources Administration (HRA)",
        "funding_stream": "Emergency Cash Assistance",
        "effective_date": "2026-01-01",
        "requires_open_habitability_case": False,
        "residential_tenants_only": True,
        "intake_url": "https://access.nyc.gov/programs/one-shot-deal/",
        "raw_bulletin_text": "Emergency one-shot rent arrears assistance for residential tenants facing imminent eviction.",
        "data_provenance": "[Curated Benchmark]",
    },
    {
        "bulletin_id": "NY-REL-02",
        "metro_area": "New York",
        "state_code": "NY",
        "service_region": "New York City (Five Boroughs)",
        "program_name": "NYC General Rental Stabilization Bridge Fund",
        "administering_agency": "NYC Dept. of Social Services",
        "funding_stream": "Municipal Stabilization Pool",
        "effective_date": "2026-01-01",
        "requires_open_habitability_case": False,
        "residential_tenants_only": True,
        "intake_url": "https://www.nyc.gov/site/hra/help/rental-assistance.page",
        "raw_bulletin_text": "General rent arrears bridge funding within the 30-day relief cycle for income-eligible households.",
        "data_provenance": "[Curated Benchmark]",
    },
    {
        "bulletin_id": "NY-REL-03",
        "metro_area": "New York",
        "state_code": "NY",
        "service_region": "New York City (Five Boroughs)",
        "program_name": "HPD Emergency Habitability Relocation & Stabilization Fund",
        "administering_agency": "NYC Dept. of Housing Preservation and Development (HPD)",
        "funding_stream": "Code-Enforcement Revolving Fund",
        "effective_date": "2026-01-01",
        "requires_open_habitability_case": True,
        "residential_tenants_only": True,
        "intake_url": "https://www.nyc.gov/site/hpd/",
        "raw_bulletin_text": "Expedited emergency stabilization grant for residential tenants with active open 311 heat, water, or electrical hazards.",
        "data_provenance": "[Curated Benchmark]",
    },
    {
        "bulletin_id": "NY-REL-04",
        "metro_area": "New York",
        "state_code": "NY",
        "service_region": "New York City (Five Boroughs)",
        "program_name": "NYC Habitability Defense Escrow & Repair Grant",
        "administering_agency": "NYC Office of Civil Justice",
        "funding_stream": "Tenant Protection Fund",
        "effective_date": "2026-01-01",
        "requires_open_habitability_case": True,
        "residential_tenants_only": True,
        "intake_url": "https://www.nyc.gov/site/hra/help/legal-services-for-tenants.page",
        "raw_bulletin_text": "Supports residential tenants with corroborated open code violations defending against nonpayment petitions.",
        "data_provenance": "[Curated Benchmark]",
    },
]


class TestStabilizationFundMatching(unittest.TestCase):
    def test_corroborated_critical_urgency_unlocks_habitability_funds(self) -> None:
        result = evaluate_stabilization_funds(
            programs=SAMPLE_NYC_PROGRAMS,
            has_open_residential_311=True,
            days_to_hearing=2,
            hazard_summary="no heat and ceiling leak near electrical breaker box",
        )

        self.assertEqual(result["routing_mode"], "HABITABILITY_UNLOCKED")
        self.assertEqual(result["urgency"]["tier"], "CRITICAL (<72h)")
        self.assertEqual(result["eligible_program_count"], 4)
        self.assertEqual(result["blocked_program_count"], 0)
        self.assertIsNone(result["silent_block_checklist"])

        # Top-ranked fund should be the expedited habitability-gated fund.
        top_program = result["eligible_programs"][0]
        self.assertEqual(top_program["bulletin_id"], "NY-REL-03")
        self.assertTrue(top_program["requires_open_habitability_case"])

    def test_corroborated_standard_urgency_30d(self) -> None:
        result = evaluate_stabilization_funds(
            programs=SAMPLE_NYC_PROGRAMS,
            has_open_residential_311=True,
            days_to_hearing=21,
            hazard_summary="chronic mold and leaking pipe",
        )

        self.assertEqual(result["routing_mode"], "HABITABILITY_UNLOCKED")
        self.assertEqual(result["urgency"]["tier"], "STANDARD (<=30d)")
        self.assertEqual(result["eligible_program_count"], 4)

    def test_silent_block_blocks_habitability_funds_and_returns_checklist(self) -> None:
        result = evaluate_stabilization_funds(
            programs=SAMPLE_NYC_PROGRAMS,
            has_open_residential_311=False,
            days_to_hearing=2,
            hazard_summary="no heat, water dripping near electrical fuse box",
        )

        self.assertEqual(result["routing_mode"], "SILENT_BLOCK")
        self.assertEqual(result["eligible_program_count"], 2)
        self.assertEqual(result["blocked_program_count"], 2)

        # Eligible programs must all be general arrears (requires_open_habitability_case == False).
        for prog in result["eligible_programs"]:
            self.assertFalse(prog["requires_open_habitability_case"])

        # Blocked programs must explain why they were blocked.
        for prog in result["blocked_programs"]:
            self.assertTrue(prog["requires_open_habitability_case"])
            self.assertIn("requires_open_habitability_case = TRUE", prog["blocked_reason"])

        # Silent Block checklist must include 311 steps and hazard-tailored photo items.
        checklist = result["silent_block_checklist"]
        self.assertIsNotNone(checklist)
        self.assertGreaterEqual(len(checklist["nyc_311_inspection_steps"]), 3)
        photos_joined = " ".join(checklist["photo_and_document_checklist"]).lower()
        self.assertIn("thermometer", photos_joined)
        self.assertIn("breaker box", photos_joined)

    def test_non_residential_tenant_blocked_from_residential_funds(self) -> None:
        result = evaluate_stabilization_funds(
            programs=SAMPLE_NYC_PROGRAMS,
            has_open_residential_311=True,
            days_to_hearing=3,
            hazard_summary="warehouse heater off",
            is_residential_tenant=False,
        )

        self.assertEqual(result["eligible_program_count"], 0)
        self.assertEqual(result["blocked_program_count"], 4)


def run_live_smoke_test() -> None:
    print("=== Live BigQuery Test 1: Corroborated (<72h) ===")
    res_open = match_stabilization_funds(
        has_open_residential_311=True,
        days_to_hearing=2,
        hazard_summary="no heat and water leak near electrical panel",
    )
    print(json.dumps(res_open, indent=2))

    print("\n=== Live BigQuery Test 2: Silent Block (<72h) ===")
    res_silent = match_stabilization_funds(
        has_open_residential_311=False,
        days_to_hearing=2,
        hazard_summary="no heat and water leak near electrical panel",
    )
    print(json.dumps(res_silent, indent=2))


if __name__ == "__main__":
    if "--live" in sys.argv:
        run_live_smoke_test()
    else:
        unittest.main()
