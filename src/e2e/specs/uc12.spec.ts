import { expect, test } from '@playwright/test';
import {
  apiCreateComment,
  apiCreatePoll,
  apiRegisterFreshUser,
  attachSession,
  clearSession,
  SEED_POLLS,
  uniqueSuffix,
} from '../helpers/auth';

test.describe('UC12 — Report Violating Content', () => {
  test('[UC12-S01] Member reports a poll via ReportModal successfully', async ({
    page,
    request,
  }) => {
    const creator = await apiRegisterFreshUser(request, 'uc12p1');
    const reporter = await apiRegisterFreshUser(request, 'uc12p2');
    const poll = await apiCreatePoll(request, creator.token);

    await attachSession(page, reporter);
    await page.goto(`/polls/${poll.id}`);

    await page.getByRole('button', { name: 'Report poll' }).click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Spam').check();
    await dialog.getByLabel(/Additional details/i).fill('Promotional spam content.');
    await dialog.getByRole('button', { name: 'Submit Report' }).click();

    await expect(dialog.getByText(/Report submitted/i)).toBeVisible();
    await dialog.getByRole('button', { name: 'Done' }).click();
    await expect(dialog).toBeHidden();
  });

  test('[UC12-S02] Member reports a comment successfully', async ({ page, request }) => {
    const author = await apiRegisterFreshUser(request, 'uc12c1');
    const reporter = await apiRegisterFreshUser(request, 'uc12c2');
    const poll = await apiCreatePoll(request, author.token);
    const commentText = `Reportable comment ${uniqueSuffix('rc')}.`;
    await apiCreateComment(request, author.token, poll.id, commentText);

    await attachSession(page, reporter);
    await page.goto(`/polls/${poll.id}`);

    const card = page.locator('article', { hasText: commentText });
    await card.getByRole('button', { name: 'Report comment' }).click();
    const dialog = page.locator('dialog[open]');
    await dialog.getByLabel('Off-topic').check();
    await dialog.getByRole('button', { name: 'Submit Report' }).click();

    await expect(dialog.getByText(/Report submitted/i)).toBeVisible();
  });

  test('[UC12-S03] Reporting the same target twice shows duplicate report 409 error', async ({
    page,
    request,
  }) => {
    const creator = await apiRegisterFreshUser(request, 'uc12d1');
    const reporter = await apiRegisterFreshUser(request, 'uc12d2');
    const poll = await apiCreatePoll(request, creator.token);

    await attachSession(page, reporter);
    await page.goto(`/polls/${poll.id}`);

    // First report succeeds
    await page.getByRole('button', { name: 'Report poll' }).click();
    let dialog = page.locator('dialog[open]');
    await dialog.getByLabel('Spam').check();
    await dialog.getByRole('button', { name: 'Submit Report' }).click();
    await expect(dialog.getByText(/Report submitted/i)).toBeVisible();
    await dialog.getByRole('button', { name: 'Done' }).click();

    // Second report on same poll shows duplicate error
    await page.getByRole('button', { name: 'Report poll' }).click();
    dialog = page.locator('dialog[open]');
    await dialog.getByLabel('Harassment').check();
    await dialog.getByRole('button', { name: 'Submit Report' }).click();
    await expect(dialog.getByRole('alert')).toContainText(/already reported/i);
  });

  test('[UC12-S04] Guest clicking Report opens AuthModal', async ({ page }) => {
    await clearSession(page);
    await page.goto(`/polls/${SEED_POLLS.a1}`);

    await page.getByRole('button', { name: 'Report poll' }).click();
    await expect(
      page.getByRole('dialog', { name: /Sign In to Pollaris/i }),
    ).toBeVisible();
  });

  test('[UC12-S05] Canceling ReportModal via Cancel button and Escape closes dialog cleanly', async ({
    page,
    request,
  }) => {
    const member = await apiRegisterFreshUser(request, 'uc12can');
    await attachSession(page, member);
    await page.goto(`/polls/${SEED_POLLS.a1}`);

    await page.getByRole('button', { name: 'Report poll' }).click();
    const dialog = page.locator('dialog[open]');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();

    await page.getByRole('button', { name: 'Report poll' }).click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });
});
