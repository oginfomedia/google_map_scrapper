# MapLead AI — Master QA Test Plan

## 1. Document Control
- **Application:** MapLead AI (Google Maps AI Scraper, Website Analyzer, Lead Qualification, CRM & Outreach Platform)
- **Workspace:** `d:\GoogleMap_AI_Scrapper`
- **Prepared By:** Senior QA Engineer
- **Current Environment Mode:** Local Development (`NODE_ENV=development`, `TESTING_MODE=true`)

---

## 2. System Under Test (Inspected Architecture)

| Service / Layer | Technology Stack | Port / Endpoint | Existing Test Framework |
|---|---|---|---|
| **Frontend** | React 19, Vite 7, Tailwind CSS 3, Recharts 2, Lucide React, Axios | `http://localhost:5173` | None installed (`vite build` verified) |
| **Backend API** | Node.js, Express 4, Prisma 6, Zod, BullMQ 5, `googleapis` | `http://localhost:5000/api/v1` | Vitest 3 + Supertest 7 (`10` test files) |
| **AI Engine** | Python 3.12+, FastAPI, LangGraph, Google GenAI SDK, BeautifulSoup4, Pydantic | `http://localhost:8000` | Pytest 8 (`4` test files in `ai-engine/tests/`) |
| **Database & Queue** | PostgreSQL (`5432`), Redis (`6379`), BullMQ worker runner | Local TCP | Prisma schema (`9` models, `11` enums) |

---

## 3. Scope of Testing

### In-Scope Modules
1. **Dashboard & Navigation** (`DashboardPage.jsx`, `Layout.jsx`, `AnalyticsCharts.jsx`, `/api/v1/analytics/*`)
2. **Find Leads & Area-wise All Business Types Search** (`FindLeadsPage.jsx`, `discoveryConfig.js`, `mapsPlacesService.js`, `searchJobService.js`, `normalizers.js`)
3. **All Businesses & Search History** (`BusinessesPage.jsx`, `SearchHistoryPage.jsx`, `/api/v1/businesses`, `/api/v1/search-jobs`)
4. **AI & Automation Agents**:
   - Business Discovery Agent (`businessDiscoveryAgent.js`, `business-discovery` queue)
   - Data Collection Agent (`dataCollectionAgent.js`, `data-collection` queue)
   - Website Understanding Agent (`websiteAnalysisService.js`, `website_understanding_agent.py`, `website_checker.py`, `website-analysis` queue)
   - Lead Qualification Agent (`leadQualificationService.js`, `qualification_workflow.py`, `lead_qualification_agent.py`, `lead-qualification` queue)
   - CRM Integration Agent (`crmIntegrationAgent.js`, `crm-creation` queue)
   - Email Draft / Outreach Agent (`outreachService.js`, `outreach_agent.py`, `email-draft-generation` queue)
5. **Email Drafts & Gmail OAuth 2.0** (`EmailDraftsPage.jsx`, `ConfirmModal.jsx`, `gmailService.js`, `/api/v1/outreach/*`)
6. **Qualified Leads CRM & CSV Export** (`QualifiedLeadsPage.jsx`, `LeadDetailModal.jsx`, `leadService.js`, `/api/v1/leads/*`)
7. **Follow-up Management** (`FollowUpsPage.jsx`, `followUpService.js`, `/api/v1/follow-ups/*`)
8. **Settings, Workflows, Health & Auth** (`SettingsPage.jsx`, `ProfilePage.jsx`, `LoginPage.jsx`, `RegisterPage.jsx`, `authMiddleware.js`, `workflowController.js`)
9. **Non-Functional Checks**: Input validation, auth bypass/JWT enforcement, secret redaction, XSS/SQLi resilience, API latency, concurrency, duplicate request handling.

### Out-of-Scope / Safety Boundaries
- Live email sending to real business owners (or any live test email without explicit user approval and valid Gmail OAuth credentials).
- Destructive database mutations on existing production/dev business records.
- Paid Google Places API quota exhaustion (automated tests mock Google Places HTTP calls; live checks avoid triggering unmocked multi-category Google Maps scrapes).
- Re-enabling strict login blocking when `TESTING_MODE=true` is intentionally active for local testing (auth enforcement is tested in isolated `NODE_ENV=test` / JWT-enforced runs).

---

## 4. Test Environment & Tooling Check

| Tool / Service | Current Status | Notes |
|---|---|---|
| PostgreSQL (`5432`) | Running | Seeded dev DB (`1` dev user, existing businesses/leads) |
| Redis (`6379`) | Running | BullMQ queues active |
| Backend (`5000`) & Workers | Running | `TESTING_MODE=true` |
| AI Engine (`8000`) | Running | FastAPI + Gemini configured |
| Frontend (`5173`) | Running | Vite dev server |
| Backend Vitest + Supertest | Ready | `cd backend && npm test` |
| AI Engine Pytest | Ready | `cd ai-engine && .\.venv\Scripts\pytest` |
| Browser E2E (Chrome DevTools MCP / Playwright) | **Not Connected** | Chrome DevTools MCP is disconnected and `@playwright/test` is not installed (`package.json` cannot add dependencies without approval). Browser UI tests will be marked `Blocked` unless Chrome DevTools is connected or Playwright installation is approved. |

---

## 5. Defect Reporting & Fixing Policy
- All defects discovered during execution will be logged in `qa/05_Bug_Report.md` with exact reproduction steps, root cause, expected vs. actual results, affected files/functions, and minimal proposed fix.
- Application business logic will **not** be modified automatically during testing without explicit user approval.

---

## 6. QA Deliverables (`d:\GoogleMap_AI_Scrapper\qa\`)
- `01_Test_Plan.md` — This test plan
- `02_Manual_Test_Cases.md` — Detailed manual test cases across all modules
- `03_Automated_Test_Suite_Summary.md` / automated test scripts in `backend/tests/` & `ai-engine/tests/`
- `04_Test_Execution_Report.md` — Final run summary & counts
- `05_Bug_Report.md` — Documented defects & proposed fixes
- `06_API_Testing_Report.md` — Endpoint-by-endpoint API, security & latency verification
- `07_Regression_Test_Checklist.md` — Release regression checklist
- `08_Requirements_Traceability_Matrix.md` — Requirement-to-test mapping
