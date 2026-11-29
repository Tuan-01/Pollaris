import { z } from 'zod';
import { PollCategory, PollVisibility, ResultPolicy } from '@prisma/client';

export const POLL_LIMITS = {
  titleMin: 10,
  titleMax: 250,
  descriptionMax: 1000,
  optionTextMax: 200,
  optionsMin: 2,
  optionsMax: 10,
  /** A new poll must stay open at least this long. */
  minOpenMinutes: 5,
  /** And at most this long. */
  maxOpenDays: 365,
} as const;

const collapseSpaces = (s: string) => s.trim().replace(/\s+/g, ' ');

export const CreatePollSchema = z
  .object({
    title: z
      .string()
      .transform(collapseSpaces)
      .pipe(z.string().min(POLL_LIMITS.titleMin).max(POLL_LIMITS.titleMax)),
    description: z
      .string()
      .trim()
      .max(POLL_LIMITS.descriptionMax)
      .optional()
      .transform((v) => (v ? v : undefined)),
    category: z.nativeEnum(PollCategory).default(PollCategory.GENERAL),
    visibility: z.nativeEnum(PollVisibility).default(PollVisibility.PUBLIC),
    resultPolicy: z.nativeEnum(ResultPolicy).default(ResultPolicy.ALWAYS),
    deadline: z.coerce.date(),
    options: z
      .array(
        z
          .string()
          .transform(collapseSpaces)
          .pipe(z.string().min(1, 'Option text cannot be empty').max(POLL_LIMITS.optionTextMax)),
      )
      .min(POLL_LIMITS.optionsMin)
      .max(POLL_LIMITS.optionsMax),
  })
  .strict()
  .superRefine((data, ctx) => {
    const now = Date.now();
    const deadline = data.deadline.getTime();
    if (Number.isNaN(deadline)) {
      ctx.addIssue({ code: 'custom', path: ['deadline'], message: 'Invalid date' });
    } else if (deadline < now + POLL_LIMITS.minOpenMinutes * 60_000) {
      ctx.addIssue({
        code: 'custom',
        path: ['deadline'],
        message: `Deadline must be at least ${POLL_LIMITS.minOpenMinutes} minutes in the future`,
      });
    } else if (deadline > now + POLL_LIMITS.maxOpenDays * 86_400_000) {
      ctx.addIssue({
        code: 'custom',
        path: ['deadline'],
        message: `Deadline must be within ${POLL_LIMITS.maxOpenDays} days`,
      });
    }

    const seen = new Map<string, number>();
    data.options.forEach((text, i) => {
      const key = text.toLocaleLowerCase();
      if (seen.has(key)) {
        ctx.addIssue({ code: 'custom', path: ['options', i], message: 'Duplicate option' });
      }
      seen.set(key, i);
    });
  });

export type CreatePollInput = z.infer<typeof CreatePollSchema>;

export const PollIdParamSchema = z.object({
  id: z.string().uuid('Poll id must be a UUID'),
});

export const CastVoteSchema = z
  .object({
    optionId: z.string().uuid('optionId must be a UUID'),
  })
  .strict();

export type CastVoteInput = z.infer<typeof CastVoteSchema>;
