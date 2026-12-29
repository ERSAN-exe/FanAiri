const NAV_ITEMS = [
  { id: 'overview', path: '/overview', label: '概览' },
  { id: 'reports', path: '/reports', label: '举报管理' },
  { id: 'illustrations', path: '/illustrations', label: '插画管理' },
  { id: 'posts', path: '/posts', label: '帖子管理' },
  { id: 'chat', path: '/chat', label: '聊天管理' },
  { id: 'users', path: '/users', label: '用户管理' },
  { id: 'announcements', path: '/announcements', label: '公告发布' },
  { id: 'mail', path: '/mail', label: '邮件发送' },
  { id: 'ai', path: '/ai', label: 'AI 审核' },
  { id: 'logs', path: '/logs', label: '运行日志' },
];

const PAGE_TITLES = {
  overview: '概览',
  reports: '举报管理',
  illustrations: '插画管理',
  posts: '帖子管理',
  chat: '聊天管理',
  users: '用户管理',
  announcements: '公告发布',
  mail: '邮件发送',
  ai: 'AI 审核',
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

function renderNav(view, base = '/admin') {
  return NAV_ITEMS.map(
    (item) =>
      `<a href="${base}${item.path}" class="admin-tab${item.id === view ? ' is-active' : ''}"${
        item.id === view ? ' aria-current="page"' : ''
      }>${item.label}${
        item.id === 'reports'
          ? '<span class="admin-nav-dot" data-admin-nav-dot="reports" aria-label="有新的待处理举报" hidden></span>'
          : ''
      }</a>`,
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
      <div class="admin-header-inner">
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

function renderApp(view, authenticated, base = '/admin') {
  const siteHref = base ? '/nav' : 'https://fanairi.top/';
  return `
      <section class="admin-app" id="adminApp"${authenticated ? '' : ' hidden'}>
        <div class="admin-shell" id="adminShell">
          <aside class="admin-sidebar" id="adminSidebar" aria-label="后台导航">
            <div class="admin-sidebar-head">
              <span class="admin-sidebar-eyebrow">NAVIGATION</span>
              <strong>管理导航</strong>
            </div>
            <nav class="admin-tabs" id="adminTabs" aria-label="后台页面">
              ${renderNav(view, base)}
            </nav>
            <div class="admin-sidebar-bottom">
              <a class="admin-sidebar-site-link admin-site-link" href="${siteHref}" target="_blank" rel="noopener">返回导航页 ↗</a>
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
        <div class="admin-confirm-extra" id="adminConfirmExtra" hidden></div>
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
  const base = options.base === undefined ? '/admin' : String(options.base || '');
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} · 控制后台</title>
  <meta name="robots" content="noindex,nofollow">
  <meta name="theme-color" content="#FFAACC">
  <link rel="icon" href="/assets/img/icon.svg" type="image/svg+xml">
  <link rel="stylesheet" href="/admin/admin.css?v=20261229-4">
</head>
<body data-admin-view="${safeView}" data-admin-auth="${authenticated ? '1' : '0'}" data-admin-name="${escapeHtml(
    authenticated ? displayName : '',
  )}" data-admin-owner="${authenticated && user?.isOwner ? '1' : '0'}">
  ${renderHeader(authenticated, userLabel)}
  <main class="admin-main">
    ${renderLogin(authenticated)}
    ${renderApp(safeView, authenticated, base)}
  </main>
  ${renderDialogs()}
  <script src="/assets/js/reactions.js?v=20261225-1"></script>
  <script src="/assets/js/markdown.js"></script>
  <script src="/admin/admin.js?v=20261229-4"></script>
</body>
</html>`;
}
