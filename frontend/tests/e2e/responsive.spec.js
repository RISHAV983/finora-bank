import { test, expect } from '@playwright/test';
import {
  signIn,
  assertNoHorizontalOverflow,
  contentUnderChatLauncher,
  renderedFontSizes,
} from './helpers';

const viewports = [
  { name: 'small mobile 320x700', width: 320, height: 700 },
  { name: 'mobile 375x812', width: 375, height: 812 },
  { name: 'tablet 768x1024', width: 768, height: 1024 },
  { name: 'desktop 1366x768', width: 1366, height: 768 },
  { name: 'wide desktop 1920x1080', width: 1920, height: 1080 },
];

for (const viewport of viewports) {
  test(`dashboard and navigation fit ${viewport.name}`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await signIn(page);
    await expect(page.getByRole('heading', { name: 'Your financial snapshot' })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    // One navigation per size: the main nav from 1180px, the bottom tab bar below it.
    const navName = viewport.width < 1180 ? 'Quick navigation' : 'Main';
    await page
      .getByRole('navigation', { name: navName })
      .getByRole('link', { name: 'Activity' })
      .click();
    await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.getByRole('button', { name: 'Ask Finora', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Ask Finora' })).toBeVisible();
    await assertNoHorizontalOverflow(page);
    await page.screenshot({
      path: `test-results/responsive-${viewport.width}x${viewport.height}.png`,
      fullPage: true,
    });
  });
}

const launcherCases = [
  { width: 390, height: 844, launcher: 'tab bar' },
  { width: 1024, height: 768, launcher: 'tab bar' },
  { width: 1280, height: 800, launcher: 'floating button' },
  { width: 1440, height: 900, launcher: 'floating button' },
];
const launcherPages = [
  '/dashboard',
  '/accounts/CHK-001',
  '/transactions',
  '/transfer',
  '/cards',
  '/profile',
];

for (const { width, height, launcher } of launcherCases) {
  test(`the chat launcher never covers page content at ${width}x${height}`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width, height });
    await signIn(page);
    for (const path of launcherPages) {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      await expect(page.locator('main h1').first()).toBeVisible(); // the page has rendered
      await expect(page.getByRole('status')).toHaveCount(0); // and its data has loaded
      const result = await contentUnderChatLauncher(page);
      expect(result.launcher, path).toBe(launcher);
      expect(result.covered, `${path} at ${width}px`).toEqual([]);
    }
  });
}

test('on phones the tab bar opens the assistant and steps aside while typing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  const bar = page.getByRole('navigation', { name: 'Quick navigation' });
  await expect(bar).toBeVisible();
  await expect(page.locator('.chat-fab')).toBeHidden();
  const tab = bar.getByRole('button', { name: 'Ask Finora', exact: true });
  await tab.click();
  const chat = page.getByRole('region', { name: 'Ask Finora' });
  await expect(chat).toBeVisible();
  // On phones the chat is a full-screen panel over the header and tab bar...
  expect(await chat.boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 844 });
  // ...so it is closed with the X in its own header.
  await page.getByRole('button', { name: 'Close Ask Finora' }).click();
  await expect(chat).toHaveCount(0);
  await expect(tab).toHaveAttribute('aria-expanded', 'false');

  await bar.getByRole('link', { name: 'Transfer' }).click();
  await page.getByLabel('Amount').focus();
  await expect(bar).toBeHidden();
  await page.getByRole('heading', { name: 'Transfer money' }).click();
  await expect(bar).toBeVisible();
});

const ALL_SCREENS = [
  '/',
  '/dashboard',
  '/accounts',
  '/accounts/CHK-001',
  '/transactions',
  '/transfer',
  '/bills',
  '/beneficiaries',
  '/cards',
  '/notifications',
  '/profile',
  '/settings',
];
// The type scale: 12 / 14 / 16 / 18 / 22 / 28 / 36 / 48px, and nothing below 12px.
const TYPE_SCALE = [12, 14, 16, 18, 22, 28, 36, 48];

for (const { width, height } of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`all text uses the 8-size type scale at ${width}px`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    await page.goto('/login');
    await page.getByRole('button', { name: /^sign in/i }).click(); // show field errors too
    const offScale = {};
    const check = async (where) => {
      for (const [px, sample] of Object.entries(await renderedFontSizes(page)))
        if (!TYPE_SCALE.includes(Number(px))) offScale[`${px}px on ${where}`] = sample;
    };
    await check('/login');
    await signIn(page);
    for (const path of ALL_SCREENS) {
      await page.goto(path);
      await expect(page.locator('main h1').first()).toBeVisible();
      await expect(page.getByRole('status')).toHaveCount(0);
      await check(path);
    }
    await page.getByRole('button', { name: 'Ask Finora', exact: true }).click();
    await expect(page.getByRole('region', { name: 'Ask Finora' })).toBeVisible();
    await check('the Ask Finora chat');
    expect(offScale).toEqual({});
  });
}

test('every screen fits a 320px-wide phone without sideways scrolling', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 320, height: 700 });
  await signIn(page);
  for (const path of ['/login', ...ALL_SCREENS]) {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
    await expect(page.getByRole('status')).toHaveCount(0);
    await assertNoHorizontalOverflow(page);
  }
});

// The Ask Finora chat: controls big enough to tap, a 16px text box (smaller text makes iPhone
// Safari zoom the page), the conversation picker on its own row, and the streaming cursor after
// the reply's words rather than under the timestamp.
for (const { width, height } of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`the Ask Finora chat meets touch-size and text-size minimums at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await signIn(page);
    const opener =
      width > 1179
        ? page.locator('.chat-fab')
        : page
            .getByRole('navigation', { name: 'Quick navigation' })
            .getByRole('button', { name: 'Ask Finora', exact: true });
    await opener.click();
    const chat = page.getByRole('region', { name: 'Ask Finora' });
    await expect(chat).toBeVisible();
    const size = async (locator) => {
      const box = await locator.boundingBox();
      return { width: Math.round(box.width), height: Math.round(box.height) };
    };
    const input = page.getByLabel('Message assistant');
    await expect(input).toHaveCSS('font-size', '16px');
    expect((await size(input)).height).toBeGreaterThanOrEqual(44);
    for (const name of ['Conversation history', 'Delete conversation', 'Close Ask Finora']) {
      const box = await size(page.getByRole('button', { name }));
      expect(box.width, name).toBeGreaterThanOrEqual(40);
      expect(box.height, name).toBeGreaterThanOrEqual(40);
    }
    // History sits behind an icon in the header; there is no dropdown at the top of the panel.
    await expect(chat.getByRole('combobox')).toHaveCount(0);

    await input.fill('What is my balance?');
    await expect(page.getByRole('button', { name: 'Send message' })).toBeEnabled();
    expect(await size(page.getByRole('button', { name: 'Send message' }))).toEqual({
      width: 44,
      height: 44,
    });
    await input.press('Enter');
    const stop = page.getByRole('button', { name: 'Stop reply' });
    await expect(stop).toBeVisible();
    expect(await size(stop)).toEqual({ width: 44, height: 44 });
    const streaming = chat.locator('.bubble.is-streaming');
    await expect(streaming).toBeVisible();
    const cursor = await streaming.evaluate((bubble) => ({
      onText: getComputedStyle(bubble.querySelector('.bubble-text'), '::after').content,
      onBubble: getComputedStyle(bubble, '::after').content,
    }));
    expect(cursor.onText).not.toBe('none'); // drawn right after the words...
    expect(cursor.onBubble).toBe('none'); // ...not after the timestamp
    await expect(page.getByRole('button', { name: 'Send message' })).toBeVisible({
      timeout: 15_000,
    });
  });
}

// Every destination has exactly one visible entry point in the app shell (header and account
// menu on a computer; tab bar and account menu on a phone, where More lists every section once),
// the signed-in footer is one line, and the demo notice never wraps.
for (const viewport of [
  { name: 'phone', width: 375, height: 812 },
  { name: 'desktop', width: 1366, height: 768 },
  { name: 'wide desktop', width: 1920, height: 1080 },
]) {
  test(`each destination has one place in the app shell (${viewport.name})`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    await signIn(page);
    await page.getByRole('button', { name: /^Account menu/ }).click();
    const counts = await page.evaluate(() => {
      const shown = (el) =>
        el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
      const links = [...document.querySelectorAll('.site-header a, .tab-bar a')].filter(shown);
      const tally = {};
      for (const link of links) {
        const href = new URL(link.href).pathname;
        tally[href] = (tally[href] || 0) + 1;
      }
      return tally;
    });
    const destinations = [
      '/accounts',
      '/transactions',
      '/transfer',
      '/bills',
      '/beneficiaries',
      '/cards',
      '/notifications',
      '/profile',
      '/settings',
    ];
    const phone = viewport.width < 1180;
    for (const path of destinations) {
      if (phone) expect(counts[path] ?? 0, `${path} entry points`).toBeLessThanOrEqual(1);
      else expect(counts[path], `${path} entry points`).toBe(1);
    }
    await expect(page.getByRole('button', { name: 'Log out' })).toHaveCount(1);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button', { name: /^Account menu/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    if (phone) {
      // On a phone, the tabs plus the More panel list every section, each exactly once:
      // Home, Activity and Transfer are tabs, so More holds only the other pages.
      await page.getByRole('button', { name: 'More' }).click();
      const sheet = page.locator('.more-sheet');
      await expect(sheet).toBeVisible();
      const inMore = await sheet
        .locator('a')
        .evaluateAll((links) => links.map((link) => new URL(link.href).pathname));
      const tabs = ['/dashboard', '/transactions', '/transfer'];
      for (const path of tabs)
        expect(
          inMore.filter((p) => p === path),
          `${path} in More`,
        ).toHaveLength(0);
      for (const path of destinations.filter((p) => !tabs.includes(p)))
        expect(
          inMore.filter((p) => p === path),
          `${path} in More`,
        ).toHaveLength(1);
      const inBar = await page
        .locator('.tab-bar a')
        .evaluateAll((links) => links.map((link) => new URL(link.href).pathname));
      expect(inBar.length, 'tab bar + More links are all different').toBe(new Set(inBar).size);
      // On the dashboard (a tab page) nothing in More is marked as the current page.
      await expect(sheet.locator('a.active')).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();
    }

    const footer = page.locator('.app-footer');
    await expect(footer).toBeVisible();
    expect((await footer.boundingBox()).height).toBeLessThan(80);
    expect((await page.locator('.demo-banner').boundingBox()).height).toBeLessThan(44);
  });
}

// The shared layout system (src/styles/03-layout.css): each section's column count at both
// sides of the breakpoints it uses. A CSS change that breaks the responsive layout fails here.
const columns = (page, selector) =>
  page
    .locator(selector)
    .first()
    .evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length);

test('the layout grid changes column count at its breakpoints', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  //            width:  360  361  520  521  800  801  1050 1051 1440
  const expected = {
    '/dashboard .balance-summary-row': [1, 1, 1, 1, 1, 1, 1, 2, 2],
    '/dashboard .dashboard-grid': [1, 1, 1, 1, 1, 1, 1, 2, 2],
    '/accounts .account-grid': [1, 1, 1, 2, 2, 2, 2, 2, 2],
    '/beneficiaries .beneficiary-grid': [1, 1, 1, 1, 1, 1, 1, 3, 3],
    '/transfer .form-grid': [1, 1, 1, 1, 1, 2, 2, 2, 2],
    '/transactions .filters': [1, 2, 2, 2, 2, 3, 3, 5, 5],
  };
  const widths = [360, 361, 520, 521, 800, 801, 1050, 1051, 1440];
  for (const [key, counts] of Object.entries(expected)) {
    const [path, selector] = key.split(' ');
    await page.goto(path);
    await expect(page.locator(selector).first()).toBeVisible();
    for (const [i, width] of widths.entries()) {
      await page.setViewportSize({ width, height: 900 });
      expect(await columns(page, selector), `${key} at ${width}px`).toBe(counts[i]);
    }
  }
});
