const NAV_ITEMS = [
  { id: 'overview', href: '/admin/overview', label: '概览' },
  { id: 'images', href: '/admin/images', label: '图片审核' },
  { id: 'illustrations', href: '/admin/illustrations', label: '插画管理' },
  { id: 'posts', href: '/admin/posts', label: '帖子管理' },
  { id: 'chat', href: '/admin/chat', label: '聊天管理' },
  { id: 'users', href: '/admin/users', label: '用户管理' },
  { id: 'announcements', href: '/admin/announcements', label: '公告发布' },
  { id: 'ai', href: '/admin/ai', label: 'AI 聊天审核' },
  { id: 'logs', href: '/admin/logs', label: '运行日志' },
];

const PAGE_TITLES = {
  overview: '概览',
  images: '图片审核',
  illustrations: '插画管理',
  posts: '帖子管理',
  chat: '聊天管理',
  users: '用户管理',
  announcements: '公告发布',
  ai: 'AI 聊天审核',
  logs: '运行日志',
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderNav(view) {
  return NAV_ITEMS.map(
    (item) =>
      `<a href="${item.href}" class="admin-tab${item.id === view ? ' is-active' : ''}"${
        item.id === view ? ' aria-current="page"' : ''
      }>${item.label}</a>`,
  ).join('\n              ');
}

function renderHeader(authenticated, userLabel) {
  return `
    <div class="admin-bg" aria-hidden="true">
      <span class="admin-blob admin-blob-a"></span>
      <span class="admin-blob admin-blob-b"></span>
      <span class="admin-dots"></span>
    </div>

    <header class="admin-header">
      <div class="admin-header-main">
        <div class="admin-brand">
          <span class="admin-brand-mark" aria-hidden="true"><img src="/assets/img/icon.svg" alt=""></span>
          <div class="admin-brand-text">
            <strong>控制后台</strong>
            <small>ADMIN CONSOLE</small>
          </div>
        </div>
      </div>
      <div class="admin-header-actions">
        <span class="admin-user-name" id="adminUserName"${authenticated ? '' : ' hidden'}>${authenticated ? escapeHtml(userLabel) : ''}</span>
        <button
          class="admin-nav-toggle"
          id="adminNavToggle"
          type="button"
          aria-label="打开后台导航"
          aria-controls="adminSidebar"
          aria-expanded="false"${authenticated ? '' : ' hidden'}
        >
          <span></span><span></span><span></span>
        </button>
      </div>
    </header>
  `;
}

function renderLogin(authenticated) {
  return `
      <section class="admin-login" id="loginView"${authenticated ? ' hidden' : ''}>
        <div class="admin-login-card">
          <span class="admin-login-icon" aria-hidden="true"><img src="/assets/img/icon.svg" alt=""></span>
          <span class="admin-eyebrow">FanAiri管理面板</span>
          <h1>管理员登录</h1>
          <p class="admin-muted">网站管理后台</p>
          <form class="admin-form" id="loginForm">
            <label class="admin-field">
              <span>用户名</span>
              <input name="username" type="text" autocomplete="username" required placeholder="管理员用户名">
            </label>
            <label class="admin-field">
              <span>密码</span>
              <input name="password" type="password" autocomplete="current-password" required placeholder="管理员密码">
            </label>
            <p class="admin-error" id="loginError" hidden></p>
            <button class="admin-btn primary" type="submit" id="loginSubmit">登录后台</button>
          </form>
          <p class="admin-hint">© 2026 铃一贰叁 · FanAiri</p>
        </div>
      </section>
  `;
}

function renderApp(view, authenticated) {
  return `
      <section class="admin-app" id="adminApp"${authenticated ? '' : ' hidden'}>
        <div class="admin-shell" id="adminShell">
          <aside class="admin-sidebar" id="adminSidebar" aria-label="后台导航">
            <div class="admin-sidebar-head">
              <span class="admin-sidebar-eyebrow">NAVIGATION</span>
              <strong>管理导航</strong>
            </div>
            <nav class="admin-tabs" id="adminTabs" aria-label="后台页面">
              ${renderNav(view)}
            </nav>
            <div class="admin-sidebar-bottom">
              <a class="admin-sidebar-site-link admin-site-link" href="/" target="_blank" rel="noopener">返回主站 ↗</a>
            </div>
          </aside>
          <div class="admin-content" id="adminContent" aria-live="polite">${
            authenticated ? '<div class="admin-empty">正在加载后台数据…</div>' : ''
          }</div>
        </div>
        <div class="admin-nav-backdrop" id="adminNavBackdrop" hidden></div>
      </section>
  `;
}

function renderFooter() {
  return `
    <footer class="site-footer admin-site-footer" id="siteFooter">
      <div class="container footer-grid">
        <div class="footer-brand">
          <span class="brand-mark" aria-hidden="true"><img src="/assets/img/icon.svg" alt=""></span>
          <strong>桃井爱莉  FanAiri</strong>
          <p>桃井爱莉的非官方粉丝站</p>
          <p>本站的信息是站长手动整理与更新维护的，若出现纰漏请通过QQ群或者邮箱联系站长</p>
        </div>
        <div class="footer-note">
          <p>本网站为非官方粉丝作品，与 SEGA / Colorful Palette / Crypton Future Media 无关</p>
          <p>角色与相关素材版权归原权利方所有；用户投稿的原创作品版权归用户本人所有；本网站不拥有任何转载作品的著作权</p>
          <div class="footer-social" aria-label="社交链接">
            <a href="https://github.com/ERSAN-exe" target="_blank" rel="noopener noreferrer">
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
          <p class="footer-credit"><a href="https://fanairi.top/docs">用户文档</a> · 使用帮助、发布规则与模板</p>
          <p class="footer-small">© <span id="footerYear">${new Date().getFullYear()}</span> 铃一贰叁 · FanAiri</p>
          <p>Powered by DeepSeek</p>
          <p class="footer-credit">感谢 <a href="https://sekai.best/" target="_blank" rel="noopener noreferrer">SekaiViewer</a> 提供本站所需的资源</p>
          <p class="footer-credit">部分人物信息来自 <a href="https://moegirl.uk/%E6%A1%83%E4%BA%95%E7%88%B1%E8%8E%89" target="_blank" rel="noopener noreferrer">萌娘百科</a> </p>
        </div>
      </div>
    </footer>
  `;
}

function renderDialogs() {
  return `
    <dialog class="admin-dialog" id="detailDialog" aria-labelledby="detailTitle">
      <div class="admin-dialog-body">
        <header class="admin-dialog-head">
          <h2 id="detailTitle">详情</h2>
          <button class="admin-dialog-close" type="button" data-close aria-label="关闭">×</button>
        </header>
        <div id="detailContent"></div>
      </div>
    </dialog>

    <dialog class="admin-dialog admin-confirm-dialog" id="adminConfirmDialog" aria-labelledby="adminConfirmTitle">
      <div class="admin-dialog-body">
        <header class="admin-dialog-head">
          <h2 id="adminConfirmTitle">确认操作</h2>
          <button class="admin-dialog-close" id="adminConfirmClose" type="button" aria-label="关闭">×</button>
        </header>
        <p class="admin-confirm-message" id="adminConfirmMessage"></p>
        <div class="admin-dialog-actions">
          <button class="admin-btn ghost" id="adminConfirmCancel" type="button">取消</button>
          <button class="admin-btn danger" id="adminConfirmOk" type="button">确定</button>
        </div>
      </div>
    </dialog>

    <dialog class="admin-dialog admin-confirm-dialog" id="rejectReasonDialog" aria-labelledby="rejectReasonTitle">
      <div class="admin-dialog-body">
        <header class="admin-dialog-head">
          <h2 id="rejectReasonTitle">填写拒绝原因</h2>
          <button class="admin-dialog-close" id="rejectReasonClose" type="button" aria-label="关闭">×</button>
        </header>
        <p class="admin-confirm-message" id="rejectReasonMessage"></p>
        <form class="admin-form" id="rejectReasonForm">
          <label class="admin-field">
            <span id="rejectReasonLabel">拒绝原因</span>
            <textarea class="admin-textarea" id="rejectReasonInput" rows="4" maxlength="500" placeholder="请填写拒绝原因，用户会在通知中看到"></textarea>
          </label>
          <p class="admin-error" id="rejectReasonError" hidden></p>
          <div class="admin-dialog-actions">
            <button class="admin-btn ghost" id="rejectReasonCancel" type="button">取消</button>
            <button class="admin-btn danger" id="rejectReasonOk" type="submit">确认拒绝</button>
          </div>
        </form>
      </div>
    </dialog>

    <dialog class="admin-dialog admin-confirm-dialog" id="ownerPasswordDialog" aria-labelledby="ownerPasswordTitle">
      <div class="admin-dialog-body">
        <header class="admin-dialog-head">
          <h2 id="ownerPasswordTitle">站长验证</h2>
          <button class="admin-dialog-close" id="ownerPasswordClose" type="button" aria-label="关闭">×</button>
        </header>
        <p class="admin-confirm-message" id="ownerPasswordMessage"></p>
        <form class="admin-form" id="ownerPasswordForm">
          <label class="admin-field">
            <span>站长密码</span>
            <input id="ownerPasswordInput" name="password" type="password" autocomplete="current-password" required maxlength="72" placeholder="请输入站长密码">
          </label>
          <p class="admin-error" id="ownerPasswordError" hidden></p>
          <div class="admin-dialog-actions">
            <button class="admin-btn ghost" id="ownerPasswordCancel" type="button">取消</button>
            <button class="admin-btn danger" id="ownerPasswordConfirm" type="submit">确认</button>
          </div>
        </form>
      </div>
    </dialog>

    <div class="admin-toasts" id="adminToasts" role="status" aria-live="polite" popover="manual"></div>
  `;
}

export function renderAdminPage(view = 'overview', options = {}) {
  const safeView = PAGE_TITLES[view] ? view : 'overview';
  const title = PAGE_TITLES[safeView];
  const authenticated = Boolean(options.authenticated);
  const user = options.user || null;
  const displayName = user?.displayName || '管理员';
  const userLabel = `${displayName} · ${user?.isOwner ? '站长' : '管理员'}`;
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} · 控制后台</title>
  <meta name="robots" content="noindex,nofollow">
  <meta name="theme-color" content="#FFAACC">
  <link rel="icon" href="/assets/img/icon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/admin/admin.css">
</head>
<body data-admin-view="${safeView}" data-admin-auth="${authenticated ? '1' : '0'}" data-admin-name="${escapeHtml(
    authenticated ? displayName : '',
  )}" data-admin-owner="${authenticated && user?.isOwner ? '1' : '0'}">
  ${renderHeader(authenticated, userLabel)}
  <main class="admin-main">
    ${renderLogin(authenticated)}
    ${renderApp(safeView, authenticated)}
  </main>
  ${renderFooter()}
  ${renderDialogs()}
  <script src="/admin/admin.js"></script>
</body>
</html>`;
}
