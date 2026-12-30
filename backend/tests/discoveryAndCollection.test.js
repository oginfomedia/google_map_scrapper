import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

let app;
let env;
let prisma;
let mapsPlacesService;
let runBusinessDiscovery;
let runDataCollection;
let redisConfig;
let queuesModule;
let aiEngineClient;

const searchJobsStore = new Map();
const businessesStore = new Map();
const workflowStore = new Map();
const usersStore = new Map();

function resetStores() {
  searchJobsStore.clear();
  businessesStore.clear();
  workflowStore.clear();
  usersStore.clear();

  usersStore.set('user_1', {
    id: 'user_1',
    email: 'owner@maplead.ai',
    fullName: 'Owner One',
    companyName: 'MapLead Labs',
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
}

function makeAuthToken(userId = 'user_1', email = 'owner@maplead.ai') {
  return jwt.sign({ sub: userId, email }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

beforeAll(() => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://maplead:maplead_dev_password@localhost:5432/maplead_ai?schema=public';
  process.env.JWT_SECRET = 'test-jwt-secret-at-least-16-chars';
  process.env.REDIS_URL = 'redis://localhost:6379';
  process.env.AI_SERVICE_URL = 'http://localhost:8000';

  ({ env } = require('../src/config/env'));
  ({ prisma } = require('../src/config/prisma'));
  mapsPlacesService = require('../src/services/mapsPlacesService');
  ({ runBusinessDiscovery } = require('../src/agents/businessDiscoveryAgent'));
  ({ runDataCollection } = require('../src/agents/dataCollectionAgent'));
  redisConfig = require('../src/config/redis');
  queuesModule = require('../src/queues');
  aiEngineClient = require('../src/services/aiEngineClient');
  app = require('../src/app');
});

beforeEach(() => {
  resetStores();
  env.GOOGLE_MAPS_API_KEY = '';

  vi.spyOn(prisma.user, 'findUnique').mockImplementation(async ({ where }) => {
    return usersStore.get(where.id) || null;
  });

  vi.spyOn(prisma.searchJob, 'create').mockImplementation(async ({ data }) => {
    const id = `job_${searchJobsStore.size + 1}`;
    const record = {
      id,
      discoveredCount: 0,
      analyzedCount: 0,
      qualifiedCount: 0,
      failedCount: 0,
      errorMessage: null,
      startedAt: null,
      completedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...data,
    };
    searchJobsStore.set(id, record);
    return record;
  });

  vi.spyOn(prisma.searchJob, 'findFirst').mockImplementation(async ({ where }) => {
    const job = searchJobsStore.get(where.id);
    if (!job || (where.userId && job.userId !== where.userId)) return null;
    return {
      ...job,
      workflowExecutions: [...workflowStore.values()].filter((w) => w.searchJobId === job.id),
      _count: {
        businesses: [...businessesStore.values()].filter((b) => b.searchJobId === job.id).length,
        leads: 0,
      },
    };
  });

  vi.spyOn(prisma.searchJob, 'findUnique').mockImplementation(async ({ where }) => {
    return searchJobsStore.get(where.id) || null;
  });

  vi.spyOn(prisma.searchJob, 'findMany').mockImplementation(async ({ where }) => {
    return [...searchJobsStore.values()].filter((j) => j.userId === where.userId);
  });

  vi.spyOn(prisma.searchJob, 'count').mockImplementation(async ({ where }) => {
    return [...searchJobsStore.values()].filter((j) => j.userId === where.userId).length;
  });

  vi.spyOn(prisma.searchJob, 'update').mockImplementation(async ({ where, data }) => {
    const existing = searchJobsStore.get(where.id);
    const updated = { ...existing, ...data, updatedAt: new Date() };
    searchJobsStore.set(where.id, updated);
    return updated;
  });

  vi.spyOn(prisma.business, 'upsert').mockImplementation(async ({ where, update, create }) => {
    const key = `${where.userId_googlePlaceId.userId}:${where.userId_googlePlaceId.googlePlaceId}`;
    const existing = [...businessesStore.values()].find(
      (b) => `${b.userId}:${b.googlePlaceId}` === key
    );
    if (existing) {
      const updated = { ...existing, ...update, updatedAt: new Date() };
      businessesStore.set(existing.id, updated);
      return updated;
    }
    const id = `biz_${businessesStore.size + 1}`;
    const record = { id, createdAt: new Date(), updatedAt: new Date(), ...create };
    businessesStore.set(id, record);
    return record;
  });

  vi.spyOn(prisma.business, 'findFirst').mockImplementation(async ({ where }) => {
    if (where.id) {
      const biz = businessesStore.get(where.id);
      if (!biz || (where.userId && biz.userId !== where.userId)) return null;
      return biz;
    }
    if (where.googlePlaceId) {
      return (
        [...businessesStore.values()].find(
          (b) =>
            b.googlePlaceId === where.googlePlaceId &&
            (!where.userId || b.userId === where.userId)
        ) || null
      );
    }
    return null;
  });

  vi.spyOn(prisma.business, 'findMany').mockImplementation(async ({ where }) => {
    return [...businessesStore.values()].filter((b) => {
      if (where.userId && b.userId !== where.userId) return false;
      if (where.searchJobId && b.searchJobId !== where.searchJobId) return false;
      if (where.processingStatus) {
        if (typeof where.processingStatus === 'string' && b.processingStatus !== where.processingStatus) {
          return false;
        }
        if (
          where.processingStatus.in &&
          !where.processingStatus.in.includes(b.processingStatus)
        ) {
          return false;
        }
      }
      return true;
    });
  });

  vi.spyOn(prisma.business, 'count').mockImplementation(async ({ where }) => {
    return [...businessesStore.values()].filter((b) => b.userId === where.userId).length;
  });

  vi.spyOn(prisma.business, 'update').mockImplementation(async ({ where, data }) => {
    const existing = businessesStore.get(where.id);
    const updated = { ...existing, ...data, updatedAt: new Date() };
    businessesStore.set(where.id, updated);
    return updated;
  });

  vi.spyOn(prisma.lead, 'count').mockResolvedValue(0);

  vi.spyOn(prisma.workflowExecution, 'create').mockImplementation(async ({ data }) => {
    const id = `wf_${workflowStore.size + 1}`;
    const record = { id, createdAt: new Date(), updatedAt: new Date(), ...data };
    workflowStore.set(id, record);
    return record;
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

describe('Module 1 & 2: Google Places Service, Discovery & Collection Agents', () => {
  it('throws clear configuration error when GOOGLE_MAPS_API_KEY is missing', async () => {
    await expect(
      mapsPlacesService.searchBusinesses({
        category: 'Restaurants',
        location: 'Pune',
        maxBusinesses: 10,
      })
    ).rejects.toMatchObject({
      code: 'GOOGLE_MAPS_NOT_CONFIGURED',
      statusCode: 503,
    });
  });

  it('paginates Google Places Text Search (New) results and caps at maxBusinesses', async () => {
    env.GOOGLE_MAPS_API_KEY = 'fake-maps-key';
    const mockHttp = {
      post: vi
        .fn()
        .mockResolvedValueOnce({
          data: {
            places: [
              { id: 'p1', displayName: { text: 'Spice Garden' } },
              { id: 'p2', displayName: { text: 'Cafe Bliss' } },
            ],
            nextPageToken: 'token_page_2',
          },
        })
        .mockResolvedValueOnce({
          data: {
            places: [
              { id: 'p2', displayName: { text: 'Cafe Bliss Duplicate' } },
              { id: 'p3', displayName: { text: 'Bistro Nine' } },
              { id: 'p4', displayName: { text: 'Extra Place' } },
            ],
          },
        }),
    };

    const results = await mapsPlacesService.searchBusinesses(
      { category: 'Restaurants', location: 'Pune', maxBusinesses: 3 },
      { httpClient: mockHttp }
    );

    expect(mockHttp.post).toHaveBeenCalledTimes(2);
    expect(results.map((r) => r.place_id)).toEqual(['p1', 'p2', 'p3']);
  });

  it('maps Google Places HTTP 429 / RESOURCE_EXHAUSTED to 429 rate-limit error', async () => {
    env.GOOGLE_MAPS_API_KEY = 'fake-maps-key';
    const mockHttp = {
      post: vi.fn().mockRejectedValue({
        response: {
          status: 429,
          data: { error: { status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded' } },
        },
      }),
    };

    await expect(
      mapsPlacesService.searchBusinesses(
        { category: 'Dentists', location: 'Mumbai', maxBusinesses: 5 },
        { httpClient: mockHttp }
      )
    ).rejects.toMatchObject({
      code: 'GOOGLE_MAPS_RATE_LIMIT',
      statusCode: 429,
    });
  });

  it('BusinessDiscoveryAgent isolates per-business enqueue failure and continues remaining businesses', async () => {
    const searchJob = await prisma.searchJob.create({
      data: {
        userId: 'user_1',
        category: 'Restaurants',
        location: 'Pune',
        maxBusinesses: 10,
        targetCriteria: ['NO_WEBSITE'],
        status: 'PENDING',
      },
    });

    const mockMaps = {
      searchBusinesses: vi.fn().mockResolvedValue([
        { place_id: 'place_ok', name: 'Good Bistro', formatted_address: 'FC Road, Pune' },
        { place_id: 'place_fail_q', name: 'Queue Glitch Cafe', formatted_address: 'KP, Pune' },
      ]),
    };

    const addMock = vi
      .fn()
      .mockResolvedValueOnce({ id: 'bull_1' })
      .mockRejectedValueOnce(new Error('Redis transient enqueue failure'));

    const result = await runBusinessDiscovery(
      { searchJobId: searchJob.id, userId: 'user_1' },
      {
        prisma,
        mapsService: mockMaps,
        getQueue: () => ({ add: addMock }),
      }
    );

    expect(result.discoveredCount).toBe(2);
    expect(result.failedCount).toBe(1);
    expect(result.searchJob.status).toBe('PROCESSING');
  });

  it('DataCollectionAgent separates verified vs unverified data and tracks missing fields', async () => {
    const biz = await prisma.business.upsert({
      where: { userId_googlePlaceId: { userId: 'user_1', googlePlaceId: 'place_123' } },
      update: {},
      create: {
        userId: 'user_1',
        searchJobId: 'job_1',
        googlePlaceId: 'place_123',
        name: 'ABC Restaurant',
        category: 'Restaurants',
        verifiedData: {},
        unverifiedData: {},
        missingFields: [],
      },
    });

    const mockMaps = {
      getPlaceDetails: vi.fn().mockResolvedValue({
        place_id: 'place_123',
        name: 'ABC Restaurant',
        formatted_address: '10 MG Road, Camp, Pune, Maharashtra 411001, India',
        address_components: null, // forces inferred city -> unverifiedData
        formatted_phone_number: '020 2553 9988',
        website: 'bad url without domain',
        rating: 4.3,
        user_ratings_total: 120,
      }),
    };

    const analysisQueueAdd = vi.fn().mockResolvedValue({ id: 'analysis_job_1' });

    const updated = await runDataCollection(
      { businessId: biz.id, searchJobId: 'job_1', userId: 'user_1' },
      {
        prisma,
        mapsService: mockMaps,
        getQueue: () => ({ add: analysisQueueAdd }),
      }
    );

    expect(updated.processingStatus).toBe('COLLECTED');
    expect(updated.phone).toBe('02025539988');
    expect(updated.websiteUrl).toBeNull();
    expect(updated.verifiedData.phone).toBe('02025539988');
    expect(updated.unverifiedData.inferredCity).toBe('Pune');
    expect(updated.unverifiedData.unverifiedWebsiteUrl).toBe('bad url without domain');
    expect(updated.missingFields).toContain('websiteUrl');
    expect(updated.missingFields).toContain('openingHours');
    expect(analysisQueueAdd).toHaveBeenCalledTimes(1);
  });
});

describe('Search Jobs & Businesses REST Endpoints', () => {
  it('POST /search-jobs returns 503 if GOOGLE_MAPS_API_KEY is missing', async () => {
    const token = makeAuthToken('user_1');
    const res = await request(app)
      .post('/api/v1/search-jobs')
      .set('Authorization', `Bearer ${token}`)
      .send({
        category: 'Restaurants',
        location: 'Pune, Maharashtra',
        maxBusinesses: 25,
        targetCriteria: ['NO_WEBSITE', 'WEBSITE_ERRORS'],
      });

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('GOOGLE_MAPS_NOT_CONFIGURED');
  });

  it('POST /search-jobs returns 503 if AI Engine is unreachable', async () => {
    env.GOOGLE_MAPS_API_KEY = 'fake-maps-key';
    vi.spyOn(redisConfig, 'checkRedisHealth').mockResolvedValue({ status: 'connected' });
    vi.spyOn(aiEngineClient, 'checkAiEngineHealth').mockResolvedValue({
      status: 'disconnected',
      error: 'connect ECONNREFUSED 127.0.0.1:8000',
    });

    const token = makeAuthToken('user_1');
    const res = await request(app)
      .post('/api/v1/search-jobs')
      .set('Authorization', `Bearer ${token}`)
      .send({
        category: 'Restaurants',
        location: 'Pune, Maharashtra',
        maxBusinesses: 25,
        targetCriteria: ['NO_WEBSITE'],
      });

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('AI_ENGINE_UNAVAILABLE');
  });

  it('POST /search-jobs creates and enqueues job when configured and Redis is connected', async () => {
    env.GOOGLE_MAPS_API_KEY = 'fake-maps-key';
    vi.spyOn(redisConfig, 'checkRedisHealth').mockResolvedValue({ status: 'connected' });
    vi.spyOn(aiEngineClient, 'checkAiEngineHealth').mockResolvedValue({
      status: 'connected',
      modelConfigured: true,
    });
    const queueAdd = vi.fn().mockResolvedValue({ id: 'bull_job_1' });
    vi.spyOn(queuesModule, 'getQueue').mockReturnValue({ add: queueAdd });

    const token = makeAuthToken('user_1');
    const res = await request(app)
      .post('/api/v1/search-jobs')
      .set('Authorization', `Bearer ${token}`)
      .send({
        category: 'Restaurants',
        location: 'Pune, Maharashtra',
        maxBusinesses: 20,
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.searchJob.category).toBe('Restaurants');
    expect(queueAdd).toHaveBeenCalledTimes(1);
  });

  it('enforces user data isolation on GET /search-jobs/:id and GET /businesses/:id', async () => {
    const job = await prisma.searchJob.create({
      data: {
        userId: 'user_1',
        category: 'Gyms',
        location: 'Pune',
        maxBusinesses: 10,
        targetCriteria: ['NO_WEBSITE'],
        status: 'COMPLETED',
      },
    });

    const otherToken = makeAuthToken('user_2', 'other@maplead.ai');
    const forbiddenJobRes = await request(app)
      .get(`/api/v1/search-jobs/${job.id}`)
      .set('Authorization', `Bearer ${otherToken}`);
    expect(forbiddenJobRes.status).toBe(404);

    const ownerToken = makeAuthToken('user_1');
    const ownerJobRes = await request(app)
      .get(`/api/v1/search-jobs/${job.id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(ownerJobRes.status).toBe(200);
    expect(ownerJobRes.body.data.searchJob.category).toBe('Gyms');
  });

  it('POST /search-jobs/:id/retry re-queues failed businesses and GET /businesses lists user businesses', async () => {
    env.GOOGLE_MAPS_API_KEY = 'fake-maps-key';
    vi.spyOn(redisConfig, 'checkRedisHealth').mockResolvedValue({ status: 'connected' });
    vi.spyOn(aiEngineClient, 'checkAiEngineHealth').mockResolvedValue({
      status: 'connected',
      modelConfigured: true,
    });
    const queueAdd = vi.fn().mockResolvedValue({ id: 'retry_bull_1' });
    vi.spyOn(queuesModule, 'getQueue').mockReturnValue({ add: queueAdd });

    const job = await prisma.searchJob.create({
      data: {
        userId: 'user_1',
        category: 'Clinics',
        location: 'Pune',
        maxBusinesses: 5,
        targetCriteria: ['NO_WEBSITE'],
        status: 'PARTIAL',
        discoveredCount: 1,
        failedCount: 1,
      },
    });

    await prisma.business.upsert({
      where: { userId_googlePlaceId: { userId: 'user_1', googlePlaceId: 'clinic_fail_1' } },
      update: {},
      create: {
        userId: 'user_1',
        searchJobId: job.id,
        googlePlaceId: 'clinic_fail_1',
        name: 'Care Clinic',
        category: 'Clinics',
        verifiedData: {},
        unverifiedData: {},
        missingFields: [],
        processingStatus: 'FAILED',
        lastError: 'Temporary Places timeout',
      },
    });

    const token = makeAuthToken('user_1');
    const retryRes = await request(app)
      .post(`/api/v1/search-jobs/${job.id}/retry`)
      .set('Authorization', `Bearer ${token}`);

    expect(retryRes.status).toBe(200);
    expect(retryRes.body.data.retriedMode).toBe('FAILED_BUSINESSES');
    expect(retryRes.body.data.retriedCount).toBe(1);
    expect(queueAdd).toHaveBeenCalledTimes(1);

    const bizRes = await request(app)
      .get('/api/v1/businesses')
      .set('Authorization', `Bearer ${token}`);

    expect(bizRes.status).toBe(200);
    expect(bizRes.body.data.items).toHaveLength(1);
    expect(bizRes.body.data.items[0].name).toBe('Care Clinic');
  });

  it('handles Google Places empty results and 403 PERMISSION_DENIED cleanly', async () => {
    env.GOOGLE_MAPS_API_KEY = 'invalid-maps-key';
    const zeroHttp = {
      post: vi.fn().mockResolvedValue({ data: {} }),
    };

    const empty = await mapsPlacesService.searchBusinesses(
      { category: 'Spaceships', location: 'Pune', maxBusinesses: 10 },
      { httpClient: zeroHttp }
    );
    expect(empty).toEqual([]);

    const deniedHttp = {
      post: vi.fn().mockRejectedValue({
        response: {
          status: 403,
          data: {
            error: {
              status: 'PERMISSION_DENIED',
              message: 'Places API (New) has not been used or is disabled.',
            },
          },
        },
      }),
    };
    await expect(
      mapsPlacesService.searchBusinesses(
        { category: 'Restaurants', location: 'Pune', maxBusinesses: 10 },
        { httpClient: deniedHttp }
      )
    ).rejects.toMatchObject({
      code: 'GOOGLE_MAPS_AUTH_ERROR',
      statusCode: 503,
    });
  });

  it('preserves ANALYZED status on re-discovery and rejects retry when no failed/pending businesses exist', async () => {
    env.GOOGLE_MAPS_API_KEY = 'fake-maps-key';
    vi.spyOn(redisConfig, 'checkRedisHealth').mockResolvedValue({ status: 'connected' });
    vi.spyOn(aiEngineClient, 'checkAiEngineHealth').mockResolvedValue({
      status: 'connected',
      modelConfigured: true,
    });

    const existing = await prisma.business.upsert({
      where: { userId_googlePlaceId: { userId: 'user_1', googlePlaceId: 'place_analyzed' } },
      update: {},
      create: {
        userId: 'user_1',
        searchJobId: 'job_old',
        googlePlaceId: 'place_analyzed',
        name: 'Already Analyzed Cafe',
        category: 'Restaurants',
        verifiedData: {},
        unverifiedData: {},
        missingFields: [],
        processingStatus: 'ANALYZED',
      },
    });

    const newJob = await prisma.searchJob.create({
      data: {
        userId: 'user_1',
        category: 'Restaurants',
        location: 'Pune',
        maxBusinesses: 5,
        targetCriteria: ['NO_WEBSITE'],
        status: 'PENDING',
      },
    });

    const mockMaps = {
      searchBusinesses: vi.fn().mockResolvedValue([
        { place_id: 'place_analyzed', name: 'Already Analyzed Cafe', formatted_address: 'Pune' },
      ]),
    };

    await runBusinessDiscovery(
      { searchJobId: newJob.id, userId: 'user_1' },
      {
        prisma,
        mapsService: mockMaps,
        getQueue: () => ({ add: vi.fn().mockResolvedValue({ id: 'bull_rediscover' }) }),
      }
    );

    const updatedBiz = businessesStore.get(existing.id);
    expect(updatedBiz.processingStatus).toBe('ANALYZED');

    // Mark business as COLLECTED and job as COMPLETED, then verify retry rejects cleanly
    await prisma.business.update({
      where: { id: existing.id },
      data: { processingStatus: 'COLLECTED' },
    });
    await prisma.searchJob.update({
      where: { id: newJob.id },
      data: { status: 'COMPLETED', discoveredCount: 1 },
    });

    const token = makeAuthToken('user_1');
    const retryRes = await request(app)
      .post(`/api/v1/search-jobs/${newJob.id}/retry`)
      .set('Authorization', `Bearer ${token}`);

    expect(retryRes.status).toBe(400);
    expect(retryRes.body.error.code).toBe('NO_RETRYABLE_ITEMS');
  });

  it('resumes FAILED businesses at WEBSITE_ANALYSIS when DATA_COLLECTION already completed', async () => {
    env.GOOGLE_MAPS_API_KEY = 'fake-maps-key';
    vi.spyOn(redisConfig, 'checkRedisHealth').mockResolvedValue({ status: 'connected' });
    vi.spyOn(aiEngineClient, 'checkAiEngineHealth').mockResolvedValue({
      status: 'connected',
      modelConfigured: true,
    });

    const job = await prisma.searchJob.create({
      data: {
        userId: 'user_1',
        category: 'Restaurants',
        location: 'Pune',
        maxBusinesses: 5,
        targetCriteria: ['NO_WEBSITE'],
        status: 'FAILED',
        discoveredCount: 1,
        failedCount: 1,
      },
    });

    const biz = await prisma.business.upsert({
      where: { userId_googlePlaceId: { userId: 'user_1', googlePlaceId: 'place_stage_resume' } },
      update: {},
      create: {
        userId: 'user_1',
        searchJobId: job.id,
        googlePlaceId: 'place_stage_resume',
        name: 'Resume Cafe',
        category: 'Restaurants',
        verifiedData: {},
        unverifiedData: {},
        missingFields: [],
        processingStatus: 'FAILED',
        lastError: 'AI Engine service is unreachable',
      },
    });

    vi.spyOn(prisma.workflowExecution, 'findMany').mockResolvedValue([
      { stage: 'DATA_COLLECTION', status: 'COMPLETED' },
    ]);

    const analysisQueueAdd = vi.fn().mockResolvedValue({ id: 'wa_retry_1' });
    const otherQueueAdd = vi.fn();
    vi.spyOn(queuesModule, 'getQueue').mockImplementation((name) =>
      name === queuesModule.QUEUE_NAMES.WEBSITE_ANALYSIS
        ? { add: analysisQueueAdd }
        : { add: otherQueueAdd }
    );

    const token = makeAuthToken('user_1');
    const retryRes = await request(app)
      .post(`/api/v1/search-jobs/${job.id}/retry`)
      .set('Authorization', `Bearer ${token}`);

    expect(retryRes.status).toBe(200);
    expect(analysisQueueAdd).toHaveBeenCalledTimes(1);
    expect(otherQueueAdd).not.toHaveBeenCalled();
    expect(businessesStore.get(biz.id).processingStatus).toBe('COLLECTED');
    expect(businessesStore.get(biz.id).lastError).toBeNull();
  });

  it('returns configurable cities, Pune localities, and categories from GET /api/v1/search-jobs/options', async () => {
    const token = makeAuthToken('user_1');
    const res = await request(app)
      .get('/api/v1/search-jobs/options')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.allBusinessTypesKey).toBe('ALL_BUSINESS_TYPES');
    expect(res.body.data.allAreasKey).toBe('ALL_AREAS');
    expect(res.body.data.cities).toContain('Pune');
    expect(res.body.data.areasByCity.Pune).toEqual(
      expect.arrayContaining(['Baner', 'Wakad', 'Balewadi', 'Aundh', 'Kothrud', 'Hinjewadi'])
    );
    expect(res.body.data.categories.length).toBeGreaterThanOrEqual(20);
  });

  it('supports Pune -> Baner -> All Business Types with deduplication, area validation, and lead limit', async () => {
    env.GOOGLE_MAPS_API_KEY = 'fake-maps-key';
    vi.spyOn(redisConfig, 'checkRedisHealth').mockResolvedValue({ status: 'connected' });
    vi.spyOn(aiEngineClient, 'checkAiEngineHealth').mockResolvedValue({
      status: 'connected',
      modelConfigured: true,
    });
    const discoveryQueueAdd = vi.fn().mockResolvedValue({ id: 'bull_all_1' });
    vi.spyOn(queuesModule, 'getQueue').mockReturnValue({ add: discoveryQueueAdd });

    const token = makeAuthToken('user_1');
    const createRes = await request(app)
      .post('/api/v1/search-jobs')
      .set('Authorization', `Bearer ${token}`)
      .send({
        category: 'ALL_BUSINESS_TYPES',
        city: 'Pune',
        area: 'Baner',
        hasWebsite: 'all',
        maxBusinesses: 3,
        targetCriteria: ['NO_WEBSITE', 'MISSING_FEATURES'],
      });

    expect(createRes.status).toBe(201);
    const createdJob = createRes.body.data.searchJob;
    expect(createdJob.category).toBe('All Business Types');
    expect(createdJob.location).toBe('Baner, Pune');

    const { searchConfig } = discoveryQueueAdd.mock.calls[0][1];
    const mockSearchFn = vi.fn(async ({ category }) => {
      if (category.includes('Restaurants')) {
        return [
          {
            place_id: 'baner_rest_1',
            name: 'Baner Spice',
            formatted_address: 'Baner Road, Baner, Pune, Maharashtra 411045',
            address_components: [
              { long_name: 'Baner', types: ['sublocality_level_1'] },
              { long_name: 'Pune', types: ['locality'] },
              { long_name: 'Maharashtra', types: ['administrative_area_level_1'] },
              { long_name: '411045', types: ['postal_code'] },
            ],
            website: 'https://banerspice.in',
            google_maps_url: 'https://maps.google.com/?cid=101',
            rating: 4.5,
            user_ratings_total: 120,
          },
          {
            place_id: 'balewadi_mismatch',
            name: 'Balewadi Bistro',
            formatted_address: 'High Street, Balewadi, Pune, Maharashtra 411045',
            address_components: [
              { long_name: 'Balewadi', types: ['sublocality_level_1'] },
              { long_name: 'Pune', types: ['locality'] },
            ],
          },
        ];
      }
      if (category.includes('Hospitals')) {
        return [
          {
            // Duplicate across categories should be filtered out
            place_id: 'baner_rest_1',
            name: 'Baner Spice Duplicate',
            formatted_address: 'Baner, Pune 411045',
            address_components: [
              { long_name: 'Baner', types: ['sublocality_level_1'] },
              { long_name: 'Pune', types: ['locality'] },
            ],
          },
          {
            place_id: 'baner_hosp_1',
            name: 'Jupiter Baner Clinic',
            formatted_address: 'Pan Card Club Rd, Baner, Pune 411045',
            address_components: [
              { long_name: 'Baner', types: ['sublocality_level_1'] },
              { long_name: 'Pune', types: ['locality'] },
              { long_name: '411045', types: ['postal_code'] },
            ],
            website: null,
          },
        ];
      }
      return [
        {
          place_id: 'baner_school_1',
          name: 'Baner Public Academy',
          formatted_address: 'Baner, Pune, Maharashtra 411045',
          address_components: [
            { long_name: 'Baner', types: ['sublocality_level_1'] },
            { long_name: 'Pune', types: ['locality'] },
          ],
        },
        {
          place_id: 'baner_extra_4',
          name: 'Should Stop At Limit',
          formatted_address: 'Baner, Pune 411045',
        },
      ];
    });

    const collectQueueAdd = vi.fn().mockResolvedValue({ id: 'collect_x' });
    const discoveryRes = await runBusinessDiscovery(
      { searchJobId: createdJob.id, userId: 'user_1', searchConfig },
      {
        prisma,
        mapsService: {
          searchBusinessesForDiscovery: (params) =>
            mapsPlacesService.searchBusinessesForDiscovery(params, { searchFn: mockSearchFn }),
        },
        getQueue: () => ({ add: collectQueueAdd }),
      }
    );

    expect(discoveryRes.discoveredCount).toBe(3);
    expect(discoveryRes.discoveryStats.excludedAreaMismatches).toBe(1);
    const savedNames = [...businessesStore.values()].map((b) => b.name);
    expect(savedNames).toEqual(['Baner Spice', 'Jupiter Baner Clinic', 'Baner Public Academy']);
    const firstSaved = [...businessesStore.values()][0];
    expect(firstSaved.verifiedData.area).toBe('Baner');
    expect(firstSaved.verifiedData.pincode).toBe('411045');
    expect(firstSaved.verifiedData.googleMapsUrl).toBe('https://maps.google.com/?cid=101');
  });

  it('supports Pune -> Wakad -> All Business Types and Pune -> Baner -> Hospitals', async () => {
    const wakadRes = await mapsPlacesService.searchBusinessesForDiscovery(
      {
        categories: [
          { label: 'Restaurants and cafes', query: 'Restaurants and cafes' },
          { label: 'Gyms and fitness centers', query: 'Gyms and fitness centers' },
        ],
        location: 'Wakad, Pune',
        city: 'Pune',
        area: 'Wakad',
        maxBusinesses: 10,
      },
      {
        searchFn: async ({ category }) =>
          category.includes('Restaurants')
            ? [
                {
                  place_id: 'wakad_1',
                  name: 'Wakad Kitchen',
                  formatted_address: 'Wakad, Pune 411057',
                  address_components: [
                    { long_name: 'Wakad', types: ['sublocality_level_1'] },
                    { long_name: 'Pune', types: ['locality'] },
                  ],
                },
                {
                  place_id: 'baner_skip',
                  name: 'Baner Place',
                  formatted_address: 'Baner, Pune 411045',
                  address_components: [
                    { long_name: 'Baner', types: ['sublocality_level_1'] },
                    { long_name: 'Pune', types: ['locality'] },
                  ],
                },
              ]
            : [],
      }
    );
    expect(wakadRes.places.map((p) => p.place_id)).toEqual(['wakad_1']);
    expect(wakadRes.stats.excludedAreaMismatches).toBe(1);

    const hospRes = await mapsPlacesService.searchBusinessesForDiscovery(
      {
        categories: [{ label: 'Hospitals', query: 'Hospitals' }],
        location: 'Baner, Pune',
        city: 'Pune',
        area: 'Baner',
        maxBusinesses: 5,
      },
      {
        searchFn: async () => [
          {
            place_id: 'hosp_baner_1',
            name: 'Baner Multispeciality Hospital',
            formatted_address: 'Baner, Pune 411045',
          },
        ],
      }
    );
    expect(hospRes.places).toHaveLength(1);
    expect(hospRes.places[0].matchedCategory).toBe('Hospitals');
  });

  it('supports Pune -> All Areas (city-wide), Has Website: No filter, custom locality, and job cancel', async () => {
    const cityWide = await mapsPlacesService.searchBusinessesForDiscovery(
      {
        categories: [
          { label: 'Restaurants and cafes', query: 'Restaurants and cafes' },
          { label: 'Salons and beauty parlours', query: 'Salons and beauty parlours' },
        ],
        location: 'Pune',
        city: 'Pune',
        area: 'ALL_AREAS',
        hasWebsite: 'false',
        maxBusinesses: 10,
      },
      {
        searchFn: async ({ category }) =>
          category.includes('Restaurants')
            ? [
                {
                  place_id: 'cw_with_site',
                  name: 'Has Website Cafe',
                  formatted_address: 'Kothrud, Pune',
                  website: 'https://haswebsite.in',
                },
                {
                  place_id: 'cw_no_site',
                  name: 'No Website Diner',
                  formatted_address: 'Kharadi, Pune',
                  website: null,
                },
              ]
            : [
                {
                  place_id: 'cw_salon_no_site',
                  name: 'Baner Studio',
                  formatted_address: 'Baner, Pune',
                  website: null,
                },
              ],
      }
    );

    expect(cityWide.places.map((p) => p.place_id)).toEqual(['cw_no_site', 'cw_salon_no_site']);
    expect(cityWide.stats.excludedWebsiteFilter).toBe(1);
    expect(cityWide.stats.excludedAreaMismatches).toBe(0);

    // Custom locality matching
    const customLocRes = await mapsPlacesService.searchBusinessesForDiscovery(
      {
        categories: [{ label: 'Medical stores', query: 'Medical stores' }],
        location: 'Sinhagad Road, Pune',
        city: 'Pune',
        area: 'Sinhagad Road',
        maxBusinesses: 5,
      },
      {
        searchFn: async () => [
          {
            place_id: 'sin_1',
            name: 'Apollo Pharmacy',
            formatted_address: 'Sinhagad Road, Pune 411030',
          },
        ],
      }
    );
    expect(customLocRes.places).toHaveLength(1);

    // Cancellation API
    const activeJob = await prisma.searchJob.create({
      data: {
        userId: 'user_1',
        category: 'All Business Types',
        location: 'Baner, Pune',
        maxBusinesses: 50,
        targetCriteria: ['NO_WEBSITE'],
        status: 'DISCOVERING',
        discoveredCount: 4,
      },
    });
    const token = makeAuthToken('user_1');
    const cancelRes = await request(app)
      .post(`/api/v1/search-jobs/${activeJob.id}/cancel`)
      .set('Authorization', `Bearer ${token}`);

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.searchJob.status).toBe('PARTIAL');
    expect(cancelRes.body.data.searchJob.errorMessage).toBe('Cancelled by user');
  });
});
