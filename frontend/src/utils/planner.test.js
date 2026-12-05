import { describe, expect, it } from 'vitest';
import { depositSummary, loanSummary, monthlyEmi } from './planner';

describe('planner maths', () => {
  it('matches the standard EMI formula', () => {
    expect(loanSummary(2500000, 10.25, 5)).toEqual({
      emi: 53426,
      payable: 3205540,
      interest: 705540,
      principal: 2500000,
    });
  });
  it('handles a zero interest rate', () => {
    expect(monthlyEmi(1200, 0, 1)).toBe(100);
  });
  it('compounds fixed deposits quarterly', () => {
    expect(depositSummary(10000, 6.5, 3)).toEqual({
      maturity: 12134,
      interest: 2134,
      principal: 10000,
    });
  });
});
