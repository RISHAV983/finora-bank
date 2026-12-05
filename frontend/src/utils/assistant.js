/** Opens the assistant; a non-empty message is sent as the first question. */
export function askAssistant(message = '') {
  window.dispatchEvent(new CustomEvent('open-chat', { detail: { message } }));
}
