'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { ChevronDown, Loader2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { POLL_CATEGORIES, type PollSort } from '@/types/poll';
import { CategoryFilter } from './CategoryFilter';
import { ExplorePollCard } from './ExplorePollCard';
import { ExploreSearch, SEARCH_MAX_LENGTH } from './ExploreSearch';
import { ExploreSidebar } from './ExploreSidebar';
import { FeedEmpty, FeedError, FeedSkeleton, secondaryButton } from './FeedStates';
import { usePollFeed, type FeedFilters } from './usePollFeed';

const SORTS: { value: PollSort; label: string }[] = [
  { value: 'trending', label: 'Trending' },
  { value: 'new', label: 'Newest' },
  { value: 'top', label: 'Most voted' },
];
const DEFAULT_SORT: PollSort = 'trending';

/** The URL is the single source of truth, so "Back" from a poll and shared links keep the filters. */
function useUrlFilters(): [FeedFilters, (change: Partial<FeedFilters>) => void] {
  const params = useSearchParams();
  const pathname = usePathname();
  const filters: FeedFilters = {
    q: (params.get('q') ?? '').trim().slice(0, SEARCH_MAX_LENGTH),
    category: POLL_CATEGORIES.find(({ value }) => value === params.get('category'))?.value ?? null,
    sort: SORTS.find(({ value }) => value === params.get('sort'))?.value ?? DEFAULT_SORT,
  };
  const update = (change: Partial<FeedFilters>) => {
    const { q, category, sort } = { ...filters, ...change };
    const next = new URLSearchParams();
    if (q) next.set('q', q);
    if (category) next.set('category', category);
    if (sort !== DEFAULT_SORT) next.set('sort', sort);
    const query = next.toString();
    // Next.js keeps useSearchParams in sync with the History API; no navigation, no scroll jump.
    window.history.replaceState(null, '', query ? `${pathname}?${query}` : pathname);
  };
  return [filters, update];
}

export function ExploreView() {
  const { user } = useAuth();
  const [filters, setFilters] = useUrlFilters();
  const feed = usePollFeed(filters);
  const { polls, error } = feed;

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">Explore Polls</h1>
          <p className="mt-1 text-sm text-slate-600">Find open questions by topic and see what the community thinks.</p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="explore-sort" className="shrink-0 text-sm font-medium text-slate-600">
            Sort by
          </label>
          <div className="relative flex-1 sm:flex-none">
            <select
              id="explore-sort"
              value={filters.sort}
              onChange={(e) => setFilters({ sort: e.target.value as PollSort })}
              className="h-11 w-full appearance-none rounded-xl border border-slate-200 bg-white pl-4 pr-10 text-sm font-semibold text-slate-800 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200 sm:w-40"
            >
              {SORTS.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
          </div>
        </div>
      </header>

      <div className="space-y-3">
        <ExploreSearch value={filters.q} onChange={(q) => setFilters({ q })} />
        <CategoryFilter value={filters.category} onChange={(category) => setFilters({ category })} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem] xl:grid-cols-[minmax(0,1fr)_21rem]">
        <section aria-label="Polls" aria-busy={!polls && !error} className="min-w-0 space-y-4">
          {/* For an empty list the box below says it all; the status is then only announced. */}
          <p role="status" className={polls?.length === 0 ? 'sr-only' : 'text-sm text-slate-500'}>
            {polls
              ? `Showing ${polls.length} of ${feed.total} active poll${feed.total === 1 ? '' : 's'}`
              : error
                ? ''
                : 'Loading polls…'}
          </p>

          {error ? (
            <FeedError message={error} onRetry={feed.retry} />
          ) : !polls ? (
            <FeedSkeleton />
          ) : polls.length === 0 ? (
            <FeedEmpty
              q={filters.q}
              hasCategory={filters.category !== null}
              onClearSearch={() => setFilters({ q: '' })}
              onReset={() => setFilters({ q: '', category: null })}
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {polls.map((poll) => (
                <ExplorePollCard
                  key={poll.id}
                  poll={poll}
                  bookmarkPending={feed.pendingIds.has(poll.id)}
                  bookmarkError={feed.bookmarkError?.pollId === poll.id ? feed.bookmarkError.message : null}
                  onToggleBookmark={feed.toggleBookmark}
                />
              ))}
            </div>
          )}

          {feed.loadMoreError && (
            <p role="alert" className="text-center text-sm font-medium text-red-700">
              Could not load more polls: {feed.loadMoreError}
            </p>
          )}
          {feed.hasMore && (
            <div className="pt-2 text-center">
              <button type="button" onClick={feed.loadMore} disabled={feed.loadingMore} className={secondaryButton}>
                {feed.loadingMore && (
                  <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                )}
                {feed.loadingMore ? 'Loading…' : feed.loadMoreError ? 'Try again' : 'Load more'}
              </button>
            </div>
          )}
        </section>

        {polls && polls.length > 0 && <ExploreSidebar poll={polls[0]} viewerKey={user?.id ?? 'guest'} />}
      </div>
    </div>
  );
}
