from app.prompts.outreach_prompt import (
    OUTREACH_SYSTEM_PROMPT,
    build_outreach_prompt,
)
from app.schemas.outreach import (
    GeminiOutreachOutput,
    OutreachGenerationRequest,
    OutreachGenerationResponse,
)
from app.services.gemini_service import GeminiService, gemini_service


def _assemble_body(output: GeminiOutreachOutput) -> str:
    if output.body and len(output.body.strip()) >= 30:
        return output.body.strip()
    parts = [
        output.businessSpecificIntro.strip(),
        output.identifiedOpportunity.strip(),
        output.suggestedDigitalSolution.strip(),
        output.professionalClosing.strip(),
    ]
    return "\n\n".join(part for part in parts if part)


def generate_outreach_with_gemini(
    payload: OutreachGenerationRequest,
    *,
    ai_service: GeminiService = gemini_service,
) -> OutreachGenerationResponse:
    """Generates a personalized outreach draft using the shared Gemini service."""
    prompt = build_outreach_prompt(payload)
    ai_output, token_usage = ai_service.generate_structured_json(
        system_prompt=OUTREACH_SYSTEM_PROMPT,
        user_prompt=prompt,
        response_schema=GeminiOutreachOutput,
    )

    return OutreachGenerationResponse(
        subject=ai_output.subject.strip(),
        businessSpecificIntro=ai_output.businessSpecificIntro.strip(),
        identifiedOpportunity=ai_output.identifiedOpportunity.strip(),
        suggestedDigitalSolution=ai_output.suggestedDigitalSolution.strip(),
        professionalClosing=ai_output.professionalClosing.strip(),
        body=_assemble_body(ai_output),
        tokenUsage=token_usage,
    )
