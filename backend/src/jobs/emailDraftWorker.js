const { Worker } = require('bullmq');
const { QUEUE_NAMES } = require('../queues/queueNames');
const { generateOutreachDraft } = require('../services/outreachService');
const logger = require('../config/logger');

function createEmailDraftWorker(connection) {
  const worker = new Worker(
    QUEUE_NAMES.EMAIL_DRAFT_GENERATION,
    async (job) => {
      const { userId, payload } = job.data;
      return generateOutreachDraft(userId, payload);
    },
    {
      connection,
      concurrency: 2,
    }
  );

  worker.on('failed', (job, err) => {
    logger.error('Email draft worker failed', {
      jobId: job?.id,
      leadId: job?.data?.payload?.leadId,
      error: err.message,
    });
  });

  return worker;
}

module.exports = { createEmailDraftWorker };
