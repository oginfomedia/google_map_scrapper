const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { prisma } = require('../config/prisma');
const { env } = require('../config/env');
const { sanitizeUser } = require('../services/authService');
const AppError = require('../utils/AppError');

const DEV_TEST_USER_EMAIL = 'testing-dev@maplead.local';

function isTestingBypassActive() {
  return (
    env.TESTING_MODE === true &&
    env.NODE_ENV === 'development' &&
    process.env.NODE_ENV === 'development'
  );
}

async function resolveTestingUser() {
  try {
    const existing = await prisma.user.findUnique({
      where: { email: DEV_TEST_USER_EMAIL },
    });
    if (existing) {
      return sanitizeUser(existing);
    }

    const lockedHash = await bcrypt.hash(`dev-only-locked-${Date.now()}`, 10);
    const created = await prisma.user.create({
      data: {
        email: DEV_TEST_USER_EMAIL,
        passwordHash: lockedHash,
        fullName: 'MapLead Dev Tester',
        companyName: 'Local Testing Mode',
      },
    });
    return sanitizeUser(created);
  } catch {
    // Fallback when DB is offline so non-DB endpoints (e.g. /auth/profile) remain testable
    return {
      id: 'dev-testing-user',
      email: DEV_TEST_USER_EMAIL,
      fullName: 'MapLead Dev Tester',
      companyName: 'Local Testing Mode',
      gmailConnected: false,
      gmailEmail: null,
      gmailConnectedAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }
}

/**
 * Protects private routes by validating Bearer JWT and loading active User.
 * Supports temporary local-development bypass when TESTING_MODE=true and NODE_ENV=development.
 */
async function requireAuth(req, _res, next) {
  try {
    const authHeader = req.headers.authorization;

    if ((!authHeader || !authHeader.startsWith('Bearer ')) && isTestingBypassActive()) {
      req.user = await resolveTestingUser();
      return next();
    }

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next(new AppError('Authentication token is required', 401, 'UNAUTHORIZED'));
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      if (isTestingBypassActive()) {
        req.user = await resolveTestingUser();
        return next();
      }
      return next(new AppError('Authentication token is required', 401, 'UNAUTHORIZED'));
    }

    let decoded;
    try {
      decoded = jwt.verify(token, env.JWT_SECRET);
    } catch (err) {
      if (isTestingBypassActive()) {
        req.user = await resolveTestingUser();
        return next();
      }
      if (err?.name === 'TokenExpiredError') {
        return next(new AppError('Authentication token has expired. Please sign in again.', 401, 'TOKEN_EXPIRED'));
      }
      return next(new AppError('Invalid or expired authentication token', 401, 'INVALID_TOKEN'));
    }

    const userId = decoded?.sub || decoded?.id;
    if (!userId) {
      return next(new AppError('Invalid authentication token payload', 401, 'INVALID_TOKEN'));
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      if (isTestingBypassActive()) {
        req.user = await resolveTestingUser();
        return next();
      }
      return next(new AppError('Authenticated user no longer exists', 401, 'UNAUTHORIZED'));
    }

    const sanitized = sanitizeUser(user);
    req.user = sanitized;
    req.auth = {
      userId: sanitized.id,
      email: decoded.email || sanitized.email,
      role: decoded.role || 'USER',
    };
    return next();
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  requireAuth,
  isTestingBypassActive,
};
