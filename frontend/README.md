# NYC Right-to-Counsel Stabilization Navigator

**Event:** Agents for Impact 2026 — Affordable Housing Stability & Eviction Prevention  
**Core Invariant:** *"Vector search proposes, deterministic rules decide."*

Production-ready 2-state Legal-Aid Intake UI + Demo Web Services implementing the **Shared JSON Contract** (`product_brief.md` §6) and all 5 screens of `RTC Stabilization Navigator — UI Design.pdf`.

## Features Included

- **Screen 1 — Intake Capture (`< 45s`):** Single-column calm canvas, live intake timer, **Voice EN / Voice ES** (Web Speech API), automatic PII redaction (drops tenant names & apartment numbers before storage/analysis), and one-click NYC demo presets.
- **Screen 2 — Corroborated Case Brief:** 4-column verdict strip, **Kept (open · residential)** vs. **Set aside (`DECOY-*` commercial / closed / zero-violation)** split with expandable review, NYC Admin Code statutory citations, Real ACS (`B25070`) vs. Modeled 4-Qtr tract context, Evidentiary Boundary banner, inline-editable **Attorney Memo** (`Copy brief`), and optional **Multi-Turn Follow-Up** bar.
- **Screen 3 — 1-Page Tenant Printout (`EN | ES`):** Plain-language Housing Court Packet, hallway stipulation warning, matched relief program, 4 interactive court-morning checkboxes, conditional Silent Block 311 script, `Email` draft helper, and dedicated 1-page `@media print` layout.
- **Screen 4 — Silent Block Fallback:** Zero-311 under-reporting posture, deterministic `Fund eligibility` table (`requires_open_habitability_case = TRUE` blocked vs. `FALSE` matched), and copyable **NYC 311 Filing Script**.
- **Screen 5 — Isolated Post-Output Equity Audit:** Borough-by-borough analysis (`38,420` severely rent-burdened NYC households skipped by a 311-only rule across `168` tracts) + 4-layer Data Provenance summary.

## Public Web Services API

| Endpoint | Method | Purpose |
|---|---|---|
| `/api/health` | `GET` | Health status, active mode (`DEMO_WEB_SERVICE` vs `LIVE_ADK_AGENT_PROXY`), dataset counts |
| `/api/presets` | `GET` | Demo intake presets (`bronx-corroborated`, `brooklyn-silent`) |
| `/api/intake/analyze` | `POST` | Runs PII scrubbing, street/date normalization, 311 corroboration, and fund matching (returns Shared JSON Contract) |
| `/api/intake/followup` | `POST` | Contextual multi-turn follow-up Q&A with deterministic rule traces |
| `/api/equity-audit` | `GET` | Post-output isolated Equity Audit dataset |
| `/api/data/311` | `GET` | Inspectable NYC 100-block 311 records + `DECOY-*` traps (`?borough=Bronx`) |
| `/api/data/funds` | `GET` | NYC stabilization & rental-relief programs |
| `/api/data/statutes` | `GET` | NYC Housing Maintenance Code & RPAPL statutory references |
| `/api/contract` | `GET` | Live contract & ADK Agent integration guide |

## Linking Your Live Python ADK Agent Later

You can connect your live ADK Agent without modifying UI code:

1. **Environment Variable (Cloud Run / Production):** Set `AGENT_BACKEND_URL=https://<your-adk-agent>.run.app` on the Cloud Run service. `/api/intake/analyze` and `/api/intake/followup` will forward directly to `<AGENT_BACKEND_URL>/analyze` and `<AGENT_BACKEND_URL>/followup`.
2. **Browser UI Override (Instant Testing):** Click **`API & Agent Link`** in the footer on the Intake screen and paste your ADK Agent URL.

## Local Development

```bash
npm install
npm run build
npm start
```
