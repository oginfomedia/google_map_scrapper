const crypto = require('crypto');
const { prisma: defaultPrisma } = require('../config/prisma');
const AppError = require('../utils/AppError');

const VALID_STATUSES = new Set(['SUCCESS', 'FAILED', 'WARNING', 'IN_PROGRESS']);
const VALID_CATEGORIES = new Set(['OUTREACH', 'FOLLOW_UP', 'LEAD']);
const ALLOWED_ENTITY_TYPES = ['EMAIL_DRAFT', 'FOLLOW_UP', 'LEAD'];

let ensureTablePromise = null;

async function ensureActivityTable(prisma) {
  if (typeof prisma?.$executeRawUnsafe !== 'function') {
    return false;
  }
  if (!ensureTablePromise) {
    ensureTablePromise = (async () => {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS app_activity_notifications (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          event_key TEXT NOT NULL,
          category TEXT NOT NULL,
          status TEXT NOT NULL,
          title TEXT NOT NULL,
          description TEXT NOT NULL,
          related_name TEXT,
          entity_type TEXT,
          entity_id TEXT,
          target_route TEXT NOT NULL,
          meta JSONB,
          is_read BOOLEAN NOT NULL DEFAULT FALSE,
          read_at TIMESTAMPTZ,
          occurred_at TIMESTAMPTZ NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          CONSTRAINT app_activity_notifications_user_event_unique UNIQUE (user_id, event_key)
        )
      `);
      await prisma.$executeRawUnsafe(`
        ALTER TABLE app_activity_notifications
        ADD COLUMN IF NOT EXISTS meta JSONB
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS app_activity_notifications_user_occurred_idx
        ON app_activity_notifications (user_id, occurred_at DESC)
      `);
      await prisma.$executeRawUnsafe(`
        CREATE INDEX IF NOT EXISTS app_activity_notifications_user_status_idx
        ON app_activity_notifications (user_id, status)
      `);
      return true;
    })().catch((err) => {
      ensureTablePromise = null;
      throw err;
    });
  }
  return ensureTablePromise;
}

function makeEventId(userId, eventKey) {
  return `act_${crypto.createHash('sha1').update(`${userId}:${eventKey}`).digest('hex').slice(0, 20)}`;
}

function getLocalDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatScheduledDate(date) {
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function formatScheduledTime(date) {
  return date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

function formatDurationParts(absMs) {
  const totalMinutes = Math.max(1, Math.round(absMs / 60000));
  if (totalMinutes < 60) {
    return `${totalMinutes} minute${totalMinutes === 1 ? '' : 's'}`;
  }
  const totalHours = Math.floor(totalMinutes / 60);
  const remMinutes = totalMinutes % 60;
  if (totalHours < 24) {
    if (remMinutes === 0 || totalHours >= 6) {
      return `${totalHours} hour${totalHours === 1 ? '' : 's'}`;
    }
    return `${totalHours} hour${totalHours === 1 ? '' : 's'} ${remMinutes} min`;
  }
  const days = Math.floor(totalHours / 24);
  const remHours = totalHours % 24;
  if (remHours === 0) {
    return `${days} day${days === 1 ? '' : 's'}`;
  }
  return `${days} day${days === 1 ? '' : 's'} ${remHours} hour${remHours === 1 ? '' : 's'}`;
}

function formatFollowUpRemainingText(dueAtDate, now, followUpStatus) {
  if (followUpStatus === 'COMPLETED') {
    return 'Follow-up marked completed.';
  }
  const diffMs = dueAtDate.getTime() - now.getTime();
  if (diffMs < 0) {
    return `Overdue by ${formatDurationParts(Math.abs(diffMs))}.`;
  }
  return `Follow-up due in ${formatDurationParts(diffMs)}.`;
}

const REMINDER_LEAD_MS = 30 * 60 * 1000; // 30 minutes before scheduled follow-up

function formatFriendlyFollowUpDate(dueDate, now = new Date()) {
  const todayKey = getLocalDateKey(now);
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const dueKey = getLocalDateKey(dueDate);
  if (dueKey === todayKey) return 'Today';
  if (dueKey === getLocalDateKey(tomorrow)) return 'Tomorrow';
  return formatScheduledDate(dueDate);
}

function classifyFollowUp(fu, now = new Date()) {
  const normalizedStatus = String(fu.status || '').toUpperCase();
  if (normalizedStatus === 'COMPLETED' || normalizedStatus === 'CANCELLED') {
    return null;
  }

  const dueDate = new Date(fu.dueAt);
  if (Number.isNaN(dueDate.getTime())) {
    return null;
  }

  const dueMs = dueDate.getTime();
  const nowMs = now.getTime();
  const reminderAtMs = dueMs - REMINDER_LEAD_MS;

  // Reminder is only eligible once current time reaches 30 minutes before scheduled follow-up
  if (nowMs < reminderAtMs && normalizedStatus !== 'OVERDUE') {
    return null;
  }

  if (normalizedStatus === 'OVERDUE' || nowMs > dueMs) {
    return {
      categoryKey: 'OVERDUE',
      categoryLabel: 'Overdue Follow-up',
      notificationStatus: 'FAILED',
      followUpStatus: 'OVERDUE',
      reminderAt: new Date(reminderAtMs),
      isReminder: true,
    };
  }

  return {
    categoryKey: 'REMINDER_DUE',
    categoryLabel: 'Upcoming Follow-up Reminder',
    notificationStatus: 'WARNING',
    followUpStatus: 'PENDING',
    reminderAt: new Date(reminderAtMs),
    isReminder: true,
  };
}

function extractContactPerson(lead) {
  const verified = lead?.business?.verifiedData || {};
  const unverified = lead?.business?.unverifiedData || {};
  return (
    verified.contactPerson ||
    verified.ownerName ||
    verified.contactName ||
    unverified.contactPerson ||
    unverified.ownerName ||
    unverified.contactName ||
    null
  );
}

function isDraftRejected(draft) {
  if (draft.status === 'REJECTED') return true;
  if (draft.status === 'FAILED') return true;
  const histories = Array.isArray(draft.communicationHistories) ? draft.communicationHistories : [];
  if (
    !draft.approvedByUser &&
    draft.status === 'DRAFT' &&
    histories.some((h) => /\b(reject|rejected|declined|disapproved|unapproved)\b/i.test(h.summary || ''))
  ) {
    return true;
  }
  return false;
}

function buildEmailDraftEvents(drafts = []) {
  const events = [];

  for (const draft of drafts) {
    const bizName = draft.lead?.business?.name || 'Business Lead';
    const createdAt = new Date(draft.createdAt);
    const updatedAt = new Date(draft.updatedAt || draft.createdAt);
    const sentAt = draft.sentAt ? new Date(draft.sentAt) : null;
    const targetRoute = `/outreach?leadId=${draft.leadId}&draftId=${draft.id}`;

    if (draft.status === 'SENT') {
      const occurredAt = sentAt || updatedAt;
      events.push({
        eventKey: `draft:${draft.id}:SENT`,
        category: 'OUTREACH',
        status: 'SUCCESS',
        title: `Approved Email Sent — ${bizName}`,
        description: `Subject: "${draft.subject}" • Status: Sent successfully via Gmail.`,
        relatedName: bizName,
        entityType: 'EMAIL_DRAFT',
        entityId: draft.id,
        targetRoute,
        occurredAt,
        meta: {
          kind: 'EMAIL_DRAFT',
          businessName: bizName,
          draftStatus: 'SENT',
          draftStatusLabel: 'Sent',
          subject: draft.subject,
          createdAt: createdAt.toISOString(),
          activityAt: occurredAt.toISOString(),
        },
      });
    } else if (isDraftRejected(draft)) {
      const draftStatusLabel = draft.status === 'FAILED' ? 'Failed / Rejected' : 'Rejected';
      events.push({
        eventKey: `draft:${draft.id}:REJECTED:${updatedAt.toISOString().slice(0, 16)}`,
        category: 'OUTREACH',
        status: 'FAILED',
        title: `Email Draft ${draft.status === 'FAILED' ? 'Failed' : 'Rejected'} — ${bizName}`,
        description: draft.errorMessage
          ? `Subject: "${draft.subject}" • ${draft.errorMessage.slice(0, 140)}`
          : `Subject: "${draft.subject}" • Draft was rejected or declined for sending.`,
        relatedName: bizName,
        entityType: 'EMAIL_DRAFT',
        entityId: draft.id,
        targetRoute,
        occurredAt: updatedAt,
        meta: {
          kind: 'EMAIL_DRAFT',
          businessName: bizName,
          draftStatus: draft.status,
          draftStatusLabel,
          subject: draft.subject,
          createdAt: createdAt.toISOString(),
          activityAt: updatedAt.toISOString(),
        },
      });
    } else if (draft.status === 'APPROVED' || draft.approvedByUser) {
      events.push({
        eventKey: `draft:${draft.id}:APPROVED`,
        category: 'OUTREACH',
        status: 'SUCCESS',
        title: `Email Draft Approved — ${bizName}`,
        description: `Subject: "${draft.subject}" • Status: Approved and ready to send.`,
        relatedName: bizName,
        entityType: 'EMAIL_DRAFT',
        entityId: draft.id,
        targetRoute,
        occurredAt: updatedAt,
        meta: {
          kind: 'EMAIL_DRAFT',
          businessName: bizName,
          draftStatus: 'APPROVED',
          draftStatusLabel: 'Approved',
          subject: draft.subject,
          createdAt: createdAt.toISOString(),
          activityAt: updatedAt.toISOString(),
        },
      });
    } else {
      const isNewlyGenerated = Math.abs(updatedAt.getTime() - createdAt.getTime()) <= 5000;
      events.push({
        eventKey: `draft:${draft.id}:WAITING_APPROVAL`,
        category: 'OUTREACH',
        status: 'WARNING',
        title: isNewlyGenerated
          ? `New Email Draft Generated — ${bizName}`
          : `Email Draft Waiting for Approval — ${bizName}`,
        description: `Subject: "${draft.subject}" • Status: Waiting for user approval before sending.`,
        relatedName: bizName,
        entityType: 'EMAIL_DRAFT',
        entityId: draft.id,
        targetRoute,
        occurredAt: updatedAt,
        meta: {
          kind: 'EMAIL_DRAFT',
          businessName: bizName,
          draftStatus: 'DRAFT',
          draftStatusLabel: isNewlyGenerated ? 'New Draft' : 'Pending Approval',
          subject: draft.subject,
          createdAt: createdAt.toISOString(),
          activityAt: updatedAt.toISOString(),
        },
      });
    }
  }

  return events;
}

function buildFollowUpEvents(followUps = [], now = new Date()) {
  const events = [];

  for (const fu of followUps) {
    const classified = classifyFollowUp(fu, now);
    if (!classified) {
      continue;
    }

    const bizName = fu.lead?.business?.name || 'Business Lead';
    const contactPerson = extractContactPerson(fu.lead);
    const phone = fu.lead?.business?.phone || null;
    const dueDate = new Date(fu.dueAt);
    const dueIso = dueDate.toISOString();
    const scheduledDate = formatFriendlyFollowUpDate(dueDate, now);
    const fullScheduledDate = formatScheduledDate(dueDate);
    const scheduledTime = formatScheduledTime(dueDate);
    const remainingTimeText = formatFollowUpRemainingText(dueDate, now, classified.followUpStatus);
    const notesText = fu.notes ? fu.notes.trim() : null;

    const createdAt = new Date(fu.createdAt || now);
    const updatedAt = new Date(fu.updatedAt || createdAt);
    // If scheduled <30 min ahead, reminder starts immediately at creation/update time
    const reminderTimestamp = Math.max(classified.reminderAt.getTime(), updatedAt.getTime());
    const occurredAt =
      classified.categoryKey === 'OVERDUE'
        ? dueDate
        : new Date(Math.min(now.getTime(), reminderTimestamp));

    const descriptionParts = [
      `Follow-up Date: ${scheduledDate} at ${scheduledTime}.`,
      remainingTimeText,
      contactPerson ? `Lead Contact: ${contactPerson}.` : null,
      notesText ? `Reminder: ${notesText}` : null,
    ].filter(Boolean);

    const eventSuffix = classified.categoryKey === 'OVERDUE' ? 'OVERDUE' : 'REMINDER';

    events.push({
      eventKey: `followup:${fu.id}:${eventSuffix}:${dueIso}`,
      category: 'FOLLOW_UP',
      status: classified.notificationStatus,
      title: `${classified.categoryLabel} – ${bizName}`,
      description: descriptionParts.join(' '),
      relatedName: bizName,
      entityType: 'FOLLOW_UP',
      entityId: fu.id,
      targetRoute: `/follow-ups?leadId=${fu.leadId}`,
      occurredAt,
      meta: {
        kind: 'FOLLOW_UP',
        businessName: bizName,
        contactPerson,
        phone,
        dueAt: dueIso,
        reminderAt: classified.reminderAt.toISOString(),
        scheduledDate,
        fullScheduledDate,
        scheduledTime,
        remainingTimeText,
        followUpStatus: classified.followUpStatus,
        followUpCategory: classified.categoryKey,
        followUpCategoryLabel: classified.categoryLabel,
        isReminder: classified.isReminder,
        notes: notesText,
        leadId: fu.leadId,
      },
    });
  }

  return events;
}

function buildQualifiedLeadEvents(leads = []) {
  const events = [];

  for (const lead of leads) {
    const bizName = lead.business?.name || 'Business Lead';
    const createdAt = new Date(lead.createdAt);
    const updatedAt = new Date(lead.updatedAt || lead.createdAt);
    const wasUpdated = updatedAt.getTime() - createdAt.getTime() > 5000;
    const isQualified = lead.qualificationStatus === 'QUALIFIED';

    // Only emit for qualified leads or leads whose qualification status/details changed
    if (!isQualified && !wasUpdated) {
      continue;
    }

    const targetRoute = `/leads?search=${encodeURIComponent(bizName)}`;
    const qualReason = lead.qualificationReason ? lead.qualificationReason.trim().slice(0, 160) : null;

    if (isQualified && lead.priority === 'HIGH') {
      const occurredAt = wasUpdated ? updatedAt : createdAt;
      events.push({
        eventKey: `lead:${lead.id}:HIGH_QUALIFIED`,
        category: 'LEAD',
        status: 'SUCCESS',
        title: `High-Priority Qualified Lead – ${bizName}`,
        description: qualReason
          ? `Score: ${lead.leadScore}/100 • Priority: HIGH • ${qualReason}`
          : `Score: ${lead.leadScore}/100 • Priority: HIGH • Status: ${lead.qualificationStatus}`,
        relatedName: bizName,
        entityType: 'LEAD',
        entityId: lead.id,
        targetRoute,
        occurredAt,
        meta: {
          kind: 'QUALIFIED_LEAD',
          businessName: bizName,
          leadScore: lead.leadScore,
          priority: lead.priority,
          qualificationStatus: lead.qualificationStatus,
          qualificationReason: qualReason,
          crmStatus: lead.crmStatus,
          activityAt: occurredAt.toISOString(),
        },
      });
    } else if (wasUpdated) {
      events.push({
        eventKey: `lead:${lead.id}:STATUS:${lead.qualificationStatus}:${updatedAt.toISOString().slice(0, 16)}`,
        category: 'LEAD',
        status: isQualified ? 'SUCCESS' : 'WARNING',
        title: `Lead Qualification Updated – ${bizName}`,
        description: qualReason
          ? `Status: ${lead.qualificationStatus} • Score: ${lead.leadScore}/100 • ${qualReason}`
          : `Status: ${lead.qualificationStatus} • Priority: ${lead.priority} • Score: ${lead.leadScore}/100`,
        relatedName: bizName,
        entityType: 'LEAD',
        entityId: lead.id,
        targetRoute,
        occurredAt: updatedAt,
        meta: {
          kind: 'QUALIFIED_LEAD',
          businessName: bizName,
          leadScore: lead.leadScore,
          priority: lead.priority,
          qualificationStatus: lead.qualificationStatus,
          qualificationReason: qualReason,
          crmStatus: lead.crmStatus,
          activityAt: updatedAt.toISOString(),
        },
      });
    } else if (isQualified) {
      events.push({
        eventKey: `lead:${lead.id}:QUALIFIED`,
        category: 'LEAD',
        status: 'SUCCESS',
        title: `New Qualified Lead – ${bizName}`,
        description: qualReason
          ? `Score: ${lead.leadScore}/100 • Priority: ${lead.priority} • ${qualReason}`
          : `Score: ${lead.leadScore}/100 • Priority: ${lead.priority} • Status: ${lead.qualificationStatus}`,
        relatedName: bizName,
        entityType: 'LEAD',
        entityId: lead.id,
        targetRoute,
        occurredAt: createdAt,
        meta: {
          kind: 'QUALIFIED_LEAD',
          businessName: bizName,
          leadScore: lead.leadScore,
          priority: lead.priority,
          qualificationStatus: lead.qualificationStatus,
          qualificationReason: qualReason,
          crmStatus: lead.crmStatus,
          activityAt: createdAt.toISOString(),
        },
      });
    }
  }

  return events;
}

async function cleanupSupersededRows(prisma, userId, events) {
  if (!events.length || typeof prisma?.$queryRawUnsafe !== 'function') return;

  const latestKeyByEntity = new Map();
  for (const ev of events) {
    if (ev.entityType && ev.entityId) {
      latestKeyByEntity.set(`${ev.entityType}:${ev.entityId}`, ev.eventKey);
    }
  }

  const existingRows = await prisma.$queryRawUnsafe(
    `
      SELECT id, entity_type, entity_id, event_key
      FROM app_activity_notifications
      WHERE user_id = $1
    `,
    userId
  );

  const activeFollowUpKeys = new Set(
    events.filter((ev) => ev.entityType === 'FOLLOW_UP').map((ev) => ev.eventKey)
  );

  const idsToDelete = [];
  for (const row of existingRows || []) {
    if (row.entity_type === 'FOLLOW_UP') {
      // Remove completed, cancelled, deleted, or rescheduled follow-up reminders no longer active
      if (!activeFollowUpKeys.has(row.event_key)) {
        idsToDelete.push(row.id);
      }
      continue;
    }
    const scopeKey = `${row.entity_type}:${row.entity_id}`;
    const expectedKey = latestKeyByEntity.get(scopeKey);
    if (expectedKey && expectedKey !== row.event_key) {
      idsToDelete.push(row.id);
    }
  }

  if (idsToDelete.length > 0) {
    const placeholders = idsToDelete.map((_, idx) => `$${idx + 2}`).join(', ');
    await prisma.$executeRawUnsafe(
      `DELETE FROM app_activity_notifications WHERE user_id = $1 AND id IN (${placeholders})`,
      userId,
      ...idsToDelete
    );
  }
}

async function persistEventsToPostgres(prisma, userId, events) {
  await ensureActivityTable(prisma);

  // Remove excluded categories/entity types (searches, generic agents, Google Maps/Gemini/system errors, Gmail banners)
  await prisma.$executeRawUnsafe(
    `
      DELETE FROM app_activity_notifications
      WHERE user_id = $1
        AND (
          category NOT IN ('OUTREACH', 'FOLLOW_UP', 'LEAD')
          OR COALESCE(entity_type, '') NOT IN ('EMAIL_DRAFT', 'FOLLOW_UP', 'LEAD')
        )
    `,
    userId
  );

  // Supersede only older event states for the exact same entity_id (preserving read history on untouched records)
  await cleanupSupersededRows(prisma, userId, events);

  if (!events.length) return;

  const CHUNK_SIZE = 50;
  for (let i = 0; i < events.length; i += CHUNK_SIZE) {
    const chunk = events.slice(i, i + CHUNK_SIZE);
    const values = [];
    const placeholders = chunk.map((ev, idx) => {
      const base = idx * 13;
      values.push(
        makeEventId(userId, ev.eventKey),
        userId,
        ev.eventKey,
        ev.category,
        ev.status,
        ev.title,
        ev.description,
        ev.relatedName || null,
        ev.entityType || null,
        ev.entityId || null,
        ev.targetRoute,
        ev.meta ? JSON.stringify(ev.meta) : null,
        ev.occurredAt
      );
      return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9}, $${base + 10}, $${base + 11}, $${base + 12}::jsonb, $${base + 13})`;
    });

    await prisma.$executeRawUnsafe(
      `
        INSERT INTO app_activity_notifications (
          id, user_id, event_key, category, status, title, description,
          related_name, entity_type, entity_id, target_route, meta, occurred_at
        ) VALUES ${placeholders.join(', ')}
        ON CONFLICT (user_id, event_key) DO UPDATE SET
          category = EXCLUDED.category,
          status = EXCLUDED.status,
          title = EXCLUDED.title,
          description = EXCLUDED.description,
          related_name = EXCLUDED.related_name,
          target_route = EXCLUDED.target_route,
          meta = EXCLUDED.meta,
          occurred_at = EXCLUDED.occurred_at,
          updated_at = NOW()
      `,
      ...values
    );
  }
}

function mapDbRowToNotification(row) {
  let meta = row.meta || null;
  if (typeof meta === 'string') {
    try {
      meta = JSON.parse(meta);
    } catch {
      meta = null;
    }
  }

  return {
    id: row.id,
    eventKey: row.event_key,
    category: row.category,
    status: row.status,
    title: row.title,
    description: row.description,
    relatedName: row.related_name,
    entityType: row.entity_type,
    entityId: row.entity_id,
    targetRoute: row.target_route,
    meta,
    isRead: Boolean(row.is_read),
    readAt: row.read_at ? new Date(row.read_at).toISOString() : null,
    occurredAt: new Date(row.occurred_at).toISOString(),
  };
}

async function syncAndListActivities(userId, query = {}, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const now = deps.now ? new Date(deps.now) : new Date();

  const limit = Math.min(Math.max(Number(query.limit) || 10, 1), 100);
  const statusFilter = VALID_STATUSES.has(query.status) ? query.status : '';
  const categoryFilter = VALID_CATEGORIES.has(query.category) ? query.category : '';
  const unreadOnly = query.unreadOnly === true || query.unreadOnly === 'true';

  const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const canCountLeads = typeof prisma?.lead?.count === 'function';
  const canCountDrafts = typeof prisma?.emailDraft?.count === 'function';

  const [
    leads,
    drafts,
    followUps,
    totalLeadsCount,
    qualifiedLeadsCount,
    newLeadsCount,
    newlyQualifiedCount,
    totalDraftsCount,
    waitingDraftsCount,
    approvedDraftsCount,
    sentDraftsCount,
    failedDraftsCount,
  ] = await Promise.all([
    prisma.lead.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      take: 150,
      include: {
        business: {
          select: {
            id: true,
            name: true,
            city: true,
            phone: true,
            verifiedData: true,
            unverifiedData: true,
          },
        },
      },
    }),
    prisma.emailDraft.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      take: 40,
      include: {
        lead: {
          include: {
            business: { select: { name: true } },
          },
        },
        communicationHistories: {
          orderBy: { occurredAt: 'desc' },
          take: 5,
        },
      },
    }),
    prisma.followUp.findMany({
      where: { userId },
      orderBy: [{ dueAt: 'asc' }, { updatedAt: 'desc' }],
      take: 50,
      include: {
        lead: {
          include: {
            business: {
              select: {
                name: true,
                phone: true,
                verifiedData: true,
                unverifiedData: true,
              },
            },
          },
        },
      },
    }),
    canCountLeads ? prisma.lead.count({ where: { userId } }) : null,
    canCountLeads
      ? prisma.lead.count({ where: { userId, qualificationStatus: 'QUALIFIED' } })
      : null,
    canCountLeads ? prisma.lead.count({ where: { userId, crmStatus: 'NEW' } }) : null,
    canCountLeads
      ? prisma.lead.count({
          where: { userId, qualificationStatus: 'QUALIFIED', createdAt: { gte: since24h } },
        })
      : null,
    canCountDrafts ? prisma.emailDraft.count({ where: { userId } }) : null,
    canCountDrafts
      ? prisma.emailDraft.count({ where: { userId, status: 'DRAFT', approvedByUser: false } })
      : null,
    canCountDrafts
      ? prisma.emailDraft.count({
          where: { userId, OR: [{ status: 'APPROVED' }, { status: 'DRAFT', approvedByUser: true }] },
        })
      : null,
    canCountDrafts ? prisma.emailDraft.count({ where: { userId, status: 'SENT' } }) : null,
    canCountDrafts ? prisma.emailDraft.count({ where: { userId, status: 'FAILED' } }) : null,
  ]);

  const followUpEvents = buildFollowUpEvents(followUps || [], now);
  const emailDraftEvents = buildEmailDraftEvents(drafts || []);
  const qualifiedLeadEvents = buildQualifiedLeadEvents(leads || []);

  const followUpsBreakdown = { overdue: 0, dueSoonReminders: 0 };
  for (const ev of followUpEvents) {
    const cat = ev.meta?.followUpCategory;
    if (cat === 'OVERDUE') followUpsBreakdown.overdue += 1;
    else if (cat === 'REMINDER_DUE') followUpsBreakdown.dueSoonReminders += 1;
  }
  const pendingFollowUpsCount =
    followUpsBreakdown.overdue + followUpsBreakdown.dueSoonReminders;

  const summary = {
    emailUpdates: totalDraftsCount ?? emailDraftEvents.length,
    emailBreakdown: {
      waitingApproval:
        waitingDraftsCount ??
        emailDraftEvents.filter((e) => e.meta?.draftStatus === 'DRAFT').length,
      approved:
        approvedDraftsCount ??
        emailDraftEvents.filter((e) => e.meta?.draftStatus === 'APPROVED').length,
      sent:
        sentDraftsCount ??
        emailDraftEvents.filter((e) => e.meta?.draftStatus === 'SENT').length,
      failed:
        failedDraftsCount ??
        emailDraftEvents.filter((e) => e.status === 'FAILED').length,
    },
    qualifiedLeads: qualifiedLeadsCount ?? qualifiedLeadEvents.length,
    totalLeads: totalLeadsCount ?? (leads || []).length,
    newLeads:
      newLeadsCount ?? (leads || []).filter((l) => l.crmStatus === 'NEW').length,
    newlyQualified:
      newlyQualifiedCount ??
      (leads || []).filter(
        (l) => l.qualificationStatus === 'QUALIFIED' && new Date(l.createdAt) >= since24h
      ).length,
    pendingFollowUps: pendingFollowUpsCount,
    followUpsBreakdown,
  };

  const collectedEvents = [
    ...emailDraftEvents,
    ...followUpEvents,
    ...qualifiedLeadEvents,
  ];

  // Deduplicate by eventKey keeping the latest occurredAt
  const uniqueMap = new Map();
  for (const ev of collectedEvents) {
    const prev = uniqueMap.get(ev.eventKey);
    if (!prev || ev.occurredAt.getTime() > prev.occurredAt.getTime()) {
      uniqueMap.set(ev.eventKey, ev);
    }
  }
  const uniqueEvents = [...uniqueMap.values()];

  const hasRawDb =
    typeof prisma?.$queryRawUnsafe === 'function' &&
    typeof prisma?.$executeRawUnsafe === 'function';

  if (hasRawDb) {
    await persistEventsToPostgres(prisma, userId, uniqueEvents);

    const whereParts = [
      'user_id = $1',
      "category IN ('OUTREACH', 'FOLLOW_UP', 'LEAD')",
      "COALESCE(entity_type, '') IN ('EMAIL_DRAFT', 'FOLLOW_UP', 'LEAD')",
    ];
    const params = [userId];
    if (statusFilter) {
      params.push(statusFilter);
      whereParts.push(`status = $${params.length}`);
    }
    if (categoryFilter) {
      params.push(categoryFilter);
      whereParts.push(`category = $${params.length}`);
    }
    if (unreadOnly) {
      whereParts.push('is_read = FALSE');
    }

    const listParams = [...params, limit];
    const itemsRows = await prisma.$queryRawUnsafe(
      `
        SELECT id, event_key, category, status, title, description,
               related_name, entity_type, entity_id, target_route, meta,
               is_read, read_at, occurred_at
        FROM app_activity_notifications
        WHERE ${whereParts.join(' AND ')}
        ORDER BY occurred_at DESC, created_at DESC
        LIMIT $${listParams.length}
      `,
      ...listParams
    );

    const summaryRows = await prisma.$queryRawUnsafe(
      `
        SELECT category, status, is_read, COUNT(*)::int AS cnt
        FROM app_activity_notifications
        WHERE user_id = $1
          AND category IN ('OUTREACH', 'FOLLOW_UP', 'LEAD')
          AND COALESCE(entity_type, '') IN ('EMAIL_DRAFT', 'FOLLOW_UP', 'LEAD')
        GROUP BY category, status, is_read
      `,
      userId
    );

    const byStatus = { SUCCESS: 0, FAILED: 0, WARNING: 0, IN_PROGRESS: 0 };
    const byCategory = { OUTREACH: 0, FOLLOW_UP: 0, LEAD: 0 };
    const unreadByCategory = { OUTREACH: 0, FOLLOW_UP: 0, LEAD: 0 };
    let total = 0;
    let unreadCount = 0;
    for (const row of summaryRows || []) {
      const cnt = Number(row.cnt || 0);
      total += cnt;
      if (!row.is_read) {
        unreadCount += cnt;
        if (row.category in unreadByCategory) unreadByCategory[row.category] += cnt;
      }
      if (row.status in byStatus) byStatus[row.status] += cnt;
      if (row.category in byCategory) byCategory[row.category] += cnt;
    }

    return {
      items: (itemsRows || []).map(mapDbRowToNotification),
      counts: {
        total,
        unread: unreadCount,
        byStatus,
        byCategory,
        unreadByCategory,
      },
      summary,
    };
  }

  // Fallback for mocked-Prisma tests without raw SQL
  const sorted = uniqueEvents
    .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
    .map((ev) => ({
      ...ev,
      id: makeEventId(userId, ev.eventKey),
      isRead: false,
      readAt: null,
      occurredAt: ev.occurredAt.toISOString(),
    }));

  const byStatus = { SUCCESS: 0, FAILED: 0, WARNING: 0, IN_PROGRESS: 0 };
  const byCategory = { OUTREACH: 0, FOLLOW_UP: 0, LEAD: 0 };
  for (const item of sorted) {
    if (item.status in byStatus) byStatus[item.status] += 1;
    if (item.category in byCategory) byCategory[item.category] += 1;
  }

  const filtered = sorted.filter((item) => {
    if (statusFilter && item.status !== statusFilter) return false;
    if (categoryFilter && item.category !== categoryFilter) return false;
    if (unreadOnly && item.isRead) return false;
    return true;
  });

  return {
    items: filtered.slice(0, limit),
    counts: {
      total: sorted.length,
      unread: sorted.length,
      byStatus,
      byCategory,
    },
    summary,
  };
}

async function getUnreadBreakdown(prisma, userId) {
  const rows = await prisma.$queryRawUnsafe(
    `
      SELECT category, COUNT(*)::int AS cnt
      FROM app_activity_notifications
      WHERE user_id = $1
        AND is_read = FALSE
        AND category IN ('OUTREACH', 'FOLLOW_UP', 'LEAD')
        AND COALESCE(entity_type, '') IN ('EMAIL_DRAFT', 'FOLLOW_UP', 'LEAD')
      GROUP BY category
    `,
    userId
  );
  const unreadByCategory = { OUTREACH: 0, FOLLOW_UP: 0, LEAD: 0 };
  let unreadCount = 0;
  for (const row of rows || []) {
    const cnt = Number(row.cnt || 0);
    unreadCount += cnt;
    if (row.category in unreadByCategory) {
      unreadByCategory[row.category] = cnt;
    }
  }
  return { unreadCount, unreadByCategory };
}

async function markActivityRead(userId, notificationId, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  await ensureActivityTable(prisma);

  const updated = await prisma.$queryRawUnsafe(
    `
      UPDATE app_activity_notifications
      SET is_read = TRUE, read_at = COALESCE(read_at, NOW()), updated_at = NOW()
      WHERE id = $1 AND user_id = $2
      RETURNING id, event_key, category, status, title, description,
                related_name, entity_type, entity_id, target_route, meta,
                is_read, read_at, occurred_at
    `,
    notificationId,
    userId
  );

  if (!updated || updated.length === 0) {
    throw new AppError('Activity notification not found', 404, 'ACTIVITY_NOT_FOUND');
  }

  const { unreadCount, unreadByCategory } = await getUnreadBreakdown(prisma, userId);

  return {
    ...mapDbRowToNotification(updated[0]),
    unreadCount,
    unreadByCategory,
  };
}

async function markAllActivitiesRead(userId, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  await ensureActivityTable(prisma);

  const categoryFilter = VALID_CATEGORIES.has(deps.category) ? deps.category : '';
  const result = categoryFilter
    ? await prisma.$executeRawUnsafe(
        `
          UPDATE app_activity_notifications
          SET is_read = TRUE, read_at = COALESCE(read_at, NOW()), updated_at = NOW()
          WHERE user_id = $1
            AND is_read = FALSE
            AND category = $2
            AND COALESCE(entity_type, '') IN ('EMAIL_DRAFT', 'FOLLOW_UP', 'LEAD')
        `,
        userId,
        categoryFilter
      )
    : await prisma.$executeRawUnsafe(
        `
          UPDATE app_activity_notifications
          SET is_read = TRUE, read_at = COALESCE(read_at, NOW()), updated_at = NOW()
          WHERE user_id = $1
            AND is_read = FALSE
            AND category IN ('OUTREACH', 'FOLLOW_UP', 'LEAD')
            AND COALESCE(entity_type, '') IN ('EMAIL_DRAFT', 'FOLLOW_UP', 'LEAD')
        `,
        userId
      );

  const { unreadCount, unreadByCategory } = await getUnreadBreakdown(prisma, userId);

  return { markedCount: Number(result || 0), unreadCount, unreadByCategory };
}

module.exports = {
  syncAndListActivities,
  markActivityRead,
  markAllActivitiesRead,
  buildEmailDraftEvents,
  buildFollowUpEvents,
  buildQualifiedLeadEvents,
  classifyFollowUp,
  formatFollowUpRemainingText,
};
