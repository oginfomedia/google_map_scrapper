const { z } = require('zod');

const CRM_STATUS_VALUES = [
  'NEW',
  'QUALIFIED',
  'CONTACTED',
  'INTERESTED',
  'NOT_INTERESTED',
  'CONVERTED',
  'LOST',
];

const PRIORITY_VALUES = ['HIGH', 'MEDIUM', 'LOW'];
const QUALIFICATION_STATUS_VALUES = ['QUALIFIED', 'NOT_QUALIFIED', 'NEEDS_REVIEW'];
const WEBSITE_STATUS_VALUES = [
  'NO_WEBSITE',
  'ACCESSIBLE',
  'NOT_ACCESSIBLE',
  'ERROR',
  'TIMEOUT',
  'INVALID_URL',
  'ROBOTS_BLOCKED',
];

const listLeadsQuerySchema = z.object({
  search: z.string().trim().max(150).optional(),
  category: z.string().trim().max(100).optional(),
  location: z.string().trim().max(120).optional(),
  minScore: z.coerce.number().int().min(0).max(100).optional(),
  maxScore: z.coerce.number().int().min(0).max(100).optional(),
  priority: z.enum(PRIORITY_VALUES).optional(),
  websiteStatus: z.enum(WEBSITE_STATUS_VALUES).optional(),
  qualificationStatus: z.enum(QUALIFICATION_STATUS_VALUES).optional(),
  crmStatus: z.enum(CRM_STATUS_VALUES).optional(),
  sortBy: z.enum(['leadScore', 'createdAt', 'updatedAt', 'name']).default('leadScore'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

const updateLeadSchema = z
  .object({
    crmStatus: z.enum(CRM_STATUS_VALUES).optional(),
    priority: z.enum(PRIORITY_VALUES).optional(),
    qualificationStatus: z.enum(QUALIFICATION_STATUS_VALUES).optional(),
    leadScore: z.coerce.number().int().min(0).max(100).optional(),
    notes: z.string().trim().max(2000).nullable().optional(),
    businessUpdates: z
      .object({
        name: z.string().trim().min(1).max(200).optional(),
        phone: z.string().trim().max(40).nullable().optional(),
        websiteUrl: z.string().trim().max(500).nullable().optional(),
        city: z.string().trim().max(120).nullable().optional(),
        address: z.string().trim().max(300).nullable().optional(),
      })
      .optional(),
  })
  .refine(
    (data) =>
      data.crmStatus !== undefined ||
      data.priority !== undefined ||
      data.qualificationStatus !== undefined ||
      data.leadScore !== undefined ||
      data.notes !== undefined ||
      data.businessUpdates !== undefined,
    { message: 'At least one field must be provided to update the lead' }
  );

module.exports = {
  CRM_STATUS_VALUES,
  PRIORITY_VALUES,
  QUALIFICATION_STATUS_VALUES,
  WEBSITE_STATUS_VALUES,
  listLeadsQuerySchema,
  updateLeadSchema,
};
