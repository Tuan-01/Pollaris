'use client';

export interface AISummaryPanelProps {
  pollId: string;
  variant?: 'full' | 'compact';
}

export function AISummaryPanel(_props: AISummaryPanelProps) {
  return (
    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
      AI Decision Summary — Coming soon
    </div>
  );
}

export default AISummaryPanel;
