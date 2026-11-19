import { z } from 'zod';
import { Uuid } from '../common/primitives.js';

/** Admin sign-in — `20 §5.3`, AQ16. A separate path from learner auth. */
export const AdminLoginRequest = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(256),
});
export type AdminLoginRequest = z.infer<typeof AdminLoginRequest>;

export const AdminRole = z.enum([
  'owner',
  'admin',
  'content_editor',
  'content_reviewer',
  'support',
  'analyst',
  'readonly',
]);
export type AdminRole = z.infer<typeof AdminRole>;

export const AdminMeResponse = z.object({
  userId: Uuid,
  roles: z.array(AdminRole).min(1),
});
export type AdminMeResponse = z.infer<typeof AdminMeResponse>;
