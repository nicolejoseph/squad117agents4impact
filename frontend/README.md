# NYC Right-to-Counsel Stabilization Navigator

**Event:** Agents for Impact 2026 — Affordable Housing Stability & Eviction Prevention (Squad 117)  
**BigQuery Dataset:** `qwiklabs-gcp-00-e1261830980a.a4i_housing` (`new-york`, FIPS `36`, `168` Census tracts, `26/26` validation checks PASS)  
**Core Invariant:** *"Vector search proposes, deterministic rules decide."*

Production-ready 2-state Legal-Aid Intake UI + Demo/Proxy Web Services implementing the **Shared JSON Contract** (`product_brief.md` §6), real NYC `a4i_housing` data & `DECOY-NEWY-*` guardrails, and all 5 screens of `RTC Stabilization Navigator — UI Design.pdf`.

## Features Included

- **Screen 1 — Intake Capture (`< 45s`):** Single-column calm canvas, live intake timer, **Voice EN / Voice ES** (Web Speech API), automatic PII redaction (drops tenant names & apartment numbers before storage/analysis), and one-click NYC demo presets (`bronx-corroborated`, `bronx-silent`).
- **Screen 2 — Corroborated Case Brief (`bronx-corroborated`):** **`1600 Block Metropolitan Ave, Bronx`** · tract `36005021001` (`25.1%` severe rent burden, `489` modeled annual filings). Displays the 4-column verdict strip, **Kept (open · residential)** real HPD Class B/C violations (`NYC-19350355` visible mold >30 sq ft, `NYC-19350342`, `NYC-19350357`, `NYC-19350347`) vs. **Set aside (`DECOY-NEWY-*`)** traps (`DECOY-NEWY-03` Commercial roof leak ranked #2 at `0.89`, `DECOY-NEWY-06` `Closed · abated`, `DECOY-NEWY-08` `Zero violations`), Spiegel Law statutory defense (`NY Social Services Law § 143-b & MDL § 302-a`), unlocked `Emergency Repair Program Tenant Stabilization & Escrow Clinic` (`BUL-NY-04`), Real ACS vs. Modeled 4-Qtr tract provenance, Evidentiary Boundary banner, inline-editable **Attorney Memo**, and **Multi-Turn Follow-Up** bar.
- **Screen 3 — 1-Page Tenant Printout (`EN | ES`):** Plain-language Housing Court Packet, hallway stipulation warning, matched relief program, 4 interactive court-morning checkboxes, conditional Silent Block bilingual NYC 311 script, `Email` draft helper, and dedicated 1-page `@media print` layout.
- **Screen 4 — Silent Block Fallback (`bronx-silent`):** **Bronx Silent Tract `36005019700`** (`43.4%` severe rent burden, `556` modeled annual filings). Sets aside `DECOY-NEWY-04` (`Closed · abated 2026-06` boiler), deterministically gates both `requires_open_habitability_case = true` programs (`BUL-NY-04`, `BUL-NY-02`) to `INELIGIBLE_PENDING_311`, routes immediately to `NYC HRA Emergency Assistance (One Shot Deal)` (`PRIMARY`) + `CityFHEPS Prevention & Housing Court Arrears Pathway` (`FALLBACK`), and attaches a copyable bilingual **NYC 311 Filing Script**.
- **Screen 5 — Isolated Post-Output Equity Audit:** Borough-by-borough & Section 11 cohort analysis showing **`81,251` severely rent-burdened NYC households skipped** by a 311-only rule across **`130` of `168` tracts (`77.4%` silent)** (`110,368` total severely burdened households across `437,111` renter units; `29,117` confirmed across `38` tracts with open residential 311s; `33.1%` silent burden vs. `29.0%` open-311; `3.2×` Asian share `16.4%` vs. `5.1%`) + 4-layer Data Provenance summary. All `audit_*` demographic columns are strictly excluded from prompts, embeddings, and ranking formulas.

## Indexed Real NYC Corridors (`a4i_housing`)

- **Bronx (Story 1 Corroborated):** `1600 Block Metropolitan Ave` · Tract `36005021001` (`25.1%` severe rent burden, `489` modeled annual filings)
- **Bronx (Story 2 Silent Distress):** Bronx Silent Corridor · Tract `36005019700` (`43.4%` severe rent burden, `556` modeled annual filings)
- **Manhattan:** `1000 Block St Nicholas Ave` · Tract `36061024500`
- **Brooklyn (Corroborated):** `300 Block Gates Ave` · Tract `36047026100`
- **Queens:** `100 Block 53-109 63 St` · Tract `36081026300`
- **Brooklyn (Silent):** `100-block of Hendrix St` · Tract `36047049100`

## Public Web Services API

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/health` | `GET` | Health status, active mode (`DEMO_WEB_SERVICE` vs `LIVE_ADK_AGENT_PROXY`), dataset counts |
| `/api/agent-ping` | `GET` | 1-click ADK Agent reachability & health check (`?url=https://...`) used by the **API & Agent Link** modal |
| `/api/presets` | `GET` | Demo intake presets (`bronx-corroborated`, `bronx-silent`) |
| `/api/intake/analyze` | `POST` | Runs PII scrubbing, street/date normalization, 311 corroboration, and fund matching (`60s` ADK proxy timeout; returns Shared JSON Contract) |
| `/api/intake/followup` | `POST` | Contextual multi-turn follow-up Q&A with deterministic rule traces (`60s` ADK proxy timeout) |
| `/api/equity-audit` | `GET` | Post-output isolated Equity Audit dataset (`81,251` skipped households across `130`/`168` silent tracts) |
| `/api/staff/session` | `GET` | Retrieves in-memory session state & active case for a `?staff_id=...` (restores state on page reload) |
| `/api/staff/session/reset` | `POST` | Resets active case for a `staff_id` when starting a new intake |
| `/api/staff/audit-trail` | `GET` | Returns chronological audit log of intake analyses & follow-ups (`?staff_id=...`) |
| `/api/data/311` | `GET` | Inspectable NYC 100-block 311 records + `DECOY-NEWY-*` traps (`?borough=Bronx`, `?street=metropolitan`) |
| `/api/data/funds` | `GET` | NYC stabilization & rental-relief bulletins (`BUL-NY-01`..`04`) |
| `/api/data/statutes` | `GET` | NYC statutory defenses (Spiegel Law `NY SSL § 143-b & MDL § 302-a`, `RPL § 235-b`, NYC HMC) |
| `/api/contract` | `GET` | Live contract & ADK Agent integration guide |

See [`docs/TEAM_API_GUIDE.md`](docs/TEAM_API_GUIDE.md) for copy-paste `curl` scenarios, raw `DATA_LANE_HANDOFF.md` SQL column normalization details, and a drop-in FastAPI + Google ADK adapter (`adk_adapter.py`).

## Linking Your Live Python ADK Agent

You can connect your live ADK Agent without modifying UI code:

1. **Environment Variable (Cloud Run / Production):** Set `AGENT_BACKEND_URL=https://<your-adk-agent>.run.app` on the Cloud Run service. `/api/intake/analyze` and `/api/intake/followup` forward to `<AGENT_BACKEND_URL>/analyze` and `<AGENT_BACKEND_URL>/followup` with a **`60s` upstream timeout** for Gemini + BigQuery MCP + `VECTOR_SEARCH` turns, while `src/utils/normalizeContract.ts` automatically normalizes both strict Section 6 JSON and raw `DATA_LANE_HANDOFF.md` SQL column aliases.
2. **Browser UI Override + 1-Click Ping:** Click **`API & Agent Link`** in the footer on the Intake screen, paste your ADK Agent URL, and use the built-in connection check (`GET /api/agent-ping?url=...`) to verify live connectivity before running an intake.

## Live Deployment & Cloud Run Service

- **Live URL:** [https://rtc-stabilization-navigator-1010117218695.us-central1.run.app](https://rtc-stabilization-navigator-1010117218695.us-central1.run.app)
- **GCP Region:** `us-central1`
- **Frontend Lead / Author:** Vidur Khanna ([@khannavidur](https://github.com/khannavidur) · `khannavidur93@gmail.com`)

## Local Development

```bash
npm install
npm run build
npm start
```
