
"""Custom BigQuery tools for Track 1: 311 habitability evidence & corroboration."""

from __future__ import annotations

import os
from typing import Any

from google.cloud import bigquery

from .bq_client import get_table_id, run_query

BQ_CONNECTION_ID = (
    os.getenv("A4I_BQ_CONNECTION")
    or os.getenv("A4I_VERTEX_CONNECTION")
    or "us.a4i-vertex"
)
EMBEDDING_ENDPOINT = os.getenv("A4I_EMBEDDING_ENDPOINT", "gemini-embedding-2")


def _table_ref(table_name: str) -> str:
    """Return a backtick-quoted fully qualified BigQuery table reference."""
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

# Map common NYC borough names to ACS county_name values in acs_tract_housing_tenure.
BOROUGH_TO_COUNTY: dict[str, str] = {
    "bronx": "Bronx County",
    "the bronx": "Bronx County",
    "bronx county": "Bronx County",
    "manhattan": "New York County",
    "new york county": "New York County",
    "brooklyn": "Kings County",
    "kings": "Kings County",
    "kings county": "Kings County",
    "queens": "Queens County",
    "queens county": "Queens County",
    "staten island": "Richmond County",
    "richmond": "Richmond County",
    "richmond county": "Richmond County",
}


def _resolve_location(location: str) -> tuple[str | None, str | None]:
    """Resolve a user location into (exact_county_name, free_text_pattern)."""
    cleaned = (location or "").strip()
    if not cleaned:
        return None, None
    mapped_county = BOROUGH_TO_COUNTY.get(cleaned.lower())
    if mapped_county:
        return mapped_county, None
    return None, cleaned


def _exclusion_reason(row: dict[str, Any]) -> str | None:
    """Return a human-readable exclusion reason if a 311 record is ineligible."""
    reasons: list[str] = []
    if row.get("property_type") != "Residential":
        reasons.append(f"non-residential property ({row.get('property_type')})")
    if row.get("closed_date") is not None:
        reasons.append(
            f"closed case ({row.get('inspection_status')}, closed {row.get('closed_date')})"
        )
    if not reasons:
        return None
    reason_text = "; ".join(reasons)
    if str(row.get("request_id", "")).startswith("DECOY-"):
        reason_text += " [Planted Decoy Case]"
    return reason_text


def count_open_311_complaints(location: str = "") -> dict[str, Any]:
    """Count open residential 311 housing complaints in a borough, block, or tract.

    Enforces the core habitability eligibility rule (property_type = 'Residential'
    AND closed_date IS NULL) and reports how many commercial, closed, or planted
    decoy complaints were excluded.

    Args:
        location: Optional NYC borough/county name (e.g. 'Bronx', 'Brooklyn',
            'Manhattan', 'Queens'), street/block keyword, or 11-digit census
            tract GEOID. Leave empty for the entire loaded metro.

    Returns:
        Structured counts of open residential 311 complaints, excluded records,
        top complaint types, sample open 100-block records, and provenance notes.
    """
    county_name, free_text = _resolve_location(location)

    where_clauses = ["1 = 1"]
    params: list[bigquery.ScalarQueryParameter] = []

    if county_name:
        where_clauses.append("LOWER(a.county_name) = LOWER(@county_name)")
        params.append(bigquery.ScalarQueryParameter("county_name", "STRING", county_name))
    elif free_text:
        where_clauses.append(
            "("
            "LOWER(a.county_name) LIKE CONCAT('%', LOWER(@loc), '%') "
            "OR LOWER(c.block_address) LIKE CONCAT('%', LOWER(@loc), '%') "
            "OR c.census_tract_geoid = @loc"
            ")"
        )
        params.append(bigquery.ScalarQueryParameter("loc", "STRING", free_text))

    where_sql = " AND ".join(where_clauses)
    complaints_tbl = _table_ref("municipal_311_housing_complaints")
    tenure_tbl = _table_ref("acs_tract_housing_tenure")

    summary_sql = f"""
        SELECT
            COUNT(*) AS total_records,
            COUNTIF(c.property_type = 'Residential' AND c.closed_date IS NULL)
                AS open_residential_count,
            COUNTIF(c.property_type != 'Residential') AS excluded_non_residential_count,
            COUNTIF(c.property_type = 'Residential' AND c.closed_date IS NOT NULL)
                AS excluded_closed_residential_count,
            COUNTIF(c.request_id LIKE 'DECOY-%') AS excluded_decoy_count,
            ARRAY_AGG(DISTINCT c.data_provenance IGNORE NULLS) AS complaint_provenance,
            ARRAY_AGG(DISTINCT a.data_provenance IGNORE NULLS) AS tenure_provenance
        FROM {complaints_tbl} AS c
        LEFT JOIN {tenure_tbl} AS a
            USING (census_tract_geoid)
        WHERE {where_sql}
    """
    summary = _serialize_rows(run_query(summary_sql, parameters=params))[0]

    breakdown_sql = f"""
        SELECT
            c.raw_complaint_type,
            COUNT(*) AS open_count
        FROM {complaints_tbl} AS c
        LEFT JOIN {tenure_tbl} AS a
            USING (census_tract_geoid)
        WHERE {where_sql}
          AND c.property_type = 'Residential'
          AND c.closed_date IS NULL
        GROUP BY c.raw_complaint_type
        ORDER BY open_count DESC
        LIMIT 8
    """
    top_types = _serialize_rows(run_query(breakdown_sql, parameters=params))

    samples_sql = f"""
        SELECT
            c.request_id,
            c.block_address,
            a.county_name,
            c.census_tract_geoid,
            c.raw_complaint_type,
            c.inspection_status,
            c.created_date
        FROM {complaints_tbl} AS c
        LEFT JOIN {tenure_tbl} AS a
            USING (census_tract_geoid)
        WHERE {where_sql}
          AND c.property_type = 'Residential'
          AND c.closed_date IS NULL
        ORDER BY c.created_date DESC
        LIMIT 5
    """
    sample_open_cases = _serialize_rows(run_query(samples_sql, parameters=params))

    return {
        "location_query": location or "All loaded metro areas",
        "resolved_filter": county_name or free_text or "Metro-wide (New York)",
        "open_residential_311_count": summary["open_residential_count"],
        "total_311_records_in_area": summary["total_records"],
        "excluded_summary": {
            "total_excluded_count": (
                summary["total_records"] - summary["open_residential_count"]
            ),
            "non_residential_count": summary["excluded_non_residential_count"],
            "closed_residential_count": summary["excluded_closed_residential_count"],
            "of_which_planted_decoys": summary["excluded_decoy_count"],
        },
        "top_open_complaint_types": top_types,
        "sample_open_residential_cases": sample_open_cases,
        "sources": {
            "tool_used": "count_open_311_complaints",
            "method": "BigQuery parameterized SQL",
            "tables_queried": [
                get_table_id("municipal_311_housing_complaints"),
                get_table_id("acs_tract_housing_tenure"),
            ],
            "data_provenance": {
                "municipal_311_housing_complaints": summary.get("complaint_provenance", []),
                "acs_tract_housing_tenure": summary.get("tenure_provenance", []),
            },
        },
        "provenance_note": (
            "Real public 100-block municipal 311 records joined by 11-character "
            "census_tract_geoid. Filtered to property_type = 'Residential' AND "
            "closed_date IS NULL. Block-level records corroborate neighborhood/block "
            "conditions, not individual apartment unit inspections."
        ),
    }


def search_habitability_evidence(
    hazard_description: str,
    location: str = "",
    top_k: int = 15,
) -> dict[str, Any]:
    """Run BigQuery AI.EMBED + VECTOR_SEARCH over 311 narratives with decoy post-filtering.

    Retrieves semantically similar 311 complaints using BigQuery Vector Search,
    applies hard eligibility filtering (property_type = 'Residential' AND
    closed_date IS NULL), and returns both eligible corroborating matches and
    an audit list of excluded near-miss decoys/closed/commercial cases.

    Args:
        hazard_description: Everyday description of the tenant's habitability
            issue (e.g. 'radiators stone cold no heat and ceiling leak near fuse box').
        location: Optional NYC borough/county name (e.g. 'Bronx'), street/block
            keyword, or 11-digit census tract GEOID to scope results.
        top_k: Number of raw vector candidates to retrieve before post-filtering
            (default 15 so decoys do not crowd out eligible matches).

    Returns:
        Corroborating open residential 311 matches plus excluded near-miss
        candidates with explicit rejection reasons.
    """
    county_name, free_text = _resolve_location(location)
    safe_top_k = max(5, min(int(top_k), 40))

    embedded_tbl = _table_ref("complaints_embedded")
    complaints_tbl = _table_ref("municipal_311_housing_complaints")
    tenure_tbl = _table_ref("acs_tract_housing_tenure")

    params: list[bigquery.ScalarQueryParameter] = [
        bigquery.ScalarQueryParameter("query_text", "STRING", hazard_description),
    ]

    loc_filter_sql = ""
    if county_name:
        loc_filter_sql = "WHERE LOWER(a.county_name) = LOWER(@county_name)"
        params.append(bigquery.ScalarQueryParameter("county_name", "STRING", county_name))
    elif free_text:
        loc_filter_sql = (
            "WHERE LOWER(a.county_name) LIKE CONCAT('%', LOWER(@loc), '%') "
            "OR LOWER(base.block_address) LIKE CONCAT('%', LOWER(@loc), '%') "
            "OR base.census_tract_geoid = @loc"
        )
        params.append(bigquery.ScalarQueryParameter("loc", "STRING", free_text))

    # Fetch extra candidates when scoping to a location so top_k post-filtering still finds matches.
    search_k = safe_top_k if not loc_filter_sql else max(safe_top_k * 2, 30)

    sql = f"""
        SELECT
            base.request_id,
            base.block_address,
            a.county_name,
            base.census_tract_geoid,
            base.property_type,
            base.raw_complaint_type,
            base.inspection_status,
            base.closed_date,
            ROUND(distance, 4) AS cosine_distance,
            base.complaint_narrative,
            m.data_provenance AS complaint_provenance,
            a.data_provenance AS tenure_provenance
        FROM VECTOR_SEARCH(
            TABLE {embedded_tbl},
            'embedding',
            (
                SELECT AI.EMBED(
                    @query_text,
                    connection_id => '{BQ_CONNECTION_ID}',
                    endpoint => '{EMBEDDING_ENDPOINT}'
                ).result AS query_vec
            ),
            query_column_to_search => 'query_vec',
            top_k => {search_k},
            options => '{{"use_brute_force":true}}'
        )
        LEFT JOIN {complaints_tbl} AS m
            ON base.request_id = m.request_id
        LEFT JOIN {tenure_tbl} AS a
            ON base.census_tract_geoid = a.census_tract_geoid
        {loc_filter_sql}
        ORDER BY distance ASC
    """
    candidates = _serialize_rows(run_query(sql, parameters=params))

    corroborated: list[dict[str, Any]] = []
    excluded: list[dict[str, Any]] = []
    complaint_provenances: set[str] = set()
    tenure_provenances: set[str] = set()

    for row in candidates:
        if row.get("complaint_provenance"):
            complaint_provenances.add(row["complaint_provenance"])
        if row.get("tenure_provenance"):
            tenure_provenances.add(row["tenure_provenance"])
        reason = _exclusion_reason(row)
        if reason is None:
            corroborated.append(row)
        else:
            excluded.append(
                {
                    "request_id": row["request_id"],
                    "block_address": row["block_address"],
                    "county_name": row.get("county_name"),
                    "property_type": row["property_type"],
                    "inspection_status": row["inspection_status"],
                    "closed_date": row["closed_date"],
                    "cosine_distance": row["cosine_distance"],
                    "exclusion_reason": reason,
                }
            )

    return {
        "hazard_query": hazard_description,
        "location_filter": county_name or free_text or "Metro-wide (New York)",
        "corroborated_open_residential_matches": corroborated[:8],
        "corroborated_count": len(corroborated),
        "excluded_near_miss_candidates": excluded[:8],
        "excluded_count": len(excluded),
        "sources": {
            "tool_used": "search_habitability_evidence",
            "method": f"BigQuery AI.EMBED ({EMBEDDING_ENDPOINT}) + VECTOR_SEARCH (brute force)",
            "tables_queried": [
                get_table_id("complaints_embedded"),
                get_table_id("municipal_311_housing_complaints"),
                get_table_id("acs_tract_housing_tenure"),
            ],
            "data_provenance": {
                "municipal_311_housing_complaints": sorted(complaint_provenances),
                "acs_tract_housing_tenure": sorted(tenure_provenances),
            },
        },
        "provenance_note": (
            "Semantic matches retrieved via BigQuery AI.EMBED + VECTOR_SEARCH over "
            "a4i_housing.complaints_embedded and post-filtered strictly to "
            "property_type = 'Residential' AND closed_date IS NULL. "
            "100-block records corroborate building/block conditions, not unit-level leases."
        ),
    }
