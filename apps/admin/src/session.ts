import { AdminMeResponse, type AdminLoginRequest } from '@boro/schemas';
import { adminFetch } from './api';

/** React Query key for `GET /v1/admin/auth/me`. */
export const adminMeKey = ['admin', 'me'] as const;

export function fetchAdminMe(): Promise<AdminMeResponse> {
  return adminFetch('/v1/admin/auth/me', { schema: AdminMeResponse });
}

/** `POST /v1/admin/auth/login` — 204 and an httpOnly cookie. No response body. */
export function loginAdmin(body: AdminLoginRequest): Promise<void> {
  return adminFetch('/v1/admin/auth/login', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/** `POST /v1/admin/auth/logout` — 204 and the cookie cleared by the server. */
export function logoutAdmin(): Promise<void> {
  return adminFetch('/v1/admin/auth/logout', { method: 'POST' });
}
