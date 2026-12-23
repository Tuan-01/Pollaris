import { expect, test } from '@playwright/test';
import {
  API_URL,
  apiCreatePoll,
  apiRegisterFreshUser,
  attachSession,
  clearSession,
  SEED_POLLS,
  uniqueSuffix,
} from '../helpers/auth';

test.describe('UC04 — My Polls Management Dashboard', () => {
  test('[UC04-S01] Guest visiting /my-polls sees friendly sign-in prompt (no 404)', async ({
    page,
  }) => {
    await clearSession(page);
    await page.goto('/my-polls');

    await expect(
      page.getByRole('heading', { name: 'Sign in to manage your polls' }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Go to Login Page' })).toBeVisible();
  });

  test('[UC04-S02] Member navigates to /my-polls from Navbar and filters All/Active/Closed/Bookmarked tabs', async ({
    page,
    request,
  }) => {
    const member = await apiRegisterFreshUser(request, 'uc04tabs');
    const created = await apiCreatePoll(request, member.token, {
      title: `My open poll ${uniqueSuffix('tab')}?`,
      visibility: 'UNLISTED',
    });
    await request.post(`${API_URL}/api/polls/${SEED_POLLS.a1}/bookmark`, {
      headers: { Authorization: `Bearer ${member.token}` },
    });

    await attachSession(page, member);
    await page.goto('/');
    await page.getByRole('navigation', { name: 'Primary navigation' }).getByRole('link', { name: 'My Polls' }).click();
    await expect(page).toHaveURL(/\/my-polls$/);

    await expect(page.getByText(created.title)).toBeVisible();
    await expect(page.getByText('Unlisted', { exact: true })).toBeVisible();

    await page.getByRole('tab', { name: /^Active/i }).click();
    await expect(page.getByText(created.title)).toBeVisible();

    await page.getByRole('tab', { name: /^Closed/i }).click();
    await expect(page.getByText('No closed polls yet')).toBeVisible();

    await page.getByRole('tab', { name: /^Bookmarked/i }).click();
    await expect(
      page.getByText('Which language should I learn first for a backend job?'),
    ).toBeVisible();
  });

  test('[UC04-S03] Member edits poll metadata via EditPollModal while options remain locked', async ({
    page,
    request,
  }) => {
    const member = await apiRegisterFreshUser(request, 'uc04edit');
    const created = await apiCreatePoll(request, member.token, {
      title: `Editable poll ${uniqueSuffix('ed')}?`,
    });

    await attachSession(page, member);
    await page.goto('/my-polls');

    const card = page.locator('article', { hasText: created.title });
    await card.getByRole('button', { name: 'Edit' }).click();

    const dialog = page.getByRole('dialog', { name: 'Edit Poll Details' });
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByText('Poll options are locked to preserve voting integrity.'),
    ).toBeVisible();

    const newTitle = `Updated poll title ${uniqueSuffix('upd')}?`;
    await dialog.getByLabel('Poll Title').fill(newTitle);
    await dialog.getByRole('button', { name: 'Save Changes' }).click();

    await expect(dialog).toBeHidden();
    await expect(page.locator('article', { hasText: newTitle })).toBeVisible();
  });

  test('[UC04-S04] Member closes an active poll early via ConfirmDialog', async ({
    page,
    request,
  }) => {
    const member = await apiRegisterFreshUser(request, 'uc04cls');
    const created = await apiCreatePoll(request, member.token, {
      title: `Close early poll ${uniqueSuffix('cl')}?`,
    });

    await attachSession(page, member);
    await page.goto('/my-polls');

    const card = page.locator('article', { hasText: created.title });
    await card.getByRole('button', { name: 'Close Early' }).click();

    const dialog = page.getByRole('dialog', { name: 'Close poll early?' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Close Poll' }).click();

    await expect(dialog).toBeHidden();
    await expect(page.getByText(/Voting is now locked/i)).toBeVisible();

    await page.getByRole('tab', { name: /^Closed/i }).click();
    await expect(page.getByText(created.title)).toBeVisible();
  });

  test('[UC04-S05] Member permanently deletes an owned poll via ConfirmDialog', async ({
    page,
    request,
  }) => {
    const member = await apiRegisterFreshUser(request, 'uc04del');
    const created = await apiCreatePoll(request, member.token, {
      title: `Deletable poll ${uniqueSuffix('dl')}?`,
    });

    await attachSession(page, member);
    await page.goto('/my-polls');

    const card = page.locator('article', { hasText: created.title });
    await card.getByRole('button', { name: 'Delete' }).click();

    const dialog = page.getByRole('dialog', { name: 'Delete poll permanently?' });
    await expect(dialog.getByText(/cannot be undone/i)).toBeVisible();
    await dialog.getByRole('button', { name: 'Delete Permanently' }).click();

    await expect(dialog).toBeHidden();
    await expect(page.locator('article', { hasText: created.title })).toHaveCount(0);
  });

  test('[UC04-S06] Member removes a saved poll from Bookmarked tab', async ({ page, request }) => {
    const member = await apiRegisterFreshUser(request, 'uc04ubm');
    await request.post(`${API_URL}/api/polls/${SEED_POLLS.a2}/bookmark`, {
      headers: { Authorization: `Bearer ${member.token}` },
    });

    await attachSession(page, member);
    await page.goto('/my-polls');
    await page.getByRole('tab', { name: /^Bookmarked/i }).click();

    const card = page.locator('article', {
      hasText: 'Which laptop should I buy for university?',
    });
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'Remove Bookmark' }).click();
    await expect(card).toHaveCount(0);
  });
});
