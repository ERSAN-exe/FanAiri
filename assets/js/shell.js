(function () {
  const page = document.body.dataset.page || 'home';
  const production = /(^|\.)fanairi\.top$/i.test(window.location.hostname);
  const shellMode = document.body.dataset.shell || 'full';
  const authOnly = shellMode === 'auth-only';
  const communityMode = shellMode === 'community';
  const skipFooter = shellMode === 'sekai';
  const compactAtLoad = window.matchMedia('(max-width: 960px)').matches;
  const mainOrigin = 'https://airi.fanairi.top';
  const communityOrigin = 'https://community.fanairi.top';
  const chibiOrigin = 'https://chibi.fanairi.top';
  const navOrigin = 'https://fanairi.top';
  const navUrl = () => (production ? `${navOrigin}/` : '/nav');
  const mainUrl = (path = '/') => (production ? `${mainOrigin}${path}` : path);
  const communityUrl = (path = '/illustrations') =>
    production ? `${communityOrigin}${path}` : `/community${path}`;
  const chibiUrl = (path = '/home') => (production ? `${chibiOrigin}${path}` : path);
  const brandTitle = communityMode ? 'FanAiri社区' : 'FanAiri';
  const brandSubtitle = communityMode ? '桃井爱莉 · FanAiri' : '桃井爱莉 · FanAiri';
  const brandHref = communityMode ? communityUrl('/illustrations') : mainUrl('/');
  const navItems = communityMode
    ? [
        { id: 'illustrations', href: communityUrl('/illustrations'), label: '插画' },
        { id: 'posts', href: communityUrl('/posts'), label: '帖子' },
        { id: 'my-works', href: communityUrl('/my-works'), label: '我的作品' },
        { id: 'forum', href: communityUrl('/forum'), label: '聊天室' },
        { id: 'news', href: communityUrl('/news'), label: '公告' },
        { id: 'main', href: mainUrl('/'), label: '主站 ↗' },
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
        { id: 'community', href: communityUrl('/forum'), label: '社区 ↗' },
        { id: 'sekai', href: chibiUrl('/home'), label: '「世界」小屋 ↗' },
      ];

  const navLinks = navItems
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
        <a class="brand" href="${brandHref}" aria-label="${communityMode ? '回到社区首页' : '回到首页'}">
          <span class="brand-mark" aria-hidden="true"><img src="/assets/img/icon.svg" alt=""></span>
          <span class="brand-text">
            <strong>${brandTitle}</strong>
            <small>${brandSubtitle}</small>
          </span>
        </a>
        <nav class="main-nav" id="mainNav" aria-label="主导航">${navLinks}</nav>
        <div class="header-actions">
          <div id="authSlot" class="auth-slot"></div>
          <button class="nav-toggle" id="navToggle" type="button" aria-label="打开菜单" aria-expanded="false" aria-controls="navDrawer">
            <span></span><span></span><span></span>
          </button>
        </div>
      </div>
    </header>
    <aside class="nav-drawer" id="navDrawer" aria-label="站点导航" aria-hidden="true">
      <div class="nav-drawer-head">
        <div class="nav-drawer-title">
          <span class="nav-drawer-eyebrow">NAVIGATION</span>
          <strong>站点导航</strong>
        </div>
      </div>
      ${navLinks}
      <div class="nav-drawer-foot">
        <span>${communityMode ? 'FanAiri社区' : '桃井爱莉 · FanAiri'}</span>
      </div>
    </aside>
    <div class="nav-backdrop" id="navBackdrop" aria-hidden="true" hidden></div>`;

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

  const footer = `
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
      <a href="/home" data-sekai-home>「世界」小屋</a>
      <a href="/community/forum" data-community-page="/forum">社区</a>
      </nav>
          <div class="footer-social" aria-label="社交链接">
            <a href="https://github.com/ERSAN-exe/FanAiri" target="_blank" rel="noopener noreferrer">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 .7a11.5 11.5 0 0 0-3.64 22.4c.58.1.79-.25.79-.55v-2.16c-3.22.7-3.9-1.37-3.9-1.37-.53-1.34-1.3-1.7-1.3-1.7-1.06-.72.08-.71.08-.71 1.17.08 1.79 1.2 1.79 1.2 1.04 1.79 2.73 1.27 3.4.97.1-.75.41-1.27.74-1.56-2.57-.29-5.27-1.28-5.27-5.7 0-1.26.45-2.29 1.2-3.1-.12-.29-.52-1.47.11-3.06 0 0 .97-.31 3.18 1.18a11 11 0 0 1 5.79 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.77.11 3.06.75.81 1.2 1.84 1.2 3.1 0 4.43-2.71 5.4-5.29 5.69.42.36.79 1.07.79 2.16v3.2c0 .3.21.66.8.55A11.5 11.5 0 0 0 12 .7Z"/></svg>
              <span>GitHub</span>
            </a>
            <a href="https://space.bilibili.com/558291842" target="_blank" rel="noopener noreferrer">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7.1 3.2 9 5.1h6l1.9-1.9a1.05 1.05 0 0 1 1.49 1.49L17.8 5.3H19a4 4 0 0 1 4 4v8.2a4 4 0 0 1-4 4H5a4 4 0 0 1-4-4V9.3a4 4 0 0 1 4-4h1.2L5.6 4.7A1.05 1.05 0 0 1 7.1 3.2Zm11.9 4.2H5a2 2 0 0 0-2 2v8.1a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9.4a2 2 0 0 0-2-2ZM7.7 11.4c.6 0 1 .45 1 1v1.3c0 .55-.4 1-1 1s-1-.45-1-1v-1.3c0-.55.4-1 1-1Zm8.6 0c.6 0 1 .45 1 1v1.3c0 .55-.4 1-1 1s-1-.45-1-1v-1.3c0-.55.4-1 1-1Z"/></svg>
              <span>Bilibili</span>
            </a>
            <a href="mailto:zero23_feedback@outlook.com" title="zero23_feedback@outlook.com">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 5h18a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Zm0 2v.4l9 5.4 9-5.4V7H3Zm18 2.9-8.5 5.1a1 1 0 0 1-1 0L3 9.9V17h18v-7.1Z"/></svg>
              <span>站长邮箱</span>
            </a>
            <a href="https://afdian.com/a/01ersan23" target="_blank" rel="noopener noreferrer">
              <span class="footer-social-icon" aria-hidden="true">爱</span>
              <span>爱发电</span>
            </a>
          </div>
          <p class="footer-credit footer-legal"><a data-main-doc href="/docs/privacy">隐私政策</a> · <a data-main-doc href="/docs/terms">用户协议</a> · <a data-main-doc href="/docs/community-guidelines">社区规范</a> · <a data-main-doc href="/docs/copyright">版权投诉</a> · <a data-main-doc href="/docs/minor-protection">未成年人保护</a></p>
          <p class="footer-small">© <span id="footerYear">2026</span> 铃一贰叁 · FanAiri</p>
          <p class="footer-credit"><a href="https://sekai.best/" target="_blank" rel="noopener noreferrer">SekaiViewer</a> 提供了本站所需的角色资源</p>
          <p class="footer-credit">部分人物信息来自 <a href="https://moegirl.uk/%E6%A1%83%E4%BA%95%E7%88%B1%E8%8E%89" target="_blank" rel="noopener noreferrer">萌娘百科</a> </p>
        </div>
      </div>
    </footer>`;

  const footerUrl = communityMode ? '/community/footer.html' : '';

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
      link.href = communityUrl('/illustrations');
      link.dataset.externalConfirm = 'false';
    });
    document.querySelectorAll('[data-community-page]').forEach((link) => {
      link.href = communityUrl(link.dataset.communityPage || '/illustrations');
      link.dataset.externalConfirm = 'false';
    });
    document.querySelectorAll('[data-main-doc]').forEach((link) => {
      const path = link.getAttribute('href') || '/docs/privacy';
      link.href = production ? `${mainOrigin}${path}` : path;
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

  if (!document.getElementById('authDialog')) {
    document.body.insertAdjacentHTML(
      'beforeend',
      `
      <dialog class="dialog auth-dialog" id="authDialog" aria-labelledby="authTitle">
        <div class="dialog-body">
          <header class="dialog-head">
            <h2 id="authTitle">欢迎来到FanAiri</h2>
            <button class="dialog-close" type="button" data-close aria-label="关闭">×</button>
          </header>
          <p class="dialog-lead">登录后可使用本站的所有功能</p>
          <div class="segmented segmented-auth" role="tablist" aria-label="登录和注册">
            <button class="seg-btn is-active" type="button" data-auth-tab="login" role="tab" aria-selected="true">登录</button>
            <button class="seg-btn" type="button" data-auth-tab="register" role="tab" aria-selected="false">注册</button>
          </div>

          <form class="stack-form" id="loginForm" novalidate>
            <label class="field">
              <span>用户名 / 邮箱</span>
              <input name="username" type="text" autocomplete="username" required maxlength="254" placeholder="请输入用户名或邮箱">
            </label>
            <label class="field">
              <span>密码</span>
              <input name="password" type="password" autocomplete="current-password" required maxlength="72" placeholder="请输入密码">
            </label>
            <button class="auth-link" type="button" data-reset-open>找回账号</button>
            <p class="form-error" data-error hidden></p>
            <button class="btn btn-primary btn-block" type="submit">登录</button>
          </form>

          <form class="stack-form" id="registerForm" novalidate hidden>
            <label class="field">
              <span>用户名</span>
              <input name="username" type="text" autocomplete="username" required minlength="3" maxlength="20" pattern="[A-Za-z0-9]{3,20}" placeholder="3–20 位英文或数字">
            </label>
            <label class="field">
              <span>昵称</span>
              <input name="displayName" type="text" autocomplete="nickname" required minlength="2" maxlength="20" placeholder="2–10 个字，可使用任意字符">
            </label>
            <label class="field">
              <span>邮箱</span>
              <input name="email" type="email" autocomplete="email" required maxlength="254" placeholder="用于接收验证码">
            </label>
            <label class="field">
              <span>邮箱验证码</span>
              <div class="code-row">
                <input name="code" type="text" inputmode="numeric" autocomplete="one-time-code" required maxlength="6" pattern="[0-9]{6}" placeholder="6 位验证码">
                <button class="btn btn-ghost btn-code" type="button" data-email-code="register">获取验证码</button>
              </div>
            </label>
            <label class="field">
              <span>密码</span>
              <input name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="72" placeholder="至少 8 位">
            </label>
            <label class="field">
              <span>确认密码</span>
              <input name="confirmPassword" type="password" autocomplete="new-password" required minlength="8" maxlength="72" placeholder="请再次输入密码">
            </label>
            <p class="form-hint">若没有收到验证码，可能是被归类到垃圾邮件</p>
            <p class="form-error" data-error hidden></p>
            <button class="btn btn-primary btn-block" type="submit">注册并登录</button>
            <p class="auth-agreement">注册即代表您同意本站 <a href="/docs/terms" data-main-doc>用户协议</a></p>
          </form>
        </div>
      </dialog>

      <dialog class="dialog auth-dialog" id="resetDialog" aria-labelledby="resetDialogTitle">
        <div class="dialog-body">
          <header class="dialog-head">
            <h2 id="resetDialogTitle">找回账号</h2>
            <button class="dialog-close" type="button" data-close aria-label="关闭">×</button>
          </header>
          <p class="dialog-lead">通过注册邮箱验证码重置密码，重置后需要重新登录</p>
          <form class="stack-form" id="resetForm" novalidate>
            <label class="field">
              <span>注册邮箱</span>
              <input name="email" type="email" autocomplete="email" required maxlength="254" placeholder="请输入注册时使用的邮箱">
            </label>
            <label class="field">
              <span>邮箱验证码</span>
              <div class="code-row">
                <input name="code" type="text" inputmode="numeric" autocomplete="one-time-code" required maxlength="6" pattern="[0-9]{6}" placeholder="6 位验证码">
                <button class="btn btn-ghost btn-code" type="button" data-email-code="reset">获取验证码</button>
              </div>
            </label>
            <label class="field">
              <span>新密码</span>
              <input name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="72" placeholder="至少 8 位">
            </label>
            <label class="field">
              <span>确认新密码</span>
              <input name="confirmPassword" type="password" autocomplete="new-password" required minlength="8" maxlength="72" placeholder="请再次输入新密码">
            </label>
            <p class="form-hint">重置密码后需要重新登录</p>
            <p class="form-error" data-error hidden></p>
            <button class="btn btn-primary btn-block" type="submit">重置密码</button>
          </form>
        </div>
      </dialog>

      <dialog class="dialog profile-dialog" id="profileDialog" aria-labelledby="profileDialogTitle">
        <div class="dialog-body">
          <header class="dialog-head">
            <h2 id="profileDialogTitle">个人设置</h2>
            <button class="dialog-close" type="button" data-close aria-label="关闭">×</button>
          </header>
          <p class="dialog-lead">基本信息管理</p>

          <div class="profile-summary">
            <div class="profile-avatar-slot" id="profileAvatar"></div>
            <div class="profile-summary-text">
              <strong id="profileName">—</strong>
              <span id="profileEmailText">—</span>
              <small id="profileUsername">@—</small>
              <div class="profile-badges" id="profileBadges" hidden></div>
            </div>
            <label class="btn btn-ghost profile-avatar-upload">
              更换头像
              <input id="profileAvatarInput" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden>
            </label>
          </div>

          <div class="profile-settings">
            <form class="stack-form profile-form" id="profileNameForm" novalidate>
              <h3>修改昵称</h3>
              <label class="field"><span>新昵称</span><input name="displayName" required minlength="2" maxlength="10" placeholder="2–10 个字"></label>
              <p class="form-error" data-error hidden></p>
              <button class="btn btn-ghost btn-block" type="submit">保存昵称</button>
            </form>

            <form class="stack-form profile-form" id="profileBioForm" novalidate>
              <h3>个人简介</h3>
              <label class="field"><span>简介会显示在用户的悬停卡片上</span><textarea name="bio" rows="4" maxlength="200" placeholder="输入简介内容"></textarea></label>
              <p class="form-error" data-error hidden></p>
              <button class="btn btn-ghost btn-block" type="submit">保存简介</button>
            </form>

            <div class="profile-action-card">
              <h3>账号安全</h3>
              <p>管理账号</p>
              <button class="btn btn-ghost btn-block" type="button" id="profilePasswordTrigger">修改密码</button>
              <button class="btn btn-ghost btn-block" type="button" id="profileEmailTrigger">修改邮箱</button>
              <button class="btn btn-danger btn-block" type="button" id="profileDeleteTrigger">删除账号</button>
            </div>
          </div>

        </div>
      </dialog>

      <dialog class="dialog dialog-sm profile-subdialog" id="passwordDialog" aria-labelledby="passwordDialogTitle">
        <div class="dialog-body">
          <header class="dialog-head">
            <h2 id="passwordDialogTitle">修改密码</h2>
            <button class="dialog-close" type="button" data-close aria-label="关闭">×</button>
          </header>
          <form class="stack-form profile-form" id="profilePasswordForm" novalidate>
            <p class="form-hint">当前邮箱：<strong id="profilePasswordEmailText">—</strong></p>
            <input name="email" type="hidden" id="profilePasswordEmail">
            <label class="field"><span>邮箱验证码</span>
              <div class="code-row">
                <input name="code" type="text" inputmode="numeric" autocomplete="one-time-code" required maxlength="6" pattern="[0-9]{6}" placeholder="输入当前邮箱收到的 6 位验证码">
                <button class="btn btn-ghost btn-code" type="button" data-email-code="change-password">获取验证码</button>
              </div>
            </label>
            <label class="field"><span>新密码</span><input name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="72"></label>
            <label class="field"><span>确认新密码</span><input name="confirmPassword" type="password" autocomplete="new-password" required minlength="8" maxlength="72"></label>
            <p class="form-error" data-error hidden></p>
            <button class="btn btn-primary btn-block" type="submit">确认修改密码</button>
          </form>
        </div>
      </dialog>

      <dialog class="dialog profile-subdialog" id="emailDialog" aria-labelledby="emailDialogTitle">
        <div class="dialog-body">
          <header class="dialog-head">
            <h2 id="emailDialogTitle">修改邮箱</h2>
            <button class="dialog-close" type="button" data-close aria-label="关闭">×</button>
          </header>
          <p class="dialog-lead">为了账号安全，请先验证当前邮箱，再填写新邮箱 </p>

          <form class="stack-form profile-form" id="profileEmailVerifyForm" novalidate>
            <p class="form-hint">当前邮箱：<strong id="profileEmailCurrentText">—</strong></p>
            <input name="email" type="hidden" id="profileEmailCurrent">
            <label class="field"><span>当前邮箱验证码</span>
              <div class="code-row">
                <input name="code" type="text" inputmode="numeric" autocomplete="one-time-code" required maxlength="6" pattern="[0-9]{6}" placeholder="输入当前邮箱收到的 6 位验证码">
                <button class="btn btn-ghost btn-code" type="button" data-email-code="change-email-old">获取验证码</button>
              </div>
            </label>
            <p class="form-error" data-error hidden></p>
            <button class="btn btn-primary btn-block" type="submit">验证当前邮箱</button>
          </form>

          <form class="stack-form profile-form" id="profileEmailForm" novalidate hidden>
            <p class="form-hint">当前邮箱已验证，请填写新的邮箱地址 </p>
            <input name="proof" type="hidden">
            <label class="field"><span>新邮箱</span><input name="email" type="email" autocomplete="email" required maxlength="254" placeholder="新邮箱地址"></label>
            <label class="field"><span>新邮箱验证码</span>
              <div class="code-row">
                <input name="code" type="text" inputmode="numeric" autocomplete="one-time-code" required maxlength="6" pattern="[0-9]{6}" placeholder="6 位验证码">
                <button class="btn btn-ghost btn-code" type="button" data-email-code="change-email">获取验证码</button>
              </div>
            </label>
            <p class="form-hint">验证码会发送到新邮箱，若没有收到验证码，可能是被归类到垃圾邮件 </p>
            <p class="form-error" data-error hidden></p>
            <button class="btn btn-primary btn-block" type="submit">保存新邮箱</button>
          </form>
        </div>
      </dialog>

      <dialog class="dialog dialog-sm profile-subdialog" id="deleteAccountDialog" aria-labelledby="deleteAccountDialogTitle">
        <div class="dialog-body">
          <header class="dialog-head">
            <h2 id="deleteAccountDialogTitle">删除账号</h2>
            <button class="dialog-close" type="button" data-close aria-label="关闭">×</button>
          </header>
            <p class="dialog-lead">
             <span style="color: #e53935;">此操作不可恢复！</span>当前账号的已发布内容会保留
              </p>
          <form class="stack-form profile-form" id="profileDeleteForm" novalidate>
            <p class="form-hint">账号邮箱：<strong id="profileDeleteEmailText">—</strong></p>
            <input name="email" type="hidden" id="profileDeleteEmail">
            <label class="field"><span>当前密码</span>
              <input name="password" type="password" autocomplete="current-password" required maxlength="72" placeholder="请输入当前登录密码">
            </label>
            <label class="field"><span>邮箱验证码</span>
              <div class="code-row">
                <input name="code" type="text" inputmode="numeric" autocomplete="one-time-code" required maxlength="6" pattern="[0-9]{6}" placeholder="输入当前邮箱收到的 6 位验证码">
                <button class="btn btn-ghost btn-code" type="button" data-email-code="delete-account">获取验证码</button>
              </div>
            </label>
            <p class="form-hint">若没有收到验证码，可能是被归类到垃圾邮件</p>
            <p class="form-error" data-error hidden></p>
            <button class="btn btn-danger btn-block" type="submit">删除账号</button>
          </form>
        </div>
      </dialog>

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

  if (!document.getElementById('notificationDialog')) {
    document.body.insertAdjacentHTML(
      'beforeend',
      `
      <dialog class="dialog notification-dialog" id="notificationDialog" aria-labelledby="notificationDialogTitle">
        <div class="dialog-body">
          <header class="dialog-head">
            <h2 id="notificationDialogTitle">消息通知</h2>
            <button class="dialog-close" type="button" data-close aria-label="关闭">×</button>
          </header>
          <p class="dialog-lead">审核状态，点赞与评论</p>
          <div class="notification-list" id="notificationMount"></div>
        </div>
      </dialog>
      `,
    );
  }
})();
