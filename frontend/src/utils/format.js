export const money = (value) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
export const date = (value) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(
    new Date(`${value}T00:00:00`),
  );

/**
 * Short date for tight spots: no year when it is this year ("Dec 3"), the year otherwise
 * ("Jan 4, 2027"). `now` is for tests.
 */
export const shortDate = (value, now = new Date()) => {
  const when = new Date(`${value}T00:00:00`);
  const sameYear = when.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(when);
};

const pad = (value) => String(value).padStart(2, '0');
/** Local calendar date (YYYY-MM-DD). toISOString() would use UTC and show the wrong day near midnight. */
export const localISODate = (when = new Date()) =>
  `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}`;
export const daysAgoISO = (days) => {
  const when = new Date();
  when.setDate(when.getDate() - days);
  return localISODate(when);
};

export const greeting = (when = new Date()) => {
  const hour = when.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
};
export const initials = (name = '') => {
  const letters = String(name)
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');
  return letters || 'U';
};

/**
 * An email address short enough for one line: a long name part keeps its first 9 characters and
 * an ellipsis, the domain stays whole ("demo-de776d0f-067e-…@example.test" → "demo-de77…@example.test").
 */
export function shortEmail(email = '') {
  const at = email.lastIndexOf('@');
  if (at < 0) return email;
  const name = email.slice(0, at);
  return name.length > 12 ? `${name.slice(0, 9)}…${email.slice(at)}` : email;
}

/**
 * The one way account numbers are written in the app: two dots and the last four digits
 * ("••4821"). Accepts the last four, or any stored form such as "•••• 7732".
 */
export function maskedNumber(value = '') {
  const lastFour = String(value).replace(/\D/g, '').slice(-4);
  return lastFour ? `••${lastFour}` : '';
}
