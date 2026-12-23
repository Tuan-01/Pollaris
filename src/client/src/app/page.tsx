'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Compass,
  Plus,
  RefreshCw,
  Search,
  SearchX,
  TrendingUp,
  UserCircle2,
  Vote,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { addBookmark, getPollStats, listPolls, removeBookmark } from '@/lib/api/polls';
import { extractApiError } from '@/lib/api/client';
import { CategoryFilter } from '@/components/explore/CategoryFilter';
import { ExplorePollCard } from '@/components/explore/ExplorePollCard';
import type { PollCategory, PollSort, PollStats, PollSummary } from '@/types/poll';

const PAGE_SIZE = 12;
const SEARCH_MAX_LENGTH = 100;

const SORT_OPTIONS: { value: PollSort; label: string }[] = [
  { value: 'trending', label: 'Trending' },
  { value: 'new', label: 'New' },
  { value: 'top', label: 'Top' },
];

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2';

export default function HomePage() {
  const { token, user, openAuthModal } = useAuth();

  const [stats, setStats] = useState<PollStats | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [category, setCategory] = useState<PollCategory | null>(null);
  const [sort, setSort] = useState<PollSort>('trending');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);

  const [polls, setPolls] = useState<PollSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [pendingBookmarks, setPendingBookmarks] = useState<Set<string>>(() => new Set());
  const [bookmarkError, setBookmarkError] = useState<{ pollId: string; message: string } | null>(
    null,
  );

  const feedRef = useRef<HTMLElement>(null);

  // Debounce keyword search so typing feels responsive without flooding the API.
  useEffect(() => {
    const trimmed = searchInput.trim().slice(0, SEARCH_MAX_LENGTH);
    if (trimmed === appliedSearch) return;
    const timer = window.setTimeout(() => {
      setAppliedSearch(trimmed);
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, appliedSearch]);

  // Reset bookmark UI state when the active session changes.
  useEffect(() => {
    setBookmarkError(null);
    setPendingBookmarks(new Set());
  }, [token, user?.id]);

  // Load lightweight public community statistics once (and when retrying).
  useEffect(() => {
    let active = true;
    getPollStats()
      .then((data) => {
        if (active) setStats(data);
      })
      .catch(() => {
        // Keep stats graceful if unavailable; the poll feed handles its own error state.
      });
    return () => {
      active = false;
    };
  }, [revision]);

  // Load real public polls from GET /api/polls.
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    listPolls(
      {
        q: appliedSearch || undefined,
        category: category ?? undefined,
        sort,
        page,
        pageSize: PAGE_SIZE,
      },
      token,
    )
      .then((res) => {
        if (!active) return;
        setPolls(res.data);
        setTotal(res.meta.total);
        setTotalPages(Math.max(1, res.meta.totalPages));
      })
      .catch((err) => {
        if (!active) return;
        setError(extractApiError(err).message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [appliedSearch, category, sort, page, token, revision]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchInput.trim().slice(0, SEARCH_MAX_LENGTH);
    setAppliedSearch(trimmed);
    setPage(1);
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setAppliedSearch('');
    setPage(1);
  };

  const handleCategoryChange = (next: PollCategory | null) => {
    setCategory(next);
    setPage(1);
  };

  const handleSortChange = (next: PollSort) => {
    setSort(next);
    setPage(1);
  };

  const handleClearAllFilters = () => {
    setSearchInput('');
    setAppliedSearch('');
    setCategory(null);
    setSort('trending');
    setPage(1);
  };

  const handlePageChange = (nextPage: number) => {
    setPage(nextPage);
    feedRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleToggleBookmark = useCallback(
    async (poll: PollSummary) => {
      if (!token) {
        openAuthModal();
        return;
      }
      if (pendingBookmarks.has(poll.id)) return;

      const nextBookmarked = !poll.isBookmarked;
      setBookmarkError((prev) => (prev?.pollId === poll.id ? null : prev));
      setPendingBookmarks((prev) => new Set(prev).add(poll.id));

      try {
        if (nextBookmarked) {
          await addBookmark(poll.id, token);
        } else {
          await removeBookmark(poll.id, token);
        }
        setPolls((prev) =>
          prev.map((item) =>
            item.id === poll.id ? { ...item, isBookmarked: nextBookmarked } : item,
          ),
        );
      } catch (err) {
        setBookmarkError({ pollId: poll.id, message: extractApiError(err).message });
      } finally {
        setPendingBookmarks((prev) => {
          const next = new Set(prev);
          next.delete(poll.id);
          return next;
        });
      }
    },
    [token, openAuthModal, pendingBookmarks],
  );

  const hasFilters = Boolean(appliedSearch) || category !== null;

  return (
    <div className="space-y-8">
      {/* Compact Editorial Hero & Community Stats */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-6 shadow-card sm:p-8">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-blue-600 via-blue-500 to-violet-600"
        />
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
          <div className="max-w-2xl space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700">
              <Vote className="h-3.5 w-3.5" aria-hidden="true" />
              Evidence-based community decisions
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Ask clearly, vote fairly, and decide with confidence
            </h1>
            <p className="text-sm leading-relaxed text-slate-600">
              Pollaris brings structured single-choice polling, option-tagged community discussion,
              and transparent decision records into one calm workspace.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/create"
                className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 ${FOCUS_RING}`}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Create Poll</span>
              </Link>
              <Link
                href="/explore"
                className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 ${FOCUS_RING}`}
              >
                <Compass className="h-4 w-4 text-slate-500" aria-hidden="true" />
                <span>Explore Polls</span>
              </Link>
              {!user && (
                <button
                  type="button"
                  onClick={openAuthModal}
                  className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 ${FOCUS_RING}`}
                >
                  <UserCircle2 className="h-4 w-4 text-slate-500" aria-hidden="true" />
                  <span>Sign In</span>
                </button>
              )}
            </div>
          </div>

          {/* Community Stats */}
          <dl className="grid shrink-0 grid-cols-2 gap-3 sm:grid-cols-3 lg:w-80 lg:grid-cols-1 xl:w-96 xl:grid-cols-3">
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5">
              <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <BarChart3 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                Open Polls
              </dt>
              <dd className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
                {stats ? stats.activePolls.toLocaleString() : '—'}
              </dd>
            </div>
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5">
              <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <TrendingUp className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                Votes (24h)
              </dt>
              <dd className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
                {stats ? stats.votesLast24h.toLocaleString() : '—'}
              </dd>
            </div>
            <div className="col-span-2 rounded-xl border border-slate-200/80 bg-slate-50/80 p-3.5 sm:col-span-1">
              <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
                <Vote className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                Total Polls
              </dt>
              <dd className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">
                {stats ? stats.totalPolls.toLocaleString() : '—'}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Search, Topic Filter & Sort Controls */}
      <section
        aria-label="Search and filter polls"
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-card sm:p-5"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <form onSubmit={handleSearchSubmit} role="search" className="relative flex-1">
            <label htmlFor="home-poll-search" className="sr-only">
              Search public polls
            </label>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="home-poll-search"
              type="search"
              value={searchInput}
              maxLength={SEARCH_MAX_LENGTH}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search public polls by question or topic…"
              className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-10 text-sm text-slate-900 shadow-sm transition placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
            />
            {searchInput && (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label="Clear search"
                title="Clear search"
                className={`absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 ${FOCUS_RING}`}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </form>

          <div
            role="group"
            aria-label="Sort polls"
            className="inline-flex shrink-0 items-center rounded-xl border border-slate-200 bg-white p-1 shadow-sm"
          >
            {SORT_OPTIONS.map((option) => {
              const active = sort === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSortChange(option.value)}
                  className={`min-h-[36px] flex-1 rounded-lg px-3.5 text-sm font-semibold transition sm:flex-none ${FOCUS_RING} ${
                    active
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <CategoryFilter value={category} onChange={handleCategoryChange} />
      </section>

      {/* Public Polls Feed */}
      <section
        ref={feedRef}
        aria-label="Public community polls"
        aria-busy={loading}
        className="space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
            Public Polls
          </h2>
          <p role="status" className="text-xs font-medium tabular-nums text-slate-500">
            {loading
              ? 'Loading public polls…'
              : error
                ? ''
                : `${total.toLocaleString()} poll${total === 1 ? '' : 's'} found`}
          </p>
        </div>

        {loading ? (
          <div
            aria-hidden="true"
            className="grid animate-pulse gap-4 motion-reduce:animate-none sm:grid-cols-2 lg:grid-cols-3"
          >
            {[0, 1, 2, 3, 4, 5].map((idx) => (
              <div
                key={idx}
                className="h-[232px] rounded-2xl border border-slate-200 bg-white p-5"
              >
                <div className="h-6 w-32 rounded-full bg-slate-200" />
                <div className="mt-5 h-4 w-11/12 rounded bg-slate-200" />
                <div className="mt-2 h-4 w-2/3 rounded bg-slate-200" />
                <div className="mt-4 h-3 w-full rounded bg-slate-200" />
                <div className="mt-2 h-3 w-4/5 rounded bg-slate-200" />
                <div className="mt-8 h-3 w-3/5 rounded bg-slate-200" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-white px-6 py-12 text-center shadow-sm"
          >
            <AlertCircle className="mx-auto h-10 w-10 text-rose-500" aria-hidden="true" />
            <h3 className="mt-3 text-base font-bold text-slate-900">Could not load public polls</h3>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">{error}</p>
            <button
              type="button"
              onClick={() => setRevision((v) => v + 1)}
              className={`mt-5 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 ${FOCUS_RING}`}
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Try again</span>
            </button>
          </div>
        ) : polls.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white/80 px-6 py-12 text-center">
            {hasFilters ? (
              <SearchX className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
            ) : (
              <Vote className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
            )}
            <h3 className="mt-3 text-base font-bold text-slate-900">
              {appliedSearch
                ? `No polls match “${appliedSearch}”`
                : category
                  ? 'No polls in this topic yet'
                  : 'No public polls yet'}
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              {hasFilters
                ? 'Try clearing your filters or searching with a broader keyword.'
                : 'Start the conversation by creating the first community poll.'}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              {hasFilters && (
                <button
                  type="button"
                  onClick={handleClearAllFilters}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 ${FOCUS_RING}`}
                >
                  <span>Clear filters</span>
                </button>
              )}
              <Link
                href="/create"
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 ${FOCUS_RING}`}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Create Poll</span>
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {polls.map((poll) => (
                <ExplorePollCard
                  key={poll.id}
                  poll={poll}
                  bookmarkPending={pendingBookmarks.has(poll.id)}
                  bookmarkError={bookmarkError?.pollId === poll.id ? bookmarkError.message : null}
                  onToggleBookmark={handleToggleBookmark}
                />
              ))}
            </div>

            {totalPages > 1 && (
              <nav
                aria-label="Poll list pagination"
                className="flex items-center justify-between rounded-2xl border border-slate-200/90 bg-white px-4 py-3 shadow-sm sm:px-5"
              >
                <button
                  type="button"
                  disabled={page <= 1 || loading}
                  onClick={() => handlePageChange(page - 1)}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS_RING}`}
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  <span>Previous</span>
                </button>
                <span className="text-xs font-semibold tabular-nums text-slate-600">
                  Page {page} of {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages || loading}
                  onClick={() => handlePageChange(page + 1)}
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS_RING}`}
                >
                  <span>Next</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </nav>
            )}
          </>
        )}
      </section>
    </div>
  );
}
