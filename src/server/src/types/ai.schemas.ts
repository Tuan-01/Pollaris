import { z } from 'zod';

export const PollIdSchema = z.object({ id: z.string().uuid() });
const text = z.string().trim().min(1);
const evidence = z.object({ text, commentIds: z.array(z.string().uuid()).min(1) });
export const summarySchema = z.object({
  summary: text,
  prosCons: z.array(z.object({
    optionId: z.string().uuid(), optionText: text, pros: z.array(evidence), cons: z.array(evidence),
  })),
  sentimentScore: z.number().min(-1).max(1).nullable(),
  missingInformation: z.array(text),
});
export const compareSchema = z.object({
  rankings: z.array(z.object({ optionId: z.string().uuid(), optionText: text,
    score: z.number().min(0).max(100), rationale: text, evidenceCommentIds: z.array(z.string().uuid()) })),
  missingInformation: z.array(text),
});
export const suggestionSchema = z.object({
  refinedTitle: text.max(250).nullable(), suggestedDescription: text.max(1000).nullable(),
  suggestedOptions: z.array(text.max(200)).max(3),
});
export const CriteriaSchema = z.object({
  criteria: z.array(z.object({ name: text.max(40), weight: z.number().int().min(0).max(100) })).min(1).max(6),
}).refine(v => v.criteria.reduce((sum, c) => sum + c.weight, 0) === 100, 'Weights must total 100');
export const SuggestSchema = z.object({
  title: text.max(250), description: z.string().max(1000).optional(),
  options: z.array(z.string().trim().max(200)).max(10),
});
export type CriteriaInput = z.infer<typeof CriteriaSchema>;
export type SuggestInput = z.infer<typeof SuggestSchema>;
