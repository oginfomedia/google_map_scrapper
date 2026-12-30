const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { prisma } = require('../config/prisma');
const { env } = require('../config/env');
const AppError = require('../utils/AppError');

const SALT_ROUNDS = 12;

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

async function registerUser({ email, password, fullName, companyName }) {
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

async function loginUser({ email, password }) {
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

async function getUserProfile(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
  });

  if (!user) {
    throw new AppError('User account not found', 404, 'USER_NOT_FOUND');
  }

  return sanitizeUser(user);
}

async function updateUserProfile(userId, updates) {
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

module.exports = {
  sanitizeUser,
  signAccessToken,
  registerUser,
  loginUser,
  getUserProfile,
  updateUserProfile,
};
