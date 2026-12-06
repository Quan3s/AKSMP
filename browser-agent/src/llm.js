'use strict';

const { consumeSseText } = require('./util');

/**
 * Stream a chat completion from any OpenAI-compatible endpoint and reassemble
 * streamed tool calls. Returns the full assistant message when done.
 */
async function streamChatCompletion(
  { baseUrl, apiKey, model, messages, tools, temperature = 0.2, signal },
  { onContent } = {},
) {
  const endpoint = `${String(baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '')}/chat/completions`;
  const body = {
    model: model || 'gpt-4o-mini',
    messages,
    temperature,
    stream: true,
  };
  if (tools?.length) {
    body.tools = tools;
    body.tool_choice = 'auto';
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal,
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const message = payload?.error?.message || `The model request failed (HTTP ${response.status}).`;
    throw new Error(message);
  }
  if (!response.body) throw new Error('The model returned an empty stream.');

  const decoder = new TextDecoder();
  let buffer = '';
  let content = '';
  const toolCalls = [];

  const handleEvent = (data) => {
    if (!data || data === '[DONE]') return;
    let event;
    try {
      event = JSON.parse(data);
    } catch {
      return;
    }
    const delta = event.choices?.[0]?.delta;
    if (!delta) return;
    if (delta.content) {
      content += delta.content;
      onContent?.(delta.content);
    }
    for (const part of delta.tool_calls || []) {
      const index = part.index ?? toolCalls.length;
      const slot = (toolCalls[index] ||= {
        id: '',
        type: 'function',
        function: { name: '', arguments: '' },
      });
      if (part.id) slot.id = part.id;
      if (part.function?.name) slot.function.name = part.function.name;
      if (part.function?.arguments) slot.function.arguments += part.function.arguments;
    }
  };

  for await (const chunk of response.body) {
    buffer += decoder.decode(chunk, { stream: true });
    const { events, carry } = consumeSseText(buffer);
    buffer = carry;
    for (const event of events) handleEvent(event);
  }
  buffer += decoder.decode();
  if (buffer.startsWith('data:')) handleEvent(buffer.slice(5).trimStart());

  return {
    content,
    toolCalls: toolCalls.filter(Boolean).map((call, index) => ({
      ...call,
      id: call.id || `call_${index}`,
    })),
  };
}

module.exports = { streamChatCompletion };
