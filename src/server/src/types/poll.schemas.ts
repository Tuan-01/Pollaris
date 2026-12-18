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
  searchMax: 100,
  decisionReasonMax: 500,
  pageSizeMax: 20,
  /** Bounds OFFSET so a crafted page number cannot force a huge scan. */
  pageMax: 10_000,
} as const;

/** PostgreSQL text cannot store NUL; reject it here instead of failing with a 500 in the database. */
const safeText = z.string().regex(/^[^\0]*$/, 'Must not contain NUL characters');

const collapseSpaces = (s: string) => s.trim().replace(/\s+/g, ' ');

const TitleSchema = safeText
  .transform(collapseSpaces)
  .pipe(z.string().min(POLL_LIMITS.titleMin).max(POLL_LIMITS.titleMax));

const DescriptionSchema = safeText.trim().max(POLL_LIMITS.descriptionMax);

const DeadlineSchema = z.coerce.date().superRefine((value, ctx) => {
  const now = Date.now();
  if (value.getTime() < now + POLL_LIMITS.minOpenMinutes * 60_000) {
    ctx.addIssue({
      code: 'custom',
      message: `Deadline must be at least ${POLL_LIMITS.minOpenMinutes} minutes in the future`,
    });
  } else if (value.getTime() > now + POLL_LIMITS.maxOpenDays * 86_400_000) {
    ctx.addIssue({ code: 'custom', message: `Deadline must be within ${POLL_LIMITS.maxOpenDays} days` });
  }
});

export const CreatePollSchema = z
  .object({
    title: TitleSchema,
    description: DescriptionSchema.optional().transform((v) => (v ? v : undefined)),
    category: z.nativeEnum(PollCategory).default(PollCategory.GENERAL),
    visibility: z.nativeEnum(PollVisibility).default(PollVisibility.PUBLIC),
    resultPolicy: z.nativeEnum(ResultPolicy).default(ResultPolicy.ALWAYS),
    deadline: DeadlineSchema,
    options: z
      .array(
        safeText
          .transform(collapseSpaces)
          .pipe(z.string().min(1, 'Option text cannot be empty').max(POLL_LIMITS.optionTextMax)),
      )
      .min(POLL_LIMITS.optionsMin)
      .max(POLL_LIMITS.optionsMax),
  })
  .strict()
  .superRefine((data, ctx) => {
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

/** Options are deliberately absent: they can never be edited. An empty description clears it. */
export const UpdatePollSchema = z
  .object({
    title: TitleSchema.optional(),
    description: DescriptionSchema.optional(),
    category: z.nativeEnum(PollCategory).optional(),
    deadline: DeadlineSchema.optional(),
  })
  .strict()
  .refine((data) => Object.values(data).some((v) => v !== undefined), 'Provide at least one field to update');

export type UpdatePollInput = z.infer<typeof UpdatePollSchema>;

export const RecordDecisionSchema = z
  .object({
    optionId: z.string().uuid('optionId must be a UUID'),
    reason: safeText.trim().min(1, 'Reason is required').max(POLL_LIMITS.decisionReasonMax),
  })
  .strict();

export type RecordDecisionInput = z.infer<typeof RecordDecisionSchema>;

export const ListPollsQuerySchema = z.object({
  q: safeText
    .trim()
    .max(POLL_LIMITS.searchMax)
    .optional()
    .transform((v) => (v ? v : undefined)),
  category: z.nativeEnum(PollCategory).optional(),
  status: z.enum(['active', 'closed', 'all']).default('all'),
  sort: z.enum(['new', 'trending', 'top']).default('new'),
  page: z.coerce.number().int().min(1).max(POLL_LIMITS.pageMax).default(1),
  pageSize: z.coerce.number().int().min(1).max(POLL_LIMITS.pageSizeMax).default(POLL_LIMITS.pageSizeMax),
});

export type ListPollsQuery = z.infer<typeof ListPollsQuerySchema>;

export const MyPollsQuerySchema = z.object({
  status: z.enum(['all', 'active', 'closed', 'needs_decision']).default('all'),
});

export type MyPollsQuery = z.infer<typeof MyPollsQuerySchema>;
