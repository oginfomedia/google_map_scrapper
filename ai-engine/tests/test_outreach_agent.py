from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from app.agents.outreach_agent import generate_outreach_with_gemini
from app.main import app
from app.schemas.outreach import GeminiOutreachOutput, OutreachGenerationRequest
from app.services.gemini_service import (
    GeminiInvalidResponseError,
    GeminiNotConfiguredError,
    GeminiQuotaExceededError,
)

client = TestClient(app)


def test_generate_outreach_draft_structured_and_token_usage():
    req = OutreachGenerationRequest(
        businessName="ABC Restaurant",
        category="Restaurants",
        location="Pune, Maharashtra",
        websiteUrl=None,
        websiteStatus="NO_WEBSITE",
        websiteProblems=["No Website"],
        missingFeatures=["Table Reservation", "Online Ordering"],
        identifiedOpportunities=["Restaurant Website Development"],
        senderName="Aarav Shah",
        senderCompany="MapLead Digital",
    )

    mock_ai = MagicMock()
    mock_ai.generate_structured_json.return_value = (
        GeminiOutreachOutput(
            subject="Helping ABC Restaurant build an online presence in Pune",
            businessSpecificIntro="Hello ABC Restaurant team, I came across your restaurant listing in Pune.",
            identifiedOpportunity="Currently there is no accessible business website linked to your listing.",
            suggestedDigitalSolution="A clean website with menu highlights and table reservation could help local diners find you.",
            professionalClosing="Best regards, Aarav Shah, MapLead Digital",
            body=(
                "Hello ABC Restaurant team, I came across your restaurant listing in Pune.\n\n"
                "Currently there is no accessible business website linked to your listing.\n\n"
                "A clean website with menu highlights and table reservation could help local diners find you.\n\n"
                "Best regards, Aarav Shah, MapLead Digital"
            ),
        ),
        {"promptTokens": 120, "candidatesTokens": 85, "totalTokens": 205},
    )

    res = generate_outreach_with_gemini(req, ai_service=mock_ai)
    assert "ABC Restaurant" in res.subject
    assert "Pune" in res.businessSpecificIntro
    assert res.tokenUsage["totalTokens"] == 205
    mock_ai.generate_structured_json.assert_called_once()


def test_generate_outreach_endpoint_error_mappings():
    payload = {
        "businessName": "Test Cafe",
        "category": "Restaurants",
        "location": "Pune",
        "websiteStatus": "NO_WEBSITE",
    }

    with patch("app.main.generate_outreach_with_gemini", side_effect=GeminiNotConfiguredError("No key")):
        r503 = client.post("/api/v1/generate-outreach", json=payload)
        assert r503.status_code == 503

    with patch("app.main.generate_outreach_with_gemini", side_effect=GeminiQuotaExceededError("Quota exceeded")):
        r429 = client.post("/api/v1/generate-outreach", json=payload)
        assert r429.status_code == 429

    with patch("app.main.generate_outreach_with_gemini", side_effect=GeminiInvalidResponseError("Malformed JSON")):
        r502 = client.post("/api/v1/generate-outreach", json=payload)
        assert r502.status_code == 502
