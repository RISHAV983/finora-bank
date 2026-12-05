import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Users } from 'lucide-react';
import { EmptyState } from './UI';

describe('EmptyState', () => {
  it('shows the yellow brand badge, the title, the message and an optional next step', () => {
    const onAdd = vi.fn();
    const { container } = render(
      <EmptyState
        icon={Users}
        title="No beneficiaries yet"
        message="Add someone once."
        action={
          <button type="button" onClick={onAdd}>
            Add beneficiary
          </button>
        }
      />,
    );
    const badge = container.querySelector('.empty-state-art');
    expect(badge).toBeInTheDocument();
    expect(badge).toHaveAttribute('aria-hidden', 'true'); // decorative
    expect(screen.getByText('No beneficiaries yet')).toBeInTheDocument();
    expect(screen.getByText('Add someone once.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add beneficiary' }));
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it('works without an icon or action', () => {
    const { container } = render(<EmptyState title="Nothing due" message="Bills show here." />);
    expect(container.querySelector('.empty-state-art svg')).toBeInTheDocument();
    expect(container.querySelector('.empty-state-action')).toBeNull();
  });
});
