import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, AxiosHeaders } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AICopilotPanel } from '@/components/ai/AICopilotPanel';
import { AISummaryPanel } from '@/components/ai/AISummaryPanel';
import { ReportButton } from '@/components/moderation/ReportButton';
import { NotificationBell, emitNotificationsUpdated } from '@/components/notifications/NotificationBell';
import { NotificationItemRow, formatRelativeTime } from '@/components/notifications/NotificationItemRow';
import { CommentSection } from '@/components/comments/CommentSection';
import { FinalDecisionCard } from '@/components/polls/FinalDecisionCard';
import { ConfirmDialog } from '@/components/polls/ConfirmDialog';
import { EditPollModal } from '@/components/polls/EditPollModal';
import type { PollDetail, PollSummary } from '@/types/poll';
import type { CommentNode } from '@/types/comment';

const mockUseAuth = vi.fn();
const mockSuggestAI = vi.fn();
const mockGenerateAISummary = vi.fn();
const mockSubmitReport = vi.fn();
const mockGetUnreadCount = vi.fn();
const mockGetComments = vi.fn();
const mockCreateComment = vi.fn();
const mockDeleteComment = vi.fn();
const mockToggleUpvote = vi.fn();
const mockRecordDecision = vi.fn();
const mockUpdatePoll = vi.fn();

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('@/lib/api/ai', () => ({
  suggestAI: (...args: unknown[]) => mockSuggestAI(...args),
  generateAISummary: (...args: unknown[]) => mockGenerateAISummary(...args),
}));

vi.mock('@/lib/api/moderation', () => ({
  submitReport: (...args: unknown[]) => mockSubmitReport(...args),
}));

vi.mock('@/lib/api/notifications', () => ({
  getUnreadCount: (...args: unknown[]) => mockGetUnreadCount(...args),
}));

vi.mock('@/lib/api/comments', () => ({
  getComments: (...args: unknown[]) => mockGetComments(...args),
  createComment: (...args: unknown[]) => mockCreateComment(...args),
  deleteComment: (...args: unknown[]) => mockDeleteComment(...args),
  toggleUpvote: (...args: unknown[]) => mockToggleUpvote(...args),
}));

vi.mock('@/lib/api/polls', () => ({
  recordDecision: (...args: unknown[]) => mockRecordDecision(...args),
  updatePoll: (...args: unknown[]) => mockUpdatePoll(...args),
}));

const AUTH_USER = {
  id: 'u1',
  username: 'alice',
  email: 'alice@example.com',
  displayName: 'Alice',
  bio: null,
  avatarUrl: null,
  role: 'USER' as const,
  createdAt: '2026-01-01T00:00:00.000Z',
};

const POLL_OPTIONS = [
  { id: 'o1', text: 'PostgreSQL', order: 1 },
  { id: 'o2', text: 'MySQL', order: 2 },
];

const POLL_SUMMARY: PollSummary = {
  id: 'p1',
  title: 'Which SQL database should we use?',
  description: 'Need ACID transactions.',
  category: 'TECHNOLOGY',
  visibility: 'PUBLIC',
  status: 'ACTIVE',
  isOpen: true,
  deadline: new Date(Date.now() + 7 * 86_400_000).toISOString(),
  createdAt: '2026-06-01T00:00:00.000Z',
  creator: { id: 'u1', username: 'alice' },
  options: POLL_OPTIONS,
  totalVotes: 0,
  commentCount: 1,
  results: null,
  isBookmarked: false,
  hasFinalDecision: false,
};

const CLOSED_POLL_DETAIL: PollDetail = {
  ...POLL_SUMMARY,
  status: 'CLOSED',
  isOpen: false,
  resultPolicy: 'ALWAYS',
  myVote: 'o1',
  resultsHiddenReason: null,
  isCreator: true,
  finalDecision: null,
};

describe('Feature Components (Unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseAuth.mockReturnValue({
      token: 'tok-1',
      user: AUTH_USER,
      openAuthModal: vi.fn(),
    });
  });

  describe('AICopilotPanel', () => {
    it('opens auth modal for guests and applies title/description/options when OK (Normal & BVA)', async () => {
      const openAuthModal = vi.fn();
      mockUseAuth.mockReturnValueOnce({ token: null, user: null, openAuthModal });

      const user = userEvent.setup();
      const onApplyTitle = vi.fn();
      const onApplyDescription = vi.fn();
      const onAddOption = vi.fn();

      const { rerender } = render(
        <AICopilotPanel
          title="Best DB?"
          description=""
          options={['PostgreSQL', 'MySQL']}
          onApplyTitle={onApplyTitle}
          onApplyDescription={onApplyDescription}
          onAddOption={onAddOption}
        />,
      );
      await user.click(screen.getByRole('button', { name: 'Ask AI Copilot' }));
      expect(openAuthModal).toHaveBeenCalled();

      mockUseAuth.mockReturnValue({ token: 'tok-1', user: AUTH_USER, openAuthModal });
      mockSuggestAI.mockResolvedValueOnce({
        status: 'OK',
        refinedTitle: 'Which relational database fits best?',
        suggestedDescription: 'Compare ACID and scaling.',
        suggestedOptions: ['PostgreSQL', 'SQLite'],
      });

      rerender(
        <AICopilotPanel
          title="Best DB?"
          description=""
          options={['PostgreSQL', 'MySQL']}
          onApplyTitle={onApplyTitle}
          onApplyDescription={onApplyDescription}
          onAddOption={onAddOption}
        />,
      );
      await user.click(screen.getByRole('button', { name: 'Ask AI Copilot' }));
      await waitFor(() => expect(screen.getByText('Which relational database fits best?')).toBeInTheDocument());

      await user.click(screen.getByRole('button', { name: 'Apply Fix' }));
      expect(onApplyTitle).toHaveBeenCalledWith('Which relational database fits best?');
      await user.click(screen.getByRole('button', { name: 'Use' }));
      expect(onApplyDescription).toHaveBeenCalledWith('Compare ACID and scaling.');

      const insertButtons = screen.getAllByRole('button', { name: '+ Insert' });
      expect(insertButtons[0]).toBeDisabled(); // Duplicate 'PostgreSQL'
      await user.click(insertButtons[1]);
      expect(onAddOption).toHaveBeenCalledWith('SQLite');

      // UNAVAILABLE and Error states
      mockSuggestAI.mockResolvedValueOnce({
        status: 'UNAVAILABLE',
        refinedTitle: null,
        suggestedDescription: null,
        suggestedOptions: [],
      });
      await user.click(screen.getByRole('button', { name: 'Ask AI Copilot' }));
      await waitFor(() => expect(screen.getByText(/temporarily unavailable/i)).toBeInTheDocument());

      mockSuggestAI.mockRejectedValueOnce(new Error('Rate limited'));
      await user.click(screen.getByRole('button', { name: 'Ask AI Copilot' }));
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Rate limited'));
    });
  });

  describe('AISummaryPanel', () => {
    it('renders OK pros/cons with clickable citation chips, INSUFFICIENT_DATA, UNAVAILABLE, and errors', async () => {
      const user = userEvent.setup();
      const targetEl = document.createElement('article');
      targetEl.id = 'comment-c1';
      targetEl.scrollIntoView = vi.fn();
      document.body.appendChild(targetEl);

      mockGenerateAISummary.mockResolvedValueOnce({
        status: 'OK',
        summary: 'Community leans toward PostgreSQL.',
        prosCons: [
          {
            optionId: 'o1',
            optionText: 'PostgreSQL',
            pros: [{ text: 'Great ACID guarantees', commentIds: ['c1'] }],
            cons: [],
          },
        ],
        sentimentScore: 0.8,
        missingInformation: ['Hosting budget'],
        basedOnComments: 4,
        cached: true,
        generatedAt: '2026-06-01T12:00:00.000Z',
      });

      render(<AISummaryPanel pollId="p1" variant="full" />);
      await user.click(screen.getByRole('button', { name: /Generate AI Summary/i }));
      await waitFor(() => expect(screen.getByText('Community leans toward PostgreSQL.')).toBeInTheDocument());

      await user.click(screen.getByRole('button', { name: 'Jump to cited comment #1' }));
      expect(targetEl.scrollIntoView).toHaveBeenCalled();

      mockGenerateAISummary.mockResolvedValueOnce({ status: 'INSUFFICIENT_DATA' });
      await user.click(screen.getByRole('button', { name: /Generate AI Summary/i }));
      await waitFor(() => expect(screen.getByText(/Not enough community discussion/i)).toBeInTheDocument());

      mockGenerateAISummary.mockResolvedValueOnce({ status: 'UNAVAILABLE' });
      await user.click(screen.getByRole('button', { name: /Generate AI Summary/i }));
      await waitFor(() => expect(screen.getByText(/temporarily unavailable/i)).toBeInTheDocument());

      mockGenerateAISummary.mockRejectedValueOnce(new Error('AI request failed'));
      await user.click(screen.getByRole('button', { name: /Generate AI Summary/i }));
      await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('AI request failed'));

      document.body.removeChild(targetEl);
    });
  });

  describe('ReportButton & ReportModal', () => {
    it('opens modal, handles duplicate 409 error, and submits report successfully', async () => {
      const user = userEvent.setup();
      render(<ReportButton targetType="POLL" targetId="p1" />);

      await user.click(screen.getByRole('button', { name: 'Report poll' }));
      expect(screen.getByText('Report poll')).toBeInTheDocument();

      await user.click(screen.getByLabelText('Spam'));
      await user.type(screen.getByLabelText(/Additional details/i), 'Duplicate links');

      const err409 = new AxiosError('Conflict', 'ERR_BAD_REQUEST', undefined, undefined, {
        status: 409,
        statusText: 'Conflict',
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { error: { code: 'DUPLICATE_REPORT', message: 'You have already reported this content.' } },
      });
      mockSubmitReport.mockRejectedValueOnce(err409);

      await user.click(screen.getByRole('button', { name: 'Submit Report' }));
      await waitFor(() =>
        expect(screen.getByRole('alert')).toHaveTextContent('You have already reported this content.'),
      );

      mockSubmitReport.mockResolvedValueOnce({ id: 'r1' });
      await user.click(screen.getByRole('button', { name: 'Submit Report' }));
      await waitFor(() => expect(screen.getByText(/Report submitted/i)).toBeInTheDocument());
      await user.click(screen.getByRole('button', { name: 'Done' }));
    });
  });

  describe('NotificationBell & NotificationItemRow', () => {
    it('loads unread count, handles custom update event and 99+ boundary', async () => {
      mockGetUnreadCount.mockResolvedValueOnce(120);
      render(<NotificationBell />);

      await waitFor(() => expect(screen.getByText('99+')).toBeInTheDocument());

      act(() => {
        emitNotificationsUpdated(3);
      });
      expect(screen.getByText('3')).toBeInTheDocument();
    });

    it('formats relative time and invokes open, markRead, and remove actions', async () => {
      expect(formatRelativeTime('invalid')).toBe('invalid');
      expect(formatRelativeTime(new Date(Date.now() - 10_000).toISOString())).toBe('Just now');
      expect(formatRelativeTime(new Date(Date.now() - 120_000).toISOString())).toBe('2 minutes ago');
      expect(formatRelativeTime(new Date(Date.now() - 7_200_000).toISOString())).toBe('2 hours ago');
      expect(formatRelativeTime(new Date(Date.now() - 172_800_000).toISOString())).toBe('2 days ago');
      expect(formatRelativeTime('2024-01-01T00:00:00.000Z')).toBeTruthy();

      const onOpen = vi.fn();
      const onMarkRead = vi.fn();
      const onRemove = vi.fn();
      const user = userEvent.setup();

      const item = {
        id: 'n1',
        recipientId: 'u1',
        actorId: 'u2',
        pollId: 'p1',
        type: 'AI_READY' as const,
        content: 'AI summary is ready',
        isRead: false,
        createdAt: new Date().toISOString(),
      };

      render(
        <NotificationItemRow
          item={item}
          onOpen={onOpen}
          onMarkRead={onMarkRead}
          onRemove={onRemove}
        />,
      );

      await user.click(screen.getByText('AI summary is ready'));
      expect(onOpen).toHaveBeenCalledWith(item);

      await user.click(screen.getByRole('button', { name: 'Notification actions' }));
      await user.click(screen.getByRole('button', { name: 'Mark as read' }));
      expect(onMarkRead).toHaveBeenCalledWith('n1');

      await user.click(screen.getByRole('button', { name: 'Notification actions' }));
      await user.click(screen.getByRole('button', { name: 'Remove' }));
      expect(onRemove).toHaveBeenCalledWith('n1');
    });
  });

  describe('CommentSection & CommentItem', () => {
    it('renders verified voter, soft-deleted thread, posts root/reply, toggles upvote, and deletes comment', async () => {
      const commentTree: CommentNode[] = [
        {
          id: 'c1',
          content: 'PostgreSQL scales cleanly.',
          createdAt: new Date().toISOString(),
          isDeleted: false,
          author: { id: 'u1', username: 'alice', displayName: 'Alice' },
          optionTag: { id: 'o1', text: 'PostgreSQL' },
          voterBadge: { optionId: 'o1', optionText: 'PostgreSQL' },
          upvoteCount: 2,
          upvotedByMe: false,
          replies: [
            {
              id: 'c2',
              content: '[deleted]',
              createdAt: new Date().toISOString(),
              isDeleted: true,
              author: { id: 'u2', username: 'bob', displayName: 'Bob' },
              optionTag: null,
              voterBadge: null,
              upvoteCount: 0,
              upvotedByMe: false,
              replies: [],
            },
          ],
        },
      ];

      mockGetComments.mockResolvedValue(commentTree);
      mockToggleUpvote.mockResolvedValueOnce({ upvoteCount: 3, upvotedByMe: true });
      mockCreateComment.mockResolvedValue({ id: 'c3' });
      mockDeleteComment.mockResolvedValueOnce(undefined);

      const user = userEvent.setup();
      render(<CommentSection pollId="p1" options={POLL_OPTIONS} />);

      await waitFor(() => expect(screen.getByText('PostgreSQL scales cleanly.')).toBeInTheDocument());
      expect(screen.getByText('Verified Voter')).toBeInTheDocument();
      expect(screen.getByText('This comment has been deleted.')).toBeInTheDocument();

      // Upvote
      await user.click(screen.getByRole('button', { name: /Upvote comment/i }));
      await waitFor(() => expect(screen.getByText('3')).toBeInTheDocument());

      // Post root comment
      await user.type(screen.getByLabelText('Share your perspective'), 'New insight here');
      await user.selectOptions(screen.getByLabelText('Related option:'), 'o1');
      await user.click(screen.getByRole('button', { name: 'Post Comment' }));
      expect(mockCreateComment).toHaveBeenCalledWith(
        'p1',
        { content: 'New insight here', optionId: 'o1' },
        'tok-1',
      );

      // Reply inline
      await user.click(screen.getByRole('button', { name: 'Reply' }));
      await user.type(screen.getByLabelText('Replying to Alice'), 'Good point');
      await user.click(screen.getByRole('button', { name: 'Post Reply' }));
      expect(mockCreateComment).toHaveBeenCalledWith(
        'p1',
        { parentId: 'c1', content: 'Good point' },
        'tok-1',
      );

      // Delete comment via ConfirmDialog
      await user.click(screen.getByRole('button', { name: 'Delete' }));
      await user.click(screen.getByRole('button', { name: 'Delete Comment' }));
      expect(mockDeleteComment).toHaveBeenCalledWith('c1', 'tok-1');
    });
  });

  describe('FinalDecisionCard, EditPollModal & ConfirmDialog', () => {
    it('allows creator to record a final decision on closed poll and displays recorded decision', async () => {
      const onDecisionRecorded = vi.fn();
      mockRecordDecision.mockResolvedValueOnce({
        ...CLOSED_POLL_DETAIL,
        finalDecision: {
          optionId: 'o1',
          optionText: 'PostgreSQL',
          reason: 'Best long-term fit',
          decidedAt: '2026-06-15T12:00:00.000Z',
        },
      });

      const user = userEvent.setup();
      const { rerender } = render(
        <FinalDecisionCard
          poll={CLOSED_POLL_DETAIL}
          isCreator
          token="tok-1"
          onDecisionRecorded={onDecisionRecorded}
        />,
      );

      await user.selectOptions(screen.getByLabelText('Final Option *'), 'o1');
      await user.type(screen.getByLabelText('Decision Rationale *'), 'Best long-term fit');
      await user.click(screen.getByRole('button', { name: 'Record Final Decision' }));

      await waitFor(() => expect(onDecisionRecorded).toHaveBeenCalled());

      rerender(
        <FinalDecisionCard
          poll={{
            ...CLOSED_POLL_DETAIL,
            finalDecision: {
              optionId: 'o1',
              optionText: 'PostgreSQL',
              reason: 'Best long-term fit',
              decidedAt: '2026-06-15T12:00:00.000Z',
            },
          }}
          isCreator
          token="tok-1"
          onDecisionRecorded={onDecisionRecorded}
        />,
      );
      expect(screen.getByText('Official Outcome')).toBeInTheDocument();
      expect(screen.getByText('Best long-term fit')).toBeInTheDocument();
    });

    it('edits poll metadata, locks title when votes exist, and supports ConfirmDialog Escape', async () => {
      const onSaved = vi.fn();
      const onClose = vi.fn();
      mockUpdatePoll.mockResolvedValueOnce({ ...CLOSED_POLL_DETAIL, description: 'Updated context' });

      const user = userEvent.setup();
      render(
        <EditPollModal
          poll={{ ...POLL_SUMMARY, totalVotes: 3 }}
          token="tok-1"
          onClose={onClose}
          onSaved={onSaved}
        />,
      );

      expect(screen.getByLabelText('Poll Title')).toBeDisabled();

      // Submitting without changes shows validation error
      await user.click(screen.getByRole('button', { name: 'Save Changes' }));
      expect(screen.getByRole('alert')).toHaveTextContent(/No changes detected/i);

      await user.clear(screen.getByLabelText('Description'));
      await user.type(screen.getByLabelText('Description'), 'Updated context');
      await user.click(screen.getByRole('button', { name: 'Save Changes' }));

      await waitFor(() => expect(mockUpdatePoll).toHaveBeenCalled());
      expect(onSaved).toHaveBeenCalled();

      const onCancel = vi.fn();
      const onConfirm = vi.fn();
      render(
        <ConfirmDialog
          open
          title="Close poll?"
          description="Cannot be undone."
          confirmLabel="Confirm"
          variant="warning"
          error="Sample error"
          onConfirm={onConfirm}
          onCancel={onCancel}
        />,
      );
      expect(screen.getByRole('alert')).toHaveTextContent('Sample error');
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(onCancel).toHaveBeenCalled();
    });
  });
});
