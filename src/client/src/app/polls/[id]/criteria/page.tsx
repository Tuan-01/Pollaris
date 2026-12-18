'use client';
import { useState } from 'react';
import Link from 'next/link';
import { Sparkles } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { compareAI } from '@/lib/api/ai';
import { extractApiError } from '@/lib/api/client';
import type { Criterion, AIComparison } from '@/types/ai';
const defaults = (): Criterion[] => [{ name: 'Cost', weight: 40 }, { name: 'Quality', weight: 40 }, { name: 'Convenience', weight: 20 }];
export default function CriteriaPage({ params }: { params: { id: string } }) {
  const { token, openAuthModal, authReady } = useAuth();
  return <CriteriaBody key={params.id + (token ?? '')} pollId={params.id} token={token} openAuthModal={openAuthModal} ready={authReady}/>;
}
function CriteriaBody({ pollId, token, openAuthModal, ready }: { pollId: string; token: string | null; openAuthModal: () => void; ready: boolean }) {
  const [criteria, setCriteria] = useState(defaults);
  const [result, setResult] = useState<AIComparison | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const total = criteria.reduce((sum,c) => sum+c.weight,0);
  const valid = total === 100 && criteria.every(c => c.name.trim());
  function change(next: Criterion[]) { setCriteria(next); setResult(null); }
  async function run() {
    if (!token) { openAuthModal(); return; }
    setBusy(true); setError(''); setResult(null);
    try { setResult(await compareAI(pollId, criteria, token)); }
    catch(e) { setError(extractApiError(e).message); }
    finally { setBusy(false); }
  }
  return <main className="mx-auto max-w-6xl space-y-5 p-6">
    <Link href={`/polls/${pollId}`} className="text-sm font-semibold text-slate-600">← Back to poll</Link>
    <h1 className="text-3xl font-bold">Personal Criteria Comparison</h1>
    <div className="rounded-xl border border-violet-200 bg-violet-50 p-4 text-violet-800"><Sparkles className="mr-2 inline" size={18}/> AI-generated – powered by Google Gemini. Your criteria are not stored.</div>
    <div className="grid items-start gap-6 md:grid-cols-2">
      <section className="space-y-5 rounded-2xl border bg-white p-5">
        <div className="flex justify-between"><h2 className="text-lg font-semibold">Your criteria</h2><span className={`rounded-full px-3 py-1 text-sm font-semibold ${total === 100 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>Total: {total}%</span></div>
        {criteria.map((c,i) => <div key={i} className="space-y-2">
          <div className="flex items-center gap-2"><input aria-label={`Criterion ${i+1}`} disabled={busy} className="min-w-0 flex-1 rounded border p-2" maxLength={40} value={c.name} onChange={e=>change(criteria.map((x,j)=>j===i?{...x,name:e.target.value}:x))}/><strong>{c.weight}%</strong><button disabled={busy || criteria.length===1} aria-label={`Remove criterion ${i+1}`} onClick={()=>change(criteria.filter((_,j)=>j!==i))} className="rounded border px-2 py-1 disabled:opacity-40">×</button></div>
          <input type="range" min={0} max={100} step={1} disabled={busy} aria-label={`Weight for ${c.name || i+1}`} value={c.weight} onChange={e=>change(criteria.map((x,j)=>j===i?{...x,weight:Number(e.target.value)}:x))} className="w-full accent-violet-600"/>
        </div>)}
        <div className="flex flex-wrap gap-2"><button disabled={busy || criteria.length>=6} onClick={()=>change([...criteria,{name:'',weight:0}])} className="rounded-lg border px-3 py-2 text-sm disabled:opacity-40">+ Add criterion</button><button disabled={busy} onClick={()=>change(defaults())} className="rounded-lg border px-3 py-2 text-sm">Reset Weights</button></div>
        <button disabled={busy || !valid || !ready} onClick={run} className="w-full rounded-lg bg-violet-600 px-4 py-3 font-semibold text-white disabled:opacity-50">{busy ? 'Comparing…' : 'Recalculate Gemini Comparison'}</button>
        {!valid && <p className="text-sm text-amber-700">Enter all names and adjust the weights to exactly 100%.</p>}
      </section>
      <section className="space-y-4 rounded-2xl border bg-white p-5"><h2 className="text-lg font-semibold">AI comparison</h2>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {!result && !error && <p className="text-sm text-slate-500">Set your criteria and request a comparison.</p>}
        {result?.status === 'INSUFFICIENT_DATA' && <p>Not enough community discussion yet.</p>}
        {result?.status === 'UNAVAILABLE' && <p>AI comparison is temporarily unavailable.</p>}
        {result?.status === 'OK' && result.rankings.map((r,i)=> <div key={r.optionId} className="space-y-2 rounded-xl border p-3">
          <div className="flex justify-between gap-2"><strong>#{i+1} {r.optionText}</strong><strong>{r.score.toFixed(0)}/100</strong></div>
          {i===0 && <p className="text-xs font-semibold text-violet-700">Recommended Match</p>}
          <div className="h-2 overflow-hidden rounded bg-slate-100"><div className="h-full rounded bg-violet-600" style={{width:`${r.score}%`}}/></div>
          <p className="text-sm">{r.rationale}</p><p className="break-all text-xs text-slate-500">Evidence: {r.evidenceCommentIds.join(', ') || 'None identified'}</p>
        </div>)}
        {!!result?.missingInformation.length && <ul className="list-disc pl-5 text-sm text-amber-800">{result.missingInformation.map((s,i)=><li key={i}>{s}</li>)}</ul>}
        <p className="text-xs text-slate-500">{result?.disclaimer ?? "AI comparison based only on this poll's comments. The final choice is yours."}</p>
        <Link href={`/polls/${pollId}`} className="inline-block rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white">Return & Vote →</Link>
      </section>
    </div>
  </main>;
}
