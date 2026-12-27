(function () {
  const FA = (window.FA = window.FA || {});
  let info = null;
  let loading = null;
  let observer = null;

  function formatUpdatedAt(value) {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const pad = (num) => String(num).padStart(2, '0');
    return `${date.getFullYear()}/${pad(date.getMonth() + 1)}/${pad(date.getDate())} ${pad(
      date.getHours(),
    )}:${pad(date.getMinutes())}`;
  }

  function label() {
    if (!info?.commit) return '';
    const updatedAt = formatUpdatedAt(info.updatedAt);
    return `网站版本: ${info.commit}${updatedAt ? ` 更新时间: ${updatedAt}` : ''}`;
  }

  function apply(root = document) {
    const text = label();
    if (!text) return;
    root.querySelectorAll('[data-site-version]').forEach((node) => {
      if (node.dataset.siteVersionReady === '1') return;
      node.textContent = text;
      node.dataset.siteVersionReady = '1';
    });
  }

  function watch() {
    if (observer || !info || !document.body) return;
    observer = new MutationObserver(() => apply());
    observer.observe(document.body, { childList: true, subtree: true });
  }

  async function load() {
    if (!loading) {
      loading = fetch('/api/site-version', { cache: 'no-store' })
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => {
          const commit = String(data?.commit || '').trim();
          if (commit) info = { commit, updatedAt: String(data?.updatedAt || '').trim() };
        })
        .catch(() => {});
    }
    await loading;
    apply();
    watch();
  }

  FA.siteVersion = { apply, load };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => load(), { once: true });
  } else {
    load();
  }
})();
