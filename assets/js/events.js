(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, toast } = FA.ui;

  const state = {
    events: [],
    active: null,
    bound: false,
    boundTo: null,
  };

  function setSong(event) {
    const title = $('#eventSongTitle');
    const artist = $('#eventSongArtist');
    const play = $('#eventPlay');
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

  function makeMeta(event) {
    const meta = $('#eventMeta');
    if (!meta) return;
    meta.textContent = '';
    [
      ['活动日期', event.period],
      ['活动属性', event.attribute],
      ['箱曲', event.song ? event.song.title : '暂无'],
      ['Sekai Viewer', `Event ${event.id}`],
    ].forEach(([label, value]) => {
      const row = el('div', 'event-meta-row');
      row.appendChild(el('dt', '', label));
      row.appendChild(el('dd', '', String(value)));
      meta.appendChild(row);
    });
  }

  function openEvent(event) {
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
    if (original) original.textContent = `${event.nameEn} · ${event.nameJp}`;
    if (summary) summary.textContent = event.summary;
    makeMeta(event);
    if (bg) {
      bg.hidden = !event.bgUrl;
      bg.src = event.bgUrl || '';
      bg.alt = `${event.name} 活动背景`;
    }
    if (logo) {
      logo.hidden = !event.logoUrl;
      logo.src = event.logoUrl || '';
      logo.alt = `${event.name} 标志`;
    }
    if (link) link.href = event.sekaiUrl;
    setSong(event);
    if (dialog) FA.ui.openDialog(dialog);
  }

  function makeCard(event) {
    const item = el('article', 'event-timeline-item');
    item.dataset.eventId = String(event.id);
    item.appendChild(el('span', 'event-timeline-dot', ''));
    const card = el('button', 'event-card');
    card.type = 'button';
    const image = el('img', 'event-thumb');
    image.src = event.bannerUrl;
    image.alt = event.name;
    image.loading = 'lazy';
    image.decoding = 'async';
    const copy = el('span', 'event-card-copy');
    copy.appendChild(el('span', 'event-card-kicker', `EVENT ${event.id}`));
    copy.appendChild(el('strong', '', event.name));
    copy.appendChild(el('small', '', event.period));
    copy.appendChild(el('span', 'event-card-song', event.song ? `箱曲：${event.song.title}` : '箱曲准备中'));
    card.append(image, copy);
    card.addEventListener('click', () => openEvent(event));
    item.appendChild(card);
    return item;
  }

  function render() {
    const grid = $('#eventGrid');
    const empty = $('#eventEmpty');
    if (!grid) return;
    grid.textContent = '';
    if (!state.events.length) {
      if (empty) empty.hidden = false;
      return;
    }
    if (empty) empty.hidden = true;
    [...state.events]
      .sort((a, b) => Number(b.id) - Number(a.id))
      .forEach((event) => grid.appendChild(makeCard(event)));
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
    state.bound = true;
  }

  function unmount() {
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
    } catch (error) {
      toast(error.message || '活动加载失败，请稍后再试', 'error');
      const empty = $('#eventEmpty');
      if (empty) empty.hidden = false;
    }
  }

  FA.events = { mount, unmount };

})();
