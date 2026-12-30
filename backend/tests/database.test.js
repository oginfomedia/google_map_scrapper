import { describe, it, expect, beforeAll, vi } from 'vitest';
import { Prisma } from '@prisma/client';

let errorHandler;

beforeAll(() => {
  errorHandler = require('../src/middleware/errorHandler');
});

describe('Phase 3 Database Schema, Relations & Error Handling', () => {
  it('defines all 10 approved Prisma models with zero Website Comparison tables', () => {
    const modelNames = Prisma.dmmf.datamodel.models.map((m) => m.name);

    expect(modelNames).toEqual([
      'User',
      'SearchJob',
      'Business',
      'WebsiteAnalysis',
      'LeadOpportunity',
      'Lead',
      'EmailDraft',
      'FollowUp',
      'CommunicationHistory',
      'WorkflowExecution',
    ]);

    expect(modelNames.some((name) => name.toLowerCase().includes('comparison'))).toBe(false);
  });

  it('enforces user-level ownership and unique googlePlaceId constraints on Business & Lead', () => {
    const modelsByName = Object.fromEntries(
      Prisma.dmmf.datamodel.models.map((m) => [m.name, m])
    );

    const business = modelsByName.Business;
    const lead = modelsByName.Lead;

    expect(business.uniqueFields).toContainEqual(['userId', 'googlePlaceId']);
    expect(lead.uniqueFields).toContainEqual(['userId', 'googlePlaceId']);

    for (const ownedModel of [
      'SearchJob',
      'Business',
      'Lead',
      'EmailDraft',
      'FollowUp',
      'CommunicationHistory',
      'WorkflowExecution',
    ]) {
      const fieldNames = modelsByName[ownedModel].fields.map((f) => f.name);
      expect(fieldNames).toContain('userId');
      expect(fieldNames).toContain('createdAt');
      expect(fieldNames).toContain('updatedAt');
    }
  });

  it('maps Prisma P2002, P2025, and initialization errors cleanly in errorHandler', () => {
    function invokeErrorHandler(err) {
      const res = {
        statusCode: 200,
        body: null,
        status(code) {
          this.statusCode = code;
          return this;
        },
        json(payload) {
          this.body = payload;
          return this;
        },
      };
      const req = { originalUrl: '/api/v1/test', method: 'POST' };
      errorHandler(err, req, res, vi.fn());
      return res;
    }

    const p2002 = new Prisma.PrismaClientKnownRequestError('Unique failed', {
      code: 'P2002',
      clientVersion: '6.19.3',
    });
    const res409 = invokeErrorHandler(p2002);
    expect(res409.statusCode).toBe(409);
    expect(res409.body.error.code).toBe('UNIQUE_CONSTRAINT_VIOLATION');

    const p2025 = new Prisma.PrismaClientKnownRequestError('Missing row', {
      code: 'P2025',
      clientVersion: '6.19.3',
    });
    const res404 = invokeErrorHandler(p2025);
    expect(res404.statusCode).toBe(404);
    expect(res404.body.error.code).toBe('RECORD_NOT_FOUND');

    const initErr = new Prisma.PrismaClientInitializationError(
      'Can not reach database',
      '6.19.3'
    );
    const res503 = invokeErrorHandler(initErr);
    expect(res503.statusCode).toBe(503);
    expect(res503.body.error.code).toBe('DATABASE_UNAVAILABLE');
  });
});
