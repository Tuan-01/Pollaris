'use client';
import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { suggestAI } from '@/lib/api/ai';
import type { AISuggestion } from '@/types/ai';
import { extractApiError } from '@/lib/api/client';

export interface AICopilotPanelProps {
  title: string; description: string; options: string[];
  onApplyTitle: (t: string) => void; onApplyDescription: (d: string) => void; onAddOption: (o: string) => void;
}
export function AICopilotPanel(p: AICopilotPanelProps) {
  const { token, openAuthModal } = useAuth();
  const [result, setResult] = useState<AISuggestion | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run() {
    if (!token) { openAuthModal(); return; }
    setBusy(true); setResult(null); setError('');
    try { setResult(await suggestAI({ title: p.title, description: p.description, options: p.options }, token)); }
    catch (e) { setError(extractApiError(e).message); }
    finally { setBusy(false); }
  }
  return <section className="space-y-3 rounded-xl border border-violet-200 bg-violet-50 p-4">
    <h3 className="flex items-center gap-2 font-semibold text-violet-700"><Sparkles size={18}/> AI Copilot</h3>
    <button type="button" disabled={busy || !p.title.trim()} onClick={run} className="rounded-lg bg-violet-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Generating…' : 'Ask AI Copilot'}</button>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {result?.status === 'UNAVAILABLE' && <p className="text-sm">AI suggestions are temporarily unavailable. You can continue creating your poll.</p>}
    {result?.status === 'OK' && <div className="space-y-3 text-sm">
      <p className="text-xs text-violet-700">AI-generated – powered by Google Gemini</p>
      {result.refinedTitle && <div>{result.refinedTitle} <button type="button" className="font-semibold text-violet-700" onClick={() => p.onApplyTitle(result.refinedTitle!)}>Apply Fix</button></div>}
      {result.suggestedDescription && <div>{result.suggestedDescription} <button type="button" className="font-semibold text-violet-700" onClick={() => p.onApplyDescription(result.suggestedDescription!)}>Use</button></div>}
      {result.suggestedOptions.map(o => <div key={o} className="flex justify-between gap-2">{o}<button type="button" disabled={p.options.length >= 10 || p.options.some(v => v.trim().toLowerCase() === o.toLowerCase())} className="font-semibold text-violet-700 disabled:opacity-40" onClick={() => p.onAddOption(o)}>+ Insert</button></div>)}
    </div>}
  </section>;
}
export default AICopilotPanel;
