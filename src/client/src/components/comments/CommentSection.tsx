'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  MessageSquare,
  RefreshCw,
  Send,
  UserCircle2,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { createComment, deleteComment, getComments, toggleUpvote } from '@/lib/api/comments';
import { extractApiError } from '@/lib/api/client';
import { ConfirmDialog } from '@/components/polls/ConfirmDialog';
import { CommentItem } from './CommentItem';
import type { CommentNode } from '@/types/comment';
import type { PollOption } from '@/types/poll';

export interface CommentSectionProps {
  pollId: string;
  options: PollOption[];
  onCountChange?: (activeCount: number) => void;
}

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2';

function countActiveComments(nodes: CommentNode[]): number {
  let total = 0;
  for (const node of nodes) {
    if (!node.isDeleted) total += 1;
    if (node.replies.length > 0) total += countActiveComments(node.replies);
  }
  return total;
}

function updateCommentUpvoteInTree(
  nodes: CommentNode[],
  targetId: string,
  upvoteCount: number,
  upvotedByMe: boolean,
): CommentNode[] {
  return nodes.map((node) => {
    if (node.id === targetId) {
      return { ...node, upvoteCount, upvotedByMe };
    }
    if (node.replies.length > 0) {
      return {
        ...node,
        replies: updateCommentUpvoteInTree(node.replies, targetId, upvoteCount, upvotedByMe),
      };
    }
    return node;
  });
}

function formatCommentApiError(err: unknown): string {
  const parsed = extractApiError(err);
  if (parsed.code === 'TOO_MANY_REQUESTS') {
    return 'You are commenting too quickly. Please wait a moment and try again.';
  }
  return parsed.message;
}

export function CommentSection({ pollId, options, onCountChange }: CommentSectionProps) {
  const { user, token, openAuthModal } = useAuth();

  const [comments, setComments] = useState<CommentNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [content, setContent] = useState('');
  const [optionId, setOptionId] = useState('');
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);

  const [upvotePendingIds, setUpvotePendingIds] = useState<Set<string>>(() => new Set());
  const [actionError, setActionError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<CommentNode | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const fetchComments = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await getComments(pollId, token);
      setComments(data);
      onCountChange?.(countActiveComments(data));
    } catch (err) {
      setLoadError(extractApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [pollId, token, onCountChange]);

  useEffect(() => {
    void fetchComments();
  }, [fetchComments]);

  const handleRootSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPostError(null);
    if (!token) {
      openAuthModal();
      return;
    }

    const trimmed = content.trim();
    if (!trimmed) {
      setPostError('Please write a comment before posting.');
      return;
    }
    if (trimmed.length > 1000) {
      setPostError('Comments must be at most 1000 characters.');
      return;
    }

    setPosting(true);
    try {
      await createComment(
        pollId,
        {
          content: trimmed,
          ...(optionId ? { optionId } : {}),
        },
        token,
      );
      setContent('');
      setOptionId('');
      await fetchComments();
    } catch (err) {
      setPostError(formatCommentApiError(err));
    } finally {
      setPosting(false);
    }
  };

  const handleSubmitReply = async (parentId: string, replyText: string, replyOptionId?: string) => {
    if (!token) {
      openAuthModal();
      return;
    }
    try {
      await createComment(
        pollId,
        {
          parentId,
          content: replyText,
          ...(replyOptionId ? { optionId: replyOptionId } : {}),
        },
        token,
      );
      await fetchComments();
    } catch (err) {
      throw new Error(formatCommentApiError(err));
    }
  };

  const handleToggleUpvote = async (commentId: string) => {
    if (!token) {
      openAuthModal();
      return;
    }
    if (upvotePendingIds.has(commentId)) return;

    setActionError(null);
    setUpvotePendingIds((prev) => new Set(prev).add(commentId));
    try {
      const result = await toggleUpvote(commentId, token);
      setComments((prev) =>
        updateCommentUpvoteInTree(prev, commentId, result.upvoteCount, result.upvotedByMe),
      );
    } catch (err) {
      setActionError(extractApiError(err).message);
    } finally {
      setUpvotePendingIds((prev) => {
        const next = new Set(prev);
        next.delete(commentId);
        return next;
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !token || deleteBusy) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await deleteComment(deleteTarget.id, token);
      setDeleteTarget(null);
      await fetchComments();
    } catch (err) {
      setDeleteError(extractApiError(err).message);
    } finally {
      setDeleteBusy(false);
    }
  };

  const activeCount = countActiveComments(comments);

  return (
    <section
      aria-labelledby="discussion-heading"
      className="space-y-5 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-5 w-5 text-blue-600" aria-hidden="true" />
          <h2 id="discussion-heading" className="text-lg font-bold tracking-tight text-slate-900">
            Community Discussion
          </h2>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-slate-600">
            {activeCount}
          </span>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void fetchComments()}
          className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-50 ${FOCUS_RING}`}
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading ? 'animate-spin motion-reduce:animate-none' : ''}`}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </button>
      </div>

      {/* Root Comment Composer */}
      {user && token ? (
        <form
          onSubmit={handleRootSubmit}
          className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4"
        >
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="root-comment-input" className="text-xs font-semibold text-slate-700">
              Share your perspective
            </label>
            <span className="text-xs font-medium tabular-nums text-slate-500">
              {content.length}/1000
            </span>
          </div>

          <textarea
            id="root-comment-input"
            rows={3}
            maxLength={1000}
            value={content}
            disabled={posting}
            onChange={(e) => {
              setContent(e.target.value);
              if (postError) setPostError(null);
            }}
            placeholder="Explain your reasoning, trade-offs, or experience with an option..."
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:opacity-60"
          />

          {postError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
              <span>{postError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <label htmlFor="comment-option-tag" className="text-xs font-medium text-slate-600">
                Related option:
              </label>
              <select
                id="comment-option-tag"
                value={optionId}
                disabled={posting}
                onChange={(e) => setOptionId(e.target.value)}
                className="h-9 max-w-[240px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              >
                <option value="">General discussion</option>
                {options.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.text}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={posting || !content.trim()}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
            >
              {posting ? (
                <Loader2
                  className="h-4 w-4 animate-spin motion-reduce:animate-none"
                  aria-hidden="true"
                />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{posting ? 'Posting…' : 'Post Comment'}</span>
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3.5 text-sm text-slate-700">
          <div className="flex items-center gap-2">
            <UserCircle2 className="h-5 w-5 shrink-0 text-slate-500" aria-hidden="true" />
            <span>Sign in to share your reasoning, reply to others, or upvote helpful comments.</span>
          </div>
          <button
            type="button"
            onClick={openAuthModal}
            className={`inline-flex min-h-[38px] items-center rounded-lg bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 ${FOCUS_RING}`}
          >
            Sign In
          </button>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}

      {/* Comment List States */}
      {loading ? (
        <div
          aria-hidden="true"
          className="space-y-3 animate-pulse motion-reduce:animate-none"
        >
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="rounded-xl border border-slate-200 p-4">
              <div className="flex items-center gap-2">
                <div className="h-7 w-7 rounded-full bg-slate-200" />
                <div className="h-3.5 w-32 rounded bg-slate-200" />
              </div>
              <div className="mt-3 h-3.5 w-11/12 rounded bg-slate-200" />
              <div className="mt-2 h-3.5 w-2/3 rounded bg-slate-200" />
            </div>
          ))}
        </div>
      ) : loadError ? (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50/70 p-6 text-center"
        >
          <AlertCircle className="mx-auto h-7 w-7 text-rose-500" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-slate-900">Could not load discussion</p>
          <p className="mt-1 text-xs text-slate-600">{loadError}</p>
          <button
            type="button"
            onClick={() => void fetchComments()}
            className={`mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-blue-700 ${FOCUS_RING}`}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Try again</span>
          </button>
        </div>
      ) : comments.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-6 py-10 text-center">
          <MessageSquare className="mx-auto h-8 w-8 text-slate-300" aria-hidden="true" />
          <h3 className="mt-2.5 text-sm font-bold text-slate-900">No comments yet</h3>
          <p className="mt-1 text-xs text-slate-500">
            Be the first to share pros, cons, or context for the community.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {comments.map((comment) => (
            <CommentItem
              key={comment.id}
              comment={comment}
              options={options}
              currentUser={user}
              upvotePendingIds={upvotePendingIds}
              onToggleUpvote={handleToggleUpvote}
              onSubmitReply={handleSubmitReply}
              onRequestDelete={(target) => {
                setDeleteError(null);
                setDeleteTarget(target);
              }}
              onRequireAuth={openAuthModal}
            />
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete comment?"
        description="This comment's text will be replaced with a deleted placeholder so any replies underneath stay intact."
        confirmLabel={deleteBusy ? 'Deleting…' : 'Delete Comment'}
        variant="danger"
        busy={deleteBusy}
        error={deleteError}
        onConfirm={handleConfirmDelete}
        onCancel={() => {
          setDeleteTarget(null);
          setDeleteError(null);
        }}
      />
    </section>
  );
}
