// Same-origin by default: Vite proxies /api in development and vercel.json rewrites it in
// production, which is what allows a SameSite=Lax session cookie to be sent.
const BASE_URL = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
const REQUEST_TIMEOUT_MS = 10000;
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const AUTH_ENDPOINTS = /^\/?auth\/(login|register|me|logout)\b/;
const SIGNED_IN_HINT_KEY = 'finoraSignedIn';
const LEGACY_TOKEN_KEY = 'finoraAuthToken';
export const SESSION_EXPIRED_EVENT = 'finora:session-expired';

// The session itself lives in an HttpOnly cookie that scripts cannot read. All the browser keeps is:
//  - the CSRF token, in memory only (the server re-issues it from /auth/me after a reload), and
//  - a non-secret "signed in" hint, so a signed-out visitor does not trigger a pointless 401.
let csrfToken = '';

export function hasSessionHint() {
  try {
    return window.localStorage.getItem(SIGNED_IN_HINT_KEY) === '1';
  } catch {
    return false;
  }
}
export function clearSession() {
  csrfToken = '';
  try {
    window.localStorage.removeItem(SIGNED_IN_HINT_KEY);
  } catch {
    /* Storage may be unavailable. */
  }
}
export function markSignedIn() {
  try {
    window.localStorage.setItem(SIGNED_IN_HINT_KEY, '1');
  } catch {
    /* Storage may be unavailable. */
  }
}
// Earlier versions kept the bearer token in localStorage, where any injected script could read it.
export function purgeLegacyToken() {
  try {
    window.localStorage.removeItem(LEGACY_TOKEN_KEY);
  } catch {
    /* Storage may be unavailable. */
  }
}

const url = (path) => `${BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;

// Headers every request sends: the cookie-session marker, JSON, and the CSRF token on writes.
function requestHeaders(method, hasBody, extra = {}) {
  return {
    Accept: 'application/json',
    'X-Finora-Session': 'cookie',
    ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
    ...(csrfToken && !SAFE_METHODS.has(method) ? { 'X-CSRF-Token': csrfToken } : {}),
    ...extra,
  };
}

// Turns an unsuccessful response into a thrown Error with a readable message, and reports an
// expired session to the app. Shared by normal requests and the chat stream.
function failedResponseError(response, payload, path) {
  // A 401 on a protected call means the session expired or was revoked. Tell the app so it can
  // return to the sign-in screen. Auth endpoints (wrong password, signed-out session probe) are
  // expected to fail with 401/4xx and must not trigger this.
  if (response.status === 401 && !AUTH_ENDPOINTS.test(path)) {
    clearSession();
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }
  // A dev proxy or gateway with nothing behind it answers 502-504 without our JSON error body.
  if ([502, 503, 504].includes(response.status) && !payload.error)
    return new Error(
      'Cannot connect to the demo API. Start the Flask backend at http://127.0.0.1:5000.',
    );
  const error = new Error(payload.error || `Request failed (${response.status}).`);
  error.status = response.status;
  error.payload = payload;
  return error;
}

export async function apiRequest(path, options = {}) {
  const controller = new AbortController();
  const externalSignal = options.signal;
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);
  const abortFromExternal = () => controller.abort(externalSignal?.reason);
  if (externalSignal?.aborted) abortFromExternal();
  else externalSignal?.addEventListener('abort', abortFromExternal, { once: true });
  try {
    const method = (options.method || 'GET').toUpperCase();
    const response = await fetch(url(path), {
      ...options,
      signal: controller.signal,
      credentials: 'include',
      headers: requestHeaders(method, Boolean(options.body), options.headers),
    });
    const contentType = response.headers.get('content-type') || '';
    const payload = contentType.includes('application/json')
      ? await response.json().catch(() => ({}))
      : {};
    if (!response.ok) throw failedResponseError(response, payload, path);
    if (typeof payload.csrfToken === 'string') csrfToken = payload.csrfToken;
    return payload;
  } catch (error) {
    if (error.name === 'AbortError') {
      if (externalSignal?.aborted && !timedOut) throw error;
      throw new Error('The request timed out. Check the backend and try again.');
    }
    if (error instanceof TypeError)
      throw new Error(
        'Cannot connect to the demo API. Start the Flask backend at http://127.0.0.1:5000.',
      );
    throw error;
  } finally {
    clearTimeout(timeoutId);
    externalSignal?.removeEventListener('abort', abortFromExternal);
  }
}

// Waiting this long for the next piece of a streamed reply means the connection has stalled. It
// is an idle limit, not a total one, so a long reply that keeps arriving is never cut off.
const STREAM_IDLE_TIMEOUT_MS = 30000;

/**
 * Chat with the reply streamed as server-sent events. Calls onDelta(text) for each piece as it
 * arrives and resolves with { reply, ...labels } when the reply is complete.
 *
 * - Errors found before the reply starts (rate limit, missing API key...) arrive as a normal JSON
 *   error and reject with its message, exactly like api.chat.
 * - A failure part-way rejects with an Error whose `partial` holds the text received so far.
 * - Aborting through `signal` (the Stop button) rejects with an AbortError carrying `partial`.
 * - If this browser cannot read a stream, it falls back to the whole-reply endpoint.
 */
export async function chatStream(message, conversationId, { onDelta = () => {}, signal } = {}) {
  if (typeof ReadableStream === 'undefined' || typeof TextDecoder === 'undefined')
    return fallbackToWholeReply(message, conversationId, onDelta, signal);

  const path = '/chat/stream';
  const controller = new AbortController();
  let stalled = false;
  let idleTimer;
  const resetIdle = () => {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      stalled = true;
      controller.abort();
    }, STREAM_IDLE_TIMEOUT_MS);
  };
  const abortFromCaller = () => controller.abort(signal?.reason);
  if (signal?.aborted) abortFromCaller();
  else signal?.addEventListener('abort', abortFromCaller, { once: true });

  let reply = '';
  const withPartial = (error) => Object.assign(error, { partial: reply });
  try {
    resetIdle();
    const response = await fetch(url(path), {
      method: 'POST',
      signal: controller.signal,
      credentials: 'include',
      body: JSON.stringify({ message, conversationId }),
      headers: requestHeaders('POST', true, { Accept: 'text/event-stream, application/json' }),
    });
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('text/event-stream')) {
      const payload = contentType.includes('application/json')
        ? await response.json().catch(() => ({}))
        : {};
      if (!response.ok) throw failedResponseError(response, payload, path);
      throw new Error('The demo API did not return a reply stream. Please try again.');
    }
    if (!response.body?.getReader) {
      throw new Error('This browser cannot read the reply stream. Please try again.');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let result = null;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      resetIdle();
      buffer += decoder.decode(value, { stream: true });
      // Events end with a blank line. A piece of the network stream can end mid-event, so keep
      // the unfinished tail for the next read.
      let boundary;
      while ((boundary = buffer.indexOf('\n\n')) !== -1) {
        const frame = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        const event = parseEvent(frame);
        if (!event) continue;
        if (event.name === 'delta' && typeof event.data.text === 'string') {
          reply += event.data.text;
          onDelta(event.data.text);
        } else if (event.name === 'done') {
          // Keep reading until the server closes the stream: returning here would leave the
          // response unread, which browsers report as an aborted request.
          result = { ...event.data, reply };
        } else if (event.name === 'error') {
          const error = new Error(event.data.error || 'The AI assistant stopped unexpectedly.');
          error.code = event.data.code;
          throw withPartial(error);
        }
      }
    }
    if (result) return result;
    throw withPartial(new Error('The reply was cut off before it finished. Please try again.'));
  } catch (error) {
    if (error.name === 'AbortError') {
      if (stalled)
        throw withPartial(new Error('The AI assistant stopped responding. Please try again.'));
      throw withPartial(error);
    }
    if (error instanceof TypeError)
      throw withPartial(
        new Error(
          'Cannot connect to the demo API. Start the Flask backend at http://127.0.0.1:5000.',
        ),
      );
    throw withPartial(error);
  } finally {
    clearTimeout(idleTimer);
    signal?.removeEventListener('abort', abortFromCaller);
  }
}

function parseEvent(frame) {
  let name = 'message';
  const data = [];
  for (const line of frame.split('\n')) {
    if (line.startsWith('event:')) name = line.slice(6).trim();
    else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
  }
  if (!data.length) return null;
  try {
    return { name, data: JSON.parse(data.join('\n')) };
  } catch {
    return null;
  }
}

async function fallbackToWholeReply(message, conversationId, onDelta, signal) {
  const data = await apiRequest('/chat', {
    method: 'POST',
    body: JSON.stringify({ message, conversationId }),
    signal,
  });
  if (typeof data?.reply === 'string') onDelta(data.reply);
  return data;
}

export const api = {
  register: (data) => apiRequest('/auth/register', { method: 'POST', body: JSON.stringify(data) }),
  login: (data) => apiRequest('/auth/login', { method: 'POST', body: JSON.stringify(data) }),
  logout: () => apiRequest('/auth/logout', { method: 'POST' }),
  me: () => apiRequest('/auth/me'),
  health: () => apiRequest('/health'),
  accounts: () => apiRequest('/accounts'),
  transactions: () => apiRequest('/transactions'),
  beneficiaries: () => apiRequest('/beneficiaries'),
  cards: () => apiRequest('/cards'),
  notifications: () => apiRequest('/notifications'),
  bills: () => apiRequest('/bills'),
  updateCard: (id, frozen) =>
    apiRequest(`/cards/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ frozen }),
    }),
  markNotificationRead: (id) =>
    apiRequest(`/notifications/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ read: true }),
    }),
  createBeneficiary: (data) =>
    apiRequest('/beneficiaries', { method: 'POST', body: JSON.stringify(data) }),
  updateBeneficiary: (id, data) =>
    apiRequest(`/beneficiaries/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  conversations: () => apiRequest('/conversations'),
  createConversation: (title = 'New conversation') =>
    apiRequest('/conversations', { method: 'POST', body: JSON.stringify({ title }) }),
  conversationMessages: (id) => apiRequest(`/conversations/${encodeURIComponent(id)}/messages`),
  deleteConversation: (id) =>
    apiRequest(`/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  transfer: async (data) => {
    const result = await apiRequest('/transfers', { method: 'POST', body: JSON.stringify(data) });
    if (result?.status !== 'simulated' || typeof result.reference !== 'string')
      throw new Error(
        'The demo API returned an unexpected transfer response. No local changes were made.',
      );
    return result;
  },
  billPayment: async (data) => {
    const result = await apiRequest('/bill-payments', {
      method: 'POST',
      body: JSON.stringify(data),
    });
    if (result?.status !== 'simulated' || typeof result.reference !== 'string')
      throw new Error(
        'The demo API returned an unexpected bill-payment response. No local changes were made.',
      );
    return result;
  },
  chatStream,
  chat: (message, conversationId, options = {}) =>
    apiRequest('/chat', {
      method: 'POST',
      body: JSON.stringify({ message, conversationId }),
      ...options,
    }),
};
