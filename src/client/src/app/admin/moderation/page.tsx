'use client';

import { useEffect, useState } from 'react';
import { ShieldCheck, Flag, CheckCircle2, RefreshCw, Inbox } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { getModerationStats, listReports, resolveReport } from '@/lib/api/moderation';
import { extractApiError } from '@/lib/api/client';
import type {
  ModerationAction,
  ModerationReport,
  ModerationStats,
  ReportQuery,
} from '@/types/moderation';

const filters: { label: string; query: ReportQuery }[] = [
  { label: 'Pending', query: { status: 'PENDING' } },
  { label: 'Polls', query: { type: 'POLL', status: 'PENDING' } },
  { label: 'Comments', query: { type: 'COMMENT', status: 'PENDING' } },
  { label: 'Resolved', query: { status: 'RESOLVED' } },
  { label: 'Dismissed', query: { status: 'DISMISSED' } },
];

export default function ModerationPage() {
  const { user, token, authReady, openAuthModal } = useAuth();

  if (!authReady) {
    return (
      <div className="space-y-6" aria-busy="true">
        <div className="h-8 w-64 animate-pulse rounded-lg bg-slate-200" />
        <div className="grid grid-cols-2 gap-4">
          <div className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          <div className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        </div>
      </div>
    );
  }

  if (!user || !token || user.role !== 'ADMIN') {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-slate-200/90 bg-white p-8 text-center shadow-sm sm:p-10">
        <ShieldCheck className="mx-auto mb-4 h-10 w-10 text-slate-500" aria-hidden="true" />
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
          403 – Administrators only
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          You need an administrator account to review moderation reports.
        </p>
        {!user && (
          <button
            type="button"
            onClick={openAuthModal}
            className="mt-5 inline-flex min-h-[40px] items-center justify-center rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
          >
            Sign in
          </button>
        )}
      </section>
    );
  }

  return <Dashboard key={token} token={token} />;
}

function Dashboard({ token }: { token: string }) {
  const [filter, setFilter] = useState(0);
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [rows, setRows] = useState<ModerationReport[]>([]);
  const [stats, setStats] = useState<ModerationStats | null>(null);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setRows([]);
    Promise.all([listReports({ ...filters[filter].query, page }, token), getModerationStats(token)])
      .then(([reports, count]) => {
        if (active) {
          setRows(reports.data);
          setPages(Math.max(1, reports.meta.totalPages));
          setStats(count);
        }
      })
      .catch((e) => {
        if (active) {
          const err = extractApiError(e);
          setError(err.message);
          setDenied(err.code === 'FORBIDDEN');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filter, page, revision, token]);

  async function resolve(row: ModerationReport, action: ModerationAction) {
    if (
      busy ||
      (action === 'REMOVE' &&
        !window.confirm('Permanently remove this content? This action cannot be undone.'))
    ) {
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const data = await resolveReport(row.id, action, token);
      setNotice(`${data.resolvedCount} report(s) processed.`);
      setPage(1);
      setRevision((v) => v + 1);
    } catch (e) {
      const err = extractApiError(e);
      setError(err.message);
      if (err.code === 'FORBIDDEN') setDenied(true);
    } finally {
      setBusy(false);
    }
  }

  if (denied) {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-slate-200/90 bg-white p-8 text-center shadow-sm sm:p-10">
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
          403 – Administrators only
        </h1>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
            Moderation Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Review reported content and keep the community safe.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">
          <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          RBAC: Administrator Only
        </span>
      </header>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm sm:p-6">
          <Flag className="mb-2 h-5 w-5 text-amber-600" aria-hidden="true" />
          <p className="text-xs font-medium text-slate-500">Pending Reports</p>
          <p className="mt-1 text-3xl font-extrabold tabular-nums text-slate-900">
            {stats ? stats.pending : '—'}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm sm:p-6">
          <CheckCircle2 className="mb-2 h-5 w-5 text-emerald-600" aria-hidden="true" />
          <p className="text-xs font-medium text-slate-500">Resolved Today (UTC)</p>
          <p className="mt-1 text-3xl font-extrabold tabular-nums text-slate-900">
            {stats ? stats.resolvedToday : '—'}
          </p>
        </div>
      </div>

      <section
        aria-label="Moderation queue"
        aria-busy={loading}
        className="rounded-2xl border border-slate-200/90 bg-white shadow-sm"
      >
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-4 sm:px-6">
          {filters.map((f, i) => (
            <button
              key={f.label}
              type="button"
              disabled={busy}
              onClick={() => {
                setFilter(i);
                setPage(1);
                setNotice('');
              }}
              aria-pressed={filter === i}
              className={`min-h-[40px] rounded-full px-4 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
                filter === i
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200/80 hover:text-slate-900'
              }`}
            >
              {f.label}
            </button>
          ))}
          <button
            type="button"
            disabled={busy || loading}
            onClick={() => setRevision((v) => v + 1)}
            className="ml-auto inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw
              className={`h-4 w-4 ${loading ? 'animate-spin motion-reduce:animate-none' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </button>
        </div>

        {notice && (
          <p
            role="status"
            className="border-b border-emerald-200 bg-emerald-50 px-5 py-3 text-sm font-medium text-emerald-800 sm:px-6"
          >
            {notice}
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="border-b border-rose-200 bg-rose-50 px-5 py-3 text-sm font-medium text-rose-700 sm:px-6"
          >
            {error}
          </p>
        )}

        {loading ? (
          <div aria-hidden="true" className="divide-y divide-slate-200 animate-pulse motion-reduce:animate-none">
            {[0, 1, 2].map((idx) => (
              <div key={idx} className="space-y-3 p-5 sm:p-6">
                <div className="flex gap-2">
                  <div className="h-5 w-16 rounded-full bg-slate-200" />
                  <div className="h-5 w-20 rounded-full bg-slate-200" />
                </div>
                <div className="h-4 w-3/4 rounded bg-slate-200" />
                <div className="h-3 w-1/2 rounded bg-slate-200" />
              </div>
            ))}
          </div>
        ) : !rows.length ? (
          <div className="p-8 text-center sm:p-12">
            <Inbox className="mx-auto h-9 w-9 text-slate-300" aria-hidden="true" />
            <h2 className="mt-3 text-base font-bold text-slate-900">No reports in this queue</h2>
            <p className="mt-1 text-sm text-slate-500">
              There are currently no moderation reports matching the selected filter.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-200">
            {rows.map((r) => (
              <li
                key={r.id}
                className="grid gap-4 p-5 sm:p-6 lg:grid-cols-[1fr_auto] lg:items-start"
              >
                <div className="min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span title={r.id} className="font-mono text-xs text-slate-500">
                      #{r.id.slice(0, 8)}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                      {r.targetType}
                    </span>
                    <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700">
                      {r.reason.replace(/_/g, ' ')}
                    </span>
                    <span className="text-xs font-semibold text-slate-600">{r.status}</span>
                  </div>
                  <p className="break-words text-sm font-semibold text-slate-900">
                    {r.preview?.text ?? 'Content no longer available'}
                  </p>
                  {r.preview?.hidden && (
                    <p className="text-xs font-medium text-amber-700">Hidden from community</p>
                  )}
                  {r.details && (
                    <p className="break-words text-sm text-slate-600">
                      Reporter details: {r.details}
                    </p>
                  )}
                  <p className="text-xs text-slate-500">
                    Reported by {r.reporter?.displayName || r.reporter?.username || 'Deleted account'}{' '}
                    · {new Date(r.createdAt).toLocaleString()}
                  </p>
                  {r.action && (
                    <p className="text-xs font-medium text-slate-600">
                      Action: {r.action}
                      {r.resolvedAt ? ` · ${new Date(r.resolvedAt).toLocaleString()}` : ''}
                    </p>
                  )}
                </div>

                {r.status === 'PENDING' && (
                  <div className="flex flex-wrap items-start gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                      onClick={() => resolve(r, 'DISMISS')}
                    >
                      Dismiss
                    </button>
                    <button
                      type="button"
                      disabled={busy || !r.preview || r.preview.hidden}
                      className="min-h-[40px] rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2 text-sm font-semibold text-amber-700 transition hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                      onClick={() => resolve(r, 'HIDE')}
                    >
                      Hide Content
                    </button>
                    <button
                      type="button"
                      disabled={busy || !r.preview || r.preview.hidden}
                      className="min-h-[40px] rounded-lg bg-rose-600 px-3.5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                      onClick={() => resolve(r, 'REMOVE')}
                    >
                      Remove
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-4 text-sm sm:px-6">
          <button
            type="button"
            disabled={page <= 1 || loading || busy}
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40"
            onClick={() => setPage((p) => p - 1)}
          >
            Previous
          </button>
          <span className="text-xs font-medium tabular-nums text-slate-600">
            Page {page} of {pages}
          </span>
          <button
            type="button"
            disabled={page >= pages || loading || busy}
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40"
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      </section>
    </div>
  );
}
