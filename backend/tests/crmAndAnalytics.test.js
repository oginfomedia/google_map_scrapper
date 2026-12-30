import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

let app;
let prisma;
let env;

const usersStore = new Map();
const leadsStore = new Map();
const businessesStore = new Map();
const commStore = new Map();

function resetStores() {
  usersStore.clear();
  leadsStore.clear();
  businessesStore.clear();
  commStore.clear();

  usersStore.set('user_1', {
    id: 'user_1',
    email: 'crm1@maplead.ai',
    fullName: 'CRM User 1',
    companyName: 'Agency One',
    passwordHash: 'hashed',
    gmailEmail: null,
    gmailTokensEncrypted: null,
    gmailConnectedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  usersStore.set('user_2', {
    id: 'user_2',
    email: 'crm2@maplead.ai',
    fullName: 'CRM User 2',
    companyName: null,
    passwordHash: 'hashed',
    gmailEmail: null,
    gmailTokensEncrypted: null,
    gmailConnectedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  businessesStore.set('biz_1', {
    id: 'biz_1',
    userId: 'user_1',
    name: '=Spice Garden',
    category: 'Restaurants',
    city: 'Pune',
    address: 'FC Road, Pune',
    phone: '+912025531234',
    websiteUrl: null,
    createdAt: new Date('2026-12-01T10:00:00Z'),
    websiteAnalysis: {
      websiteStatus: 'NO_WEBSITE',
      httpStatus: null,
      sslValid: null,
      isMobileFriendly: null,
    },
  });

  businessesStore.set('biz_2', {
    id: 'biz_2',
    userId: 'user_1',
    name: 'Glow Salon',
    category: 'Salon',
    city: 'Mumbai',
    address: 'Bandra, Mumbai',
    phone: '+912226401122',
    websiteUrl: 'https://glowsalon.in',
    createdAt: new Date('2026-12-02T10:00:00Z'),
    websiteAnalysis: {
      websiteStatus: 'ACCESSIBLE',
      httpStatus: 200,
      sslValid: true,
      isMobileFriendly: false,
    },
  });

  leadsStore.set('lead_1', {
    id: 'lead_1',
    userId: 'user_1',
    businessId: 'biz_1',
    searchJobId: 'job_1',
    googlePlaceId: 'place_1',
    leadScore: 90,
    priority: 'HIGH',
    qualificationStatus: 'QUALIFIED',
    crmStatus: 'QUALIFIED',
    qualificationReason: 'No accessible website found.',
    confidence: 0.9,
    discoverySource: 'GOOGLE_MAPS_PLACES',
    notes: null,
    createdAt: new Date('2026-12-01T11:00:00Z'),
    updatedAt: new Date('2026-12-01T11:00:00Z'),
    business: businessesStore.get('biz_1'),
    opportunities: [
      { id: 'opp_1', title: 'Restaurants Website Development', severity: 'HIGH' },
    ],
    searchJob: { id: 'job_1', category: 'Restaurants', location: 'Pune', createdAt: new Date() },
    emailDrafts: [],
    followUps: [],
    communicationHistories: [],
  });

  leadsStore.set('lead_2', {
    id: 'lead_2',
    userId: 'user_1',
    businessId: 'biz_2',
    searchJobId: 'job_1',
    googlePlaceId: 'place_2',
    leadScore: 62,
    priority: 'MEDIUM',
    qualificationStatus: 'QUALIFIED',
    crmStatus: 'NEW',
    qualificationReason: 'Not mobile friendly and missing booking.',
    confidence: 0.82,
    discoverySource: 'GOOGLE_MAPS_PLACES',
    notes: 'Follow up this week',
    createdAt: new Date('2026-12-02T11:00:00Z'),
    updatedAt: new Date('2026-12-02T11:00:00Z'),
    business: businessesStore.get('biz_2'),
    opportunities: [
      { id: 'opp_2', title: 'Add Online Appointment Booking', severity: 'HIGH' },
    ],
    searchJob: { id: 'job_1', category: 'Salon', location: 'Mumbai', createdAt: new Date() },
    emailDrafts: [],
    followUps: [],
    communicationHistories: [],
  });
}

function makeToken(userId = 'user_1', email = 'crm1@maplead.ai') {
  return jwt.sign({ sub: userId, email }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

function filterLeads(where) {
  return [...leadsStore.values()].filter((lead) => {
    if (where.userId && lead.userId !== where.userId) return false;
    if (where.priority && lead.priority !== where.priority) return false;
    if (where.crmStatus && lead.crmStatus !== where.crmStatus) return false;
    if (where.qualificationStatus && lead.qualificationStatus !== where.qualificationStatus) {
      return false;
    }
    if (where.leadScore?.gte !== undefined && lead.leadScore < where.leadScore.gte) {
      return false;
    }
    if (where.business?.category?.contains) {
      const term = where.business.category.contains.toLowerCase();
      if (!lead.business.category.toLowerCase().includes(term)) return false;
    }
    if (where.business?.websiteAnalysis?.websiteStatus) {
      if (lead.business.websiteAnalysis?.websiteStatus !== where.business.websiteAnalysis.websiteStatus) {
        return false;
      }
    }
    return true;
  });
}

beforeAll(() => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://maplead:maplead_dev_password@localhost:5432/maplead_ai?schema=public';
  process.env.JWT_SECRET = 'test-jwt-secret-at-least-16-chars';
  process.env.REDIS_URL = 'redis://localhost:6379';
  process.env.AI_SERVICE_URL = 'http://localhost:8000';

  ({ prisma } = require('../src/config/prisma'));
  ({ env } = require('../src/config/env'));
  app = require('../src/app');
});

beforeEach(() => {
  resetStores();

  vi.spyOn(prisma.user, 'findUnique').mockImplementation(async ({ where }) => {
    return usersStore.get(where.id) || null;
  });

  vi.spyOn(prisma.lead, 'findMany').mockImplementation(async ({ where }) => {
    return filterLeads(where || {});
  });

  vi.spyOn(prisma.lead, 'count').mockImplementation(async ({ where }) => {
    return filterLeads(where || {}).length;
  });

  vi.spyOn(prisma.lead, 'findFirst').mockImplementation(async ({ where }) => {
    const lead = leadsStore.get(where.id);
    if (!lead || (where.userId && lead.userId !== where.userId)) return null;
    return {
      ...lead,
      communicationHistories: [...commStore.values()].filter((c) => c.leadId === lead.id),
    };
  });

  vi.spyOn(prisma.lead, 'update').mockImplementation(async ({ where, data }) => {
    const existing = leadsStore.get(where.id);
    const updated = { ...existing, ...data, updatedAt: new Date() };
    leadsStore.set(where.id, updated);
    return {
      ...updated,
      communicationHistories: [...commStore.values()].filter((c) => c.leadId === updated.id),
    };
  });

  vi.spyOn(prisma.lead, 'delete').mockImplementation(async ({ where }) => {
    const existing = leadsStore.get(where.id);
    leadsStore.delete(where.id);
    return existing;
  });

  vi.spyOn(prisma.communicationHistory, 'create').mockImplementation(async ({ data }) => {
    const id = `comm_${commStore.size + 1}`;
    const row = { id, ...data };
    commStore.set(id, row);
    return row;
  });

  vi.spyOn(prisma.business, 'count').mockImplementation(async ({ where }) => {
    if (where.OR) {
      return [...businessesStore.values()].filter(
        (b) => b.userId === where.userId && b.websiteUrl === null
      ).length;
    }
    return [...businessesStore.values()].filter((b) => b.userId === where.userId).length;
  });

  vi.spyOn(prisma.business, 'findMany').mockImplementation(async ({ where }) => {
    return [...businessesStore.values()].filter((b) => b.userId === where.userId);
  });

  vi.spyOn(prisma.websiteAnalysis, 'count').mockResolvedValue(0);
  vi.spyOn(prisma.websiteAnalysis, 'findMany').mockResolvedValue([
    { websiteStatus: 'NO_WEBSITE', sslValid: null, isMobileFriendly: null },
    { websiteStatus: 'ACCESSIBLE', sslValid: true, isMobileFriendly: false },
  ]);
  vi.spyOn(prisma.leadOpportunity, 'count').mockResolvedValue(2);
  vi.spyOn(prisma.leadOpportunity, 'findMany').mockResolvedValue([
    { opportunityType: 'NO_WEBSITE', title: 'Restaurants Website Development' },
    { opportunityType: 'MISSING_APPOINTMENT_BOOKING', title: 'Add Online Appointment Booking' },
  ]);
  vi.spyOn(prisma.emailDraft, 'count').mockResolvedValue(0);
  vi.spyOn(prisma.emailDraft, 'findMany').mockResolvedValue([]);
  vi.spyOn(prisma.followUp, 'count').mockResolvedValue(0);
  vi.spyOn(prisma.followUp, 'findMany').mockResolvedValue([]);
  vi.spyOn(prisma.searchJob, 'findMany').mockResolvedValue([]);
  vi.spyOn(prisma.workflowExecution, 'findMany').mockResolvedValue([]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Phase 7: CRM Leads, CSV Export, Analytics & Settings APIs', () => {
  it('filters leads by priority, category, minScore, and websiteStatus', async () => {
    const token = makeToken('user_1');

    const res = await request(app)
      .get('/api/v1/leads?priority=HIGH&minScore=80&websiteStatus=NO_WEBSITE')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0].id).toBe('lead_1');
  });

  it('exports filtered leads to CSV with spreadsheet formula neutralization', async () => {
    const token = makeToken('user_1');
    const res = await request(app)
      .get('/api/v1/leads/export')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.text).toContain('Business Name,Category');
    // '=Spice Garden' must be safely escaped with leading single quote
    expect(res.text).toContain("'=Spice Garden");
  });

  it('updates lead CRM status, records CommunicationHistory, and enforces user isolation on delete', async () => {
    const token1 = makeToken('user_1');
    const token2 = makeToken('user_2', 'crm2@maplead.ai');

    const patchRes = await request(app)
      .patch('/api/v1/leads/lead_1')
      .set('Authorization', `Bearer ${token1}`)
      .send({ crmStatus: 'CONTACTED', notes: 'Called owner' });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.lead.crmStatus).toBe('CONTACTED');
    expect(commStore.size).toBe(1);

    // User 2 must not be able to read or delete User 1's lead
    const forbiddenGet = await request(app)
      .get('/api/v1/leads/lead_1')
      .set('Authorization', `Bearer ${token2}`);
    expect(forbiddenGet.status).toBe(404);

    const forbiddenDel = await request(app)
      .delete('/api/v1/leads/lead_1')
      .set('Authorization', `Bearer ${token2}`);
    expect(forbiddenDel.status).toBe(404);

    const delRes = await request(app)
      .delete('/api/v1/leads/lead_1')
      .set('Authorization', `Bearer ${token1}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.data.deleted).toBe(true);
  });

  it('computes real database analytics for overview, leads, and websites', async () => {
    const token = makeToken('user_1');

    const [ovRes, leadsRes, webRes] = await Promise.all([
      request(app).get('/api/v1/analytics/overview').set('Authorization', `Bearer ${token}`),
      request(app).get('/api/v1/analytics/leads').set('Authorization', `Bearer ${token}`),
      request(app).get('/api/v1/analytics/websites').set('Authorization', `Bearer ${token}`),
    ]);

    expect(ovRes.status).toBe(200);
    expect(ovRes.body.data.kpis.totalBusinessesDiscovered).toBe(2);
    expect(ovRes.body.data.kpis.totalLeads).toBe(2);
    expect(ovRes.body.data.kpis.highPriorityLeads).toBe(1);
    expect(ovRes.body.data.kpis.businessesWithoutWebsites).toBe(1);

    expect(leadsRes.status).toBe(200);
    expect(leadsRes.body.data.leadsByPriority).toEqual([
      { name: 'HIGH', count: 1 },
      { name: 'MEDIUM', count: 1 },
      { name: 'LOW', count: 0 },
    ]);
    expect(leadsRes.body.data.leadsByCategory).toHaveLength(2);
    expect(leadsRes.body.data.monthlyLeadTrends[0]).toMatchObject({
      month: '2026-12',
      businesses: 2,
      leads: 2,
    });

    expect(webRes.status).toBe(200);
    expect(webRes.body.data.websiteStatusDistribution).toHaveLength(2);
    expect(webRes.body.data.topOpportunities).toHaveLength(2);
  });

  it('returns sanitized integration statuses without exposing secret API keys', async () => {
    env.GOOGLE_MAPS_API_KEY = 'AIzaFakeSecretKeyThatMustNotLeak';
    const token = makeToken('user_1');

    const res = await request(app)
      .get('/api/v1/settings/integrations')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.googleMaps.configured).toBe(true);
    expect(JSON.stringify(res.body)).not.toContain('AIzaFakeSecretKeyThatMustNotLeak');
  });
});
