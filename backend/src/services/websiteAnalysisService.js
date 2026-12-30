const { prisma: defaultPrisma } = require('../config/prisma');
const defaultAiClient = require('./aiEngineClient');
const defaultQueues = require('../queues');
const defaultRedisConfig = require('../config/redis');
const { syncSearchJobCompletion } = require('./searchJobProgressService');
const logger = require('../config/logger');
const AppError = require('../utils/AppError');

/**
 * Runs website analysis via FastAPI AI Engine and persists WebsiteAnalysis + LeadOpportunity rows.
 */
async function analyzeBusinessWebsite(userId, businessId, options = {}, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const aiClient = deps.aiClient || defaultAiClient;
  const getQueue = deps.getQueue || defaultQueues.getQueue;

  const business = await prisma.business.findFirst({
    where: { id: businessId, userId },
  });

  if (!business) {
    throw new AppError('Business not found', 404, 'BUSINESS_NOT_FOUND');
  }

  const execution = await prisma.workflowExecution.create({
    data: {
      userId,
      searchJobId: business.searchJobId,
      businessId: business.id,
      stage: 'WEBSITE_ANALYSIS',
      status: 'RUNNING',
      attempts: 1,
      startedAt: new Date(),
    },
  });

  try {
    const aiResult = await aiClient.analyzeWebsite({
      businessName: business.name,
      category: business.category,
      websiteUrl: business.websiteUrl || null,
      useAi: options.useAi ?? true,
      checkBrokenLinks: options.checkBrokenLinks ?? true,
    });

    const featureStatusPayload = {
      featureMap: aiResult.featureMap || {},
      detectedFeatures: aiResult.detectedFeatures || [],
      missingFeatures: aiResult.missingFeatures || [],
      unknownFeatures: aiResult.unknownFeatures || [],
      notApplicableFeatures: aiResult.notApplicableFeatures || [],
      httpsEnabled: Boolean(aiResult.httpsEnabled),
      mobileFriendly: aiResult.mobileFriendly || 'UNKNOWN',
      pageTitle: aiResult.pageTitle || null,
      metaDescription: aiResult.metaDescription || null,
      headings: aiResult.headings || [],
      analysisStatus: aiResult.analysisStatus || 'COMPLETED',
    };

    const websiteAnalysis = await prisma.websiteAnalysis.upsert({
      where: { businessId: business.id },
      update: {
        hasWebsite: Boolean(aiResult.hasWebsite),
        websiteStatus: aiResult.websiteStatus,
        httpStatus: aiResult.httpStatus ?? null,
        finalUrl: aiResult.finalUrl ?? null,
        redirectCount: aiResult.redirectCount ?? 0,
        sslValid: aiResult.sslValid ?? null,
        sslExpiresAt: aiResult.sslExpiresAt ? new Date(aiResult.sslExpiresAt) : null,
        isMobileFriendly: aiResult.isMobileFriendly ?? null,
        brokenLinksCount: aiResult.brokenLinksCount ?? 0,
        brokenLinks: aiResult.brokenLinks ?? [],
        hasContactInfo: aiResult.hasContactInfo ?? null,
        featureStatus: featureStatusPayload,
        robotsAllowed: aiResult.robotsAllowed ?? null,
        aiSummary: aiResult.aiSummary ?? null,
        errorDetails: aiResult.errorDetails ?? null,
        analyzedAt: new Date(),
      },
      create: {
        businessId: business.id,
        hasWebsite: Boolean(aiResult.hasWebsite),
        websiteStatus: aiResult.websiteStatus,
        httpStatus: aiResult.httpStatus ?? null,
        finalUrl: aiResult.finalUrl ?? null,
        redirectCount: aiResult.redirectCount ?? 0,
        sslValid: aiResult.sslValid ?? null,
        sslExpiresAt: aiResult.sslExpiresAt ? new Date(aiResult.sslExpiresAt) : null,
        isMobileFriendly: aiResult.isMobileFriendly ?? null,
        brokenLinksCount: aiResult.brokenLinksCount ?? 0,
        brokenLinks: aiResult.brokenLinks ?? [],
        hasContactInfo: aiResult.hasContactInfo ?? null,
        featureStatus: featureStatusPayload,
        robotsAllowed: aiResult.robotsAllowed ?? null,
        aiSummary: aiResult.aiSummary ?? null,
        errorDetails: aiResult.errorDetails ?? null,
      },
    });

    await prisma.leadOpportunity.deleteMany({
      where: { businessId: business.id },
    });

    const opportunityItems = Array.isArray(aiResult.opportunities) ? aiResult.opportunities : [];
    const createdOpportunities = [];
    if (opportunityItems.length > 0) {
      for (const opp of opportunityItems) {
        const row = await prisma.leadOpportunity.create({
          data: {
            businessId: business.id,
            opportunityType: opp.opportunityType,
            title: opp.title,
            description: opp.description,
            severity: opp.severity || 'MEDIUM',
          },
        });
        createdOpportunities.push(row);
      }
    }

    await prisma.business.update({
      where: { id: business.id },
      data: {
        processingStatus: 'ANALYZED',
        lastError: null,
      },
    });

    await prisma.workflowExecution.update({
      where: { id: execution.id },
      data: {
        status: 'COMPLETED',
        tokenUsage: aiResult.tokenUsage || undefined,
        completedAt: new Date(),
      },
    });

    // Enqueue Lead Qualification for Phase 6 if Redis is available (best-effort when triggered synchronously)
    if (options.enqueueNext !== false) {
      try {
        const qualQueue = getQueue(defaultQueues.QUEUE_NAMES.LEAD_QUALIFICATION);
        const nextJob = await qualQueue.add(
          'qualify-lead',
          {
            businessId: business.id,
            searchJobId: business.searchJobId,
            userId,
          },
          { jobId: `qualify_${business.searchJobId}_${business.id}` }
        );

        await prisma.workflowExecution.create({
          data: {
            userId,
            searchJobId: business.searchJobId,
            businessId: business.id,
            stage: 'LEAD_QUALIFICATION',
            bullJobId: String(nextJob.id || ''),
            status: 'QUEUED',
          },
        });
      } catch (queueErr) {
        logger.warn('Could not enqueue lead-qualification job', {
          businessId: business.id,
          error: queueErr.message,
        });
      }
    }

    await syncSearchJobCompletion(business.searchJobId, prisma);

    return {
      websiteAnalysis,
      opportunities: createdOpportunities,
      rawResult: aiResult,
    };
  } catch (error) {
    logger.error('Website analysis failed for business', {
      businessId: business.id,
      error: error.message,
    });

    await prisma.business.update({
      where: { id: business.id },
      data: {
        processingStatus: 'FAILED',
        lastError: error.message,
      },
    });

    await prisma.workflowExecution.update({
      where: { id: execution.id },
      data: {
        status: 'FAILED',
        errorMessage: error.message,
        completedAt: new Date(),
      },
    });

    await syncSearchJobCompletion(business.searchJobId, prisma);
    throw error;
  }
}

async function enqueueWebsiteAnalysis(userId, payload, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const getQueue = deps.getQueue || defaultQueues.getQueue;
  const checkRedisHealth = deps.checkRedisHealth || defaultRedisConfig.checkRedisHealth;

  const business = await prisma.business.findFirst({
    where: { id: payload.businessId, userId },
  });

  if (!business) {
    throw new AppError('Business not found', 404, 'BUSINESS_NOT_FOUND');
  }

  const redisStatus = await checkRedisHealth();
  if (redisStatus.status !== 'connected') {
    throw new AppError(
      'Background job queue (Redis) is unavailable.',
      503,
      'REDIS_UNAVAILABLE'
    );
  }

  const analysisQueue = getQueue(defaultQueues.QUEUE_NAMES.WEBSITE_ANALYSIS);
  const job = await analysisQueue.add(
    'analyze-website-manual',
    {
      businessId: business.id,
      searchJobId: business.searchJobId,
      userId,
      useAi: payload.useAi,
      checkBrokenLinks: payload.checkBrokenLinks,
    },
    { jobId: `analyze_manual_${business.id}_${Date.now()}` }
  );

  const execution = await prisma.workflowExecution.create({
    data: {
      userId,
      searchJobId: business.searchJobId,
      businessId: business.id,
      stage: 'WEBSITE_ANALYSIS',
      bullJobId: String(job.id || ''),
      status: 'QUEUED',
    },
  });

  return {
    queued: true,
    bullJobId: String(job.id || ''),
    workflowExecutionId: execution.id,
  };
}

async function getWebsiteAnalysisByBusinessId(userId, businessId, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;

  const business = await prisma.business.findFirst({
    where: { id: businessId, userId },
    include: {
      websiteAnalysis: true,
      opportunities: true,
    },
  });

  if (!business) {
    throw new AppError('Business not found', 404, 'BUSINESS_NOT_FOUND');
  }

  if (!business.websiteAnalysis) {
    throw new AppError(
      'Website analysis has not been run for this business yet',
      404,
      'WEBSITE_ANALYSIS_NOT_FOUND'
    );
  }

  return {
    businessId: business.id,
    businessName: business.name,
    websiteAnalysis: business.websiteAnalysis,
    opportunities: business.opportunities,
  };
}

module.exports = {
  analyzeBusinessWebsite,
  enqueueWebsiteAnalysis,
  getWebsiteAnalysisByBusinessId,
};
