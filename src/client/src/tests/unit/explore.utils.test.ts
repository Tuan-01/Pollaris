import { act, renderHook, waitFor } from '@testing-library/react';
import { AxiosError, AxiosHeaders } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CATEGORY_ICONS, categoryLabel } from '@/components/explore/categories';
import { countLabel, deadlineLabel, fullDate, timeAgo } from '@/components/explore/format';
import { usePollFeed } from '@/components/explore/usePollFeed';
import type { PollSummary } from '@/types/poll';

const mockUseAuth = vi.fn();
const mockListPolls = vi.fn();
const mockAddBookmark = vi.fn();
const mockRemoveBookmark = vi.fn();

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('@/lib/api/polls', () => ({
  listPolls: (...args: unknown[]) => mockListPolls(...args),
  addBookmark: (...args: unknown[]) => mockAddBookmark(...args),
  removeBookmark: (...args: unknown[]) => mockRemoveBookmark(...args),
}));

const makePoll = (id: string, isBookmarked = false): PollSummary => ({
  id,
  title: `Poll ${id}`,
  description: 'Description',
  category: 'TECHNOLOGY',
  visibility: 'PUBLIC',
  status: 'ACTIVE',
  isOpen: true,
  deadline: '2026-12-30T12:00:00.000Z',
  createdAt: '2026-12-20T12:00:00.000Z',
  creator: { id: 'u1', username: 'alice' },
  options: [
    { id: 'o1', text: 'Yes', order: 1 },
    { id: 'o2', text: 'No', order: 2 },
  ],
  totalVotes: 10,
  commentCount: 2,
  results: null,
  isBookmarked,
  hasFinalDecision: false,
});

describe('Explore Utilities & usePollFeed (Unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({
      token: 'tok-1',
      authReady: true,
      refreshUser: vi.fn().mockResolvedValue(null),
      openAuthModal: vi.fn(),
    });
  });

  describe('format.ts & categories.ts', () => {
    it('formats singular, plural, and compact counts (Normal & BVA)', () => {
      expect(countLabel(0, 'vote')).toBe('0 votes');
      expect(countLabel(1, 'vote')).toBe('1 vote');
      expect(countLabel(15200, 'vote')).toBe('15.2K votes');
    });

    it('formats relative time and deadline labels across minute/hour/day/ended boundaries (BVA)', () => {
      const now = Date.parse('2026-06-10T12:00:00.000Z');
      expect(timeAgo('2026-06-10T11:59:30.000Z', now)).toBe('1 minute ago');
      expect(timeAgo('2026-06-10T10:00:00.000Z', now)).toBe('2 hours ago');
      expect(timeAgo('2026-06-08T12:00:00.000Z', now)).toBe('2 days ago');

      expect(deadlineLabel({ isOpen: false, deadline: '2026-06-11T12:00:00.000Z' }, now)).toBe('Voting ended');
      expect(deadlineLabel({ isOpen: true, deadline: '2026-06-10T12:00:30.000Z' }, now)).toBe('Closing soon');
      expect(deadlineLabel({ isOpen: true, deadline: '2026-06-10T15:00:00.000Z' }, now)).toBe('3 hours left');
      expect(fullDate('2026-06-10T12:00:00.000Z')).toBeTruthy();
    });

    it('maps all 8 categories to icons and human-readable labels', () => {
      expect(Object.keys(CATEGORY_ICONS)).toHaveLength(8);
      expect(categoryLabel('FOOD')).toBe('Food & Dining');
      expect(categoryLabel('TECHNOLOGY')).toBe('Technology');
    });
  });

  describe('usePollFeed', () => {
    it('loads first page, paginates with deduplication, and toggles bookmark (Normal & BVA)', async () => {
      const p1 = makePoll('p1', false);
      const p2 = makePoll('p2', false);

      mockListPolls
        .mockResolvedValueOnce({
          data: [p1],
          meta: { page: 1, pageSize: 8, total: 2, totalPages: 2 },
        })
        .mockResolvedValueOnce({
          data: [p1, p2], // p1 overlaps between pages — must be deduplicated
          meta: { page: 2, pageSize: 8, total: 2, totalPages: 2 },
        });
      mockAddBookmark.mockResolvedValueOnce(undefined);
      mockRemoveBookmark.mockResolvedValueOnce(undefined);

      const { result } = renderHook(() =>
        usePollFeed({ q: '', category: null, sort: 'trending' }),
      );

      await waitFor(() => expect(result.current.polls).toHaveLength(1));
      expect(result.current.hasMore).toBe(true);

      await act(async () => {
        await result.current.loadMore();
      });

      expect(result.current.polls?.map((p) => p.id)).toEqual(['p1', 'p2']);
      expect(result.current.hasMore).toBe(false);

      await act(async () => {
        await result.current.toggleBookmark(p1);
      });
      expect(result.current.polls?.[0].isBookmarked).toBe(true);

      await act(async () => {
        await result.current.toggleBookmark({ ...p1, isBookmarked: true });
      });
      expect(result.current.polls?.[0].isBookmarked).toBe(false);
    });

    it('opens auth modal when guest toggles bookmark and handles load/pagination/401 errors (Error)', async () => {
      const openAuthModal = vi.fn();
      const refreshUser = vi.fn().mockResolvedValue(null);
      mockUseAuth.mockReturnValue({
        token: null,
        authReady: true,
        refreshUser,
        openAuthModal,
      });

      mockListPolls.mockRejectedValueOnce(new Error('Network down'));

      const { result } = renderHook(() =>
        usePollFeed({ q: 'rust', category: 'TECHNOLOGY', sort: 'new' }),
      );

      await waitFor(() => expect(result.current.error).toBe('Network down'));

      await act(async () => {
        await result.current.toggleBookmark(makePoll('p1'));
      });
      expect(openAuthModal).toHaveBeenCalledTimes(1);

      // Retry recovers and triggers 401 refreshUser on loadMore failure
      mockUseAuth.mockReturnValue({
        token: 'expired-tok',
        authReady: true,
        refreshUser,
        openAuthModal,
      });
      mockListPolls.mockResolvedValueOnce({
        data: [makePoll('p1')],
        meta: { page: 1, pageSize: 8, total: 10, totalPages: 2 },
      });

      act(() => {
        result.current.retry();
      });
      await waitFor(() => expect(result.current.polls).toHaveLength(1));

      const err401 = new AxiosError('Unauthorized', 'ERR_BAD_REQUEST', undefined, undefined, {
        status: 401,
        statusText: 'Unauthorized',
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { error: { code: 'UNAUTHORIZED', message: 'Expired' } },
      });
      mockListPolls.mockRejectedValueOnce(err401);

      await act(async () => {
        await result.current.loadMore();
      });
      expect(result.current.loadMoreError).toBe('Expired');
      expect(refreshUser).toHaveBeenCalled();

      mockAddBookmark.mockRejectedValueOnce(new Error('Bookmark failed'));
      await act(async () => {
        await result.current.toggleBookmark(makePoll('p1'));
      });
      expect(result.current.bookmarkError?.message).toBe('Bookmark failed');
    });
  });
});
