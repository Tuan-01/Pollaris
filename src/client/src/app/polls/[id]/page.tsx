'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Clock,
  Copy,
  Lock,
  RefreshCw,
  Share2,
  UserCheck,
  Vote,
} from 'lucide-react';
import { extractApiError } from '@/lib/api/client';
import { castVote, getPollById, rememberPollId } from '@/lib/api/polls';
import { useAuth } from '@/context/AuthContext';
import { ResultChart } from '@/components/ResultChart';
import type { PollDetail } from '@/types/poll';

export default function PollDetailPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const pollId = params.id;
  const justCreated = searchParams.get('created') === '1';

  const { token, user, openAuthModal } = useAuth();

  const [poll, setPoll] = useState<PollDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [voting, setVoting] = useState(false);
  const [voteError, setVoteError] = useState<string | null>(null);
  const [voteSuccessMsg, setVoteSuccessMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const fetchPoll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await getPollById(pollId, token);
      setPoll(data);
      rememberPollId(data.id);
      if (data.myVote) {
        setSelectedOptionId(data.myVote);
      }
      // Note: intentionally does not clear selectedOptionId when switching to a user who has not voted yet (see QA defect B003)
    } catch (err) {
      setLoadError(extractApiError(err).message);
      setPoll(null);
    } finally {
      setLoading(false);
    }
  }, [pollId, token]);

  useEffect(() => {
    fetchPoll();
  }, [fetchPoll]);

  const handleVoteSubmit = async () => {
    if (!poll || !selectedOptionId) return;
    setVoteError(null);
    setVoteSuccessMsg(null);

    if (!token) {
      setVoteError('Please sign in to cast your vote.');
      openAuthModal();
      return;
    }

    setVoting(true);
    try {
      const result = await castVote(poll.id, selectedOptionId, token);
      setPoll(result.poll);
      setSelectedOptionId(result.optionId);
      setVoteSuccessMsg('Your vote has been recorded atomically!');
    } catch (err) {
      const parsed = extractApiError(err);
      if (parsed.code === 'ALREADY_VOTED') {
        setVoteError('You have already voted in this poll.');
        fetchPoll();
      } else if (parsed.code === 'POLL_CLOSED') {
        setVoteError('This poll is now closed and no longer accepts votes.');
        fetchPoll();
      } else {
        setVoteError(parsed.message);
      }
    } finally {
      setVoting(false);
    }
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-8 w-40 animate-pulse rounded-lg bg-slate-200" />
        <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white p-6" />
      </div>
    );
  }

  if (loadError || !poll) {
    return (
      <div className="rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm">
        <AlertCircle className="mx-auto h-10 w-10 text-red-500" />
        <h2 className="mt-3 text-lg font-bold text-slate-900">Could not load poll</h2>
        <p className="mt-1 text-sm text-slate-600">{loadError || 'Poll not found.'}</p>
        <div className="mt-5 flex justify-center gap-3">
          <Link
            href="/"
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Back to Explore
          </Link>
          <button
            type="button"
            onClick={fetchPoll}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  const resultMap = new Map(poll.results?.options.map((r) => [r.optionId, r]) ?? []);
  const hasVoted = Boolean(poll.myVote);
  const canVote = poll.isOpen && !hasVoted;
  const votedOptionText = poll.options.find((o) => o.id === poll.myVote)?.text;

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-blue-600 hover:text-blue-700"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Explore Feeds</span>
        </Link>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchPoll}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleCopyShareLink}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {copied ? (
              <>
                <Copy className="h-3.5 w-3.5 text-emerald-600" />
                <span className="text-emerald-700">Copied!</span>
              </>
            ) : (
              <>
                <Share2 className="h-3.5 w-3.5" />
                <span>Share</span>
              </>
            )}
          </button>
        </div>
      </div>

      {justCreated && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            <span>Poll published successfully! Share this URL with participants to start voting.</span>
          </div>
        </div>
      )}

      {/* Poll Header Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-semibold text-blue-700">
            {poll.category}
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 font-semibold ${
              poll.isOpen ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'
            }`}
          >
            {poll.isOpen ? '● Voting Open' : '● Closed'}
          </span>
          <span className="inline-flex items-center gap-1 text-slate-500">
            <Clock className="h-3.5 w-3.5" />
            Ends {new Date(poll.deadline).toLocaleString()}
          </span>
          <span className="text-slate-400">• Single Choice Poll • by @{poll.creator.username}</span>
        </div>

        <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900">{poll.title}</h1>
        {poll.description && (
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{poll.description}</p>
        )}
      </section>

      {/* Main Two-Column Voting & Live Chart Area */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: OptionVoteSelector */}
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900">Cast Your Vote &amp; Live Distribution</h2>
              <p className="text-xs text-slate-500">
                {poll.results
                  ? `Total Verified Votes: ${poll.results.totalVotes} • Atomic PostgreSQL Transaction`
                  : 'Vote tallies follow poll result policy'}
              </p>
            </div>
          </div>

          {hasVoted && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>
                You voted for <strong>{votedOptionText}</strong>. Duplicate voting is prevented by
                the database.
              </span>
            </div>
          )}

          {!poll.isOpen && (
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-100 px-4 py-3 text-xs font-medium text-slate-700">
              <Lock className="h-4 w-4 shrink-0 text-slate-500" />
              <span>This poll is now closed. Voting controls are disabled.</span>
            </div>
          )}

          {!user && poll.isOpen && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900">
              <span className="inline-flex items-center gap-1.5">
                <UserCheck className="h-4 w-4 text-blue-600" />
                Browsing as Guest — sign in to submit your vote.
              </span>
              <button
                type="button"
                onClick={openAuthModal}
                className="rounded-lg bg-blue-600 px-3 py-1 font-semibold text-white hover:bg-blue-700"
              >
                Sign In
              </button>
            </div>
          )}

          {voteSuccessMsg && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
              {voteSuccessMsg}
            </div>
          )}

          {voteError && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800">
              <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
              <span>{voteError}</span>
            </div>
          )}

          <div className="space-y-3">
            {poll.options.map((opt) => {
              const stat = resultMap.get(opt.id);
              const pct = stat?.percentage ?? 0;
              const votes = stat?.voteCount ?? 0;
              const isSelected = selectedOptionId === opt.id;
              const isMyVote = poll.myVote === opt.id;

              return (
                <label
                  key={opt.id}
                  className={`block rounded-xl border p-4 transition ${
                    canVote ? 'cursor-pointer' : 'cursor-default'
                  } ${
                    isSelected || isMyVote
                      ? 'border-blue-600 bg-blue-50/40 ring-1 ring-blue-600'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <input
                        type="radio"
                        name="poll-option"
                        value={opt.id}
                        checked={isSelected}
                        disabled={!canVote}
                        onChange={() => setSelectedOptionId(opt.id)}
                        className="h-4 w-4 border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span className="text-sm font-semibold text-slate-900">{opt.text}</span>
                      {isMyVote && (
                        <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold uppercase text-blue-700">
                          Your Vote
                        </span>
                      )}
                    </div>

                    {poll.results && (
                      <div className="text-right">
                        <div className="text-sm font-bold text-blue-600">{pct}%</div>
                        <div className="text-[11px] text-slate-500">
                          {votes} vote{votes === 1 ? '' : 's'}
                        </div>
                      </div>
                    )}
                  </div>

                  {poll.results && (
                    <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          isMyVote ? 'bg-blue-600' : 'bg-blue-400'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                      />
                    </div>
                  )}
                </label>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={handleVoteSubmit}
              disabled={!canVote || !selectedOptionId || voting}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Vote className="h-4 w-4" />
              <span>{voting ? 'Submitting...' : hasVoted ? 'Vote Recorded' : 'Submit Vote'}</span>
            </button>
            <span className="text-xs text-slate-400">Policy: {poll.resultPolicy}</span>
          </div>
        </section>

        {/* Right: Live Results Chart */}
        <aside className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-blue-600" />
            <h2 className="text-base font-bold text-slate-900">Live Results Chart</h2>
          </div>

          {poll.results ? (
            <>
              <ResultChart options={poll.options} results={poll.results} myVote={poll.myVote} />
              <div className="rounded-xl bg-slate-50 p-3.5 text-xs text-slate-600">
                <div className="flex justify-between">
                  <span>Total Verified Votes</span>
                  <span className="font-bold text-slate-900">{poll.results.totalVotes}</span>
                </div>
                <div className="mt-1 flex justify-between">
                  <span>Options Count</span>
                  <span className="font-bold text-slate-900">{poll.options.length}</span>
                </div>
              </div>
            </>
          ) : (
            <div className="flex h-56 flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
              <Lock className="h-8 w-8 text-slate-400" />
              <p className="mt-3 text-sm font-semibold text-slate-800">Results Currently Hidden</p>
              <p className="mt-1 text-xs text-slate-500">
                {poll.resultsHiddenReason === 'VOTE_TO_SEE_RESULTS'
                  ? 'Cast your vote to unlock live community results.'
                  : 'Results will be revealed after the poll closes.'}
              </p>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
