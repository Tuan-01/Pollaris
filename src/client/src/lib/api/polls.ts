import type {
  CastVoteResult,
  CreatePollPayload,
  MyPollsStatusFilter,
  PollDetail,
  PollListQuery,
  PollListResponse,
  PollStats,
  PollSummary,
  RecordDecisionPayload,
  UpdatePollPayload,
} from '@/types/poll';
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

/** Public feed. Pass the token when signed in so `isBookmarked` and `results` reflect the viewer. */
export async function listPolls(
  query: PollListQuery = {},
  token?: string | null,
): Promise<PollListResponse> {
  const res = await apiClient.get<PollListResponse>('/api/polls', {
    params: query,
    headers: authHeaders(token),
  });
  return res.data;
}

export async function getPollStats(): Promise<PollStats> {
  const res = await apiClient.get<{ data: PollStats }>('/api/polls/stats');
  return res.data.data;
}

/** Polls created by the signed-in user, including UNLISTED ones. */
export async function getMyPolls(
  status: MyPollsStatusFilter,
  token: string,
): Promise<PollSummary[]> {
  const res = await apiClient.get<{ data: PollSummary[] }>('/api/polls/mine', {
    params: { status },
    headers: authHeaders(token),
  });
  return res.data.data;
}

export async function getBookmarkedPolls(token: string): Promise<PollSummary[]> {
  const res = await apiClient.get<{ data: PollSummary[] }>('/api/polls/bookmarks', {
    headers: authHeaders(token),
  });
  return res.data.data;
}

export async function updatePoll(
  pollId: string,
  payload: UpdatePollPayload,
  token: string,
): Promise<PollDetail> {
  const res = await apiClient.patch<{ data: PollDetail }>(`/api/polls/${pollId}`, payload, {
    headers: authHeaders(token),
  });
  return res.data.data;
}

export async function closePoll(pollId: string, token: string): Promise<PollDetail> {
  const res = await apiClient.patch<{ data: PollDetail }>(
    `/api/polls/${pollId}/close`,
    undefined,
    { headers: authHeaders(token) },
  );
  return res.data.data;
}

export async function deletePoll(pollId: string, token: string): Promise<void> {
  await apiClient.delete(`/api/polls/${pollId}`, { headers: authHeaders(token) });
}

export async function recordDecision(
  pollId: string,
  payload: RecordDecisionPayload,
  token: string,
): Promise<PollDetail> {
  const res = await apiClient.post<{ data: PollDetail }>(
    `/api/polls/${pollId}/decision`,
    payload,
    { headers: authHeaders(token) },
  );
  return res.data.data;
}

export async function addBookmark(pollId: string, token: string): Promise<void> {
  await apiClient.post(`/api/polls/${pollId}/bookmark`, undefined, {
    headers: authHeaders(token),
  });
}

export async function removeBookmark(pollId: string, token: string): Promise<void> {
  await apiClient.delete(`/api/polls/${pollId}/bookmark`, { headers: authHeaders(token) });
}

/** Replaces the viewer's existing vote; fails with NO_EXISTING_VOTE (404) when there is none. */
export async function changeVote(
  pollId: string,
  optionId: string,
  token: string,
): Promise<CastVoteResult> {
  const res = await apiClient.put<{ data: CastVoteResult }>(
    `/api/polls/${pollId}/vote`,
    { optionId },
    { headers: authHeaders(token) },
  );
  return res.data.data;
}

const KNOWN_POLLS_KEY = 'pollaris_known_poll_ids';

/** @deprecated Use {@link listPolls} or {@link getMyPolls}. */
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

/** @deprecated Polls are listed by the API; see {@link listPolls} and {@link getMyPolls}. */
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
