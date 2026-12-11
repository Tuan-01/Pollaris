import type { CastVoteResult, CreatePollPayload, PollDetail } from '@/types/poll';
import { SEEDED_POLL_ID } from '@/types/poll';
import { apiClient, authHeaders } from './client';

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
