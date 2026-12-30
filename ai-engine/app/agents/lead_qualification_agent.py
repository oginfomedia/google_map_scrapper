from typing import List

from app.prompts.qualification_prompt import (
    QUALIFICATION_SYSTEM_PROMPT,
    build_qualification_prompt,
)
from app.schemas.lead_qualification import (
    GeminiQualificationOutput,
    LeadPriority,
    LeadQualificationRequest,
    LeadQualificationResponse,
    QualificationOpportunity,
    QualificationStatus,
)
from app.services.gemini_service import GeminiService, gemini_service


def score_to_priority(score: int) -> LeadPriority:
    if score >= 75:
        return LeadPriority.HIGH
    if score >= 40:
        return LeadPriority.MEDIUM
    return LeadPriority.LOW


def _is_opportunity_relevant(category: str, opportunity_name: str) -> bool:
    cat = (category or "").lower()
    opp = (opportunity_name or "").lower()

    is_food = any(k in cat for k in ["restaurant", "cafe", "bistro", "bakery", "dining", "food", "hotel"])
    is_booking_service = any(k in cat for k in ["salon", "spa", "clinic", "dental", "doctor", "medical", "barber", "fitness", "consult"])
    is_retail = any(k in cat for k in ["shop", "store", "retail", "boutique", "ecommerce"])

    if "table reservation" in opp and not is_food:
        return False
    if "online ordering" in opp and not (is_food or is_retail):
        return False
    if "appointment booking" in opp and not is_booking_service:
        return False
    return True


def has_insufficient_evidence(payload: LeadQualificationRequest) -> bool:
    if payload.websiteStatus == "ROBOTS_BLOCKED":
        return True
    if (
        payload.websiteStatus == "ACCESSIBLE"
        and len(payload.unknownFeatures) >= 5
        and len(payload.missingFeatures) == 0
        and len(payload.verifiedProblems) == 0
    ):
        return True
    return False


def apply_qualification_guardrails(
    payload: LeadQualificationRequest,
    ai_output: GeminiQualificationOutput,
) -> LeadQualificationResponse:
    clamped_score = max(0, min(100, int(ai_output.leadScore)))
    enforced_priority = score_to_priority(clamped_score)

    filtered_opportunities: List[QualificationOpportunity] = [
        opp
        for opp in ai_output.opportunities
        if _is_opportunity_relevant(payload.category, opp.name)
    ]

    status = ai_output.qualificationStatus
    if ai_output.confidence < 0.55 or has_insufficient_evidence(payload):
        status = QualificationStatus.NEEDS_REVIEW

    return LeadQualificationResponse(
        leadScore=clamped_score,
        priority=enforced_priority,
        qualificationStatus=status,
        opportunities=filtered_opportunities,
        reason=ai_output.reason,
        confidence=ai_output.confidence,
        evidence=ai_output.evidence,
        tokenUsage=None,
    )


def qualify_lead_with_gemini(
    payload: LeadQualificationRequest,
    *,
    ai_service: GeminiService = gemini_service,
) -> LeadQualificationResponse:
    prompt = build_qualification_prompt(payload)
    ai_output, token_usage = ai_service.generate_structured_json(
        system_prompt=QUALIFICATION_SYSTEM_PROMPT,
        user_prompt=prompt,
        response_schema=GeminiQualificationOutput,
    )
    response = apply_qualification_guardrails(payload, ai_output)
    response.tokenUsage = token_usage
    return response
