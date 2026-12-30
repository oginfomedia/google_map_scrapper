const dns = require('dns').promises;
const axios = require('axios');
const { prisma: defaultPrisma } = require('../config/prisma');
const defaultAiClient = require('./aiEngineClient');
const defaultGmailService = require('./gmailService');
const defaultQueues = require('../queues');
const defaultRedisConfig = require('../config/redis');
const logger = require('../config/logger');
const AppError = require('../utils/AppError');

function extractWebsiteProblems(analysis) {
  if (!analysis) return [];
  const problems = [];
  if (analysis.websiteStatus === 'NO_WEBSITE') {
    problems.push('No accessible business website');
  } else if (analysis.websiteStatus !== 'ACCESSIBLE') {
    problems.push(`Website status: ${analysis.websiteStatus}`);
  }
  if (analysis.httpStatus && analysis.httpStatus >= 400) {
    problems.push(`HTTP error ${analysis.httpStatus}`);
  }
  if (analysis.sslValid === false) {
    problems.push('SSL certificate invalid or missing');
  }
  if (analysis.isMobileFriendly === false) {
    problems.push('Not mobile-friendly');
  }
  if (analysis.errorDetails) {
    problems.push(analysis.errorDetails);
  }
  return problems;
}

async function generateOutreachDraft(userId, payload, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const aiClient = deps.aiClient || defaultAiClient;

  const lead = await prisma.lead.findFirst({
    where: { id: payload.leadId, userId },
    include: {
      business: {
        include: { websiteAnalysis: true },
      },
      opportunities: true,
    },
  });

  if (!lead) {
    throw new AppError('Lead not found for outreach generation', 404, 'LEAD_NOT_FOUND');
  }

  let existingDraft = null;
  if (payload.draftId) {
    existingDraft = await prisma.emailDraft.findFirst({
      where: { id: payload.draftId, userId, leadId: lead.id },
    });
    if (!existingDraft) {
      throw new AppError('Email draft not found for regeneration', 404, 'DRAFT_NOT_FOUND');
    }
    if (existingDraft.status === 'SENT') {
      throw new AppError('Cannot regenerate an email draft that has already been sent', 400, 'DRAFT_ALREADY_SENT');
    }
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { fullName: true, companyName: true },
  });

  const business = lead.business || {};
  const analysis = business.websiteAnalysis;
  const featureStatus = analysis?.featureStatus || {};
  const location = business.city || business.address || '';

  const startedAt = new Date();
  const aiResult = await aiClient.generateOutreach({
    businessName: business.name,
    category: business.category,
    location,
    websiteUrl: business.websiteUrl || null,
    websiteStatus: analysis?.websiteStatus || (business.websiteUrl ? 'ACCESSIBLE' : 'NO_WEBSITE'),
    websiteProblems: extractWebsiteProblems(analysis),
    missingFeatures: Array.isArray(featureStatus.missingFeatures) ? featureStatus.missingFeatures : [],
    identifiedOpportunities: (lead.opportunities || []).map((opp) => opp.title),
    senderName: user?.fullName || null,
    senderCompany: user?.companyName || null,
    tone: payload.tone || 'consultative',
    customInstructions: payload.customInstructions || null,
  });

  const draft = existingDraft
    ? await prisma.emailDraft.update({
        where: { id: existingDraft.id },
        data: {
          subject: aiResult.subject,
          body: aiResult.body,
          status: 'DRAFT',
          approvedByUser: false,
          errorMessage: null,
        },
        include: {
          lead: {
            include: {
              business: {
                select: { id: true, name: true, category: true, city: true, websiteUrl: true, phone: true },
              },
            },
          },
        },
      })
    : await prisma.emailDraft.create({
        data: {
          userId,
          leadId: lead.id,
          subject: aiResult.subject,
          body: aiResult.body,
          status: 'DRAFT',
          approvedByUser: false,
        },
        include: {
          lead: {
            include: {
              business: {
                select: { id: true, name: true, category: true, city: true, websiteUrl: true, phone: true },
              },
            },
          },
        },
      });

  if (lead.searchJobId && typeof prisma.workflowExecution?.create === 'function') {
    await prisma.workflowExecution.create({
      data: {
        userId,
        searchJobId: lead.searchJobId,
        businessId: lead.businessId,
        stage: 'EMAIL_DRAFT',
        status: 'COMPLETED',
        tokenUsage: aiResult.tokenUsage || undefined,
        startedAt,
        completedAt: new Date(),
      },
    });
  }

  if (typeof prisma.communicationHistory?.create === 'function') {
    await prisma.communicationHistory.create({
      data: {
        userId,
        leadId: lead.id,
        emailDraftId: draft.id,
        channel: 'EMAIL',
        direction: 'INTERNAL',
        summary: `${existingDraft ? 'Regenerated' : 'Generated'} AI outreach draft: ${draft.subject}`,
      },
    });
  }

  logger.info('Generated outreach email draft', {
    userId,
    leadId: lead.id,
    draftId: draft.id,
    regenerated: Boolean(existingDraft),
    tokenUsage: aiResult.tokenUsage || null,
  });

  return {
    draft,
    sections: {
      businessSpecificIntro: aiResult.businessSpecificIntro,
      identifiedOpportunity: aiResult.identifiedOpportunity,
      suggestedDigitalSolution: aiResult.suggestedDigitalSolution,
      professionalClosing: aiResult.professionalClosing,
    },
    tokenUsage: aiResult.tokenUsage || null,
  };
}

async function enqueueOutreachGeneration(userId, payload, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const getQueue = deps.getQueue || defaultQueues.getQueue;
  const checkRedisHealth = deps.checkRedisHealth || defaultRedisConfig.checkRedisHealth;

  const lead = await prisma.lead.findFirst({
    where: { id: payload.leadId, userId },
    select: { id: true, searchJobId: true, businessId: true },
  });
  if (!lead) {
    throw new AppError('Lead not found', 404, 'LEAD_NOT_FOUND');
  }

  const redisStatus = await checkRedisHealth();
  if (redisStatus.status !== 'connected') {
    throw new AppError('Redis queue is unavailable for async draft generation.', 503, 'REDIS_UNAVAILABLE');
  }

  const queue = getQueue(defaultQueues.QUEUE_NAMES.EMAIL_DRAFT_GENERATION);
  const bullJob = await queue.add(
    'generate-outreach-draft',
    { userId, payload },
    { jobId: `outreach_${lead.id}_${Date.now()}` }
  );

  return { queued: true, bullJobId: String(bullJob.id || ''), leadId: lead.id };
}

async function listEmailDrafts(userId, query = {}, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const { leadId, status, search, page = 1, limit = 25 } = query;

  const where = {
    userId,
    ...(leadId ? { leadId } : {}),
    ...(status ? { status } : {}),
    ...(search
      ? {
          OR: [
            { subject: { contains: search, mode: 'insensitive' } },
            { body: { contains: search, mode: 'insensitive' } },
            { lead: { business: { name: { contains: search, mode: 'insensitive' } } } },
          ],
        }
      : {}),
  };

  const [items, total] = await Promise.all([
    prisma.emailDraft.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        lead: {
          include: {
            business: {
              select: {
                id: true,
                name: true,
                category: true,
                city: true,
                address: true,
                phone: true,
                websiteUrl: true,
                websiteAnalysis: {
                  select: { websiteStatus: true },
                },
              },
            },
            opportunities: {
              select: { id: true, title: true, severity: true },
            },
          },
        },
      },
    }),
    prisma.emailDraft.count({ where }),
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

const EMAIL_SYNTAX_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const IGNORED_EMAIL_DOMAINS = new Set([
  'example.com',
  'domain.com',
  'email.com',
  'sentry.io',
  'wixpress.com',
  'w3.org',
  'schema.org',
]);

let ensureRecipientTablePromise = null;

async function ensureRecipientTable(prisma) {
  if (typeof prisma?.$executeRawUnsafe !== 'function') {
    return false;
  }
  if (!ensureRecipientTablePromise) {
    ensureRecipientTablePromise = (async () => {
      await prisma.$executeRawUnsafe(`
        CREATE TABLE IF NOT EXISTS outreach_recipient_emails (
          draft_id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          recipient_email TEXT NOT NULL,
          format_valid BOOLEAN NOT NULL,
          domain_mx_valid BOOLEAN,
          verification_status TEXT NOT NULL,
          verification_source TEXT NOT NULL,
          verification_note TEXT,
          checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      return true;
    })().catch((err) => {
      ensureRecipientTablePromise = null;
      throw err;
    });
  }
  return ensureRecipientTablePromise;
}

async function resolveMxWithTimeout(domain, timeoutMs = 2500) {
  let timer;
  try {
    const records = await Promise.race([
      dns.resolveMx(domain),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('DNS_TIMEOUT')), timeoutMs);
      }),
    ]);
    clearTimeout(timer);
    return Array.isArray(records) && records.some((r) => Boolean(r?.exchange && r.exchange.trim()));
  } catch (err) {
    clearTimeout(timer);
    if (err.message === 'DNS_TIMEOUT') {
      return null;
    }
    if (['ENOTFOUND', 'ENODATA', 'ENOTIMP', 'ESERVFAIL'].includes(err.code)) {
      return false;
    }
    return null;
  }
}

async function checkEmailFormatAndMx(rawEmail, { checkDeliverability = true } = {}) {
  const email = String(rawEmail || '').trim();
  const formatValid = EMAIL_SYNTAX_REGEX.test(email);
  if (!formatValid) {
    return {
      email,
      formatValid: false,
      domainMxValid: false,
      mailboxVerified: false,
      verificationStatus: 'INVALID_FORMAT',
      verificationNote: 'Invalid email format. Enter an address like owner@business.com.',
    };
  }

  const domain = email.split('@')[1]?.toLowerCase() || '';
  let domainMxValid = null;
  if (checkDeliverability && domain) {
    domainMxValid = await resolveMxWithTimeout(domain);
  }

  if (domainMxValid === false) {
    return {
      email,
      formatValid: true,
      domainMxValid: false,
      mailboxVerified: false,
      verificationStatus: 'DOMAIN_UNREACHABLE',
      verificationNote: `Valid syntax, but "${domain}" has no valid MX mail records to receive email.`,
    };
  }

  if (domainMxValid === true) {
    return {
      email,
      formatValid: true,
      domainMxValid: true,
      mailboxVerified: false,
      verificationStatus: 'DOMAIN_MX_VERIFIED',
      verificationNote:
        'Valid format and mail server (MX) found. Mailbox deliverability is not independently verified.',
    };
  }

  return {
    email,
    formatValid: true,
    domainMxValid: null,
    mailboxVerified: false,
    verificationStatus: 'FORMAT_VALID_UNVERIFIED',
    verificationNote:
      'Valid email format only — domain MX / mailbox deliverability has not been verified.',
  };
}

function extractEmailsFromHtml(html) {
  const found = [];
  const seen = new Set();
  const addCandidate = (raw) => {
    const clean = String(raw || '')
      .replace(/^mailto:/i, '')
      .split('?')[0]
      .trim()
      .toLowerCase();
    if (!EMAIL_SYNTAX_REGEX.test(clean)) return;
    if (/\.(png|jpg|jpeg|gif|svg|webp|css|js|ico)$/i.test(clean)) return;
    const domain = clean.split('@')[1] || '';
    if (IGNORED_EMAIL_DOMAINS.has(domain)) return;
    if (!seen.has(clean)) {
      seen.add(clean);
      found.push(clean);
    }
  };

  const mailtoMatches = String(html || '').match(/mailto:([^\s"'<>?]+)/gi) || [];
  for (const m of mailtoMatches) addCandidate(m);

  const textMatches =
    String(html || '').match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || [];
  for (const m of textMatches) addCandidate(m);

  return found.slice(0, 5);
}

async function discoverBusinessEmail(business, prisma) {
  if (!business) {
    return { discoveredEmail: null, discoveredSource: null };
  }

  const verifiedEmail = business.verifiedData?.email || business.unverifiedData?.email;
  if (verifiedEmail && EMAIL_SYNTAX_REGEX.test(String(verifiedEmail).trim())) {
    return {
      discoveredEmail: String(verifiedEmail).trim(),
      discoveredSource: 'GOOGLE_PLACES',
    };
  }

  const analysis = business.websiteAnalysis;
  const featureStatus =
    analysis?.featureStatus && typeof analysis.featureStatus === 'object'
      ? analysis.featureStatus
      : {};

  if (Array.isArray(featureStatus.extractedEmails) && featureStatus.extractedEmails.length > 0) {
    return {
      discoveredEmail: featureStatus.extractedEmails[0],
      discoveredSource: 'WEBSITE_CONTACT',
    };
  }

  if (
    business.websiteUrl &&
    analysis?.websiteStatus === 'ACCESSIBLE' &&
    featureStatus.emailChecked !== true
  ) {
    let extractedEmails = [];
    try {
      const resp = await axios.get(business.websiteUrl, {
        timeout: 2500,
        maxContentLength: 300000,
        headers: { 'User-Agent': 'MapLeadAI-EmailFinder/1.0' },
        validateStatus: (s) => s >= 200 && s < 400,
      });
      if (typeof resp.data === 'string') {
        extractedEmails = extractEmailsFromHtml(resp.data);
      }
    } catch {
      extractedEmails = [];
    }

    if (analysis?.id && typeof prisma?.websiteAnalysis?.update === 'function') {
      await prisma.websiteAnalysis
        .update({
          where: { id: analysis.id },
          data: {
            featureStatus: {
              ...featureStatus,
              extractedEmails,
              emailChecked: true,
            },
          },
        })
        .catch(() => {});
    }

    if (extractedEmails.length > 0) {
      return {
        discoveredEmail: extractedEmails[0],
        discoveredSource: 'WEBSITE_CONTACT',
      };
    }
  }

  return { discoveredEmail: null, discoveredSource: null };
}

async function getSavedRecipientRow(prisma, userId, draftId) {
  if (typeof prisma?.$queryRawUnsafe !== 'function') {
    return null;
  }
  await ensureRecipientTable(prisma);
  const rows = await prisma.$queryRawUnsafe(
    `
      SELECT draft_id, recipient_email, format_valid, domain_mx_valid,
             verification_status, verification_source, verification_note, checked_at
      FROM outreach_recipient_emails
      WHERE draft_id = $1 AND user_id = $2
      LIMIT 1
    `,
    draftId,
    userId
  );
  return rows?.[0] || null;
}

async function saveAndValidateRecipientEmail(userId, draftId, payload, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;

  const existing = await prisma.emailDraft.findFirst({
    where: { id: draftId, userId },
    include: {
      lead: {
        include: {
          business: {
            include: { websiteAnalysis: true },
          },
        },
      },
    },
  });

  if (!existing) {
    throw new AppError('Email draft not found', 404, 'DRAFT_NOT_FOUND');
  }

  const check = await checkEmailFormatAndMx(payload.recipientEmail, {
    checkDeliverability: payload.checkDeliverability !== false,
  });

  if (typeof prisma?.$executeRawUnsafe === 'function') {
    await ensureRecipientTable(prisma);
    await prisma.$executeRawUnsafe(
      `
        INSERT INTO outreach_recipient_emails (
          draft_id, user_id, recipient_email, format_valid, domain_mx_valid,
          verification_status, verification_source, verification_note, checked_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW())
        ON CONFLICT (draft_id) DO UPDATE SET
          recipient_email = EXCLUDED.recipient_email,
          format_valid = EXCLUDED.format_valid,
          domain_mx_valid = EXCLUDED.domain_mx_valid,
          verification_status = EXCLUDED.verification_status,
          verification_source = EXCLUDED.verification_source,
          verification_note = EXCLUDED.verification_note,
          checked_at = NOW(),
          updated_at = NOW()
      `,
      draftId,
      userId,
      check.email,
      check.formatValid,
      check.domainMxValid,
      check.verificationStatus,
      'MANUAL',
      check.verificationNote
    );
  }

  const discovered = await discoverBusinessEmail(existing.lead?.business, prisma);

  return {
    savedRecipientEmail: check.email,
    discoveredEmail: discovered.discoveredEmail,
    discoveredSource: discovered.discoveredSource,
    formatValid: check.formatValid,
    domainMxValid: check.domainMxValid,
    mailboxVerified: false,
    verificationStatus: check.verificationStatus,
    verificationSource: 'MANUAL',
    verificationNote: check.verificationNote,
    checkedAt: new Date().toISOString(),
  };
}

async function getEmailDraftById(userId, draftId, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;

  const draft = await prisma.emailDraft.findFirst({
    where: { id: draftId, userId },
    include: {
      lead: {
        include: {
          business: {
            include: { websiteAnalysis: true },
          },
          opportunities: true,
        },
      },
      communicationHistories: {
        orderBy: { occurredAt: 'desc' },
      },
    },
  });

  if (!draft) {
    throw new AppError('Email draft not found', 404, 'DRAFT_NOT_FOUND');
  }

  const [savedRow, discovered] = await Promise.all([
    getSavedRecipientRow(prisma, userId, draft.id).catch(() => null),
    discoverBusinessEmail(draft.lead?.business, prisma).catch(() => ({
      discoveredEmail: null,
      discoveredSource: null,
    })),
  ]);

  let recipientInfo;
  if (savedRow) {
    recipientInfo = {
      savedRecipientEmail: savedRow.recipient_email,
      discoveredEmail: discovered.discoveredEmail,
      discoveredSource: discovered.discoveredSource,
      formatValid: Boolean(savedRow.format_valid),
      domainMxValid:
        savedRow.domain_mx_valid === null || savedRow.domain_mx_valid === undefined
          ? null
          : Boolean(savedRow.domain_mx_valid),
      mailboxVerified: false,
      verificationStatus: savedRow.verification_status,
      verificationSource: savedRow.verification_source,
      verificationNote: savedRow.verification_note,
      checkedAt: savedRow.checked_at ? new Date(savedRow.checked_at).toISOString() : null,
    };
  } else if (discovered.discoveredEmail) {
    recipientInfo = {
      savedRecipientEmail: null,
      discoveredEmail: discovered.discoveredEmail,
      discoveredSource: discovered.discoveredSource,
      formatValid: EMAIL_SYNTAX_REGEX.test(discovered.discoveredEmail),
      domainMxValid: null,
      mailboxVerified: false,
      verificationStatus: 'FORMAT_VALID_UNVERIFIED',
      verificationSource: discovered.discoveredSource,
      verificationNote:
        'Auto-retrieved from business website contact info. Validate domain MX and confirm before sending.',
      checkedAt: null,
    };
  } else {
    recipientInfo = {
      savedRecipientEmail: null,
      discoveredEmail: null,
      discoveredSource: null,
      formatValid: false,
      domainMxValid: null,
      mailboxVerified: false,
      verificationStatus: 'MISSING',
      verificationSource: null,
      verificationNote:
        'No public business email found on Google Maps or website. Enter recipient email manually.',
      checkedAt: null,
    };
  }

  return {
    ...draft,
    recipientInfo,
  };
}

async function updateEmailDraft(userId, draftId, updates, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const gmailService = deps.gmailService || defaultGmailService;

  const existing = await prisma.emailDraft.findFirst({
    where: { id: draftId, userId },
  });

  if (!existing) {
    throw new AppError('Email draft not found', 404, 'DRAFT_NOT_FOUND');
  }

  if (existing.status === 'SENT') {
    throw new AppError('Sent email drafts cannot be edited', 400, 'DRAFT_ALREADY_SENT');
  }

  const nextSubject = updates.subject !== undefined ? updates.subject : existing.subject;
  const nextBody = updates.body !== undefined ? updates.body : existing.body;
  const nextData = {
    subject: nextSubject,
    body: nextBody,
  };

  if (updates.approvedByUser !== undefined) {
    nextData.approvedByUser = updates.approvedByUser;
    if (updates.approvedByUser) {
      nextData.status = 'APPROVED';
    } else if (existing.status === 'APPROVED') {
      nextData.status = 'DRAFT';
    }
  }

  if (updates.saveToGmail) {
    if (!updates.recipientEmail) {
      throw new AppError(
        'Recipient email address is required to save a draft to Gmail.',
        400,
        'RECIPIENT_EMAIL_REQUIRED'
      );
    }
    const { gmailDraftId } = await gmailService.createGmailDraft(
      userId,
      {
        to: updates.recipientEmail,
        subject: nextSubject,
        body: nextBody,
      },
      deps
    );
    nextData.gmailDraftId = gmailDraftId;
    nextData.errorMessage = null;
  }

  const updated = await prisma.emailDraft.update({
    where: { id: existing.id },
    data: nextData,
    include: {
      lead: {
        include: {
          business: {
            select: { id: true, name: true, category: true, city: true, websiteUrl: true, phone: true },
          },
          opportunities: true,
        },
      },
    },
  });

  if (updates.recipientEmail && updates.recipientEmail.trim()) {
    await saveAndValidateRecipientEmail(
      userId,
      existing.id,
      { recipientEmail: updates.recipientEmail.trim(), checkDeliverability: true },
      deps
    ).catch(() => {});
  }

  return updated;
}

async function sendEmailDraft(userId, draftId, payload, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const gmailService = deps.gmailService || defaultGmailService;

  if (payload?.approveSend !== true) {
    throw new AppError(
      'Explicit user approval (approveSend: true) is required before sending any email.',
      400,
      'EXPLICIT_APPROVAL_REQUIRED'
    );
  }

  const draft = await prisma.emailDraft.findFirst({
    where: { id: draftId, userId },
    include: { lead: true },
  });

  if (!draft) {
    throw new AppError('Email draft not found', 404, 'DRAFT_NOT_FOUND');
  }

  if (draft.status === 'SENT') {
    throw new AppError('This email draft has already been sent', 400, 'DRAFT_ALREADY_SENT');
  }

  try {
    const sendResult = await gmailService.sendGmailMessage(
      userId,
      {
        to: payload.recipientEmail,
        subject: draft.subject,
        body: draft.body,
      },
      deps
    );

    const sentAt = new Date();
    const updatedDraft = await prisma.emailDraft.update({
      where: { id: draft.id },
      data: {
        status: 'SENT',
        approvedByUser: true,
        gmailMessageId: sendResult.gmailMessageId,
        sentAt,
        errorMessage: null,
      },
      include: {
        lead: {
          include: {
            business: {
              select: { id: true, name: true, category: true, city: true, websiteUrl: true, phone: true },
            },
          },
        },
      },
    });

    if (draft.lead && ['NEW', 'QUALIFIED'].includes(draft.lead.crmStatus)) {
      await prisma.lead.update({
        where: { id: draft.leadId },
        data: { crmStatus: 'CONTACTED' },
      });
    }

    if (typeof prisma.communicationHistory?.create === 'function') {
      await prisma.communicationHistory.create({
        data: {
          userId,
          leadId: draft.leadId,
          emailDraftId: draft.id,
          channel: 'EMAIL',
          direction: 'OUTBOUND',
          summary: `Sent approved outreach email to ${payload.recipientEmail}: ${draft.subject} (Gmail ID: ${sendResult.gmailMessageId})`,
          occurredAt: sentAt,
        },
      });
    }

    return {
      draft: updatedDraft,
      gmailMessageId: sendResult.gmailMessageId,
      sentAt,
    };
  } catch (error) {
    await prisma.emailDraft.update({
      where: { id: draft.id },
      data: {
        status: 'FAILED',
        errorMessage: error.message,
      },
    });
    throw error;
  }
}

module.exports = {
  generateOutreachDraft,
  enqueueOutreachGeneration,
  listEmailDrafts,
  getEmailDraftById,
  updateEmailDraft,
  saveAndValidateRecipientEmail,
  checkEmailFormatAndMx,
  discoverBusinessEmail,
  sendEmailDraft,
};
