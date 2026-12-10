(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, avatar, closeDialog, openDialog, toast, timeAgo } = FA.ui;
  const $$ = (selector) => Array.from(document.querySelectorAll(selector));

  const state = {
    user: null,
    ready: false,
    notificationToken: 0,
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
      openProfile();
    });

    const myWorks = el('button', '', '我的作品');
    myWorks.type = 'button';
    myWorks.addEventListener('click', () => {
      menu.classList.remove('is-open');
      chip.setAttribute('aria-expanded', 'false');
      const target = /(^|\.)fanairi\.top$/i.test(window.location.hostname)
        ? 'https://community.fanairi.top/my-works'
        : '/community/my-works';
      window.location.href = target;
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
      openNotifications();
    });

    const admin = state.user.isAdmin ? el('button', '', '控制后台') : null;
    if (admin) {
      admin.type = 'button';
      admin.addEventListener('click', () => {
        menu.classList.remove('is-open');
        // 线上主站的后台已拆分到独立子域名；本地开发仍使用同源 /admin/
        const adminTarget = /(^|\.)fanairi\.top$/i.test(window.location.hostname)
          ? 'https://admin.fanairi.top/'
          : '/admin/';
        window.location.href = adminTarget;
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
      closeDialog($('#profileDialog'));
      closeDialog($('#passwordDialog'));
      closeDialog($('#emailDialog'));
      closeDialog($('#deleteAccountDialog'));
      closeDialog($('#notificationDialog'));
      state.notificationToken += 1;
      render();
      notify();
      toast('已退出登录，期待再见～', 'success');
    });

    menu.append(myWorks, notifications, settings);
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

  function updateAccount(user) {
    state.user = user;
    state.ready = true;
    render();
    notify();
    renderProfileSummary();
    refreshNotificationDot();
  }

  function renderProfileSummary() {
    const user = state.user;
    if (!user) return;
    const box = $('#profileAvatar');
    if (box) {
      box.textContent = '';
      box.appendChild(avatar(user));
    }
    const name = $('#profileName');
    const email = $('#profileEmailText');
    const username = $('#profileUsername');
    const badges = $('#profileBadges');
    if (name) name.textContent = user.displayName || '—';
    if (email) email.textContent = user.email || '未绑定邮箱';
    if (username) username.textContent = `@${user.username || '—'}`;
    if (badges) {
      badges.textContent = '';
      const entries = []
      if (user.isOwner) entries.push(['tag owner-tag', '站长']);
      else if (user.isAdmin) entries.push(['tag admin-tag', '管理员']);
      if (user.isSponsor) entries.push(['tag sponsor-tag', '赞助者']);
      if (user.isArtist) entries.push(['tag artist-tag', '画师']);
      entries.forEach(([className, label]) => badges.appendChild(el('span', className, label)));
      badges.hidden = entries.length === 0;
    }
  }

  const NOTIFICATION_STATUS = { pending: '审核中', approved: '已通过', rejected: '未通过' };
  const NOTIFICATION_SEEN_KEY = 'fanairi:notifications:seen';

  function notificationSignature(data) {
    if (typeof data?.signature === 'string') return data.signature;
    const works = (data?.works || []).map((item) => `${item.id}:${item.status}`);
    const postImages = (data?.postImages || []).map((item) => `${item.id}:${item.status}`);
    const likes = (data?.likes || []).map((item) => item.id);
    const comments = (data?.comments || []).map((item) => item.id);
    return [...works, ...postImages, ...likes, ...comments].join('|');
  }

  function notificationDotNode() {
    return state.notificationDot || document.querySelector('.menu-dot');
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

  function writeNotificationSeen(value) {
    try {
      window.localStorage.setItem(NOTIFICATION_SEEN_KEY, JSON.stringify(value));
    } catch {
      /* 隐私模式下忽略存储失败 */
    }
  }

  async function markNotificationsSeen(data) {
    if (!state.user) return;
    const signature = notificationSignature(data);
    const seen = { ...readNotificationSeen(), [state.user.id]: signature };
    writeNotificationSeen(seen);
    const dot = notificationDotNode();
    if (dot) dot.hidden = true;
    try {
      await FA.api.post('/api/notifications/seen', { signature });
    } catch {
      /* 本地记录仍然生效，服务端恢复后再同步 */
    }
  }

  async function refreshNotificationDot() {
    if (!state.user) {
      const dot = notificationDotNode();
      if (dot) dot.hidden = true;
      return;
    }
    const userId = state.user.id;
    try {
      const data = await FA.api.get('/api/notifications');
      if (!state.user || state.user.id !== userId) return;
      const signature = notificationSignature(data);
      const dot = notificationDotNode();
      if (!dot) return;
      if (typeof data?.unread === 'boolean') {
        dot.hidden = !data.unread;
        return;
      }
      const seen = readNotificationSeen();
      dot.hidden = !signature || seen[userId] === signature;
    } catch {
      /* 通知拉取失败时保持当前圆点状态 */
    }
  }

  function notificationTargetUrl(raw) {
    let target;
    try {
      target = new URL(raw, window.location.origin);
    } catch {
      return null;
    }
    // 通知里的帖子 / 插画链接是社区站内路径；从主站或「世界」小屋点击时，
    // 必须补上社区域名，否则会被跳到当前站的 404 页面。
    const communityPath = target.pathname.replace(/^\/community(?=\/|$)/, '') || '/';
    if (communityPath === '/posts' || communityPath === '/illustrations') {
      const suffix = `${target.search}${target.hash}`;
      return new URL(
        /(^|\.)fanairi\.top$/i.test(window.location.hostname)
          ? `https://community.fanairi.top${communityPath}${suffix}`
          : `/community${communityPath}${suffix}`,
        window.location.origin,
      );
    }
    return target;
  }

  function currentNotificationPath() {
    return window.location.pathname.replace(/^\/community(?=\/|$)/, '') || '/';
  }

  function openNotificationTarget(item) {
    const url = item?.url;
    if (!url) return;
    closeDialog($('#notificationDialog'));
    const target = notificationTargetUrl(url);
    if (!target) return;
    const kind = String(item.type || '').replace(/-like$/, '');
    const targetPath = target.pathname.replace(/^\/community(?=\/|$)/, '');
    if (target.origin === window.location.origin && targetPath === currentNotificationPath()) {
      if (kind === 'post' || kind === 'post-image') {
        const id = target.searchParams.get('post');
        if (id && FA.posts?.openPostById) {
          FA.posts.openPostById(id);
          return;
        }
      }
      if (kind === 'work') {
        const id = target.searchParams.get('work');
        if (id && FA.works?.openWorkById) {
          FA.works.openWorkById(id);
          return;
        }
      }
    }
    if (FA.router?.navigate) FA.router.navigate(target.href);
    else window.location.href = target.href;
  }

  function makeNotificationButton(item, className) {
    const button = el('button', `notification-item ${className}`);
    button.type = 'button';
    button.addEventListener('click', () => openNotificationTarget(item));
    return button;
  }

  function notificationTime(item) {
    return Date.parse(item?.createdAt || item?.likedAt || '') || 0;
  }

  function newestFirst(items) {
    return [...items].sort((a, b) => notificationTime(b) - notificationTime(a));
  }

  function createNotificationSection(title, items = []) {
    const section = el('section', 'notification-section');
    section.dataset.latest = String(Math.max(0, ...items.map(notificationTime)));
    const toggle = el('button', 'notification-section-title', title);
    toggle.type = 'button';
    toggle.setAttribute('aria-expanded', 'true');
    const body = el('div', 'notification-section-body');
    toggle.addEventListener('click', () => {
      const collapsed = !body.classList.contains('is-collapsed');
      body.classList.toggle('is-collapsed', collapsed);
      toggle.setAttribute('aria-expanded', String(!collapsed));
    });
    section.append(toggle, body);
    return { section, body };
  }

  function renderNotifications(data) {
    const mount = $('#notificationMount');
    if (!mount) return;
    mount.textContent = '';
    const works = newestFirst(Array.isArray(data?.works) ? data.works : []);
    const postImages = newestFirst(Array.isArray(data?.postImages) ? data.postImages : []);
    const comments = newestFirst(Array.isArray(data?.comments) ? data.comments : []);
    const likes = newestFirst(Array.isArray(data?.likes) ? data.likes : []);
    const summary = $('#notificationSummary');
    if (summary) {
      summary.textContent = `${likes.length}个点赞，${comments.length}个评论，${
        works.length + postImages.length
      }条审核通知`;
    }
    if (!works.length && !postImages.length && !comments.length && !likes.length) {
      const empty = el('div', 'notification-empty');
      empty.appendChild(el('strong', '', '暂时没有新消息'));
      mount.appendChild(empty);
      return;
    }

    if (works.length) {
      const { section, body } = createNotificationSection('作品审核状态', works);
      works.forEach((work) => {
        const item = { ...work, type: 'work' };
        const button = makeNotificationButton(item, 'notification-work');
        const head = el('span', 'notification-item-head');
        head.appendChild(
          el(
            'span',
            `notification-status is-${work.status}`,
            NOTIFICATION_STATUS[work.status] || work.status,
          ),
        );
        head.appendChild(el('strong', 'notification-title', work.title));
        head.appendChild(el('time', '', timeAgo(work.createdAt)));
        button.appendChild(head);
        const note =
          work.status === 'approved'
            ? '你的插画已通过审核并公开展示'
            : work.status === 'rejected'
              ? '你的插画未通过审核，可以删除后重新投稿'
              : '你的插画正在等待审核';
        button.appendChild(el('span', 'notification-note', note));
        if (work.status === 'rejected' && work.rejectionReason) {
          button.appendChild(
            el('span', 'notification-reason', `拒绝原因：${work.rejectionReason}`),
          );
        }
        body.appendChild(button);
      });
      mount.appendChild(section);
    }

    if (postImages.length) {
      const { section, body } = createNotificationSection('帖子图片审核状态', postImages);
      postImages.forEach((image) => {
        const item = { ...image, type: 'post-image' };
        const button = makeNotificationButton(item, 'notification-work');
        const head = el('span', 'notification-item-head');
        head.appendChild(
          el(
            'span',
            `notification-status is-${image.status}`,
            NOTIFICATION_STATUS[image.status] || image.status,
          ),
        );
        head.appendChild(el('strong', 'notification-title', image.title || '帖子图片'));
        head.appendChild(el('time', '', timeAgo(image.createdAt)));
        button.appendChild(head);
        const note =
          image.status === 'approved'
            ? '你的帖子图片已通过审核'
            : image.status === 'rejected'
              ? '你的帖子图片未通过审核'
              : '你的帖子图片正在等待管理审核';
        button.appendChild(el('span', 'notification-note', note));
        if (image.status === 'rejected' && image.rejectionReason) {
          button.appendChild(
            el('span', 'notification-reason', `拒绝原因：${image.rejectionReason}`),
          );
        }
        body.appendChild(button);
      });
      mount.appendChild(section);
    }

    if (likes.length) {
      const { section, body } = createNotificationSection('最新点赞', likes);
      likes.forEach((like) => {
        const button = makeNotificationButton(like, 'notification-like');
        const head = el('span', 'notification-item-head');
        const isPost = like.type === 'post-like';
        head.appendChild(el('span', `notification-type is-${isPost ? 'post' : 'work'}`, '点赞'));
        if (like.author) {
          const author = el('span', 'notification-author');
          author.appendChild(avatar(like.author, 'avatar-xs'));
          author.appendChild(el('strong', '', like.author.displayName || '匿名'));
          head.appendChild(author);
        }
        button.appendChild(head);
        button.appendChild(
          el(
            'span',
            'notification-note',
            `赞了你的${isPost ? '帖子' : '插画'}「${like.targetTitle || '内容'}」`,
          ),
        );
        const likeTimeSource = like.createdAt || like.likedAt || like.author?.likedAt;
        const likeTime = likeTimeSource ? timeAgo(likeTimeSource) : '';
        if (likeTime) {
          const timeNode = el('time', 'notification-like-time', likeTime);
          timeNode.title = likeTimeSource;
          button.appendChild(timeNode);
        }
        body.appendChild(button);
      });
      mount.appendChild(section);
    }

    if (comments.length) {
      const { section, body } = createNotificationSection('最新评论', comments);
      comments.forEach((comment) => {
        const button = makeNotificationButton(comment, 'notification-comment');
        const head = el('span', 'notification-item-head');
        head.appendChild(
          el('span', `notification-type is-${comment.type}`, comment.type === 'post' ? '帖子' : '插画'),
        );
        if (comment.author) {
          const author = el('span', 'notification-author');
          author.appendChild(avatar(comment.author, 'avatar-xs'));
          author.appendChild(el('strong', '', comment.author.displayName || '匿名'));
          head.appendChild(author);
        }
        head.appendChild(el('time', '', timeAgo(comment.createdAt)));
        button.appendChild(head);
        button.appendChild(
          el('span', 'notification-note', `评论了「${comment.targetTitle || '内容'}」`),
        );
        const commentBody = el('span', 'notification-body');
        if (FA.reactions) FA.reactions.renderInto(commentBody, comment.body);
        else commentBody.textContent = comment.body;
        button.appendChild(commentBody);
        body.appendChild(button);
      });
      mount.appendChild(section);
    }

    const orderedSections = [...mount.querySelectorAll('.notification-section')].sort(
      (a, b) => Number(b.dataset.latest || 0) - Number(a.dataset.latest || 0),
    );
    orderedSections.forEach((section) => mount.appendChild(section));
  }

  async function openNotifications() {
    if (!state.user) {
      openAuth('login');
      return;
    }
    const dialog = $('#notificationDialog');
    const mount = $('#notificationMount');
    if (!dialog || !mount) return;
    const summary = $('#notificationSummary');
    if (summary) summary.textContent = '正在加载消息…';
    mount.textContent = '';
    mount.appendChild(el('p', 'notification-loading', '正在加载消息…'));
    openDialog(dialog);
    const token = ++state.notificationToken;
    try {
      const data = await FA.api.get('/api/notifications');
      if (token !== state.notificationToken || !state.user) return;
      renderNotifications(data);
      await markNotificationsSeen(data);
    } catch (error) {
      if (token !== state.notificationToken) return;
      if (summary) summary.textContent = '消息加载失败';
      mount.textContent = '';
      const failed = el('div', 'notification-empty is-error');
      failed.appendChild(el('strong', '', error.message || '消息加载失败'));
      mount.appendChild(failed);
    }
  }

  function openProfile() {
    if (!state.user) {
      openAuth('login');
      return;
    }
    const dialog = $('#profileDialog');
    if (!dialog) return;
    renderProfileSummary();
    const nameForm = $('#profileNameForm');
    const bioForm = $('#profileBioForm');
    const emailForm = $('#profileEmailForm');
    const passwordForm = $('#profilePasswordForm');
    const deleteForm = $('#profileDeleteForm');
    if (nameForm?.elements.displayName) nameForm.elements.displayName.value = state.user.displayName || '';
    if (bioForm?.elements.bio) bioForm.elements.bio.value = state.user.bio || '';
    if (emailForm) emailForm.reset();
    if (passwordForm) passwordForm.reset();
    if (deleteForm) deleteForm.reset();
    resetEmailDialog();
    resetDeleteAccountDialog();
    dialog.querySelectorAll('[data-error]').forEach((node) => {
      node.hidden = true;
      node.textContent = '';
    });
    openDialog(dialog);
  }

  function resetEmailDialog() {
    const verifyForm = $('#profileEmailVerifyForm');
    const emailForm = $('#profileEmailForm');
    if (verifyForm) {
      verifyForm.reset();
      verifyForm.hidden = false;
      const current = verifyForm.elements.email;
      const currentText = $('#profileEmailCurrentText');
      if (current) current.value = state.user?.email || '';
      if (currentText) currentText.textContent = state.user?.email || '未绑定邮箱';
    }
    if (emailForm) {
      emailForm.reset();
      emailForm.hidden = true;
    }
  }

  function resetDeleteAccountDialog() {
    const form = $('#profileDeleteForm');
    const email = state.user?.email || '';
    const emailField = $('#profileDeleteEmail');
    const emailText = $('#profileDeleteEmailText');
    if (form) form.reset();
    if (emailField) emailField.value = email;
    if (emailText) emailText.textContent = email || '未绑定邮箱';
    const error = form?.querySelector('[data-error]');
    if (error) {
      error.hidden = true;
      error.textContent = '';
    }
  }

  async function postProfile(form, path, payload, message) {
    setLoading(form, true, '保存中…');
    try {
      const data = await FA.api.post(path, payload);
      if (data && data.user) updateAccount(data.user);
      toast(message, 'success');
      return true;
    } catch (error) {
      showError(form, error.message || '保存失败，请稍后再试');
      return false;
    } finally {
      setLoading(form, false);
    }
  }

  async function uploadAvatarFile(file, input) {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
      toast('头像仅支持 PNG / JPEG / WebP / GIF', 'error');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast('头像不能超过 8MB', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const data = await FA.api.post('/api/auth/profile/avatar', { image: String(reader.result || '') });
        if (data && data.user) updateAccount(data.user);
        toast('头像已更新', 'success');
      } catch (error) {
        toast(error.message || '头像上传失败', 'error');
      } finally {
        if (input) input.value = '';
      }
    };
    reader.onerror = () => toast('读取头像失败', 'error');
    reader.readAsDataURL(file);
  }

  function setTab(tab) {
    const dialog = $('#authDialog');
    if (!dialog) return;
    const current = tab === 'register' ? 'register' : 'login';
    dialog.querySelectorAll('[data-auth-tab]').forEach((button) => {
      const active = button.dataset.authTab === current;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    });
    const loginForm = $('#loginForm');
    const registerForm = $('#registerForm');
    if (loginForm) loginForm.hidden = current !== 'login';
    if (registerForm) registerForm.hidden = current !== 'register';
    dialog.querySelectorAll('[data-error]').forEach((node) => {
      node.hidden = true;
      node.textContent = '';
    });
    const form = current === 'register' ? registerForm : loginForm;
    window.setTimeout(() => form?.querySelector('input')?.focus(), 60);
  }

  function openResetDialog() {
    const dialog = $('#resetDialog');
    if (!dialog) return;
    const form = $('#resetForm');
    form?.reset();
    form?.querySelectorAll('[data-error]').forEach((node) => {
      node.hidden = true;
      node.textContent = '';
    });
    closeDialog($('#authDialog'));
    openDialog(dialog);
    window.setTimeout(() => form?.querySelector('input')?.focus(), 60);
  }

  function openAuth(tab = 'login') {
    if (tab === 'reset') {
      openResetDialog();
      return;
    }
    const dialog = $('#authDialog');
    if (!dialog) return;
    setTab(tab);
    openDialog(dialog);
  }

  function showError(form, message) {
    const node = form.querySelector('[data-error]');
    if (!node) return;
    node.textContent = message;
    node.hidden = false;
  }

  function isEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  async function requestEmailCode(button) {
    const form = button.closest('form');
    if (!form) return;
    const purpose = button.dataset.emailCode;
    const email = String(form.elements.email?.value || '').trim();
    if (!isEmail(email)) {
      showError(form, '请填写有效的邮箱地址');
      return;
    }
    const label = button.textContent;
    button.disabled = true;
    button.textContent = '发送中…';
    try {
      const data = await FA.api.post('/api/auth/email-code', { email, purpose });
      if (data && data.devCode && form.elements.code) {
        form.elements.code.value = data.devCode;
        toast('开发模式验证码已自动填入', 'info');
      } else {
        const sentTo =
          purpose === 'change-email-old' ||
          purpose === 'change-password' ||
          purpose === 'delete-account'
            ? '当前邮箱'
            : '新邮箱';
        toast(
          purpose === 'reset'
            ? '如果该邮箱已注册，验证码已发送'
            : `验证码已发送到${sentTo}，请查收邮件`,
          'success',
        );
      }
    } catch (error) {
      showError(form, error.message || '验证码发送失败，请稍后再试');
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  }

  function setLoading(form, loading, label) {
    const button = form.querySelector('button[type="submit"]');
    if (!button) return;
    if (loading) {
      button.dataset.label = button.textContent;
      button.textContent = label || '请稍候…';
      button.disabled = true;
    } else {
      button.textContent = button.dataset.label || button.textContent;
      button.disabled = false;
    }
  }

  async function submitAuth(form, path, payload, successMessage, loadingLabel) {
    setLoading(form, true, loadingLabel);
    try {
      const data = await FA.api.post(path, payload);
      state.user = data.user;
      state.ready = true;
      render();
      notify();
      refreshNotificationDot();
      closeDialog($('#authDialog'));
      form.reset();
      toast(successMessage, 'success');
      return true;
    } catch (error) {
      showError(form, error.message || '操作失败，请稍后再试');
      return false;
    } finally {
      setLoading(form, false);
    }
  }

  function requireUser(message = '请先登录后再操作') {
    if (state.user) return true;
    toast(message, 'error');
    openAuth('login');
    return false;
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

  function init() {
    const dialog = $('#authDialog');
    dialog?.querySelectorAll('[data-auth-tab]').forEach((button) => {
      button.addEventListener('click', () => setTab(button.dataset.authTab));
    });
    dialog?.querySelector('[data-reset-open]')?.addEventListener('click', openResetDialog);

    const loginForm = $('#loginForm');
    loginForm?.addEventListener('submit', (event) => {
      event.preventDefault();
      const data = new FormData(loginForm);
      const username = String(data.get('username') || '').trim();
      const password = String(data.get('password') || '');
      if (!username || !password) {
        showError(loginForm, '请填写用户名 / 邮箱和密码');
        return;
      }
      submitAuth(loginForm, '/api/auth/login', { username, password }, '登录成功，欢迎回来！', '登录中…');
    });

    const registerForm = $('#registerForm');
    registerForm?.addEventListener('submit', (event) => {
      event.preventDefault();
      const data = new FormData(registerForm);
      const username = String(data.get('username') || '').trim();
      const displayName = String(data.get('displayName') || '').trim();
      const email = String(data.get('email') || '').trim();
      const code = String(data.get('code') || '').trim();
      const password = String(data.get('password') || '');
      const confirmPassword = String(data.get('confirmPassword') || '');
      if (!/^[A-Za-z0-9]{3,20}$/.test(username)) {
        showError(registerForm, '用户名需为 3–20 位英文或数字');
        return;
      }
      const nickLength = [...displayName].length;
      if (nickLength < 2 || nickLength > 10) {
        showError(registerForm, '昵称需为 2–10 个字');
        return;
      }
      if (!isEmail(email)) {
        showError(registerForm, '请填写有效的邮箱地址');
        return;
      }
      if (!/^\d{6}$/.test(code)) {
        showError(registerForm, '请输入 6 位邮箱验证码');
        return;
      }
      if (password.length < 8) {
        showError(registerForm, '密码至少需要 8 位');
        return;
      }
      if (password !== confirmPassword) {
        showError(registerForm, '两次输入的密码不一致');
        return;
      }
      submitAuth(
        registerForm,
        '/api/auth/register',
        { username, displayName, email, code, password, confirmPassword },
        '注册成功，欢迎加入FanAiri！',
        '注册中…',
      );
    });

    const resetForm = $('#resetForm');
    resetForm?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const data = new FormData(resetForm);
      const email = String(data.get('email') || '').trim();
      const code = String(data.get('code') || '').trim();
      const password = String(data.get('password') || '');
      const confirmPassword = String(data.get('confirmPassword') || '');
      if (!isEmail(email)) {
        showError(resetForm, '请填写有效的邮箱地址');
        return;
      }
      if (!/^\d{6}$/.test(code)) {
        showError(resetForm, '请输入 6 位邮箱验证码');
        return;
      }
      if (password.length < 8) {
        showError(resetForm, '新密码至少需要 8 位');
        return;
      }
      if (password !== confirmPassword) {
        showError(resetForm, '两次输入的密码不一致');
        return;
      }
      setLoading(resetForm, true, '重置中…');
      try {
        await FA.api.post('/api/auth/reset-password', {
          email,
          code,
          password,
          confirmPassword,
        });
        resetForm.reset();
        state.user = null;
        state.ready = true;
        render();
        notify();
        closeDialog($('#resetDialog'));
        openAuth('login');
        toast('密码已重置，请使用新密码登录', 'success');
      } catch (error) {
        showError(resetForm, error.message || '密码重置失败，请稍后再试');
      } finally {
        setLoading(resetForm, false);
      }
    });

    dialog?.querySelectorAll('[data-email-code]').forEach((button) => {
      button.addEventListener('click', () => requestEmailCode(button));
    });
    $('#resetDialog')?.querySelectorAll('[data-email-code]').forEach((button) => {
      button.addEventListener('click', () => requestEmailCode(button));
    });

    const profileDialog = $('#profileDialog');
    const nameForm = $('#profileNameForm');
    const bioForm = $('#profileBioForm');
    const passwordForm = $('#profilePasswordForm');
    const emailForm = $('#profileEmailForm');
    const emailVerifyForm = $('#profileEmailVerifyForm');
    const deleteForm = $('#profileDeleteForm');
    $('#emailDialog')?.querySelectorAll('[data-email-code]').forEach((button) => {
      button.addEventListener('click', () => requestEmailCode(button));
    });
    $('#passwordDialog')?.querySelectorAll('[data-email-code]').forEach((button) => {
      button.addEventListener('click', () => requestEmailCode(button));
    });
    $('#deleteAccountDialog')?.querySelectorAll('[data-email-code]').forEach((button) => {
      button.addEventListener('click', () => requestEmailCode(button));
    });

    $('#profilePasswordTrigger')?.addEventListener('click', () => {
      passwordForm?.reset();
      passwordForm?.querySelector('[data-error]')?.setAttribute('hidden', '');
      const email = state.user?.email || '';
      const emailField = passwordForm?.elements.email;
      const emailText = $('#profilePasswordEmailText');
      if (emailField) emailField.value = email;
      if (emailText) emailText.textContent = email || '未绑定邮箱';
      openDialog($('#passwordDialog'));
    });

    $('#profileEmailTrigger')?.addEventListener('click', () => {
      resetEmailDialog();
      openDialog($('#emailDialog'));
    });

    $('#profileDeleteTrigger')?.addEventListener('click', () => {
      if (state.user?.isOwner) {
        toast('站长账号不能删除', 'error');
        return;
      }
      if (!state.user?.email) {
        toast('当前账号还没有绑定邮箱，无法删除账号', 'error');
        return;
      }
      resetDeleteAccountDialog();
      openDialog($('#deleteAccountDialog'));
    });

    nameForm?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const displayName = String(nameForm.elements.displayName.value || '').trim();
      const length = [...displayName].length;
      if (length < 2 || length > 10) {
        showError(nameForm, '昵称需为 2–10 个字');
        return;
      }
      const ok = await postProfile(nameForm, '/api/auth/profile/display-name', { displayName }, '昵称已更新');
      if (ok) nameForm.elements.displayName.value = state.user.displayName;
    });

    bioForm?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const bio = String(bioForm.elements.bio.value || '').trim();
      if ([...bio].length > 200) {
        showError(bioForm, '简介不能超过 200 个字');
        return;
      }
      const ok = await postProfile(bioForm, '/api/auth/profile/bio', { bio }, '简介已更新');
      if (ok) bioForm.elements.bio.value = state.user.bio || '';
    });

    passwordForm?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const code = String(passwordForm.elements.code.value || '').trim();
      const password = String(passwordForm.elements.password.value || '');
      const confirmPassword = String(passwordForm.elements.confirmPassword.value || '');
      if (!state.user?.email) {
        showError(passwordForm, '当前账号还没有绑定邮箱，无法修改密码');
        return;
      }
      if (!/^\d{6}$/.test(code)) {
        showError(passwordForm, '请输入 6 位邮箱验证码');
        return;
      }
      if (password.length < 8) {
        showError(passwordForm, '新密码至少需要 8 位');
        return;
      }
      if (password !== confirmPassword) {
        showError(passwordForm, '两次输入的新密码不一致');
        return;
      }
      const ok = await postProfile(
        passwordForm,
        '/api/auth/profile/password',
        { code, password, confirmPassword },
        '密码已修改',
      );
      if (ok) {
        passwordForm.reset();
        closeDialog($('#passwordDialog'));
      }
    });

    emailVerifyForm?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const code = String(emailVerifyForm.elements.code.value || '').trim();
      if (!/^\d{6}$/.test(code)) {
        showError(emailVerifyForm, '请输入 6 位当前邮箱验证码');
        return;
      }
      setLoading(emailVerifyForm, true, '验证中…');
      try {
        const data = await FA.api.post('/api/auth/profile/email/verify-current', { code });
        if (emailForm) {
          emailForm.elements.proof.value = data.proof || '';
          emailForm.hidden = false;
          emailVerifyForm.hidden = true;
          emailForm.elements.email.focus();
        }
        toast('当前邮箱验证成功，请填写新邮箱', 'success');
      } catch (error) {
        showError(emailVerifyForm, error.message || '当前邮箱验证失败');
      } finally {
        setLoading(emailVerifyForm, false);
      }
    });

    emailForm?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const email = String(emailForm.elements.email.value || '').trim();
      const code = String(emailForm.elements.code.value || '').trim();
      const proof = String(emailForm.elements.proof.value || '').trim();
      if (!isEmail(email)) {
        showError(emailForm, '请填写有效的邮箱地址');
        return;
      }
      if (!/^\d{6}$/.test(code)) {
        showError(emailForm, '请输入 6 位新邮箱验证码');
        return;
      }
      if (!proof) {
        showError(emailForm, '请先验证当前邮箱');
        return;
      }
      const ok = await postProfile(emailForm, '/api/auth/profile/email', { email, code, proof }, '邮箱已更新');
      if (ok) {
        emailForm.reset();
        resetEmailDialog();
        closeDialog($('#emailDialog'));
        renderProfileSummary();
      }
    });

    deleteForm?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const password = String(deleteForm.elements.password.value || '');
      const code = String(deleteForm.elements.code.value || '').trim();
      if (!state.user?.email) {
        showError(deleteForm, '当前账号还没有绑定邮箱，无法删除账号');
        return;
      }
      if (!password) {
        showError(deleteForm, '请输入当前密码');
        deleteForm.elements.password.focus();
        return;
      }
      if (!/^\d{6}$/.test(code)) {
        showError(deleteForm, '请输入 6 位邮箱验证码');
        deleteForm.elements.code.focus();
        return;
      }
      setLoading(deleteForm, true, '删除中…');
      try {
        await FA.api.post('/api/auth/profile/delete-account', { password, code });
        state.user = null;
        state.notificationToken += 1;
        closeDialog($('#deleteAccountDialog'));
        closeDialog($('#profileDialog'));
        closeDialog($('#passwordDialog'));
        closeDialog($('#emailDialog'));
        closeDialog($('#notificationDialog'));
        deleteForm.reset();
        render();
        notify();
        toast('账号已删除，期待以后再见～', 'success');
      } catch (error) {
        showError(deleteForm, error.message || '删除账号失败，请稍后再试');
      } finally {
        setLoading(deleteForm, false);
      }
    });

    [profileDialog, $('#passwordDialog'), $('#emailDialog'), $('#deleteAccountDialog')].forEach((root) => {
      root?.querySelectorAll('.profile-form').forEach((form) => {
        form.addEventListener('input', () => {
          const node = form.querySelector('[data-error]');
          if (node) node.hidden = true;
        });
      });
    });

    $('#profileAvatarInput')?.addEventListener('change', (event) => {
      const file = event.target.files && event.target.files[0];
      uploadAvatarFile(file, event.target);
    });

    [loginForm, registerForm, resetForm].forEach((form) => {
      form?.addEventListener('input', () => {
        const node = form.querySelector('[data-error]');
        if (node) node.hidden = true;
      });
    });

    document.addEventListener('click', (event) => {
      if (!event.target.closest('.user-menu-wrap')) {
        $$('.user-menu.is-open').forEach((menu) => menu.classList.remove('is-open'));
        $$('.user-chip[aria-expanded="true"]').forEach((chip) => chip.setAttribute('aria-expanded', 'false'));
      }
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
    requireUser,
    onChange,
    getUser,
    openAuth,
    openProfile,
    isLoggedIn: () => Boolean(state.user),
  };

})();
