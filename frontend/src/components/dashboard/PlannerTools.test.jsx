import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import PlannerTools from './PlannerTools';

describe('PlannerTools', () => {
  it('shows amounts with commas and accepts typed digits or commas', () => {
    render(<PlannerTools />);
    const amount = screen.getByLabelText('Loan amount (dollars)');
    expect(amount).toHaveValue('25,000');
    fireEvent.change(amount, { target: { value: '40000' } });
    fireEvent.blur(amount);
    expect(amount).toHaveValue('40,000');
    fireEvent.change(amount, { target: { value: '1,500,000' } });
    fireEvent.blur(amount);
    expect(amount).toHaveValue('100,000'); // clamped to the personal-loan maximum
  });

  it('starts the interest rate inside its range and labels the tenure unit', () => {
    render(<PlannerTools />);
    const rate = screen.getByLabelText('Interest rate', { selector: 'input[type=range]' });
    expect(Number(rate.min)).toBeLessThan(Number(rate.value));
    expect(rate.min).toBe('8');
    expect(screen.getByText('years', { selector: '.planner-unit' })).toBeInTheDocument();
  });

  it('resets the current calculator', () => {
    render(<PlannerTools />);
    const amount = screen.getByLabelText('Loan amount (dollars)');
    fireEvent.change(amount, { target: { value: '5000' } });
    fireEvent.blur(amount);
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(amount).toHaveValue('25,000');
  });
});
