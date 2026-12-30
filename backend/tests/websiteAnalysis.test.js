import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

let app;
let prisma;
let aiEngineClient;
let redisConfig;
let queuesModule;
let analyzeBusinessWebsite;

const usersStore = new Map();
const searchJobsStore = new Map();
const businessesStore = new Map();
const analysesStore = new Map();
const opportunitiesStore = new Map();
const workflowStore = new Map();

function resetStores() {
  usersStore.clear();
  searchJobsStore.clear();
  businessesStore.clear();
  analysesStore.clear();
  opportunitiesStore.clear();
  workflowStore.clear();

  usersStore.set('user_1', {
    id: 'user_1',
    email: 'owner@maplead.ai',
    fullName: 'Owner One',
    companyName: null,
    passwordHash: 'hashed',
    gmailTokensEncrypted: null,
    gmailConnectedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  usersStore.set('user_2', {
    id: 'user_2',
    email: 'other@maplead.ai',
    fullName: 'Other User',
    companyName: null,
    passwordHash: 'hashed',
    gmailTokensEncrypted: null,
    gmailConnectedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  searchJobsStore.set('job_1', {
    id: 'job_1',
    userId: 'user_1',
    category: 'Restaurants',
    location: 'Pune',
    maxBusinesses: 10,
    targetCriteria: ['NO_WEBSITE', 'MISSING_FEATURES'],
    status: 'PROCESSING',
    discoveredCount: 1,
    analyzedCount: 0,
    qualifiedCount: 0,
    failedCount: 0,
    completedAt: null,
  });

  businessesStore.set('biz_1', {
    id: 'biz_1',
    userId: 'user_1',
    searchJobId: 'job_1',
    googlePlaceId: 'place_1',
    name: 'Spice Garden',
    category: 'Restaurants',
    websiteUrl: 'https://spicegarden.in',
    verifiedData: {},
    unverifiedData: {},
    missingFields: [],
    processingStatus: 'COLLECTED',
    lastError: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

function makeToken(userId = 'user_1', email = 'owner@maplead.ai') {
  return jwt.sign({ sub: userId, email }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

beforeAll(() => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://maplead:maplead_dev_password@localhost:5432/maplead_ai?schema=public';
  process.env.JWT_SECRET = 'test-jwt-secret-at-least-16-chars';
  process.env.REDIS_URL = 'redis://localhost:6379';
  process.env.AI_SERVICE_URL = 'http://localhost:8000';

  ({ prisma } = require('../src/config/prisma'));
  aiEngineClient = require('../src/services/aiEngineClient');
  redisConfig = require('../src/config/redis');
  queuesModule = require('../src/queues');
  ({ analyzeBusinessWebsite } = require('../src/services/websiteAnalysisService'));
  app = require('../src/app');
});

beforeEach(() => {
  resetStores();

  vi.spyOn(prisma.user, 'findUnique').mockImplementation(async ({ where }) => {
    return usersStore.get(where.id) || null;
  });

  vi.spyOn(prisma.searchJob, 'findUnique').mockImplementation(async ({ where }) => {
    return searchJobsStore.get(where.id) || null;
  });

  vi.spyOn(prisma.searchJob, 'update').mockImplementation(async ({ where, data }) => {
    const existing = searchJobsStore.get(where.id);
    const updated = { ...existing, ...data, updatedAt: new Date() };
    searchJobsStore.set(where.id, updated);
    return updated;
  });

  vi.spyOn(prisma.business, 'findFirst').mockImplementation(async ({ where, include }) => {
    const biz = businessesStore.get(where.id);
    if (!biz || (where.userId && biz.userId !== where.userId)) return null;
    if (!include) return biz;
    return {
      ...biz,
      websiteAnalysis: analysesStore.get(biz.id) || null,
      opportunities: [...opportunitiesStore.values()].filter((o) => o.businessId === biz.id),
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

  vi.spyOn(prisma.lead, 'count').mockResolvedValue(0);

  vi.spyOn(prisma.websiteAnalysis, 'upsert').mockImplementation(async ({ where, create, update }) => {
    const existing = analysesStore.get(where.businessId);
    const record = existing
      ? { ...existing, ...update, updatedAt: new Date() }
      : { id: `wa_${analysesStore.size + 1}`, createdAt: new Date(), updatedAt: new Date(), ...create };
    analysesStore.set(where.businessId, record);
    return record;
  });

  vi.spyOn(prisma.leadOpportunity, 'deleteMany').mockImplementation(async ({ where }) => {
    for (const [id, opp] of opportunitiesStore.entries()) {
      if (opp.businessId === where.businessId) opportunitiesStore.delete(id);
    }
    return { count: 0 };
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

describe('Phase 5: Website Analysis API & Worker Persistence', () => {
  it('POST /api/v1/website-analysis runs analysis and persists WebsiteAnalysis + LeadOpportunity', async () => {
    vi.spyOn(queuesModule, 'getQueue').mockReturnValue({
      add: vi.fn().mockResolvedValue({ id: 'qual_job_1' }),
    });
    vi.spyOn(aiEngineClient, 'analyzeWebsite').mockResolvedValue({
      websiteUrl: 'https://spicegarden.in',
      finalUrl: 'https://spicegarden.in/',
      hasWebsite: true,
      websiteStatus: 'ACCESSIBLE',
      httpStatus: 200,
      redirectCount: 0,
      httpsEnabled: true,
      sslValid: true,
      sslExpiresAt: '2027-01-01T00:00:00+00:00',
      mobileFriendly: 'TRUE',
      isMobileFriendly: true,
      hasContactInfo: true,
      pageTitle: 'Spice Garden',
      metaDescription: 'Fine Dining',
      headings: ['Welcome'],
      brokenLinksCount: 0,
      brokenLinks: [],
      robotsAllowed: true,
      featureMap: {
        'Contact Form': 'DETECTED',
        'Table Reservation': 'NOT_DETECTED',
      },
      detectedFeatures: ['Contact Form'],
      missingFeatures: ['Table Reservation'],
      unknownFeatures: [],
      notApplicableFeatures: [],
      opportunities: [
        {
          opportunityType: 'MISSING_TABLE_RESERVATION',
          title: 'Add Online Table Reservation',
          description: 'Table Reservation indicator was not detected.',
          severity: 'HIGH',
        },
      ],
      aiSummary: 'Restaurant with contact form but missing table reservation.',
      tokenUsage: { promptTokens: 100, candidatesTokens: 30, totalTokens: 130 },
      errorDetails: null,
      analysisStatus: 'COMPLETED',
    });

    const token = makeToken('user_1');
    const res = await request(app)
      .post('/api/v1/website-analysis')
      .set('Authorization', `Bearer ${token}`)
      .send({ businessId: 'biz_1' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.websiteAnalysis.websiteStatus).toBe('ACCESSIBLE');
    expect(res.body.data.websiteAnalysis.sslValid).toBe(true);
    expect(res.body.data.opportunities).toHaveLength(1);
    expect(res.body.data.opportunities[0].opportunityType).toBe('MISSING_TABLE_RESERVATION');
    expect(businessesStore.get('biz_1').processingStatus).toBe('ANALYZED');
    expect(searchJobsStore.get('job_1').status).toBe('COMPLETED');

    const getRes = await request(app)
      .get('/api/v1/website-analysis/biz_1')
      .set('Authorization', `Bearer ${token}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.data.websiteAnalysis.httpStatus).toBe(200);
  });

  it('POST /api/v1/website-analysis supports async BullMQ queueing', async () => {
    vi.spyOn(redisConfig, 'checkRedisHealth').mockResolvedValue({ status: 'connected' });
    const queueAdd = vi.fn().mockResolvedValue({ id: 'wa_manual_1' });
    vi.spyOn(queuesModule, 'getQueue').mockReturnValue({ add: queueAdd });

    const token = makeToken('user_1');
    const res = await request(app)
      .post('/api/v1/website-analysis')
      .set('Authorization', `Bearer ${token}`)
      .send({ businessId: 'biz_1', async: true });

    expect(res.status).toBe(202);
    expect(res.body.data.queued).toBe(true);
    expect(queueAdd).toHaveBeenCalledTimes(1);
  });

  it('enforces JWT authentication and user ownership isolation on /website-analysis', async () => {
    const unauth = await request(app).get('/api/v1/website-analysis/biz_1');
    expect(unauth.status).toBe(401);

    const otherToken = makeToken('user_2', 'other@maplead.ai');
    const forbidden = await request(app)
      .get('/api/v1/website-analysis/biz_1')
      .set('Authorization', `Bearer ${otherToken}`);
    expect(forbidden.status).toBe(404);
  });

  it('marks business FAILED and syncs search job without crashing on AI engine failure', async () => {
    const failingClient = {
      analyzeWebsite: vi.fn().mockRejectedValue(new Error('AI Engine service is unreachable')),
    };

    await expect(
      analyzeBusinessWebsite(
        'user_1',
        'biz_1',
        { enqueueNext: false },
        { prisma, aiClient: failingClient }
      )
    ).rejects.toThrow('AI Engine service is unreachable');

    expect(businessesStore.get('biz_1').processingStatus).toBe('FAILED');
    expect(businessesStore.get('biz_1').lastError).toContain('AI Engine service is unreachable');
    expect(searchJobsStore.get('job_1').status).toBe('FAILED');
    expect(searchJobsStore.get('job_1').errorMessage).toContain(
      '1/1 business(es) failed: AI Engine service is unreachable'
    );
  });

  it('aiEngineClient falls back from localhost to 127.0.0.1 on ECONNREFUSED', async () => {
    const mockHttp = {
      post: vi
        .fn()
        .mockRejectedValueOnce(Object.assign(new Error('connect ECONNREFUSED ::1:8000'), { code: 'ECONNREFUSED' }))
        .mockResolvedValueOnce({ data: { websiteStatus: 'NO_WEBSITE', analysisStatus: 'COMPLETED' } }),
      get: vi
        .fn()
        .mockRejectedValueOnce(Object.assign(new Error('connect ECONNREFUSED ::1:8000'), { code: 'ECONNREFUSED' }))
        .mockResolvedValueOnce({ data: { status: 'ok', geminiConfigured: true } }),
    };

    const result = await aiEngineClient.analyzeWebsite(
      { businessName: 'Test Biz', category: 'Restaurants', websiteUrl: null },
      { httpClient: mockHttp }
    );
    const health = await aiEngineClient.checkAiEngineHealth({ httpClient: mockHttp });

    expect(mockHttp.post).toHaveBeenCalledTimes(2);
    expect(mockHttp.post.mock.calls[1][0]).toContain('127.0.0.1:8000');
    expect(result.websiteStatus).toBe('NO_WEBSITE');
    expect(health).toEqual({ status: 'connected', modelConfigured: true });
  });
});
