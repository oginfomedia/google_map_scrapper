const { prisma: defaultPrisma } = require('../config/prisma');
const defaultAiClient = require('./aiEngineClient');
const defaultQueues = require('../queues');
const defaultCrmAgent = require('../agents/crmIntegrationAgent');
const { syncSearchJobCompletion } = require('./searchJobProgressService');
const logger = require('../config/logger');
const AppError = require('../utils/AppError');

function buildQualificationRequestPayload(business) {
  const analysis = business.websiteAnalysis;
  const featureStatus = analysis?.featureStatus || {};
  const opportunities = business.opportunities || [];

  const verifiedProblems = [];
  if (analysis?.websiteStatus && analysis.websiteStatus !== 'ACCESSIBLE') {
    verifiedProblems.push(`Website status: ${analysis.websiteStatus}`);
  }
  if (analysis?.httpStatus && analysis.httpStatus >= 400) {
    verifiedProblems.push(`HTTP ${analysis.httpStatus}`);
  }
  if (analysis?.sslValid === false) {
    verifiedProblems.push('Invalid or expired SSL certificate');
  }
  if (analysis?.isMobileFriendly === false) {
    verifiedProblems.push('Not mobile friendly');
  }
  if ((analysis?.brokenLinksCount || 0) > 0) {
    verifiedProblems.push(`${analysis.brokenLinksCount} broken internal link(s)`);
  }
  for (const opp of opportunities) {
    if (opp?.title && !verifiedProblems.includes(opp.title)) {
      verifiedProblems.push(opp.title);
    }
  }

  return {
    businessName: business.name,
    category: business.category,
    location: business.city || business.address || '',
    websiteUrl: business.websiteUrl || null,
    websiteStatus: analysis.websiteStatus,
    httpStatus: analysis.httpStatus ?? null,
    httpsEnabled: Boolean(featureStatus.httpsEnabled ?? (business.websiteUrl || '').startsWith('https://')),
    sslValid: analysis.sslValid ?? null,
    mobileFriendly: featureStatus.mobileFriendly || null,
    detectedFeatures: featureStatus.detectedFeatures || [],
    missingFeatures: featureStatus.missingFeatures || [],
    unknownFeatures: featureStatus.unknownFeatures || [],
    verifiedProblems,
    rating: business.rating ?? null,
    reviewCount: business.reviewCount ?? null,
    hasPhone: Boolean(business.phone),
    aiSummary: analysis.aiSummary ?? null,
  };
}

/**
 * Module 4: Lead Qualification Service
 * Invokes FastAPI Gemini qualification workflow, logs token usage, and triggers CRM creation.
 */
async function qualifyBusinessLead(userId, businessId, options = {}, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const aiClient = deps.aiClient || defaultAiClient;
  const getQueue = deps.getQueue || defaultQueues.getQueue;
  const crmAgent = deps.crmAgent || defaultCrmAgent;

  const business = await prisma.business.findFirst({
    where: { id: businessId, userId },
    include: {
      websiteAnalysis: true,
      opportunities: true,
      lead: true,
    },
  });

  if (!business) {
    throw new AppError('Business not found', 404, 'BUSINESS_NOT_FOUND');
  }

  // Cost optimization: avoid repeated Gemini calls if business already has a qualified Lead
  if (business.lead && !options.force) {
    if (business.processingStatus !== 'QUALIFIED') {
      await prisma.business.update({
        where: { id: business.id },
        data: {
          processingStatus: 'QUALIFIED',
          lastError: null,
        },
      });
      await syncSearchJobCompletion(business.searchJobId, prisma);
    }
    return {
      skipped: true,
      lead: business.lead,
      qualification: null,
    };
  }

  if (!business.websiteAnalysis) {
    throw new AppError(
      'Website analysis must be completed before lead qualification',
      400,
      'WEBSITE_ANALYSIS_REQUIRED'
    );
  }

  const execution = await prisma.workflowExecution.create({
    data: {
      userId,
      searchJobId: business.searchJobId,
      businessId: business.id,
      stage: 'LEAD_QUALIFICATION',
      status: 'RUNNING',
      attempts: 1,
      startedAt: new Date(),
    },
  });

  try {
    const requestPayload = buildQualificationRequestPayload(business);
    const qualification = await aiClient.qualifyLead(requestPayload);

    await prisma.workflowExecution.update({
      where: { id: execution.id },
      data: {
        status: 'COMPLETED',
        tokenUsage: qualification.tokenUsage || undefined,
        completedAt: new Date(),
      },
    });

    if (qualification.tokenUsage) {
      logger.info('Lead qualification token usage recorded', {
        businessId: business.id,
        tokenUsage: qualification.tokenUsage,
      });
    }

    if (options.syncCrm) {
      const crmResult = await crmAgent.saveQualifiedLead(
        {
          userId,
          businessId: business.id,
          qualification,
        },
        { prisma }
      );
      return {
        skipped: false,
        qualification,
        lead: crmResult.lead,
      };
    }

    const crmQueue = getQueue(defaultQueues.QUEUE_NAMES.CRM_CREATION);
    const nextJob = await crmQueue.add(
      'create-crm-lead',
      {
        userId,
        businessId: business.id,
        searchJobId: business.searchJobId,
        qualification,
      },
      { jobId: `crm_${business.searchJobId}_${business.id}` }
    );

    await prisma.workflowExecution.create({
      data: {
        userId,
        searchJobId: business.searchJobId,
        businessId: business.id,
        stage: 'CRM_CREATION',
        bullJobId: String(nextJob.id || ''),
        status: 'QUEUED',
      },
    });

    return {
      skipped: false,
      qualification,
      queuedCrmJobId: String(nextJob.id || ''),
    };
  } catch (error) {
    logger.error('Lead qualification failed for business', {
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

module.exports = {
  buildQualificationRequestPayload,
  qualifyBusinessLead,
};
