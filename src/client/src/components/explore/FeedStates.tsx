import Link from 'next/link';
import { AlertCircle, Plus, RefreshCw, SearchX, Vote } from 'lucide-react';

const primaryButton =
  'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white transition hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2';
export const secondaryButton =
  'inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-60';

export function FeedSkeleton() {
  const bar = 'rounded bg-slate-200';
  return (
    <div aria-hidden="true" className="grid animate-pulse gap-4 motion-reduce:animate-none sm:grid-cols-2">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-[232px] rounded-2xl border border-slate-200 bg-white p-5">
          <div className="h-6 w-32 rounded-full bg-slate-200" />
          <div className={`${bar} mt-5 h-4 w-11/12`} />
          <div className={`${bar} mt-2 h-4 w-2/3`} />
          <div className={`${bar} mt-4 h-3 w-full`} />
          <div className={`${bar} mt-2 h-3 w-4/5`} />
          <div className={`${bar} mt-8 h-3 w-3/5`} />
        </div>
      ))}
    </div>
  );
}

interface FeedEmptyProps {
  q: string;
  hasCategory: boolean;
  onClearSearch: () => void;
  onReset: () => void;
}

export function FeedEmpty({ q, hasCategory, onClearSearch, onReset }: FeedEmptyProps) {
  const Icon = q ? SearchX : Vote;
  const title = q
    ? `No active polls match “${q}”`
    : hasCategory
      ? 'No active polls in this category'
      : 'No active polls yet';
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <Icon className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
      <h2 className="mt-3 text-base font-semibold text-slate-900 [overflow-wrap:anywhere]">{title}</h2>
      <p className="mt-1 text-sm text-slate-600">
        {q ? 'Try a shorter or different keyword.' : 'Ask the first question and let the community decide.'}
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-3">
        {q ? (
          <button type="button" onClick={onClearSearch} className={primaryButton}>
            Clear search
          </button>
        ) : (
          <Link href="/create" className={primaryButton}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create a poll
          </Link>
        )}
        {hasCategory && (
          <button type="button" onClick={onReset} className={secondaryButton}>
            {q ? 'Reset all filters' : 'Show all categories'}
          </button>
        )}
      </div>
    </div>
  );
}

export function FeedError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-2xl border border-red-200 bg-white px-6 py-12 text-center">
      <AlertCircle className="mx-auto h-10 w-10 text-red-500" aria-hidden="true" />
      <h2 className="mt-3 text-base font-semibold text-slate-900">Could not load polls</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-slate-600 [overflow-wrap:anywhere]">{message}</p>
      <button type="button" onClick={onRetry} className={`${primaryButton} mt-5`}>
        <RefreshCw className="h-4 w-4" aria-hidden="true" />
        Try again
      </button>
    </div>
  );
}
