(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, avatar, toast } = FA.ui;
  const $$ = (selector) => Array.from(document.querySelectorAll(selector));

  const production = /(^|\.)fanairi\.top$/i.test(window.location.hostname);
  const accountOrigin = 'https://account.fanairi.top';
  const communityOrigin = 'https://community.fanairi.top';
  const accountUrl = (path = '/login') => (production ? `${accountOrigin}/account${path}` : `/account${path}`);
  const profileUrl = (username) => accountUrl(`/${encodeURIComponent(username || '')}`);
  const messagesUrl = () => (production ? `${communityOrigin}/messages` : '/community/messages');
  const myWorksUrl = () => (production ? `${communityOrigin}/my-works` : '/community/my-works');
  const myLikesUrl = () => (production ? `${communityOrigin}/my-likes` : '/community/my-likes');
  const NOTIFICATION_SEEN_KEY = 'fanairi:notifications:seen';

  const state = {
    user: null,
    ready: false,
    notificationDot: null,
    notificationTimer: null,
  };
  const listeners = new Set();

  function notify() {
    listeners.forEach((listener) => {
      try {
        listener(state.user);
      } catch (error) {
        console.error('[auth listener]', error);
      }
    });
  }

  function onChange(listener) {
    listeners.add(listener);
    if (state.ready) listener(state.user);
    return () => listeners.delete(listener);
  }

  function targetWithNext(path) {
    const next = window.location.href;
    return `${accountUrl(path)}?next=${encodeURIComponent(next)}`;
  }

  function loginTarget() {
    return targetWithNext('/login');
  }

  function signupTarget() {
    return targetWithNext('/signup');
  }

  function openAuth(tab = 'login') {
    window.location.href = tab === 'register' ? signupTarget() : loginTarget();
  }

  function openProfile() {
    if (!state.user) {
      openAuth('login');
      return;
    }
    window.location.href = profileUrl(state.user.username);
  }

  function render() {
    const slot = $('#authSlot');
    if (!slot) return;
    slot.textContent = '';
    state.notificationDot = null;

    if (!state.user) {
      const button = el('button', 'login-btn', '登录 / 注册');
      button.type = 'button';
      button.addEventListener('click', () => openAuth('login'));
      slot.appendChild(button);
      return;
    }

    const wrap = el('div', 'user-menu-wrap');
    const chip = el('button', 'user-chip');
    chip.type = 'button';
    chip.setAttribute('aria-haspopup', 'true');
    chip.setAttribute('aria-expanded', 'false');
    chip.appendChild(avatar(state.user));
    chip.appendChild(el('span', '', state.user.displayName));

    const menu = el('div', 'user-menu');
    menu.appendChild(el('div', 'menu-note', `@${state.user.username}`));

    const settings = el('button', '', '个人设置');
    settings.type = 'button';
    settings.addEventListener('click', () => {
      menu.classList.remove('is-open');
      chip.setAttribute('aria-expanded', 'false');
      openProfile();
    });

    const myWorks = el('button', '', '我的作品');
    myWorks.type = 'button';
    myWorks.addEventListener('click', () => {
      menu.classList.remove('is-open');
      chip.setAttribute('aria-expanded', 'false');
      window.location.href = myWorksUrl();
    });

    const myLikes = el('button', '', '我的点赞');
    myLikes.type = 'button';
    myLikes.addEventListener('click', () => {
      menu.classList.remove('is-open');
      chip.setAttribute('aria-expanded', 'false');
      window.location.href = myLikesUrl();
    });

    const notifications = el('button', '', '消息通知');
    notifications.type = 'button';
    const notificationDot = el('span', 'menu-dot');
    notificationDot.hidden = true;
    notifications.appendChild(notificationDot);
    state.notificationDot = notificationDot;
    notifications.addEventListener('click', () => {
      menu.classList.remove('is-open');
      chip.setAttribute('aria-expanded', 'false');
      window.location.href = messagesUrl();
    });

    const admin = state.user.isAdmin ? el('button', '', '控制后台') : null;
    if (admin) {
      admin.type = 'button';
      admin.addEventListener('click', () => {
        menu.classList.remove('is-open');
        window.location.href = production ? 'https://admin.fanairi.top/overview' : '/admin/overview';
      });
    }

    const logout = el('button', '', '退出登录');
    logout.type = 'button';
    logout.style.color = '#ffaacc';
    logout.addEventListener('click', async () => {
      menu.classList.remove('is-open');
      try {
        await FA.api.post('/api/auth/logout', {});
      } catch {
        /* 即使请求失败也清理本地状态 */
      }
      state.user = null;
      render();
      notify();
      toast('已退出登录，期待再见～', 'success');
      if (window.location.hostname.startsWith('account.')) {
        const pathname = window.location.pathname.replace(/\/+$/, '');
        const isAuthPage = /\/(?:account\/)?(?:login|signup|recover|reset)$/.test(pathname);
        const next = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        window.location.href = isAuthPage
          ? accountUrl('/login')
          : `${accountUrl('/login')}?next=${encodeURIComponent(next)}`;
      }
    });

    menu.append(myWorks, myLikes, notifications, settings);
    if (admin) menu.appendChild(admin);
    menu.appendChild(logout);
    chip.addEventListener('click', (event) => {
      event.stopPropagation();
      const open = menu.classList.toggle('is-open');
      chip.setAttribute('aria-expanded', String(open));
    });
    wrap.append(chip, menu);
    slot.appendChild(wrap);
  }

  function notificationSignature(data) {
    if (typeof data?.signature === 'string') return data.signature;
    const notices = (data?.notices || []).map((item) => item.id);
    const likes = (data?.likes || []).map((item) => item.id);
    const comments = (data?.comments || []).map((item) => item.id);
    return [...notices, ...likes, ...comments].join('|');
  }

  function readNotificationSeen() {
    try {
      const raw = window.localStorage.getItem(NOTIFICATION_SEEN_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  async function refreshNotificationDot() {
    const dot = state.notificationDot || document.querySelector('.menu-dot');
    if (!state.user) {
      if (dot) dot.hidden = true;
      return;
    }
    const userId = state.user.id;
    try {
      const data = await FA.api.get('/api/notifications');
      if (!state.user || state.user.id !== userId) return;
      if (typeof data?.unread === 'boolean') {
        if (dot) dot.hidden = !data.unread;
        return;
      }
      const signature = notificationSignature(data);
      if (dot) dot.hidden = !signature || readNotificationSeen()[userId] === signature;
    } catch {
      /* 通知拉取失败时保持当前圆点状态 */
    }
  }

  function update(user) {
    state.user = user || null;
    state.ready = true;
    render();
    notify();
    refreshNotificationDot();
  }

  async function refresh() {
    try {
      const data = await FA.api.get('/api/auth/me');
      state.user = data && data.user ? data.user : null;
    } catch {
      state.user = null;
    }
    state.ready = true;
    render();
    notify();
    refreshNotificationDot();
  }

  function getUser() {
    return state.user;
  }

  function requireUser(message = '请先登录后再操作') {
    if (state.user) return true;
    toast(message, 'error');
    openAuth('login');
    return false;
  }

  function init() {
    document.addEventListener('click', (event) => {
      if (event.target.closest('.user-menu-wrap')) return;
      $$('.user-menu.is-open').forEach((menu) => menu.classList.remove('is-open'));
      $$('.user-chip[aria-expanded="true"]').forEach((chip) => {
        chip.setAttribute('aria-expanded', 'false');
      });
    });

    if (state.notificationTimer) clearInterval(state.notificationTimer);
    state.notificationTimer = window.setInterval(() => {
      if (!document.hidden) refreshNotificationDot();
    }, 30000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refreshNotificationDot();
    });
    window.addEventListener('focus', () => refreshNotificationDot());

    render();
  }

  FA.auth = {
    init,
    refresh,
    update,
    requireUser,
    onChange,
    getUser,
    openAuth,
    openProfile,
    isLoggedIn: () => Boolean(state.user),
    refreshNotificationDot,
    accountUrl,
    profileUrl,
  };
})();
