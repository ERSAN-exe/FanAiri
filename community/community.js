(function () {
  const FA = (window.FA = window.FA || {});
  const production = /(^|\.)fanairi\.top$/i.test(window.location.hostname);
  const mainOrigin = 'https://airi.fanairi.top';
  const communityOrigin = 'https://community.fanairi.top';
  const chibiOrigin = 'https://chibi.fanairi.top';
  const navOrigin = 'https://fanairi.top';
  const docsOrigin = 'https://docs.fanairi.top';

  const mainUrl = (path = '/') => (production ? `${mainOrigin}${path}` : path);
  const communityUrl = (path = '/illustrations') =>
    production ? `${communityOrigin}${path}` : `/community${path}`;
  const communityNavUrl = () => (production ? `${communityOrigin}/` : '/community/nav');
  const chibiUrl = (path = '/home') => (production ? `${chibiOrigin}${path}` : path);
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
    document.querySelectorAll('[data-community-page]').forEach((link) => {
      link.href = communityUrl(link.dataset.communityPage || '/illustrations');
      link.dataset.externalConfirm = 'false';
    });
  }

  async function start() {
    FA.ui.initDialogs();
    FA.ui.initNav();
    syncSiteLinks();

    FA.auth.init();
    await FA.auth.refresh().catch(() => {});

    const page = document.body.dataset.page || '';
    if (page === 'illustrations' && FA.works) await FA.works.mount();
    if (page === 'posts' && FA.posts) await FA.posts.mount();
    if (page === 'messages' && FA.messages) await FA.messages.mount();
    if (page === 'my-works') {
      const guest = document.querySelector('#myWorksGuest');
      const content = document.querySelector('#myWorksContent');
      const loginButton = document.querySelector('#myWorksLoginBtn');
      const syncAuthView = () => {
        const loggedIn = FA.auth.isLoggedIn();
        if (guest) guest.hidden = loggedIn;
        if (content) content.hidden = !loggedIn;
      };
      loginButton?.addEventListener('click', () => FA.auth.openAuth('login'));
      FA.auth.onChange(syncAuthView);
      syncAuthView();
      if (FA.works) await FA.works.mount({ mine: true });
      if (FA.posts) await FA.posts.mount({ mine: true });
    }
    if (page === 'my-likes') {
      const guest = document.querySelector('#myLikesGuest');
      const content = document.querySelector('#myLikesContent');
      const loginButton = document.querySelector('#myLikesLoginBtn');
      const syncAuthView = () => {
        const loggedIn = FA.auth.isLoggedIn();
        if (guest) guest.hidden = loggedIn;
        if (content) content.hidden = !loggedIn;
      };
      loginButton?.addEventListener('click', () => FA.auth.openAuth('login'));
      FA.auth.onChange(syncAuthView);
      syncAuthView();
      if (FA.works) await FA.works.mount({ liked: true });
      if (FA.posts) await FA.posts.mount({ liked: true });
    }
    if (page === 'forum') {
      if (FA.chat) FA.chat.mount();
      if (FA.online) FA.online.init();
    }
    if (page === 'news' && FA.announcements) await FA.announcements.mount();

    FA.ui.initReveal();
    FA.ui.replayPageEntrance?.();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => start().catch((error) => console.error('[community]', error)));
  } else {
    start().catch((error) => console.error('[community]', error));
  }
})();
