export type PollCategory =
  | 'TECHNOLOGY'
  | 'TRAVEL'
  | 'FOOD'
  | 'ENTERTAINMENT'
  | 'SPORTS'
  | 'LIFESTYLE'
  | 'COMMUNITY'
  | 'GENERAL';

export type PollVisibility = 'PUBLIC' | 'UNLISTED';

export type ResultPolicy = 'ALWAYS' | 'AFTER_VOTE' | 'AFTER_CLOSE';

export type PollStatus = 'ACTIVE' | 'CLOSED';

export type ResultsHiddenReason = 'VOTE_TO_SEE_RESULTS' | 'RESULTS_AFTER_CLOSE';

export interface PollOption {
  id: string;
  text: string;
  order: number;
}

export interface PollOptionResult {
  optionId: string;
  voteCount: number;
  percentage: number;
}

export interface PollResults {
  totalVotes: number;
  options: PollOptionResult[];
}

/** UC11 — decision recorded by the creator; may differ from the option with the most votes. */
export interface FinalDecision {
  optionId: string;
  optionText: string;
  reason: string;
  decidedAt: string;
}

export interface PollCreator {
  id: string;
  username: string;
}

/** Card/list representation returned by the poll listing endpoints. */
export interface PollSummary {
  id: string;
  title: string;
  description: string | null;
  category: PollCategory;
  visibility: PollVisibility;
  status: PollStatus;
  /** False once the poll is closed or its deadline has passed; prefer this over `status`. */
  isOpen: boolean;
  deadline: string;
  createdAt: string;
  creator: PollCreator;
  options: PollOption[];
  totalVotes: number;
  commentCount: number;
  /** Null when the result policy hides the tallies from the current viewer. */
  results: PollResults | null;
  isBookmarked: boolean;
  hasFinalDecision: boolean;
}

export interface PollDetail {
  id: string;
  title: string;
  description: string | null;
  category: PollCategory;
  visibility: PollVisibility;
  resultPolicy: ResultPolicy;
  status: PollStatus;
  isOpen: boolean;
  deadline: string;
  createdAt: string;
  creator: PollCreator;
  options: PollOption[];
  myVote: string | null;
  results: PollResults | null;
  resultsHiddenReason: ResultsHiddenReason | null;
  commentCount: number;
  isBookmarked: boolean;
  isCreator: boolean;
  finalDecision: FinalDecision | null;
}

export type PollStatusFilter = 'active' | 'closed' | 'all';

export type PollSort = 'new' | 'trending' | 'top';

export type MyPollsStatusFilter = 'all' | 'active' | 'closed' | 'needs_decision';

export interface PollListQuery {
  q?: string;
  category?: PollCategory;
  status?: PollStatusFilter;
  sort?: PollSort;
  page?: number;
  /** Maximum 20. */
  pageSize?: number;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface PollListResponse {
  data: PollSummary[];
  meta: PaginationMeta;
}

export interface PollStats {
  activePolls: number;
  totalPolls: number;
  votesLast24h: number;
}

export interface CreatePollPayload {
  title: string;
  description?: string;
  category: PollCategory;
  visibility: PollVisibility;
  resultPolicy: ResultPolicy;
  deadline: string;
  options: string[];
}

/**
 * Options can never be edited. Once a poll has votes, only the description, the category and a later
 * deadline are accepted.
 */
export type UpdatePollPayload = Partial<
  Pick<CreatePollPayload, 'title' | 'description' | 'category' | 'deadline'>
>;

export interface RecordDecisionPayload {
  optionId: string;
  /** 1–500 characters. */
  reason: string;
}

export interface CastVoteResult {
  voteId: string;
  optionId: string;
  poll: PollDetail;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    details?: {
      formErrors?: string[];
      fieldErrors?: Record<string, string[] | undefined>;
    };
  };
}

export const POLL_CATEGORIES: { value: PollCategory; label: string }[] = [
  { value: 'TECHNOLOGY', label: 'Technology' },
  { value: 'TRAVEL', label: 'Travel' },
  { value: 'FOOD', label: 'Food & Dining' },
  { value: 'ENTERTAINMENT', label: 'Entertainment' },
  { value: 'SPORTS', label: 'Sports' },
  { value: 'LIFESTYLE', label: 'Lifestyle' },
  { value: 'COMMUNITY', label: 'Community' },
  { value: 'GENERAL', label: 'General' },
];

export const SEEDED_POLL_ID = '00000000-0000-4000-8000-0000000000a1';
