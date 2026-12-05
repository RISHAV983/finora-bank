import { randomUUID } from 'node:crypto';
import { expect, request as playwrightRequest } from '@playwright/test';

const apiBase = process.env.E2E_API_BASE_URL || 'http://127.0.0.1:5000/api';

// Every test gets its own user, so tests never depend on each other's data or on file order.
// A standalone request context is used so the API sign-up does not share cookies with the page.
export async function createUser(label = 'E2E Demo User') {
  const user = {
    name: label,
    email: `e2e-${randomUUID()}@example.test`,
    password: 'e2e-demo-password',
  };
  const context = await playwrightRequest.newContext();
  try {
    const response = await context.post(`${apiBase}/auth/register`, { data: user });
    expect(response.status(), 'e2e user registration').toBe(201);
  } finally {
    await context.dispose();
  }
  return user;
}

export async function signIn(page, user) {
  const credentials = user || (await createUser());
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Sign in to Finora' })).toBeVisible();
  await page.getByLabel('Email address').fill(credentials.email);
  await page.getByLabel('Password').fill(credentials.password);
  await page.getByRole('button', { name: /^sign in/i }).click();
  await expect(page.getByRole('heading', { name: 'Your financial snapshot' })).toBeVisible();
  return credentials;
}

/** Log out through the account menu in the header (the one place Log out lives). */
export async function logOut(page) {
  await page.getByRole('button', { name: /^Account menu/ }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
}

export async function installRuntimeErrorGuards(page, failures) {
  page.on('pageerror', (error) => failures.push(`Uncaught page error: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') failures.push(`Console error: ${message.text()}`);
  });
  page.on('requestfailed', (request) => {
    const url = request.url();
    if (url.includes('/api/'))
      failures.push(
        `Failed API request: ${request.method()} ${url} (${request.failure()?.errorText || 'unknown error'})`,
      );
  });
}

export async function assertNoHorizontalOverflow(page) {
  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }));
  expect(
    dimensions.scrollWidth,
    `Unexpected horizontal overflow: ${JSON.stringify(dimensions)}`,
  ).toBeLessThanOrEqual(dimensions.clientWidth + 1);
}

// Content the chat launcher sits on top of. The floating button (desktop) is checked at every
// scroll position; the full-width tab bar (phones and tablets) is a frame like the sticky header,
// so it is checked at the bottom of the page: everything must be able to scroll clear of it.
export async function contentUnderChatLauncher(page) {
  return page.evaluate(async () => {
    const shown = (e) => {
      const s = getComputedStyle(e);
      return !e.hidden && s.display !== 'none' && s.visibility !== 'hidden';
    };
    const launchers = [...document.querySelectorAll('.chat-fab, .tab-bar')].filter(shown);
    const content = [...document.querySelectorAll('main *, footer *')].filter((e) => {
      if (launchers.some((l) => l.contains(e))) return false;
      if (['A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA', 'svg', 'IMG'].includes(e.tagName))
        return true;
      return [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    });
    const height = document.documentElement.scrollHeight;
    const step = Math.floor(innerHeight / 3);
    const isBar = launchers.some((l) => l.classList.contains('tab-bar'));
    const positions = isBar
      ? [height]
      : Array.from({ length: Math.ceil(height / step) + 1 }, (_, i) => i * step);
    const covered = new Set();
    for (const y of positions) {
      window.scrollTo(0, y);
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const boxes = launchers.map((l) => l.getBoundingClientRect());
      for (const e of content) {
        const r = e.getBoundingClientRect();
        if (!r.width || !r.height || getComputedStyle(e).visibility === 'hidden') continue;
        if (
          boxes.some(
            (b) => r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top,
          )
        )
          covered.add(
            (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 40),
          );
      }
    }
    window.scrollTo(0, 0);
    return {
      launcher: isBar ? 'tab bar' : launchers.length ? 'floating button' : 'none',
      covered: [...covered],
    };
  });
}

// Visible elements drawn in red (text, background, border or stroke), named by their first class.
// Red is reserved for debits, errors and warnings, so tests compare this list with those roles.
export async function redElements(page) {
  return page.evaluate(() => {
    const isRed = (c) => {
      const m = c && c.match(/rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?/);
      if (!m) return false;
      const alpha = m[4] === undefined ? 1 : Number(m[4]);
      return alpha > 0.2 && Number(m[1]) > 150 && Number(m[2]) < 110 && Number(m[3]) < 120;
    };
    const found = new Set();
    for (const e of document.querySelectorAll('body *')) {
      const box = e.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      const s = getComputedStyle(e);
      if (s.visibility === 'hidden' || s.display === 'none') continue;
      const hasText = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      const red =
        ((hasText || e.tagName === 'svg') && isRed(s.color)) ||
        isRed(s.backgroundColor) ||
        ['Top', 'Right', 'Bottom', 'Left'].some(
          (k) => parseFloat(s[`border${k}Width`]) > 0 && isRed(s[`border${k}Color`]),
        ) ||
        (e.tagName === 'circle' && isRed(s.stroke));
      if (!red) continue;
      // getAttribute, not className: on SVG elements className is an object, not a string.
      // Library icons (class "lucide ...") inherit their colour, so name them by their parent.
      const named = e.closest('[class]:not([class^="lucide"])');
      found.add((named?.getAttribute('class') || e.tagName).split(' ')[0]);
    }
    return [...found].sort();
  });
}

// Elements drawn in one hue family (saturated): backgrounds, text, borders and SVG fills or
// strokes. Yellow (38-60deg) is the brand; orange (15-35deg) is for warnings only.
export const yellowElements = (page) => hueElements(page, 38, 60);
export const orangeElements = (page) => hueElements(page, 15, 35);

async function hueElements(page, minHue, maxHue) {
  return page.evaluate(
    ([low, high]) => {
      const isYellow = (c) => {
        const m = c && c.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/);
        if (!m) return false;
        const [r, g, b] = [m[1], m[2], m[3]].map(Number);
        if ((m[4] === undefined ? 1 : Number(m[4])) < 0.15) return false;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        if (max === min) return false;
        const l = (max + min) / 510;
        const sat = (max - min) / 255 / (1 - Math.abs(2 * l - 1));
        let hue =
          max === r
            ? ((g - b) / (max - min)) % 6
            : max === g
              ? (b - r) / (max - min) + 2
              : (r - g) / (max - min) + 4;
        hue = (hue * 60 + 360) % 360;
        return hue >= low && hue <= high && sat > 0.45 && l > 0.25 && l < 0.97;
      };
      const anyYellow = (value) => (value.match(/rgba?\([^)]*\)/g) || []).some(isYellow);
      const found = new Set();
      for (const e of document.querySelectorAll('body *')) {
        const box = e.getBoundingClientRect();
        if (!box.width || !box.height) continue;
        const s = getComputedStyle(e);
        if (s.visibility === 'hidden' || s.display === 'none') continue;
        const hasText = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        const svg = e instanceof SVGElement;
        const yellow =
          (hasText && isYellow(s.color)) ||
          isYellow(s.backgroundColor) ||
          anyYellow(s.backgroundImage) ||
          anyYellow(s.boxShadow) ||
          ['Top', 'Right', 'Bottom', 'Left'].some(
            (k) => parseFloat(s[`border${k}Width`]) > 0 && isYellow(s[`border${k}Color`]),
          ) ||
          (svg && (isYellow(s.fill) || isYellow(s.stroke)));
        if (!yellow) continue;
        const named = e.closest('[class]:not([class^="lucide"])');
        found.add((named?.getAttribute('class') || e.tagName).split(' ')[0]);
      }
      return [...found].sort();
    },
    [minHue, maxHue],
  );
}

// Rendered font sizes of all visible text (SVG illustration text excluded: it is drawn in the
// illustration's own units and scales with it).
export async function renderedFontSizes(page) {
  return page.evaluate(() => {
    const sizes = {};
    for (const e of document.querySelectorAll('body *')) {
      if (e.closest('svg, .sr-only')) continue;
      const own =
        [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) ||
        ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(e.tagName);
      if (!own) continue;
      const box = e.getBoundingClientRect();
      const s = getComputedStyle(e);
      if (!box.width || !box.height || s.visibility === 'hidden' || s.display === 'none') continue;
      const px = Math.round(parseFloat(s.fontSize) * 100) / 100;
      sizes[px] ??= (e.textContent || e.getAttribute('placeholder') || e.tagName)
        .trim()
        .slice(0, 30);
    }
    return sizes;
  });
}
