'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Bookmark,
  BookmarkMinus,
  Check,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  ExternalLink,
  Loader2,
  Lock,
  MessageSquare,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  UserCircle2,
  Users,
  Vote,
  XCircle,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import {
  closePoll,
  deletePoll,
  getBookmarkedPolls,
  getMyPolls,
  removeBookmark,
} from '@/lib/api/polls';
import { extractApiError } from '@/lib/api/client';
import { ConfirmDialog } from '@/components/polls/ConfirmDialog';
import { EditPollModal } from '@/components/polls/EditPollModal';
import { POLL_CATEGORIES, type PollCategory, type PollDetail, type PollSummary } from '@/types/poll';

type MyPollsTab = 'all' | 'active' | 'closed' | 'bookmarked';

interface TabCounts {
  all: number;
  active: number;
  closed: number;
  bookmarked: number;
}

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2';

function getCategoryLabel(category: PollCategory): string {
  return POLL_CATEGORIES.find((c) => c.value === category)?.label ?? category;
}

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

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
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

export default function MyPollsPage() {
  const { user, token, authReady, openAuthModal } = useAuth();

  if (!authReady) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="h-9 w-48 animate-pulse rounded-lg bg-slate-200" />
        <div className="h-12 w-full max-w-md animate-pulse rounded-xl bg-slate-200" />
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
      </div>
    );
  }

  if (!user || !token) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-slate-200/90 bg-white p-8 text-center shadow-sm sm:p-10">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
          <Vote className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-slate-900">
          Sign in to manage your polls
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          View polls you&apos;ve created (including unlisted polls), edit details, close voting
          early, and revisit bookmarked discussions.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={openAuthModal}
            className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 ${FOCUS_RING}`}
          >
            <UserCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>Sign In</span>
          </button>
          <Link
            href="/login"
            className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 ${FOCUS_RING}`}
          >
            <span>Go to Login Page</span>
          </Link>
        </div>
      </div>
    );
  }

  return <MyPollsDashboard key={user.id} token={token} />;
}

function MyPollsDashboard({ token }: { token: string }) {
  const [activeTab, setActiveTab] = useState<MyPollsTab>('all');
  const [polls, setPolls] = useState<PollSummary[]>([]);
  const [counts, setCounts] = useState<TabCounts | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingPoll, setEditingPoll] = useState<PollSummary | null>(null);
  const [closingPoll, setClosingPoll] = useState<PollSummary | null>(null);
  const [deletingPoll, setDeletingPoll] = useState<PollSummary | null>(null);
  const [dialogBusy, setDialogBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [unbookmarkingIds, setUnbookmarkingIds] = useState<Set<string>>(() => new Set());

  // Fetch accurate tab counts whenever the session or mutations change.
  const refreshCounts = useCallback(async () => {
    try {
      const [allMine, saved] = await Promise.all([
        getMyPolls('all', token),
        getBookmarkedPolls(token),
      ]);
      const activeCount = allMine.filter((p) => p.isOpen).length;
      const closedCount = allMine.length - activeCount;
      setCounts({
        all: allMine.length,
        active: activeCount,
        closed: closedCount,
        bookmarked: saved.length,
      });
    } catch {
      // Main tab fetch handles user-facing error display
    }
  }, [token]);

  useEffect(() => {
    void refreshCounts();
  }, [refreshCounts, revision]);

  // Fetch active tab list via its corresponding UC04 endpoint.
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    const request =
      activeTab === 'bookmarked'
        ? getBookmarkedPolls(token)
        : getMyPolls(activeTab, token);

    request
      .then((data) => {
        if (!active) return;
        setPolls(data);
      })
      .catch((err) => {
        if (!active) return;
        setError(extractApiError(err).message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [activeTab, token, revision]);

  const handleCopyLink = async (pollId: string) => {
    const url = `${window.location.origin}/polls/${pollId}`;
    const copied = await copyTextToClipboard(url);
    if (copied) {
      setCopiedId(pollId);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === pollId ? null : prev));
      }, 2000);
    }
  };

  const handlePollSaved = (updated: PollDetail) => {
    setPolls((prev) =>
      prev.map((item) =>
        item.id === updated.id
          ? {
              ...item,
              title: updated.title,
              description: updated.description,
              category: updated.category,
              deadline: updated.deadline,
              status: updated.status,
              isOpen: updated.isOpen,
            }
          : item,
      ),
    );
    setNotice(`Updated "${updated.title}".`);
    void refreshCounts();
  };

  const handleConfirmClose = async () => {
    if (!closingPoll || dialogBusy) return;
    setDialogBusy(true);
    setDialogError(null);
    try {
      const updated = await closePoll(closingPoll.id, token);
      setPolls((prev) => {
        if (activeTab === 'active') {
          return prev.filter((item) => item.id !== updated.id);
        }
        return prev.map((item) =>
          item.id === updated.id ? { ...item, status: 'CLOSED', isOpen: false } : item,
        );
      });
      setNotice(`Closed "${updated.title}". Voting is now locked.`);
      setClosingPoll(null);
      void refreshCounts();
    } catch (err) {
      setDialogError(extractApiError(err).message);
    } finally {
      setDialogBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingPoll || dialogBusy) return;
    setDialogBusy(true);
    setDialogError(null);
    try {
      await deletePoll(deletingPoll.id, token);
      const removedTitle = deletingPoll.title;
      setPolls((prev) => prev.filter((item) => item.id !== deletingPoll.id));
      setNotice(`Deleted "${removedTitle}".`);
      setDeletingPoll(null);
      void refreshCounts();
    } catch (err) {
      setDialogError(extractApiError(err).message);
    } finally {
      setDialogBusy(false);
    }
  };

  const handleRemoveBookmark = async (poll: PollSummary) => {
    if (unbookmarkingIds.has(poll.id)) return;
    setError(null);
    setUnbookmarkingIds((prev) => new Set(prev).add(poll.id));
    try {
      await removeBookmark(poll.id, token);
      setPolls((prev) => prev.filter((item) => item.id !== poll.id));
      setNotice(`Removed "${poll.title}" from bookmarks.`);
      setCounts((prev) =>
        prev ? { ...prev, bookmarked: Math.max(0, prev.bookmarked - 1) } : prev,
      );
    } catch (err) {
      setError(extractApiError(err).message);
    } finally {
      setUnbookmarkingIds((prev) => {
        const next = new Set(prev);
        next.delete(poll.id);
        return next;
      });
    }
  };

  const tabs: { id: MyPollsTab; label: string; count: number | null }[] = [
    { id: 'all', label: 'All', count: counts ? counts.all : null },
    { id: 'active', label: 'Active', count: counts ? counts.active : null },
    { id: 'closed', label: 'Closed', count: counts ? counts.closed : null },
    { id: 'bookmarked', label: 'Bookmarked', count: counts ? counts.bookmarked : null },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            My Polls
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage polls you created (including unlisted links) and revisit saved polls.
          </p>
        </div>

        <Link
          href="/create"
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 ${FOCUS_RING}`}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Create New Poll</span>
        </Link>
      </header>

      {/* Tabs & Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter your polls"
          className="inline-flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm"
        >
          {tabs.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => {
                  setActiveTab(tab.id);
                  setNotice(null);
                }}
                className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${FOCUS_RING} ${
                  selected
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {tab.id === 'bookmarked' && <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{tab.label}</span>
                {tab.count !== null && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${
                      selected ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => setRevision((v) => v + 1)}
          className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
        >
          <RefreshCw
            className={`h-4 w-4 ${loading ? 'animate-spin motion-reduce:animate-none' : ''}`}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </button>
      </div>

      {/* Inline Feedback Banners */}
      {notice && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <div className="flex items-center gap-2 font-medium">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setRevision((v) => v + 1)}
            className={`rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 ${FOCUS_RING}`}
          >
            Try again
          </button>
        </div>
      )}

      {/* Poll List */}
      <section aria-label={`${activeTab} polls`} aria-busy={loading}>
        {loading ? (
          <div
            aria-hidden="true"
            className="grid animate-pulse gap-4 motion-reduce:animate-none md:grid-cols-2"
          >
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-52 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
              >
                <div className="flex gap-2">
                  <div className="h-6 w-24 rounded-full bg-slate-200" />
                  <div className="h-6 w-16 rounded-full bg-slate-200" />
                </div>
                <div className="mt-4 h-5 w-11/12 rounded bg-slate-200" />
                <div className="mt-2 h-4 w-2/3 rounded bg-slate-200" />
                <div className="mt-8 h-9 w-full rounded-xl bg-slate-100" />
              </div>
            ))}
          </div>
        ) : polls.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white/80 px-6 py-12 text-center">
            {activeTab === 'bookmarked' ? (
              <Bookmark className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
            ) : (
              <Vote className="mx-auto h-10 w-10 text-slate-300" aria-hidden="true" />
            )}
            <h2 className="mt-3 text-base font-bold text-slate-900">
              {activeTab === 'bookmarked'
                ? 'No bookmarked polls yet'
                : activeTab === 'active'
                  ? 'No open polls right now'
                  : activeTab === 'closed'
                    ? 'No closed polls yet'
                    : "You haven't created any polls yet"}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              {activeTab === 'bookmarked'
                ? 'Bookmark interesting polls on Home or Explore to track their discussion here.'
                : activeTab === 'closed'
                  ? 'Polls will appear here once their deadline passes or you close them early.'
                  : 'Create your first poll and share it with your community or team.'}
            </p>
            <div className="mt-5 flex justify-center">
              {activeTab === 'bookmarked' ? (
                <Link
                  href="/explore"
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 ${FOCUS_RING}`}
                >
                  <Compass className="h-4 w-4" aria-hidden="true" />
                  <span>Explore Polls</span>
                </Link>
              ) : (
                <Link
                  href="/create"
                  className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 ${FOCUS_RING}`}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Create New Poll</span>
                </Link>
              )}
            </div>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {polls.map((poll) => {
              const isBookmarkedTab = activeTab === 'bookmarked';
              const isCopied = copiedId === poll.id;
              const removingBookmark = unbookmarkingIds.has(poll.id);

              return (
                <article
                  key={poll.id}
                  className="flex min-w-0 flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm transition hover:border-slate-300 sm:p-6"
                >
                  <div>
                    {/* Status & Metadata Badges */}
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                      <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-blue-700">
                        {getCategoryLabel(poll.category)}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 ${
                          poll.isOpen
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {poll.isOpen && (
                          <span
                            aria-hidden="true"
                            className="h-1.5 w-1.5 rounded-full bg-emerald-500"
                          />
                        )}
                        {poll.isOpen ? 'Open' : 'Closed'}
                      </span>
                      {poll.visibility === 'UNLISTED' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-amber-700">
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          Unlisted
                        </span>
                      )}
                      {poll.hasFinalDecision && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          Decided
                        </span>
                      )}
                    </div>

                    {/* Title & Description */}
                    <h2 className="mt-3 text-base font-bold leading-snug text-slate-900">
                      <Link
                        href={`/polls/${poll.id}`}
                        className={`rounded hover:text-blue-700 ${FOCUS_RING}`}
                      >
                        <span className="line-clamp-2 [overflow-wrap:anywhere]">{poll.title}</span>
                      </Link>
                    </h2>

                    {poll.description && (
                      <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-slate-600 [overflow-wrap:anywhere]">
                        {poll.description}
                      </p>
                    )}

                    {/* Metrics */}
                    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-medium text-slate-500">
                      {isBookmarkedTab && (
                        <span className="truncate text-slate-600">@{poll.creator.username}</span>
                      )}
                      <span className="inline-flex items-center gap-1 tabular-nums text-slate-700">
                        <Users className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        {poll.totalVotes.toLocaleString()} vote{poll.totalVotes === 1 ? '' : 's'}
                      </span>
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <MessageSquare className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        {poll.commentCount.toLocaleString()} comment
                        {poll.commentCount === 1 ? '' : 's'}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                        {poll.isOpen ? 'Ends' : 'Closed'} {formatDeadline(poll.deadline)}
                      </span>
                    </div>
                  </div>

                  {/* Action Bar */}
                  <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                    {isBookmarkedTab ? (
                      <>
                        <Link
                          href={`/polls/${poll.id}`}
                          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 ${FOCUS_RING}`}
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Open Poll</span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleCopyLink(poll.id)}
                          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 ${FOCUS_RING}`}
                        >
                          {isCopied ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                              <span className="text-emerald-700">Copied!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Copy Link</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={removingBookmark}
                          onClick={() => handleRemoveBookmark(poll)}
                          className={`ml-auto inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
                        >
                          {removingBookmark ? (
                            <Loader2
                              className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                              aria-hidden="true"
                            />
                          ) : (
                            <BookmarkMinus className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>Remove Bookmark</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={!poll.isOpen}
                          title={poll.isOpen ? 'Edit poll details' : 'Closed polls cannot be edited'}
                          onClick={() => setEditingPoll(poll)}
                          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45 ${FOCUS_RING}`}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </button>

                        {poll.isOpen && (
                          <button
                            type="button"
                            onClick={() => {
                              setDialogError(null);
                              setClosingPoll(poll);
                            }}
                            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700 transition hover:bg-amber-100 ${FOCUS_RING}`}
                          >
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Close Early</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleCopyLink(poll.id)}
                          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 ${FOCUS_RING}`}
                        >
                          {isCopied ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                              <span className="text-emerald-700">Copied!</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Copy Link</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setDialogError(null);
                            setDeletingPoll(poll);
                          }}
                          className={`ml-auto inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 ${FOCUS_RING}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Edit Poll Modal */}
      <EditPollModal
        poll={editingPoll}
        token={token}
        onClose={() => setEditingPoll(null)}
        onSaved={handlePollSaved}
      />

      {/* Close Early Confirm Dialog */}
      <ConfirmDialog
        open={Boolean(closingPoll)}
        title="Close poll early?"
        description={
          closingPoll
            ? `Closing "${closingPoll.title}" will immediately stop new votes and notify voters that results are final. You can record a final decision afterward.`
            : ''
        }
        confirmLabel={dialogBusy ? 'Closing…' : 'Close Poll'}
        variant="warning"
        busy={dialogBusy}
        error={dialogError}
        onConfirm={handleConfirmClose}
        onCancel={() => {
          setClosingPoll(null);
          setDialogError(null);
        }}
      />

      {/* Delete Poll Confirm Dialog */}
      <ConfirmDialog
        open={Boolean(deletingPoll)}
        title="Delete poll permanently?"
        description={
          deletingPoll
            ? `Are you sure you want to permanently delete "${deletingPoll.title}" along with all votes and comments? This action cannot be undone.`
            : ''
        }
        confirmLabel={dialogBusy ? 'Deleting…' : 'Delete Permanently'}
        variant="danger"
        busy={dialogBusy}
        error={dialogError}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          setDeletingPoll(null);
          setDialogError(null);
        }}
      />
    </div>
  );
}
