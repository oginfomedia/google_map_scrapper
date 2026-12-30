const { prisma: defaultPrisma } = require('../config/prisma');

function countByKey(items, getKey) {
  const counts = new Map();
  for (const item of items) {
    const key = getKey(item) || 'Unknown';
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count);
}

async function getOverviewAnalytics(userId, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;

  const [
    totalBusinessesDiscovered,
    totalLeads,
    qualifiedLeads,
    highPriorityLeads,
    businessesWithoutWebsites,
    websitesWithErrors,
    improvementOpportunities,
    emailDrafts,
    pendingFollowUps,
    recentBusinesses,
    recentQualifiedLeads,
    recentSearchJobs,
    recentWorkflowExecutions,
    recentEmailDrafts,
    pendingFollowUpsList,
  ] = await Promise.all([
    prisma.business.count({ where: { userId } }),
    prisma.lead.count({ where: { userId } }),
    prisma.lead.count({ where: { userId, qualificationStatus: 'QUALIFIED' } }),
    prisma.lead.count({ where: { userId, priority: 'HIGH' } }),
    prisma.business.count({
      where: {
        userId,
        OR: [
          { websiteUrl: null },
          { websiteAnalysis: { websiteStatus: 'NO_WEBSITE' } },
        ],
      },
    }),
    prisma.websiteAnalysis.count({
      where: {
        business: { userId },
        websiteStatus: { in: ['ERROR', 'NOT_ACCESSIBLE', 'TIMEOUT', 'INVALID_URL'] },
      },
    }),
    prisma.leadOpportunity.count({ where: { business: { userId } } }),
    prisma.emailDraft.count({ where: { userId } }),
    prisma.followUp.count({ where: { userId, status: { in: ['PENDING', 'OVERDUE'] } } }),
    prisma.business.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 5,
      include: {
        websiteAnalysis: { select: { websiteStatus: true, httpStatus: true } },
      },
    }),
    prisma.lead.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 5,
      include: {
        business: {
          select: {
            id: true,
            name: true,
            category: true,
            city: true,
            websiteUrl: true,
          },
        },
        opportunities: { select: { id: true, title: true } },
      },
    }),
    prisma.searchJob.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 5,
    }),
    prisma.workflowExecution.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 8,
    }),
    prisma.emailDraft.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 5,
      include: {
        lead: {
          include: {
            business: { select: { name: true } },
          },
        },
      },
    }),
    prisma.followUp.findMany({
      where: { userId, status: { in: ['PENDING', 'OVERDUE'] } },
      orderBy: { dueAt: 'asc' },
      take: 5,
      include: {
        lead: {
          include: {
            business: { select: { name: true } },
          },
        },
      },
    }),
  ]);

  return {
    kpis: {
      totalBusinessesDiscovered,
      totalLeads,
      qualifiedLeads,
      highPriorityLeads,
      businessesWithoutWebsites,
      websitesWithErrors,
      improvementOpportunities,
      emailDrafts,
      pendingFollowUps,
    },
    recentBusinesses,
    recentQualifiedLeads,
    recentSearchJobs,
    recentWorkflowExecutions,
    recentEmailDrafts,
    pendingFollowUpsList,
  };
}

async function getLeadsAnalytics(userId, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;

  const [leads, businesses] = await Promise.all([
    prisma.lead.findMany({
      where: { userId },
      select: {
        id: true,
        priority: true,
        qualificationStatus: true,
        crmStatus: true,
        leadScore: true,
        createdAt: true,
        business: {
          select: {
            category: true,
            city: true,
          },
        },
      },
    }),
    prisma.business.findMany({
      where: { userId },
      select: { createdAt: true },
    }),
  ]);

  const priorityOrder = ['HIGH', 'MEDIUM', 'LOW'];
  const priorityMap = { HIGH: 0, MEDIUM: 0, LOW: 0 };
  const qualMap = { QUALIFIED: 0, NEEDS_REVIEW: 0, NOT_QUALIFIED: 0 };
  const crmMap = {};
  const monthlyMap = new Map();

  for (const lead of leads) {
    if (lead.priority in priorityMap) priorityMap[lead.priority] += 1;
    if (lead.qualificationStatus in qualMap) qualMap[lead.qualificationStatus] += 1;
    crmMap[lead.crmStatus] = (crmMap[lead.crmStatus] || 0) + 1;

    const month = new Date(lead.createdAt).toISOString().slice(0, 7);
    const entry = monthlyMap.get(month) || { month, businesses: 0, leads: 0 };
    entry.leads += 1;
    monthlyMap.set(month, entry);
  }

  for (const biz of businesses) {
    const month = new Date(biz.createdAt).toISOString().slice(0, 7);
    const entry = monthlyMap.get(month) || { month, businesses: 0, leads: 0 };
    entry.businesses += 1;
    monthlyMap.set(month, entry);
  }

  return {
    leadsByPriority: priorityOrder.map((name) => ({ name, count: priorityMap[name] })),
    leadsByCategory: countByKey(leads, (l) => l.business?.category).slice(0, 10),
    leadsByLocation: countByKey(leads, (l) => l.business?.city).slice(0, 10),
    qualificationStatistics: Object.entries(qualMap).map(([name, count]) => ({ name, count })),
    crmStatusBreakdown: Object.entries(crmMap).map(([name, count]) => ({ name, count })),
    monthlyLeadTrends: [...monthlyMap.values()].sort((a, b) => a.month.localeCompare(b.month)),
  };
}

async function getWebsitesAnalytics(userId, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;

  const [analyses, opportunities] = await Promise.all([
    prisma.websiteAnalysis.findMany({
      where: { business: { userId } },
      select: {
        websiteStatus: true,
        sslValid: true,
        isMobileFriendly: true,
      },
    }),
    prisma.leadOpportunity.findMany({
      where: { business: { userId } },
      select: {
        opportunityType: true,
        title: true,
      },
    }),
  ]);

  const websiteStatusDistribution = countByKey(analyses, (a) => a.websiteStatus);
  const topOpportunities = countByKey(opportunities, (o) => o.title).slice(0, 10);

  let sslValid = 0;
  let sslInvalid = 0;
  let sslUnknown = 0;
  let mobileTrue = 0;
  let mobileFalse = 0;
  let mobileUnknown = 0;

  for (const item of analyses) {
    if (item.sslValid === true) sslValid += 1;
    else if (item.sslValid === false) sslInvalid += 1;
    else sslUnknown += 1;

    if (item.isMobileFriendly === true) mobileTrue += 1;
    else if (item.isMobileFriendly === false) mobileFalse += 1;
    else mobileUnknown += 1;
  }

  return {
    websiteStatusDistribution,
    sslBreakdown: [
      { name: 'Valid SSL', count: sslValid },
      { name: 'Invalid / Missing SSL', count: sslInvalid },
      { name: 'Not Applicable / Unknown', count: sslUnknown },
    ],
    mobileFriendlyBreakdown: [
      { name: 'Mobile Friendly', count: mobileTrue },
      { name: 'Not Mobile Friendly', count: mobileFalse },
      { name: 'Unknown', count: mobileUnknown },
    ],
    topOpportunities,
  };
}

module.exports = {
  getOverviewAnalytics,
  getLeadsAnalytics,
  getWebsitesAnalytics,
};
