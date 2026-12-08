# Data Lane: NYC Housing Stability Navigator

**Squad 117 · Agents for Impact 2026 · Affordable Housing Stability**
Data lane: Ibrahim, Mahender · Metro: **New York City**

Three capabilities on one data layer: **intake corroboration** (prove the hazard from city records), **relief routing** (match the funds that proof unlocks, and the ones that need no proof), and **outreach planning** (decide where to door-knock before next quarter's filings land; an extension, with the data layer built and verified and the agent tool still being integrated).

**Vector search proposes. Deterministic rules decide.** A paralegal types what the tenant said; BigQuery finds the city records that mean the same thing, throws out every record that cannot legally count as evidence, and tells the agent which relief funds that evidence unlocks.

### What this data layer delivers

| | Result | Proof |
| --- | --- | --- |
| **0 of 9 traps reach a brief** | Semantic search ranked a commercial decoy **#2** for our Story 1 tenant, above a real ceiling leak. The eligibility rule removed it and recorded why. All 9 planted decoys are excluded; all 165 real open complaints are kept | [§7](#7-verified-demo-cases-acceptance-tests), [§8](#8-verification-results) |
| **Almost 2x the evidence of keyword search** | Keywords: 8 usable records, 6 traps (43% of results). Our pipeline: **15 usable records, 0 traps** | [§8](#8-verification-results) |
| **74% of the most burdened households have no 311 record** | 81,251 of 110,368 severely rent-burdened NYC households live in tracts with zero open 311 complaints. A 311-only rule would miss them, so the navigator routes them to funds that need no proof and helps them file | [§9](#9-equity-audit) |
| **Proof unlocks money** | One flag, `has_open_case`, links intake corroboration to relief routing. Tested both ways: with proof, 4 funds; without, the 2 habitability-gated funds are blocked and 2 stay open | [§5](#5-tool-contracts), [§7](#7-verified-demo-cases-acceptance-tests) |
| **Works in Spanish** | A Spanish intake returned the same top-7 records in the same order as English, with decoys still excluded | [§8](#8-verification-results) |
| **No silent data errors** | 26/26 validation checks pass. Filings summed per tract before joining (a direct join turns 174 rows into 696). Every tract ID keeps its 11 characters | [§8](#8-verification-results) |
| **States what it cannot prove** | A 311 match proves the block, not the unit. Eviction counts are modeled. No 311 record does not mean no hazard | [§11](#11-what-the-data-cannot-prove) |
| **Outreach that does not punish silence** *(extension, in progress)* | All 168 tracts ranked for next-quarter door-knocking by rent burden and filing pressure only. 12 of the top 20 have no open 311 complaint, so a 311-driven plan would have missed most of them | [§14](#14-outreach-planning) |
| **Every number reproduces** | Each figure in this guide regenerates from the numbered files in `sql/`, with expected results written in each file | [§12](#12-reproduce-from-scratch) |

Two verified demo cases are ready to run end to end: **1600 Block Metropolitan Ave, Bronx** (8 open violations corroborated, Spiegel Law defense, all 4 funds) and **Bronx tract 36005019700** (43.4% severe rent burden, zero valid 311 proof, routed to One Shot Deal and CityFHEPS).

All numbers come from our team's BigQuery project (`qwiklabs-gcp-00-e1261830980a`, dataset `a4i_housing`) on December 8, 2026.

---

## Contents

1. [At a glance](#1-at-a-glance)
2. [Quick start for the agent lane](#2-quick-start-for-the-agent-lane)
3. [How the pipeline works](#3-how-the-pipeline-works)
4. [What is in BigQuery](#4-what-is-in-bigquery)
5. [Tool contracts](#5-tool-contracts)
6. [Mapping to the Tenant Stabilization Brief](#6-mapping-to-the-tenant-stabilization-brief)
7. [Verified demo cases (acceptance tests)](#7-verified-demo-cases-acceptance-tests)
8. [Verification results](#8-verification-results)
9. [Equity Audit](#9-equity-audit)
10. [Design decisions and why](#10-design-decisions-and-why)
11. [What the data cannot prove](#11-what-the-data-cannot-prove)
12. [Reproduce from scratch](#12-reproduce-from-scratch)
13. [Files](#13-files)
14. [Outreach planning (extension)](#14-outreach-planning)

---

## 1. At a glance

| | |
| --- | --- |
| Validation | Notebook Section 12: **26 / 26 checks pass**. Every `census_tract_geoid` is an 11-character string |
| Semantic search | `AI.EMBED` (gemini-embedding-2) + `VECTOR_SEARCH` over 311 complaints, relief funds and statutes |
| Decoy resilience | **9 / 9** planted decoys excluded, each for the correct reason. **0** pass the filter. **165 / 165** real open complaints kept |
| Keyword baseline | A `no heat \| mold` keyword search finds 14 complaints, **6 of them decoys**, and **misses 38** real open hazards. Vector search + filter returns 15 usable records and 0 decoys |
| Spanish intake | Same top-7 ranking as English within the tenant's tract; decoys still excluded |
| Fan-out safety | Filings summed across 4 quarters before any join. A direct join inflates 174 complaint rows to 696 |
| Fund rule | Tested both ways: with proof all 4 funds are candidates; without proof the 2 habitability-gated funds are blocked |
| Equity Audit | **130 of 168 tracts** have no open residential 311 complaint. **81,251 of 110,368** severely rent-burdened households (74%) live in those tracts |
| Outreach planning *(extension)* | 168 tracts ranked without 311 input; independent recompute from raw tables gives **0 mismatches**; filing totals match the source exactly (**45,471**) |

---

## 2. Quick start for the agent lane

**Tables to use:** `complaints_embedded`, `bulletins_embedded`, `statutes_embedded`, `v_tract_context`, `v_fund_rules`, `v_outreach_priority`.
**Queries:** `sql/03_agent_tool_queries.sql`, `sql/08_fund_rules.sql` and `sql/07_outreach_planning.sql` (parameterized, ready to wrap in tools). Every tool query starts with a `-- name:` line, so code loads it by name, not by position.

Minimal Python pattern for a custom tool:

```python
from google.cloud import bigquery

client = bigquery.Client(project="qwiklabs-gcp-00-e1261830980a")

def load_queries(path: str) -> dict:
    """Load every '-- name: <query>' block from a SQL file, keyed by name."""
    text = open(path).read()
    queries = {}
    for chunk in text.split("-- name: ")[1:]:
        name, body = chunk.split("\n", 1)
        queries[name.strip()] = body.split("\n-- ---")[0].strip().rstrip(";")
    return queries

QUERIES = load_queries("sql/03_agent_tool_queries.sql")
# keys: complaint_search, fund_match, statute_search, tract_context
QUERIES.update(load_queries("sql/08_fund_rules.sql"))
# key: fund_eligibility (deterministic habitability + income rule)

def corroborate_intake_311(intake_text: str, tract_geoid: str | None = None) -> dict:
    job_config = bigquery.QueryJobConfig(query_parameters=[
        bigquery.ScalarQueryParameter("intake_text", "STRING", intake_text),
        bigquery.ScalarQueryParameter("tract_geoid", "STRING", tract_geoid),  # None = citywide
    ])
    rows = [dict(r) for r in client.query(QUERIES["complaint_search"], job_config=job_config, location="US").result()]
    kept = [r for r in rows if r["eligibility"] == "ELIGIBLE"]
    set_aside = [r for r in rows if r["eligibility"] != "ELIGIBLE"]
    return {"kept": kept, "set_aside": set_aside, "has_open_case": len(kept) > 0}
```

`has_open_case` from this tool is the input to `match_stabilization_funds`. That single flag is what links intake corroboration to relief routing.

**Permissions for the deployed service account** (Cloud Run or Agent Runtime). Without the third role, every search fails, because the queries call `AI.EMBED` through the `us.a4i-vertex` connection:

| Role | Why |
| --- | --- |
| BigQuery Data Viewer (`roles/bigquery.dataViewer`) | Read the tables and view |
| BigQuery Job User (`roles/bigquery.jobUser`) | Run queries |
| BigQuery Connection User (`roles/bigquery.connectionUser`) | Use `us.a4i-vertex` for `AI.EMBED` at query time |

**Rules for the system prompt:**

1. Only `ELIGIBLE` rows are evidence. Never return or cite a complaint without the eligibility filter.
2. A 311 match corroborates conditions on the **100-block**, not inside the tenant's apartment.
3. Eviction filing counts are **modeled** tract baselines, not the tenant's court docket.
4. Never use `audit_*` columns in prompts, ranking or eligibility.
5. Keep `census_tract_geoid` as a string.
6. When there is no eligible proof, do not deny help: route to funds with `requires_open_habitability_case = FALSE` and offer a 311 filing checklist.

---

## 3. How the pipeline works

```mermaid
flowchart LR
    A["Tenant intake<br/>(plain language)"] --> B["AI.EMBED<br/>gemini-embedding-2"]
    B --> C["VECTOR_SEARCH<br/>complaints_embedded<br/>top_k = 20"]
    C --> D{"Residential AND<br/>closed_date IS NULL?"}
    D -- yes --> E["ELIGIBLE<br/>evidence for the brief"]
    D -- no --> F["EXCLUDED + reason<br/>(explained, never cited)"]
    E --> G{"has_open_case"}
    F --> G
    G --> H["Fund rule<br/>bulletins_embedded"]
    B --> I["Statute search<br/>statutes_embedded"]
    J["v_tract_context<br/>(fan-out safe)"] --> K["Tenant Stabilization Brief"]
    E --> K
    H --> K
    I --> K
```

**Vector search proposes; deterministic rules decide.** Semantic similarity finds candidates that keyword search misses (a tenant's "water dripping from my ceiling" matches an inspector's "ABATE THE EVIDENCE OF A WATER LEAK AT CEILING"). Hard relational rules then decide eligibility, so a complaint that merely *sounds* relevant can never become evidence.

---

## 4. What is in BigQuery

### Source tables (loaded with the challenge loader, New York)

| Table | Grain | Rows | Provenance |
| --- | --- | --- | --- |
| `acs_tract_housing_tenure` | 1 per census tract | 168 | **Real.** US Census ACS 5-Year (B25070, B19013) |
| `court_eviction_filings` | 1 per tract per quarter | 672 | **Modeled** from county court baselines (Eviction Lab has no tract-level NYC coverage) |
| `municipal_311_housing_complaints` | 1 per 311 / HPD case | 174 | **Real** NYC open data (165), redacted to the 100-block, plus **9 planted** `DECOY-*` cases |
| `rental_relief_program_bulletins` | 1 per relief fund | 4 | Public policy text with structured eligibility flags |
| `municipal_housing_ordinance_statutes` | 1 per statute | 3 | Public statutory text |

### Built by the data lane

| Object | Type | Rows | Purpose |
| --- | --- | --- | --- |
| `complaints_embedded` | Table | 174 | Complaints + `embedding`. Keeps the 9 decoys on purpose so exclusions can be explained |
| `bulletins_embedded` | Table | 4 | Relief funds + `embedding` |
| `statutes_embedded` | Table | 3 | Statutes + `embedding` |
| `v_tract_context` | View | 168 | One row per tract: rent burden, income, poverty, vehicle access, annual filings (4 quarters summed first), open residential 311 count. No `audit_*` columns |
| `v_fund_rules` | View | 4 | Each fund's income limit, income basis and maximum award parsed from its text into columns. The source table is unchanged |
| `v_outreach_priority` | View | 168 | Next-quarter outreach ranking: rent burden and filing pressure scored 0 to 1, half-year filing change, and a Known hazards / Silent outreach type. No `audit_*` columns |

Connection: `us.a4i-vertex` (CLOUD_RESOURCE) with `roles/aiplatform.user` granted to its service account.

### NYC relief funds

| Fund | Administering agency | Requires open habitability case | Income limit | Max award |
| --- | --- | --- | --- | --- |
| NYC Local Law 136 Right to Counsel & HPD Class C Spiegel Defense | The Legal Aid Society of New York | Yes | 200% FPL | $4,000 |
| Emergency Repair Program Tenant Stabilization & Escrow Clinic | BronxWorks & RiseBoro Legal Clinic | Yes | None stated | $5,500 |
| NYC HRA Emergency Assistance (One Shot Deal) | NYC Department of Social Services | No | 200% FPL | $15,000 |
| CityFHEPS Prevention & Housing Court Arrears Pathway | NYC DSS Homebase Network | No | 200% FPL | $18,000 |

The NYC funds state income limits as a share of the Federal Poverty Level (FPL), not Area Median Income. `sql/08_fund_rules.sql` parses the limit and maximum award out of `raw_bulletin_text` into columns (`v_fund_rules`), so income eligibility is a SQL rule rather than an LLM reading of free text.

### NYC statutes

| Citation | Title |
| --- | --- |
| NY Social Services Law § 143-b & MDL § 302-a | Spiegel Law & Rent-Impairing Violation Complete Defense |
| NY RPAPL § 711(2) & RPL § 235-b | 14-Day Written Rent Demand & Warranty of Habitability |
| NYC Admin. Code § 26-1302 & § 27-2115 | Right to Counsel & Housing Maintenance Code Hazard Classes |

---

## 5. Tool contracts

### `corroborate_intake_311`

| | |
| --- | --- |
| Inputs | `intake_text` STRING; `tract_geoid` STRING or NULL |
| Query | `sql/03_agent_tool_queries.sql`, queries A (complaints), C (statutes), D (tract context) |
| Returns | `kept[]` (ELIGIBLE rows), `set_aside[]` (EXCLUDED rows with reason), `has_open_case` BOOL, top statute, tract context |
| Complaint fields | `request_id`, `block_address`, `census_tract_geoid`, `property_type`, `raw_complaint_type`, `inspection_status`, `cosine_distance`, `eligibility`, `complaint_narrative` |

### `match_stabilization_funds`

| | |
| --- | --- |
| Inputs | `intake_text` STRING; `has_open_case` BOOL; optional `household_income_pct` INT64 (household income as % of FPL, from intake) |
| Query | `sql/03_agent_tool_queries.sql`, `fund_match` (semantic ranking), and `sql/08_fund_rules.sql`, `fund_eligibility` (deterministic rule) |
| Returns | All 4 funds with `fund_status`: `CANDIDATE`, `NOT YET: needs an open habitability case`, `CHECK INCOME: limit is 200% FPL`, or `NOT ELIGIBLE: income above 200% FPL`, plus income limit, max award and `intake_url` |

Exclusion reasons the agent can show:

| `eligibility` value | Meaning |
| --- | --- |
| `ELIGIBLE` | Open, residential: valid block-level evidence |
| `EXCLUDED: not residential` | Commercial property |
| `EXCLUDED: Closed - Abated` | Already repaired and closed |
| `EXCLUDED: Closed - No Violation` | Inspected; no violation found |

---

## 6. Mapping to the Tenant Stabilization Brief

| Brief section | Source |
| --- | --- |
| Corroborating 100-block 311 records | Query A, `ELIGIBLE` rows: `request_id`, `block_address`, `raw_complaint_type`, `inspection_status`, `cosine_distance` |
| Why decoys were excluded | Query A, `EXCLUDED` rows and their reason |
| Applicable statute | Query C: `code_citation`, `ordinance_title`, `raw_statute_text` |
| Matched relief program | Query B: `program_name`, `administering_agency`, `fund_status`, `intake_url` |
| Tract context | Query D: `severe_rent_burden_pct` (real, ACS), `annual_filings_total` (modeled, 4 quarters summed) |
| Equity note | Section 9 of this guide (audit only, never per-case scoring) |
| Evidentiary boundary | Section 11 of this guide |

---

## 7. Verified demo cases (acceptance tests)

Use these to test the deployed agent end to end. Reproduce with `sql/05_demo_cases.sql`.

### Story 1: corroborated (intake corroboration + relief routing)

**1600 Block Metropolitan Avenue, Bronx** · tract `36005021001`
Intake: *"water leaking through bedroom ceiling, black mold all over the bathroom"*

| Rank | Record | Result | Distance |
| --- | --- | --- | --- |
| 1 | NYC-19350355 | ELIGIBLE · HPD Class C, visible mold over 30 sq ft, bathroom ceiling | 0.7055 |
| 2 | **DECOY-NEWY-03** | **EXCLUDED: not residential** · commercial ceiling collapse near electrical panel | 0.7245 |
| 3 | NYC-19350342 | ELIGIBLE · ceiling water leak (1500 block) | 0.7614 |
| 4 | NYC-19350357 | ELIGIBLE · ceiling water leak (1600 block) | 0.7684 |
| 5 | NYC-19350343 | ELIGIBLE · broken ceiling plaster | 0.8011 |
| 6 | NYC-19350359 | ELIGIBLE · broken ceiling and wall plaster | 0.8073 |
| 7 | DECOY-NEWY-06 | EXCLUDED: Closed - Abated · sewer backup and electrical arcing, repaired | 0.8235 |
| 8–10 | NYC-19350373, -347, -369 | ELIGIBLE · defective entrance doors | 0.91–0.94 |

Semantic similarity ranked a commercial decoy **second**, above a real leak. The eligibility rule removed it.

| Expected agent output | Value |
| --- | --- |
| Kept / set aside | 8 / 2 |
| `has_open_case` | TRUE |
| Top statute | NY SSL § 143-b & MDL § 302-a (Spiegel Law) |
| Funds | All 4 CANDIDATE; the 2 habitability funds rank closest |
| Tract context | 25.1% severe rent burden (real) · 489 annual filings (modeled) |

### Story 2: silent block (relief routing fallback)

**Bronx tract `36005019700`** (no 311 block address on record; pass the tract ID)
Intake: *"boiler broken, apartment freezing for two weeks, no heat"*

| Rank | Record | Result | Distance |
| --- | --- | --- | --- |
| 1 | DECOY-NEWY-04 | EXCLUDED: Closed - Abated · boiler replaced and verified | 0.61 |

| Expected agent output | Value |
| --- | --- |
| Kept / set aside | 0 / 1 |
| `has_open_case` | FALSE |
| Funds | Right to Counsel & Spiegel Defense: NOT YET · Emergency Repair Program: NOT YET · One Shot Deal: CANDIDATE · CityFHEPS: CANDIDATE |
| Tract context | 43.4% severe rent burden (real) · 556 annual filings (modeled) |
| Next step for tenant | 311 inspection-request checklist; apply to One Shot Deal and CityFHEPS now |

Script note: no NYC block in the data has an open heating violation and an electrical violation together. For a demo that keeps the line "radiators stone cold", **2800 Block University Avenue, Bronx** (tract `36005026702`) has an open Class C broken-radiator violation (NYC-19350242) and a "no heating outage" decoy in the same tract (DECOY-NEWY-08).

---

## 8. Verification results

All reproducible with `sql/04_verification.sql`.

**Eligibility filter across all 174 complaints**

| Eligibility | Decoys | Real complaints |
| --- | --- | --- |
| ELIGIBLE | **0** | **165** |
| EXCLUDED: Closed - Abated | 3 | 0 |
| EXCLUDED: Closed - No Violation | 3 | 0 |
| EXCLUDED: not residential | 3 | 0 |

**Keyword search vs. search by meaning**

| Method | Returned | Decoys in results | Usable evidence |
| --- | --- | --- | --- |
| Keyword search (`no heat` / `mold`, no filter) | 14 | 6 (43%) | 8 |
| Vector search, raw (top 20) | 20 | 5 (25%) | 15 |
| **Vector search + eligibility filter** | **15** | **0** | **15** |

Search by meaning finds almost twice as much usable evidence as keywords. On its own it still surfaces decoys, because they sound relevant; the eligibility filter removes all of them. The wording difference is deliberate and matches real use: keyword search only works if someone guesses the right terms (the README's `no heat` / `mold`), while vector search takes the tenant's own words (the Story 1 script "radiators stone cold for two weeks, ceiling leaking onto the kitchen fuse box"). Query V8 in `sql/04_verification.sql` also runs both methods on identical terms and an identical number of results.

**Spanish-language intake**

A Spanish intake for Story 1 ("el agua gotea del techo del cuarto y hay moho negro en todo el baño", tract `36005021001`) ranked the same records in the same order as the English intake for the top 7 results: the Class C mold violation first, and both decoys still excluded. Distances were slightly higher (0.75 vs. 0.71 for the top match). This was tested within the tenant's tract.

**Other checks**

| Check | Result |
| --- | --- |
| Decoys passing the filter | 0 |
| Notebook Section 12 validation | 26 / 26 PASS |
| `v_tract_context` rows | 168 (one per tract) |
| GEOIDs not 11 characters | 0 |
| Naive filings-to-complaints join (notebook Section 5) | 696 rows from 174 complaints (4x), avoided by pre-aggregation |
| Keyword baseline (notebook Section 2) | 14 matches, 6 ineligible, 38 real open hazards missed |
| PII scrub (notebook Section 6) | 0 residual names, plates or unit numbers |

---

## 9. Equity Audit

**Question:** a rule that requires an open 311 complaint can only help where someone called 311. Does that rule quietly skip the neighborhoods under the most pressure?

`audit_*` columns are used **only** in `sql/06_equity_audit.sql`. They never enter search, filtering, fund matching or prompts.

**Household reach by borough** (severely rent-burdened renter households, ACS B25070)

| Borough | Tracts | Severe-burden households | In tracts with an open 311 | Outside them |
| --- | --- | --- | --- | --- |
| Bronx | 42 | 32,196 | 16,554 | 15,642 |
| Brooklyn | 42 | 22,784 | 4,152 | 18,632 |
| Manhattan | 42 | 34,907 | 8,061 | 26,846 |
| Queens | 42 | 20,481 | 350 | 20,131 |
| **All NYC** | **168** | **110,368** | **29,117** | **81,251 (74%)** |

"In tracts with an open 311" is an upper bound on who a 311-only rule could reach, since proof is checked at the 100-block level.

**Tract groups** (averages per tract, not population-weighted)

| Group | Tracts | Severe rent burden % | Filings per 1,000 renters | No vehicle % | Black % | Hispanic % | Asian % | White % |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Open-311 qualified | 38 | 29.0 | 140.5 | 71.7 | 28.6 | 55.4 | 5.1 | 8.5 |
| Silent high-burden | 58 | 33.1 | 129.3 | 70.4 | 24.9 | 40.1 | 16.4 | 16.2 |
| Whole city | 168 | 25.7 | 108.4 | 71.1 | 22.2 | 37.4 | 12.6 | 24.8 |

Silent high-burden = zero open residential 311 complaints and severe rent burden at or above the city median (about 24%). Indigenous share is about 0.2% in every group.

**Findings**

1. **130 of 168 tracts (77%) have no open residential 311 complaint.** 74% of severely burdened households live in them.
2. **The silent tracts carry more rent burden** (33.1%) than the tracts with proof (29.0%). The neighborhoods under the most pressure are the least visible in city records.
3. **Queens is nearly invisible to a 311-only rule:** 350 of 20,481 severely burdened households live in a tract with an open complaint.
4. **Silent high-burden tracts have about three times the Asian share** of proof tracts (16.4% vs. 5.1%). This is consistent with language-access barriers or fear of retaliation, but the data cannot establish the cause.

**What we changed because of it:** the navigator never treats "no 311 record" as "no problem". When there is no eligible proof, it routes the household to the two funds that do not require an open case and gives the tenant a 311 filing checklist, so the habitability-gated funds can open up once an inspection is on record.

---

## 10. Design decisions and why

| Decision | Why |
| --- | --- |
| **New York City** | Largest renter base in the pack (437,111 units, 168 tracts) and only 165 open residential 311 records, which makes the under-reporting problem concrete. NYC's HPD violation classes (A/B/C) also map directly to the Spiegel Law and Right to Counsel funds in the data |
| **Embed raw narratives**, not LLM summaries | The brief cites the city's own wording. Summarizing first could introduce errors into legal evidence, and the raw text already embeds well |
| **Keep decoys in the embedded table** | The agent must be able to say *why* it set a record aside. Deleting them would hide the rule from the user and from review |
| **Filter after search, `top_k = 20`** | `top_k` is applied before the filter. With a small `top_k`, decoys can crowd out real evidence |
| **Brute-force search, no vector index** | 174 rows is far below the size where an index helps; exact search is sub-second |
| **Tract-scoped search for intake** | Evidence should come from the tenant's own area. Citywide search remains available (`tract_geoid = NULL`) |
| **`v_tract_context` as a view** | Always reflects the loaded tables, costs no storage, and makes the fan-out-safe join the default for everyone |
| **Deterministic fund rule** | Eligibility is a yes/no rule from the bulletin flags, not a model judgment, so it is explainable and testable |
| **Income limits parsed in a view** | The income limit and maximum award were only in free text. `v_fund_rules` extracts them with fixed patterns into columns, so income is checked in SQL too, without changing the five starter tables |
| **Tool queries loaded by name** | Each query carries a `-- name:` label, so the agent's code does not break if queries are reordered or comments are edited |
| **`audit_*` isolated in one file** | Demographics are measured after the fact, never used to decide who gets help |
| **No outside data added** | Every value traces back to the five licensed starter tables |

---

## 11. What the data cannot prove

- **Block, not unit.** A 311 record corroborates conditions on the 100-block. It does not prove the tenant's own apartment has the hazard. An HPD inspection of the unit is still needed.
- **Modeled filings.** `court_eviction_filings` is estimated from county court totals. It describes neighborhood pressure, not this tenant's case, and is never shown as a court record.
- **No 311 is not no hazard.** Zero open complaints usually means no one has called, not that the building is safe (see the Equity Audit).
- **Snapshot, not live.** 311 status reflects the loaded dataset, not today's city records.
- **Income needs the household.** `v_fund_rules` turns each fund's limit (200% FPL for three NYC funds) into a column, but the household's income and size still come from intake. FPL dollar thresholds are not in the starter data.
- **Correlation in the audit.** Demographic differences between tract groups are descriptive. They do not show why those tracts under-report.
- **Legal summaries.** Statute rows are summaries for triage, not legal advice. The supervising attorney makes the call.

---

## 12. Reproduce from scratch

Run from the repo root in Cloud Shell, then in BigQuery Studio.

1. **Load New York:** `bash scripts/load.sh new-york` (or the notebook with `METRO = "New York"`, then confirm Section 12 shows 26/26 PASS).
2. **Create the connection** (Cloud Shell), then wait about 60 seconds:

   ```bash
   PROJECT_ID="$(gcloud config get-value project)"
   bq mk --connection --location=US --project_id="${PROJECT_ID}" \
     --connection_type=CLOUD_RESOURCE a4i-vertex
   SA="$(bq show --format=json --connection "${PROJECT_ID}.us.a4i-vertex" \
     | python3 -c 'import sys,json; print(json.load(sys.stdin)["cloudResource"]["serviceAccountId"])')"
   gcloud projects add-iam-policy-binding "${PROJECT_ID}" \
     --member="serviceAccount:${SA}" --role="roles/aiplatform.user"
   ```

3. **Embeddings:** `sql/01_embeddings.sql` → expect 174 / 4 / 3.
4. **Tract view:** `sql/02_v_tract_context.sql` → expect 168.
5. **Verify:** `sql/04_verification.sql`.
6. **Demo cases:** `sql/05_demo_cases.sql`.
7. **Equity Audit:** `sql/06_equity_audit.sql`.
8. **Fund rules:** `sql/08_fund_rules.sql` → expect 200% FPL for three funds, none stated for the Emergency Repair Program.
9. **Outreach planning (extension):** `sql/07_outreach_planning.sql` → expect 168, then the double test DT1–DT5.

---

## 13. Files

| File | What it is |
| --- | --- |
| `data/DATA_LANE_GUIDE.md` | This guide |
| `sql/01_embeddings.sql` | Builds the three embedded tables |
| `sql/02_v_tract_context.sql` | Fan-out-safe tract context view |
| `sql/03_agent_tool_queries.sql` | Parameterized queries for the agent's custom tools |
| `sql/04_verification.sql` | Decoy, fan-out and GEOID checks |
| `sql/05_demo_cases.sql` | Story 1 and Story 2 acceptance cases |
| `sql/06_equity_audit.sql` | Post-output Equity Audit (`audit_*` is used only here and in the outreach equity query) |
| `sql/07_outreach_planning.sql` | Outreach planning (extension, in progress): next-quarter ranking by rent burden and filing pressure, known-hazard vs. silent outreach types, and a 5-part double test |
| `sql/08_fund_rules.sql` | Income limits and maximum awards parsed into a view, plus a fully deterministic fund eligibility query |
| `data/ui_demo_data_real.json` | Real values for front-end mockups and tests |
| `data/c_housing_01_NYC_run.ipynb` | Executed notebook run (26/26 validation checks), if added |

---

## 14. Outreach planning

> **Status: extension, in progress.** The data layer is built and double-tested in BigQuery (`v_outreach_priority`, results below). The `plan_outreach` agent tool is written but is being integrated by the agent lane and may not appear in the live demo. Intake corroboration and relief routing are the core of the navigator; outreach planning extends the same data to a planning use.

**User:** a city housing-navigation lead planning tenant-protection outreach.
**Question:** before next quarter's filings land, which neighborhoods should the team door-knock first, and what should they do when they get there?
**What makes it hard:** combining 4 quarters of modeled filings with real open 311 clusters without 4x join inflation or 311 reporting bias. Filings are pre-aggregated per tract, and 311 is kept out of the ranking.

**How it works** (`sql/07_outreach_planning.sql`, view `v_outreach_priority`). Pure SQL on top of `v_tract_context`, so it inherits the fan-out-safe filing totals. No embeddings.

1. **Score need on one scale.** `PERCENT_RANK()` places every tract between 0 and 1 on severe rent burden (real, ACS) and on eviction filings per 1,000 renter households (modeled).
2. **Rank.** `priority_score` is the average of the two. 311 counts are **not** used to rank, so neighborhoods that never call 311 are not pushed down the list.
3. **Choose the playbook.** Only after ranking, the open 311 count decides the type of visit:

| `outreach_type` | Condition | Action |
| --- | --- | --- |
| Known hazards | 1 or more open residential 311 complaints | Enroll tenants in habitability-gated funds now; proof is on record |
| Silent | 0 open residential 311 complaints | Help tenants document hazards and file 311 inspection requests; enroll them in arrears funds that need no open case |

4. **Show direction, without forecasting.** `filings_change_pct` compares modeled filings in the last two quarters (2026-Q1, Q2) with the first two (2025-Q3, Q4), using conditional sums so each tract stays one row. `rising_pressure` flags a rise of 10% or more. Both are context for the team, not part of the score: modeled half-year swings range from about -28% to +35%, too noisy to rank on.

**Top of the list**

| Rank | Tract | Borough | Severe rent burden | Filings per 1,000 renters | Filings change (half-year) | Type |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 36005006700 | Bronx | 50.2% | 262.2 | +14.1% (rising) | Silent |
| 2 | 36005021302 | Bronx | 50.3% | 246.8 | -21.2% | Silent |
| 3 | 36005026702 | Bronx | 48.5% | 259.4 | -13.2% | Known hazards |
| 4 | 36005033201 | Bronx | 46.4% | 236.3 | +7.1% | Silent |
| 5 | 36005019700 | Bronx | 43.4% | 231.4 | -20.6% | Silent |

- **The #1 tract is Silent and its filings are rising** (+14.1% half-year over half-year): no 311 record, the highest combined pressure, and getting worse.
- **12 of the top 20 tracts are Silent.** An outreach plan driven by 311 volume would have skipped most of the highest-pressure neighborhoods.
- **The three capabilities connect.** Rank 5 is the Story 2 tenant's tract; rank 3 holds the open radiator violation on the 2800 Block of University Avenue.
- **The top 20 average 41.8% severe rent burden and 202.7 filings per 1,000 renters,** against 25.7% and 108.4 citywide.
- **6 of the top 20 show rising pressure** (filings up 10% or more), against 40 of 168 citywide.
- **17 of the top 20 are in the Bronx,** where both pressures are highest. `plan_outreach` takes a borough filter so each borough can be planned on its own list.
- Filings are modeled, so the ranking describes neighborhood pressure, not individual court cases.

**Agent tool: `plan_outreach`**

| | |
| --- | --- |
| Inputs | `county` STRING (`Bronx County`, `Kings County`, `New York County`, `Queens County`, or NULL for all of NYC); `top_n` INT64 |
| Query | `sql/07_outreach_planning.sql`, `-- name: plan_outreach` |
| Returns | Ranked tracts with severe rent burden, filings per 1,000 renters, `filings_change_pct`, `rising_pressure`, open 311 count, `priority_score`, `outreach_type` and `outreach_action` |

```python
QUERIES.update(load_queries("sql/07_outreach_planning.sql"))  # key: plan_outreach

def plan_outreach(county: str | None = None, top_n: int = 10) -> list[dict]:
    """Rank NYC tracts for next-quarter door-knocking. county=None means all of NYC."""
    job_config = bigquery.QueryJobConfig(query_parameters=[
        bigquery.ScalarQueryParameter("county", "STRING", county),
        bigquery.ScalarQueryParameter("top_n", "INT64", top_n),
    ])
    rows = client.query(QUERIES["plan_outreach"], job_config=job_config, location="US").result()
    return [dict(r) for r in rows]
```

**Double test** (verified in BigQuery, `sql/07_outreach_planning.sql` DT1–DT5)

| Check | Result |
| --- | --- |
| One row per tract | 168 rows, 168 distinct tracts, scores 0.009 to 0.997 |
| No fan-out | Filings in the view = filings in the raw quarterly table = **45,471**, the NYC total published with the starter data |
| 311 not used to rank | Recomputing every score from the raw tables with no 311 input: 168 compared, **0 mismatches** |
| Outreach type follows the rule | 0 errors · 130 Silent · 38 Known hazards (same split as the Equity Audit) |
| No demographic columns in the view | 0 `audit_*` columns |

**Equity check.** Query T6 compares the top 20 outreach tracts with the whole city on the `audit_*` shares, after ranking. Those columns never enter the score.

