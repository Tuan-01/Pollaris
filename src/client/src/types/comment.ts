export interface CommentAuthor {
  id: string;
  username: string;
  displayName: string | null;
}

/** One comment with its nested replies. */
export interface CommentNode {
  id: string;
  /** "[deleted]" when `isDeleted` is true. */
  content: string;
  createdAt: string;
  isDeleted: boolean;
  author: CommentAuthor;
  /** Option the author chose to tag in this comment. */
  optionTag: { id: string; text: string } | null;
  /** Option the author actually voted for, independent of `optionTag`. */
  voterBadge: { optionId: string; optionText: string } | null;
  upvoteCount: number;
  upvotedByMe: boolean;
  replies: CommentNode[];
}

export interface CreateCommentPayload {
  /** 1–1000 characters. */
  content: string;
  optionId?: string;
  parentId?: string;
}

export interface ToggleUpvoteResult {
  upvoteCount: number;
  upvotedByMe: boolean;
}
