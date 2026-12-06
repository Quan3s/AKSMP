'use strict';

(() => {
  const $ = (selector) => document.querySelector(selector);

  // ------------------------------------------------------------------ utils

  const uid = () =>
    globalThis.crypto?.randomUUID
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;

  const debounce = (fn, wait) => {
    let timer = null;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), wait);
    };
  };

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function base64ToBlob(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type: 'image/jpeg' });
  }

  // ------------------------------------------------------------------ icons

  const ICON_PATHS = {
    globe:
      '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
    cursor: '<path d="m4 4 7.5 17 2.2-6.8L20.5 12 4 4Z"/>',
    keyboard:
      '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h.01M18 14h.01M9 14h6"/>',
    scroll: '<rect x="8" y="2" width="8" height="20" rx="4"/><path d="M12 6v4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/>',
    'arrow-left': '<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>',
    'arrow-right': '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/>',
    copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
    check: '<path d="m4 12 5 5L20 6"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    spinner: '<path d="M12 3a9 9 0 1 0 9 9"/>',
    trash:
      '<path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>',
  };

  function svg(name, size = 16, className = '') {
    return `<svg class="${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ''}</svg>`;
  }

  function brandLogo() {
    return `<svg class="logo" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3.5 9h17M3.5 15h17"/></svg>`;
  }

  const TOOL_ICONS = {
    open_url: 'globe',
    read_page: 'eye',
    click: 'cursor',
    type_text: 'keyboard',
    press_key: 'keyboard',
    scroll: 'scroll',
    hover: 'cursor',
    select_option: 'list',
    go_back: 'arrow-left',
    go_forward: 'arrow-right',
    reload: 'refresh',
    wait: 'clock',
  };

  const TOOL_LABELS = {
    open_url: 'Open URL',
    read_page: 'Read page',
    click: 'Click',
    type_text: 'Type',
    press_key: 'Key press',
    scroll: 'Scroll',
    hover: 'Hover',
    select_option: 'Select option',
    go_back: 'Go back',
    go_forward: 'Go forward',
    reload: 'Reload',
    wait: 'Wait',
  };

  // --------------------------------------------------------------- markdown

  function inline(text) {
    return text
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(
        /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,
        '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>',
      )
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>')
      .replace(/~~([^~]+)~~/g, '<del>$1</del>');
  }

  function renderCodeBlock(block) {
    const lang = escapeHtml(block.lang || 'code');
    return (
      `<div class="code-block"><div class="code-head"><span>${lang}</span>` +
      `<button type="button" class="copy-btn" data-copy="${encodeURIComponent(block.code)}">` +
      `${svg('copy', 13)}<span>Copy</span></button></div>` +
      `<pre><code>${escapeHtml(block.code)}</code></pre></div>`
    );
  }

  function renderMarkdown(source) {
    const codeBlocks = [];
    let text = String(source || '').replace(
      /```([\w+#.-]*)\r?\n([\s\S]*?)(?:```|$)/g,
      (match, lang, code) => {
        codeBlocks.push({ lang: lang || '', code });
        return `\u0000${codeBlocks.length - 1}\u0000`;
      },
    );
    text = escapeHtml(text);

    const html = [];
    let list = null;
    let paragraph = [];

    const flushParagraph = () => {
      if (!paragraph.length) return;
      html.push(`<p>${inline(paragraph.join('<br>'))}</p>`);
      paragraph = [];
    };
    const flushList = () => {
      if (!list) return;
      html.push(
        `<${list.type}>${list.items.map((item) => `<li>${inline(item)}</li>`).join('')}</${list.type}>`,
      );
      list = null;
    };
    const flushAll = () => {
      flushParagraph();
      flushList();
    };

    for (const rawLine of text.split('\n')) {
      const line = rawLine.trimEnd();
      const codeMatch = line.match(/^\u0000(\d+)\u0000$/);
      if (codeMatch) {
        flushAll();
        html.push(renderCodeBlock(codeBlocks[Number(codeMatch[1])]));
        continue;
      }
      if (!line.trim()) {
        flushAll();
        continue;
      }
      const heading = line.match(/^(#{1,6})\s+(.*)$/);
      if (heading) {
        flushAll();
        const level = Math.min(heading[1].length + 1, 5);
        html.push(`<h${level}>${inline(heading[2])}</h${level}>`);
        continue;
      }
      const quote = line.match(/^&gt;\s?(.*)$/);
      if (quote) {
        flushAll();
        html.push(`<blockquote>${inline(quote[1])}</blockquote>`);
        continue;
      }
      const unordered = line.match(/^\s*[-*+]\s+(.*)$/);
      if (unordered) {
        flushParagraph();
        if (!list || list.type !== 'ul') {
          flushList();
          list = { type: 'ul', items: [] };
        }
        list.items.push(unordered[1]);
        continue;
      }
      const ordered = line.match(/^\s*\d+[.)]\s+(.*)$/);
      if (ordered) {
        flushParagraph();
        if (!list || list.type !== 'ol') {
          flushList();
          list = { type: 'ol', items: [] };
        }
        list.items.push(ordered[1]);
        continue;
      }
      flushList();
      paragraph.push(line);
    }
    flushAll();
    return html.join('');
  }

  // ----------------------------------------------------------------- state

  const state = {
    ws: null,
    connected: false,
    busy: false,
    configured: true,
    model: '',
    chats: [],
    activeId: null,
    serverChatId: null,
    items: [],
    panelMode: 'small',
    panelHidden: false,
    prevPanelMode: 'small',
  };

  const refs = new Map();

  // ---------------------------------------------------------------- elements

  const app = $('#app');
  const messagesEl = $('#messages');
  const messageList = $('#messageList');
  const emptyState = $('#emptyState');
  const input = $('#input');
  const composer = $('#composer');
  const sendBtn = $('#sendBtn');
  const stopBtn = $('#stopBtn');
  const chatList = $('#chatList');
  const connEl = $('#conn');
  const connLabel = $('#connLabel');
  const modelName = $('#modelName');
  const browserUrl = $('#browserUrl');
  const bpUrlText = $('#bpUrlText');
  const panel = $('#browserPanel');
  const canvas = $('#screen');
  const ctx = canvas.getContext('2d');
  const toasts = $('#toasts');

  // ------------------------------------------------------------- chat store

  function loadChats() {
    try {
      const parsed = JSON.parse(localStorage.getItem('ba.chats') || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveChats() {
    try {
      localStorage.setItem('ba.chats', JSON.stringify(state.chats.slice(0, 50)));
    } catch {}
  }

  const saveChatsSoon = debounce(saveChats, 250);

  function ensureActiveChat() {
    let chat = state.chats.find((item) => item.id === state.activeId);
    if (!chat) {
      chat = { id: uid(), title: 'New chat', items: [], updatedAt: Date.now() };
      state.chats.unshift(chat);
      state.activeId = chat.id;
    }
    return chat;
  }

  function titleFromItems(items) {
    const first = items.find((item) => item.role === 'user');
    return first ? first.text.replace(/\s+/g, ' ').slice(0, 48) : '';
  }

  function syncActiveChat() {
    const chat = state.chats.find((item) => item.id === state.activeId);
    if (chat) {
      chat.items = state.items;
      chat.updatedAt = Date.now();
    }
    saveChatsSoon();
  }

  // -------------------------------------------------------------- rendering

  function createToolCard(tool) {
    const details = document.createElement('details');
    details.className = 'tool';
    details.dataset.call = tool.callId || '';
    const summary = document.createElement('summary');
    summary.innerHTML =
      `<span class="tool-ico">${svg(TOOL_ICONS[tool.name] || 'globe', 15)}</span>` +
      `<span class="tool-label">${escapeHtml(TOOL_LABELS[tool.name] || tool.name || 'Action')}</span>` +
      `<span class="tool-summary"></span>` +
      `<span class="tool-state"></span>` +
      `<span class="tool-chevron">${svg('chevron-down', 14)}</span>`;
    details.appendChild(summary);
    const detail = document.createElement('div');
    detail.className = 'tool-detail';
    details.appendChild(detail);
    updateToolCard(details, tool);
    return details;
  }

  function updateToolCard(details, tool) {
    const summaryEl = details.querySelector('.tool-summary');
    const stateEl = details.querySelector('.tool-state');
    const detailEl = details.querySelector('.tool-detail');
    summaryEl.textContent =
      tool.summary || (tool.status === 'running' ? 'Running…' : '');
    if (tool.status === 'running') {
      stateEl.innerHTML = svg('spinner', 15, 'spin');
    } else if (tool.status === 'done') {
      stateEl.innerHTML = `<span class="ok">${svg('check', 15)}</span>`;
    } else {
      stateEl.innerHTML = `<span class="err">${svg('x', 15)}</span>`;
    }
    let args = '';
    if (tool.args) {
      try {
        args = JSON.stringify(JSON.parse(tool.args), null, 2);
      } catch {
        args = String(tool.args);
      }
    }
    detailEl.innerHTML =
      (args ? `<span class="tool-section-label">Arguments</span><pre>${escapeHtml(args)}</pre>` : '') +
      `<span class="tool-section-label">Result</span><pre>${escapeHtml(
        tool.summary || (tool.status === 'running' ? 'Pending…' : ''),
      )}</pre>`;
  }

  function renderAssistantContent(ref) {
    ref.md.innerHTML =
      renderMarkdown(ref.item.text || '') +
      (ref.item.streaming ? '<span class="cursor"></span>' : '') +
      (ref.item.stopped ? '<div class="stopped-note">Stopped</div>' : '');
  }

  function scheduleAssistantRender(ref) {
    if (ref.scheduled) return;
    ref.scheduled = true;
    requestAnimationFrame(() => {
      ref.scheduled = false;
      renderAssistantContent(ref);
      maybeScroll();
    });
  }

  function appendItem(item) {
    if (item.role === 'user') {
      const el = document.createElement('div');
      el.className = 'msg user';
      const bubble = document.createElement('div');
      bubble.className = 'bubble';
      bubble.textContent = item.text || '';
      el.appendChild(bubble);
      messageList.appendChild(el);
      return;
    }
    if (item.role === 'assistant') {
      const el = document.createElement('div');
      el.className = 'msg assistant';
      el.innerHTML = `<div class="avatar">${brandLogo()}</div><div class="content"><div class="md"></div><div class="tools"></div></div>`;
      const ref = {
        item,
        el,
        md: el.querySelector('.md'),
        tools: el.querySelector('.tools'),
        toolEls: new Map(),
        scheduled: false,
      };
      refs.set(item.id, ref);
      for (const tool of item.tools || []) {
        const card = createToolCard(tool);
        ref.toolEls.set(tool.callId, card);
        ref.tools.appendChild(card);
      }
      renderAssistantContent(ref);
      messageList.appendChild(el);
      return;
    }
    if (item.role === 'error') {
      const el = document.createElement('div');
      el.className = 'msg error';
      el.textContent = item.text || 'Something went wrong.';
      messageList.appendChild(el);
    }
  }

  function normalizeItem(item) {
    return {
      ...item,
      tools: Array.isArray(item.tools) ? item.tools : [],
    };
  }

  function renderMessages() {
    messageList.innerHTML = '';
    refs.clear();
    for (const item of state.items) appendItem(item);
    emptyState.style.display = state.items.length ? 'none' : '';
    scrollToBottom(true);
  }

  function addItem(item) {
    state.items.push(item);
    appendItem(item);
    emptyState.style.display = 'none';
    maybeScroll();
    syncActiveChat();
  }

  function findItem(id) {
    return state.items.find((item) => item.id === id);
  }

  function isNearBottom() {
    return messagesEl.scrollHeight - messagesEl.scrollTop - messagesEl.clientHeight < 180;
  }

  function scrollToBottom(force = false) {
    if (force || isNearBottom()) messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function maybeScroll() {
    if (isNearBottom()) messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  // ----------------------------------------------------------- chat sidebar

  function renderChatList() {
    chatList.innerHTML = '';
    const sorted = [...state.chats].sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    for (const chat of sorted) {
      const row = document.createElement('div');
      row.className = 'chat-row' + (chat.id === state.activeId ? ' active' : '');
      row.setAttribute('role', 'button');
      row.tabIndex = 0;
      row.innerHTML = `<span class="chat-title">${escapeHtml(chat.title || 'New chat')}</span><span class="chat-del" title="Delete chat">${svg('trash', 14)}</span>`;
      row.addEventListener('click', (event) => {
        if (event.target.closest('.chat-del')) {
          event.stopPropagation();
          deleteChat(chat.id);
          return;
        }
        selectChat(chat.id);
      });
      row.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          selectChat(chat.id);
        }
      });
      chatList.appendChild(row);
    }
  }

  function createChat() {
    if (state.busy) {
      toast('Wait for the current response first.');
      return;
    }
    syncActiveChat();
    const chat = { id: uid(), title: 'New chat', items: [], updatedAt: Date.now() };
    state.chats.unshift(chat);
    state.activeId = chat.id;
    state.items = chat.items;
    state.serverChatId = null;
    if (state.ws?.readyState === WebSocket.OPEN) {
      state.ws.send(JSON.stringify({ type: 'new_chat' }));
      state.serverChatId = chat.id;
    }
    saveChats();
    renderChatList();
    renderMessages();
    input.focus();
    if (window.innerWidth <= 820) app.classList.add('sidebar-collapsed');
  }

  function selectChat(id) {
    if (id === state.activeId) return;
    if (state.busy) {
      toast('Wait for the current response first.');
      return;
    }
    syncActiveChat();
    const chat = state.chats.find((item) => item.id === id);
    if (!chat) return;
    state.activeId = id;
    state.items = chat.items || [];
    // The server context belongs to another conversation; reset it before the
    // next message so the model does not mix transcripts.
    state.serverChatId = null;
    renderChatList();
    renderMessages();
    if (window.innerWidth <= 820) app.classList.add('sidebar-collapsed');
  }

  function deleteChat(id) {
    if (state.busy && id === state.activeId) {
      toast('Wait for the current response first.');
      return;
    }
    state.chats = state.chats.filter((chat) => chat.id !== id);
    if (state.activeId === id) {
      state.activeId = state.chats[0]?.id || null;
      if (!state.activeId) {
        const chat = { id: uid(), title: 'New chat', items: [], updatedAt: Date.now() };
        state.chats.unshift(chat);
        state.activeId = chat.id;
      }
      state.items = state.chats.find((chat) => chat.id === state.activeId).items || [];
      state.serverChatId = null;
      renderMessages();
    }
    saveChats();
    renderChatList();
  }

  // ---------------------------------------------------------------- browser

  let lastBitmap = null;
  let queuedFrame = null;
  let decoding = false;

  function paint() {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (!lastBitmap) return;
    const scale = Math.min(canvas.width / lastBitmap.width, canvas.height / lastBitmap.height);
    const width = lastBitmap.width * scale;
    const height = lastBitmap.height * scale;
    ctx.drawImage(
      lastBitmap,
      (canvas.width - width) / 2,
      (canvas.height - height) / 2,
      width,
      height,
    );
  }

  function resizeCanvas() {
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    paint();
  }

  async function pumpFrames() {
    if (decoding) return;
    decoding = true;
    while (queuedFrame) {
      const frame = queuedFrame;
      queuedFrame = null;
      try {
        const bitmap = await createImageBitmap(base64ToBlob(frame.data));
        lastBitmap?.close?.();
        lastBitmap = bitmap;
        $('#bpEmpty').style.display = 'none';
        paint();
      } catch {}
    }
    decoding = false;
  }

  function handleFrame(frame) {
    queuedFrame = frame;
    if (panel.dataset.mode !== 'hidden') pumpFrames();
  }

  function setUrl(url) {
    const value = url || 'about:blank';
    browserUrl.textContent = value;
    bpUrlText.textContent = value;
    browserUrl.title = value;
    bpUrlText.title = value;
  }

  function applyPanelMode() {
    panel.dataset.mode = state.panelHidden ? 'hidden' : state.panelMode;
    document.querySelectorAll('[data-bp-mode]').forEach((button) => {
      button.classList.toggle(
        'active',
        !state.panelHidden && button.dataset.bpMode === state.panelMode,
      );
    });
    localStorage.setItem('ba.panelMode', state.panelMode);
    localStorage.setItem('ba.panelHidden', state.panelHidden ? '1' : '0');
    requestAnimationFrame(() => {
      resizeCanvas();
      pumpFrames();
    });
  }

  function setPanelMode(mode) {
    if (mode === 'hidden') {
      state.panelHidden = true;
    } else {
      if (mode === 'full' && state.panelMode !== 'full') state.prevPanelMode = state.panelMode;
      state.panelMode = mode;
      state.panelHidden = false;
    }
    applyPanelMode();
  }

  // ------------------------------------------------------------------- ws

  function setConnection(status) {
    state.connected = status === 'online';
    connEl.classList.toggle('online', status === 'online');
    connEl.classList.toggle('offline', status === 'offline');
    connLabel.textContent =
      status === 'online' ? 'Connected' : status === 'offline' ? 'Reconnecting…' : 'Connecting…';
  }

  function connect() {
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${protocol}://${location.host}/ws`);
    state.ws = ws;
    setConnection('connecting');
    ws.onopen = () => setConnection('online');
    ws.onclose = () => {
      setConnection('offline');
      setTimeout(connect, 1500);
    };
    ws.onerror = () => ws.close();
    ws.onmessage = (event) => {
      let data;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      handleEvent(data);
    };
  }

  function handleEvent(event) {
    switch (event.type) {
      case 'hello': {
        state.configured = event.config?.configured !== false;
        state.model = event.config?.model || '';
        modelName.parentElement.title = state.model ? `Model: ${state.model}` : '';
        setUrl(event.state?.url || 'about:blank');
        setBusy(Boolean(event.busy));
        if (Array.isArray(event.display) && event.display.length) {
          const chat = ensureActiveChat();
          state.items = event.display.map(normalizeItem);
          chat.items = state.items;
          if (!chat.title || chat.title === 'New chat') {
            chat.title = titleFromItems(state.items) || chat.title;
          }
          state.serverChatId = chat.id;
          saveChatsSoon();
          renderChatList();
          renderMessages();
        }
        break;
      }
      case 'frame':
        handleFrame(event);
        break;
      case 'browser':
        setUrl(event.url);
        break;
      case 'user':
        addItem(normalizeItem(event.item));
        {
          const chat = ensureActiveChat();
          if (!chat.title || chat.title === 'New chat') {
            chat.title = titleFromItems(state.items) || 'New chat';
            renderChatList();
          }
        }
        break;
      case 'assistant_start':
        addItem({ id: event.id, role: 'assistant', text: '', tools: [], streaming: true });
        break;
      case 'assistant_delta': {
        const ref = refs.get(event.id);
        if (!ref) break;
        ref.item.text += event.text;
        scheduleAssistantRender(ref);
        syncActiveChat();
        break;
      }
      case 'assistant_end': {
        const ref = refs.get(event.id);
        if (!ref) break;
        ref.item.streaming = false;
        if (typeof event.text === 'string') ref.item.text = event.text;
        if (event.stopped) ref.item.stopped = true;
        if (event.error) ref.item.error = event.error;
        renderAssistantContent(ref);
        maybeScroll();
        syncActiveChat();
        break;
      }
      case 'tool_start': {
        const item = findItem(event.id);
        if (!item) break;
        item.tools ||= [];
        const tool = {
          callId: event.callId,
          name: event.name,
          args: event.args,
          status: 'running',
          summary: '',
        };
        item.tools.push(tool);
        const ref = refs.get(event.id);
        if (ref) {
          const card = createToolCard(tool);
          ref.toolEls.set(event.callId, card);
          ref.tools.appendChild(card);
          maybeScroll();
        }
        syncActiveChat();
        break;
      }
      case 'tool_end': {
        const item = findItem(event.id);
        const tool = item?.tools?.find((entry) => entry.callId === event.callId);
        if (!tool) break;
        tool.status = event.ok ? 'done' : 'error';
        tool.summary = event.summary || '';
        const card = refs.get(event.id)?.toolEls.get(event.callId);
        if (card) updateToolCard(card, tool);
        syncActiveChat();
        break;
      }
      case 'busy':
        setBusy(Boolean(event.busy));
        break;
      case 'error':
        toast(event.message);
        addItem({ id: uid(), role: 'error', text: event.message });
        break;
      case 'stopped':
        break;
      case 'reset':
        break;
      default:
        break;
    }
  }

  // ----------------------------------------------------------------- compose

  function setBusy(busy) {
    state.busy = busy;
    sendBtn.classList.toggle('hidden', busy);
    stopBtn.classList.toggle('hidden', !busy);
    updateSendState();
  }

  function updateSendState() {
    sendBtn.disabled = state.busy || !input.value.trim();
  }

  function autoGrow() {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 200)}px`;
  }

  function sendMessage() {
    const text = input.value.trim();
    if (!text || state.busy) return;
    if (!state.ws || state.ws.readyState !== WebSocket.OPEN) {
      toast('Not connected to the server.');
      return;
    }
    if (state.serverChatId !== state.activeId) {
      state.ws.send(JSON.stringify({ type: 'new_chat' }));
      state.serverChatId = state.activeId;
    }
    state.ws.send(JSON.stringify({ type: 'chat', text }));
    input.value = '';
    autoGrow();
    updateSendState();
    input.focus();
  }

  // --------------------------------------------------------------- toasts

  function toast(message) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    toasts.appendChild(el);
    setTimeout(() => el.remove(), 4200);
  }

  // ------------------------------------------------------------------ init

  function applyTheme() {
    const saved = localStorage.getItem('ba.theme');
    const prefersLight = window.matchMedia?.('(prefers-color-scheme: light)').matches;
    document.documentElement.dataset.theme = saved || (prefersLight ? 'light' : 'dark');
  }

  function applySidebar() {
    const collapsed =
      localStorage.getItem('ba.sidebarCollapsed') === '1' || window.innerWidth <= 820;
    app.classList.toggle('sidebar-collapsed', collapsed);
  }

  function init() {
    applyTheme();
    applySidebar();

    state.chats = loadChats().map((chat) => ({
      ...chat,
      items: Array.isArray(chat.items) ? chat.items.map(normalizeItem) : [],
    }));
    if (!state.chats.length) {
      state.chats.push({ id: uid(), title: 'New chat', items: [], updatedAt: Date.now() });
    }
    state.chats.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    state.activeId = state.chats[0].id;
    state.items = state.chats[0].items;
    state.panelMode = ['small', 'large', 'full'].includes(localStorage.getItem('ba.panelMode'))
      ? localStorage.getItem('ba.panelMode')
      : 'small';
    state.panelHidden = localStorage.getItem('ba.panelHidden') === '1';

    renderChatList();
    renderMessages();
    applyPanelMode();
    connect();

    // composer
    composer.addEventListener('submit', (event) => {
      event.preventDefault();
      sendMessage();
    });
    input.addEventListener('input', () => {
      autoGrow();
      updateSendState();
    });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        sendMessage();
      }
    });
    stopBtn.addEventListener('click', () => {
      if (state.ws?.readyState === WebSocket.OPEN) {
        state.ws.send(JSON.stringify({ type: 'stop' }));
      }
    });

    // sidebar
    $('#newChat').addEventListener('click', createChat);
    $('#collapseSidebar').addEventListener('click', () => {
      app.classList.add('sidebar-collapsed');
      localStorage.setItem('ba.sidebarCollapsed', '1');
    });
    $('#openSidebar').addEventListener('click', () => {
      app.classList.remove('sidebar-collapsed');
      localStorage.setItem('ba.sidebarCollapsed', '0');
    });
    $('#themeToggle').addEventListener('click', () => {
      const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      localStorage.setItem('ba.theme', next);
    });

    // suggestions
    document.querySelectorAll('.suggestion').forEach((button) => {
      button.addEventListener('click', () => {
        input.value = button.dataset.prompt || '';
        autoGrow();
        updateSendState();
        input.focus();
      });
    });

    // browser panel
    document.querySelectorAll('[data-bp-mode]').forEach((button) => {
      button.addEventListener('click', () => setPanelMode(button.dataset.bpMode));
    });
    const togglePanel = () => {
      state.panelHidden = !state.panelHidden;
      applyPanelMode();
    };
    $('#browserChip').addEventListener('click', togglePanel);
    $('#viewButton').addEventListener('click', togglePanel);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !state.panelHidden && state.panelMode === 'full') {
        setPanelMode(state.prevPanelMode);
      }
    });

    // copy buttons inside messages
    messageList.addEventListener('click', (event) => {
      const button = event.target.closest('[data-copy]');
      if (!button) return;
      const code = decodeURIComponent(button.dataset.copy || '');
      navigator.clipboard
        ?.writeText(code)
        .then(() => {
          const label = button.querySelector('span:last-child');
          if (label) {
            label.textContent = 'Copied';
            setTimeout(() => {
              label.textContent = 'Copy';
            }, 1500);
          }
        })
        .catch(() => {});
    });

    // canvas
    new ResizeObserver(() => resizeCanvas()).observe(canvas.parentElement);
    resizeCanvas();
  }

  init();
})();
