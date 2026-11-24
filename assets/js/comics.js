(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, toast } = FA.ui;

  const state = {
    groups: [],
    loaded: false,
  };

  function renderEmpty(message) {
    const list = $('#comicList');
    const empty = $('#comicEmpty');
    if (list) list.textContent = '';
    if (empty) {
      empty.hidden = false;
      const text = empty.querySelector('p');
      if (text) text.textContent = message;
    }
  }

  function makePage(page, index) {
    const figure = el('figure', 'comic-page');
    if (page.kind === 'pdf') {
      const link = el('a', 'comic-pdf', '打开 PDF 阅读');
      link.href = page.url;
      link.target = '_blank';
      link.rel = 'noopener';
      figure.appendChild(link);
    } else {
      const img = el('img');
      img.src = page.url;
      img.alt = page.title || `第 ${index + 1} 页`;
      img.loading = 'lazy';
      img.decoding = 'async';
      figure.appendChild(img);
    }
    const caption = el('figcaption');
    caption.appendChild(el('span', '', String(index + 1).padStart(2, '0')));
    caption.appendChild(el('strong', '', page.title));
    figure.appendChild(caption);
    return figure;
  }

  function render() {
    const list = $('#comicList');
    const empty = $('#comicEmpty');
    if (!list) return;
    list.textContent = '';

    if (!state.groups.length) {
      renderEmpty('官方漫画正在准备中，敬请期待 ');
      return;
    }

    state.groups.forEach((group) => {
      const section = el('section', 'comic-group');
      const head = el('header', 'comic-group-head');
      const title = el('div');
      title.appendChild(el('h2', '', group.title));
      title.appendChild(el('p', '', `${group.pages.length} 页`));
      head.appendChild(title);
      section.appendChild(head);

      const pages = el('div', 'comic-pages');
      group.pages.forEach((page, index) => pages.appendChild(makePage(page, index)));
      section.appendChild(pages);
      list.appendChild(section);
    });

    if (empty) empty.hidden = true;
  }

  async function mount() {
    if (state.loaded) {
      render();
      return;
    }
    try {
      const data = await FA.api.get('/api/comics');
      state.groups = data && Array.isArray(data.groups) ? data.groups : [];
      state.loaded = true;
      render();
    } catch (error) {
      renderEmpty(error.message || '官方漫画暂时无法加载，请稍后再试 ');
      toast(error.message || '官方漫画加载失败', 'error');
    }
  }

  FA.comics = { mount };
})();
