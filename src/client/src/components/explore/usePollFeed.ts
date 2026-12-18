'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { useAuth } from '@/context/AuthContext';
import { extractApiError } from '@/lib/api/client';
import { addBookmark, listPolls, removeBookmark } from '@/lib/api/polls';
import type { PollCategory, PollSort, PollSummary } from '@/types/poll';

const PAGE_SIZE = 8;

export interface FeedFilters {
  q: string;
  category: PollCategory | null;
  sort: PollSort;
}

interface Feed {
  /** Identifies the request (viewer + filters) this data answers. */
  key: string;
  viewer: string | null;
  polls: PollSummary[];
  page: number;
  totalPages: number;
  total: number;
}

const isUnauthorized = (err: unknown) => axios.isAxiosError(err) && err.response?.status === 401;

/**
 * Active public polls for the given filters, page by page.
 *
 * Everything that comes back is stored with the key of its request and is shown only while that key is current.
 * A late answer to an older search, or one that belongs to another account, therefore can never be displayed.
 */
export function usePollFeed({ q, category, sort }: FeedFilters) {
  const { token, authReady, refreshUser, openAuthModal } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [feed, setFeed] = useState<Feed | null>(null);
  const [error, setError] = useState<{ key: string; message: string } | null>(null);
  const [more, setMore] = useState<{ key: string; loading: boolean; error: string | null } | null>(null);
  const loadingMoreKey = useRef<string | null>(null);
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(new Set());
  const pendingRef = useRef(new Set<string>());
  const [bookmarkError, setBookmarkError] = useState<{ key: string; pollId: string; message: string } | null>(null);

  const key = JSON.stringify([token, q, category, sort, attempt]);

  const fetchPage = useCallback(
    (page: number) =>
      listPolls(
        { q: q || undefined, category: category ?? undefined, sort, status: 'active', page, pageSize: PAGE_SIZE },
        token,
      ),
    [q, category, sort, token],
  );

  /** An expired session signs the user out through AuthContext, which changes the key and reloads as a guest. */
  const handleExpiredSession = useCallback(
    (err: unknown) => {
      if (token && isUnauthorized(err)) void refreshUser();
    },
    [token, refreshUser],
  );

  useEffect(() => {
    if (!authReady) return; // avoids loading the guest feed first and the member feed right after it
    let active = true;
    fetchPage(1)
      .then(({ data, meta }) => {
        if (active) setFeed({ key, viewer: token, polls: data, page: 1, totalPages: meta.totalPages, total: meta.total });
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError({ key, message: extractApiError(err).message });
        handleExpiredSession(err);
      });
    return () => {
      active = false;
    };
  }, [authReady, key, token, fetchPage, handleExpiredSession]);

  const current = feed?.key === key ? feed : null;
  const currentMore = more?.key === key ? more : null;
  const hasMore = current !== null && current.page < current.totalPages;

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const loadMore = useCallback(async () => {
    if (!current || !hasMore || loadingMoreKey.current === key) return;
    loadingMoreKey.current = key;
    setMore({ key, loading: true, error: null });
    let failure: string | null = null;
    try {
      const { data, meta } = await fetchPage(current.page + 1);
      setFeed((prev) => {
        if (prev?.key !== key) return prev;
        // Votes cast in the meantime can move a poll to the next page: never show it twice.
        const known = new Set(prev.polls.map((poll) => poll.id));
        return {
          ...prev,
          polls: [...prev.polls, ...data.filter((poll) => !known.has(poll.id))],
          page: meta.page,
          totalPages: meta.totalPages,
          total: meta.total,
        };
      });
    } catch (err) {
      failure = extractApiError(err).message;
      handleExpiredSession(err);
    }
    if (loadingMoreKey.current === key) loadingMoreKey.current = null;
    setMore((prev) => (prev?.key === key ? { key, loading: false, error: failure } : prev));
  }, [current, hasMore, key, fetchPage, handleExpiredSession]);

  const toggleBookmark = useCallback(
    async (poll: PollSummary) => {
      if (!authReady) return;
      if (!token) {
        openAuthModal();
        return;
      }
      if (pendingRef.current.has(poll.id)) return;
      pendingRef.current.add(poll.id);
      setPendingIds(new Set(pendingRef.current));
      setBookmarkError(null);
      try {
        await (poll.isBookmarked ? removeBookmark(poll.id, token) : addBookmark(poll.id, token));
        setFeed((prev) =>
          prev?.viewer === token
            ? {
                ...prev,
                polls: prev.polls.map((p) => (p.id === poll.id ? { ...p, isBookmarked: !poll.isBookmarked } : p)),
              }
            : prev,
        );
      } catch (err) {
        setBookmarkError({ key, pollId: poll.id, message: extractApiError(err).message });
        handleExpiredSession(err);
      }
      pendingRef.current.delete(poll.id);
      setPendingIds(new Set(pendingRef.current));
    },
    [authReady, token, key, openAuthModal, handleExpiredSession],
  );

  return {
    /** Null while the first page is loading or after it failed. */
    polls: current?.polls ?? null,
    total: current?.total ?? 0,
    error: !current && error?.key === key ? error.message : null,
    retry,
    hasMore,
    loadingMore: currentMore?.loading ?? false,
    loadMoreError: currentMore?.error ?? null,
    loadMore,
    toggleBookmark,
    pendingIds,
    bookmarkError: bookmarkError?.key === key ? bookmarkError : null,
  };
}
