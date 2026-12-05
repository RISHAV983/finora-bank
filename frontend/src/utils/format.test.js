import { describe, expect, it } from 'vitest';
import {
  daysAgoISO,
  greeting,
  initials,
  localISODate,
  maskedNumber,
  shortDate,
  shortEmail,
} from './format';

describe('format helpers', () => {
  it('writes every account number one way: two dots and the last four digits', () => {
    expect(maskedNumber('4821')).toBe('••4821');
    expect(maskedNumber('•••• 7732')).toBe('••7732'); // beneficiaries saved in the old format
    expect(maskedNumber('•••• •••• 4821')).toBe('••4821');
    expect(maskedNumber('')).toBe('');
    expect(maskedNumber(undefined)).toBe('');
  });

  it('builds a local calendar date rather than a UTC one', () => {
    expect(localISODate(new Date(2026, 10, 5, 0, 30))).toBe('2026-11-05');
    expect(localISODate(new Date(2026, 0, 9, 23, 59))).toBe('2026-01-09');
  });

  it('returns ISO dates for relative days', () => {
    expect(daysAgoISO(0)).toBe(localISODate());
    expect(daysAgoISO(3)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(daysAgoISO(3) < daysAgoISO(1)).toBe(true);
  });

  it('chooses a greeting for the time of day', () => {
    expect(greeting(new Date(2026, 10, 5, 8))).toBe('Good morning');
    expect(greeting(new Date(2026, 10, 5, 14))).toBe('Good afternoon');
    expect(greeting(new Date(2026, 10, 5, 21))).toBe('Good evening');
  });

  it('derives avatar initials from the signed-in name', () => {
    expect(initials('Rishav Kumar Singh')).toBe('RK');
    expect(initials('  priya  ')).toBe('P');
    expect(initials('')).toBe('U');
    expect(initials(undefined)).toBe('U');
  });
});

describe('shortEmail', () => {
  it('shortens a long name part and keeps the domain', () => {
    expect(shortEmail('demo-de776d0f-067e-4b48-b1bf@example.test')).toBe('demo-de77…@example.test');
  });
  it('leaves ordinary addresses alone', () => {
    expect(shortEmail('sam@example.test')).toBe('sam@example.test');
    expect(shortEmail('')).toBe('');
  });
});

describe('shortDate', () => {
  const now = new Date('2026-11-30T12:00:00');
  it('drops the year for dates in the current year', () => {
    expect(shortDate('2026-12-11', now)).toBe('Dec 11');
  });
  it('keeps the year for other years', () => {
    expect(shortDate('2027-01-04', now)).toBe('Jan 4, 2027');
  });
});
