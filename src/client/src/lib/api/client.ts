import axios, { AxiosError } from 'axios';
import type { ApiErrorResponse } from '@/types/poll';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 10000,
});

export function extractApiError(err: unknown): {
  code: string;
  message: string;
  fieldErrors?: Record<string, string[] | undefined>;
} {
  if (axios.isAxiosError(err)) {
    const axiosErr = err as AxiosError<ApiErrorResponse>;
    if (axiosErr.response?.data?.error) {
      return {
        code: axiosErr.response.data.error.code,
        message: axiosErr.response.data.error.message,
        fieldErrors: axiosErr.response.data.error.details?.fieldErrors,
      };
    }
    if (axiosErr.code === 'ERR_NETWORK' || !axiosErr.response) {
      return {
        code: 'NETWORK_ERROR',
        message: `Cannot reach backend server at ${API_BASE_URL}. Please make sure the backend is running.`,
      };
    }
  }
  return {
    code: 'UNKNOWN_ERROR',
    message: err instanceof Error ? err.message : 'An unexpected error occurred.',
  };
}

export function authHeaders(token?: string | null) {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function checkBackendHealth(): Promise<boolean> {
  try {
    const res = await apiClient.get<{ status: string }>('/api/health');
    return res.data?.status === 'ok';
  } catch {
    return false;
  }
}
