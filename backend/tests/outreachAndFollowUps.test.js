import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

let app;
let prisma;
let env;
let aiEngineClient;
let gmailService;
let AppError;

const usersStore = new Map();
const leadsStore = new Map();
const draftsStore = new Map();
const followUpsStore = new Map();
const commStore = new Map();
const workflowStore = new Map();

function resetStores() {
  usersStore.clear();
  leadsStore.clear();
  draftsStore.clear();
  followUpsStore.clear();
  commStore.clear();
  workflowStore.clear();

  usersStore.set('user_1', {
    id: 'user_1',
    email: 'outreach1@maplead.ai',
    fullName: 'Aarav Shah',
    companyName: 'MapLead Studio',
    passwordHash: 'hashed',
    gmailEmail: null,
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
    gmailEmail: null,
    gmailTokensEncrypted: null,
    gmailConnectedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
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
    qualificationReason: 'No website found on Google Maps.',
    confidence: 0.9,
    business: {
      id: 'biz_1',
      name: 'ABC Restaurant',
      category: 'Restaurants',
      city: 'Pune',
      address: 'FC Road, Pune',
      phone: '+912025531234',
      websiteUrl: null,
      websiteAnalysis: {
        websiteStatus: 'NO_WEBSITE',
        httpStatus: null,
        sslValid: null,
        isMobileFriendly: null,
        featureStatus: {
          missingFeatures: ['Online Ordering', 'Table Reservation'],
        },
        errorDetails: null,
      },
    },
    opportunities: [
      { id: 'opp_1', title: 'Restaurant Website Development', severity: 'HIGH' },
    ],
  });
}

function makeToken(userId = 'user_1', email = 'outreach1@maplead.ai') {
  return jwt.sign({ sub: userId, email }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

beforeAll(() => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://maplead:maplead_dev_password@localhost:5432/maplead_ai?schema=public';
  process.env.JWT_SECRET = 'test-jwt-secret-at-least-16-chars';
  process.env.REDIS_URL = 'redis://localhost:6379';
  process.env.AI_SERVICE_URL = 'http://localhost:8000';
  process.env.TOKEN_ENCRYPTION_KEY = 'test-encryption-key-at-least-32-chars';

  ({ env } = require('../src/config/env'));
  ({ prisma } = require('../src/config/prisma'));
  aiEngineClient = require('../src/services/aiEngineClient');
  gmailService = require('../src/services/gmailService');
  AppError = require('../src/utils/AppError');
  app = require('../src/app');
});

beforeEach(() => {
  resetStores();
  env.GOOGLE_OAUTH_CLIENT_ID = 'fake-oauth-client-id';
  env.GOOGLE_OAUTH_CLIENT_SECRET = 'fake-oauth-client-secret';
  env.GOOGLE_OAUTH_REDIRECT_URI = 'http://localhost:5000/api/v1/outreach/gmail/callback';
  env.TOKEN_ENCRYPTION_KEY = 'test-encryption-key-at-least-32-chars';

  vi.spyOn(prisma.user, 'findUnique').mockImplementation(async ({ where }) => {
    return usersStore.get(where.id) || null;
  });

  vi.spyOn(prisma.user, 'update').mockImplementation(async ({ where, data }) => {
    const existing = usersStore.get(where.id);
    if (!existing) throw new Error('User not found');
    const updated = { ...existing, ...data, updatedAt: new Date() };
    usersStore.set(where.id, updated);
    return updated;
  });

  vi.spyOn(prisma.lead, 'findFirst').mockImplementation(async ({ where }) => {
    const lead = leadsStore.get(where.id);
    if (!lead || (where.userId && lead.userId !== where.userId)) return null;
    return lead;
  });

  vi.spyOn(prisma.lead, 'update').mockImplementation(async ({ where, data }) => {
    const lead = leadsStore.get(where.id);
    const updated = { ...lead, ...data, updatedAt: new Date() };
    leadsStore.set(where.id, updated);
    return updated;
  });

  vi.spyOn(prisma.emailDraft, 'create').mockImplementation(async ({ data }) => {
    const id = `draft_${draftsStore.size + 1}`;
    const record = {
      id,
      approvedByUser: false,
      gmailDraftId: null,
      gmailMessageId: null,
      errorMessage: null,
      sentAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...data,
      lead: leadsStore.get(data.leadId),
      communicationHistories: [],
    };
    draftsStore.set(id, record);
    return record;
  });

  vi.spyOn(prisma.emailDraft, 'findFirst').mockImplementation(async ({ where }) => {
    const draft = draftsStore.get(where.id);
    if (!draft || (where.userId && draft.userId !== where.userId)) return null;
    if (where.leadId && draft.leadId !== where.leadId) return null;
    return {
      ...draft,
      lead: leadsStore.get(draft.leadId),
      communicationHistories: [...commStore.values()].filter((c) => c.emailDraftId === draft.id),
    };
  });

  vi.spyOn(prisma.emailDraft, 'findMany').mockImplementation(async ({ where = {} }) => {
    return [...draftsStore.values()]
      .filter((d) => {
        if (where.userId && d.userId !== where.userId) return false;
        if (where.leadId && d.leadId !== where.leadId) return false;
        if (where.status && d.status !== where.status) return false;
        return true;
      })
      .map((d) => ({ ...d, lead: leadsStore.get(d.leadId) }));
  });

  vi.spyOn(prisma.emailDraft, 'count').mockImplementation(async ({ where = {} }) => {
    return [...draftsStore.values()].filter((d) => {
      if (where.userId && d.userId !== where.userId) return false;
      if (where.status && d.status !== where.status) return false;
      return true;
    }).length;
  });

  vi.spyOn(prisma.emailDraft, 'update').mockImplementation(async ({ where, data }) => {
    const existing = draftsStore.get(where.id);
    const updated = { ...existing, ...data, updatedAt: new Date() };
    draftsStore.set(where.id, updated);
    return { ...updated, lead: leadsStore.get(updated.leadId) };
  });

  vi.spyOn(prisma.followUp, 'create').mockImplementation(async ({ data }) => {
    const id = `fu_${followUpsStore.size + 1}`;
    const record = {
      id,
      completedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...data,
      lead: leadsStore.get(data.leadId),
    };
    followUpsStore.set(id, record);
    return record;
  });

  vi.spyOn(prisma.followUp, 'updateMany').mockImplementation(async ({ where, data }) => {
    let count = 0;
    for (const [id, fu] of followUpsStore.entries()) {
      if (fu.userId === where.userId && fu.status === where.status && fu.dueAt < where.dueAt.lt) {
        followUpsStore.set(id, { ...fu, ...data });
        count += 1;
      }
    }
    return { count };
  });

  vi.spyOn(prisma.followUp, 'findMany').mockImplementation(async ({ where = {} }) => {
    return [...followUpsStore.values()].filter((fu) => {
      if (where.userId && fu.userId !== where.userId) return false;
      if (where.leadId && fu.leadId !== where.leadId) return false;
      if (typeof where.status === 'string' && fu.status !== where.status) return false;
      if (where.OR) {
        const matches = where.OR.some((clause) => {
          if (clause.status && clause.dueAt?.lt) {
            return fu.status === clause.status && fu.dueAt < clause.dueAt.lt;
          }
          return clause.status && fu.status === clause.status;
        });
        if (!matches) return false;
      }
      return true;
    });
  });

  vi.spyOn(prisma.followUp, 'count').mockImplementation(async ({ where = {} }) => {
    return [...followUpsStore.values()].filter((fu) => {
      if (where.userId && fu.userId !== where.userId) return false;
      if (typeof where.status === 'string' && fu.status !== where.status) return false;
      return true;
    }).length;
  });

  vi.spyOn(prisma.followUp, 'findFirst').mockImplementation(async ({ where }) => {
    const fu = followUpsStore.get(where.id);
    if (!fu || (where.userId && fu.userId !== where.userId)) return null;
    return fu;
  });

  vi.spyOn(prisma.followUp, 'update').mockImplementation(async ({ where, data }) => {
    const existing = followUpsStore.get(where.id);
    const updated = { ...existing, ...data, updatedAt: new Date() };
    followUpsStore.set(where.id, updated);
    return updated;
  });

  vi.spyOn(prisma.followUp, 'delete').mockImplementation(async ({ where }) => {
    const existing = followUpsStore.get(where.id);
    followUpsStore.delete(where.id);
    return existing;
  });

  vi.spyOn(prisma.communicationHistory, 'create').mockImplementation(async ({ data }) => {
    const id = `comm_${commStore.size + 1}`;
    const record = { id, occurredAt: new Date(), createdAt: new Date(), ...data };
    commStore.set(id, record);
    return record;
  });

  vi.spyOn(prisma.workflowExecution, 'create').mockImplementation(async ({ data }) => {
    const id = `wf_${workflowStore.size + 1}`;
    const record = { id, ...data };
    workflowStore.set(id, record);
    return record;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Phase 8: AI Outreach Agent, Draft Management & Gmail OAuth 2.0', () => {
  it('generates, edits, regenerates, and persists outreach drafts scoped to user', async () => {
    vi.spyOn(aiEngineClient, 'generateOutreach').mockResolvedValue({
      subject: 'Digital presence idea for ABC Restaurant',
      businessSpecificIntro: 'Hello ABC Restaurant team in Pune.',
      identifiedOpportunity: 'Your listing currently does not show an accessible website.',
      suggestedDigitalSolution: 'A modern website with online ordering and table reservation.',
      professionalClosing: 'Best regards, Aarav Shah',
      body: 'Hello ABC Restaurant team in Pune.\n\nWe can build a clean website with reservation.',
      tokenUsage: { promptTokens: 110, candidatesTokens: 70, totalTokens: 180 },
    });

    const token = makeToken('user_1');
    const genRes = await request(app)
      .post('/api/v1/outreach/generate')
      .set('Authorization', `Bearer ${token}`)
      .send({ leadId: 'lead_1' });

    expect(genRes.status).toBe(201);
    const draftId = genRes.body.data.draft.id;
    expect(genRes.body.data.draft.status).toBe('DRAFT');
    expect(genRes.body.data.draft.approvedByUser).toBe(false);
    expect(commStore.size).toBe(1);
    expect(workflowStore.size).toBe(1);

    // Edit draft
    const patchRes = await request(app)
      .patch(`/api/v1/outreach/drafts/${draftId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        subject: 'Custom Subject for ABC Restaurant',
        body: 'Edited personalized outreach email body with at least 10 characters.',
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.draft.subject).toBe('Custom Subject for ABC Restaurant');

    // Verify user isolation
    const otherRes = await request(app)
      .get(`/api/v1/outreach/drafts/${draftId}`)
      .set('Authorization', `Bearer ${makeToken('user_2', 'other@maplead.ai')}`);
    expect(otherRes.status).toBe(404);

    // Regenerate existing draft
    vi.spyOn(aiEngineClient, 'generateOutreach').mockResolvedValueOnce({
      subject: 'Regenerated Subject for ABC Restaurant',
      businessSpecificIntro: 'Hello again,',
      identifiedOpportunity: 'Opportunity',
      suggestedDigitalSolution: 'Solution',
      professionalClosing: 'Regards',
      body: 'Regenerated personalized email body content ready for review.',
      tokenUsage: { promptTokens: 100, candidatesTokens: 60, totalTokens: 160 },
    });

    const regenRes = await request(app)
      .post('/api/v1/outreach/generate')
      .set('Authorization', `Bearer ${token}`)
      .send({ leadId: 'lead_1', draftId });
    expect(regenRes.status).toBe(201);
    expect(regenRes.body.data.draft.id).toBe(draftId);
    expect(regenRes.body.data.draft.subject).toBe('Regenerated Subject for ABC Restaurant');
  });

  it('requires explicit user confirmation before sending and records Gmail-confirmed status only', async () => {
    const draft = await prisma.emailDraft.create({
      data: {
        userId: 'user_1',
        leadId: 'lead_1',
        subject: 'Website Idea for ABC Restaurant',
        body: 'Polite consultative outreach body text for ABC Restaurant.',
        status: 'DRAFT',
      },
    });

    const token = makeToken('user_1');

    // Attempt send WITHOUT explicit approveSend: true
    const blockedRes = await request(app)
      .post(`/api/v1/outreach/drafts/${draft.id}/send`)
      .set('Authorization', `Bearer ${token}`)
      .send({ recipientEmail: 'owner@abcrestaurant.in', approveSend: false });
    expect(blockedRes.status).toBe(400);
    expect(draftsStore.get(draft.id).status).toBe('DRAFT');

    // Simulate Gmail API failure -> must NOT fabricate SENT status
    vi.spyOn(gmailService, 'sendGmailMessage').mockRejectedValueOnce(
      new AppError('Gmail authorization expired', 401, 'GMAIL_AUTH_FAILED')
    );
    const failSend = await request(app)
      .post(`/api/v1/outreach/drafts/${draft.id}/send`)
      .set('Authorization', `Bearer ${token}`)
      .send({ recipientEmail: 'owner@abcrestaurant.in', approveSend: true });
    expect(failSend.status).toBe(401);
    expect(draftsStore.get(draft.id).status).toBe('FAILED');
    expect(draftsStore.get(draft.id).gmailMessageId).toBeNull();

    // Confirmed delivery via Gmail API
    vi.spyOn(gmailService, 'sendGmailMessage').mockResolvedValueOnce({
      gmailMessageId: 'gmail_msg_9988',
      threadId: 'thread_1',
      senderEmail: 'aarav@gmail.com',
    });

    const okSend = await request(app)
      .post(`/api/v1/outreach/drafts/${draft.id}/send`)
      .set('Authorization', `Bearer ${token}`)
      .send({ recipientEmail: 'owner@abcrestaurant.in', approveSend: true });

    expect(okSend.status).toBe(200);
    expect(okSend.body.data.gmailMessageId).toBe('gmail_msg_9988');
    expect(draftsStore.get(draft.id).status).toBe('SENT');
    expect(draftsStore.get(draft.id).approvedByUser).toBe(true);
    expect(leadsStore.get('lead_1').crmStatus).toBe('CONTACTED');

    // Prevent editing an already sent draft
    const editSent = await request(app)
      .patch(`/api/v1/outreach/drafts/${draft.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ subject: 'Attempt post-send edit' });
    expect(editSent.status).toBe(400);
    expect(editSent.body.error.code).toBe('DRAFT_ALREADY_SENT');
  });

  it('handles Gmail OAuth auth URL, encrypted token persistence, and invalid credentials cleanly', async () => {
    const token = makeToken('user_1');
    const authRes = await request(app)
      .get('/api/v1/outreach/gmail/auth-url')
      .set('Authorization', `Bearer ${token}`);

    expect(authRes.status).toBe(200);
    expect(authRes.body.data.authUrl).toContain('accounts.google.com');
    const urlObj = new URL(authRes.body.data.authUrl);
    const state = urlObj.searchParams.get('state');
    expect(state).toBeTruthy();

    // Successful OAuth token exchange stores AES-256-GCM encrypted tokens on User
    const mockOauthClient = {
      getToken: vi.fn().mockResolvedValue({
        tokens: {
          access_token: 'secret-access-token',
          refresh_token: 'secret-refresh-token',
          expiry_date: Date.now() + 3600_000,
        },
      }),
      setCredentials: vi.fn(),
    };

    const callbackResult = await gmailService.handleGmailOAuthCallback(
      { code: 'valid-auth-code', state },
      {
        prisma,
        oauth2Factory: () => mockOauthClient,
        googleClient: { getEmail: async () => 'aarav@gmail.com' },
      }
    );

    expect(callbackResult.connected).toBe(true);
    expect(callbackResult.gmailEmail).toBe('aarav@gmail.com');
    expect(usersStore.get('user_1').gmailTokensEncrypted).toContain(':');
    expect(usersStore.get('user_1').gmailTokensEncrypted).not.toContain('secret-access-token');

    // Invalid OAuth code rejects cleanly with 401 GMAIL_AUTH_FAILED
    await expect(
      gmailService.handleGmailOAuthCallback(
        { code: 'bad-code', state },
        {
          prisma,
          oauth2Factory: () => ({
            getToken: vi.fn().mockRejectedValue(new Error('invalid_grant')),
          }),
        }
      )
    ).rejects.toMatchObject({ statusCode: 401, code: 'GMAIL_AUTH_FAILED' });

    // User denied consent via callback endpoint
    const deniedRes = await request(app)
      .get('/api/v1/outreach/gmail/callback')
      .query({ error: 'access_denied', format: 'json' });
    expect(deniedRes.status).toBe(400);
    expect(deniedRes.body.error.code).toBe('GMAIL_OAUTH_DENIED');
    expect(deniedRes.body.error.message).toContain('Test users');
  });
});

describe('Phase 8: Follow-up Management & Overdue Tracking', () => {
  it('creates, lists upcoming/overdue follow-ups, marks completed, and deletes cleanly', async () => {
    const token = makeToken('user_1');
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const createUpcoming = await request(app)
      .post('/api/v1/follow-ups')
      .set('Authorization', `Bearer ${token}`)
      .send({ leadId: 'lead_1', dueAt: tomorrow, notes: 'Call owner at noon' });
    expect(createUpcoming.status).toBe(201);
    expect(createUpcoming.body.data.followUp.status).toBe('PENDING');

    // Insert a past-due follow-up initially marked PENDING to test overdue sync
    await prisma.followUp.create({
      data: {
        userId: 'user_1',
        leadId: 'lead_1',
        dueAt: new Date(yesterday),
        notes: 'Missed follow-up call',
        status: 'PENDING',
      },
    });

    const overdueRes = await request(app)
      .get('/api/v1/follow-ups?filter=overdue')
      .set('Authorization', `Bearer ${token}`);
    expect(overdueRes.status).toBe(200);
    expect(overdueRes.body.data.items).toHaveLength(1);
    expect(overdueRes.body.data.items[0].status).toBe('OVERDUE');
    expect(overdueRes.body.data.counts.overdue).toBe(1);
    expect(overdueRes.body.data.counts.upcoming).toBe(1);

    // Mark follow-up completed
    const fuId = createUpcoming.body.data.followUp.id;
    const completeRes = await request(app)
      .patch(`/api/v1/follow-ups/${fuId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'COMPLETED' });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.followUp.status).toBe('COMPLETED');
    expect(completeRes.body.data.followUp.completedAt).toBeTruthy();

    // Delete follow-up
    const deleteRes = await request(app)
      .delete(`/api/v1/follow-ups/${fuId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(deleteRes.status).toBe(200);
    expect(followUpsStore.has(fuId)).toBe(false);
  });
});
