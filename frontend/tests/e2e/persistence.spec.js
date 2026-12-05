import { test, expect } from '@playwright/test';
import { signIn, logOut } from './helpers';

const nav = (page, name) => page.getByRole('navigation').getByRole('link', { name });

async function transfer(page, amount) {
  await page.getByRole('link', { name: 'Transfer', exact: true }).click();
  await page.getByLabel('Amount').fill(amount);
  await page.getByRole('button', { name: /review transfer/i }).click();
  await page.getByRole('button', { name: /confirm demo transfer/i }).click();
  await expect(page.getByRole('heading', { name: /sent to Ava Johnson$/ })).toBeVisible();
}

test('after a transfer the dashboard and the assistant report the same balance', async ({
  page,
}) => {
  await signIn(page);
  await transfer(page, '100');

  await nav(page, 'Dashboard').click();
  const total = (await page.locator('.balance-total').innerText()).trim();
  expect(total).toBe('$37,240.55');

  await page.getByRole('button', { name: 'Ask Finora', exact: true }).click();
  await page.getByRole('button', { name: 'What is my current balance?' }).click();
  await expect(
    page.getByText(new RegExp(`fictional demo total balance is \\${total}`, 'i')),
  ).toBeVisible();
});

test('a transfer is stored on the server, not in the browser', async ({ page }) => {
  const user = await signIn(page);
  await transfer(page, '25.50');
  await logOut(page);
  await expect(page.getByRole('heading', { name: 'Sign in to Finora' })).toBeVisible();

  await page.evaluate(() => window.localStorage.clear());
  await signIn(page, user);
  await nav(page, 'Activity').click();
  await expect(page.getByRole('cell', { name: /Transfer to Ava Johnson/ })).toBeVisible();
  await nav(page, 'Accounts').click();
  // Wait for the Accounts page itself: Activity also shows $12,815.05 (the running balance after
  // the transfer), so checking before the page has changed could match the wrong screen.
  await expect(page.getByRole('heading', { level: 1, name: 'Accounts' })).toBeVisible();
  await expect(page.locator('main').getByText('$12,815.05', { exact: true })).toBeVisible();
});

test('a frozen card and a read notification are still so after a reload', async ({ page }) => {
  await signIn(page);
  await nav(page, 'Cards').click();
  const firstCard = page.locator('.card-management').first();
  await firstCard.getByRole('button', { name: /freeze demo card/i }).click();
  await expect(firstCard.getByRole('button', { name: /unfreeze demo card/i })).toBeVisible();
  await page.reload();
  await expect(
    page
      .locator('.card-management')
      .first()
      .getByRole('button', { name: /unfreeze demo card/i }),
  ).toBeVisible();

  await page.getByRole('link', { name: /^Notifications/ }).click();
  await expect(page.getByRole('button', { name: /mark read/i })).toHaveCount(2);
  await page
    .getByRole('button', { name: /mark read/i })
    .first()
    .click();
  await expect(page.getByRole('button', { name: /mark read/i })).toHaveCount(1);
  await page.reload();
  await expect(page.getByRole('button', { name: /mark read/i })).toHaveCount(1);
});

test('an overdrawn transfer is refused by the server and nothing changes', async ({ page }) => {
  await signIn(page);
  await page.getByRole('link', { name: 'Transfer', exact: true }).click();
  await page.getByLabel('Amount').fill('999999');
  await page.getByRole('button', { name: /review transfer/i }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await nav(page, 'Dashboard').click();
  await expect(page.locator('.balance-total')).toHaveText('$37,340.55');
});
