const { z } = require('zod');

const registerSchema = z.object({
  email: z.string().trim().email('Valid email address is required').max(255),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters long')
    .max(128, 'Password must not exceed 128 characters'),
  fullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters')
    .max(100, 'Full name must not exceed 100 characters'),
  companyName: z
    .string()
    .trim()
    .max(120, 'Company name must not exceed 120 characters')
    .optional(),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email address is required'),
  password: z.string().min(1, 'Password is required'),
});

const updateProfileSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters')
      .max(100, 'Full name must not exceed 100 characters')
      .optional(),
    companyName: z
      .string()
      .trim()
      .max(120, 'Company name must not exceed 120 characters')
      .nullable()
      .optional(),
  })
  .refine((data) => data.fullName !== undefined || data.companyName !== undefined, {
    message: 'At least one profile field (fullName or companyName) must be provided',
  });

module.exports = {
  registerSchema,
  loginSchema,
  updateProfileSchema,
};
