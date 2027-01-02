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

const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Valid email address is required').max(255),
});

const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(16, 'Invalid password reset token').max(256),
    newPassword: z
      .string()
      .min(8, 'Password must be at least 8 characters long')
      .max(128, 'Password must not exceed 128 characters')
      .regex(
        /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/,
        'Password must contain at least one uppercase letter, one lowercase letter, and one number'
      ),
    confirmPassword: z.string().min(1, 'Confirm password is required'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

module.exports = {
  registerSchema,
  loginSchema,
  updateProfileSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
};
