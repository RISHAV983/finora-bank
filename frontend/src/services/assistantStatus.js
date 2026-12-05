import { useEffect, useState } from 'react';
import { api } from './api';

/**
 * Whether Ask Finora can answer, known before anyone types.
 *
 * /api/health already reports `llm.configured`, so the app asks once at start-up and every place
 * a question can be typed (the chat panel, the dashboard Ask bar) shows the same friendly offline
 * state up front, instead of failing after the first message. A provider failure later on (a bad
 * key, no credit) also switches everything to offline.
 *
 * Status: 'checking' while the first health check runs, then 'online' or 'offline'. If the health
 * check itself fails we stay 'online': the chat then explains any real failure when it happens,
 * and we never claim the assistant is down without evidence.
 */
let status = 'checking';
let pending = null;
// Bumped by every direct change, so a health check that finishes later cannot undo something
// newer (a failed reply that marked the assistant offline while the check was still running).
let version = 0;
const listeners = new Set();

function setStatus(next) {
  if (status === next) return;
  status = next;
  listeners.forEach((listener) => listener(next));
}

export function getAssistantStatus() {
  return status;
}

/** Ask the backend once (cached). `force` re-checks, e.g. from the chat's "Try again" button. */
export function checkAssistant({ force = false } = {}) {
  if (pending && !force) return pending;
  const started = version;
  const apply = (next) => {
    if (version === started) setStatus(next);
    return status;
  };
  pending = Promise.resolve()
    .then(() => api.health())
    .then((data) => apply(data?.llm?.configured === false ? 'offline' : 'online'))
    .catch(() => apply(status === 'checking' ? 'online' : status));
  return pending;
}

export function markAssistantOffline() {
  version += 1;
  setStatus('offline');
}

export function markAssistantOnline() {
  version += 1;
  setStatus('online');
}

/** For tests: forget the cached check. */
export function resetAssistantStatus() {
  status = 'checking';
  pending = null;
  version = 0;
}

/** React hook: the current status, checked on first use and kept in sync everywhere. */
export function useAssistantStatus() {
  const [current, setCurrent] = useState(status);
  useEffect(() => {
    listeners.add(setCurrent);
    setCurrent(status);
    checkAssistant();
    return () => listeners.delete(setCurrent);
  }, []);
  return current;
}

// Errors that mean "offline until someone fixes the server", not "try again in a moment".
const OFFLINE_CODES = new Set(['llm_not_configured', 'llm_auth_failed', 'llm_quota_exhausted']);

/**
 * Turns any chat failure into words for the user. Server and setup details (environment
 * variables, "restart Flask", backend URLs) are never shown: they belong in the server log.
 */
export function describeChatError(error) {
  const code = error?.code || error?.payload?.code;
  if (OFFLINE_CODES.has(code)) return { offline: true, text: OFFLINE_MESSAGE };
  if (code === 'llm_rate_limited')
    return {
      offline: false,
      text: 'Ask Finora is getting a lot of questions right now. Please wait a moment and try again.',
    };
  if (code === 'llm_timeout')
    return { offline: false, text: 'Ask Finora took too long to answer. Please try again.' };
  return {
    offline: false,
    text: 'Ask Finora couldn’t answer just now. Please try again in a moment.',
  };
}

export const OFFLINE_MESSAGE =
  'Ask Finora is offline right now, so it can’t answer questions. Everything else in the app still works.';
