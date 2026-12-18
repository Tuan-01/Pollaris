import { BarChart3, Lock } from 'lucide-react';
import type { PollSummary } from '@/types/poll';
import { countLabel } from './format';

/** Vote shares of one poll, exactly as the API grants them to the current viewer. */
export function LiveCommunityOpinion({ poll }: { poll: PollSummary }) {
  const byOption = new Map(poll.results?.options.map((result) => [result.optionId, result]));

  return (
    <section
      aria-labelledby="community-opinion"
      className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <h3 id="community-opinion" className="flex items-center gap-2 text-sm font-bold text-slate-900">
        <BarChart3 className="h-4 w-4 text-blue-600" aria-hidden="true" />
        Live Community Opinion
      </h3>
      <p className="mt-1 text-xs text-slate-500">{countLabel(poll.totalVotes, 'vote')} when this page was loaded</p>

      {poll.results ? (
        <ul className="mt-4 space-y-3.5">
          {poll.options.map((option) => {
            const { voteCount, percentage } = byOption.get(option.id) ?? { voteCount: 0, percentage: 0 };
            return (
              <li key={option.id}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 text-slate-700 [overflow-wrap:anywhere]">{option.text}</span>
                  <span className="shrink-0 font-semibold tabular-nums text-slate-900">
                    {percentage}%
                    <span className="ml-1.5 text-xs font-normal text-slate-500">
                      ({voteCount.toLocaleString('en')})
                    </span>
                  </span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                  <div className="h-full rounded-full bg-blue-500" style={{ width: `${percentage}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-center">
          <Lock className="mx-auto h-5 w-5 text-slate-400" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-slate-800">Results are currently hidden.</p>
          <p className="mt-1 text-xs text-slate-500">Open the poll to see when they become available.</p>
        </div>
      )}
    </section>
  );
}
