'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { validateUrl, trimHistory, consumeSseText } = require('../src/util');
const { executeTool } = require('../src/tools');

// ------------------------------------------------------------------ validateUrl

test('validateUrl keeps absolute http(s) URLs', () => {
  assert.equal(validateUrl('https://example.com/a?b=1'), 'https://example.com/a?b=1');
  assert.equal(validateUrl('http://localhost:4173'), 'http://localhost:4173/');
});

test('validateUrl prefixes bare domains with https', () => {
  assert.equal(validateUrl('example.com'), 'https://example.com/');
});

test('validateUrl rejects non-http protocols and garbage', () => {
  assert.throws(() => validateUrl('file:///etc/passwd'), /Only http/);
  assert.throws(() => validateUrl('javascript:alert(1)'), /Only http/);
  assert.throws(() => validateUrl(''), /required/);
  assert.throws(() => validateUrl('not a url'), /not a valid URL/);
});

// ------------------------------------------------------------------ trimHistory

test('trimHistory keeps at most maxMessages and starts on a user message', () => {
  const messages = [
    { role: 'assistant', content: 'old' },
    { role: 'tool', tool_call_id: 'x', content: '{}' },
    { role: 'user', content: 'one' },
    { role: 'assistant', content: 'two' },
    { role: 'user', content: 'three' },
  ];
  const trimmed = trimHistory(messages, 3);
  assert.deepEqual(
    trimmed.map((message) => message.role),
    ['user', 'assistant', 'user'],
  );
  assert.equal(trimmed[0].content, 'one');
});

test('trimHistory tolerates empty input', () => {
  assert.deepEqual(trimHistory([], 10), []);
});

// ---------------------------------------------------------------- consumeSseText

test('consumeSseText returns complete data lines and carries the partial one', () => {
  const first = consumeSseText('data: {"a":1}\n\ndata: {"b"');
  assert.deepEqual(first.events, ['{"a":1}']);
  assert.equal(first.carry, 'data: {"b"');

  const second = consumeSseText(`${first.carry}:2}\n\ndata: [DONE]\n`);
  assert.deepEqual(second.events, ['{"b":2}', '[DONE]']);
  assert.equal(second.carry, '');
});

test('consumeSseText ignores non-data lines', () => {
  const { events } = consumeSseText(': keep-alive\n\nevent: ping\ndata: hi\n');
  assert.deepEqual(events, ['hi']);
});

// ------------------------------------------------------------------ executeTool

test('executeTool dispatches to the browser and wraps the result', async () => {
  const browser = {
    goto: async (url) => ({ url: `https://${url}/`, title: 'Example' }),
  };
  const outcome = await executeTool(browser, 'open_url', '{"url":"example.com"}');
  assert.equal(outcome.ok, true);
  assert.match(outcome.summary, /Example/);
  assert.equal(outcome.result.url, 'https://example.com/');
});

test('executeTool reports invalid JSON without throwing', async () => {
  const outcome = await executeTool({}, 'open_url', '{not json');
  assert.equal(outcome.ok, false);
  assert.match(outcome.result.error, /valid JSON/);
});

test('executeTool reports unknown tools without throwing', async () => {
  const outcome = await executeTool({}, 'teleport', '{}');
  assert.equal(outcome.ok, false);
  assert.match(outcome.result.error, /Unknown tool/);
});

test('executeTool converts browser errors into failed outcomes', async () => {
  const browser = {
    goto: async () => {
      throw new Error('Navigation failed');
    },
  };
  const outcome = await executeTool(browser, 'open_url', '{"url":"example.com"}');
  assert.equal(outcome.ok, false);
  assert.equal(outcome.summary, 'Navigation failed');
});
