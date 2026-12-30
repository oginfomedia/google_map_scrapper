const { prisma: defaultPrisma } = require('../config/prisma');
const { syncSearchJobCompletion } = require('../services/searchJobProgressService');
const AppError = require('../utils/AppError');

/**
 * Module 5 (Automation Bridge): CRM Integration Agent
 * Saves qualified leads into Lead and links LeadOpportunity records,
 * preventing duplicate leads via (userId, googlePlaceId).
 */
async function saveQualifiedLead({ userId, businessId, qualification }, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;

  const business = await prisma.business.findFirst({
    where: { id: businessId, userId },
    include: { opportunities: true },
  });

  if (!business) {
    throw new AppError('Business not found for CRM integration', 404, 'BUSINESS_NOT_FOUND');
  }

  if (!qualification) {
    throw new AppError('Qualification payload is required', 400, 'QUALIFICATION_REQUIRED');
  }

  if (qualification.qualificationStatus === 'NOT_QUALIFIED') {
    await prisma.business.update({
      where: { id: business.id },
      data: {
        processingStatus: 'ANALYZED',
        lastError: null,
      },
    });
    await syncSearchJobCompletion(business.searchJobId, prisma);
    return { created: false, lead: null };
  }

  const crmStatus =
    qualification.qualificationStatus === 'QUALIFIED' ? 'QUALIFIED' : 'NEW';

  const lead = await prisma.lead.upsert({
    where: {
      userId_googlePlaceId: {
        userId,
        googlePlaceId: business.googlePlaceId,
      },
    },
    update: {
      businessId: business.id,
      searchJobId: business.searchJobId,
      leadScore: qualification.leadScore,
      priority: qualification.priority,
      qualificationStatus: qualification.qualificationStatus,
      qualificationReason: qualification.reason,
      confidence: qualification.confidence,
    },
    create: {
      userId,
      businessId: business.id,
      searchJobId: business.searchJobId,
      googlePlaceId: business.googlePlaceId,
      leadScore: qualification.leadScore,
      priority: qualification.priority,
      qualificationStatus: qualification.qualificationStatus,
      crmStatus,
      qualificationReason: qualification.reason,
      confidence: qualification.confidence,
      discoverySource: 'GOOGLE_MAPS_PLACES',
    },
  });

  // Link existing technical LeadOpportunity records for this business to the new Lead
  await prisma.leadOpportunity.updateMany({
    where: { businessId: business.id },
    data: { leadId: lead.id },
  });

  const existingTitles = new Set(
    (business.opportunities || []).map((o) => o.title.toLowerCase())
  );

  for (const opp of qualification.opportunities || []) {
    if (!opp?.name || existingTitles.has(opp.name.toLowerCase())) {
      continue;
    }
    await prisma.leadOpportunity.create({
      data: {
        businessId: business.id,
        leadId: lead.id,
        opportunityType: opp.name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, ''),
        title: opp.name,
        description: opp.reason,
        severity: opp.severity || qualification.priority || 'MEDIUM',
      },
    });
  }

  await prisma.business.update({
    where: { id: business.id },
    data: {
      processingStatus: 'QUALIFIED',
      lastError: null,
    },
  });

  await syncSearchJobCompletion(business.searchJobId, prisma);

  return {
    created: true,
    lead,
  };
}

module.exports = {
  saveQualifiedLead,
};
