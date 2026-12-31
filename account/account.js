(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, avatar, toast, confirmAction, openDialog, closeDialog } = FA.ui;
  const page = document.body.dataset.accountPage || '';
  const production = /(^|\.)fanairi\.top$/i.test(window.location.hostname);
  const params = new URLSearchParams(window.location.search);

  const accountUrl = (path = '/login') => (production ? `https://account.fanairi.top/account${path}` : `/account${path}`);
  const profileUrl = (username) => accountUrl(`/${encodeURIComponent(username || '')}`);
  const loginUrl = () => {
    const next = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    return `${accountUrl('/login')}?next=${encodeURIComponent(next)}`;
  };

  function redirect(url) {
    window.location.href = url;
  }

  function nextTarget() {
    const raw = params.get('next');
    if (!raw) return '';
    try {
      const target = new URL(raw, window.location.origin);
      const host = target.hostname;
      const allowed =
        target.origin === window.location.origin ||
        host === 'fanairi.top' ||
        host.endsWith('.fanairi.top') ||
        host === 'localhost' ||
        host === '127.0.0.1';
      return allowed ? target.href : '';
    } catch {
      return '';
    }
  }

  function nextSuffix() {
    const raw = params.get('next');
    return raw ? `?next=${encodeURIComponent(raw)}` : '';
  }

  function fallbackLanding() {
    return production ? 'https://fanairi.top/' : '/nav';
  }

  function authPageTarget(url) {
    try {
      const target = new URL(url, window.location.origin);
      const pathname = target.pathname.replace(/\/+$/, '');
      return /\/(?:account\/)?(?:login|signup|recover|reset)$/.test(pathname) ? '' : target.href;
    } catch {
      return '';
    }
  }

  function referrerTarget() {
    if (!document.referrer) return '';
    try {
      const target = new URL(document.referrer);
      const host = target.hostname;
      const allowed =
        target.origin === window.location.origin ||
        host === 'fanairi.top' ||
        host.endsWith('.fanairi.top') ||
        host === 'localhost' ||
        host === '127.0.0.1';
      return allowed ? authPageTarget(target.href) : '';
    } catch {
      return '';
    }
  }

  function returnTarget() {
    return authPageTarget(nextTarget()) || referrerTarget() || fallbackLanding();
  }

  function userAwareTarget(user) {
    const target = returnTarget();
    if (!target || !user?.username) return target;
    try {
      const url = new URL(target, window.location.origin);
      const pathname = url.pathname.replace(/\/+$/, '');
      const accountHost = url.hostname === 'account.fanairi.top';
      const accountMatch = /^\/account\/([^/]+)$/.exec(pathname);
      const hostMatch = accountHost ? /^\/([^/]+)$/.exec(pathname) : null;
      const match = accountMatch || hostMatch;
      if (!match) return target;
      let segment = match[1];
      try {
        segment = decodeURIComponent(segment);
      } catch {
        /* 保留原始路径段 */
      }
      const reserved = new Set(['login', 'signup', 'recover', 'reset']);
      if (reserved.has(segment.toLowerCase())) return target;
      if (segment.toLowerCase() !== String(user.username).toLowerCase()) {
        return profileUrl(user.username);
      }
    } catch {
      /* 解析失败时使用原始目标 */
    }
    return target;
  }

  function showError(form, message) {
    const node = form?.querySelector('[data-error]');
    if (!node) return;
    node.textContent = message || '';
    node.hidden = !message;
  }

  function clearErrors(root = document) {
    root.querySelectorAll('[data-error]').forEach((node) => {
      node.hidden = true;
      node.textContent = '';
    });
  }

  function setLoading(form, loading, label) {
    const button = form?.querySelector('button[type="submit"]');
    if (!button) return;
    if (loading) {
      button.dataset.label = button.textContent;
      button.textContent = label || '处理中…';
      button.disabled = true;
    } else {
      button.textContent = button.dataset.label || button.textContent;
      button.disabled = false;
    }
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
      if (data?.devCode && form.elements.code) {
        form.elements.code.value = data.devCode;
        toast('开发模式验证码已自动填入', 'info');
      } else {
        const current =
          purpose === 'change-email-old' || purpose === 'change-password' || purpose === 'delete-account';
        toast(current ? '验证码已发送到当前邮箱' : '验证码已发送到新邮箱', 'success');
      }
    } catch (error) {
      showError(form, error.message || '验证码发送失败');
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  }

  async function login(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const username = String(form.elements.username.value || '').trim();
    const password = String(form.elements.password.value || '');
    if (!username || !password) {
      showError(form, '请填写用户名 / 邮箱和密码');
      return;
    }
    setLoading(form, true, '登录中…');
    try {
      const data = await FA.api.post('/api/auth/login', { username, password });
      if (!data?.user) throw new Error('登录失败');
      await FA.auth.update(data.user);
      toast('登录成功，欢迎回来！', 'success');
      redirect(userAwareTarget(data.user));
    } catch (error) {
      showError(form, error.message || '登录失败');
    } finally {
      setLoading(form, false);
    }
  }

  async function signup(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const username = String(form.elements.username.value || '').trim();
    const displayName = String(form.elements.displayName.value || '').trim();
    const email = String(form.elements.email.value || '').trim();
    const code = String(form.elements.code.value || '').trim();
    const password = String(form.elements.password.value || '');
    const confirmPassword = String(form.elements.confirmPassword.value || '');
    if (!/^[A-Za-z0-9]{3,20}$/.test(username)) return showError(form, '用户名需为 3–20 位英文或数字');
    if ([...displayName].length < 2 || [...displayName].length > 10) return showError(form, '昵称需为 2–10 个字');
    if (!isEmail(email)) return showError(form, '请填写有效的邮箱地址');
    if (!/^\d{6}$/.test(code)) return showError(form, '请输入 6 位邮箱验证码');
    if (password.length < 8) return showError(form, '密码至少需要 8 位');
    if (password !== confirmPassword) return showError(form, '两次输入的密码不一致');
    setLoading(form, true, '注册中…');
    try {
      const data = await FA.api.post('/api/auth/register', {
        username,
        displayName,
        email,
        code,
        password,
        confirmPassword,
      });
      if (!data?.user) throw new Error('注册失败');
      await FA.auth.update(data.user);
      toast('注册成功，欢迎加入 FanAiri！', 'success');
      redirect(userAwareTarget(data.user));
    } catch (error) {
      showError(form, error.message || '注册失败');
    } finally {
      setLoading(form, false);
    }
  }

  async function resetPassword(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const email = String(form.elements.email.value || '').trim();
    const code = String(form.elements.code.value || '').trim();
    const password = String(form.elements.password.value || '');
    const confirmPassword = String(form.elements.confirmPassword.value || '');
    if (!isEmail(email)) return showError(form, '请填写有效的邮箱地址');
    if (!/^\d{6}$/.test(code)) return showError(form, '请输入 6 位邮箱验证码');
    if (password.length < 8) return showError(form, '新密码至少需要 8 位');
    if (password !== confirmPassword) return showError(form, '两次输入的新密码不一致');
    setLoading(form, true, '重置中…');
    try {
      await FA.api.post('/api/auth/reset-password', { email, code, password, confirmPassword });
      toast('密码已重置，请使用新密码登录', 'success');
      form.reset();
      redirect(`${accountUrl('/login')}${nextSuffix()}`);
    } catch (error) {
      showError(form, error.message || '密码重置失败');
    } finally {
      setLoading(form, false);
    }
  }


  function usernameFromPath() {
    const parts = window.location.pathname.split('/').filter(Boolean);
    const index = parts[0] === 'account' ? 1 : 0;
    const value = parts[index] || '';
    if (!value || value === 'login' || value === 'signup' || value === 'recover' || value === 'reset') return '';
    try {
      return decodeURIComponent(value);
    } catch {
      return value;
    }
  }

  function badgeEntries(user) {
    const entries = [];
    if (user.isOwner) entries.push(['tag owner-tag', '站长']);
    else if (user.isAdmin) entries.push(['tag admin-tag', '管理员']);
    if (user.isTestAccount) entries.push(['tag test-tag', '测试账号']);
    if (user.isSponsor) entries.push(['tag sponsor-tag', '赞助者']);
    return entries;
  }

  function syncMailNotifications(enabled) {
    const toggle = $('#accountMailNotificationsToggle');
    if (toggle) toggle.checked = Boolean(enabled);
    const stateLabel = $('#accountMailNotificationsState');
    if (stateLabel) stateLabel.textContent = enabled ? '已开启' : '已关闭';
  }

  function fillProfile(user) {
    if (!user) return;
    ['#accountSidebarAvatar', '#accountProfileAvatar'].forEach((selector) => {
      const box = $(selector);
      if (!box) return;
      box.textContent = '';
      box.appendChild(avatar(user));
    });
    const sidebarName = $('#accountSidebarName');
    const sidebarUsername = $('#accountSidebarUsername');
    const profileUsername = $('#accountProfileUsername');
    if (sidebarName) sidebarName.textContent = user.displayName || '—';
    if (sidebarUsername) sidebarUsername.textContent = `@${user.username || '—'}`;
    if (profileUsername) profileUsername.textContent = `@${user.username || '—'}`;

    const badges = $('#accountProfileBadges');
    if (badges) {
      badges.textContent = '';
      const entries = badgeEntries(user);
      entries.forEach(([className, label]) => badges.appendChild(el('span', className, label)));
      badges.hidden = entries.length === 0;
    }

    const nameForm = $('#accountNameForm');
    if (nameForm?.elements.displayName) nameForm.elements.displayName.value = user.displayName || '';
    const bioForm = $('#accountBioForm');
    if (bioForm?.elements.bio) bioForm.elements.bio.value = user.bio || '';
    syncMailNotifications(user.mailNotifications !== false);

    const emailText = $('#accountCurrentEmailText');
    if (emailText) emailText.textContent = user.email || '未绑定邮箱';
    const passwordEmail = $('#accountPasswordEmailText');
    if (passwordEmail) passwordEmail.textContent = user.email || '未绑定邮箱';
    const emailDialogCurrent = $('#accountEmailDialogCurrent');
    if (emailDialogCurrent) emailDialogCurrent.textContent = user.email || '未绑定邮箱';
    const passwordDialogEmail = $('#accountPasswordDialogEmail');
    if (passwordDialogEmail) passwordDialogEmail.textContent = user.email || '未绑定邮箱';
    ['#accountEmailVerifyForm', '#accountPasswordForm', '#accountDeleteForm'].forEach((selector) => {
      const form = $(selector);
      if (form?.elements.email) form.elements.email.value = user.email || '';
    });
    resetEmailDialog(user.email);
  }

  function resetEmailDialog(email = FA.auth.getUser()?.email) {
    const verifyStep = $('#accountEmailVerifyStep');
    if (verifyStep) verifyStep.hidden = false;
    const verifyForm = $('#accountEmailVerifyForm');
    if (verifyForm) {
      verifyForm.reset();
      verifyForm.hidden = false;
    }
    const emailForm = $('#accountEmailForm');
    if (emailForm) {
      emailForm.reset();
      emailForm.hidden = true;
    }
    if (verifyForm?.elements.email) verifyForm.elements.email.value = email || '';
  }

  function updateUser(user) {
    fillProfile(user);
    FA.auth.update(user);
  }

  async function postProfile(form, path, payload, message) {
    setLoading(form, true, '保存中…');
    try {
      const data = await FA.api.post(path, payload);
      if (data?.user) updateUser(data.user);
      toast(message, 'success');
      return true;
    } catch (error) {
      showError(form, error.message || '保存失败');
      return false;
    } finally {
      setLoading(form, false);
    }
  }

  let avatarCrop = null;

  function avatarCropDialogNode() {
    return $('#accountAvatarCropDialog');
  }

  function clampAvatarCrop(state) {
    if (!state) return;
    const scale = state.minScale * state.zoom;
    const maxX = Math.max(0, (state.image.width * scale - state.size) / 2);
    const maxY = Math.max(0, (state.image.height * scale - state.size) / 2);
    state.offsetX = Math.max(-maxX, Math.min(maxX, state.offsetX));
    state.offsetY = Math.max(-maxY, Math.min(maxY, state.offsetY));
  }

  function drawAvatarCrop(state = avatarCrop) {
    if (!state?.ctx) return;
    const scale = state.minScale * state.zoom;
    const drawWidth = state.image.width * scale;
    const drawHeight = state.image.height * scale;
    const x = (state.size - drawWidth) / 2 + state.offsetX;
    const y = (state.size - drawHeight) / 2 + state.offsetY;
    state.ctx.clearRect(0, 0, state.size, state.size);
    state.ctx.drawImage(state.image, x, y, drawWidth, drawHeight);
  }

  function disposeAvatarCrop() {
    const state = avatarCrop;
    avatarCrop = null;
    if (state?.url) URL.revokeObjectURL(state.url);
    if (state?.input) state.input.value = '';
  }

  function cropAvatarData(state) {
    const outputSize = 512;
    const canvas = document.createElement('canvas');
    canvas.width = outputSize;
    canvas.height = outputSize;
    const ctx = canvas.getContext('2d');
    const ratio = outputSize / state.size;
    const scale = state.minScale * state.zoom * ratio;
    const drawWidth = state.image.width * scale;
    const drawHeight = state.image.height * scale;
    const x = (outputSize - drawWidth) / 2 + state.offsetX * ratio;
    const y = (outputSize - drawHeight) / 2 + state.offsetY * ratio;
    ctx.clearRect(0, 0, outputSize, outputSize);
    ctx.drawImage(state.image, x, y, drawWidth, drawHeight);
    return canvas.toDataURL('image/png');
  }

  function initAvatarCropDialog() {
    const dialog = avatarCropDialogNode();
    const stage = $('#accountCropStage');
    const canvas = $('#accountCropCanvas');
    const zoomInput = $('#accountCropZoom');
    const confirm = $('#accountCropConfirm');
    if (!dialog || !stage || !canvas || !zoomInput || !confirm || dialog.dataset.cropBound === '1') {
      return;
    }
    dialog.dataset.cropBound = '1';
    dialog.addEventListener('close', disposeAvatarCrop);

    zoomInput.addEventListener('input', () => {
      if (!avatarCrop) return;
      avatarCrop.zoom = Number(zoomInput.value) || 1;
      clampAvatarCrop(avatarCrop);
      drawAvatarCrop();
    });

    canvas.addEventListener('pointerdown', (event) => {
      if (!avatarCrop || avatarCrop.uploading) return;
      avatarCrop.dragging = true;
      avatarCrop.lastX = event.clientX;
      avatarCrop.lastY = event.clientY;
      canvas.setPointerCapture?.(event.pointerId);
    });
    canvas.addEventListener('pointermove', (event) => {
      if (!avatarCrop?.dragging) return;
      avatarCrop.offsetX += event.clientX - avatarCrop.lastX;
      avatarCrop.offsetY += event.clientY - avatarCrop.lastY;
      avatarCrop.lastX = event.clientX;
      avatarCrop.lastY = event.clientY;
      clampAvatarCrop(avatarCrop);
      drawAvatarCrop();
    });
    const endDrag = () => {
      if (avatarCrop) avatarCrop.dragging = false;
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener(
      'wheel',
      (event) => {
        if (!avatarCrop) return;
        event.preventDefault();
        avatarCrop.zoom = Math.max(1, Math.min(3, avatarCrop.zoom - event.deltaY * 0.001));
        zoomInput.value = String(avatarCrop.zoom);
        clampAvatarCrop(avatarCrop);
        drawAvatarCrop();
      },
      { passive: false },
    );

    confirm.addEventListener('click', async () => {
      const state = avatarCrop;
      if (!state || state.uploading) return;
      state.uploading = true;
      confirm.disabled = true;
      const label = confirm.textContent;
      confirm.textContent = '上传中…';
      clearErrors(dialog);
      try {
        const image = cropAvatarData(state);
        const data = await FA.api.post('/api/auth/profile/avatar', { image });
        if (data?.user) updateUser(data.user);
        toast('头像已更新', 'success');
        closeDialog(dialog);
      } catch (error) {
        showError(dialog, error.message || '头像上传失败');
      } finally {
        state.uploading = false;
        confirm.disabled = false;
        confirm.textContent = label;
      }
    });
  }



  function openAvatarCrop(file, input) {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
      toast('头像仅支持 PNG / JPEG / WebP / GIF', 'error');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast('头像不能超过 8MB', 'error');
      return;
    }
    const dialog = avatarCropDialogNode();
    const stage = $('#accountCropStage');
    const canvas = $('#accountCropCanvas');
    const zoomInput = $('#accountCropZoom');
    if (!dialog || !stage || !canvas || !zoomInput) {
      toast('当前页面无法使用头像裁剪', 'error');
      return;
    }

    disposeAvatarCrop();
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      openDialog(dialog);
      window.requestAnimationFrame(() => {
        const size = Math.max(1, stage.clientWidth || 360);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(size * dpr);
        canvas.height = Math.round(size * dpr);
        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const state = {
          image,
          input,
          url,
          size,
          ctx,
          minScale: Math.max(size / image.width, size / image.height),
          zoom: 1,
          offsetX: 0,
          offsetY: 0,
          dragging: false,
          uploading: false,
        };
        avatarCrop = state;
        zoomInput.value = '1';
        clearErrors(dialog);
        clampAvatarCrop(state);
        drawAvatarCrop(state);
      });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      toast('读取头像失败', 'error');
    };
    image.src = url;
    if (input) input.value = '';
  }


  function setTab(tab) {
    const current = ['security', 'other'].includes(tab) ? tab : 'profile';
    document.querySelectorAll('[data-account-tab]').forEach((button) => {
      const active = button.dataset.accountTab === current;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('[data-account-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.accountPanel !== current;
    });
    closeMobileNav();
  }

  function openMobileNav() {
    $('#accountSidebar')?.classList.add('is-open');
    const backdrop = $('#accountNavBackdrop');
    if (backdrop) backdrop.hidden = false;
    $('#accountNavToggle')?.setAttribute('aria-expanded', 'true');
  }

  function closeMobileNav() {
    $('#accountSidebar')?.classList.remove('is-open');
    const backdrop = $('#accountNavBackdrop');
    if (backdrop) backdrop.hidden = true;
    $('#accountNavToggle')?.setAttribute('aria-expanded', 'false');
  }

  function initProfilePage(user) {
    fillProfile(user);
    initAvatarCropDialog();
    const navHome = $('#accountNavHome');
    if (navHome) navHome.href = production ? 'https://fanairi.top/' : '/nav';

    const routeName = usernameFromPath();
    if (routeName && routeName.toLowerCase() !== String(user.username || '').toLowerCase()) {
      window.location.replace(profileUrl(user.username));
      return;
    }

    document.querySelectorAll('[data-account-tab]').forEach((button) => {
      button.addEventListener('click', () => setTab(button.dataset.accountTab));
    });
    $('#accountNavToggle')?.addEventListener('click', () => {
      if ($('#accountSidebar')?.classList.contains('is-open')) closeMobileNav();
      else openMobileNav();
    });
    $('#accountNavBackdrop')?.addEventListener('click', closeMobileNav);
    $('#accountLogout')?.addEventListener('click', async () => {
      try {
        await FA.api.post('/api/auth/logout', {});
      } catch {
        /* 即使请求失败也清理本地状态并返回登录页 */
      }
      FA.auth.update(null);
      toast('已退出登录', 'success');
      redirect(loginUrl());
    });

    const emailDialog = $('#accountEmailDialog');
    const passwordDialog = $('#accountPasswordDialog');
    const deleteDialog = $('#accountDeleteDialog');
    $('#accountEmailDialogOpen')?.addEventListener('click', () => {
      resetEmailDialog();
      openDialog(emailDialog);
    });
    $('#accountPasswordDialogOpen')?.addEventListener('click', () => {
      const passwordForm = $('#accountPasswordForm');
      passwordForm?.reset();
      if (passwordForm?.elements.email) {
        passwordForm.elements.email.value = FA.auth.getUser()?.email || '';
      }
      clearErrors(passwordForm || document);
      openDialog(passwordDialog);
    });
    $('#accountDeleteDialogOpen')?.addEventListener('click', () => {
      const deleteForm = $('#accountDeleteForm');
      deleteForm?.reset();
      if (deleteForm?.elements.email) {
        deleteForm.elements.email.value = FA.auth.getUser()?.email || '';
      }
      clearErrors(deleteForm || document);
      openDialog(deleteDialog);
    });
    emailDialog?.addEventListener('close', () => resetEmailDialog());
    passwordDialog?.addEventListener('close', () => {
      $('#accountPasswordForm')?.reset();
    });
    deleteDialog?.addEventListener('close', () => {
      $('#accountDeleteForm')?.reset();
    });

    const nameForm = $('#accountNameForm');
    nameForm?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const displayName = String(nameForm.elements.displayName.value || '').trim();
      const length = [...displayName].length;
      if (length < 2 || length > 10) return showError(nameForm, '昵称需为 2–10 个字');
      await postProfile(nameForm, '/api/auth/profile/display-name', { displayName }, '昵称已更新');
    });

    const bioForm = $('#accountBioForm');
    bioForm?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const bio = String(bioForm.elements.bio.value || '').trim();
      if ([...bio].length > 200) return showError(bioForm, '简介不能超过 200 个字');
      await postProfile(bioForm, '/api/auth/profile/bio', { bio }, '简介已更新');
    });

    const mailNotificationsToggle = $('#accountMailNotificationsToggle');
    mailNotificationsToggle?.addEventListener('change', async () => {
      const enabled = mailNotificationsToggle.checked;
      mailNotificationsToggle.disabled = true;
      try {
        const data = await FA.api.post('/api/auth/profile/mail-notifications', { enabled });
        if (data?.user) updateUser(data.user);
        else syncMailNotifications(enabled);
        toast(enabled ? '已开启接收邮件通知' : '已关闭接收邮件通知', 'success');
      } catch (error) {
        syncMailNotifications(!enabled);
        toast(error.message || '设置保存失败', 'error');
      } finally {
        mailNotificationsToggle.disabled = false;
      }
    });

    $('#accountAvatarInput')?.addEventListener('change', (event) => {
      const file = event.target.files && event.target.files[0];
      openAvatarCrop(file, event.target);
    });

    const verifyEmailForm = $('#accountEmailVerifyForm');
    verifyEmailForm?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const code = String(verifyEmailForm.elements.code.value || '').trim();
      if (!/^\d{6}$/.test(code)) return showError(verifyEmailForm, '请输入 6 位当前邮箱验证码');
      setLoading(verifyEmailForm, true, '验证中…');
      try {
        const data = await FA.api.post('/api/auth/profile/email/verify-current', { code });
        const emailForm = $('#accountEmailForm');
        if (emailForm) {
          emailForm.elements.proof.value = data.proof || '';
          emailForm.hidden = false;
          emailForm.elements.email.focus();
        }
        const verifyStep = $('#accountEmailVerifyStep');
        if (verifyStep) verifyStep.hidden = true;
        toast('当前邮箱验证成功，请填写新邮箱', 'success');
      } catch (error) {
        showError(verifyEmailForm, error.message || '当前邮箱验证失败');
      } finally {
        setLoading(verifyEmailForm, false);
      }
    });

    const emailForm = $('#accountEmailForm');
    emailForm?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const email = String(emailForm.elements.email.value || '').trim();
      const code = String(emailForm.elements.code.value || '').trim();
      const proof = String(emailForm.elements.proof.value || '').trim();
      if (!isEmail(email)) return showError(emailForm, '请填写有效的邮箱地址');
      if (!/^\d{6}$/.test(code)) return showError(emailForm, '请输入 6 位新邮箱验证码');
      if (!proof) return showError(emailForm, '请先验证当前邮箱');
      const ok = await postProfile(emailForm, '/api/auth/profile/email', { email, code, proof }, '邮箱已更新');
      if (ok) {
        fillProfile(FA.auth.getUser());
        closeDialog(emailForm.closest('dialog'));
      }
    });


    const passwordForm = $('#accountPasswordForm');
    passwordForm?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const code = String(passwordForm.elements.code.value || '').trim();
      const password = String(passwordForm.elements.password.value || '');
      const confirmPassword = String(passwordForm.elements.confirmPassword.value || '');
      if (!FA.auth.getUser()?.email) return showError(passwordForm, '当前账号还没有绑定邮箱，无法修改密码');
      if (!/^\d{6}$/.test(code)) return showError(passwordForm, '请输入 6 位邮箱验证码');
      if (password.length < 8) return showError(passwordForm, '新密码至少需要 8 位');
      if (password !== confirmPassword) return showError(passwordForm, '两次输入的新密码不一致');
      const ok = await postProfile(
        passwordForm,
        '/api/auth/profile/password',
        { code, password, confirmPassword },
        '密码已修改',
      );
      if (ok) {
        passwordForm.reset();
        closeDialog(passwordForm.closest('dialog'));
      }
    });

    const deleteForm = $('#accountDeleteForm');
    deleteForm?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const user = FA.auth.getUser();
      if (!user) return;
      if (user.isOwner) return showError(deleteForm, '站长账号不能删除');
      if (!user.email) return showError(deleteForm, '当前账号还没有绑定邮箱，无法删除账号');
      const password = String(deleteForm.elements.password.value || '');
      const code = String(deleteForm.elements.code.value || '').trim();
      if (!password) return showError(deleteForm, '请输入当前密码');
      if (!/^\d{6}$/.test(code)) return showError(deleteForm, '请输入 6 位邮箱验证码');
      const confirmed = await confirmAction({
        title: '删除账号',
        message: '此操作不可恢复！确定要删除当前账号吗？',
        okText: '删除账号',
      });
      if (!confirmed) return;
      setLoading(deleteForm, true, '删除中…');
      try {
        await FA.api.post('/api/auth/profile/delete-account', { password, code });
        FA.auth.update(null);
        toast('账号已删除，期待以后再见～', 'success');
        redirect(accountUrl('/login'));
      } catch (error) {
        showError(deleteForm, error.message || '删除账号失败');
      } finally {
        setLoading(deleteForm, false);
      }
    });

    document.querySelectorAll('[data-email-code]').forEach((button) => {
      button.addEventListener('click', () => requestEmailCode(button));
    });
    document.querySelectorAll('.account-form').forEach((form) => {
      form.addEventListener('input', () => clearErrors(form));
    });

    const hashTab = window.location.hash.replace(/^#/, '');
    const initialTab = ['security', 'other'].includes(hashTab) ? hashTab : 'profile';
    setTab(initialTab);
  }

  function initAuthPage() {
    const loginForm = $('#accountLoginForm');
    const signupForm = $('#accountSignupForm');

    loginForm?.addEventListener('submit', login);
    signupForm?.addEventListener('submit', signup);
    document.querySelectorAll('[data-email-code]').forEach((button) => {
      button.addEventListener('click', () => requestEmailCode(button));
    });
    document.querySelectorAll('.account-form').forEach((form) => {
      form.addEventListener('input', () => clearErrors(form));
    });

    const signupLink = $('#accountSignupLink');
    if (signupLink) signupLink.href = `${accountUrl('/signup')}${nextSuffix()}`;
    const recoverLink = $('#accountRecoverLink');
    if (recoverLink) recoverLink.href = `${accountUrl('/recover')}${nextSuffix()}`;
    const loginLink = $('#accountLoginLink');
    if (loginLink) loginLink.href = `${accountUrl('/login')}${nextSuffix()}`;

    if (FA.auth.getUser()) {
      redirect(returnTarget());
      return true;
    }
    return false;
  }

  function initRecoverPage() {
    const form = $('#accountRecoverForm');
    const loginLink = $('#accountRecoverLoginLink');
    if (loginLink) loginLink.href = `${accountUrl('/login')}${nextSuffix()}`;
    form?.addEventListener('submit', resetPassword);
    document.querySelectorAll('[data-email-code]').forEach((button) => {
      button.addEventListener('click', () => requestEmailCode(button));
    });
    document.querySelectorAll('.account-form').forEach((node) => {
      node.addEventListener('input', () => clearErrors(node));
    });
    const user = FA.auth.getUser();
    if (user) {
      redirect(returnTarget());
      return true;
    }
    form?.elements.email?.focus();
    return true;
  }

  function initFieldHelp() {
    const helps = [...document.querySelectorAll('.field-help')];
    if (!helps.length) return;
    const closeAll = (except = null) => {
      helps.forEach((help) => {
        if (help === except) return;
        help.classList.remove('is-open');
        help.querySelector('.field-help-btn')?.setAttribute('aria-expanded', 'false');
      });
    };
    helps.forEach((help) => {
      const button = help.querySelector('.field-help-btn');
      if (!button) return;
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const open = !help.classList.contains('is-open');
        closeAll(help);
        help.classList.toggle('is-open', open);
        button.setAttribute('aria-expanded', String(open));
      });
    });
    document.addEventListener('click', (event) => {
      if (event.target.closest('.field-help')) return;
      closeAll();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeAll();
    });
  }

  async function boot() {
    FA.ui.initDialogs();
    FA.ui.initNav();
    FA.auth.init();
    await FA.auth.refresh();
    initFieldHelp();

    if (page === 'login' || page === 'signup') {
      initAuthPage();
      return;
    }

    if (page === 'recover') {
      initRecoverPage();
      return;
    }

    if (page !== 'profile') return;
    const user = FA.auth.getUser();
    if (!user) {
      redirect(loginUrl());
      return;
    }
    initProfilePage(user);

    FA.auth.onChange((nextUser) => {
      if (!nextUser) {
        if (page === 'profile') redirect(loginUrl());
        return;
      }
      fillProfile(nextUser);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => boot().catch((error) => console.error('[account]', error)));
  } else {
    boot().catch((error) => console.error('[account]', error));
  }
})();

