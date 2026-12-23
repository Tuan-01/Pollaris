import { expect, test } from '@playwright/test';
import {
  apiCastVote,
  apiCreateComment,
  apiCreatePoll,
  apiRegisterFreshUser,
  attachSession,
  uniqueSuffix,
} from '../helpers/auth';

test.describe('UC05 — Notification Center & Bell Badge', () => {
  test('[UC05-S01] Real vote and comment generate notifications and display Navbar bell badge', async ({
    page,
    request,
  }) => {
    const owner = await apiRegisterFreshUser(request, 'uc05own');
    const actor = await apiRegisterFreshUser(request, 'uc05act');
    const poll = await apiCreatePoll(request, owner.token, {
      title: `Notification trigger poll ${uniqueSuffix('n1')}?`,
    });

    await apiCastVote(request, actor.token, poll.id, poll.options[0].id);
    await apiCreateComment(request, actor.token, poll.id, 'Thoughtful comment for notification.');

    await attachSession(page, owner);
    await page.goto('/');

    const bell = page.getByRole('link', { name: /Notifications, 2 unread/i });
    await expect(bell).toBeVisible();
    await bell.click();

    await expect(page).toHaveURL(/\/notifications$/);
    await expect(page.getByText(/voted in your poll/i)).toBeVisible();
    await expect(page.getByText(/commented on your poll/i)).toBeVisible();
  });

  test('[UC05-S02] Notifications page filters by Unread, Polls, and Comments tabs', async ({
    page,
    request,
  }) => {
    const owner = await apiRegisterFreshUser(request, 'uc05flt');
    const actor = await apiRegisterFreshUser(request, 'uc05fa');
    const poll = await apiCreatePoll(request, owner.token, {
      title: `Filter notif poll ${uniqueSuffix('n2')}?`,
    });
    await apiCastVote(request, actor.token, poll.id, poll.options[0].id);
    await apiCreateComment(request, actor.token, poll.id, 'Comment filter check.');

    await attachSession(page, owner);
    await page.goto('/notifications');

    await page.getByRole('button', { name: /^Polls$/i }).click();
    await expect(page.getByText(/voted in your poll/i)).toBeVisible();
    await expect(page.getByText(/commented on your poll/i)).toHaveCount(0);

    await page.getByRole('button', { name: /^Comments$/i }).click();
    await expect(page.getByText(/commented on your poll/i)).toBeVisible();
    await expect(page.getByText(/voted in your poll/i)).toHaveCount(0);

    await page.getByRole('button', { name: /^Unread/i }).click();
    await expect(page.getByText(/voted in your poll/i)).toBeVisible();
  });

  test('[UC05-S03] Marking a single notification as read decrements unread count', async ({
    page,
    request,
  }) => {
    const owner = await apiRegisterFreshUser(request, 'uc05mr');
    const actor = await apiRegisterFreshUser(request, 'uc05mra');
    const poll = await apiCreatePoll(request, owner.token);
    await apiCastVote(request, actor.token, poll.id, poll.options[0].id);
    await apiCreateComment(request, actor.token, poll.id, 'Second notification item.');

    await attachSession(page, owner);
    await page.goto('/notifications');
    await expect(page.getByText('2 unread')).toBeVisible();

    await page.locator('button[aria-label="Notification actions"]').first().click();
    await page.locator('button', { hasText: 'Mark as read' }).click();

    await expect(page.getByText('1 unread')).toBeVisible();
  });

  test('[UC05-S04] Mark all as read clears unread count and Unread tab empty state', async ({
    page,
    request,
  }) => {
    const owner = await apiRegisterFreshUser(request, 'uc05ma');
    const actor = await apiRegisterFreshUser(request, 'uc05maa');
    const poll = await apiCreatePoll(request, owner.token);
    await apiCastVote(request, actor.token, poll.id, poll.options[0].id);

    await attachSession(page, owner);
    await page.goto('/notifications');
    await expect(page.getByText('1 unread')).toBeVisible();

    await page.getByRole('button', { name: 'Mark all as read' }).click();
    await expect(page.getByRole('button', { name: 'Mark all as read' })).toBeDisabled();

    await page.getByRole('button', { name: /^Unread/i }).click();
    await expect(page.getByText("You're all caught up!")).toBeVisible();
  });

  test('[UC05-S05] Removing a notification deletes it from the list', async ({ page, request }) => {
    const owner = await apiRegisterFreshUser(request, 'uc05rm');
    const actor = await apiRegisterFreshUser(request, 'uc05rma');
    const poll = await apiCreatePoll(request, owner.token);
    await apiCastVote(request, actor.token, poll.id, poll.options[0].id);

    await attachSession(page, owner);
    await page.goto('/notifications');
    await expect(page.getByText(/voted in your poll/i)).toBeVisible();

    await page.locator('button[aria-label="Notification actions"]').first().click();
    await page.locator('button', { hasText: 'Remove' }).click();

    await expect(page.getByText('No notifications yet')).toBeVisible();
  });

  test('[UC05-S06] Clicking a notification navigates directly to the linked poll', async ({
    page,
    request,
  }) => {
    const owner = await apiRegisterFreshUser(request, 'uc05nav');
    const actor = await apiRegisterFreshUser(request, 'uc05nava');
    const poll = await apiCreatePoll(request, owner.token, {
      title: `Linked poll ${uniqueSuffix('lnk')}?`,
    });
    await apiCastVote(request, actor.token, poll.id, poll.options[0].id);

    await attachSession(page, owner);
    await page.goto('/notifications');
    await page.getByText(/voted in your poll/i).click();

    await expect(page).toHaveURL(new RegExp(`/polls/${poll.id}$`));
    await expect(page.getByRole('heading', { name: poll.title })).toBeVisible();
  });
});
