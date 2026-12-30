const axios = require('axios');
const { env } = require('../config/env');
const { checkDatabaseHealth } = require('../config/prisma');
const { checkRedisHealth } = require('../config/redis');
const { QUEUE_NAMES } = require('../queues/queueNames');

async function checkAiEngineHealth() {
  try {
    const response = await axios.get(`${env.AI_SERVICE_URL}/health`, { timeout: 1500 });
    return {
      status: response.data?.status === 'ok' ? 'connected' : 'degraded',
      modelConfigured: Boolean(response.data?.geminiConfigured),
    };
  } catch (error) {
    return {
      status: 'disconnected',
      error: error.message,
    };
  }
}

async function getHealth(_req, res) {
  const [database, redis, aiEngine] = await Promise.all([
    checkDatabaseHealth(),
    checkRedisHealth(),
    checkAiEngineHealth(),
  ]);

  const allDependenciesHealthy =
    database.status === 'connected' &&
    redis.status === 'connected' &&
    aiEngine.status === 'connected';

  res.status(200).json({
    success: true,
    service: 'maplead-backend',
    status: allDependenciesHealthy ? 'healthy' : 'degraded',
    timestamp: new Date().toISOString(),
    queues: Object.values(QUEUE_NAMES),
    dependencies: {
      database,
      redis,
      aiEngine,
    },
  });
}

module.exports = { getHealth };
