(function () {
  const FA = (window.FA = window.FA || {});

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const total = Math.floor(seconds);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }

  function timeAgo(iso) {
    const stamp = Date.parse(iso);
    if (!Number.isFinite(stamp)) return '';
    const diff = Math.max(0, Date.now() - stamp);
    if (diff < 60 * 60 * 1000) {
      return `${Math.max(1, Math.floor(diff / 60000))} 分钟前`;
    }
    if (diff < 24 * 60 * 60 * 1000) return `${Math.floor(diff / 3600000)} 小时前`;
    if (diff < 7 * 24 * 60 * 60 * 1000) return `${Math.floor(diff / 86400000)} 天前`;
    const date = new Date(stamp);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
      date.getDate(),
    ).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(
      date.getMinutes(),
    ).padStart(2, '0')}`;
  }

  function exactTime(iso) {
    const stamp = Date.parse(iso);
    if (!Number.isFinite(stamp)) return '';
    const date = new Date(stamp);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
      date.getDate(),
    ).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(
      date.getMinutes(),
    ).padStart(2, '0')}`;
  }

  function initials(name) {
    const text = String(name || '?').trim();
    return text ? text.slice(0, 2).toUpperCase() : '?';
  }

  function avatar(user, size = '', { hover = true } = {}) {
    const node = el('span', `avatar${size ? ` ${size}` : ''}`);
    node.style.setProperty('--avatar', (user && user.avatarColor) || '#FFAACC');
    if (user && user.displayName) node.title = user.displayName;
    if (user && user.avatarUrl) {
      const img = el('img');
      img.src = user.avatarUrl;
      img.alt = user.displayName || '';
      img.loading = 'lazy';
      node.appendChild(img);
    } else {
      node.textContent = initials(user && user.displayName);
    }
    if (hover && user && (user.id || user.username)) {
      bindProfileHover(node, () => user);
    }
    return node;
  }

  let profileCardNode = null;
  let profileCardUser = null;

  function ensureProfileCard() {
    if (profileCardNode?.isConnected) return profileCardNode;
    profileCardNode = el('aside', 'profile-hover-card');
    profileCardNode.hidden = true;
    profileCardNode.setAttribute('role', 'status');
    profileCardNode.setAttribute('aria-live', 'polite');
    document.body.appendChild(profileCardNode);
    return profileCardNode;
  }

  function hideProfileCard() {
    profileCardUser = null;
    if (profileCardNode) profileCardNode.hidden = true;
  }

  function positionProfileCard(node, x, y) {
    const gap = 16;
    const edge = 8;
    const rect = node.getBoundingClientRect();
    let left = x + gap;
    let top = y + gap;
    if (left + rect.width > window.innerWidth - edge) left = x - rect.width - gap;
    if (top + rect.height > window.innerHeight - edge) top = y - rect.height - gap;
    node.style.left = `${Math.max(edge, Math.min(left, window.innerWidth - rect.width - edge))}px`;
    node.style.top = `${Math.max(edge, Math.min(top, window.innerHeight - rect.height - edge))}px`;
  }

  function showProfileCard(user, x, y) {
    if (!user) return;
    const node = ensureProfileCard();
    if (profileCardUser === user && !node.hidden) {
      positionProfileCard(node, Number(x) || 0, Number(y) || 0);
      return;
    }
    profileCardUser = user;
    node.textContent = '';

    const head = el('div', 'profile-hover-head');
    head.appendChild(avatar(user, 'avatar-lg', { hover: false }));
    const identity = el('div', 'profile-hover-identity');
    const nameLine = el('div', 'profile-hover-name');
    nameLine.appendChild(el('strong', '', user.displayName || '匿名'));
    if (user.isOwner) nameLine.appendChild(el('span', 'tag owner-tag', '站长'));
    else if (user.isAdmin) nameLine.appendChild(el('span', 'tag admin-tag', '管理员'));
    if (user.isTestAccount) nameLine.appendChild(el('span', 'tag test-tag', '测试账号'));
    if (user.isSponsor) nameLine.appendChild(el('span', 'tag sponsor-tag', '赞助者'));
    identity.appendChild(nameLine);
    identity.appendChild(el('small', '', `@${user.username || '—'}`));
    head.appendChild(identity);
    node.appendChild(head);

    const bio = String(user.bio || '').trim();
    node.appendChild(
      el('p', bio ? 'profile-hover-bio' : 'profile-hover-bio is-empty', bio || '还没有填写个人简介'),
    );
    node.hidden = false;
    positionProfileCard(node, Number(x) || 0, Number(y) || 0);
  }

  function moveProfileCard(x, y) {
    if (!profileCardNode || profileCardNode.hidden || !profileCardUser) return;
    positionProfileCard(profileCardNode, Number(x) || 0, Number(y) || 0);
  }

  /** 为任意作者节点绑定悬停资料卡（头像 / 昵称 / @用户名 / 简介）  */
  function bindProfileHover(node, getUser) {
    if (!node || typeof getUser !== 'function') return;
    if (node.dataset.profileHoverBound === '1') return;
    node.dataset.profileHoverBound = '1';
    node.classList.add('has-profile-hover');
    node.addEventListener('mouseenter', (event) => showProfileCard(getUser(), event.clientX, event.clientY));
    node.addEventListener('mousemove', (event) => moveProfileCard(event.clientX, event.clientY));
    node.addEventListener('mouseleave', (event) => {
      const parent = node.parentElement?.closest('.has-profile-hover');
      if (parent && event.relatedTarget && parent.contains(event.relatedTarget)) return;
      hideProfileCard();
    });
    node.addEventListener('focus', () => {
      const rect = node.getBoundingClientRect();
      showProfileCard(getUser(), rect.right, rect.top);
    });
    node.addEventListener('blur', hideProfileCard);
  }

  function initExternalLinks() {
    if (document.documentElement.dataset.externalLinksBound === '1') return;
    document.documentElement.dataset.externalLinksBound = '1';
    const isFanAiriHost = (hostname) => /(^|\.)fanairi\.top$/i.test(String(hostname || ''));
    window.addEventListener('scroll', hideProfileCard, { passive: true });
    document.addEventListener('click', async (event) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target.closest('a[href]');
      if (!anchor || anchor.dataset.externalConfirm === 'false') return;
      if (anchor.hasAttribute('download')) return;
      let url;
      try {
        url = new URL(anchor.getAttribute('href'), window.location.href);
      } catch {
        return;
      }
      if (!/^https?:$/.test(url.protocol) || url.origin === window.location.origin) return;
      if (isFanAiriHost(window.location.hostname) && isFanAiriHost(url.hostname)) return;
      event.preventDefault();
      const host = url.hostname.replace(/^www\./, '');
      const confirmed = await confirmAction({
        title: '即将离开 FanAiri',
        message: `即将前往站外网站 ${host}，请确认链接可信后再继续 `,
        okText: '继续前往',
        danger: false,
      });
      if (!confirmed) return;
      if (anchor.getAttribute('target') === '_blank') {
        window.open(url.href, '_blank', 'noopener,noreferrer');
      } else {
        window.location.href = url.href;
      }
    });
  }

  function debounce(fn, wait = 220) {
    let timer = null;
    return function debounced(...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), wait);
    };
  }

  function svgPlaceholder(width, height, label, sub, icon = '✦') {
    const fontSize = Math.round(Math.min(width, height) * 0.15);
    const labelSize = Math.round(Math.min(width, height) * 0.05);
    const subSize = Math.round(Math.min(width, height) * 0.032);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<defs>
<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFE3EE"/><stop offset="0.52" stop-color="#FFCCD9"/><stop offset="1" stop-color="#E5FBF5"/></linearGradient>
<pattern id="d" width="26" height="26" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.5" fill="#ffffff" opacity="0.55"/></pattern>
</defs>
<rect width="100%" height="100%" fill="url(#g)"/>
<rect width="100%" height="100%" fill="url(#d)"/>
<circle cx="${width / 2}" cy="${height * 0.36}" r="${Math.min(width, height) * 0.15}" fill="#ffffff" opacity="0.32"/>
<text x="50%" y="${height * 0.4}" text-anchor="middle" font-family="Georgia, serif" font-size="${fontSize}" fill="#B4416F" opacity="0.62">${escapeHtml(icon)}</text>
<text x="50%" y="${height * 0.6}" text-anchor="middle" font-family="sans-serif" font-size="${labelSize}" fill="#8A5A70">${escapeHtml(label)}</text>
<text x="50%" y="${height * 0.69}" text-anchor="middle" font-family="sans-serif" font-size="${subSize}" fill="#A98C99">${escapeHtml(sub)}</text>
</svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  function placeholder(kind = 'card', label) {
    const config = (FA.config && FA.config.placeholder) || {};
    if (kind === 'hero') {
      return svgPlaceholder(640, 800, label || config.hero || '立绘', '桃井爱莉', '✦');
    }
    return svgPlaceholder(800, 500, label || config.card || '卡面预览', '桃井爱莉', '✧');
  }

  const loadedPreviews = new Set();
  const previewObjectUrls = new WeakMap();
  const previewControllers = new WeakMap();

  function setPreviewStatus(status, percent) {
    if (!status) return;
    if (percent === null) {
      status.hidden = true;
      status.textContent = '';
      return;
    }
    const value = Math.max(0, Math.min(100, Math.round(percent)));
    status.hidden = false;
    status.textContent = `正在加载原图：${value}%`;
  }

  function releasePreviewObjectUrl(image) {
    const url = previewObjectUrls.get(image);
    if (!url) return;
    previewObjectUrls.delete(image);
    URL.revokeObjectURL(url);
  }

  async function readPreviewBlob(response, report) {
    const total = Number(response.headers.get('content-length')) || 0;
    if (!response.body || typeof response.body.getReader !== 'function') {
      const blob = await response.blob();
      report(100);
      return blob;
    }
    const reader = response.body.getReader();
    const chunks = [];
    let loaded = 0;
    let lastPercent = -1;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      chunks.push(value);
      loaded += value.length;
      if (total > 0) {
        const percent = Math.min(99, Math.floor((loaded / total) * 100));
        if (percent !== lastPercent) {
          lastPercent = percent;
          report(percent);
        }
      }
    }
    report(100);
    return new Blob(chunks, { type: response.headers.get('content-type') || '' });
  }

  /** 先显示轻量预览图，再在后台加载原图；快速切换时不会被旧请求覆盖 */
  function setPreviewImage(image, previewSrc, fullSrc, alt = '', status = null) {
    if (!image) return;
    const preview = String(previewSrc || '').trim();
    const full = String(fullSrc || '').trim();
    const previousFull = image.dataset.fullSrc || '';
    const sameFull = previousFull === full;
    const applySource = (src) => {
      if (!src) {
        image.style.visibility = '';
        image.removeAttribute('src');
        return;
      }
      const previousSrc = image.getAttribute('src');
      const mustClear = !sameFull && previousSrc && previousSrc !== src;
      if (mustClear) {
        image.style.visibility = 'hidden';
        const reveal = () => {
          if (image.getAttribute('src') === src) image.style.visibility = '';
        };
        image.addEventListener('load', reveal, { once: true });
        image.addEventListener('error', reveal, { once: true });
      } else if (image.style.visibility === 'hidden') {
        image.style.visibility = '';
      }
      image.src = src;
      if (mustClear) {
        const revealIfCurrent = () => {
          image.style.visibility = '';
        };
        image.decode?.().then(revealIfCurrent).catch(revealIfCurrent);
        window.setTimeout(revealIfCurrent, 250);
      }
    };
    image.alt = alt;
    image.dataset.fullSrc = full;
    previewControllers.get(image)?.abort();
    previewControllers.delete(image);
    releasePreviewObjectUrl(image);
    setPreviewStatus(status, null);
    if (!full) {
      image.removeAttribute('src');
      return;
    }
    if (loadedPreviews.has(full)) {
      applySource(full);
      return;
    }
    if (!preview || preview === full) {
      applySource(full);
      return;
    }

    applySource(preview);
    setPreviewStatus(status, 0);
    const controller = new AbortController();
    previewControllers.set(image, controller);
    const report = (percent) => {
      if (previewControllers.get(image) === controller) setPreviewStatus(status, percent);
    };

    (async () => {
      try {
        const response = await fetch(full, {
          credentials: 'same-origin',
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const blob = await readPreviewBlob(response, report);
        loadedPreviews.add(full);
        if (previewControllers.get(image) !== controller || image.dataset.fullSrc !== full) return;

        const objectUrl = URL.createObjectURL(blob);
        previewObjectUrls.set(image, objectUrl);
        image.addEventListener(
          'load',
          () => {
            report(null);
          },
          { once: true },
        );
        image.addEventListener('error', () => report(null), { once: true });
        image.src = objectUrl;
        image.style.visibility = '';
      } catch (error) {
        if (error.name !== 'AbortError') report(null);
      }
    })();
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

  function toast(message, type = 'info', timeout = 2800) {
    const stack = $('#toastStack');
    if (!stack) return;
    const node = el('div', 'toast', message);
    node.dataset.type = type;
    stack.appendChild(node);
    raiseToastStack(stack);
    window.setTimeout(() => {
      node.classList.add('is-leaving');
      window.setTimeout(() => {
        node.remove();
        hideToastStack(stack);
      }, 320);
    }, timeout);
  }

  function openDialog(dialog) {
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else dialog.setAttribute('open', '');
    // 弹窗会进入浏览器顶层，重新提升已有 toast，避免被弹窗遮罩模糊
    const stack = $('#toastStack');
    if (stack && stack.children.length) raiseToastStack(stack);
  }

  function closeDialog(dialog) {
    if (!dialog) return;
    if (typeof dialog.close === 'function' && dialog.open) dialog.close();
    else dialog.removeAttribute('open');
  }

  let confirmState = null;

  function ensureConfirmDialog() {
    let dialog = $('#confirmDialog');
    if (dialog) return dialog;

    dialog = el('dialog', 'dialog dialog-sm');
    dialog.id = 'confirmDialog';
    dialog.setAttribute('aria-labelledby', 'confirmTitle');

    const body = el('div', 'dialog-body');
    const title = el('h2', '', '确认操作');
    title.id = 'confirmTitle';
    const message = el('p', 'confirm-message');
    message.id = 'confirmMessage';
    const actions = el('div', 'dialog-actions');
    const cancel = el('button', 'btn btn-ghost', '取消');
    cancel.type = 'button';
    cancel.id = 'confirmCancel';
    const ok = el('button', 'btn btn-danger', '删除');
    ok.type = 'button';
    ok.id = 'confirmOk';
    actions.append(cancel, ok);
    body.append(title, message, actions);
    dialog.appendChild(body);
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) closeDialog(dialog);
    });
    document.body.appendChild(dialog);
    return dialog;
  }

  function confirmAction(options = {}) {
    const dialog = ensureConfirmDialog();
    if (confirmState) confirmState(false);

    const title = $('#confirmTitle');
    const message = $('#confirmMessage');
    const ok = $('#confirmOk');
    const cancel = $('#confirmCancel');
    if (title) title.textContent = options.title || '确认操作';
    if (message) message.textContent = options.message || '';
    if (ok) {
      ok.textContent = options.okText || '确定';
      ok.className = `btn ${options.danger === false ? 'btn-primary' : 'btn-danger'}`;
    }

    return new Promise((resolve) => {
      const finish = (value) => {
        if (!confirmState) return;
        confirmState = null;
        if (ok) ok.onclick = null;
        if (cancel) cancel.onclick = null;
        closeDialog(dialog);
        resolve(value);
      };
      confirmState = finish;
      if (ok) ok.onclick = () => finish(true);
      if (cancel) cancel.onclick = () => finish(false);
      dialog.onclose = () => {
        if (confirmState) finish(false);
      };
      openDialog(dialog);
    });
  }

  let reportDialogNode = null;

  function ensureReportDialog() {
    if (reportDialogNode?.isConnected) return reportDialogNode;
    reportDialogNode = el('dialog', 'dialog dialog-sm');
    reportDialogNode.id = 'reportDialog';
    reportDialogNode.setAttribute('aria-labelledby', 'reportDialogTitle');
    const body = el('div', 'dialog-body');
    const head = el('header', 'dialog-head');
    const title = el('h2', '', '举报内容');
    title.id = 'reportDialogTitle';
    const close = el('button', 'dialog-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', '关闭');
    head.append(title, close);
    const target = el('p', 'confirm-message');
    target.id = 'reportTarget';
    const form = el('form', 'stack-form');
    form.id = 'reportForm';
    form.noValidate = true;
    const reasonField = el('label', 'field');
    reasonField.appendChild(el('span', '', '举报原因'));
    const select = el('select', 'select');
    select.name = 'reason';
    ['垃圾广告', '色情低俗', '暴力血腥', '违法违规', '人身攻击', '侵权抄袭', '其他'].forEach(
      (value) => {
        const option = el('option', '', value);
        option.value = value;
        select.appendChild(option);
      },
    );
    reasonField.appendChild(select);
    const detailField = el('label', 'field');
    detailField.appendChild(el('span', '', '补充说明（选填）'));
    const textarea = el('textarea');
    textarea.name = 'detail';
    textarea.rows = 3;
    textarea.maxLength = 500;
    textarea.placeholder = '请描述具体问题，方便管理员处理';
    detailField.appendChild(textarea);
    const error = el('p', 'form-error');
    error.id = 'reportError';
    error.hidden = true;
    const actions = el('div', 'dialog-actions');
    const cancel = el('button', 'btn btn-ghost', '取消');
    cancel.type = 'button';
    cancel.id = 'reportCancel';
    const submit = el('button', 'btn btn-primary', '提交举报');
    submit.type = 'submit';
    submit.id = 'reportSubmit';
    actions.append(cancel, submit);
    form.append(reasonField, detailField, error, actions);
    body.append(head, target, form);
    reportDialogNode.appendChild(body);
    reportDialogNode.addEventListener('click', (event) => {
      if (event.target === reportDialogNode) closeDialog(reportDialogNode);
    });
    document.body.appendChild(reportDialogNode);
    return reportDialogNode;
  }

  function reportContent({ type, id, title } = {}) {
    if (!type || !id) return Promise.resolve(false);
    if (FA.auth?.requireUser && !FA.auth.requireUser('登录后才能举报内容')) {
      return Promise.resolve(false);
    }
    const dialog = ensureReportDialog();
    const form = $('#reportForm', dialog);
    const target = $('#reportTarget', dialog);
    const error = $('#reportError', dialog);
    const cancel = $('#reportCancel', dialog);
    const close = $('.dialog-close', dialog);
    const submit = $('#reportSubmit', dialog);
    if (!form || !target || !error || !cancel || !close || !submit) return Promise.resolve(false);
    form.reset();
    error.hidden = true;
    error.textContent = '';
    target.textContent = `确定举报这条${type === 'work' ? '插画' : '帖子'}「${title || '未命名内容'}」吗？`;

    return new Promise((resolve) => {
      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        dialog.onclose = null;
        form.onsubmit = null;
        cancel.onclick = null;
        close.onclick = null;
        submit.disabled = false;
        submit.textContent = '提交举报';
        closeDialog(dialog);
        resolve(value);
      };
      dialog.onclose = () => finish(false);
      cancel.onclick = () => finish(false);
      close.onclick = () => finish(false);
      form.onsubmit = async (event) => {
        event.preventDefault();
        const reason = String(form.elements.reason.value || '').trim();
        const detail = String(form.elements.detail.value || '').trim();
        if (!reason) {
          error.textContent = '请选择举报原因';
          error.hidden = false;
          return;
        }
        submit.disabled = true;
        submit.textContent = '提交中…';
        error.hidden = true;
        try {
          await FA.api.post('/api/reports', { type, id, reason, detail });
          toast('举报已提交，管理员会尽快处理', 'success');
          finish(true);
        } catch (err) {
          error.textContent = err.message || '举报提交失败';
          error.hidden = false;
          submit.disabled = false;
          submit.textContent = '提交举报';
        }
      };
      openDialog(dialog);
    });
  }

  function initDialogs() {
    $$('.dialog').forEach((dialog) => {
      if (dialog.dataset.dialogBound === '1') return;
      dialog.dataset.dialogBound = '1';
      dialog.addEventListener('click', (event) => {
        if (event.target === dialog) closeDialog(dialog);
      });
      $$('[data-close]', dialog).forEach((button) => {
        button.addEventListener('click', () => closeDialog(dialog));
      });
    });
  }

  function initNav() {
    const header = $('#siteHeader');
    const toggle = $('#navToggle');
    const nav = $('#mainNav');
    const drawer = $('#navDrawer');
    const backdrop = $('#navBackdrop');
    const backToTop = $('#backToTop');

    const setOpen = (open, { restoreFocus = true } = {}) => {
      if (!drawer || !toggle) return;
      const next = Boolean(open);
      drawer.classList.toggle('is-open', next);
      drawer.setAttribute('aria-hidden', String(!next));
      toggle.setAttribute('aria-expanded', String(next));
      toggle.setAttribute('aria-label', next ? '关闭菜单' : '打开菜单');
      if (backdrop) backdrop.hidden = !next;
      document.body.classList.toggle('nav-open', next);
      if (next) drawer.querySelector('.nav-link')?.focus();
      else if (restoreFocus && drawer.contains(document.activeElement)) toggle.focus();
    };
    const close = (options) => setOpen(false, options);

    const syncLayout = () => {
      const header = $('#siteHeader');
      const inner = header?.querySelector('.header-inner');
      const brand = header?.querySelector('.brand');
      const actions = header?.querySelector('.header-actions');
      if (!header || !inner || !brand || !actions || !nav || !toggle) return;

      const mobile = window.matchMedia('(max-width: 960px)').matches;
      const wasCompact = header.classList.contains('is-nav-compact');
      let compact = mobile;
      if (!compact) {
        header.classList.remove('is-nav-compact');
        const style = window.getComputedStyle(inner);
        const gap = Number.parseFloat(style.columnGap || style.gap) || 0;
        const required =
          brand.getBoundingClientRect().width +
          actions.getBoundingClientRect().width +
          nav.scrollWidth +
          gap * 2;
        compact = required > inner.clientWidth + 1;
      }
      header.classList.toggle('is-nav-compact', compact);
      if (!compact || !wasCompact) close();
    };

    if (header && header.dataset.navPointerBound !== '1') {
      header.dataset.navPointerBound = '1';
      header.addEventListener('click', (event) => {
        if (event.detail <= 0) return;
        const control = event.target.closest('a, button');
        if (!control || !header.contains(control)) return;
        window.setTimeout(() => {
          if (document.activeElement === control) control.blur();
        }, 0);
      });
    }
    if (backToTop) {
      backToTop.addEventListener('click', () => {
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      });
    }
    if (toggle && drawer && toggle.dataset.navBound !== '1') {
      toggle.dataset.navBound = '1';
      toggle.addEventListener('click', () => {
        setOpen(!drawer.classList.contains('is-open'));
      });
      backdrop?.addEventListener('click', () => close());
      drawer.addEventListener('click', (event) => {
        if (event.target.closest('a')) close({ restoreFocus: false });
      });
      document.addEventListener('click', (event) => {
        if (!drawer.contains(event.target) && !toggle.contains(event.target)) {
          close({ restoreFocus: false });
        }
      });
      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') close();
      });
    }

    close({ restoreFocus: false });
    syncLayout();
    window.requestAnimationFrame(syncLayout);
    window.addEventListener('resize', syncLayout, { passive: true });
    if (document.fonts?.ready) document.fonts.ready.then(syncLayout);
    FA.auth?.onChange?.(() => syncLayout());

    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        const header = $('#siteHeader');
        if (header) header.classList.toggle('is-scrolled', window.scrollY > 12);
        if (backToTop) backToTop.classList.toggle('is-visible', window.scrollY > 560);
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    const links = $$('.nav-link').filter((link) => {
      if (link.hasAttribute('data-sekai-tab')) return false;
      return (link.getAttribute('href') || '').startsWith('#');
    });
    const map = new Map();
    links.forEach((link) => {
      const id = (link.getAttribute('href') || '').replace('#', '');
      if (id) map.set(id, link);
    });
    const sections = [...map.keys()].map((id) => document.getElementById(id)).filter(Boolean);
    if ('IntersectionObserver' in window && sections.length) {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            links.forEach((link) => link.classList.remove('is-active'));
            const link = map.get(entry.target.id);
            if (link) link.classList.add('is-active');
          });
        },
        { rootMargin: '-42% 0px -52% 0px', threshold: 0 },
      );
      sections.forEach((section) => observer.observe(section));
    }
  }

  function initReveal() {
    const items = $$('[data-reveal]').filter((item) => !item.dataset.revealBound);
    if (!items.length) return;
    if (!('IntersectionObserver' in window)) {
      items.forEach((item) => {
        item.dataset.revealBound = '1';
        item.classList.add('is-visible');
      });
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' },
    );

    const revealInView = () => {
      items.forEach((item) => {
        if (item.classList.contains('is-visible')) return;
        const rect = item.getBoundingClientRect();
        if (rect.top < window.innerHeight && rect.bottom > 0) item.classList.add('is-visible');
      });
    };

    items.forEach((item) => {
      item.dataset.revealBound = '1';
      observer.observe(item);
    });

    revealInView();
    window.setTimeout(revealInView, 900);
  }

  /** 重启晚加载内容的入场动画，确保 SPA 切页后卡片也会播放过渡 */
  function replayPageEntrance() {
    const items = $$(
      '#mainContent .announcement, #mainContent .announcement-empty-card, #mainContent .airi-emoji-actions .btn, #mainContent .event-featured, #mainContent .event-progress, #mainContent .posts-toolbar, #mainContent .post-composer, #mainContent .post-card, #mainContent .work-card, #mainContent .notification-section, #mainContent .notification-item, #mainContent .my-works-block, #mainContent .messages-panel, #mainContent .portal-card, #mainContent .community-hot-card, #mainContent .community-hot-column',
    );
    if (!items.length) return;
    const replay = () => {
      items.forEach((item) => {
        if (!item.style) return;
        item.style.animation = 'none';
        void item.offsetWidth;
        item.style.animation = '';
      });
    };
    window.requestAnimationFrame(() => window.requestAnimationFrame(replay));
  }

  async function copyText(value) {
    const text = String(value ?? '');
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      /* 继续使用兼容方案 */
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

  async function shareLink(path) {
    let url;
    try {
      url = new URL(path, window.location.origin).href;
    } catch {
      return false;
    }
    const ok = await copyText(url);
    if (ok) toast('分享链接已复制，发给朋友就能直接打开', 'success');
    else toast(url, 'info');
    return ok;
  }

  function initFooter() {
    const year = $('#footerYear');
    if (year) year.textContent = String(new Date().getFullYear());
  }

  FA.ui = {
    $,
    $$,
    el,
    escapeHtml,
    formatTime,
    timeAgo,
    exactTime,
    initials,
    avatar,
    debounce,
    placeholder,
    setPreviewImage,
    toast,
    openDialog,
    closeDialog,
    confirmAction,
    reportContent,
    initDialogs,
    initNav,
    initReveal,
    replayPageEntrance,
    initFooter,
    initExternalLinks,
    bindProfileHover,
    showProfileCard,
    hideProfileCard,
    copyText,
    shareLink,
  };

  initExternalLinks();
})();

