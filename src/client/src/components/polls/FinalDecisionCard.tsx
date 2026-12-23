'use client';

import React, { useState } from 'react';
import { AlertCircle, Award, CheckCircle2, Clock, Loader2 } from 'lucide-react';
import { recordDecision } from '@/lib/api/polls';
import { extractApiError } from '@/lib/api/client';
import type { PollDetail } from '@/types/poll';

export interface FinalDecisionCardProps {
  poll: PollDetail;
  isCreator: boolean;
  token: string | null;
  onDecisionRecorded: (updated: PollDetail) => void;
}

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2';

export function FinalDecisionCard({
  poll,
  isCreator,
  token,
  onDecisionRecorded,
}: FinalDecisionCardProps) {
  const [optionId, setOptionId] = useState<string>('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (poll.finalDecision) {
    const decidedDate = new Date(poll.finalDecision.decidedAt);
    const formattedDate = Number.isNaN(decidedDate.getTime())
      ? poll.finalDecision.decidedAt
      : decidedDate.toLocaleString(undefined, {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });

    return (
      <section
        aria-labelledby="final-decision-heading"
        className="rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50/80 to-white p-5 shadow-sm sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
              <Award className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="final-decision-heading"
                className="text-lg font-bold tracking-tight text-slate-900"
              >
                Final Decision
              </h2>
              <p className="text-xs font-medium text-emerald-800">
                Recorded by the poll creator · independent of community vote tallies
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            Official Outcome
          </span>
        </div>

        <div className="mt-4 rounded-xl border border-emerald-200/80 bg-white/90 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
            Chosen Option
          </p>
          <p className="mt-1 text-base font-bold text-slate-900">
            {poll.finalDecision.optionText}
          </p>

          <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
            Creator&apos;s Reasoning
          </p>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
            {poll.finalDecision.reason}
          </p>

          <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            <time dateTime={poll.finalDecision.decidedAt}>Decided on {formattedDate}</time>
          </p>
        </div>
      </section>
    );
  }

  if (poll.isOpen || !isCreator || !token) {
    return null;
  }

  const trimmedReason = reason.trim();
  const canSubmit = Boolean(optionId) && trimmedReason.length >= 1 && trimmedReason.length <= 500;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!optionId) {
      setError('Please select the option you decided on.');
      return;
    }
    if (!trimmedReason) {
      setError('Please provide a short explanation for your final decision.');
      return;
    }

    setSubmitting(true);
    try {
      const updated = await recordDecision(
        poll.id,
        { optionId, reason: trimmedReason },
        token,
      );
      onDecisionRecorded(updated);
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-labelledby="record-decision-heading"
      className="rounded-2xl border-2 border-emerald-200 bg-gradient-to-br from-emerald-50/80 to-white p-5 shadow-sm sm:p-6"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700">
          <Award className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <h2
            id="record-decision-heading"
            className="text-lg font-bold tracking-tight text-slate-900"
          >
            Record Final Decision
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
            This poll is closed. Record your final choice and rationale for participants — it will
            be shown separately from verified community vote totals and may differ from the top
            voted option.
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div>
          <label
            htmlFor="final-decision-option"
            className="block text-xs font-semibold text-slate-700"
          >
            Final Option *
          </label>
          <select
            id="final-decision-option"
            value={optionId}
            disabled={submitting}
            onChange={(e) => setOptionId(e.target.value)}
            className="mt-1.5 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-100 disabled:opacity-60"
          >
            <option value="">Select the option you chose…</option>
            {poll.options.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.text}
              </option>
            ))}
          </select>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="final-decision-reason"
              className="text-xs font-semibold text-slate-700"
            >
              Decision Rationale *
            </label>
            <span className="text-xs font-medium tabular-nums text-slate-500">
              {reason.length}/500
            </span>
          </div>
          <textarea
            id="final-decision-reason"
            rows={3}
            maxLength={500}
            value={reason}
            disabled={submitting}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Explain why you chose this option (budget, constraints, key arguments from the discussion)..."
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-100 disabled:opacity-60"
          />
        </div>

        <button
          type="submit"
          disabled={submitting || !canSubmit}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
        >
          {submitting ? (
            <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{submitting ? 'Recording…' : 'Record Final Decision'}</span>
        </button>
      </form>
    </section>
  );
}
