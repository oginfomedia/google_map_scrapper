import logging
from typing import Optional

import requests

from app.prompts.website_analysis_prompt import (
    WEBSITE_ANALYSIS_SYSTEM_PROMPT,
    build_website_understanding_prompt,
)
from app.schemas.website_analysis import (
    FeatureStatus,
    SemanticWebsiteUnderstandingOutput,
    WebsiteAnalysisRequest,
    WebsiteAnalysisResponse,
    WebsiteStatus,
)
from app.services.gemini_service import GeminiService, gemini_service
from app.services.website_checker import (
    analyze_website_technically,
    build_opportunities,
)

logger = logging.getLogger("maplead.website_agent")


def run_website_analysis(
    request: WebsiteAnalysisRequest,
    *,
    session: Optional[requests.Session] = None,
    ai_service: Optional[GeminiService] = None,
) -> WebsiteAnalysisResponse:
    """
    Runs deterministic website checks first, then invokes Gemini ONLY for semantic
    understanding of extracted compact content when helpful and configured.
    """
    payload, semantic_ctx = analyze_website_technically(
        category=request.category,
        raw_website_url=request.websiteUrl,
        check_broken_links=request.checkBrokenLinks,
        session=session,
    )

    ai_client = ai_service or gemini_service
    ai_summary: Optional[str] = None
    token_usage = None

    should_call_ai = (
        request.useAi
        and payload["websiteStatus"] == WebsiteStatus.ACCESSIBLE
        and not semantic_ctx.get("isSpaShell", False)
        and ai_client.is_configured()
        and (len(payload["unknownFeatures"]) > 0 or bool(semantic_ctx.get("textExcerpt")))
    )

    if should_call_ai:
        try:
            prompt = build_website_understanding_prompt(
                business_name=request.businessName,
                category=request.category,
                website_url=payload["finalUrl"] or payload["websiteUrl"] or "",
                page_title=semantic_ctx.get("pageTitle", ""),
                meta_description=semantic_ctx.get("metaDescription", ""),
                headings=semantic_ctx.get("headings", []),
                nav_links=semantic_ctx.get("navLabels", semantic_ctx.get("navLinks", [])),
                text_excerpt=semantic_ctx.get("textExcerpt", ""),
                unknown_features=payload["unknownFeatures"],
            )
            ai_output, token_usage = ai_client.generate_structured_json(
                system_prompt=WEBSITE_ANALYSIS_SYSTEM_PROMPT,
                user_prompt=prompt,
                response_schema=SemanticWebsiteUnderstandingOutput,
            )

            ai_summary = ai_output.aiSummary or None
            refined_lookup = {
                item.feature: item.status for item in ai_output.refinedFeatures
            }
            feature_map = dict(payload["featureMap"])
            for feature_name in payload["unknownFeatures"]:
                refined = refined_lookup.get(feature_name)
                if refined in (FeatureStatus.DETECTED, FeatureStatus.NOT_DETECTED):
                    feature_map[feature_name] = refined

            detected = [k for k, v in feature_map.items() if v == FeatureStatus.DETECTED]
            missing = [k for k, v in feature_map.items() if v == FeatureStatus.NOT_DETECTED]
            unknown = [k for k, v in feature_map.items() if v == FeatureStatus.UNKNOWN]
            not_applicable = [k for k, v in feature_map.items() if v == FeatureStatus.NOT_APPLICABLE]

            payload["featureMap"] = feature_map
            payload["detectedFeatures"] = detected
            payload["missingFeatures"] = missing
            payload["unknownFeatures"] = unknown
            payload["notApplicableFeatures"] = not_applicable
            payload["opportunities"] = build_opportunities(
                category=request.category,
                website_status=payload["websiteStatus"],
                https_enabled=payload["httpsEnabled"],
                ssl_valid=payload["sslValid"],
                mobile_friendly=payload["mobileFriendly"],
                broken_links_count=payload["brokenLinksCount"],
                missing_features=missing,
            )
        except Exception as exc:
            # Never fail deterministic technical checks if Gemini semantic step errors
            logger.warning("Semantic website understanding skipped due to AI error: %s", str(exc))

    payload["aiSummary"] = ai_summary
    payload["tokenUsage"] = token_usage
    return WebsiteAnalysisResponse(**payload)
