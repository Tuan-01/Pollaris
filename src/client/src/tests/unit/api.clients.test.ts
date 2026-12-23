import { AxiosError, AxiosHeaders } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient, authHeaders, checkBackendHealth, extractApiError } from '@/lib/api/client';
import { changePassword, getMe, login, register, updateProfile } from '@/lib/api/auth';
import {
  addBookmark,
  castVote,
  changeVote,
  closePoll,
  createPoll,
  deletePoll,
  getBookmarkedPolls,
  getMyPolls,
  getPollById,
  getPollStats,
  getSavedPollIds,
  listPolls,
  recordDecision,
  rememberPollId,
  removeBookmark,
  updatePoll,
} from '@/lib/api/polls';
import { createComment, deleteComment, getComments, toggleUpvote } from '@/lib/api/comments';
import {
  deleteNotification,
  getUnreadCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/lib/api/notifications';
import { compareAI, generateAISummary, suggestAI } from '@/lib/api/ai';
import {
  getModerationStats,
  listReports,
  resolveReport,
  submitReport,
} from '@/lib/api/moderation';
import { SEEDED_POLL_ID } from '@/types/poll';

describe('Frontend API Clients (Unit)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  describe('client.ts (extractApiError, authHeaders, checkBackendHealth)', () => {
    it('builds auth headers with and without token (Normal & BVA)', () => {
      expect(authHeaders('jwt-123')).toEqual({ Authorization: 'Bearer jwt-123' });
      expect(authHeaders(null)).toEqual({});
      expect(authHeaders(undefined)).toEqual({});
      expect(authHeaders('')).toEqual({});
    });

    it('extracts structured API error, network error, generic Error, and unknown error (Normal & Error)', () => {
      const apiErr = new AxiosError(
        'Bad Request',
        'ERR_BAD_REQUEST',
        undefined,
        undefined,
        {
          status: 400,
          statusText: 'Bad Request',
          headers: {},
          config: { headers: new AxiosHeaders() },
          data: {
            error: {
              code: 'VALIDATION_ERROR',
              message: 'Validation failed',
              details: { fieldErrors: { title: ['Too short'] } },
            },
          },
        },
      );
      expect(extractApiError(apiErr)).toEqual({
        code: 'VALIDATION_ERROR',
        message: 'Validation failed',
        fieldErrors: { title: ['Too short'] },
      });

      const netErr = new AxiosError('Network Error', 'ERR_NETWORK');
      expect(extractApiError(netErr).code).toBe('NETWORK_ERROR');

      expect(extractApiError(new Error('Boom'))).toEqual({
        code: 'UNKNOWN_ERROR',
        message: 'Boom',
      });

      expect(extractApiError('raw string')).toEqual({
        code: 'UNKNOWN_ERROR',
        message: 'An unexpected error occurred.',
      });
    });

    it('checks backend health on ok, non-ok, and rejection', async () => {
      vi.spyOn(apiClient, 'get').mockResolvedValueOnce({ data: { status: 'ok' } });
      await expect(checkBackendHealth()).resolves.toBe(true);

      vi.spyOn(apiClient, 'get').mockResolvedValueOnce({ data: { status: 'degraded' } });
      await expect(checkBackendHealth()).resolves.toBe(false);

      vi.spyOn(apiClient, 'get').mockRejectedValueOnce(new Error('down'));
      await expect(checkBackendHealth()).resolves.toBe(false);
    });
  });

  describe('auth.ts', () => {
    it('calls register, login, getMe, updateProfile, and changePassword with proper paths/headers', async () => {
      const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { data: { token: 't' } } });
      const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { data: { id: 'u1' } } });
      const patch = vi.spyOn(apiClient, 'patch').mockResolvedValue({ data: { data: { id: 'u1' } } });
      const put = vi.spyOn(apiClient, 'put').mockResolvedValue({ data: {} });

      await register({ username: 'alice', email: 'a@b.com', password: 'Password1' });
      await login({ email: 'a@b.com', password: 'Password1' });
      await getMe('tok');
      await updateProfile({ displayName: 'Alice' }, 'tok');
      await changePassword({ currentPassword: 'old', newPassword: 'NewPassword1' }, 'tok');

      expect(post).toHaveBeenCalledWith('/api/auth/register', expect.any(Object));
      expect(post).toHaveBeenCalledWith('/api/auth/login', expect.any(Object));
      expect(get).toHaveBeenCalledWith('/api/auth/me', { headers: { Authorization: 'Bearer tok' } });
      expect(patch).toHaveBeenCalledWith(
        '/api/auth/me',
        { displayName: 'Alice' },
        { headers: { Authorization: 'Bearer tok' } },
      );
      expect(put).toHaveBeenCalledWith(
        '/api/auth/password',
        { currentPassword: 'old', newPassword: 'NewPassword1' },
        { headers: { Authorization: 'Bearer tok' } },
      );
    });
  });

  describe('polls.ts', () => {
    it('delegates all poll, voting, bookmark, stats, and legacy storage functions', async () => {
      const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { data: { id: 'p1' } } });
      const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { data: [], meta: {} } });
      const patch = vi.spyOn(apiClient, 'patch').mockResolvedValue({ data: { data: { id: 'p1' } } });
      const put = vi.spyOn(apiClient, 'put').mockResolvedValue({ data: { data: { voteId: 'v1' } } });
      const del = vi.spyOn(apiClient, 'delete').mockResolvedValue({ data: {} });

      await createPoll(
        {
          title: 'Valid poll title here',
          category: 'TECHNOLOGY',
          visibility: 'PUBLIC',
          resultPolicy: 'ALWAYS',
          deadline: new Date().toISOString(),
          options: ['A', 'B'],
        },
        'tok',
      );
      await getPollById('p1', 'tok');
      await castVote('p1', 'o1', 'tok');
      await changeVote('p1', 'o2', 'tok');
      await listPolls({ q: 'react', sort: 'trending', page: 1, pageSize: 12 }, 'tok');
      await getPollStats();
      await getMyPolls('active', 'tok');
      await getBookmarkedPolls('tok');
      await updatePoll('p1', { description: 'Updated' }, 'tok');
      await closePoll('p1', 'tok');
      await deletePoll('p1', 'tok');
      await recordDecision('p1', { optionId: 'o1', reason: 'Best' }, 'tok');
      await addBookmark('p1', 'tok');
      await removeBookmark('p1', 'tok');

      expect(post).toHaveBeenCalledWith('/api/polls/p1/vote', { optionId: 'o1' }, expect.any(Object));
      expect(put).toHaveBeenCalledWith('/api/polls/p1/vote', { optionId: 'o2' }, expect.any(Object));
      expect(get).toHaveBeenCalledWith('/api/polls/stats');
      expect(patch).toHaveBeenCalledWith('/api/polls/p1/close', undefined, expect.any(Object));
      expect(del).toHaveBeenCalledWith('/api/polls/p1/bookmark', expect.any(Object));

      // Deprecated localStorage helpers (normal + corrupted JSON fallback)
      rememberPollId('custom-poll-id');
      expect(getSavedPollIds()).toContain('custom-poll-id');
      expect(getSavedPollIds()).toContain(SEEDED_POLL_ID);

      window.localStorage.setItem('pollaris_known_poll_ids', '{bad-json');
      expect(getSavedPollIds()).toEqual([SEEDED_POLL_ID]);
    });
  });

  describe('comments.ts, notifications.ts, ai.ts, moderation.ts', () => {
    it('delegates all comment endpoints', async () => {
      const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { data: [] } });
      const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { data: { id: 'c1' } } });
      const del = vi.spyOn(apiClient, 'delete').mockResolvedValue({ data: {} });

      await getComments('p1', 'tok');
      await createComment('p1', { content: 'Hello' }, 'tok');
      await deleteComment('c1', 'tok');
      await toggleUpvote('c1', 'tok');

      expect(get).toHaveBeenCalledWith('/api/polls/p1/comments', expect.any(Object));
      expect(post).toHaveBeenCalledWith('/api/polls/p1/comments', { content: 'Hello' }, expect.any(Object));
      expect(post).toHaveBeenCalledWith('/api/comments/c1/upvote', undefined, expect.any(Object));
      expect(del).toHaveBeenCalledWith('/api/comments/c1', expect.any(Object));
    });

    it('delegates all notification endpoints', async () => {
      vi.spyOn(apiClient, 'get')
        .mockResolvedValueOnce({ data: { data: [], meta: { page: 1, total: 0, unreadCount: 0 } } })
        .mockResolvedValueOnce({ data: { data: { count: 5 } } });
      const patch = vi.spyOn(apiClient, 'patch').mockResolvedValue({ data: {} });
      const del = vi.spyOn(apiClient, 'delete').mockResolvedValue({ data: {} });

      await listNotifications({ filter: 'unread', page: 1 }, 'tok');
      await expect(getUnreadCount('tok')).resolves.toBe(5);
      await markNotificationRead('n1', 'tok');
      await markAllNotificationsRead('tok');
      await deleteNotification('n1', 'tok');

      expect(patch).toHaveBeenCalledWith('/api/notifications/n1/read', undefined, expect.any(Object));
      expect(patch).toHaveBeenCalledWith('/api/notifications/read-all', undefined, expect.any(Object));
      expect(del).toHaveBeenCalledWith('/api/notifications/n1', expect.any(Object));
    });

    it('delegates all AI endpoints with 40s timeout', async () => {
      const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { data: { status: 'OK' } } });

      await generateAISummary('p1', 'tok');
      await compareAI('p1', [{ name: 'Cost', weight: 100 }], 'tok');
      await suggestAI({ title: 'Test', options: ['A', 'B'] }, 'tok');

      expect(post).toHaveBeenCalledWith(
        '/api/polls/p1/ai-summary',
        {},
        expect.objectContaining({ timeout: 40000 }),
      );
      expect(post).toHaveBeenCalledWith(
        '/api/polls/p1/ai-compare',
        { criteria: [{ name: 'Cost', weight: 100 }] },
        expect.objectContaining({ timeout: 40000 }),
      );
      expect(post).toHaveBeenCalledWith(
        '/api/ai/suggest',
        { title: 'Test', options: ['A', 'B'] },
        expect.objectContaining({ timeout: 40000 }),
      );
    });

    it('delegates all moderation endpoints', async () => {
      const post = vi.spyOn(apiClient, 'post').mockResolvedValue({ data: { data: { resolvedCount: 1 } } });
      const get = vi
        .spyOn(apiClient, 'get')
        .mockResolvedValueOnce({ data: { data: [], meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 } } })
        .mockResolvedValueOnce({ data: { data: { pending: 2, resolvedToday: 4 } } });

      await submitReport({ targetType: 'POLL', targetId: 'p1', reason: 'SPAM' }, 'tok');
      await listReports({ status: 'PENDING', page: 1 }, 'tok');
      await expect(getModerationStats('tok')).resolves.toEqual({ pending: 2, resolvedToday: 4 });
      await resolveReport('r1', 'HIDE', 'tok');

      expect(post).toHaveBeenCalledWith('/api/reports', expect.any(Object), expect.any(Object));
      expect(post).toHaveBeenCalledWith('/api/admin/reports/r1/resolve', { action: 'HIDE' }, expect.any(Object));
      expect(get).toHaveBeenCalledWith('/api/admin/stats', expect.any(Object));
    });
  });
});
