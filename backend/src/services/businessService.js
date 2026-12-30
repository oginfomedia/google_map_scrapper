const { prisma: defaultPrisma } = require('../config/prisma');
const AppError = require('../utils/AppError');

async function listBusinesses(userId, query, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const {
    search,
    category,
    city,
    searchJobId,
    processingStatus,
    hasWebsite,
    page = 1,
    limit = 25,
  } = query;

  const where = {
    userId,
    ...(category ? { category: { contains: category, mode: 'insensitive' } } : {}),
    ...(city ? { city: { contains: city, mode: 'insensitive' } } : {}),
    ...(searchJobId ? { searchJobId } : {}),
    ...(processingStatus ? { processingStatus } : {}),
    ...(hasWebsite === 'true' ? { websiteUrl: { not: null } } : {}),
    ...(hasWebsite === 'false' ? { websiteUrl: null } : {}),
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { address: { contains: search, mode: 'insensitive' } },
            { city: { contains: search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.business.findMany({
      where,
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
        lead: {
          select: {
            id: true,
            leadScore: true,
            priority: true,
            crmStatus: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.business.count({ where }),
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

async function getBusinessById(userId, id, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;

  const business = await prisma.business.findFirst({
    where: { id, userId },
    include: {
      websiteAnalysis: true,
      opportunities: true,
      lead: true,
      workflowExecutions: {
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!business) {
    throw new AppError('Business not found', 404, 'BUSINESS_NOT_FOUND');
  }

  return business;
}

module.exports = {
  listBusinesses,
  getBusinessById,
};
