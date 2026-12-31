(function () {
  const FA = (window.FA = window.FA || {});
  const production = /(^|\.)fanairi\.top$/i.test(window.location.hostname);
  const mainOrigin = 'https://airi.fanairi.top';
  const communityOrigin = 'https://community.fanairi.top';
  const chibiOrigin = 'https://chibi.fanairi.top';
  const playgroundOrigin = 'https://playground.fanairi.top';
  const navOrigin = 'https://fanairi.top';
  const docsOrigin = 'https://docs.fanairi.top';

  const mainUrl = (path = '/') => (production ? `${mainOrigin}${path}` : path);
  const communityUrl = (path = '/illustrations') =>
    production ? `${communityOrigin}${path}` : `/community${path}`;
  const communityNavUrl = () => (production ? `${communityOrigin}/` : '/community/nav');
  const chibiUrl = (path = '/home') => (production ? `${chibiOrigin}${path}` : path);
  const playgroundUrl = (path = '/') => (production ? `${playgroundOrigin}${path}` : '/playground');
  const navUrl = () => (production ? `${navOrigin}/` : '/nav');
  const docsUrl = (path = '/docs/privacy') => {
    if (!production) return path;
    const stripped = path.replace(/^\/docs(?=\/|$)/, '') || '/privacy';
    return `${docsOrigin}${stripped}`;
  };

  function syncSiteLinks() {
    document.querySelectorAll('[data-nav-home]').forEach((link) => {
      link.href = navUrl();
      link.dataset.externalConfirm = 'false';
    });
    document.querySelectorAll('[data-main-home]').forEach((link) => {
      link.href = mainUrl('/');
      link.dataset.externalConfirm = 'false';
    });
    document.querySelectorAll('[data-main-page]').forEach((link) => {
      link.href = mainUrl(link.dataset.mainPage || '/');
      link.dataset.externalConfirm = 'false';
    });
    document.querySelectorAll('[data-main-doc]').forEach((link) => {
      const path = link.getAttribute('href') || '/docs/privacy';
      link.href = docsUrl(path);
      link.dataset.externalConfirm = 'false';
    });
    document.querySelectorAll('[data-sekai-home]').forEach((link) => {
      link.href = chibiUrl('/home');
      link.dataset.externalConfirm = 'false';
    });
    document.querySelectorAll('[data-sekai-my]').forEach((link) => {
      link.href = chibiUrl('/mychibi');
      link.dataset.externalConfirm = 'false';
    });
    document.querySelectorAll('[data-community-home]').forEach((link) => {
      link.href = communityNavUrl();
      link.dataset.externalConfirm = 'false';
    });
    document.querySelectorAll('[data-playground-home]').forEach((link) => {
      link.href = playgroundUrl('/');
      link.dataset.externalConfirm = 'false';
    });
    document.querySelectorAll('[data-community-page]').forEach((link) => {
      link.href = communityUrl(link.dataset.communityPage || '/illustrations');
      link.dataset.externalConfirm = 'false';
    });
  }

  const REACTION_TOKEN_PATTERN = /\[\[reaction(\d{5})\]\]/g;

  function truncateAnnouncementExcerpt(value, limit = 160) {
    const text = String(value || '');
    let result = '';
    let index = 0;
    while (index < text.length && result.length < limit) {
      const token = /^\[\[reaction\d{5}\]\]/.exec(text.slice(index));
      if (token) {
        if (result.length + token[0].length > limit && result.length > 0) break;
        result += token[0];
        index += token[0].length;
        continue;
      }
      result += text[index];
      index += 1;
    }
    return result.trim();
  }

  function announcementExcerpt(value) {
    const source = String(value || '');
    const withoutCode = source.replace(/```[\s\S]*?```/g, ' ');
    const imageCount =
      (withoutCode.match(/!\[[^\]]*]\([^)]*\)/g) || []).length +
      (withoutCode.match(/<img\b[^>]*>/gi) || []).length;
    const plain = withoutCode
      .replace(/!\[[^\]]*]\([^)]*\)/g, ' ')
      .replace(/<img\b[^>]*>/gi, ' ')
      .replace(/\[([^\]]+)]\([^)]*\)/g, '$1')
      .replace(/[#>*_`~-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return {
      text: truncateAnnouncementExcerpt(plain, 160),
      imageCount,
    };
  }

  function renderAnnouncementExcerpt(node, text) {
    if (!node) return;
    node.textContent = '';
    const source = String(text || '');
    REACTION_TOKEN_PATTERN.lastIndex = 0;
    let last = 0;
    let match;
    while ((match = REACTION_TOKEN_PATTERN.exec(source))) {
      if (match.index > last) {
        node.appendChild(document.createTextNode(source.slice(last, match.index)));
      }
      const id = Number(match[1]);
      if (Number.isInteger(id) && id > 0 && id <= 99999) {
        const image = document.createElement('img');
        image.className = 'markdown-reaction';
        image.src = `/res/items/reactions/reaction${String(id).padStart(5, '0')}.png`;
        image.alt = `表情包 ${id}`;
        image.loading = 'lazy';
        image.decoding = 'async';
        node.appendChild(image);
      } else {
        node.appendChild(document.createTextNode(match[0]));
      }
      last = match.index + match[0].length;
    }
    if (last < source.length) node.appendChild(document.createTextNode(source.slice(last)));
  }

  function newestAnnouncement(items) {
    return items.reduce((current, item) => {
      if (!current) return item;
      const currentTime = Date.parse(current.createdAt || '') || 0;
      const itemTime = Date.parse(item.createdAt || '') || 0;
      return itemTime > currentTime ? item : current;
    }, null);
  }

  function renderAnnouncementSection(prefix, item) {
    const mount = document.getElementById(prefix);
    if (!mount) return;
    if (!item) {
      mount.hidden = true;
      return;
    }
    const title = document.getElementById(`${prefix}Title`);
    if (title) title.textContent = item.title || '公告';
    const excerpt = announcementExcerpt(item.markdown || item.body || '');
    const imageSuffix = excerpt.imageCount > 0 ? `[${excerpt.imageCount}张图片]` : '';
    const excerptText = [excerpt.text, imageSuffix].filter(Boolean).join(' ');
    renderAnnouncementExcerpt(
      document.getElementById(`${prefix}Excerpt`),
      excerptText || '点击查看公告详情',
    );
    const time = document.getElementById(`${prefix}Time`);
    if (time) {
      time.dateTime = item.createdAt || '';
      time.textContent = FA.ui.timeAgo(item.createdAt);
    }
    mount.hidden = false;
  }

  async function loadLatestAnnouncement() {
    const pinnedMount = document.getElementById('navPinnedAnnouncement');
    const latestMount = document.getElementById('navAnnouncement');
    if (!pinnedMount && !latestMount) return;
    try {
      const data = await FA.api.get('/api/announcements');
      const items = data && Array.isArray(data.announcements) ? data.announcements : [];
      if (!items.length) {
        if (pinnedMount) pinnedMount.hidden = true;
        if (latestMount) latestMount.hidden = true;
        return;
      }
      const newest = newestAnnouncement(items);
      const pinned = newestAnnouncement(items.filter((item) => item.pinned));
      const latest = pinned && newest && pinned.id === newest.id ? null : newest;
      renderAnnouncementSection('navPinnedAnnouncement', pinned);
      renderAnnouncementSection('navAnnouncement', latest);
    } catch (error) {
      console.error('[nav] announcement', error);
    }
  }

  async function loadSponsors() {
    const section = document.getElementById('navSponsors');
    const list = document.getElementById('navSponsorList');
    if (!section || !list) return;
    try {
      const data = await FA.api.get('/api/sponsors');
      const sponsors = data && Array.isArray(data.sponsors) ? data.sponsors : [];
      if (!sponsors.length) return;
      list.textContent = '';
      sponsors.forEach((user) => {
        const card = FA.ui.el('span', 'sponsor-name');
        card.appendChild(FA.ui.avatar(user, 'avatar-sm'));
        card.appendChild(FA.ui.el('span', '', user.displayName || '匿名'));
        FA.ui.bindProfileHover(card, () => user);
        list.appendChild(card);
      });
      section.hidden = false;
    } catch (error) {
      console.error('[nav] sponsors', error);
    }
  }

  async function loadFooter() {
    const mount = document.getElementById('navFooterMount');
    if (!mount) return;
    try {
      const response = await fetch('/footer.html', { cache: 'no-cache' });
      if (!response.ok) throw new Error(`页脚加载失败（${response.status}）`);
      mount.outerHTML = await response.text();
      const year = document.getElementById('footerYear');
      if (year) year.textContent = String(new Date().getFullYear());
      syncSiteLinks();
    } catch (error) {
      console.error('[nav] footer', error);
    }
  }

  async function start() {
    syncSiteLinks();
    FA.ui.initDialogs();
    FA.ui.initNav();
    FA.auth.init();
    await FA.auth.refresh().catch(() => {});
    await Promise.all([loadLatestAnnouncement(), loadSponsors(), loadFooter()]);
    FA.ui.initReveal();

    const copyQQ = async (card) => {
      const ok = await FA.ui.copyText(card?.dataset?.copyQq || '116348762');
      if (ok) FA.ui.toast('QQ 群号已复制', 'success');
      else FA.ui.toast('复制失败，请手动记下群号 116348762', 'error');
    };
    document.addEventListener('click', (event) => {
      const card = event.target.closest?.('[data-copy-qq]');
      if (card) copyQQ(card);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const card = event.target.closest?.('[data-copy-qq]');
      if (!card) return;
      event.preventDefault();
      copyQQ(card);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => start().catch((error) => console.error('[nav]', error)));
  } else {
    start().catch((error) => console.error('[nav]', error));
  }
})();
