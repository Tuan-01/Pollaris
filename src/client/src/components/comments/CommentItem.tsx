'use client';

import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  MessageSquareReply,
  Tag,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { ReportButton } from '@/components/moderation/ReportButton';
import type { AuthUser } from '@/types/auth';
import type { CommentNode } from '@/types/comment';
import type { PollOption } from '@/types/poll';

export interface CommentItemProps {
  comment: CommentNode;
  options: PollOption[];
  currentUser: AuthUser | null;
  depth?: number;
  upvotePendingIds: Set<string>;
  onToggleUpvote: (commentId: string) => void;
  onSubmitReply: (parentId: string, content: string, optionId?: string) => Promise<void>;
  onRequestDelete: (comment: CommentNode) => void;
  onRequireAuth: () => void;
}

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2';

function formatCommentTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const diffSec = Math.round((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'just now';
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function CommentItem({
  comment,
  options,
  currentUser,
  depth = 0,
  upvotePendingIds,
  onToggleUpvote,
  onSubmitReply,
  onRequestDelete,
  onRequireAuth,
}: CommentItemProps) {
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyContent, setReplyContent] = useState('');
  const [replyOptionId, setReplyOptionId] = useState('');
  const [replySubmitting, setReplySubmitting] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  const authorName = comment.author?.displayName || comment.author?.username || 'Deleted user';
  const authorHandle = comment.author?.username ? `@${comment.author.username}` : '';
  const initials = authorName.trim().slice(0, 2).toUpperCase() || '??';

  const canDelete = Boolean(
    currentUser &&
      (currentUser.id === comment.author?.id || currentUser.role === 'ADMIN'),
  );
  const canReport = !currentUser || currentUser.id !== comment.author?.id;
  const upvotePending = upvotePendingIds.has(comment.id);

  const handleOpenReply = () => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setReplyError(null);
    setReplyOpen((prev) => !prev);
  };

  const handleReplyFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = replyContent.trim();
    if (!trimmed) {
      setReplyError('Please enter a reply before submitting.');
      return;
    }
    setReplySubmitting(true);
    setReplyError(null);
    try {
      await onSubmitReply(comment.id, trimmed, replyOptionId || undefined);
      setReplyContent('');
      setReplyOptionId('');
      setReplyOpen(false);
    } catch (err) {
      setReplyError(err instanceof Error ? err.message : 'Unable to post reply.');
    } finally {
      setReplySubmitting(false);
    }
  };

  return (
    <div className="space-y-3">
      <article
        id={`comment-${comment.id}`}
        className="scroll-mt-24 rounded-xl border border-slate-200/90 bg-white p-4 transition-all duration-300"
      >
        {comment.isDeleted ? (
          <div className="rounded-lg bg-slate-50 px-3.5 py-2.5 text-sm italic text-slate-500">
            This comment has been deleted.
          </div>
        ) : (
          <>
            {/* Comment Header */}
            <div className="flex flex-wrap items-center gap-2">
              <span
                aria-hidden="true"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-slate-700"
              >
                {initials}
              </span>

              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-sm font-bold text-slate-900">{authorName}</span>
                {authorHandle && (
                  <span className="text-xs font-medium text-slate-500">{authorHandle}</span>
                )}
                {comment.voterBadge && (
                  <span
                    title={`Verified voter · voted for "${comment.voterBadge.optionText}"`}
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700"
                  >
                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                    Verified Voter
                  </span>
                )}
                {comment.optionTag && (
                  <span
                    title={`Tagged option: ${comment.optionTag.text}`}
                    className="inline-flex max-w-[220px] items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700"
                  >
                    <Tag className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">{comment.optionTag.text}</span>
                  </span>
                )}
                <time
                  dateTime={comment.createdAt}
                  title={new Date(comment.createdAt).toLocaleString()}
                  className="text-xs font-medium text-slate-500"
                >
                  · {formatCommentTime(comment.createdAt)}
                </time>
              </div>
            </div>

            {/* Comment Content */}
            <p className="mt-2.5 whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700">
              {comment.content}
            </p>

            {/* Footer Action Row */}
            <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
              <button
                type="button"
                disabled={upvotePending}
                aria-pressed={comment.upvotedByMe}
                aria-label={
                  comment.upvotedByMe
                    ? `Remove upvote (${comment.upvoteCount})`
                    : `Upvote comment (${comment.upvoteCount})`
                }
                onClick={() => onToggleUpvote(comment.id)}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition disabled:cursor-wait disabled:opacity-60 ${FOCUS_RING} ${
                  comment.upvotedByMe
                    ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <ThumbsUp
                  className={`h-3.5 w-3.5 ${comment.upvotedByMe ? 'fill-current' : ''}`}
                  aria-hidden="true"
                />
                <span className="tabular-nums">{comment.upvoteCount}</span>
              </button>

              <button
                type="button"
                onClick={handleOpenReply}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 ${FOCUS_RING}`}
              >
                <MessageSquareReply className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reply</span>
              </button>

              {canReport && (
                <ReportButton
                  targetType="COMMENT"
                  targetId={comment.id}
                  className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-500 transition hover:bg-rose-50 hover:text-rose-700 ${FOCUS_RING}`}
                />
              )}

              {canDelete && (
                <button
                  type="button"
                  onClick={() => onRequestDelete(comment)}
                  className={`ml-auto inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-500 transition hover:bg-rose-50 hover:text-rose-700 ${FOCUS_RING}`}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Delete</span>
                </button>
              )}
            </div>

            {/* Inline Reply Composer */}
            {replyOpen && (
              <form
                onSubmit={handleReplyFormSubmit}
                className="mt-3 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={`reply-input-${comment.id}`}
                    className="text-xs font-semibold text-slate-700"
                  >
                    Replying to {authorName}
                  </label>
                  <span className="text-xs font-medium tabular-nums text-slate-500">
                    {replyContent.length}/1000
                  </span>
                </div>
                <textarea
                  id={`reply-input-${comment.id}`}
                  rows={2}
                  maxLength={1000}
                  value={replyContent}
                  disabled={replySubmitting}
                  onChange={(e) => setReplyContent(e.target.value)}
                  placeholder="Write your reply..."
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:opacity-60"
                />

                {replyError && (
                  <p
                    role="alert"
                    className="flex items-center gap-1.5 text-xs font-medium text-rose-700"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{replyError}</span>
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <select
                    aria-label="Tag an option in your reply"
                    value={replyOptionId}
                    disabled={replySubmitting}
                    onChange={(e) => setReplyOptionId(e.target.value)}
                    className="h-9 max-w-[220px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                  >
                    <option value="">Tag option (optional)</option>
                    {options.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.text}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={replySubmitting}
                      onClick={() => {
                        setReplyOpen(false);
                        setReplyError(null);
                      }}
                      className={`rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 ${FOCUS_RING}`}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={replySubmitting || !replyContent.trim()}
                      className={`inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
                    >
                      {replySubmitting && (
                        <Loader2
                          className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none"
                          aria-hidden="true"
                        />
                      )}
                      <span>{replySubmitting ? 'Posting…' : 'Post Reply'}</span>
                    </button>
                  </div>
                </div>
              </form>
            )}
          </>
        )}
      </article>

      {/* Nested Replies */}
      {comment.replies.length > 0 && (
        <div
          className={`space-y-3 border-l-2 border-slate-200 pl-3 sm:pl-4 ${
            depth < 4 ? 'ml-4 sm:ml-8' : 'ml-2'
          }`}
        >
          {comment.replies.map((reply) => (
            <CommentItem
              key={reply.id}
              comment={reply}
              options={options}
              currentUser={currentUser}
              depth={depth + 1}
              upvotePendingIds={upvotePendingIds}
              onToggleUpvote={onToggleUpvote}
              onSubmitReply={onSubmitReply}
              onRequestDelete={onRequestDelete}
              onRequireAuth={onRequireAuth}
            />
          ))}
        </div>
      )}
    </div>
  );
}
