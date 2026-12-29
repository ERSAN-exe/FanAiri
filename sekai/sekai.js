(function () {
  const FA = window.FA || {};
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
  const sekaiNewsUrl = () => (production ? `${chibiOrigin}/news` : '/sekai/news');

  function syncDocsLinks() {
    document.querySelectorAll('[data-main-doc]').forEach((link) => {
      const path = link.getAttribute('href') || '/docs/privacy';
      link.href = docsUrl(path);
    });
  }

  function syncMainLinks() {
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
    document.querySelectorAll('[data-community-home]').forEach((link) => {
      link.href = communityNavUrl();
      link.dataset.externalConfirm = 'false';
    });
    document.querySelectorAll('[data-community-page]').forEach((link) => {
      link.href = communityUrl(link.dataset.communityPage || '/illustrations');
      link.dataset.externalConfirm = 'false';
    });
    document.querySelectorAll('[data-playground-home]').forEach((link) => {
      link.href = playgroundUrl('/');
      link.dataset.externalConfirm = 'false';
    });
    document.querySelectorAll('[data-main-forum]').forEach((link) => {
      link.href = communityUrl('/forum');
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
    document.querySelectorAll('[data-sekai-news]').forEach((link) => {
      link.href = sekaiNewsUrl();
      link.dataset.externalConfirm = 'false';
    });
  }

  async function loadFooter() {
    const mount = document.getElementById('sekaiFooterMount');
    if (!mount) return;
    try {
      const response = await fetch('/sekai/footer.html', { cache: 'no-cache' });
      if (!response.ok) throw new Error(`页脚加载失败（${response.status}）`);
      mount.innerHTML = await response.text();
      const year = document.getElementById('sekaiFooterYear');
      if (year) year.textContent = String(new Date().getFullYear());
      syncDocsLinks();
      syncMainLinks();
    } catch (error) {
      console.error('[sekai] footer', error);
    }
  }

  function bindExtraTabs() {
    document.getElementById('sekaiOpenMy')?.addEventListener('click', () => {
      document.querySelector('[data-sekai-tab="my"]')?.click();
    });
  }

  async function boot() {
    bindExtraTabs();
    await loadFooter();
    if (FA.auth && typeof FA.auth.init === 'function') {
      FA.auth.init();
      await FA.auth.refresh().catch(() => {});
    }
    if (FA.ui && typeof FA.ui.initDialogs === 'function') FA.ui.initDialogs();
    if (FA.ui && typeof FA.ui.initNav === 'function') FA.ui.initNav();
    if (FA.announcements && document.getElementById('announcementList')) {
      await FA.announcements.mount();
    }
    if (FA.support && typeof FA.support.mount === 'function') FA.support.mount();
    if (FA.chibi && typeof FA.chibi.mountSekai === 'function') {
      await FA.chibi.mountSekai();
    }
  }

  boot().catch((error) => console.error('[sekai] boot failed', error));
})();
