import re
import socket
import ssl
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser

import requests
from bs4 import BeautifulSoup

from app.config.settings import get_settings
from app.schemas.website_analysis import (
    FeatureStatus,
    MobileFriendlyStatus,
    OpportunityItem,
    OpportunitySeverity,
    WebsiteStatus,
)

USER_AGENT = "MapLeadAI-WebsiteAnalyzer/1.0"

ALL_FEATURES = [
    "Contact Form",
    "Online Ordering",
    "Table Reservation",
    "Customer Login",
    "Online Payment",
    "Appointment Booking",
    "Product or Service Catalog",
    "Business Contact Information",
]

FEATURE_KEYWORDS: Dict[str, List[str]] = {
    "Contact Form": ["contact us", "get in touch", "send message", "inquiry", "enquiry", "/contact"],
    "Online Ordering": ["order online", "add to cart", "checkout", "delivery", "swiggy", "zomato", "/order", "shop now"],
    "Table Reservation": ["book a table", "reserve a table", "table reservation", "dine in booking", "opentable", "/reserve", "/reservations"],
    "Customer Login": ["sign in", "log in", "login", "my account", "member portal", "customer portal", "/login", "/signin"],
    "Online Payment": ["pay online", "razorpay", "stripe", "paypal", "upi", "checkout", "payment"],
    "Appointment Booking": ["book appointment", "book now", "schedule appointment", "book a visit", "calendly", "/book", "/appointment"],
    "Product or Service Catalog": ["menu", "our services", "products", "catalog", "catalogue", "pricing", "/menu", "/services", "/products"],
    "Business Contact Information": ["mailto:", "tel:", "phone", "address", "call us", "email"],
}

CATEGORY_APPLICABLE_FEATURES: Dict[str, List[str]] = {
    "restaurant": [
        "Contact Form",
        "Online Ordering",
        "Table Reservation",
        "Online Payment",
        "Product or Service Catalog",
        "Business Contact Information",
    ],
    "salon": [
        "Contact Form",
        "Appointment Booking",
        "Product or Service Catalog",
        "Online Payment",
        "Business Contact Information",
    ],
    "clinic": [
        "Contact Form",
        "Appointment Booking",
        "Product or Service Catalog",
        "Business Contact Information",
    ],
    "shop": [
        "Contact Form",
        "Online Ordering",
        "Online Payment",
        "Product or Service Catalog",
        "Customer Login",
        "Business Contact Information",
    ],
}


def normalize_candidate_url(raw_url: Optional[str]) -> Optional[str]:
    if not raw_url or not isinstance(raw_url, str):
        return None
    trimmed = raw_url.strip()
    if not trimmed:
        return None
    candidate = trimmed if re.match(r"^https?://", trimmed, re.IGNORECASE) else f"https://{trimmed}"
    parsed = urlparse(candidate)
    if parsed.scheme not in ("http", "https") or not parsed.netloc or "." not in parsed.netloc:
        return None
    return candidate


def check_robots_txt(base_url: str, session: requests.Session, timeout: int = 5) -> Optional[bool]:
    parsed = urlparse(base_url)
    robots_url = f"{parsed.scheme}://{parsed.netloc}/robots.txt"
    try:
        resp = session.get(robots_url, timeout=timeout, headers={"User-Agent": USER_AGENT})
        if resp.status_code == 200 and resp.text:
            rp = RobotFileParser()
            rp.parse(resp.text.splitlines())
            return rp.can_fetch(USER_AGENT, base_url)
        return True
    except Exception:
        # If robots.txt cannot be retrieved, proceed cautiously with bounded timeouts
        return True


def inspect_ssl_certificate(hostname: str, port: int = 443, timeout: int = 5) -> Tuple[Optional[bool], Optional[str]]:
    if not hostname:
        return None, None
    context = ssl.create_default_context()
    try:
        with socket.create_connection((hostname, port), timeout=timeout) as sock:
            with context.wrap_socket(sock, server_hostname=hostname) as ssock:
                cert = ssock.getpeercert()
                not_after = cert.get("notAfter") if cert else None
                expires_iso: Optional[str] = None
                if not_after:
                    expires_dt = datetime.strptime(not_after, "%b %d %H:%M:%S %Y %Z").replace(
                        tzinfo=timezone.utc
                    )
                    expires_iso = expires_dt.isoformat()
                return True, expires_iso
    except ssl.SSLError:
        return False, None
    except Exception:
        return None, None


def _resolve_category_applicable(category: str) -> List[str]:
    lowered = (category or "").lower()
    if any(k in lowered for k in ["restaurant", "cafe", "bistro", "bakery", "dining", "food"]):
        return CATEGORY_APPLICABLE_FEATURES["restaurant"]
    if any(k in lowered for k in ["salon", "spa", "beauty", "barber"]):
        return CATEGORY_APPLICABLE_FEATURES["salon"]
    if any(k in lowered for k in ["clinic", "dental", "hospital", "doctor", "medical"]):
        return CATEGORY_APPLICABLE_FEATURES["clinic"]
    if any(k in lowered for k in ["shop", "store", "retail", "boutique", "ecommerce"]):
        return CATEGORY_APPLICABLE_FEATURES["shop"]
    return [
        "Contact Form",
        "Product or Service Catalog",
        "Online Payment",
        "Customer Login",
        "Business Contact Information",
    ]


def _extract_html_signals(html: str, base_url: str) -> Dict[str, Any]:
    soup = BeautifulSoup(html or "", "html.parser")
    page_title = soup.title.string.strip() if soup.title and soup.title.string else ""

    meta_desc_tag = soup.find("meta", attrs={"name": re.compile(r"^description$", re.I)})
    meta_description = (
        (meta_desc_tag.get("content") or "").strip() if meta_desc_tag else ""
    )

    headings = [
        tag.get_text(" ", strip=True)
        for tag in soup.find_all(["h1", "h2"])
        if tag.get_text(" ", strip=True)
    ][:15]

    viewport_tag = soup.find("meta", attrs={"name": re.compile(r"^viewport$", re.I)})
    viewport_content = (viewport_tag.get("content") or "").lower() if viewport_tag else ""
    has_viewport = "width=device-width" in viewport_content

    style_text = " ".join(tag.get_text(" ", strip=True) for tag in soup.find_all("style"))
    has_media_query = "@media" in style_text.lower()

    if has_viewport:
        mobile_friendly = MobileFriendlyStatus.TRUE
    elif soup.find("body"):
        body_len = len(soup.get_text(" ", strip=True))
        mobile_friendly = (
            MobileFriendlyStatus.UNKNOWN
            if body_len < 120 and len(soup.find_all("script")) >= 1
            else (MobileFriendlyStatus.TRUE if has_media_query else MobileFriendlyStatus.FALSE)
        )
    else:
        mobile_friendly = MobileFriendlyStatus.UNKNOWN

    base_host = urlparse(base_url).netloc.lower()
    internal_links: List[str] = []
    nav_labels: List[str] = []
    has_mailto = False
    has_tel = False

    for a in soup.find_all("a", href=True):
        href = a["href"].strip()
        label = a.get_text(" ", strip=True)
        if label:
            nav_labels.append(label)
        if href.startswith("mailto:"):
            has_mailto = True
            continue
        if href.startswith("tel:"):
            has_tel = True
            continue
        if href.startswith("#") or href.startswith("javascript:"):
            continue
        full_url = urljoin(base_url, href)
        parsed_link = urlparse(full_url)
        if parsed_link.scheme in ("http", "https") and parsed_link.netloc.lower() == base_host:
            clean_link = f"{parsed_link.scheme}://{parsed_link.netloc}{parsed_link.path}"
            if clean_link not in internal_links and clean_link.rstrip("/") != base_url.rstrip("/"):
                internal_links.append(clean_link)

    forms = soup.find_all("form")
    has_contact_form_element = False
    has_login_form_element = False
    for form in forms:
        form_text = form.get_text(" ", strip=True).lower()
        inputs = form.find_all(["input", "textarea"])
        input_types = {(inp.get("type") or "").lower() for inp in inputs}
        if "password" in input_types:
            has_login_form_element = True
        if any(tag.name == "textarea" for tag in inputs) or "email" in input_types or "contact" in form_text or "message" in form_text:
            has_contact_form_element = True

    body_text = soup.get_text(" ", strip=True)
    phone_match = bool(re.search(r"(\+?\d[\d\s\-().]{7,}\d)", body_text))
    email_match = bool(re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", body_text))
    has_contact_info = bool(has_mailto or has_tel or phone_match or email_match)

    is_spa_shell = len(body_text) < 120 and len(soup.find_all("script")) >= 1 and len(internal_links) == 0

    return {
        "pageTitle": page_title,
        "metaDescription": meta_description,
        "headings": headings,
        "mobileFriendly": mobile_friendly,
        "internalLinks": internal_links,
        "navLabels": nav_labels,
        "hasContactFormElement": has_contact_form_element,
        "hasLoginFormElement": has_login_form_element,
        "hasContactInfo": has_contact_info,
        "bodyText": body_text,
        "isSpaShell": is_spa_shell,
        "rawLinksHtml": " ".join(
            f"{a.get('href', '')} {a.get_text(' ', strip=True)}" for a in soup.find_all("a", href=True)
        ).lower(),
    }


def _check_broken_links(
    internal_links: List[str], session: requests.Session, max_links: int = 5
) -> List[Dict[str, Any]]:
    broken: List[Dict[str, Any]] = []
    for link in internal_links[:max_links]:
        try:
            resp = session.head(
                link,
                timeout=4,
                allow_redirects=True,
                headers={"User-Agent": USER_AGENT},
            )
            if resp.status_code == 405:
                resp = session.get(
                    link,
                    timeout=4,
                    allow_redirects=True,
                    headers={"User-Agent": USER_AGENT},
                )
            if resp.status_code >= 400:
                broken.append({"url": link, "status": resp.status_code})
        except requests.RequestException as exc:
            broken.append({"url": link, "error": str(exc)})
    return broken


def _detect_features(
    *,
    category: str,
    signals_list: List[Dict[str, Any]],
    checked_secondary_pages: bool,
) -> Dict[str, FeatureStatus]:
    applicable = _resolve_category_applicable(category)
    combined_text = " ".join(
        f"{s['pageTitle']} {s['metaDescription']} {' '.join(s['headings'])} {s['bodyText']} {s['rawLinksHtml']}"
        for s in signals_list
    ).lower()

    any_spa_shell = all(s["isSpaShell"] for s in signals_list)
    any_contact_form = any(s["hasContactFormElement"] for s in signals_list)
    any_login_form = any(s["hasLoginFormElement"] for s in signals_list)
    any_contact_info = any(s["hasContactInfo"] for s in signals_list)

    feature_map: Dict[str, FeatureStatus] = {}
    for feature in ALL_FEATURES:
        detected = False
        if feature == "Contact Form" and any_contact_form:
            detected = True
        elif feature == "Customer Login" and any_login_form:
            detected = True
        elif feature == "Business Contact Information" and any_contact_info:
            detected = True
        else:
            keywords = FEATURE_KEYWORDS.get(feature, [])
            if any(kw in combined_text for kw in keywords):
                detected = True

        if detected:
            feature_map[feature] = FeatureStatus.DETECTED
        elif feature not in applicable:
            feature_map[feature] = FeatureStatus.NOT_APPLICABLE
        elif any_spa_shell:
            feature_map[feature] = FeatureStatus.UNKNOWN
        elif not checked_secondary_pages and feature in ("Contact Form", "Online Ordering", "Table Reservation", "Appointment Booking", "Product or Service Catalog"):
            # Do not prematurely claim absence from a single page unless navigation clearly shows all links
            has_nav = sum(len(s["navLabels"]) for s in signals_list) >= 3
            feature_map[feature] = FeatureStatus.NOT_DETECTED if has_nav else FeatureStatus.UNKNOWN
        else:
            feature_map[feature] = FeatureStatus.NOT_DETECTED

    return feature_map


def build_opportunities(
    *,
    category: str,
    website_status: WebsiteStatus,
    https_enabled: bool,
    ssl_valid: Optional[bool],
    mobile_friendly: MobileFriendlyStatus,
    broken_links_count: int,
    missing_features: List[str],
) -> List[OpportunityItem]:
    opportunities: List[OpportunityItem] = []

    if website_status == WebsiteStatus.NO_WEBSITE:
        opportunities.append(
            OpportunityItem(
                opportunityType="NO_WEBSITE",
                title=f"{category} Website Development",
                description="Business does not have a listed website URL on Google Maps.",
                severity=OpportunitySeverity.HIGH,
            )
        )
        return opportunities

    if website_status == WebsiteStatus.INVALID_URL:
        opportunities.append(
            OpportunityItem(
                opportunityType="INVALID_WEBSITE_URL",
                title="Fix Invalid Website URL",
                description="The website URL listed for this business is malformed or invalid.",
                severity=OpportunitySeverity.HIGH,
            )
        )
        return opportunities

    if website_status == WebsiteStatus.NOT_ACCESSIBLE:
        opportunities.append(
            OpportunityItem(
                opportunityType="WEBSITE_NOT_ACCESSIBLE",
                title="Restore Inaccessible Website",
                description="The business website could not be reached due to DNS or connection error.",
                severity=OpportunitySeverity.HIGH,
            )
        )
        return opportunities

    if website_status == WebsiteStatus.TIMEOUT:
        opportunities.append(
            OpportunityItem(
                opportunityType="WEBSITE_TIMEOUT",
                title="Fix Website Timeout & Performance",
                description="The business website timed out before responding.",
                severity=OpportunitySeverity.HIGH,
            )
        )
        return opportunities

    if website_status == WebsiteStatus.ERROR:
        opportunities.append(
            OpportunityItem(
                opportunityType="WEBSITE_ERROR",
                title="Resolve Website Server / HTTP Error",
                description="The business website returned an error HTTP status or SSL failure.",
                severity=OpportunitySeverity.HIGH,
            )
        )

    if not https_enabled or ssl_valid is False:
        opportunities.append(
            OpportunityItem(
                opportunityType="WEBSITE_NOT_SECURE",
                title="Enable Valid HTTPS & SSL Certificate",
                description="Website lacks HTTPS or has an invalid/expired SSL certificate.",
                severity=OpportunitySeverity.HIGH,
            )
        )

    if mobile_friendly == MobileFriendlyStatus.FALSE:
        opportunities.append(
            OpportunityItem(
                opportunityType="POOR_MOBILE_EXPERIENCE",
                title="Mobile-Friendly Responsive Redesign",
                description="Website does not declare a responsive mobile viewport or responsive layout.",
                severity=OpportunitySeverity.MEDIUM,
            )
        )

    if broken_links_count > 0:
        opportunities.append(
            OpportunityItem(
                opportunityType="BROKEN_INTERNAL_LINKS",
                title="Fix Broken Internal Links",
                description=f"Detected {broken_links_count} broken internal link(s) on the website.",
                severity=OpportunitySeverity.MEDIUM,
            )
        )

    feature_to_opp = {
        "Contact Form": ("MISSING_CONTACT_FORM", "Add Lead Contact Form", OpportunitySeverity.MEDIUM),
        "Online Ordering": ("MISSING_ONLINE_ORDERING", "Add Online Ordering System", OpportunitySeverity.HIGH),
        "Table Reservation": ("MISSING_TABLE_RESERVATION", "Add Online Table Reservation", OpportunitySeverity.HIGH),
        "Appointment Booking": ("MISSING_APPOINTMENT_BOOKING", "Add Online Appointment Booking", OpportunitySeverity.HIGH),
        "Product or Service Catalog": ("MISSING_SERVICE_CATALOG", "Add Product / Service Catalog", OpportunitySeverity.MEDIUM),
        "Online Payment": ("MISSING_ONLINE_PAYMENT", "Integrate Online Payment", OpportunitySeverity.MEDIUM),
        "Customer Login": ("MISSING_CUSTOMER_LOGIN", "Add Customer Account Portal", OpportunitySeverity.LOW),
        "Business Contact Information": ("MISSING_CONTACT_INFO", "Display Clear Business Contact Details", OpportunitySeverity.MEDIUM),
    }

    for feature in missing_features:
        if feature in feature_to_opp:
            opp_type, title, severity = feature_to_opp[feature]
            opportunities.append(
                OpportunityItem(
                    opportunityType=opp_type,
                    title=title,
                    description=f"{feature} indicator was not detected on analyzed website pages.",
                    severity=severity,
                )
            )

    return opportunities


def analyze_website_technically(
    *,
    category: str,
    raw_website_url: Optional[str],
    check_broken_links: bool = True,
    session: Optional[requests.Session] = None,
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """
    Runs deterministic website checks using requests, BeautifulSoup, ssl, and robots.txt.
    Returns (analysis_payload, semantic_context).
    """
    if not raw_website_url or not str(raw_website_url).strip():
        unknown_map = {f: FeatureStatus.UNKNOWN for f in ALL_FEATURES}
        opps = build_opportunities(
            category=category,
            website_status=WebsiteStatus.NO_WEBSITE,
            https_enabled=False,
            ssl_valid=None,
            mobile_friendly=MobileFriendlyStatus.UNKNOWN,
            broken_links_count=0,
            missing_features=[],
        )
        return (
            {
                "websiteUrl": None,
                "finalUrl": None,
                "hasWebsite": False,
                "websiteStatus": WebsiteStatus.NO_WEBSITE,
                "httpStatus": None,
                "redirectCount": 0,
                "httpsEnabled": False,
                "sslValid": None,
                "sslExpiresAt": None,
                "mobileFriendly": MobileFriendlyStatus.UNKNOWN,
                "isMobileFriendly": None,
                "hasContactInfo": None,
                "pageTitle": None,
                "metaDescription": None,
                "headings": [],
                "brokenLinksCount": 0,
                "brokenLinks": [],
                "robotsAllowed": None,
                "featureMap": unknown_map,
                "detectedFeatures": [],
                "missingFeatures": [],
                "unknownFeatures": list(ALL_FEATURES),
                "notApplicableFeatures": [],
                "opportunities": opps,
                "errorDetails": None,
                "analysisStatus": "COMPLETED",
            },
            {},
        )

    normalized_url = normalize_candidate_url(raw_website_url)
    if not normalized_url:
        unknown_map = {f: FeatureStatus.UNKNOWN for f in ALL_FEATURES}
        opps = build_opportunities(
            category=category,
            website_status=WebsiteStatus.INVALID_URL,
            https_enabled=False,
            ssl_valid=None,
            mobile_friendly=MobileFriendlyStatus.UNKNOWN,
            broken_links_count=0,
            missing_features=[],
        )
        return (
            {
                "websiteUrl": str(raw_website_url).strip(),
                "finalUrl": None,
                "hasWebsite": True,
                "websiteStatus": WebsiteStatus.INVALID_URL,
                "httpStatus": None,
                "redirectCount": 0,
                "httpsEnabled": False,
                "sslValid": None,
                "sslExpiresAt": None,
                "mobileFriendly": MobileFriendlyStatus.UNKNOWN,
                "isMobileFriendly": None,
                "hasContactInfo": None,
                "pageTitle": None,
                "metaDescription": None,
                "headings": [],
                "brokenLinksCount": 0,
                "brokenLinks": [],
                "robotsAllowed": None,
                "featureMap": unknown_map,
                "detectedFeatures": [],
                "missingFeatures": [],
                "unknownFeatures": list(ALL_FEATURES),
                "notApplicableFeatures": [],
                "opportunities": opps,
                "errorDetails": "Malformed website URL",
                "analysisStatus": "COMPLETED",
            },
            {},
        )

    settings = get_settings()
    http = session or requests.Session()
    timeout = settings.website_fetch_timeout_seconds

    robots_allowed = check_robots_txt(normalized_url, http)
    if robots_allowed is False:
        unknown_map = {f: FeatureStatus.UNKNOWN for f in ALL_FEATURES}
        https_enabled = normalized_url.startswith("https://")
        return (
            {
                "websiteUrl": normalized_url,
                "finalUrl": normalized_url,
                "hasWebsite": True,
                "websiteStatus": WebsiteStatus.ROBOTS_BLOCKED,
                "httpStatus": None,
                "redirectCount": 0,
                "httpsEnabled": https_enabled,
                "sslValid": None,
                "sslExpiresAt": None,
                "mobileFriendly": MobileFriendlyStatus.UNKNOWN,
                "isMobileFriendly": None,
                "hasContactInfo": None,
                "pageTitle": None,
                "metaDescription": None,
                "headings": [],
                "brokenLinksCount": 0,
                "brokenLinks": [],
                "robotsAllowed": False,
                "featureMap": unknown_map,
                "detectedFeatures": [],
                "missingFeatures": [],
                "unknownFeatures": list(ALL_FEATURES),
                "notApplicableFeatures": [],
                "opportunities": [],
                "errorDetails": "Crawling disallowed by robots.txt",
                "analysisStatus": "COMPLETED",
            },
            {},
        )

    unknown_map = {f: FeatureStatus.UNKNOWN for f in ALL_FEATURES}
    try:
        resp = http.get(
            normalized_url,
            timeout=timeout,
            allow_redirects=True,
            headers={"User-Agent": USER_AGENT},
        )
    except requests.exceptions.SSLError as exc:
        opps = build_opportunities(
            category=category,
            website_status=WebsiteStatus.ERROR,
            https_enabled=True,
            ssl_valid=False,
            mobile_friendly=MobileFriendlyStatus.UNKNOWN,
            broken_links_count=0,
            missing_features=[],
        )
        return (
            {
                "websiteUrl": normalized_url,
                "finalUrl": normalized_url,
                "hasWebsite": True,
                "websiteStatus": WebsiteStatus.ERROR,
                "httpStatus": None,
                "redirectCount": 0,
                "httpsEnabled": True,
                "sslValid": False,
                "sslExpiresAt": None,
                "mobileFriendly": MobileFriendlyStatus.UNKNOWN,
                "isMobileFriendly": None,
                "hasContactInfo": None,
                "pageTitle": None,
                "metaDescription": None,
                "headings": [],
                "brokenLinksCount": 0,
                "brokenLinks": [],
                "robotsAllowed": True,
                "featureMap": unknown_map,
                "detectedFeatures": [],
                "missingFeatures": [],
                "unknownFeatures": list(ALL_FEATURES),
                "notApplicableFeatures": [],
                "opportunities": opps,
                "errorDetails": f"SSL verification failed: {exc}",
                "analysisStatus": "COMPLETED",
            },
            {},
        )
    except requests.exceptions.Timeout as exc:
        opps = build_opportunities(
            category=category,
            website_status=WebsiteStatus.TIMEOUT,
            https_enabled=normalized_url.startswith("https://"),
            ssl_valid=None,
            mobile_friendly=MobileFriendlyStatus.UNKNOWN,
            broken_links_count=0,
            missing_features=[],
        )
        return (
            {
                "websiteUrl": normalized_url,
                "finalUrl": None,
                "hasWebsite": True,
                "websiteStatus": WebsiteStatus.TIMEOUT,
                "httpStatus": None,
                "redirectCount": 0,
                "httpsEnabled": normalized_url.startswith("https://"),
                "sslValid": None,
                "sslExpiresAt": None,
                "mobileFriendly": MobileFriendlyStatus.UNKNOWN,
                "isMobileFriendly": None,
                "hasContactInfo": None,
                "pageTitle": None,
                "metaDescription": None,
                "headings": [],
                "brokenLinksCount": 0,
                "brokenLinks": [],
                "robotsAllowed": True,
                "featureMap": unknown_map,
                "detectedFeatures": [],
                "missingFeatures": [],
                "unknownFeatures": list(ALL_FEATURES),
                "notApplicableFeatures": [],
                "opportunities": opps,
                "errorDetails": f"Request timed out: {exc}",
                "analysisStatus": "COMPLETED",
            },
            {},
        )
    except requests.RequestException as exc:
        opps = build_opportunities(
            category=category,
            website_status=WebsiteStatus.NOT_ACCESSIBLE,
            https_enabled=normalized_url.startswith("https://"),
            ssl_valid=None,
            mobile_friendly=MobileFriendlyStatus.UNKNOWN,
            broken_links_count=0,
            missing_features=[],
        )
        return (
            {
                "websiteUrl": normalized_url,
                "finalUrl": None,
                "hasWebsite": True,
                "websiteStatus": WebsiteStatus.NOT_ACCESSIBLE,
                "httpStatus": None,
                "redirectCount": 0,
                "httpsEnabled": normalized_url.startswith("https://"),
                "sslValid": None,
                "sslExpiresAt": None,
                "mobileFriendly": MobileFriendlyStatus.UNKNOWN,
                "isMobileFriendly": None,
                "hasContactInfo": None,
                "pageTitle": None,
                "metaDescription": None,
                "headings": [],
                "brokenLinksCount": 0,
                "brokenLinks": [],
                "robotsAllowed": True,
                "featureMap": unknown_map,
                "detectedFeatures": [],
                "missingFeatures": [],
                "unknownFeatures": list(ALL_FEATURES),
                "notApplicableFeatures": [],
                "opportunities": opps,
                "errorDetails": f"Connection failed: {exc}",
                "analysisStatus": "COMPLETED",
            },
            {},
        )

    final_url = str(getattr(resp, "url", None) or normalized_url)
    redirect_count = len(getattr(resp, "history", []) or [])
    http_status = int(resp.status_code)
    parsed_final = urlparse(final_url)
    https_enabled = parsed_final.scheme == "https"

    ssl_valid: Optional[bool] = None
    ssl_expires_at: Optional[str] = None
    if https_enabled:
        ssl_valid, ssl_expires_at = inspect_ssl_certificate(parsed_final.hostname or "")

    if http_status >= 400:
        opps = build_opportunities(
            category=category,
            website_status=WebsiteStatus.ERROR,
            https_enabled=https_enabled,
            ssl_valid=ssl_valid,
            mobile_friendly=MobileFriendlyStatus.UNKNOWN,
            broken_links_count=0,
            missing_features=[],
        )
        return (
            {
                "websiteUrl": normalized_url,
                "finalUrl": final_url,
                "hasWebsite": True,
                "websiteStatus": WebsiteStatus.ERROR,
                "httpStatus": http_status,
                "redirectCount": redirect_count,
                "httpsEnabled": https_enabled,
                "sslValid": ssl_valid,
                "sslExpiresAt": ssl_expires_at,
                "mobileFriendly": MobileFriendlyStatus.UNKNOWN,
                "isMobileFriendly": None,
                "hasContactInfo": None,
                "pageTitle": None,
                "metaDescription": None,
                "headings": [],
                "brokenLinksCount": 0,
                "brokenLinks": [],
                "robotsAllowed": True,
                "featureMap": unknown_map,
                "detectedFeatures": [],
                "missingFeatures": [],
                "unknownFeatures": list(ALL_FEATURES),
                "notApplicableFeatures": [],
                "opportunities": opps,
                "errorDetails": f"HTTP {http_status} error returned by website",
                "analysisStatus": "COMPLETED",
            },
            {},
        )

    home_signals = _extract_html_signals(resp.text, final_url)
    signals_list = [home_signals]

    # Inspect at most 1 key secondary internal page (e.g. /contact, /menu, /book, /services)
    checked_secondary = False
    priority_links = [
        link
        for link in home_signals["internalLinks"]
        if any(k in link.lower() for k in ["contact", "menu", "order", "reserve", "book", "service"])
    ]
    if priority_links:
        try:
            sec_resp = http.get(
                priority_links[0],
                timeout=min(timeout, 6),
                allow_redirects=True,
                headers={"User-Agent": USER_AGENT},
            )
            if sec_resp.status_code == 200 and sec_resp.text:
                signals_list.append(_extract_html_signals(sec_resp.text, str(sec_resp.url or priority_links[0])))
                checked_secondary = True
        except requests.RequestException:
            pass

    broken_links = (
        _check_broken_links(home_signals["internalLinks"], http)
        if check_broken_links and home_signals["internalLinks"]
        else []
    )

    feature_map = _detect_features(
        category=category,
        signals_list=signals_list,
        checked_secondary_pages=checked_secondary,
    )

    detected = [k for k, v in feature_map.items() if v == FeatureStatus.DETECTED]
    missing = [k for k, v in feature_map.items() if v == FeatureStatus.NOT_DETECTED]
    unknown = [k for k, v in feature_map.items() if v == FeatureStatus.UNKNOWN]
    not_applicable = [k for k, v in feature_map.items() if v == FeatureStatus.NOT_APPLICABLE]

    mobile_friendly = home_signals["mobileFriendly"]
    is_mobile_friendly: Optional[bool] = (
        True
        if mobile_friendly == MobileFriendlyStatus.TRUE
        else (False if mobile_friendly == MobileFriendlyStatus.FALSE else None)
    )

    opportunities = build_opportunities(
        category=category,
        website_status=WebsiteStatus.ACCESSIBLE,
        https_enabled=https_enabled,
        ssl_valid=ssl_valid,
        mobile_friendly=mobile_friendly,
        broken_links_count=len(broken_links),
        missing_features=missing,
    )

    analysis_payload: Dict[str, Any] = {
        "websiteUrl": normalized_url,
        "finalUrl": final_url,
        "hasWebsite": True,
        "websiteStatus": WebsiteStatus.ACCESSIBLE,
        "httpStatus": http_status,
        "redirectCount": redirect_count,
        "httpsEnabled": https_enabled,
        "sslValid": ssl_valid,
        "sslExpiresAt": ssl_expires_at,
        "mobileFriendly": mobile_friendly,
        "isMobileFriendly": is_mobile_friendly,
        "hasContactInfo": any(s["hasContactInfo"] for s in signals_list),
        "pageTitle": home_signals["pageTitle"] or None,
        "metaDescription": home_signals["metaDescription"] or None,
        "headings": home_signals["headings"],
        "brokenLinksCount": len(broken_links),
        "brokenLinks": broken_links,
        "robotsAllowed": True,
        "featureMap": feature_map,
        "detectedFeatures": detected,
        "missingFeatures": missing,
        "unknownFeatures": unknown,
        "notApplicableFeatures": not_applicable,
        "opportunities": opportunities,
        "errorDetails": None,
        "analysisStatus": "COMPLETED",
    }

    semantic_context = {
        "pageTitle": home_signals["pageTitle"],
        "metaDescription": home_signals["metaDescription"],
        "headings": home_signals["headings"],
        "navLinks": home_signals["navLabels"],
        "textExcerpt": " ".join(s["bodyText"] for s in signals_list)[:1000],
        "isSpaShell": home_signals["isSpaShell"],
    }

    return analysis_payload, semantic_context
