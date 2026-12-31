(function () {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const STATUS_LABELS = { pending: '已发布', approved: '已发布', rejected: '未通过' };
  const initialAuthenticated = document.body.dataset.adminAuth === '1';
  const SYSTEM_RANGE_OPTIONS = {
    '1min': '1 分钟',
    '1h': '1 小时',
    '1d': '1 天',
    '1w': '1 周',
    '1m': '1 个月',
    '1y': '1 年',
  };
  const state = {
    user: initialAuthenticated
      ? {
          displayName: document.body.dataset.adminName || '管理员',
          isOwner: document.body.dataset.adminOwner === '1',
        }
      : null,
    tab: document.body.dataset.adminView || 'overview',
    stats: null,
    systemHistory: null,
    systemRange: '1h',
    systemHistoryLoading: false,
    systemHistoryError: '',
    works: [],
    reports: [],
    adminPosts: [],
    chat: [],
    users: [],
    announcements: [],
    mails: [],
    mailSelected: new Set(),
    mailQuery: '',
    mailCooldown: null,
    identityCooldown: null,
    mailCooldownTimer: null,
    identityCooldownTimer: null,
    logs: [],
    logsLoading: false,
    worksQuery: '',
    reportsFilter: 'pending',
    postsQuery: '',
    userQuery: '',
    chatQuery: '',
    timer: null,
    contentTimer: null,
    systemTimer: null,
    logTimer: null,
    contentVersion: '',
    logSignature: '',
    aiTimer: null,
    refreshing: false,
    announcementPickerCleanup: null,
    announcementEditing: null,
  };

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function button(label, className, onClick) {
    const node = el('button', className, label);
    node.type = 'button';
    if (onClick) node.addEventListener('click', onClick);
    return node;
  }

  function escapeAdminHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function communityContentUrl(type, id) {
    const production = /(^|\.)fanairi\.top$/i.test(window.location.hostname);
    const base = production ? 'https://community.fanairi.top' : '/community';
    return type === 'work'
      ? `${base}/illustrations?work=${encodeURIComponent(id)}`
      : `${base}/posts?post=${encodeURIComponent(id)}`;
  }

  function absoluteCommunityContentUrl(type, id) {
    try {
      return new URL(communityContentUrl(type, id), window.location.origin).href;
    } catch {
      return communityContentUrl(type, id);
    }
  }

  async function copyAdminText(value) {
    const text = String(value ?? '');
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      /* 使用兼容方案 */
    }
    const field = el('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    field.remove();
    return ok;
  }

  let REACTION_IDS = [];
  let reactionLoadPromise = null;
  const ADMIN_ASSET_PREFIXES = [
    '/res/',
    '/user-avatar/',
    '/user-art/',
    '/post-image/',
    '/announcement-img/',
    '/cover-art/',
  ];

  /** 后台可能部署在独立子域名，通过 /admin/ 同源别名加载主站资源 */
  function adminAsset(value) {
    const url = String(value || '');
    if (!url || /^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith('/admin/')) return url;
    const prefix = ADMIN_ASSET_PREFIXES.find((item) => url.startsWith(item));
    return prefix ? `/admin${url}` : url;
  }

  const reactionUrl = (id) =>
    adminAsset(`/res/items/reactions/reaction${String(id).padStart(5, '0')}.png`);
  const reactionToken = (id) => `[[reaction${String(id).padStart(5, '0')}]]`;

  function loadReactionIds() {
    if (reactionLoadPromise) return reactionLoadPromise;
    reactionLoadPromise = fetch('/api/reactions', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) =>
        Array.isArray(data?.ids)
          ? data.ids.map(Number).filter((id) => Number.isInteger(id) && id > 0)
          : [],
      )
      .catch(() => [])
      .then((ids) => {
        REACTION_IDS = ids.length ? [...new Set(ids)].sort((a, b) => a - b) : Array.from({ length: 34 }, (_, index) => index + 1);
        return REACTION_IDS;
      });
    return reactionLoadPromise;
  }

  function insertReaction(input, id) {
    if (!input) return;
    const token = reactionToken(id);
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    input.value = `${input.value.slice(0, start)}${token}${input.value.slice(end)}`;
    const next = start + token.length;
    input.focus();
    input.setSelectionRange(next, next);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function createReactionIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'admin-reaction-icon');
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

  function createAdminReactionPicker({ button: trigger, picker, input }) {
    if (!trigger || !picker || !input) return () => {};
    const controller = new AbortController();
    const { signal } = controller;
    let disposed = false;
    const buildOptions = async () => {
      if (picker.dataset.ready === '1') return;
      await loadReactionIds();
      if (disposed || picker.dataset.ready === '1') return;
      picker.dataset.ready = '1';
      REACTION_IDS.forEach((id) => {
        const option = el('button', 'admin-reaction-option');
        option.type = 'button';
        option.title = `插入表情包 ${id}`;
        option.setAttribute('aria-label', `插入表情包 ${id}`);
        const image = el('img');
        image.src = reactionUrl(id);
        image.alt = '';
        image.loading = 'lazy';
        option.appendChild(image);
        option.addEventListener('click', () => {
          insertReaction(input, id);
          picker.hidden = true;
          trigger.setAttribute('aria-expanded', 'false');
        });
        picker.appendChild(option);
      });
    };
    buildOptions();
    trigger.setAttribute('aria-expanded', 'false');
    trigger.addEventListener(
      'click',
      async () => {
        if (picker.hidden) await buildOptions();
        if (disposed) return;
        const open = picker.hidden;
        picker.hidden = !open;
        trigger.setAttribute('aria-expanded', String(open));
      },
      { signal },
    );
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
    let pickerTouchY = 0;
    let pickerTouchScroll = 0;
    picker.addEventListener(
      'touchstart',
      (event) => {
        if (event.touches.length !== 1) return;
        pickerTouchY = event.touches[0].clientY;
        pickerTouchScroll = picker.scrollTop;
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
        picker.scrollTop = pickerTouchScroll - (event.touches[0].clientY - pickerTouchY);
      },
      { signal, passive: false },
    );
    document.addEventListener(
      'click',
      (event) => {
        if (picker.hidden) return;
        if (event.target.closest('.admin-reaction-picker') || trigger.contains(event.target)) return;
        picker.hidden = true;
        trigger.setAttribute('aria-expanded', 'false');
      },
      { signal },
    );
    return () => {
      disposed = true;
      controller.abort();
    };
  }

  function fmtDate(iso) {
    const stamp = Date.parse(iso);
    if (!Number.isFinite(stamp)) return '—';
    const date = new Date(stamp);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
      date.getDate(),
    ).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(
      date.getMinutes(),
    ).padStart(2, '0')}`;
  }

  function fmtAgo(iso) {
    const stamp = Date.parse(iso);
    if (!Number.isFinite(stamp)) return '';
    const diff = Math.max(0, Date.now() - stamp);
    if (diff < 60 * 60 * 1000) return `${Math.max(1, Math.floor(diff / 60000))} 分钟前`;
    if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)} 小时前`;
    if (diff < 7 * 24 * 60 * 60 * 1000) return `${Math.floor(diff / 86400000)} 天前`;
    return fmtDate(iso);
  }

  function fmtLogTime(iso) {
    const stamp = Date.parse(iso);
    if (!Number.isFinite(stamp)) return '—';
    const date = new Date(stamp);
    return `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(
      2,
      '0',
    )} ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(
      2,
      '0',
    )}:${String(date.getSeconds()).padStart(2, '0')}`;
  }

  function fmtBytes(value) {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    let size = number;
    let index = 0;
    while (size >= 1024 && index < units.length - 1) {
      size /= 1024;
      index += 1;
    }
    return `${size.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
  }

  function fmtNumber(value) {
    return Number(value || 0).toLocaleString('zh-CN');
  }

  function raiseToastStack(stack) {
    if (typeof stack.showPopover !== 'function') return;
    if (!stack.hasAttribute('popover')) stack.setAttribute('popover', 'manual');
    try {
      if (stack.matches(':popover-open')) stack.hidePopover();
      stack.showPopover();
    } catch {
      // 不支持 Popover 的浏览器继续使用普通 fixed 层
    }
  }

  function hideToastStack(stack) {
    if (stack.children.length) return;
    if (typeof stack.hidePopover !== 'function') return;
    try {
      if (stack.matches(':popover-open')) stack.hidePopover();
    } catch {
      // 忽略关闭失败
    }
  }

  function raiseToastsAboveDialog() {
    const stack = $('#adminToasts');
    if (stack && stack.children.length) raiseToastStack(stack);
  }

  function toast(message, type = 'info') {
    const stack = $('#adminToasts');
    if (!stack) return;
    const node = el('div', `admin-toast ${type}`, message);
    stack.appendChild(node);
    raiseToastStack(stack);
    window.setTimeout(() => {
      node.classList.add('is-leaving');
      window.setTimeout(() => {
        node.remove();
        hideToastStack(stack);
      }, 300);
    }, 2800);
  }

  let confirmResolver = null;

  function closeAdminConfirm(value) {
    const finish = confirmResolver;
    if (!finish) return;
    confirmResolver = null;
    const dialog = $('#adminConfirmDialog');
    if (dialog && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
    finish(value);
  }

  function confirmAction(options = {}) {
    const dialog = $('#adminConfirmDialog');
    if (!dialog) return Promise.resolve(false);
    if (confirmResolver) closeAdminConfirm(false);

    const title = $('#adminConfirmTitle');
    const message = $('#adminConfirmMessage');
    const ok = $('#adminConfirmOk');
    const cancel = $('#adminConfirmCancel');
    const close = $('#adminConfirmClose');

    if (title) title.textContent = options.title || '确认操作';
    if (message) message.textContent = options.message || '';
    const extra = $('#adminConfirmExtra');
    if (extra) {
      extra.textContent = '';
      const content = options.content;
      if (content && typeof content === 'object' && typeof content.nodeType === 'number') {
        extra.appendChild(content);
        extra.hidden = false;
      } else {
        extra.hidden = true;
      }
    }
    if (ok) {
      ok.textContent = options.okText || '确定';
      ok.className = `admin-btn ${options.danger === false ? 'primary' : 'danger'}`;
      ok.onclick = () => closeAdminConfirm(true);
    }
    if (cancel) cancel.onclick = () => closeAdminConfirm(false);
    if (close) close.onclick = () => closeAdminConfirm(false);
    dialog.onclose = () => {
      if (confirmResolver) closeAdminConfirm(false);
    };
    dialog.oncancel = (event) => {
      event.preventDefault();
      closeAdminConfirm(false);
    };
    dialog.onclick = (event) => {
      if (event.target === dialog) closeAdminConfirm(false);
    };

    return new Promise((resolve) => {
      confirmResolver = resolve;
      if (typeof dialog.showModal === 'function' && !dialog.open) dialog.showModal();
      else if (!dialog.open) dialog.setAttribute('open', '');
      raiseToastsAboveDialog();
    });
  }

  let rejectReasonResolver = null;

  function closeRejectReason(value) {
    const finish = rejectReasonResolver;
    if (!finish) return;
    rejectReasonResolver = null;
    const dialog = $('#rejectReasonDialog');
    if (dialog && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
    finish(value);
  }

  function askRejectReason(options = {}) {
    const dialog = $('#rejectReasonDialog');
    if (!dialog) return Promise.resolve(null);
    if (rejectReasonResolver) closeRejectReason(null);
    const title = $('#rejectReasonTitle');
    const message = $('#rejectReasonMessage');
    const label = $('#rejectReasonLabel');
    const input = $('#rejectReasonInput');
    const error = $('#rejectReasonError');
    const ok = $('#rejectReasonOk');
    if (title) title.textContent = options.title || '填写拒绝原因';
    if (message) message.textContent = options.message || '';
    if (label) label.textContent = options.label || '拒绝原因';
    if (ok) ok.textContent = options.okText || '确认拒绝';
    if (input) {
      input.value = '';
      input.placeholder = options.placeholder || '请填写拒绝原因，用户会在通知中看到';
    }
    if (error) {
      error.textContent = '';
      error.hidden = true;
    }
    dialog.onclose = () => {
      if (rejectReasonResolver) closeRejectReason(null);
    };
    dialog.oncancel = (event) => {
      event.preventDefault();
      closeRejectReason(null);
    };
    dialog.onclick = (event) => {
      if (event.target === dialog) closeRejectReason(null);
    };
    return new Promise((resolve) => {
      rejectReasonResolver = resolve;
      if (typeof dialog.showModal === 'function' && !dialog.open) dialog.showModal();
      else if (!dialog.open) dialog.setAttribute('open', '');
      raiseToastsAboveDialog();
      window.setTimeout(() => input?.focus(), 40);
    });
  }

  let ownerPasswordResolver = null;

  function closeOwnerPassword(value) {
    const finish = ownerPasswordResolver;
    if (!finish) return;
    ownerPasswordResolver = null;
    const dialog = $('#ownerPasswordDialog');
    if (dialog && dialog.open) {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    }
    finish(value);
  }

  function askOwnerPassword(options = {}) {
    const dialog = $('#ownerPasswordDialog');
    if (!dialog) return Promise.resolve(null);
    if (ownerPasswordResolver) closeOwnerPassword(null);
    const title = $('#ownerPasswordTitle');
    const message = $('#ownerPasswordMessage');
    const error = $('#ownerPasswordError');
    const input = $('#ownerPasswordInput');
    const confirm = $('#ownerPasswordConfirm');
    if (title) title.textContent = options.title || '站长验证';
    if (message) message.textContent = options.message || '此操作需要验证站长密码';
    if (error) {
      error.textContent = '';
      error.hidden = true;
    }
    if (input) input.value = '';
    if (confirm) confirm.textContent = options.okText || '确认';
    return new Promise((resolve) => {
      ownerPasswordResolver = resolve;
      if (typeof dialog.showModal === 'function' && !dialog.open) dialog.showModal();
      else if (!dialog.open) dialog.setAttribute('open', '');
      raiseToastsAboveDialog();
      window.setTimeout(() => input?.focus(), 40);
    });
  }
  async function request(path, options = {}) {
    const { method = 'GET', body, skipAuth = false } = options;
    const headers = {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(path, {
      method,
      headers,
      credentials: 'same-origin',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!response.ok) {
      if (
        !skipAuth &&
        (response.status === 401 || (response.status === 403 && data && data.code === 'forbidden'))
      ) {
        showLogin('登录状态已失效或没有管理员权限，请重新登录');
      }
      const error = new Error((data && data.error) || `请求失败（${response.status}）`);
      error.status = response.status;
      throw error;
    }
    return data;
  }

  function closeAdminNav() {
    const shell = $('#adminShell');
    const toggle = $('#adminNavToggle');
    const backdrop = $('#adminNavBackdrop');
    if (shell) shell.classList.remove('is-nav-open');
    if (toggle) {
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-label', '打开后台导航');
    }
    if (backdrop) backdrop.hidden = true;
    document.body.classList.remove('admin-nav-open');
  }

  function setAdminNavOpen(open) {
    const shell = $('#adminShell');
    const toggle = $('#adminNavToggle');
    const backdrop = $('#adminNavBackdrop');
    if (!shell || !toggle) return;
    shell.classList.toggle('is-nav-open', open);
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.setAttribute('aria-label', open ? '关闭后台导航' : '打开后台导航');
    if (backdrop) backdrop.hidden = !open;
    document.body.classList.toggle('admin-nav-open', open);
  }

  function showLogin(message = '') {
    state.user = null;
    stopAutoRefresh();
    if (ownerPasswordResolver) closeOwnerPassword(null);
    if (state.aiTimer) {
      clearInterval(state.aiTimer);
      state.aiTimer = null;
    }
    closeAdminNav();
    const loginView = $('#loginView');
    const app = $('#adminApp');
    if (loginView) loginView.hidden = false;
    if (app) app.hidden = true;
    const name = $('#adminUserName');
    const navToggle = $('#adminNavToggle');
    if (name) name.hidden = true;
    if (navToggle) navToggle.hidden = true;
    const error = $('#loginError');
    if (error) {
      error.textContent = message;
      error.hidden = !message;
    }
  }

  function showApp() {
    closeAdminNav();
    const loginView = $('#loginView');
    const app = $('#adminApp');
    if (loginView) loginView.hidden = true;
    if (app) app.hidden = false;
    const name = $('#adminUserName');
    const navToggle = $('#adminNavToggle');
    if (name) {
      name.hidden = false;
      name.textContent = `${state.user.displayName} · ${state.user.isOwner ? '站长' : '管理员'}`;
    }
    if (navToggle) navToggle.hidden = false;
  }

  function stopAutoRefresh() {
    ['timer', 'contentTimer', 'systemTimer', 'logTimer'].forEach((key) => {
      if (state[key]) {
        clearInterval(state[key]);
        state[key] = null;
      }
    });
  }

  function startAutoRefresh() {
    stopAutoRefresh();
    let contentPolling = false;
    let systemPolling = false;
    let logPolling = false;

    const pollContent = async () => {
      if (!state.user || contentPolling || state.refreshing) return;
      contentPolling = true;
      try {
        const data = await request('/api/admin/updates');
        const version = String(data?.version || '');
        if (!version) return;
        if (!state.contentVersion) {
          state.contentVersion = version;
          return;
        }
        if (version !== state.contentVersion) {
          await refreshCurrentView();
          state.contentVersion = version;
        }
      } catch {
        /* 自动轮询失败时保持当前页面，等待下一次轮询 */
      } finally {
        contentPolling = false;
      }
    };

    const pollSystem = async () => {
      if (!state.user || state.tab !== 'overview' || systemPolling) return;
      systemPolling = true;
      try {
        const data = await request(
          `/api/admin/system-live?range=${encodeURIComponent(state.systemRange)}`,
        );
        if (state.tab !== 'overview') return;
        if (data?.server) updateLiveServer(data.server);
        if (
          data?.history &&
          data.history.range === state.systemRange &&
          !state.systemHistoryLoading
        ) {
          refreshSystemHistoryPanel(data.history);
        }
      } catch {
        /* 忽略实时状态轮询错误 */
      } finally {
        systemPolling = false;
      }
    };

    const pollLogs = async () => {
      if (state.tab !== 'logs' || state.logsLoading || logPolling) return;
      logPolling = true;
      try {
        await fetchRuntimeLogs();
        const latest = state.logs[0];
        const signature = `${state.logs.length}:${latest?.at || ''}:${latest?.message || ''}`;
        if (!state.logSignature) {
          state.logSignature = signature;
        } else if (signature !== state.logSignature) {
          state.logSignature = signature;
          if (state.tab === 'logs') render();
        }
      } catch {
        /* 忽略日志轮询错误 */
      } finally {
        logPolling = false;
      }
    };

    pollContent();
    pollSystem();
    pollLogs();
    state.contentTimer = window.setInterval(pollContent, 3000);
    state.systemTimer = window.setInterval(pollSystem, 1000);
    state.logTimer = window.setInterval(pollLogs, 4000);
  }

  function isEditingAdminView() {
    const active = document.activeElement;
    const content = $('#adminContent');
    if (!active || !content || !content.contains(active)) return false;
    return ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName);
  }

  async function fetchRuntimeLogs() {
    const data = await request('/api/admin/logs');
    state.logs = Array.isArray(data.logs) ? data.logs : [];
  }

  async function loadLogs() {
    state.logsLoading = true;
    if (state.tab === 'logs') render();
    try {
      await fetchRuntimeLogs();
    } finally {
      state.logsLoading = false;
    }
    if (state.tab === 'logs') render();
  }

  async function refreshCurrentView() {
    if (!state.user || state.refreshing) return;
    state.refreshing = true;
    try {
      if (state.tab === 'overview') {
        await loadAll();
        return;
      }
      if (state.tab === 'reports') {
        const data = await request('/api/admin/reports?status=all');
        state.reports = Array.isArray(data.reports) ? data.reports : [];
        if (state.tab === 'reports' && !isEditingAdminView()) render();
        return;
      }
      if (state.tab === 'illustrations') {
        const data = await request('/api/admin/works');
        state.works = Array.isArray(data.works) ? data.works : [];
        if (state.tab === 'illustrations' && !isEditingAdminView()) render();
        return;
      }
      if (state.tab === 'posts') {
        const data = await request('/api/admin/posts');
        state.adminPosts = Array.isArray(data.posts) ? data.posts : [];
        if (state.tab === 'posts' && !isEditingAdminView()) render();
        return;
      }
      if (state.tab === 'chat') {
        const data = await request('/api/admin/chat');
        state.chat = Array.isArray(data.messages) ? data.messages : [];
        if (state.tab === 'chat' && !isEditingAdminView()) render();
        return;
      }
      if (state.tab === 'users') {
        const [usersData, stats] = await Promise.all([
          request('/api/admin/users'),
          request('/api/admin/stats'),
        ]);
        state.users = Array.isArray(usersData.users) ? usersData.users : [];
        state.identityCooldown = usersData.cooldown || null;
        state.stats = stats;
        if (state.tab === 'users' && !isEditingAdminView()) render();
        return;
      }
      if (state.tab === 'logs') {
        await fetchRuntimeLogs();
        if (state.tab === 'logs' && !isEditingAdminView()) render();
      }
      if (state.tab === 'mail') {
        const data = await request('/api/admin/mails');
        state.mails = Array.isArray(data.mails) ? data.mails : [];
        state.mailCooldown = data.cooldown || null;
        if (state.tab === 'mail' && !isEditingAdminView()) render();
      }
    } finally {
      state.refreshing = false;
    }
  }

  async function login(event) {
    event.preventDefault();
    const form = $('#loginForm');
    const submit = $('#loginSubmit');
    if (!form || !submit) return;
    const data = new FormData(form);
    const username = String(data.get('username') || '').trim();
    const password = String(data.get('password') || '');
    if (!username || !password) {
      showLogin('请填写用户名和密码');
      return;
    }
    submit.disabled = true;
    submit.textContent = '登录中…';
    try {
      const result = await request('/api/auth/login', {
        method: 'POST',
        body: { username, password },
        skipAuth: true,
      });
      if (!result.user || !result.user.isAdmin) {
        await request('/api/auth/logout', {
          method: 'POST',
          body: {},
          skipAuth: true,
        }).catch(() => {});
        throw new Error('该账号没有管理员权限');
      }
      state.user = result.user;
      form.reset();
      showApp();
      await loadAll();
      if (state.tab === 'logs') await loadLogs();
      startAutoRefresh();
      toast(`欢迎回来，${state.user.displayName}`, 'success');
    } catch (error) {
      const passwordInput = form.elements.password;
      if (passwordInput) passwordInput.value = '';
      const message = error.message || '登录失败';
      showLogin(
        message === '接口不存在'
          ? '后台接口不可用，请确认服务已更新并重启 FanAiri 服务后重试'
          : message,
      );
    } finally {
      submit.disabled = false;
      submit.textContent = '登录后台';
    }
  }

  async function loadAll() {
    const historyRequest =
      state.tab === 'overview'
        ? request(`/api/admin/system-history?range=${encodeURIComponent(state.systemRange)}`).catch(
            (error) => ({ __error: error }),
          )
        : Promise.resolve(null);
    const [stats, works, reports, posts, chat, users, announcements, mails, history] =
      await Promise.all([
        request('/api/admin/stats'),
        request('/api/admin/works'),
        request('/api/admin/reports?status=all'),
        request('/api/admin/posts'),
        request('/api/admin/chat'),
        request('/api/admin/users'),
        request('/api/announcements'),
        request('/api/admin/mails').catch(() => ({ mails: [] })),
        historyRequest,
      ]);
    state.stats = stats;
    state.works = Array.isArray(works.works) ? works.works : [];
    state.reports = Array.isArray(reports.reports) ? reports.reports : [];
    state.adminPosts = Array.isArray(posts.posts) ? posts.posts : [];
    state.chat = Array.isArray(chat.messages) ? chat.messages : [];
    state.users = Array.isArray(users.users) ? users.users : [];
    state.identityCooldown = users.cooldown || null;
    state.announcements = Array.isArray(announcements.announcements)
      ? announcements.announcements
      : [];
    state.mails = Array.isArray(mails.mails) ? mails.mails : [];
    state.mailCooldown = mails.cooldown || null;
    if (history && !history.__error) {
      state.systemHistory = history;
      state.systemHistoryError = '';
    } else if (history && history.__error) {
      state.systemHistoryError = history.__error.message || '读取资源监控数据失败';
    }
    render();
  }

  async function loadSystemHistory(range = state.systemRange) {
    if (!Object.prototype.hasOwnProperty.call(SYSTEM_RANGE_OPTIONS, range)) return;
    state.systemRange = range;
    state.systemHistoryLoading = true;
    state.systemHistoryError = '';
    if (state.tab === 'overview') render();
    try {
      state.systemHistory = await request(
        `/api/admin/system-history?range=${encodeURIComponent(range)}`,
      );
    } catch (error) {
      state.systemHistoryError = error.message || '读取资源监控数据失败';
    } finally {
      state.systemHistoryLoading = false;
      if (state.tab === 'overview') render();
    }
  }

  function updateAdminNavDots() {
    const pendingReports = state.reports.filter((report) => report.status === 'pending').length;
    document.querySelectorAll('[data-admin-nav-dot="reports"]').forEach((dot) => {
      dot.hidden = pendingReports === 0;
      dot.title = pendingReports ? `${pendingReports} 条待处理举报` : '';
      dot.setAttribute(
        'aria-label',
        pendingReports ? `举报管理有 ${pendingReports} 条待处理举报` : '举报管理',
      );
    });
  }

  function render() {
    const content = $('#adminContent');
    if (!content) return;
    updateAdminNavDots();
    if (state.tab !== 'announcements') state.announcementEditing = null;
    if (state.tab !== 'announcements' && state.announcementPickerCleanup) {
      state.announcementPickerCleanup();
      state.announcementPickerCleanup = null;
    }
    if (state.tab !== 'mail') state.mailSelected = new Set();
    if (state.tab !== 'mail' && state.mailCooldownTimer) {
      clearTimeout(state.mailCooldownTimer);
      state.mailCooldownTimer = null;
    }
    if (state.tab !== 'users' && state.identityCooldownTimer) {
      clearTimeout(state.identityCooldownTimer);
      state.identityCooldownTimer = null;
    }
    const previousLogScroll =
      state.tab === 'logs' ? Number($('#adminLogList')?.scrollTop || 0) : null;
    content.textContent = '';
    if (!state.user) return;
    if (state.tab === 'overview') renderOverview(content);
    else if (state.tab === 'reports') renderReports(content);
    else if (state.tab === 'illustrations') renderWorks(content);
    else if (state.tab === 'posts') renderPostsManage(content);
    else if (state.tab === 'chat') renderChat(content);
    else if (state.tab === 'users') renderUsers(content);
    else if (state.tab === 'announcements') renderAnnouncements(content);
    else if (state.tab === 'mail') renderMail(content);
    else if (state.tab === 'ai') renderAiSettings(content);
    else if (state.tab === 'logs') renderLogs(content);
    if (previousLogScroll !== null) {
      const list = $('#adminLogList');
      if (list) list.scrollTop = previousLogScroll;
    }
  }

  async function boot() {
    try {
      const me = await request('/api/auth/me', { skipAuth: true });
      if (me && me.user && me.user.isAdmin) {
        state.user = me.user;
        showApp();
        await loadAll();
        if (state.tab === 'logs') await loadLogs();
        startAutoRefresh();
      } else {
        showLogin(me && me.user ? '当前账号没有管理员权限，请使用管理员账号登录' : '');
      }
    } catch {
      showLogin();
    }
  }

  function statusBadge(status) {
    if (status === 'pending') return el('span', 'admin-badge pending', STATUS_LABELS.pending);
    if (status === 'rejected') return el('span', 'admin-badge rejected', STATUS_LABELS.rejected);
    return el('span', 'admin-badge approved', STATUS_LABELS.approved);
  }

  function sectionHead(title, sub, actions = null) {
    const head = el('div', 'admin-section-head');
    const text = el('div');
    text.appendChild(el('h2', 'admin-section-title', title));
    if (sub) text.appendChild(el('p', 'admin-section-sub', sub));
    head.appendChild(text);
    if (actions) head.appendChild(actions);
    return head;
  }

  function empty(message) {
    return el('div', 'admin-empty', message);
  }

  function adminSwitch({ label, description = '', checked = false, onChange = null } = {}) {
    const field = el('label', 'admin-switch-field');
    const input = el('input');
    input.type = 'checkbox';
    input.checked = Boolean(checked);
    const track = el('span', 'admin-switch-track');
    const copy = el('span', 'admin-switch-copy');
    copy.appendChild(el('strong', '', label || '开关'));
    if (description) copy.appendChild(el('small', '', description));
    field.append(input, track, copy);
    if (typeof onChange === 'function') {
      input.addEventListener('change', () => onChange(input.checked, input));
    }
    return { field, input };
  }

  function statCard(label, value, note) {
    const card = el('div', 'admin-stat');
    card.appendChild(el('span', 'admin-stat-label', label));
    card.appendChild(el('strong', 'admin-stat-value', value));
    if (note) card.appendChild(el('span', 'admin-stat-note', note));
    return card;
  }

  function fmtUptime(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    if (days) return `${days} 天 ${hours} 小时`;
    if (hours) return `${hours} 小时 ${minutes} 分`;
    return `${minutes} 分钟`;
  }

  function fmtPercent(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return '—';
    return `${number.toFixed(1)}%`;
  }

  function fmtBitrate(bytesPerSecond) {
    const bits = Math.max(0, Number(bytesPerSecond) || 0) * 8;
    if (bits < 1_000) return `${Math.round(bits)} bps`;
    if (bits < 1_000_000) return `${(bits / 1_000).toFixed(1)} Kbps`;
    if (bits < 1_000_000_000) return `${(bits / 1_000_000).toFixed(1)} Mbps`;
    return `${(bits / 1_000_000_000).toFixed(2)} Gbps`;
  }

  function meterCard(label, percent, valueText, note, tone, segments = null) {
    const card = el('div', 'admin-meter');
    if (tone) card.dataset.meter = tone;
    const head = el('div', 'admin-meter-head');
    head.appendChild(el('span', 'admin-meter-label', label));
    const value = el('strong', 'admin-meter-value', valueText);
    value.dataset.meterValue = '';
    head.appendChild(value);
    card.appendChild(head);
    const track = el('div', 'admin-meter-track');
    if (Array.isArray(segments) && segments.length) {
      segments.forEach((segment) => {
        const fill = el('div', `admin-meter-fill ${segment.className || ''}`.trim());
        fill.dataset.meterSegment = segment.key || '';
        const safe = Number(segment.percent);
        fill.style.width = `${Number.isFinite(safe) ? Math.max(0, Math.min(100, safe)) : 0}%`;
        track.appendChild(fill);
      });
    } else {
      const fill = el('div', `admin-meter-fill ${tone || ''}`.trim());
      fill.dataset.meterFill = '';
      const safe = Number(percent);
      fill.style.width = `${Number.isFinite(safe) ? Math.max(0, Math.min(100, safe)) : 0}%`;
      track.appendChild(fill);
    }
    card.appendChild(track);
    if (note) {
      const noteNode = el('span', 'admin-meter-note', note);
      noteNode.dataset.meterNote = '';
      card.appendChild(noteNode);
    }
    return card;
  }

  function updateMeter(tone, percent, valueText, note, segments = null) {
    const card = $(`[data-meter="${tone}"]`);
    if (!card) return;
    const value = card.querySelector('[data-meter-value]');
    const noteNode = card.querySelector('[data-meter-note]');
    if (value) value.textContent = valueText;
    if (Array.isArray(segments)) {
      segments.forEach((segment) => {
        const fill = card.querySelector(`[data-meter-segment="${segment.key}"]`);
        if (!fill) return;
        const safe = Number(segment.percent);
        fill.style.width = `${Number.isFinite(safe) ? Math.max(0, Math.min(100, safe)) : 0}%`;
      });
    } else {
      const fill = card.querySelector('[data-meter-fill]');
      if (fill) {
        const safe = Number(percent);
        fill.style.width = `${Number.isFinite(safe) ? Math.max(0, Math.min(100, safe)) : 0}%`;
      }
    }
    if (noteNode && note !== undefined) noteNode.textContent = note;
  }

  function memoryMeterSegments(systemMemory) {
    const other = Number(systemMemory?.otherPercent);
    const service = Number(systemMemory?.servicePercent);
    return [
      {
        key: 'other',
        percent: Number.isFinite(other) ? other : Number(systemMemory?.usedPercent) || 0,
        className: 'memory-other',
      },
      { key: 'service', percent: Number.isFinite(service) ? service : 0, className: 'memory-service' },
    ];
  }

  function memoryMeterNote(systemMemory) {
    if (!Number.isFinite(Number(systemMemory?.otherUsed))) {
      return `${fmtBytes(systemMemory?.used)} / ${fmtBytes(systemMemory?.total)}`;
    }
    return `其他进程： ${fmtBytes(systemMemory.otherUsed)} + FanAiri服务：  ${fmtBytes(
      systemMemory.serviceUsed,
    )} / 总内存： ${fmtBytes(systemMemory.total)}`;
  }

  function updateLiveServer(server) {
    if (!server) return;
    const systemMemory = server.systemMemory || {};
    const disk = server.disk || {};
    const network = server.network || {};
    const networkNames = [
      ...new Set([
        ...(Array.isArray(network.interfaceNames) ? network.interfaceNames : []),
        ...(Array.isArray(network.interfaces) ? network.interfaces.map((item) => item.name) : []),
      ]),
    ].filter(Boolean);
    const networkText = network.online
      ? network.available
        ? `${fmtBitrate(network.totalBytesPerSecond)}${
            networkNames.length ? ` · ${networkNames.slice(0, 2).join(' / ')}` : ''
          }`
        : '在线 · 暂无流量统计'
      : '离线';
    const diskText = disk.total
      ? `${fmtBytes(disk.used)} / ${fmtBytes(disk.total)} (${fmtPercent(disk.usedPercent)})`
      : '—';
    updateMeter(
      'cpu',
      server.cpuUsagePercent,
      fmtPercent(server.cpuUsagePercent),
      `${server.cpuCount || 0} 核`,
    );
    updateMeter(
      'memory',
      systemMemory.usedPercent,
      fmtPercent(systemMemory.usedPercent),
      memoryMeterNote(systemMemory),
      memoryMeterSegments(systemMemory),
    );
    updateMeter(
      'network',
      network.usagePercent,
      network.usagePercent === null || network.usagePercent === undefined
        ? '—'
        : fmtPercent(network.usagePercent),
      networkText,
    );
    updateMeter(
      'disk',
      disk.usedPercent,
      fmtPercent(disk.usedPercent),
      diskText,
    );
    if (state.stats) state.stats.server = server;
  }

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function svgNode(tag, attrs = {}) {
    const node = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([key, value]) => node.setAttribute(key, String(value)));
    return node;
  }

  function bindChartTooltip(chart, svg, options) {
    const { width, height, left, right, top, bottom, points, xFor, titleFor, rowsFor } = options;
    if (!points.length) return;
    const plotWidth = width - left - right;
    const plotHeight = height - top - bottom;
    if (plotWidth <= 0 || plotHeight <= 0) return;

    // 透明命中层覆盖整个绘图区，悬停时按最近的横坐标显示数据
    const hit = svgNode('rect', {
      x: left,
      y: top,
      width: plotWidth,
      height: plotHeight,
      class: 'admin-line-hit',
    });
    const guide = svgNode('line', {
      y1: top,
      y2: top + plotHeight,
      class: 'admin-chart-guide',
      visibility: 'hidden',
    });
    const active = svgNode('g', { class: 'admin-chart-active', 'aria-hidden': 'true' });
    svg.append(hit, guide, active);

    const tooltip = el('div', 'admin-chart-tooltip');
    tooltip.hidden = true;
    chart.appendChild(tooltip);

    const hide = () => {
      tooltip.hidden = true;
      guide.setAttribute('visibility', 'hidden');
      active.textContent = '';
    };

    const show = (event) => {
      const rect = svg.getBoundingClientRect();
      if (!rect.width) return;
      const viewX = ((event.clientX - rect.left) / rect.width) * width;
      let bestIndex = 0;
      let bestDistance = Infinity;
      points.forEach((point, index) => {
        const distance = Math.abs(xFor(index) - viewX);
        if (distance < bestDistance) {
          bestDistance = distance;
          bestIndex = index;
        }
      });
      const point = points[bestIndex];
      const rows = rowsFor(bestIndex, point).filter(Boolean);
      if (!rows.length) {
        hide();
        return;
      }

      const x = xFor(bestIndex);
      guide.setAttribute('x1', x);
      guide.setAttribute('x2', x);
      guide.setAttribute('visibility', 'visible');
      active.textContent = '';
      rows.forEach((row) => {
        if (!Number.isFinite(row.y)) return;
        const dot = svgNode('circle', {
          cx: x,
          cy: row.y,
          r: 3.4,
          class: 'admin-chart-active-point',
        });
        dot.style.stroke = row.color;
        active.appendChild(dot);
      });

      tooltip.textContent = '';
      tooltip.appendChild(el('strong', 'admin-chart-tooltip-title', titleFor(bestIndex, point)));
      rows.forEach((row) => {
        const item = el('div', 'admin-chart-tooltip-row');
        const dot = el('i', 'admin-chart-tooltip-dot');
        dot.style.background = row.color;
        item.append(
          dot,
          el('span', 'admin-chart-tooltip-label', row.label),
          el('b', 'admin-chart-tooltip-value', row.value),
        );
        tooltip.appendChild(item);
      });
      tooltip.hidden = false;

      const chartRect = chart.getBoundingClientRect();
      const svgRect = svg.getBoundingClientRect();
      const anchorX = svgRect.left - chartRect.left + (x / width) * svgRect.width;
      const anchorY = event.clientY - chartRect.top;
      const maxLeft = Math.max(8, chartRect.width - tooltip.offsetWidth - 8);
      let tooltipLeft = anchorX + 12;
      if (tooltipLeft > maxLeft) tooltipLeft = anchorX - tooltip.offsetWidth - 12;
      tooltipLeft = Math.max(8, Math.min(tooltipLeft, maxLeft));

      const maxTop = Math.max(8, chartRect.height - tooltip.offsetHeight - 8);
      let tooltipTop = anchorY - tooltip.offsetHeight - 14;
      if (tooltipTop < 8) tooltipTop = anchorY + 16;
      tooltipTop = Math.max(8, Math.min(tooltipTop, maxTop));

      tooltip.style.left = `${tooltipLeft}px`;
      tooltip.style.top = `${tooltipTop}px`;
    };

    hit.addEventListener('pointerenter', show);
    hit.addEventListener('pointermove', show);
    hit.addEventListener('pointerleave', hide);
    hit.addEventListener('pointercancel', hide);
  }

  function renderTrafficChart(days) {
    const chart = el('div', 'admin-line-chart');
    const values = days.map((day) => Math.max(0, Number(day.pageViews) || 0));
    const max = Math.max(1, ...values);
    const width = 720;
    const height = 220;
    const paddingX = 24;
    const paddingTop = 18;
    const paddingBottom = 18;
    const drawWidth = width - paddingX * 2;
    const drawHeight = height - paddingTop - paddingBottom;
    const baseline = height - paddingBottom;
    const cellWidth = drawWidth / Math.max(1, days.length);
    const points = values.map((value, index) => [
      paddingX + cellWidth * (index + 0.5),
      paddingTop + drawHeight * (1 - value / max),
    ]);

    const svg = svgNode('svg', {
      viewBox: `0 0 ${width} ${height}`,
      role: 'img',
      'aria-label': `近 ${days.length} 日访问量折线图，最高 ${max} 次`,
    });
    svg.classList.add('admin-line-svg');

    const defs = svgNode('defs');
    const gradient = svgNode('linearGradient', {
      id: 'admin-traffic-fill',
      x1: '0',
      y1: '0',
      x2: '0',
      y2: '1',
    });
    const gradientStart = svgNode('stop', { offset: '0%', 'stop-color': 'rgba(255, 111, 168, 0.3)' });
    const gradientEnd = svgNode('stop', { offset: '100%', 'stop-color': 'rgba(255, 111, 168, 0)' });
    gradient.append(gradientStart, gradientEnd);
    defs.appendChild(gradient);
    svg.appendChild(defs);

    const grid = svgNode('g', { 'aria-hidden': 'true' });
    for (let index = 0; index <= 3; index += 1) {
      const y = paddingTop + (drawHeight * index) / 3;
      grid.appendChild(
        svgNode('line', {
          x1: paddingX,
          y1: y,
          x2: width - paddingX,
          y2: y,
          class: 'admin-line-grid',
        }),
      );
    }
    svg.appendChild(grid);

    if (points.length) {
      const areaPoints = [
        `M ${points[0][0]} ${baseline}`,
        ...points.map(([x, y]) => `L ${x} ${y}`),
        `L ${points[points.length - 1][0]} ${baseline}`,
        'Z',
      ].join(' ');
      svg.appendChild(svgNode('path', { d: areaPoints, class: 'admin-line-area' }));
      svg.appendChild(
        svgNode('polyline', {
          points: points.map(([x, y]) => `${x},${y}`).join(' '),
          class: 'admin-line-path',
        }),
      );
      points.forEach(([x, y], index) => {
        const circle = svgNode('circle', {
          cx: x,
          cy: y,
          r: 3.5,
          class: 'admin-line-point',
        });
        const title = svgNode('title');
        title.textContent = `${days[index].date}：${values[index]} 次访问，${
          Number(days[index].uniqueVisitors) || 0
        } 位独立访客`;
        circle.appendChild(title);
        svg.appendChild(circle);
      });
    }

    const labels = el('div', 'admin-line-labels');
    days.forEach((day) => {
      const label = el('span', '', String(day.date || '').slice(5));
      label.title = day.date || '';
      labels.appendChild(label);
    });
    chart.append(svg, labels);
    bindChartTooltip(chart, svg, {
      width,
      height,
      left: paddingX,
      right: paddingX,
      top: paddingTop,
      bottom: paddingBottom,
      points: days,
      xFor: (index) => points[index][0],
      titleFor: (index) => days[index].date || '',
      rowsFor: (index) => [
        {
          label: '访问量',
          color: '#ff6fa8',
          value: `${fmtNumber(values[index])} 次`,
          y: points[index][1],
        },
        {
          label: '独立访客',
          color: '#8565d9',
          value: `${fmtNumber(days[index].uniqueVisitors)} 位`,
        },
      ],
    });
    return chart;
  }

  function formatHistoryTime(timestamp, range) {
    const date = new Date(Number(timestamp));
    if (!Number.isFinite(date.getTime())) return '—';
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const seconds = String(date.getSeconds()).padStart(2, '0');
    if (range === '1min') return `${hours}:${minutes}:${seconds}`;
    if (range === '1h') return `${hours}:${minutes}`;
    if (range === '1d') return `${month}-${day} ${hours}:${minutes}`;
    if (range === '1w' || range === '1m') return `${month}-${day}`;
    return `${date.getFullYear()}-${month}`;
  }

  function historyNiceMax(value) {
    const safe = Number(value) || 0;
    if (!(safe > 0)) return 1;
    const power = 10 ** Math.floor(Math.log10(safe));
    const normalized = safe / power;
    const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
    return step * power;
  }

  function historyValue(value) {
    if (value === null || value === undefined || value === '') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  }

  function renderHistoryChart(points, series, options = {}) {
    const range = options.range || state.systemRange;
    const chart = el('div', 'admin-line-chart admin-history-chart');
    const width = 720;
    const height = 200;
    const left = 54;
    const right = 14;
    const top = 14;
    const bottom = 18;
    const drawWidth = width - left - right;
    const drawHeight = height - top - bottom;
    const stacked = Boolean(options.stacked);
    const seriesValues = series.map((item) =>
      points.map((point) => historyValue(point[item.key])),
    );
    const stackedValues = series.map((item, seriesIndex) =>
      points.map((point, pointIndex) => {
        let total = 0;
        for (let index = 0; index <= seriesIndex; index += 1) {
          const value = seriesValues[index][pointIndex];
          if (value !== null) total += Math.max(0, value);
        }
        return total;
      }),
    );
    const values = stacked
      ? stackedValues.flat()
      : seriesValues.flat().filter((value) => value !== null);
    const axisMax =
      Number(options.maxValue) > 0
        ? Number(options.maxValue)
        : historyNiceMax(Math.max(0, ...values) * 1.1);
    const xFor = (index) =>
      left + (points.length <= 1 ? drawWidth / 2 : (drawWidth * index) / (points.length - 1));
    const yFor = (value) =>
      top + drawHeight * (1 - Math.max(0, Math.min(1, Number(value) / axisMax)));
    const valueForSeries = (seriesIndex, pointIndex) => {
      const value = seriesValues[seriesIndex][pointIndex];
      if (value === null) return null;
      return stacked ? stackedValues[seriesIndex][pointIndex] : value;
    };
    const svg = svgNode('svg', {
      viewBox: `0 0 ${width} ${height}`,
      role: 'img',
      'aria-label': options.label || '资源使用趋势图',
    });
    svg.classList.add('admin-line-svg');

    for (let index = 0; index <= 3; index += 1) {
      const y = top + (drawHeight * index) / 3;
      svg.appendChild(
        svgNode('line', {
          x1: left,
          y1: y,
          x2: width - right,
          y2: y,
          class: 'admin-line-grid',
        }),
      );
      const label = svgNode('text', {
        x: left - 8,
        y: y + 3,
        'text-anchor': 'end',
        class: 'admin-line-y',
      });
      label.textContent = options.formatAxis
        ? options.formatAxis(axisMax * (1 - index / 3))
        : String(Math.round(axisMax * (1 - index / 3)));
      svg.appendChild(label);
    }

    series.forEach((item, seriesIndex) => {
      const validPoints = [];
      let started = false;
      let linePath = '';
      points.forEach((point, index) => {
        const rawValue = historyValue(point[item.key]);
        const value = valueForSeries(seriesIndex, index);
        if (rawValue === null || value === null) {
          started = false;
          return;
        }
        const baseValue =
          stacked && seriesIndex > 0
            ? stackedValues[seriesIndex - 1][index] ?? 0
            : 0;
        validPoints.push({
          x: xFor(index),
          y: yFor(value),
          baseY: yFor(baseValue),
        });
        linePath += `${started ? 'L' : 'M'} ${xFor(index).toFixed(2)} ${yFor(value).toFixed(2)} `;
        started = true;
      });
      if (!validPoints.length) return;

      const first = validPoints[0];
      const last = validPoints[validPoints.length - 1];
      const areaPath =
        validPoints.length === 1
          ? `M ${first.x.toFixed(2)} ${first.baseY.toFixed(2)} L ${first.x.toFixed(
              2,
            )} ${first.y.toFixed(2)} L ${(first.x + 1).toFixed(2)} ${first.baseY.toFixed(2)} Z`
          : [
              `M ${first.x.toFixed(2)} ${first.baseY.toFixed(2)}`,
              ...validPoints.map(
                (point) => `L ${point.x.toFixed(2)} ${point.y.toFixed(2)}`,
              ),
              ...validPoints
                .slice()
                .reverse()
                .map((point) => `L ${point.x.toFixed(2)} ${point.baseY.toFixed(2)}`),
              'Z',
            ].join(' ');
      const area = svgNode('path', {
        d: areaPath,
        class: 'admin-line-area admin-history-area',
      });
      area.style.fill = item.color;
      area.style.fillOpacity = stacked ? (seriesIndex === 0 ? '0.24' : '0.18') : '0.16';
      svg.appendChild(area);

      if (!linePath) return;
      const node = svgNode('path', {
        d: linePath.trim(),
        class: 'admin-line-path admin-history-series',
      });
      node.style.stroke = item.color;
      svg.appendChild(node);
    });

    if (points.length <= 60) {
      points.forEach((point, index) => {
        series.forEach((item, seriesIndex) => {
          const rawValue = historyValue(point[item.key]);
          const value = valueForSeries(seriesIndex, index);
          if (rawValue === null || value === null) return;
          const circle = svgNode('circle', {
            cx: xFor(index),
            cy: yFor(value),
            r: 2.6,
            class: 'admin-line-point',
          });
          circle.style.stroke = item.color;
          const title = svgNode('title');
          const shown = options.formatValue ? options.formatValue(rawValue) : String(rawValue);
          title.textContent = `${formatHistoryTime(point.t, range)} · ${item.label} ${shown}`;
          circle.appendChild(title);
          svg.appendChild(circle);
        });
      });
    }

    const labels = el('div', 'admin-line-labels admin-history-labels');
    const labelCount = Math.min(5, points.length);
    for (let index = 0; index < labelCount; index += 1) {
      const pointIndex =
        labelCount <= 1 ? 0 : Math.round((index * (points.length - 1)) / (labelCount - 1));
      const point = points[pointIndex];
      const label = el('span', '', formatHistoryTime(point.t, range));
      label.title = formatHistoryTime(point.t, range);
      labels.appendChild(label);
    }
    chart.append(svg, labels);
    bindChartTooltip(chart, svg, {
      width,
      height,
      left,
      right,
      top,
      bottom,
      points,
      xFor,
      titleFor: (index) => formatHistoryTime(points[index].t, range),
      rowsFor: (index, point) =>
        series
          .map((item, seriesIndex) => {
            const value = historyValue(point[item.key]);
            const displayValue = valueForSeries(seriesIndex, index);
            if (value === null || displayValue === null) return null;
            return {
              label: item.label,
              color: item.color,
              value: options.formatValue ? options.formatValue(value) : String(value),
              y: yFor(displayValue),
            };
          })
          .filter(Boolean),
    });
    return chart;
  }

  function renderHistoryCard(options) {
    const card = el(
      'article',
      `admin-history-card${options.wide ? ' is-wide' : ''}`,
    );
    const head = el('div', 'admin-history-card-head');
    const titleWrap = el('div', 'admin-history-card-title');
    titleWrap.appendChild(el('h4', '', options.title));
    titleWrap.appendChild(el('span', 'admin-history-note', options.note));
    head.appendChild(titleWrap);
    head.appendChild(el('strong', 'admin-history-current', options.current || '—'));
    card.appendChild(head);
    if (Array.isArray(options.series) && options.series.length > 1) {
      const legend = el('div', 'admin-history-legend');
      options.series.forEach((item) => {
        const entry = el('span', 'admin-history-legend-item');
        const dot = el('i', 'admin-history-dot');
        dot.style.background = item.color;
        entry.append(dot, el('span', '', item.label));
        legend.appendChild(entry);
      });
      card.appendChild(legend);
    }
    if (options.emptyMessage) card.appendChild(empty(options.emptyMessage));
    else {
      card.appendChild(
        renderHistoryChart(options.points, options.series, {
          id: options.id,
          range: options.range,
          label: options.label,
          maxValue: options.maxValue,
          formatAxis: options.formatAxis,
          formatValue: options.formatValue,
          stacked: options.stacked,
        }),
      );
    }
    return card;
  }

  function buildSystemHistoryPanel() {
    const panel = el('section', 'admin-panel admin-history-panel');
    const head = el('div', 'admin-panel-head admin-history-head');
    const titleWrap = el('div', 'admin-history-title');
    titleWrap.appendChild(el('h3', 'admin-panel-title', '性能监控'));
    titleWrap.appendChild(
      el(
        'span',
        'admin-panel-note',
        state.systemHistoryLoading ? '正在更新监控数据…' : '服务器硬件使用率',
      ),
    );
    head.appendChild(titleWrap);

    const ranges = el('div', 'admin-history-ranges');
    Object.entries(SYSTEM_RANGE_OPTIONS).forEach(([value, label]) => {
      ranges.appendChild(
        button(
          label,
          `admin-range${state.systemRange === value ? ' is-active' : ''}`,
          () => loadSystemHistory(value),
        ),
      );
    });
    head.appendChild(ranges);
    panel.appendChild(head);

    const history = state.systemHistory;
    const points = Array.isArray(history?.points) ? history.points : [];
    if (state.systemHistoryError && !points.length) {
      panel.appendChild(empty(state.systemHistoryError));
    } else if (!points.length) {
      panel.appendChild(empty('正在积累监控数据，稍后会自动显示折线图'));
    } else {
      const last = points[points.length - 1] || {};
      const range = history?.range || state.systemRange;
      const cards = el('div', 'admin-history-grid');
      cards.append(
        renderHistoryCard({
          id: 'cpu',
          range,
          title: 'CPU 使用率',
          note: '整机 CPU 平均使用率',
          current: fmtPercent(last.cpu),
          points,
          series: [{ key: 'cpu', label: 'CPU', color: '#5d9ed6' }],
          maxValue: 100,
          formatAxis: (value) => `${Math.round(value)}%`,
          formatValue: fmtPercent,
          label: 'CPU 使用率折线图',
        }),
        renderHistoryCard({
          id: 'memory',
          range,
          title: '内存使用率',
          note: '服务器内存占用',
          current: fmtPercent(last.memory),
          points,
          stacked: true,
          series: [
            { key: 'memoryOther', label: '其他进程', color: '#f09a63' },
            { key: 'memoryService', label: 'FanAiri服务', color: '#8565d9' },
          ],
          maxValue: 100,
          formatAxis: (value) => `${Math.round(value)}%`,
          formatValue: fmtPercent,
          label: '内存使用率叠加折线图',
        }),
      );
      const networkAvailable = history?.networkAvailable !== false;
      cards.appendChild(
        renderHistoryCard({
          id: 'network',
          range,
          title: '网络上传 / 下载',
          note: '网卡实时吞吐速率',
          current: networkAvailable
            ? `↑ ${fmtBitrate(last.tx)} · ↓ ${fmtBitrate(last.rx)}`
            : '—',
          points,
          wide: true,
          emptyMessage: networkAvailable
            ? ''
            : '当前系统不支持网络流量统计（需要 Linux /proc/net/dev）',
          series: [
            { key: 'rx', label: '下载', color: '#33ccbb' },
            { key: 'tx', label: '上传', color: '#ff6fa8' },
          ],
          formatAxis: fmtBitrate,
          formatValue: fmtBitrate,
          label: '网络上传下载速率折线图',
        }),
      );
      panel.appendChild(cards);
    }
    return panel;
  }

  function renderSystemHistory(root) {
    root.appendChild(buildSystemHistoryPanel());
  }

  function refreshSystemHistoryPanel(history) {
    if (!history) return;
    state.systemHistory = history;
    const current = $('.admin-history-panel');
    if (!current) return;
    current.replaceWith(buildSystemHistoryPanel());
  }

  function renderOverview(root) {
    const stats = state.stats;
    if (!stats) {
      root.appendChild(empty('正在加载统计数据…'));
      return;
    }
    const counts = stats.counts || {};
    const metrics = stats.metrics || {};
    const today = metrics.today || {};
    const totals = metrics.totals || {};

    root.appendChild(
      sectionHead(
        '网站概览',
        '查看网站的基本信息',
      ),
    );

    const grid = el('div', 'admin-stat-grid');
    grid.append(
      statCard('今日访问', fmtNumber(today.pageViews), `独立访客 ${fmtNumber(today.uniqueVisitors)}`),
      statCard('总访问量', fmtNumber(totals.pageViews), '首页累计访问'),
      statCard('今日注册请求', fmtNumber(today.registrationAttempts), '今日收到的注册请求数'),
      statCard('注册用户', fmtNumber(counts.users), `当前在线 ${fmtNumber(counts.online)}`),
      statCard(
        '插画总数',
        fmtNumber(counts.works ? counts.works.total : 0),
        '全部公开显示',
      ),
      statCard('帖子总数', fmtNumber(counts.posts ? counts.posts.total : 0), '论坛帖子累计'),
      statCard(
        '待处理举报',
        fmtNumber(state.reports.filter((report) => report.status === 'pending').length),
        '插画与帖子举报',
      ),
      statCard('聊天消息', fmtNumber(counts.chat ? counts.chat.messages : 0), '聊天室消息'),
    );
    root.appendChild(grid);

    const chartPanel = el('section', 'admin-panel');
    const chartHead = el('div', 'admin-panel-head');
    chartHead.appendChild(el('h3', 'admin-panel-title', '近 14 日访问量'));
    chartPanel.appendChild(chartHead);
    const days = Array.isArray(metrics.days) ? metrics.days : [];
    if (!days.length) {
      chartPanel.appendChild(empty('还没有访问数据，刷新前台页面后即可开始统计'));
    } else {
      chartPanel.appendChild(renderTrafficChart(days));
    }
    root.appendChild(chartPanel);

    const serverPanel = el('section', 'admin-panel');
    const serverHead = el('div', 'admin-panel-head');
    serverHead.appendChild(el('h3', 'admin-panel-title', '服务状态'));
    serverPanel.appendChild(serverHead);
    const server = stats.server || {};
    const memory = server.memory || {};
    const systemMemory = server.systemMemory || {};
    const disk = server.disk || {};
    const network = server.network || {};
    const networkNames = [
      ...new Set([
        ...(Array.isArray(network.interfaceNames) ? network.interfaceNames : []),
        ...(Array.isArray(network.interfaces) ? network.interfaces.map((item) => item.name) : []),
      ]),
    ].filter(Boolean);
    const networkText = network.online
      ? network.available
        ? `${fmtBitrate(network.totalBytesPerSecond)}${networkNames.length ? ` · ${networkNames.slice(0, 2).join(' / ')}` : ''}`
        : '在线 · 暂无流量统计'
      : '离线';
    const diskText = disk.total
      ? `${fmtBytes(disk.used)} / ${fmtBytes(disk.total)} (${fmtPercent(disk.usedPercent)})`
      : '—';
    const monitor = el('div', 'admin-monitor-grid');
    monitor.append(
      meterCard(
        'CPU 使用率',
        server.cpuUsagePercent,
        fmtPercent(server.cpuUsagePercent),
        `${server.cpuCount || 0} 核`,
        'cpu',
      ),
      meterCard(
        '内存使用率',
        systemMemory.usedPercent,
        fmtPercent(systemMemory.usedPercent),
        memoryMeterNote(systemMemory),
        'memory',
        memoryMeterSegments(systemMemory),
      ),
      meterCard(
        '网络使用率',
        network.usagePercent,
        network.usagePercent === null || network.usagePercent === undefined
          ? '—'
          : fmtPercent(network.usagePercent),
        networkText,
        'network',
      ),
      meterCard(
        '硬盘使用率',
        disk.usedPercent,
        fmtPercent(disk.usedPercent),
        disk.total ? `${fmtBytes(disk.used)} / ${fmtBytes(disk.total)}` : '—',
        'disk',
      ),
    );
    serverPanel.appendChild(monitor);
    const info = el('div', 'admin-info-list');
    const infoRows = [
      ['运行时间', fmtUptime(server.uptimeSeconds)],
      ['Node.js', server.node || '—'],
      ['平台', `${server.platform || '—'} / ${server.arch || '—'}`],
      ['CPU', `${server.cpuCount || 0} 核 · ${server.cpuModel || '—'}`],
      ['CPU 使用率', fmtPercent(server.cpuUsagePercent)],
      ['进程内存', `RSS ${fmtBytes(memory.rss)} · Heap ${fmtBytes(memory.heapUsed)}`],
      [
        '系统内存',
        `${fmtBytes(systemMemory.used)} / ${fmtBytes(systemMemory.total)} (${fmtPercent(
          systemMemory.usedPercent,
        )})`,
      ],
      ['磁盘', diskText],
      ['网络', networkText],
      ['负载', Array.isArray(server.loadavg) ? server.loadavg.join(' / ') : '—'],
      ['PID', String(server.pid || '—')],
    ];
    infoRows.forEach(([label, value]) => {
      const row = el('div', 'admin-info-row');
      row.appendChild(el('span', 'admin-info-label', label));
      row.appendChild(el('span', 'admin-info-value', value));
      info.appendChild(row);
    });
    serverPanel.appendChild(info);
    root.appendChild(serverPanel);
    renderSystemHistory(root);
  }

  function workCard(work) {
    const row = el('div', 'admin-review is-clickable');
    row.tabIndex = 0;
    row.setAttribute('role', 'button');
    row.title = '点击查看插画详情';
    const media = el('div', 'admin-review-media');
    const img = el('img');
    const original = adminAsset(work.url);
    img.src = adminAsset(work.thumbUrl || work.url);
    img.alt = work.title;
    img.loading = 'lazy';
    img.decoding = 'async';
    img.style.cursor = 'zoom-in';
    img.addEventListener('error', () => {
      if (img.getAttribute('src') !== original) img.src = original;
    });
    img.addEventListener('click', (event) => {
      event.stopPropagation();
      openWorkDetail(work);
    });
    media.appendChild(img);
    row.appendChild(media);

    const body = el('div', 'admin-review-body');
    const head = el('div', 'admin-review-head');
    head.appendChild(statusBadge(work.status));
    if (work.reprint) head.appendChild(el('span', 'admin-badge reprint', '转载'));
    head.appendChild(el('strong', 'admin-review-title', work.title));
    body.appendChild(head);
    body.appendChild(
      el(
        'div',
        'admin-review-meta',
        `${work.author ? work.author.displayName : '—'} · ${fmtAgo(work.createdAt)} · ♥ ${work.likes || 0} · ${work.id}`,
      ),
    );
    if (work.description) body.appendChild(el('p', 'admin-review-desc', work.description));

    const actions = el('div', 'admin-review-actions');
    actions.appendChild(
      button('在社区中查看', 'admin-btn ghost small', (event) => {
        event.stopPropagation();
        window.open(communityContentUrl('work', work.id), '_blank', 'noopener,noreferrer');
      }),
    );
    actions.appendChild(button('删除', 'admin-btn danger small', () => removeWork(work)));
    body.appendChild(actions);
    row.appendChild(body);
    row.addEventListener('click', (event) => {
      if (event.target.closest('button, a')) return;
      openWorkDetail(work);
    });
    row.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      if (event.target.closest('button, a')) return;
      event.preventDefault();
      openWorkDetail(work);
    });
    return row;
  }

  async function removeWork(work) {
    const reason = await askRejectReason({
      title: '删除插画',
      message: `请填写删除插画「${
        work.title || '未命名作品'
      }」的原因，作者会在站内通知与邮件中看到，删除后无法恢复`,
      label: '删除原因',
      placeholder: '请填写删除原因，删除后无法恢复',
      okText: '确认删除',
    });
    if (reason === null) return false;
    try {
      await request(`/api/admin/works/${encodeURIComponent(work.id)}`, {
        method: 'DELETE',
        body: { reason },
      });
      toast('插画已删除', 'success');
      await loadAll();
      return true;
    } catch (error) {
      toast(error.message || '删除失败', 'error');
      return false;
    }
  }

  const REPORT_STATUS_LABELS = {
    pending: '待处理',
    resolved: '已处理',
    dismissed: '已忽略',
  };

  function reportStatusBadge(status) {
    const className = status === 'resolved' ? 'approved' : status === 'dismissed' ? 'rejected' : 'pending';
    return el('span', `admin-badge ${className}`, REPORT_STATUS_LABELS[status] || status);
  }

  async function openReportTarget(report) {
    const kind = report.targetType === 'work' ? '插画' : '帖子';
    try {
      if (report.targetType === 'work') {
        let work = state.works.find((item) => item.id === report.targetId) || null;
        if (!work) {
          const data = await request(`/api/works/${encodeURIComponent(report.targetId)}`);
          work = data?.work || null;
        }
        if (work) {
          openWorkDetail(work);
          return;
        }
      } else {
        let post = state.adminPosts.find((item) => item.id === report.targetId) || null;
        if (!post) {
          const data = await request(`/api/posts/${encodeURIComponent(report.targetId)}`);
          post = data?.post || null;
        }
        if (post) {
          openAdminPostDetail(post);
          return;
        }
      }
    } catch {
      /* 内容已被删除或接口不可用时显示占位弹窗 */
    }
    const wrapper = el('div');
    wrapper.appendChild(
      el('p', 'admin-detail-text', `该${kind}内容已不存在或已被删除，无法查看正文`),
    );
    const meta = el('div', 'admin-detail-meta');
    meta.appendChild(el('span', '', `标题：${report.targetTitle || '未命名内容'}`));
    meta.appendChild(el('span', '', `内容 ID：${report.targetId}`));
    wrapper.appendChild(meta);
    openDetail(report.targetTitle || `${kind}内容`, wrapper);
  }

  const REPORT_ACTION_LABELS = {
    ignore: '已忽略',
    delete: '已删除内容',
    ban: '已封禁账号',
  };

  async function handleReportAction(report, action, reason, successText) {
    try {
      await request(`/api/admin/reports/${encodeURIComponent(report.id)}`, {
        method: 'POST',
        body: { action, reason },
      });
      toast(successText || '举报已处理', 'success');
      await loadAll();
    } catch (error) {
      toast(error.message || '操作失败', 'error');
    }
  }

  async function ignoreReport(report) {
    const confirmed = await confirmAction({
      title: '忽略举报',
      message: `确定忽略对${report.targetType === 'work' ? '插画' : '帖子'}「${
        report.targetTitle || report.targetId
      }」的举报吗？举报会自动标记为已处理`,
      okText: '忽略举报',
      danger: false,
    });
    if (!confirmed) return;
    await handleReportAction(report, 'ignore', '', '举报已忽略并处理');
  }

  async function deleteReportTarget(report) {
    const kind = report.targetType === 'work' ? '插画' : '帖子';
    const reason = await askRejectReason({
      title: `删除${kind}`,
      message: `请填写删除${kind}「${
        report.targetTitle || report.targetId
      }」的原因，举报人和内容作者会在站内通知与邮件中看到`,
      label: '删除原因',
      placeholder: '请填写删除原因，删除后无法恢复',
      okText: '确认删除',
    });
    if (reason === null) return;
    await handleReportAction(report, 'delete', reason, `${kind}已删除，举报已处理`);
  }

  async function banReportAuthor(report) {
    const reason = await askRejectReason({
      title: '封禁用户',
      message: `请填写封禁「${
        report.targetTitle || report.targetId
      }」作者账号的原因，举报人和作者会在站内通知与邮件中看到`,
      label: '封禁原因',
      placeholder: '请填写封禁原因',
      okText: '确认封禁',
    });
    if (reason === null) return;
    await handleReportAction(report, 'ban', reason, '用户已封禁，举报已处理');
  }

  function reportCard(report) {
    const row = el('article', `admin-review admin-report-card is-${report.status}`);
    const body = el('div', 'admin-review-body');
    const head = el('div', 'admin-review-head');
    head.appendChild(reportStatusBadge(report.status));
    head.appendChild(
      el('span', 'admin-badge', report.targetType === 'work' ? '插画' : '帖子'),
    );
    head.appendChild(el('strong', 'admin-review-title', report.targetTitle || '未命名内容'));
    body.appendChild(head);
    const reporter = report.reporter
      ? `${report.reporter.displayName || '匿名'} (@${report.reporter.username || '—'})`
      : '已注销用户';
    body.appendChild(
      el(
        'div',
        'admin-review-meta',
        `举报人：${reporter} · ${fmtAgo(report.createdAt)} · ${report.id}`,
      ),
    );
    body.appendChild(el('p', 'admin-review-desc', `举报原因：${report.reason || '未填写'}`));
    if (report.detail) body.appendChild(el('p', 'admin-review-desc', `补充说明：${report.detail}`));
    if (report.handledAt) {
      body.appendChild(
        el(
          'p',
          'admin-review-meta',
          `处理时间：${fmtDate(report.handledAt)}${
            report.action ? ` · 处理操作：${REPORT_ACTION_LABELS[report.action] || report.action}` : ''
          }`,
        ),
      );
    }
    if (report.handlingReason) {
      const reasonLabel =
        report.action === 'delete' ? '删除原因' : report.action === 'ban' ? '封禁原因' : '处理说明';
      body.appendChild(el('p', 'admin-review-desc', `${reasonLabel}：${report.handlingReason}`));
    }
    const actions = el('div', 'admin-review-actions');
    if (report.action !== 'delete') {
      actions.appendChild(
        button('查看内容', 'admin-btn ghost small', () => {
          openReportTarget(report);
        }),
      );
    }
    if (report.status === 'pending') {
      actions.appendChild(button('忽略', 'admin-btn soft small', () => ignoreReport(report)));
      actions.appendChild(button('删除内容', 'admin-btn danger small', () => deleteReportTarget(report)));
      actions.appendChild(button('封禁用户', 'admin-btn danger small', () => banReportAuthor(report)));
    }
    body.appendChild(actions);
    row.appendChild(body);
    return row;
  }

  function renderReports(root) {
    root.appendChild(sectionHead('举报管理', '查看并处理用户对插画和帖子的举报'));
    const all = state.reports;
    const current = state.reportsFilter;
    const items =
      current === 'all' ? all : all.filter((report) => report.status === current);
    const toolbar = el('div', 'admin-toolbar');
    toolbar.appendChild(el('span', 'admin-count', `${items.length} 条举报`));
    const filters = el('div', 'admin-filters');
    [
      ['pending', '待处理'],
      ['resolved', '已处理'],
      ['dismissed', '已忽略'],
      ['all', '全部'],
    ].forEach(([value, label]) => {
      filters.appendChild(
        button(label, `admin-filter${current === value ? ' is-active' : ''}`, () => {
          state.reportsFilter = value;
          render();
        }),
      );
    });
    toolbar.appendChild(filters);
    root.appendChild(toolbar);
    if (!items.length) {
      root.appendChild(empty('暂时没有举报记录'));
      return;
    }
    const list = el('div', 'admin-list');
    items.forEach((report) => list.appendChild(reportCard(report)));
    root.appendChild(list);
  }


  function renderWorks(root) {
    root.appendChild(sectionHead('插画管理', '查看、搜索和管理所有插画作品', null));
    const toolbar = el('div', 'admin-toolbar');
    const search = el('label', 'admin-search');
    const searchInput = el('input', 'admin-input');
    searchInput.type = 'search';
    searchInput.placeholder = '搜索标题 / 作者 / 作品 ID';
    searchInput.setAttribute('aria-label', '搜索插画');
    searchInput.value = state.worksQuery;
    search.appendChild(searchInput);
    toolbar.appendChild(search);
    const count = el('span', 'admin-count', '');
    toolbar.appendChild(count);
    root.appendChild(toolbar);

    const wrapper = el('div', 'admin-list');
    const emptyNode = empty('没有找到匹配的插画');
    emptyNode.hidden = true;
    root.append(wrapper, emptyNode);
    const applyFilter = () => {
      const query = state.worksQuery.trim().toLowerCase();
      const list = state.works.filter((work) => {
        if (!query) return true;
        return [work.title, work.description, work.id, work.author?.displayName, work.author?.username]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(query);
      });
      wrapper.textContent = '';
      list.forEach((work) => wrapper.appendChild(workCard(work)));
      emptyNode.hidden = list.length > 0;
      count.textContent = `${list.length} 条记录`;
    };
    searchInput.addEventListener('input', () => {
      state.worksQuery = searchInput.value;
      applyFilter();
    });
    applyFilter();
  }

  async function removeAdminPost(post) {
    const reason = await askRejectReason({
      title: '删除帖子',
      message: `请填写删除帖子「${
        post.title || '无标题帖子'
      }」的原因，作者会在站内通知与邮件中看到，删除后无法恢复`,
      label: '删除原因',
      placeholder: '请填写删除原因，删除后无法恢复',
      okText: '确认删除',
    });
    if (reason === null) return false;
    try {
      await request(`/api/admin/posts/${encodeURIComponent(post.id)}`, {
        method: 'DELETE',
        body: { reason },
      });
      toast('帖子已删除', 'success');
      await loadAll();
      return true;
    } catch (error) {
      toast(error.message || '删除失败', 'error');
      return false;
    }
  }

  function renderAdminPostMarkdown(post) {
    const source = String(post.body || '');
    if (window.FA?.markdown?.render) {
      const images = new Map(
        (Array.isArray(post.images) ? post.images : []).map((image) => {
          try {
            return [new URL(image.url, window.location.origin).pathname, image];
          } catch {
            return ['', image];
          }
        }),
      );
      return window.FA.markdown.render(source, {
        imageResolver(rawUrl, alt) {
          let pathname = '';
          try {
            pathname = new URL(rawUrl, window.location.origin).pathname;
          } catch {
            return '';
          }
          if (!pathname.startsWith('/post-image/')) return '';
          const image = images.get(pathname);
          if (!image) return '';
          const src = adminAsset(image.url);
          return `<img src="${escapeAdminHtml(src)}" alt="${escapeAdminHtml(
            alt || post.title || '帖子图片',
          )}" loading="eager" decoding="async">`;
        },
      });
    }
    return escapeAdminHtml(source).replace(/\n/g, '<br>');
  }

  function adminCommentStat(post) {
    const stat = el('span', 'post-stat post-comment-stat post-detail-comment-count');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'post-stat-icon');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const bubble = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    bubble.setAttribute(
      'd',
      'M21 11.5a8.4 8.4 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7a8.5 8.5 0 0 1-.9-3.8A8.4 8.4 0 0 1 12.5 3h.5a8.5 8.5 0 0 1 8 8v.5Z',
    );
    svg.appendChild(bubble);
    stat.appendChild(svg);
    stat.appendChild(el('span', 'post-stat-value', String(post.comments || 0)));
    const label = `共 ${post.comments || 0} 条评论`;
    stat.title = label;
    stat.setAttribute('aria-label', label);
    return stat;
  }

  function openAdminPostDetail(post) {
    const wrapper = el('div', 'post-detail-card admin-post-community-detail');
    const head = el('header', 'post-detail-head');
    if (post.author) {
      const author = el('div', 'post-author');
      const avatarNode = el('span', 'avatar avatar-md');
      avatarNode.style.setProperty('--avatar', post.author.avatarColor || '#FFAACC');
      if (post.author.avatarUrl) {
        const image = el('img');
        image.src = adminAsset(post.author.avatarUrl);
        image.alt = post.author.displayName || '';
        avatarNode.appendChild(image);
      } else {
        avatarNode.textContent = Array.from(post.author.displayName || '?')[0] || '?';
      }
      author.appendChild(avatarNode);
      const identity = el('div', 'post-author-text');
      identity.appendChild(el('strong', '', post.author.displayName || '匿名'));
      identity.appendChild(el('span', '', `@${post.author.username || '—'}`));
      author.appendChild(identity);
      head.appendChild(author);
    } else {
      head.appendChild(el('strong', 'post-author-fallback', '已注销用户'));
    }
    const meta = el('div', 'post-meta');
    meta.appendChild(el('span', 'post-badge', '后台查看'));
    const time = el('time', '', fmtDate(post.createdAt));
    meta.appendChild(time);
    head.appendChild(meta);
    wrapper.appendChild(head);

    if (post.title) wrapper.appendChild(el('h2', 'post-detail-title', post.title));
    if (post.body) {
      const body = el('div', 'post-detail-body');
      body.innerHTML = renderAdminPostMarkdown(post);
      wrapper.appendChild(body);
    } else {
      wrapper.appendChild(el('p', 'post-detail-empty', '这条帖子没有正文'));
    }

    const footer = el('footer', 'post-detail-actions');
    const like = el('span', 'like-btn post-detail-like', `♥ ${post.likes || 0}`);
    like.title = `点赞数 ${post.likes || 0}`;
    like.setAttribute('aria-label', `点赞数 ${post.likes || 0}`);
    footer.appendChild(like);
    footer.appendChild(adminCommentStat(post));
    const share = button('分享', 'post-share-btn', async () => {
      const ok = await copyAdminText(absoluteCommunityContentUrl('post', post.id));
      if (ok) toast('分享链接已复制', 'success');
      else toast(absoluteCommunityContentUrl('post', post.id), 'info');
    });
    share.type = 'button';
    footer.appendChild(share);
    const viewCommunity = button('在社区中查看', 'post-share-btn', (event) => {
      event.stopPropagation();
      window.open(communityContentUrl('post', post.id), '_blank', 'noopener,noreferrer');
    });
    viewCommunity.type = 'button';
    footer.appendChild(viewCommunity);
    wrapper.appendChild(footer);

    openDetail(post.title || '帖子详情', wrapper);
  }

  function renderPostsManage(root) {
    root.appendChild(sectionHead('帖子管理', '查看、搜索和管理用户发布的帖子'));
    const toolbar = el('div', 'admin-toolbar');
    const search = el('label', 'admin-search');
    const searchInput = el('input', 'admin-input');
    searchInput.type = 'search';
    searchInput.placeholder = '搜索标题 / 内容 / 作者';
    searchInput.setAttribute('aria-label', '搜索帖子');
    searchInput.value = state.postsQuery;
    search.appendChild(searchInput);
    toolbar.appendChild(search);
    const count = el('span', 'admin-count', '');
    toolbar.appendChild(count);
    root.appendChild(toolbar);

    const wrapper = el('div', 'admin-list');
    const emptyNode = empty('没有找到匹配的帖子');
    emptyNode.hidden = true;
    root.append(wrapper, emptyNode);
    const applyFilter = () => {
      const query = state.postsQuery.trim().toLowerCase();
      const posts = state.adminPosts.filter((post) => {
        if (!query) return true;
        return [post.title, post.body, post.id, post.author?.displayName, post.author?.username]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(query);
      });
      wrapper.textContent = '';
      posts.forEach((post) => {
        const card = el('article', 'admin-post-manage');
        card.tabIndex = 0;
        card.setAttribute('role', 'button');
        card.title = '点击查看帖子详情';
        const head = el('div', 'admin-post-manage-head');
        head.appendChild(el('strong', 'admin-review-title', post.title || '无标题帖子'));
        head.appendChild(el('span', 'admin-badge approved', '已发布'));
        card.appendChild(head);
        card.appendChild(
          el(
            'div',
            'admin-review-meta',
            `${post.author ? post.author.displayName : '—'} · ${fmtDate(post.createdAt)} · ${post.id}`,
          ),
        );
        card.appendChild(
          el('p', 'admin-post-manage-body', String(post.body || '').replace(/\s+/g, ' ').slice(0, 260)),
        );
        const images = Array.isArray(post.images) ? post.images : [];
        const imageCount = images.length;
        const stats = el('div', 'admin-post-manage-stats');
        stats.appendChild(el('span', '', `♥ ${post.likes || 0}`));
        stats.appendChild(el('span', '', `评论 ${post.comments || 0}`));
        stats.appendChild(el('span', '', `图片 ${imageCount}`));
        card.appendChild(stats);
        if (images.length) {
          const imageGrid = el('div', 'admin-post-image-grid');
          images.forEach((image) => {
            const preview = el('img', 'admin-post-image-preview');
            const fullUrl = adminAsset(image.url);
            preview.src = adminAsset(image.thumbUrl || image.url);
            preview.alt = post.title || '帖子图片';
            preview.loading = 'lazy';
            preview.decoding = 'async';
            preview.addEventListener('error', () => {
              if (preview.getAttribute('src') !== fullUrl) preview.src = fullUrl;
            });
            preview.addEventListener('click', (event) => {
              event.stopPropagation();
              openAdminPostDetail(post);
            });
            imageGrid.appendChild(preview);
          });
          card.appendChild(imageGrid);
        }
        const actions = el('div', 'admin-review-actions');
        actions.appendChild(
          button('在社区中查看', 'admin-btn ghost small', (event) => {
            event.stopPropagation();
            window.open(communityContentUrl('post', post.id), '_blank', 'noopener,noreferrer');
          }),
        );
        actions.appendChild(button('删除', 'admin-btn danger small', () => removeAdminPost(post)));
        card.appendChild(actions);
        card.addEventListener('click', (event) => {
          if (event.target.closest('button, a')) return;
          openAdminPostDetail(post);
        });
        card.addEventListener('keydown', (event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          if (event.target.closest('button, a')) return;
          event.preventDefault();
          openAdminPostDetail(post);
        });
        wrapper.appendChild(card);
      });
      count.textContent = `${posts.length} 条帖子`;
      emptyNode.hidden = posts.length > 0;
    };
    searchInput.addEventListener('input', () => {
      state.postsQuery = searchInput.value;
      applyFilter();
    });
    applyFilter();
  }

  async function removeChatMessage(message) {
    const confirmed = await confirmAction({
      title: '删除聊天消息',
      message: '确定删除这条聊天消息吗？',
      okText: '删除',
    });
    if (!confirmed) return;
    try {
      await request(`/api/admin/chat/${encodeURIComponent(message.id)}`, { method: 'DELETE' });
      toast('聊天消息已删除', 'success');
      await loadAll();
    } catch (error) {
      toast(error.message || '删除失败', 'error');
    }
  }

  function chatMatchesQuery(message, query) {
    if (!query) return true;
    const author = message.author || {};
    return [message.body, author.displayName, author.username, author.id, message.id]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(query);
  }

  function renderChat(root) {
    root.appendChild(
      sectionHead('聊天管理', '聊天室的聊天消息会显示在这里'),
    );
    const allMessages = state.chat.slice().reverse();
    const toolbar = el('div', 'admin-toolbar');
    const search = el('label', 'admin-search');
    const searchInput = el('input', 'admin-input');
    searchInput.type = 'search';
    searchInput.placeholder = '搜索消息内容 / 用户';
    searchInput.setAttribute('aria-label', '搜索聊天消息');
    searchInput.value = state.chatQuery;
    search.appendChild(searchInput);
    toolbar.appendChild(search);
    const count = el('span', 'admin-count', `${allMessages.length} 条消息`);
    toolbar.appendChild(count);
    root.appendChild(toolbar);

    if (!allMessages.length) {
      root.appendChild(empty('聊天室还没有聊天消息'));
      return;
    }

    const wrapper = el('div', 'admin-list');
    const filterEmpty = empty('没有找到匹配的聊天消息');
    filterEmpty.hidden = true;
    root.append(wrapper, filterEmpty);

    const applyFilter = () => {
      const query = state.chatQuery.trim().toLowerCase();
      const list = allMessages.filter((message) => chatMatchesQuery(message, query));
      wrapper.textContent = '';
      list.forEach((message) => {
        const row = el('div', 'admin-review');
        const body = el('div', 'admin-review-body');
        const head = el('div', 'admin-review-head');
        head.appendChild(el('span', 'admin-badge', '聊天'));
        head.appendChild(
          el('strong', 'admin-review-title', message.author ? message.author.displayName : '—'),
        );
        body.appendChild(head);
        body.appendChild(
          el('div', 'admin-review-meta', `${fmtAgo(message.createdAt)} · ${fmtDate(message.createdAt)}`),
        );
        body.appendChild(el('p', 'admin-chat-text', message.body));
        const actions = el('div', 'admin-review-actions');
        actions.appendChild(
          button('删除', 'admin-btn danger small', () => removeChatMessage(message)),
        );
        body.appendChild(actions);
        row.appendChild(body);
        wrapper.appendChild(row);
      });
      filterEmpty.hidden = list.length > 0;
      count.textContent = query
        ? `${list.length} / ${allMessages.length} 条消息`
        : `${allMessages.length} 条消息`;
    };
    searchInput.addEventListener('input', () => {
      state.chatQuery = searchInput.value;
      applyFilter();
    });
    applyFilter();
  }

  function openDetail(title, content) {
    const dialog = $('#detailDialog');
    const titleNode = $('#detailTitle');
    const contentNode = $('#detailContent');
    if (!dialog || !contentNode) return;
    if (titleNode) titleNode.textContent = title;
    contentNode.textContent = '';
    contentNode.appendChild(content);
    if (dialog.open) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    raiseToastsAboveDialog();
  }

  function closeDetail() {
    const dialog = $('#detailDialog');
    if (dialog && dialog.open && typeof dialog.close === 'function') dialog.close();
  }

  function openWorkDetail(work) {
    const wrapper = el('div');
    const imageWrap = el('div', 'admin-detail-image');
    const img = el('img');
    img.src = adminAsset(work.url);
    img.alt = work.title;
    imageWrap.appendChild(img);
    wrapper.appendChild(imageWrap);

    const meta = el('div', 'admin-detail-meta');
    meta.appendChild(statusBadge(work.status));
    if (work.reprint) meta.appendChild(el('span', 'admin-badge reprint', '转载'));
    meta.appendChild(el('span', '', `作者：${work.author ? work.author.displayName : '—'}`));
    meta.appendChild(el('span', '', fmtDate(work.createdAt)));
    meta.appendChild(el('span', '', `♥ ${work.likes || 0}`));
    wrapper.appendChild(meta);

    if (work.description) wrapper.appendChild(el('p', 'admin-detail-text', work.description));

    const actions = el('div', 'admin-btn-row');
    actions.style.marginTop = '14px';
    actions.appendChild(
      button('在社区中查看', 'admin-btn ghost small', () => {
        window.open(communityContentUrl('work', work.id), '_blank', 'noopener,noreferrer');
      }),
    );
    actions.appendChild(
      button('删除', 'admin-btn danger small', () => {
        removeWork(work).then((ok) => {
          if (ok) closeDetail();
        });
      }),
    );
    wrapper.appendChild(actions);
    openDetail(work.title || '插画详情', wrapper);
  }

  async function changeUserRole(user) {
    if (!state.user || !state.user.isOwner) {
      toast('只有站长可以修改用户角色', 'error');
      return;
    }
    const role = user.role === 'admin' ? 'user' : 'admin';
    const label = role === 'admin' ? '设为管理员' : '取消管理员';
    const reason = await askRejectReason({
      title: '修改用户权限',
      message: `请填写${label}「${user.displayName}」的原因，用户会在站内通知与邮件中看到`,
      label: '修改原因',
      placeholder: '请填写修改原因',
      okText: label,
    });
    if (reason === null) return;
    try {
      const data = await request(`/api/admin/users/${encodeURIComponent(user.id)}/role`, {
        method: 'POST',
        body: { role, reason },
      });
      if (Array.isArray(data.users)) state.users = data.users;
      toast(role === 'admin' ? '已设为管理员' : '已取消管理员', 'success');
      render();
    } catch (error) {
      toast(error.message || '操作失败', 'error');
    }
  }

  async function toggleUserBan(user) {
    const banned = !user.banned;
    let reason = '';
    if (banned) {
      reason = await askRejectReason({
        title: '封禁用户',
        message: `请填写封禁「${user.displayName}」的原因，用户会收到邮件通知`,
        label: '封禁原因',
        placeholder: '请填写封禁原因',
        okText: '确认封禁',
      });
      if (reason === null) return;
    } else {
      const confirmed = await confirmAction({
        title: '解封用户',
        message: `确定要解封「${user.displayName}」吗？`,
        okText: '解封',
        danger: false,
      });
      if (!confirmed) return;
    }
    try {
      const data = await request(`/api/admin/users/${encodeURIComponent(user.id)}/ban`, {
        method: 'POST',
        body: { banned, reason },
      });
      if (Array.isArray(data.users)) state.users = data.users;
      toast(banned ? '用户已封禁' : '用户已解封', 'success');
      render();
    } catch (error) {
      toast(error.message || '操作失败', 'error');
    }
  }

  async function toggleUserBadge(user, badge) {
    const labels = { sponsor: '赞助者' };
    const label = labels[badge] || '标识';
    const next = !user[badge];
    const reason = await askRejectReason({
      title: next ? `设为${label}` : `取消${label}`,
      message: `请填写${next ? '设为' : '取消'}${label}「${user.displayName}」的原因，用户会在站内通知与邮件中看到`,
      label: '修改原因',
      placeholder: '请填写修改原因',
      okText: next ? '设为' : '取消',
    });
    if (reason === null) return;
    try {
      const data = await request(`/api/admin/users/${encodeURIComponent(user.id)}/badge`, {
        method: 'POST',
        body: { badge, value: next, reason },
      });
      if (Array.isArray(data.users)) state.users = data.users;
      toast(next ? `已设为${label}` : `已取消${label}`, 'success');
      render();
    } catch (error) {
      toast(error.message || '操作失败', 'error');
    }
  }

  function userMatchesQuery(user, query) {
    if (!query) return true;
    return [user.displayName, user.username, user.email, user.id]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(query);
  }

  async function removeUser(user) {
    if (!state.user || !state.user.isOwner) {
      toast('只有站长可以删除用户', 'error');
      return;
    }
    const reason = await askRejectReason({
      title: '删除用户',
      message: `请填写删除「${user.displayName}」的原因，用户会收到邮件通知删除后无法恢复`,
      label: '删除原因',
      placeholder: '请填写删除原因',
      okText: '继续删除',
    });
    if (reason === null) return;
    const confirmed = await confirmAction({
      title: '删除用户',
      message: `确定删除用户「${user.displayName}」吗？用户文件会被永久删除`,
      okText: '删除',
    });
    if (!confirmed) return;
    const password = await askOwnerPassword({
      title: '删除用户验证',
      message: `请输入站长密码以删除用户「${user.displayName}」`,
      okText: '删除用户',
    });
    if (!password) return;
    try {
      const data = await request(`/api/admin/users/${encodeURIComponent(user.id)}`, {
        method: 'DELETE',
        body: { password, reason },
      });
      if (Array.isArray(data.users)) state.users = data.users;
      toast('用户已删除', 'success');
      render();
    } catch (error) {
      toast(error.message || '删除失败', 'error');
    }
  }

  const IDENTITY_CHANGE_COOLDOWN_MS = 24 * 60 * 60 * 1000;

  function cooldownRemainingMs(info) {
    if (!info) return 0;
    const until = Date.parse(info.until || '');
    if (Number.isFinite(until)) return Math.max(0, until - Date.now());
    return Math.max(0, Number(info.remainingMs) || 0);
  }

  function identityCooldownRemaining(user) {
    const changedAt = Date.parse(user?.identityChangedAt || '');
    if (!Number.isFinite(changedAt)) return 0;
    return Math.max(0, changedAt + IDENTITY_CHANGE_COOLDOWN_MS - Date.now());
  }

  function globalIdentityCooldownRemaining() {
    return cooldownRemainingMs(state.identityCooldown);
  }

  function mailCooldownRemaining() {
    return cooldownRemainingMs(state.mailCooldown);
  }

  function formatCooldownRemaining(ms) {
    const totalMinutes = Math.max(1, Math.ceil(Number(ms || 0) / 60000));
    if (totalMinutes < 60) return `${totalMinutes} 分钟`;
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return minutes ? `${hours} 小时 ${minutes} 分钟` : `${hours} 小时`;
  }

  function maskEmail(value) {
    const email = String(value || '').trim();
    if (!email) return '未填写邮箱';
    const at = email.lastIndexOf('@');
    if (at <= 0) return email;
    const local = email.slice(0, at);
    const domain = email.slice(at);
    if (local.length <= 1) return `${local}${domain}`;
    if (local.length <= 3) return `${local[0]}${'*'.repeat(local.length - 1)}${domain}`;
    return `${local.slice(0, 3)}${'*'.repeat(local.length - 3)}${domain}`;
  }

  function userCard(user) {
    const row = el('article', 'admin-user-row');
    const avatar = el('div', 'admin-user-avatar');
    avatar.style.background = user.avatarColor || '#FFAACC';
    if (user.avatarUrl) {
      const img = el('img');
      img.src = adminAsset(user.avatarUrl);
      img.alt = user.displayName || '用户头像';
      img.addEventListener('error', () => {
        img.remove();
        avatar.textContent = Array.from(user.displayName || '?')[0] || '?';
      }, { once: true });
      avatar.appendChild(img);
    } else {
      avatar.textContent = Array.from(user.displayName || '?')[0] || '?';
    }
    row.appendChild(avatar);

    const body = el('div', 'admin-user-body');
    const head = el('div', 'admin-user-head');
    head.appendChild(el('strong', 'admin-user-name', user.displayName || '未命名用户'));
    const hasOtherBadges = Boolean(user.banned || user.sponsor || user.testAccount);
    const roleLabel = user.isOwner ? '站长' : user.role === 'admin' ? '管理员' : '普通用户';
    if (user.isOwner || user.role === 'admin' || !hasOtherBadges) {
      head.appendChild(
        el(
          'span',
          `admin-badge ${user.isOwner ? 'official' : user.role === 'admin' ? 'admin' : ''}`,
          roleLabel,
        ),
      );
    }
    if (user.testAccount) head.appendChild(el('span', 'admin-badge test', '测试账号'));
    if (user.banned) head.appendChild(el('span', 'admin-badge rejected', '已封禁'));
    if (user.sponsor) head.appendChild(el('span', 'admin-badge sponsor', '赞助者'));
    body.appendChild(head);

    const meta = el('div', 'admin-user-meta');
    meta.appendChild(el('span', '', `@${user.username}`));
    meta.appendChild(el('span', '', maskEmail(user.email)));
    meta.appendChild(el('span', '', `注册于 ${fmtDate(user.createdAt)}`));
    if (user.lastLoginAt) meta.appendChild(el('span', '', `最近登录 ${fmtAgo(user.lastLoginAt)}`));
    if (user.banned && user.bannedReason) {
      meta.appendChild(el('span', 'admin-user-ban-reason', `封禁原因：${user.bannedReason}`));
    }
    body.appendChild(meta);

    const actions = el('div', 'admin-user-actions');
    if (state.user && state.user.id === user.id) {
      actions.appendChild(el('span', 'admin-muted', '当前登录账号'));
    } else if (user.username === '01ersan23') {
      actions.appendChild(el('span', 'admin-muted', '站长账号'));
    } else {
      const legacyCooldown = identityCooldownRemaining(user);
      const cooldown = Math.max(legacyCooldown, globalIdentityCooldownRemaining());
      const identityLocked = cooldown > 0;
      if (legacyCooldown > 0) {
        actions.appendChild(
          el(
            'span',
            'admin-muted',
            `身份修改冷却中，约 ${formatCooldownRemaining(legacyCooldown)} 后可再次修改`,
          ),
        );
      }
      if (state.user?.isOwner) {
        const roleButton = button(
          user.role === 'admin' ? '取消管理员' : '设为管理员',
          'admin-btn soft small',
          () => changeUserRole(user),
        );
        roleButton.disabled = identityLocked;
        actions.appendChild(roleButton);
      }
      const sponsorButton = button(
        user.sponsor ? '取消赞助者' : '设为赞助者',
        'admin-btn soft small',
        () => toggleUserBadge(user, 'sponsor'),
      );
      sponsorButton.disabled = identityLocked;
      actions.appendChild(sponsorButton);
      actions.appendChild(
        button(user.banned ? '解封' : '封禁', 'admin-btn ghost small', () => toggleUserBan(user)),
      );
      if (state.user?.isOwner) {
        if (!user.testAccount) {
          actions.appendChild(button('删除用户', 'admin-btn danger small', () => removeUser(user)));
        }
      }
    }
    body.appendChild(actions);
    row.appendChild(body);
    return row;
  }

  function aiStatusLabel(status) {
    return {
      allowed: '通过',
      blocked: '已拦截',
      error: '调用异常',
      skipped: '未执行（AI 未启用）',
    }[status] || '暂无记录';
  }

  function aiStatusClass(status) {
    return { allowed: 'approved', blocked: 'rejected', error: 'pending' }[status] || '';
  }

  function renderAiAudit(config) {
    const audit = config.audit || {};
    const stats = audit.stats || {};
    const panel = el('section', 'admin-panel admin-ai-audit');
    const head = el('div', 'admin-ai-audit-head');
    const title = el('div');
    title.appendChild(el('h3', 'admin-panel-title', 'AI 工作状态'));
    head.appendChild(title);
    const actions = el('div', 'admin-ai-actions');
    actions.appendChild(button('刷新状态', 'admin-btn small', () => render()));
    const test = button('测试 AI 审核', 'admin-btn small primary', async () => {
      if (!state.user?.isOwner) {
        toast('只有站长可以测试 AI 审核', 'error');
        return;
      }
      test.disabled = true;
      test.textContent = '测试中…';
      try {
        const data = await request('/api/admin/ai-config/test', { method: 'POST', body: {} });
        const verdict = data && data.verdict ? data.verdict : {};
        const label = aiStatusLabel(verdict.status);
        toast(`AI 测试结果：${label}${verdict.reason ? ` · ${verdict.reason}` : ''}`, verdict.status === 'error' ? 'error' : 'success');
        render();
      } catch (error) {
        toast(error.message || 'AI 测试失败', 'error');
      } finally {
        test.disabled = false;
        test.textContent = '测试 AI 审核';
      }
    });
    if (!state.user?.isOwner) {
      test.disabled = true;
      test.title = '只有站长可以测试 AI 审核';
    }
    actions.appendChild(test);
    head.appendChild(actions);
    panel.appendChild(head);

    const metrics = el('div', 'admin-ai-metrics');
    [
      ['最近审核', stats.lastAt ? fmtDate(stats.lastAt) : '暂无'],
      ['最近结果', aiStatusLabel(stats.lastStatus)],
      ['通过', fmtNumber(stats.allowed || 0)],
      ['拦截', fmtNumber(stats.blocked || 0)],
      ['异常', fmtNumber(stats.errors || 0)],
    ].forEach(([label, value]) => {
      const item = el('div', 'admin-ai-metric');
      item.appendChild(el('span', 'admin-ai-metric-label', label));
      item.appendChild(el('strong', 'admin-ai-metric-value', String(value)));
      metrics.appendChild(item);
    });
    panel.appendChild(metrics);

    const note = el(
      'p',
      'admin-ai-audit-note',
      !config.enabled
        ? 'AI 审核已关闭'
        : !config.apiKeySet
          ? '请输入有效的APIkey'
          : stats.lastAt
            ? `AI 审核已启用，本次服务最近一次审核发生在 ${fmtDate(stats.lastAt)}`
            : 'AI 审核已启用，本次服务还没有执行过任何审核',
    );
    panel.appendChild(note);

    const logs = Array.isArray(audit.logs) ? audit.logs : [];
    if (!logs.length) {
      panel.appendChild(empty('本次服务运行以来还没有 AI 审核记录'));
      return panel;
    }
    const list = el('div', 'admin-ai-logs');
    logs.forEach((log) => {
      const row = el('article', 'admin-ai-log');
      const logHead = el('div', 'admin-ai-log-head');
      logHead.appendChild(
        el('span', `admin-badge ${aiStatusClass(log.status)}`, aiStatusLabel(log.status)),
      );
      logHead.appendChild(el('strong', '', log.context || '用户内容'));
      logHead.appendChild(el('time', '', fmtDate(log.at)));
      row.appendChild(logHead);
      row.appendChild(el('p', 'admin-ai-log-text', `审核内容：${log.text || '（空）'}`));
      if (log.reason) row.appendChild(el('p', 'admin-ai-log-reason', `AI 结果：${log.reason}`));
      const meta = [];
      if (log.model) meta.push(`模型 ${log.model}`);
      if (Number.isFinite(log.durationMs)) meta.push(`${log.durationMs} ms`);
      if (meta.length) row.appendChild(el('p', 'admin-ai-log-meta', meta.join(' · ')));
      list.appendChild(row);
    });
    panel.appendChild(list);
    panel.appendChild(
      el(
        'p',
        'admin-hint',
        `本次服务运行共 ${fmtNumber(
          audit.total || stats.total || logs.length,
        )} 条记录，服务关闭后会保存到 logs/AIusage-*.txt`,
      ),
    );
    return panel;
  }

  async function renderAiSettings(root) {
    if (state.aiTimer) {
      clearInterval(state.aiTimer);
      state.aiTimer = null;
    }
    root.appendChild(
      sectionHead(
        'AI 审核',
        'AI 会审核文本内容以及用户上传的插画、帖子图片和头像',
      ),
    );
    const loading = empty('正在读取 AI 配置…');
    root.appendChild(loading);
    try {
      const config = await request('/api/admin/ai-config');
      if (state.tab !== 'ai') return;
      loading.remove();
      const panel = el('section', 'admin-panel');
      const status = el('div', 'admin-review-meta');
      status.appendChild(el('span', `admin-badge ${config.enabled ? 'approved' : ''}`, config.enabled ? '已启用' : '未启用'));
      status.appendChild(el('span', '', config.apiKeySet ? 'API Key 已保存' : '请输入有效的API Key'));
      panel.appendChild(status);
      const canEdit = Boolean(state.user?.isOwner);
      if (!canEdit) {
        panel.appendChild(el('p', 'admin-hint', '只有站长可以修改 AI 审核配置'));
      }

      const form = el('form', 'admin-form-panel');
      form.style.marginTop = '14px';
      const endpointField = el('label', 'admin-field');
      endpointField.appendChild(el('span', '', 'API 提供商链接 / Base URL'));
      const endpoint = el('input');
      endpoint.type = 'url';
      endpoint.name = 'endpoint';
      endpoint.placeholder = '例如：https://api.deepseek.com';
      endpoint.value = config.endpoint || '';
      endpointField.appendChild(endpoint);

      const keyField = el('label', 'admin-field');
      keyField.appendChild(el('span', '', 'API Key'));
      const apiKey = el('input');
      apiKey.type = 'password';
      apiKey.name = 'apiKey';
      apiKey.autocomplete = 'new-password';
      apiKey.placeholder = config.apiKeySet ? 'API Key 已保存' : '请输入 API Key';
      keyField.appendChild(apiKey);

      const modelField = el('label', 'admin-field');
      modelField.appendChild(el('span', '', '模型名称'));
      const model = el('input');
      model.type = 'text';
      model.name = 'model';
      model.value = config.model || 'deepseek-flash';
      model.placeholder = '例如：deepseek-flash';
      modelField.appendChild(model);

      const enabledLabel = el('label', 'admin-switch-field');
      const enabled = el('input');
      enabled.type = 'checkbox';
      enabled.name = 'enabled';
      enabled.checked = Boolean(config.enabled);
      const switchCopy = el('span', 'admin-switch-copy');
      switchCopy.appendChild(el('strong', '', '启用 AI 内容审核'));
      switchCopy.appendChild(el('small', '', '关闭后内容将不会受到审查'));
      enabledLabel.append(enabled, el('span', 'admin-switch-track'), switchCopy);

      const imageEnabledLabel = el('label', 'admin-switch-field');
      const imageEnabled = el('input');
      imageEnabled.type = 'checkbox';
      imageEnabled.name = 'imageEnabled';
      imageEnabled.checked = Boolean(config.imageEnabled);
      const imageSwitchCopy = el('span', 'admin-switch-copy');
      imageSwitchCopy.appendChild(el('strong', '', '启用 AI 图片审核'));
      imageSwitchCopy.appendChild(el('small', '', '审核插画、帖子图片与头像，需要支持视觉的模型'));
      imageEnabledLabel.append(imageEnabled, el('span', 'admin-switch-track'), imageSwitchCopy);

      const imageEndpointField = el('label', 'admin-field');
      imageEndpointField.appendChild(el('span', '', '图片审核接口 Base URL'));
      const imageEndpoint = el('input');
      imageEndpoint.type = 'url';
      imageEndpoint.name = 'imageEndpoint';
      imageEndpoint.placeholder = '例如：https://api.deepseek.com';
      imageEndpoint.value = config.imageEndpoint || '';
      imageEndpointField.appendChild(imageEndpoint);

      const imageKeyField = el('label', 'admin-field');
      imageKeyField.appendChild(el('span', '', '图片审核 API Key'));
      const imageApiKey = el('input');
      imageApiKey.type = 'password';
      imageApiKey.name = 'imageApiKey';
      imageApiKey.autocomplete = 'new-password';
      imageApiKey.placeholder = config.imageApiKeySet ? 'API Key 已保存' : '请输入图片审核 API Key';
      imageKeyField.appendChild(imageApiKey);

      const imageModelField = el('label', 'admin-field');
      imageModelField.appendChild(el('span', '', '图片审核模型名称'));
      const imageModel = el('input');
      imageModel.type = 'text';
      imageModel.name = 'imageModel';
      imageModel.placeholder = '例如：deepseek-flash';
      imageModel.value = config.imageModel || '';
      imageModelField.appendChild(imageModel);

      const hint = el(
        'p',
        'admin-hint',
        'OpenAI / Anthropic 兼容接口的 base_url，例如 Anthropic：https://api.deepseek.com/anthropic；图片审核请填写支持多模态的独立接口与模型',
      );
      const submit = button('保存 AI 设置', 'admin-btn primary', null);
      submit.type = 'submit';
      if (!canEdit) {
        [
          endpoint,
          apiKey,
          model,
          enabled,
          imageEnabled,
          imageEndpoint,
          imageApiKey,
          imageModel,
        ].forEach((input) => {
          input.disabled = true;
        });
        submit.disabled = true;
        submit.title = '只有站长可以修改 AI 审核配置';
      }
      form.append(
        endpointField,
        keyField,
        modelField,
        enabledLabel,
        imageEndpointField,
        imageKeyField,
        imageModelField,
        imageEnabledLabel,
        hint,
        submit,
      );
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!state.user?.isOwner) {
          toast('只有站长可以修改 AI 审核配置', 'error');
          return;
        }
        const password = await askOwnerPassword({
          title: 'AI 审核配置验证',
          message: '请输入站长密码以保存 AI 审核配置',
          okText: '保存配置',
        });
        if (!password) return;
        submit.disabled = true;
        submit.textContent = '保存中…';
        try {
          await request('/api/admin/ai-config', {
            method: 'POST',
            body: {
              enabled: enabled.checked,
              endpoint: endpoint.value.trim(),
              apiKey: apiKey.value,
              model: model.value.trim(),
              imageEnabled: imageEnabled.checked,
              imageEndpoint: imageEndpoint.value.trim(),
              imageApiKey: imageApiKey.value,
              imageModel: imageModel.value.trim(),
              password,
            },
          });
          toast('AI 审核设置已保存', 'success');
          render();
        } catch (error) {
          toast(error.message || '保存失败', 'error');
        } finally {
          submit.disabled = false;
          submit.textContent = '保存 AI 设置';
        }
      });
      panel.appendChild(form);
      root.appendChild(panel);
      let auditPanel = renderAiAudit(config);
      root.appendChild(auditPanel);
      if (state.aiTimer) clearInterval(state.aiTimer);
      state.aiTimer = window.setInterval(async () => {
        if (state.tab !== 'ai') {
          clearInterval(state.aiTimer);
          state.aiTimer = null;
          return;
        }
        try {
          const latest = await request('/api/admin/ai-config');
          if (state.tab !== 'ai' || !auditPanel.isConnected) return;
          const nextPanel = renderAiAudit(latest);
          auditPanel.replaceWith(nextPanel);
          auditPanel = nextPanel;
        } catch {

        }
      }, 3000);
    } catch (error) {
      if (state.tab === 'ai') {
        loading.textContent = error.message || '读取 AI 配置失败';
      }
    }
  }

  function renderRecentUsersPanel() {
    const statsRecent =
      state.stats && state.stats.recent && Array.isArray(state.stats.recent.users)
        ? state.stats.recent.users
        : [];
    const recent = (statsRecent.length ? statsRecent : state.users).slice(0, 5);
    if (!recent.length) return null;

    const panel = el('section', 'admin-panel admin-recent-users');
    const head = el('div', 'admin-panel-head');
    head.appendChild(el('h3', 'admin-panel-title', '最近注册'));
    head.appendChild(el('span', 'admin-panel-note', '按注册时间倒序'));
    panel.appendChild(head);

    const list = el('div', 'admin-info-list');
    recent.forEach((user) => {
      const row = el('div', 'admin-info-row');
      const label = el('span', 'admin-info-label');
      label.appendChild(el('strong', '', user.displayName || '未命名用户'));
      if (user.isOwner) {
        label.appendChild(el('span', 'admin-badge official', '站长'));
      } else if (user.role === 'admin') {
        label.appendChild(el('span', 'admin-badge admin', '管理员'));
      }
      if (user.testAccount) label.appendChild(el('span', 'admin-badge test', '测试账号'));
      row.appendChild(label);
      row.appendChild(
        el('span', 'admin-info-value', `@${user.username || '—'} · ${fmtAgo(user.createdAt)}`),
      );
      list.appendChild(row);
    });
    panel.appendChild(list);
    return panel;
  }

  function renderUsers(root) {
    root.appendChild(
      sectionHead('用户管理', '管理注册用户'),
    );
    if (state.identityCooldownTimer) {
      clearTimeout(state.identityCooldownTimer);
      state.identityCooldownTimer = null;
    }
    const globalIdentityCooldown = globalIdentityCooldownRemaining();
    if (globalIdentityCooldown > 0) {
      root.appendChild(
        el(
          'p',
          'admin-hint admin-cooldown-note',
          `用户身份修改冷却中，约 ${formatCooldownRemaining(globalIdentityCooldown)} 后可再次修改（所有管理员共享）`,
        ),
      );
      state.identityCooldownTimer = window.setTimeout(() => {
        state.identityCooldownTimer = null;
        if (state.tab === 'users') loadAll().catch(() => {});
      }, globalIdentityCooldown + 1000);
    }
    const recentPanel = renderRecentUsersPanel();
    if (recentPanel) root.appendChild(recentPanel);
    const toolbar = el('div', 'admin-toolbar');
    const search = el('label', 'admin-search');
    const searchInput = el('input', 'admin-input');
    searchInput.type = 'search';
    searchInput.placeholder = '搜索昵称 / 用户名 / 邮箱';
    searchInput.setAttribute('aria-label', '搜索用户');
    searchInput.value = state.userQuery;
    search.appendChild(searchInput);
    toolbar.appendChild(search);
    const countedUsers = state.users.filter((user) => !user.testAccount);
    const adminCount = countedUsers.filter((user) => user.role === 'admin').length;
    const sponsorCount = countedUsers.filter((user) => user.sponsor).length;
    const count = el(
      'span',
      'admin-count',
      `${countedUsers.length} 个用户 · ${adminCount} 个管理员 · ${sponsorCount} 个赞助者`,
    );
    toolbar.appendChild(count);
    root.appendChild(toolbar);

    if (!state.users.length) {
      root.appendChild(empty('还没有注册用户'));
      return;
    }
    const list = el('div', 'admin-list');
    const filterEmpty = empty('没有找到匹配的用户');
    filterEmpty.hidden = true;
    root.append(list, filterEmpty);

    const applyFilter = () => {
      const query = state.userQuery.trim().toLowerCase();
      const matches = state.users.filter((user) => userMatchesQuery(user, query));
      list.textContent = '';
      matches.forEach((user) => list.appendChild(userCard(user)));
      filterEmpty.hidden = matches.length > 0;
      count.textContent = query
        ? `${matches.length} 条结果 · ${countedUsers.length} 个用户 · ${adminCount} 个管理员 · ${sponsorCount} 个赞助者`
        : `${countedUsers.length} 个用户 · ${adminCount} 个管理员 · ${sponsorCount} 个赞助者`;
    };
    searchInput.addEventListener('input', () => {
      state.userQuery = searchInput.value;
      applyFilter();
    });
    applyFilter();
  }

  const LOG_LEVEL_LABELS = {
    info: '信息',
    warn: '警告',
    error: '错误',
    debug: '调试',
  };

  function renderLogs(root) {
    const actions = el('div', 'admin-btn-row');
    const exportLink = el('a', 'admin-btn ghost small', '导出此次日志');
    exportLink.href = '/api/admin/logs/export';
    exportLink.download = '';
    actions.appendChild(exportLink);
    actions.appendChild(
      button('刷新日志', 'admin-btn ghost small', () => {
        loadLogs().catch((error) => toast(error.message || '读取日志失败', 'error'));
      }),
    );
    root.appendChild(
      sectionHead('运行日志', '本次服务启动后的完整日志', actions),
    );

    const logs = Array.isArray(state.logs) ? state.logs : [];
    const counts = logs.reduce(
      (total, log) => {
        const level = Object.prototype.hasOwnProperty.call(LOG_LEVEL_LABELS, log.level)
          ? log.level
          : 'info';
        if (level === 'warn') total.warn += 1;
        else if (level === 'error') total.error += 1;
        else total.info += 1;
        return total;
      },
      { info: 0, warn: 0, error: 0 },
    );
    if (!logs.length) {
      root.appendChild(empty(state.logsLoading ? '正在读取运行日志…' : '暂无运行日志'));
      return;
    }

    const panel = el('section', 'admin-panel admin-log-panel');
    const toolbar = el('div', 'admin-log-toolbar');
    toolbar.appendChild(
      el(
        'span',
        'admin-log-count',
        `${counts.info} 个信息 · ${counts.warn} 个警告 · ${counts.error} 个错误${
          state.logsLoading ? ' · 同步中…' : ''
        }`,
      ),
    );
    toolbar.appendChild(el('span', 'admin-log-count', '日志列表'));
    panel.appendChild(toolbar);

    const list = el('div', 'admin-log-list');
    list.id = 'adminLogList';
    logs.forEach((log) => {
      const level = Object.prototype.hasOwnProperty.call(LOG_LEVEL_LABELS, log.level)
        ? log.level
        : 'info';
      const row = el('div', 'admin-log-row');
      row.appendChild(el('time', 'admin-log-time', fmtLogTime(log.at)));
      row.appendChild(el('span', `admin-log-level ${level}`, LOG_LEVEL_LABELS[level]));
      row.appendChild(el('span', 'admin-log-message', String(log.message || '（空）')));
      list.appendChild(row);
    });
    panel.appendChild(list);
    root.appendChild(panel);
  }

  function adminUserBadgeItems(user) {
    const badges = [];
    if (user?.isOwner || String(user?.username || '').toLowerCase() === '01ersan23') {
      badges.push({ className: 'official', label: '站长' });
    } else if (user?.role === 'admin' || user?.isAdmin) {
      badges.push({ className: 'admin', label: '管理员' });
    }
    if (user?.sponsor || user?.isSponsor) badges.push({ className: 'sponsor', label: '赞助者' });
    if (user?.testAccount || user?.isTestAccount) {
      badges.push({ className: 'test', label: '测试账号' });
    }
    if (user?.banned) badges.push({ className: 'rejected', label: '已封禁' });
    return badges;
  }

  function appendAdminUserBadges(parent, user) {
    adminUserBadgeItems(user).forEach((badge) => {
      parent.appendChild(el('span', `admin-badge ${badge.className}`, badge.label));
    });
    return parent;
  }

  function makeAdminMailAvatar(user, className = '') {
    const avatar = el('span', `admin-mail-avatar${className ? ` ${className}` : ''}`);
    avatar.style.setProperty('--avatar', user?.avatarColor || '#FFAACC');
    const fallback = Array.from(String(user?.displayName || user?.username || '?').trim())[0] || '?';
    if (user?.avatarUrl) {
      const img = el('img');
      img.src = adminAsset(user.avatarUrl);
      img.alt = user.displayName || '用户头像';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.addEventListener(
        'error',
        () => {
          img.remove();
          avatar.textContent = fallback;
        },
        { once: true },
      );
      avatar.appendChild(img);
    } else {
      avatar.textContent = fallback;
    }
    return avatar;
  }

  function adminMailUserLabel(user, fallback = '用户') {
    const displayName = String(user?.displayName || '').trim();
    const username = String(user?.username || '').trim();
    if (displayName && username) return `${displayName} (@${username})`;
    if (displayName) return displayName;
    if (username) return `@${username}`;
    return fallback;
  }

  function renderMail(root) {
    root.appendChild(sectionHead('邮件发送', '向站内用户发送邮件'));
    const emailUsers = state.users.filter((user) => user.email);
    const users = emailUsers.filter((user) => user.mailNotifications !== false);
    const mutedUsersCount = emailUsers.length - users.length;
    const validIds = new Set(users.map((user) => user.id));
    state.mailSelected = new Set([...state.mailSelected].filter((id) => validIds.has(id)));
    const wrapper = el('div', 'admin-mail-page');
    const layout = el('div', 'admin-two-col');

    const formPanel = el('section', 'admin-panel');
    formPanel.appendChild(el('h3', 'admin-panel-title', '编辑邮件'));
    const form = el('form', 'admin-form-panel');
    form.noValidate = true;
    form.style.marginTop = '12px';
    const subjectField = el('label', 'admin-field');
    subjectField.appendChild(el('span', '', '邮件主题'));
    const subjectInput = el('input', 'admin-input');
    subjectInput.maxLength = 120;
    subjectInput.required = true;
    subjectInput.placeholder = '输入邮件主题';
    subjectField.appendChild(subjectInput);
    form.appendChild(subjectField);

    const bodyField = el('label', 'admin-field');
    bodyField.appendChild(el('span', '', '邮件内容'));
    const bodyInput = el('textarea', 'admin-textarea');
    bodyInput.maxLength = 10000;
    bodyInput.required = true;
    bodyInput.rows = 12;
    bodyInput.placeholder = '输入邮件正文';
    bodyField.appendChild(bodyInput);
    form.appendChild(bodyField);

    const senderName = adminMailUserLabel(state.user, '管理员');
    form.appendChild(
      el(
        'p',
        'admin-form-note admin-mail-signature-note',
        `发送时自动在末尾追加：\n发送人：${senderName}  {发送时间}\n———FanAiri\n网站链接：https://fanairi.top`,
      ),
    );
    const mailCooldown = mailCooldownRemaining();
    const cooldownNote = el(
      'p',
      'admin-form-note admin-mail-cooldown-note',
      mailCooldown > 0
        ? `邮件发送冷却中，约 ${formatCooldownRemaining(mailCooldown)} 后可再次发送（所有管理员共享）`
        : '',
    );
    cooldownNote.hidden = mailCooldown <= 0;
    form.appendChild(cooldownNote);
    const submit = button('发送邮件', 'admin-btn primary', null);
    submit.type = 'submit';
    if (mailCooldown > 0) {
      submit.disabled = true;
      submit.title = `冷却中，约 ${formatCooldownRemaining(mailCooldown)} 后可再次发送`;
    }
    form.appendChild(submit);
    formPanel.appendChild(form);
    if (state.mailCooldownTimer) {
      clearTimeout(state.mailCooldownTimer);
      state.mailCooldownTimer = null;
    }
    if (mailCooldown > 0) {
      state.mailCooldownTimer = window.setTimeout(() => {
        state.mailCooldownTimer = null;
        if (state.tab === 'mail') loadAll().catch(() => {});
      }, mailCooldown + 1000);
    }
    layout.appendChild(formPanel);

    const recipientPanel = el('section', 'admin-panel admin-mail-recipient-panel');
    const recipientHead = el('div', 'admin-panel-head');
    const recipientTitle = el('h3', 'admin-panel-title', '收件用户');
    const recipientCount = el('span', 'admin-panel-note', '');
    recipientHead.append(recipientTitle, recipientCount);
    recipientPanel.appendChild(recipientHead);
    const selectedBox = el('div', 'admin-mail-selected');
    recipientPanel.appendChild(selectedBox);

    const searchInput = el('input', 'admin-input admin-mail-user-search');
    searchInput.type = 'search';
    searchInput.placeholder = '搜索昵称、用户名或邮箱';
    searchInput.value = state.mailQuery || '';
    searchInput.setAttribute('aria-label', '搜索收件用户');
    recipientPanel.appendChild(searchInput);
    const selectActions = el('div', 'admin-btn-row admin-mail-select-actions');
    const selectVisible = button('全选当前结果', 'admin-btn soft small', null);
    const clearSelected = button('清空已选', 'admin-btn ghost small', null);
    selectActions.append(selectVisible, clearSelected);
    recipientPanel.appendChild(selectActions);
    recipientPanel.appendChild(
      el(
        'p',
        'admin-form-note admin-mail-notify-note',
        mutedUsersCount > 0
          ? `已隐藏 ${mutedUsersCount} 位关闭「接收邮件通知」的用户`
          : '已关闭「接收邮件通知」的用户不会出现在可选列表中',
      ),
    );
    const userList = el('div', 'admin-mail-user-list');
    recipientPanel.appendChild(userList);

    if (!users.length) {
      const emptyNode = empty(
        mutedUsersCount > 0 ? '所有绑定邮箱的用户都已关闭接收邮件通知' : '还没有绑定邮箱的用户',
      );
      emptyNode.style.marginTop = '12px';
      recipientPanel.appendChild(emptyNode);
    } else {
      users.forEach((user) => {
        const label = el('label', 'admin-mail-user');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.value = user.id;
        checkbox.checked = state.mailSelected.has(user.id);
        const main = el('span', 'admin-mail-user-main');
        const nameRow = el('span', 'admin-mail-user-name');
        nameRow.appendChild(el('strong', '', adminMailUserLabel(user)));
        appendAdminUserBadges(nameRow, user);
        main.appendChild(nameRow);
        main.appendChild(
          el('small', '', user.email ? maskEmail(user.email) : '未绑定邮箱'),
        );
        label.append(checkbox, makeAdminMailAvatar(user), main);
        label.dataset.mailSearch = `${user.displayName || ''} ${user.username || ''} ${user.email || ''}`.toLowerCase();
        checkbox.addEventListener('change', () => {
          if (checkbox.checked) state.mailSelected.add(user.id);
          else state.mailSelected.delete(user.id);
          updateSelected();
        });
        userList.appendChild(label);
      });
    }
    layout.appendChild(recipientPanel);
    function updateSelected() {
      selectedBox.textContent = '';
      const selectedUsers = users.filter((user) => state.mailSelected.has(user.id));
      recipientCount.textContent = `已选 ${selectedUsers.length} 人`;
      if (!selectedUsers.length) {
        selectedBox.appendChild(el('span', 'admin-mail-selected-empty', '还没有选择收件用户'));
      } else {
        selectedUsers.forEach((user) => {
          const chip = el('button', 'admin-mail-chip');
          chip.type = 'button';
          chip.title = '点击移除';
          const chipMain = el('span', 'admin-mail-chip-main');
          const chipName = el('span', 'admin-mail-chip-name');
          chipName.appendChild(el('strong', '', adminMailUserLabel(user)));
          appendAdminUserBadges(chipName, user);
          chipMain.appendChild(chipName);
          chipMain.appendChild(el('small', '', user.email ? maskEmail(user.email) : ''));
          chip.append(makeAdminMailAvatar(user, 'admin-mail-avatar-sm'), chipMain);
          chip.addEventListener('click', () => {
            state.mailSelected.delete(user.id);
            const input = userList.querySelector(
              `input[type="checkbox"][value="${CSS.escape(user.id)}"]`,
            );
            if (input) input.checked = false;
            updateSelected();
          });
          selectedBox.appendChild(chip);
        });
      }
      userList.querySelectorAll('input[type="checkbox"]').forEach((input) => {
        input.checked = state.mailSelected.has(input.value);
      });
    }

    function applyUserFilter() {
      const query = (state.mailQuery || '').trim().toLowerCase();
      userList.querySelectorAll('.admin-mail-user').forEach((label) => {
        label.hidden = Boolean(query) && !(label.dataset.mailSearch || '').includes(query);
      });
    }

    searchInput.addEventListener('input', () => {
      state.mailQuery = searchInput.value;
      applyUserFilter();
    });
    selectVisible.addEventListener('click', () => {
      userList.querySelectorAll('.admin-mail-user').forEach((label) => {
        if (label.hidden) return;
        const input = label.querySelector('input[type="checkbox"]');
        if (!input) return;
        input.checked = true;
        state.mailSelected.add(input.value);
      });
      updateSelected();
    });
    clearSelected.addEventListener('click', () => {
      state.mailSelected = new Set();
      updateSelected();
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const subject = subjectInput.value.trim();
      const body = bodyInput.value.trim();
      const recipientIds = [...state.mailSelected];
      if (!subject) {
        toast('请填写邮件主题', 'error');
        subjectInput.focus();
        return;
      }
      if (!body) {
        toast('请填写邮件内容', 'error');
        bodyInput.focus();
        return;
      }
      if (!recipientIds.length) {
        toast('请选择要发送的用户', 'error');
        return;
      }
      const cooldownMs = mailCooldownRemaining();
      if (cooldownMs > 0) {
        toast(`邮件发送冷却中，请约 ${formatCooldownRemaining(cooldownMs)} 后再试`, 'error', 3200);
        return;
      }
      const selectedUsers = users.filter((user) => state.mailSelected.has(user.id));
      const confirmUsers = el('div', 'admin-mail-confirm-users');
      selectedUsers.forEach((user) => {
        const card = el('div', 'admin-mail-confirm-user');
        const main = el('div', 'admin-mail-confirm-user-main');
        const nameRow = el('div', 'admin-mail-confirm-user-name');
        nameRow.appendChild(el('strong', '', adminMailUserLabel(user)));
        appendAdminUserBadges(nameRow, user);
        main.appendChild(nameRow);
        main.appendChild(
          el('small', '', user.email ? maskEmail(user.email) : '未绑定邮箱'),
        );
        card.append(makeAdminMailAvatar(user), main);
        confirmUsers.appendChild(card);
      });
      const confirmed = await confirmAction({
        title: '确认发送邮件',
        message: `确定要给 ${selectedUsers.length} 名用户发送邮件吗？`,
        okText: '确认发送',
        danger: false,
        content: confirmUsers,
      });
      if (!confirmed) return;
      submit.disabled = true;
      submit.textContent = '发送中…';
      try {
        const result = await request('/api/admin/mails', {
          method: 'POST',
          body: { subject, body, recipientIds },
        });
        const mail = result?.mail || {};
        if (mail.failedCount > 0) {
          toast(`已发送 ${mail.sentCount || 0} 封，${mail.failedCount} 封失败`, 'error', 3600);
        } else {
          toast(`邮件已发送给 ${mail.recipientCount || recipientIds.length} 位用户`, 'success');
        }
        subjectInput.value = '';
        bodyInput.value = '';
        state.mailSelected = new Set();
        state.mailQuery = '';
        await loadAll();
      } catch (error) {
        toast(error.message || '邮件发送失败', 'error');
      } finally {
        submit.disabled = false;
        submit.textContent = '发送邮件';
      }
    });

    updateSelected();
    applyUserFilter();
    const historyPanel = el('section', 'admin-panel admin-mail-history-panel');
    historyPanel.appendChild(el('h3', 'admin-panel-title', '发送记录'));
    if (!state.mails.length) {
      const emptyNode = empty('还没有发送记录');
      emptyNode.style.marginTop = '12px';
      historyPanel.appendChild(emptyNode);
    } else {
      const history = el('div', 'admin-mail-history');
      state.mails.forEach((mail) => {
        const card = el('article', 'admin-mail-history-item');
        const head = el('div', 'admin-mail-history-head');
        head.appendChild(el('h3', '', mail.subject || '未命名邮件'));
        const statusMap = {
          sent: ['已发送', 'approved'],
          partial: ['部分失败', 'pending'],
          failed: ['发送失败', 'rejected'],
        };
        const status = statusMap[mail.status] || statusMap.failed;
        head.appendChild(el('span', `admin-badge ${status[1]}`, status[0]));
        card.appendChild(head);
        const meta = el('div', 'admin-mail-history-meta');
        meta.appendChild(
          el('span', '', `发送操作人：${mail.operatorLabel || mail.operator?.displayName || '—'}`),
        );
        meta.appendChild(el('span', '', `发送时间：${fmtDate(mail.sentAt)}`));
        meta.appendChild(
          el(
            'span',
            '',
            `收件人 ${mail.recipientCount || mail.recipients?.length || 0} 人 · 成功 ${
              mail.sentCount || 0
            } · 失败 ${mail.failedCount || 0}`,
          ),
        );
        card.appendChild(meta);
        const bodyText = String(mail.body || '').trim();
        if (bodyText) {
          const bodyBlock = el('div', 'admin-mail-history-body');
          bodyBlock.appendChild(el('span', 'admin-mail-history-label', '邮件正文'));
          const bodyContent = el('p', 'admin-mail-history-body-text', bodyText);
          const isLongBody = bodyText.length > 260 || bodyText.split(/\r?\n/).length > 5;
          if (isLongBody) {
            bodyContent.classList.add('is-collapsed');
            const toggle = button('展开全文', 'admin-btn ghost small admin-mail-history-toggle', null);
            toggle.type = 'button';
            toggle.setAttribute('aria-expanded', 'false');
            toggle.addEventListener('click', () => {
              const collapsed = bodyContent.classList.toggle('is-collapsed');
              toggle.textContent = collapsed ? '展开全文' : '收起';
              toggle.setAttribute('aria-expanded', String(!collapsed));
            });
            bodyBlock.append(bodyContent, toggle);
          } else {
            bodyBlock.appendChild(bodyContent);
          }
          card.appendChild(bodyBlock);
        }
        const recipients = Array.isArray(mail.recipients) ? mail.recipients : [];
        if (recipients.length) {
          const details = el('details', 'admin-mail-history-details');
          details.appendChild(
            el(
              'summary',
              '',
              `查看收件人（${mail.recipientCount || recipients.length} 人）`,
            ),
          );
          const recipientList = el('div', 'admin-mail-history-recipient-list');
          recipients.forEach((item) => {
            const row = el('div', 'admin-mail-history-recipient');
            row.appendChild(el('strong', '', adminMailUserLabel(item)));
            row.appendChild(
              el('span', 'admin-mail-history-recipient-email', maskEmail(item.email)),
            );
            recipientList.appendChild(row);
          });
          details.appendChild(recipientList);
          card.appendChild(details);
        }
        const failures = Array.isArray(mail.failures) ? mail.failures : [];
        if (failures.length) {
          const failureDetails = el(
            'details',
            'admin-mail-history-details admin-mail-history-failure-details',
          );
          failureDetails.appendChild(
            el('summary', '', `查看发送失败用户（${failures.length} 人）`),
          );
          const failureList = el('div', 'admin-mail-history-recipient-list');
          failures.forEach((item) => {
            const row = el('div', 'admin-mail-history-recipient');
            const label = adminMailUserLabel(item, '');
            row.appendChild(
              el('strong', '', label || (item.email ? maskEmail(item.email) : '用户')),
            );
            if (item.email && label) {
              row.appendChild(
                el('span', 'admin-mail-history-recipient-email', maskEmail(item.email)),
              );
            }
            row.appendChild(
              el('span', 'admin-mail-history-error', item.error || '发送失败'),
            );
            failureList.appendChild(row);
          });
          failureDetails.appendChild(failureList);
          card.appendChild(failureDetails);
        }
        history.appendChild(card);
      });
      historyPanel.appendChild(history);
    }

    wrapper.append(layout, historyPanel);
    root.appendChild(wrapper);
  }

  function renderAnnouncements(root) {
    if (state.announcementPickerCleanup) {
      state.announcementPickerCleanup();
      state.announcementPickerCleanup = null;
    }
    root.appendChild(sectionHead('公告管理', '公告发布页'));
    const layout = el('div', 'admin-two-col');

    const formPanel = el('section', 'admin-panel');
    const formTitle = el('h3', 'admin-panel-title', '发布公告');
    formPanel.appendChild(formTitle);
    const form = el('form', 'admin-form-panel');
    form.noValidate = true;
    form.style.marginTop = '12px';

    const titleField = el('label', 'admin-field');
    titleField.appendChild(el('span', '', '公告标题'));
    const titleInput = el('input', 'admin-input');
    titleInput.maxLength = 80;
    titleInput.required = true;
    titleInput.placeholder = '输入公告标题';
    titleField.appendChild(titleInput);
    form.appendChild(titleField);

    const bodyField = el('label', 'admin-field');
    bodyField.appendChild(el('span', '', '公告内容'));
    const bodyInput = el('textarea', 'admin-textarea');
    bodyInput.maxLength = 20000;
    bodyInput.required = true;
    bodyInput.rows = 10;
    bodyInput.placeholder = '';
    bodyField.appendChild(bodyInput);
    form.appendChild(bodyField);

    const imageField = el('div', 'admin-field');
    imageField.appendChild(el('span', '输入公告正文', '插入图片'));
    const imageInput = el('input');
    imageInput.type = 'file';
    imageInput.accept = 'image/png,image/jpeg,image/webp,image/gif';
    imageInput.hidden = true;
    const uploadRow = el('div', 'admin-upload-row');
    const imagePick = button('＋ 上传图片', 'admin-btn soft small', () => {
      if (!imageInput.disabled) imageInput.click();
    });
    const imageName = el('span', 'admin-file-name', 'PNG / JPEG / WebP / GIF，最大 8 MB');
    uploadRow.append(imagePick, imageName, imageInput);
    imageField.appendChild(uploadRow);
    imageField.appendChild(el('small', 'admin-form-note', '支持 Markdown，例如 # 标题、**加粗**、- 列表、[链接](https://...)、![图片](...)'));
    form.appendChild(imageField);

    imageInput.addEventListener('change', async () => {
      const file = imageInput.files && imageInput.files[0];
      if (!file) return;
      if (!/^image\/(png|jpeg|webp|gif)$/i.test(file.type)) {
        toast('仅支持 PNG / JPEG / WebP / GIF 图片', 'error');
        imageInput.value = '';
        imageName.textContent = 'PNG / JPEG / WebP / GIF，最大 8 MB';
        return;
      }
      if (file.size > 8 * 1024 * 1024) {
        toast('图片不能超过 8 MB', 'error');
        imageInput.value = '';
        imageName.textContent = '图片超过 8 MB，请压缩后再上传';
        return;
      }
      imageInput.disabled = true;
      imagePick.disabled = true;
      imagePick.textContent = '上传中…';
      imageName.textContent = `${file.name} · 上传中…`;
      imageName.title = file.name;
      try {
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('读取图片失败'));
          reader.readAsDataURL(file);
        });
        const result = await request('/api/admin/announcements/image', {
          method: 'POST',
          body: { image: dataUrl },
        });
        const snippet = `![公告图片](${result.url})\n`;
        const start = bodyInput.selectionStart ?? bodyInput.value.length;
        const end = bodyInput.selectionEnd ?? start;
        bodyInput.setRangeText(snippet, start, end, 'end');
        bodyInput.focus();
        imageName.textContent = `已插入：${file.name}`;
        toast('图片已插入公告内容', 'success');
      } catch (error) {
        imageName.textContent = '上传失败，请重试';
        toast(error.message || '图片上传失败', 'error');
      } finally {
        imageInput.disabled = false;
        imagePick.disabled = false;
        imagePick.textContent = '＋ 上传图片';
        imageInput.value = '';
      }
    });

    const reactionField = el('div', 'admin-field');
    reactionField.appendChild(el('span', '', '站内表情包'));
    const reactionRow = el('div', 'admin-upload-row admin-reaction-row');
    const reactionButton = button('', 'admin-btn soft small', null);
    reactionButton.id = 'announcementReactionBtn';
    reactionButton.setAttribute('aria-expanded', 'false');
    reactionButton.append(createReactionIcon(), el('span', '', '插入表情包'));
    const reactionPicker = el('div', 'admin-reaction-picker');
    reactionPicker.hidden = true;
    reactionRow.append(reactionButton, reactionPicker);
    reactionField.appendChild(reactionRow);
    reactionField.appendChild(
      el('small', 'admin-form-note', '发布公告前请注意核对信息'),
    );
    form.appendChild(reactionField);

    state.announcementPickerCleanup = createAdminReactionPicker({
      button: reactionButton,
      picker: reactionPicker,
      input: bodyInput,
    });
    window.FA?.reactions?.enhanceInput?.(bodyInput);

    const pinSwitch = adminSwitch({
      label: '置顶这条公告',
      description: '发布后显示在导航页置顶公告位，并自动取消其他置顶公告',
    });
    form.appendChild(pinSwitch.field);

    const submit = button('发布公告', 'admin-btn primary', null);
    submit.type = 'submit';
    const cancelEdit = button('取消编辑', 'admin-btn ghost small', null);
    cancelEdit.type = 'button';
    cancelEdit.hidden = true;
    const resetEdit = () => {
      state.announcementEditing = null;
      form.reset();
      titleInput.value = '';
      bodyInput.value = '';
      bodyInput.dispatchEvent(new Event('input', { bubbles: true }));
      pinSwitch.input.checked = false;
      formTitle.textContent = '发布公告';
      submit.textContent = '发布公告';
      cancelEdit.hidden = true;
    };
    const beginEdit = (item) => {
      state.announcementEditing = item.id;
      titleInput.value = item.title || '';
      bodyInput.value = item.body || '';
      bodyInput.dispatchEvent(new Event('input', { bubbles: true }));
      pinSwitch.input.checked = Boolean(item.pinned);
      formTitle.textContent = '编辑公告';
      submit.textContent = '保存修改';
      cancelEdit.hidden = false;
      formPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    cancelEdit.addEventListener('click', resetEdit);
    form.append(submit, cancelEdit);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const title = titleInput.value.trim();
      const body = bodyInput.value.trim();
      if (!title) {
        toast('请填写公告标题', 'error');
        titleInput.focus();
        return;
      }
      if (!body) {
        toast('请填写公告内容', 'error');
        bodyInput.focus();
        return;
      }
      const editingId = state.announcementEditing;
      const isEditing = Boolean(editingId);
      submit.disabled = true;
      submit.textContent = isEditing ? '保存中…' : '发布中…';
      try {
        const path = isEditing
          ? `/api/admin/announcements/${encodeURIComponent(editingId)}`
          : '/api/admin/announcements';
        await request(path, {
          method: 'POST',
          body: { title, body, pinned: pinSwitch.input.checked },
        });
        toast(isEditing ? '公告已更新' : '公告已发布', 'success');
        state.announcementEditing = null;
        await loadAll();
      } catch (error) {
        toast(error.message || (isEditing ? '修改失败' : '发布失败'), 'error');
      } finally {
        submit.disabled = false;
        submit.textContent = isEditing ? '保存修改' : '发布公告';
      }
    });
    formPanel.appendChild(form);
    layout.appendChild(formPanel);

    const listPanel = el('section', 'admin-panel');
    listPanel.appendChild(el('h3', 'admin-panel-title', '现有公告'));
    if (!state.announcements.length) {
      const emptyNode = empty('还没有公告');
      emptyNode.style.marginTop = '12px';
      listPanel.appendChild(emptyNode);
    } else {
      const list = el('div', 'admin-list');
      list.style.marginTop = '12px';
      state.announcements.forEach((item) => {
        const card = el('article', `admin-announcement${item.pinned ? ' is-pinned' : ''}`);
        const head = el('div', 'admin-announcement-head');
        if (item.pinned) head.appendChild(el('span', 'admin-badge pin', '置顶'));
        head.appendChild(el('h3', '', item.title));
        card.appendChild(head);
        card.appendChild(el('p', 'admin-announcement-body', item.body));
        const meta = el('div', 'admin-announcement-meta');
        meta.appendChild(el('span', '', item.author ? item.author.displayName : '站长'));
        meta.appendChild(
          el(
            'span',
            '',
            item.updatedAt
              ? `${fmtDate(item.createdAt)} 修改于 ${fmtDate(item.updatedAt)}`
              : fmtDate(item.createdAt),
          ),
        );
        card.appendChild(meta);
        const actions = el('div', 'admin-review-actions');
        const pinSwitch = adminSwitch({
          label: '置顶公告',
          description: item.pinned
            ? '当前显示在导航页置顶公告位（同时只能置顶一条）'
            : '打开后置顶这条公告，并自动取消其他置顶公告',
          checked: item.pinned,
          onChange: async (next, input) => {
            input.disabled = true;
            try {
              await request(`/api/admin/announcements/${encodeURIComponent(item.id)}/pin`, {
                method: 'POST',
                body: { pinned: next },
              });
              toast(next ? '已置顶公告' : '已取消置顶', 'success');
              await loadAll();
            } catch (error) {
              input.checked = !next;
              toast(error.message || '操作失败', 'error');
            } finally {
              input.disabled = false;
            }
          },
        });
        pinSwitch.field.classList.add('admin-announcement-pin-switch');
        actions.appendChild(pinSwitch.field);
        actions.appendChild(
          button('编辑', 'admin-btn soft small', () => beginEdit(item)),
        );
        actions.appendChild(
          button('删除', 'admin-btn danger small', async () => {
            const confirmed = await confirmAction({
              title: '删除公告',
              message: `确定删除公告「${item.title}」吗？`,
              okText: '删除',
            });
            if (!confirmed) return;
            try {
              await request(`/api/admin/announcements/${encodeURIComponent(item.id)}`, {
                method: 'DELETE',
              });
              toast('公告已删除', 'success');
              await loadAll();
            } catch (error) {
              toast(error.message || '删除失败', 'error');
            }
          }),
        );
        card.appendChild(actions);
        list.appendChild(card);
      });
      listPanel.appendChild(list);
    }
    const editing = state.announcementEditing
      ? state.announcements.find((item) => item.id === state.announcementEditing)
      : null;
    if (editing) {
      titleInput.value = editing.title || '';
      bodyInput.value = editing.body || '';
      pinSwitch.input.checked = Boolean(editing.pinned);
      formTitle.textContent = '编辑公告';
      submit.textContent = '保存修改';
      cancelEdit.hidden = false;
    }
    layout.appendChild(listPanel);
    root.appendChild(layout);
    if (editing) bodyInput.dispatchEvent(new Event('input', { bubbles: true }));
  }

  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-close]')) {
      closeDetail();
      return;
    }
    const dialog = $('#detailDialog');
    if (dialog && event.target === dialog) dialog.close();
  });

  const navToggle = $('#adminNavToggle');
  if (navToggle) {
    navToggle.addEventListener('click', () => {
      setAdminNavOpen(navToggle.getAttribute('aria-expanded') !== 'true');
    });
  }
  const navBackdrop = $('#adminNavBackdrop');
  if (navBackdrop) navBackdrop.addEventListener('click', closeAdminNav);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeAdminNav();
  });
  window.addEventListener('resize', () => {
    if (window.innerWidth > 760) closeAdminNav();
  });

  const rejectReasonForm = $('#rejectReasonForm');
  rejectReasonForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    const input = $('#rejectReasonInput');
    const error = $('#rejectReasonError');
    const reason = String(input?.value || '').trim();
    if (!reason) {
      if (error) {
        const label = $('#rejectReasonLabel')?.textContent || '原因';
        error.textContent = `请填写${label}`;
        error.hidden = false;
      }
      input?.focus();
      return;
    }
    closeRejectReason(reason);
  });
  $('#rejectReasonInput')?.addEventListener('input', () => {
    const error = $('#rejectReasonError');
    if (error) error.hidden = true;
  });
  $('#rejectReasonCancel')?.addEventListener('click', () => closeRejectReason(null));
  $('#rejectReasonClose')?.addEventListener('click', () => closeRejectReason(null));

  const ownerPasswordForm = $('#ownerPasswordForm');
  const ownerPasswordDialog = $('#ownerPasswordDialog');
  ownerPasswordForm?.addEventListener('submit', (event) => {
    event.preventDefault();
    const input = $('#ownerPasswordInput');
    const password = input ? input.value : '';
    if (!password) {
      const error = $('#ownerPasswordError');
      if (error) {
        error.textContent = '请输入站长密码';
        error.hidden = false;
      }
      input?.focus();
      return;
    }
    closeOwnerPassword(password);
  });
  $('#ownerPasswordCancel')?.addEventListener('click', () => closeOwnerPassword(null));
  $('#ownerPasswordClose')?.addEventListener('click', () => closeOwnerPassword(null));
  if (ownerPasswordDialog) {
    ownerPasswordDialog.oncancel = (event) => {
      event.preventDefault();
      closeOwnerPassword(null);
    };
    ownerPasswordDialog.onclick = (event) => {
      if (event.target === ownerPasswordDialog) closeOwnerPassword(null);
    };
    ownerPasswordDialog.onclose = () => {
      if (ownerPasswordResolver) closeOwnerPassword(null);
    };
  }

  const loginForm = $('#loginForm');
  if (loginForm) loginForm.addEventListener('submit', login);
  const tabs = $('#adminTabs');
  if (tabs) {
    tabs.addEventListener('click', (event) => {
      if (event.target.closest('a')) closeAdminNav();
    });
  }

  const siteLink = $('.admin-site-link');
  if (siteLink && /(^|\.)fanairi\.top$/i.test(window.location.hostname)) {
    siteLink.href = 'https://fanairi.top/';
  }

  boot();
})();
