const axios = require('axios');
const { env } = require('../config/env');
const { prisma: defaultPrisma } = require('../config/prisma');
const { checkDatabaseHealth } = require('../config/prisma');
const { checkRedisHealth } = require('../config/redis');
const { isGoogleMapsConfigured } = require('./mapsPlacesService');
const { isTestingBypassActive } = require('../middleware/authMiddleware');

/**
 * Returns non-secret configuration and live connection statuses for Settings UI.
 */
async function getIntegrationsStatus(userId, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const httpClient = deps.httpClient || axios;

  const [database, redis] = await Promise.all([
    checkDatabaseHealth(),
    checkRedisHealth(),
  ]);

  let aiEngine = {
    status: 'disconnected',
    geminiConfigured: false,
    geminiModel: null,
  };
  try {
    const res = await httpClient.get(`${env.AI_SERVICE_URL}/health`, { timeout: 2000 });
    aiEngine = {
      status: res.data?.status === 'ok' ? 'connected' : 'degraded',
      geminiConfigured: Boolean(res.data?.geminiConfigured),
      geminiModel: res.data?.geminiModel || null,
    };
  } catch (err) {
    aiEngine.error = err.message;
  }

  let userRecord = null;
  try {
    userRecord = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        gmailEmail: true,
        gmailConnectedAt: true,
        gmailTokensEncrypted: true,
      },
    });
  } catch {
    userRecord = null;
  }

  const gmailOauthConfigured = Boolean(
    env.GOOGLE_OAUTH_CLIENT_ID &&
      env.GOOGLE_OAUTH_CLIENT_ID.trim() &&
      env.GOOGLE_OAUTH_CLIENT_SECRET &&
      env.GOOGLE_OAUTH_CLIENT_SECRET.trim()
  );

  return {
    gemini: {
      configured: aiEngine.geminiConfigured,
      serviceStatus: aiEngine.status,
      model: aiEngine.geminiModel,
    },
    googleMaps: {
      configured: isGoogleMapsConfigured(),
    },
    gmailOAuth: {
      appConfigured: gmailOauthConfigured,
      userConnected: Boolean(
        userRecord?.gmailConnectedAt && userRecord?.gmailTokensEncrypted
      ),
      gmailEmail: userRecord?.gmailEmail || null,
      connectedAt: userRecord?.gmailConnectedAt || null,
    },
    infrastructure: {
      database: database.status,
      redis: redis.status,
      testingMode: isTestingBypassActive(),
      nodeEnv: env.NODE_ENV,
    },
  };
}

module.exports = {
  getIntegrationsStatus,
};
