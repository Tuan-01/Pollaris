import { apiClient, authHeaders } from './client';
import type { AISummary, AIComparison, AISuggestion, Criterion } from '@/types/ai';
const config = (token?: string | null) => ({ headers: authHeaders(token), timeout: 40000 });
export async function generateAISummary(pollId: string, token?: string | null) {
  return (await apiClient.post<{ data: AISummary }>(`/api/polls/${pollId}/ai-summary`, {}, config(token))).data.data;
}
export async function compareAI(pollId: string, criteria: Criterion[], token: string) {
  return (await apiClient.post<{ data: AIComparison }>(`/api/polls/${pollId}/ai-compare`, { criteria }, config(token))).data.data;
}
export async function suggestAI(input: { title: string; description?: string; options: string[] }, token: string) {
  return (await apiClient.post<{ data: AISuggestion }>('/api/ai/suggest', input, config(token))).data.data;
}
