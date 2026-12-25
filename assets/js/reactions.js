(function () {
  const FA = (window.FA = window.FA || {});
  const FALLBACK_IDS = Array.from({ length: 13 }, (_, index) => index + 1);
  let IDS = [];
  const PATTERN = /\[\[reaction(\d{5})\]\]/g;
  const TOKEN = (id) => `[[reaction${String(id).padStart(5, '0')}]]`;
  const URL = (id) => `/res/items/reactions/reaction${String(id).padStart(5, '0')}.png`;
  let loadPromise = null;

  function normalizeIds(value) {
    if (!Array.isArray(value)) return [];
    return [...new Set(value.map(Number).filter((id) => Number.isInteger(id) && id > 0))].sort(
      (a, b) => a - b,
    );
  }

  /** 从目录清单接口读取表情包，新增图片后无需修改前端数量 */
  function load() {
    if (loadPromise) return loadPromise;
    loadPromise = fetch('/api/reactions', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => normalizeIds(data && data.ids))
      .catch(() => [])
      .then((ids) => {
        IDS = ids.length ? ids : FALLBACK_IDS.slice();
        document.dispatchEvent(
          new CustomEvent('fa:reactions-updated', { detail: { ids: IDS.slice() } }),
        );
        return IDS;
      });
    return loadPromise;
  }

  function isReactionId(id) {
    return Number.isInteger(id) && id > 0 && id <= 99999;
  }

  function icon() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'reaction-icon');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const circle = document.createElementNS(ns, 'circle');
    circle.setAttribute('cx', '12');
    circle.setAttribute('cy', '12');
    circle.setAttribute('r', '8.5');
    const mouth = document.createElementNS(ns, 'path');
    mouth.setAttribute('d', 'M8.5 14.2c.9 1.25 2.05 1.85 3.5 1.85s2.6-.6 3.5-1.85');
    const eyes = document.createElementNS(ns, 'path');
    eyes.setAttribute('d', 'M9 9.7h.01M15 9.7h.01');
    svg.append(circle, mouth, eyes);
    return svg;
  }

  function insert(input, id, { focus = false } = {}) {
    if (!input || input.disabled || input.readOnly) return;
    const token = TOKEN(id);
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    input.value = `${input.value.slice(0, start)}${token}${input.value.slice(end)}`;
    const next = start + token.length;
    if (focus) input.focus();
    try {
      input.setSelectionRange(next, next);
    } catch {
      /* 部分输入控件不支持设置选区 */
    }
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function tokenByDeletion(text, caret, direction) {
    PATTERN.lastIndex = 0;
    for (const match of String(text).matchAll(PATTERN)) {
      if (!isReactionId(Number(match[1]))) continue;
      const start = match.index;
      const end = start + match[0].length;
      if (direction === 'backward') {
        if (start < caret && caret <= end) return { start, end };
      } else if (start <= caret && caret < end) {
        return { start, end };
      }
    }
    return null;
  }

  function expandSelectionTokens(text, start, end) {
    PATTERN.lastIndex = 0;
    let nextStart = start;
    let nextEnd = end;
    for (const match of String(text).matchAll(PATTERN)) {
      if (!isReactionId(Number(match[1]))) continue;
      const tokenStart = match.index;
      const tokenEnd = tokenStart + match[0].length;
      if (tokenStart < end && tokenEnd > start) {
        nextStart = Math.min(nextStart, tokenStart);
        nextEnd = Math.max(nextEnd, tokenEnd);
      }
    }
    return { start: nextStart, end: nextEnd };
  }

  function renderInto(node, value) {
    if (!node) return;
    node.textContent = '';
    const text = String(value || '');
    let last = 0;
    PATTERN.lastIndex = 0;
    let match;
    while ((match = PATTERN.exec(text))) {
      if (match.index > last) node.appendChild(document.createTextNode(text.slice(last, match.index)));
      const id = Number(match[1]);
      if (isReactionId(id)) {
        const image = document.createElement('img');
        image.className = 'markdown-reaction';
        image.src = URL(id);
        image.alt = `表情包 ${id}`;
        image.loading = 'lazy';
        image.decoding = 'async';
        node.appendChild(image);
      } else {
        node.appendChild(document.createTextNode(match[0]));
      }
      last = match.index + match[0].length;
    }
    if (last < text.length) node.appendChild(document.createTextNode(text.slice(last)));
  }

  function renderHtml(escapedHtml) {
    PATTERN.lastIndex = 0;
    return String(escapedHtml || '').replace(PATTERN, (match, rawId) => {
      const id = Number(rawId);
      if (!isReactionId(id)) return match;
      return `<img class="markdown-reaction" src="${URL(id)}" alt="表情包 ${id}" loading="lazy" decoding="async">`;
    });
  }

  function buildPicker(picker, onSelect) {
    if (!picker || picker.dataset.ready === '1') return;
    picker.dataset.ready = '1';
    IDS.forEach((id) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'reaction-option';
      button.title = `插入表情包 ${id}`;
      button.setAttribute('aria-label', `插入表情包 ${id}`);
      const image = document.createElement('img');
      image.src = URL(id);
      image.alt = '';
      image.loading = 'lazy';
      button.appendChild(image);
      button.addEventListener('click', () => onSelect(id));
      picker.appendChild(button);
    });
  }

  /** 根据按钮位置把选择器限制在可视区域内，避免被弹窗裁切 */
  function positionPicker(picker, button) {
    if (!picker || picker.hidden) return;
    const rect = button.getBoundingClientRect();
    const width = picker.offsetWidth;
    const height = picker.offsetHeight;
    const viewportWidth = document.documentElement.clientWidth || window.innerWidth;
    const viewportHeight = document.documentElement.clientHeight || window.innerHeight;
    const margin = 12;
    const gap = 8;
    let left = rect.left + rect.width / 2 - width / 2;
    left = Math.min(Math.max(margin, left), viewportWidth - width - margin);
    let top = rect.top - height - gap;
    if (top < margin) top = rect.bottom + gap;
    top = Math.max(margin, Math.min(top, viewportHeight - height - margin));
    picker.style.left = `${Math.round(left)}px`;
    picker.style.top = `${Math.round(top)}px`;
  }

  /** 在输入框上方显示表情包图片预览，隐藏原始 [[reactionXXXXX]] 文本 */
  function enhanceInput(input) {
    if (!input || input.dataset.reactionMirror === '1') return;
    if (input.tagName === 'INPUT' && !['text', 'search'].includes(input.type)) return;
    if (!['INPUT', 'TEXTAREA'].includes(input.tagName)) return;
    const host = input.parentElement;
    if (!host) return;
    input.dataset.reactionMirror = '1';
    const style = window.getComputedStyle(host);
    if (style.position === 'static') host.classList.add('reaction-mirror-host');
    const mirror = document.createElement('div');
    mirror.className = 'reaction-input-mirror';
    mirror.hidden = true;
    mirror.setAttribute('aria-hidden', 'true');
    host.appendChild(mirror);
    const sync = () => {
      const value = input.value || '';
      const hasReaction = /\[\[reaction\d{5}\]\]/.test(value);
      if (!hasReaction) {
        mirror.hidden = true;
        mirror.textContent = '';
        input.classList.remove('has-reaction-mirror');
        return;
      }
      const computed = window.getComputedStyle(input);
      const props = [
        'fontFamily',
        'fontSize',
        'fontWeight',
        'lineHeight',
        'letterSpacing',
        'paddingTop',
        'paddingRight',
        'paddingBottom',
        'paddingLeft',
        'textAlign',
        'wordBreak',
        'overflowWrap',
        'tabSize',
      ];
      props.forEach((prop) => {
        mirror.style[prop] = computed[prop];
      });
      mirror.style.top = `${input.offsetTop}px`;
      mirror.style.left = `${input.offsetLeft}px`;
      mirror.style.width = `${input.offsetWidth}px`;
      mirror.style.height = `${input.offsetHeight}px`;
      mirror.style.border = `${computed.borderWidth} solid transparent`;
      mirror.textContent = '';
      let last = 0;
      let match;
      PATTERN.lastIndex = 0;
      while ((match = PATTERN.exec(value))) {
        if (match.index > last) {
          mirror.appendChild(document.createTextNode(value.slice(last, match.index)));
        }
        const id = Number(match[1]);
        if (isReactionId(id)) {
          const image = document.createElement('img');
          image.className = 'reaction-input-image';
          image.src = URL(id);
          image.alt = `表情包 ${id}`;
          image.loading = 'lazy';
          image.decoding = 'async';
          mirror.appendChild(image);
        } else {
          mirror.appendChild(document.createTextNode(match[0]));
        }
        last = match.index + match[0].length;
      }
      if (last < value.length) mirror.appendChild(document.createTextNode(value.slice(last)));
      mirror.hidden = false;
      input.classList.add('has-reaction-mirror');
      mirror.scrollTop = input.scrollTop;
    };
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        sync();
      });
    };
    const applyDeletion = (start, end) => {
      const value = input.value || '';
      input.value = `${value.slice(0, start)}${value.slice(end)}`;
      try {
        input.setSelectionRange(start, start);
      } catch {
        /* 部分输入控件不支持设置选区 */
      }
      input.dispatchEvent(new Event('input', { bubbles: true }));
      schedule();
    };
    const resolveDeletion = (direction) => {
      const value = input.value || '';
      if (!/\[\[reaction\d{5}\]\]/.test(value)) return false;
      const start = input.selectionStart;
      const end = input.selectionEnd;
      if (typeof start !== 'number' || typeof end !== 'number') return false;
      if (start !== end) {
        const expanded = expandSelectionTokens(value, start, end);
        if (expanded.start === start && expanded.end === end) return false;
        applyDeletion(expanded.start, expanded.end);
        return true;
      }
      const token = tokenByDeletion(value, start, direction);
      if (!token) return false;
      applyDeletion(token.start, token.end);
      return true;
    };
    let skipBeforeInput = false;
    input.addEventListener('keydown', (event) => {
      if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      const direction =
        event.key === 'Backspace' ? 'backward' : event.key === 'Delete' ? 'forward' : '';
      if (!direction) return;
      if (resolveDeletion(direction)) {
        skipBeforeInput = true;
        window.setTimeout(() => {
          skipBeforeInput = false;
        }, 0);
        event.preventDefault();
      }
    });
    input.addEventListener('beforeinput', (event) => {
      if (event.defaultPrevented) return;
      if (skipBeforeInput) {
        skipBeforeInput = false;
        return;
      }
      const direction =
        event.inputType === 'deleteContentBackward'
          ? 'backward'
          : event.inputType === 'deleteContentForward'
            ? 'forward'
            : '';
      if (!direction) return;
      if (resolveDeletion(direction)) event.preventDefault();
    });
    input.addEventListener('input', schedule);
    input.addEventListener('scroll', () => {
      if (!mirror.hidden) mirror.scrollTop = input.scrollTop;
    }, { passive: true });
    window.addEventListener('resize', schedule);
    if ('ResizeObserver' in window) {
      const observer = new ResizeObserver(schedule);
      observer.observe(input);
      input.addEventListener('fa:reaction-mirror-cleanup', () => observer.disconnect(), { once: true });
    }
    sync();
  }

  /** 绑定按钮、选择器和输入框，返回用于页面重绘时清理的函数 */
  function createPicker({ button, picker, input }) {
    if (!button || !picker || !input) return () => {};
    enhanceInput(input);
    const controller = new AbortController();
    const { signal } = controller;
    let disposed = false;
    const onSelect = (id) => {
      insert(input, id);
      picker.hidden = true;
      button.setAttribute('aria-expanded', 'false');
    };
    const ensureOptions = async () => {
      await load();
      if (!disposed) buildPicker(picker, onSelect);
    };
    ensureOptions();
    const close = () => {
      if (picker.hidden) return;
      picker.hidden = true;
      button.setAttribute('aria-expanded', 'false');
    };
    const reposition = () => positionPicker(picker, button);
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener(
      'click',
      async () => {
        if (picker.hidden) await ensureOptions();
        if (disposed) return;
        const open = picker.hidden;
        picker.hidden = !open;
        button.setAttribute('aria-expanded', String(open));
        if (open) {
          reposition();
          window.requestAnimationFrame(reposition);
        }
      },
      { signal },
    );
    window.addEventListener('resize', reposition, { signal });
    window.addEventListener('scroll', reposition, { signal, capture: true, passive: true });
    picker.addEventListener(
      'wheel',
      (event) => {
        if (!event.deltaY) return;
        event.preventDefault();
        event.stopPropagation();
        if (picker.scrollHeight <= picker.clientHeight) return;
        const step =
          event.deltaMode === 1
            ? 16
            : event.deltaMode === 2
              ? picker.clientHeight
              : event.deltaY;
        picker.scrollTop += step;
      },
      { signal, passive: false },
    );
    let touchStartY = 0;
    let touchStartScroll = 0;
    picker.addEventListener(
      'touchstart',
      (event) => {
        if (event.touches.length !== 1) return;
        touchStartY = event.touches[0].clientY;
        touchStartScroll = picker.scrollTop;
      },
      { signal, passive: true },
    );
    picker.addEventListener(
      'touchmove',
      (event) => {
        if (event.touches.length !== 1) return;
        event.preventDefault();
        event.stopPropagation();
        if (picker.scrollHeight <= picker.clientHeight) return;
        picker.scrollTop = touchStartScroll - (event.touches[0].clientY - touchStartY);
      },
      { signal, passive: false },
    );
    document.addEventListener(
      'click',
      (event) => {
        if (event.target.closest('[data-reaction-picker]') || button.contains(event.target)) return;
        close();
      },
      { signal },
    );
    picker.dataset.reactionPicker = '1';
    return () => {
      disposed = true;
      input.dispatchEvent(new Event('fa:reaction-mirror-cleanup'));
      controller.abort();
    };
  }

  load();

  FA.reactions = {
    get IDS() {
      return IDS.slice();
    },
    load,
    token: TOKEN,
    url: URL,
    icon,
    insert,
    renderInto,
    renderHtml,
    createPicker,
    enhanceInput,
  };
})();
