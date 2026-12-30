const { getRedisConnection } = require('../config/redis');
const logger = require('../config/logger');
const {
  createDiscoveryWorker,
  createDataCollectionWorker,
} = require('./discoveryAndCollectionWorker');
const { createWebsiteAnalysisWorker } = require('./websiteAnalysisWorker');
const { createLeadQualificationWorker } = require('./leadQualificationWorker');
const { createCrmCreationWorker } = require('./crmCreationWorker');
const { createEmailDraftWorker } = require('./emailDraftWorker');

function startWorkers() {
  const connection = getRedisConnection();
  const workers = [
    createDiscoveryWorker(connection),
    createDataCollectionWorker(connection),
    createWebsiteAnalysisWorker(connection),
    createLeadQualificationWorker(connection),
    createCrmCreationWorker(connection),
    createEmailDraftWorker(connection),
  ];

  logger.info(`Started ${workers.length} BullMQ background workers`);

  async function shutdown(signal) {
    logger.info(`Shutting down workers (${signal})`);
    await Promise.allSettled(workers.map((worker) => worker.close()));
    process.exit(0);
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  return workers;
}

if (require.main === module) {
  startWorkers();
}

module.exports = { startWorkers };
