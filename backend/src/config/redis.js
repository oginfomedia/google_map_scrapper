const Redis = require('ioredis');
const { env } = require('./env');
const logger = require('./logger');

let redisClient = null;

/**
 * Returns a shared IORedis connection configured for BullMQ.
 */
function getRedisConnection() {
  if (redisClient) {
    return redisClient;
  }

  redisClient = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    lazyConnect: true,
    retryStrategy(times) {
      if (times > 3) {
        return null;
      }
      return Math.min(times * 250, 1000);
    },
  });

  redisClient.on('error', (err) => {
    logger.warn('Redis connection error', { message: err.message });
  });

  return redisClient;
}

/**
 * Checks Redis availability with a bounded ping timeout.
 */
async function checkRedisHealth() {
  const client = getRedisConnection();
  try {
    if (client.status === 'wait') {
      await client.connect();
    }
    const pong = await Promise.race([
      client.ping(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Redis ping timeout')), 1500)),
    ]);
    return { status: pong === 'PONG' ? 'connected' : 'degraded' };
  } catch (error) {
    return { status: 'disconnected', error: error.message };
  }
}

module.exports = {
  getRedisConnection,
  checkRedisHealth,
};
