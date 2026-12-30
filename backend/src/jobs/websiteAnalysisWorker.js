const { Worker } = require('bullmq');
const { getRedisConnection } = require('../config/redis');
const { QUEUE_NAMES } = require('../queues/queueNames');
const { analyzeBusinessWebsite } = require('../services/websiteAnalysisService');
const logger = require('../config/logger');

function createWebsiteAnalysisWorker(connection = getRedisConnection()) {
  const worker = new Worker(
    QUEUE_NAMES.WEBSITE_ANALYSIS,
    async (job) => {
      const { businessId, userId, useAi = true, checkBrokenLinks = true } = job.data || {};
      logger.info('Processing website analysis job', {
        jobId: job.id,
        businessId,
      });
      try {
        return await analyzeBusinessWebsite(userId, businessId, {
          useAi,
          checkBrokenLinks,
          enqueueNext: true,
        });
      } catch (error) {
        // Isolate single-business failure so remaining businesses in SearchJob proceed
        logger.error('Website analysis worker isolated business failure', {
          jobId: job.id,
          businessId,
          error: error.message,
        });
        return null;
      }
    },
    {
      connection,
      concurrency: 3,
      limiter: { max: 20, duration: 60000 },
    }
  );

  worker.on('failed', (job, err) => {
    logger.error('Website analysis worker job failed', {
      jobId: job?.id,
      error: err.message,
    });
  });

  return worker;
}

module.exports = {
  createWebsiteAnalysisWorker,
};
