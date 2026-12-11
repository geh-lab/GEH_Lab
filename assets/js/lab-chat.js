import '../css/lab-chat.css';

// The site assistant (demo). It answers from the public members, projects,
// publications and patents through /api/chat, which streams NDJSON events.
const STORE_KEY = 'geh-lab-chat-v1';
const MAX_SAVED = 20;
const MAX_QUESTION = 400;

const COPY = {
  kr: {
    launcher: 'AI', launcherLabel: 'AI에게 묻기', title: 'GEH Lab AI', badge: '시연', subtitle: '홈페이지 자료 안내',
    intro: '안녕하세요. 연구실 홈페이지에 있는 멤버, 연구 과제, 논문, 특허, 게시판(소식·장비)과 오시는 길을 찾아 안내해 드려요.',
    suggestions: ['진행 중인 연구 과제를 알려주세요', '오존 관련 논문을 찾아주세요', '등록된 특허는 몇 건인가요?', '연구실에 어떻게 찾아가나요?'],
    placeholder: '논문, 특허, 과제, 멤버에 대해 물어보세요', send: '보내기', close: '닫기', reset: '새 대화',
    note: '홈페이지 자료로만 답하며, 틀릴 수 있어요.', thinking: '자료를 찾는 중', you: '나', assistant: 'GEH Lab AI',
    cited: '참고한 자료', related: '관련 자료', more: count => `자료 ${count}개 더 보기`, less: '접기',
    fallback: {
      not_configured: '지금은 AI 연결 전이라, 질문과 관련된 홈페이지 자료를 찾아 드려요.',
      offline: '연구실 AI가 지금 쉬고 있어요. 대신 질문과 관련된 자료를 찾아 드려요.',
      busy: '지금 질문이 많아 AI가 답하지 못했어요. 대신 관련 자료를 찾아 드려요.'
    },
    empty: '관련 자료를 찾지 못했어요. 다른 표현으로 물어보시거나 연구실(042-821-7825, jongseok@cnu.ac.kr)로 문의해 주세요.',
    errors: {
      rate_limited: '질문이 잠시 너무 많았어요. 1분 뒤에 다시 물어봐 주세요.',
      interrupted: '답변이 중간에 끊겼어요. 다시 물어봐 주세요.',
      invalid: `질문은 ${MAX_QUESTION}자 이내로 입력해 주세요.`,
      network: '연결하지 못했어요. 잠시 후 다시 시도해 주세요.',
      default: '답변을 가져오지 못했어요. 잠시 후 다시 시도해 주세요.'
    },
    kinds: { publication: '논문', patent: '특허', project: '과제', member: '멤버', board: '게시판', page: '안내' }
  },
  en: {
    launcher: 'AI', launcherLabel: 'Ask AI', title: 'GEH Lab AI', badge: 'Demo', subtitle: 'Guide to this website',
    intro: 'Hello. I can find the members, research projects, publications, patents, board posts (news and equipment) and directions published on this website.',
    suggestions: ['Which research projects are ongoing?', 'Find papers about ozone', 'How many patents have been granted?', 'How do I get to the lab?'],
    placeholder: 'Ask about papers, patents, projects or members', send: 'Send', close: 'Close', reset: 'New chat',
    note: 'Answers use only this website and may be wrong.', thinking: 'Searching the records', you: 'You', assistant: 'GEH Lab AI',
    cited: 'Sources', related: 'Related records', more: count => `Show ${count} more`, less: 'Show less',
    fallback: {
      not_configured: 'The AI is not connected yet, so here are the website records that match your question.',
      offline: 'The lab AI is resting right now. Here are the records that match your question instead.',
      busy: 'The lab AI is busy right now. Here are the records that match your question instead.'
    },
    empty: 'No matching records. Try other words, or contact the lab (+82 42-821-7825, jongseok@cnu.ac.kr).',
    errors: {
      rate_limited: 'Too many questions just now. Please try again in a minute.',
      interrupted: 'The answer stopped partway. Please ask again.',
      invalid: `Please keep questions under ${MAX_QUESTION} characters.`,
      network: 'Could not connect. Please try again shortly.',
      default: 'Could not get an answer. Please try again shortly.'
    },
    kinds: { publication: 'Paper', patent: 'Patent', project: 'Project', member: 'Member', board: 'Board', page: 'Guide' }
  }
};

const ICONS = {
  spark: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2.8l1.9 5.1a3 3 0 0 0 1.8 1.8l5.1 1.9-5.1 1.9a3 3 0 0 0-1.8 1.8L12 20.4l-1.9-5.1a3 3 0 0 0-1.8-1.8L3.2 11.6l5.1-1.9a3 3 0 0 0 1.8-1.8z" fill="currentColor"/><path d="M19 2.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" fill="currentColor"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/></svg>',
  reset: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v4h4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>',
  send: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 19V5M6 11l6-6 6 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>'
};

const INTERNAL_LABEL = /\[(?:자료|집계|연구실 정보|Records|Counts|Lab information)\]/g;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function storage() {
  try { return window.sessionStorage; } catch { return null; }
}

function loadState() {
  try {
    const saved = JSON.parse(storage()?.getItem(STORE_KEY) || 'null');
    if (!saved || !Array.isArray(saved.messages)) return { messages: [], open: false };
    const messages = saved.messages.filter(message => message && ['user', 'assistant'].includes(message.role) && typeof message.text === 'string')
      .slice(-MAX_SAVED).map(message => ({ ...message, thinking: false, streaming: false }));
    return { messages, open: saved.open === true };
  } catch { return { messages: [], open: false }; }
}

// Links to the lab's YouTube channel or analysis tool open in a new tab.
function setHref(link, url) {
  link.href = url;
  if (/^https?:\/\//.test(url)) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
  }
}

// Model text becomes DOM nodes, never HTML: **bold**, "- " lists and [n] citations.
export function renderAnswer(container, text, sources = []) {
  const byNumber = new Map(sources.map(source => [source.n, source]));
  const cited = [];
  const appendInline = (parent, value) => {
    const pattern = /\*\*([^*\n]+)\*\*|\[(\d{1,2})\]/g;
    let last = 0;
    let match;
    const plain = value.replace(INTERNAL_LABEL, '');
    while ((match = pattern.exec(plain))) {
      if (match.index > last) parent.append(plain.slice(last, match.index));
      if (match[1]) parent.append(element('strong', '', match[1]));
      else {
        const source = byNumber.get(Number(match[2]));
        if (source) {
          if (!cited.includes(source.n)) cited.push(source.n);
          const link = element('a', 'lab-chat-cite', String(source.n));
          setHref(link, source.url);
          link.title = source.title;
          link.setAttribute('aria-label', `${source.label} ${source.n}: ${source.title}`);
          parent.append(link);
          // A word joiner keeps a following full stop or comma on the
          // citation's line.
          if (/^[.,!?:;)]/.test(plain.slice(pattern.lastIndex))) parent.append('\u2060');
        }
      }
      last = pattern.lastIndex;
    }
    if (last < plain.length) parent.append(plain.slice(last));
  };
  container.replaceChildren();
  let list = null;
  let paragraph = null;
  for (const raw of String(text).replace(/\r/g, '').split('\n')) {
    const line = raw.trim();
    if (!line) { list = null; paragraph = null; continue; }
    const bullet = line.match(/^(?:[-*•]|\d{1,2}[.)])\s+(.*)$/);
    if (bullet) {
      if (!list) { list = element('ul'); container.append(list); }
      const item = element('li');
      appendInline(item, bullet[1]);
      list.append(item);
      paragraph = null;
      continue;
    }
    list = null;
    if (!paragraph) { paragraph = element('p'); container.append(paragraph); }
    else paragraph.append(document.createElement('br'));
    appendInline(paragraph, line.replace(/^#{1,6}\s+/, ''));
  }
  return cited;
}

export function setupLabChat({ lang = 'kr', tools } = {}) {
  if (document.getElementById('lab-chat-panel')) return null;
  const text = COPY[lang === 'en' ? 'en' : 'kr'];
  const state = loadState();
  let pending = null;

  const launcher = element('button', 'lab-chat-launcher');
  launcher.type = 'button';
  launcher.setAttribute('aria-controls', 'lab-chat-panel');
  launcher.setAttribute('aria-expanded', 'false');
  launcher.innerHTML = `${ICONS.spark}<span></span>`;
  launcher.querySelector('span').textContent = text.launcher;
  launcher.setAttribute('aria-label', text.launcherLabel);
  launcher.title = text.launcherLabel;

  const panel = element('section', 'lab-chat-panel');
  panel.id = 'lab-chat-panel';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-labelledby', 'lab-chat-title');
  panel.lang = lang === 'en' ? 'en' : 'ko';

  const head = element('header', 'lab-chat-head');
  const mark = element('span', 'lab-chat-mark');
  mark.innerHTML = ICONS.spark;
  const heading = element('div', 'lab-chat-heading');
  const title = element('h2', '', text.title);
  title.id = 'lab-chat-title';
  title.append(element('span', 'lab-chat-badge', text.badge));
  heading.append(title, element('p', '', text.subtitle));
  const resetButton = element('button', 'lab-chat-icon');
  resetButton.type = 'button';
  resetButton.innerHTML = ICONS.reset;
  resetButton.setAttribute('aria-label', text.reset);
  resetButton.title = text.reset;
  const closeButton = element('button', 'lab-chat-icon');
  closeButton.type = 'button';
  closeButton.innerHTML = ICONS.close;
  closeButton.setAttribute('aria-label', text.close);
  closeButton.title = text.close;
  head.append(mark, heading, resetButton, closeButton);

  const log = element('div', 'lab-chat-log');
  log.setAttribute('role', 'log');
  log.setAttribute('aria-live', 'polite');
  log.tabIndex = 0;

  const form = element('form', 'lab-chat-form');
  const field = element('textarea');
  field.rows = 1;
  field.maxLength = MAX_QUESTION;
  field.placeholder = text.placeholder;
  field.setAttribute('aria-label', text.placeholder);
  field.enterKeyHint = 'send';
  const sendButton = element('button', 'lab-chat-send');
  sendButton.type = 'submit';
  sendButton.innerHTML = ICONS.send;
  sendButton.setAttribute('aria-label', text.send);
  form.append(field, sendButton);
  const note = element('p', 'lab-chat-note', text.note);
  panel.append(head, log, form, note);

  (tools || document.body).append(launcher);
  document.body.append(panel);

  const save = () => {
    try { storage()?.setItem(STORE_KEY, JSON.stringify({ open: !panel.hidden, messages: state.messages.slice(-MAX_SAVED) })); } catch { /* optional */ }
  };
  const scrollToEnd = () => { log.scrollTop = log.scrollHeight; };
  const resize = () => {
    field.style.height = 'auto';
    const full = field.scrollHeight;
    field.style.height = `${Math.min(full, 132)}px`;
    // Some browsers round the line height up by a pixel, which would show a
    // scrollbar on an empty field; scroll only once the text is really taller.
    field.style.overflowY = full > 132 ? 'auto' : 'hidden';
  };
  const syncSend = () => { sendButton.disabled = Boolean(pending) || !field.value.trim(); };

  function sourceList(sources, numbers, label) {
    const chosen = numbers ? numbers.map(n => sources.find(source => source.n === n)).filter(Boolean) : sources;
    if (!chosen.length) return null;
    const wrap = element('div', 'lab-chat-sources');
    wrap.append(element('p', 'lab-chat-sources-title', label));
    const listNode = element('ul');
    const visible = 3;
    for (const [index, source] of chosen.entries()) {
      const item = element('li');
      item.hidden = index >= visible;
      const link = element('a', 'lab-chat-source');
      setHref(link, source.url);
      link.append(element('span', 'lab-chat-source-kind', text.kinds[source.kind] || source.label));
      const body = element('span', 'lab-chat-source-body');
      body.append(element('span', 'lab-chat-source-title', source.title));
      if (source.meta) body.append(element('span', 'lab-chat-source-meta', source.meta));
      link.append(body);
      item.append(link);
      listNode.append(item);
    }
    wrap.append(listNode);
    if (chosen.length > visible) {
      // Keep the answer in view: the remaining sources open on request.
      const toggle = element('button', 'lab-chat-more', text.more(chosen.length - visible));
      toggle.type = 'button';
      toggle.setAttribute('aria-expanded', 'false');
      toggle.addEventListener('click', () => {
        const open = toggle.getAttribute('aria-expanded') !== 'true';
        listNode.querySelectorAll('li').forEach((item, index) => { item.hidden = !open && index >= visible; });
        toggle.setAttribute('aria-expanded', String(open));
        toggle.textContent = open ? text.less : text.more(chosen.length - visible);
      });
      wrap.append(toggle);
    }
    return wrap;
  }

  function messageNode(message) {
    const node = element('article', `lab-chat-message lab-chat-message--${message.role}`);
    node.setAttribute('aria-label', message.role === 'user' ? text.you : text.assistant);
    const bubble = element('div', 'lab-chat-bubble');
    node.append(bubble);
    if (message.role === 'user') {
      bubble.textContent = message.text;
      return node;
    }
    if (message.notice) bubble.append(element('p', 'lab-chat-notice', message.notice));
    if (message.text) {
      const answer = element('div', 'lab-chat-answer');
      message.cited = renderAnswer(answer, message.text, message.sources || []);
      bubble.append(answer);
    }
    if (message.thinking) {
      const dots = element('p', 'lab-chat-thinking', text.thinking);
      dots.append(element('span', 'lab-chat-dots'));
      bubble.append(dots);
    }
    if (message.error) bubble.append(element('p', 'lab-chat-error', message.error));
    // Sources follow the finished answer, so the list does not jump while text streams.
    if (!message.thinking && !message.streaming && message.sources?.length) {
      const list = message.fallback
        ? sourceList(message.sources.slice(0, 6), null, text.related)
        : sourceList(message.sources, message.cited || [], text.cited);
      if (list) bubble.append(list);
    }
    if (message.fallback && !message.sources?.length) bubble.append(element('p', '', text.empty));
    return node;
  }

  function renderIntro() {
    const intro = element('div', 'lab-chat-intro');
    intro.append(element('p', '', text.intro));
    const chips = element('div', 'lab-chat-suggestions');
    for (const suggestion of text.suggestions) {
      const chip = element('button', 'lab-chat-chip', suggestion);
      chip.type = 'button';
      chip.addEventListener('click', () => ask(suggestion));
      chips.append(chip);
    }
    intro.append(chips);
    return intro;
  }

  function render() {
    log.replaceChildren(renderIntro(), ...state.messages.map(messageNode));
    if (!state.messages.length) log.querySelector('.lab-chat-suggestions')?.removeAttribute('hidden');
    else log.querySelector('.lab-chat-suggestions')?.setAttribute('hidden', '');
    scrollToEnd();
  }

  let frame = 0;
  function update(message) {
    // Streaming text arrives in small pieces; draw at most once per frame.
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const index = state.messages.indexOf(message);
      const current = log.querySelectorAll('.lab-chat-message')[index];
      const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
      const next = messageNode(message);
      if (message.thinking || pending) next.setAttribute('aria-busy', 'true');
      if (current) current.replaceWith(next); else log.append(next);
      if (stick) scrollToEnd();
    });
  }

  async function ask(question) {
    const value = String(question || '').replace(/\s+/g, ' ').trim();
    if (!value || pending) return;
    if (value.length > MAX_QUESTION) {
      state.messages.push({ role: 'assistant', text: '', error: text.errors.invalid });
      render();
      return;
    }
    const history = state.messages.filter(message => message.text && !message.fallback)
      .slice(-4).map(message => ({ role: message.role, content: message.text }));
    state.messages.push({ role: 'user', text: value });
    const answer = { role: 'assistant', text: '', sources: [], thinking: true, streaming: true };
    state.messages.push(answer);
    field.value = '';
    resize();
    render();
    const controller = new AbortController();
    pending = controller;
    syncSend();
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
        body: JSON.stringify({ question: value, lang: lang === 'en' ? 'en' : 'kr', history }),
        signal: controller.signal
      });
      if (!response.body) throw new Error('network');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      const handle = event => {
        if (event.type === 'sources') answer.sources = Array.isArray(event.items) ? event.items : [];
        else if (event.type === 'delta' && typeof event.text === 'string') {
          answer.thinking = false;
          answer.text += event.text;
        } else if (event.type === 'fallback') {
          answer.thinking = false;
          answer.fallback = true;
          answer.notice = text.fallback[event.reason] || text.fallback.offline;
        } else if (event.type === 'error') {
          answer.thinking = false;
          answer.error = text.errors[event.code] || text.errors.default;
        } else if (event.type === 'done') answer.thinking = false;
        update(answer);
      };
      while (true) {
        const { value: chunk, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(chunk, { stream: true });
        let newline;
        while ((newline = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, newline).trim();
          buffer = buffer.slice(newline + 1);
          if (!line) continue;
          try { handle(JSON.parse(line)); } catch { /* ignore a malformed line */ }
        }
      }
      if (answer.thinking || (!answer.text && !answer.fallback && !answer.error)) {
        answer.error = response.ok ? text.errors.interrupted : text.errors.default;
      }
    } catch (error) {
      if (error?.name !== 'AbortError') answer.error = text.errors.network;
    } finally {
      answer.thinking = false;
      answer.streaming = false;
      if (pending === controller) pending = null;
      syncSend();
      cancelAnimationFrame(frame);
      frame = 0;
      const index = state.messages.indexOf(answer);
      if (index >= 0) {
        const current = log.querySelectorAll('.lab-chat-message')[index];
        const next = messageNode(answer);
        if (current) current.replaceWith(next); else log.append(next);
        scrollToEnd();
      }
      save();
    }
  }

  const mobile = matchMedia('(max-width: 640px)');
  // On phones the panel is a floating window: it sits where the AI button is,
  // between the page header and the tab bar, and rises above the on-screen
  // keyboard while a question is typed.
  let placing = 0;
  const place = () => {
    placing = 0;
    if (panel.hidden || !mobile.matches) return;
    const viewport = window.visualViewport;
    const height = window.innerHeight;
    // With the keyboard up, iOS scrolls the page to show the text box, so the
    // window is placed by the visible area itself: just above the keyboard.
    if (viewport && height - viewport.height > 120) {
      const size = Math.min(560, viewport.height - 16);
      panel.classList.add('is-keyboard');
      panel.style.setProperty('--lab-chat-top', `${Math.round(viewport.offsetTop + viewport.height - 8 - size)}px`);
      panel.style.setProperty('--lab-chat-height', `${Math.round(size)}px`);
      return;
    }
    panel.classList.remove('is-keyboard');
    const header = document.querySelector('.site-header')?.getBoundingClientRect();
    const top = Math.max(12, (header?.bottom || 0) + 8);
    const bottom = Math.max(12, height - (tools || launcher).getBoundingClientRect().bottom);
    panel.style.setProperty('--lab-chat-bottom', `${Math.round(bottom)}px`);
    panel.style.setProperty('--lab-chat-height', `${Math.round(Math.min(560, height - top - bottom))}px`);
  };
  const schedulePlace = () => { if (!placing) placing = requestAnimationFrame(place); };
  window.addEventListener('resize', schedulePlace);
  window.visualViewport?.addEventListener('resize', schedulePlace);
  window.visualViewport?.addEventListener('scroll', schedulePlace);
  field.addEventListener('focus', schedulePlace);
  field.addEventListener('blur', () => setTimeout(schedulePlace, 300));

  function setOpen(open, { focus = true } = {}) {
    // Measure the button's spot before it is hidden.
    if (open) {
      panel.hidden = false;
      place();
    }
    panel.hidden = !open;
    launcher.hidden = open;
    launcher.setAttribute('aria-expanded', String(open));
    document.documentElement.classList.toggle('lab-chat-open', open);
    if (open) {
      render();
      resize();
      // On a phone, focusing the box would raise the keyboard over the window;
      // the visitor taps the box when ready to type.
      if (focus) requestAnimationFrame(() => (mobile.matches ? log : field).focus({ preventScroll: true }));
    } else if (focus) launcher.focus({ preventScroll: true });
    save();
  }

  launcher.addEventListener('click', () => setOpen(true));
  closeButton.addEventListener('click', () => setOpen(false));
  resetButton.addEventListener('click', () => {
    pending?.abort();
    pending = null;
    state.messages = [];
    render();
    syncSend();
    save();
    field.focus({ preventScroll: true });
  });
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      setOpen(false);
    }
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    ask(field.value);
  });
  field.addEventListener('keydown', event => {
    // Korean input composes syllables with Enter pending; never send mid-composition.
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      ask(field.value);
    }
  });
  field.addEventListener('input', () => { resize(); syncSend(); });
  syncSend();
  // Keep the conversation across pages; reopen it only where it does not cover the page.
  if (state.open && !mobile.matches) setOpen(true, { focus: false });
  return { open: () => setOpen(true), close: () => setOpen(false), ask };
}
