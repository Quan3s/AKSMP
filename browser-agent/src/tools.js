'use strict';

const targetProps = {
  index: {
    type: 'integer',
    description: 'Element number from read_page. Preferred targeting method.',
  },
  selector: { type: 'string', description: 'CSS selector, used when no index is available.' },
  text: { type: 'string', description: 'Visible text of the element, used when no index is available.' },
};

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'open_url',
      description: 'Open an http(s) URL in the browser. Accepts full URLs or bare domains.',
      parameters: {
        type: 'object',
        properties: { url: { type: 'string', description: 'URL or domain to open' } },
        required: ['url'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_page',
      description:
        'Read the current page: visible text, scroll info, and a numbered list of interactive elements. Call this first and after every navigation or big change.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'click',
      description: 'Click an element by index/selector/text, or click at x/y coordinates.',
      parameters: {
        type: 'object',
        properties: {
          ...targetProps,
          x: { type: 'number', description: 'Viewport x coordinate (with y).' },
          y: { type: 'number', description: 'Viewport y coordinate (with x).' },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'type_text',
      description:
        'Type text into an input/textarea/contenteditable (by index/selector) or into the focused element. Set submit=true to press Enter afterwards.',
      parameters: {
        type: 'object',
        properties: {
          ...targetProps,
          text: { type: 'string', description: 'Text to type.' },
          submit: { type: 'boolean', description: 'Press Enter after typing.' },
        },
        required: ['text'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'press_key',
      description: 'Press a keyboard key or combination, e.g. "Enter", "Escape", "Tab", "Control+A".',
      parameters: {
        type: 'object',
        properties: { key: { type: 'string' } },
        required: ['key'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'scroll',
      description: 'Scroll the page in a direction.',
      parameters: {
        type: 'object',
        properties: {
          direction: { type: 'string', enum: ['up', 'down', 'left', 'right'] },
          amount: { type: 'integer', description: 'Pixels, default 600.' },
        },
        required: ['direction'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'hover',
      description: 'Hover over an element.',
      parameters: {
        type: 'object',
        properties: { ...targetProps },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'select_option',
      description: 'Choose an option in a <select> dropdown.',
      parameters: {
        type: 'object',
        properties: {
          ...targetProps,
          value: { type: 'string', description: 'Option value or visible label.' },
        },
        required: ['value'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'go_back',
      description: 'Go back in browser history.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'go_forward',
      description: 'Go forward in browser history.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'reload',
      description: 'Reload the current page.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'wait',
      description: 'Wait for the page to finish loading or updating.',
      parameters: {
        type: 'object',
        properties: { ms: { type: 'integer', description: 'Milliseconds (max 10000).' } },
        additionalProperties: false,
      },
    },
  },
];

/**
 * Run one tool call. Always resolves to `{ ok, summary, result }` so the agent
 * can feed the outcome back to the model without crashing the loop.
 */
async function executeTool(browser, name, rawArgs) {
  let args = {};
  if (rawArgs) {
    try {
      args = typeof rawArgs === 'string' ? JSON.parse(rawArgs) : rawArgs;
    } catch {
      return {
        ok: false,
        summary: 'Invalid tool arguments',
        result: { error: 'The tool arguments were not valid JSON.' },
      };
    }
  }

  try {
    switch (name) {
      case 'open_url': {
        const result = await browser.goto(args.url);
        return { ok: true, summary: `Opened ${result.title || result.url}`, result };
      }
      case 'read_page': {
        const result = await browser.read_page();
        return {
          ok: true,
          summary: `Read ${result.elements.length} elements from ${result.title || result.url}`,
          result,
        };
      }
      case 'click': {
        const result = await browser.click(args);
        return { ok: true, summary: `Clicked ${result.target}`, result };
      }
      case 'type_text': {
        const result = await browser.type_text(args);
        return {
          ok: true,
          summary: `Typed ${result.typed} chars${result.submitted ? ' and pressed Enter' : ''}`,
          result,
        };
      }
      case 'press_key': {
        const result = await browser.press_key(args.key);
        return { ok: true, summary: `Pressed ${result.key}`, result };
      }
      case 'scroll': {
        const result = await browser.scroll(args);
        return { ok: true, summary: `Scrolled ${result.direction}`, result };
      }
      case 'hover': {
        const result = await browser.hover(args);
        return { ok: true, summary: `Hovered ${result.target}`, result };
      }
      case 'select_option': {
        const result = await browser.select_option(args);
        return { ok: true, summary: `Selected "${result.value}"`, result };
      }
      case 'go_back': {
        const result = await browser.go_back();
        return { ok: true, summary: `Went back to ${result.title || result.url}`, result };
      }
      case 'go_forward': {
        const result = await browser.go_forward();
        return { ok: true, summary: `Went forward to ${result.title || result.url}`, result };
      }
      case 'reload': {
        const result = await browser.reload();
        return { ok: true, summary: `Reloaded ${result.title || result.url}`, result };
      }
      case 'wait': {
        const result = await browser.wait(args.ms);
        return { ok: true, summary: `Waited ${result.waited}ms`, result };
      }
      default:
        return {
          ok: false,
          summary: 'Unknown action',
          result: { error: `Unknown tool: ${name}` },
        };
    }
  } catch (error) {
    return { ok: false, summary: error.message, result: { error: error.message } };
  }
}

module.exports = { TOOLS, executeTool };
