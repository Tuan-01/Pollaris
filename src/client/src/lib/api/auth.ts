import type {
  AuthResponse,
  AuthUser,
  ChangePasswordPayload,
  LoginPayload,
  RegisterPayload,
  UpdateProfilePayload,
} from '@/types/auth';
import { apiClient, authHeaders } from './client';

export async function register(payload: RegisterPayload): Promise<AuthResponse> {
  const res = await apiClient.post<{ data: AuthResponse }>('/api/auth/register', payload);
  return res.data.data;
}

export async function login(payload: LoginPayload): Promise<AuthResponse> {
  const res = await apiClient.post<{ data: AuthResponse }>('/api/auth/login', payload);
  return res.data.data;
}

export async function getMe(token: string): Promise<AuthUser> {
  const res = await apiClient.get<{ data: AuthUser }>('/api/auth/me', {
    headers: authHeaders(token),
  });
  return res.data.data;
}

export async function updateProfile(
  payload: UpdateProfilePayload,
  token: string,
): Promise<AuthUser> {
  const res = await apiClient.patch<{ data: AuthUser }>('/api/auth/me', payload, {
    headers: authHeaders(token),
  });
  return res.data.data;
}

export async function changePassword(
  payload: ChangePasswordPayload,
  token: string,
): Promise<void> {
  await apiClient.put('/api/auth/password', payload, {
    headers: authHeaders(token),
  });
}
