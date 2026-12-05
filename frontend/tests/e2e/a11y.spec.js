import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '@playwright/test';
import { orangeElements, redElements, signIn, yellowElements } from './helpers';

// WCAG 2.0/2.1 level A and AA rules. A new violation on any page fails the build.
const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function expectNoViolations(page, name) {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const summary = results.violations.map(
    (violation) =>
      `${violation.id} (${violation.impact}): ${violation.help}\n` +
      violation.nodes
        .slice(0, 3)
        .map((node) => `    ${node.target.join(' ')}`)
        .join('\n'),
  );
  expect(summary, `${name} has accessibility violations:\n${summary.join('\n')}`).toEqual([]);
}

test('the sign-in page has no detectable accessibility violations', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Sign in to Finora' })).toBeVisible();
  await expectNoViolations(page, 'Sign in');
});

test('the public landing page has no detectable accessibility violations', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Clarity for every financial decision' }),
  ).toBeVisible();
  await expectNoViolations(page, 'Landing page');
});

const pages = [
  ['Dashboard', '/dashboard', 'Your financial snapshot'],
  ['Accounts', '/accounts', 'Accounts'],
  ['Activity', '/transactions', 'Activity'],
  ['Transfer', '/transfer', 'Transfer money'],
  ['Bill payments', '/bills', 'Bill payments'],
  ['Beneficiaries', '/beneficiaries', 'Beneficiaries'],
  ['Cards', '/cards', 'Cards'],
  ['Notifications', '/notifications', 'Notifications'],
  ['Profile', '/profile', 'Profile'],
  ['Settings', '/settings', 'Settings'],
];

test('every signed-in page has no detectable accessibility violations', async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page);
  for (const [name, path, heading] of pages) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: heading, exact: true }).first()).toBeVisible();
    await expect(page.getByRole('status')).toHaveCount(0); // wait for data to finish loading
    await expectNoViolations(page, name);
  }
});

test('the open Ask Finora chat has no detectable accessibility violations', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: 'Ask Finora', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Ask Finora' })).toBeVisible();
  await expectNoViolations(page, 'Assistant dialog');
});

// Red means debit, error or warning in banking, so it is never an action or identity colour.
const RED_ROLES = new Set([
  'amount', // debit amounts
  'negative',
  'transaction-icon', // debit arrow
  'field-error', // validation messages
  'form-error',
  'badge', // "Frozen" card status
]);
const NAVY = 'rgb(0, 76, 143)';

test('red is reserved for debits, errors and warnings; actions are navy', async ({ page }) => {
  await page.goto('/login');
  // The sign-in page's main action is Explore the demo (the form's Sign in is secondary).
  const demoButton = page.getByRole('button', { name: 'Explore the demo' });
  await expect(demoButton).toHaveCSS('background-color', NAVY);
  expect(await redElements(page)).toEqual([]);

  await signIn(page);
  await expect(page.locator('.account-button .avatar')).toHaveCSS('background-color', NAVY);
  await expect(page.locator('.chat-fab')).toHaveCSS('background-color', NAVY);
  for (const path of ['/', '/dashboard', '/transactions', '/transfer', '/cards', '/settings']) {
    await page.goto(path);
    await expect(page.locator('main h1').first()).toBeVisible();
    await expect(page.getByRole('status')).toHaveCount(0);
    const unexpected = (await redElements(page)).filter((role) => !RED_ROLES.has(role));
    expect(unexpected, `red used outside debit/error/warning roles on ${path}`).toEqual([]);
  }
  // The calculator's selected tab is a selection, not a warning.
  await page.goto('/');
  await expect(page.getByRole('tab', { name: /personal loan/i }).locator('svg')).toHaveCSS(
    'color',
    NAVY,
  );
});

// Each colour has one job. Yellow is the brand (hero, services band, carousel cards,
// illustrations); orange is for warnings only: the demo banner, "Pending" and a bill due soon.
const WARNING_ROLES = ['demo-banner', 'badge', 'notification-icon'];

async function scrollThrough(page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 600) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  });
}

test('orange is only for warnings, and warnings never use the brand yellow', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Clarity for every financial decision' }),
  ).toBeVisible();
  await scrollThrough(page);
  // The brand yellow is on the landing page, and the demo banner (a warning) is orange.
  expect(await yellowElements(page)).toEqual(expect.arrayContaining(['hero', 'help-band']));
  expect(await yellowElements(page)).not.toContain('demo-banner');
  // The app section's pale peach "Activity" chip is a colour-coded tag, not a warning; it is the
  // only other orange-family colour allowed, and only on the landing page.
  expect(await orangeElements(page), 'orange outside warnings on the landing page').toEqual([
    'app-chip',
    'demo-banner',
  ]);
  await expect(page.locator('.app-chip.chip-peach')).toHaveCount(1);

  await signIn(page);
  for (const path of ['/dashboard', '/transactions', '/cards', '/notifications']) {
    await page.goto(path);
    await expect(page.locator('main h1').first()).toBeVisible();
    await scrollThrough(page);
    const orange = await orangeElements(page);
    const yellow = await yellowElements(page);
    expect(
      orange.filter((role) => !WARNING_ROLES.includes(role)),
      `orange outside warnings on ${path}`,
    ).toEqual([]);
    expect(
      yellow.filter((role) => WARNING_ROLES.includes(role)),
      `a warning drawn in yellow on ${path}`,
    ).toEqual([]);
  }
  // The warnings really are orange.
  await page.goto('/transactions');
  await expect(page.locator('.badge-pending').first()).toBeVisible();
  expect(await orangeElements(page)).toEqual(expect.arrayContaining(['badge', 'demo-banner']));
  await page.goto('/notifications');
  await expect(page.locator('.notification-icon.kind-bill').first()).toBeVisible();
  expect(await orangeElements(page)).toContain('notification-icon');
});
