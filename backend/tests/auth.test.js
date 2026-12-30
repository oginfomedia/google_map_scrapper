import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

let app;
let prisma;

const usersStore = new Map();

function resetUsersStore() {
  usersStore.clear();
}

beforeAll(() => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://maplead:maplead_dev_password@localhost:5432/maplead_ai?schema=public';
  process.env.JWT_SECRET = 'test-jwt-secret-at-least-16-chars';
  process.env.JWT_EXPIRES_IN = '1h';
  process.env.REDIS_URL = 'redis://localhost:6379';
  process.env.AI_SERVICE_URL = 'http://localhost:8000';
  process.env.TOKEN_ENCRYPTION_KEY = 'test-encryption-key-at-least-16-chars';

  prisma = require('../src/config/prisma').prisma;
  app = require('../src/app');
});

beforeEach(() => {
  resetUsersStore();

  vi.spyOn(prisma.user, 'findUnique').mockImplementation(async ({ where }) => {
    if (where.email) {
      for (const user of usersStore.values()) {
        if (user.email === where.email) return user;
      }
      return null;
    }
    if (where.id) {
      return usersStore.get(where.id) || null;
    }
    return null;
  });

  vi.spyOn(prisma.user, 'create').mockImplementation(async ({ data }) => {
    const id = `user_${usersStore.size + 1}`;
    const now = new Date();
    const record = {
      id,
      email: data.email,
      passwordHash: data.passwordHash,
      fullName: data.fullName,
      companyName: data.companyName ?? null,
      gmailEmail: null,
      gmailTokensEncrypted: null,
      gmailConnectedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    usersStore.set(id, record);
    return record;
  });

  vi.spyOn(prisma.user, 'update').mockImplementation(async ({ where, data }) => {
    const existing = usersStore.get(where.id);
    if (!existing) {
      throw new Error('User not found');
    }
    const updated = {
      ...existing,
      ...data,
      updatedAt: new Date(),
    };
    usersStore.set(where.id, updated);
    return updated;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Authentication & Protected Routes', () => {
  it('registers a new user, hashes password, and strips sensitive fields', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      email: '  Alice@Example.com ',
      password: 'StrongPassword123!',
      fullName: 'Alice Sharma',
      companyName: 'Pune Digital Agency',
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toBeTypeOf('string');
    expect(res.body.data.user.email).toBe('alice@example.com');
    expect(res.body.data.user.fullName).toBe('Alice Sharma');
    expect(res.body.data.user.companyName).toBe('Pune Digital Agency');
    expect(res.body.data.user.gmailConnected).toBe(false);
    expect(res.body.data.user).not.toHaveProperty('passwordHash');
    expect(res.body.data.user).not.toHaveProperty('gmailTokensEncrypted');

    const stored = [...usersStore.values()][0];
    expect(stored.passwordHash).not.toBe('StrongPassword123!');
    expect(stored.passwordHash.startsWith('$2')).toBe(true);
  });

  it('rejects duplicate email registration with 409', async () => {
    await request(app).post('/api/v1/auth/register').send({
      email: 'dup@example.com',
      password: 'StrongPassword123!',
      fullName: 'First User',
    });

    const dupRes = await request(app).post('/api/v1/auth/register').send({
      email: 'DUP@example.com',
      password: 'AnotherPassword123!',
      fullName: 'Second User',
    });

    expect(dupRes.status).toBe(409);
    expect(dupRes.body.success).toBe(false);
    expect(dupRes.body.error.code).toBe('EMAIL_ALREADY_EXISTS');
  });

  it('rejects invalid registration input with 400 validation details', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      email: 'not-an-email',
      password: '123',
      fullName: 'A',
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.length).toBeGreaterThanOrEqual(3);
  });

  it('logs in with valid credentials and rejects wrong password', async () => {
    await request(app).post('/api/v1/auth/register').send({
      email: 'bob@example.com',
      password: 'CorrectPassword99!',
      fullName: 'Bob Patel',
    });

    const okRes = await request(app).post('/api/v1/auth/login').send({
      email: 'bob@example.com',
      password: 'CorrectPassword99!',
    });

    expect(okRes.status).toBe(200);
    expect(okRes.body.success).toBe(true);
    expect(okRes.body.data.token).toBeTypeOf('string');
    expect(okRes.body.data.user.email).toBe('bob@example.com');

    const badRes = await request(app).post('/api/v1/auth/login').send({
      email: 'bob@example.com',
      password: 'WrongPassword!',
    });

    expect(badRes.status).toBe(401);
    expect(badRes.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('blocks unauthenticated or invalid-token access to protected routes', async () => {
    const missing = await request(app).get('/api/v1/auth/profile');
    expect(missing.status).toBe(401);

    const malformed = await request(app)
      .get('/api/v1/auth/profile')
      .set('Authorization', 'Bearer not.a.valid.jwt');
    expect(malformed.status).toBe(401);

    const expired = jwt.sign(
      { sub: 'user_1', email: 'x@example.com' },
      process.env.JWT_SECRET,
      { expiresIn: -10 }
    );
    const expiredRes = await request(app)
      .get('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${expired}`);
    expect(expiredRes.status).toBe(401);
  });

  it('reads and updates authenticated user profile', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      email: 'carol@example.com',
      password: 'CarolPassword123!',
      fullName: 'Carol Rao',
    });
    const token = reg.body.data.token;

    const profileRes = await request(app)
      .get('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${token}`);
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.data.user.email).toBe('carol@example.com');

    const patchRes = await request(app)
      .patch('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ fullName: 'Carol Rao Updated', companyName: 'MapLead Studio' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.user.fullName).toBe('Carol Rao Updated');
    expect(patchRes.body.data.user.companyName).toBe('MapLead Studio');
  });

  it('allows protected routes only when TESTING_MODE=true and NODE_ENV=development, never in production', async () => {
    const { env } = require('../src/config/env');
    const prevTesting = env.TESTING_MODE;
    const prevEnvNode = env.NODE_ENV;
    const prevProcessNode = process.env.NODE_ENV;

    try {
      // Development + TESTING_MODE=true -> bypass active with dev test user
      env.TESTING_MODE = true;
      env.NODE_ENV = 'development';
      process.env.NODE_ENV = 'development';

      const devRes = await request(app).get('/api/v1/auth/profile');
      expect(devRes.status).toBe(200);
      expect(devRes.body.data.user.email).toBe('testing-dev@maplead.local');

      // Production + TESTING_MODE=true -> bypass MUST remain disabled
      env.NODE_ENV = 'production';
      process.env.NODE_ENV = 'production';

      const prodRes = await request(app).get('/api/v1/auth/profile');
      expect(prodRes.status).toBe(401);
    } finally {
      env.TESTING_MODE = prevTesting;
      env.NODE_ENV = prevEnvNode;
      process.env.NODE_ENV = prevProcessNode;
    }
  });
});
