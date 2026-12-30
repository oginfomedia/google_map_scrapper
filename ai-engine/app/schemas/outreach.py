from typing import Dict, List, Optional
from pydantic import BaseModel, Field


class OutreachGenerationRequest(BaseModel):
    businessName: str = Field(..., min_length=1, max_length=200)
    category: str = Field(..., min_length=1, max_length=120)
    location: str = Field(default="", max_length=200)
    websiteUrl: Optional[str] = None
    websiteStatus: str = Field(default="NO_WEBSITE", min_length=1)
    websiteProblems: List[str] = Field(default_factory=list)
    missingFeatures: List[str] = Field(default_factory=list)
    identifiedOpportunities: List[str] = Field(default_factory=list)
    senderName: Optional[str] = Field(default=None, max_length=120)
    senderCompany: Optional[str] = Field(default=None, max_length=120)
    tone: str = Field(default="consultative", max_length=40)
    customInstructions: Optional[str] = Field(default=None, max_length=400)


class GeminiOutreachOutput(BaseModel):
    subject: str = Field(..., min_length=5, max_length=200)
    businessSpecificIntro: str = Field(..., min_length=10, max_length=600)
    identifiedOpportunity: str = Field(..., min_length=10, max_length=600)
    suggestedDigitalSolution: str = Field(..., min_length=10, max_length=800)
    professionalClosing: str = Field(..., min_length=5, max_length=400)
    body: str = Field(..., min_length=30, max_length=4000)


class OutreachGenerationResponse(BaseModel):
    subject: str
    businessSpecificIntro: str
    identifiedOpportunity: str
    suggestedDigitalSolution: str
    professionalClosing: str
    body: str
    tokenUsage: Optional[Dict[str, int]] = None
