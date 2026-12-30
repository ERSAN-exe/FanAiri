(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, toast } = FA.ui;

  const PERSISTENT_IDS = new Set([
    'siteHeader',
    'navDrawer',
    'navBackdrop',
    'siteFooter',
    'miniPlayer',
    'miniToggle',
    'audio',
    'confirmDialog',
    'toastStack',
    'backToTop',
  ]);
  const COMMON_SCRIPTS = new Set([
    '/assets/js/boot.js',
    '/assets/js/shell.js',
    '/assets/js/config.js',
    '/assets/js/api.js',
    '/assets/js/ui.js',
    '/assets/js/auth.js',
    '/assets/js/player.js',
    '/assets/js/app.js',
  ]);
  const SITE_PAGES = new Set(['/', '/index.html', '/trivia', '/cards', '/music', '/news', '/activities', '/comic', '/friends']);
  const PATH_PAGE = {
    '/': 'home',
    '/index.html': 'home',
    '/trivia': 'trivia',
    '/cards': 'cards',
    '/music': 'music',
    '/news': 'news',
    '/activities': 'activities',
    '/comic': 'comic',
    '/friends': 'friends',
  };
  const UPDATE_PAGE_KEY = {
    illustrations: 'illustrations',
    forum: 'chat',
    posts: 'posts',
    news: 'announcements',
  };
  const UPDATE_STORAGE_KEY = 'fa:updates:seen:v1';
  const updateState = { seen: null, latest: null, timer: null, bound: false };

  const router = {
    bound: false,
    navigating: false,
    wrapper: null,
    scripts: new Set(
      Array.from(document.querySelectorAll('script[src]')).map((script) => {
        try {
          return new URL(script.getAttribute('src'), window.location.href).pathname;
        } catch {
          return '';
        }
      }),
    ),
  };
  const auth = { started: false };

  function renderProfile() {
    const grid = $('#profileGrid');
    if (!grid) return;
    grid.textContent = '';
    FA.config.profile.forEach((item) => {
      const wrapper = el('div');
      wrapper.appendChild(el('dt', '', item.label));
      wrapper.appendChild(el('dd', '', item.value));
      grid.appendChild(wrapper);
    });
  }

  function renderAbout() {
    const paragraphs = $('#aboutParagraphs');
    if (paragraphs) {
      paragraphs.textContent = '';
      FA.config.intro.forEach((text) => paragraphs.appendChild(el('p', '', text)));
    }

    const keywords = $('#aboutKeywords');
    if (keywords) {
      keywords.textContent = '';
      FA.config.keywords.forEach((keyword) => keywords.appendChild(el('span', 'keyword', keyword)));
    }
  }

  async function loadLibrary(pageName) {
    try {
      const library = await FA.api.get('/api/library');
      if (pageName === 'cards' && FA.cards) FA.cards.mount(library);
      if (pageName === 'illustrations' && FA.works) FA.works.mount();
      if (FA.player) FA.player.mount(library);
    } catch (error) {
      toast(error.message || '内容加载失败，刷新试试', 'error');
      if (pageName === 'cards' && FA.cards) FA.cards.mount({ cards: [] });
      if (pageName === 'illustrations' && FA.works) FA.works.mount();
    }
  }

  async function loadMiniPlayer() {
    if (!FA.player) return;
    try {
      const library = await FA.api.get('/api/library');
      FA.player.mount(library);
    } catch {

    }
  }

  async function ensureAuth() {
    if (auth.started) return;
    auth.started = true;
    FA.auth.init();
    await FA.auth.refresh();
  }

  function readSeenUpdates() {
    if (updateState.seen) return updateState.seen;
    try {
      const raw = window.localStorage.getItem(UPDATE_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      updateState.seen = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      updateState.seen = {};
    }
    return updateState.seen;
  }

  function writeSeenUpdates(value) {
    updateState.seen = value;
    try {
      window.localStorage.setItem(UPDATE_STORAGE_KEY, JSON.stringify(value));
    } catch {
      /* 隐私模式下忽略存储失败 */
    }
  }

  function updateSignature(item) {
    if (!item || !item.id) return '';
    return `${item.id}@${item.at || ''}`;
  }

  function setUpdateDot(key, visible) {
    document.querySelectorAll(`[data-update-dot="${key}"]`).forEach((dot) => {
      dot.hidden = !visible;
    });
  }

  function markUpdateSeen(key) {
    if (!key) return;
    const signature = updateSignature(updateState.latest?.[key]);
    if (signature) {
      const seen = { ...readSeenUpdates(), [key]: signature };
      writeSeenUpdates(seen);
    }
    setUpdateDot(key, false);
  }

  function markPageUpdatesSeen(pageName) {
    markUpdateSeen(UPDATE_PAGE_KEY[pageName]);
  }

  async function refreshUpdateDots() {
    let updates;
    try {
      const data = await FA.api.get('/api/updates');
      updates = data && data.updates && typeof data.updates === 'object' ? data.updates : {};
    } catch {
      return;
    }
    const seen = { ...readSeenUpdates() };
    const currentPage = document.body.dataset.page || pageNameFromPath(window.location.pathname);
    const pageKey = UPDATE_PAGE_KEY[currentPage];
    let changed = false;
    Object.entries(updates).forEach(([key, item]) => {
      const signature = updateSignature(item);
      if (!Object.prototype.hasOwnProperty.call(seen, key)) {
        seen[key] = signature;
        changed = true;
        setUpdateDot(key, false);
        return;
      }
      if (key === pageKey) {
        if (seen[key] !== signature) {
          seen[key] = signature;
          changed = true;
        }
        setUpdateDot(key, false);
        return;
      }
      setUpdateDot(key, Boolean(signature && seen[key] !== signature));
    });
    if (changed) writeSeenUpdates(seen);
    updateState.latest = updates;
  }

  function startUpdateWatcher() {
    if (updateState.bound) return;
    updateState.bound = true;
    FA.ui.$$('.nav-link').forEach((link) => {
      const dot = link.querySelector('[data-update-dot]');
      if (!dot) return;
      link.addEventListener('click', () => markUpdateSeen(dot.dataset.updateDot));
    });
    refreshUpdateDots();
    updateState.timer = window.setInterval(() => {
      if (!document.hidden) refreshUpdateDots();
    }, 20000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) refreshUpdateDots();
    });
  }

  async function startPage(pageName) {
    markPageUpdatesSeen(pageName);
    FA.ui.initDialogs();
    if (pageName === 'home' && FA.support) FA.support.mount();
    if (pageName === 'trivia') {
      renderProfile();
      renderAbout();
    }

    await ensureAuth();

    if (pageName === 'cards' || pageName === 'music' || pageName === 'illustrations') {
      await loadLibrary(pageName);
    } else {
      await loadMiniPlayer();
    }

    if (pageName === 'forum') {
      if (FA.chat) FA.chat.mount();
      if (FA.online) FA.online.init();
    }
    if (pageName === 'news' && FA.announcements) await FA.announcements.mount();
    if (pageName === 'comic' && FA.comics) await FA.comics.mount();
    if (pageName === 'activities' && FA.events) await FA.events.mount();
    if (pageName === 'home' && FA.chibi) await FA.chibi.mountHome();
    if (pageName === 'chibi' && FA.chibi) await FA.chibi.mountPage();
    if (pageName === 'friends' && FA.friends) FA.friends.mount();
    if (pageName === 'posts' && FA.posts) await FA.posts.mount();

    FA.ui.initReveal();
    FA.ui.replayPageEntrance?.();
    refreshUpdateDots();
  }

  function isPersistent(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.id && PERSISTENT_IDS.has(node.id)) return true;
    if (node.id === 'siteHeaderMount' || node.id === 'siteFooterMount') return true;
    if (node.classList && node.classList.contains('bg-decor')) return true;
    if (node.tagName === 'SCRIPT' || node.tagName === 'NOSCRIPT' || node.tagName === 'STYLE' || node.tagName === 'LINK') {
      return true;
    }
    return false;
  }

  function ensurePageWrapper() {
    if (router.wrapper && document.contains(router.wrapper)) return router.wrapper;
    const existing = $('#pageContent');
    if (existing) {
      router.wrapper = existing;
      return existing;
    }
    const wrapper = el('div');
    wrapper.id = 'pageContent';
    const footer = $('#siteFooter');
    if (footer && footer.parentNode === document.body) document.body.insertBefore(wrapper, footer);
    else document.body.appendChild(wrapper);
    [...document.body.children].forEach((node) => {
      if (node === wrapper || isPersistent(node)) return;
      wrapper.appendChild(node);
    });
    router.wrapper = wrapper;
    return wrapper;
  }

  function normalizePath(pathname) {
    const clean = pathname.replace(/\/+$/, '');
    return clean || '/';
  }

  const DETAIL_PAGE_RULES = [
    [/^\/cards\/[^/]+$/, 'cards'],
    [/^\/activities\/[^/]+$/, 'activities'],
  ];

  function detailPageName(pathname) {
    const clean = normalizePath(pathname);
    for (const [pattern, page] of DETAIL_PAGE_RULES) {
      if (pattern.test(clean)) return page;
    }
    return '';
  }

  function isSamePageDetailRoute() {
    const page = document.body.dataset.page || '';
    const clean = normalizePath(window.location.pathname);
    return (
      (page === 'cards' && (clean === '/cards' || clean.startsWith('/cards/'))) ||
      (page === 'activities' && (clean === '/activities' || clean.startsWith('/activities/')))
    );
  }

  function isSpaUrl(url) {
    return (
      url.origin === window.location.origin &&
      (SITE_PAGES.has(normalizePath(url.pathname)) || Boolean(detailPageName(url.pathname)))
    );
  }

  function pageNameFromDoc(doc) {
    return doc.body?.dataset.page || pageNameFromPath(new URL(doc.URL || window.location.href).pathname) || 'home';
  }

  function pageNameFromPath(pathname) {
    return PATH_PAGE[normalizePath(pathname)] || detailPageName(pathname) || 'home';
  }

  function syncNav(pathname) {
    const normalized = normalizePath(pathname);
    const detailPage = detailPageName(normalized);
    FA.ui.$$('.nav-link').forEach((link) => {
      let href = '';
      try {
        href = new URL(link.getAttribute('href'), window.location.href).pathname;
      } catch {
        href = '';
      }
      const cleanHref = normalizePath(href);
      const active =
        cleanHref === normalized || Boolean(detailPage && cleanHref === `/${detailPage}`);
      link.classList.toggle('is-active', active);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }

  function updateHead(doc) {
    const title = doc.querySelector('title')?.textContent;
    if (title) document.title = title;
    const description = doc.querySelector('meta[name="description"]')?.getAttribute('content');
    if (description) document.querySelector('meta[name="description"]')?.setAttribute('content', description);
    const ogTitle = doc.querySelector('meta[property="og:title"]')?.getAttribute('content');
    if (ogTitle) document.querySelector('meta[property="og:title"]')?.setAttribute('content', ogTitle);
    const ogDescription = doc.querySelector('meta[property="og:description"]')?.getAttribute('content');
    if (ogDescription) {
      document.querySelector('meta[property="og:description"]')?.setAttribute('content', ogDescription);
    }
  }

  function loadScript(src) {
    const pathname = new URL(src, window.location.href).pathname;
    if (router.scripts.has(pathname)) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = false;
      script.onload = () => {
        router.scripts.add(pathname);
        resolve();
      };
      script.onerror = () => reject(new Error(`脚本加载失败：${pathname}`));
      document.head.appendChild(script);
    });
  }

  function pageScripts(doc) {
    const scripts = [];
    doc.querySelectorAll('script[src]').forEach((script) => {
      const src = script.getAttribute('src');
      if (!src) return;
      let url;
      try {
        url = new URL(src, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (!url.pathname.startsWith('/assets/js/')) return;
      if (COMMON_SCRIPTS.has(url.pathname)) return;
      if (router.scripts.has(url.pathname)) return;
      if (!scripts.includes(src)) scripts.push(src);
    });
    return scripts;
  }

  function cleanupPageModules() {
    [FA.chat, FA.online, FA.events, FA.works, FA.chibi, FA.friends, FA.posts].forEach((module) => {
      try {
        module?.unmount?.();
      } catch (error) {
        console.error('[router] unmount failed', error);
      }
    });
  }

  function closeDialogs() {
    document.querySelectorAll('dialog[open]').forEach((dialog) => {
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    });
  }

  function replacePage(doc) {
    const wrapper = ensurePageWrapper();
    const fragment = document.createDocumentFragment();
    [...doc.body.children].forEach((node) => {
      if (isPersistent(node)) return;
      fragment.appendChild(document.importNode(node, true));
    });
    wrapper.replaceChildren(fragment);
  }

  function scrollToTarget(url) {
    if (url.hash) {
      const id = decodeURIComponent(url.hash.slice(1));
      const target = document.getElementById(id);
      if (target) {
        target.scrollIntoView({ behavior: 'auto', block: 'start' });
        return;
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  async function navigate(href, { fromHistory = false } = {}) {
    let target;
    try {
      target = new URL(href, window.location.href);
    } catch {
      return;
    }
    if (!isSpaUrl(target)) {
      window.location.href = target.href;
      return;
    }
    if (router.navigating) return;

    const sameDocument = target.pathname === window.location.pathname && target.search === window.location.search;
    if (sameDocument) {
      if (target.hash) {
        window.history.pushState({ spa: true }, '', target.href);
        scrollToTarget(target);
      }
      return;
    }

    router.navigating = true;
    document.body.classList.add('is-navigating');
    try {
      const response = await fetch(target.href, {
        credentials: 'same-origin',
        headers: { Accept: 'text/html' },
      });
      if (!response.ok) throw new Error(`页面加载失败（${response.status}）`);
      const html = await response.text();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const pageName = pageNameFromDoc(doc);
      for (const src of pageScripts(doc)) {
        await loadScript(src);
      }
      cleanupPageModules();
      closeDialogs();
      replacePage(doc);
      document.body.dataset.page = pageName;
      updateHead(doc);
      syncNav(target.pathname);
      if (!fromHistory) window.history.pushState({ spa: true }, '', target.href);
      await startPage(pageName);
      scrollToTarget(target);
    } catch (error) {
      console.error('[router]', error);

      window.location.href = target.href;
    } finally {
      router.navigating = false;
      document.body.classList.remove('is-navigating');
    }
  }

  function handleNavigationClick(event) {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href]');
    if (!link || link.hasAttribute('download') || link.dataset.spa === 'false') return;
    if (link.target && link.target !== '_self') return;
    const href = link.getAttribute('href');
    if (!href || href.startsWith('#')) return;
    let url;
    try {
      url = new URL(link.href, window.location.href);
    } catch {
      return;
    }
    if (!isSpaUrl(url)) return;
    if (event.detail > 0) link.blur();
    event.preventDefault();
    navigate(url.href);
  }

  function initRouter() {
    if (router.bound) return;
    router.bound = true;
    ensurePageWrapper();
    document.addEventListener('click', handleNavigationClick);
    window.addEventListener('popstate', () => {
      if (isSamePageDetailRoute()) return;
      navigate(window.location.href, { fromHistory: true });
    });
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
    FA.router = { navigate, page: () => document.body.dataset.page || pageNameFromPath(window.location.pathname) };
  }

  async function start() {
    FA.ui.initNav();
    FA.ui.initFooter();
    initRouter();
    startUpdateWatcher();
    await startPage(pageNameFromPath(window.location.pathname));
  }

  function boot() {
    start().catch((error) => {
      console.error('[app]', error);
      toast('页面初始化失败，请刷新重试', 'error');
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
