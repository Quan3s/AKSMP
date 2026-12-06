# Browser Agent

A full-control Playwright browser agent with a ChatGPT-style chat UI and a live,
event-driven view of the browser ("camera" screencast over the Chrome DevTools
Protocol).

- **Full browser control** the model can open URLs, read the page, click, type,
  press keys, scroll, hover, select options, navigate history, reload and wait.
- **Live browser view** streamed as CDP `Page.screencast` frames: small
  picture-in-picture, large, or fullscreen. Falls back to screenshot polling if
  screencast is unavailable.
- **ChatGPT-like UI** with streaming markdown, collapsible tool-call cards, chat
  history, dark/light themes, and SVG icons only.
- **One container, one browser** shared by all connected viewers. Deploy with
  Docker or Railway.

## Quick start

```bash
cd browser-agent
cp .env.example .env        # add your API key
npm install
npx playwright install chromium
npm start                  # http://localhost:4173
```

`HEADLESS=false npm start` shows the real Chromium window (needs a display;
on a headless Linux box use `xvfb-run`).

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `OPENAI_API_KEY` | – | Key for the chat-completions endpoint. |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` | Any OpenAI-compatible endpoint. |
| `OPENAI_MODEL` | `gpt-4o-mini` | Model name sent to the endpoint. |
| `PORT` | `4173` | HTTP/WebSocket port. |
| `HOST` | `0.0.0.0` | Listen address. |
| `HEADLESS` | `true` | Set `false` to watch the real browser window. |
| `ACCESS_PASSWORD` | – | Optional HTTP basic auth for the UI and WebSocket. |
| `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` | – | Use a system Chromium instead of Playwright's. |

## Deploy

### Railway

`railway.toml` is included. Point Railway at this directory; it builds the
`Dockerfile` and healthchecks `/healthz`.

```bash
railway up            # or connect the repo in the Railway dashboard
```

Set `OPENAI_API_KEY` (and optionally `OPENAI_BASE_URL`, `OPENAI_MODEL`,
`ACCESS_PASSWORD`) in the service variables. Railway injects `PORT`.

> The agent can control a real browser, so protect public deployments with
> `ACCESS_PASSWORD`.

### Docker

```bash
docker build -t browser-agent .
docker run --rm -p 8080:8080 \
  -e OPENAI_API_KEY=sk-... \
  -e ACCESS_PASSWORD=change-me \
  browser-agent
```

Open http://localhost:8080.

## How it works

```
browser (public UI)  <--WebSocket-->  server.js  --->  Agent (tool loop)
                                         |                    |
                                         v                    v
                                  BrowserController  <-->  Chromium (Playwright)
```

- `src/browser.js` owns Chromium, exposes page actions, and streams screencast
  frames to the UI.
- `src/llm.js` streams OpenAI-compatible chat completions and reassembles
  streamed tool calls.
- `src/agent.js` runs the tool-calling loop (max 30 steps), emits UI events,
  and repairs tool-call history when the user stops a run.
- `src/tools.js` defines the model-facing tools and executes them.
- `public/` is the chat UI.

## Security notes

- The browser runs with whatever network access the container has. Treat it
  like a remote-controlled machine.
- Use `ACCESS_PASSWORD` on anything reachable from the internet.
- Cookies and logins live only for the lifetime of the container.
