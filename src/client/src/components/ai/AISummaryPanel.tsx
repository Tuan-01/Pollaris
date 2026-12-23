'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Sparkles, Loader2, ArrowRight } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { generateAISummary } from '@/lib/api/ai';
import { extractApiError } from '@/lib/api/client';
import type { AISummary } from '@/types/ai';

export interface AISummaryPanelProps {
  pollId: string;
  variant?: 'full' | 'compact';
}

const HIGHLIGHT_CLASSES = ['ring-2', 'ring-violet-400', 'bg-violet-50/70'];

export function AISummaryPanel(props: AISummaryPanelProps) {
  const { token } = useAuth();
  return <SummaryBody key={props.pollId + ':' + (token ?? '')} {...props} token={token} />;
}

function SummaryBody({
  pollId,
  variant = 'full',
  token,
}: AISummaryPanelProps & { token: string | null }) {
  const [result, setResult] = useState<AISummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Assign deterministic compact reference numbers ([#1], [#2], ...) to cited comment IDs.
  const citationNumbers = useMemo(() => {
    const map = new Map<string, number>();
    if (!result || result.status !== 'OK') return map;
    for (const option of result.prosCons) {
      for (const claim of [...option.pros, ...option.cons]) {
        for (const id of claim.commentIds) {
          if (!map.has(id)) {
            map.set(id, map.size + 1);
          }
        }
      }
    }
    return map;
  }, [result]);

  async function run() {
    setBusy(true);
    setError('');
    setResult(null);
    try {
      setResult(await generateAISummary(pollId, token));
    } catch (e) {
      setError(extractApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  function handleJumpToComment(commentId: string) {
    if (typeof document === 'undefined') return;
    const el = document.getElementById(`comment-${commentId}`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.classList.add(...HIGHLIGHT_CLASSES);
    window.setTimeout(() => {
      el.classList.remove(...HIGHLIGHT_CLASSES);
    }, 2000);
  }

  return (
    <section
      aria-busy={busy}
      className="space-y-4 rounded-2xl border border-violet-200 bg-white p-5 shadow-sm"
    >
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <Sparkles className="h-5 w-5 text-violet-600" aria-hidden="true" />
            <span>AI Decision Summary</span>
          </h2>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-semibold text-violet-800">
          <Sparkles className="h-3 w-3" aria-hidden="true" />
          AI-generated · Google Gemini
        </span>
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={run}
        className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {busy ? (
          <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : (
          <Sparkles className="h-4 w-4" aria-hidden="true" />
        )}
        <span>{busy ? 'Analyzing discussion…' : 'Generate AI Summary'}</span>
      </button>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
        >
          {error}
        </p>
      )}

      {result?.status === 'INSUFFICIENT_DATA' && (
        <p
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900"
        >
          Not enough community discussion yet. At least 3 valid comments are needed for a fair AI
          summary.
        </p>
      )}

      {result?.status === 'UNAVAILABLE' && (
        <p
          role="status"
          className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700"
        >
          AI analysis is temporarily unavailable; verified tallies and comments are still shown.
        </p>
      )}

      {result?.status === 'OK' && (
        <div className="space-y-4">
          <p
            className={`text-sm leading-relaxed text-slate-700 ${
              variant === 'compact' ? 'line-clamp-3' : ''
            }`}
          >
            {result.summary}
          </p>

          <p className="text-xs font-medium tabular-nums text-slate-500">
            Based on {result.basedOnComments} comment{result.basedOnComments === 1 ? '' : 's'} ·{' '}
            {new Date(result.generatedAt).toLocaleString()}
            {result.cached ? ' · Cached' : ''}
          </p>

          {variant === 'full' && (
            <>
              <div className="space-y-3">
                {result.prosCons.map((o) => (
                  <div
                    key={o.optionId}
                    className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5"
                  >
                    <h3 className="text-sm font-bold text-slate-900">{o.optionText}</h3>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {(['pros', 'cons'] as const).map((key) => (
                        <div key={key} className="space-y-1.5">
                          <h4
                            className={`text-xs font-bold uppercase tracking-wide ${
                              key === 'pros' ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {key === 'pros' ? 'Pros' : 'Cons'}
                          </h4>
                          {o[key].length ? (
                            <ul className="space-y-2 text-xs leading-relaxed text-slate-700">
                              {o[key].map((claim, i) => (
                                <li key={i} className="space-y-1">
                                  <span>• {claim.text}</span>
                                  {claim.commentIds.length > 0 && (
                                    <span className="flex flex-wrap items-center gap-1 pt-0.5">
                                      {claim.commentIds.map((commentId, idx) => {
                                        const refNum = citationNumbers.get(commentId) ?? idx + 1;
                                        return (
                                          <button
                                            key={`${commentId}-${idx}`}
                                            type="button"
                                            onClick={() => handleJumpToComment(commentId)}
                                            title={`Jump to cited comment (${commentId})`}
                                            aria-label={`Jump to cited comment #${refNum}`}
                                            className="inline-flex items-center rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-violet-800 transition hover:bg-violet-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-1"
                                          >
                                            [#{refNum}]
                                          </button>
                                        );
                                      })}
                                    </span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-xs text-slate-500">No evidence available.</p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              {result.sentimentScore !== null && (
                <div className="flex items-center justify-between rounded-xl border border-violet-100 bg-violet-50/70 px-3.5 py-2.5 text-xs">
                  <span className="font-semibold text-violet-900">Discussion sentiment</span>
                  <span className="font-bold tabular-nums text-violet-700">
                    {result.sentimentScore.toFixed(2)} (−1 to +1)
                  </span>
                </div>
              )}

              {!!result.missingInformation.length && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                  <strong className="font-semibold">Missing information</strong>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4">
                    {result.missingInformation.map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}

              <Link
                href={`/polls/${pollId}/criteria`}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-violet-700 transition hover:text-violet-800 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2"
              >
                <span>Compare with personal criteria</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </>
          )}
        </div>
      )}
    </section>
  );
}

export default AISummaryPanel;
