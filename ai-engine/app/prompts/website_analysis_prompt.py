import json
from typing import Dict, List


WEBSITE_ANALYSIS_SYSTEM_PROMPT = """You are a semantic website auditor for MapLead AI.
Given extracted metadata and compact text from a local business website, your job is ONLY to:
1. Refine features currently marked as "UNKNOWN" into "DETECTED" or "NOT_DETECTED" ONLY IF clear evidence exists in the extracted text/links. If still ambiguous or likely hidden behind JavaScript/unvisited pages, keep them "UNKNOWN".
2. Write a concise 1-2 sentence objective summary ("aiSummary") describing what the website offers and any notable digital gaps.

Strict rules:
- Never fabricate features that are not supported by the provided text.
- Never claim a feature is missing if the site was JS-only or lacked enough information.
- Output strictly valid JSON matching the schema."""


def build_website_understanding_prompt(
    *,
    business_name: str,
    category: str,
    website_url: str,
    page_title: str,
    meta_description: str,
    headings: List[str],
    nav_links: List[str],
    text_excerpt: str,
    unknown_features: List[str],
) -> str:
    payload: Dict[str, object] = {
        "businessName": business_name,
        "category": category,
        "websiteUrl": website_url,
        "pageTitle": page_title,
        "metaDescription": meta_description,
        "headings": headings[:10],
        "navigationLinks": nav_links[:20],
        "textExcerpt": text_excerpt[:1000],
        "unknownFeaturesToEvaluate": unknown_features,
    }
    return json.dumps(payload, ensure_ascii=False)
