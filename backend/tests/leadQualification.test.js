import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';

let prisma;
let qualifyBusinessLead;
let saveQualifiedLead;

const searchJobsStore = new Map();
const businessesStore = new Map();
const leadsStore = new Map();
const opportunitiesStore = new Map();
const workflowStore = new Map();

function resetStores() {
  searchJobsStore.clear();
  businessesStore.clear();
  leadsStore.clear();
  opportunitiesStore.clear();
  workflowStore.clear();

  searchJobsStore.set('job_1', {
    id: 'job_1',
    userId: 'user_1',
    category: 'Restaurants',
    location: 'Pune',
    maxBusinesses: 10,
    targetCriteria: ['NO_WEBSITE'],
    status: 'PROCESSING',
    discoveredCount: 1,
    analyzedCount: 1,
    qualifiedCount: 0,
    failedCount: 0,
    completedAt: null,
  });

  businessesStore.set('biz_1', {
    id: 'biz_1',
    userId: 'user_1',
    searchJobId: 'job_1',
    googlePlaceId: 'place_abc',
    name: 'ABC Restaurant',
    category: 'Restaurants',
    city: 'Pune',
    address: 'MG Road, Pune',
    phone: '+912025531234',
    websiteUrl: null,
    rating: 4.5,
    reviewCount: 210,
    processingStatus: 'ANALYZED',
    lastError: null,
    websiteAnalysis: {
      id: 'wa_1',
      businessId: 'biz_1',
      hasWebsite: false,
      websiteStatus: 'NO_WEBSITE',
      httpStatus: null,
      sslValid: null,
      isMobileFriendly: null,
      brokenLinksCount: 0,
      featureStatus: {
        httpsEnabled: false,
        mobileFriendly: 'UNKNOWN',
        detectedFeatures: [],
        missingFeatures: [],
        unknownFeatures: ['Contact Form', 'Table Reservation'],
      },
      aiSummary: null,
    },
    opportunities: [
      {
        id: 'opp_1',
        businessId: 'biz_1',
        leadId: null,
        opportunityType: 'NO_WEBSITE',
        title: 'Restaurants Website Development',
        description: 'Business does not have a listed website URL on Google Maps.',
        severity: 'HIGH',
      },
    ],
    lead: null,
  });
}

beforeAll(() => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://maplead:maplead_dev_password@localhost:5432/maplead_ai?schema=public';
  process.env.JWT_SECRET = 'test-jwt-secret-at-least-16-chars';
  process.env.REDIS_URL = 'redis://localhost:6379';
  process.env.AI_SERVICE_URL = 'http://localhost:8000';

  ({ prisma } = require('../src/config/prisma'));
  ({ qualifyBusinessLead } = require('../src/services/leadQualificationService'));
  ({ saveQualifiedLead } = require('../src/agents/crmIntegrationAgent'));
});

beforeEach(() => {
  resetStores();

  vi.spyOn(prisma.searchJob, 'findUnique').mockImplementation(async ({ where }) => {
    return searchJobsStore.get(where.id) || null;
  });

  vi.spyOn(prisma.searchJob, 'update').mockImplementation(async ({ where, data }) => {
    const existing = searchJobsStore.get(where.id);
    const updated = { ...existing, ...data, updatedAt: new Date() };
    searchJobsStore.set(where.id, updated);
    return updated;
  });

  vi.spyOn(prisma.business, 'findFirst').mockImplementation(async ({ where }) => {
    const biz = businessesStore.get(where.id);
    if (!biz || (where.userId && biz.userId !== where.userId)) return null;
    return {
      ...biz,
      opportunities: [...opportunitiesStore.values()].filter((o) => o.businessId === biz.id),
      lead: [...leadsStore.values()].find((l) => l.businessId === biz.id) || biz.lead,
    };
  });

  vi.spyOn(prisma.business, 'findMany').mockImplementation(async ({ where }) => {
    return [...businessesStore.values()].filter((b) =>
      where.searchJobId ? b.searchJobId === where.searchJobId : true
    );
  });

  vi.spyOn(prisma.business, 'update').mockImplementation(async ({ where, data }) => {
    const existing = businessesStore.get(where.id);
    const updated = { ...existing, ...data, updatedAt: new Date() };
    businessesStore.set(where.id, updated);
    return updated;
  });

  vi.spyOn(prisma.lead, 'upsert').mockImplementation(async ({ where, create, update }) => {
    const key = `${where.userId_googlePlaceId.userId}:${where.userId_googlePlaceId.googlePlaceId}`;
    const existing = [...leadsStore.values()].find(
      (l) => `${l.userId}:${l.googlePlaceId}` === key
    );
    if (existing) {
      const updated = { ...existing, ...update, updatedAt: new Date() };
      leadsStore.set(existing.id, updated);
      return updated;
    }
    const id = `lead_${leadsStore.size + 1}`;
    const row = { id, createdAt: new Date(), updatedAt: new Date(), ...create };
    leadsStore.set(id, row);
    return row;
  });

  vi.spyOn(prisma.lead, 'count').mockImplementation(async ({ where }) => {
    return [...leadsStore.values()].filter((l) => l.searchJobId === where.searchJobId).length;
  });

  vi.spyOn(prisma.leadOpportunity, 'updateMany').mockImplementation(async ({ where, data }) => {
    for (const [id, opp] of opportunitiesStore.entries()) {
      if (opp.businessId === where.businessId) {
        opportunitiesStore.set(id, { ...opp, ...data });
      }
    }
    return { count: 1 };
  });

  vi.spyOn(prisma.leadOpportunity, 'create').mockImplementation(async ({ data }) => {
    const id = `opp_${opportunitiesStore.size + 1}`;
    const row = { id, createdAt: new Date(), updatedAt: new Date(), ...data };
    opportunitiesStore.set(id, row);
    return row;
  });

  vi.spyOn(prisma.workflowExecution, 'create').mockImplementation(async ({ data }) => {
    const id = `wf_${workflowStore.size + 1}`;
    const row = { id, createdAt: new Date(), updatedAt: new Date(), ...data };
    workflowStore.set(id, row);
    return row;
  });

  vi.spyOn(prisma.workflowExecution, 'update').mockImplementation(async ({ where, data }) => {
    const existing = workflowStore.get(where.id);
    const updated = { ...existing, ...data, updatedAt: new Date() };
    workflowStore.set(where.id, updated);
    return updated;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Phase 6: AI Lead Qualification & CRM Bridge', () => {
  it('qualifies business via AI Engine, logs token usage, and saves Lead + LeadOpportunity in CRM', async () => {
    const mockAiClient = {
      qualifyLead: vi.fn().mockResolvedValue({
        leadScore: 90,
        priority: 'HIGH',
        qualificationStatus: 'QUALIFIED',
        opportunities: [
          {
            name: 'Website Development',
            reason: 'No accessible business website was found.',
            severity: 'HIGH',
          },
        ],
        reason: 'The restaurant does not have an accessible website.',
        confidence: 0.88,
        evidence: ['websiteStatus=NO_WEBSITE'],
        tokenUsage: { promptTokens: 140, candidatesTokens: 50, totalTokens: 190 },
      }),
    };

    const result = await qualifyBusinessLead(
      'user_1',
      'biz_1',
      { syncCrm: true },
      { prisma, aiClient: mockAiClient }
    );

    expect(result.skipped).toBe(false);
    expect(result.lead.leadScore).toBe(90);
    expect(result.lead.priority).toBe('HIGH');
    expect(result.lead.crmStatus).toBe('QUALIFIED');
    expect(businessesStore.get('biz_1').processingStatus).toBe('QUALIFIED');
    expect(searchJobsStore.get('job_1').qualifiedCount).toBe(1);
    expect(searchJobsStore.get('job_1').status).toBe('COMPLETED');

    const qualWorkflow = [...workflowStore.values()].find(
      (w) => w.stage === 'LEAD_QUALIFICATION'
    );
    expect(qualWorkflow.tokenUsage).toEqual({
      promptTokens: 140,
      candidatesTokens: 50,
      totalTokens: 190,
    });
  });

  it('skips duplicate Gemini call when Lead already exists unless force=true', async () => {
    leadsStore.set('lead_existing', {
      id: 'lead_existing',
      userId: 'user_1',
      businessId: 'biz_1',
      googlePlaceId: 'place_abc',
      leadScore: 85,
      priority: 'HIGH',
    });

    const mockAiClient = { qualifyLead: vi.fn() };

    const result = await qualifyBusinessLead(
      'user_1',
      'biz_1',
      {},
      { prisma, aiClient: mockAiClient }
    );

    expect(result.skipped).toBe(true);
    expect(mockAiClient.qualifyLead).not.toHaveBeenCalled();
    expect(businessesStore.get('biz_1').processingStatus).toBe('QUALIFIED');
  });

  it('does not create CRM Lead when qualificationStatus is NOT_QUALIFIED', async () => {
    const res = await saveQualifiedLead(
      {
        userId: 'user_1',
        businessId: 'biz_1',
        qualification: {
          leadScore: 20,
          priority: 'LOW',
          qualificationStatus: 'NOT_QUALIFIED',
          opportunities: [],
          reason: 'Business already has a complete, mobile-friendly website.',
          confidence: 0.9,
          evidence: [],
        },
      },
      { prisma }
    );

    expect(res.created).toBe(false);
    expect(res.lead).toBeNull();
    expect(leadsStore.size).toBe(0);
    expect(businessesStore.get('biz_1').processingStatus).toBe('ANALYZED');
  });

  it('marks business FAILED and logs error when Gemini quota (429) or key (503) fails', async () => {
    const mockAiClient = {
      qualifyLead: vi.fn().mockRejectedValue(new Error('AI Engine rate/quota limit: 429')),
    };

    await expect(
      qualifyBusinessLead(
        'user_1',
        'biz_1',
        { syncCrm: true },
        { prisma, aiClient: mockAiClient }
      )
    ).rejects.toThrow('AI Engine rate/quota limit');

    expect(businessesStore.get('biz_1').processingStatus).toBe('FAILED');
    expect(searchJobsStore.get('job_1').status).toBe('FAILED');
  });
});
