from fastapi import FastAPI, HTTPException

from app.agents.outreach_agent import generate_outreach_with_gemini
from app.agents.website_understanding_agent import run_website_analysis
from app.config.settings import get_settings
from app.schemas.health import HealthResponse
from app.schemas.lead_qualification import (
    LeadQualificationRequest,
    LeadQualificationResponse,
)
from app.schemas.outreach import (
    OutreachGenerationRequest,
    OutreachGenerationResponse,
)
from app.schemas.website_analysis import (
    WebsiteAnalysisRequest,
    WebsiteAnalysisResponse,
)
from app.services.gemini_service import (
    GeminiInvalidResponseError,
    GeminiNotConfiguredError,
    GeminiQuotaExceededError,
)
from app.workflows.qualification_workflow import run_qualification_workflow

settings = get_settings()

app = FastAPI(
    title="MapLead AI Engine",
    version="1.0.0",
    description="Website analysis, AI lead qualification, and outreach generation service",
)


@app.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    current_settings = get_settings()
    return HealthResponse(
        status="ok",
        service="maplead-ai-engine",
        geminiConfigured=current_settings.gemini_configured,
        geminiModel=current_settings.gemini_model,
    )


@app.post("/api/v1/analyze-website", response_model=WebsiteAnalysisResponse)
def analyze_website_endpoint(payload: WebsiteAnalysisRequest) -> WebsiteAnalysisResponse:
    return run_website_analysis(payload)


def _execute_gemini_endpoint(fn):
    try:
        return fn()
    except GeminiNotConfiguredError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except GeminiQuotaExceededError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
    except GeminiInvalidResponseError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/api/v1/qualify-lead", response_model=LeadQualificationResponse)
def qualify_lead_endpoint(payload: LeadQualificationRequest) -> LeadQualificationResponse:
    return _execute_gemini_endpoint(lambda: run_qualification_workflow(payload))


@app.post("/api/v1/generate-outreach", response_model=OutreachGenerationResponse)
def generate_outreach_endpoint(payload: OutreachGenerationRequest) -> OutreachGenerationResponse:
    return _execute_gemini_endpoint(lambda: generate_outreach_with_gemini(payload))
