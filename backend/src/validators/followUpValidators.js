const { z } = require('zod');

const createFollowUpSchema = z.object({
  leadId: z.string().trim().min(1, 'leadId is required'),
  dueAt: z
    .string()
    .trim()
    .refine((val) => !Number.isNaN(Date.parse(val)), 'Valid follow-up date and time is required'),
  notes: z.string().trim().min(1, 'Follow-up notes are required').max(2000),
});

const listFollowUpsQuerySchema = z.object({
  filter: z.enum(['all', 'upcoming', 'overdue', 'completed', 'pending']).optional().default('all'),
  leadId: z.string().trim().min(1).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

const updateFollowUpSchema = z
  .object({
    dueAt: z
      .string()
      .trim()
      .refine((val) => !Number.isNaN(Date.parse(val)), 'Valid follow-up date and time is required')
      .optional(),
    notes: z.string().trim().min(1).max(2000).optional(),
    status: z.enum(['PENDING', 'COMPLETED', 'OVERDUE']).optional(),
  })
  .refine(
    (data) => data.dueAt !== undefined || data.notes !== undefined || data.status !== undefined,
    { message: 'Provide dueAt, notes, or status to update' }
  );

module.exports = {
  createFollowUpSchema,
  listFollowUpsQuerySchema,
  updateFollowUpSchema,
};
