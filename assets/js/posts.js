(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, avatar, toast, timeAgo, confirmAction, shareLink } = FA.ui;

  const state = {
    posts: [],
    query: '',
    sort: 'new',
    mine: false,
    mineOnly: false,
    likedOnly: false,
    loading: false,
    loadingToken: 0,
    submitting: false,
    mounted: false,
    boundTo: null,
    searchTimer: null,
    pickerCleanup: null,
    commentPickerCleanup: null,
    unsubscribeAuth: null,
    commentsPost: null,
    comments: [],
    commentsLoading: false,
    commentsError: '',
  };

  const SEARCH_DELAY_MS = 260;
  const MAX_POST_LENGTH = 8000;

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderPostMarkdown(post, { detail = false } = {}) {
    if (!FA.markdown || typeof FA.markdown.render !== 'function') {
      return `<p>${escapeHtml(post.body || '').replace(/\n/g, '<br>')}</p>`;
    }
    const images = new Map(
      (Array.isArray(post.images) ? post.images : []).map((image) => [
        new URL(image.url, window.location.href).pathname,
        image,
      ]),
    );
    const escape = FA.markdown.escapeHtml;
    return FA.markdown.render(post.body, {
      imageResolver(rawUrl, alt) {
        let pathname;
        try {
          pathname = new URL(rawUrl, window.location.href).pathname;
        } catch {
          return '';
        }
        if (!pathname.startsWith('/post-image/')) return '';
        const image = images.get(pathname);
        if (image?.status === 'approved') {
          const src = detail
            ? image.url
            : image.thumbUrl || image.url || pathname;
          const fallback = detail ? '' : ` data-full-src="${escape(image.url)}"`;
          return `<img src="${escape(src)}" alt="${escape(alt)}" loading="${
            detail ? 'eager' : 'lazy'
          }" decoding="async"${fallback}>`;
        }
        if (!image) return '<span class="post-image-placeholder rejected">图片不可用</span>';
        return '<span class="post-image-placeholder rejected">图片未通过审核</span>';
      },
    });
  }

  function bindPostImageFallbacks(root) {
    root.querySelectorAll('img[data-full-src]').forEach((img) => {
      img.addEventListener('error', () => {
        const full = img.dataset.fullSrc;
        if (full && img.getAttribute('src') !== full) img.src = full;
      });
    });
  }

  function postSharePath(post) {
    const base = window.location.pathname.startsWith('/community') ? '/community' : '';
    return `${base}/posts?post=${encodeURIComponent(post.id)}`;
  }

  function makeShareButton(post, className) {
    const button = el('button', className, '分享');
    button.type = 'button';
    button.title = '复制帖子分享链接';
    button.setAttribute('aria-label', '分享帖子');
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      shareLink(postSharePath(post));
    });
    return button;
  }

  function makeReportButton(post, className = 'post-report-btn') {
    const button = el('button', className, '举报');
    button.type = 'button';
    button.title = '举报这条帖子';
    button.setAttribute('aria-label', '举报帖子');
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      FA.ui.reportContent({ type: 'post', id: post.id, title: post.title || '无标题帖子' });
    });
    return button;
  }

  function makeCommentIcon() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('class', 'post-stat-icon');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    const bubble = document.createElementNS(ns, 'path');
    bubble.setAttribute(
      'd',
      'M21 11.5a8.4 8.4 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7a8.5 8.5 0 0 1-.9-3.8A8.4 8.4 0 0 1 12.5 3h.5a8.5 8.5 0 0 1 8 8v.5Z',
    );
    svg.appendChild(bubble);
    return svg;
  }

  function makeCommentStat(post, className = '', valueId = '') {
    const stat = el('span', `post-stat post-comment-stat${className ? ` ${className}` : ''}`);
    stat.appendChild(makeCommentIcon());
    const value = el('span', 'post-stat-value', String(post.comments || 0));
    if (valueId) value.id = valueId;
    const label = `共 ${post.comments || 0} 条评论`;
    stat.title = label;
    stat.setAttribute('aria-label', label);
    stat.appendChild(value);
    return stat;
  }

  function syncPostLikeViews(post) {
    document.querySelectorAll('.post-card').forEach((card) => {
      if (card.dataset.postId !== post.id) return;
      const button = card.querySelector('.post-like');
      if (!button) return;
      button.textContent = `♥ ${post.likes || 0}`;
      button.classList.toggle('is-liked', Boolean(post.liked));
      button.setAttribute('aria-pressed', String(Boolean(post.liked)));
    });
    const detail = document.querySelector('#postDetailMount .post-detail-like');
    if (detail) {
      detail.textContent = `♥ ${post.likes || 0}`;
      detail.classList.toggle('is-liked', Boolean(post.liked));
      detail.setAttribute('aria-pressed', String(Boolean(post.liked)));
    }
  }

  function syncSearchControls() {
    const input = $('#postsSearch');
    const clear = $('#postsSearchClear');
    if (input && input.value !== state.query) input.value = state.query;
    if (clear) clear.hidden = !state.query;
  }

  function setQuery(value) {
    state.query = String(value || '').slice(0, 100);
    syncSearchControls();
    loadPosts();
  }

  async function loadPosts() {
    const token = ++state.loadingToken;
    state.loading = true;
    renderPosts();
    try {
      const params = new URLSearchParams();
      if (state.likedOnly) {
        params.set('liked', '1');
      } else {
        if (state.sort === 'liked' && !state.mine) params.set('sort', 'liked');
        if (state.mine) params.set('mine', '1');
      }
      if (state.query.trim()) params.set('q', state.query.trim());
      const query = params.toString();
      const data = await FA.api.get(`/api/posts${query ? `?${query}` : ''}`);
      if (token !== state.loadingToken) return;
      state.posts = data && Array.isArray(data.posts) ? data.posts : [];
    } catch (error) {
      if (token !== state.loadingToken) return;
      state.posts = [];
      toast(error.message || '帖子加载失败，请稍后再试', 'error');
    } finally {
      if (token === state.loadingToken) {
        state.loading = false;
        renderPosts();
      }
    }
  }
  async function toggleLike(post, trigger) {
    if (!FA.auth.requireUser('登录后才能给帖子点赞')) return;
    if (trigger) trigger.disabled = true;
    try {
      const result = await FA.api.post(`/api/posts/${encodeURIComponent(post.id)}/like`, {});
      post.liked = Boolean(result && result.liked);
      post.likes = Number(result && result.likes) || 0;
      const stored = state.posts.find((item) => item.id === post.id);
      if (stored) {
        stored.liked = post.liked;
        stored.likes = post.likes;
      }
      if ((state.sort === 'liked' && !state.likedOnly) || (state.likedOnly && !post.liked)) {
        await loadPosts();
      } else {
        syncPostLikeViews(post);
      }
    } catch (error) {
      toast(error.message || '点赞失败，请稍后再试', 'error');
    } finally {
      if (trigger?.isConnected) trigger.disabled = false;
    }
  }

  function updatePostCommentCount(post) {
    const count = Number(post.comments) || 0;
    const card = [...document.querySelectorAll('.post-card')].find(
      (node) => node.dataset.postId === post.id,
    );
    const cardStat = card?.querySelector('.post-comment-stat');
    if (cardStat) {
      const value = cardStat.querySelector('.post-stat-value');
      if (value) value.textContent = String(count);
      const label = `共 ${count} 条评论`;
      cardStat.title = label;
      cardStat.setAttribute('aria-label', label);
    }
    const detailCount = $('#postDetailCommentCount');
    if (detailCount && state.commentsPost?.id === post.id) {
      detailCount.textContent = String(count);
      const detailStat = detailCount.closest('.post-comment-stat');
      if (detailStat) {
        const label = `共 ${count} 条评论`;
        detailStat.title = label;
        detailStat.setAttribute('aria-label', label);
      }
    }
  }

  async function removePost(post) {
    const confirmed = await confirmAction({
      title: '删除帖子',
      message: `确定删除帖子「${post.title || '无标题帖子'}」吗？删除后无法恢复`,
      okText: '删除',
    });
    if (!confirmed) return;
    try {
      await FA.api.del(`/api/posts/${encodeURIComponent(post.id)}`);
      state.posts = state.posts.filter((item) => item.id !== post.id);
      if (state.commentsPost?.id === post.id) {
        state.commentsPost = null;
        FA.ui.closeDialog($('#postCommentsDialog'));
      }
      renderPosts();
      toast('帖子已删除', 'success');
    } catch (error) {
      toast(error.message || '删除失败，请稍后再试', 'error');
    }
  }

  function closeCommentPicker() {
    if (state.commentPickerCleanup) {
      state.commentPickerCleanup();
      state.commentPickerCleanup = null;
    }
  }

  function renderPostComments() {
    const mount = $('#postCommentsMount');
    if (!mount) return;
    closeCommentPicker();
    mount.textContent = '';
    const post = state.commentsPost;
    const title = $('#postCommentsTitle');
    if (title) title.textContent = post?.title ? `帖子详情 · ${post.title}` : '帖子详情';
    if (!post) return;

    if (FA.auth.isLoggedIn()) {
      const form = el('form', 'post-comment-form');
      const textarea = el('textarea', 'post-comment-input');
      textarea.name = 'body';
      textarea.rows = 3;
      textarea.maxLength = 500;
      textarea.placeholder = '写下你的评论…';
      textarea.setAttribute('aria-label', '帖子评论内容');
      const actions = el('div', 'post-comment-form-actions');
      const counter = el('span', 'post-comment-counter', '0 / 500');
      const right = el('div', 'post-comment-submit-actions');
      let reactionControls = null;
      if (FA.reactions) {
        const reactionWrap = el('div', 'reaction-controls');
        const reactionButton = el('button', 'reaction-trigger');
        reactionButton.type = 'button';
        reactionButton.title = '插入站内表情包';
        reactionButton.setAttribute('aria-label', '插入站内表情包');
        reactionButton.appendChild(FA.reactions.icon());
        const picker = el('div', 'reaction-picker');
        picker.hidden = true;
        picker.setAttribute('aria-label', '站内表情包');
        reactionWrap.append(reactionButton, picker);
        reactionControls = { button: reactionButton, picker };
        right.appendChild(reactionWrap);
      }
      const submit = el('button', 'btn btn-primary', '发表评论');
      submit.type = 'submit';
      right.appendChild(submit);
      actions.append(counter, right);
      textarea.addEventListener('input', () => {
        counter.textContent = `${textarea.value.length} / 500`;
      });
      form.append(textarea, actions);
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const body = textarea.value.trim();
        if (!body) {
          toast('评论不能为空', 'error');
          textarea.focus();
          return;
        }
        submit.disabled = true;
        submit.textContent = '发送中…';
        try {
          const data = await FA.api.post(`/api/posts/${encodeURIComponent(post.id)}/comments`, { body });
          if (data?.comment) state.comments.push(data.comment);
          post.comments = (post.comments || 0) + 1;
          updatePostCommentCount(post);
          renderPostComments();
          toast('评论已发布', 'success');
        } catch (error) {
          toast(error.message || '评论发布失败', 'error');
          submit.disabled = false;
          submit.textContent = '发表评论';
        }
      });
      mount.appendChild(form);
      if (reactionControls) {
        state.commentPickerCleanup = FA.reactions.createPicker({
          button: reactionControls.button,
          picker: reactionControls.picker,
          input: textarea,
        });
      }
    } else {
      const hint = el('div', 'work-comment-login-hint');
      hint.appendChild(el('span', '', '登录后可以参与评论 '));
      const login = el('button', 'btn btn-ghost', '去登录');
      login.type = 'button';
      login.addEventListener('click', () => FA.auth.openAuth('login'));
      hint.appendChild(login);
      mount.appendChild(hint);
    }

    const list = el('div', 'post-comment-list');
    if (state.commentsLoading) {
      list.appendChild(el('p', 'post-comment-state', '正在加载评论…'));
    } else if (state.commentsError) {
      list.appendChild(el('p', 'post-comment-state is-error', state.commentsError));
    } else if (!state.comments.length) {
      list.appendChild(el('p', 'post-comment-state', '还没有评论，来留下第一条吧'));
    } else {
      state.comments.forEach((comment) => {
        const item = el('article', 'post-comment');
        const head = el('div', 'post-comment-head');
        if (comment.author) {
          const author = el('span', 'post-comment-author');
          author.appendChild(avatar(comment.author, 'avatar-sm'));
          author.appendChild(el('strong', '', comment.author.displayName || '匿名'));
          FA.ui.bindProfileHover(author, () => comment.author);
          head.appendChild(author);
        }
        const time = el('time', '', timeAgo(comment.createdAt));
        if (comment.createdAt) time.dateTime = comment.createdAt;
        head.appendChild(time);
        const viewer = FA.auth.getUser();
        if (viewer && (comment.mine || viewer.isAdmin)) {
          const remove = el('button', 'post-comment-delete', '删除');
          remove.type = 'button';
          remove.addEventListener('click', async () => {
            const ok = await confirmAction({
              title: '删除评论',
              message: '确定删除这条评论吗？',
              okText: '删除',
            });
            if (!ok) return;
            try {
              await FA.api.del(`/api/post-comments/${encodeURIComponent(comment.id)}`);
              state.comments = state.comments.filter((entry) => entry.id !== comment.id);
              post.comments = Math.max(0, (post.comments || 0) - 1);
              updatePostCommentCount(post);
              renderPostComments();
              toast('评论已删除', 'success');
            } catch (error) {
              toast(error.message || '删除评论失败', 'error');
            }
          });
          head.appendChild(remove);
        }
        item.appendChild(head);
        const body = el('p', 'post-comment-body');
        if (FA.reactions) FA.reactions.renderInto(body, comment.body);
        else body.textContent = comment.body;
        item.appendChild(body);
        list.appendChild(item);
      });
    }
    mount.appendChild(list);
  }

  async function loadPostComments(post) {
    state.commentsLoading = true;
    state.commentsError = '';
    renderPostComments();
    try {
      const data = await FA.api.get(`/api/posts/${encodeURIComponent(post.id)}/comments`);
      if (state.commentsPost?.id !== post.id) return;
      state.comments = data && Array.isArray(data.comments) ? data.comments : [];
      post.comments = state.comments.length;
      updatePostCommentCount(post);
    } catch (error) {
      if (state.commentsPost?.id === post.id) state.commentsError = error.message || '评论加载失败';
    } finally {
      if (state.commentsPost?.id === post.id) {
        state.commentsLoading = false;
        renderPostComments();
      }
    }
  }

  function renderPostDetail(post) {
    const mount = $('#postDetailMount');
    if (!mount) return;
    mount.textContent = '';
    const article = el('article', 'post-detail-card');
    const head = el('header', 'post-detail-head');
    if (post.author) {
      const author = el('div', 'post-author');
      author.appendChild(avatar(post.author, 'avatar-md'));
      const identity = el('div', 'post-author-text');
      identity.appendChild(el('strong', '', post.author.displayName || '匿名'));
      identity.appendChild(el('span', '', `@${post.author.username || '—'}`));
      author.appendChild(identity);
      FA.ui.bindProfileHover(author, () => post.author);
      head.appendChild(author);
    } else {
      head.appendChild(el('strong', 'post-author-fallback', '已注销用户'));
    }
    const meta = el('div', 'post-meta');
    if (post.mine) meta.appendChild(el('span', 'post-badge', '我的帖子'));
    const time = el('time', '', timeAgo(post.createdAt));
    if (post.createdAt) time.dateTime = post.createdAt;
    meta.appendChild(time);
    head.appendChild(meta);
    article.appendChild(head);

    if (post.title) article.appendChild(el('h2', 'post-detail-title', post.title));
    if (post.body) {
      const body = el('div', 'post-detail-body markdown-body');
      body.innerHTML = renderPostMarkdown(post, { detail: true });
      bindPostImageFallbacks(body);
      article.appendChild(body);
    } else {
      article.appendChild(el('p', 'post-detail-empty', '这条帖子没有正文'));
    }

    const footer = el('footer', 'post-detail-actions');
    const like = el(
      'button',
      `like-btn post-detail-like${post.liked ? ' is-liked' : ''}`,
      `♥ ${post.likes || 0}`,
    );
    like.type = 'button';
    like.setAttribute('aria-pressed', String(Boolean(post.liked)));
    like.setAttribute('aria-label', post.liked ? '取消点赞' : '点赞这条帖子');
    like.addEventListener('click', () => toggleLike(post, like));
    footer.appendChild(like);
    footer.appendChild(
      makeCommentStat(post, 'post-detail-comment-count', 'postDetailCommentCount'),
    );
    footer.appendChild(makeShareButton(post, 'btn btn-ghost post-share-btn'));
    if (!post.mine) footer.appendChild(makeReportButton(post, 'btn btn-ghost post-report-btn'));

    const viewer = FA.auth.getUser();
    if (post.mine || viewer?.isAdmin) {
      const remove = el('button', 'btn btn-ghost post-delete-btn', '删除帖子');
      remove.type = 'button';
      remove.addEventListener('click', () => removePost(post));
      footer.appendChild(remove);
    }
    article.appendChild(footer);
    mount.appendChild(article);
  }

  function syncPostUrl(id) {
    const url = new URL(window.location.href);
    if (id) url.searchParams.set('post', id);
    else url.searchParams.delete('post');
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  }

  function openPostDetail(post) {
    if (!post) return;
    state.commentsPost = post;
    state.comments = [];
    state.commentsLoading = true;
    state.commentsError = '';
    syncPostUrl(post.id);
    renderPostDetail(post);
    renderPostComments();
    const dialog = $('#postCommentsDialog');
    if (dialog) FA.ui.openDialog(dialog);
    loadPostComments(post);
  }

  async function openPostById(id) {
    if (!id) return false;
    const known = state.posts.find((post) => post.id === id);
    if (known) {
      openPostDetail(known);
      return true;
    }
    try {
      const data = await FA.api.get(`/api/posts/${encodeURIComponent(id)}`);
      if (data?.post) {
        openPostDetail(data.post);
        return true;
      }
    } catch (error) {
      toast(error.message || '帖子不存在或已删除', 'error');
    }
    return false;
  }

  async function openLinkedPost() {
    const id = new URLSearchParams(window.location.search).get('post');
    if (!id) return false;
    return openPostById(id);
  }

  function makePostCard(post) {
    const card = el('article', 'post-card');
    card.dataset.postId = post.id;
    const head = el('header', 'post-card-head');
    if (post.author) {
      const author = el('div', 'post-author');
      author.appendChild(avatar(post.author, 'avatar-sm'));
      const identity = el('div', 'post-author-text');
      identity.appendChild(el('strong', '', post.author.displayName || '匿名'));
      identity.appendChild(el('span', '', `@${post.author.username || '—'}`));
      author.appendChild(identity);
      FA.ui.bindProfileHover(author, () => post.author);
      head.appendChild(author);
    } else {
      head.appendChild(el('strong', 'post-author-fallback', '已注销用户'));
    }
    const meta = el('div', 'post-meta');
    if (post.mine) meta.appendChild(el('span', 'post-badge', '我的帖子'));
    const time = el('time', '', timeAgo(post.createdAt));
    if (post.createdAt) time.dateTime = post.createdAt;
    meta.appendChild(time);
    head.appendChild(meta);
    card.appendChild(head);

    if (post.title) card.appendChild(el('h3', 'post-title', post.title));
    const body = el('div', 'post-body markdown-body');
    body.innerHTML = renderPostMarkdown(post);
    bindPostImageFallbacks(body);
    card.appendChild(body);

    const footer = el('footer', 'post-card-foot');
    const actions = el('div', 'post-foot-actions');
    const like = el('button', `like-btn post-like${post.liked ? ' is-liked' : ''}`, `♥ ${post.likes || 0}`);
    like.type = 'button';
    like.setAttribute('aria-pressed', String(Boolean(post.liked)));
    like.setAttribute('aria-label', post.liked ? '取消点赞' : '点赞这条帖子');
    like.addEventListener('click', () => toggleLike(post, like));
    actions.appendChild(like);
    actions.appendChild(makeCommentStat(post));
    actions.appendChild(makeShareButton(post, 'post-share-btn'));
    if (!post.mine) actions.appendChild(makeReportButton(post));
    const viewer = FA.auth.getUser();
    if (post.mine || viewer?.isAdmin) {
      const remove = el('button', 'post-delete-btn', '删除');
      remove.type = 'button';
      remove.addEventListener('click', () => removePost(post));
      actions.appendChild(remove);
    }
    footer.appendChild(actions);
    footer.appendChild(el('span', 'post-foot-note', 'FanAiri'));
    card.appendChild(footer);
    card.classList.add('is-clickable');
    card.title = '点击查看帖子详情';
    card.addEventListener('click', (event) => {
      if (event.target.closest('button, a, input, textarea, select, .post-stat')) return;
      openPostDetail(post);
    });
    return card;
  }

  function renderPosts() {
    const grid = $('#postsGrid');
    const empty = $('#postsEmpty');
    if (!grid) return;
    const count = $('#postsCount');
    if (count) {
      count.textContent = state.loading
        ? '加载中…'
        : state.query.trim()
          ? `找到 ${state.posts.length} 条`
          : state.likedOnly
            ? `${state.posts.length} 条我点赞的帖子`
            : state.mine
              ? `${state.posts.length} 条我的帖子`
              : `${state.posts.length} 条帖子`;
    }
    grid.textContent = '';
    if (state.loading) {
      const loading = el('div', 'post-grid-state');
      loading.appendChild(el('span', 'post-loading-dot'));
      loading.appendChild(el('span', '', '正在加载帖子…'));
      grid.appendChild(loading);
      if (empty) empty.hidden = true;
      return;
    }
    if (!state.posts.length) {
      if (empty) {
        empty.hidden = false;
        const title = empty.querySelector('h3');
        const text = empty.querySelector('p');
        if (state.likedOnly) {
          if (title) title.textContent = '还没有点赞过帖子';
          if (text) text.textContent = '去帖子广场看看大家分享的内容吧';
        } else if (state.mine) {
          if (title) title.textContent = '你还没有发布帖子';
          if (text) text.textContent = '点击右上角「发布帖子」分享第一条内容吧';
        } else if (state.query.trim()) {
          if (title) title.textContent = '没有找到匹配的帖子';
          if (text) text.textContent = '换一个关键词试试，或者发布你的第一帖';
        } else {
          if (title) title.textContent = '还没有帖子';
          if (text) text.textContent = '成为第一个在这里分享爱莉相关想法的人吧';
        }
      }
      return;
    }
    if (empty) empty.hidden = true;
    const fragment = document.createDocumentFragment();
    state.posts.forEach((post) => fragment.appendChild(makePostCard(post)));
    grid.appendChild(fragment);
  }


  function cleanupPicker() {
    if (state.pickerCleanup) {
      state.pickerCleanup();
      state.pickerCleanup = null;
    }
  }

  function updateCounter(counter, input) {
    const length = Array.from(input.value || '').length;
    counter.textContent = `${length} / ${MAX_POST_LENGTH}`;
    counter.classList.toggle('is-near-limit', length > MAX_POST_LENGTH * 0.9);
  }

  function renderComposer() {
    const mount = $('#postFormMount');
    if (!mount) return;
    cleanupPicker();
    mount.textContent = '';
    const user = FA.auth.getUser();
    if (!user) return;

    const composer = el('section', 'post-composer post-dialog-composer');
    const head = el('header', 'post-composer-head');
    const title = el('div');
    title.appendChild(el('h3', '', '发布帖子'));
    title.appendChild(el('p', '', '发布时请注意不要包含违规内容'));
    head.appendChild(title);
    composer.appendChild(head);

    const form = el('form', 'post-form');
    form.noValidate = true;
    const titleInput = el('input', 'post-title-input');
    titleInput.id = 'postTitle';
    titleInput.name = 'title';
    titleInput.type = 'text';
    titleInput.maxLength = 80;
    titleInput.required = true;
    titleInput.placeholder = '帖子标题';
    titleInput.setAttribute('aria-label', '帖子标题（必填）');
    titleInput.setAttribute('aria-required', 'true');
    form.appendChild(titleInput);
    const textarea = el('textarea', 'post-input');
    textarea.id = 'postInput';
    textarea.name = 'body';
    textarea.rows = 5;
    textarea.maxLength = MAX_POST_LENGTH;
    textarea.placeholder = '正文';
    textarea.setAttribute('aria-label', '帖子正文（选填）');
    form.appendChild(textarea);

    const actions = el('div', 'post-composer-actions');
    const left = el('div', 'post-composer-tools');
    const imageLabel = el('label', 'btn btn-ghost post-image-btn');
    const imageText = el('span', '', '＋ 添加图片');
    const imageInput = el('input');
    imageInput.type = 'file';
    imageInput.accept = 'image/png,image/jpeg,image/webp,image/gif';
    imageInput.hidden = true;
    imageLabel.append(imageText, imageInput);
    left.appendChild(imageLabel);

    if (FA.reactions) {
      const reactionWrap = el('div', 'reaction-controls');
      const reactionButton = el('button', 'btn btn-ghost reaction-btn');
      reactionButton.type = 'button';
      reactionButton.setAttribute('aria-expanded', 'false');
      reactionButton.appendChild(FA.reactions.icon());
      reactionButton.appendChild(el('span', '', '表情包'));
      const picker = el('div', 'reaction-picker');
      picker.hidden = true;
      picker.setAttribute('aria-label', '站内表情包');
      reactionWrap.append(reactionButton, picker);
      state.pickerCleanup = FA.reactions.createPicker({
        button: reactionButton,
        picker,
        input: textarea,
      });
      left.appendChild(reactionWrap);
    }

    const right = el('div', 'post-composer-submit');
    const counter = el('span', 'post-counter', `0 / ${MAX_POST_LENGTH}`);
    const submit = el('button', 'btn btn-primary', '发布帖子');
    submit.type = 'submit';
    right.append(counter, submit);
    actions.append(left, right);
    form.appendChild(actions);
    form.appendChild(
      el('p', 'post-form-hint', ' 支持 Markdown，例如 **加粗**、- 列表、[链接](https://…)'),
    );

    textarea.addEventListener('input', () => updateCounter(counter, textarea));
    updateCounter(counter, textarea);

    imageInput.addEventListener('change', async () => {
      const file = imageInput.files && imageInput.files[0];
      if (!file) return;
      if (!/^image\/(png|jpeg|webp|gif)$/i.test(file.type)) {
        toast('仅支持 PNG / JPEG / WebP / GIF 图片', 'error');
        imageInput.value = '';
        return;
      }
      if (file.size > 8 * 1024 * 1024) {
        toast('图片不能超过 8 MB', 'error');
        imageInput.value = '';
        return;
      }
      imageInput.disabled = true;
      imageLabel.classList.add('is-loading');
      imageText.textContent = '上传中…';
      try {
        const dataUrl = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('读取图片失败'));
          reader.readAsDataURL(file);
        });
        const result = await FA.api.post('/api/posts/image', { image: dataUrl });
        const snippet = `\n![图片](${result.url})\n`;
        const start = textarea.selectionStart ?? textarea.value.length;
        const end = textarea.selectionEnd ?? start;
        textarea.setRangeText(snippet, start, end, 'end');
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
        updateCounter(counter, textarea);
        toast('图片已插入帖子', 'success');
      } catch (error) {
        toast(error.message || '图片上传失败', 'error');
      } finally {
        imageInput.disabled = false;
        imageLabel.classList.remove('is-loading');
        imageText.textContent = '＋ 添加图片';
        imageInput.value = '';
      }
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!FA.auth.requireUser('登录后才能发布帖子')) return;
      const title = titleInput.value.trim();
      const body = textarea.value.trim();
      if (!title) {
        toast('请填写帖子标题', 'error');
        titleInput.focus();
        return;
      }
      if (state.submitting) return;
      const confirmed = await FA.ui.confirmAction({
        title: '发布前须知',
        message:
          '1. 不得发布违法违规、诈骗、恶意推广、垃圾广告或危险链接 \n' +
          '2. 不得侵犯他人隐私、著作权或其他合法权益 \n' +
          '3. 不得未经授权传播受版权保护的内容 \n' +
          '4. 不得发布与站点主题明显无关且影响他人交流的内容 \n' +
          '详细内容请查看社区规范 ',
        okText: '我已知晓，继续发布',
        danger: false,
      });
      if (!confirmed) return;
      state.submitting = true;
      submit.disabled = true;
      submit.textContent = '发布中…';
      try {
        await FA.api.post('/api/posts', { title, body });
        titleInput.value = '';
        textarea.value = '';
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
        updateCounter(counter, textarea);
        toast('帖子已发布', 'success');
        FA.ui.closeDialog($('#postDialog'));
        await loadPosts();
      } catch (error) {
        toast(error.message || '发布失败，请稍后再试', 'error');
      } finally {
        state.submitting = false;
        submit.disabled = false;
        submit.textContent = '发布帖子';
      }
    });

    composer.appendChild(form);
    mount.appendChild(composer);
  }
  function openPostDialog() {
    if (!FA.auth.requireUser('登录后才能发布帖子')) return;
    renderComposer();
    const dialog = $('#postDialog');
    if (!dialog) return;
    FA.ui.openDialog(dialog);
    window.setTimeout(() => $('#postInput')?.focus(), 50);
  }

  function bindToolbar() {
    const detailDialog = $('#postCommentsDialog');
    if (detailDialog && detailDialog.dataset.refreshBound !== '1') {
      detailDialog.dataset.refreshBound = '1';
      detailDialog.addEventListener('close', () => {
        state.commentsPost = null;
        state.comments = [];
        syncPostUrl(null);
        closeCommentPicker();
        loadPosts();
      });
    }
    $('#postPublishBtn')?.addEventListener('click', openPostDialog);
    const search = $('#postsSearch');
    const clear = $('#postsSearchClear');
    const sort = $('#postsSort');
    if (search) {
      search.addEventListener('input', () => {
        if (state.searchTimer) clearTimeout(state.searchTimer);
        state.searchTimer = window.setTimeout(() => {
          state.searchTimer = null;
          setQuery(search.value);
        }, SEARCH_DELAY_MS);
      });
    }
    if (clear) {
      clear.addEventListener('click', () => {
        if (state.searchTimer) {
          clearTimeout(state.searchTimer);
          state.searchTimer = null;
        }
        setQuery('');
        search?.focus();
      });
    }
    if (sort) {
      sort.addEventListener('click', (event) => {
        const target = event.target.closest('[data-sort]');
        if (!target) return;
        const selected = target.dataset.sort;
        if (selected === 'mine') {
          if (!FA.auth.requireUser('登录后查看我的帖子')) return;
          state.mine = true;
          state.sort = 'new';
        } else {
          state.mine = false;
          state.sort = selected === 'liked' ? 'liked' : 'new';
        }
        sort.querySelectorAll('[data-sort]').forEach((node) => {
          const active = node.dataset.sort === (state.mine ? 'mine' : state.sort);
          node.classList.toggle('is-active', active);
          node.setAttribute('aria-selected', String(active));
        });
        loadPosts();
      });
    }
  }

  async function mount(options = {}) {
    const grid = $('#postsGrid');
    if (!grid) return;
    state.mounted = true;
    state.boundTo = grid;
    state.mineOnly = Boolean(options.mine);
    state.likedOnly = Boolean(options.liked);
    const url = new URL(window.location.href);
    state.query = url.searchParams.get('q') || '';
    state.mine = state.mineOnly || (!state.likedOnly && url.searchParams.get('mine') === '1');
    state.sort =
      url.searchParams.get('sort') === 'liked' && !state.mine && !state.likedOnly ? 'liked' : 'new';
    const sort = $('#postsSort');
    const selectSort = () => {
      sort?.querySelectorAll('[data-sort]').forEach((node) => {
        const active = node.dataset.sort === (state.mine ? 'mine' : state.sort);
        node.classList.toggle('is-active', active);
        node.setAttribute('aria-selected', String(active));
      });
    };
    selectSort();
    syncSearchControls();
    bindToolbar();
    let firstAuth = true;
    state.unsubscribeAuth = FA.auth.onChange(() => {
      if (!state.mounted) return;
      if (!FA.auth.getUser()) {
        const dialog = $('#postDialog');
        if (dialog?.open) FA.ui.closeDialog(dialog);
      }
      renderComposer();
      if (!firstAuth) loadPosts();
      firstAuth = false;
    });
    renderComposer();
    await loadPosts();
    await openLinkedPost();
  }

  function unmount() {
    state.mounted = false;
    state.boundTo = null;
    cleanupPicker();
    closeCommentPicker();
    state.commentsPost = null;
    state.comments = [];
    if (state.searchTimer) {
      clearTimeout(state.searchTimer);
      state.searchTimer = null;
    }
    if (state.unsubscribeAuth) {
      state.unsubscribeAuth();
      state.unsubscribeAuth = null;
    }
  }

  FA.posts = { mount, unmount, openPostById, renderCard: makePostCard };
})();

