'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Clock,
  Plus,
  RefreshCw,
  Search,
  Vote,
  CheckCircle2,
  AlertCircle,
  Lock,
} from 'lucide-react';
import { checkBackendHealth } from '@/lib/api/client';
import { getPollById, getSavedPollIds } from '@/lib/api/polls';
import { useAuth } from '@/context/AuthContext';
import type { PollDetail } from '@/types/poll';

function formatDeadline(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function HomePage() {
  const router = useRouter();
  const { token, user, openAuthModal } = useAuth();
  const [polls, setPolls] = useState<PollDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [backendOk, setBackendOk] = useState<boolean | null>(null);
  const [lookupId, setLookupId] = useState('');

  const loadPolls = useCallback(async () => {
    setLoading(true);
    const healthy = await checkBackendHealth();
    setBackendOk(healthy);

    if (!healthy) {
      setPolls([]);
      setLoading(false);
      return;
    }

    const ids = getSavedPollIds();
    const settled = await Promise.allSettled(ids.map((id) => getPollById(id, token)));
    const loaded: PollDetail[] = [];
    for (const item of settled) {
      if (item.status === 'fulfilled') {
        loaded.push(item.value);
      }
    }
    setPolls(loaded);
    setLoading(false);
  }, [token]);

  useEffect(() => {
    loadPolls();
  }, [loadPolls]);

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const id = lookupId.trim();
    if (!id) return;
    router.push(`/polls/${encodeURIComponent(id)}`);
  };

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
          <div className="max-w-2xl space-y-2.5">
            <div className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600">
              {backendOk === true && (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  <span>Backend API Connected (localhost:4000)</span>
                </>
              )}
              {backendOk === false && (
                <>
                  <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
                  <span>Backend Offline — start src/server on port 4000</span>
                </>
              )}
              {backendOk === null && <span>Checking backend status...</span>}
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Community Decision-Making, Backed by Atomic Voting
            </h1>
            <p className="text-sm leading-relaxed text-slate-600">
              Create structured single-choice polls (UC02), share links, and cast verified
              one-vote-per-user ballots with real-time tally charts (UC06).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/create"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              <span>Create New Poll</span>
            </Link>
            {!user && (
              <button
                type="button"
                onClick={openAuthModal}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <span>Sign In (Demo User)</span>
              </button>
            )}
          </div>
        </div>

        {/* Open by UUID bar */}
        <form onSubmit={handleLookup} className="mt-6 flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={lookupId}
              onChange={(e) => setLookupId(e.target.value)}
              placeholder="Open any poll by UUID (e.g. 00000000-0000-4000-8000-0000000000a1)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm text-slate-800 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800"
          >
            <span>Open Poll</span>
            <ArrowRight className="h-4 w-4" />
          </button>
        </form>
      </section>

      {/* Active Polls Feed */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Active &amp; Recent Polls</h2>
            <p className="text-xs text-slate-500">
              Showing seeded sample poll and polls created in this browser session.
            </p>
          </div>
          <button
            type="button"
            onClick={loadPolls}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {loading ? (
          <div className="grid gap-4 md:grid-cols-2">
            {[1, 2].map((i) => (
              <div
                key={i}
                className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white p-6"
              />
            ))}
          </div>
        ) : backendOk === false ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-900">
            <p className="font-semibold">Backend server is not reachable.</p>
            <p className="mt-1 text-xs text-amber-800">
              Run <code className="rounded bg-amber-100 px-1.5 py-0.5">docker compose up -d</code>{' '}
              and <code className="rounded bg-amber-100 px-1.5 py-0.5">npm run dev</code> inside{' '}
              <code className="rounded bg-amber-100 px-1.5 py-0.5">src/server</code>, then click
              Refresh.
            </p>
          </div>
        ) : polls.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
            <Vote className="mx-auto h-10 w-10 text-slate-300" />
            <h3 className="mt-3 text-sm font-semibold text-slate-800">No polls loaded yet</h3>
            <p className="mt-1 text-xs text-slate-500">
              Create your first community poll or seed the database with{' '}
              <code className="rounded bg-slate-100 px-1.5 py-0.5">npm run db:seed</code>.
            </p>
            <Link
              href="/create"
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Poll
            </Link>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {polls.map((poll) => (
              <Link
                key={poll.id}
                href={`/polls/${poll.id}`}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-blue-300 hover:shadow-md"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-semibold text-blue-700">
                      {poll.category}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${
                        poll.isOpen
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {poll.isOpen ? '● Voting Open' : 'Closed'}
                    </span>
                    {poll.visibility === 'UNLISTED' && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-700">
                        <Lock className="h-3 w-3" /> Unlisted
                      </span>
                    )}
                  </div>

                  <h3 className="mt-3 text-base font-bold text-slate-900 group-hover:text-blue-600">
                    {poll.title}
                  </h3>
                  {poll.description && (
                    <p className="mt-1.5 line-clamp-2 text-xs text-slate-600">{poll.description}</p>
                  )}

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {poll.options.slice(0, 4).map((opt) => (
                      <span
                        key={opt.id}
                        className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-700"
                      >
                        {opt.text}
                      </span>
                    ))}
                    {poll.options.length > 4 && (
                      <span className="rounded-md px-2 py-0.5 text-xs text-slate-400">
                        +{poll.options.length - 4} more
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" />
                    Ends {formatDeadline(poll.deadline)}
                  </span>
                  <span className="font-semibold text-slate-700">
                    {poll.results ? `${poll.results.totalVotes} votes` : 'Results hidden'} →
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
