import { apiClient, authHeaders } from './client';
import type { ReportInput, ReportQuery, ModerationReport, ModerationStats, ModerationAction } from '@/types/moderation';
export async function submitReport(input: ReportInput, token: string) {
  return (await apiClient.post('/api/reports', input, { headers: authHeaders(token) })).data.data;
}
export async function listReports(query: ReportQuery, token: string) {
  return (await apiClient.get<{ data: ModerationReport[]; meta: { page: number; pageSize: number; total: number; totalPages: number } }>(
    '/api/admin/reports', { params: query, headers: authHeaders(token) })).data;
}
export async function getModerationStats(token: string) {
  return (await apiClient.get<{ data: ModerationStats }>('/api/admin/stats', { headers: authHeaders(token) })).data.data;
}
export async function resolveReport(id: string, action: ModerationAction, token: string) {
  return (await apiClient.post<{ data: { resolvedCount: number; action: ModerationAction } }>(
    `/api/admin/reports/${id}/resolve`, { action }, { headers: authHeaders(token) })).data.data;
}
