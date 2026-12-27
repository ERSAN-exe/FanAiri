(function () {
  const FA = (window.FA = window.FA || {});

  async function init() {
    try {
      if (FA.playground?.ready) await FA.playground.ready();
    } catch (error) {
      console.error('[playground-news] boot failed', error);
    }
    try {
      FA.ui?.initReveal?.();
      if (FA.announcements?.mount) await FA.announcements.mount();
    } catch (error) {
      console.error('[playground-news] announcements failed', error);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
