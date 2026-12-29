(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, toast } = FA.ui;
  const state = {
    mounted: false,
    loading: false,
    downloadHandler: null,
    boundTo: null,
    loadToken: 0,
    copyHandler: null,
    copyKeyHandler: null,
  };
  const DOWNLOAD_COOLDOWN_KEY = 'fanairi:downloadCooldowns';
  const DOWNLOAD_COOLDOWN_MS = 5 * 60 * 1000;
  const DOWNLOAD_COOLDOWN_MESSAGE = '请求过于频繁，请5分钟后再试';

  function readDownloadCooldowns() {
    try {
      const raw = JSON.parse(window.localStorage.getItem(DOWNLOAD_COOLDOWN_KEY) || '{}');
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    } catch {
      return {};
    }
  }

  function writeDownloadCooldowns(map) {
    try {
      window.localStorage.setItem(DOWNLOAD_COOLDOWN_KEY, JSON.stringify(map));
    } catch {
      /* 忽略隐私模式或存储空间不足 */
    }
  }

  function downloadKey(link) {
    try {
      return new URL(link.getAttribute('href'), window.location.href).pathname;
    } catch {
      return link.getAttribute('href') || '';
    }
  }

  function downloadCooldownUntil(link) {
    const key = downloadKey(link);
    const until = Number(readDownloadCooldowns()[key]);
    return Number.isFinite(until) && until > Date.now() ? until : 0;
  }

  function markDownloadCooldown(link) {
    const key = downloadKey(link);
    const map = readDownloadCooldowns();
    map[key] = Date.now() + DOWNLOAD_COOLDOWN_MS;
    writeDownloadCooldowns(map);
  }

  function updateDownloadButtons() {
    document.querySelectorAll('a[download]').forEach((link) => {
      const cooling = downloadCooldownUntil(link) > 0;
      link.classList.toggle('is-cooling', cooling);
      if (cooling) link.setAttribute('aria-disabled', 'true');
      else link.removeAttribute('aria-disabled');
    });
  }

  function onDownloadClick(event) {
    const link = event.target.closest('a[download]');
    if (!link) return;
    if (downloadCooldownUntil(link)) {
      event.preventDefault();
      event.stopPropagation();
      toast(DOWNLOAD_COOLDOWN_MESSAGE, 'error');
      return;
    }
    markDownloadCooldown(link);
    window.setTimeout(updateDownloadButtons, 0);
  }

  async function copyGroup(group = '116348762') {
    const value = String(group || '116348762');
    try {
      const ok = await FA.ui.copyText(value);
      if (ok) toast('QQ 群号已复制', 'success');
      else toast('复制失败，请手动记下群号 116348762', 'error');
    } catch {
      toast('复制失败，请手动记下群号 116348762', 'error');
    }
  }

  function onQQCardClick(event) {
    const card = event.target.closest?.('[data-copy-qq]');
    if (!card) return;
    copyGroup(card.dataset.copyQq);
  }

  function onQQCardKeydown(event) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const card = event.target.closest?.('[data-copy-qq]');
    if (!card) return;
    event.preventDefault();
    copyGroup(card.dataset.copyQq);
  }

  async function loadAiriEmojis() {
    const grid = $('#airiEmojiGrid');
    if (!grid) return;
    const token = ++state.loadToken;
    state.loading = true;
    grid.textContent = '';
    try {
      const data = await FA.api.get('/api/airimojis');
      if (token !== state.loadToken || !state.mounted || grid !== $('#airiEmojiGrid')) return;
      const items = data && Array.isArray(data.items) ? data.items : [];
      const count = $('#airiEmojiCount');
      if (count) count.textContent = String(items.length);
      if (!items.length) {
        grid.appendChild(el('p', 'airi-emoji-loading', '暂时没有可下载的动图 '));
        return;
      }
      const fragment = document.createDocumentFragment();
      items.forEach((item) => {
        const link = el('a', 'airi-emoji-card');
        link.href = item.url;
        link.download = item.file || `${item.name}.gif`;
        link.title = `下载 ${item.name}`;
        link.setAttribute('aria-label', `下载爱莉动图：${item.name}`);
        const image = el('img');
        if (item.thumb) {
          image.src = item.thumb;
          image.alt = item.name;
          image.loading = 'lazy';
          image.decoding = 'async';
          link.appendChild(image);
        } else {
          link.appendChild(el('span', 'airi-emoji-thumb-placeholder', 'GIF'));
        }
        const footer = el('span', 'airi-emoji-name');
        footer.appendChild(el('span', '', item.name));
        footer.appendChild(el('small', '', '下载 GIF'));
        link.appendChild(footer);
        fragment.appendChild(link);
      });
      grid.appendChild(fragment);
      updateDownloadButtons();
    } catch (error) {
      if (token === state.loadToken && state.mounted) {
        grid.appendChild(el('p', 'airi-emoji-loading', error.message || '动图加载失败，请稍后再试 '));
      }
    } finally {
      if (token === state.loadToken) state.loading = false;
    }
  }

  function mount() {
    const grid = $('#airiEmojiGrid');
    if (!grid) return;
    if (state.mounted && state.boundTo === grid) return;
    if (state.downloadHandler) {
      document.removeEventListener('click', state.downloadHandler, true);
      state.downloadHandler = null;
    }
    state.mounted = true;
    state.boundTo = grid;
    state.loading = false;
    state.loadToken += 1;
    state.downloadHandler = (event) => onDownloadClick(event);
    document.addEventListener('click', state.downloadHandler, true);
    state.copyHandler = onQQCardClick;
    state.copyKeyHandler = onQQCardKeydown;
    document.addEventListener('click', state.copyHandler);
    document.addEventListener('keydown', state.copyKeyHandler);
    updateDownloadButtons();
    loadAiriEmojis();
  }

  function unmount() {
    state.mounted = false;
    state.boundTo = null;
    state.loading = false;
    state.loadToken += 1;
    if (state.downloadHandler) {
      document.removeEventListener('click', state.downloadHandler, true);
      state.downloadHandler = null;
    }
    if (state.copyHandler) {
      document.removeEventListener('click', state.copyHandler);
      state.copyHandler = null;
    }
    if (state.copyKeyHandler) {
      document.removeEventListener('keydown', state.copyKeyHandler);
      state.copyKeyHandler = null;
    }
  }

  FA.friends = { mount, unmount };
})();
