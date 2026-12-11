(function () {
  const toggle = document.getElementById('docsNavToggle');
  const nav = document.getElementById('docsNav');
  const backdrop = document.getElementById('docsNavBackdrop');

  if (!toggle || !nav) return;

  const setOpen = (open, restoreFocus = true) => {
    const next = Boolean(open);
    nav.classList.toggle('is-open', next);
    toggle.setAttribute('aria-expanded', String(next));
    toggle.setAttribute('aria-label', next ? '关闭文档菜单' : '打开文档菜单');
    if (backdrop) backdrop.hidden = !next;
    document.body.classList.toggle('docs-nav-open', next);
    if (next) nav.querySelector('a')?.focus();
    else if (restoreFocus && nav.contains(document.activeElement)) toggle.focus();
  };

  toggle.addEventListener('click', () => setOpen(!nav.classList.contains('is-open')));
  backdrop?.addEventListener('click', () => setOpen(false));
  nav.addEventListener('click', (event) => {
    if (event.target.closest('a')) setOpen(false, false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setOpen(false);
  });
  window.addEventListener('resize', () => {
    if (window.matchMedia('(min-width: 761px)').matches) setOpen(false, false);
  });
})();
