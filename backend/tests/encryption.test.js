import { describe, it, expect, beforeAll } from 'vitest';

let encryptText;
let decryptText;

beforeAll(() => {
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://maplead:maplead_dev_password@localhost:5432/maplead_ai?schema=public';
  process.env.JWT_SECRET = 'test-jwt-secret-at-least-16-chars';
  process.env.REDIS_URL = 'redis://localhost:6379';
  process.env.TOKEN_ENCRYPTION_KEY = 'test-encryption-key-at-least-16-chars';
  ({ encryptText, decryptText } = require('../src/utils/encryption'));
});

describe('AES-256-GCM Token Encryption Utility', () => {
  it('encrypts and decrypts OAuth token JSON cleanly', () => {
    const secretPayload = JSON.stringify({
      access_token: 'ya29.fake_access',
      refresh_token: '1//fake_refresh',
    });

    const encrypted = encryptText(secretPayload);
    expect(encrypted).not.toContain('ya29.fake_access');
    expect(encrypted.split(':')).toHaveLength(3);

    const decrypted = decryptText(encrypted);
    expect(decrypted).toBe(secretPayload);
  });

  it('rejects tampered ciphertext', () => {
    const encrypted = encryptText('sensitive-refresh-token');
    const parts = encrypted.split(':');
    parts[2] = Buffer.from('tampered-ciphertext').toString('base64');

    expect(() => decryptText(parts.join(':'))).toThrow();
  });
});
