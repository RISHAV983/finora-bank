import { test, expect } from '@playwright/test';
import { signIn, installRuntimeErrorGuards } from './helpers';

test('real UI supports dashboard navigation, transaction search, and key workflows', async ({
  page,
}) => {
  const failures = [];
  await installRuntimeErrorGuards(page, failures);
  await signIn(page);

  await expect(page.getByText('Available to spend')).toBeVisible();
  await page.getByRole('navigation').getByRole('link', { name: 'Activity' }).click();
  await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible();
  await page.locator('.filters').getByPlaceholder('Search transactions…').fill('FreshMart');
  await expect(page.getByRole('cell', { name: /FreshMart Groceries/ })).toBeVisible();
  await expect(page.getByText('Salary Deposit')).toHaveCount(0);

  await page.getByRole('link', { name: 'Transfer', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Transfer money' })).toBeVisible();
  await page.getByLabel('Amount').fill('-1');
  await page.getByRole('button', { name: /review transfer/i }).click();
  await expect(page.getByRole('alert')).toContainText('valid amount');
  await page.getByLabel('Amount').fill('12.50');
  await page.getByRole('button', { name: /review transfer/i }).click();
  await expect(page.getByRole('heading', { name: 'Review transfer' })).toBeVisible();
  await page.getByRole('button', { name: /confirm demo transfer/i }).click();
  await expect(page.getByRole('heading', { name: '$12.50 sent to Ava Johnson' })).toBeVisible();
  await expect(page.getByText('No money moved.')).toBeVisible();

  await page.getByRole('button', { name: 'Ask Finora', exact: true }).click();
  const chat = page.getByRole('region', { name: 'Ask Finora' });
  await expect(chat).toBeVisible();
  // Wait for the reply stream to end (finished or failed) before checking for failures.
  const streamEnded = new Promise((resolve) => {
    const ended = (request) => request.url().includes('/api/chat/stream') && resolve();
    page.on('requestfinished', ended);
    page.on('requestfailed', ended);
  });
  await page.getByRole('button', { name: 'What is my current balance?' }).click();
  await expect(
    page.getByText(/TEST PROVIDER \(not AI\): The fictional demo total balance is \$37,328\.05/i),
  ).toBeVisible();
  await streamEnded;

  // The local dev proxy sometimes reports the reply stream as "aborted" when the server closes
  // it, after every event (including "done") has arrived. The reply is then complete and
  // unchanged, so only that exact case is let through; a reply the user sees cut off still fails.
  const replyComplete =
    (await chat.getByText(/\(Reply (interrupted|stopped)\.\)/).count()) === 0 &&
    (await chat.locator('.bubble-error').count()) === 0;
  const unexpected = failures.filter(
    (failure) =>
      !(
        replyComplete &&
        failure ===
          'Failed API request: POST http://127.0.0.1:5173/api/chat/stream (net::ERR_ABORTED)'
      ),
  );
  expect(unexpected, unexpected.join('\n')).toEqual([]);
});

test('beneficiary add/edit and card freeze controls work in the actual UI', async ({ page }) => {
  await signIn(page);
  await page.getByRole('link', { name: 'Beneficiaries' }).click();
  await page.getByRole('button', { name: /add beneficiary/i }).click();
  await page.getByLabel('Recipient name').fill('Taylor Demo');
  await page.getByLabel('Bank name').fill('Example Demo Bank');
  await page.getByLabel('Last four digits of demo account').fill('1234');
  await page.getByRole('button', { name: 'Save demo details' }).click();
  await expect(page.getByRole('heading', { name: 'Taylor Demo' })).toBeVisible();

  // Edit lives in the card's ⋯ menu.
  await page.getByRole('button', { name: 'More actions for Taylor Demo' }).click();
  await page.getByRole('button', { name: 'Edit details' }).click();
  await page.getByLabel('Recipient name').fill('Taylor Edited');
  await page.getByRole('button', { name: 'Save demo details' }).click();
  await expect(page.getByRole('heading', { name: 'Taylor Edited' })).toBeVisible();

  await page.getByRole('link', { name: 'Cards' }).click();
  const firstCard = page.locator('.card-management').first();
  await firstCard.getByRole('button', { name: /freeze demo card/i }).click();
  await expect(firstCard.getByRole('button', { name: /unfreeze demo card/i })).toBeVisible();
});

test('visitors land on the public home page and enter the demo from it', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Clarity for every financial decision' }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Banking beyond numbers' })).toBeVisible();
  await page.getByRole('button', { name: /explore the demo/i }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('heading', { name: 'Your financial snapshot' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Security status' })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Banking solutions tailor-made for you' }),
  ).toHaveCount(0);
});

test('a question asked on the landing page reaches the assistant after sign-in', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'How can I block my card?' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in to Finora' })).toBeVisible();
  await expect(page.getByText(/to chat with ask finora/i)).toBeVisible();
  await page.getByRole('button', { name: /explore the demo/i }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const assistant = page.getByRole('region', { name: 'Ask Finora' });
  await expect(assistant).toBeVisible();
  // The sent message, not the suggestion chip with the same words.
  await expect(
    assistant.locator('.bubble-row.user').getByText('How can I block my card?'),
  ).toBeVisible();
  // The carried question is asked once: a reload does not ask it again.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Your financial snapshot' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Ask Finora' })).toHaveCount(0);
});

test('Ask Finora has exactly three ways in, and /assistant is no longer a dead end', async ({
  page,
}) => {
  await signIn(page);
  // Dashboard: the Ask Finora bar and the floating button, nothing else.
  await expect(page.getByLabel('Ask Finora a question')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ask Finora', exact: true })).toBeVisible();
  for (const name of ['Help', 'Chat', 'Chat now', 'Chat banking', 'Know more', 'Ask the assistant'])
    await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Assistant', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Know more', exact: true })).toHaveCount(0);

  // The bar sends the typed question to the chat.
  await page.getByLabel('Ask Finora a question').fill('What is my current balance?');
  await page.getByRole('button', { name: 'Send to Ask Finora' }).click();
  const chat = page.getByRole('region', { name: 'Ask Finora' });
  await expect(chat).toBeVisible();
  // The sent message, not the suggestion chip with the same words.
  await expect(
    chat.locator('.bubble-row.user').getByText('What is my current balance?'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Close Ask Finora' }).click();

  // Landing page: the issue box is the same control and opens the same chat.
  await page.goto('/');
  await page.getByLabel('Tell us about your issue').fill('How do I add a payee?');
  await page.getByRole('button', { name: 'Send to Ask Finora' }).click();
  await expect(page.getByRole('region', { name: 'Ask Finora' })).toBeVisible();

  // An old link to /assistant opens the dashboard with the chat open.
  await page.goto('/assistant');
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole('region', { name: 'Ask Finora' })).toBeVisible();
});

test('Ask Finora streams its reply word by word and can be stopped', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Ask Finora', exact: true }).click();
  const chat = page.getByRole('region', { name: 'Ask Finora' });
  const streamResponse = page.waitForResponse((r) => r.url().endsWith('/api/chat/stream'));
  await chat.getByRole('button', { name: 'What is my current balance?' }).click();
  const response = await streamResponse;
  expect(response.headers()['content-type']).toContain('text/event-stream');

  // Watch the reply bubble: it should show part of the text before all of it.
  const reply = chat.locator('.bubble-row.assistant .bubble').last();
  const final =
    'TEST PROVIDER (not AI): The fictional demo total balance is $37,340.55 across 2 account(s).';
  const seen = new Set();
  await expect
    .poll(
      async () => {
        const text = ((await reply.textContent()) || '').replace(/\d{1,2}:\d{2}.*$/, '').trim();
        if (text) seen.add(text.length);
        return text.startsWith(final);
      },
      { intervals: [40], timeout: 10_000 },
    )
    .toBe(true);
  expect(seen.size, 'the reply should appear in several steps, not all at once').toBeGreaterThan(2);
  await expect(chat.locator('.is-streaming')).toHaveCount(0);

  // Stop a second reply part-way. The words shown are kept, and saved the same way.
  await page.getByLabel('Message assistant').fill('What is my balance right now?');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(chat.locator('.is-streaming')).toHaveCount(1);
  await page.getByRole('button', { name: 'Stop reply' }).click();
  const stopped = chat.locator('.bubble-row.assistant .bubble').last();
  await expect(stopped).toContainText('(Reply stopped.)');
  const shown = ((await stopped.textContent()) || '').split('(Reply stopped.)')[0].trim();
  expect(shown.length).toBeGreaterThan(0);
  expect(final.startsWith(shown)).toBe(true);
  await expect(page.getByRole('button', { name: 'Send message' })).toBeVisible();

  // Reopen the conversation from the server: the stopped reply was saved as it was shown.
  await page.reload();
  await page.getByRole('button', { name: 'Ask Finora', exact: true }).click();
  const historyButton = page.getByRole('button', { name: 'Conversation history' });
  await expect(historyButton).toBeEnabled();
  await historyButton.click();
  const historyList = page.locator('.chat-head-actions .more-panel');
  await expect(historyList.getByRole('button')).toHaveCount(2); // New chat + the saved one
  await historyList.getByRole('button').nth(1).click();
  await expect(
    page
      .getByRole('region', { name: 'Ask Finora' })
      .locator('.bubble-row.assistant .bubble')
      .last(),
  ).toContainText(`${shown}`);
  await expect(
    page
      .getByRole('region', { name: 'Ask Finora' })
      .locator('.bubble-row.assistant .bubble')
      .last(),
  ).toContainText('(Reply stopped.)');
});

test('unknown routes show a not-found page instead of a blank screen', async ({ page }) => {
  await page.goto('/route-that-does-not-exist');
  await expect(page.getByText(/page not found|not found/i).first()).toBeVisible();
});

test('bill payment review and confirmation use the live API', async ({ page }) => {
  await signIn(page);
  await page.getByRole('link', { name: 'Bill payments' }).click();
  await expect(page.getByRole('heading', { name: 'Bill payments' })).toBeVisible();
  await page.getByRole('button', { name: /review payment/i }).click();
  await expect(page.getByRole('heading', { name: 'Review bill payment' })).toBeVisible();
  await page.getByRole('button', { name: /confirm demo payment/i }).click();
  await expect(page.getByRole('heading', { name: 'Bill payment simulated' })).toBeVisible();
  await expect(page.getByText(/no real payment was sent/i)).toBeVisible();
});

test('chatbot displays a clear message when its API request fails', async ({ page }) => {
  await signIn(page);
  // The chat streams from /api/chat/stream; /api/chat is its fallback. Block both.
  await page.route(/\/api\/chat(\/stream)?$/, (route) => route.abort('failed'));
  await page.getByRole('button', { name: 'Ask Finora', exact: true }).click();
  await page.getByRole('button', { name: 'What is my current balance?' }).click();
  // Plain words for the user; setup details (backend URL, Flask) stay in the console.
  const chat = page.getByRole('region', { name: 'Ask Finora' });
  await expect(chat.getByText(/Ask Finora couldn’t answer just now/)).toBeVisible();
  await expect(chat).not.toContainText(/Flask|127\.0\.0\.1|demo api/i);
});

test('notification and settings controls respond to user actions', async ({ page }) => {
  await signIn(page);
  await page.getByRole('link', { name: /^Notifications/ }).click();
  await expect(page.getByRole('heading', { name: 'Notifications' })).toBeVisible();
  await page
    .getByRole('button', { name: /mark read/i })
    .first()
    .click();
  await expect(page.getByRole('button', { name: /mark read/i })).toHaveCount(1);

  await page.getByRole('button', { name: /^Account menu/ }).click();
  await page.getByRole('link', { name: 'Settings' }).click();
  const notificationsToggle = page.getByRole('button', { name: 'Disable notifications' });
  await expect(notificationsToggle).toHaveAttribute('aria-pressed', 'true');
  await notificationsToggle.click();
  await expect(page.getByRole('button', { name: 'Enable notifications' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});
