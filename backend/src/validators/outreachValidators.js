const { z } = require('zod');

const generateOutreachSchema = z.object({
  leadId: z.string().trim().min(1, 'leadId is required'),
  draftId: z.string().trim().min(1).optional(),
  tone: z.enum(['consultative', 'friendly', 'direct']).optional().default('consultative'),
  customInstructions: z.string().trim().max(400).optional(),
  async: z.boolean().optional().default(false),
});

const listDraftsQuerySchema = z.object({
  leadId: z.string().trim().min(1).optional(),
  status: z.enum(['DRAFT', 'APPROVED', 'SENT', 'FAILED']).optional(),
  search: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

const updateDraftSchema = z
  .object({
    subject: z.string().trim().min(3, 'Subject must be at least 3 characters').max(200).optional(),
    body: z.string().trim().min(10, 'Email body must be at least 10 characters').max(10000).optional(),
    approvedByUser: z.boolean().optional(),
    saveToGmail: z.boolean().optional(),
    recipientEmail: z.string().trim().email('Valid recipientEmail is required').optional().or(z.literal('')),
  })
  .refine(
    (data) =>
      data.subject !== undefined ||
      data.body !== undefined ||
      data.approvedByUser !== undefined ||
      data.recipientEmail !== undefined ||
      data.saveToGmail === true,
    { message: 'Provide at least one field to update' }
  );

const validateRecipientSchema = z.object({
  recipientEmail: z.string().trim().min(1, 'Recipient email address is required').max(320),
  checkDeliverability: z.boolean().optional().default(true),
});

const sendDraftSchema = z.object({
  recipientEmail: z.string().trim().email('A valid recipient email address is required'),
  approveSend: z.boolean().refine((val) => val === true, {
    message: 'Explicit user confirmation (approveSend: true) is required before sending an email.',
  }),
});

module.exports = {
  generateOutreachSchema,
  listDraftsQuerySchema,
  updateDraftSchema,
  validateRecipientSchema,
  sendDraftSchema,
};
