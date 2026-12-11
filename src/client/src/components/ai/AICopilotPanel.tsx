'use client';

export interface AICopilotPanelProps {
  title: string;
  description: string;
  options: string[];
  onApplyTitle: (t: string) => void;
  onApplyDescription: (d: string) => void;
  onAddOption: (o: string) => void;
}

export function AICopilotPanel(_props: AICopilotPanelProps) {
  return (
    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-xs text-slate-500">
      AI Copilot — Coming soon
    </div>
  );
}

export default AICopilotPanel;
