const { z } = require('zod');

const ALLOWED_TARGET_CRITERIA = [
  'NO_WEBSITE',
  'INACCESSIBLE_WEBSITE',
  'WEBSITE_ERRORS',
  'MISSING_FEATURES',
];

const createSearchJobSchema = z
  .object({
    category: z
      .string()
      .trim()
      .min(2, 'Business category must be at least 2 characters')
      .max(100, 'Business category must not exceed 100 characters'),
    customKeyword: z
      .string()
      .trim()
      .max(100, 'Custom keyword must not exceed 100 characters')
      .optional(),
    city: z.string().trim().max(100, 'City must not exceed 100 characters').optional(),
    area: z.string().trim().max(100, 'Area must not exceed 100 characters').optional(),
    location: z
      .string()
      .trim()
      .max(150, 'Location must not exceed 150 characters')
      .optional(),
    hasWebsite: z.enum(['all', 'true', 'false']).optional().default('all'),
    maxBusinesses: z.coerce
      .number()
      .int('Maximum businesses must be an integer')
      .min(1, 'Maximum businesses must be at least 1')
      .max(100, 'Maximum businesses cannot exceed 100 per job')
      .default(20),
    targetCriteria: z
      .array(z.enum(ALLOWED_TARGET_CRITERIA))
      .min(1, 'Select at least one target criterion')
      .default(['NO_WEBSITE', 'INACCESSIBLE_WEBSITE', 'WEBSITE_ERRORS', 'MISSING_FEATURES']),
  })
  .superRefine((data, ctx) => {
    const hasLocation = Boolean(data.location && data.location.trim().length >= 2);
    const hasCity = Boolean(data.city && data.city.trim().length >= 2);
    if (!hasLocation && !hasCity) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['location'],
        message: 'City or location must be at least 2 characters',
      });
    }
  });

const listSearchJobsQuerySchema = z.object({
  status: z
    .enum(['PENDING', 'DISCOVERING', 'PROCESSING', 'COMPLETED', 'FAILED', 'PARTIAL'])
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const listBusinessesQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  category: z.string().trim().max(100).optional(),
  city: z.string().trim().max(100).optional(),
  searchJobId: z.string().trim().optional(),
  processingStatus: z
    .enum(['DISCOVERED', 'COLLECTED', 'ANALYZED', 'QUALIFIED', 'FAILED'])
    .optional(),
  hasWebsite: z.enum(['true', 'false']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

module.exports = {
  ALLOWED_TARGET_CRITERIA,
  createSearchJobSchema,
  listSearchJobsQuerySchema,
  listBusinessesQuerySchema,
};
