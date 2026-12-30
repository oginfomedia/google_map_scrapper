const { prisma: defaultPrisma } = require('../config/prisma');

/**
 * Recomputes SearchJob counters and final status once all businesses reach terminal states.
 */
async function syncSearchJobCompletion(searchJobId, prismaClient = defaultPrisma) {
  const job = await prismaClient.searchJob.findUnique({ where: { id: searchJobId } });
  if (!job) return null;

  const businesses = await prismaClient.business.findMany({
    where: { searchJobId },
    select: { processingStatus: true, lastError: true },
  });

  if (businesses.length === 0) {
    return job;
  }

  const failedBusinesses = businesses.filter((b) => b.processingStatus === 'FAILED');
  const failedCount = failedBusinesses.length;
  const analyzedCount = businesses.filter((b) =>
    ['ANALYZED', 'QUALIFIED'].includes(b.processingStatus)
  ).length;
  const qualifiedCount = await prismaClient.lead.count({ where: { searchJobId } });

  const inFlight = businesses.some((b) =>
    ['DISCOVERED', 'COLLECTED'].includes(b.processingStatus)
  );

  let nextStatus = job.status;
  let completedAt = job.completedAt;
  let errorMessage = job.errorMessage;

  if (!inFlight && ['PROCESSING', 'DISCOVERING'].includes(job.status)) {
    completedAt = new Date();
    if (failedCount === 0) {
      nextStatus = 'COMPLETED';
      errorMessage = null;
    } else {
      nextStatus = failedCount < businesses.length ? 'PARTIAL' : 'FAILED';
      const firstError = failedBusinesses.find((b) => b.lastError)?.lastError;
      const summary = firstError
        ? `${failedCount}/${businesses.length} business(es) failed: ${firstError}`
        : `${failedCount}/${businesses.length} business(es) failed during processing.`;
      errorMessage = summary.slice(0, 500);
    }
  }

  return prismaClient.searchJob.update({
    where: { id: searchJobId },
    data: {
      discoveredCount: businesses.length,
      analyzedCount,
      qualifiedCount,
      failedCount,
      status: nextStatus,
      errorMessage,
      completedAt,
    },
  });
}

module.exports = { syncSearchJobCompletion };
