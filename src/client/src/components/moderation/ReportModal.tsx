'use client';
import { useEffect, useRef, useState } from 'react';
import { submitReport } from '@/lib/api/moderation';
import { extractApiError } from '@/lib/api/client';
import type { ReportReason, ReportTargetType } from '@/types/moderation';
const REASONS: { value: ReportReason; label: string }[] = [
  { value: 'SPAM', label: 'Spam' }, { value: 'HARASSMENT', label: 'Harassment' },
  { value: 'MISINFORMATION', label: 'Misinformation' }, { value: 'OFF_TOPIC', label: 'Off-topic' }, { value: 'OTHER', label: 'Other' },
];
export default function ReportModal({ targetType, targetId, token, onClose }: { targetType: ReportTargetType; targetId: string; token: string; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { dialog.current?.showModal(); }, []);
  async function submit() {
    if (!reason || busy) return;
    setBusy(true); setError('');
    try { await submitReport({ targetType, targetId, reason, details }, token); setDone(true); }
    catch (e) { setError(extractApiError(e).message); }
    finally { setBusy(false); }
  }
  return <dialog ref={dialog} onCancel={e => { e.preventDefault(); if (!busy) onClose(); }} aria-labelledby="report-title" className="w-[min(92vw,28rem)] rounded-2xl p-6 text-slate-900 shadow-xl backdrop:bg-slate-900/50">
    <h2 id="report-title" className="mb-4 text-xl font-semibold">Report {targetType === 'POLL' ? 'poll' : 'comment'}</h2>
    {done ? <><p role="status" className="mb-5 text-emerald-700">Report submitted – our moderators will review it.</p><button type="button" className="rounded-lg bg-slate-900 px-4 py-2 text-white" onClick={onClose}>Done</button></> :
      <form onSubmit={e => { e.preventDefault(); void submit(); }} className="space-y-4">
        <fieldset className="space-y-2"><legend className="mb-2 font-medium">Reason</legend>{REASONS.map(r => <label key={r.value} className="flex items-center gap-3 rounded-lg border p-3 text-sm"><input type="radio" name="reason" required value={r.value} checked={reason === r.value} onChange={() => setReason(r.value)}/>{r.label}</label>)}</fieldset>
        <label className="block text-sm font-medium">Additional details (optional)<textarea className="mt-1 w-full rounded-lg border p-2" rows={3} maxLength={500} value={details} onChange={e => setDetails(e.target.value)}/></label>
        <p className="text-right text-xs text-slate-500">{details.length}/500</p>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} disabled={busy} className="rounded-lg border px-4 py-2">Cancel</button><button disabled={!reason || busy} className="rounded-lg bg-slate-900 px-4 py-2 text-white disabled:opacity-50">{busy ? 'Submitting…' : 'Submit Report'}</button></div>
      </form>}
  </dialog>;
}
