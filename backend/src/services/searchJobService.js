const { prisma: defaultPrisma } = require('../config/prisma');
const { env } = require('../config/env');
const defaultMapsService = require('./mapsPlacesService');
const defaultAiEngineClient = require('./aiEngineClient');
const defaultQueues = require('../queues');
const defaultRedisConfig = require('../config/redis');
const {
  isAllBusinessTypesSelection,
  buildLocationQuery,
  getSearchOptionsConfig,
} = require('../config/discoveryConfig');
const AppError = require('../utils/AppError');

async function assertSearchDependenciesReady({
  checkRedisHealth,
  checkAiEngineHealth,
  actionLabel,
}) {
  const redisStatus = await checkRedisHealth();
  if (redisStatus.status !== 'connected') {
    throw new AppError(
      `Background job queue (Redis) is unavailable. Start Redis to ${actionLabel}.`,
      503,
      'REDIS_UNAVAILABLE'
    );
  }

  const aiStatus = await checkAiEngineHealth();
  if (aiStatus.status !== 'connected') {
    throw new AppError(
      `AI Engine service is unavailable at ${env.AI_SERVICE_URL}. Start the FastAPI AI service (port 8000) to ${actionLabel}.`,
      503,
      'AI_ENGINE_UNAVAILABLE'
    );
  }
}

async function createSearchJob(userId, payload, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const mapsService = deps.mapsService || defaultMapsService;
  const getQueue = deps.getQueue || defaultQueues.getQueue;
  const checkRedisHealth = deps.checkRedisHealth || defaultRedisConfig.checkRedisHealth;
  const checkAiEngineHealth = deps.checkAiEngineHealth || defaultAiEngineClient.checkAiEngineHealth;

  mapsService.assertGoogleMapsConfigured();

  await assertSearchDependenciesReady({
    checkRedisHealth,
    checkAiEngineHealth,
    actionLabel: 'run automated discovery jobs',
  });

  const resolvedCategory = isAllBusinessTypesSelection(payload.category)
    ? 'All Business Types'
    : String(payload.customKeyword || payload.category).trim();
  const resolvedLocation = buildLocationQuery({
    location: payload.location,
    city: payload.city,
    area: payload.area,
  });

  const searchConfig = {
    categoryInput: payload.category,
    customKeyword: payload.customKeyword ? String(payload.customKeyword).trim() : '',
    city: payload.city ? String(payload.city).trim() : '',
    area: payload.area ? String(payload.area).trim() : '',
    hasWebsite: payload.hasWebsite || 'all',
  };

  const searchJob = await prisma.searchJob.create({
    data: {
      userId,
      category: resolvedCategory,
      location: resolvedLocation,
      maxBusinesses: payload.maxBusinesses,
      targetCriteria: payload.targetCriteria,
      status: 'PENDING',
    },
  });

  try {
    const discoveryQueue = getQueue(defaultQueues.QUEUE_NAMES.BUSINESS_DISCOVERY);
    const bullJob = await discoveryQueue.add(
      'discover-businesses',
      {
        searchJobId: searchJob.id,
        userId,
        searchConfig,
      },
      { jobId: `discovery_${searchJob.id}` }
    );

    await prisma.workflowExecution.create({
      data: {
        userId,
        searchJobId: searchJob.id,
        stage: 'DISCOVERY',
        bullJobId: String(bullJob.id || ''),
        status: 'QUEUED',
        tokenUsage: { searchConfig },
      },
    });

    return searchJob;
  } catch (error) {
    await prisma.searchJob.update({
      where: { id: searchJob.id },
      data: {
        status: 'FAILED',
        errorMessage: `Failed to enqueue discovery job: ${error.message}`,
      },
    });
    throw new AppError('Failed to enqueue background search job', 503, 'QUEUE_ENQUEUE_FAILED');
  }
}

async function listSearchJobs(userId, query, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const { status, page = 1, limit = 20 } = query;

  const where = {
    userId,
    ...(status ? { status } : {}),
  };

  const [items, total] = await Promise.all([
    prisma.searchJob.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.searchJob.count({ where }),
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

async function getSearchJobById(userId, id, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;

  const searchJob = await prisma.searchJob.findFirst({
    where: { id, userId },
    include: {
      workflowExecutions: {
        orderBy: { createdAt: 'desc' },
        take: 100,
      },
      _count: {
        select: {
          businesses: true,
          leads: true,
        },
      },
    },
  });

  if (!searchJob) {
    throw new AppError('Search job not found', 404, 'SEARCH_JOB_NOT_FOUND');
  }

  const discoveryExec = (searchJob.workflowExecutions || []).find(
    (w) => w.stage === 'DISCOVERY' && w.tokenUsage?.discoveryProgress
  );

  return {
    ...searchJob,
    discoveryProgress: discoveryExec?.tokenUsage?.discoveryProgress || null,
  };
}

async function cancelSearchJob(userId, id, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;

  const searchJob = await prisma.searchJob.findFirst({
    where: { id, userId },
  });

  if (!searchJob) {
    throw new AppError('Search job not found', 404, 'SEARCH_JOB_NOT_FOUND');
  }

  if (!['PENDING', 'DISCOVERING', 'PROCESSING'].includes(searchJob.status)) {
    throw new AppError(
      'Only pending or active search jobs can be cancelled',
      400,
      'SEARCH_JOB_NOT_ACTIVE'
    );
  }

  const updated = await prisma.searchJob.update({
    where: { id: searchJob.id },
    data: {
      status: (searchJob.discoveredCount || 0) > 0 ? 'PARTIAL' : 'FAILED',
      errorMessage: 'Cancelled by user',
      completedAt: new Date(),
    },
  });

  return { searchJob: updated };
}

function getSearchOptions() {
  return getSearchOptionsConfig();
}

async function retrySearchJob(userId, id, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const mapsService = deps.mapsService || defaultMapsService;
  const getQueue = deps.getQueue || defaultQueues.getQueue;
  const checkRedisHealth = deps.checkRedisHealth || defaultRedisConfig.checkRedisHealth;
  const checkAiEngineHealth = deps.checkAiEngineHealth || defaultAiEngineClient.checkAiEngineHealth;

  mapsService.assertGoogleMapsConfigured();

  const searchJob = await prisma.searchJob.findFirst({
    where: { id, userId },
  });

  if (!searchJob) {
    throw new AppError('Search job not found', 404, 'SEARCH_JOB_NOT_FOUND');
  }

  if (['PENDING', 'DISCOVERING', 'PROCESSING'].includes(searchJob.status)) {
    throw new AppError('Search job is already running', 409, 'SEARCH_JOB_ALREADY_RUNNING');
  }

  await assertSearchDependenciesReady({
    checkRedisHealth,
    checkAiEngineHealth,
    actionLabel: 'retry search jobs',
  });

  const retryStatuses =
    searchJob.status === 'COMPLETED'
      ? ['FAILED', 'DISCOVERED']
      : ['FAILED', 'DISCOVERED', 'COLLECTED'];

  const retryableBusinesses = await prisma.business.findMany({
    where: {
      searchJobId: searchJob.id,
      userId,
      processingStatus: { in: retryStatuses },
    },
  });

  // Only re-run discovery if no businesses were discovered yet
  if (searchJob.discoveredCount === 0) {
    const discoveryQueue = getQueue(defaultQueues.QUEUE_NAMES.BUSINESS_DISCOVERY);
    await discoveryQueue.add(
      'discover-businesses-retry',
      { searchJobId: searchJob.id, userId },
      { jobId: `discovery_retry_${searchJob.id}_${Date.now()}` }
    );

    const updated = await prisma.searchJob.update({
      where: { id: searchJob.id },
      data: {
        status: 'PENDING',
        errorMessage: null,
        completedAt: null,
      },
    });

    return { searchJob: updated, retriedMode: 'DISCOVERY', retriedCount: 1 };
  }

  if (retryableBusinesses.length === 0) {
    throw new AppError(
      'No failed or pending businesses to retry in this search job',
      400,
      'NO_RETRYABLE_ITEMS'
    );
  }

  const collectionQueue = getQueue(defaultQueues.QUEUE_NAMES.DATA_COLLECTION);
  const analysisQueue = getQueue(defaultQueues.QUEUE_NAMES.WEBSITE_ANALYSIS);
  const qualificationQueue = getQueue(defaultQueues.QUEUE_NAMES.LEAD_QUALIFICATION);

  for (const business of retryableBusinesses) {
    const completedExec =
      typeof prisma.workflowExecution?.findMany === 'function'
        ? await prisma.workflowExecution.findMany({
            where: { businessId: business.id, status: 'COMPLETED' },
            select: { stage: true },
          })
        : [];
    const completedStages = new Set((completedExec || []).map((e) => e.stage));

    if (completedStages.has('WEBSITE_ANALYSIS')) {
      await prisma.business.update({
        where: { id: business.id },
        data: { processingStatus: 'ANALYZED', lastError: null },
      });
      await qualificationQueue.add(
        'qualify-lead-retry',
        { businessId: business.id, searchJobId: searchJob.id, userId },
        { jobId: `qualify_retry_${searchJob.id}_${business.id}_${Date.now()}` }
      );
    } else if (completedStages.has('DATA_COLLECTION') || business.processingStatus === 'COLLECTED') {
      await prisma.business.update({
        where: { id: business.id },
        data: { processingStatus: 'COLLECTED', lastError: null },
      });
      await analysisQueue.add(
        'analyze-website-retry',
        { businessId: business.id, searchJobId: searchJob.id, userId },
        { jobId: `analyze_retry_${searchJob.id}_${business.id}_${Date.now()}` }
      );
    } else {
      await prisma.business.update({
        where: { id: business.id },
        data: { processingStatus: 'DISCOVERED', lastError: null },
      });
      await collectionQueue.add(
        'collect-business-data-retry',
        { businessId: business.id, searchJobId: searchJob.id, userId },
        { jobId: `collect_retry_${searchJob.id}_${business.id}_${Date.now()}` }
      );
    }
  }

  const updated = await prisma.searchJob.update({
    where: { id: searchJob.id },
    data: {
      status: 'PROCESSING',
      failedCount: 0,
      errorMessage: null,
      completedAt: null,
    },
  });

  return {
    searchJob: updated,
    retriedMode: 'FAILED_BUSINESSES',
    retriedCount: retryableBusinesses.length,
  };
}

module.exports = {
  createSearchJob,
  listSearchJobs,
  getSearchJobById,
  retrySearchJob,
  cancelSearchJob,
  getSearchOptions,
};
