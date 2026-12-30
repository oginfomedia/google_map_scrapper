const { Queue } = require('bullmq');
const { getRedisConnection } = require('../config/redis');
const { QUEUE_NAMES } = require('./queueNames');

const queues = {};

const defaultJobOptions = {
  attempts: 3,
  backoff: {
    type: 'exponential',
    delay: 2000,
  },
  removeOnComplete: { count: 500 },
  removeOnFail: { count: 500 },
};

/**
 * Lazily returns a BullMQ Queue instance by name.
 */
function getQueue(queueName) {
  if (!Object.values(QUEUE_NAMES).includes(queueName)) {
    throw new Error(`Unknown queue name: ${queueName}`);
  }
  if (!queues[queueName]) {
    queues[queueName] = new Queue(queueName, {
      connection: getRedisConnection(),
      defaultJobOptions,
    });
  }
  return queues[queueName];
}

module.exports = {
  QUEUE_NAMES,
  getQueue,
  defaultJobOptions,
};
