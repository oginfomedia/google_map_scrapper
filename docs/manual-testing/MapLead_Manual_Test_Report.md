# MapLead AI – Manual QA Test Report

**Test Date:** 2026-12-29  
**Tester Role:** Senior Manual QA Tester  
**Testing Method:** Strictly Manual Verification (HTTP/REST checks against live services, FastAPI AI Engine checks, read-only PostgreSQL/Prisma verification, and Vite dev server verification; zero automated test scripts created, zero dependencies added, zero application source code modified)  
**Environment Tested:**
- Frontend Dev Server: `http://localhost:5173` (VITE)
- Backend API Server: `http://localhost:5000` (`TESTING_MODE=true`, `NODE_ENV=development`)
- Python AI Engine: `http://localhost:8000` (`gemini-3.5-flash-lite` configured)
- Database & Queue: PostgreSQL (`localhost:5432`), Redis + 6 BullMQ queues (`localhost:6379`)

> **Important Environment Constraint:** Chrome DevTools MCP (`chrome_devtools`) was not connected in this test session, so interactive live browser UI DOM interactions, CSS layout responsiveness, and live browser DevTools console monitoring could not be executed and are marked honestly as **BLOCKED**. Additionally, real email dispatch and new live Google Maps Places calls were avoided per safety/quota rules.

---

## 1. Executive Summary & Counts

| Metric | Count |
|--------|-------|
| **Total Test Cases** | **40** |
| **PASS** | **29** |
| **FAIL** | **4** |
| **BLOCKED** | **6** |
| **NOT TESTED** | **1** |

### Agents & Modules Status Overview (9 Functional Components)

Codebase inspection confirmed **6 core BullMQ pipeline & AI agents** (mapped 1:1 to `WorkflowStage` and BullMQ queues) plus **3 supporting backend operational modules** (**9 functional components total**):

| # | Agent / Supporting Module | Implementation Location | Verification Status | Notes |
|---|---|---|---|---|
| 1 | **Business Discovery Agent** | `backend/src/agents/businessDiscoveryAgent.js` | **Working** *(Quota-constrained externally)* | Options API & error handling verified; live external `places.googleapis.com` `GetPlaceRequest` daily quota currently exhausted on project `1009107332430`. |
| 2 | **Data Collection Agent** | `backend/src/agents/dataCollectionAgent.js` | **Working (Minor Defect)** | `162` completed runs, `89` `VERIFIED` + `54` `PARTIAL` businesses. Defect `MT-AGT-04`: multi-city address string (`Bengaluru, Pune`) mis-parses `city` as `Bengaluru`. |
| 3 | **Website Understanding Agent** | `ai-engine/app/agents/website_understanding_agent.py` & `websiteAnalysisService.js` | **Working** | Live checks passed for `NO_WEBSITE`, `INVALID_URL`, unreachable port `NOT_ACCESSIBLE`, and stored full `featureMap`/`sslValid`/`aiSummary`. |
| 4 | **Lead Qualification Agent** | `ai-engine/app/agents/lead_qualification_agent.py`, `qualification_workflow.py` & `leadQualificationService.js` | **Working** *(Free-tier rate limits observed historically)* | Live Gemini call returned valid score (`85`), `HIGH` priority, `QUALIFIED` status, opportunities, and `670` tokens. |
| 5 | **CRM Integration Agent** | `backend/src/agents/crmIntegrationAgent.js` | **Working** | Persists `Lead` and `LeadOpportunity` records (`85` leads, `88` `CRM_CREATION` completed runs). |
| 6 | **Email Draft / Outreach Agent** | `ai-engine/app/agents/outreach_agent.py` & `outreachService.js` | **Working** *(Owner email extraction not implemented)* | Live Gemini draft generation returned structured email (`697` tokens); DB draft & communication history retrieval verified. |
| 7 | **Follow-up Management Module** | `backend/src/services/followUpService.js` | **Working** | Overdue calculation (`2` `OVERDUE` records) and `400`/`404` validation checks passed. |
| 8 | **Analytics & Reporting Module** | `backend/src/services/analyticsService.js` | **Working** | `/analytics/overview`, `/analytics/leads`, and `/analytics/websites` match database counts exactly. |
| 9 | **Gmail OAuth & Delivery Module** | `backend/src/services/gmailService.js` | **FAILED (Config Defect)** | Auth URL (`200`) and error redirect (`302`) work, but OAuth token exchange fails with `invalid_client` (`GOOGLE_OAUTH_CLIENT_SECRET` invalid), blocking `connected: true` and email delivery. |

> **Architectural Findings on Requested Capabilities:**
> 1. **No separate Owner Email Extraction Agent exists:** `Business` and `WebsiteAnalysis` schemas do not store business owner email addresses (only boolean `hasContactInfo` is checked); recipient emails must be entered manually in `EmailDraftsPage.jsx`.
> 2. **No PIN-code Search Filter exists:** `FindLeadsPage.jsx` and `createSearchJobSchema` filter by `category`, `location` (City + Area/Locality), `maxBusinesses`, and `targetCriteria`. Postal codes (`pincode`) are only extracted post-discovery from Google Places `postal_code` into `Business.verifiedData.pincode`.

---

## 2. Complete End-to-End Workflow & Data Handoff Trace

1. **Search Creation (`POST /api/v1/search-jobs`)** -> Validated (`category`, `location`, `maxBusinesses <= 100`, `targetCriteria`), creates `SearchJob` and enqueues `business-discovery`.
2. **Discovery (`BusinessDiscoveryAgent`)** -> Uses `mapsPlacesService` & `discoveryConfig` (`23` categories / `ALL_BUSINESS_TYPES`, `5` cities / `ALL_AREAS`, `22` Pune localities), deduplicates by `googlePlaceId`, persists `Business`, enqueues `data-collection`.
3. **Data Collection (`DataCollectionAgent`)** -> Calls Google Place Details, normalizes `verifiedData` (`area`, `city`, `state`, `pincode`, `phone`, `websiteUrl`, `rating`, `reviewCount`, `openingHours`, `googleMapsUrl`), sets `dataStatus` (`VERIFIED` vs `PARTIAL` with `missingFields`), enqueues `website-analysis`.
4. **Website Analysis (`WebsiteUnderstandingAgent`)** -> Probes URL (`httpStatus`, `sslValid`, `isMobileFriendly`, `brokenLinksCount`, `robotsAllowed`, `featureMap`, `missingFeatures`, `aiSummary`), creates initial rule-based `LeadOpportunity` rows, enqueues `lead-qualification`.
5. **Lead Qualification (`LeadQualificationAgent`)** -> Sends verified website evidence + Google Maps metrics to Gemini `qualify-lead`, returns `leadScore` (`0-100`), `priority` (`HIGH`/`MEDIUM`/`LOW`), `qualificationStatus`, `confidence`, `reason`, `opportunities`, enqueues `crm-creation`.
6. **CRM Persistence (`CrmIntegrationAgent`)** -> Upserts `Lead` (`crmStatus`), saves AI `LeadOpportunity` rows, updates `Business.processingStatus` (`QUALIFIED`/`ANALYZED`), updates `SearchJob` counters/status (`COMPLETED` vs `PARTIAL` vs `FAILED`).
7. **Outreach & Follow-up (`OutreachAgent`, `GmailService`, `FollowUpService`)** -> `POST /outreach/generate` generates `EmailDraft` (`status: DRAFT`, `approvedByUser: false`) and `CommunicationHistory` (`INTERNAL`); sending requires `approveSend: true`, valid `toEmail`, and `user.gmailConnected: true`. Follow-ups track due dates and `OVERDUE` status.

---

## 3. Observed Database Snapshot (Read-Only Verification)

- **SearchJobs (`22` total):** `5 COMPLETED`, `7 PARTIAL`, `10 FAILED`
- **Businesses (`143` total):** `69 QUALIFIED`, `18 ANALYZED`, `56 FAILED` | Data status: `89 VERIFIED`, `54 PARTIAL`
- **WebsiteAnalyses (`118` total):** `68 ACCESSIBLE`, `34 NO_WEBSITE`, `11 ERROR`, `2 NOT_ACCESSIBLE`, `2 ROBOTS_BLOCKED`, `1 TIMEOUT`
- **Leads (`85` total):** `30 HIGH` (`28 QUALIFIED`, `2 NEEDS_REVIEW`), `27 MEDIUM` (`20 QUALIFIED`, `7 NEEDS_REVIEW`), `28 LOW` (`28 QUALIFIED`)
- **WorkflowExecutions:** `DISCOVERY` (`16 COMPLETED`, `18 FAILED`, `22 QUEUED`), `DATA_COLLECTION` (`162 COMPLETED`, `6 FAILED`, `168 QUEUED`), `WEBSITE_ANALYSIS` (`133 COMPLETED`, `30 FAILED`, `162 QUEUED`), `LEAD_QUALIFICATION` (`88 COMPLETED`, `35 FAILED`, `133 QUEUED`), `CRM_CREATION` (`88 COMPLETED`, `88 QUEUED`), `EMAIL_DRAFT` (`4 COMPLETED`)
- **EmailDrafts (`3` total):** `3 DRAFT` (all `approvedByUser: false`)
- **FollowUps (`2` total):** `2 OVERDUE`
- **CommunicationHistories:** `9` total

---

## 4. Detailed Manual Test Results

| Test ID | Agent/Module | Test Scenario | Expected Result | Actual Result | Status | Root Cause |
|---|---|---|---|---|---|---|
| MT-AGT-01 | Business Discovery Agent | Fetch configurable categories, cities, and dependent areas (`GET /api/v1/search-jobs/options`) and inspect historical search jobs | HTTP 200 with `ALL_BUSINESS_TYPES`, `ALL_AREAS`, categories, cities/areas, and persisted search jobs | HTTP 200 returned `ALL_BUSINESS_TYPES`, `ALL_AREAS`, 23 categories, 5 cities (Pune with 22 areas); `GET /search-jobs?limit=5` returned 22 total jobs | PASS | — |
| MT-AGT-02 | Business Discovery Agent | Verify error capture and job status transition when external Google Places quota fails (`GET /api/v1/search-jobs?status=PARTIAL`) | Failed discovery/place-detail API calls are caught cleanly and recorded on `SearchJob.errorMessage` without server crash | 7 `PARTIAL` and 10 `FAILED` jobs cleanly captured `GetPlaceRequest` daily quota error (`places.googleapis.com` project `1009107332430`) and `failedCount` | PASS | — |
| MT-AGT-03 | Data Collection Agent | Inspect normalized Google Places details (`GET /api/v1/businesses/:id` & DB `dataStatus` counts) | Structured `verifiedData` (`phone`, `address`, `pincode`, `location`, `openingHours`, `googleMapsUrl`) and accurate `VERIFIED`/`PARTIAL` split | HTTP 200 for `C Suites VJ Grand Central` returned complete `verifiedData` (`pincode: "411057"`, `dataStatus: "VERIFIED"`); DB shows 89 `VERIFIED`, 54 `PARTIAL`, 162 `COMPLETED` runs | PASS | — |
| MT-AGT-04 | Data Collection Agent | Verify `city` normalization on multi-city Google formatted address (`Hotel O Ajinkya Executive`, Wakad, Pune) | `city` should be parsed accurately as `"Pune"` | Record stored `city: "Bengaluru"` and `verifiedData.city: "Bengaluru"` from address `"..., Wakad, Bengaluru, Pune, Maharashtra 411057, India"` | FAIL | Address normalization matched `"Bengaluru"` ahead of `"Pune"` from noisy Google Places formatted address string without preferring the selected search city |
| MT-AGT-05 | Website Understanding Agent | Analyze business with no website (`websiteUrl: null`) and malformed URL (`"not a valid url"`) via `POST /api/v1/analyze-website` | HTTP 200 returning `NO_WEBSITE` and `INVALID_URL` statuses plus actionable `HIGH` opportunities | Both returned HTTP 200 (`analysisStatus: "COMPLETED"`): `NO_WEBSITE` + `"Restaurants Website Development"`, and `INVALID_URL` + `"Fix Invalid Website URL"` (`errorDetails: "Malformed website URL"`) | PASS | — |
| MT-AGT-06 | Website Understanding Agent | Analyze unreachable local endpoint (`http://127.0.0.1:59999`) via `POST /api/v1/analyze-website` | Graceful handling without crash, returning `NOT_ACCESSIBLE` with connection error details | HTTP 200 in `6549ms`; `websiteStatus: "NOT_ACCESSIBLE"`, `errorDetails` recorded `WinError 10061` connection refused, generated `WEBSITE_NOT_ACCESSIBLE` opportunity | PASS | — |
| MT-AGT-07 | Website Understanding Agent | Retrieve full stored website audit (`GET /api/v1/website-analysis/cmy89xp3d0013khlw3t4h2cga`) | HTTP 200 with SSL status, mobile friendliness, `featureMap`, `aiSummary`, and `opportunities` | HTTP 200 in `51ms` with `websiteStatus: "ACCESSIBLE"`, `httpStatus: 200`, `sslValid: true`, `isMobileFriendly: true`, full `featureMap`, `aiSummary`, and 4 opportunities | PASS | — |
| MT-AGT-08 | Lead Qualification Agent | Qualify a sample business with Gemini AI (`POST http://localhost:8000/api/v1/qualify-lead`) | HTTP 200 with `leadScore`, `priority`, `qualificationStatus`, `opportunities`, `confidence`, and `tokenUsage` | HTTP 200 in `4815ms` (`gemini-3.5-flash-lite`); returned `leadScore: 85`, `priority: "HIGH"`, `qualificationStatus: "QUALIFIED"`, `confidence: 0.95`, 3 opportunities, `670` total tokens | PASS | — |
| MT-AGT-09 | Lead Qualification Agent | Verify error logging during Gemini 429 RPM limit and 503 `UNAVAILABLE` responses in search job executions | Failures recorded cleanly in `WorkflowExecution` and `Business.lastError` with job marked `PARTIAL` | Observed 35 failed `LEAD_QUALIFICATION` executions capturing exact `429 RESOURCE_EXHAUSTED` (15 RPM Free Tier) and `503 UNAVAILABLE` messages while preserving successful sibling leads | PASS | — |
| MT-AGT-10 | CRM Integration Agent | Retrieve created CRM lead (`GET /api/v1/leads/cmy89y1fy005zkhlwuqll4tzt`) and verify score/priority distribution | HTTP 200 with lead scoring, CRM status, linked `business`, `opportunities`, `searchJob`, `emailDrafts`, `followUps`, `communicationHistories` | HTTP 200 in `65ms` with `leadScore: 65`, `priority: "MEDIUM"`, `crmStatus: "QUALIFIED"`, 4 linked opportunities; DB has 85 leads (30 HIGH, 27 MEDIUM, 28 LOW) and 88 `CRM_CREATION` completed runs | PASS | — |
| MT-AGT-11 | Email Draft / Outreach Agent | Generate personalized outreach draft via Gemini AI (`POST http://localhost:8000/api/v1/generate-outreach`) | HTTP 200 with tailored `subject`, intro, identified opportunity, solution, closing, full `body`, and `tokenUsage` | HTTP 200 in `1804ms` returned cohesive Pune cafe email (`subject`, 4 sections, `body`, `697` total tokens) referencing `QA Test Cafe` and `LCMapLead (LiteCode)` | PASS | — |
| MT-AGT-12 | Email Draft / Outreach Agent | List saved drafts (`GET /api/v1/outreach/drafts`) and inspect full draft (`GET /api/v1/outreach/drafts/cmy8j0xye0001kh2ocwoo8ez9`) | HTTP 200 with drafts list, status flags, linked business/lead/opportunities, and communication log | HTTP 200 returned 3 `DRAFT` records (`Aloraa Garden Kitchen & Bar`, `Hitchki`, `Masala Library`); detail endpoint returned full business, websiteAnalysis (`NO_WEBSITE`), opportunities, and `INTERNAL` communication history | PASS | — |
| MT-AGT-13 | Follow-up Management Module | List follow-ups (`GET /api/v1/follow-ups`) and validate invalid due date / missing leadId on `POST /api/v1/follow-ups` | Overdue follow-ups flagged automatically; invalid date returns 400 and unknown lead returns 404 | `GET` returned 2 `OVERDUE` follow-ups (`overdue: 2`); invalid `dueAt: "not-a-date"` returned `400`; nonexistent `leadId` returned `404` | PASS | — |
| MT-AGT-14 | Analytics & Reporting Module | Verify KPI overview, lead charts, and website charts (`GET /api/v1/analytics/overview`, `/leads`, `/websites`) | HTTP 200 on all 3 endpoints with accurate counts matching PostgreSQL tables | All 3 returned HTTP 200: `totalBusinessesDiscovered: 143`, `totalLeads: 85`, `qualifiedLeads: 76`, `highPriorityLeads: 30`, `businessesWithoutWebsites: 41`, `emailDrafts: 3`, `pendingFollowUps: 2` | PASS | — |
| MT-AGT-15 | Gmail OAuth & Delivery Module | Verify Gmail status (`GET /outreach/gmail/status`), auth URL (`GET /outreach/gmail/auth-url`), missing-param callback (`GET /outreach/gmail/callback`), and token exchange config | OAuth consent flow generates valid URL, exchanges code for tokens, and marks Gmail `connected: true` | `status` returned `appConfigured: true, connected: false`; `auth-url` returned valid Google OAuth URL (`redirectUri: http://localhost:5000/api/v1/outreach/gmail/callback`); empty callback redirected `302`; however `GOOGLE_OAUTH_CLIENT_SECRET` fails token exchange | FAIL | Invalid/mismatched `GOOGLE_OAUTH_CLIENT_SECRET` (28 chars) in `backend/.env` triggers `401 invalid_client: The provided client secret is invalid` during `oauth2Client.getToken` |
| MT-WF-01 | Workflow Step 2 (Search Filters) | Verify City/Area/Category filter support vs. requested PIN-code-wise search filter | User can filter searches by City, Area, Category, and PIN code | City, dependent Area dropdown (`22` Pune localities + `ALL_AREAS`), and Category (`23` + `ALL_BUSINESS_TYPES`) work via `/search-jobs/options`, **but** no PIN-code filter field exists in `FindLeadsPage.jsx` or `createSearchJobSchema` | FAIL | Feature not implemented (`pincode` is only extracted post-discovery from Google Places `postal_code` into `verifiedData.pincode`, not accepted as a search input) |
| MT-WF-02 | Workflow Steps 1–4 (E2E Search Run) | Execute a brand-new live `POST /api/v1/search-jobs` end-to-end Google Maps run during test session | New search job discovers businesses and runs all stages to `COMPLETED` | Not executed live during session; existing `GetPlaceRequest` daily quota already exceeded (`project_number:1009107332430`) and rule prohibits unnecessary Maps API quota spend | BLOCKED | External Google Places API daily `GetPlaceRequest` quota exhausted |
| MT-WF-03 | Workflow Steps 6 & 11 (Owner Email) | Verify automatic business owner email extraction from website/Google Maps and auto-fill in outreach | System extracts business owner/contact email and populates recipient automatically | `Business` schema and `WebsiteAnalysis` contain zero email fields (Analyzer only sets boolean `hasContactInfo`); drafts contain no recipient email and require manual user input | FAIL | Feature not implemented in Google Maps collection or website analyzer (`hasContactInfo` boolean only; no email address parser/storage) |
| MT-WF-04 | Workflow Steps 3–10 (Pipeline Handoff) | Trace data passing from Business -> WebsiteAnalysis -> LeadQualification -> Lead -> EmailDraft | Every stage receives and preserves upstream IDs, website findings, opportunities, and scores | Inspected `cmy89xp3d0013khlw3t4h2cga` (`C Suites`) and `cmy8j0xye0001kh2ocwoo8ez9` (`Aloraa`): `searchJobId`, `businessId`, `leadId`, `websiteAnalysis`, `opportunities`, `leadScore`, and `WorkflowExecution` stages align seamlessly | PASS | — |
| MT-WF-05 | Workflow Step 12 (Email Approval) | Attempt to send draft without approval (`POST /api/v1/outreach/drafts/:id/send` with `approveSend: false`) | Request rejected with HTTP 400 and no email sent | Returned `400 Bad Request` (`26ms`); draft remained `status: "DRAFT"`, `approvedByUser: false`, `sentAt: null` | PASS | — |
| MT-WF-06 | Workflow Step 13 (Email Sending) | Execute approved Gmail send end-to-end for a controlled test address | Provider sends email and updates draft `status: "SENT"`, `sentAt`, `gmailMessageId` | Not executed because Gmail OAuth is `connected: false` (`invalid_client`) and user approval was not granted to send a real email | BLOCKED | Invalid `GOOGLE_OAUTH_CLIENT_SECRET` prevents Gmail connection + explicit safety restriction against unapproved email dispatch |
| MT-WF-07 | Workflow Steps 14–15 (Lead Query & CSV Export) | Filter qualified high-priority leads (`GET /api/v1/leads?limit=2&priority=HIGH&crmStatus=QUALIFIED`) and export CSV (`GET /api/v1/leads/export?limit=3`) | JSON filtered leads + valid `text/csv` attachment returned | Leads endpoint returned 200 (`total: 28` HIGH/QUALIFIED records); CSV export returned 200 (`text/csv; charset=utf-8`, 86 lines) | PASS | — |
| MT-FE-01 | Frontend Vite Server | Verify frontend development server serves the React entry HTML (`http://localhost:5173/` and `http://127.0.0.1:5173/`) | HTTP 200 HTML response served cleanly | Both URLs returned `HTTP 200` (`635` bytes) | PASS | — |
| MT-FE-02 | Frontend Dashboard & Analytics UI | Verify Dashboard KPI cards, Recharts graphs, sidebar collapse/navigation, loading skeletons, and empty states in browser | All widgets render real API data accurately without layout breaks or JS errors | Could not interact with rendered DOM in a live browser | BLOCKED | Chrome DevTools MCP (`chrome_devtools`) server is unavailable/disconnected in this environment |
| MT-FE-03 | Frontend Find Leads & Agent Pages UI | Verify City/Area/Category filter UI, search validation messages, and stage progress indicators in browser | Dependent Area dropdown updates on City selection; validation and progress badges render cleanly | Could not interact with rendered DOM in a live browser | BLOCKED | Chrome DevTools MCP (`chrome_devtools`) server is unavailable/disconnected in this environment |
| MT-FE-04 | Frontend CRM, Outreach & Follow-up UI | Verify Lead Details modal, `ConfirmModal` send prompt, email draft editor, and pagination controls in browser | Modals open/close, table pagination updates, and error/success banners render properly | Could not interact with rendered DOM in a live browser | BLOCKED | Chrome DevTools MCP (`chrome_devtools`) server is unavailable/disconnected in this environment |
| MT-FE-05 | Frontend Responsive UI & Browser Console | Verify desktop/tablet/mobile layouts and absence of runtime browser console errors | Zero uncaught console/React errors and responsive sidebar/grid behavior across viewports | Could not inspect browser DevTools console or responsive viewport rendering | BLOCKED | Chrome DevTools MCP (`chrome_devtools`) server is unavailable/disconnected in this environment |
| MT-BE-01 | Backend & Infrastructure Health | Check `/api/v1/health`, `http://localhost:8000/health`, and `/api/v1/settings/integrations` | HTTP 200; DB, Redis, AI Engine connected; all 6 BullMQ queues listed | Backend 200 (`queues`: 6, `database: connected`, `redis: connected`, `aiEngine: connected`); AI Engine 200 (`geminiConfigured: true`, `gemini-3.5-flash-lite`); Integrations 200 | PASS | — |
| MT-BE-02 | Database Connectivity & Integrity | Run read-only Prisma `groupBy`/`count` queries across all 9 schema models | Zero query errors; relational integrity across SearchJobs, Businesses, Analyses, Leads, Drafts, FollowUps | Executed cleanly: 22 SearchJobs, 143 Businesses, 118 WebsiteAnalyses, 85 Leads, 3 EmailDrafts, 2 FollowUps, 9 CommunicationHistories | PASS | — |
| MT-BE-03 | Authentication & Testing Mode | Verify Testing Mode active profile (`GET /api/v1/auth/profile`) and rejected login (`POST /api/v1/auth/login` wrong password) | Profile returns active testing user (`testing-dev@maplead.local`); wrong password returns 401 | Profile returned `HTTP 200` (`id: cmy17qr8j0000khz4um9fhhar`, `fullName: "LCMapLead"`); wrong password returned `HTTP 401 Unauthorized` | PASS | — |
| MT-BE-04 | Workflow Execution API | Fetch single workflow (`GET /api/v1/workflows/cmy8j0xzr0003kh2oeld6cfrz`) and nonexistent ID (`GET /api/v1/workflows/nonexistent_id_999`) | Valid ID returns HTTP 200 with `stage`, `status`, `tokenUsage`; missing ID returns 404 | Valid ID returned HTTP 200 (`stage: "EMAIL_DRAFT"`, `status: "COMPLETED"`, `738` total tokens); unknown ID returned `404 Not Found` | PASS | — |
| MT-BE-05 | Live CRM / Draft / Follow-up Mutations | Execute live `PATCH /leads/:id`, valid `POST /follow-ups`, and `PATCH /outreach/drafts/:id` DB updates | Records update in PostgreSQL and return HTTP 200/201 | Intentionally not executed against existing records per non-destructive manual testing rule | NOT TESTED | Preserved existing database records (`PATCH`/`POST` validation paths were verified separately) |
| MT-NEG-01 | Negative / Search Job Validation | Submit empty category/location and boundary `maxBusinesses: 101` (`POST /api/v1/search-jobs`) | HTTP 400 validation rejection without enqueuing jobs | Both returned `400 Bad Request`; `location: ""` also returned `400 Bad Request` (`6ms`) | PASS | — |
| MT-NEG-02 | Negative / Query Filter Validation | Pass invalid enums to list endpoints (`?processingStatus=INVALID_ENUM` on `/businesses`, `?priority=INVALID_PRIORITY` on `/leads`) | HTTP 400 validation error | Both returned `400 Bad Request` (`7ms` and `6ms`) | PASS | — |
| MT-NEG-03 | Negative / Non-existent IDs (404) | Query/mutate unknown ID across `search-jobs`, `businesses`, `leads`, `outreach/drafts`, `website-analysis`, `outreach/generate` | HTTP 404 Not Found across all endpoints | All 6 endpoints returned `404 Not Found` cleanly within `5-20ms` | PASS | — |
| MT-NEG-04 | Negative / Outreach Input Validation | Send invalid email (`"not-an-email"`) to `/send` and short subject (`"Hi"`) to `PATCH /outreach/drafts/:id` | HTTP 400 validation error without modifying DB or calling Gmail | Both returned `400 Bad Request` (`6ms` and `7ms`) | PASS | — |
| MT-NEG-05 | Negative / Auth Input Validation | Submit invalid registration (`email: "bad"`, `password: "123"`, `fullName: "A"`) and profile update (`fullName: "A"`) | HTTP 400 validation error | Both returned `400 Bad Request` (`4ms` and `7ms`) | PASS | — |
| MT-NEG-06 | Negative / AI Engine Offline & Timeout Handling | Verify stored failure behavior when AI Engine (`:8000`) was unreachable or exceeded 25s timeout | Worker catches failure, logs clear error on `Business.lastError` and `SearchJob.errorMessage`, avoids crash | DB inspection confirmed `ECONNREFUSED ::1:8000` and `"timeout of 25000ms exceeded"` logged cleanly on failed businesses & `PARTIAL` search jobs | PASS | — |
| MT-NEG-07 | Security / SQLi & XSS Search Payloads | Query `GET /api/v1/businesses?search=<script>alert(1)</script>` and `?search=' OR 1=1--` | Parameterized query treats payload literally (`total: 0`), zero SQL error or crash | Both returned `HTTP 200` with `items: []`, `total: 0` (`49ms` and `38ms`) | PASS | — |
| MT-NEG-08 | Security / Secret Protection | Inspect `GET /api/v1/settings/integrations` and `GET /api/v1/outreach/gmail/auth-url` for credential leaks | API keys, DB credentials, Gemini key, and `GOOGLE_OAUTH_CLIENT_SECRET` must never be returned in responses | `settings/integrations` returned boolean status/model flags only; `auth-url` exposed public `client_id` and `redirect_uri` only (no secret leaked) | PASS | — |

---

## 5. Defects & Root Causes Identified

1. **Defect #1 (High – Config / Integration): Gmail OAuth Token Exchange Fails (`MT-AGT-15`, blocks `MT-WF-06`)**
   - **Symptom:** Connecting a Gmail account fails during Google OAuth callback; `GET /api/v1/outreach/gmail/status` remains `connected: false`, preventing email dispatch.
   - **Root Cause:** `GOOGLE_OAUTH_CLIENT_SECRET` in `backend/.env` is an invalid/mismatched 28-character secret (`invalid_client: The provided client secret is invalid.` returned by Google's token endpoint inside `handleGmailOAuthCallback`).
   - **Recommendation:** Replace `GOOGLE_OAUTH_CLIENT_SECRET` (and matching `GOOGLE_OAUTH_CLIENT_ID` if needed) in `backend/.env` with the active Google Cloud Console OAuth Web Client secret for redirect URI `http://localhost:5000/api/v1/outreach/gmail/callback`, restart the backend, and reconnect Gmail.

2. **Defect #2 (Medium – Missing Requested Feature): No Business Owner Email Extraction (`MT-WF-03`)**
   - **Symptom:** Business records and generated outreach drafts lack a recipient email address (`EmailDraftsPage.jsx` requires manual recipient entry).
   - **Root Cause:** Google Maps Places API (New) used in `mapsPlacesService.js` does not supply business owner email addresses, and `ai-engine/app/services/website_checker.py` only evaluates a boolean `hasContactInfo` indicator rather than parsing/storing email addresses on `Business` or `WebsiteAnalysis`.
   - **Recommendation:** If automatic business email population is desired, add an optional `contactEmails` extraction step in `website_checker.py` (scanning `mailto:` links and public contact pages for accessible websites) and expose it to `EmailDraftsPage.jsx` while keeping manual override.

3. **Defect #3 (Medium – Missing Requested Feature): No PIN-Code-Wise Search Filter (`MT-WF-01`)**
   - **Symptom:** Users cannot search Google Maps specifically by entering a postal/PIN code filter.
   - **Root Cause:** `FindLeadsPage.jsx` and `searchJobValidators.js` only accept `category`, `location` (City + Area/Locality), `maxBusinesses`, and `targetCriteria`. `pincode` is only extracted post-collection from Google address components into `Business.verifiedData.pincode`.
   - **Recommendation:** Add an optional `pincode` field in `FindLeadsPage.jsx` and `createSearchJobSchema` (appending PIN code to the location query and/or filtering/validating `verifiedData.pincode`).

4. **Defect #4 (Low – Data Normalization): Multi-City Address City Misclassification (`MT-AGT-04`)**
   - **Symptom:** `Hotel O Ajinkya Executive` in Wakad, Pune was stored with `city: "Bengaluru"`.
   - **Root Cause:** The Google Places formatted address contains `"...Wakad, Bengaluru, Pune, Maharashtra 411057, India"`, and city normalization selected `"Bengaluru"` instead of matching the search location's city (`"Pune"`) or administrative locality component.
   - **Recommendation:** Update city extraction in `backend/src/utils/normalizers.js` / `mapsPlacesService.js` to prioritize structured `addressComponents` (`locality` / `administrative_area_level_2`) and validate against the requested city when present.

---

## 6. Operational Risks & Recommendations (External APIs)

- **Google Maps Places API Daily Quota Exhausted (`GetPlaceRequest`):** Multiple historical search jobs (`7 PARTIAL`, `10 FAILED`) stopped mid-run with `Quota exceeded for quota metric 'GetPlaceRequest'`. Consider caching `Place Details` by `googlePlaceId` in PostgreSQL before calling `getPlaceDetails` on re-discovered businesses, and using `Text Search` field masks to minimize redundant Place Detail calls.
- **Gemini Free Tier Rate Limit (`15 RPM` on `gemini-3.5-flash-lite`) & 503 Demand Spikes:** Concurrent BullMQ workers triggered `429 RESOURCE_EXHAUSTED` during batch qualification (`35` failed `LEAD_QUALIFICATION` logs). Add a BullMQ rate limiter (e.g., max 10–12 jobs/min on `lead-qualification`) and exponential backoff honoring `retryDelay` on `429`/`503`.
- **Browser E2E Verification (`BLOCKED`):** Re-run UI checks (`MT-FE-02` through `MT-FE-05`) once Chrome DevTools MCP is connected or via an approved manual browser walkthrough by the user.
