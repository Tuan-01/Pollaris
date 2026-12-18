'use client';
import { useState } from 'react';
import { Sparkles, Loader2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { generateAISummary } from '@/lib/api/ai';
import { extractApiError } from '@/lib/api/client';
import type { AISummary } from '@/types/ai';
import Link from 'next/link';

export interface AISummaryPanelProps { pollId: string; variant?: 'full' | 'compact' }
export function AISummaryPanel(props: AISummaryPanelProps) {
  const { token } = useAuth();
  return <SummaryBody key={props.pollId + ':' + (token ?? '')} {...props} token={token} />;
}
function SummaryBody({ pollId, variant = 'full', token }: AISummaryPanelProps & { token: string | null }) {
  const [result, setResult] = useState<AISummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run() {
    setBusy(true); setError(''); setResult(null);
    try { setResult(await generateAISummary(pollId, token)); }
    catch (e) { setError(extractApiError(e).message); }
    finally { setBusy(false); }
  }
  return <section className="space-y-4 rounded-2xl border border-violet-200 bg-white p-5 shadow-sm">
    <div className="flex items-center gap-2 font-semibold text-violet-700"><Sparkles size={20}/> AI Decision Summary</div>
    <p className="text-xs font-medium text-violet-700">AI-generated – powered by Google Gemini</p>
    <button type="button" disabled={busy} onClick={run} className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
      {busy && <Loader2 className="animate-spin" size={16}/>} {busy ? 'Analyzing discussion…' : 'Generate AI Summary'}
    </button>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {result?.status === 'INSUFFICIENT_DATA' && <p role="status" className="text-sm text-slate-600">Not enough community discussion yet.</p>}
    {result?.status === 'UNAVAILABLE' && <p role="status" className="text-sm text-slate-600">AI analysis is temporarily unavailable; verified tallies and comments are still shown.</p>}
    {result?.status === 'OK' && <>
      <p className={`text-sm leading-relaxed text-slate-700 ${variant === 'compact' ? 'line-clamp-3' : ''}`}>{result.summary}</p>
      <p className="text-xs text-slate-500">Based on {result.basedOnComments} comments · {new Date(result.generatedAt).toLocaleString()}{result.cached ? ' · Cached' : ''}</p>
      {variant === 'full' && <>
        {result.prosCons.map(o => <div key={o.optionId} className="rounded-xl border border-slate-200 p-3">
          <h3 className="mb-2 font-semibold">{o.optionText}</h3>
          <div className="grid gap-3 sm:grid-cols-2">{(['pros','cons'] as const).map(key => <div key={key}>
            <h4 className={key === 'pros' ? 'font-medium text-emerald-700' : 'font-medium text-rose-700'}>{key === 'pros' ? 'Pros' : 'Cons'}</h4>
            {o[key].length ? <ul className="list-disc space-y-2 pl-4 text-sm">{o[key].map((claim, i) => <li key={i}>{claim.text}<span className="block break-all text-xs text-slate-500">Comments: {claim.commentIds.join(', ')}</span></li>)}</ul> : <p className="text-xs text-slate-500">No evidence available.</p>}
          </div>)}</div>
        </div>)}
        {result.sentimentScore !== null && <p className="text-sm">Discussion sentiment: {result.sentimentScore.toFixed(2)} (−1 to +1)</p>}
        {!!result.missingInformation.length && <div className="rounded-lg bg-amber-50 p-3 text-sm"><strong>Missing information</strong><ul className="list-disc pl-5">{result.missingInformation.map((s,i) => <li key={i}>{s}</li>)}</ul></div>}
        <Link className="text-sm font-semibold text-violet-700 hover:underline" href={`/polls/${pollId}/criteria`}>Compare with personal criteria →</Link>
      </>}
    </>}
  </section>;
}
export default AISummaryPanel;
