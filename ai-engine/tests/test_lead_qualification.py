from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from app.main import app
from app.schemas.lead_qualification import (
    GeminiQualificationOutput,
    LeadPriority,
    LeadQualificationRequest,
    QualificationOpportunity,
    QualificationStatus,
)
from app.services.gemini_service import (
    GeminiInvalidResponseError,
    GeminiNotConfiguredError,
    GeminiQuotaExceededError,
    GeminiService,
)
from app.workflows.qualification_workflow import run_qualification_workflow

client = TestClient(app)


def _mock_ai_with(output: GeminiQualificationOutput, tokens=None):
    mock_ai = MagicMock()
    mock_ai.generate_structured_json.return_value = (
        output,
        tokens or {"promptTokens": 150, "candidatesTokens": 55, "totalTokens": 205},
    )
    return mock_ai


def test_qualify_no_website_restaurant():
    req = LeadQualificationRequest(
        businessName="ABC Restaurant",
        category="Restaurants",
        location="Pune, Maharashtra",
        websiteUrl=None,
        websiteStatus="NO_WEBSITE",
        verifiedProblems=["Restaurants Website Development"],
    )
    mock_ai = _mock_ai_with(
        GeminiQualificationOutput(
            leadScore=90,
            priority=LeadPriority.LOW,  # intentionally mismatched to verify guardrail fixes to HIGH
            qualificationStatus=QualificationStatus.QUALIFIED,
            opportunities=[
                QualificationOpportunity(
                    name="Restaurant Website Development",
                    reason="No accessible business website was found on Google Maps.",
                    severity=LeadPriority.HIGH,
                )
            ],
            reason="The restaurant lacks an online website and may benefit from a web presence.",
            confidence=0.88,
            evidence=["websiteStatus=NO_WEBSITE", "category=Restaurants"],
        )
    )

    res = run_qualification_workflow(req, ai_service=mock_ai)
    assert res.leadScore == 90
    assert res.priority == LeadPriority.HIGH
    assert res.qualificationStatus == QualificationStatus.QUALIFIED
    assert res.opportunities[0].name == "Restaurant Website Development"
    assert res.tokenUsage["totalTokens"] == 205


def test_qualify_missing_features_and_website_errors():
    req = LeadQualificationRequest(
        businessName="XYZ Bistro",
        category="Restaurants",
        location="Pune",
        websiteUrl="https://xyzbistro.in",
        websiteStatus="ERROR",
        httpStatus=500,
        httpsEnabled=True,
        sslValid=True,
        mobileFriendly="FALSE",
        missingFeatures=["Table Reservation", "Online Ordering"],
        verifiedProblems=["HTTP 500", "Not mobile friendly"],
    )
    mock_ai = _mock_ai_with(
        GeminiQualificationOutput(
            leadScore=78,
            priority=LeadPriority.HIGH,
            qualificationStatus=QualificationStatus.QUALIFIED,
            opportunities=[
                QualificationOpportunity(
                    name="Website Error Resolution",
                    reason="Website returned HTTP 500 server error.",
                    severity=LeadPriority.HIGH,
                ),
                QualificationOpportunity(
                    name="Online Table Reservation",
                    reason="Table reservation system was not detected.",
                    severity=LeadPriority.HIGH,
                ),
            ],
            reason="Website is returning HTTP 500 errors and lacks reservation capability.",
            confidence=0.84,
            evidence=["httpStatus=500", "missing=Table Reservation"],
        )
    )

    res = run_qualification_workflow(req, ai_service=mock_ai)
    assert res.priority == LeadPriority.HIGH
    assert len(res.opportunities) == 2


def test_filters_irrelevant_opportunities_by_category():
    req = LeadQualificationRequest(
        businessName="Smile Dental Clinic",
        category="Dental Clinic",
        location="Pune",
        websiteUrl="https://smiledental.in",
        websiteStatus="ACCESSIBLE",
        httpStatus=200,
        missingFeatures=["Appointment Booking"],
    )
    mock_ai = _mock_ai_with(
        GeminiQualificationOutput(
            leadScore=65,
            priority=LeadPriority.MEDIUM,
            qualificationStatus=QualificationStatus.QUALIFIED,
            opportunities=[
                QualificationOpportunity(
                    name="Online Table Reservation",
                    reason="Hallucinated restaurant feature.",
                    severity=LeadPriority.HIGH,
                ),
                QualificationOpportunity(
                    name="Online Appointment Booking",
                    reason="Clinics benefit from patient appointment scheduling.",
                    severity=LeadPriority.HIGH,
                ),
            ],
            reason="Dental clinic website lacks online appointment booking.",
            confidence=0.82,
            evidence=["category=Dental Clinic", "missing=Appointment Booking"],
        )
    )

    res = run_qualification_workflow(req, ai_service=mock_ai)
    assert res.priority == LeadPriority.MEDIUM
    names = [o.name for o in res.opportunities]
    assert "Online Table Reservation" not in names
    assert "Online Appointment Booking" in names


def test_low_confidence_or_robots_blocked_forces_needs_review():
    req = LeadQualificationRequest(
        businessName="Blocked Salon",
        category="Salon",
        location="Pune",
        websiteUrl="https://blockedsalon.in",
        websiteStatus="ROBOTS_BLOCKED",
        unknownFeatures=["Contact Form", "Appointment Booking"],
    )
    mock_ai = _mock_ai_with(
        GeminiQualificationOutput(
            leadScore=50,
            priority=LeadPriority.MEDIUM,
            qualificationStatus=QualificationStatus.QUALIFIED,
            opportunities=[],
            reason="Crawling disallowed by robots.txt; manual inspection recommended.",
            confidence=0.42,
            evidence=["websiteStatus=ROBOTS_BLOCKED"],
        )
    )

    res = run_qualification_workflow(req, ai_service=mock_ai)
    assert res.qualificationStatus == QualificationStatus.NEEDS_REVIEW


def test_gemini_service_handles_malformed_json_and_quota_errors():
    service = GeminiService()

    # Malformed JSON from Gemini client after retries -> GeminiInvalidResponseError
    fake_client = MagicMock()
    bad_resp = MagicMock()
    bad_resp.text = "{not valid json"
    fake_client.models.generate_content.return_value = bad_resp

    with patch.object(service, "_get_client", return_value=fake_client):
        try:
            service.generate_structured_json(
                system_prompt="sys",
                user_prompt="user",
                response_schema=GeminiQualificationOutput,
                max_retries=2,
            )
            assert False, "Expected GeminiInvalidResponseError"
        except GeminiInvalidResponseError:
            pass

    # Quota exceeded (429 RESOURCE_EXHAUSTED) -> GeminiQuotaExceededError
    fake_client.models.generate_content.side_effect = RuntimeError(
        "429 RESOURCE_EXHAUSTED: Quota exceeded"
    )
    with patch.object(service, "_get_client", return_value=fake_client):
        try:
            service.generate_structured_json(
                system_prompt="sys",
                user_prompt="user",
                response_schema=GeminiQualificationOutput,
                max_retries=2,
            )
            assert False, "Expected GeminiQuotaExceededError"
        except GeminiQuotaExceededError:
            pass


def test_fastapi_qualify_lead_endpoint_error_codes():
    body = {
        "businessName": "ABC Restaurant",
        "category": "Restaurants",
        "location": "Pune",
        "websiteStatus": "NO_WEBSITE",
    }

    with patch(
        "app.main.run_qualification_workflow",
        side_effect=GeminiNotConfiguredError("GEMINI_API_KEY missing"),
    ):
        r503 = client.post("/api/v1/qualify-lead", json=body)
        assert r503.status_code == 503

    with patch(
        "app.main.run_qualification_workflow",
        side_effect=GeminiQuotaExceededError("429 quota exceeded"),
    ):
        r429 = client.post("/api/v1/qualify-lead", json=body)
        assert r429.status_code == 429

    with patch(
        "app.main.run_qualification_workflow",
        side_effect=GeminiInvalidResponseError("Malformed JSON"),
    ):
        r502 = client.post("/api/v1/qualify-lead", json=body)
        assert r502.status_code == 502
