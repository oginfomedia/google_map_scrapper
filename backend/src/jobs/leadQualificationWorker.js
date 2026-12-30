const { Worker } = require('bullmq');
const { getRedisConnection } = require('../config/redis');
const { QUEUE_NAMES } = require('../queues/queueNames');
const { qualifyBusinessLead } = require('../services/leadQualificationService');
const logger = require('../config/logger');

function createLeadQualificationWorker(connection = getRedisConnection()) {
  const worker = new Worker(
    QUEUE_NAMES.LEAD_QUALIFICATION,
    async (job) => {
      const { userId, businessId, force = false } = job.data || {};
      logger.info('Processing lead qualification job', {
        jobId: job.id,
        businessId,
      });
      try {
        return await qualifyBusinessLead(userId, businessId, {
          force,
          syncCrm: false,
        });
      } catch (error) {
        logger.error('Lead qualification worker isolated business failure', {
          jobId: job.id,
          businessId,
          error: error.message,
        });
        return null;
      }
    },
    {
      connection,
      concurrency: 2,
      limiter: { max: 15, duration: 60000 },
    }
  );

  worker.on('failed', (job, err) => {
    logger.error('Lead qualification worker job failed', {
      jobId: job?.id,
      error: err.message,
    });
  });

  return worker;
}

module.exports = {
  createLeadQualificationWorker,
};
