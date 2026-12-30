import json
from typing import Dict

from app.schemas.lead_qualification import LeadQualificationRequest


QUALIFICATION_SYSTEM_PROMPT = """You are the AI Lead Qualification Agent for MapLead AI.
Evaluate the business profile and technical website analysis to estimate digital improvement opportunity.

Scoring & Priority Rules:
- leadScore must be 0-100:
  - HIGH: 75-100 (clear high-impact digital gap such as no website, broken/inaccessible website, or multiple key missing features)
  - MEDIUM: 40-74 (functional site with moderate gaps such as missing contact form, poor mobile layout, or missing SSL/ordering/booking)
  - LOW: 0-39 (strong existing website with minimal gaps)
- priority MUST match leadScore (HIGH >= 75, MEDIUM 40-74, LOW <= 39).

Strict Qualification Rules:
1. Score represents estimated business opportunity ONLY, never claim confirmed buying intent.
2. NO_WEBSITE -> recommend Website Development relevant to the business category.
3. TIMEOUT / NOT_ACCESSIBLE -> treat as accessibility/reliability issue, NOT confirmed absence of a website.
4. Recommend category-relevant features ONLY (e.g., Table Reservation/Online Ordering for restaurants/food; Appointment Booking for salons/clinics; Product Catalog/Online Payment for retail/shops). Never recommend irrelevant features.
5. If evidence is insufficient (e.g. ROBOTS_BLOCKED or mostly UNKNOWN features with no clear errors), set qualificationStatus to "NEEDS_REVIEW".
6. Cite concrete facts in "evidence". Output strictly valid JSON matching the schema."""


def build_qualification_prompt(payload: LeadQualificationRequest) -> str:
    compact: Dict[str, object] = {
        "businessName": payload.businessName,
        "category": payload.category,
        "location": payload.location,
        "websiteUrl": payload.websiteUrl,
        "websiteStatus": payload.websiteStatus,
        "httpStatus": payload.httpStatus,
        "httpsEnabled": payload.httpsEnabled,
        "sslValid": payload.sslValid,
        "mobileFriendly": payload.mobileFriendly,
        "detectedFeatures": payload.detectedFeatures,
        "missingFeatures": payload.missingFeatures,
        "unknownFeatures": payload.unknownFeatures,
        "verifiedProblems": payload.verifiedProblems,
        "rating": payload.rating,
        "reviewCount": payload.reviewCount,
        "hasPhone": payload.hasPhone,
        "aiSummary": payload.aiSummary,
    }
    return json.dumps(compact, ensure_ascii=False)
