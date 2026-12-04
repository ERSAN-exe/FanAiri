(function () {
  const FA = window.FA || {};

  function syncDocsLinks() {
    const production = /(^|\.)fanairi\.top$/i.test(window.location.hostname);
    if (!production) return;
    document.querySelectorAll('[data-main-doc]').forEach((link) => {
      const path = link.getAttribute('href') || '';
      link.href = `https://fanairi.top${path}`;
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
    if (FA.support && typeof FA.support.mount === 'function') FA.support.mount();
    if (FA.chibi && typeof FA.chibi.mountSekai === 'function') {
      await FA.chibi.mountSekai();
    }
  }

  boot().catch((error) => console.error('[sekai] boot failed', error));
})();
