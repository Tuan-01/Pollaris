import axios, { AxiosError } from 'axios';
import type {
  ApiErrorResponse,
  CastVoteResult,
  CreatePollPayload,
  PollDetail,
} from '@/types/poll';
import { SEEDED_POLL_ID } from '@/types/poll';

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

function authHeaders(token?: string | null) {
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

export async function createPoll(
  payload: CreatePollPayload,
  token: string,
): Promise<PollDetail> {
  const res = await apiClient.post<{ data: PollDetail }>('/api/polls', payload, {
    headers: authHeaders(token),
  });
  return res.data.data;
}

export async function getPollById(
  pollId: string,
  token?: string | null,
): Promise<PollDetail> {
  const res = await apiClient.get<{ data: PollDetail }>(`/api/polls/${pollId}`, {
    headers: authHeaders(token),
  });
  return res.data.data;
}

export async function castVote(
  pollId: string,
  optionId: string,
  token: string,
): Promise<CastVoteResult> {
  const res = await apiClient.post<{ data: CastVoteResult }>(
    `/api/polls/${pollId}/vote`,
    { optionId },
    { headers: authHeaders(token) },
  );
  return res.data.data;
}

const KNOWN_POLLS_KEY = 'pollaris_known_poll_ids';

export function getSavedPollIds(): string[] {
  if (typeof window === 'undefined') return [SEEDED_POLL_ID];
  try {
    const raw = window.localStorage.getItem(KNOWN_POLLS_KEY);
    const parsed: string[] = raw ? JSON.parse(raw) : [];
    const merged = Array.from(new Set([SEEDED_POLL_ID, ...parsed]));
    return merged;
  } catch {
    return [SEEDED_POLL_ID];
  }
}

export function rememberPollId(pollId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = getSavedPollIds().filter((id) => id !== pollId);
    const next = [pollId, ...existing].slice(0, 20);
    window.localStorage.setItem(KNOWN_POLLS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}
