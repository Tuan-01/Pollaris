'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bookmark,
  Check,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  Lock,
  RefreshCw,
  Share2,
  SlidersHorizontal,
  Sparkles,
  UserCheck,
  Vote,
} from 'lucide-react';
import { extractApiError } from '@/lib/api/client';
import {
  addBookmark,
  castVote,
  changeVote,
  getPollById,
  removeBookmark,
} from '@/lib/api/polls';
import { useAuth } from '@/context/AuthContext';
import { ResultChart } from '@/components/ResultChart';
import { FinalDecisionCard } from '@/components/polls/FinalDecisionCard';
import { CommentSection } from '@/components/comments/CommentSection';
import { AISummaryPanel } from '@/components/ai/AISummaryPanel';
import { ReportButton } from '@/components/moderation/ReportButton';
import { POLL_CATEGORIES, type PollCategory, type PollDetail, type ResultPolicy } from '@/types/poll';

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2';

function getCategoryLabel(category: PollCategory): string {
  return POLL_CATEGORIES.find((c) => c.value === category)?.label ?? category;
}

function getResultPolicyLabel(policy: ResultPolicy): string {
  switch (policy) {
    case 'ALWAYS':
      return 'Always Visible';
    case 'AFTER_VOTE':
      return 'Visible After Voting';
    case 'AFTER_CLOSE':
      return 'Visible After Close';
  }
}

function formatDateTime(iso: string): string {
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

async function copyUrlToClipboard(url: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(url);
      return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = url;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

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

  const [bookmarkPending, setBookmarkPending] = useState(false);
  const [bookmarkError, setBookmarkError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [liveCommentCount, setLiveCommentCount] = useState<number | null>(null);

  const fetchPoll = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setVoteError(null);
    setVoteSuccessMsg(null);
    setBookmarkError(null);
    try {
      const data = await getPollById(pollId, token);
      setPoll(data);
      // Always synchronize selection with the current viewer's vote (fixes B003).
      setSelectedOptionId(data.myVote ?? null);
      setLiveCommentCount(data.commentCount);
    } catch (err) {
      setLoadError(extractApiError(err).message);
      setPoll(null);
      setSelectedOptionId(null);
    } finally {
      setLoading(false);
    }
  }, [pollId, token]);

  useEffect(() => {
    void fetchPoll();
  }, [fetchPoll]);

  const handleVoteSubmit = async () => {
    if (!poll || !selectedOptionId || !poll.isOpen) return;
    setVoteError(null);
    setVoteSuccessMsg(null);

    if (!token) {
      setVoteError('Please sign in to cast your vote.');
      openAuthModal();
      return;
    }

    const changing = Boolean(poll.myVote && selectedOptionId !== poll.myVote);
    if (poll.myVote && !changing) return;

    setVoting(true);
    try {
      const result = changing
        ? await changeVote(poll.id, selectedOptionId, token)
        : await castVote(poll.id, selectedOptionId, token);

      setPoll(result.poll);
      setSelectedOptionId(result.optionId);
      setVoteSuccessMsg(
        changing
          ? 'Your vote has been updated. Total voter count remains unchanged.'
          : 'Your vote has been recorded.',
      );
    } catch (err) {
      const parsed = extractApiError(err);
      if (parsed.code === 'ALREADY_VOTED') {
        setVoteError('You have already voted in this poll. Refreshing your ballot…');
        void fetchPoll();
      } else if (parsed.code === 'POLL_CLOSED') {
        setVoteError('This poll is now closed and no longer accepts votes.');
        void fetchPoll();
      } else {
        setVoteError(parsed.message);
      }
    } finally {
      setVoting(false);
    }
  };

  const handleToggleBookmark = async () => {
    if (!poll || bookmarkPending) return;
    if (!token) {
      openAuthModal();
      return;
    }

    const nextBookmarked = !poll.isBookmarked;
    setBookmarkPending(true);
    setBookmarkError(null);
    try {
      if (nextBookmarked) {
        await addBookmark(poll.id, token);
      } else {
        await removeBookmark(poll.id, token);
      }
      setPoll((prev) => (prev ? { ...prev, isBookmarked: nextBookmarked } : prev));
    } catch (err) {
      setBookmarkError(extractApiError(err).message);
    } finally {
      setBookmarkPending(false);
    }
  };

  const handleCopyShareLink = async () => {
    const shareUrl = `${window.location.origin}/polls/${pollId}`;
    const ok = await copyUrlToClipboard(shareUrl);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="h-7 w-40 animate-pulse rounded-lg bg-slate-200" />
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-8">
            <div className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white p-6" />
            <div className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white p-6" />
          </div>
          <div className="space-y-6 lg:col-span-4">
            <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white p-6" />
            <div className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white p-6" />
          </div>
        </div>
      </div>
    );
  }

  if (loadError || !poll) {
    return (
      <div
        role="alert"
        className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm"
      >
        <AlertCircle className="mx-auto h-10 w-10 text-rose-500" aria-hidden="true" />
        <h1 className="mt-3 text-xl font-bold text-slate-900">Could not load poll</h1>
        <p className="mt-1 text-sm text-slate-600">{loadError || 'Poll not found.'}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Link
            href="/"
            className={`inline-flex min-h-[40px] items-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 ${FOCUS_RING}`}
          >
            Back to Home
          </Link>
          <button
            type="button"
            onClick={() => void fetchPoll()}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 ${FOCUS_RING}`}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Try Again</span>
          </button>
        </div>
      </div>
    );
  }

  const resultMap = new Map(poll.results?.options.map((r) => [r.optionId, r]) ?? []);
  const hasVoted = Boolean(poll.myVote);
  const isChangingVote = Boolean(poll.isOpen && poll.myVote && selectedOptionId && selectedOptionId !== poll.myVote);
  const canSubmitVote = Boolean(
    poll.isOpen && selectedOptionId && (!hasVoted || isChangingVote) && !voting,
  );
  const votedOptionText = poll.options.find((o) => o.id === poll.myVote)?.text;
  const isCreator = Boolean(user && (user.id === poll.creator.id || poll.isCreator));
  const displayedCommentCount = liveCommentCount ?? poll.commentCount;

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb & Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className={`inline-flex items-center gap-1.5 rounded-lg text-sm font-semibold text-slate-600 transition hover:text-slate-900 ${FOCUS_RING}`}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Polls</span>
        </Link>

        <button
          type="button"
          onClick={() => void fetchPoll()}
          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-600 shadow-sm transition hover:bg-slate-50 ${FOCUS_RING}`}
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {justCreated && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <span>Poll published successfully! Share this link with participants to start voting.</span>
        </div>
      )}

      {/* Two-Column Desktop Layout (8 cols main, 4 cols sidebar) */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* Main Column (8 cols) */}
        <div className="min-w-0 space-y-6 lg:col-span-8">
          {/* 1. Poll Header Card */}
          <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-blue-700">
                {getCategoryLabel(poll.category)}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 ${
                  poll.isOpen ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {poll.isOpen && (
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                )}
                {poll.isOpen ? 'Voting Open' : 'Closed'}
              </span>
              {poll.visibility === 'UNLISTED' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-amber-700">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  Unlisted
                </span>
              )}
              <span className="inline-flex items-center gap-1 font-medium text-slate-500">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                {poll.isOpen ? 'Ends' : 'Closed'} {formatDateTime(poll.deadline)}
              </span>
            </div>

            <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              {poll.title}
            </h1>

            {poll.description && (
              <p className="mt-2.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                {poll.description}
              </p>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <p className="text-xs font-medium text-slate-500">
                Created by <span className="font-semibold text-slate-700">@{poll.creator.username}</span> ·{' '}
                Single Choice
              </p>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={bookmarkPending}
                  aria-pressed={poll.isBookmarked}
                  onClick={handleToggleBookmark}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:cursor-wait disabled:opacity-60 ${FOCUS_RING} ${
                    poll.isBookmarked
                      ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {bookmarkPending ? (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                  ) : (
                    <Bookmark
                      className={`h-3.5 w-3.5 ${poll.isBookmarked ? 'fill-current' : ''}`}
                      aria-hidden="true"
                    />
                  )}
                  <span>{poll.isBookmarked ? 'Bookmarked' : 'Bookmark'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 ${FOCUS_RING}`}
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                      <span className="text-emerald-700">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Share Link</span>
                    </>
                  )}
                </button>

                <ReportButton
                  targetType="POLL"
                  targetId={poll.id}
                  className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 ${FOCUS_RING}`}
                />
              </div>
            </div>

            {bookmarkError && (
              <p role="alert" className="mt-2.5 text-xs font-medium text-rose-700">
                Could not update bookmark: {bookmarkError}
              </p>
            )}
          </section>

          {/* 2. Voting & Live Results Card (UC06 & UC08) */}
          <section
            aria-labelledby="voting-section-heading"
            className="space-y-5 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2
                  id="voting-section-heading"
                  className="text-lg font-bold tracking-tight text-slate-900"
                >
                  Vote &amp; Live Results
                </h2>
                <p className="text-xs font-medium tabular-nums text-slate-500">
                  {poll.results
                    ? `${poll.results.totalVotes.toLocaleString()} verified vote${
                        poll.results.totalVotes === 1 ? '' : 's'
                      }`
                    : getResultPolicyLabel(poll.resultPolicy)}
                </p>
              </div>
            </div>

            {hasVoted && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-900"
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                <span>
                  You voted for <strong>{votedOptionText}</strong>.{' '}
                  {poll.isOpen
                    ? 'You can select another option below to change your vote before the deadline.'
                    : 'This poll is now closed.'}
                </span>
              </div>
            )}

            {!poll.isOpen && (
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-100 px-4 py-3 text-xs font-medium text-slate-700">
                <Lock className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
                <span>This poll is closed. Voting and vote changes are disabled.</span>
              </div>
            )}

            {!user && poll.isOpen && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <UserCheck className="h-4 w-4 text-blue-600" aria-hidden="true" />
                  Browsing as Guest — sign in to cast your vote.
                </span>
                <button
                  type="button"
                  onClick={openAuthModal}
                  className={`rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white transition hover:bg-blue-700 ${FOCUS_RING}`}
                >
                  Sign In
                </button>
              </div>
            )}

            {voteSuccessMsg && (
              <div
                role="status"
                className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                <span>{voteSuccessMsg}</span>
              </div>
            )}

            {voteError && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
                <span>{voteError}</span>
              </div>
            )}

            {/* Option Rows */}
            <fieldset disabled={!poll.isOpen || voting} className="space-y-3">
              <legend className="sr-only">Choose one poll option</legend>
              {poll.options.map((opt) => {
                const stat = resultMap.get(opt.id);
                const pct = stat?.percentage ?? 0;
                const votes = stat?.voteCount ?? 0;
                const isSelected = selectedOptionId === opt.id;
                const isMyVote = poll.myVote === opt.id;

                return (
                  <label
                    key={opt.id}
                    className={`relative block min-h-[48px] overflow-hidden rounded-xl border p-4 transition ${
                      poll.isOpen ? 'cursor-pointer' : 'cursor-default'
                    } ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/40 ring-1 ring-blue-600'
                        : isMyVote
                          ? 'border-blue-300 bg-blue-50/20 hover:border-blue-400'
                          : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    {poll.results && (
                      <div
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-y-0 left-0 transition-all duration-300 ${
                          isSelected || isMyVote ? 'bg-blue-50/80' : 'bg-slate-100/70'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                      />
                    )}

                    <div className="relative z-10 flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <input
                          type="radio"
                          name="poll-option"
                          value={opt.id}
                          checked={isSelected}
                          disabled={!poll.isOpen || voting}
                          onChange={() => {
                            setSelectedOptionId(opt.id);
                            setVoteError(null);
                          }}
                          className="h-4 w-4 shrink-0 border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        <span className="min-w-0 break-words text-sm font-semibold text-slate-900">
                          {opt.text}
                        </span>
                        {isMyVote && (
                          <span className="shrink-0 rounded-full bg-blue-100 px-2.5 py-0.5 text-[11px] font-bold text-blue-700">
                            Your vote
                          </span>
                        )}
                      </div>

                      {poll.results && (
                        <div className="shrink-0 text-right tabular-nums">
                          <div className="text-sm font-bold text-slate-900">{pct}%</div>
                          <div className="text-xs text-slate-500">
                            {votes.toLocaleString()} vote{votes === 1 ? '' : 's'}
                          </div>
                        </div>
                      )}
                    </div>
                  </label>
                );
              })}
            </fieldset>

            {/* Vote Submit / Change Vote Action Row */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={handleVoteSubmit}
                  disabled={!canSubmitVote}
                  className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
                >
                  {voting ? (
                    <Loader2
                      className="h-4 w-4 animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                  ) : (
                    <Vote className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>
                    {voting
                      ? isChangingVote
                        ? 'Updating Vote…'
                        : 'Submitting…'
                      : isChangingVote
                        ? 'Change Vote'
                        : hasVoted
                          ? 'Vote Recorded'
                          : 'Submit Vote'}
                  </span>
                </button>
                {isChangingVote && (
                  <span className="text-xs font-medium text-slate-500">
                    Total voter count remains unchanged.
                  </span>
                )}
              </div>

              <span className="text-xs font-medium text-slate-500">
                {getResultPolicyLabel(poll.resultPolicy)}
              </span>
            </div>

            {/* Live Results Chart (or Hidden Notice) */}
            <div className="border-t border-slate-100 pt-5">
              <div className="mb-3 flex items-center gap-2">
                <BarChart3 className="h-4 w-4 text-blue-600" aria-hidden="true" />
                <h3 className="text-sm font-bold text-slate-900">Vote Distribution</h3>
              </div>

              {poll.results ? (
                <ResultChart options={poll.options} results={poll.results} myVote={poll.myVote} />
              ) : (
                <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-6 py-8 text-center">
                  <Lock className="h-7 w-7 text-slate-400" aria-hidden="true" />
                  <p className="mt-2.5 text-sm font-bold text-slate-900">
                    Results Currently Hidden
                  </p>
                  <p className="mt-1 max-w-sm text-xs text-slate-600">
                    {poll.resultsHiddenReason === 'VOTE_TO_SEE_RESULTS'
                      ? 'Cast your vote above to unlock live community results.'
                      : 'Results will be revealed automatically once this poll closes.'}
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* 3. Final Decision Card (UC11 — visually separated from votes) */}
          <FinalDecisionCard
            poll={poll}
            isCreator={isCreator}
            token={token}
            onDecisionRecorded={(updated) => setPoll(updated)}
          />

          {/* 4. Threaded Community Discussion (UC09) */}
          <CommentSection
            pollId={poll.id}
            options={poll.options}
            onCountChange={setLiveCommentCount}
          />
        </div>

        {/* Right Sidebar (4 cols) */}
        <aside className="min-w-0 space-y-6 lg:sticky lg:top-24 lg:col-span-4">
          {/* AI Decision Summary (UC03) */}
          <AISummaryPanel
            key={`${poll.id}:${user?.id ?? 'guest'}`}
            pollId={poll.id}
            variant="full"
          />

          {/* Personal Criteria Comparison CTA (UC10) */}
          <section className="space-y-3 rounded-2xl border border-violet-200 bg-violet-50/70 p-5 shadow-sm">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-100 text-violet-700">
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 className="text-base font-bold text-slate-900">
                Compare with Personal Criteria
              </h2>
            </div>
            <p className="text-xs leading-relaxed text-slate-700">
              Weight your own priorities (such as cost, quality, or convenience) up to 100% and let
              Google Gemini rank options from community comments. Your weights are private and never
              stored.
            </p>
            <Link
              href={`/polls/${poll.id}/criteria`}
              className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-violet-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-2"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              <span>Compare with Personal Criteria</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </section>

          {/* Poll Info Metadata Card */}
          <section className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Info className="h-4 w-4 text-slate-500" aria-hidden="true" />
              <span>Poll Information</span>
            </h2>
            <dl className="divide-y divide-slate-100 text-xs">
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500">Category</dt>
                <dd className="font-semibold text-slate-900">{getCategoryLabel(poll.category)}</dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500">Visibility</dt>
                <dd className="font-semibold text-slate-900">
                  {poll.visibility === 'UNLISTED' ? 'Unlisted (Link Only)' : 'Public'}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500">Results Policy</dt>
                <dd className="font-semibold text-slate-900">
                  {getResultPolicyLabel(poll.resultPolicy)}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500">Verified Votes</dt>
                <dd className="font-bold tabular-nums text-slate-900">
                  {poll.results ? poll.results.totalVotes.toLocaleString() : 'Hidden'}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500">Comments</dt>
                <dd className="font-bold tabular-nums text-slate-900">
                  {displayedCommentCount.toLocaleString()}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500">Options</dt>
                <dd className="font-bold tabular-nums text-slate-900">{poll.options.length}</dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500">Created</dt>
                <dd className="font-medium text-slate-700">{formatDateTime(poll.createdAt)}</dd>
              </div>
              <div className="flex items-center justify-between py-2">
                <dt className="text-slate-500">Deadline</dt>
                <dd className="font-medium text-slate-700">{formatDateTime(poll.deadline)}</dd>
              </div>
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}
