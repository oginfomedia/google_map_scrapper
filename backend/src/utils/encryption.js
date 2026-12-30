const crypto = require('crypto');
const { env } = require('../config/env');
const AppError = require('./AppError');

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

function getEncryptionKey() {
  const secret = env.TOKEN_ENCRYPTION_KEY;
  if (!secret || secret.trim().length < 16) {
    throw new AppError(
      'TOKEN_ENCRYPTION_KEY must be configured with at least 16 characters',
      500,
      'ENCRYPTION_CONFIG_ERROR'
    );
  }
  // Derive a deterministic 32-byte key from configured secret
  return crypto.createHash('sha256').update(secret).digest();
}

/**
 * Encrypts sensitive string payloads (e.g. Gmail OAuth tokens) using AES-256-GCM.
 */
function encryptText(plaintext) {
  if (typeof plaintext !== 'string' || plaintext.length === 0) {
    throw new AppError('Plaintext payload is required for encryption', 400, 'INVALID_ENCRYPTION_INPUT');
  }

  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

/**
 * Decrypts payloads produced by encryptText and verifies GCM integrity tag.
 */
function decryptText(payload) {
  if (typeof payload !== 'string' || !payload.includes(':')) {
    throw new AppError('Invalid encrypted payload format', 400, 'INVALID_ENCRYPTED_PAYLOAD');
  }

  const parts = payload.split(':');
  if (parts.length !== 3) {
    throw new AppError('Malformed encrypted payload', 400, 'INVALID_ENCRYPTED_PAYLOAD');
  }

  try {
    const key = getEncryptionKey();
    const iv = Buffer.from(parts[0], 'base64');
    const authTag = Buffer.from(parts[1], 'base64');
    const ciphertext = Buffer.from(parts[2], 'base64');

    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError('Failed to decrypt protected payload', 400, 'DECRYPTION_FAILED');
  }
}

module.exports = {
  encryptText,
  decryptText,
};
