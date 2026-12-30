const { Worker } = require('bullmq');
const { getRedisConnection } = require('../config/redis');
const { QUEUE_NAMES } = require('../queues/queueNames');
const { runBusinessDiscovery } = require('../agents/businessDiscoveryAgent');
const { runDataCollection } = require('../agents/dataCollectionAgent');
const logger = require('../config/logger');

function createDiscoveryWorker(connection = getRedisConnection()) {
  const worker = new Worker(
    QUEUE_NAMES.BUSINESS_DISCOVERY,
    async (job) => {
      logger.info('Processing business discovery job', {
        jobId: job.id,
        searchJobId: job.data?.searchJobId,
      });
      return runBusinessDiscovery(job.data);
    },
    {
      connection,
      concurrency: 2,
      limiter: { max: 10, duration: 60000 },
    }
  );

  worker.on('failed', (job, err) => {
    logger.error('Discovery worker job failed', { jobId: job?.id, error: err.message });
  });

  return worker;
}

function createDataCollectionWorker(connection = getRedisConnection()) {
  const worker = new Worker(
    QUEUE_NAMES.DATA_COLLECTION,
    async (job) => {
      logger.info('Processing data collection job', {
        jobId: job.id,
        businessId: job.data?.businessId,
      });
      return runDataCollection(job.data);
    },
    {
      connection,
      concurrency: 4,
      limiter: { max: 30, duration: 60000 },
    }
  );

  worker.on('failed', (job, err) => {
    logger.error('Data collection worker job failed', { jobId: job?.id, error: err.message });
  });

  return worker;
}

module.exports = {
  createDiscoveryWorker,
  createDataCollectionWorker,
};
