import { describe, expect, it } from 'vitest';
import { BILL_PROVIDERS } from './billProviders';

describe('bill providers', () => {
  it('gives each provider one specific category, never a catch-all', () => {
    const names = BILL_PROVIDERS.map((p) => p.provider);
    expect(new Set(names).size).toBe(names.length);
    for (const { category } of BILL_PROVIDERS) {
      expect(category).toBeTruthy();
      expect(['Bills', 'Utilities']).not.toContain(category);
    }
  });
});
