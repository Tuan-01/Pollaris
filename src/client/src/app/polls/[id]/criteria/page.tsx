'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Plus, RotateCcw, Sparkles, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { compareAI } from '@/lib/api/ai';
import { extractApiError } from '@/lib/api/client';
import type { Criterion, AIComparison } from '@/types/ai';

const defaults = (): Criterion[] => [
  { name: 'Cost', weight: 40 },
  { name: 'Quality', weight: 40 },
  { name: 'Convenience', weight: 20 },
];

export default function CriteriaPage({ params }: { params: { id: string } }) {
  const { token, openAuthModal, authReady } = useAuth();
  return (
    <CriteriaBody
      key={params.id + (token ?? '')}
      pollId={params.id}
      token={token}
      openAuthModal={openAuthModal}
      ready={authReady}
    />
  );
}

function CriteriaBody({
  pollId,
  token,
  openAuthModal,
  ready,
}: {
  pollId: string;
  token: string | null;
  openAuthModal: () => void;
  ready: boolean;
}) {
  const [criteria, setCriteria] = useState<Criterion[]>(defaults);
  const [result, setResult] = useState<AIComparison | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const total = criteria.reduce((sum, c) => sum + c.weight, 0);
  const valid = total === 100 && criteria.every((c) => c.name.trim().length > 0);
  const progressWidth = Math.min(total, 100);
  const progressBarColor =
    total === 100 ? 'bg-emerald-500' : total > 100 ? 'bg-rose-500' : 'bg-amber-500';

  function change(next: Criterion[]) {
    setCriteria(next);
    setResult(null);
  }

  async function run() {
    if (!token) {
      openAuthModal();
      return;
    }
    setBusy(true);
    setError('');
    setResult(null);
    try {
      setResult(await compareAI(pollId, criteria, token));
    } catch (e) {
      setError(extractApiError(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Link
          href={`/polls/${pollId}`}
          className="inline-flex items-center gap-1.5 rounded-lg text-sm font-semibold text-slate-600 transition hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to poll</span>
        </Link>
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Personal Criteria Comparison
          </h1>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">
            Weight what matters most to you and compare poll options against community comments.
          </p>
        </div>
      </div>

      <div
        role="status"
        className="flex items-start gap-3 rounded-2xl border border-violet-200 bg-violet-50 p-4 text-sm text-violet-900"
      >
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-violet-100 px-2.5 py-1 text-xs font-semibold text-violet-800">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          AI-generated · Google Gemini
        </span>
        <p className="leading-relaxed">
          Scores are synthesized solely from this poll&apos;s community comments. Your personal
          criteria and weights are never stored.
        </p>
      </div>

      <div className="grid items-start gap-6 md:grid-cols-2">
        <section className="space-y-5 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm sm:p-6">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                Your criteria
              </h2>
              <span
                className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold tabular-nums ${
                  total === 100
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : 'border-amber-200 bg-amber-50 text-amber-700'
                }`}
              >
                Total: {total}%
              </span>
            </div>
            <div
              aria-hidden="true"
              className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
            >
              <div
                className={`h-full rounded-full transition-all duration-200 ${progressBarColor}`}
                style={{ width: `${progressWidth}%` }}
              />
            </div>
          </div>

          <div className="space-y-4">
            {criteria.map((c, i) => (
              <div
                key={i}
                className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/60 p-3.5"
              >
                <div className="flex items-center gap-2">
                  <input
                    aria-label={`Criterion ${i + 1}`}
                    disabled={busy}
                    placeholder="e.g. Budget, Durability"
                    className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 transition focus:border-violet-500 focus:outline-none focus:ring-2 focus:ring-violet-200 disabled:opacity-60"
                    maxLength={40}
                    value={c.name}
                    onChange={(e) =>
                      change(
                        criteria.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)),
                      )
                    }
                  />
                  <span className="w-12 text-right text-sm font-bold tabular-nums text-slate-900">
                    {c.weight}%
                  </span>
                  <button
                    type="button"
                    disabled={busy || criteria.length === 1}
                    aria-label={`Remove criterion ${i + 1}`}
                    title={`Remove criterion ${i + 1}`}
                    onClick={() => change(criteria.filter((_, j) => j !== i))}
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  disabled={busy}
                  aria-label={`Weight for ${c.name || `criterion ${i + 1}`}`}
                  value={c.weight}
                  onChange={(e) =>
                    change(
                      criteria.map((x, j) =>
                        j === i ? { ...x, weight: Number(e.target.value) } : x,
                      ),
                    )
                  }
                  className="w-full cursor-pointer accent-violet-600 disabled:cursor-not-allowed"
                />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || criteria.length >= 6}
              onClick={() => change([...criteria, { name: '', weight: 0 }])}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add criterion</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => change(defaults())}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Reset Weights</span>
            </button>
          </div>

          <button
            type="button"
            disabled={busy || !valid || !ready}
            onClick={run}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>{busy ? 'Comparing with Gemini…' : 'Recalculate Gemini Comparison'}</span>
          </button>

          {!valid && (
            <p
              role="alert"
              className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800"
            >
              Enter a name for every criterion and adjust the weights so they total exactly 100%.
            </p>
          )}
        </section>

        <section
          aria-busy={busy}
          className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm sm:p-6"
        >
          <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
            AI comparison
          </h2>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm font-medium text-rose-700"
            >
              {error}
            </div>
          )}

          {busy && (
            <div aria-hidden="true" className="space-y-3 animate-pulse motion-reduce:animate-none">
              {[0, 1].map((idx) => (
                <div key={idx} className="space-y-2.5 rounded-xl border border-slate-200 p-4">
                  <div className="flex justify-between">
                    <div className="h-4 w-1/2 rounded bg-slate-200" />
                    <div className="h-4 w-12 rounded bg-slate-200" />
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100" />
                  <div className="h-3 w-11/12 rounded bg-slate-200" />
                  <div className="h-3 w-3/4 rounded bg-slate-200" />
                </div>
              ))}
            </div>
          )}

          {!busy && !result && !error && (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-4 py-8 text-center">
              <Sparkles className="mx-auto h-7 w-7 text-violet-400" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-slate-700">
                Set your criteria and run a personalized comparison.
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Gemini will score each option based on verified community discussion.
              </p>
            </div>
          )}

          {result?.status === 'INSUFFICIENT_DATA' && (
            <div
              role="status"
              className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
            >
              Not enough community discussion yet. At least 3 valid comments are needed before AI
              can compare options fairly.
            </div>
          )}

          {result?.status === 'UNAVAILABLE' && (
            <div
              role="status"
              className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700"
            >
              AI comparison is temporarily unavailable. Voting and community comments on the poll
              continue to work normally.
            </div>
          )}

          {result?.status === 'OK' && (
            <div className="space-y-3">
              {result.rankings.map((r, i) => (
                <article
                  key={r.optionId}
                  className={`space-y-2.5 rounded-xl border p-4 ${
                    i === 0
                      ? 'border-violet-200 bg-violet-50/40'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <h3 className="text-base font-bold leading-snug text-slate-900">
                        #{i + 1} {r.optionText}
                      </h3>
                      {i === 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-semibold text-violet-800">
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          Recommended Match
                        </span>
                      )}
                    </div>
                    <strong className="shrink-0 text-base font-extrabold tabular-nums text-violet-700">
                      {r.score.toFixed(0)}/100
                    </strong>
                  </div>

                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-violet-600 transition-all duration-300"
                      style={{ width: `${Math.max(0, Math.min(100, r.score))}%` }}
                    />
                  </div>

                  <p className="text-sm leading-relaxed text-slate-700">{r.rationale}</p>

                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <span className="text-xs font-medium text-slate-500">Evidence:</span>
                    {r.evidenceCommentIds.length > 0 ? (
                      r.evidenceCommentIds.map((commentId, idx) => (
                        <span
                          key={`${commentId}-${idx}`}
                          title={commentId}
                          className="inline-flex items-center rounded-full border border-violet-200 bg-violet-50 px-2.5 py-0.5 font-mono text-xs font-medium tabular-nums text-violet-800"
                        >
                          [Ref #{idx + 1}]
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-slate-500">None identified</span>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}

          {!!result?.missingInformation.length && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-800">
                Missing Information
              </h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-900">
                {result.missingInformation.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          )}

          <p className="text-xs text-slate-500">
            {result?.disclaimer ??
              "AI comparison based only on this poll's comments. The final choice is yours."}
          </p>

          <Link
            href={`/polls/${pollId}`}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
          >
            <span>Return &amp; Vote</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </section>
      </div>
    </div>
  );
}
