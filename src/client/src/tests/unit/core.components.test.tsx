import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Navbar } from '@/components/Navbar';
import { AuthModal } from '@/components/AuthModal';
import { ResultChart } from '@/components/ResultChart';
import { CategoryFilter } from '@/components/explore/CategoryFilter';
import { ExplorePollCard } from '@/components/explore/ExplorePollCard';
import { ExploreSearch } from '@/components/explore/ExploreSearch';
import { FeedEmpty, FeedError, FeedSkeleton } from '@/components/explore/FeedStates';
import { LiveCommunityOpinion } from '@/components/explore/LiveCommunityOpinion';
import { ExploreSidebar } from '@/components/explore/ExploreSidebar';
import { ExploreView } from '@/components/explore/ExploreView';
import type { PollSummary } from '@/types/poll';

const mockUseAuth = vi.fn();
const mockPathname = vi.fn(() => '/');
const mockSearchParams = vi.fn(() => new URLSearchParams());
const mockListPolls = vi.fn();

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname(),
  useSearchParams: () => mockSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('@/lib/api/notifications', () => ({
  getUnreadCount: vi.fn().mockResolvedValue(2),
}));

vi.mock('@/lib/api/polls', () => ({
  listPolls: (...args: unknown[]) => mockListPolls(...args),
  addBookmark: vi.fn().mockResolvedValue(undefined),
  removeBookmark: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/lib/api/ai', () => ({
  generateAISummary: vi.fn().mockResolvedValue({
    status: 'OK',
    summary: 'Concise summary.',
    prosCons: [],
    sentimentScore: 0.5,
    missingInformation: [],
    basedOnComments: 3,
    cached: false,
    generatedAt: '2026-06-01T12:00:00.000Z',
  }),
}));

const SAMPLE_POLL: PollSummary = {
  id: '00000000-0000-4000-8000-0000000000a1',
  title: 'Which editor do you prefer?',
  description: 'Share your daily driver.',
  category: 'TECHNOLOGY',
  visibility: 'PUBLIC',
  status: 'ACTIVE',
  isOpen: true,
  deadline: '2026-12-30T12:00:00.000Z',
  createdAt: '2026-12-20T12:00:00.000Z',
  creator: { id: 'u1', username: 'alice' },
  options: [
    { id: 'o1', text: 'VS Code', order: 1 },
    { id: 'o2', text: 'Neovim', order: 2 },
  ],
  totalVotes: 5,
  commentCount: 3,
  results: {
    totalVotes: 5,
    options: [
      { optionId: 'o1', voteCount: 4, percentage: 80 },
      { optionId: 'o2', voteCount: 1, percentage: 20 },
    ],
  },
  isBookmarked: false,
  hasFinalDecision: false,
};

describe('Core & Explore Components (Unit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPathname.mockReturnValue('/');
    mockSearchParams.mockReturnValue(new URLSearchParams());
    mockUseAuth.mockReturnValue({
      token: null,
      user: null,
      authReady: true,
      isAuthModalOpen: false,
      openAuthModal: vi.fn(),
      closeAuthModal: vi.fn(),
      login: vi.fn().mockResolvedValue(undefined),
      register: vi.fn().mockResolvedValue(undefined),
      refreshUser: vi.fn().mockResolvedValue(null),
      signOut: vi.fn(),
      authLoading: false,
      authError: null,
      clearAuthError: vi.fn(),
    });
  });

  describe('Navbar', () => {
    it('renders guest links, opens mobile drawer, and closes on Escape (Normal)', async () => {
      const user = userEvent.setup();
      render(<Navbar />);

      expect(screen.getByRole('link', { name: 'Sign In' })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /Admin/i })).not.toBeInTheDocument();

      const menuBtn = screen.getByRole('button', { name: 'Open navigation menu' });
      await user.click(menuBtn);
      expect(screen.getByRole('dialog', { name: 'Mobile navigation' })).toBeInTheDocument();

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByRole('dialog', { name: 'Mobile navigation' })).not.toBeInTheDocument();
    });

    it('renders admin link, falls back to initials when avatar image fails, and signs out', async () => {
      const signOut = vi.fn();
      mockUseAuth.mockReturnValue({
        token: 'tok',
        user: {
          id: 'u-admin',
          username: 'admin_user',
          displayName: 'Admin Boss',
          avatarUrl: 'https://bad.example.com/404.png',
          role: 'ADMIN',
        },
        signOut,
      });

      const user = userEvent.setup();
      render(<Navbar />);

      expect(screen.getByRole('link', { name: /Admin/i })).toBeInTheDocument();
      const img = screen.getByAltText('Admin Boss');
      fireEvent.error(img);
      expect(screen.getByText('AD')).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Sign out' }));
      expect(signOut).toHaveBeenCalledTimes(1);
    });
  });

  describe('AuthModal', () => {
    it('switches tabs, validates mismatched passwords, shows server error, and closes on Escape (Normal & Error)', async () => {
      const closeAuthModal = vi.fn();
      const login = vi.fn().mockResolvedValue(undefined);
      const register = vi.fn().mockResolvedValue(undefined);
      const clearAuthError = vi.fn();

      mockUseAuth.mockReturnValue({
        isAuthModalOpen: true,
        closeAuthModal,
        login,
        register,
        authLoading: false,
        authError: 'Invalid email or password',
        clearAuthError,
      });

      const user = userEvent.setup();
      render(<AuthModal />);

      expect(screen.getByText('Invalid email or password')).toBeInTheDocument();

      await user.type(screen.getByLabelText('Email'), 'alice@example.com');
      await user.type(screen.getByLabelText('Password'), 'Password1');
      await user.click(screen.getByRole('button', { name: 'Show password' }));
      await user.click(screen.getAllByRole('button', { name: 'Sign In' })[1]);
      expect(login).toHaveBeenCalledWith('alice@example.com', 'Password1');

      // Switch to Register tab and trigger mismatch error
      await user.click(screen.getByRole('button', { name: 'Register' }));
      expect(clearAuthError).toHaveBeenCalled();

      await user.type(screen.getByLabelText('Username'), 'new_member');
      await user.type(screen.getByLabelText('Email'), 'new@example.com');
      await user.type(screen.getByLabelText(/^Password$/), 'Password123');
      await user.type(screen.getByLabelText('Confirm Password'), 'Different999');
      await user.click(screen.getByRole('button', { name: 'Create Account' }));

      expect(screen.getAllByText('Passwords do not match.').length).toBeGreaterThan(0);
      expect(register).not.toHaveBeenCalled();

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(closeAuthModal).toHaveBeenCalled();
    });
  });

  describe('ResultChart', () => {
    it('renders accessible poll results for 0 votes, multi-votes with myVote, and 100% (Normal & BVA)', () => {
      const options = [
        { id: 'o1', text: 'Option A', order: 1 },
        { id: 'o2', text: 'Option B', order: 2 },
      ];

      const { rerender } = render(
        <ResultChart
          options={options}
          results={{
            totalVotes: 0,
            options: [
              { optionId: 'o1', voteCount: 0, percentage: 0 },
              { optionId: 'o2', voteCount: 0, percentage: 0 },
            ],
          }}
          myVote={null}
        />,
      );
      expect(screen.getByText(/Option A: 0 votes, 0%/)).toBeInTheDocument();

      rerender(
        <ResultChart
          options={options}
          results={{
            totalVotes: 1,
            options: [
              { optionId: 'o1', voteCount: 1, percentage: 100 },
              { optionId: 'o2', voteCount: 0, percentage: 0 },
            ],
          }}
          myVote="o1"
        />,
      );
      expect(screen.getByText(/Option A: 1 vote, 100% \(your vote\)/)).toBeInTheDocument();
    });
  });

  describe('Explore UI Components (CategoryFilter, ExplorePollCard, ExploreSearch, FeedStates, LiveCommunityOpinion, ExploreSidebar, ExploreView)', () => {
    it('interacts with CategoryFilter, ExploreSearch, ExplorePollCard, FeedStates, and LiveCommunityOpinion', async () => {
      const user = userEvent.setup();
      const onCategory = vi.fn();
      render(<CategoryFilter value={null} onChange={onCategory} />);
      await user.click(screen.getByRole('button', { name: 'Technology' }));
      expect(onCategory).toHaveBeenCalledWith('TECHNOLOGY');

      const onSearch = vi.fn();
      render(<ExploreSearch value="init" onChange={onSearch} />);
      await user.click(screen.getByRole('button', { name: 'Clear search' }));
      expect(onSearch).toHaveBeenCalledWith('');

      const onToggleBookmark = vi.fn();
      render(
        <ExplorePollCard
          poll={SAMPLE_POLL}
          bookmarkPending={false}
          bookmarkError="Failed"
          onToggleBookmark={onToggleBookmark}
        />,
      );
      expect(screen.getByRole('alert')).toHaveTextContent('Failed');
      await user.click(screen.getByRole('button', { name: /Bookmark:/ }));
      expect(onToggleBookmark).toHaveBeenCalledWith(SAMPLE_POLL);

      const onClearSearch = vi.fn();
      const onReset = vi.fn();
      const onRetry = vi.fn();
      render(
        <>
          <FeedSkeleton />
          <FeedEmpty q="rust" hasCategory onClearSearch={onClearSearch} onReset={onReset} />
          <FeedError message="Timeout" onRetry={onRetry} />
          <LiveCommunityOpinion poll={SAMPLE_POLL} />
          <LiveCommunityOpinion poll={{ ...SAMPLE_POLL, results: null }} />
          <ExploreSidebar poll={SAMPLE_POLL} viewerKey="guest" />
        </>,
      );

      await user.click(screen.getByRole('button', { name: 'Clear search' }));
      expect(onClearSearch).toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: 'Reset all filters' }));
      expect(onReset).toHaveBeenCalled();
      await user.click(screen.getByRole('button', { name: 'Try again' }));
      expect(onRetry).toHaveBeenCalled();
      expect(screen.getByText('Results are currently hidden.')).toBeInTheDocument();
    });

    it('renders ExploreView with loaded polls and sort change', async () => {
      mockListPolls.mockResolvedValue({
        data: [SAMPLE_POLL],
        meta: { page: 1, pageSize: 8, total: 1, totalPages: 1 },
      });

      const user = userEvent.setup();
      render(<ExploreView />);

      await waitFor(() =>
        expect(screen.getAllByText('Which editor do you prefer?').length).toBeGreaterThan(0),
      );
      await user.selectOptions(screen.getByLabelText('Sort by'), 'top');
      expect(mockListPolls).toHaveBeenCalled();
    });
  });
});
