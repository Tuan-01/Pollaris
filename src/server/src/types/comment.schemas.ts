import { z } from 'zod';

export const COMMENT_MAX_LENGTH = 1000;

/** At least one character that is neither whitespace nor invisible (zero-width, control). */
const VISIBLE_CHARACTER = /[^\s\p{Z}\p{Cc}\p{Cf}]/u;

export const CommentIdParamSchema = z.object({
  id: z.string().uuid('Comment id must be a UUID'),
});

/** Strict: the author, counters and moderation flags can never be supplied by the client. */
export const CreateCommentSchema = z
  .object({
    content: z
      .string()
      .regex(/^[^\0]*$/, 'Must not contain NUL characters')
      .trim()
      .regex(VISIBLE_CHARACTER, 'Comment cannot be empty')
      .max(COMMENT_MAX_LENGTH),
    optionId: z.string().uuid('optionId must be a UUID').optional(),
    parentId: z.string().uuid('parentId must be a UUID').optional(),
  })
  .strict();

export type CreateCommentInput = z.infer<typeof CreateCommentSchema>;
