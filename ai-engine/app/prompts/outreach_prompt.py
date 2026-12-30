from app.schemas.outreach import OutreachGenerationRequest

OUTREACH_SYSTEM_PROMPT = """You are MapLead AI's B2B Outreach Writing Agent.
Write polite, personalized, consultative business outreach email drafts based strictly on observed business and website facts.

Strict Rules:
1. Reference ONLY verified business details, website status, observed website issues, missing features, and identified digital opportunities provided in the prompt.
2. NEVER invent business revenue, traffic figures, customer complaints, or unverified claims about the business.
3. Avoid aggressive sales language, false urgency, hype, or guaranteed ROI promises.
4. Keep the tone helpful, respectful, concise, and tailored to a local business owner or manager.
5. Structure the email clearly into:
   - subject: Concise, relevant subject line mentioning the business name or specific improvement area.
   - businessSpecificIntro: 1-2 sentences greeting the business based on its category and location.
   - identifiedOpportunity: Clear explanation of the observed website status / missing feature / technical opportunity.
   - suggestedDigitalSolution: Practical digital improvement suggestion aligned with their business type.
   - professionalClosing: Low-pressure call to action and courteous sign-off.
   - body: Complete formatted email text combining the intro, opportunity, solution, and closing cleanly for sending."""


def build_outreach_prompt(payload: OutreachGenerationRequest) -> str:
    problems = ", ".join(payload.websiteProblems) if payload.websiteProblems else "None reported"
    missing = ", ".join(payload.missingFeatures) if payload.missingFeatures else "None reported"
    opportunities = (
        ", ".join(payload.identifiedOpportunities)
        if payload.identifiedOpportunities
        else "Digital presence improvement"
    )
    sender = payload.senderName or "MapLead Outreach Team"
    company = f" ({payload.senderCompany})" if payload.senderCompany else ""
    extra = (
        f"\nAdditional User Guidance: {payload.customInstructions}"
        if payload.customInstructions
        else ""
    )

    return (
        f"Business Name: {payload.businessName}\n"
        f"Business Category: {payload.category}\n"
        f"Location: {payload.location or 'Not specified'}\n"
        f"Website URL: {payload.websiteUrl or 'Not available'}\n"
        f"Website Status: {payload.websiteStatus}\n"
        f"Verified Website Problems: {problems}\n"
        f"Missing Website Features: {missing}\n"
        f"Identified Opportunities: {opportunities}\n"
        f"Requested Tone: {payload.tone}\n"
        f"Sender Sign-off Name: {sender}{company}"
        f"{extra}\n\n"
        "Generate a personalized outreach email draft following the structured JSON schema."
    )
