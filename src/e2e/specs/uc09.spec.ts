import { expect, test } from '@playwright/test';
import {
  apiCastVote,
  apiCreateComment,
  apiCreatePoll,
  apiRegisterFreshUser,
  attachSession,
  uniqueSuffix,
} from '../helpers/auth';

test.describe('UC09 — Threaded Discussion, Verified Voter, Upvote & Soft Delete', () => {
  test('[UC09-S01] Member posts a root comment with an option tag', async ({ page, request }) => {
    const member = await apiRegisterFreshUser(request, 'uc09c1');
    const poll = await apiCreatePoll(request, member.token, {
      options: ['Postgres', 'SQLite'],
    });

    await attachSession(page, member);
    await page.goto(`/polls/${poll.id}`);

    const text = `Root comment ${uniqueSuffix('cmt')} explaining Postgres benefits.`;
    await page.getByLabel('Share your perspective').fill(text);
    await page.getByLabel('Related option:').selectOption(poll.options[0].id);
    await page.getByRole('button', { name: 'Post Comment' }).click();

    const commentCard = page.locator('article', { hasText: text });
    await expect(commentCard).toBeVisible();
    await expect(commentCard.getByText('Postgres', { exact: true })).toBeVisible();
  });

  test('[UC09-S02] Verified Voter badge appears on comments by users who voted', async ({
    page,
    request,
  }) => {
    const creator = await apiRegisterFreshUser(request, 'uc09v1');
    const voter = await apiRegisterFreshUser(request, 'uc09v2');
    const poll = await apiCreatePoll(request, creator.token, {
      options: ['Option A', 'Option B'],
    });
    await apiCastVote(request, voter.token, poll.id, poll.options[0].id);

    await attachSession(page, voter);
    await page.goto(`/polls/${poll.id}`);

    const text = `Verified voter reasoning ${uniqueSuffix('vv')}.`;
    await page.getByLabel('Share your perspective').fill(text);
    await page.getByRole('button', { name: 'Post Comment' }).click();

    const commentCard = page.locator('article', { hasText: text });
    await expect(commentCard.getByText('Verified Voter', { exact: true })).toBeVisible();
  });

  test('[UC09-S03] Member posts a nested reply to an existing comment', async ({
    page,
    request,
  }) => {
    const author = await apiRegisterFreshUser(request, 'uc09r1');
    const replier = await apiRegisterFreshUser(request, 'uc09r2');
    const poll = await apiCreatePoll(request, author.token);
    const rootText = `Parent discussion point ${uniqueSuffix('p')}.`;
    await apiCreateComment(request, author.token, poll.id, rootText);

    await attachSession(page, replier);
    await page.goto(`/polls/${poll.id}`);

    const parentCard = page.locator('article', { hasText: rootText });
    await parentCard.getByRole('button', { name: 'Reply' }).click();

    const replyText = `Nested reply insight ${uniqueSuffix('r')}.`;
    await parentCard.getByPlaceholder('Write your reply...').fill(replyText);
    await parentCard.getByRole('button', { name: 'Post Reply' }).click();

    await expect(page.locator('article', { hasText: replyText })).toBeVisible();
  });

  test('[UC09-S04] Member toggles comment upvote on and off updating count', async ({
    page,
    request,
  }) => {
    const author = await apiRegisterFreshUser(request, 'uc09u1');
    const upvoter = await apiRegisterFreshUser(request, 'uc09u2');
    const poll = await apiCreatePoll(request, author.token);
    const rootText = `Helpful comment to upvote ${uniqueSuffix('up')}.`;
    await apiCreateComment(request, author.token, poll.id, rootText);

    await attachSession(page, upvoter);
    await page.goto(`/polls/${poll.id}`);

    const card = page.locator('article', { hasText: rootText });
    const upvoteBtn = card.getByRole('button', { name: /upvote/i });
    await expect(upvoteBtn).toHaveAttribute('aria-pressed', 'false');

    await upvoteBtn.click();
    await expect(upvoteBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(upvoteBtn).toContainText('1');

    await upvoteBtn.click();
    await expect(upvoteBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(upvoteBtn).toContainText('0');
  });

  test('[UC09-S05] Profanity filter rejects abusive comment and empty input disables submit', async ({
    page,
    request,
  }) => {
    const member = await apiRegisterFreshUser(request, 'uc09pf');
    const poll = await apiCreatePoll(request, member.token);

    await attachSession(page, member);
    await page.goto(`/polls/${poll.id}`);

    await expect(page.getByRole('button', { name: 'Post Comment' })).toBeDisabled();

    await page.getByLabel('Share your perspective').fill('This comment contains bullshit language');
    await page.getByRole('button', { name: 'Post Comment' }).click();

    await expect(page.getByText(/inappropriate language/i)).toBeVisible();
  });

  test('[UC09-S06] Soft-deleting parent comment displays placeholder while keeping child reply visible', async ({
    page,
    request,
  }) => {
    const author = await apiRegisterFreshUser(request, 'uc09d1');
    const replier = await apiRegisterFreshUser(request, 'uc09d2');
    const poll = await apiCreatePoll(request, author.token);
    const rootText = `Parent to soft delete ${uniqueSuffix('sd')}.`;
    await apiCreateComment(request, author.token, poll.id, rootText);

    // Replier adds child reply via UI
    await attachSession(page, replier);
    await page.goto(`/polls/${poll.id}`);
    const parentCard = page.locator('article', { hasText: rootText });
    await parentCard.getByRole('button', { name: 'Reply' }).click();
    const replyText = `Child reply must survive ${uniqueSuffix('ch')}.`;
    await parentCard.getByPlaceholder('Write your reply...').fill(replyText);
    await parentCard.getByRole('button', { name: 'Post Reply' }).click();
    await expect(page.locator('article', { hasText: replyText })).toBeVisible();

    // Author deletes parent comment
    await attachSession(page, author);
    await page.goto(`/polls/${poll.id}`);
    const authorParent = page.locator('article', { hasText: rootText });
    await authorParent.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('button', { name: 'Delete Comment' }).click();

    await expect(page.getByText('This comment has been deleted.')).toBeVisible();
    await expect(page.locator('article', { hasText: replyText })).toBeVisible();
  });
});
