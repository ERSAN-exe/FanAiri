(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, avatar } = FA.ui;

  const state = {
    users: [],
    count: 0,
    timers: [],
    initialized: false,
    unsubscribeAuth: null,
    abortController: null,
  };

  function makeOnlineAvatar(user) {
    const chip = el('span', 'online-avatar');
    chip.dataset.userId = user.id || '';
    chip.title = user.displayName || '在线用户';
    chip.appendChild(avatar(user, 'avatar-sm'));
    FA.ui.bindProfileHover(chip, () => user);
    return chip;
  }

  function render(data) {
    const recent = data && Array.isArray(data.recentUsers)
      ? data.recentUsers
      : data && Array.isArray(data.users)
        ? data.users
        : [];
    state.users = recent.slice(0, 5);
    state.count = data && Number.isFinite(data.count) ? data.count : 0;

    const count = $('#chatOnlineCount');
    if (count) count.textContent = String(state.count);

    const list = $('#chatOnlineList');
    if (list) {
      list.textContent = '';
      state.users.forEach((user) => list.appendChild(makeOnlineAvatar(user)));
      for (let index = state.users.length; index < 5; index += 1) {
        const placeholder = el('span', 'online-avatar-placeholder', '…');
        placeholder.setAttribute('aria-hidden', 'true');
        list.appendChild(placeholder);
      }
      list.title = state.users.length ? `最近发言：${state.users.map((user) => user.displayName).join('、')}` : '';
    }

    const empty = $('#chatOnlineEmpty');
    if (empty) {
      empty.hidden = state.users.length > 0;
      if (!state.users.length) {
        empty.textContent = state.count > 0 ? '最近还没有人发言，来开启第一句吧' : '现在只有你在这里，来打个招呼吧～';
      }
    }
  }

  async function refresh() {
    try {
      const data = await FA.api.get('/api/online');
      render(data);
    } catch {
      /* 离线时保持上一次状态 */
    }
  }

  async function ping() {
    if (!FA.auth.isLoggedIn()) return;
    try {
      await FA.api.post('/api/ping', {});
      await refresh();
    } catch {
      /* 心跳失败不打扰用户 */
    }
  }

  function init() {
    if (state.initialized) {
      refresh();
      return;
    }
    state.initialized = true;
    refresh();
    state.timers.push(window.setInterval(refresh, 20000));
    state.timers.push(
      window.setInterval(() => {
        if (FA.auth.isLoggedIn()) ping();
      }, 30000),
    );
    state.abortController = new AbortController();
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.visibilityState === 'visible') refresh();
      },
      { signal: state.abortController.signal },
    );
    state.unsubscribeAuth = FA.auth.onChange(() => {
      refresh();
      if (FA.auth.isLoggedIn()) ping();
    });
  }

  function unmount() {
    state.timers.forEach((timer) => window.clearInterval(timer));
    state.timers = [];
    if (state.unsubscribeAuth) {
      state.unsubscribeAuth();
      state.unsubscribeAuth = null;
    }
    state.abortController?.abort();
    state.abortController = null;
    state.initialized = false;
  }

  FA.online = { init, unmount, refresh };
})();
