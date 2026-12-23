'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  Check,
  Eye,
  Plus,
  RotateCcw,
  Send,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { extractApiError } from '@/lib/api/client';
import { createPoll } from '@/lib/api/polls';
import { useAuth } from '@/context/AuthContext';
import { AICopilotPanel } from '@/components/ai/AICopilotPanel';
import {
  POLL_CATEGORIES,
  type PollCategory,
  type PollVisibility,
  type ResultPolicy,
} from '@/types/poll';

const DRAFT_STORAGE_KEY = 'pollaris_create_poll_draft';
const FOCUS_RING =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2';

interface PollDraft {
  title: string;
  description: string;
  category: PollCategory;
  visibility: PollVisibility;
  resultPolicy: ResultPolicy;
  deadline: string;
  options: string[];
}

const VALID_CATEGORIES = new Set<string>(POLL_CATEGORIES.map((c) => c.value));
const VALID_VISIBILITIES = new Set<string>(['PUBLIC', 'UNLISTED']);
const VALID_RESULT_POLICIES = new Set<string>(['ALWAYS', 'AFTER_VOTE', 'AFTER_CLOSE']);

function collapseSpaces(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

function defaultDeadline(): string {
  return toLocalDateTimeInput(new Date(Date.now() + 7 * 86_400_000));
}

function getCategoryLabel(category: PollCategory): string {
  return POLL_CATEGORIES.find((c) => c.value === category)?.label ?? category;
}

export default function CreatePollPage() {
  const router = useRouter();
  const { token, user, openAuthModal } = useAuth();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<PollCategory>('TECHNOLOGY');
  const [visibility, setVisibility] = useState<PollVisibility>('PUBLIC');
  const [resultPolicy, setResultPolicy] = useState<ResultPolicy>('ALWAYS');
  const [deadline, setDeadline] = useState(defaultDeadline);
  const [options, setOptions] = useState<string[]>(['', '']);

  const [draftHydrated, setDraftHydrated] = useState(false);
  const [hasDraft, setHasDraft] = useState(false);
  const [draftStatus, setDraftStatus] = useState<'idle' | 'saved' | 'restored'>('idle');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Restore saved draft on initial mount.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PollDraft>;
        const restoredTitle = typeof parsed.title === 'string' ? parsed.title.slice(0, 250) : '';
        const restoredDesc =
          typeof parsed.description === 'string' ? parsed.description.slice(0, 1000) : '';
        const restoredCategory: PollCategory =
          typeof parsed.category === 'string' && VALID_CATEGORIES.has(parsed.category)
            ? (parsed.category as PollCategory)
            : 'TECHNOLOGY';
        const restoredVisibility: PollVisibility =
          typeof parsed.visibility === 'string' && VALID_VISIBILITIES.has(parsed.visibility)
            ? (parsed.visibility as PollVisibility)
            : 'PUBLIC';
        const restoredPolicy: ResultPolicy =
          typeof parsed.resultPolicy === 'string' && VALID_RESULT_POLICIES.has(parsed.resultPolicy)
            ? (parsed.resultPolicy as ResultPolicy)
            : 'ALWAYS';

        const restoredOptions = Array.isArray(parsed.options)
          ? parsed.options
              .filter((item): item is string => typeof item === 'string')
              .slice(0, 10)
              .map((item) => item.slice(0, 200))
          : ['', ''];
        while (restoredOptions.length < 2) {
          restoredOptions.push('');
        }

        let restoredDeadline = defaultDeadline();
        if (typeof parsed.deadline === 'string' && parsed.deadline) {
          const parsedDate = new Date(parsed.deadline);
          if (!Number.isNaN(parsedDate.getTime()) && parsedDate.getTime() > Date.now() + 5 * 60_000) {
            restoredDeadline = parsed.deadline;
          }
        }

        const hasMeaningfulContent =
          restoredTitle.trim().length > 0 ||
          restoredDesc.trim().length > 0 ||
          restoredOptions.some((opt) => opt.trim().length > 0);

        if (hasMeaningfulContent) {
          setTitle(restoredTitle);
          setDescription(restoredDesc);
          setCategory(restoredCategory);
          setVisibility(restoredVisibility);
          setResultPolicy(restoredPolicy);
          setDeadline(restoredDeadline);
          setOptions(restoredOptions);
          setHasDraft(true);
          setDraftStatus('restored');
        }
      }
    } catch {
      try {
        window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
    } finally {
      setDraftHydrated(true);
    }
  }, []);

  // Auto-save draft to localStorage with a light debounce (~400ms).
  useEffect(() => {
    if (!draftHydrated) return;

    const hasContent =
      title.trim().length > 0 ||
      description.trim().length > 0 ||
      options.some((opt) => opt.trim().length > 0);

    const timer = window.setTimeout(() => {
      try {
        if (!hasContent) {
          window.localStorage.removeItem(DRAFT_STORAGE_KEY);
          setHasDraft(false);
          setDraftStatus('idle');
          return;
        }
        const draft: PollDraft = {
          title,
          description,
          category,
          visibility,
          resultPolicy,
          deadline,
          options,
        };
        window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
        setHasDraft(true);
        setDraftStatus('saved');
      } catch {
        // Ignore storage quota or private-mode errors
      }
    }, 400);

    return () => window.clearTimeout(timer);
  }, [draftHydrated, title, description, category, visibility, resultPolicy, deadline, options]);

  const collapsedTitle = useMemo(() => collapseSpaces(title), [title]);

  const validPreviewOptions = useMemo(
    () => options.map((o) => collapseSpaces(o)).filter(Boolean),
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

  const handleCopilotAddOption = (suggested: string) => {
    const cleaned = collapseSpaces(suggested).slice(0, 200);
    if (!cleaned) return;
    setOptions((prev) => {
      if (prev.some((opt) => collapseSpaces(opt).toLowerCase() === cleaned.toLowerCase())) {
        return prev;
      }
      const firstEmptyIdx = prev.findIndex((opt) => !opt.trim());
      if (firstEmptyIdx !== -1) {
        return prev.map((item, idx) => (idx === firstEmptyIdx ? cleaned : item));
      }
      if (prev.length >= 10) return prev;
      return [...prev, cleaned];
    });
  };

  const applyDeadlinePreset = (hoursFromNow: number) => {
    setDeadline(toLocalDateTimeInput(new Date(Date.now() + hoursFromNow * 3_600_000)));
  };

  const handleClearDraft = () => {
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setTitle('');
    setDescription('');
    setCategory('TECHNOLOGY');
    setVisibility('PUBLIC');
    setResultPolicy('ALWAYS');
    setDeadline(defaultDeadline());
    setOptions(['', '']);
    setFieldErrors({});
    setErrorMsg(null);
    setHasDraft(false);
    setDraftStatus('idle');
  };

  const validateClient = (): boolean => {
    const nextErrors: Record<string, string> = {};
    if (!collapsedTitle) {
      nextErrors.title = 'Poll title is required.';
    } else if (collapsedTitle.length < 10) {
      nextErrors.title = 'Poll title must be at least 10 characters.';
    } else if (collapsedTitle.length > 250) {
      nextErrors.title = 'Poll title must be at most 250 characters.';
    }

    const nonEmptyOptions = options.map((o) => collapseSpaces(o)).filter(Boolean);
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
    } else if (parsedDeadline.getTime() > Date.now() + 365 * 86_400_000) {
      nextErrors.deadline = 'Closing deadline must be within 365 days.';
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
      const cleanedOptions = options.map((o) => collapseSpaces(o)).filter(Boolean);

      const created = await createPoll(
        {
          title: collapsedTitle,
          description: description.trim() ? description.trim() : undefined,
          category,
          visibility,
          resultPolicy,
          deadline: new Date(deadline).toISOString(),
          options: cleanedOptions,
        },
        token,
      );

      try {
        window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      setHasDraft(false);
      setDraftStatus('idle');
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
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <Link
            href="/"
            className={`inline-flex items-center gap-1.5 rounded-lg text-sm font-semibold text-slate-600 transition hover:text-slate-900 ${FOCUS_RING}`}
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Home</span>
          </Link>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              Create a Community Poll
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Write a clear question, add 2–10 choices, set a closing deadline, and preview live.
            </p>
          </div>
        </div>

        <button
          type="submit"
          form="create-poll-form"
          disabled={submitting}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 ${FOCUS_RING}`}
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          <span>{submitting ? 'Publishing...' : 'Publish Poll Now'}</span>
        </button>
      </div>

      {!user && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900">
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
            <span>Sign in to publish your poll and collect community responses.</span>
          </div>
          <button
            type="button"
            onClick={openAuthModal}
            className={`rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-blue-700 ${FOCUS_RING}`}
          >
            Sign In
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          <div>
            <p className="font-semibold">Unable to publish poll</p>
            <p className="text-xs text-rose-700">{errorMsg}</p>
          </div>
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* Left: Form Canvas (7 cols) */}
        <form
          id="create-poll-form"
          onSubmit={handleSubmit}
          className="space-y-6 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm sm:p-6 lg:col-span-7"
        >
          {/* Draft status bar */}
          {hasDraft && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs">
              <span
                role="status"
                className="inline-flex items-center gap-1.5 font-medium text-slate-600"
              >
                <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                {draftStatus === 'restored' ? 'Draft restored · Draft saved' : 'Draft saved'}
              </span>
              <button
                type="button"
                onClick={handleClearDraft}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold text-slate-600 transition hover:bg-slate-200/70 hover:text-slate-900 ${FOCUS_RING}`}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear draft</span>
              </button>
            </div>
          )}

          {/* Step 1: Question & Description */}
          <div className="space-y-4">
            <h2 className="text-lg font-bold tracking-tight text-slate-900">
              1. Poll Question &amp; Options
            </h2>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="poll-title" className="text-xs font-semibold text-slate-700">
                  Poll Title / Question *
                </label>
                <span
                  className={`text-xs font-medium tabular-nums ${
                    collapsedTitle.length > 0 && collapsedTitle.length < 10
                      ? 'text-amber-600'
                      : 'text-slate-500'
                  }`}
                >
                  {collapsedTitle.length}/250 chars
                </span>
              </div>
              <input
                id="poll-title"
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (fieldErrors.title) {
                    setFieldErrors((prev) => ({ ...prev, title: '' }));
                  }
                }}
                maxLength={250}
                placeholder="e.g., Which backend stack should we adopt for our 2026 project?"
                className={`mt-1.5 w-full rounded-xl border px-3.5 py-2.5 text-sm text-slate-900 transition placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                  fieldErrors.title
                    ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-100'
                    : 'border-slate-200 focus:border-blue-500 focus:ring-blue-100'
                }`}
              />
              {fieldErrors.title ? (
                <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
                  {fieldErrors.title}
                </p>
              ) : (
                <p className="mt-1 text-xs text-slate-500">
                  Minimum 10 characters after normalizing extra spaces.
                </p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="poll-desc" className="text-xs font-semibold text-slate-700">
                  Context / Description (Optional)
                </label>
                <span className="text-xs font-medium tabular-nums text-slate-500">
                  {description.length}/1000
                </span>
              </div>
              <textarea
                id="poll-desc"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={1000}
                placeholder="Share constraints, budget, or criteria to help voters decide..."
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 transition placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </div>

            {/* Voting Options */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  Voting Options (Minimum 2, Maximum 10) *
                </span>
                <span className="text-xs font-medium tabular-nums text-slate-500">
                  {options.length}/10 options
                </span>
              </div>

              <div className="space-y-2">
                {options.map((opt, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="w-6 text-center text-xs font-semibold tabular-nums text-slate-500">
                      {idx + 1}.
                    </span>
                    <input
                      type="text"
                      value={opt}
                      maxLength={200}
                      aria-label={`Option ${idx + 1}`}
                      onChange={(e) => {
                        handleOptionChange(idx, e.target.value);
                        if (fieldErrors.options) {
                          setFieldErrors((prev) => ({ ...prev, options: '' }));
                        }
                      }}
                      placeholder={`Option ${idx + 1}`}
                      className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-sm text-slate-900 transition placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                    />
                    <button
                      type="button"
                      disabled={options.length <= 2}
                      onClick={() => handleRemoveOption(idx)}
                      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 transition hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-30 ${FOCUS_RING}`}
                      aria-label={`Remove option ${idx + 1}`}
                      title={`Remove option ${idx + 1}`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>

              {fieldErrors.options && (
                <p role="alert" className="text-xs font-medium text-rose-600">
                  {fieldErrors.options}
                </p>
              )}

              <button
                type="button"
                onClick={handleAddOption}
                disabled={options.length >= 10}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-40 ${FOCUS_RING}`}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="tabular-nums">Add Option ({options.length}/10)</span>
              </button>
            </div>
          </div>

          <div className="border-t border-slate-200" />

          {/* Step 2: Settings */}
          <div className="space-y-4">
            <h2 className="text-lg font-bold tracking-tight text-slate-900">
              2. Settings &amp; Expiration
            </h2>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="poll-category" className="text-xs font-semibold text-slate-700">
                  Category
                </label>
                <select
                  id="poll-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as PollCategory)}
                  className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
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
                  className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
                >
                  <option value="PUBLIC">Public</option>
                  <option value="UNLISTED">Unlisted (Link Only)</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="poll-result-policy"
                  className="text-xs font-semibold text-slate-700"
                >
                  Result Visibility
                </label>
                <select
                  id="poll-result-policy"
                  value={resultPolicy}
                  onChange={(e) => setResultPolicy(e.target.value as ResultPolicy)}
                  className="mt-1.5 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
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
                  onChange={(e) => {
                    setDeadline(e.target.value);
                    if (fieldErrors.deadline) {
                      setFieldErrors((prev) => ({ ...prev, deadline: '' }));
                    }
                  }}
                  className={`h-10 rounded-xl border px-3 text-sm text-slate-800 focus:outline-none focus:ring-2 ${
                    fieldErrors.deadline
                      ? 'border-rose-300 focus:border-rose-500 focus:ring-rose-100'
                      : 'border-slate-200 focus:border-blue-500 focus:ring-blue-100'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => applyDeadlinePreset(1)}
                  className={`min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 ${FOCUS_RING}`}
                >
                  +1 Hour
                </button>
                <button
                  type="button"
                  onClick={() => applyDeadlinePreset(24)}
                  className={`min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 ${FOCUS_RING}`}
                >
                  +1 Day
                </button>
                <button
                  type="button"
                  onClick={() => applyDeadlinePreset(24 * 7)}
                  className={`min-h-[36px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 ${FOCUS_RING}`}
                >
                  +7 Days
                </button>
              </div>
              {fieldErrors.deadline && (
                <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
                  {fieldErrors.deadline}
                </p>
              )}
            </div>
          </div>
        </form>

        {/* Right: Sticky Live Preview + AI Copilot (5 cols) */}
        <aside className="space-y-4 lg:sticky lg:top-24 lg:col-span-5">
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm sm:p-6">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                <Eye className="h-4 w-4 text-blue-600" aria-hidden="true" />
                <span>Live WYSIWYG Preview</span>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                Single Choice
              </span>
            </div>

            <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-semibold text-blue-700">
                  {getCategoryLabel(category)}
                </span>
                <span className="text-slate-500">
                  by {user?.displayName || user?.username || 'You'} ·{' '}
                  {visibility === 'UNLISTED' ? 'Unlisted' : 'Public'}
                </span>
              </div>

              <h3 className="mt-3 text-base font-bold leading-snug text-slate-900">
                {collapsedTitle || 'Your poll question will appear here...'}
              </h3>

              {description.trim() && (
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">
                  {description.trim()}
                </p>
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
                    <span
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 rounded-full border-2 border-slate-300"
                    />
                    <span className="min-w-0 break-words">{opt}</span>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
                  Closes {deadline ? new Date(deadline).toLocaleString() : '—'}
                </span>
                <span className="font-semibold tabular-nums text-slate-600">0 votes</span>
              </div>
            </div>
          </div>

          {/* AI Copilot Panel (Violet AI Accent) */}
          <AICopilotPanel
            title={title}
            description={description}
            options={options}
            onApplyTitle={(nextTitle) => setTitle(nextTitle.slice(0, 250))}
            onApplyDescription={(nextDesc) => setDescription(nextDesc.slice(0, 1000))}
            onAddOption={handleCopilotAddOption}
          />
        </aside>
      </div>
    </div>
  );
}
