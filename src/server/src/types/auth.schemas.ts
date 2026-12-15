import { z } from 'zod';

const PasswordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[A-Za-z]/, 'Password must contain at least one letter')
  .regex(/[0-9]/, 'Password must contain at least one number');

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const RegisterSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(30, 'Username must be at most 30 characters')
    .regex(/^[a-zA-Z0-9_]+$/, 'Username may only contain letters, numbers, and underscores'),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Invalid email address')
    .max(100, 'Email must be at most 100 characters'),
  password: PasswordSchema,
  displayName: z
    .string()
    .trim()
    .max(80, 'Display name must be at most 80 characters')
    .optional()
    .transform((v) => (v === '' ? undefined : v)),
});

export const LoginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

export const UpdateProfileSchema = z.object({
  displayName: z
    .string()
    .trim()
    .max(80, 'Display name must be at most 80 characters')
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional(),
  bio: z
    .string()
    .trim()
    .max(300, 'Bio must be at most 300 characters')
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional(),
  avatarUrl: z
    .string()
    .trim()
    .max(255, 'Avatar URL must be at most 255 characters')
    .refine((v) => v === '' || isValidHttpUrl(v), {
      message: 'Avatar URL must be a valid http:// or https:// URL',
    })
    .transform((v) => (v === '' ? null : v))
    .nullable()
    .optional(),
});

export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: PasswordSchema,
});

export type RegisterInput = z.infer<typeof RegisterSchema>;
export type LoginInput = z.infer<typeof LoginSchema>;
export type UpdateProfileInput = z.infer<typeof UpdateProfileSchema>;
export type ChangePasswordInput = z.infer<typeof ChangePasswordSchema>;
