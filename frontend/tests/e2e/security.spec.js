import { test, expect, request as playwrightRequest } from '@playwright/test';
import { signIn, logOut } from './helpers';

const apiBase = process.env.E2E_API_BASE_URL || 'http://127.0.0.1:5000/api';
const sessionCookie = async (context) =>
  (await context.cookies()).find((cookie) => cookie.name === 'finora_session');

test('the session lives in an HttpOnly, Secure, SameSite=Lax cookie that scripts cannot read', async ({
  page,
  context,
}) => {
  await signIn(page);
  const session = await sessionCookie(context);
  expect(session).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/api' });

  const visibleToScripts = await page.evaluate(() => ({
    cookie: document.cookie,
    storage: JSON.stringify({ ...window.localStorage, ...window.sessionStorage }),
  }));
  expect(visibleToScripts.cookie).not.toContain('finora_session');
  expect(visibleToScripts.storage).not.toContain(session.value);
  expect(visibleToScripts.storage).not.toContain('finoraAuthToken');
});

test('a reload keeps the user signed in and writes still pass CSRF checks', async ({ page }) => {
  await signIn(page);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Your financial snapshot' })).toBeVisible();

  await page.getByRole('navigation').getByRole('link', { name: 'Beneficiaries' }).click();
  await page.getByRole('button', { name: /add beneficiary/i }).click();
  await page.getByLabel('Recipient name').fill('Reload Check');
  await page.getByLabel('Bank name').fill('Example Demo Bank');
  await page.getByLabel('Last four digits of demo account').fill('4321');
  await page.getByRole('button', { name: 'Save demo details' }).click();
  await expect(page.getByRole('heading', { name: 'Reload Check' })).toBeVisible();
});

test('a cookie-authenticated write without the CSRF token is rejected', async ({ page }) => {
  await signIn(page);
  const status = await page.evaluate(async () => {
    const response = await fetch('/api/conversations', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    return response.status;
  });
  expect(status).toBe(403);
});

test('logging out invalidates the cookie on the server, not just in the browser', async ({
  page,
  context,
}) => {
  await signIn(page);
  const stolen = (await sessionCookie(context)).value;
  await logOut(page);
  await expect(page.getByRole('heading', { name: 'Sign in to Finora' })).toBeVisible();

  const attacker = await playwrightRequest.newContext({
    extraHTTPHeaders: { Cookie: `finora_session=${stolen}` },
  });
  const replay = await attacker.get(`${apiBase}/auth/me`);
  expect(replay.status()).toBe(401);
  await attacker.dispose();
});
