import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Chatbot from './Chatbot';
import { api } from '../services/api';
import { resetAssistantStatus } from '../services/assistantStatus';

// The online/offline status is cached per page load; start each test fresh.
afterEach(() => resetAssistantStatus());

vi.mock('../services/api', () => ({
  api: {
    chat: vi.fn(),
    chatStream: vi.fn(),
    conversations: vi.fn(),
    createConversation: vi.fn(),
    conversationMessages: vi.fn(),
    deleteConversation: vi.fn(),
    health: vi.fn(),
  },
}));

// vite.config.js sets restoreMocks, which resets mock implementations before each
// test, so default resolved values must be re-armed here rather than in vi.mock().
beforeEach(() => {
  api.conversations.mockResolvedValue([]);
  api.createConversation.mockResolvedValue({ id: 'conversation-test' });
  api.conversationMessages.mockResolvedValue([]);
  api.deleteConversation.mockResolvedValue({ status: 'deleted' });
  api.health.mockResolvedValue({ status: 'ok', llm: { configured: true } });
});

describe('Chatbot', () => {
  it('has one close button: the floating button hides while the panel is open', async () => {
    render(<Chatbot />);
    const fab = screen.getByRole('button', { name: 'Ask Finora' });
    fireEvent.click(fab);
    expect(await screen.findByRole('region', { name: 'Ask Finora' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ask Finora' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /close/i })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close Ask Finora' }));
    expect(screen.queryByRole('region', { name: 'Ask Finora' })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Ask Finora' })).toHaveFocus());
  });

  it('opens with a one-line welcome and keeps the details behind a link', async () => {
    render(<Chatbot />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask Finora' }));
    expect(
      await screen.findByText('Hi, I’m Ask Finora. Ask me about your accounts, spending or bills.'),
    ).toBeInTheDocument();
    expect(screen.getByText('About these answers')).toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('keeps earlier conversations behind the history icon', async () => {
    api.conversations.mockResolvedValue([{ id: 'c1', title: 'Card question' }]);
    api.conversationMessages.mockResolvedValue([
      { role: 'user', content: 'How do I freeze my card?', createdAt: '2026-11-29T10:00:00Z' },
    ]);
    render(<Chatbot />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask Finora' }));
    const history = await screen.findByRole('button', { name: 'Conversation history' });
    await waitFor(() => expect(history).not.toBeDisabled());
    fireEvent.click(history);
    expect(screen.getByRole('button', { name: 'New chat' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Card question' }));
    expect(await screen.findByText('How do I freeze my card?')).toBeInTheDocument();
    expect(api.conversationMessages).toHaveBeenCalledWith('c1');
  });

  it('renders a friendly fallback instead of crashing when the API is unavailable', async () => {
    api.chatStream.mockRejectedValue(
      Object.assign(
        new Error(
          'Cannot connect to the demo API. Start the Flask backend at http://127.0.0.1:5000.',
        ),
        { partial: '' },
      ),
    );
    render(<Chatbot />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask Finora' }));
    fireEvent.click(screen.getByRole('button', { name: 'What is my current balance?' }));
    await waitFor(() =>
      expect(document.querySelector('.bubble-error')).toHaveTextContent(
        'Ask Finora couldn’t answer just now. Please try again in a moment.',
      ),
    );
    // Setup details (backend URL, Flask) stay in the console, never on screen.
    expect(screen.queryByText(/Flask|127\.0\.0\.1/)).not.toBeInTheDocument();
  });

  it('shows the assistant reply after a successful request', async () => {
    api.chatStream.mockImplementation(async (message, id, { onDelta }) => {
      onDelta('Your demo balance is $100.00.');
      return { reply: 'Your demo balance is $100.00.', aiGenerated: true };
    });
    render(<Chatbot />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask Finora' }));
    fireEvent.click(screen.getByRole('button', { name: 'What is my current balance?' }));
    await waitFor(() =>
      expect(screen.getByText('Your demo balance is $100.00.')).toBeInTheDocument(),
    );
  });

  it('opens when an Ask Finora box asks for it', () => {
    render(<Chatbot />);
    expect(screen.queryByRole('region', { name: 'Ask Finora' })).not.toBeInTheDocument();
    act(() => {
      window.dispatchEvent(new Event('open-chat'));
    });
    expect(screen.getByRole('region', { name: 'Ask Finora' })).toBeInTheDocument();
  });

  describe('streaming replies', () => {
    // A chatStream mock whose pieces are released one at a time by the test.
    function controllableStream() {
      const control = {};
      api.chatStream.mockImplementation(
        (message, id, { onDelta, signal }) =>
          new Promise((resolve, reject) => {
            let text = '';
            control.piece = (piece) =>
              act(() => {
                text += piece;
                onDelta(piece);
              });
            control.finish = () =>
              act(async () => resolve({ reply: text, aiGenerated: true, testProvider: false }));
            control.fail = (message, code) =>
              act(async () => reject(Object.assign(new Error(message), { partial: text, code })));
            signal.addEventListener('abort', () =>
              reject(Object.assign(new DOMException('Stopped', 'AbortError'), { partial: text })),
            );
          }),
      );
      return control;
    }

    async function ask() {
      render(<Chatbot />);
      fireEvent.click(screen.getByRole('button', { name: 'Ask Finora' }));
      fireEvent.click(screen.getByRole('button', { name: 'What is my current balance?' }));
      await waitFor(() => expect(api.chatStream).toHaveBeenCalled());
    }
    const log = () => screen.getByRole('log', { name: 'Conversation' });

    it('shows the reply growing as words arrive, then finishes it', async () => {
      const stream = controllableStream();
      await ask();
      expect(screen.getByLabelText('Assistant is typing')).toBeInTheDocument();
      stream.piece('Your total ');
      expect(screen.queryByLabelText('Assistant is typing')).not.toBeInTheDocument();
      expect(log()).toHaveTextContent('Your total');
      expect(log()).toHaveAttribute('aria-busy', 'true'); // screen readers wait for the whole reply
      stream.piece('is $37,340.55.');
      expect(log()).toHaveTextContent('Your total is $37,340.55.');
      expect(log().querySelector('.is-streaming')).not.toBeNull();
      await stream.finish();
      expect(log()).toHaveAttribute('aria-busy', 'false');
      expect(log().querySelector('.is-streaming')).toBeNull();
      expect(screen.getByRole('textbox', { name: 'Message assistant' })).not.toBeDisabled();
    });

    it('lets the user stop a reply, keeping the words already shown', async () => {
      const stream = controllableStream();
      await ask();
      stream.piece('Your total balance ');
      fireEvent.click(screen.getByRole('button', { name: 'Stop reply' }));
      await waitFor(() =>
        expect(screen.getByText(/Your total balance\s+\(Reply stopped\.\)/)).toBeInTheDocument(),
      );
      expect(screen.queryByRole('button', { name: 'Stop reply' })).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Send message' })).toBeInTheDocument();
      expect(document.querySelector('.bubble-error')).toBeNull(); // stopping is not an error
    });

    it('keeps the partial reply and explains the problem when it fails part-way', async () => {
      const stream = controllableStream();
      await ask();
      stream.piece('Your balance ');
      await stream.fail('The AI assistant took too long to respond.', 'llm_timeout');
      expect(screen.getByText(/Your balance\s+\(Reply interrupted\.\)/)).toBeInTheDocument();
      expect(document.querySelector('.bubble-error')).toHaveTextContent('took too long');
    });

    it('stops a reply that is still arriving when the chat is removed', async () => {
      let aborted = false;
      api.chatStream.mockImplementation(
        (message, id, { signal }) =>
          new Promise(() => signal.addEventListener('abort', () => (aborted = true))),
      );
      const { unmount } = render(<Chatbot />);
      fireEvent.click(screen.getByRole('button', { name: 'Ask Finora' }));
      fireEvent.click(screen.getByRole('button', { name: 'What is my current balance?' }));
      await waitFor(() => expect(api.chatStream).toHaveBeenCalled());
      unmount();
      expect(aborted).toBe(true);
    });
  });
});

describe('Chatbot when Ask Finora is offline', () => {
  it('says so as soon as the panel opens, before anyone types', async () => {
    api.health.mockResolvedValue({ status: 'ok', llm: { configured: false } });
    render(<Chatbot />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask Finora' }));
    expect(await screen.findByText('Ask Finora is offline')).toBeInTheDocument();
    expect(screen.getByText('Offline right now')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Message assistant' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Send message' })).toBeDisabled();
    // No invitation to ask, and no suggested questions that would only fail.
    expect(screen.queryByText(/Ask me about your accounts/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'What is my current balance?' })).toBeNull();
    expect(api.chatStream).not.toHaveBeenCalled();
  });

  it('turns offline with a calm message when the server reports a setup problem', async () => {
    api.chatStream.mockRejectedValue(
      Object.assign(new Error('The AI assistant is not configured.'), {
        code: 'llm_not_configured',
        partial: '',
      }),
    );
    render(<Chatbot />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask Finora' }));
    fireEvent.click(screen.getByRole('button', { name: 'What is my current balance?' }));
    expect(await screen.findByText('Ask Finora is offline')).toBeInTheDocument();
    expect(screen.getByText(/Everything else in the app still works/)).toBeInTheDocument();
    expect(document.querySelector('.bubble-error')).toBeNull(); // a state, not an error
    expect(screen.queryByText(/OPENAI|\.env|Flask/)).not.toBeInTheDocument();
  });

  it('checks again from the Try again button', async () => {
    api.health.mockResolvedValueOnce({ status: 'ok', llm: { configured: false } });
    render(<Chatbot />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask Finora' }));
    expect(await screen.findByText('Ask Finora is offline')).toBeInTheDocument();
    api.health.mockResolvedValueOnce({ status: 'ok', llm: { configured: true } });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('button', { name: 'What is my current balance?' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Ask Finora is offline')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Message assistant' })).toBeEnabled();
  });
});
