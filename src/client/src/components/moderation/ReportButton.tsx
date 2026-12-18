'use client';
import { useState } from 'react';
import { Flag } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import ReportModal from './ReportModal';
export interface ReportButtonProps { targetType: 'POLL' | 'COMMENT'; targetId: string; className?: string }
export function ReportButton({ targetType, targetId, className }: ReportButtonProps) {
  const { token, openAuthModal } = useAuth();
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" title="Report content" aria-label={`Report ${targetType.toLowerCase()}`} className={className ?? 'inline-flex items-center gap-1 rounded-lg p-2 text-sm text-slate-500 hover:bg-red-50 hover:text-red-700'} onClick={() => token ? setOpen(true) : openAuthModal()}><Flag size={16}/> Report</button>
    {open && token && <ReportModal key={targetId + token} targetType={targetType} targetId={targetId} token={token} onClose={() => setOpen(false)}/>}
  </>;
}
export default ReportButton;
