'use client';

import React, { useEffect, useId, useMemo, useState } from 'react';
import { AlertCircle, Loader2, Lock, Save, X } from 'lucide-react';
import { updatePoll } from '@/lib/api/polls';
import { extractApiError } from '@/lib/api/client';
import {
  POLL_CATEGORIES,
  type PollCategory,
  type PollDetail,
  type PollSummary,
  type UpdatePollPayload,
} from '@/types/poll';

export interface EditPollModalProps {
  poll: PollSummary | null;
  token: string;
  onClose: () => void;
  onSaved: (updated: PollDetail) => void;
}

const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2';

function collapseSpaces(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function toLocalDateTimeInput(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export function EditPollModal({ poll, token, onClose, onSaved }: EditPollModalProps) {
  const titleId = useId();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<PollCategory>('GENERAL');
  const [deadline, setDeadline] = useState('');
  const [initialDeadlineInput, setInitialDeadlineInput] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!poll) return;
    const formattedDeadline = toLocalDateTimeInput(poll.deadline);
    setTitle(poll.title);
    setDescription(poll.description ?? '');
    setCategory(poll.category);
    setDeadline(formattedDeadline);
    setInitialDeadlineInput(formattedDeadline);
    setError(null);
    setFieldErrors({});
  }, [poll]);

  useEffect(() => {
    if (!poll) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [poll, saving, onClose]);

  const collapsedTitle = useMemo(() => collapseSpaces(title), [title]);

  if (!poll) return null;

  const hasVotes = poll.totalVotes > 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const nextFieldErrors: Record<string, string> = {};

    const payload: UpdatePollPayload = {};

    if (!hasVotes && collapsedTitle !== poll.title) {
      if (collapsedTitle.length < 10) {
        nextFieldErrors.title = 'Poll title must be at least 10 characters.';
      } else if (collapsedTitle.length > 250) {
        nextFieldErrors.title = 'Poll title must be at most 250 characters.';
      } else {
        payload.title = collapsedTitle;
      }
    }

    const trimmedDesc = description.trim();
    const originalDesc = poll.description ?? '';
    if (trimmedDesc !== originalDesc) {
      if (trimmedDesc.length > 1000) {
        nextFieldErrors.description = 'Description must be at most 1000 characters.';
      } else {
        payload.description = trimmedDesc;
      }
    }

    if (category !== poll.category) {
      payload.category = category;
    }

    if (deadline !== initialDeadlineInput) {
      const parsed = new Date(deadline);
      const originalDate = new Date(poll.deadline);
      if (Number.isNaN(parsed.getTime())) {
        nextFieldErrors.deadline = 'Please select a valid closing date and time.';
      } else if (parsed.getTime() < Date.now() + 5 * 60_000) {
        nextFieldErrors.deadline = 'Closing deadline must be at least 5 minutes in the future.';
      } else if (parsed.getTime() > Date.now() + 365 * 86_400_000) {
        nextFieldErrors.deadline = 'Closing deadline must be within 365 days.';
      } else if (hasVotes && parsed.getTime() < originalDate.getTime()) {
        nextFieldErrors.deadline = 'The deadline can only be extended after voting has started.';
      } else {
        payload.deadline = parsed.toISOString();
      }
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      return;
    }

    if (Object.keys(payload).length === 0) {
      setError('No changes detected. Update at least one field before saving.');
      return;
    }

    setFieldErrors({});
    setSaving(true);
    try {
      const updated = await updatePoll(poll.id, payload, token);
      onSaved(updated);
      onClose();
    } catch (err) {
      const parsed = extractApiError(err);
      setError(parsed.message);
      if (parsed.fieldErrors) {
        const mapped: Record<string, string> = {};
        for (const [key, messages] of Object.entries(parsed.fieldErrors)) {
          if (messages && messages.length > 0) {
            mapped[key] = messages[0];
          }
        }
        setFieldErrors(mapped);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id={titleId} className="text-lg font-bold tracking-tight text-slate-900">
              Edit Poll Details
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Update metadata without affecting existing ballots.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close modal"
            title="Close modal"
            className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS_RING}`}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Integrity explanation */}
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-600">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold text-slate-700">
              Poll options are locked to preserve voting integrity.
            </p>
            <p>
              {hasVotes
                ? 'Because voting has already started, the title is also locked and the closing deadline can only be extended.'
                : 'Options and visibility settings cannot be edited after publishing.'}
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

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="edit-poll-title" className="text-xs font-semibold text-slate-700">
                Poll Title
              </label>
              <span className="text-xs font-medium tabular-nums text-slate-500">
                {collapsedTitle.length}/250
              </span>
            </div>
            <input
              id="edit-poll-title"
              type="text"
              value={title}
              maxLength={250}
              disabled={saving || hasVotes}
              onChange={(e) => {
                setTitle(e.target.value);
                if (fieldErrors.title) setFieldErrors((prev) => ({ ...prev, title: '' }));
              }}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500"
            />
            {fieldErrors.title && (
              <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
                {fieldErrors.title}
              </p>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="edit-poll-desc" className="text-xs font-semibold text-slate-700">
                Description
              </label>
              <span className="text-xs font-medium tabular-nums text-slate-500">
                {description.length}/1000
              </span>
            </div>
            <textarea
              id="edit-poll-desc"
              rows={3}
              value={description}
              maxLength={1000}
              disabled={saving}
              onChange={(e) => {
                setDescription(e.target.value);
                if (fieldErrors.description) {
                  setFieldErrors((prev) => ({ ...prev, description: '' }));
                }
              }}
              placeholder="Add helpful context or leave blank to clear..."
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:opacity-60"
            />
            {fieldErrors.description && (
              <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
                {fieldErrors.description}
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="edit-poll-category" className="text-xs font-semibold text-slate-700">
                Category
              </label>
              <select
                id="edit-poll-category"
                value={category}
                disabled={saving}
                onChange={(e) => setCategory(e.target.value as PollCategory)}
                className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:opacity-60"
              >
                {POLL_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="edit-poll-deadline" className="text-xs font-semibold text-slate-700">
                Closing Deadline
              </label>
              <input
                id="edit-poll-deadline"
                type="datetime-local"
                value={deadline}
                disabled={saving}
                onChange={(e) => {
                  setDeadline(e.target.value);
                  if (fieldErrors.deadline) {
                    setFieldErrors((prev) => ({ ...prev, deadline: '' }));
                  }
                }}
                className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:opacity-60"
              />
              {fieldErrors.deadline && (
                <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
                  {fieldErrors.deadline}
                </p>
              )}
            </div>
          </div>

          {/* Read-only locked options summary */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-700">Locked Options</span>
              <span className="rounded-full bg-slate-200/70 px-2 py-0.5 font-medium text-slate-600">
                Visibility: {poll.visibility === 'UNLISTED' ? 'Unlisted' : 'Public'}
              </span>
            </div>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {poll.options.map((opt) => (
                <li
                  key={opt.id}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-600"
                >
                  {opt.text}
                </li>
              ))}
            </ul>
          </div>

          <div className="flex flex-wrap justify-end gap-2.5 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className={`inline-flex min-h-[40px] items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className={`inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              ) : (
                <Save className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{saving ? 'Saving…' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
