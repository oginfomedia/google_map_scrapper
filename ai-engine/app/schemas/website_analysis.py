from enum import Enum
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class FeatureStatus(str, Enum):
    DETECTED = "DETECTED"
    NOT_DETECTED = "NOT_DETECTED"
    UNKNOWN = "UNKNOWN"
    NOT_APPLICABLE = "NOT_APPLICABLE"


class WebsiteStatus(str, Enum):
    NO_WEBSITE = "NO_WEBSITE"
    ACCESSIBLE = "ACCESSIBLE"
    NOT_ACCESSIBLE = "NOT_ACCESSIBLE"
    ERROR = "ERROR"
    TIMEOUT = "TIMEOUT"
    INVALID_URL = "INVALID_URL"
    ROBOTS_BLOCKED = "ROBOTS_BLOCKED"


class MobileFriendlyStatus(str, Enum):
    TRUE = "TRUE"
    FALSE = "FALSE"
    UNKNOWN = "UNKNOWN"


class OpportunitySeverity(str, Enum):
    HIGH = "HIGH"
    MEDIUM = "MEDIUM"
    LOW = "LOW"


class OpportunityItem(BaseModel):
    opportunityType: str
    title: str
    description: str
    severity: OpportunitySeverity = OpportunitySeverity.MEDIUM


class WebsiteAnalysisRequest(BaseModel):
    businessName: str = Field(..., min_length=1, max_length=200)
    category: str = Field(..., min_length=1, max_length=120)
    websiteUrl: Optional[str] = None
    useAi: bool = True
    checkBrokenLinks: bool = True


class RefinedFeatureItem(BaseModel):
    feature: str
    status: FeatureStatus


class SemanticWebsiteUnderstandingOutput(BaseModel):
    refinedFeatures: List[RefinedFeatureItem] = Field(default_factory=list)
    aiSummary: str = ""


class WebsiteAnalysisResponse(BaseModel):
    websiteUrl: Optional[str] = None
    finalUrl: Optional[str] = None
    hasWebsite: bool
    websiteStatus: WebsiteStatus
    httpStatus: Optional[int] = None
    redirectCount: int = 0
    httpsEnabled: bool = False
    sslValid: Optional[bool] = None
    sslExpiresAt: Optional[str] = None
    mobileFriendly: MobileFriendlyStatus = MobileFriendlyStatus.UNKNOWN
    isMobileFriendly: Optional[bool] = None
    hasContactInfo: Optional[bool] = None
    pageTitle: Optional[str] = None
    metaDescription: Optional[str] = None
    headings: List[str] = Field(default_factory=list)
    brokenLinksCount: int = 0
    brokenLinks: List[Dict[str, Any]] = Field(default_factory=list)
    robotsAllowed: Optional[bool] = None
    featureMap: Dict[str, FeatureStatus] = Field(default_factory=dict)
    detectedFeatures: List[str] = Field(default_factory=list)
    missingFeatures: List[str] = Field(default_factory=list)
    unknownFeatures: List[str] = Field(default_factory=list)
    notApplicableFeatures: List[str] = Field(default_factory=list)
    opportunities: List[OpportunityItem] = Field(default_factory=list)
    aiSummary: Optional[str] = None
    tokenUsage: Optional[Dict[str, int]] = None
    errorDetails: Optional[str] = None
    analysisStatus: str = "COMPLETED"
