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
  creator: {
    id: string;
    username: string;
  };
  options: PollOption[];
  myVote: string | null;
  results: PollResults | null;
  resultsHiddenReason: ResultsHiddenReason | null;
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

export interface DemoUser {
  id: string;
  username: string;
  email: string;
  role: 'USER' | 'ADMIN';
  initials: string;
}

export const SEEDED_USERS: DemoUser[] = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    username: 'alice',
    email: 'alice@example.com',
    role: 'USER',
    initials: 'AL',
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    username: 'bob',
    email: 'bob@example.com',
    role: 'USER',
    initials: 'BO',
  },
  {
    id: '00000000-0000-4000-8000-000000000003',
    username: 'carol',
    email: 'carol@example.com',
    role: 'USER',
    initials: 'CA',
  },
];
