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

  /** 绑定按钮、选择器和输入框，返回用于页面重绘时清理的函数 */
  function createPicker({ button, picker, input }) {
    if (!button || !picker || !input) return () => {};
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
  };
})();
