from unittest.mock import MagicMock, patch

import requests
from fastapi.testclient import TestClient

from app.agents.website_understanding_agent import run_website_analysis
from app.main import app
from app.schemas.website_analysis import (
    FeatureStatus,
    MobileFriendlyStatus,
    RefinedFeatureItem,
    SemanticWebsiteUnderstandingOutput,
    WebsiteAnalysisRequest,
    WebsiteStatus,
)

client = TestClient(app)


def _mock_response(status_code=200, text="", url="https://example.com", history=None):
    resp = MagicMock()
    resp.status_code = status_code
    resp.text = text
    resp.url = url
    resp.history = history or []
    return resp


def test_business_without_website():
    result = run_website_analysis(
        WebsiteAnalysisRequest(
            businessName="ABC Restaurant",
            category="Restaurants",
            websiteUrl=None,
        )
    )
    assert result.hasWebsite is False
    assert result.websiteStatus == WebsiteStatus.NO_WEBSITE
    assert result.analysisStatus == "COMPLETED"
    assert any(o.opportunityType == "NO_WEBSITE" for o in result.opportunities)


def test_invalid_website_url():
    result = run_website_analysis(
        WebsiteAnalysisRequest(
            businessName="Broken URL Cafe",
            category="Restaurants",
            websiteUrl="not_a_domain",
        )
    )
    assert result.websiteStatus == WebsiteStatus.INVALID_URL
    assert any(o.opportunityType == "INVALID_WEBSITE_URL" for o in result.opportunities)


def test_valid_https_restaurant_website_with_features():
    html = """
    <html>
      <head>
        <title>Spice Garden Pune</title>
        <meta name="description" content="Authentic dining in Pune" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      </head>
      <body>
        <h1>Welcome to Spice Garden</h1>
        <nav>
          <a href="/menu">Menu</a>
          <a href="/order">Order Online</a>
          <a href="/reserve">Book a Table</a>
          <a href="/contact">Contact Us</a>
        </nav>
        <form><input type="email" /><textarea name="message"></textarea></form>
        <a href="tel:+912025531234">+91 20 2553 1234</a>
      </body>
    </html>
    """
    session = MagicMock()
    session.get.side_effect = [
        _mock_response(200, "User-agent: *\nAllow: /\n", "https://spicegarden.in/robots.txt"),
        _mock_response(200, html, "https://spicegarden.in/"),
        _mock_response(200, html, "https://spicegarden.in/menu"),
    ]
    session.head.return_value = _mock_response(200, "", "https://spicegarden.in/menu")

    with patch("app.services.website_checker.inspect_ssl_certificate", return_value=(True, "2027-01-01T00:00:00+00:00")):
        result = run_website_analysis(
            WebsiteAnalysisRequest(
                businessName="Spice Garden",
                category="Restaurants",
                websiteUrl="https://spicegarden.in",
                useAi=False,
            ),
            session=session,
        )

    assert result.websiteStatus == WebsiteStatus.ACCESSIBLE
    assert result.httpStatus == 200
    assert result.httpsEnabled is True
    assert result.sslValid is True
    assert result.mobileFriendly == MobileFriendlyStatus.TRUE
    assert result.hasContactInfo is True
    assert "Online Ordering" in result.detectedFeatures
    assert "Table Reservation" in result.detectedFeatures
    assert "Contact Form" in result.detectedFeatures
    assert "Product or Service Catalog" in result.detectedFeatures
    assert result.brokenLinksCount == 0


def test_redirects_http_to_https_and_detects_missing_salon_features():
    html = """
    <html>
      <head><title>Glow Salon</title></head>
      <body>
        <h1>Glow Beauty Studio</h1>
        <nav>
          <a href="/about">About</a>
          <a href="/gallery">Gallery</a>
          <a href="/team">Team</a>
        </nav>
        <p>Visit us in Pune.</p>
      </body>
    </html>
    """
    session = MagicMock()
    session.get.side_effect = [
        _mock_response(404, "", "https://glowsalon.in/robots.txt"),
        _mock_response(200, html, "https://glowsalon.in/", history=[MagicMock()]),
    ]
    session.head.side_effect = [
        _mock_response(404, "", "https://glowsalon.in/about"),
        _mock_response(200, "", "https://glowsalon.in/gallery"),
        _mock_response(200, "", "https://glowsalon.in/team"),
    ]

    with patch("app.services.website_checker.inspect_ssl_certificate", return_value=(True, None)):
        result = run_website_analysis(
            WebsiteAnalysisRequest(
                businessName="Glow Salon",
                category="Salon",
                websiteUrl="http://glowsalon.in",
                useAi=False,
            ),
            session=session,
        )

    assert result.websiteStatus == WebsiteStatus.ACCESSIBLE
    assert result.redirectCount == 1
    assert result.finalUrl == "https://glowsalon.in/"
    assert result.httpsEnabled is True
    assert result.mobileFriendly == MobileFriendlyStatus.FALSE
    assert result.brokenLinksCount == 1
    assert "Appointment Booking" in result.missingFeatures
    assert "Product or Service Catalog" in result.missingFeatures
    assert any(o.opportunityType == "MISSING_APPOINTMENT_BOOKING" for o in result.opportunities)
    assert any(o.opportunityType == "POOR_MOBILE_EXPERIENCE" for o in result.opportunities)
    assert any(o.opportunityType == "BROKEN_INTERNAL_LINKS" for o in result.opportunities)


def test_inaccessible_website_connection_error():
    session = MagicMock()
    session.get.side_effect = [
        _mock_response(404, "", "https://downsite.in/robots.txt"),
        requests.exceptions.ConnectionError("DNS resolution failed"),
    ]
    result = run_website_analysis(
        WebsiteAnalysisRequest(
            businessName="Down Bistro",
            category="Restaurants",
            websiteUrl="https://downsite.in",
        ),
        session=session,
    )
    assert result.websiteStatus == WebsiteStatus.NOT_ACCESSIBLE
    assert any(o.opportunityType == "WEBSITE_NOT_ACCESSIBLE" for o in result.opportunities)


def test_website_timeout():
    session = MagicMock()
    session.get.side_effect = [
        _mock_response(404, "", "https://slowsite.in/robots.txt"),
        requests.exceptions.Timeout("Read timed out"),
    ]
    result = run_website_analysis(
        WebsiteAnalysisRequest(
            businessName="Slow Cafe",
            category="Restaurants",
            websiteUrl="https://slowsite.in",
        ),
        session=session,
    )
    assert result.websiteStatus == WebsiteStatus.TIMEOUT
    assert any(o.opportunityType == "WEBSITE_TIMEOUT" for o in result.opportunities)


def test_invalid_ssl_error():
    session = MagicMock()
    session.get.side_effect = [
        _mock_response(404, "", "https://badssl.in/robots.txt"),
        requests.exceptions.SSLError("certificate verify failed"),
    ]
    result = run_website_analysis(
        WebsiteAnalysisRequest(
            businessName="Bad SSL Shop",
            category="Shop",
            websiteUrl="https://badssl.in",
        ),
        session=session,
    )
    assert result.websiteStatus == WebsiteStatus.ERROR
    assert result.sslValid is False
    assert any(o.opportunityType == "WEBSITE_NOT_SECURE" for o in result.opportunities)


def test_http_500_error():
    session = MagicMock()
    session.get.side_effect = [
        _mock_response(404, "", "https://errsite.in/robots.txt"),
        _mock_response(500, "Internal Server Error", "https://errsite.in/"),
    ]
    with patch("app.services.website_checker.inspect_ssl_certificate", return_value=(True, None)):
        result = run_website_analysis(
            WebsiteAnalysisRequest(
                businessName="Error Clinic",
                category="Clinic",
                websiteUrl="https://errsite.in",
            ),
            session=session,
        )
    assert result.websiteStatus == WebsiteStatus.ERROR
    assert result.httpStatus == 500
    assert any(o.opportunityType == "WEBSITE_ERROR" for o in result.opportunities)


def test_robots_txt_blocked_keeps_features_unknown():
    session = MagicMock()
    session.get.side_effect = [
        _mock_response(200, "User-agent: *\nDisallow: /\n", "https://private.in/robots.txt"),
    ]
    result = run_website_analysis(
        WebsiteAnalysisRequest(
            businessName="Private Shop",
            category="Shop",
            websiteUrl="https://private.in",
        ),
        session=session,
    )
    assert result.websiteStatus == WebsiteStatus.ROBOTS_BLOCKED
    assert result.robotsAllowed is False
    assert len(result.missingFeatures) == 0
    assert len(result.unknownFeatures) == 8


def test_spa_shell_marks_features_unknown_and_semantic_ai_refines_when_configured():
    spa_html = '<html><head><title>App</title></head><body><div id="root"></div><script src="/app.js"></script></body></html>'
    session = MagicMock()
    session.get.side_effect = [
        _mock_response(404, "", "https://spasite.in/robots.txt"),
        _mock_response(200, spa_html, "https://spasite.in/"),
    ]
    with patch("app.services.website_checker.inspect_ssl_certificate", return_value=(True, None)):
        spa_result = run_website_analysis(
            WebsiteAnalysisRequest(
                businessName="SPA Restaurant",
                category="Restaurants",
                websiteUrl="https://spasite.in",
            ),
            session=session,
        )
    assert spa_result.mobileFriendly == MobileFriendlyStatus.UNKNOWN
    assert FeatureStatus.UNKNOWN in spa_result.featureMap.values()
    assert len(spa_result.missingFeatures) == 0

    # Test semantic Gemini refinement on normal text page with mocked AI service
    text_html = """
    <html><head><title>Bistro</title><meta name="viewport" content="width=device-width"></head>
    <body><h1>Fresh Italian Kitchen</h1><p>Dine with us or reserve via WhatsApp.</p></body></html>
    """
    session2 = MagicMock()
    session2.get.side_effect = [
        _mock_response(404, "", "https://bistro.in/robots.txt"),
        _mock_response(200, text_html, "https://bistro.in/"),
    ]
    mock_ai = MagicMock()
    mock_ai.is_configured.return_value = True
    mock_ai.generate_structured_json.return_value = (
        SemanticWebsiteUnderstandingOutput(
            refinedFeatures=[
                RefinedFeatureItem(
                    feature="Table Reservation",
                    status=FeatureStatus.DETECTED,
                )
            ],
            aiSummary="Italian kitchen offering WhatsApp reservations.",
        ),
        {"promptTokens": 120, "candidatesTokens": 40, "totalTokens": 160},
    )

    with patch("app.services.website_checker.inspect_ssl_certificate", return_value=(True, None)):
        ai_result = run_website_analysis(
            WebsiteAnalysisRequest(
                businessName="Fresh Bistro",
                category="Restaurants",
                websiteUrl="https://bistro.in",
                useAi=True,
            ),
            session=session2,
            ai_service=mock_ai,
        )

    assert "Table Reservation" in ai_result.detectedFeatures
    assert ai_result.aiSummary == "Italian kitchen offering WhatsApp reservations."
    assert ai_result.tokenUsage == {"promptTokens": 120, "candidatesTokens": 40, "totalTokens": 160}


def test_fastapi_analyze_website_endpoint_for_no_website():
    resp = client.post(
        "/api/v1/analyze-website",
        json={
            "businessName": "Corner Bakery",
            "category": "Restaurants",
            "websiteUrl": None,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["websiteStatus"] == "NO_WEBSITE"
    assert data["analysisStatus"] == "COMPLETED"
    assert data["opportunities"][0]["opportunityType"] == "NO_WEBSITE"
