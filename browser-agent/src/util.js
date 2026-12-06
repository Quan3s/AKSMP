'use strict';

const MAX_HISTORY_MESSAGES = 60;

/** Validate/normalize a URL. Bare domains get https:// prefixed. */
function validateUrl(value) {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) throw new Error('A URL is required.');
  let url;
  try {
    url = new URL(raw);
  } catch {
    try {
      url = new URL(`https://${raw}`);
    } catch {
      throw new Error(`"${raw}" is not a valid URL.`);
    }
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('Only http:// and https:// URLs are allowed.');
  }
  return url.href;
}

/**
 * Keep the chat history bounded without leaving orphaned tool messages:
 * trim from the front until the first message is a `user` message.
 */
function trimHistory(messages, maxMessages = MAX_HISTORY_MESSAGES) {
  const copy = Array.isArray(messages) ? messages.slice() : [];
  while (copy.length > maxMessages) copy.shift();
  while (copy.length && copy[0].role !== 'user') copy.shift();
  return copy;
}

/**
 * Split buffered SSE text into complete `data:` payloads plus the trailing
 * partial line that must be kept for the next chunk.
 */
function consumeSseText(text) {
  const lines = String(text).split(/\r?\n/);
  const carry = lines.pop() ?? '';
  const events = [];
  for (const line of lines) {
    if (line.startsWith('data:')) events.push(line.slice(5).trimStart());
  }
  return { events, carry };
}

module.exports = { validateUrl, trimHistory, consumeSseText };
