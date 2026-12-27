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
      link.href = communityUrl('/illustrations');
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

  function announcementExcerpt(value) {
    return String(value || '')
      .replace(/!\[[^\]]*]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]+)]\([^)]*\)/g, '$1')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/[#>*_`~-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 160);
  }

  async function loadLatestAnnouncement() {
    const mount = document.getElementById('navAnnouncement');
    if (!mount) return;
    try {
      const data = await FA.api.get('/api/announcements');
      const items = data && Array.isArray(data.announcements) ? data.announcements : [];
      if (!items.length) return;
      const latest = items.reduce((current, item) => {
        const currentTime = Date.parse(current.createdAt || '') || 0;
        const itemTime = Date.parse(item.createdAt || '') || 0;
        return itemTime > currentTime ? item : current;
      });
      document.getElementById('navAnnouncementTitle').textContent = latest.title || '公告';
      document.getElementById('navAnnouncementExcerpt').textContent =
        announcementExcerpt(latest.markdown || latest.body) || '点击查看公告详情';
      const time = document.getElementById('navAnnouncementTime');
      time.dateTime = latest.createdAt || '';
      time.textContent = FA.ui.timeAgo(latest.createdAt);
      mount.hidden = false;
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

    document.getElementById('copyQQGroupBtn')?.addEventListener('click', async () => {
      await FA.ui.copyText('116348762');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => start().catch((error) => console.error('[nav]', error)));
  } else {
    start().catch((error) => console.error('[nav]', error));
  }
})();
