(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, toast, setPreviewImage } = FA.ui;

  const state = {
    events: [],
    active: null,
    upcomingId: null,
    activeId: null,
    featured: null,
    featuredTiming: '',
    timer: null,
    bound: false,
    boundTo: null,
    popBound: false,
  };

  const EVENT_GROUPS = [
    { key: 'box', label: '爱莉箱活', note: '爱莉的箱活整理' },
    { key: 'wl', label: 'WorldLink 活动', note: 'wl3以后的WorldLink活动更名为World Connect' },
    { key: 'mix', label: 'Ban主为爱莉的混活', note: '封面为爱莉的混活整理' },
  ];
  const CATEGORY_LABELS = { box: '箱活', wl: 'WL', mix: '混活' };
  const ATTRIBUTE_LABELS = {
    cute: '可爱',
    cool: '帅气',
    pure: '纯洁',
    happy: '快乐',
    mysterious: '神秘',
  };
  const DETAIL_PATH = /^\/activities\/([^/]+)\/?$/;
  const DAY_MS = 24 * 60 * 60 * 1000;

  function setSong(event) {
    const title = $('#eventSongTitle');
    const artist = $('#eventSongArtist');
    const play = $('#eventPlay');
    const songCard = $('#eventSongCard');
    const hasBoxSong = event.category === 'box';
    if (songCard) songCard.hidden = !hasBoxSong;
    if (!hasBoxSong) {
      if (play) play.disabled = true;
      return;
    }
    if (title) title.textContent = event.song ? event.song.title : '暂无箱曲音频';
    if (artist) {
      artist.textContent = event.song
        ? event.song.artist || '站内音乐 · 箱曲'
        : '请将箱曲放入站内音乐目录';
    }
    if (play) {
      play.disabled = !event.song || !event.song.file;
      play.dataset.playing = 'false';
      play.setAttribute('aria-label', '播放箱曲');
      play.title = '播放箱曲';
    }
  }

  function eventStamp(value) {
    const stamp = Date.parse(String(value || ''));
    return Number.isFinite(stamp) ? stamp : NaN;
  }

  function keepUntil(event) {
    const end = eventStamp(event.endAt);
    if (!Number.isFinite(end)) return NaN;
    const until = new Date(end);
    until.setDate(until.getDate() + 1);
    until.setHours(12, 0, 0, 0);
    return until.getTime();
  }

  function timingOf(event, now) {
    const start = eventStamp(event.startAt);
    const end = eventStamp(event.endAt);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return { phase: 'undated' };
    const until = keepUntil(event);
    if (now < start) return { phase: 'upcoming', start, end, until };
    if (now <= end) return { phase: 'active', start, end, until };
    if (now < until) return { phase: 'ended', start, end, until };
    return { phase: 'past', start, end, until };
  }

  function computeEventState(events, now) {
    const dated = events
      .map((event) => ({ event, timing: timingOf(event, now) }))
      .filter((item) => item.timing.phase !== 'undated');
    const active = dated
      .filter((item) => item.timing.phase === 'active')
      .sort((a, b) => b.timing.start - a.timing.start)[0];
    const upcoming = dated
      .filter((item) => item.timing.phase === 'upcoming')
      .sort((a, b) => a.timing.start - b.timing.start)[0];
    const recent = dated
      .filter((item) => item.timing.phase === 'ended')
      .sort((a, b) => b.timing.end - a.timing.end)[0];
    const featured = active || recent || upcoming || null;

    state.activeId = active ? active.event.id : null;
    state.upcomingId = upcoming ? upcoming.event.id : null;
    state.featured = featured ? featured.event : null;
    state.featuredTiming = featured ? featured.timing.phase : '';
    return { active, upcoming, recent, featured };
  }

  function formatDuration(ms) {
    const total = Math.max(0, Math.floor((Number(ms) || 0) / 60000));
    const days = Math.floor(total / 1440);
    const hours = Math.floor((total % 1440) / 60);
    const minutes = total % 60;
    if (days) return `${days} 天 ${hours} 小时`;
    if (hours) return `${hours} 小时 ${minutes} 分`;
    return `${minutes} 分钟`;
  }

  function statusFor(event) {
    if (state.activeId === event.id) return { type: 'active', label: '进行中' };
    if (state.upcomingId === event.id) return { type: 'upcoming', label: '即将到来的活动' };
    return null;
  }

  function makeBadges(event) {
    const row = el('span', 'event-card-badges');
    const category = event.category || 'box';
    row.appendChild(el('span', `event-badge ${category}`, CATEGORY_LABELS[category] || '活动'));
    const status = statusFor(event);
    if (status) row.appendChild(el('span', `event-badge ${status.type}`, status.label));
    return row;
  }

  function makeProgress(event, timing, now) {
    if (!timing || !['upcoming', 'active', 'ended'].includes(timing.phase)) return null;
    let percent = 0;
    let label = '';
    if (timing.phase === 'upcoming') {
      const remaining = timing.start - now;
      if (remaining > DAY_MS) return null;
      percent = Math.max(0, Math.min(100, (1 - remaining / DAY_MS) * 100));
      label = `距离活动开始 ${formatDuration(remaining)}`;
    } else if (timing.phase === 'active') {
      const total = Math.max(1, timing.end - timing.start);
      percent = Math.max(0, Math.min(100, ((now - timing.start) / total) * 100));
      label = `活动进行中 · 剩余 ${formatDuration(timing.end - now)}`;
    } else {
      percent = 100;
      label = '活动已结束';
    }
    const wrap = el('div', `event-progress ${timing.phase}`);
    const head = el('div', 'event-progress-head');
    head.appendChild(el('span', '', label));
    head.appendChild(el('span', '', `${Math.round(percent)}%`));
    const track = el('div', 'event-progress-track');
    const fill = el('div', 'event-progress-fill');
    fill.style.width = `${percent}%`;
    track.appendChild(fill);
    wrap.append(head, track);
    return wrap;
  }
  function attributeNode(attribute) {
    const key = String(attribute || '').toLowerCase();
    const label = ATTRIBUTE_LABELS[key] || String(attribute || '未知');
    const wrap = el('span', 'event-meta-attr');
    if (key) {
      const icon = el('img', 'event-attr-icon');
      icon.src = `/res/pictures/${key}.png`;
      icon.alt = label;
      icon.loading = 'lazy';
      icon.decoding = 'async';
      wrap.appendChild(icon);
    }
    wrap.appendChild(el('span', '', label));
    return wrap;
  }

  function makeMeta(event) {
    const meta = $('#eventMeta');
    if (!meta) return;
    meta.textContent = '';
    const category = event.category || 'box';
    const rows = [
      ['活动日期', event.period],
      ['活动类别', CATEGORY_LABELS[category] || '活动'],
    ];
    if (category === 'box') {
      rows.push(['活动属性', attributeNode(event.attribute)]);
      rows.push(['箱曲', event.song ? event.song.title : '暂无']);
    }
    rows.push(['活动ID', String(event.id)]);
    rows.forEach(([label, value]) => {
      const row = el('div', 'event-meta-row');
      row.appendChild(el('dt', '', label));
      const detail = el('dd');
      if (value && typeof value === 'object' && value.nodeType) detail.appendChild(value);
      else detail.textContent = String(value);
      row.appendChild(detail);
      meta.appendChild(row);
    });
  }

  function routeIdFromLocation() {
    const match = DETAIL_PATH.exec(window.location.pathname);
    if (!match) return '';
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }

  function eventDetailUrl(event) {
    return `/activities/${encodeURIComponent(String(event.id))}`;
  }

  function handleDialogClose() {
    if (!routeIdFromLocation()) return;
    if (window.history.state?.faDetail === 'activities') {
      window.history.back();
    } else {
      window.history.replaceState(null, '', '/activities');
    }
  }

  function openEventFromLocation() {
    if (document.body.dataset.page !== 'activities') return;
    const id = routeIdFromLocation();
    const dialog = $('#eventDialog');
    if (!id) {
      if (dialog && dialog.open) FA.ui.closeDialog(dialog);
      return;
    }
    const event = state.events.find((item) => String(item.id) === id);
    if (!event) return;
    if (dialog && dialog.open && state.active && String(state.active.id) === id) return;
    openEvent(event, { push: false });
  }

  function openEvent(event, { push = true } = {}) {
    state.active = event;
    const dialog = $('#eventDialog');
    const title = $('#eventDialogTitle');
    const name = $('#eventName');
    const original = $('#eventOriginal');
    const summary = $('#eventSummary');
    const bg = $('#eventBg');
    const logo = $('#eventLogo');
    const link = $('#eventSekaiLink');
    if (title) title.textContent = event.name;
    if (name) name.textContent = event.name;
    if (original) {
      const originalName = event.nameEn && event.nameEn !== event.name ? event.nameEn : '';
      original.textContent = originalName;
      original.hidden = !originalName;
    }
    if (summary) summary.textContent = event.summary;
    makeMeta(event);
    if (bg) {
      bg.hidden = !event.bgUrl;
      setPreviewImage(
        bg,
        event.bgThumb || event.bgUrl,
        event.bgUrl,
        `${event.name} 活动背景`,
        $('#eventLoadStatus'),
      );
    }
    if (logo) {
      logo.hidden = !event.logoUrl;
      logo.src = event.logoUrl || '';
      logo.alt = `${event.name} 标志`;
    }
    if (link) link.href = event.sekaiUrl;
    setSong(event);
    if (dialog) FA.ui.openDialog(dialog);
    if (push) {
      const url = eventDetailUrl(event);
      if (window.location.pathname !== url) {
        window.history.pushState({ faDetail: 'activities', id: String(event.id) }, '', url);
      }
    }
  }

  function makeCard(event, { featured = false } = {}) {
    const item = el(
      'article',
      `event-timeline-item${featured ? ' event-featured-item' : ''}`,
    );
    item.dataset.eventId = String(event.id);
    if (!featured) item.appendChild(el('span', 'event-timeline-dot', ''));
    const card = el('button', 'event-card');
    card.type = 'button';
    const image = el('img', 'event-thumb');
    const thumb = event.bannerThumb || event.bannerUrl;
    image.src = thumb;
    image.alt = event.name;
    image.loading = 'lazy';
    image.decoding = 'async';
    image.addEventListener('error', () => {
      if (image.getAttribute('src') !== event.bannerUrl) image.src = event.bannerUrl;
    });
    const copy = el('span', 'event-card-copy');
    copy.appendChild(el('span', 'event-card-kicker', `EVENT ${event.id}`));
    copy.appendChild(makeBadges(event));
    copy.appendChild(el('strong', '', event.name));
    copy.appendChild(el('small', '', event.period));
    if (event.category === 'box') {
      copy.appendChild(
        el('span', 'event-card-song', event.song ? `箱曲：${event.song.title}` : '箱曲准备中'),
      );
    }
    card.append(image, copy);
    card.addEventListener('click', () => openEvent(event));
    item.appendChild(card);
    return item;
  }

  function makeFeatured(event, now) {
    const timing = timingOf(event, now);
    const wrapper = el('section', 'event-featured');
    const head = el('div', 'event-featured-head');
    head.appendChild(el('span', 'event-featured-eyebrow', 'UP NEXT'));
    head.appendChild(el('h3', '', timing.phase === 'active' ? '活动进行中' : timing.phase === 'ended' ? '活动结束' : '活动预告'));
    wrapper.appendChild(head);
    wrapper.appendChild(makeCard(event, { featured: true }));
    const progress = makeProgress(event, timing, now);
    if (progress) wrapper.appendChild(progress);
    return wrapper;
  }

  function render(now = Date.now()) {
    const grid = $('#eventGrid');
    const featuredRoot = $('#eventFeatured');
    const empty = $('#eventEmpty');
    if (!grid) return;
    grid.textContent = '';
    if (featuredRoot) {
      featuredRoot.textContent = '';
      featuredRoot.hidden = true;
    }
    if (!state.events.length) {
      if (empty) empty.hidden = false;
      return;
    }
    if (empty) empty.hidden = true;
    const eventState = computeEventState(state.events, now);
    if (featuredRoot && eventState.featured) {
      featuredRoot.appendChild(makeFeatured(eventState.featured.event, now));
      featuredRoot.hidden = false;
    }

    EVENT_GROUPS.forEach((group) => {
      const events = state.events
        .filter((event) => (event.category || 'box') === group.key)
        .sort((a, b) => Number(b.id) - Number(a.id));
      if (!events.length) return;
      const section = el('section', 'event-group');
      const head = el('div', 'event-group-head');
      const title = el('div');
      title.appendChild(el('h3', 'event-group-title', group.label));
      title.appendChild(el('p', 'event-group-note', group.note));
      head.appendChild(title);
      head.appendChild(el('span', 'event-group-count', `${events.length} 个活动`));
      section.appendChild(head);
      const list = el('div', 'event-timeline');
      events.forEach((event) => list.appendChild(makeCard(event)));
      section.appendChild(list);
      grid.appendChild(section);
    });
  }

  function bind() {
    const openMusicPage = () => {
      const song = state.active && state.active.song;
      if (!song || !song.file) return;
      const target = `/music?song=${encodeURIComponent(song.file)}`;
      if (FA.router && typeof FA.router.navigate === 'function') FA.router.navigate(target);
      else window.location.href = target;
    };
    $('#eventPlay')?.addEventListener('click', openMusicPage);
    const dialog = $('#eventDialog');
    if (dialog && dialog.dataset.urlBound !== '1') {
      dialog.dataset.urlBound = '1';
      dialog.addEventListener('close', handleDialogClose);
    }
    if (!state.popBound) {
      state.popBound = true;
      window.addEventListener('popstate', openEventFromLocation);
    }
    state.bound = true;
  }

  function unmount() {
    if (state.timer) clearInterval(state.timer);
    state.timer = null;
    state.bound = false;
    state.boundTo = null;
  }

  async function mount() {
    const grid = $('#eventGrid');
    if (!grid) return;
    if (!state.bound || state.boundTo !== grid) {
      state.bound = true;
      state.boundTo = grid;
      bind();
    }
    try {
      const data = await FA.api.get('/api/events');
      state.events = data && Array.isArray(data.events) ? data.events : [];
      render();
      openEventFromLocation();
      if (state.timer) clearInterval(state.timer);
      state.timer = window.setInterval(() => {
        if (state.events.length) render();
      }, 30000);
    } catch (error) {
      toast(error.message || '活动加载失败，请稍后再试', 'error');
      const empty = $('#eventEmpty');
      if (empty) empty.hidden = false;
    }
  }

  FA.events = { mount, unmount };

})();
