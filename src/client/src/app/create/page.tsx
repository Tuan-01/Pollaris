'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  Eye,
  Plus,
  Send,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { extractApiError } from '@/lib/api/client';
import { createPoll, rememberPollId } from '@/lib/api/polls';
import { useAuth } from '@/context/AuthContext';
import {
  POLL_CATEGORIES,
  type PollCategory,
  type PollVisibility,
  type ResultPolicy,
} from '@/types/poll';

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

export default function CreatePollPage() {
  const router = useRouter();
  const { token, user, openAuthModal } = useAuth();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<PollCategory>('TECHNOLOGY');
  const [visibility, setVisibility] = useState<PollVisibility>('PUBLIC');
  const [resultPolicy, setResultPolicy] = useState<ResultPolicy>('ALWAYS');
  const [deadline, setDeadline] = useState(() =>
    toLocalDateTimeInput(new Date(Date.now() + 7 * 86_400_000)),
  );
  const [options, setOptions] = useState<string[]>(['', '']);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const validPreviewOptions = useMemo(
    () => options.map((o) => o.trim()).filter(Boolean),
    [options],
  );

  const handleAddOption = () => {
    if (options.length >= 10) return;
    setOptions((prev) => [...prev, '']);
  };

  const handleRemoveOption = (index: number) => {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleOptionChange = (index: number, value: string) => {
    setOptions((prev) => prev.map((item, idx) => (idx === index ? value : item)));
  };

  const applyDeadlinePreset = (hoursFromNow: number) => {
    setDeadline(toLocalDateTimeInput(new Date(Date.now() + hoursFromNow * 3_600_000)));
  };

  const validateClient = (): boolean => {
    const nextErrors: Record<string, string> = {};
    const collapsedTitle = title.trim().replace(/\s+/g, ' ');
    if (!collapsedTitle) {
      nextErrors.title = 'Poll title is required.';
    } else if (title.length < 10) {
      // Note: checks raw title.length rather than collapsedTitle.length (see QA defect B002)
      nextErrors.title = 'Poll title must be at least 10 characters.';
    } else if (collapsedTitle.length > 250) {
      nextErrors.title = 'Poll title must be at most 250 characters.';
    }

    const cleanedOptions = options.map((o) => o.trim().replace(/\s+/g, ' '));
    const nonEmptyOptions = cleanedOptions.filter(Boolean);
    if (nonEmptyOptions.length < 2) {
      nextErrors.options = 'Please provide at least 2 non-empty voting options.';
    } else {
      const seen = new Set<string>();
      for (const opt of nonEmptyOptions) {
        const key = opt.toLowerCase();
        if (seen.has(key)) {
          nextErrors.options = 'Duplicate options are not allowed.';
          break;
        }
        seen.add(key);
      }
    }

    const parsedDeadline = new Date(deadline);
    if (Number.isNaN(parsedDeadline.getTime())) {
      nextErrors.deadline = 'Please select a valid closing date and time.';
    } else if (parsedDeadline.getTime() < Date.now() + 5 * 60_000) {
      nextErrors.deadline = 'Closing deadline must be at least 5 minutes in the future.';
    }

    setFieldErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!token) {
      openAuthModal();
      return;
    }

    if (!validateClient()) return;

    setSubmitting(true);
    try {
      const cleanedOptions = options
        .map((o) => o.trim().replace(/\s+/g, ' '))
        .filter(Boolean);

      const created = await createPoll(
        {
          title,
          description: description.trim() ? description.trim() : undefined,
          category,
          visibility,
          resultPolicy,
          deadline: new Date(deadline).toISOString(),
          options: cleanedOptions,
        },
        token,
      );

      rememberPollId(created.id);
      router.push(`/polls/${created.id}?created=1`);
    } catch (err) {
      const parsed = extractApiError(err);
      setErrorMsg(parsed.message);
      if (parsed.fieldErrors) {
        const mapped: Record<string, string> = {};
        for (const [key, messages] of Object.entries(parsed.fieldErrors)) {
          if (messages && messages.length > 0) {
            mapped[key] = messages[0];
          }
        }
        setFieldErrors((prev) => ({ ...prev, ...mapped }));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </Link>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Create a Community Poll</h1>
            <p className="text-xs text-slate-500">
              UC02 — Author question, 2–10 options, schedule deadline, and preview live.
            </p>
          </div>
        </div>

        <button
          type="submit"
          form="create-poll-form"
          disabled={submitting}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
          <span>{submitting ? 'Publishing...' : 'Pubish Poll Now'}</span>
        </button>
      </div>

      {!user && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-blue-600" />
            <span>Sign in with a demo account or JWT token to publish a poll.</span>
          </div>
          <button
            type="button"
            onClick={openAuthModal}
            className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            Sign In
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <div>
            <p className="font-semibold">Unable to publish poll</p>
            <p className="text-xs text-red-700">{errorMsg}</p>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Form Canvas */}
        <form
          id="create-poll-form"
          onSubmit={handleSubmit}
          className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7"
        >
          {/* Step 1: Question & Description */}
          <div className="space-y-4">
            <h2 className="text-base font-bold text-slate-900">1. Poll Specifications &amp; Content</h2>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="poll-title" className="text-xs font-semibold text-slate-700">
                  Poll Title / Dilemma Question *
                </label>
                <span className="text-xs text-slate-400">{title.length}/250 chars</span>
              </div>
              <input
                id="poll-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={250}
                placeholder="e.g., Which backend stack should we adopt for our 2026 startup?"
                className={`mt-1.5 w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 ${
                  fieldErrors.title
                    ? 'border-red-300 focus:border-red-500 focus:ring-red-100'
                    : 'border-slate-200 focus:border-blue-500 focus:ring-blue-100'
                }`}
              />
              {fieldErrors.title && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.title}</p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="poll-desc" className="text-xs font-semibold text-slate-700">
                  Context / Description (Optional)
                </label>
                <span className="text-xs text-slate-400">{description.length}/1000</span>
              </div>
              <textarea
                id="poll-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={1000}
                placeholder="Share constraints, budget, or criteria to help voters decide..."
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>

            {/* Voting Options */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Voting Options (Minimum 2, Maximum 10) *
                </label>
                <span className="text-xs text-slate-400">{options.length}/10 options</span>
              </div>

              <div className="space-y-2">
                {options.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="w-6 text-center text-xs font-semibold text-slate-400">
                      {idx + 1}.
                    </span>
                    <input
                      type="text"
                      value={opt}
                      maxLength={200}
                      onChange={(e) => handleOptionChange(idx, e.target.value)}
                      placeholder={`Option ${idx + 1}`}
                      className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                    />
                    <button
                      type="button"
                      disabled={options.length <= 2}
                      onClick={() => handleRemoveOption(idx)}
                      className="rounded-lg p-2 text-slate-400 transition hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-30"
                      aria-label={`Remove option ${idx + 1}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>

              {fieldErrors.options && (
                <p className="text-xs text-red-600">{fieldErrors.options}</p>
              )}

              <button
                type="button"
                onClick={handleAddOption}
                disabled={options.length >= 10}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Option ({options.length}/10)</span>
              </button>
            </div>
          </div>

          <div className="border-t border-slate-200" />

          {/* Step 2: Settings */}
          <div className="space-y-4">
            <h2 className="text-base font-bold text-slate-900">2. Settings &amp; Expiration</h2>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="poll-category" className="text-xs font-semibold text-slate-700">
                  Category
                </label>
                <select
                  id="poll-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as PollCategory)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                >
                  {POLL_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="poll-visibility" className="text-xs font-semibold text-slate-700">
                  Visibility
                </label>
                <select
                  id="poll-visibility"
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as PollVisibility)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                >
                  <option value="PUBLIC">Public</option>
                  <option value="UNLISTED">Unlisted (Link Only)</option>
                </select>
              </div>

              <div>
                <label htmlFor="poll-result-policy" className="text-xs font-semibold text-slate-700">
                  Result Visibility
                </label>
                <select
                  id="poll-result-policy"
                  value={resultPolicy}
                  onChange={(e) => setResultPolicy(e.target.value as ResultPolicy)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 focus:border-blue-500 focus:outline-none"
                >
                  <option value="ALWAYS">Always Visible</option>
                  <option value="AFTER_VOTE">After Voting</option>
                  <option value="AFTER_CLOSE">After Poll Closes</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="poll-deadline" className="text-xs font-semibold text-slate-700">
                Poll Expiration Schedule *
              </label>
              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <input
                  id="poll-deadline"
                  type="datetime-local"
                  value={deadline}
                  onChange={(e) => setDeadline(e.target.value)}
                  className={`rounded-xl border px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 ${
                    fieldErrors.deadline
                      ? 'border-red-300 focus:border-red-500 focus:ring-red-100'
                      : 'border-slate-200 focus:border-blue-500 focus:ring-blue-100'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => applyDeadlinePreset(1)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  +1 Hour
                </button>
                <button
                  type="button"
                  onClick={() => applyDeadlinePreset(24)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  +1 Day
                </button>
                <button
                  type="button"
                  onClick={() => applyDeadlinePreset(24 * 7)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  +7 Days
                </button>
              </div>
              {fieldErrors.deadline && (
                <p className="mt-1 text-xs text-red-600">{fieldErrors.deadline}</p>
              )}
            </div>
          </div>
        </form>

        {/* Right: Live WYSIWYG Preview */}
        <aside className="space-y-4 lg:col-span-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                <Eye className="h-4 w-4 text-blue-600" />
                <span>3. Live WYSIWYG Preview</span>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                Single Choice
              </span>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex items-center gap-2 text-xs">
                <span className="rounded-full bg-blue-100 px-2.5 py-0.5 font-semibold text-blue-700">
                  {category}
                </span>
                <span className="text-slate-400">
                  • Created by {user?.username ?? 'You'} • {visibility}
                </span>
              </div>

              <h3 className="mt-3 text-base font-bold text-slate-900">
                {title.trim() || 'Your poll question will appear here...'}
              </h3>

              {description.trim() && (
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{description.trim()}</p>
              )}

              <div className="mt-4 space-y-2">
                {(validPreviewOptions.length > 0
                  ? validPreviewOptions
                  : ['Option 1', 'Option 2']
                ).map((opt, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700"
                  >
                    <span className="h-4 w-4 rounded-full border-2 border-slate-300" />
                    <span>{opt}</span>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-200 pt-3 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <CalendarClock className="h-3.5 w-3.5" />
                  Closes {deadline ? new Date(deadline).toLocaleString() : '—'}
                </span>
                <span>0 votes</span>
              </div>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
