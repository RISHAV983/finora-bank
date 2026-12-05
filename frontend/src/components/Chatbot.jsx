import { useEffect, useRef, useState } from 'react';
import {
  CloudOff,
  History,
  MessageSquarePlus,
  RotateCw,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { MoreMenu } from './UI';
import { api } from '../services/api';
import {
  checkAssistant,
  describeChatError,
  markAssistantOffline,
  markAssistantOnline,
  useAssistantStatus,
} from '../services/assistantStatus';

const suggestions = [
  'What is my current balance?',
  'Show my recent transactions',
  'How do I transfer money?',
  'How can I block my card?',
  'What are my upcoming payments?',
  'Where can I find my account details?',
];
// One line to start; the fuller note sits behind an "About these answers" link in the bubble.
const ABOUT_ANSWERS =
  'Ask Finora is an AI assistant. It only sees this demo’s fictional accounts and transactions, its answers can be wrong, and it cannot move money or change anything for you.';
const makeWelcome = (
  text = 'Hi, I’m Ask Finora. Ask me about your accounts, spending or bills.',
) => ({
  role: 'assistant',
  text,
  details: ABOUT_ANSWERS,
  time: new Date().toISOString(),
});
const welcomeMessage = makeWelcome();

export default function Chatbot({ hidden = false }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([welcomeMessage]);
  const [input, setInput] = useState('');
  // typing: waiting for the first words. streaming: words are arriving.
  const [typing, setTyping] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const busy = typing || streaming;
  // Known at start-up from /api/health, so the offline state shows before anyone types.
  const offline = useAssistantStatus() === 'offline';
  const [rechecking, setRechecking] = useState(false);
  const [conversationId, setConversationId] = useState(null);
  const [conversations, setConversations] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const endRef = useRef(null);
  const inputRef = useRef(null);
  const fabRef = useRef(null);
  // Closing hands focus back to whatever opens the chat on this screen: the floating button
  // (it reappears once the panel is gone) or, on phones where it is hidden, the tab bar button.
  function closeChat() {
    setOpen(false);
    window.setTimeout(() => {
      const fab = fabRef.current;
      const target =
        fab && window.getComputedStyle(fab).display !== 'none'
          ? fab
          : document.querySelector('.tab-bar button[aria-expanded]');
      target?.focus();
    }, 0);
  }
  const abortRef = useRef(null);

  // Stop a reply that is still arriving if the chat goes away (sign-out, leaving the app).
  useEffect(() => () => abortRef.current?.abort(), []);

  // Effects must be synchronous; React expects a cleanup function or nothing.
  useEffect(() => {
    // Instant while words stream in: smooth scrolling on every word lags behind the text.
    endRef.current?.scrollIntoView({ behavior: streaming ? 'auto' : 'smooth', block: 'nearest' });
  }, [messages, typing, streaming]);

  // Pages open the assistant with this window event. An optional `detail.message` (from the
  // dashboard's "Ask Finora" and "Tell us about your issue" boxes) is sent once the window is open.
  const [pendingMessage, setPendingMessage] = useState('');
  useEffect(() => {
    const openFromPage = (event) => {
      setOpen(true);
      window.setTimeout(() => inputRef.current?.focus(), 0);
      const message = event.detail?.message;
      if (typeof message === 'string' && message.trim()) setPendingMessage(message.trim());
    };
    // The mobile tab bar's Assistant tab toggles the window, like the floating button does.
    const toggleFromTab = () => setOpen((current) => !current);
    window.addEventListener('open-chat', openFromPage);
    window.addEventListener('toggle-chat', toggleFromTab);
    return () => {
      window.removeEventListener('open-chat', openFromPage);
      window.removeEventListener('toggle-chat', toggleFromTab);
    };
  }, []);

  // Tell the tab bar whether the window is showing, so its Assistant tab reflects the state.
  const showing = open && !hidden;
  useEffect(() => {
    // Also kept on <html> so an Ask Finora bar that mounts later knows the chat is already open.
    document.documentElement.dataset.chatOpen = String(showing);
    window.dispatchEvent(new CustomEvent('chat-state', { detail: { open: showing } }));
  }, [showing]);

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
      setHistoryLoading(true);
      api
        .conversations()
        .then((items) => setConversations(items))
        .catch((error) => console.error('Unable to load saved conversations:', error))
        .finally(() => setHistoryLoading(false));
    }
  }, [open]);

  const sendRef = useRef(null);
  useEffect(() => {
    if (open && pendingMessage && sendRef.current) {
      sendRef.current(pendingMessage);
      setPendingMessage('');
    }
  }, [open, pendingMessage]);

  // Replace the text of the reply that is streaming in (it is always the last message).
  const updateReply = (change) =>
    setMessages((current) => {
      const last = current[current.length - 1];
      if (!last?.streaming) return current;
      return [...current.slice(0, -1), { ...last, ...change(last) }];
    });

  async function send(text = input) {
    const value = text.trim();
    if (!value || busy || offline) return;

    setInput('');
    setMessages((current) => [
      ...current,
      { role: 'user', text: value, time: new Date().toISOString() },
    ]);
    setTyping(true);
    const controller = new AbortController();
    abortRef.current = controller;
    let started = false;
    const onDelta = (piece) => {
      if (!started) {
        // First words: swap the typing dots for the reply bubble.
        started = true;
        setTyping(false);
        setStreaming(true);
        setMessages((current) => [
          ...current,
          { role: 'assistant', text: piece, time: new Date().toISOString(), streaming: true },
        ]);
      } else {
        updateReply((last) => ({ text: last.text + piece }));
      }
    };

    try {
      let activeConversationId = conversationId;
      if (!activeConversationId) {
        const created = await api.createConversation(value.slice(0, 60));
        activeConversationId = created.id;
        setConversationId(activeConversationId);
      }
      const data = await api.chatStream(value, activeConversationId, {
        onDelta,
        signal: controller.signal,
      });
      if (data?.aiGenerated !== true && data?.testProvider !== true) {
        throw new Error(
          'The backend did not confirm an AI-generated response. Check the server configuration.',
        );
      }
      markAssistantOnline();
      const labels = {
        aiGenerated: data.aiGenerated === true,
        testProvider: data.testProvider === true,
      };
      if (started) {
        updateReply(() => ({ ...labels, streaming: false }));
      } else {
        const reply =
          typeof data?.reply === 'string' && data.reply.trim()
            ? data.reply
            : 'The AI assistant returned an empty response. Please try again.';
        setMessages((current) => [
          ...current,
          { role: 'assistant', text: reply, time: new Date().toISOString(), ...labels },
        ]);
      }
    } catch (error) {
      const stopped = error.name === 'AbortError';
      if (started) {
        // Keep what was written, marked the same way the server saved it.
        const note = stopped ? '(Reply stopped.)' : '(Reply interrupted.)';
        updateReply((last) => ({ text: `${last.text.trimEnd()}\n\n${note}`, streaming: false }));
      }
      if (stopped) {
        if (!started)
          setMessages((current) => [
            ...current,
            { role: 'assistant', text: '(Reply stopped.)', time: new Date().toISOString() },
          ]);
      } else {
        // Details stay in the console for developers; the user only sees plain words.
        console.error('Finora chatbot request failed:', error);
        const problem = describeChatError(error);
        if (problem.offline) markAssistantOffline();
        setMessages((current) => [
          ...current,
          {
            role: 'assistant',
            text: problem.text,
            time: new Date().toISOString(),
            // Offline is a state, explained calmly; only a one-off failure is styled as an error.
            error: !problem.offline,
          },
        ]);
      }
    } finally {
      abortRef.current = null;
      setTyping(false);
      setStreaming(false);
      api
        .conversations()
        .then(setConversations)
        .catch(() => {});
    }
  }

  function stopReply() {
    abortRef.current?.abort();
  }

  function startNewConversation() {
    setConversationId(null);
    setMessages([makeWelcome('New conversation. What would you like to know?')]);
  }

  async function recheck() {
    setRechecking(true);
    await checkAssistant({ force: true });
    setRechecking(false);
  }

  async function clearConversation() {
    try {
      if (conversationId) await api.deleteConversation(conversationId);
      setConversations(await api.conversations());
      startNewConversation();
    } catch (error) {
      console.error('Unable to delete conversation:', error);
    }
  }

  async function openConversation(id) {
    try {
      const saved = await api.conversationMessages(id);
      setConversationId(id);
      setMessages(
        saved.map((item) => ({
          role: item.role,
          text: item.content,
          time: item.createdAt,
          aiGenerated: item.role === 'assistant',
        })),
      );
    } catch (error) {
      console.error('Unable to open conversation:', error);
      setMessages((current) => [
        ...current,
        {
          role: 'assistant',
          text: 'That conversation couldn’t be opened. Please try again.',
          time: new Date().toISOString(),
          error: true,
        },
      ]);
    }
  }

  sendRef.current = send;
  const offlineNotice = offline && (
    <div className="chat-offline" role="status">
      <CloudOff size={22} aria-hidden="true" />
      <div>
        <strong>Ask Finora is offline</strong>
        <p>
          It can’t answer questions right now. Everything else still works: balances, transfers,
          bills and cards.
        </p>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={recheck}
          disabled={rechecking}
        >
          <RotateCw size={15} aria-hidden="true" />
          {rechecking ? 'Checking…' : 'Try again'}
        </button>
      </div>
    </div>
  );
  // An invitation to ask would contradict the offline notice, so a fresh chat shows no welcome.
  const visibleMessages = offline && messages.length === 1 ? [] : messages;

  return (
    <>
      {open && !hidden && (
        <section
          className="chat-window"
          aria-label="Ask Finora"
          onKeyDown={(event) => {
            if (event.key === 'Escape') closeChat();
          }}
        >
          <div className="chat-head">
            <div className="chat-head-top">
              <div className="chat-head-title">
                <strong>
                  <Sparkles size={18} aria-hidden="true" /> Ask Finora
                </strong>
                {/* One short line, even on a phone; "About these answers" explains in full. */}
                <small>
                  {offline
                    ? 'Offline right now'
                    : messages.some((item) => item.testProvider)
                      ? 'Test provider · not AI'
                      : 'AI answers · demo data'}
                </small>
              </div>
              <div className="chat-head-actions">
                {/* Earlier conversations live behind this icon instead of a dropdown that used
                    to be the first thing in the panel. */}
                <MoreMenu
                  label="Conversation history"
                  title="Conversation history"
                  icon={History}
                  buttonClassName="chat-icon"
                  disabled={historyLoading || busy}
                  items={[
                    {
                      key: 'new',
                      label: 'New chat',
                      icon: MessageSquarePlus,
                      onSelect: startNewConversation,
                      current: !conversationId,
                    },
                    ...conversations.map((item) => ({
                      key: item.id,
                      label: item.title,
                      onSelect: () => openConversation(item.id),
                      current: item.id === conversationId,
                    })),
                  ]}
                />
                <button
                  type="button"
                  className="chat-icon"
                  onClick={clearConversation}
                  disabled={busy}
                  aria-label="Delete conversation"
                  title="Delete conversation"
                >
                  <Trash2 size={18} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="chat-icon"
                  onClick={closeChat}
                  aria-label="Close Ask Finora"
                  title="Close"
                >
                  <X size={20} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
          {/* Offline: at the top of a fresh chat, or under the conversation when there is one. */}
          {visibleMessages.length === 0 && offlineNotice}
          <div
            className="chat-messages"
            role="log"
            aria-live="polite"
            aria-relevant="additions text"
            aria-label="Conversation"
            // While words stream in, screen readers wait and read the finished reply once,
            // instead of announcing every word.
            aria-busy={streaming}
          >
            {visibleMessages.map((message, index) => (
              <div key={`${message.role}-${index}`} className={`bubble-row ${message.role}`}>
                <div
                  className={`bubble${message.error ? ' bubble-error' : ''}${message.streaming ? ' is-streaming' : ''}`}
                >
                  <span className="bubble-text">{message.text}</span>
                  {message.details && (
                    <details className="bubble-details">
                      <summary>About these answers</summary>
                      <p>{message.details}</p>
                    </details>
                  )}
                  <time dateTime={message.time || undefined}>
                    {new Date(message.time || Date.now()).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </time>
                </div>
              </div>
            ))}
            {typing && (
              <div className="bubble-row assistant">
                <div className="bubble typing" aria-label="Assistant is typing">
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>
          {visibleMessages.length > 0 && offlineNotice}
          {!offline && messages.length === 1 && (
            <div className="suggestions" aria-label="Suggested questions">
              {suggestions.slice(0, 4).map((suggestion) => (
                <button
                  type="button"
                  key={suggestion}
                  disabled={busy}
                  onClick={() => send(suggestion)}
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}
          <form
            className="chat-input"
            onSubmit={(event) => {
              event.preventDefault();
              send();
            }}
          >
            <input
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={offline ? 'Ask Finora is offline' : 'Ask a question…'}
              aria-label="Message assistant"
              autoComplete="off"
              maxLength={500}
              disabled={busy || offline}
            />
            {busy ? (
              <button
                type="button"
                className="chat-stop"
                onClick={stopReply}
                aria-label="Stop reply"
                title="Stop reply"
              >
                <Square size={16} fill="currentColor" aria-hidden="true" />
              </button>
            ) : (
              <button type="submit" aria-label="Send message" disabled={offline || !input.trim()}>
                <Send size={18} aria-hidden="true" />
              </button>
            )}
          </form>
        </section>
      )}
      {/* The floating button only opens the chat. While the panel is open it steps aside, so the
          panel's own X is the one way to close it. */}
      <button
        type="button"
        ref={fabRef}
        hidden={hidden || open}
        className="chat-fab"
        onClick={() => setOpen(true)}
        aria-label="Ask Finora"
        title="Ask Finora"
      >
        <Sparkles aria-hidden="true" />
      </button>
    </>
  );
}
