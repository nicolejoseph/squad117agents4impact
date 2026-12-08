# Team API & ADK Integration Guide

**Service:** NYC Right-to-Counsel Stabilization Navigator (`rtc-stabilization-navigator` v0.4.0)  
**Metro Scope:** New York City (`new-york`, FIPS `36`, 168 Census tracts)  
**Contract Version:** `product-brief-sec-6` (*Product Brief §6 — Shared JSON Contract*)  
**Core Invariant:** *"Vector search proposes, deterministic rules decide."*

This guide documents every public REST endpoint exposed by the Stabilization Navigator web service, provides copy-paste `curl` test scenarios across all demo paths, and shows the exact steps (with a ready-to-run Python FastAPI + Google ADK adapter) to plug your live ADK agent into `AGENT_BACKEND_URL` with zero frontend changes.

---

## 1. Base URL & Operating Modes

```bash
# Local built server (npm run build && npm start)
export BASE_URL="http://localhost:8080"

# Or your deployed Cloud Run URL:
# export BASE_URL="https://rtc-stabilization-navigator-xxxxx-uc.a.run.app"
```

The Node/Express gateway (`server/index.ts`) runs in one of two modes (reported by `GET /api/health`):

| Mode | Trigger | Behavior |
|---|---|---|
| `DEMO_WEB_SERVICE` | `AGENT_BACKEND_URL` unset/empty | Serves deterministic NYC 100-block demo corroboration, fund matching, PII scrubbing, and follow-up Q&A locally. |
| `LIVE_ADK_AGENT_PROXY` | `AGENT_BACKEND_URL` set to `https://...` | Proxies `/api/intake/analyze` → `<AGENT_BACKEND_URL>/analyze` and `/api/intake/followup` → `<AGENT_BACKEND_URL>/followup`, stamping `source_mode: "LIVE_ADK_AGENT"`. |

> **Per-Request Override:** Even in `DEMO_WEB_SERVICE` mode, any request to `/api/intake/analyze` or `/api/intake/followup` can pass `"agent_url_override": "https://<your-adk-agent>.run.app"` (or set it in the UI footer under **API & Agent Link**) to test a live ADK backend without redeploying.

All API endpoints enable CORS (`Access-Control-Allow-Origin: *`) for cross-origin team testing.

---

## 2. Public REST Endpoint Reference

| Method | Path | Purpose | Status Codes |
|---|---|---|---|
| `GET` | `/api/health` | Service health, active mode, `AGENT_BACKEND_URL`, and indexed dataset counts | `200` |
| `GET` | `/api/presets` | One-click intake presets (`bronx-corroborated`, `brooklyn-silent`) | `200` |
| `POST` | `/api/intake/analyze` | Corroborate intake notes against 100-block 311 records, match funds, generate attorney memo & bilingual tenant printout (Section 6 Contract) | `200`, `400`, `502` |
| `POST` | `/api/intake/followup` | Contextual multi-turn follow-up Q&A on an analyzed case with rule traces and UI action hints | `200`, `400`, `502` |
| `GET` | `/api/equity-audit` | Post-output isolated Equity Audit dataset (Notebook Section 11; never enters scoring/embeddings) | `200` |
| `GET` | `/api/data/311` | Inspectable NYC 100-block 311 records + planted `DECOY-*` traps (`?borough=`, `?street=`) | `200` |
| `GET` | `/api/data/funds` | NYC rental-relief programs with `requires_open_habitability_case` flags | `200` |
| `GET` | `/api/data/statutes` | NYC Housing Maintenance Code (`§ 27-2029`, `§ 27-2017.3`, `§ 27-2005`) references | `200` |
| `GET` | `/api/contract` | Self-documenting contract version, endpoint directory, and ADK wiring instructions | `200` |
| `GET` | `/` (and non-`/api/*` routes) | Compiled React SPA (`dist/index.html`); unknown `/api/*` paths return `404` | `200` / `404` |

### Endpoint Details

#### `GET /api/health`
Returns runtime configuration and dataset counts:
```json
{
  "status": "ok",
  "service": "rtc-stabilization-navigator",
  "version": "0.4.0",
  "metro": "new-york",
  "fips": "36",
  "mode": "DEMO_WEB_SERVICE",
  "agent_backend_url": null,
  "dataset_counts": {
    "nyc_tracts": 168,
    "demo_blocks_indexed": 5,
    "demo_311_records": 19,
    "statutes": 3,
    "relief_programs": 4
  }
}
```

#### `GET /api/presets`
Returns `{ "presets": IntakePreset[] }` with `bronx-corroborated` (`CORROBORATED`) and `brooklyn-silent` (`SILENT_BLOCK_FALLBACK`).

#### `POST /api/intake/analyze`
**Request body (`application/json`):**
```json
{
  "notes": "string (required, non-empty; omit tenant names & apartment numbers)",
  "preset_id": "string (optional: 'bronx-corroborated' | 'brooklyn-silent')",
  "agent_url_override": "string (optional: https://<adk-agent>.run.app)"
}
```

**Response body — Section 6 Shared JSON Contract (10 required top-level fields):**

| Field | Type | Contract & Domain Invariants |
|---|---|---|
| `case_status` | `"CORROBORATED" \| "SILENT_BLOCK_FALLBACK"` | `"CORROBORATED"` iff `kept_311.length > 0`; `"SILENT_BLOCK_FALLBACK"` iff `kept_311.length === 0`. |
| `hearing_summary` | `string` | Resolved court appearance date/time and countdown (e.g., `"Monday, Dec 14 at 9:30 AM (65h 43m)"`). |
| `kept_311` | `Kept311Record[]` | Open residential records with confirmed violations (`status: "Open"`, `similarity ∈ (0,1]`). **Invariant: NEVER contains any `DECOY-*` ID.** |
| `set_aside_311` | `SetAside311Record[]` | Vector candidates excluded by deterministic rules (`Commercial property`, `Closed · abated`, `Zero violations on inspection`). **Every `DECOY-*` record belongs here.** |
| `statute` | `{ code_citation, title, summary, related_citations? }` | Primary NYC Housing Maintenance Code defense (`§ 27-2029`, `§ 27-2017.3`, or `§ 27-2005`). |
| `funds` | `FundMatch[]` | Each item has `program_name`, `agency`, `requires_open_habitability_case` (`boolean`), `status` (`"PRIMARY" \| "FALLBACK" \| "INELIGIBLE_PENDING_311"`), `rationale`, `intake_url`. **Invariant: `requires_open_habitability_case: true` is `"PRIMARY"` only when `kept_311.length > 0` and MUST be `"INELIGIBLE_PENDING_311"` when `kept_311.length === 0`.** |
| `tract_context` | `{ census_tract_geoid, severe_rent_burden_pct, annual_modeled_filings, provenance }` | `census_tract_geoid` is an 11-char NYC string (`"36..."`); `provenance` distinguishes real Census ACS rent burden from modeled 4-quarter eviction baselines. |
| `evidentiary_boundary` | `string` | Explicit legal scope warning (100-block corroboration ≠ apartment-level proof; zero 311s ≠ safe building). |
| `attorney_memo_draft` | `string` | Editable intake memo for the supervising RTC attorney. |
| `tenant_printout` | `{ court_reminder, matched_fund_plain, monday_checklist[4], silent_block_311_script }` | `silent_block_311_script` MUST be `null` when `CORROBORATED` and a non-empty NYC 311 filing script when `SILENT_BLOCK_FALLBACK`. |

*Optional enrichment fields* (`case_id`, `analyzed_seconds`, `prepared_date`, `block_label`, `borough`, `hearing_short`, `hearing_countdown`, `hearing_urgent`, `pii_redacted`, `pii_redacted_items`, `normalized_notes`, `tenant_printout_es`, `source_mode`) are returned by the Demo Web Service and **automatically derived with safe defaults** by `src/utils/normalizeContract.ts` if omitted by an external ADK agent.

#### `POST /api/intake/followup`
**Request body (`application/json`):**
```json
{
  "case_id": "RTC-2026-12-08-04",
  "question": "Why did you set aside DECOY-C-4412?",
  "case_data": { "...full IntakeAnalysisResponse from /api/intake/analyze..." },
  "history": [
    { "role": "user", "content": "...", "timestamp": "2026-12-08T14:00:00Z" }
  ],
  "agent_url_override": "https://optional-adk-agent.run.app"
}
```

**Response body:**
```json
{
  "answer": "DECOY-C-4412 (2504 E 149 St, similarity 0.86) was proposed by vector search...",
  "rule_trace": "WHERE property_type = 'Residential' AND closed_date IS NULL AND violations_found > 0 -> REJECT (DECOY-C-4412)",
  "suggested_ui_action": "EXPAND_SET_ASIDE",
  "source_mode": "DEMO_WEB_SERVICE"
}
```
Supported `suggested_ui_action` values: `"EXPAND_SET_ASIDE"`, `"SWITCH_TO_PRINTOUT_ES"`, or `null`.

#### `GET /api/equity-audit`
Returns isolated NYC audit totals (`headline_skipped_households: 38420`, `total_tracts: 168`, `confirmed_by_311_households: 11210`, `total_severe_burden_households: 49630`), borough breakdown `rows`, 4-layer `provenance`, and `isolation_statement`.

#### `GET /api/data/311`
Optional query parameters (case-insensitive):
- `?borough=Bronx` (`Bronx`, `Brooklyn`, `Manhattan`, `Queens`)
- `?street=149` (substring match against `street_key` and `block_address`)

Returns `{ "count": number, "records": Raw311Complaint[] }`.

#### `GET /api/data/funds` & `GET /api/data/statutes`
Return `{ "programs": ReliefProgramRecord[] }` and `{ "statutes": StatuteRecord[] }`.

#### Error Responses
- `400 Bad Request`: `{ "error": "..." }` on missing/empty `notes`, missing/empty `question`, or missing `case_data`.
- `502 Bad Gateway`: `{ "error": "Failed to reach configured ADK Agent endpoint (...): ..." }` when `AGENT_BACKEND_URL` or `agent_url_override` fails or returns non-2xx.

---

## 3. Ready-to-Run `curl` Test Scenarios

First set your target service URL:
```bash
export BASE_URL="http://localhost:8080"
```

### Quick Smoke Check (`/api/health` & `/api/contract`)
```bash
curl -sS "$BASE_URL/api/health" | python3 -m json.tool
curl -sS "$BASE_URL/api/contract" | python3 -m json.tool
```

### Scenario 1 — Bronx Corroborated (`E 149 St` · Track 1 + Track 2)
Verifies `case_status: "CORROBORATED"`, `3` open residential records kept, `6` `DECOY-*` traps set aside, `NYC Admin Code § 27-2029`, `Bronx Emergency Habitability Grant` marked `PRIMARY`, and `silent_block_311_script: null`.
```bash
curl -sS -X POST "$BASE_URL/api/intake/analyze" \
  -H "Content-Type: application/json" \
  -d '{
    "preset_id": "bronx-corroborated",
    "notes": "Monday 9:30 AM nonpayment hearing, Bronx Housing Court. Tenant on E 149 St, 2500 block. Radiators cold since Thursday — super said boiler is being looked at. Water stain on bedroom ceiling from upstairs leak. Exposed wires in hallway just outside the unit. Two kids under 10. Spanish-speaking household, interpreter present. No prior HP action."
  }' | tee /tmp/bronx_case.json | python3 -m json.tool
```

### Scenario 2 — Brooklyn Silent Block (`Hendrix St` · Track 2 Fallback)
Verifies `case_status: "SILENT_BLOCK_FALLBACK"`, `kept_311: []`, habitability grant gated to `INELIGIBLE_PENDING_311`, `City-wide ERAP Bridge` unlocked as `PRIMARY`, and a non-null `HPD · MOLD` 311 script in both English and Spanish.
```bash
curl -sS -X POST "$BASE_URL/api/intake/analyze" \
  -H "Content-Type: application/json" \
  -d '{
    "preset_id": "brooklyn-silent",
    "notes": "Friday Dec 22 at 10:00 AM nonpayment hearing, Brooklyn Housing Court. Tenant on Hendrix St, 400 block in Brooklyn. Severe mold across bathroom ceiling and bedroom wall, damp drywall, two months rent arrears. Family of four, household below 50% AMI. No prior 311 complaint filed on the block for fear of retaliation."
  }' | tee /tmp/silent_case.json | python3 -m json.tool
```

### Scenario 3 — Manhattan Custom Notes + Street Normalization + PII Scrubbing
Verifies `"Saint Nicholas Avenue"` → `"St Nicholas Ave"`, redaction of `Tenant Maria Lopez`, `Ms. Carmen Rivera`, `Apt 4B`, `Unit 12C`, and `#3A`, while preserving `"Bronx Housing"` / `"Manhattan Housing"` non-name words.
```bash
curl -sS -X POST "$BASE_URL/api/intake/analyze" \
  -H "Content-Type: application/json" \
  -d '{
    "notes": "Tomorrow 9:30 AM hearing, Manhattan Housing Court. Tenant Maria Lopez lives on Saint Nicholas Avenue Apt 4B; household member Ms. Carmen Rivera previously in Unit 12C and #3A. Building-wide boiler outage overnight and peeling lead paint."
  }' | python3 -m json.tool
```

### Scenario 4 — Multi-Turn Follow-Up Q&A (`DECOY-C-4412`, Blocked Grant, RPAPL 755, Spanish)
Uses `/tmp/bronx_case.json` and `/tmp/silent_case.json` captured in Scenarios 1 & 2:

```bash
# 4a. Challenge a specific set-aside DECOY record (triggers EXPAND_SET_ASIDE)
python3 -c '
import json
case_data = json.load(open("/tmp/bronx_case.json"))
print(json.dumps({
  "case_id": case_data["case_id"],
  "question": "Why did you set aside DECOY-C-4412?",
  "case_data": case_data
}))
' | curl -sS -X POST "$BASE_URL/api/intake/followup" \
  -H "Content-Type: application/json" \
  -d @- | python3 -m json.tool

# 4b. Ask why the habitability grant was blocked on the Silent Block case
python3 -c '
import json
case_data = json.load(open("/tmp/silent_case.json"))
print(json.dumps({
  "case_id": case_data["case_id"],
  "question": "Why is the habitability grant blocked for this tenant?",
  "case_data": case_data
}))
' | curl -sS -X POST "$BASE_URL/api/intake/followup" \
  -H "Content-Type: application/json" \
  -d @- | python3 -m json.tool

# 4c. Ask about RPAPL 755 rent escrow & the 100-block evidentiary boundary
python3 -c '
import json
case_data = json.load(open("/tmp/bronx_case.json"))
print(json.dumps({
  "case_id": case_data["case_id"],
  "question": "Can we move for rent escrow under RPAPL 755 based on these 311 records?",
  "case_data": case_data
}))
' | curl -sS -X POST "$BASE_URL/api/intake/followup" \
  -H "Content-Type: application/json" \
  -d @- | python3 -m json.tool

# 4d. Trigger Spanish Tenant Printout translation (returns SWITCH_TO_PRINTOUT_ES)
python3 -c '
import json
case_data = json.load(open("/tmp/bronx_case.json"))
print(json.dumps({
  "case_id": case_data["case_id"],
  "question": "Translate the Tenant Printout to Spanish.",
  "case_data": case_data
}))
' | curl -sS -X POST "$BASE_URL/api/intake/followup" \
  -H "Content-Type: application/json" \
  -d @- | python3 -m json.tool
```

### Scenario 5 — Isolated Equity Audit & Inspectable Datasets
```bash
# Post-output Equity Audit (38,420 skipped households across 168 NYC tracts)
curl -sS "$BASE_URL/api/equity-audit" | python3 -m json.tool

# Filter 311 records & planted DECOY-* traps by borough/street
curl -sS "$BASE_URL/api/data/311?borough=Bronx" | python3 -m json.tool
curl -sS "$BASE_URL/api/data/311?borough=Manhattan&street=nicholas" | python3 -m json.tool

# Relief programs & NYC statutes
curl -sS "$BASE_URL/api/data/funds" | python3 -m json.tool
curl -sS "$BASE_URL/api/data/statutes" | python3 -m json.tool
```

### Scenario 6 — Error Handling Verification (`400 Bad Request`)
```bash
# Empty notes -> HTTP 400
curl -i -sS -X POST "$BASE_URL/api/intake/analyze" \
  -H "Content-Type: application/json" \
  -d '{"notes":"   "}'

# Missing case_data -> HTTP 400
curl -i -sS -X POST "$BASE_URL/api/intake/followup" \
  -H "Content-Type: application/json" \
  -d '{"question":"Why was DECOY-C-4412 excluded?"}'
```

---

## 4. Plugging Your Live Python ADK Agent into `AGENT_BACKEND_URL`

When the Agent Lane deploys its Python ADK + BigQuery MCP service, the UI and Node gateway require **zero code edits**. Your Python service simply needs to expose two HTTP `POST` routes:

1. `POST /analyze` — accepts `{ "notes": str, "preset_id": str | None }`, returns JSON matching **Section 6 Shared JSON Contract** (the 10 required fields; optional UI enrichment fields are auto-derived by `src/utils/normalizeContract.ts`).
2. `POST /followup` — accepts `{ "case_id": str | None, "question": str, "case_data": dict, "history": list | None }`, returns `{ "answer": str, "rule_trace": str | None, "suggested_ui_action": "EXPAND_SET_ASIDE" | "SWITCH_TO_PRINTOUT_ES" | null }`.

### Step-by-Step Wiring

#### Step 1 — Deploy your ADK FastAPI wrapper (e.g., on Cloud Run)
Ensure the service listens on `0.0.0.0:$PORT` (default `8080`) and responds to `POST /analyze` and `POST /followup`.

#### Step 2 — Smoke-test your ADK Agent via per-request override (before switching prod traffic)
```bash
curl -sS -X POST "$BASE_URL/api/intake/analyze" \
  -H "Content-Type: application/json" \
  -d '{
    "notes": "Monday 9:30 AM hearing, Bronx Housing Court. Tenant on E 149 St. Radiators cold since Thursday.",
    "agent_url_override": "https://your-adk-agent-xxxxx-uc.a.run.app"
  }' | python3 -m json.tool
```
Or click **API & Agent Link** in the UI footer and paste `https://your-adk-agent-xxxxx-uc.a.run.app` to test interactively in your browser.

#### Step 3 — Switch the Cloud Run UI service permanently via `AGENT_BACKEND_URL`
```bash
gcloud run services update rtc-stabilization-navigator \
  --region us-central1 \
  --update-env-vars "AGENT_BACKEND_URL=https://your-adk-agent-xxxxx-uc.a.run.app"
```

#### Step 4 — Verify the proxy switch
```bash
curl -sS "$BASE_URL/api/health" | python3 -m json.tool
# Confirm:
#   "mode": "LIVE_ADK_AGENT_PROXY"
#   "agent_backend_url": "https://your-adk-agent-xxxxx-uc.a.run.app"
```
To roll back instantaneously to the built-in Demo Web Service:
```bash
gcloud run services update rtc-stabilization-navigator \
  --region us-central1 \
  --remove-env-vars "AGENT_BACKEND_URL"
```

---

### Python FastAPI + Google ADK Adapter Snippet (`adk_adapter.py`)

Drop this adapter next to your ADK `root_agent` (for example in your agent repo alongside `agent.py`). It validates the Section 6 contract with Pydantic, enforces the deterministic **zero-DECOY-leakage** and **fund-gating** invariants before returning a response, and preserves multi-turn session state by `case_id`.

```python
"""
FastAPI HTTP Adapter for NYC Right-to-Counsel Stabilization Navigator (ADK -> Web UI).

Exposes:
  - GET  /health
  - POST /analyze   -> returns Product Brief Section 6 Shared JSON Contract
  - POST /followup  -> multi-turn Q&A in the same ADK session

Install:
  pip install fastapi uvicorn pydantic google-adk google-genai

Run locally:
  uvicorn adk_adapter:app --host 0.0.0.0 --port 8080
"""

from __future__ import annotations

import json
import os
import re
import uuid
from typing import Any, Literal, Optional

from fastapi import FastAPI, HTTPException
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai import types
from pydantic import BaseModel, Field, model_validator

# Import your ADK root_agent (with BigQuery MCP + corroborate_intake_311 + match_stabilization_funds)
from agent import root_agent  # noqa: E402


# ---------------------------------------------------------------------------
# Section 6 Shared JSON Contract Models
# ---------------------------------------------------------------------------

class Kept311Record(BaseModel):
    request_id: str
    block_address: str
    complaint_type: str
    status: str = "Open"
    similarity: float = Field(..., gt=0.0, le=1.0)
    summary: str
    age_label: Optional[str] = None


class SetAside311Record(BaseModel):
    request_id: str
    block_address: str
    similarity: float = Field(..., gt=0.0, le=1.0)
    reason: str
    complaint_type: Optional[str] = None
    summary: Optional[str] = None


class StatuteMatch(BaseModel):
    code_citation: str
    title: str
    summary: str


class FundMatch(BaseModel):
    program_name: str
    agency: str
    requires_open_habitability_case: bool
    status: Literal["PRIMARY", "FALLBACK", "INELIGIBLE_PENDING_311"]
    rationale: str
    intake_url: str


class TractContext(BaseModel):
    census_tract_geoid: str = Field(..., pattern=r"^36\d{9}$")
    severe_rent_burden_pct: float
    annual_modeled_filings: int
    provenance: str
    borough: Optional[str] = None


class TenantPrintout(BaseModel):
    court_reminder: str
    matched_fund_plain: str
    monday_checklist: list[str] = Field(..., min_length=4, max_length=4)
    silent_block_311_script: Optional[str] = None


class SharedContractResponse(BaseModel):
    case_status: Literal["CORROBORATED", "SILENT_BLOCK_FALLBACK"]
    hearing_summary: str
    kept_311: list[Kept311Record]
    set_aside_311: list[SetAside311Record]
    statute: StatuteMatch
    funds: list[FundMatch]
    tract_context: TractContext
    evidentiary_boundary: str
    attorney_memo_draft: str
    tenant_printout: TenantPrintout
    # Optional metadata passed through to UI
    case_id: Optional[str] = None
    tenant_printout_es: Optional[TenantPrintout] = None

    @model_validator(mode="after")
    def enforce_deterministic_invariants(self) -> "SharedContractResponse":
        # Invariant 1: Zero DECOY-* leakage into kept_311
        for rec in self.kept_311:
            if rec.request_id.startswith("DECOY-"):
                raise ValueError(f"DECOY leakage detected in kept_311: {rec.request_id}")

        # Invariant 2: case_status matches kept_311 count
        has_open_311 = len(self.kept_311) > 0
        expected_status = "CORROBORATED" if has_open_311 else "SILENT_BLOCK_FALLBACK"
        if self.case_status != expected_status:
            raise ValueError(
                f"case_status={self.case_status} disagrees with len(kept_311)={len(self.kept_311)}"
            )

        # Invariant 3: Deterministic fund gating on requires_open_habitability_case
        for fund in self.funds:
            if fund.requires_open_habitability_case:
                if has_open_311 and fund.status != "PRIMARY":
                    raise ValueError(f"{fund.program_name} must be PRIMARY when corroborated")
                if not has_open_311 and fund.status != "INELIGIBLE_PENDING_311":
                    raise ValueError(
                        f"{fund.program_name} must be INELIGIBLE_PENDING_311 on silent block"
                    )

        # Invariant 4: 311 script is null when corroborated, present on silent block
        if has_open_311 and self.tenant_printout.silent_block_311_script is not None:
            self.tenant_printout.silent_block_311_script = None
        if not has_open_311 and not self.tenant_printout.silent_block_311_script:
            raise ValueError("silent_block_311_script is required on SILENT_BLOCK_FALLBACK")

        return self


class AnalyzeRequest(BaseModel):
    notes: str = Field(..., min_length=1)
    preset_id: Optional[str] = None


class FollowUpRequest(BaseModel):
    case_id: Optional[str] = None
    question: str = Field(..., min_length=1)
    case_data: dict[str, Any]
    history: Optional[list[dict[str, Any]]] = None


class FollowUpResponse(BaseModel):
    answer: str
    rule_trace: Optional[str] = None
    suggested_ui_action: Optional[Literal["EXPAND_SET_ASIDE", "SWITCH_TO_PRINTOUT_ES"]] = None


# ---------------------------------------------------------------------------
# FastAPI + Google ADK Runner Setup
# ---------------------------------------------------------------------------

APP_NAME = "rtc_stabilization_navigator"
USER_ID = "rtc_intake_paralegal"

session_service = InMemorySessionService()
runner = Runner(
    agent=root_agent,
    app_name=APP_NAME,
    session_service=session_service,
)

app = FastAPI(title="RTC Stabilization Navigator — Live ADK Agent Adapter", version="0.4.0")


def _extract_json_block(text: str) -> dict[str, Any]:
    """Extract raw JSON object even if the model wraps output in ```json fences."""
    fenced = re.search(r"```(?:json)?\s*(\{.*\})\s*```", text, re.DOTALL)
    candidate = fenced.group(1) if fenced else text.strip()
    return json.loads(candidate)


async def _run_adk_turn(session_id: str, prompt: str) -> str:
    existing = await session_service.get_session(
        app_name=APP_NAME, user_id=USER_ID, session_id=session_id
    )
    if existing is None:
        await session_service.create_session(
            app_name=APP_NAME, user_id=USER_ID, session_id=session_id
        )

    content = types.Content(role="user", parts=[types.Part.from_text(text=prompt)])
    final_text = ""
    async for event in runner.run_async(
        user_id=USER_ID, session_id=session_id, new_message=content
    ):
        if event.is_final_response() and event.content and event.content.parts:
            final_text = "".join(p.text for p in event.content.parts if p.text)
    if not final_text:
        raise HTTPException(status_code=502, detail="ADK agent returned an empty final response.")
    return final_text


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "agent": root_agent.name}


@app.post("/analyze", response_model=SharedContractResponse)
async def analyze(req: AnalyzeRequest) -> SharedContractResponse:
    case_id = f"RTC-ADK-{uuid.uuid4().hex[:8].upper()}"
    prompt = (
        "Analyze the following NYC Right-to-Counsel intake notes using your tools "
        "(corroborate_intake_311, BigQuery MCP statutes/ACS/4-qtr eviction CTE, "
        "and match_stabilization_funds). Return ONLY valid JSON conforming strictly "
        "to Product Brief Section 6 Shared JSON Contract.\n\n"
        f"Intake notes:\n{req.notes}"
    )
    raw_text = await _run_adk_turn(session_id=case_id, prompt=prompt)
    try:
        parsed = _extract_json_block(raw_text)
        parsed.setdefault("case_id", case_id)
        return SharedContractResponse.model_validate(parsed)
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"ADK agent output failed Section 6 JSON Contract validation: {exc}",
        ) from exc


@app.post("/followup", response_model=FollowUpResponse)
async def followup(req: FollowUpRequest) -> FollowUpResponse:
    session_id = req.case_id or f"RTC-ADK-{uuid.uuid4().hex[:8].upper()}"
    prompt = (
        "Answer the paralegal's follow-up question concisely using the active case record "
        "and deterministic rule logic. Cite exact 311 request IDs or statute sections where relevant.\n\n"
        f"Case JSON context:\n{json.dumps(req.case_data)}\n\n"
        f"Question: {req.question}"
    )
    answer = await _run_adk_turn(session_id=session_id, prompt=prompt)

    q_lower = req.question.lower()
    suggested_action = None
    if any(k in q_lower for k in ("spanish", "español", "translate")):
        suggested_action = "SWITCH_TO_PRINTOUT_ES"
    elif any(k in q_lower for k in ("decoy", "set aside", "boiler", "commercial", "exclude")):
        suggested_action = "EXPAND_SET_ASIDE"

    return FollowUpResponse(
        answer=answer,
        rule_trace=f"adk_session={session_id}",
        suggested_ui_action=suggested_action,
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "8080")))
```

---

## 5. Running the Automated QA & Contract Test Suite

The repository includes a zero-dependency automated QA suite using Node's built-in `node:test` runner (`tests/api.test.mjs`). It boots the compiled server on ephemeral port `18123` and runs **31 tests across 8 suites**:

```bash
cd rtc-stabilization-navigator
npm run build
node --test tests/api.test.mjs
```

**What the suite verifies:**
1. Health, `/api/contract` metadata, CORS (`Access-Control-Allow-Origin` + `OPTIONS` preflight), and SPA HTML fallback vs. `/api/*` 404 separation.
2. Presets, `/api/data/311` (`?borough=` & `?street=` filters), `/api/data/funds`, `/api/data/statutes`, and `/api/equity-audit` arithmetic integrity.
3. Strict validation of all **10 required Section 6 Shared JSON Contract fields** on both `CORROBORATED` and `SILENT_BLOCK_FALLBACK` responses.
4. **Zero `DECOY-*` leakage invariant** across every indexed NYC corridor (`E 149 St`, `St Nicholas Ave`, `Roosevelt Ave`, `Flatbush Ave`).
5. **Deterministic fund gating** (`requires_open_habitability_case = true` is `PRIMARY` only when `kept_311.length > 0` and `INELIGIBLE_PENDING_311` when `kept_311.length === 0`).
6. All 4 NYC boroughs + arbitrary custom street extraction + explicit silent-block override.
7. Street normalization (`Saint Nicholas Avenue` → `St Nicholas Ave`, `East 149 Street` → `E 149 St`, directional/thoroughfare tokens).
8. PII scrubbing (`Tenant Maria Lopez`, `Ms. Carmen Rivera`, `Apt 4B`, `Unit 12C`, `#3A`) and non-name protection (`Bronx Housing`, `Brooklyn Court`).
9. Multi-turn follow-up Q&A (`DECOY-C-4412`, blocked grant, `RPAPL 755`, Spanish translation trigger, history support).
10. `400` input validation and `502` upstream proxy failure handling.
