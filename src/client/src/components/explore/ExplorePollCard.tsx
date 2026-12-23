import Link from 'next/link';
import { Bookmark, Clock, Loader2, MessageSquare, Users } from 'lucide-react';
import type { PollSummary } from '@/types/poll';
import { CATEGORY_ICONS, categoryLabel } from './categories';
import { countLabel, deadlineLabel, fullDate, timeAgo } from './format';

interface ExplorePollCardProps {
  poll: PollSummary;
  bookmarkPending: boolean;
  bookmarkError: string | null;
  onToggleBookmark: (poll: PollSummary) => void;
}

export function ExplorePollCard({
  poll,
  bookmarkPending,
  bookmarkError,
  onToggleBookmark,
}: ExplorePollCardProps) {
  const CategoryIcon = CATEGORY_ICONS[poll.category];

  // Pick the leading option when results are publicly visible for quick visual scannability.
  const leading = (() => {
    if (!poll.results || poll.results.totalVotes <= 0 || poll.results.options.length === 0) {
      return null;
    }
    const top = poll.results.options.reduce((best, cur) =>
      cur.voteCount > best.voteCount ? cur : best,
    );
    const option = poll.options.find((o) => o.id === top.optionId);
    if (!option) return null;
    return { text: option.text, percentage: top.percentage };
  })();

  return (
    <article className="group relative flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-card transition duration-150 ease-out hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-card-hover">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs font-semibold">
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-blue-700">
            <CategoryIcon className="h-3.5 w-3.5" aria-hidden="true" />
            {categoryLabel(poll.category)}
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 ${
              poll.isOpen ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
            }`}
          >
            {poll.isOpen && (
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            )}
            {poll.isOpen ? 'Active' : 'Closed'}
          </span>
        </div>

        {/* Above the stretched title link, so that it never opens the poll. */}
        <button
          type="button"
          aria-label={`Bookmark: ${poll.title}`}
          aria-pressed={poll.isBookmarked}
          aria-busy={bookmarkPending}
          disabled={bookmarkPending}
          title={poll.isBookmarked ? 'Remove bookmark' : 'Save for later'}
          onClick={() => onToggleBookmark(poll)}
          className={`relative z-10 -mr-2 -mt-2 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:cursor-wait ${
            poll.isBookmarked
              ? 'text-blue-600 hover:bg-blue-50'
              : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
          }`}
        >
          {bookmarkPending ? (
            <Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          ) : (
            <Bookmark
              className={`h-5 w-5 ${poll.isBookmarked ? 'fill-current' : ''}`}
              aria-hidden="true"
            />
          )}
        </button>
      </div>

      <h2 className="mt-3 text-base font-bold leading-snug text-slate-900 transition group-hover:text-blue-700">
        <Link
          href={`/polls/${poll.id}`}
          title={poll.title}
          className="after:absolute after:inset-0 after:rounded-2xl focus:outline-none focus-visible:after:ring-2 focus-visible:after:ring-blue-600"
        >
          <span className="line-clamp-3 [overflow-wrap:anywhere]">{poll.title}</span>
        </Link>
      </h2>
      {poll.description && (
        <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-slate-600 [overflow-wrap:anywhere]">
          {poll.description}
        </p>
      )}

      {leading && (
        <div className="mt-3.5 space-y-1.5 rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="truncate font-semibold text-slate-700">
              Leading: <span className="text-slate-900">{leading.text}</span>
            </span>
            <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums text-blue-700">
              {leading.percentage}%
            </span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
            <div
              className="h-full rounded-full bg-blue-600 transition-all duration-200"
              style={{ width: `${Math.max(4, Math.min(100, leading.percentage))}%` }}
            />
          </div>
        </div>
      )}

      <p className="mt-3 flex min-w-0 items-center gap-1 text-xs text-slate-500">
        <span className="truncate font-medium text-slate-600">@{poll.creator.username}</span>
        <span aria-hidden="true">·</span>
        <time dateTime={poll.createdAt} title={fullDate(poll.createdAt)} className="shrink-0">
          {timeAgo(poll.createdAt)}
        </time>
        <span aria-hidden="true">·</span>
        <span className="shrink-0 tabular-nums">{poll.options.length} options</span>
      </p>

      <div className="mt-auto pt-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-xs font-medium tabular-nums text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            {countLabel(poll.totalVotes, 'vote')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <MessageSquare className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            {countLabel(poll.commentCount, 'comment')}
          </span>
          <time
            dateTime={poll.deadline}
            title={`Deadline: ${fullDate(poll.deadline)}`}
            className="ml-auto inline-flex items-center gap-1.5"
          >
            <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            {deadlineLabel(poll)}
          </time>
        </div>
        {bookmarkError && (
          <p role="alert" className="mt-2 text-xs font-medium text-rose-700">
            Bookmark not updated: {bookmarkError}
          </p>
        )}
      </div>
    </article>
  );
}
