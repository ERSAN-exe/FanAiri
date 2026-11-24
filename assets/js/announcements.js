(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, avatar, timeAgo, toast } = FA.ui;

  const state = { items: [], sponsors: [] };

  function renderSponsors() {
    const list = $('#sponsorList');
    if (!list) return;
    list.textContent = '';
    if (!state.sponsors.length) {
      list.appendChild(el('p', 'sponsor-empty', '赞助者名单暂时为空'));
      return;
    }
    state.sponsors.forEach((user) => {
      const card = el('span', 'sponsor-name');
      card.appendChild(avatar(user, 'avatar-sm'));
      card.appendChild(el('span', '', user.displayName || '匿名'));
      FA.ui.bindProfileHover(card, () => user);
      list.appendChild(card);
    });
  }

  function render() {
    const list = $('#announcementList');
    const empty = $('#announcementEmpty');
    if (!list) return;
    list.textContent = '';

    if (!state.items.length) {
      if (empty) empty.hidden = false;
      renderSponsors();
      return;
    }
    if (empty) empty.hidden = true;

    state.items.forEach((item) => {
      const card = el('article', `announcement${item.pinned ? ' is-pinned' : ''}`);
      const head = el('div', 'announcement-head');
      if (item.pinned) head.appendChild(el('span', 'announcement-pin', '📌 置顶'));
      head.appendChild(el('h3', '', item.title));
      card.appendChild(head);
      card.appendChild(el('p', 'announcement-body', item.body));
      const meta = el('div', 'announcement-meta');
      meta.appendChild(el('span', '', item.author ? item.author.displayName : '站长'));
      meta.appendChild(el('span', '', timeAgo(item.createdAt)));
      card.appendChild(meta);
      list.appendChild(card);
    });
    renderSponsors();
  }

  async function load() {
    const [announcementsResult, sponsorsResult] = await Promise.allSettled([
      FA.api.get('/api/announcements'),
      FA.api.get('/api/sponsors'),
    ]);
    if (announcementsResult.status === 'fulfilled') {
      const data = announcementsResult.value;
      state.items = data && Array.isArray(data.announcements) ? data.announcements : [];
    } else {
      state.items = [];
      toast(announcementsResult.reason?.message || '公告加载失败', 'error');
    }
    if (sponsorsResult.status === 'fulfilled') {
      const data = sponsorsResult.value;
      state.sponsors = data && Array.isArray(data.sponsors) ? data.sponsors : [];
    } else {
      state.sponsors = [];
    }
    render();
  }

  FA.announcements = { mount: load, refresh: load };
})();
