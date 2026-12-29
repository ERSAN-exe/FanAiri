(function () {
  const page = document.body.dataset.page || 'home';
  const production = /(^|\.)fanairi\.top$/i.test(window.location.hostname);
  const shellMode = document.body.dataset.shell || 'full';
  const authOnly = shellMode === 'auth-only';
  const communityMode = shellMode === 'community';
  const accountMode = shellMode === 'account';
  const playgroundMode = shellMode === 'playground';
  const playgroundNavMode = shellMode === 'playground-nav';
  const accountProfileMode = accountMode && document.body.dataset.accountPage === 'profile';
  const skipFooter = shellMode === 'sekai';
  const simpleHeader = authOnly || accountMode || playgroundMode;
  const compactAtLoad = window.matchMedia('(max-width: 960px)').matches;
  const mainOrigin = 'https://airi.fanairi.top';
  const communityOrigin = 'https://community.fanairi.top';
  const chibiOrigin = 'https://chibi.fanairi.top';
  const playgroundOrigin = 'https://playground.fanairi.top';
  const navOrigin = 'https://fanairi.top';
  const docsOrigin = 'https://docs.fanairi.top';
  const accountOrigin = 'https://account.fanairi.top';
  const playgroundHost = window.location.hostname === 'playground.fanairi.top';
  const navUrl = () => (production ? `${navOrigin}/` : '/nav');
  const docsUrl = (path = '/docs/privacy') => {
    if (!production) return path;
    const stripped = path.replace(/^\/docs(?=\/|$)/, '') || '/privacy';
    return `${docsOrigin}${stripped}`;
  };
  const mainUrl = (path = '/') => (production ? `${mainOrigin}${path}` : path);
  const communityUrl = (path = '/illustrations') =>
    production ? `${communityOrigin}${path}` : `/community${path}`;
  const communityNavUrl = () => (production ? `${communityOrigin}/` : '/community/nav');
  const chibiUrl = (path = '/home') => (production ? `${chibiOrigin}${path}` : path);
  const accountUrl = (path = '/login') =>
    production ? `${accountOrigin}/account${path}` : `/account${path}`;
  const playgroundUrl = (path = '/') => {
    if (production) {
      if (playgroundHost) return path;
      return `${playgroundOrigin}${path}`;
    }
    if (path === '/') return '/playground';
    if (path === '/rank') return '/playground/rank';
    if (path === '/news') return '/playground/news';
    return path;
  };
  const brandTitle =
    accountMode || playgroundMode || playgroundNavMode
      ? accountMode
        ? 'FanAiri账户'
        : 'FanAiri小游戏'
      : communityMode
        ? 'FanAiri社区'
        : 'FanAiri';
  const brandSubtitle = accountMode
    ? 'FANAIRI ACCOUNT'
    : communityMode
      ? '桃井爱莉 · FanAiri'
      : '桃井爱莉 · FanAiri';
  const brandHref = accountMode
    ? accountUrl('/login')
    : communityMode
      ? communityNavUrl()
      : playgroundMode || playgroundNavMode
        ? playgroundUrl('/')
        : mainUrl('/');
  const navItems = playgroundNavMode
    ? [
        { id: 'playground', href: playgroundUrl('/'), label: '小游戏' },
        { id: 'chibijump', href: playgroundUrl('/chibijump'), label: 'ChibiJUMP' },
        { id: 'flappychibi', href: playgroundUrl('/flappychibi'), label: 'FlappyChibi' },
        { id: 'chibidino', href: playgroundUrl('/chibidino'), label: 'ChibiDino' },
        { id: 'chibitower', href: playgroundUrl('/chibitower'), label: '叠叠乐' },
        { id: 'playground-rank', href: playgroundUrl('/rank'), label: '排行榜' },
        { id: 'playground-news', href: playgroundUrl('/news'), label: '公告' },
        { id: 'main', href: mainUrl('/'), label: '主站↗' },
        { id: 'community', href: communityNavUrl(), label: '社区↗' },
        { id: 'sekai', href: chibiUrl('/home'), label: '「世界」小屋↗' },
      ]
    : communityMode
      ? [
          { id: 'community-nav', href: communityNavUrl(), label: '社区主页' },
          { id: 'illustrations', href: communityUrl('/illustrations'), label: '插画' },
          { id: 'posts', href: communityUrl('/posts'), label: '帖子' },
          { id: 'my-works', href: communityUrl('/my-works'), label: '我的作品' },
          { id: 'messages', href: communityUrl('/messages'), label: '消息' },
          { id: 'forum', href: communityUrl('/forum'), label: '聊天室' },
          { id: 'news', href: communityUrl('/news'), label: '公告' },
          { id: 'playground', href: playgroundUrl('/'), label: '小游戏 ↗' },
          { id: 'main', href: mainUrl('/'), label: '主站 ↗' },
          { id: 'sekai', href: chibiUrl('/home'), label: '「世界」小屋 ↗' },
        ]
      : accountMode
        ? [
            { id: 'home', href: mainUrl('/'), label: '主页' },
            { id: 'trivia', href: mainUrl('/trivia'), label: '小知识' },
            { id: 'cards', href: mainUrl('/cards'), label: '卡面一览' },
            { id: 'music', href: mainUrl('/music'), label: '音乐' },
            { id: 'news', href: mainUrl('/news'), label: '公告' },
            { id: 'activities', href: mainUrl('/activities'), label: '活动' },
            { id: 'comic', href: mainUrl('/comic'), label: '四格漫画' },
            { id: 'friends', href: mainUrl('/friends'), label: '友情链接' },
            { id: 'playground', href: playgroundUrl('/'), label: '小游戏 ↗' },
            { id: 'community', href: communityNavUrl(), label: '社区 ↗' },
            { id: 'sekai', href: chibiUrl('/home'), label: '「世界」小屋 ↗' },
          ]
        : [
            { id: 'home', href: '/', label: '主页' },
            { id: 'trivia', href: '/trivia', label: '小知识' },
            { id: 'cards', href: '/cards', label: '卡面一览' },
            { id: 'music', href: '/music', label: '音乐' },
            { id: 'news', href: '/news', label: '公告', updateKey: 'announcements' },
            { id: 'activities', href: '/activities', label: '活动' },
            { id: 'comic', href: '/comic', label: '四格漫画' },
            { id: 'friends', href: '/friends', label: '友情链接' },
            { id: 'playground', href: playgroundUrl('/'), label: '小游戏 ↗' },
            { id: 'community', href: communityNavUrl(), label: '社区 ↗' },
            { id: 'sekai', href: chibiUrl('/home'), label: '「世界」小屋 ↗' },
          ];

  const renderNavLinks = (items) =>
    items
      .map(
        (item) =>
          `<a href="${item.href}" class="nav-link${item.id === page ? ' is-active' : ''}"${
            item.id === page ? ' aria-current="page"' : ''
          }>${item.label}${
            item.updateKey
              ? `<span class="nav-dot" data-update-dot="${item.updateKey}" aria-hidden="true" hidden></span>`
              : ''
          }</a>`,
      )
      .join('');
  const navLinks = renderNavLinks(navItems);
  const drawerNavItems =
    playgroundNavMode && navItems.length
      ? navItems.map((item, index) => (index === 0 ? { ...item, label: '小游戏' } : item))
      : navItems;
  const drawerNavLinks = renderNavLinks(drawerNavItems);
  const background = `
    <div class="bg-decor" aria-hidden="true">
      <span class="bg-blob blob-a"></span>
      <span class="bg-blob blob-b"></span>
      <span class="bg-blob blob-c"></span>
      <span class="bg-dots"></span>
    </div>`;

  const header = `
    <a class="skip-link" href="#mainContent">跳到主要内容</a>
    <header class="site-header${compactAtLoad ? ' is-nav-compact' : ''}" id="siteHeader">
      <div class="container header-inner">
        <a class="brand" href="${brandHref}" aria-label="${
          accountMode
            ? '回到账户首页'
            : communityMode
              ? '回到社区首页'
              : playgroundMode || playgroundNavMode
                ? '回到小游戏首页'
                : '回到首页'
        }">
          <span class="brand-mark" aria-hidden="true"><img src="/assets/img/icon.svg" alt=""></span>
          <span class="brand-text">
            <strong>${brandTitle}</strong>
            <small>${brandSubtitle}</small>
          </span>
        </a>
        ${simpleHeader ? '' : `<nav class="main-nav" id="mainNav" aria-label="主导航">${navLinks}</nav>`}
        <div class="header-actions">
          ${
            accountProfileMode
              ? `<button class="account-header-menu" id="accountNavToggle" type="button" aria-label="打开账号菜单" aria-expanded="false" aria-controls="accountSidebar">
            <span></span><span></span><span></span>
          </button>`
              : accountMode
                ? ''
                : '<div id="authSlot" class="auth-slot"></div>'
          }
          ${
            simpleHeader
              ? ''
              : `<button class="nav-toggle" id="navToggle" type="button" aria-label="打开菜单" aria-expanded="false" aria-controls="navDrawer">
            <span></span><span></span><span></span>
          </button>`
          }
        </div>
      </div>
    </header>
    ${
      simpleHeader
        ? ''
        : `<aside class="nav-drawer" id="navDrawer" aria-label="站点导航" aria-hidden="true">
      <div class="nav-drawer-head">
        <div class="nav-drawer-title">
          <span class="nav-drawer-eyebrow">NAVIGATION</span>
          <strong>站点导航</strong>
        </div>
      </div>
      ${drawerNavLinks}
      <div class="nav-drawer-foot">
        <span>${communityMode ? 'FanAiri社区' : '桃井爱莉 · FanAiri'}</span>
      </div>
    </aside>
    <div class="nav-backdrop" id="navBackdrop" aria-hidden="true" hidden></div>`
    }`;

  const miniPlayer = `
    <div class="mini-player" id="miniPlayer" hidden>
      <div class="mini-cover" id="miniCover" aria-hidden="true"></div>
      <div class="mini-info">
        <strong id="miniTitle">—</strong>
        <div class="mini-track"><span id="miniProgress"></span></div>
      </div>
      <button class="icon-btn mini-btn" id="miniPlay" type="button" aria-label="播放 / 暂停" data-playing="false">
        <svg class="control-icon icon-play" viewBox="0 0 24 24" aria-hidden="true"><polygon points="8 5 19 12 8 19" fill="currentColor"/></svg>
        <svg class="control-icon icon-pause" viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="13.5" y="5" width="4" height="14" rx="1" fill="currentColor"/></svg>
      </button>
      <button class="icon-btn mini-btn" id="miniNext" type="button" aria-label="下一首">
        <svg class="control-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="5 4 15 12 5 20"/><line x1="19" y1="5" x2="19" y2="19"/></svg>
      </button>
      <button class="icon-btn mini-btn" id="miniClose" type="button" aria-label="收起迷你播放器">×</button>
    </div>`;

  const miniToggle = `
    <button class="mini-toggle" id="miniToggle" type="button" aria-label="展开迷你播放器" title="展开迷你播放器" hidden>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18.2V5.4l9-2v10.8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><circle cx="6.8" cy="18.2" r="2.8" fill="currentColor"/><circle cx="15.8" cy="14.2" r="2.8" fill="currentColor"/></svg>
    </button>`;

  const footer = accountMode
    ? ''
    : `
    <footer class="site-footer" id="siteFooter">
      <div class="container footer-grid">
        <div class="footer-brand">
          <span class="brand-mark" aria-hidden="true"><img src="/assets/img/icon.svg" alt=""></span>
          <strong>桃井爱莉 ·  FanAiri</strong>
          <p>桃井爱莉的非官方粉丝站</p>
            <p>本站的信息是站长手动整理与更新维护的，若出现纰漏请通过QQ群或者邮箱联系站长</p>
            <p>网站Q群：116348762</p>
        </div>
        <div class="footer-note">
          <p>本网站为非官方粉丝作品，与 SEGA / Colorful Palette / Crypton Future Media 无关</p>
          <p>角色与相关素材版权归原权利方所有；本站不因为展示了这些内容而占有作品所有权</p>
    <nav class="footer-nav" aria-label="页面链接">
      <a href="/nav" data-nav-home>导航页</a>
      <a href="/community/nav" data-community-home>社区</a>
      <a href="/home" data-sekai-home>「世界」小屋</a>
      <a href="/playground" data-playground-home>小游戏</a>
      </nav>
          <div class="footer-social" aria-label="社交链接">
            <a href="https://github.com/ERSAN-exe/FanAiri" target="_blank" rel="noopener noreferrer">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 .7a11.5 11.5 0 0 0-3.64 22.4c.58.1.79-.25.79-.55v-2.16c-3.22.7-3.9-1.37-3.9-1.37-.53-1.34-1.3-1.7-1.3-1.7-1.06-.72.08-.71.08-.71 1.17.08 1.79 1.2 1.79 1.2 1.04 1.79 2.73 1.27 3.4.97.1-.75.41-1.27.74-1.56-2.57-.29-5.27-1.28-5.27-5.7 0-1.26.45-2.29 1.2-3.1-.12-.29-.52-1.47.11-3.06 0 0 .97-.31 3.18 1.18a11 11 0 0 1 5.79 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.77.11 3.06.75.81 1.2 1.84 1.2 3.1 0 4.43-2.71 5.4-5.29 5.69.42.36.79 1.07.79 2.16v3.2c0 .3.21.66.8.55A11.5 11.5 0 0 0 12 .7Z"/></svg>
              <span>GitHub</span>
            </a>
            <a href="https://space.bilibili.com/558291842" target="_blank" rel="noopener noreferrer">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7.1 3.2 9 5.1h6l1.9-1.9a1.05 1.05 0 0 1 1.49 1.49L17.8 5.3H19a4 4 0 0 1 4 4v8.2a4 4 0 0 1-4 4H5a4 4 0 0 1-4-4V9.3a4 4 0 0 1 4-4h1.2L5.6 4.7A1.05 1.05 0 0 1 7.1 3.2Zm11.9 4.2H5a2 2 0 0 0-2 2v8.1a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9.4a2 2 0 0 0-2-2ZM7.7 11.4c.6 0 1 .45 1 1v1.3c0 .55-.4 1-1 1s-1-.45-1-1v-1.3c0-.55.4-1 1-1Zm8.6 0c.6 0 1 .45 1 1v1.3c0 .55-.4 1-1 1s-1-.45-1-1v-1.3c0-.55-.4-1 1-1Z"/></svg>
              <span>Bilibili</span>
            </a>
            <a href="mailto:zero23_feedback@outlook.com" title="zero23_feedback@outlook.com">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 5h18a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm0 2v.4l9 5.4 9-5.4V7H3Zm18 2.9-8.5 5.1a1 1 0 0 1-1 0L3 9.9V17h18v-7.1Z"/></svg>
              <span>站长邮箱</span>
            </a>
            <a href="https://afdian.com/a/01ersan23" target="_blank" rel="noopener noreferrer"><img class="footer-social-badge" src="/assets/img/afdian.svg" alt="" aria-hidden="true"><span>爱发电</span></a>
          </div>
          <p class="footer-credit footer-legal"><a data-main-doc href="/docs/privacy">隐私政策</a> · <a data-main-doc href="/docs/terms">用户协议</a> · <a data-main-doc href="/docs/community-guidelines">社区规范</a> · <a data-main-doc href="/docs/copyright">版权投诉</a> · <a data-main-doc href="/docs/minor-protection">未成年人保护</a></p>
          <p class="footer-small">© <span id="footerYear">2026</span> 铃一贰叁 · FanAiri</p>
          <p class="footer-credit"><a href="https://sekai.best/" target="_blank" rel="noopener noreferrer">SekaiViewer</a> 提供了本站所需的角色资源</p>
          <p class="footer-credit">部分人物信息来自 <a href="https://moegirl.uk/%E6%A1%83%E4%BA%95%E7%88%B1%E8%8E%89" target="_blank" rel="noopener noreferrer">萌娘百科</a> </p>
          <p class="site-version" data-site-version></p>
        </div>
      </div>
    </footer>`;

  const footerUrl = accountMode
    ? '/account/footer.html'
    : communityMode
      ? '/community/footer.html'
      : playgroundMode || playgroundNavMode
        ? '/playground/footer.html'
        : '';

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
    document.querySelectorAll('[data-playground-home]').forEach((link) => {
      link.href = playgroundUrl('/');
      link.dataset.externalConfirm = 'false';
    });
    document.querySelectorAll('[data-playground-page]').forEach((link) => {
      link.href = playgroundUrl(link.dataset.playgroundPage || '/');
      link.dataset.externalConfirm = 'false';
    });
    document.querySelectorAll('[data-main-doc]').forEach((link) => {
      const path = link.getAttribute('href') || '/docs/privacy';
      link.href = docsUrl(path);
      link.dataset.externalConfirm = 'false';
    });
  }

  function setFooterYear(root = document) {
    const year = root.querySelector('#footerYear');
    if (year) year.textContent = String(new Date().getFullYear());
  }

  async function loadFooterFile() {
    try {
      const response = await fetch(footerUrl, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`页脚加载失败（${response.status}）`);
      const html = await response.text();
      const current = document.getElementById('siteFooter');
      if (current) current.outerHTML = html;
      else document.body.insertAdjacentHTML('beforeend', html);
      setFooterYear();
      syncSiteLinks();
    } catch (error) {
      console.error('[shell] footer', error);
    }
  }

  if (!authOnly) {
    document.body.insertAdjacentHTML('afterbegin', background);
    const headerMount = document.getElementById('siteHeaderMount');
    if (headerMount) headerMount.outerHTML = header;
    else document.body.insertAdjacentHTML('afterbegin', header);
    if (!skipFooter) {
      const footerMount = document.getElementById('siteFooterMount');
      if (footerMount) footerMount.outerHTML = footer;
      else document.body.insertAdjacentHTML('beforeend', footer);
      setFooterYear();
      syncSiteLinks();
      if (footerUrl) loadFooterFile();
    }

    if (!document.getElementById('miniPlayer')) {
      document.body.insertAdjacentHTML('beforeend', miniPlayer);
    }
    if (!document.getElementById('miniToggle')) {
      document.body.insertAdjacentHTML('beforeend', miniToggle);
    }
    if (!document.getElementById('audio')) {
      document.body.insertAdjacentHTML(
        'beforeend',
        '<audio id="audio" preload="metadata"></audio>',
      );
    }
  }

  if (!document.getElementById('confirmDialog')) {
    document.body.insertAdjacentHTML(
      'beforeend',
      `
      <dialog class="dialog dialog-sm" id="confirmDialog" aria-labelledby="confirmTitle">
        <div class="dialog-body">
          <h2 id="confirmTitle">确认操作</h2>
          <p class="confirm-message" id="confirmMessage"></p>
          <div class="dialog-actions">
            <button class="btn btn-ghost" type="button" id="confirmCancel">取消</button>
            <button class="btn btn-danger" type="button" id="confirmOk">删除</button>
          </div>
        </div>
      </dialog>

      <div class="toast-stack" id="toastStack" role="status" aria-live="polite" popover="manual"></div>
      <button class="back-to-top" id="backToTop" type="button" aria-label="回到顶部" title="回到顶部">↑</button>
      <noscript><div class="noscript">这个站点需要启用 JavaScript 才能正常浏览</div></noscript>
      `,
    );
  }
})();
