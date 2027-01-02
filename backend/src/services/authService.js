const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { prisma: defaultPrisma } = require('../config/prisma');
const { env } = require('../config/env');
const defaultGmailService = require('./gmailService');
const logger = require('../config/logger');
const AppError = require('../utils/AppError');

const SALT_ROUNDS = 12;
const GENERIC_RESET_MESSAGE =
  'If an account exists for that email address, a password reset link has been sent.';

function normalizeEmail(email) {
  return email.trim().toLowerCase();
}

/**
 * Strips sensitive fields (passwordHash, encrypted OAuth tokens) before returning User data.
 */
function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    companyName: user.companyName || null,
    gmailConnected: Boolean(user.gmailConnectedAt && user.gmailTokensEncrypted),
    gmailEmail: user.gmailEmail || null,
    gmailConnectedAt: user.gmailConnectedAt || null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function signAccessToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
    },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN }
  );
}

async function registerUser({ email, password, fullName, companyName }, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const normalizedEmail = normalizeEmail(email);

  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  if (existing) {
    throw new AppError('An account with this email already exists', 409, 'EMAIL_ALREADY_EXISTS');
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  const user = await prisma.user.create({
    data: {
      email: normalizedEmail,
      passwordHash,
      fullName: fullName.trim(),
      companyName: companyName ? companyName.trim() : null,
    },
  });

  const token = signAccessToken(user);

  return {
    user: sanitizeUser(user),
    token,
  };
}

async function loginUser({ email, password }, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const normalizedEmail = normalizeEmail(email);

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  if (!user) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const isValid = await bcrypt.compare(password, user.passwordHash);
  if (!isValid) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const token = signAccessToken(user);

  return {
    user: sanitizeUser(user),
    token,
  };
}

async function getUserProfile(userId, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const user = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (!user) {
    throw new AppError('User account not found', 404, 'USER_NOT_FOUND');
  }

  return sanitizeUser(user);
}

async function updateUserProfile(userId, updates, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const data = {};
  if (updates.fullName !== undefined) {
    data.fullName = updates.fullName.trim();
  }
  if (updates.companyName !== undefined) {
    data.companyName = updates.companyName ? updates.companyName.trim() : null;
  }

  const updated = await prisma.user.update({
    where: { id: userId },
    data,
  });

  return sanitizeUser(updated);
}

let ensureResetTablePromise = null;
const inMemoryResetTokens = new Map();

async function ensurePasswordResetTable(prisma) {
  if (typeof prisma?.$executeRawUnsafe !== 'function') {
    return false;
  }
  if (!ensureResetTablePromise) {
    ensureResetTablePromise = (async () => {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS auth_password_reset_tokens (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          token_hash TEXT NOT NULL UNIQUE,
          expires_at TIMESTAMPTZ NOT NULL,
          used_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS auth_password_reset_tokens_user_idx
        ON auth_password_reset_tokens (user_id, used_at)
      `);
      return true;
    })().catch((err) => {
      ensureResetTablePromise = null;
      throw err;
    });
  }
  return ensureResetTablePromise;
}

function hashResetToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || '').trim()).digest('hex');
}

async function resolveResetMailSender(prisma) {
  if (env.PASSWORD_RESET_SENDER_USER_ID && env.PASSWORD_RESET_SENDER_USER_ID.trim()) {
    const configured = await prisma.user.findUnique({
      where: { id: env.PASSWORD_RESET_SENDER_USER_ID.trim() },
      select: { id: true, gmailEmail: true, gmailTokensEncrypted: true, gmailConnectedAt: true },
    });
    if (configured?.gmailTokensEncrypted && configured?.gmailConnectedAt) {
      return configured;
    }
  }

  if (typeof prisma?.user?.findFirst === 'function') {
    const connectedSender = await prisma.user.findFirst({
      where: {
        gmailTokensEncrypted: { not: null },
        gmailConnectedAt: { not: null },
      },
      orderBy: { gmailConnectedAt: 'desc' },
      select: { id: true, gmailEmail: true },
    });
    if (connectedSender) {
      return connectedSender;
    }
  }

  return null;
}

async function requestPasswordReset(email, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const gmailService = deps.gmailService || defaultGmailService;
  const sendResetEmail = deps.sendResetEmail || null;
  const normalizedEmail = normalizeEmail(email);

  // Verify mail sender availability before checking user existence to avoid email enumeration
  let senderUser = null;
  if (!sendResetEmail) {
    senderUser = await resolveResetMailSender(prisma);
    if (!senderUser) {
      throw new AppError(
        'Email delivery service is not configured. Connect a Gmail account in Settings to send password reset links.',
        503,
        'MAIL_SERVICE_NOT_CONFIGURED'
      );
    }
  }

  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
    select: { id: true, email: true, fullName: true },
  });

  if (!user) {
    return { message: GENERIC_RESET_MESSAGE };
  }

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashResetToken(rawToken);
  const ttlMinutes = Number(env.PASSWORD_RESET_TOKEN_TTL_MINUTES || 15);
  const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);
  const recordId = `prt_${crypto.randomBytes(12).toString('hex')}`;

  const hasRawDb =
    typeof prisma?.$executeRawUnsafe === 'function' &&
    typeof prisma?.$queryRawUnsafe === 'function';

  if (hasRawDb) {
    await ensurePasswordResetTable(prisma);
    await prisma.$executeRawUnsafe(
      `UPDATE auth_password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL`,
      user.id
    );
    await prisma.$executeRawUnsafe(
      `
        INSERT INTO auth_password_reset_tokens (id, user_id, token_hash, expires_at)
        VALUES ($1, $2, $3, $4)
      `,
      recordId,
      user.id,
      tokenHash,
      expiresAt
    );
  } else {
    for (const [key, item] of inMemoryResetTokens.entries()) {
      if (item.user_id === user.id && !item.used_at) {
        inMemoryResetTokens.set(key, { ...item, used_at: new Date() });
      }
    }
    inMemoryResetTokens.set(tokenHash, {
      id: recordId,
      user_id: user.id,
      token_hash: tokenHash,
      expires_at: expiresAt,
      used_at: null,
    });
  }

  const baseFrontendUrl = String(env.FRONTEND_URL || 'http://localhost:5173').replace(/\/+$/, '');
  const resetUrl = `${baseFrontendUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;

  const subject = 'Reset your MapLead AI password';
  const body = [
    `Hi ${user.fullName || 'there'},`,
    '',
    'We received a request to reset your MapLead AI account password.',
    `Use the secure link below to set a new password (valid for ${ttlMinutes} minutes, single use):`,
    '',
    resetUrl,
    '',
    'If you did not request a password reset, you can safely ignore this email. Your existing password remains unchanged.',
    '',
    '— MapLead AI',
  ].join('\n');

  try {
    if (sendResetEmail) {
      await sendResetEmail({ to: user.email, subject, body, userId: user.id });
    } else {
      await gmailService.sendGmailMessage(senderUser.id, {
        to: user.email,
        subject,
        body,
      });
    }
  } catch (err) {
    // Clean up unsent token row and log safely without ever exposing the raw token or resetUrl
    if (hasRawDb) {
      await prisma
        .$executeRawUnsafe(`DELETE FROM auth_password_reset_tokens WHERE id = $1`, recordId)
        .catch(() => {});
    } else {
      inMemoryResetTokens.delete(tokenHash);
    }

    logger.error('Failed to deliver password reset email', {
      userId: user.id,
      code: err?.code || 'RESET_EMAIL_FAILED',
    });

    throw new AppError(
      'Unable to send password reset email right now. Check Gmail connection in Settings and try again.',
      502,
      'RESET_EMAIL_SEND_FAILED'
    );
  }

  logger.info('Password reset link dispatched', { userId: user.id });
  return { message: GENERIC_RESET_MESSAGE };
}

async function resetPassword({ token, newPassword }, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const tokenHash = hashResetToken(token);

  const hasRawDb =
    typeof prisma?.$executeRawUnsafe === 'function' &&
    typeof prisma?.$queryRawUnsafe === 'function';

  let tokenRecord = null;
  if (hasRawDb) {
    await ensurePasswordResetTable(prisma);
    const rows = await prisma.$queryRawUnsafe(
      `
        SELECT id, user_id, expires_at, used_at
        FROM auth_password_reset_tokens
        WHERE token_hash = $1
        LIMIT 1
      `,
      tokenHash
    );
    tokenRecord = rows?.[0] || null;
  } else {
    tokenRecord = inMemoryResetTokens.get(tokenHash) || null;
  }

  if (!tokenRecord || tokenRecord.used_at) {
    throw new AppError('Invalid or already used password reset link.', 400, 'INVALID_RESET_TOKEN');
  }

  if (new Date(tokenRecord.expires_at).getTime() <= Date.now()) {
    throw new AppError(
      'This password reset link has expired. Please request a new one.',
      400,
      'RESET_TOKEN_EXPIRED'
    );
  }

  if (hasRawDb) {
    const claimed = await prisma.$queryRawUnsafe(
      `
        UPDATE auth_password_reset_tokens
        SET used_at = NOW()
        WHERE id = $1 AND used_at IS NULL AND expires_at > NOW()
        RETURNING user_id
      `,
      tokenRecord.id
    );
    if (!claimed || claimed.length === 0) {
      throw new AppError(
        'Invalid or expired password reset link.',
        400,
        'INVALID_RESET_TOKEN'
      );
    }
  } else {
    inMemoryResetTokens.set(tokenHash, { ...tokenRecord, used_at: new Date() });
  }

  const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
  await prisma.user.update({
    where: { id: tokenRecord.user_id },
    data: { passwordHash },
  });

  if (hasRawDb) {
    await prisma.$executeRawUnsafe(
      `UPDATE auth_password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL`,
      tokenRecord.user_id
    );
  }

  logger.info('Password reset completed', { userId: tokenRecord.user_id });
  return {
    message: 'Password reset successfully. You can now sign in with your new password.',
  };
}

module.exports = {
  sanitizeUser,
  signAccessToken,
  registerUser,
  loginUser,
  getUserProfile,
  updateUserProfile,
  requestPasswordReset,
  resetPassword,
};
