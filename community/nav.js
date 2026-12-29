(function () {
  const FA = (window.FA = window.FA || {});
  const production = /(^|\.)fanairi\.top$/i.test(window.location.hostname);

  function communityPath(path) {
    return production ? path : `/community${path}`;
  }

  function hotScore(item) {
    return (Number(item.likes) || 0) * 2 + (Number(item.comments) || 0) * 3;
  }

  function sortHot(items) {
    return [...items]
      .sort((a, b) => {
        const diff = hotScore(b) - hotScore(a);
        if (diff !== 0) return diff;
        return (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0);
      })
      .slice(0, 3);
  }

  function plainExcerpt(value, limit = 90) {
    const text = String(value || '')
      .replace(/!\[[^\]]*]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]+)]\([^)]*\)/g, '$1')
      .replace(/[#>*_`~-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return text.length > limit ? `${text.slice(0, limit)}…` : text;
  }

  function renderWorks(list) {
    const mount = document.getElementById('communityHotWorks');
    if (!mount) return;
    mount.textContent = '';
    if (!list.length) {
      mount.appendChild(FA.ui.el('p', 'community-hot-state', '暂时还没有插画作品'));
      return;
    }
    list.forEach((work) => {
      const card = FA.ui.el('a', 'community-hot-card');
      card.href = `${communityPath('/illustrations')}?work=${encodeURIComponent(work.id)}`;
      const image = FA.ui.el('img', 'community-hot-thumb');
      image.src = work.thumbUrl || work.url || '';
      image.alt = work.title || '插画作品';
      image.loading = 'lazy';
      image.decoding = 'async';
      card.appendChild(image);
      const main = FA.ui.el('span', 'community-hot-card-main');
      main.appendChild(FA.ui.el('strong', 'community-hot-title', work.title || '未命名作品'));
      main.appendChild(
        FA.ui.el(
          'span',
          'community-hot-excerpt',
          plainExcerpt(work.description) || '点击查看这幅插画',
        ),
      );
      const meta = FA.ui.el('span', 'community-hot-meta');
      meta.appendChild(
        FA.ui.el('span', '', work.author?.displayName || '已注销用户'),
      );
      meta.appendChild(
        FA.ui.el(
          'span',
          'community-hot-stats',
          `♥ ${work.likes || 0} · 评论 ${work.comments || 0}`,
        ),
      );
      main.appendChild(meta);
      card.appendChild(main);
      mount.appendChild(card);
    });
  }

  function renderPosts(list) {
    const mount = document.getElementById('communityHotPosts');
    if (!mount) return;
    mount.textContent = '';
    if (!list.length) {
      mount.appendChild(FA.ui.el('p', 'community-hot-state', '暂时还没有帖子'));
      return;
    }
    list.forEach((post) => {
      if (FA.posts?.renderCard) {
        const card = FA.posts.renderCard(post);
        card.classList.add('community-hot-post-card');
        mount.appendChild(card);
        return;
      }
      const card = FA.ui.el('a', 'community-hot-card community-hot-post-card');
      card.href = `${communityPath('/posts')}?post=${encodeURIComponent(post.id)}`;
      const main = FA.ui.el('span', 'community-hot-card-main');
      main.appendChild(FA.ui.el('strong', 'community-hot-title', post.title || '无标题帖子'));
      main.appendChild(
        FA.ui.el('span', 'community-hot-excerpt', plainExcerpt(post.body) || '点击查看帖子'),
      );
      const meta = FA.ui.el('span', 'community-hot-meta');
      meta.appendChild(FA.ui.el('span', '', post.author?.displayName || '已注销用户'));
      meta.appendChild(
        FA.ui.el(
          'span',
          'community-hot-stats',
          `♥ ${post.likes || 0} · 评论 ${post.comments || 0}`,
        ),
      );
      main.appendChild(meta);
      card.appendChild(main);
      mount.appendChild(card);
    });
  }

  async function loadHot() {
    const [worksResult, postsResult] = await Promise.allSettled([
      FA.api.get('/api/works?sort=hot'),
      FA.api.get('/api/posts?sort=liked'),
    ]);
    if (worksResult.status === 'fulfilled') {
      const works = Array.isArray(worksResult.value?.works) ? worksResult.value.works : [];
      renderWorks(sortHot(works));
    } else {
      const mount = document.getElementById('communityHotWorks');
      if (mount) {
        mount.textContent = '';
        mount.appendChild(FA.ui.el('p', 'community-hot-state', '热门插画加载失败，请稍后再试'));
      }
    }
    if (postsResult.status === 'fulfilled') {
      const posts = Array.isArray(postsResult.value?.posts) ? postsResult.value.posts : [];
      renderPosts(sortHot(posts));
    } else {
      const mount = document.getElementById('communityHotPosts');
      if (mount) {
        mount.textContent = '';
        mount.appendChild(FA.ui.el('p', 'community-hot-state', '热门帖子加载失败，请稍后再试'));
      }
    }
    FA.ui.initReveal();
  }

  function bindPostDialogCleanup() {
    const dialog = document.getElementById('postCommentsDialog');
    if (!dialog) return;
    dialog.addEventListener('close', () => {
      const url = new URL(window.location.href);
      if (!url.searchParams.has('post')) return;
      url.searchParams.delete('post');
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
    });
  }

  async function boot() {
    bindPostDialogCleanup();
    if (FA.auth?.refresh) await FA.auth.refresh().catch(() => {});
    await loadHot();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      boot().catch((error) => console.error('[community-nav]', error));
    });
  } else {
    boot().catch((error) => console.error('[community-nav]', error));
  }
})();
