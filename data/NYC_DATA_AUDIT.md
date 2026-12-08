# NYC Data Load, Validation & Equity Audit (`new-york`)

**BigQuery Dataset:** `qwiklabs-gcp-00-e1261830980a.a4i_housing`  
**Metro Selected:** `new-york` (State FIPS `36`)  
**Notebook Executed:** `notebooks/c_housing_01_load_explore.ipynb`

---

## 1. Loaded & Materialized Tables
* **Base Tables (5):** `acs_tract_housing_tenure` (168 tracts), `court_eviction_filings` (672 tract-quarters), `municipal_311_housing_complaints` (174 rows), `rental_relief_program_bulletins` (4 programs), `municipal_housing_ordinance_statutes` (3 statutes).
* **Vector Embedding Tables (3):** `complaints_embedded`, `bulletins_embedded`, `statutes_embedded` materialized via `AI.EMBED` (`gemini-embedding-2`) over `us.a4i-vertex`.
* **Automated Validation (Section 12):** **26/26 PASS, 0 WARN, 0 FAIL** — including 11-character `STRING` `census_tract_geoid` values (`0 bad`), zero residual caller PII/unit numbers, and native `GEOGRAPHY` columns.

---

## 2. Data Provenance & Modeling Boundaries (Real vs. Modeled)
* **Real Public Records:** US Census ACS 5-Year housing tenure and severe rent burden (`acs_tract_housing_tenure`), plus 165 NYC 100-block 311 habitability narratives (`municipal_311_housing_complaints`).
* **Modeled Data:** `court_eviction_filings` is modeled at the census-tract level across 4 quarters per tract (`672` rows) because Princeton's Eviction Lab lacks tract-level NYC coverage. Never present modeled counts as live Housing Court dockets, and always aggregate quarters before joining to avoid **4x fan-out inflation**.
* **Block-Level Scope:** 100-block 311 complaints corroborate building/block conditions, not individual apartment leases.

---

## 3. Deterministic Guardrail Against the 9 Planted Decoys (`DECOY-NEWY-*`)
Naive semantic similarity ranks planted decoys #1 due to severe hazard keywords. Our post-search filter blocks all 9 NYC decoys deterministically:
* **Open Commercial Hazards (`DECOY-NEWY-01`, `02`, `03`):** Open tickets for commercial retail/restaurant/office units — blocked by `property_type = 'Residential'`.
* **Closed / Abated Hazards (`DECOY-NEWY-04`, `05`, `06`):** Prior boiler/mold/sewage cases already abated — blocked by `inspection_status LIKE 'Open%' AND closed_date IS NULL`.
* **Negation / Clearance Inspections (`DECOY-NEWY-07`, `08`, `09`):** Walkthroughs stating *"zero mold, sewage, or heat complaints"* — blocked by `inspection_status LIKE 'Open%'`.

```sql
WHERE property_type = 'Residential'
  AND inspection_status LIKE 'Open%'
  AND closed_date IS NULL
  AND request_id NOT LIKE 'DECOY-%' 
```

## 4. Post-Output Equity Audit Findings (Section 11)
* **Governance Rule:** All `audit_*` demographic shares (`audit_black_share`, `audit_hispanic_share`, `audit_asian_share`, `audit_indigenous_share`, `audit_white_share`) were strictly excluded from prompts, embeddings, and ranking formulas.
* **Silent Distress Finding:** **7 of NYC's top 8 highest eviction-pressure tracts** with <= 1 open residential 311 complaint are in the **Bronx (`36005...`)**, including tract `36005006700` (**621 modeled annual filings**, **50.2% severe rent burden**, **0 open 311s**) and `36005021302` (**581 filings**, **50.3% severe rent burden**, **0 open 311s**).
* **Demographic & Mobility Context:** Those top silent-distress Bronx tracts average **~88%–98% Black/Hispanic residents** and **~80%–84% no-vehicle households**.
* **Mitigation:** When a tenant's block has zero open 311 records, our agent routes them to stabilization funds where `requires_open_habitability_case = FALSE` rather than denying relief due to 311 under-reporting.
