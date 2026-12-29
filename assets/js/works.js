(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, avatar, placeholder, toast, timeAgo, openDialog, closeDialog, confirmAction, shareLink, setPreviewImage } = FA.ui;

  const state = {
    works: [],
    filter: 'new',
    mineOnly: false,
    likedOnly: false,
    query: '',
    upload: null,
    uploading: false,
    currentWork: null,
    viewerId: null,
    bound: false,
    boundTo: null,
    unsubscribeAuth: null,
    comments: [],
    commentsWorkId: null,
    commentsLoading: false,
    commentsError: '',
    commentPickerCleanup: null,
  };

  const STATUS_LABELS = { pending: '已发布', approved: '已发布', rejected: '未通过' };

  function statusBadge(work, overlay = true) {
    const extra = overlay ? ' work-status' : '';
    if (work.official) {

      if (!work.reprint) return null;
      return el('span', `status-badge status-official${extra}`, '搬运');
    }
    const showApproved = overlay && state.filter === 'mine' && work.mine;
    if (work.status && (work.status !== 'approved' || showApproved)) {
      return el(
        'span',
        `status-badge status-${work.status}${extra}`,
        STATUS_LABELS[work.status] || work.status,
      );
    }
    if (work.reprint) {
      return el('span', `status-badge status-reprint${extra}`, '转载');
    }
    return null;
  }

  function workSharePath(work) {
    const base = window.location.pathname.startsWith('/community') ? '/community' : '';
    return `${base}/illustrations?work=${encodeURIComponent(work.id)}`;
  }

  function makeShareButton(work, className, label = '分享') {
    const button = el('button', className, label);
    button.type = 'button';
    button.title = '复制插画分享链接';
    button.setAttribute('aria-label', '分享插画');
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      shareLink(workSharePath(work));
    });
    return button;
  }

  function searchText(work) {
    return [
      work.title,
      work.description,
      work.author?.displayName,
      work.author?.username,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
  }

  function filteredWorks() {
    const query = state.query.trim().toLowerCase();
    if (!query) return state.works;
    return state.works.filter((work) => searchText(work).includes(query));
  }

  function syncSearchControls() {
    const input = $('#illustSearch');
    const clear = $('#illustSearchClear');
    if (input && input.value !== state.query) input.value = state.query;
    if (clear) clear.hidden = !state.query;
  }

  function setQuery(value, { updateUrl = true } = {}) {
    state.query = String(value || '');
    if (updateUrl) {
      const url = new URL(window.location.href);
      const query = state.query.trim();
      if (query) url.searchParams.set('q', query);
      else url.searchParams.delete('q');
      url.hash = '';
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}`);
    }
    syncSearchControls();
    render();
  }

  async function load() {
    const params = new URLSearchParams();
    if (state.likedOnly) {
      params.set('liked', '1');
    } else {
      if (state.filter === 'mine') params.set('author', 'me');
      if (state.filter === 'hot') params.set('sort', 'hot');
      if (state.filter === 'reprint') params.set('reprint', '1');
    }
    const query = params.toString();
    try {
      const data = await FA.api.get(`/api/works${query ? `?${query}` : ''}`);
      state.works = data && Array.isArray(data.works) ? data.works : [];
    } catch (error) {
      state.works = [];
      toast(error.message || '作品加载失败', 'error');
    }
    render();
  }

  function makeReportButton(work, className = 'work-report') {
    const button = el('button', className, '举报');
    button.type = 'button';
    button.title = '举报这个作品';
    button.setAttribute('aria-label', '举报作品');
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      FA.ui.reportContent({ type: 'work', id: work.id, title: work.title });
    });
    return button;
  }

  function makeTile(work) {
    const card = el('article', 'work-card');
    card.dataset.id = work.id;

    const media = el('button', 'work-media');
    media.type = 'button';
    media.setAttribute('aria-label', `查看作品：${work.title}`);
    const img = el('img');
    const full = work.url || placeholder('card', work.title);
    img.src = work.thumbUrl || full;
    img.alt = work.title || '插画作品';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('error', () => {
      if (img.getAttribute('src') !== full) img.src = full;
    });
    media.appendChild(img);
    const badge = statusBadge(work);
    if (badge) media.appendChild(badge);
    media.addEventListener('click', () => openWork(work));

    const like = el('button', 'work-like', `♥ ${work.likes}`);
    like.type = 'button';
    like.setAttribute('aria-pressed', String(Boolean(work.liked)));
    like.setAttribute('aria-label', work.liked ? '取消点赞' : '点赞');
    like.addEventListener('click', (event) => {
      event.stopPropagation();
      toggleLike(work, like);
    });
    const quickActions = el('div', 'work-quick-actions');
    quickActions.append(like, makeShareButton(work, 'work-share'));
    if (!work.mine) quickActions.appendChild(makeReportButton(work));
    media.appendChild(quickActions);

    const body = el('div', 'work-body');
    body.appendChild(el('h3', '', work.title || '未命名作品'));
    if (work.author) {
      const author = el('span', 'work-author');
      author.appendChild(avatar(work.author, 'avatar-sm'));
      author.appendChild(el('span', '', work.author.displayName));
      FA.ui.bindProfileHover(author, () => work.author);
      body.appendChild(author);
    }

    if (work.mine) {
      const remove = el('button', 'work-delete', '×');
      remove.type = 'button';
      remove.title = '删除作品';
      remove.setAttribute('aria-label', '删除作品');
      remove.addEventListener('click', (event) => {
        event.stopPropagation();
        removeWork(work);
      });
      body.appendChild(remove);
    }

    card.append(media, body);
    return card;
  }

  function render() {
    const grid = $('#illustGrid');
    const empty = $('#illustEmpty');
    const count = $('#illustCount');
    if (!grid) return;
    grid.textContent = '';

    const list = filteredWorks();
    const query = state.query.trim();
    if (count) {
      if (query) count.textContent = `${list.length} 张搜索结果`;
      else if (state.likedOnly) count.textContent = `${list.length} 张我点赞的插画`;
      else if (state.filter === 'reprint') count.textContent = `${list.length} 张转载作品`;
      else if (state.filter === 'mine') count.textContent = `${list.length} 张我的作品`;
      else count.textContent = `${list.length} 张作品`;
    }

    if (!list.length) {
      if (empty) {
        empty.hidden = false;
        const title = $('#illustEmptyTitle');
        const text = $('#illustEmptyText');
        const button = $('#illustEmptyBtn');
        if (query) {
          if (title) title.textContent = '没有找到相关作品';
          if (text) text.textContent = `没有找到与「${query}」相关的作品，换个关键词试试`;
          if (button) button.textContent = '清空搜索';
        } else if (state.filter === 'reprint') {
          if (title) title.textContent = '暂时还没有转载作品';
          if (text) text.textContent = '转载作品会收录在这里 ';
          if (button) button.textContent = '查看最新投稿';
        } else if (state.likedOnly) {
          if (title) title.textContent = '还没有点赞过插画';
          if (text) text.textContent = '去插画墙看看喜欢的作品吧';
        } else if (state.filter === 'mine') {
          if (title) title.textContent = '还没有属于你的作品';
          if (text) {
            text.textContent = FA.auth.isLoggedIn()
              ? '上传第一张插画'
              : '登录后即可上传插画，并在这里管理自己的作品 ';
          }
          if (button) button.textContent = FA.auth.isLoggedIn() ? '上传插画' : '去登录';
        } else {
          if (title) title.textContent = '还没有公开作品';
          if (text) text.textContent = '成为第一个上传插画的人吧！';
          if (button) button.textContent = '上传插画';
        }
      }
      return;
    }

    if (empty) empty.hidden = true;
    list.forEach((work) => grid.appendChild(makeTile(work)));
  }

  async function toggleLike(work, trigger) {
    if (!FA.auth.requireUser('登录后才能给喜欢的作品点个心')) return;
    try {
      const result = await FA.api.post('/api/like', { type: 'work', id: work.id });
      work.liked = result.liked;
      work.likes = result.likes;
      const stored = state.works.find((item) => item.id === work.id);
      if (stored) {
        stored.liked = result.liked;
        stored.likes = result.likes;
      }
      if (trigger) {
        trigger.textContent = `♥ ${result.likes}`;
        trigger.setAttribute('aria-pressed', String(result.liked));
      }
      const dialog = $('#workDialog');
      if (dialog && dialog.open && state.currentWork && state.currentWork.id === work.id) {
        renderDetail(state.currentWork);
      }
      if (state.likedOnly && !result.liked) await load();
    } catch (error) {
      toast(error.message || '点赞失败，请稍后再试', 'error');
    }
  }

  function makeCommentNode(comment) {
    const item = el('article', 'work-comment');
    const main = el('div', 'work-comment-main');
    const head = el('div', 'work-comment-head');
    if (comment.author) {
      const author = el('span', 'work-comment-author');
      author.appendChild(avatar(comment.author, 'avatar-sm'));
      author.appendChild(el('strong', '', comment.author.displayName || '匿名'));
      FA.ui.bindProfileHover(author, () => comment.author);
      head.appendChild(author);
    }
    const time = el('time', 'work-comment-time', timeAgo(comment.createdAt));
    if (comment.createdAt) time.dateTime = comment.createdAt;
    head.appendChild(time);
    const viewer = FA.auth.getUser();
    if (viewer && (comment.mine || viewer.isAdmin)) {
      const remove = el('button', 'work-comment-delete', '删除');
      remove.type = 'button';
      remove.setAttribute('aria-label', '删除这条评论');
      remove.addEventListener('click', () => deleteComment(comment));
      head.appendChild(remove);
    }
    main.appendChild(head);
    const body = el('p', 'work-comment-body');
    if (FA.reactions) FA.reactions.renderInto(body, comment.body);
    else body.textContent = comment.body;
    main.appendChild(body);
    item.appendChild(main);
    return item;
  }

  function renderComments(work) {
    const mount = $('#workCommentsMount');
    if (!mount || !work) return;
    if (state.commentPickerCleanup) {
      state.commentPickerCleanup();
      state.commentPickerCleanup = null;
    }
    mount.textContent = '';

    const section = el('section', 'work-comments');
    section.id = 'workComments';
    const head = el('header', 'work-comments-head');
    const title = el('h4');
    title.appendChild(document.createTextNode('评论 '));
    title.appendChild(
      el('span', 'work-comments-count', String(state.commentsWorkId === work.id ? state.comments.length : 0)),
    );
    head.appendChild(title);
    section.appendChild(head);

    let reactionControls = null;
    let commentTextarea = null;
    if (FA.auth.isLoggedIn()) {
      const form = el('form', 'work-comment-form');
      form.id = 'workCommentForm';
      const textarea = el('textarea', 'work-comment-input');
      textarea.name = 'body';
      textarea.rows = 3;
      textarea.maxLength = 500;
      textarea.placeholder = '写下你对这幅插画的想法…';
      textarea.setAttribute('aria-label', '评论内容');
      commentTextarea = textarea;
      const actions = el('div', 'work-comment-form-actions');
      const counter = el('span', 'work-comment-counter', '0 / 500');
      const submit = el('button', 'btn btn-primary work-comment-submit', '发表评论');
      submit.type = 'submit';
      submit.id = 'workCommentSubmit';
      const submitGroup = el('div', 'work-comment-submit-actions');
      actions.append(counter);
      if (FA.reactions) {
        const reactionWrap = el('div', 'reaction-controls');
        const reactionBtn = el('button', 'reaction-trigger');
        reactionBtn.type = 'button';
        reactionBtn.title = '插入站内表情包';
        reactionBtn.setAttribute('aria-label', '插入站内表情包');
        reactionBtn.appendChild(FA.reactions.icon());
        const picker = el('div', 'reaction-picker');
        picker.hidden = true;
        picker.setAttribute('aria-label', '站内表情包');
        reactionWrap.append(reactionBtn, picker);
        reactionControls = { button: reactionBtn, picker };
        submitGroup.appendChild(reactionWrap);
      }
      submitGroup.appendChild(submit);
      actions.appendChild(submitGroup);
      form.append(textarea, actions);
      textarea.addEventListener('input', () => {
        counter.textContent = `${textarea.value.length} / 500`;
      });
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        submitComment(work, form);
      });
      section.appendChild(form);
    } else {
      const hint = el('div', 'work-comment-login-hint');
      hint.appendChild(el('span', '', '登录后可以参与评论 '));
      const login = el('button', 'btn btn-ghost', '去登录');
      login.type = 'button';
      login.addEventListener('click', () => FA.auth.openAuth('login'));
      hint.appendChild(login);
      section.appendChild(hint);
    }

    const list = el('div', 'work-comment-list');
    list.id = 'workCommentList';
    if (state.commentsLoading) {
      list.appendChild(el('p', 'work-comment-state', '正在加载评论…'));
    } else if (state.commentsError) {
      const stateNode = el('p', 'work-comment-state is-error', state.commentsError);
      const retry = el('button', 'btn btn-ghost', '重新加载');
      retry.type = 'button';
      retry.addEventListener('click', () => loadComments(work.id));
      stateNode.appendChild(document.createTextNode(' '));
      stateNode.appendChild(retry);
      list.appendChild(stateNode);
    } else if (!state.comments.length) {
      list.appendChild(el('p', 'work-comment-state', '还没有评论，来留下第一条吧 '));
    } else {
      state.comments.forEach((comment) => list.appendChild(makeCommentNode(comment)));
    }
    section.appendChild(list);
    mount.appendChild(section);
    if (reactionControls && commentTextarea) {
      state.commentPickerCleanup = FA.reactions.createPicker({
        button: reactionControls.button,
        picker: reactionControls.picker,
        input: commentTextarea,
      });
    }
  }

  async function loadComments(workId) {
    if (!workId) return;
    state.commentsLoading = true;
    state.commentsError = '';
    if (state.currentWork?.id === workId) renderComments(state.currentWork);
    try {
      const data = await FA.api.get(`/api/works/${encodeURIComponent(workId)}/comments`);
      if (state.currentWork?.id !== workId) return;
      state.comments = data && Array.isArray(data.comments) ? data.comments : [];
    } catch (error) {
      if (state.currentWork?.id === workId) {
        state.commentsError = error.message || '评论加载失败，请稍后再试';
      }
    } finally {
      if (state.currentWork?.id === workId) {
        state.commentsLoading = false;
        renderComments(state.currentWork);
      }
    }
  }

  async function submitComment(work, form) {
    if (!FA.auth.requireUser('登录后才能发表评论')) return;
    const field = form.elements.body;
    const body = String(field?.value || '').trim();
    if (!body) {
      toast('评论不能为空', 'error');
      field?.focus();
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    if (button) {
      button.disabled = true;
      button.textContent = '发送中…';
    }
    try {
      const data = await FA.api.post(`/api/works/${encodeURIComponent(work.id)}/comments`, { body });
      if (state.currentWork?.id !== work.id) return;
      if (data && data.comment) state.comments.push(data.comment);
      state.commentsError = '';
      renderComments(work);
      toast('评论已发布', 'success');
    } catch (error) {
      toast(error.message || '评论发布失败，请稍后再试', 'error');
      if (button?.isConnected) {
        button.disabled = false;
        button.textContent = '发表评论';
      }
    }
  }

  async function deleteComment(comment) {
    const confirmed = await confirmAction({
      title: '删除评论',
      message: '确定要删除这条评论吗？删除后无法恢复',
      okText: '删除',
    });
    if (!confirmed) return;
    const workId = state.currentWork?.id;
    try {
      await FA.api.del(`/api/work-comments/${encodeURIComponent(comment.id)}`);
      state.comments = state.comments.filter((item) => item.id !== comment.id);
      if (state.currentWork && state.currentWork.id === workId) renderComments(state.currentWork);
      toast('评论已删除', 'success');
    } catch (error) {
      toast(error.message || '删除评论失败', 'error');
    }
  }

  function renderDetail(work) {
    const container = $('#workDetail');
    if (!container) return;
    container.textContent = '';

    const media = el('div', 'work-detail-media');
    const img = el('img');
    const full = work.url || placeholder('card', work.title);
    const status = el('p', 'preview-loading');
    status.hidden = true;
    setPreviewImage(
      img,
      work.thumbUrl || full,
      full,
      work.title || '插画作品',
      status,
    );
    media.appendChild(img);
    const preview = el('div', 'work-detail-preview');
    preview.append(media, status);

    const info = el('div', 'work-detail-info');
    info.appendChild(el('h3', '', work.title || '未命名作品'));

    const authorLine = el('div', 'work-detail-author');
    if (work.author) {
      authorLine.appendChild(avatar(work.author));
      authorLine.appendChild(el('span', '', work.author.displayName));
      if (work.createdAt) authorLine.appendChild(el('span', '', `· ${timeAgo(work.createdAt)}`));
      FA.ui.bindProfileHover(authorLine, () => work.author);
    }
    const badge = statusBadge(work, false);
    if (badge) authorLine.appendChild(badge);
    if (work.sourceUrl) {
      const source = el('a', 'work-source', '来源链接');
      source.href = work.sourceUrl;
      source.target = '_blank';
      source.rel = 'noopener noreferrer';
      authorLine.appendChild(source);
    }
    info.appendChild(authorLine);

    if (work.status === 'pending') {
      info.appendChild(el('p', 'status-notice', '该作品正在审核，只有你和管理员可以看'));
    } else if (work.status === 'rejected') {
      const reason = work.rejectionReason ? `原因：${work.rejectionReason}` : '';
      info.appendChild(el('p', 'status-notice', `该作品未通过审核，原因：${reason}`));
    } else if (work.official && work.reprint) {
      info.appendChild(el('p', 'status-notice', '转载作品'));
    } else if (work.reprint) {
      info.appendChild(el('p', 'status-notice', '这是一篇转载作品，请前往来源链接支持原作者 '));
    }

    if (work.description) {
      info.appendChild(el('p', 'work-detail-desc', work.description));
    }

    const actions = el('div', 'work-detail-actions');
    const like = el('button', 'like-btn', `♥ ${work.likes || 0}`);
    like.type = 'button';
    like.setAttribute('aria-pressed', String(Boolean(work.liked)));
    like.addEventListener('click', () => toggleLike(work, like));
    actions.appendChild(like);
    actions.appendChild(makeShareButton(work, 'btn btn-ghost work-share-btn'));
    const original = el('a', 'btn btn-ghost', '查看原图');
    original.href = work.url;
    original.target = '_blank';
    original.rel = 'noopener';
    actions.appendChild(original);
    if (!work.mine) actions.appendChild(makeReportButton(work, 'btn btn-ghost'));

    if (work.mine) {
      const remove = el('button', 'btn btn-ghost', '删除作品');
      remove.type = 'button';
      remove.addEventListener('click', () => removeWork(work));
      actions.appendChild(remove);
    }
    info.appendChild(actions);

    const commentsMount = el('div', 'work-comments-mount');
    commentsMount.id = 'workCommentsMount';
    container.append(preview, info, commentsMount);
    renderComments(work);
  }

  function syncWorkUrl(id) {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set('work', id);
    else url.searchParams.delete('work');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  }

  function openWork(work) {
    state.currentWork = work;
    state.comments = [];
    state.commentsWorkId = work.id;
    state.commentsLoading = true;
    state.commentsError = '';
    syncWorkUrl(work.id);
    renderDetail(work);
    openDialog($('#workDialog'));
    loadComments(work.id);
  }

  async function openWorkById(id) {
    if (!id) return false;
    const known = state.works.find((work) => work.id === id);
    if (known) {
      openWork(known);
      return true;
    }
    try {
      const data = await FA.api.get(`/api/works/${encodeURIComponent(id)}`);
      if (data?.work) {
        openWork(data.work);
        return true;
      }
    } catch (error) {
      toast(error.message || '作品不存在或未通过审核', 'error');
    }
    return false;
  }

  async function openLinkedWork() {
    const id = new URLSearchParams(window.location.search).get('work');
    if (!id) return false;
    return openWorkById(id);
  }

  async function removeWork(work) {
    const confirmed = await confirmAction({
      title: '删除作品',
      message: `确定要删除「${work.title || '未命名作品'}」吗？删除后无法恢复`,
      okText: '删除',
    });
    if (!confirmed) return;
    try {
      await FA.api.del(`/api/works/${encodeURIComponent(work.id)}`);
      toast('作品已删除', 'success');
      closeDialog($('#workDialog'));
      await load();
    } catch (error) {
      toast(error.message || '删除失败', 'error');
    }
  }

  const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
  const MAX_BYTES = 8 * 1024 * 1024;
  const COMPRESS_LIMIT = 6 * 1024 * 1024;

  function uploadError(message) {
    const node = $('#uploadForm')?.querySelector('[data-error]');
    if (!node) return;
    node.textContent = message || '';
    node.hidden = !message;
  }

  function setUploading(loading) {
    state.uploading = loading;
    const button = $('#uploadSubmit');
    if (!button) return;
    if (loading) {
      button.dataset.label = button.textContent;
      button.textContent = '发布中…';
      button.disabled = true;
    } else {
      button.textContent = button.dataset.label || '发布作品';
      button.disabled = false;
    }
  }

  function readAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('读取图片失败，请重试'));
      reader.readAsDataURL(file);
    });
  }

  function canvasToBlob(canvas, type, quality) {
    return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
  }

  async function compressImage(file) {
    const bitmap = await createImageBitmap(file);
    const originalWidth = bitmap.width;
    const originalHeight = bitmap.height;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    const attempts = [
      { edge: 1920, quality: 0.9 },
      { edge: 1600, quality: 0.85 },
      { edge: 1280, quality: 0.8 },
    ];
    let blob = null;
    let width = originalWidth;
    let height = originalHeight;

    for (const attempt of attempts) {
      const scale = Math.min(1, attempt.edge / Math.max(originalWidth, originalHeight));
      width = Math.max(1, Math.round(originalWidth * scale));
      height = Math.max(1, Math.round(originalHeight * scale));
      canvas.width = width;
      canvas.height = height;
      context.clearRect(0, 0, width, height);
      context.drawImage(bitmap, 0, 0, width, height);
      blob = await canvasToBlob(canvas, 'image/webp', attempt.quality);
      if (!blob) blob = await canvasToBlob(canvas, 'image/jpeg', attempt.quality);
      if (blob && blob.size <= COMPRESS_LIMIT) break;
    }

    if (typeof bitmap.close === 'function') bitmap.close();
    if (!blob) throw new Error('无法处理这张图片，请换一张试试');
    if (blob.size > MAX_BYTES) throw new Error('压缩后仍超过 8MB，请换一张更小的图片');
    const dataUrl = await readAsDataUrl(blob);
    return { dataUrl, width, height, size: blob.size };
  }

  async function processFile(file) {
    uploadError('');
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) {
      uploadError('仅支持 PNG / JPEG / WebP / GIF 图片');
      return;
    }
    if (file.size > MAX_BYTES) {
      uploadError('图片不能超过 8MB，请先压缩后再上传');
      return;
    }
    try {
      let dataUrl;
      let width = 0;
      let height = 0;
      let compressed = false;
      if (file.type === 'image/gif') {
        dataUrl = await readAsDataUrl(file);
      } else {
        const result = await compressImage(file);
        dataUrl = result.dataUrl;
        width = result.width;
        height = result.height;
        compressed = result.size < file.size;
      }
      state.upload = { dataUrl, width, height, name: file.name };

      const preview = $('#uploadPreview');
      if (preview) {
        preview.src = dataUrl;
        preview.hidden = false;
      }
      $('#dropzone')?.classList.add('has-image');

      const form = $('#uploadForm');
      const titleInput = form?.elements.title;
      if (titleInput && !titleInput.value) {
        titleInput.value = file.name.replace(/\.[^.]+$/, '').slice(0, 60);
      }
    } catch (error) {
      console.error('[upload]', error);
      uploadError(error.message || '图片处理失败');
    }
  }

  function syncReprintField() {
    const form = $('#uploadForm');
    const field = $('#uploadSourceField');
    if (!form || !field) return;
    const reprint = Boolean(form.elements.reprint && form.elements.reprint.value === '1');
    field.hidden = !reprint;
    const input = form.elements.sourceUrl;
    if (input) {
      input.required = reprint;
      if (!reprint) input.value = '';
    }
  }

  function resetUpload() {
    state.upload = null;
    const form = $('#uploadForm');
    form?.reset();
    const preview = $('#uploadPreview');
    if (preview) {
      preview.removeAttribute('src');
      preview.hidden = true;
    }
    const input = $('#uploadInput');
    if (input) input.value = '';
    $('#dropzone')?.classList.remove('has-image', 'is-drag');
    syncReprintField();
    uploadError('');
    setUploading(false);
  }

  function openUpload() {
    if (!FA.auth.requireUser('登录后就可以上传作品啦')) return;
    resetUpload();
    openDialog($('#uploadDialog'));
  }

  function syncTabs() {
    FA.ui.$$('#illustTabs [data-filter]').forEach((button) => {
      const active = button.dataset.filter === state.filter;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-selected', String(active));
    });
  }

  function filterFromUrl() {
    const value = new URLSearchParams(window.location.search).get('filter');
    if (value === 'official') return 'reprint';
    if (['new', 'hot', 'reprint', 'mine'].includes(value)) return value;
    return null;
  }

  function syncFilterUrl(filter) {
    const url = new URL(window.location.href);
    if (filter === 'new') url.searchParams.delete('filter');
    else url.searchParams.set('filter', filter);
    url.hash = '';
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}`);
  }

  function setFilter(filter, { updateUrl = true } = {}) {
    state.filter = filter;
    if (updateUrl) syncFilterUrl(filter);
    syncTabs();
    load();
  }

  async function submitUpload(event) {
    event.preventDefault();
    if (!FA.auth.requireUser('登录后就可以上传作品啦')) return;
    const form = $('#uploadForm');
    if (!form) return;
    if (!state.upload) {
      uploadError('请先选择一张图片');
      return;
    }
    const title = String(form.elements.title.value || '').trim();
    if (!title) {
      uploadError('请填写作品标题');
      return;
    }
    const reprint = Boolean(form.elements.reprint && form.elements.reprint.value === '1');
    const sourceUrl = String(form.elements.sourceUrl ? form.elements.sourceUrl.value : '').trim();
    if (reprint && !/^https?:\/\/\S+$/i.test(sourceUrl)) {
      uploadError('转载作品请填写有效的来源链接');
      return;
    }
    const confirmed = await confirmAction({
      title: '发布前须知',
      message:
        '1. 不得发布违法违规、诈骗、恶意推广、垃圾广告或危险链接 \n' +
        '2. 不得侵犯他人隐私、著作权或其他合法权益 \n' +
        '3. 不得未经授权传播受版权保护的内容 \n' +
        '4. 不得发布与站点主题明显无关且影响他人交流的内容 \n' +
        '5. 转载内容请务必添加出处链接  \n' +
        '你的插图会被上传至我们的AI服务商用于审核',
      okText: '我已知晓，继续发布',
      danger: false,
    });
    if (!confirmed) return;
    setUploading(true);
    uploadError('');
    try {
      await FA.api.post('/api/works', {
        title,
        description: String(form.elements.description.value || '').trim(),
        image: state.upload.dataUrl,
        width: state.upload.width,
        height: state.upload.height,
        reprint,
        sourceUrl,
      });
      toast('作品已发布', 'success');
      closeDialog($('#uploadDialog'));
      resetUpload();
      await load();
    } catch (error) {
      uploadError(error.message || '发布失败，请稍后再试');
    } finally {
      setUploading(false);
    }
  }

  function init() {
    const workDialog = $('#workDialog');
    if (workDialog && workDialog.dataset.refreshBound !== '1') {
      workDialog.dataset.refreshBound = '1';
      workDialog.addEventListener('close', () => {
        state.currentWork = null;
        state.comments = [];
        state.commentsWorkId = null;
        syncWorkUrl(null);
        if (state.commentPickerCleanup) {
          state.commentPickerCleanup();
          state.commentPickerCleanup = null;
        }
        load();
      });
    }

    const tabs = $('#illustTabs');
    tabs?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-filter]');
      if (!button) return;
      setFilter(button.dataset.filter);
    });

    const searchInput = $('#illustSearch');
    searchInput?.addEventListener('input', () => setQuery(searchInput.value));
    $('#illustSearchClear')?.addEventListener('click', () => {
      setQuery('');
      searchInput?.focus();
    });

    $('#illustUploadBtn')?.addEventListener('click', openUpload);
    $('#illustEmptyBtn')?.addEventListener('click', () => {
      if (state.query.trim()) setQuery('');
      else if (state.filter === 'mine' && !FA.auth.isLoggedIn()) FA.auth.openAuth('login');
      else if (state.filter === 'reprint') setFilter('new');
      else openUpload();
    });

    const input = $('#uploadInput');
    input?.addEventListener('change', () => {
      const file = input.files && input.files[0];
      if (file) processFile(file);
    });

    const dropzone = $('#dropzone');
    if (dropzone) {
      ['dragenter', 'dragover'].forEach((type) => {
        dropzone.addEventListener(type, (event) => {
          event.preventDefault();
          dropzone.classList.add('is-drag');
        });
      });
      ['dragleave', 'dragend'].forEach((type) => {
        dropzone.addEventListener(type, () => dropzone.classList.remove('is-drag'));
      });
      dropzone.addEventListener('drop', (event) => {
        event.preventDefault();
        dropzone.classList.remove('is-drag');
        const file = event.dataTransfer?.files?.[0];
        if (file) processFile(file);
      });
    }

    $('#uploadForm')?.addEventListener('submit', submitUpload);
    $('#uploadForm')?.addEventListener('input', () => uploadError(''));
    $('#uploadReprint')?.addEventListener('change', () => {
      syncReprintField();
      uploadError('');
    });

    if (state.unsubscribeAuth) state.unsubscribeAuth();
    state.unsubscribeAuth = FA.auth.onChange((user) => {
      const id = user ? user.id : null;
      if (state.viewerId === id) return;
      state.viewerId = id;
      if (state.currentWork && $('#workDialog')?.open) {
        renderDetail(state.currentWork);
        if (state.commentsWorkId) loadComments(state.commentsWorkId);
      }
      load();
    });
  }

  function mount(options = {}) {
    const grid = $('#illustGrid');
    if (!grid) return;
    state.mineOnly = Boolean(options.mine);
    state.likedOnly = Boolean(options.liked);
    const urlFilter = state.mineOnly ? 'mine' : state.likedOnly ? 'liked' : filterFromUrl();
    state.filter = urlFilter || (state.mineOnly ? 'mine' : state.likedOnly ? 'liked' : 'new');
    state.query = new URLSearchParams(window.location.search).get('q') || '';
    const user = FA.auth.getUser();
    state.viewerId = user ? user.id : null;
    if (!state.bound || state.boundTo !== grid) {
      state.bound = true;
      state.boundTo = grid;
      init();
    }
    syncSearchControls();
    syncTabs();
    return load().then(() => openLinkedWork());
  }

  function unmount() {
    if (state.unsubscribeAuth) {
      state.unsubscribeAuth();
      state.unsubscribeAuth = null;
    }
    state.bound = false;
    state.boundTo = null;
  }

  FA.works = { mount, unmount, setFilter, openUpload, openWorkById };



})();
