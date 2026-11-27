(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, placeholder, toast, formatTime } = FA.ui;

  const STORAGE_KEY = 'fanairi:player';
  const REPEAT_MODES = ['off', 'all', 'one'];
  const state = {
    songs: [],
    index: 0,
    volume: 0.8,
    repeat: 'off',
    shuffle: false,
    started: false,
    wasPlaying: false,
    intentPlaying: false,
    musicVisible: false,
    musicObserver: null,
    musicControlsBoundTo: null,
    miniDismissed: false,
    miniExpanded: false,
    cover: null,
    defaultCover: null,
    restoreTime: 0,
    bound: false,
  };

  const audio = () => $('#audio');
  const isLargeScreen = () => window.matchMedia('(min-width: 721px)').matches;
  const isPlaying = () => {
    const node = audio();
    return Boolean(node && !node.paused && !node.ended);
  };

  function resolveUrl(value) {
    try {
      return new URL(value, window.location.href).href;
    } catch {
      return '';
    }
  }

  function observeMusicSection() {
    if (state.musicObserver) {
      state.musicObserver.disconnect();
      state.musicObserver = null;
    }
    const section = $('#music');
    if (!section) {
      state.musicVisible = false;
      updateMini();
      return;
    }
    if (!('IntersectionObserver' in window)) {
      state.musicVisible = true;
      updateMini();
      return;
    }
    state.musicObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          state.musicVisible = entry.isIntersecting;
          if (entry.isIntersecting) state.miniDismissed = false;
          updateMini();
        });
      },
      { threshold: 0.15 },
    );
    state.musicObserver.observe(section);
  }

  function loadSettings() {
    try {
      const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}');
      if (Number.isFinite(saved.volume)) state.volume = Math.min(1, Math.max(0, saved.volume));
      if (REPEAT_MODES.includes(saved.repeat)) state.repeat = saved.repeat;
      state.shuffle = Boolean(saved.shuffle);
      state.started = Boolean(saved.started);
      state.wasPlaying = Boolean(saved.playing);
      state.intentPlaying = Boolean(saved.playing);
      state.miniDismissed = Boolean(saved.miniDismissed);
      if (Number.isFinite(saved.index)) state.index = Math.max(0, Math.floor(saved.index));
      if (Number.isFinite(saved.time)) state.restoreTime = Math.max(0, saved.time);
      if (state.miniDismissed) {
        state.started = false;
        state.wasPlaying = false;
        state.intentPlaying = false;
        state.index = 0;
        state.restoreTime = 0;
      }
    } catch {
      /* 忽略损坏的本地设置 */
    }
  }

  function persist(extra = {}) {
    const node = audio();
    const payload = {
      volume: state.volume,
      repeat: state.repeat,
      shuffle: state.shuffle,
      index: state.index,
      started: state.started,
      miniDismissed: state.miniDismissed,
      playing: Boolean(state.started && state.intentPlaying),
      time: node && Number.isFinite(node.currentTime) ? node.currentTime : state.restoreTime,
      ...extra,
    };
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {

    }
  }

  function setCover(src) {
    state.cover = src || null;
    const cover = $('#musicCover');
    if (cover) {
      cover.querySelectorAll('img').forEach((node) => node.remove());
      if (src) {
        const img = el('img');
        img.src = src;
        img.alt = '';
        cover.prepend(img);
      }
    }
    const miniCover = $('#miniCover');
    if (miniCover) {
      miniCover.style.backgroundImage = src ? `url("${src.replace(/"/g, '%22')}")` : '';
    }
  }

  function renderMetadata(song) {
    const tags = $('#musicTags');
    if (!tags) return;
    tags.textContent = '';

    const chips = [];
    if (song?.boxLabel) chips.push(song.boxLabel);
    const meta = song && song.metadata;
    if (meta) {
      if (meta.artist) chips.push(meta.artist);
      if (meta.album) chips.push(meta.album);
      if (meta.year || meta.date) chips.push(meta.year || meta.date);
      if (meta.genre) chips.push(meta.genre);
      if (meta.trackNumber) {
        chips.push(`Track ${meta.trackNumber}${meta.trackTotal ? `/${meta.trackTotal}` : ''}`);
      }
      if (meta.discNumber) {
        chips.push(`Disc ${meta.discNumber}${meta.discTotal ? `/${meta.discTotal}` : ''}`);
      }
    }
    chips.forEach((text) => tags.appendChild(el('span', 'player-tag', text)));
    tags.hidden = chips.length === 0;
  }

  function currentSong() {
    if (!state.started) return null;
    return state.songs[state.index] || null;
  }

  function updatePlayButton() {
    const playing = isPlaying();
    const play = $('#playBtn');
    const miniPlay = $('#miniPlay');
    if (play) {
      play.dataset.playing = String(playing);
      play.setAttribute('aria-label', playing ? '暂停' : '播放');
    }
    if (miniPlay) {
      miniPlay.dataset.playing = String(playing);
      miniPlay.setAttribute('aria-label', playing ? '暂停' : '播放');
    }
    const cover = $('#musicCover');
    if (cover) cover.classList.toggle('is-playing', playing);
    renderPlaylist();
  }

  function updateRepeat() {
    const button = $('#repeatBtn');
    if (!button) return;
    const configs = {
      off: { aria: '循环模式：关闭', pressed: 'false' },
      all: { aria: '循环模式：列表循环', pressed: 'true' },
      one: { aria: '循环模式：单曲循环', pressed: 'true' },
    };
    const config = configs[state.repeat];
    button.dataset.repeat = state.repeat;
    button.setAttribute('aria-label', config.aria);
    button.setAttribute('aria-pressed', config.pressed);
    button.title = config.aria;
  }

  function updateShuffle() {
    const button = $('#shuffleBtn');
    if (!button) return;
    button.setAttribute('aria-pressed', String(state.shuffle));
  }

  function renderPlaylist() {
    const list = $('#playlist');
    const empty = $('#playlistEmpty');
    const count = $('#playlistCount');
    if (!list) return;
    list.textContent = '';
    if (count) count.textContent = `${state.songs.length} 首`;
    if (empty) empty.hidden = state.songs.length > 0;

    state.songs.forEach((song, index) => {
      const item = el('li');
      const button = el('button', 'track');
      button.type = 'button';
      if (state.started && index === state.index) button.classList.add('is-active');
      button.appendChild(el('span', 'track-index', String(index + 1).padStart(2, '0')));
      const cover = el('img', 'track-cover');
      cover.src = song.cover || state.defaultCover || placeholder('card', song.title);
      cover.alt = '';
      cover.loading = 'lazy';
      cover.decoding = 'async';
      button.appendChild(cover);
      const text = el('span', 'track-text');
      text.appendChild(el('span', 'track-title', song.title));
      if (song.artist) text.appendChild(el('span', 'track-artist', song.artist));
      button.appendChild(text);
      button.title = song.artist ? `${song.title} — ${song.artist}` : song.title;
      if (index === state.index && isPlaying()) {
        const eq = el('span', 'track-eq');
        for (let i = 0; i < 3; i += 1) eq.appendChild(el('span'));
        button.appendChild(eq);
      }
      button.addEventListener('click', () => selectTrack(index, true));
      item.appendChild(button);
      list.appendChild(item);
    });
  }

  function updateMini() {
    const mini = $('#miniPlayer');
    const toggle = $('#miniToggle');
    if (!mini) return;
    const active =
      state.started && state.songs.length > 0 && !state.musicVisible && !state.miniDismissed;
    const large = isLargeScreen();
    const expanded = active && (large || state.miniExpanded);
    mini.hidden = !expanded;
    if (toggle) toggle.hidden = !active || large || state.miniExpanded;
    mini.classList.toggle('is-expanded', expanded);
    if (!expanded) return;
    const song = currentSong();
    const title = $('#miniTitle');
    if (title) {
      title.textContent = song
        ? song.artist
          ? `${song.title} — ${song.artist}`
          : song.title
        : '—';
    }
    const miniCover = $('#miniCover');
    if (miniCover) {
      miniCover.style.backgroundImage = state.cover
        ? `url("${state.cover.replace(/"/g, '%22')}")`
        : '';
    }
    const play = $('#miniPlay');
    if (play) play.dataset.playing = String(isPlaying());
    updateProgressUI();
  }

  function updateProgressUI() {
    const node = audio();
    if (!node) return;
    const song = currentSong();
    const mediaDuration = Number.isFinite(node.duration) && node.duration > 0 ? node.duration : 0;
    const duration = mediaDuration || (song && song.duration) || 0;
    const current = Number.isFinite(node.currentTime) ? node.currentTime : 0;
    const percent = duration ? Math.min(100, (current / duration) * 100) : 0;
    const range = $('#progressRange');
    if (range) {
      range.value = duration ? String(Math.round((current / duration) * 1000)) : '0';
      range.style.setProperty('--progress', `${percent}%`);
    }
    const currentLabel = $('#timeCurrent');
    const totalLabel = $('#timeTotal');
    if (currentLabel) currentLabel.textContent = formatTime(current);
    if (totalLabel) totalLabel.textContent = formatTime(duration);
    const miniProgress = $('#miniProgress');
    if (miniProgress) miniProgress.style.width = `${percent}%`;
  }

  function updateEmptyState() {
    const player = $('#music .player') || $('.player');
    const prompt = $('#playerEmptyPrompt');
    const empty = !state.started || !state.songs.length;
    if (player) player.classList.toggle('is-empty', empty);
    if (prompt) {
      prompt.hidden = !empty;
      const text = prompt.querySelector('p');
      if (text) text.textContent = state.songs.length ? '选择一首歌曲播放' : '播放列表为空';
    }
  }

  function updateTrackInfo() {
    const song = currentSong();
    const title = $('#musicTitle');
    const meta = $('#musicMeta');
    const progress = $('#progressRange');
    updateEmptyState();
    if (!state.songs.length) {
      if (title) title.textContent = '尚未选择曲目';
      if (meta) meta.textContent = '播放列表为空';
      if (progress) progress.disabled = true;
      renderMetadata(null);
      return;
    }
    if (!state.started || !song) {
      if (title) title.textContent = '尚未选择曲目';
      if (meta) meta.textContent = `共 ${state.songs.length} 首 · 从播放列表中选择一首歌曲`;
      if (progress) progress.disabled = true;
      renderMetadata(null);
      return;
    }
    if (title) title.textContent = song.title;
    const parts = [];
    if (song.artist) parts.push(song.artist);
    if (song.album) parts.push(song.album);
    if (song.boxLabel) parts.push(song.boxLabel);
    parts.push(`第 ${state.index + 1} 首 / 共 ${state.songs.length} 首`);
    if (meta) meta.textContent = parts.join(' · ');
    if (progress) progress.disabled = false;
    renderMetadata(song);
  }

  function selectTrack(index, autoplay) {
    const node = audio();
    const song = state.songs[index];
    if (!node || !song) return;
    state.index = index;
    state.started = true;
    state.miniDismissed = false;
    node.src = song.url;
    node.load();
    setCover(song.cover || state.defaultCover);
    updateTrackInfo();
    renderPlaylist();
    updateProgressUI();
    if (autoplay) {
      state.intentPlaying = true;
      node.play().catch((error) => {
        state.intentPlaying = false;
        console.warn('[player]', error);
        toast('这首歌暂时无法播放', 'error');
      });
    } else {
      state.intentPlaying = false;
    }
    persist({ time: 0 });
    updateMini();
  }

  function clearSelection() {
    const node = audio();
    state.started = false;
    state.intentPlaying = false;
    state.wasPlaying = false;
    state.restoreTime = 0;
    state.index = 0;
    state.miniExpanded = false;
    if (node) {
      node.pause();
      node.removeAttribute('src');
      node.load();
    }
    setCover(state.defaultCover);
    updateTrackInfo();
    renderPlaylist();
    updateProgressUI();
    updatePlayButton();
    updateMini();
    persist({ started: false, playing: false, time: 0, index: 0 });
  }

  function pickIndex(direction, auto) {
    if (!state.songs.length) return -1;
    if (state.shuffle && state.songs.length > 1) {
      let next = state.index;
      while (next === state.index) next = Math.floor(Math.random() * state.songs.length);
      return next;
    }
    let next = state.index + direction;
    if (next >= state.songs.length) {
      if (auto && state.repeat === 'off') return -1;
      next = 0;
    }
    if (next < 0) next = state.songs.length - 1;
    return next;
  }

  function nextTrack(auto = false) {
    const next = pickIndex(1, auto);
    if (next < 0) {
      updatePlayButton();
      updateProgressUI();
      return;
    }
    selectTrack(next, true);
  }

  function prevTrack() {
    const node = audio();
    if (node && node.currentTime > 3) {
      node.currentTime = 0;
      return;
    }
    const previous = pickIndex(-1, false);
    if (previous >= 0) selectTrack(previous, true);
  }

  function togglePlay() {
    const node = audio();
    if (!node || !state.songs.length) {
      toast('还没有可播放的歌曲', 'info');
      return;
    }
    if (!state.started) {
      state.started = true;
      updateTrackInfo();
      updatePlayButton();
    }
    if (!node.src) {
      selectTrack(state.index, true);
      return;
    }
    if (node.paused) {
      state.intentPlaying = true;
      node.play().catch((error) => {
        state.intentPlaying = false;
        console.warn('[player]', error);
        toast('播放失败，请稍后再试', 'error');
      });
    } else {
      state.intentPlaying = false;
      node.pause();
    }
  }

  function applyVolume() {
    const node = audio();
    if (node) node.volume = state.volume;
    const range = $('#volumeRange');
    if (range) {
      range.value = String(state.volume);
      range.style.setProperty('--progress', `${Math.round(state.volume * 100)}%`);
    }
  }

  function bindMusicControls() {
    const section = $('#music');
    if (!section) {
      state.musicControlsBoundTo = null;
      return;
    }
    if (state.musicControlsBoundTo === section) return;
    state.musicControlsBoundTo = section;
    $('#playBtn')?.addEventListener('click', togglePlay);
    $('#nextBtn')?.addEventListener('click', () => nextTrack(false));
    $('#prevBtn')?.addEventListener('click', prevTrack);

    $('#shuffleBtn')?.addEventListener('click', () => {
      state.shuffle = !state.shuffle;
      updateShuffle();
      persist();
      toast(state.shuffle ? '已开启随机播放' : '已关闭随机播放', 'info', 1500);
    });

    $('#repeatBtn')?.addEventListener('click', () => {
      const index = REPEAT_MODES.indexOf(state.repeat);
      state.repeat = REPEAT_MODES[(index + 1) % REPEAT_MODES.length];
      updateRepeat();
      persist();
      const labels = { off: '循环已关闭', all: '列表循环', one: '单曲循环' };
      toast(labels[state.repeat], 'info', 1500);
    });

    $('#progressRange')?.addEventListener('input', (event) => {
      const current = audio();
      if (!current || !Number.isFinite(current.duration)) return;
      current.currentTime = (Number(event.target.value) / 1000) * current.duration;
      updateProgressUI();
    });

    $('#volumeRange')?.addEventListener('input', (event) => {
      state.volume = Math.min(1, Math.max(0, Number(event.target.value)));
      applyVolume();
      persist();
    });
  }

  function bind() {
    const node = audio();
    const openMusicPage = () => {
      const target = '/music';
      if (FA.router && typeof FA.router.navigate === 'function') FA.router.navigate(target);
      else window.location.href = target;
    };
    const miniCover = $('#miniCover');
    if (miniCover) {
      miniCover.setAttribute('role', 'button');
      miniCover.setAttribute('tabindex', '0');
      miniCover.setAttribute('title', '打开播放页面');
      miniCover.addEventListener('click', openMusicPage);
      miniCover.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        openMusicPage();
      });
    }
    $('#miniPlay')?.addEventListener('click', togglePlay);
    $('#miniNext')?.addEventListener('click', () => nextTrack(false));
    $('#miniToggle')?.addEventListener('click', () => {
      state.miniExpanded = true;
      state.miniDismissed = false;
      persist({ miniDismissed: false });
      updateMini();
    });
    $('#miniClose')?.addEventListener('click', () => {
      state.miniDismissed = true;
      state.miniExpanded = false;
      clearSelection();
    });
    window.addEventListener(
      'scroll',
      () => {
        // 迷你播放器控件缩小
        if (isLargeScreen() || !state.miniExpanded) return;
        state.miniExpanded = false;
        updateMini();
      },
      { passive: true },
    );

    node?.addEventListener('loadedmetadata', () => {
      if (state.restoreTime > 0 && Number.isFinite(node.duration)) {
        node.currentTime = Math.min(state.restoreTime, Math.max(0, node.duration - 1));
        state.restoreTime = 0;
      }
      updateProgressUI();
    });

    node?.addEventListener('timeupdate', () => {
      updateProgressUI();
      if (state.restoreTime === 0 && !node.paused) {
        const whole = Math.floor(node.currentTime);
        if (whole % 5 === 0 && state.lastSaved !== whole) {
          state.lastSaved = whole;
          persist();
        }
      }
    });

    node?.addEventListener('play', () => {
      state.started = true;
      state.intentPlaying = true;
      updatePlayButton();
      updateMini();
      persist();
    });

    node?.addEventListener('pause', () => {

      updatePlayButton();
      updateMini();
      persist();
    });

    node?.addEventListener('ended', () => {
      if (state.repeat === 'one') {
        node.currentTime = 0;
        state.intentPlaying = true;
        node.play().catch(() => {});
        return;
      }
      const next = pickIndex(1, true);
      if (next < 0) {
        state.intentPlaying = false;
        persist();
        updatePlayButton();
        updateProgressUI();
        return;
      }
      selectTrack(next, true);
    });

    node?.addEventListener('error', () => {
      if (!node.src) return;
      state.intentPlaying = false;
      toast('这首音频暂时无法播放', 'error');
      updatePlayButton();
    });

    window.addEventListener('pagehide', () => persist());
    window.matchMedia('(min-width: 721px)').addEventListener?.('change', () => {
      state.miniExpanded = false;
      updateMini();
    });

  }

  function mount(library) {
    const previousSong = currentSong();
    const hadSongs = state.songs.length > 0;
    if (!state.bound) {
      loadSettings();
      bind();
      state.bound = true;
    }

    state.songs = library && Array.isArray(library.songs) ? library.songs : [];
    const requestedSong = new URLSearchParams(window.location.search).get('song');
    const requestedIndex = requestedSong
      ? state.songs.findIndex(
          (song) => song.file === requestedSong || song.url === requestedSong || song.title === requestedSong,
        )
      : -1;
    if (requestedIndex >= 0) {
      state.index = requestedIndex;
      state.started = true;
      state.restoreTime = 0;
      state.wasPlaying = false;
      state.miniDismissed = false;
    }
    const cover =
      (library && (library.heroThumb || library.hero)) ||
      (library && library.items && library.items[0] && library.items[0].url) ||
      null;
    state.defaultCover = cover;
    setCover(cover);
    applyVolume();
    updateRepeat();
    updateShuffle();

    const node = audio();
    if (state.songs.length) {
      state.index = Math.min(Math.max(0, state.index), state.songs.length - 1);
      const song = state.songs[state.index];
      if (state.started) {
        const currentSrc = node && node.src ? resolveUrl(node.src) : '';
        const nextSrc = resolveUrl(song.url);
        if (node && (!currentSrc || currentSrc !== nextSrc)) {
          node.src = song.url;
          node.load();
        }
        setCover(song.cover || cover);
      } else {
        if (node?.src) {
          node.removeAttribute('src');
          node.load();
        }
        setCover(cover);
      }
    } else if (node && node.src) {
      node.removeAttribute('src');
      node.load();
    }

    updateTrackInfo();
    updateProgressUI();
    renderPlaylist();
    updatePlayButton();
    bindMusicControls();
    observeMusicSection();
    updateMini();

    if (requestedIndex >= 0) {
      const sameSong =
        previousSong &&
        state.songs[requestedIndex] &&
        resolveUrl(previousSong.url) === resolveUrl(state.songs[requestedIndex].url);
      if (sameSong) {
        if (node && node.paused) {
          state.intentPlaying = true;
          node.play().catch(() => {
            state.intentPlaying = false;
          });
        }
      } else {
        selectTrack(requestedIndex, true);
      }
    } else if (!hadSongs && state.started && state.wasPlaying && node) {
      state.intentPlaying = true;
      node.play().catch(() => {
        state.intentPlaying = false;
      });
      state.wasPlaying = false;
    }

    setCover(state.started && state.songs[state.index] ? state.songs[state.index].cover || cover : cover);
    updateMini();
  }

  FA.player = { mount };


})();
