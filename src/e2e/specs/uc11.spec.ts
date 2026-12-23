import { expect, test } from '@playwright/test';
import {
  apiClosePoll,
  apiCreatePoll,
  apiLogin,
  apiRegisterFreshUser,
  attachSession,
  SEED_POLLS,
  SEED_USERS,
} from '../helpers/auth';

test.describe('UC11 — Record & Display Final Decision', () => {
  test('[UC11-S01] Decided poll a4 displays Final Decision separately from the vote leader', async ({
    page,
  }) => {
    await page.goto(`/polls/${SEED_POLLS.a4}`);

    await expect(page.getByRole('heading', { name: 'Final Decision' })).toBeVisible();
    await expect(page.getByText('Official Outcome')).toBeVisible();
    await expect(
      page.getByText('Vietnamese home-style restaurant').first(),
    ).toBeVisible();
    await expect(page.getByText(/could not seat eight people/i)).toBeVisible();
  });

  test('[UC11-S02] Creator records a final decision on a closed poll', async ({
    page,
    request,
  }) => {
    // Also verify seeded creator Bob sees the form on closed undecided poll a5
    const bob = await apiLogin(request, SEED_USERS.bob.email, SEED_USERS.bob.password);
    await attachSession(page, bob);
    await page.goto(`/polls/${SEED_POLLS.a5}`);
    await expect(page.getByRole('heading', { name: 'Record Final Decision' })).toBeVisible();

    // Perform write on an isolated closed poll so test runs stay repeatable
    const creator = await apiRegisterFreshUser(request, 'uc11cr');
    const poll = await apiCreatePoll(request, creator.token, {
      options: ['Venue North', 'Venue South'],
    });
    await apiClosePoll(request, creator.token, poll.id);

    await attachSession(page, creator);
    await page.goto(`/polls/${poll.id}`);

    await page.getByLabel('Final Option *').selectOption(poll.options[1].id);
    await page
      .getByLabel('Decision Rationale *')
      .fill('Venue South has better public transit access for everyone.');
    await page.getByRole('button', { name: 'Record Final Decision' }).click();

    await expect(page.getByText('Official Outcome')).toBeVisible();
    await expect(
      page.getByText('Venue South has better public transit access for everyone.'),
    ).toBeVisible();
  });

  test('[UC11-S03] Recorded final decision persists after full page reload', async ({
    page,
    request,
  }) => {
    const creator = await apiRegisterFreshUser(request, 'uc11rl');
    const poll = await apiCreatePoll(request, creator.token, {
      options: ['Plan A', 'Plan B'],
    });
    await apiClosePoll(request, creator.token, poll.id);

    await attachSession(page, creator);
    await page.goto(`/polls/${poll.id}`);
    await page.getByLabel('Final Option *').selectOption(poll.options[0].id);
    await page.getByLabel('Decision Rationale *').fill('Plan A fits our semester timeline.');
    await page.getByRole('button', { name: 'Record Final Decision' }).click();
    await expect(page.getByText('Official Outcome')).toBeVisible();

    await page.reload();
    await expect(page.getByText('Official Outcome')).toBeVisible();
    await expect(page.getByText('Plan A fits our semester timeline.')).toBeVisible();
  });

  test('[UC11-S04] Non-creator viewing closed undecided poll a5 does not see Record Final Decision form', async ({
    page,
    request,
  }) => {
    const nonCreator = await apiRegisterFreshUser(request, 'uc11nc');
    await attachSession(page, nonCreator);
    await page.goto(`/polls/${SEED_POLLS.a5}`);

    await expect(page.getByText(/This poll is closed/i)).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Record Final Decision' })).toHaveCount(0);
  });

  test('[UC11-S05] Creator viewing an open poll does not see Record Final Decision form', async ({
    page,
    request,
  }) => {
    const creator = await apiRegisterFreshUser(request, 'uc11op');
    const poll = await apiCreatePoll(request, creator.token);

    await attachSession(page, creator);
    await page.goto(`/polls/${poll.id}`);

    await expect(page.getByText('Voting Open')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Record Final Decision' })).toHaveCount(0);
  });
});
