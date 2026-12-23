import { createHash } from 'crypto';
import { prisma } from '../lib/prisma';
import { env } from '../config/env';
import { generateJson } from '../lib/gemini';
import { Errors } from '../utils/errors';
import { compareSchema, summarySchema, suggestionSchema, type CriteriaInput, type SuggestInput } from '../types/ai.schemas';
import { cleanText, uniqueComments, evidencePrompt, summaryInstruction, comparisonInstruction } from './ai.prompt';
import { NotificationService } from './notification.service';
import { z } from 'zod';

type Status = 'OK' | 'INSUFFICIENT_DATA' | 'UNAVAILABLE';
const disclaimer = "AI comparison based only on this poll's comments. The final choice is yours.";
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

async function loadEvidence(pollId: string, viewerId?: string, isAdmin = false) {
  const poll = await prisma.poll.findUnique({ where: { id: pollId }, include: { options: { orderBy: { order: 'asc' } } } });
  if (!poll || (poll.isHidden && poll.creatorId !== viewerId && !isAdmin)) throw Errors.pollNotFound();
  const raw = await prisma.comment.findMany({
    where: { pollId, isHidden: false, isDeleted: false }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 100, select: { id: true, content: true, optionId: true },
  });
  const comments = uniqueComments(raw);
  return { poll, comments };
}

async function visibleTallies(poll: Awaited<ReturnType<typeof loadEvidence>>['poll'], viewerId?: string) {
  const closed = poll.status === 'CLOSED' || poll.deadline.getTime() <= Date.now();
  const voted = poll.resultPolicy === 'AFTER_VOTE' && !closed && viewerId && viewerId !== poll.creatorId
    ? await prisma.vote.findUnique({ where: { pollId_userId: { pollId: poll.id, userId: viewerId } }, select: { id: true } }) : null;
  const permitted = poll.creatorId === viewerId || poll.resultPolicy === 'ALWAYS' || closed || Boolean(voted);
  return permitted ? poll.options.map(o => ({ optionId: o.id, voteCount: o.voteCount })) : undefined;
}
function contextHash(poll: Awaited<ReturnType<typeof loadEvidence>>['poll'], tallies?: {optionId:string;voteCount:number}[]) {
  return hash({ title: poll.title, description: poll.description, options: poll.options.map(o => ({ id:o.id,text:o.text })), tallies: tallies ?? null });
}
function summaryFallback(status: Status, count: number) {
  return { status, summary: '', prosCons: [], sentimentScore: null, missingInformation: [],
    basedOnComments: count, cached: false, generatedAt: new Date().toISOString() };
}
const cacheSchema = z.object({
  version: z.literal(1), context: z.string(), comments: z.array(z.string()),
  items: summarySchema.shape.prosCons,
});
function validateOptions<T extends { optionId: string; optionText: string }>(items: T[], options: { id: string; text: string }[]) {
  if (items.length !== options.length || new Set(items.map(i => i.optionId)).size !== options.length)
    throw new Error('INVALID_AI_OPTIONS');
  return items.map(i => {
    const option = options.find(o => o.id === i.optionId);
    if (!option) throw new Error('INVALID_AI_OPTION');
    return { ...i, optionText: option.text };
  });
}
function checkIds(ids: string[], allowed: Set<string>) {
  if (ids.some(id => !allowed.has(id))) throw new Error('INVALID_AI_CITATION');
}

export const AIService = {
  async summarize(pollId: string, viewerId?: string, isAdmin = false) {
    const { poll, comments } = await loadEvidence(pollId, viewerId, isAdmin);
    if (comments.length < 3) return summaryFallback('INSUFFICIENT_DATA', comments.length);
    if (!env.GEMINI_API_KEY.trim()) return summaryFallback('UNAVAILABLE', comments.length);
    // Cache keys incorporate permitted tally snapshots; a guest cannot reuse a privileged result.
    const tallies = await visibleTallies(poll, viewerId);
    const context = contextHash(poll, tallies);
    const fingerprints = comments.map(c => hash(c));
    const allowed = new Set(comments.map(c => c.id));
    try {
      const latest = await prisma.aIAnalysis.findFirst({ where: { pollId }, orderBy: { generatedAt: 'desc' } });
      if (latest && Date.now() - latest.generatedAt.getTime() < 15 * 60 * 1000) {
        const entry = cacheSchema.safeParse(latest.prosCons);
        if (entry.success && entry.data.context === context &&
            entry.data.comments.length === latest.commentCount &&
            entry.data.comments.every(c => fingerprints.includes(c)) &&
            comments.length - latest.commentCount <= 5) {
          const cached = summarySchema.parse({ summary: latest.summaryText, prosCons: entry.data.items,
            sentimentScore: latest.sentimentScore, missingInformation: latest.missingInformation });
          return { status: 'OK' as const, ...cached, basedOnComments: latest.commentCount, cached: true,
            generatedAt: latest.generatedAt.toISOString() };
        }
      }
      const result = summarySchema.parse(await generateJson(summaryInstruction + '\n' + evidencePrompt(poll, comments, tallies)));
      result.prosCons = validateOptions(result.prosCons, poll.options);
      for (const item of result.prosCons) for (const claim of [...item.pros, ...item.cons]) checkIds(claim.commentIds, allowed);
      // Do not publish an analysis if its evidence was hidden/edited during generation.
      const fresh = await loadEvidence(pollId, viewerId, isAdmin);
      if (!fingerprints.every(f => fresh.comments.some(c => hash(c) === f)) ||
          context !== contextHash(fresh.poll, await visibleTallies(fresh.poll, viewerId)))
        return summaryFallback('UNAVAILABLE', fresh.comments.length);
      const saved = await prisma.aIAnalysis.create({ data: {
        pollId, summaryText: result.summary, prosCons: { version: 1, context, comments: fingerprints, items: result.prosCons },
        sentimentScore: result.sentimentScore, missingInformation: result.missingInformation, commentCount: comments.length,
      } });
      try {
        const shortTitle = poll.title.length > 80 ? `${poll.title.slice(0, 77)}...` : poll.title;
        await NotificationService.notify({
          recipientId: poll.creatorId,
          actorId: viewerId && viewerId !== poll.creatorId ? viewerId : undefined,
          pollId,
          type: 'AI_READY',
          content: `AI decision summary is ready for "${shortTitle}".`,
        });
      } catch {
        // Notification failure must never affect the AI summary response.
      }
      return { status: 'OK' as const, ...result, basedOnComments: comments.length, cached: false, generatedAt: saved.generatedAt.toISOString() };
    } catch (err) {
      if (env.NODE_ENV !== 'test') console.error('[AIService.summarize]', err);
      return summaryFallback('UNAVAILABLE', comments.length);
    }
  },
  async compare(pollId: string, input: CriteriaInput, viewerId: string, isAdmin = false) {
    const { poll, comments } = await loadEvidence(pollId, viewerId, isAdmin);
    const fallback = (status: Status) => ({ status, rankings: [], missingInformation: [], disclaimer });
    if (comments.length < 3) return fallback('INSUFFICIENT_DATA');
    try {
      const criteria = input.criteria.map(c => ({ name: cleanText(c.name, 40), weight: c.weight }));
      const result = compareSchema.parse(await generateJson(comparisonInstruction + '\n' + evidencePrompt(poll, comments) +
        '\n<user_criteria>' + JSON.stringify(criteria) + '</user_criteria>'));
      result.rankings = validateOptions(result.rankings, poll.options).sort((a,b) => b.score - a.score);
      const allowed = new Set(comments.map(c => c.id));
      for (const row of result.rankings) checkIds(row.evidenceCommentIds, allowed);
      const fresh = await loadEvidence(pollId, viewerId, isAdmin);
      if (!comments.every(c => fresh.comments.some(n => hash(n) === hash(c)))) return fallback('UNAVAILABLE');
      return { status: 'OK' as const, ...result, disclaimer };
    } catch (err) {
      if (env.NODE_ENV !== 'test') console.error('[AIService.compare]', err);
      return fallback('UNAVAILABLE');
    }
  },
  async suggest(input: SuggestInput) {
    try {
      const data = { title: cleanText(input.title), description: cleanText(input.description ?? ''),
        options: input.options.map(o => cleanText(o)) };
      const result = suggestionSchema.parse(await generateJson('Suggest neutral wording and up to three missing choices. Do not invent community opinions. JSON {refinedTitle:string|null,suggestedDescription:string|null,suggestedOptions:string[]}\n<poll_data>' + JSON.stringify(data) + '</poll_data>'));
      const seen = new Set(input.options.map(o => o.trim().toLowerCase()));
      result.suggestedOptions = result.suggestedOptions.filter(o => {
        const key = o.toLowerCase(); if (seen.has(key)) return false; seen.add(key); return true;
      });
      return { status: 'OK' as const, ...result };
    } catch (err) {
      if (env.NODE_ENV !== 'test') console.error('[AIService.suggest]', err);
      return { status: 'UNAVAILABLE' as const, refinedTitle: null, suggestedDescription: null, suggestedOptions: [] };
    }
  },
};
