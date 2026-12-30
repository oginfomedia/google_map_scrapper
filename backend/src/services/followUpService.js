const { prisma: defaultPrisma } = require('../config/prisma');
const AppError = require('../utils/AppError');

async function syncOverdueFollowUps(userId, prisma) {
  if (typeof prisma.followUp?.updateMany !== 'function') {
    return;
  }
  await prisma.followUp.updateMany({
    where: {
      userId,
      status: 'PENDING',
      dueAt: { lt: new Date() },
    },
    data: { status: 'OVERDUE' },
  });
}

async function createFollowUp(userId, payload, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;

  const lead = await prisma.lead.findFirst({
    where: { id: payload.leadId, userId },
    include: {
      business: { select: { name: true } },
    },
  });

  if (!lead) {
    throw new AppError('Lead not found for follow-up', 404, 'LEAD_NOT_FOUND');
  }

  const dueAt = new Date(payload.dueAt);
  const status = dueAt < new Date() ? 'OVERDUE' : 'PENDING';

  const followUp = await prisma.followUp.create({
    data: {
      userId,
      leadId: lead.id,
      dueAt,
      notes: payload.notes,
      status,
    },
    include: {
      lead: {
        include: {
          business: {
            select: { id: true, name: true, category: true, city: true, phone: true },
          },
        },
      },
    },
  });

  if (typeof prisma.communicationHistory?.create === 'function') {
    await prisma.communicationHistory.create({
      data: {
        userId,
        leadId: lead.id,
        channel: 'FOLLOW_UP',
        direction: 'INTERNAL',
        summary: `Scheduled follow-up for ${dueAt.toISOString()}: ${payload.notes}`,
      },
    });
  }

  return followUp;
}

async function listFollowUps(userId, query = {}, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const { filter = 'all', leadId, page = 1, limit = 25 } = query;

  await syncOverdueFollowUps(userId, prisma);

  const now = new Date();
  const baseWhere = {
    userId,
    ...(leadId ? { leadId } : {}),
  };

  let statusFilter = {};
  if (filter === 'upcoming') {
    statusFilter = { status: 'PENDING', dueAt: { gte: now } };
  } else if (filter === 'overdue') {
    statusFilter = {
      OR: [
        { status: 'OVERDUE' },
        { status: 'PENDING', dueAt: { lt: now } },
      ],
    };
  } else if (filter === 'completed') {
    statusFilter = { status: 'COMPLETED' };
  } else if (filter === 'pending') {
    statusFilter = { status: { in: ['PENDING', 'OVERDUE'] } };
  }

  const where = { ...baseWhere, ...statusFilter };

  const [items, total, pendingCount, overdueCount, completedCount, totalAllCount] = await Promise.all([
    prisma.followUp.findMany({
      where,
      orderBy: [{ status: 'asc' }, { dueAt: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
      include: {
        lead: {
          include: {
            business: {
              select: { id: true, name: true, category: true, city: true, phone: true, websiteUrl: true },
            },
          },
        },
      },
    }),
    prisma.followUp.count({ where }),
    prisma.followUp.count({ where: { ...baseWhere, status: 'PENDING' } }),
    prisma.followUp.count({ where: { ...baseWhere, status: 'OVERDUE' } }),
    prisma.followUp.count({ where: { ...baseWhere, status: 'COMPLETED' } }),
    prisma.followUp.count({ where: baseWhere }),
  ]);

  return {
    items,
    counts: {
      total: totalAllCount,
      upcoming: pendingCount,
      overdue: overdueCount,
      completed: completedCount,
    },
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}

async function updateFollowUp(userId, followUpId, updates, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;

  const existing = await prisma.followUp.findFirst({
    where: { id: followUpId, userId },
  });

  if (!existing) {
    throw new AppError('Follow-up not found', 404, 'FOLLOW_UP_NOT_FOUND');
  }

  const nextDueAt = updates.dueAt !== undefined ? new Date(updates.dueAt) : existing.dueAt;
  let nextStatus = updates.status !== undefined ? updates.status : existing.status;
  let completedAt = existing.completedAt;

  if (nextStatus === 'COMPLETED') {
    completedAt = existing.completedAt || new Date();
  } else {
    completedAt = null;
    if (nextStatus === 'PENDING' && nextDueAt < new Date()) {
      nextStatus = 'OVERDUE';
    } else if (updates.dueAt !== undefined && nextDueAt >= new Date()) {
      nextStatus = 'PENDING';
    }
  }

  const updated = await prisma.followUp.update({
    where: { id: existing.id },
    data: {
      ...(updates.notes !== undefined ? { notes: updates.notes } : {}),
      ...(updates.dueAt !== undefined ? { dueAt: nextDueAt } : {}),
      status: nextStatus,
      completedAt,
    },
    include: {
      lead: {
        include: {
          business: {
            select: { id: true, name: true, category: true, city: true, phone: true },
          },
        },
      },
    },
  });

  if (
    updates.status === 'COMPLETED' &&
    existing.status !== 'COMPLETED' &&
    typeof prisma.communicationHistory?.create === 'function'
  ) {
    await prisma.communicationHistory.create({
      data: {
        userId,
        leadId: existing.leadId,
        channel: 'FOLLOW_UP',
        direction: 'INTERNAL',
        summary: `Completed follow-up: ${updated.notes}`,
      },
    });
  }

  return updated;
}

async function deleteFollowUp(userId, followUpId, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;

  const existing = await prisma.followUp.findFirst({
    where: { id: followUpId, userId },
  });

  if (!existing) {
    throw new AppError('Follow-up not found', 404, 'FOLLOW_UP_NOT_FOUND');
  }

  await prisma.followUp.delete({
    where: { id: existing.id },
  });

  return { deleted: true, id: existing.id };
}

module.exports = {
  syncOverdueFollowUps,
  createFollowUp,
  listFollowUps,
  updateFollowUp,
  deleteFollowUp,
};
