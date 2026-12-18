import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { AISummaryPanel } from '@/components/ai/AISummaryPanel';
import type { PollSummary } from '@/types/poll';
import { LiveCommunityOpinion } from './LiveCommunityOpinion';

/** Spotlights the first poll of the current list. `viewerKey` resets the AI panel when the account changes. */
export function ExploreSidebar({ poll, viewerKey }: { poll: PollSummary; viewerKey: string }) {
  return (
    <aside
      aria-labelledby="spotlight"
      className="grid min-w-0 content-start items-start gap-4 md:grid-cols-2 lg:grid-cols-1"
    >
      <div className="min-w-0 md:col-span-2 lg:col-span-1">
        <h2 id="spotlight" className="text-sm text-slate-500">
          In the spotlight
        </h2>
        <Link
          href={`/polls/${poll.id}`}
          className="mt-1 inline-flex max-w-full items-start gap-2 rounded text-lg font-bold leading-snug text-slate-900 hover:text-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <span className="line-clamp-3 min-w-0 [overflow-wrap:anywhere]">{poll.title}</span>
          <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
        </Link>
      </div>
      <div className="min-w-0">
        <AISummaryPanel key={`${poll.id}:${viewerKey}`} pollId={poll.id} variant="compact" />
      </div>
      <LiveCommunityOpinion poll={poll} />
    </aside>
  );
}
