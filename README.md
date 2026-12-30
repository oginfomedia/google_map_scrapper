# MapLead AI

AI-powered business lead discovery, website analysis, lead qualification, CRM, and Gmail outreach platform.

## Services

- `frontend/` — React.js + Vite + Tailwind CSS SaaS dashboard
- `backend/` — Node.js + Express.js + Prisma + BullMQ REST API (`/api/v1`)
- `ai-engine/` — Python + FastAPI + LangGraph + Google Gemini AI service

## Quick Start (Docker Compose)

1. Copy `.env.example` to `.env` inside `backend/`, `ai-engine/`, and `frontend/`.
2. Start all services:
   ```bash
   docker compose up --build
   ```
3. Run Prisma migrations inside `backend`:
   ```bash
   docker compose exec backend npx prisma migrate deploy
   ```
