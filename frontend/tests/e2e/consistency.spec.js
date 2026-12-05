import { test, expect } from '@playwright/test';
import { signIn } from './helpers';

// Wording that marks a demo notice. The landing page says it once, in the banner.
const DEMO_NOTICE = /simulated|fictional|demo data|placeholder/i;

test('the landing page gives the demo notice once, in the banner', async ({ page }) => {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Clarity for every financial decision' }),
  ).toBeVisible();
  const outsideBanner = await page.evaluate((source) => {
    const notice = new RegExp(source, 'i');
    const found = [];
    for (const e of document.querySelectorAll('main *, footer *')) {
      if (e.closest('.demo-banner, [aria-hidden="true"], [hidden]')) continue;
      const own = [...e.childNodes]
        .filter((n) => n.nodeType === 3)
        .map((n) => n.textContent)
        .join(' ');
      if (notice.test(own) && e.getClientRects().length) found.push(own.trim());
    }
    return found;
  }, DEMO_NOTICE.source);
  // The carousel's Security tab is product content ("Your data stays fictional"), hidden until
  // chosen, so only text on screen counts.
  expect(outsideBanner).toEqual([]);
  await expect(page.locator('.demo-banner')).toContainText(DEMO_NOTICE);
});

test('account numbers are written one way on every screen', async ({ page }) => {
  await signIn(page);
  const texts = [];
  for (const path of ['/accounts', '/accounts/CHK-001', '/beneficiaries', '/transfer', '/bills']) {
    await page.goto(path);
    await expect(page.locator('main h1').first()).toBeVisible();
    texts.push(await page.locator('main').innerText());
    texts.push(...(await page.locator('main option').allInnerTexts()));
  }
  await page.goto('/transfer');
  await page.getByLabel('Amount').fill('25');
  await page.getByRole('button', { name: /review transfer/i }).click();
  const review = page.locator('.review-box');
  await expect(review).toContainText(/From\s*Everyday Checking ••\d{4}/);
  texts.push(await review.innerText());

  const all = texts.join('\n');
  expect(all).toMatch(/••\d{4}/);
  expect(all).not.toMatch(/•••/); // no "•••• 7732" or "•••• •••• 4821"
  expect(all).not.toMatch(/account ending/i);
});

test('the account menu shows a shortened email, like Profile', async ({ page }) => {
  await signIn(page);
  await page.getByRole('button', { name: /^Account menu/ }).click();
  const email = page.locator('.account-panel-head span[title]');
  const full = await email.getAttribute('title');
  expect(full).toContain('@');
  const shown = await email.innerText();
  expect(shown.length).toBeLessThan(full.length);
  expect(shown).toMatch(/…@/);
});

test('dashboard: spending bars sit at natural spacing and the columns end close together', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  const layout = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('.spending-chart .bar-row')].map((r) =>
      r.getBoundingClientRect(),
    );
    const gaps = rows.slice(1).map((r, i) => Math.round(r.top - rows[i].bottom));
    const [side, main] = ['.dashboard-side', '.dashboard-main'].map((s) =>
      document.querySelector(s).getBoundingClientRect(),
    );
    const security = [...document.querySelectorAll('.dashboard-main h2')].map((h) => h.textContent);
    return { gaps, endDiff: Math.abs(side.bottom - main.bottom), security };
  });
  expect(Math.max(...layout.gaps)).toBeLessThanOrEqual(20);
  expect(layout.security).toEqual(['Spending summary', 'Security status']);
  expect(layout.endDiff).toBeLessThan(100);
});

test('services band: no generic headset, and the cards follow the chips closely', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const band = page.locator('.help-band');
  await expect(band.locator('.lucide-headset')).toHaveCount(0);
  await expect(band.locator('.ask-preview')).toBeVisible();
  const gap = await page.evaluate(() => {
    const chips = document.querySelector('.help-top').getBoundingClientRect();
    const cards = document.querySelector('.service-grid').getBoundingClientRect();
    return Math.round(cards.top - chips.bottom);
  });
  expect(gap).toBeLessThanOrEqual(48);
});

test('profile stacks its cards in one column on the narrow page', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await page.goto('/profile');
  await expect(page.getByRole('heading', { name: 'Your privacy' })).toBeVisible();
  const boxes = [];
  for (const name of ['Personal information', 'Your privacy']) {
    const card = page.locator('.profile-grid > .panel').filter({
      has: page.getByRole('heading', { name, exact: true }),
    });
    boxes.push(await card.boundingBox());
  }
  boxes.unshift(await page.locator('.profile-summary').boundingBox());
  for (const box of boxes) {
    expect(Math.round(box.x)).toBe(Math.round(boxes[0].x));
    expect(Math.round(box.width)).toBe(Math.round(boxes[0].width));
  }
  expect(boxes[0].width).toBeGreaterThan(600);
  expect(boxes[1].y).toBeGreaterThan(boxes[0].y);
  expect(boxes[2].y).toBeGreaterThan(boxes[1].y);
});

test('settings has a switch for each changeable option, and payment review is always on', async ({
  page,
}) => {
  await signIn(page);
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
  await expect(page.getByText('Application mode')).toHaveCount(0);
  // Every changeable option is a card with one switch.
  const switchCards = page.locator('.settings-list > .panel:not(.setting-fixed)');
  const count = await switchCards.count();
  expect(count).toBe(2);
  for (let i = 0; i < count; i += 1) {
    await expect(switchCards.nth(i).locator('button.switch')).toHaveCount(1);
  }
  // Payment review is shown as a fixed protection: no switch, so it cannot be turned off.
  const fixed = page.locator('.settings-list > .panel.setting-fixed');
  await expect(fixed).toHaveCount(1);
  await expect(fixed).toContainText('Review before every payment');
  await expect(fixed).toContainText('Always on');
  await expect(fixed.locator('button')).toHaveCount(0);
  await expect(page.getByText('Security confirmations')).toHaveCount(0);
});

test('the landing solutions show three whole cards on desktop and a carousel on phones', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  const solutions = page.getByRole('region', { name: 'Banking solutions tailor-made for you' });
  // Desktop: the tab's three cards, all complete and usable, and nothing hidden to scroll to.
  const cards = solutions.locator('[role="tabpanel"]:not([hidden]) .promo-card');
  await expect(cards).toHaveCount(3);
  const viewport = page.viewportSize().width;
  for (const box of await cards.evaluateAll((els) =>
    els.map((e) => e.getBoundingClientRect().toJSON()),
  )) {
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.right).toBeLessThanOrEqual(viewport);
  }
  await expect(solutions.getByRole('button', { name: 'Next card' })).toHaveCount(0);
  await expect(solutions.getByRole('link', { name: 'Sign in to send money' })).toBeVisible();
  // The third card, which the old carousel hid behind a faded sliver, works like the others.
  const settings = solutions.getByRole('link', { name: 'Sign in to review security' });
  await expect(settings).toBeVisible();
  // It keeps its promise: sign-in first, then the page that was asked for.
  await settings.click();
  await expect(page.getByRole('heading', { name: 'Sign in to Finora' })).toBeVisible();
  await page.getByRole('button', { name: 'Explore the demo' }).click();
  await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
});

test('on phones the carousel opens on its first card, with the next one peeking in', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const solutions = page.getByRole('region', { name: 'Banking solutions tailor-made for you' });
  await expect(solutions.getByRole('button', { name: /^Show card 1/ })).toHaveAttribute(
    'aria-current',
    'true',
  );
  const panel = solutions.locator('[role="tabpanel"]:not([hidden])');
  // No half-empty card on the left: the previous card is hidden.
  await expect(panel.locator('.promo-card.is-before')).toBeHidden();
  await expect(panel.locator('.promo-card.is-active')).toBeVisible();
});

test('the sign-in page leads with Explore the demo', async ({ page }) => {
  await page.goto('/login');
  const demo = page.getByRole('button', { name: 'Explore the demo' });
  const email = page.getByLabel('Email address');
  await expect(demo).toHaveClass(/btn-primary/);
  await expect(page.getByRole('button', { name: /^sign in/i })).toHaveClass(/btn-secondary/);
  expect((await demo.boundingBox()).y).toBeLessThan((await email.boundingBox()).y);
});

for (const width of [1440, 390]) {
  test(`a transaction opens to show its details (${width}px)`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await signIn(page);
    // From Recent activity on the dashboard...
    await page.locator('.dashboard-side .transaction-link').first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Reference');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    // ...and from Activity.
    await page.goto('/transactions');
    const open =
      width > 800
        ? page.locator('.activity-table .activity-open').first()
        : page.locator('.mobile-transactions .transaction-link').first();
    const name = (await open.innerText()).split('\n')[0];
    await open.click();
    await expect(page.getByRole('dialog', { name })).toBeVisible();
    await expect(page).toHaveURL(/tx=/);
    await page.getByRole('button', { name: 'Close transaction details' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });
}

test('account details: the balance block has figures and account actions', async ({ page }) => {
  await signIn(page);
  await page.goto('/accounts/CHK-001');
  const block = page.locator('.balance-hero');
  for (const label of ['Available', 'Pending']) await expect(block).toContainText(label);
  await block.getByRole('link', { name: 'Transfer from this account' }).click();
  await expect(page.getByLabel('From account')).toHaveValue('CHK-001');
  await page.goto('/accounts/SAV-002');
  await page
    .locator('.balance-hero')
    .getByRole('link', { name: 'Transfer from this account' })
    .click();
  await expect(page.getByLabel('From account')).toHaveValue('SAV-002');
});

test('cards: details fill the panel and nothing crowds the card name on phones', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.goto('/cards');
  await expect(page.getByRole('button', { name: /demo details/i })).toHaveCount(0);
  const panel = page.locator('.card-management').first();
  await expect(panel.locator('.card-facts')).toContainText(/Card number\s*••\d{4}/);
  const title = panel.locator('.card-title h2');
  const box = await title.boundingBox();
  const fontSize = parseFloat(await title.evaluate((h) => getComputedStyle(h).fontSize));
  expect(box.height).toBeLessThan(fontSize * 2); // one line
});

test('phone chat header subtitle stays on one line', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await signIn(page);
  await page
    .getByRole('navigation', { name: 'Quick navigation' })
    .getByRole('button', { name: 'Ask Finora', exact: true })
    .click();
  const subtitle = page.locator('.chat-head-title small');
  await expect(subtitle).toBeVisible();
  const lines = await subtitle.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
  });
  expect(lines).toBe(1);
  expect(await subtitle.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('a bill provider has one category on every screen', async ({ page }) => {
  await signIn(page);
  // Category shown next to each provider, read from the screens a person actually sees.
  const seen = {};
  const note = (provider, category) => {
    (seen[provider] ??= new Set()).add(category.trim());
  };

  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Upcoming payments' })).toBeVisible();
  for (const row of await page.locator('.upcoming').all()) {
    const provider = await row.locator('strong').innerText();
    const category = (await row.locator('span').first().innerText()).split('·')[0];
    note(provider, category);
  }

  // Activity: search for each provider and read the category under its payment.
  const providers = Object.keys(seen);
  await page.goto('/transactions');
  await expect(page.getByRole('heading', { name: 'Activity' })).toBeVisible();
  for (const provider of providers) {
    await page.locator('main').getByRole('textbox', { name: 'Search transactions' }).fill(provider);
    const row = page.locator('.activity-row').filter({ hasText: provider }).first();
    await expect(row, `${provider} in Activity`).toBeVisible();
    note(provider, (await row.locator('small').innerText()).split('·')[0]);
  }

  await page.goto('/bills');
  for (const option of await page.locator('#bill-provider option').allInnerTexts()) {
    const [category, provider] = option.split(' · ');
    if (seen[provider]) note(provider, category);
  }

  expect(providers.length).toBeGreaterThan(0);
  for (const [provider, categories] of Object.entries(seen)) {
    expect([...categories], provider).toHaveLength(1);
  }
  // Spending says where the money went, never a catch-all.
  await page.goto('/dashboard');
  await expect(page.locator('.spending-card')).not.toContainText(/\bBills\b|\bUtilities\b/);
});

test('dashboard cards fill their column on desktop', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'Recent activity' })).toBeVisible();
  // Regression: the tablet layout's align-items: start once shrank these cards to their content.
  const columns = await page.locator('.dashboard-grid > .dashboard-stack').evaluateAll((stacks) =>
    stacks.map((stack) => ({
      column: stack.getBoundingClientRect().width,
      cards: [...stack.children].map((card) => card.getBoundingClientRect().width),
    })),
  );
  expect(columns).toHaveLength(2);
  for (const { column, cards } of columns) {
    for (const card of cards) expect(Math.abs(card - column)).toBeLessThan(2);
  }
});
