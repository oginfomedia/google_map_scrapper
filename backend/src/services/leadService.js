const { prisma: defaultPrisma } = require('../config/prisma');
const { generateCsv } = require('../utils/csvExporter');
const AppError = require('../utils/AppError');

function buildLeadsWhere(userId, query = {}) {
  const {
    search,
    category,
    location,
    minScore,
    maxScore,
    priority,
    websiteStatus,
    qualificationStatus,
    crmStatus,
  } = query;

  const businessFilter = {};
  if (category) {
    businessFilter.category = { contains: category, mode: 'insensitive' };
  }
  if (location) {
    businessFilter.OR = [
      { city: { contains: location, mode: 'insensitive' } },
      { address: { contains: location, mode: 'insensitive' } },
    ];
  }
  if (websiteStatus) {
    businessFilter.websiteAnalysis = { websiteStatus };
  }

  const scoreFilter = {};
  if (minScore !== undefined) scoreFilter.gte = minScore;
  if (maxScore !== undefined) scoreFilter.lte = maxScore;

  return {
    userId,
    ...(priority ? { priority } : {}),
    ...(qualificationStatus ? { qualificationStatus } : {}),
    ...(crmStatus ? { crmStatus } : {}),
    ...(Object.keys(scoreFilter).length > 0 ? { leadScore: scoreFilter } : {}),
    ...(Object.keys(businessFilter).length > 0 ? { business: businessFilter } : {}),
    ...(search
      ? {
          OR: [
            { business: { name: { contains: search, mode: 'insensitive' } } },
            { business: { category: { contains: search, mode: 'insensitive' } } },
            { business: { city: { contains: search, mode: 'insensitive' } } },
            { qualificationReason: { contains: search, mode: 'insensitive' } },
            { notes: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
}

function buildLeadsOrderBy(sortBy = 'leadScore', sortOrder = 'desc') {
  if (sortBy === 'name') {
    return { business: { name: sortOrder } };
  }
  return { [sortBy]: sortOrder };
}

async function listLeads(userId, query = {}, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const { sortBy = 'leadScore', sortOrder = 'desc', page = 1, limit = 25 } = query;
  const where = buildLeadsWhere(userId, query);

  const [items, total] = await Promise.all([
    prisma.lead.findMany({
      where,
      include: {
        business: {
          include: {
            websiteAnalysis: {
              select: {
                websiteStatus: true,
                httpStatus: true,
                sslValid: true,
                isMobileFriendly: true,
                analyzedAt: true,
              },
            },
          },
        },
        opportunities: true,
        searchJob: {
          select: {
            id: true,
            category: true,
            location: true,
            createdAt: true,
          },
        },
      },
      orderBy: buildLeadsOrderBy(sortBy, sortOrder),
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.lead.count({ where }),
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

async function getLeadById(userId, leadId, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;

  const lead = await prisma.lead.findFirst({
    where: { id: leadId, userId },
    include: {
      business: {
        include: {
          websiteAnalysis: true,
        },
      },
      opportunities: true,
      searchJob: {
        select: {
          id: true,
          category: true,
          location: true,
          status: true,
          createdAt: true,
        },
      },
      emailDrafts: {
        orderBy: { createdAt: 'desc' },
      },
      followUps: {
        orderBy: { dueAt: 'asc' },
      },
      communicationHistories: {
        orderBy: { occurredAt: 'desc' },
      },
    },
  });

  if (!lead) {
    throw new AppError('Lead not found', 404, 'LEAD_NOT_FOUND');
  }

  return lead;
}

async function updateLead(userId, leadId, updates, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;

  const existing = await prisma.lead.findFirst({
    where: { id: leadId, userId },
    include: { business: true },
  });

  if (!existing) {
    throw new AppError('Lead not found', 404, 'LEAD_NOT_FOUND');
  }

  const leadData = {};
  if (updates.crmStatus !== undefined) leadData.crmStatus = updates.crmStatus;
  if (updates.priority !== undefined) leadData.priority = updates.priority;
  if (updates.qualificationStatus !== undefined) {
    leadData.qualificationStatus = updates.qualificationStatus;
  }
  if (updates.leadScore !== undefined) leadData.leadScore = updates.leadScore;
  if (updates.notes !== undefined) leadData.notes = updates.notes;

  if (updates.businessUpdates && Object.keys(updates.businessUpdates).length > 0) {
    await prisma.business.update({
      where: { id: existing.businessId },
      data: updates.businessUpdates,
    });
  }

  const updatedLead = await prisma.lead.update({
    where: { id: existing.id },
    data: leadData,
    include: {
      business: { include: { websiteAnalysis: true } },
      opportunities: true,
      communicationHistories: { orderBy: { occurredAt: 'desc' } },
    },
  });

  if (updates.crmStatus !== undefined && updates.crmStatus !== existing.crmStatus) {
    await prisma.communicationHistory.create({
      data: {
        userId,
        leadId: existing.id,
        channel: 'NOTE',
        direction: 'INTERNAL',
        summary: `CRM status updated from ${existing.crmStatus} to ${updates.crmStatus}`,
        occurredAt: new Date(),
      },
    });
  }

  return updatedLead;
}

async function deleteLead(userId, leadId, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;

  const existing = await prisma.lead.findFirst({
    where: { id: leadId, userId },
  });

  if (!existing) {
    throw new AppError('Lead not found', 404, 'LEAD_NOT_FOUND');
  }

  await prisma.lead.delete({
    where: { id: existing.id },
  });

  return { deleted: true, id: existing.id };
}

async function exportLeadsCsv(userId, query = {}, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const where = buildLeadsWhere(userId, query);

  const leads = await prisma.lead.findMany({
    where,
    include: {
      business: {
        include: {
          websiteAnalysis: {
            select: { websiteStatus: true, httpStatus: true, sslValid: true },
          },
        },
      },
      opportunities: true,
    },
    orderBy: buildLeadsOrderBy(query.sortBy || 'leadScore', query.sortOrder || 'desc'),
    take: 5000,
  });

  const headers = [
    { label: 'Lead ID', getValue: (l) => l.id },
    { label: 'Business Name', getValue: (l) => l.business?.name || '' },
    { label: 'Category', getValue: (l) => l.business?.category || '' },
    { label: 'City', getValue: (l) => l.business?.city || '' },
    { label: 'Address', getValue: (l) => l.business?.address || '' },
    { label: 'Phone', getValue: (l) => l.business?.phone || '' },
    { label: 'Website URL', getValue: (l) => l.business?.websiteUrl || '' },
    {
      label: 'Website Status',
      getValue: (l) => l.business?.websiteAnalysis?.websiteStatus || 'UNKNOWN',
    },
    { label: 'Lead Score', getValue: (l) => l.leadScore },
    { label: 'Priority', getValue: (l) => l.priority },
    { label: 'Qualification Status', getValue: (l) => l.qualificationStatus },
    { label: 'CRM Status', getValue: (l) => l.crmStatus },
    {
      label: 'Opportunities',
      getValue: (l) => (l.opportunities || []).map((o) => o.title).join('; '),
    },
    { label: 'Qualification Reason', getValue: (l) => l.qualificationReason },
    { label: 'Discovery Source', getValue: (l) => l.discoverySource },
    { label: 'Created Date', getValue: (l) => l.createdAt?.toISOString?.() || l.createdAt },
  ];

  const csv = generateCsv(headers, leads);
  return {
    csv,
    count: leads.length,
    filename: `maplead-leads-${new Date().toISOString().slice(0, 10)}.csv`,
  };
}

module.exports = {
  buildLeadsWhere,
  listLeads,
  getLeadById,
  updateLead,
  deleteLead,
  exportLeadsCsv,
};
