# MapLead AI — Regression Test Checklist

| # | Area | Verification Item | Automated Coverage | Execution Status |
|---|---|---|---|---|
| 1 | Health & Infra | `GET /health` returns DB, Redis, and all 6 BullMQ queues | `backend/tests/health.test.js` | Pending |
| 2 | Auth & Security | Register, Login, Profile read/update, `401` without JWT, secret stripping | `backend/tests/auth.test.js` | Pending |
| 3 | Encryption | AES-256-GCM encrypt/decrypt and tamper rejection for OAuth tokens | `backend/tests/encryption.test.js` | Pending |
| 4 | Normalizers & Area Filter | Phone/URL normalization, structured address extraction, Baner/Wakad area matching | `backend/tests/normalizers.test.js` + `discoveryAndCollection.test.js` | Pending |
| 5 | Discovery & Search Jobs | City/Area/All Business Types search, deduplication, retry, cancel, `503` checks | `backend/tests/discoveryAndCollection.test.js` | Pending |
| 6 | Website Analysis | Deterministic checks, `NO_WEBSITE`, `ROBOTS_BLOCKED`, SPA skip, Gemini semantic step | `ai-engine/tests/test_website_analysis.py` + `backend/tests/websiteAnalysis.test.js` | Pending |
| 7 | Lead Qualification | 3-node LangGraph workflow, score/priority clamping, category opportunity guardrails | `ai-engine/tests/test_lead_qualification.py` + `backend/tests/leadQualification.test.js` | Pending |
| 8 | CRM & Analytics | Lead filtering, sorting, CSV export escaping, overview/leads/websites analytics | `backend/tests/crmAndAnalytics.test.js` | Pending |
| 9 | Outreach & Gmail OAuth | Draft generation/regeneration, Gmail OAuth callback, `approveSend: true` gate | `ai-engine/tests/test_outreach_agent.py` + `backend/tests/outreachAndFollowUps.test.js` | Pending |
| 10 | Follow-ups | Create, overdue sync, complete/reopen, delete | `backend/tests/outreachAndFollowUps.test.js` | Pending |
| 11 | Frontend Build | `vite build` succeeds with zero bundle/import/syntax errors | `cd frontend && npm run build` | Pending |
| 12 | Live API, Security & Perf | Non-destructive live HTTP validation, XSS/SQLi safety, response latency & concurrency | QA live verification script | Pending |
