# MapLead AI — Requirements Traceability Matrix (RTM)

| Req ID | Requirement / Module | Source Files | Test Case IDs | Automated Test Reference |
|---|---|---|---|---|
| REQ-01 | Dashboard KPIs, Analytics Charts & Navigation | `DashboardPage.jsx`, `AnalyticsCharts.jsx`, `Layout.jsx`, `analyticsService.js` | TC-DASH-01 to TC-DASH-04 | `crmAndAnalytics.test.js` |
| REQ-02 | Find Leads (City, Searchable Area, All Business Types, Limit, Cancel) | `FindLeadsPage.jsx`, `discoveryConfig.js`, `searchJobService.js`, `mapsPlacesService.js` | TC-FIND-01 to TC-FIND-07 | `discoveryAndCollection.test.js` |
| REQ-03 | All Businesses Pipeline & Search History Retry | `BusinessesPage.jsx`, `SearchHistoryPage.jsx`, `businessService.js` | TC-BIZ-01 to TC-BIZ-03, TC-HIST-01 | `discoveryAndCollection.test.js` |
| REQ-04 | Business Discovery & Data Collection Agents | `businessDiscoveryAgent.js`, `dataCollectionAgent.js`, `normalizers.js` | TC-AGT-01, TC-AGT-02 | `discoveryAndCollection.test.js`, `normalizers.test.js` |
| REQ-05 | Website Understanding Agent (Tech Checks + Gemini) | `websiteAnalysisService.js`, `website_understanding_agent.py`, `website_checker.py` | TC-AGT-03 | `websiteAnalysis.test.js`, `test_website_analysis.py` |
| REQ-06 | Lead Qualification Agent (LangGraph + Guardrails) | `leadQualificationService.js`, `qualification_workflow.py`, `lead_qualification_agent.py` | TC-AGT-04 | `leadQualification.test.js`, `test_lead_qualification.py` |
| REQ-07 | CRM Integration Agent & Completion Sync | `crmIntegrationAgent.js`, `searchJobProgressService.js` | TC-AGT-05 | `leadQualification.test.js`, `crmAndAnalytics.test.js` |
| REQ-08 | Email Draft Agent & Gmail OAuth Sending | `EmailDraftsPage.jsx`, `ConfirmModal.jsx`, `outreachService.js`, `gmailService.js`, `outreach_agent.py` | TC-MAIL-01 to TC-MAIL-04 | `outreachAndFollowUps.test.js`, `test_outreach_agent.py` |
| REQ-09 | Lead Management CRM & CSV Export | `QualifiedLeadsPage.jsx`, `LeadDetailModal.jsx`, `leadService.js`, `csvExporter.js` | TC-CRM-01 to TC-CRM-03 | `crmAndAnalytics.test.js` |
| REQ-10 | Follow-up Management | `FollowUpsPage.jsx`, `followUpService.js` | TC-FU-01 | `outreachAndFollowUps.test.js` |
| REQ-11 | Settings, Profile, Auth, Security & Performance | `SettingsPage.jsx`, `ProfilePage.jsx`, `authMiddleware.js`, `encryption.js` | TC-SET-01, TC-AUTH-01 | `auth.test.js`, `encryption.test.js`, `database.test.js`, `health.test.js` |
