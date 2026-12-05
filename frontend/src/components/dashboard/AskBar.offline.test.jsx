import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AskBar } from './AskBar';
import { api } from '../../services/api';
import { resetAssistantStatus } from '../../services/assistantStatus';

// The online/offline status is cached per page load; start each test fresh.
afterEach(() => resetAssistantStatus());

vi.mock('../../services/api', () => ({ api: { health: vi.fn() } }));

describe('Ask bar and the assistant status', () => {
  let opened;
  beforeEach(() => {
    opened = vi.fn();
    window.addEventListener('open-chat', opened);
    return () => window.removeEventListener('open-chat', opened);
  });

  it('is disabled with a plain explanation when the assistant is offline', async () => {
    api.health.mockResolvedValue({ status: 'ok', llm: { configured: false } });
    render(<AskBar />);
    const input = screen.getByRole('textbox', { name: 'Ask Finora a question' });
    await waitFor(() => expect(input).toBeDisabled());
    expect(input).toHaveAttribute('placeholder', 'Offline');
    expect(screen.getByRole('button', { name: 'Send to Ask Finora' })).toBeDisabled();
  });

  it('works normally when the assistant is available', async () => {
    api.health.mockResolvedValue({ status: 'ok', llm: { configured: true } });
    render(<AskBar />);
    const input = screen.getByRole('textbox', { name: 'Ask Finora a question' });
    await waitFor(() => expect(api.health).toHaveBeenCalled());
    expect(input).toBeEnabled();
    fireEvent.change(input, { target: { value: 'What is my balance?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send to Ask Finora' }));
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it('stays usable if the health check itself fails (no false "offline")', async () => {
    api.health.mockRejectedValue(new Error('network'));
    render(<AskBar />);
    await waitFor(() => expect(api.health).toHaveBeenCalled());
    expect(screen.getByRole('textbox', { name: 'Ask Finora a question' })).toBeEnabled();
  });
});
