export type AIStatus = 'OK' | 'INSUFFICIENT_DATA' | 'UNAVAILABLE';
export interface AIClaim { text: string; commentIds: string[] }
export interface AISummary {
  status: AIStatus; summary: string;
  prosCons: { optionId: string; optionText: string; pros: AIClaim[]; cons: AIClaim[] }[];
  sentimentScore: number | null; missingInformation: string[];
  basedOnComments: number; cached: boolean; generatedAt: string;
}
export interface AIComparison {
  status: AIStatus; rankings: { optionId: string; optionText: string; score: number; rationale: string; evidenceCommentIds: string[] }[];
  missingInformation: string[]; disclaimer: string;
}
export interface AISuggestion { status: AIStatus; refinedTitle: string | null; suggestedDescription: string | null; suggestedOptions: string[] }
export interface Criterion { name: string; weight: number }
