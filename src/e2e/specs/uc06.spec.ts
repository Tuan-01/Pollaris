import { expect, test } from '@playwright/test';
import {
  apiCreatePoll,
  apiRegisterFreshUser,
  attachSession,
  clearSession,
  SEED_POLLS,
  uniqueSuffix,
} from '../helpers/auth';

test.describe('UC06 — Cast Vote & Live Result Policies', () => {
  test('[UC06-S01] Member casts a valid vote and live results update immediately', async ({
    page,
    request,
  }) => {
    const creator = await apiRegisterFreshUser(request, 'uc06cr');
    const voter = await apiRegisterFreshUser(request, 'uc06vt');
    const poll = await apiCreatePoll(request, creator.token, {
      title: `Vote test poll ${uniqueSuffix('v1')}?`,
      options: ['Rust', 'Go'],
    });

    await attachSession(page, voter);
    await page.goto(`/polls/${poll.id}`);

    await page.getByLabel('Rust').check();
    await page.getByRole('button', { name: 'Submit Vote' }).click();

    await expect(page.getByText('Your vote has been recorded.')).toBeVisible();
    await expect(page.getByText('1 verified vote')).toBeVisible();
    await expect(page.getByText('Your vote', { exact: true }).first()).toBeVisible();
  });

  test('[UC06-S02] Submitting the same vote a second time is prevented', async ({
    page,
    request,
  }) => {
    const creator = await apiRegisterFreshUser(request, 'uc06d1');
    const voter = await apiRegisterFreshUser(request, 'uc06d2');
    const poll = await apiCreatePoll(request, creator.token, {
      options: ['React', 'Vue'],
    });

    await attachSession(page, voter);
    await page.goto(`/polls/${poll.id}`);

    await page.getByLabel('React').check();
    await page.getByRole('button', { name: 'Submit Vote' }).click();
    await expect(page.getByRole('button', { name: 'Vote Recorded' })).toBeDisabled();
  });

  test('[UC06-S03] AFTER_VOTE policy hides results before voting and unlocks them right after voting', async ({
    page,
    request,
  }) => {
    const voter = await apiRegisterFreshUser(request, 'uc06av');
    await attachSession(page, voter);
    await page.goto(`/polls/${SEED_POLLS.a3}`);

    await expect(page.getByText('Results Currently Hidden')).toBeVisible();
    await expect(page.getByText(/Cast your vote above to unlock/i)).toBeVisible();

    await page.getByLabel('Da Lat').check();
    await page.getByRole('button', { name: 'Submit Vote' }).click();

    await expect(page.getByText('Results Currently Hidden')).toHaveCount(0);
    await expect(page.getByText(/^\d+ verified votes?$/i)).toBeVisible();
  });

  test('[UC06-S04] AFTER_CLOSE poll a6 hides tallies for non-creator while voting is open', async ({
    page,
    request,
  }) => {
    const voter = await apiRegisterFreshUser(request, 'uc06ac');
    await attachSession(page, voter);
    await page.goto(`/polls/${SEED_POLLS.a6}`);

    await expect(page.getByText('Results Currently Hidden')).toBeVisible();
    await expect(page.getByText(/revealed automatically once this poll closes/i)).toBeVisible();
  });

  test('[UC06-S05] Closed poll a5 and expired poll a7 disable voting controls', async ({
    page,
    request,
  }) => {
    const voter = await apiRegisterFreshUser(request, 'uc06cl');
    await attachSession(page, voter);

    for (const pollId of [SEED_POLLS.a5, SEED_POLLS.a7]) {
      await page.goto(`/polls/${pollId}`);
      await expect(page.getByText(/This poll is closed/i)).toBeVisible();
      await expect(page.locator('input[type="radio"]').first()).toBeDisabled();
    }
  });

  test('[UC06-S06] Guest selecting an option and clicking Submit Vote opens AuthModal', async ({
    page,
  }) => {
    await clearSession(page);
    await page.goto(`/polls/${SEED_POLLS.a1}`);

    await page.getByLabel('TypeScript').check();
    await page.getByRole('button', { name: 'Submit Vote' }).click();

    await expect(
      page.getByRole('dialog', { name: /Sign In to Pollaris/i }),
    ).toBeVisible();
  });
});
