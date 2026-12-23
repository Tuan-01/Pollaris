import { expect, test } from '@playwright/test';
import {
  apiCastVote,
  apiClosePoll,
  apiCreatePoll,
  apiRegisterFreshUser,
  attachSession,
  uniqueSuffix,
} from '../helpers/auth';

test.describe('UC08 — Change Vote (Atomic Ballot Update)', () => {
  test('[UC08-S01] Voter changes vote from Option A to Option B without increasing total voter count', async ({
    page,
    request,
  }) => {
    const creator = await apiRegisterFreshUser(request, 'uc08cr');
    const voter = await apiRegisterFreshUser(request, 'uc08vt');
    const poll = await apiCreatePoll(request, creator.token, {
      title: `Change vote poll ${uniqueSuffix('cv1')}?`,
      options: ['Coffee', 'Tea'],
    });

    await attachSession(page, voter);
    await page.goto(`/polls/${poll.id}`);

    // Initial vote for Coffee
    await page.getByLabel('Coffee').check();
    await page.getByRole('button', { name: 'Submit Vote' }).click();
    await expect(page.getByText('1 verified vote')).toBeVisible();

    // Change vote to Tea
    await page.getByLabel('Tea').check();
    await page.getByRole('button', { name: 'Change Vote' }).click();

    await expect(
      page.getByText('Your vote has been updated. Total voter count remains unchanged.'),
    ).toBeVisible();
    await expect(page.getByText('1 verified vote')).toBeVisible();
    await expect(page.getByText(/You voted for Tea/i)).toBeVisible();
  });

  test('[UC08-S02] Changed vote persists after full page reload', async ({ page, request }) => {
    const creator = await apiRegisterFreshUser(request, 'uc08r1');
    const voter = await apiRegisterFreshUser(request, 'uc08r2');
    const poll = await apiCreatePoll(request, creator.token, {
      options: ['Morning', 'Evening'],
    });
    await apiCastVote(request, voter.token, poll.id, poll.options[0].id);

    await attachSession(page, voter);
    await page.goto(`/polls/${poll.id}`);
    await page.getByLabel('Evening').check();
    await page.getByRole('button', { name: 'Change Vote' }).click();
    await expect(page.getByText(/Your vote has been updated/i)).toBeVisible();

    await page.reload();
    await expect(page.getByLabel('Evening')).toBeChecked();
    await expect(page.getByText(/You voted for Evening/i)).toBeVisible();
  });

  test('[UC08-S03] Selecting the already voted option keeps Vote Recorded button disabled', async ({
    page,
    request,
  }) => {
    const creator = await apiRegisterFreshUser(request, 'uc08s1');
    const voter = await apiRegisterFreshUser(request, 'uc08s2');
    const poll = await apiCreatePoll(request, creator.token, {
      options: ['Option One', 'Option Two'],
    });
    await apiCastVote(request, voter.token, poll.id, poll.options[0].id);

    await attachSession(page, voter);
    await page.goto(`/polls/${poll.id}`);

    await page.getByLabel('Option Two').check();
    await expect(page.getByRole('button', { name: 'Change Vote' })).toBeEnabled();

    await page.getByLabel('Option One').check();
    await expect(page.getByRole('button', { name: 'Vote Recorded' })).toBeDisabled();
  });

  test('[UC08-S04] Switching accounts resets selected radio option (B003 regression)', async ({
    page,
    request,
  }) => {
    const creator = await apiRegisterFreshUser(request, 'uc08b1');
    const voterA = await apiRegisterFreshUser(request, 'uc08b2');
    const voterB = await apiRegisterFreshUser(request, 'uc08b3');
    const poll = await apiCreatePoll(request, creator.token, {
      options: ['Red', 'Blue'],
    });
    await apiCastVote(request, voterA.token, poll.id, poll.options[0].id);

    await attachSession(page, voterA);
    await page.goto(`/polls/${poll.id}`);
    await expect(page.getByLabel('Red')).toBeChecked();

    // Switch to voterB who has not voted yet -> neither radio should remain checked
    await attachSession(page, voterB);
    await page.goto(`/polls/${poll.id}`);
    await expect(page.getByLabel('Red')).not.toBeChecked();
    await expect(page.getByLabel('Blue')).not.toBeChecked();
  });

  test('[UC08-S05] Closed poll disables changing an existing vote', async ({ page, request }) => {
    const creator = await apiRegisterFreshUser(request, 'uc08c1');
    const voter = await apiRegisterFreshUser(request, 'uc08c2');
    const poll = await apiCreatePoll(request, creator.token, {
      options: ['Stay', 'Switch'],
    });
    await apiCastVote(request, voter.token, poll.id, poll.options[0].id);
    await apiClosePoll(request, creator.token, poll.id);

    await attachSession(page, voter);
    await page.goto(`/polls/${poll.id}`);

    await expect(page.getByText(/This poll is closed/i)).toBeVisible();
    await expect(page.getByLabel('Switch')).toBeDisabled();
  });
});
