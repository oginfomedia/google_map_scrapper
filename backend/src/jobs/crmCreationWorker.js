const { Worker } = require('bullmq');
const { getRedisConnection } = require('../config/redis');
const { QUEUE_NAMES } = require('../queues/queueNames');
const { saveQualifiedLead } = require('../agents/crmIntegrationAgent');
const { syncSearchJobCompletion } = require('../services/searchJobProgressService');
const { prisma } = require('../config/prisma');
const logger = require('../config/logger');

function createCrmCreationWorker(connection = getRedisConnection()) {
  const worker = new Worker(
    QUEUE_NAMES.CRM_CREATION,
    async (job) => {
      const { userId, businessId, searchJobId, qualification } = job.data || {};
      logger.info('Processing CRM lead creation job', {
        jobId: job.id,
        businessId,
      });

      const execution = await prisma.workflowExecution.create({
        data: {
          userId,
          searchJobId,
          businessId,
          stage: 'CRM_CREATION',
          bullJobId: String(job.id || ''),
          status: 'RUNNING',
          attempts: 1,
          startedAt: new Date(),
        },
      });

      try {
        const result = await saveQualifiedLead({
          userId,
          businessId,
          qualification,
        });

        await prisma.workflowExecution.update({
          where: { id: execution.id },
          data: {
            status: 'COMPLETED',
            completedAt: new Date(),
          },
        });

        return result;
      } catch (error) {
        logger.error('CRM creation worker isolated business failure', {
          jobId: job.id,
          businessId,
          error: error.message,
        });

        await prisma.workflowExecution.update({
          where: { id: execution.id },
          data: {
            status: 'FAILED',
            errorMessage: error.message,
            completedAt: new Date(),
          },
        });

        await prisma.business.update({
          where: { id: businessId },
          data: {
            processingStatus: 'FAILED',
            lastError: error.message,
          },
        });

        await syncSearchJobCompletion(searchJobId, prisma);

        return null;
      }
    },
    {
      connection,
      concurrency: 4,
    }
  );

  worker.on('failed', (job, err) => {
    logger.error('CRM creation worker job failed', {
      jobId: job?.id,
      error: err.message,
    });
  });

  return worker;
}

module.exports = {
  createCrmCreationWorker,
};
