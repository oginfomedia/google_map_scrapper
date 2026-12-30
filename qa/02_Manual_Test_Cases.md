# MapLead AI — Manual & Functional Test Cases

> **Execution Status Legend:** `Not Run` | `Pass` | `Fail` | `Blocked`  
> *(All cases start as `Not Run` until actually executed.)*

---

## Module 1: Dashboard & Sidebar Navigation (`DASH`)

| ID | Module | Test Scenario | Preconditions | Test Steps | Test Data | Expected Result | Actual Result | Status | Priority | Severity |
|---|---|---|---|---|---|---|---|---|---|---|
| TC-DASH-01 | Dashboard | Dashboard initial load & KPI cards | Backend (5000) & Frontend (5173) running | 1. Open `/dashboard`. 2. Observe KPI cards and loading skeleton. | Live DB analytics | Loading skeleton appears briefly; 4 primary hero KPI cards and 5 secondary KPI cards render accurate DB counts without console errors. | Pending execution | Not Run | High | High |
| TC-DASH-02 | Dashboard | Analytics charts render real DB data | `/api/v1/analytics/leads` & `/websites` return data | 1. Scroll to AnalyticsCharts. 2. Hover over bars, donut slices, and trend lines. | Live DB records | Lead Growth Trend, Lead Distribution, Lead Quality Distribution, Lead Generation Comparison, Lead Pipeline Performance, Lead Activity Trend, Qualification Outcomes, and Website Status render with formatted tooltips. | Pending execution | Not Run | High | Medium |
| TC-DASH-03 | Navigation | Collapsible sidebar & mobile drawer | App open on desktop (`>=1024px`) and mobile (`375px`) | 1. Click "Collapse sidebar" on desktop. 2. Click each nav item. 3. Resize to mobile and open hamburger menu. | All 10 routes | Sidebar collapses cleanly to `w-20` with tooltips; all 10 routes load; mobile drawer opens/closes smoothly. | Pending execution | Not Run | Medium | Medium |
| TC-DASH-04 | Dashboard | API error banner handling | Backend unreachable or returns 500 | 1. Simulate `/analytics/overview` failure. 2. Click Refresh. | Simulated 500 error | Clear red `ErrorBanner` appears without crashing React tree; Refresh recovers cleanly. | Pending execution | Not Run | Medium | High |

---

## Module 2: Find Leads & Area-wise Search (`FIND`)

| ID | Module | Test Scenario | Preconditions | Test Steps | Test Data | Expected Result | Actual Result | Status | Priority | Severity |
|---|---|---|---|---|---|---|---|---|---|---|
| TC-FIND-01 | Find Leads | City & dependent searchable Area dropdown | On `/find-leads` | 1. Select `Pune` in City. 2. Open Area dropdown and search `"Ban"`. 3. Verify `All Areas` default. | City=`Pune`, search=`Ban` | Searchable dropdown lists `All Areas` default + Pune localities including `Baner`, `Balewadi`, `Bavdhan`; searching filters list and supports custom locality. | Pending execution | Not Run | Critical | High |
| TC-FIND-02 | Find Leads | Area-wise All Business Types search (Pune → Baner) | Backend, Redis, AI Engine, Google Maps API configured | 1. City=`Pune`, Area=`Baner`, Business Type=`All Business Types`, Limit=`20`. 2. Click `Find Businesses`. | `category: ALL_BUSINESS_TYPES`, `city: Pune`, `area: Baner`, `maxBusinesses: 20` | Job created (`201`); multi-category scan runs, deduplicates by `googlePlaceId`, excludes nearby area mismatches, stops at 20, displays live category progress & business cards. | Pending execution | Not Run | Critical | Critical |
| TC-FIND-03 | Find Leads | Pune → Wakad → All Business Types | Same as above | 1. City=`Pune`, Area=`Wakad`, Business Type=`All Business Types`. 2. Submit. | `city: Pune`, `area: Wakad` | Results validate against `Wakad`; Baner/Hinjewadi mismatches excluded. | Pending execution | Not Run | High | High |
| TC-FIND-04 | Find Leads | Individual category search (Pune → Baner → Hospitals) | Same as above | 1. City=`Pune`, Area=`Baner`, Business Type=`Hospitals and clinics` (or Custom Keyword `Hospitals`). 2. Submit. | `category: Hospitals` | Only Hospitals query executes (`totalCategories: 1`). | Pending execution | Not Run | High | High |
| TC-FIND-05 | Find Leads | City-wide search (Pune → All Areas → All Business Types) | Same as above | 1. City=`Pune`, Area=`All Areas`, Business Type=`All Business Types`. 2. Submit. | `city: Pune`, `area: ALL_AREAS` | City-wide Pune results accepted without sublocality rejection. | Pending execution | Not Run | High | High |
| TC-FIND-06 | Find Leads | Boundary & invalid inputs validation | On `/find-leads` | 1. Try empty custom city/locality/keyword. 2. Try Lead Limit `0` and `101`. 3. Uncheck all Target Criteria. | `maxBusinesses: 0 / 101`, `targetCriteria: []` | Client & Zod backend reject invalid bounds (`400 VALIDATION_ERROR`) with clear message. | Pending execution | Not Run | High | Medium |
| TC-FIND-07 | Find Leads | Stop / Cancel active search job | Active job in `PENDING`/`DISCOVERING`/`PROCESSING` | 1. Start search. 2. Click `Stop` button. | Active `searchJobId` | `POST /api/v1/search-jobs/:id/cancel` marks job `PARTIAL`/`FAILED` (`Cancelled by user`); discovery stops before remaining categories. | Pending execution | Not Run | High | Medium |

---

## Module 3: All Businesses & Search History (`BIZ` / `HIST`)

| ID | Module | Test Scenario | Preconditions | Test Steps | Test Data | Expected Result | Actual Result | Status | Priority | Severity |
|---|---|---|---|---|---|---|---|---|---|---|
| TC-BIZ-01 | All Businesses | Stage filter, Has Website filter, and search | Discovered businesses exist | 1. Open `/businesses`. 2. Filter by Stage (`QUALIFIED`, `FAILED`), `Has Website`, Category, and text search. | `processingStatus=FAILED`, `hasWebsite=false` | Table updates with matching records, stage progress bar, and failure `lastError` tooltips. | Pending execution | Not Run | High | High |
| TC-BIZ-02 | All Businesses | Inspect Business drawer & missing-data accuracy | Business records exist | 1. Click `Inspect` on a business. 2. Review Verified/Unverified JSON and `workflowExecutions`. | Existing business ID | Displays exact `verifiedData`, `unverifiedData`, `missingFields`, and stage history without inventing missing values. | Pending execution | Not Run | High | Medium |
| TC-BIZ-03 | All Businesses | Pagination on multi-page dataset | `> 25` businesses in DB | 1. Navigate to Next / Previous pages. | `limit=25`, `page=1,2` | Page counts and rows update accurately without duplicates. | Pending execution | Not Run | Medium | Medium |
| TC-HIST-01 | Search History | Status filtering & Retry failed/partial job | `FAILED` or `PARTIAL` job exists | 1. Open `/search-history`. 2. Filter by `PARTIAL`/`FAILED`. 3. Click `Retry`. | Failed/Partial `SearchJob` | `POST /api/v1/search-jobs/:id/retry` resumes at last incomplete stage (`DATA_COLLECTION`, `WEBSITE_ANALYSIS`, or `LEAD_QUALIFICATION`). | Pending execution | Not Run | High | High |

---

## Module 4: Automated Pipeline Agents (`AGT`)

| ID | Module | Test Scenario | Preconditions | Test Steps | Test Data | Expected Result | Actual Result | Status | Priority | Severity |
|---|---|---|---|---|---|---|---|---|---|---|
| TC-AGT-01 | Discovery Agent | Deduplication across overlapping categories | Mocked Places results with same `place_id` | 1. Run `runBusinessDiscovery` across 2+ categories returning duplicate `place_id`. | Duplicate `place_id: p1` | Only 1 `Business` row upserted per `(userId, googlePlaceId)`; 1 `DATA_COLLECTION` job enqueued. | Pending execution | Not Run | Critical | High |
| TC-AGT-02 | Data Collection Agent | Normalization, verified vs unverified split & missing fields | Discovered business exists | 1. Run `runDataCollection`. 2. Inspect `verifiedData`, `unverifiedData`, `missingFields`, `dataStatus`. | Valid phone/URL vs missing website | Valid phone/URL stored in `verifiedData`; invalid stored in `unverifiedData`; missing tracked in `missingFields`; `WEBSITE_ANALYSIS` enqueued. | Pending execution | Not Run | Critical | High |
| TC-AGT-03 | Website Understanding Agent | Deterministic checks + conditional Gemini call | FastAPI `/api/v1/analyze-website` | 1. Analyze `NO_WEBSITE`, `ROBOTS_BLOCKED`, JS SPA shell, and normal `ACCESSIBLE` site. | 4 website profiles | `NO_WEBSITE` & SPA shells skip Gemini (`0` tokens); `ACCESSIBLE` site with unknown features calls Gemini; Gemini error does not crash deterministic audit. | Pending execution | Not Run | Critical | High |
| TC-AGT-04 | Lead Qualification Agent | LangGraph guardrails, priority alignment & relevance filter | Analyzed business exists | 1. Run `/api/v1/qualify-lead`. 2. Test low confidence (`<0.55`), `ROBOTS_BLOCKED`, and irrelevant opportunity. | Restaurant vs Salon categories | Priority strictly matches `leadScore`; salon strips "table reservation"; low confidence forces `NEEDS_REVIEW`; existing `Lead` skips Gemini unless `force=true`. | Pending execution | Not Run | Critical | High |
| TC-AGT-05 | CRM Integration Agent | `NOT_QUALIFIED` skip & `SearchJob` completion sync | Qualification result produced | 1. Run `saveQualifiedLead` for `NOT_QUALIFIED` and `QUALIFIED`. | Both qualification outcomes | `NOT_QUALIFIED` does not create `Lead`; `QUALIFIED` upserts `Lead`, links `LeadOpportunity`, and updates `SearchJob` status via `syncSearchJobCompletion`. | Pending execution | Not Run | Critical | High |

---

## Module 5: Email Draft Agent & Gmail OAuth (`MAIL`)

| ID | Module | Test Scenario | Preconditions | Test Steps | Test Data | Expected Result | Actual Result | Status | Priority | Severity |
|---|---|---|---|---|---|---|---|---|---|---|
| TC-MAIL-01 | Email Drafts | AI draft generation & regeneration | Qualified lead exists; AI Engine running | 1. Open `/outreach`. 2. Select lead, tone, optional angle. 3. Click `Generate Draft`, then `Regenerate AI Draft`. | `tone: consultative`, `customInstructions` | Draft saved with `status: DRAFT`, `approvedByUser: false`, `WorkflowExecution` (`EMAIL_DRAFT`) + `CommunicationHistory` logged. | Pending execution | Not Run | Critical | High |
| TC-MAIL-02 | Email Drafts | Draft editing & validation | Unsent draft selected | 1. Edit subject/body. 2. Click `Save Draft`. 3. Try saving `<3` char subject. | Valid vs `<3` char subject | Valid edits persist (`200`); invalid length rejected (`400`); sent drafts reject edits (`400 DRAFT_ALREADY_SENT`). | Pending execution | Not Run | High | Medium |
| TC-MAIL-03 | Email Drafts | Gmail OAuth connect & error visibility | Backend OAuth configured | 1. Click `Connect Gmail OAuth`. 2. Trigger `?gmail=error&reason=...` and valid `?gmail=connected`. | OAuth callback params | Error banner stays visible on `?gmail=error`; connected badge (`Gmail Connected: <email>`) renders on valid connection; Disconnect clears tokens. | Pending execution | Not Run | Critical | Critical |
| TC-MAIL-04 | Email Drafts | Recipient validation, confirmation modal & double-click prevention | Draft selected | 1. Leave recipient empty and submit. 2. Switch drafts after typing email. 3. Confirm send (mocked/controlled test only). | Empty vs valid email | Empty email blocked; switching drafts clears `recipientEmail`; confirmation modal disables buttons while `sending=true`; `approveSend: true` enforced; duplicate send returns `400 DRAFT_ALREADY_SENT`. | Pending execution | Not Run | Critical | Critical |

---

## Module 6: Qualified Leads CRM, Export, Follow-ups, Settings & Auth (`CRM`, `FU`, `SET`, `AUTH`)

| ID | Module | Test Scenario | Preconditions | Test Steps | Test Data | Expected Result | Actual Result | Status | Priority | Severity |
|---|---|---|---|---|---|---|---|---|---|---|
| TC-CRM-01 | Qualified Leads | Multi-filter search, quick CRM status update & drawer | Leads exist in CRM | 1. Filter by `minScore`, `priority`, `crmStatus`, `sortBy`. 2. Change inline CRM status. 3. Open `View` drawer and save notes. | `minScore=50`, `crmStatus=CONTACTED` | List filters/sorts accurately; inline status & drawer `notes`/`leadScore` persist via `PATCH /api/v1/leads/:id`. | Pending execution | Not Run | High | High |
| TC-CRM-02 | Qualified Leads | CSV Export & formula injection sanitization | Leads exist | 1. Click `Export CSV`. 2. Inspect headers and cells (including `=SUM(...)` test value). | Active filters + formula string | Downloads `text/csv` matching filtered leads; formula-prefixed values escaped with leading `'`. | Pending execution | Not Run | High | Medium |
| TC-CRM-03 | Qualified Leads | Delete lead with confirmation modal | Test lead exists | 1. Click `Delete` -> `Cancel`. 2. Click `Delete` -> `Delete Lead`. | Dedicated test lead | Cancel leaves lead intact; Confirm removes lead via `DELETE /api/v1/leads/:id`. | Pending execution | Not Run | Medium | High |
| TC-FU-01 | Follow-ups | Create, filter, toggle complete, Schedule View & delete | Lead exists | 1. Schedule future & past follow-up. 2. Switch List vs Schedule view. 3. Complete/Reopen & delete test follow-up. | Future & past `dueAt` | Past due marks `OVERDUE`; counts (`All`, `Upcoming`, `Overdue`, `Completed`) match; Schedule view groups by date. | Pending execution | Not Run | High | Medium |
| TC-SET-01 | Settings & Profile | Integration health status & profile update | Services running | 1. Open `/settings` and click `Refresh Status`. 2. Open `/profile` and update `fullName`. | Valid profile text | Settings displays Gemini, Google Maps, Gmail OAuth, DB, Redis, and Testing Mode without exposing secret keys. | Pending execution | Not Run | High | High |
| TC-AUTH-01 | Auth & Security | Auth bypass in dev vs strict JWT enforcement & input bounds | `NODE_ENV=test` (strict) & `development` (`TESTING_MODE=true`) | 1. Call private endpoints without token when testing bypass is off. 2. Test duplicate email registration, wrong password, XSS/SQLi payloads. | Safe XSS/SQLi strings (`<script>`, `' OR 1=1--`) | Strict mode returns `401 UNAUTHORIZED`; duplicate email returns `409`; XSS/SQLi safely parameterized by Prisma and escaped by React. | Pending execution | Not Run | Critical | Critical |
