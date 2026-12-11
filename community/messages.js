(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, avatar, toast, timeAgo } = FA.ui;
  const NOTIFICATION_STATUS = { pending: '审核中', approved: '已通过', rejected: '未通过' };
  const NOTIFICATION_SEEN_KEY = 'fanairi:notifications:seen';
  const state = { token: 0, unsubscribe: null };

  function notificationTargetUrl(raw) {
    let target;
    try {
      target = new URL(raw, window.location.origin);
    } catch {
      return null;
    }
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

  function openNotificationTarget(item) {
    const target = notificationTargetUrl(item?.url);
    if (!target) return;
    window.location.href = target.href;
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
      summary.textContent = `${likes.length} 个点赞，${comments.length} 个评论，${
        works.length + postImages.length
      } 条审核通知`;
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
          button.appendChild(el('span', 'notification-reason', `拒绝原因：${work.rejectionReason}`));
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
          button.appendChild(el('span', 'notification-reason', `拒绝原因：${image.rejectionReason}`));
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
          el('span', 'notification-note', `赞了你的${isPost ? '帖子' : '插画'}「${like.targetTitle || '内容'}」`),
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
        button.appendChild(el('span', 'notification-note', `评论了「${comment.targetTitle || '内容'}」`));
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

  async function markSeen(data) {
    if (!FA.auth.isLoggedIn() || !data?.signature) return;
    try {
      await FA.api.post('/api/notifications/seen', { signature: data.signature });
      const user = FA.auth.getUser();
      if (user) {
        let seen = {};
        try {
          seen = JSON.parse(window.localStorage.getItem(NOTIFICATION_SEEN_KEY) || '{}') || {};
        } catch {
          seen = {};
        }
        seen[user.id] = data.signature;
        window.localStorage.setItem(NOTIFICATION_SEEN_KEY, JSON.stringify(seen));
      }
    } catch {
      /* 标记失败时保留服务端未读状态 */
    }
    FA.auth.refreshNotificationDot?.();
  }

  function showGuest() {
    const guest = $('#messagesGuest');
    const panel = $('#messagesPanel');
    if (guest) guest.hidden = false;
    if (panel) panel.hidden = true;
  }

  async function mount() {
    const mountNode = $('#notificationMount');
    if (!mountNode) return;
    if (!FA.auth.isLoggedIn()) {
      showGuest();
      $('#messagesLoginBtn')?.addEventListener('click', () => FA.auth.openAuth('login'));
      return;
    }
    const token = ++state.token;
    const summary = $('#notificationSummary');
    if (summary) summary.textContent = '正在加载消息…';
    mountNode.textContent = '';
    mountNode.appendChild(el('p', 'notification-loading', '正在加载消息…'));
    try {
      const data = await FA.api.get('/api/notifications');
      if (token !== state.token || !FA.auth.isLoggedIn()) return;
      renderNotifications(data);
      await markSeen(data);
    } catch (error) {
      if (token !== state.token) return;
      if (summary) summary.textContent = '消息加载失败';
      mountNode.textContent = '';
      const failed = el('div', 'notification-empty is-error');
      failed.appendChild(el('strong', '', error.message || '消息加载失败'));
      mountNode.appendChild(failed);
    }
  }

  function unmount() {
    state.token += 1;
    if (state.unsubscribe) {
      state.unsubscribe();
      state.unsubscribe = null;
    }
  }

  FA.messages = { mount, unmount };
})();

