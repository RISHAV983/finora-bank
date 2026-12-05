import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  api,
  apiRequest,
  clearSession,
  hasSessionHint,
  markSignedIn,
  purgeLegacyToken,
  SESSION_EXPIRED_EVENT,
} from './api';

afterEach(() => {
  vi.unstubAllGlobals();
  clearSession();
  window.localStorage.clear();
});

describe('apiRequest', () => {
  it('returns JSON for a successful response', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => ({ status: 'ok' }),
      }),
    );
    await expect(apiRequest('/health')).resolves.toEqual({ status: 'ok' });
  });

  it('surfaces a useful backend validation message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        headers: { get: () => 'application/json' },
        json: async () => ({ error: 'Message is required.' }),
      }),
    );
    await expect(apiRequest('/chat')).rejects.toThrow('Message is required.');
  });

  it('does not accept a malformed simulated transfer response as success', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 201,
        headers: { get: () => 'application/json' },
        json: async () => ({ message: 'Unexpected response' }),
      }),
    );
    await expect(api.transfer({ amount: 10 })).rejects.toThrow('unexpected transfer response');
  });

  it('explains a connection failure in beginner-friendly language', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(apiRequest('/health')).rejects.toThrow('Start the Flask backend');
  });

  const unauthorized = () =>
    vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      headers: { get: () => 'application/json' },
      json: async () => ({ error: 'Your session is invalid or expired. Please sign in again.' }),
    });

  it('clears the session hint and announces an expired session on a protected 401', async () => {
    markSignedIn();
    const listener = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, listener);
    vi.stubGlobal('fetch', unauthorized());
    await expect(apiRequest('/accounts')).rejects.toThrow('session is invalid or expired');
    window.removeEventListener(SESSION_EXPIRED_EVENT, listener);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(hasSessionHint()).toBe(false);
  });

  it('does not treat a wrong password on sign-in as an expired session', async () => {
    markSignedIn();
    const listener = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, listener);
    vi.stubGlobal('fetch', unauthorized());
    await expect(apiRequest('/auth/login', { method: 'POST', body: '{}' })).rejects.toThrow();
    window.removeEventListener(SESSION_EXPIRED_EVENT, listener);
    expect(listener).not.toHaveBeenCalled();
    expect(hasSessionHint()).toBe(true);
  });

  it('sends beneficiary saves to the matching endpoints', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      headers: { get: () => 'application/json' },
      json: async () => ({ id: 'ben-1' }),
    });
    vi.stubGlobal('fetch', fetchMock);
    await api.createBeneficiary({ name: 'N', bank: 'B', lastFour: '1234' });
    await api.updateBeneficiary('ben 1', { name: 'N', bank: 'B', lastFour: '1234' });
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/beneficiaries$/);
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
    expect(fetchMock.mock.calls[1][0]).toMatch(/\/beneficiaries\/ben%201$/);
    expect(fetchMock.mock.calls[1][1].method).toBe('PUT');
  });

  const okJson = (body) =>
    vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: () => 'application/json' },
      json: async () => body,
    });

  it('sends the session cookie and, for writes only, the CSRF token it was given', async () => {
    const fetchMock = okJson({ user: { id: 1 }, csrfToken: 'csrf-abc' });
    vi.stubGlobal('fetch', fetchMock);
    await api.login({ email: 'a@example.test', password: 'password-123' });
    await api.accounts();
    await api.createBeneficiary({ name: 'N', bank: 'B', lastFour: '1234' });
    const [, loginInit] = fetchMock.mock.calls[0];
    const [, readInit] = fetchMock.mock.calls[1];
    const [, writeInit] = fetchMock.mock.calls[2];
    expect(loginInit.credentials).toBe('include');
    expect(loginInit.headers['X-Finora-Session']).toBe('cookie');
    expect(readInit.headers['X-CSRF-Token']).toBeUndefined();
    expect(writeInit.headers['X-CSRF-Token']).toBe('csrf-abc');
  });

  it('never stores a credential in localStorage and never sends an Authorization header', async () => {
    const fetchMock = okJson({ user: { id: 1 }, csrfToken: 'csrf-abc' });
    vi.stubGlobal('fetch', fetchMock);
    await api.login({ email: 'a@example.test', password: 'password-123' });
    markSignedIn();
    expect(Object.keys(window.localStorage)).toEqual(['finoraSignedIn']);
    expect(window.localStorage.getItem('finoraSignedIn')).toBe('1');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined();
  });

  it('forgets the CSRF token when the session is cleared', async () => {
    const fetchMock = okJson({ csrfToken: 'csrf-abc' });
    vi.stubGlobal('fetch', fetchMock);
    await api.me();
    clearSession();
    await api.createConversation();
    expect(fetchMock.mock.calls[1][1].headers['X-CSRF-Token']).toBeUndefined();
  });

  it('removes a bearer token left in localStorage by an older version', () => {
    window.localStorage.setItem('finoraAuthToken', 'old-secret');
    purgeLegacyToken();
    expect(window.localStorage.getItem('finoraAuthToken')).toBeNull();
  });

  it('explains an unreachable backend behind the dev proxy (502 without a JSON body)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 502,
        headers: { get: () => 'text/plain' },
      }),
    );
    await expect(apiRequest('/accounts')).rejects.toThrow('Start the Flask backend');
  });
});

describe('chatStream', () => {
  const encoder = new TextEncoder();
  const sse = (event, data) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  // A fetch Response whose body arrives in the given network chunks.
  const streamResponse = (chunks) => ({
    ok: true,
    status: 200,
    headers: { get: () => 'text/event-stream; charset=utf-8' },
    body: new ReadableStream({
      start(controller) {
        chunks.forEach((chunk) => controller.enqueue(encoder.encode(chunk)));
        controller.close();
      },
    }),
  });

  it('calls onDelta for each piece and resolves with the whole reply and labels', async () => {
    const body =
      sse('delta', { text: 'Your total ' }) +
      sse('delta', { text: 'is $37,340.55.' }) +
      sse('done', { aiGenerated: true, testProvider: false, provider: 'openai' });
    // Split mid-event, the way a network can deliver it.
    const fetchMock = vi
      .fn()
      .mockResolvedValue(streamResponse([body.slice(0, 23), body.slice(23)]));
    vi.stubGlobal('fetch', fetchMock);
    const pieces = [];
    const result = await api.chatStream('balance?', 'c1', { onDelta: (t) => pieces.push(t) });
    expect(pieces).toEqual(['Your total ', 'is $37,340.55.']);
    expect(result).toEqual({
      reply: 'Your total is $37,340.55.',
      aiGenerated: true,
      testProvider: false,
      provider: 'openai',
    });
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/chat/stream');
    expect(options.method).toBe('POST');
    expect(options.credentials).toBe('include');
    expect(JSON.parse(options.body)).toEqual({ message: 'balance?', conversationId: 'c1' });
  });

  it('rejects with the server message when the reply never starts', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        headers: { get: () => 'application/json' },
        json: async () => ({
          error: 'The AI assistant is not configured.',
          code: 'llm_not_configured',
        }),
      }),
    );
    await expect(api.chatStream('hi', 'c1')).rejects.toMatchObject({
      message: 'The AI assistant is not configured.',
      status: 503,
      partial: '',
    });
  });

  it('reports a session that expired, like every other request', async () => {
    const listener = vi.fn();
    window.addEventListener(SESSION_EXPIRED_EVENT, listener);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        headers: { get: () => 'application/json' },
        json: async () => ({ error: 'Sign in again.' }),
      }),
    );
    await expect(api.chatStream('hi', 'c1')).rejects.toThrow('Sign in again.');
    expect(listener).toHaveBeenCalledTimes(1);
    window.removeEventListener(SESSION_EXPIRED_EVENT, listener);
  });

  it('keeps the text received so far when the reply fails part-way', async () => {
    const body =
      sse('delta', { text: 'Your balance ' }) +
      sse('error', { error: 'The AI assistant took too long to respond.', code: 'llm_timeout' });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(streamResponse([body])));
    await expect(api.chatStream('hi', 'c1')).rejects.toMatchObject({
      message: 'The AI assistant took too long to respond.',
      code: 'llm_timeout',
      partial: 'Your balance ',
    });
  });

  it('treats a stream that ends without "done" as cut off, keeping the partial text', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(streamResponse([sse('delta', { text: 'Half a' })])),
    );
    await expect(api.chatStream('hi', 'c1')).rejects.toMatchObject({
      message: expect.stringMatching(/cut off/),
      partial: 'Half a',
    });
  });

  it('rejects with an AbortError when the user stops the reply', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((_, { signal }) =>
        Promise.resolve({
          ok: true,
          status: 200,
          headers: { get: () => 'text/event-stream' },
          body: new ReadableStream({
            start(controller) {
              controller.enqueue(encoder.encode(sse('delta', { text: 'Started ' })));
              signal.addEventListener('abort', () =>
                controller.error(new DOMException('Stopped', 'AbortError')),
              );
            },
          }),
        }),
      ),
    );
    const stop = new AbortController();
    const pending = api.chatStream('hi', 'c1', {
      signal: stop.signal,
      onDelta: () => stop.abort(),
    });
    await expect(pending).rejects.toMatchObject({ name: 'AbortError', partial: 'Started ' });
  });

  it('falls back to the whole-reply endpoint when the browser cannot read streams', async () => {
    vi.stubGlobal('ReadableStream', undefined);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      headers: { get: () => 'application/json' },
      json: async () => ({ reply: 'Whole reply.', aiGenerated: true }),
    });
    vi.stubGlobal('fetch', fetchMock);
    const pieces = [];
    const result = await api.chatStream('hi', 'c1', { onDelta: (t) => pieces.push(t) });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/chat');
    expect(pieces).toEqual(['Whole reply.']);
    expect(result.reply).toBe('Whole reply.');
  });
});
