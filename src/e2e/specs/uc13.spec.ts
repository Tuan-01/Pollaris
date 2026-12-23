import { expect, test } from '@playwright/test';
import {
  apiCreateComment,
  apiCreatePoll,
  apiCreateReport,
  apiLogin,
  apiRegisterFreshUser,
  attachSession,
  SEED_USERS,
  uniqueSuffix,
} from '../helpers/auth';

test.describe('UC13 — Admin Moderation Queue & RBAC', () => {
  test('[UC13-S01] Regular user visiting /admin/moderation receives 403 Administrators only', async ({
    page,
    request,
  }) => {
    const member = await apiRegisterFreshUser(request, 'uc13usr');
    await attachSession(page, member);
    await page.goto('/admin/moderation');

    await expect(
      page.getByRole('heading', { name: /403 – Administrators only/i }),
    ).toBeVisible();
  });

  test('[UC13-S02] Admin sees Moderation Dashboard with Pending and Resolved Today stats', async ({
    page,
    request,
  }) => {
    const admin = await apiLogin(request, SEED_USERS.admin.email, SEED_USERS.admin.password);
    await attachSession(page, admin);
    await page.goto('/admin/moderation');

    await expect(page.getByRole('heading', { name: 'Moderation Dashboard' })).toBeVisible();
    await expect(page.getByText('Pending Reports')).toBeVisible();
    await expect(page.getByText('Resolved Today (UTC)')).toBeVisible();
  });

  test('[UC13-S03] Admin filters moderation queue across Pending, Polls, Comments, Resolved, and Dismissed', async ({
    page,
    request,
  }) => {
    const author = await apiRegisterFreshUser(request, 'uc13f1');
    const reporter = await apiRegisterFreshUser(request, 'uc13f2');
    const poll = await apiCreatePoll(request, author.token, {
      title: `Moderation filter poll ${uniqueSuffix('mf')}?`,
    });
    const commentText = `Moderation filter comment ${uniqueSuffix('mc')}.`;
    const comment = await apiCreateComment(request, author.token, poll.id, commentText);
    await apiCreateReport(request, reporter.token, 'POLL', poll.id, 'SPAM');
    await apiCreateReport(request, reporter.token, 'COMMENT', comment.id, 'OFF_TOPIC');

    const admin = await apiLogin(request, SEED_USERS.admin.email, SEED_USERS.admin.password);
    await attachSession(page, admin);
    await page.goto('/admin/moderation');

    await page.getByRole('button', { name: 'Polls', exact: true }).click();
    await expect(page.getByText(poll.title)).toBeVisible();

    await page.getByRole('button', { name: 'Comments', exact: true }).click();
    await expect(page.getByText(commentText)).toBeVisible();

    await page.getByRole('button', { name: 'Resolved', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Resolved', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await page.getByRole('button', { name: 'Dismissed', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Dismissed', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  test('[UC13-S04] Admin dismisses a pending report', async ({ page, request }) => {
    const author = await apiRegisterFreshUser(request, 'uc13d1');
    const reporter = await apiRegisterFreshUser(request, 'uc13d2');
    const poll = await apiCreatePoll(request, author.token, {
      title: `Report to dismiss ${uniqueSuffix('dis')}?`,
    });
    await apiCreateReport(request, reporter.token, 'POLL', poll.id, 'OTHER');

    const admin = await apiLogin(request, SEED_USERS.admin.email, SEED_USERS.admin.password);
    await attachSession(page, admin);
    await page.goto('/admin/moderation');

    const row = page.locator('li', { hasText: poll.title });
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: 'Dismiss' }).click();

    await expect(page.getByText(/report\(s\) processed/i)).toBeVisible();
    await expect(page.locator('li', { hasText: poll.title })).toHaveCount(0);
  });

  test('[UC13-S05] Admin hides reported poll and it disappears from public feed', async ({
    page,
    request,
  }) => {
    const author = await apiRegisterFreshUser(request, 'uc13h1');
    const reporter = await apiRegisterFreshUser(request, 'uc13h2');
    const poll = await apiCreatePoll(request, author.token, {
      title: `Poll to hide ${uniqueSuffix('hid')}?`,
    });
    await apiCreateReport(request, reporter.token, 'POLL', poll.id, 'SPAM');

    const admin = await apiLogin(request, SEED_USERS.admin.email, SEED_USERS.admin.password);
    await attachSession(page, admin);
    await page.goto('/admin/moderation');

    const row = page.locator('li', { hasText: poll.title });
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: 'Hide Content' }).click();
    await expect(page.getByText(/report\(s\) processed/i)).toBeVisible();

    // Verify hidden poll no longer appears on public home feed search
    await page.goto('/');
    const search = page.getByLabel('Search public polls');
    await search.fill(poll.title);
    await search.press('Enter');
    await expect(page.getByText(/No polls match/i)).toBeVisible();
  });

  test('[UC13-S06] Admin removes reported content via confirmation dialog', async ({
    page,
    request,
  }) => {
    const author = await apiRegisterFreshUser(request, 'uc13rm1');
    const reporter = await apiRegisterFreshUser(request, 'uc13rm2');
    const poll = await apiCreatePoll(request, author.token, {
      title: `Poll to remove ${uniqueSuffix('rem')}?`,
    });
    await apiCreateReport(request, reporter.token, 'POLL', poll.id, 'HARASSMENT');

    const admin = await apiLogin(request, SEED_USERS.admin.email, SEED_USERS.admin.password);
    await attachSession(page, admin);
    await page.goto('/admin/moderation');

    page.once('dialog', async (dialog) => {
      expect(dialog.message()).toContain('Permanently remove');
      await dialog.accept();
    });

    const row = page.locator('li', { hasText: poll.title });
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: 'Remove' }).click();

    await expect(page.getByText(/report\(s\) processed/i)).toBeVisible();
    await expect(page.locator('li', { hasText: poll.title })).toHaveCount(0);
  });
});
