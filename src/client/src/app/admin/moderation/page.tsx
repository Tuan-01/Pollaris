'use client';
import { useEffect, useState } from 'react';
import { ShieldCheck, Flag, CheckCircle2, RefreshCw } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { getModerationStats, listReports, resolveReport } from '@/lib/api/moderation';
import { extractApiError } from '@/lib/api/client';
import type { ModerationAction, ModerationReport, ModerationStats, ReportQuery } from '@/types/moderation';

const filters: { label: string; query: ReportQuery }[] = [
  { label: 'Pending', query: { status: 'PENDING' } }, { label: 'Polls', query: { type: 'POLL', status: 'PENDING' } },
  { label: 'Comments', query: { type: 'COMMENT', status: 'PENDING' } }, { label: 'Resolved', query: { status: 'RESOLVED' } },
  { label: 'Dismissed', query: { status: 'DISMISSED' } },
];
export default function ModerationPage() {
  const { user, token, authReady, openAuthModal } = useAuth();
  if (!authReady) return <p className="mx-auto max-w-5xl p-8">Loading account…</p>;
  if (!user || !token || user.role !== 'ADMIN') return <section className="mx-auto max-w-xl p-10 text-center">
    <ShieldCheck className="mx-auto mb-4 text-slate-500" size={40}/><h1 className="text-2xl font-bold">403 – Administrators only</h1>
    {!user && <button onClick={openAuthModal} className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-white">Sign in</button>}
  </section>;
  return <Dashboard key={token} token={token}/>;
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
    setLoading(true); setError(''); setRows([]);
    Promise.all([listReports({ ...filters[filter].query, page }, token), getModerationStats(token)])
      .then(([reports, count]) => { if (active) { setRows(reports.data); setPages(Math.max(1,reports.meta.totalPages)); setStats(count); } })
      .catch(e => { if (active) { const err = extractApiError(e); setError(err.message); setDenied(err.code === 'FORBIDDEN'); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [filter, page, revision, token]);
  async function resolve(row: ModerationReport, action: ModerationAction) {
    if (busy || (action === 'REMOVE' && !window.confirm('Permanently remove this content? This action cannot be undone.'))) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const data = await resolveReport(row.id, action, token);
      setNotice(`${data.resolvedCount} report(s) processed.`); setPage(1); setRevision(v => v + 1);
    } catch (e) {
      const err = extractApiError(e); setError(err.message);
      if (err.code === 'FORBIDDEN') setDenied(true);
    } finally { setBusy(false); }
  }
  if (denied) return <h1 className="p-10 text-center text-2xl font-bold">403 – Administrators only</h1>;
  return <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-8">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-3xl font-bold tracking-tight">Moderation Dashboard</h1><p className="mt-1 text-sm text-slate-500">Review reported content and keep the community safe.</p></div>
      <span className="inline-flex items-center gap-2 rounded-full bg-violet-100 px-3 py-2 text-xs font-semibold text-violet-800"><ShieldCheck size={16}/> RBAC: Administrator Only</span>
    </header>
    <div className="grid grid-cols-2 gap-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-5"><Flag className="mb-2 text-amber-600"/><p className="text-sm text-slate-500">Pending</p><p className="text-3xl font-bold">{stats?.pending ?? '—'}</p></div>
      <div className="rounded-2xl border border-slate-200 bg-white p-5"><CheckCircle2 className="mb-2 text-emerald-600"/><p className="text-sm text-slate-500">Resolved Today (UTC)</p><p className="text-3xl font-bold">{stats?.resolvedToday ?? '—'}</p></div>
    </div>
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-4">
        {filters.map((f,i) => <button key={f.label} disabled={busy} onClick={() => { setFilter(i); setPage(1); setNotice(''); }} aria-pressed={filter === i} className={`rounded-full px-4 py-2 text-sm font-semibold ${filter === i ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600'}`}>{f.label}</button>)}
        <button disabled={busy || loading} onClick={() => setRevision(v => v+1)} className="ml-auto inline-flex gap-2 rounded-lg border px-3 py-2 text-sm"><RefreshCw size={16}/> Refresh</button>
      </div>
      {notice && <p role="status" className="p-4 text-sm text-emerald-700">{notice}</p>}
      {error && <p role="alert" className="p-4 text-sm text-red-700">{error}</p>}
      {loading ? <p className="p-8 text-center text-sm text-slate-500">Loading reports…</p> : !rows.length ? <p className="p-8 text-center text-sm text-slate-500">No reports match this filter.</p> :
      <ul className="divide-y divide-slate-200">
        {rows.map(r => <li key={r.id} className="grid gap-4 p-5 lg:grid-cols-[1fr_auto]">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2"><span title={r.id} className="font-mono text-xs text-slate-500">#{r.id.slice(0,8)}</span><span className="rounded bg-slate-100 px-2 py-1 text-xs font-bold">{r.targetType}</span><span className="rounded bg-amber-100 px-2 py-1 text-xs text-amber-800">{r.reason.replace(/_/g,' ')}</span><span className="text-xs font-medium text-slate-600">{r.status}</span></div>
            <p className="break-words font-medium">{r.preview?.text ?? 'Content no longer available'}</p>
            {r.preview?.hidden && <p className="text-xs text-slate-500">Hidden content</p>}
            {r.details && <p className="break-words text-sm text-slate-600">Reporter details: {r.details}</p>}
            <p className="text-xs text-slate-500">Reported by {r.reporter?.displayName || r.reporter?.username || 'Deleted account'} · {new Date(r.createdAt).toLocaleString()}</p>
            {r.action && <p className="text-xs text-slate-600">Action: {r.action} · {r.resolvedAt && new Date(r.resolvedAt).toLocaleString()}</p>}
          </div>
          {r.status === 'PENDING' && <div className="flex flex-wrap items-start gap-2">
            <button disabled={busy} className="rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-50" onClick={() => resolve(r,'DISMISS')}>Dismiss</button>
            <button disabled={busy || !r.preview || r.preview.hidden} className="rounded-lg bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-800 disabled:opacity-50" onClick={() => resolve(r,'HIDE')}>Hide Content</button>
            <button disabled={busy || !r.preview || r.preview.hidden} className="rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50" onClick={() => resolve(r,'REMOVE')}>Remove</button>
          </div>}
        </li>)}
      </ul>}
      <div className="flex items-center justify-between border-t p-4 text-sm"><button disabled={page <= 1 || loading || busy} className="rounded-lg border px-3 py-2 disabled:opacity-40" onClick={() => setPage(p => p-1)}>Previous</button><span>Page {page} of {pages}</span><button disabled={page >= pages || loading || busy} className="rounded-lg border px-3 py-2 disabled:opacity-40" onClick={() => setPage(p => p+1)}>Next</button></div>
    </section>
  </main>;
}
