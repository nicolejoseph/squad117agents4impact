# Data Lane Handoff: NYC Housing Stability Navigator

Squad 117 · Agents for Impact 2026 · Data lane: Ibrahim, Mahender
Project: `qwiklabs-gcp-00-e1261830980a` · Dataset: `a4i_housing` (US) · Metro: **New York**

Everything below was run and verified in BigQuery on Dec 8, 2026.

## 1. What exists in BigQuery

| Table / view | Rows | What it is | Real or modeled |
| --- | --- | --- | --- |
| `acs_tract_housing_tenure` | 168 | One row per census tract: rent burden, income, `audit_*` shares | Real (US Census ACS) |
| `court_eviction_filings` | 672 | 4 quarters per tract | **Modeled** |
| `municipal_311_housing_complaints` | 174 | 165 real 311/HPD violations + 9 planted `DECOY-*` traps | Real + 9 planted |
| `rental_relief_program_bulletins` | 4 | NYC relief funds and eligibility flags | Public policy text |
| `municipal_housing_ordinance_statutes` | 3 | NYC/NY housing laws | Public legal text |
| `complaints_embedded` | 174 | 311 complaints + `embedding` (AI.EMBED, gemini-embedding-2) | — |
| `bulletins_embedded` | 4 | Relief funds + `embedding` | — |
| `statutes_embedded` | 3 | Laws + `embedding` | — |
| `v_tract_context` | 168 | Tract context, filings summed across 4 quarters before the join (no 4x) | View, built by Mahender |

Connection: `us.a4i-vertex` (CLOUD_RESOURCE, `roles/aiplatform.user` granted).
Notebook Section 12: **26/26 checks PASS**; all `census_tract_geoid` values are 11-character strings.

## 2. Rules the agent must follow

1. **Always apply the eligibility filter after VECTOR_SEARCH:** `property_type = 'Residential' AND closed_date IS NULL`. The table keeps the 9 decoys on purpose so the agent can explain exclusions.
2. Use `top_k => 20` for complaints: `top_k` runs **before** the filter.
3. Use `options => '{"use_brute_force":true}'`. No vector index (tables are tiny).
4. Never use `audit_*` columns in prompts, ranking or embeddings.
5. Always state: a 100-block 311 match proves **block-level** conditions, not the tenant's own unit. Eviction filings are **modeled** neighborhood baselines, not court dockets.
6. Keep `census_tract_geoid` as a STRING.

## 3. SQL for the agent's custom tools

Parameters use BigQuery query-parameter syntax (`@name`).

### 3a. `corroborate_intake_311`: complaint search with exclusion reasons

`@intake_text` STRING (tenant's words). `@tract_geoid` STRING, or NULL to search the whole city.

```sql
SELECT
  base.request_id, base.block_address, base.census_tract_geoid,
  base.property_type, base.raw_complaint_type, base.inspection_status,
  ROUND(distance, 4) AS cosine_distance,
  CASE
    WHEN base.property_type != 'Residential' THEN 'EXCLUDED: not residential'
    WHEN base.closed_date IS NOT NULL THEN CONCAT('EXCLUDED: ', base.inspection_status)
    ELSE 'ELIGIBLE'
  END AS eligibility,
  base.complaint_narrative
FROM VECTOR_SEARCH(
  (SELECT * FROM `a4i_housing.complaints_embedded`
   WHERE @tract_geoid IS NULL OR census_tract_geoid = @tract_geoid),
  'embedding',
  (SELECT AI.EMBED(@intake_text,
     connection_id => 'us.a4i-vertex', endpoint => 'gemini-embedding-2').result AS query_vec),
  query_column_to_search => 'query_vec',
  top_k => 20,
  options => '{"use_brute_force":true}'
)
ORDER BY distance;
```

Only rows with `eligibility = 'ELIGIBLE'` go into the brief as evidence. EXCLUDED rows are used to explain "why did you skip that complaint?"

### 3b. `match_stabilization_funds`: fund search with the open-case rule

`@intake_text` STRING. `@has_open_case` BOOL (TRUE if 3a returned at least one ELIGIBLE row on the tenant's block/tract).

```sql
SELECT
  base.program_name, base.administering_agency,
  base.requires_open_habitability_case, base.residential_tenants_only,
  IF(base.requires_open_habitability_case AND NOT @has_open_case,
     'NOT YET: needs an open habitability case', 'CANDIDATE') AS fund_status,
  ROUND(distance, 4) AS cosine_distance,
  base.intake_url, base.raw_bulletin_text
FROM VECTOR_SEARCH(
  TABLE `a4i_housing.bulletins_embedded`, 'embedding',
  (SELECT AI.EMBED(@intake_text,
     connection_id => 'us.a4i-vertex', endpoint => 'gemini-embedding-2').result AS query_vec),
  query_column_to_search => 'query_vec',
  top_k => 4,
  options => '{"use_brute_force":true}'
)
ORDER BY distance;
```

Income limits (AMI caps) are inside `raw_bulletin_text`; Gemini should read them there.

### 3c. Statute search

```sql
SELECT base.code_citation, base.ordinance_title,
  ROUND(distance, 4) AS cosine_distance, base.raw_statute_text
FROM VECTOR_SEARCH(
  TABLE `a4i_housing.statutes_embedded`, 'embedding',
  (SELECT AI.EMBED(@intake_text,
     connection_id => 'us.a4i-vertex', endpoint => 'gemini-embedding-2').result AS query_vec),
  query_column_to_search => 'query_vec',
  top_k => 3,
  options => '{"use_brute_force":true}'
)
ORDER BY distance;
```

### 3d. Tract context

```sql
SELECT * FROM `a4i_housing.v_tract_context`
WHERE census_tract_geoid = @tract_geoid;
```

## 4. Demo locations (verified)

### Story 1: proof found
**1600 Block Metropolitan Avenue, Bronx** · tract `36005021001`
Intake text tested: "water leaking through bedroom ceiling, black mold all over the bathroom"

| Rank | request_id | Result |
| --- | --- | --- |
| 1 | NYC-19350355 | ELIGIBLE: Class C, visible mold > 30 sq ft, bathroom ceiling |
| 2 | **DECOY-NEWY-03** | **EXCLUDED: not residential** (commercial ceiling collapse near electrical panel) |
| 3 | NYC-19350342 | ELIGIBLE: ceiling water leak (1500 block) |
| 4 | NYC-19350357 | ELIGIBLE: ceiling water leak (1600 block) |
| 7 | DECOY-NEWY-06 | EXCLUDED: Closed - Abated |

8 eligible open violations on the 1500–1600 blocks. **Demo moment:** the AI ranked a commercial decoy #2, above a real leak; the filter removed it.

Expected funds: NYC Local Law 136 Right to Counsel & HPD Class C Spiegel Defense; Emergency Repair Program Tenant Stabilization & Escrow Clinic (both CANDIDATE with proof).
Top statute: NY Social Services Law § 143-b & MDL § 302-a (Spiegel Law: complete defense to nonpayment eviction when hazardous violations persist).

### Story 2: no proof (silent distress)
**Bronx tract `36005019700`** (no 311 block address on record; pass the tract ID)
Intake text tested: "boiler broken, apartment freezing for two weeks, no heat"

Only result: DECOY-NEWY-04 → **EXCLUDED: Closed - Abated**. Zero eligible evidence.

Fund result with `has_open_case = FALSE`:

| Fund | Status |
| --- | --- |
| Emergency Repair Program Tenant Stabilization & Escrow Clinic | NOT YET: needs an open habitability case |
| NYC Local Law 136 Right to Counsel & HPD Class C Spiegel Defense | NOT YET: needs an open habitability case |
| NYC HRA Emergency Assistance (One Shot Deal) | CANDIDATE |
| CityFHEPS Prevention & Housing Court Arrears Pathway | CANDIDATE |

The agent should route this tenant to One Shot Deal + CityFHEPS and draft a 311 inspection-request checklist.

## 5. Verification results (for the story lane and deck)

- **Decoy filter:** all 9 decoys excluded (3 not residential, 3 Closed - Abated, 3 Closed - No Violation); all 165 real open complaints kept; **0 decoys pass the filter**.
- **Keyword search fails** (notebook Section 2): a "no heat | mold" keyword search found 14 complaints, 6 of them ineligible, and missed 38 real open hazards.
- **4x trap** (notebook Section 5): joining filings directly to complaints turns 174 rows into 696. `v_tract_context` sums the 4 quarters first.
- **Validation:** notebook Section 12, 26/26 PASS.
- **Equity Audit:** see section 6.

## 6. Equity Audit

Open-311 qualified = at least 1 open residential 311 complaint. Silent high-burden = 0 open complaints and severe rent burden at or above the city median (about 24%). Averages are per tract, not population-weighted.

| Group | Tracts | Severe rent burden % | Filings per 1,000 renters | No vehicle % | Black % | Hispanic % | Asian % | White % |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Open-311 qualified | 38 | 29.0 | 140.5 | 71.7 | 28.6 | 55.4 | 5.1 | 8.5 |
| Silent high-burden | 58 | 33.1 | 129.3 | 70.4 | 24.9 | 40.1 | 16.4 | 16.2 |
| Whole city | 168 | 25.7 | 108.4 | 71.1 | 22.2 | 37.4 | 12.6 | 24.8 |

- 130 of 168 tracts (77%) have no open 311 complaint, so 311 proof can only reach 38 tracts.
- Silent high-burden tracts are more rent-burdened (33.1%) than tracts with proof (29.0%).
- Silent high-burden tracts have about 3x the Asian share of proof tracts (16.4% vs 5.1%). This fits a language-access or fear-of-retaliation explanation; the data cannot prove the cause.
- Response: when there is no proof, the agent routes to the two funds that do not need an open case and offers a 311 filing checklist.
- `audit_*` columns are used only here, never in search, filtering, fund matching or prompts.

SQL for this audit:

```sql
WITH city AS (
  SELECT APPROX_QUANTILES(severe_rent_burden_pct, 2)[OFFSET(1)] AS med
  FROM `a4i_housing.v_tract_context`
),
g AS (
  SELECT t.census_tract_geoid,
    CASE WHEN t.open_residential_311_count >= 1 THEN 'Open-311 qualified'
         WHEN t.severe_rent_burden_pct >= city.med THEN 'Silent high-burden'
         ELSE 'Other' END AS grp
  FROM `a4i_housing.v_tract_context` AS t CROSS JOIN city
  UNION ALL
  SELECT census_tract_geoid, 'Whole city' FROM `a4i_housing.v_tract_context`
)
SELECT g.grp, COUNT(1) AS tracts,
  ROUND(AVG(t.severe_rent_burden_pct), 1) AS severe_burden_pct,
  ROUND(AVG(SAFE_DIVIDE(t.annual_filings_total, t.renter_occupied_units / 1000)), 1) AS filings_per_1k,
  ROUND(AVG(a.no_vehicle_rate) / 0.01, 1) AS no_vehicle_pct,
  ROUND(AVG(a.audit_black_share) / 0.01, 1) AS black_pct,
  ROUND(AVG(a.audit_hispanic_share) / 0.01, 1) AS hispanic_pct,
  ROUND(AVG(a.audit_asian_share) / 0.01, 1) AS asian_pct,
  ROUND(AVG(a.audit_white_share) / 0.01, 1) AS white_pct
FROM g
JOIN `a4i_housing.v_tract_context` AS t USING (census_tract_geoid)
JOIN `a4i_housing.acs_tract_housing_tenure` AS a USING (census_tract_geoid)
GROUP BY g.grp
ORDER BY g.grp;
```

## 7. v_tract_context SQL

```sql
CREATE OR REPLACE VIEW `a4i_housing.v_tract_context` AS
WITH annual_filings AS (
  SELECT census_tract_geoid,
    SUM(nonpayment_filings_count + holdover_or_no_fault_filings_count) AS annual_filings_total,
    SUM(default_judgments_count) AS annual_defaults_total,
    ROUND(AVG(median_claimed_arrears_usd), 0) AS avg_claimed_arrears_usd
  FROM `a4i_housing.court_eviction_filings`
  GROUP BY census_tract_geoid
),
open_res_311 AS (
  SELECT census_tract_geoid, COUNT(1) AS open_residential_311_count
  FROM `a4i_housing.municipal_311_housing_complaints`
  WHERE property_type = 'Residential' AND closed_date IS NULL
  GROUP BY census_tract_geoid
)
SELECT a.census_tract_geoid, a.county_name, a.renter_occupied_units,
  ROUND(SAFE_DIVIDE(a.renter_hh_rent_50_pct_plus_count, a.renter_occupied_units / 100), 1) AS severe_rent_burden_pct,
  a.median_gross_rent, a.median_household_income, a.poverty_rate, a.no_vehicle_rate,
  COALESCE(f.annual_filings_total, 0) AS annual_filings_total,
  COALESCE(f.annual_defaults_total, 0) AS annual_defaults_total,
  f.avg_claimed_arrears_usd,
  COALESCE(c.open_residential_311_count, 0) AS open_residential_311_count
FROM `a4i_housing.acs_tract_housing_tenure` AS a
LEFT JOIN annual_filings AS f USING (census_tract_geoid)
LEFT JOIN open_res_311 AS c USING (census_tract_geoid);
```

## 8. Embedding SQL (already run)

```sql
CREATE OR REPLACE TABLE `a4i_housing.complaints_embedded` AS
SELECT request_id, state_code, metro_area, census_tract_geoid, block_address,
  property_type, raw_complaint_type, inspection_status, closed_date, complaint_narrative,
  embedded.result AS embedding
FROM (SELECT *, AI.EMBED(complaint_narrative, connection_id => 'us.a4i-vertex',
        endpoint => 'gemini-embedding-2') AS embedded
      FROM `a4i_housing.municipal_311_housing_complaints`)
WHERE embedded.status = '';

CREATE OR REPLACE TABLE `a4i_housing.bulletins_embedded` AS
SELECT * EXCEPT(embedded), embedded.result AS embedding
FROM (SELECT *, AI.EMBED(raw_bulletin_text, connection_id => 'us.a4i-vertex',
        endpoint => 'gemini-embedding-2') AS embedded
      FROM `a4i_housing.rental_relief_program_bulletins`)
WHERE embedded.status = '';

CREATE OR REPLACE TABLE `a4i_housing.statutes_embedded` AS
SELECT * EXCEPT(embedded), embedded.result AS embedding
FROM (SELECT *, AI.EMBED(raw_statute_text, connection_id => 'us.a4i-vertex',
        endpoint => 'gemini-embedding-2') AS embedded
      FROM `a4i_housing.municipal_housing_ordinance_statutes`)
WHERE embedded.status = '';
```
