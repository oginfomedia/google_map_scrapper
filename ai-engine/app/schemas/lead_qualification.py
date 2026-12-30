from enum import Enum
from typing import Dict, List, Optional
from pydantic import BaseModel, Field


class LeadPriority(str, Enum):
    HIGH = "HIGH"
    MEDIUM = "MEDIUM"
    LOW = "LOW"


class QualificationStatus(str, Enum):
    QUALIFIED = "QUALIFIED"
    NOT_QUALIFIED = "NOT_QUALIFIED"
    NEEDS_REVIEW = "NEEDS_REVIEW"


class QualificationOpportunity(BaseModel):
    name: str = Field(..., min_length=1, max_length=150)
    reason: str = Field(..., min_length=1, max_length=400)
    severity: LeadPriority = LeadPriority.MEDIUM


class LeadQualificationRequest(BaseModel):
    businessName: str = Field(..., min_length=1, max_length=200)
    category: str = Field(..., min_length=1, max_length=120)
    location: str = Field(default="", max_length=200)
    websiteUrl: Optional[str] = None
    websiteStatus: str = Field(..., min_length=1)
    httpStatus: Optional[int] = None
    httpsEnabled: bool = False
    sslValid: Optional[bool] = None
    mobileFriendly: Optional[str] = None
    detectedFeatures: List[str] = Field(default_factory=list)
    missingFeatures: List[str] = Field(default_factory=list)
    unknownFeatures: List[str] = Field(default_factory=list)
    verifiedProblems: List[str] = Field(default_factory=list)
    rating: Optional[float] = None
    reviewCount: Optional[int] = None
    hasPhone: bool = False
    aiSummary: Optional[str] = None


class GeminiQualificationOutput(BaseModel):
    leadScore: int = Field(..., ge=0, le=100)
    priority: LeadPriority
    qualificationStatus: QualificationStatus
    opportunities: List[QualificationOpportunity] = Field(default_factory=list)
    reason: str = Field(..., min_length=5, max_length=600)
    confidence: float = Field(..., ge=0.0, le=1.0)
    evidence: List[str] = Field(default_factory=list)


class LeadQualificationResponse(BaseModel):
    leadScore: int = Field(..., ge=0, le=100)
    priority: LeadPriority
    qualificationStatus: QualificationStatus
    opportunities: List[QualificationOpportunity] = Field(default_factory=list)
    reason: str
    confidence: float = Field(..., ge=0.0, le=1.0)
    evidence: List[str] = Field(default_factory=list)
    tokenUsage: Optional[Dict[str, int]] = None
