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

export function ExplorePollCard({ poll, bookmarkPending, bookmarkError, onToggleBookmark }: ExplorePollCardProps) {
  const CategoryIcon = CATEGORY_ICONS[poll.category];

  return (
    <article className="group relative flex min-w-0 flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-300 hover:shadow-md">
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-xs font-semibold">
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-blue-700">
            <CategoryIcon className="h-3.5 w-3.5" aria-hidden="true" />
            {categoryLabel(poll.category)}
          </span>
          <span
            className={`rounded-full px-2.5 py-1 ${
              poll.isOpen ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
            }`}
          >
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
            <Bookmark className={`h-5 w-5 ${poll.isBookmarked ? 'fill-current' : ''}`} aria-hidden="true" />
          )}
        </button>
      </div>

      <h2 className="mt-3 text-base font-bold leading-snug text-slate-900 group-hover:text-blue-700">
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

      <p className="mt-3 flex min-w-0 items-center gap-1 text-xs text-slate-500">
        <span className="truncate">@{poll.creator.username}</span>
        <span aria-hidden="true">·</span>
        <time dateTime={poll.createdAt} title={fullDate(poll.createdAt)} className="shrink-0">
          {timeAgo(poll.createdAt)}
        </time>
      </p>

      <div className="mt-auto pt-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-xs font-medium text-slate-600">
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
          <p role="alert" className="mt-2 text-xs font-medium text-red-700">
            Bookmark not updated: {bookmarkError}
          </p>
        )}
      </div>
    </article>
  );
}
