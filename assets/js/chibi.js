(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, toast, openDialog, closeDialog, timeAgo } = FA.ui;

  const MAX_PETS = 10;
  const SKEL_URL = '/assets/chibi/sd_main.skel';
  const ATLAS_BASE = '/assets/chibi/chibis';
  const ANIM_PREFIX = 'm_happy_';
  const NIGHT_START_HOUR = 23;
  const NIGHT_END_HOUR = 7;
  const NIGHT_WAKE_MS = 60 * 1000;
  const WAKE_STORAGE_KEY = 'fanairi:chibi:wakeUntil';
  const FOOD_SRC = '/res/pictures/food.png';
  const FEED_SPEECH_DELAY = 400;
  const COSTUMES = [
    { id: 'normal', label: '校服', spine: 'sd_07airi_normal', note: '爱莉的校服' },
    { id: 'cloth001', label: '私服', spine: 'sd_07airi_cloth001', note: '爱莉的私服' },
    { id: 'unit', label: '演出服', spine: 'sd_07airi_unit', note: 'MORE MORE JUMP! 演出服装' },
  ];
  const COSTUME_BY_ID = new Map(COSTUMES.map((item) => [item.id, item]));
  const QUOTES = [
    '好～！今天也要闪闪发光！',
    '偶像修行，可不轻松哦！',
    '实乃理，一起加油吧！',
    '遥一直都很努力哦',
    '上镜的秘诀？那可是商业机密♪',
    '今天绘名和我一起去逛街了呢～',
    '呼……偶像也是会累的……',
    '真是的，雫怎么又迷路了……',
    '你来陪我说话啦，真开心♪',
    '今天也一起加油吧！',
  ];

  const state = {
    mode: '',
    room: null,
    me: null,
    authUnsub: null,
    timer: null,
    observer: null,
    bound: false,
    selectedCostume: 'normal',
    thumbCache: new Map(),
    feedBusy: false,
    weather: chooseWeather(),
  };

  let pixiPromise = null;
  let skeletonBufferPromise = null;
  const atlasCache = new Map();
  const spineDataCache = new Map();

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        if (existing.dataset.loaded === '1') resolve();
        else {
          existing.addEventListener('load', resolve, { once: true });
          existing.addEventListener('error', reject, { once: true });
        }
        return;
      }
      const script = document.createElement('script');
      script.src = src;
      script.async = false;
      script.onload = () => {
        script.dataset.loaded = '1';
        resolve();
      };
      script.onerror = () => reject(new Error(`无法加载 ${src}`));
      document.head.appendChild(script);
    });
  }

  async function ensurePixi() {
    if (window.PIXI && window.PIXI.spine) return;
    if (!pixiPromise) {
      pixiPromise = loadScript('/assets/chibi/libs/pixi.min.js')
        .then(() => loadScript('/assets/chibi/libs/pixi-unsafe-eval.js'))
        .then(() => loadScript('/assets/chibi/libs/pixi-spine-4.1.min.js'))
        .then(() => {
          if (!window.PIXI || !window.PIXI.spine) throw new Error('Pixi Spine 运行时加载失败');
        })
        .catch((error) => {
          pixiPromise = null;
          throw error;
        });
    }
    await pixiPromise;
  }

  function getSkeletonBuffer() {
    if (!skeletonBufferPromise) {
      skeletonBufferPromise = fetch(SKEL_URL, { cache: 'force-cache' })
        .then((response) => {
          if (!response.ok) throw new Error(`骨骼加载失败（${response.status}）`);
          return response.arrayBuffer();
        })
        .then((buffer) => new Uint8Array(buffer))
        .catch((error) => {
          skeletonBufferPromise = null;
          throw error;
        });
    }
    return skeletonBufferPromise;
  }

  async function loadAtlas(spineName) {
    if (atlasCache.has(spineName)) return atlasCache.get(spineName);
    const base = `${ATLAS_BASE}/${spineName}`;
    const promise = Promise.all([
      fetch(`${base}/sekai_atlas.atlas.txt`).then((response) => {
        if (!response.ok) throw new Error(`图集加载失败（${response.status}）`);
        return response.text();
      }),
      new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('小人贴图加载失败'));
        image.src = `${base}/sekai_atlas.png`;
      }),
    ]).then(([text, image]) => {
      const baseTexture = new PIXI.BaseTexture(image);
      return new PIXI.spine.TextureAtlas(text, (page, callback) => callback(baseTexture));
    });
    atlasCache.set(spineName, promise);
    try {
      return await promise;
    } catch (error) {
      atlasCache.delete(spineName);
      throw error;
    }
  }

  async function getSpineData(spineName) {
    if (spineDataCache.has(spineName)) return spineDataCache.get(spineName);
    const promise = (async () => {
      const [atlas, skeleton] = await Promise.all([loadAtlas(spineName), getSkeletonBuffer()]);
      const loader = new PIXI.spine.AtlasAttachmentLoader(atlas);
      const binary = new PIXI.spine.SkeletonBinary(loader);
      return binary.readSkeletonData(skeleton);
    })();
    spineDataCache.set(spineName, promise);
    try {
      return await promise;
    } catch (error) {
      spineDataCache.delete(spineName);
      throw error;
    }
  }

  function animName(data, key) {
    const candidates = {
      idle: ['idle01_f', 'idle01_f_v2'],
      idle2: ['idle02_f_v2', 'idle02_f'],
      laugh: ['laugh01_f_v2', 'laugh01_f'],
      listen: ['listen01_f_v2', 'listen01_f'],
      doubt: ['doubt01_f_v2', 'doubt01_f'],
      surprise: ['surprise01_f_v2', 'surprise01_f'],
      talk: ['talk01_f_v2', 'talk01_f'],
      joy: ['joy01_f_v2', 'joy01_f'],
      angry: ['angry01_f_v2', 'angry01_f'],
      sad: ['sad01_f_v2', 'sad01_f'],
      walk: ['n_general_walk_01_f_v2', 'n_general_walk_01_f'],
      wait: ['n_general_wait_01_f_v2', 'n_general_wait_01_f'],
    }[key];
    if (!candidates) return null;
    const names = candidates.map((name) => `${ANIM_PREFIX}${name}`);
    if (key === 'walk') names.push('n_general_walk_01_f');
    if (key === 'wait') names.push('n_general_wait_01_f');
    return names.find((name) => data.animations.some((animation) => animation.name === name)) || null;
  }

  function createPixiApp(width, height, autoStart = true) {
    const base = {
      width,
      height,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoStart,
    };
    try {
      return new PIXI.Application(base);
    } catch (error) {
      return new PIXI.Application({ ...base, antialias: false, resolution: 1 });
    }
  }

  async function renderThumbnail(costume) {
    if (state.thumbCache.has(costume.id)) return state.thumbCache.get(costume.id);
    const promise = (async () => {
      await ensurePixi();
      const data = await getSpineData(costume.spine);
      const app = createPixiApp(180, 210, false);
      const spine = new PIXI.spine.Spine(data);
      const idle = animName(data, 'idle') || data.animations[0]?.name;
      if (idle) spine.state.setAnimation(0, idle, true);
      spine.update(0.05);
      const bounds = spine.getBounds();
      const scale = Math.min(160 / Math.max(1, bounds.width), 180 / Math.max(1, bounds.height));
      spine.scale.set(scale);
      spine.x = 90 - ((bounds.x + (bounds.x + bounds.width)) / 2) * scale;
      spine.y = 200 - (bounds.y + bounds.height) * scale;
      app.stage.addChild(spine);
      app.render();
      const canvas = app.renderer.extract.canvas(app.stage);
      const url = canvas.toDataURL('image/png');
      app.destroy(true, { children: true, texture: false, baseTexture: false });
      return url;
    })();
    state.thumbCache.set(costume.id, promise);
    try {
      return await promise;
    } catch (error) {
      state.thumbCache.delete(costume.id);
      throw error;
    }
  }

  function playAnim(pet, key, loop) {
    if (!pet || !pet.spine || pet.exiting) return;
    const name = animName(pet.data, key);
    if (!name) return;
    pet.spine.state.setAnimation(0, name, Boolean(loop));
    pet.currentAnim = name;
  }

  function playIdle(pet) {
    if (!pet || !pet.spine || pet.exiting) return;
    const idle = animName(pet.data, 'idle') || animName(pet.data, 'wait');
    if (idle) {
      pet.spine.state.setAnimation(0, idle, true);
      pet.currentAnim = idle;
    }
  }

  function clearPetActionTimers(pet) {
    if (!pet) return;
    if (pet.actionTimer) {
      clearTimeout(pet.actionTimer);
      pet.actionTimer = null;
    }
    if (pet.actionPlayTimer) {
      clearTimeout(pet.actionPlayTimer);
      pet.actionPlayTimer = null;
    }
    if (pet.feedSpeechTimer) {
      clearTimeout(pet.feedSpeechTimer);
      pet.feedSpeechTimer = null;
    }
    pet.feedToken = (pet.feedToken || 0) + 1;
    if (pet.foodNode) {
      pet.foodNode.remove();
      pet.foodNode = null;
    }
  }

  function stopPetMovement(pet) {
    if (!pet) return;
    clearPetActionTimers(pet);
    pet.walking = false;
    pet.targetX = null;
    if (pet.entering) {
      pet.entering = false;
      pet.x = pet.enteringTarget ?? pet.x;
      if (pet.spine) pet.spine.alpha = 1;
    }
  }

  function interruptPetAction(pet) {
    if (!pet) return;
    stopPetMovement(pet);
    pet.jumpStart = 0;
    pet.jumpOffset = 0;
    if (pet.bubbleTimer) {
      clearTimeout(pet.bubbleTimer);
      pet.bubbleTimer = null;
    }
    if (pet.bubble) pet.bubble.hidden = true;
    if (!pet.spine || pet.exiting) return;
    if (pet.room?.isNight && pet.nightAsleep && !pet.nightAwakeUntil) return;
    playIdle(pet);
  }

  function speak(pet, text) {
    if (!pet || !pet.bubble) return;
    pet.bubble.textContent = text;
    pet.bubble.hidden = false;
    pet.bubble.dataset.mood = 'normal';
    if (pet.bubbleTimer) clearTimeout(pet.bubbleTimer);
    pet.bubbleTimer = setTimeout(() => {
      if (pet.bubble) pet.bubble.hidden = true;
    }, 2800);
  }

  function playFeedAnimation(room, pet, onDone) {
    if (!room?.bubblesEl || !pet?.spine || !pet.bounds) {
      onDone?.();
      return;
    }
    const node = el('img', 'chibi-food');
    node.src = FOOD_SRC;
    node.alt = '';
    node.decoding = 'async';
    const scale = pet.fitScale;
    const height = (pet.bounds.y + pet.bounds.height) * scale;
    const headTop = pet.spine.y - height;
    node.style.left = `${pet.x * room.W}px`;
    node.style.top = `${headTop + height * 0.25}px`;
    node.style.setProperty('--food-drop', `${Math.max(28, height * 0.28)}px`);
    room.bubblesEl.appendChild(node);
    pet.foodNode = node;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      node.remove();
      if (pet.foodNode === node) pet.foodNode = null;
      onDone?.();
    };
    node.addEventListener('animationend', finish, { once: true });
    window.setTimeout(finish, 2400);
  }

  function randomQuote() {
    return QUOTES[Math.floor(Math.random() * QUOTES.length)];
  }

  function isNightNow() {
    const hour = new Date().getHours();
    return hour >= NIGHT_START_HOUR || hour < NIGHT_END_HOUR;
  }

  function isWinter(date = new Date()) {
    const month = date.getMonth();
    return month === 11 || month === 0 || month === 1;
  }

  function chooseWeather() {
    const roll = Math.random();
    let weather = roll < 0.46 ? 'sunny' : roll < 0.76 ? 'cloudy' : 'rain';
    if (weather === 'rain' && isWinter()) weather = 'snow';
    return weather;
  }

  function timePhaseOf(hour) {
    if (hour >= 5 && hour < 7) return 'dawn';
    if (hour >= 7 && hour < 12) return 'morning';
    if (hour >= 12 && hour < 13) return 'noon';
    if (hour >= 13 && hour < 18) return 'afternoon';
    if (hour >= 18 && hour < 20) return 'dusk';
    return 'night';
  }

  function ensureRoomCalendar(roomEl) {
    let calendar = roomEl.querySelector('.chibi-room-calendar');
    if (!calendar) {
      let decor = roomEl.querySelector('.chibi-room-wall-decor');
      if (!decor) {
        decor = el('div', 'chibi-room-wall-decor');
        roomEl.insertBefore(decor, roomEl.querySelector('.chibi-room-rug') || null);
      }
      calendar = el('div', 'chibi-room-calendar');
      calendar.setAttribute('aria-live', 'polite');
      calendar.appendChild(el('small', 'chibi-calendar-label', 'TODAY'));
      calendar.appendChild(el('strong', 'chibi-calendar-date', ''));
      calendar.appendChild(el('span', 'chibi-calendar-weekday', ''));
      decor.appendChild(calendar);
    }
    const now = new Date();
    const dateText = `${now.getFullYear()}/${now.getMonth() + 1}/${now.getDate()}`;
    const weekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'short' }).format(now);
    const dateNode = calendar.querySelector('.chibi-calendar-date');
    const weekdayNode = calendar.querySelector('.chibi-calendar-weekday');
    if (dateNode) dateNode.textContent = dateText;
    if (weekdayNode) weekdayNode.textContent = weekday;
    calendar.setAttribute('aria-label', `今天是 ${dateText} ${weekday}`);
  }

  function applyRoomAtmosphere(room) {
    const roomEl = room?.roomEl;
    if (!roomEl) return;
    const now = new Date();
    const phase = timePhaseOf(now.getHours());
    const phases = ['dawn', 'morning', 'noon', 'afternoon', 'dusk', 'night'];
    const weathers = ['sunny', 'cloudy', 'rain', 'snow'];
    roomEl.classList.remove(...phases.map((item) => `time-${item}`), ...weathers.map((item) => `weather-${item}`));
    roomEl.classList.add(`time-${phase}`, `weather-${state.weather}`);
    roomEl.dataset.timePhase = phase;
    roomEl.dataset.weather = state.weather;
    ensureRoomCalendar(roomEl);
  }

  function isOwnPet(pet) {
    return Boolean(pet && state.me?.user?.id && pet.id === state.me.user.id);
  }

  function readWakeMap() {
    try {
      const raw = JSON.parse(window.localStorage.getItem(WAKE_STORAGE_KEY) || '{}');
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    } catch {
      return {};
    }
  }

  function readWakeUntil(userId) {
    if (!userId) return 0;
    const until = Number(readWakeMap()[userId]);
    return Number.isFinite(until) && until > Date.now() ? until : 0;
  }

  function writeWakeUntil(userId, until) {
    if (!userId) return;
    try {
      const map = readWakeMap();
      if (until > Date.now()) map[userId] = until;
      else delete map[userId];
      if (Object.keys(map).length) window.localStorage.setItem(WAKE_STORAGE_KEY, JSON.stringify(map));
      else window.localStorage.removeItem(WAKE_STORAGE_KEY);
    } catch {
      /* 忽略隐私模式或存储空间不足 */
    }
  }

  function clearWakeUntil(userId) {
    writeWakeUntil(userId, 0);
  }

  function closeEyes(spine, closed) {
    if (!spine?.skeleton?.slots) return;
    const skeleton = spine.skeleton;
    for (const slot of skeleton.slots) {
      const slotName = slot.data?.name;
      const current = slot.getAttachment?.() || slot.attachment;
      const currentName = current?.name || slot.data?.attachmentName || '';
      if (!slotName || !/^F_eye[LR]/i.test(currentName)) continue;
      const side = currentName.includes('R') ? 'R' : 'L';
      const candidates = closed
        ? [`F_eye${side}08_noriclose`, `F_eye${side}08_noriclose_f`, `F_eye${side}03_close`, `F_eye${side}03_close_f`]
        : [`F_eye${side}01_normal`, `F_eye${side}01_normal_f`];
      const skin = skeleton.skin || skeleton.data?.skins?.[0];
      const attachment = candidates
        .map((name) => skin?.getAttachment?.(slot.data.index, name) || skeleton.getAttachment?.(slot.data.index, name) || skeleton.getAttachmentByName?.(slotName, name))
        .find(Boolean);
      if (attachment) slot.setAttachment(attachment);
      else if (closed) slot.setAttachment(null);
    }
  }

  function syncSleepIndicator(pet) {
    if (!pet?.zzz) return;
    pet.zzz.hidden = !(pet.nightAsleep && !pet.nightAwakeUntil && !pet.exiting);
  }

  function sleepPet(pet) {
    if (!pet?.spine || pet.exiting) return;
    if (pet.nightAsleep) {
      syncSleepIndicator(pet);
      return;
    }
    pet.nightAsleep = true;
    pet.nightAwakeUntil = 0;
    clearWakeUntil(pet.id);
    if (pet.nightWakeTimer) {
      clearTimeout(pet.nightWakeTimer);
      pet.nightWakeTimer = null;
    }
    clearPetActionTimers(pet);
    pet.walking = false;
    pet.targetX = null;
    if (pet.entering) {
      pet.entering = false;
      pet.x = pet.enteringTarget ?? pet.x;
      pet.spine.alpha = 1;
    }
    try {
      const idle = animName(pet.data, 'idle') || animName(pet.data, 'wait');
      if (idle) {
        pet.spine.state.setAnimation(0, idle, true);
        pet.spine.update(0.02);
      }
      pet.spine.state.clearTracks();
      closeEyes(pet.spine, true);
      pet.spine.skeleton.updateWorldTransform();
      pet.spine.update(0.02);
    } catch {
      /* ignore */
    }
    syncSleepIndicator(pet);
    layoutPetForRoom(pet.room, pet);
  }

  function wakePet(pet, keepAwake = false) {
    if (!pet?.spine) return;
    pet.nightAsleep = false;
    if (!keepAwake) {
      pet.nightAwakeUntil = 0;
      clearWakeUntil(pet.id);
      if (pet.nightWakeTimer) {
        clearTimeout(pet.nightWakeTimer);
        pet.nightWakeTimer = null;
      }
    }
    if (pet.bubbleTimer) clearTimeout(pet.bubbleTimer);
    closeEyes(pet.spine, false);
    playIdle(pet);
    if (!pet.room?.isNight) scheduleAction(pet.room, pet);
    syncSleepIndicator(pet);
  }

  function wakePetFor(pet, duration = NIGHT_WAKE_MS, persist = true) {
    if (!pet?.spine || pet.exiting) return;
    if (pet.nightWakeTimer) {
      clearTimeout(pet.nightWakeTimer);
      pet.nightWakeTimer = null;
    }
    const hold = Math.max(1000, Math.floor(duration));
    wakePet(pet, true);
    pet.nightAwakeUntil = Date.now() + hold;
    syncSleepIndicator(pet);
    if (persist) writeWakeUntil(pet.id, pet.nightAwakeUntil);
    pet.nightWakeTimer = setTimeout(() => {
      pet.nightWakeTimer = null;
      if (pet.room?.pets.get(pet.id) === pet && pet.room.isNight) sleepPet(pet);
    }, hold);
  }

  function wakePetForMinute(pet) {
    wakePetFor(pet, NIGHT_WAKE_MS, true);
  }

  function applyNightMode(room) {
    if (!room || room.destroyed) return;
    const night = isNightNow();
    if (room.isNight === night && room.nightClassApplied) return;
    room.isNight = night;
    room.nightClassApplied = true;
    room.stageEl.closest('.chibi-room')?.classList.toggle('is-night', night);
    room.pets.forEach((pet) => {
      if (!pet.spine) return;
      if (night) sleepPet(pet);
      else wakePet(pet);
    });
  }

  /** layoutPet needs the owning room; keep a small wrapper for sleep/wake helpers. */
  function layoutPetForRoom(room, pet) {
    if (!room || !pet) return;
    layoutPet(room, pet);
  }

  function createRoom(options) {
    const stageEl = options.stageEl;
    if (!stageEl) return null;
    const room = {
      stageEl,
      roomEl: stageEl.closest('.chibi-room'),
      labelsEl: options.labelsEl,
      bubblesEl: options.bubblesEl,
      emptyEl: options.emptyEl,
      max: options.max || MAX_PETS,
      selfId: options.selfId || null,
      app: null,
      pets: new Map(),
      exiting: new Set(),
      entries: [],
      pending: [],
      destroyed: false,
      ready: null,
      W: 0,
      H: 0,
      rotationTimer: null,
      resizeObserver: null,
      nightTimer: null,
      atmosphereTimer: null,
      isNight: false,
      nightClassApplied: false,
    };
    applyRoomAtmosphere(room);
    room.atmosphereTimer = setInterval(() => applyRoomAtmosphere(room), 60 * 1000);
    room.ready = initRoom(room).catch((error) => {
      console.error('[chibi] room init failed', error);
      if (room.emptyEl) {
        room.emptyEl.hidden = false;
        const text = room.emptyEl.querySelector('span:last-child');
        if (text) text.textContent = '小人模型加载失败，请刷新页面或确认浏览器支持 WebGL ';
      }
    });
    return room;
  }

  async function initRoom(room) {
    await ensurePixi();
    if (room.destroyed) return;
    room.W = Math.max(1, room.stageEl.clientWidth || 800);
    room.H = Math.max(1, room.stageEl.clientHeight || 360);
    room.app = createPixiApp(room.W, room.H);
    room.app.view.className = 'chibi-canvas';
    room.stageEl.appendChild(room.app.view);
    room.ticker = () => tickRoom(room);
    room.app.ticker.add(room.ticker);
    applyNightMode(room);
    room.nightTimer = setInterval(() => applyNightMode(room), 20 * 1000);
    if (typeof ResizeObserver === 'function') {
      room.resizeObserver = new ResizeObserver(() => resizeRoom(room));
      room.resizeObserver.observe(room.stageEl);
    } else {
      room.onWindowResize = () => resizeRoom(room);
      window.addEventListener('resize', room.onWindowResize);
    }
  }

  function resizeRoom(room) {
    if (!room || room.destroyed || !room.app) return;
    const width = Math.max(1, room.stageEl.clientWidth || 800);
    const height = Math.max(1, room.stageEl.clientHeight || 360);
    if (width === room.W && height === room.H) return;
    room.W = width;
    room.H = height;
    room.app.renderer.resize(width, height);
    room.pets.forEach((pet) => {
      if (pet.spine) layoutPet(room, pet);
    });
  }

  function destroyRoom(room) {
    if (!room || room.destroyed) return;
    room.destroyed = true;
    if (room.rotationTimer) clearTimeout(room.rotationTimer);
    if (room.nightTimer) clearInterval(room.nightTimer);
    if (room.atmosphereTimer) clearInterval(room.atmosphereTimer);
    room.resizeObserver?.disconnect();
    if (room.onWindowResize) window.removeEventListener('resize', room.onWindowResize);
    [...room.pets.values()].forEach((pet) => destroyPet(room, pet, true));
    if (room.app) {
      try {
        room.app.ticker.remove(room.ticker);
        room.app.destroy(true, { children: true, texture: false, baseTexture: false });
      } catch {
        /* ignore */
      }
    }
    room.app = null;
  }

  function createLabel(room, pet) {
    if (!room.labelsEl) return;
    const label = el('div', 'chibi-pet-label');
    label.dataset.userId = pet.id;
    const shadow = el('span', 'chibi-shadow');
    const name = el('span', 'chibi-name', pet.entry.user.displayName || '匿名');
    if (FA.ui && typeof FA.ui.bindProfileHover === 'function') {
      FA.ui.bindProfileHover(name, () => pet.entry?.user);
    }
    label.append(shadow, name);
    room.labelsEl.appendChild(label);
    pet.label = label;

    const zzz = el('div', 'chibi-sleep-zzz');
    zzz.hidden = true;
    zzz.setAttribute('aria-hidden', 'true');
    ['Z', 'z', 'z'].forEach((text, index) => {
      const char = el('span', '', text);
      char.style.animationDelay = `${index * 0.34}s`;
      zzz.appendChild(char);
    });
    room.labelsEl.appendChild(zzz);
    pet.zzz = zzz;
  }

  function createBubble(room, pet) {
    if (!room.bubblesEl) return;
    const bubble = el('div', 'chibi-bubble');
    bubble.hidden = true;
    room.bubblesEl.appendChild(bubble);
    pet.bubble = bubble;
  }

  async function addPet(room, entry, options = {}) {
    const id = entry?.user?.id;
    if (!id || room.destroyed || room.pets.has(id) || room.exiting.has(id)) return;
    const costume = COSTUME_BY_ID.get(entry.costume) || COSTUMES[0];
    const count = room.pets.size;
    const selfPet = id === room.selfId || id === state.me?.user?.id;
    const initialX = selfPet ? 0.5 : 0.5 + ((count % 3) - 1) * 0.08;
    const entranceTarget = selfPet ? 0.5 : Math.min(0.92, 0.08 + count * 0.085);
    const pet = {
      id,
      entry,
      room,
      costume: costume.id,
      label: null,
      bubble: null,
      zzz: null,
      spine: null,
      data: null,
      bounds: null,
      fitScale: 1,
      ground: 0.84,
      x: options.entrance
        ? (options.side === 'right' ? 1.05 : -0.05)
        : initialX,
      targetX: null,
      walking: false,
      entering: Boolean(options.entrance),
      enteringTarget: options.entrance ? entranceTarget : null,
      exiting: false,
      actionTimer: null,
      actionPlayTimer: null,
      feedSpeechTimer: null,
      feedToken: 0,
      foodNode: null,
      bubbleTimer: null,
      jumpStart: 0,
      jumpOffset: 0,
    };
    room.pets.set(id, pet);
    createLabel(room, pet);
    createBubble(room, pet);
    updateRoomUi(room);
    try {
      const data = await getSpineData(costume.spine);
      if (room.destroyed || room.pets.get(id) !== pet) return;
      const spine = new PIXI.spine.Spine(data);
      spine.state.data.defaultMix = 0.15;
      const idle = animName(data, 'idle') || data.animations[0]?.name;
      if (idle) spine.state.setAnimation(0, idle, true);
      spine.update(0.05);
      pet.spine = spine;
      pet.data = data;
      pet.bounds = spine.getBounds();
      pet.fitScale = (room.H * 0.34) / Math.max(1, pet.bounds.height);
      setupPetInteraction(room, pet);
      room.app.stage.addChild(spine);
      updatePetOwnership(pet);
      layoutPet(room, pet);
      if (pet.entering) spine.alpha = 0;
      const wakeUntil = room.isNight ? readWakeUntil(id) : 0;
      if (room.isNight) sleepPet(pet);
      else scheduleAction(room, pet, 1800 + Math.random() * 3500);
     
      if (room.isNight && wakeUntil > Date.now()) {
        wakePetFor(pet, wakeUntil - Date.now(), true);
      }
    } catch (error) {
      console.warn('[chibi] spawn failed', error);
      destroyPet(room, pet, true);
    }
  }

  function destroyPet(room, pet, silent = false) {
    if (!pet) return;
    clearPetActionTimers(pet);
    if (pet.bubbleTimer) clearTimeout(pet.bubbleTimer);
    if (pet.nightWakeTimer) clearTimeout(pet.nightWakeTimer);
    pet.label?.remove();
    pet.bubble?.remove();
    pet.zzz?.remove();
    if (pet.spine) {
      try {
        if (pet.spine.parent) pet.spine.parent.removeChild(pet.spine);
        pet.spine.destroy({ children: true, texture: false, baseTexture: false });
      } catch {
        /* ignore */
      }
    }
    pet.spine = null;
    pet.data = null;
    pet.bounds = null;
    room.pets.delete(pet.id);
    room.exiting.delete(pet.id);
    if (!silent) updateRoomUi(room);
  }

  function updatePetOwnership(pet) {
    if (!pet?.spine) return;
    const own = isOwnPet(pet);

    pet.spine.eventMode = 'static';
    pet.spine.cursor = own ? 'grab' : 'pointer';
  }

  function updatePetOwnershipAll(room) {
    if (!room || room.destroyed) return;
    room.pets.forEach((pet) => updatePetOwnership(pet));
  }

  function setupPetInteraction(room, pet) {
    const spine = pet.spine;
    if (!spine) return;
    let drag = null;
    spine.on('pointerdown', (event) => {
      if (!isOwnPet(pet) || pet.exiting) return;
      FA.ui.hideProfileCard();
      drag = {
        startX: event.global.x,
        startY: event.global.y,
        startPetX: pet.x,
        startGround: pet.ground,
      };
      pet.dragMoved = false;
      interruptPetAction(pet);
      spine.cursor = 'grabbing';
    });
    spine.on('globalpointermove', (event) => {
      if (!drag || !isOwnPet(pet) || pet.exiting) return;
      const dx = (event.global.x - drag.startX) / Math.max(1, room.W);
      const dy = (event.global.y - drag.startY) / Math.max(1, room.H);
      if (Math.abs(dx) > 0.005 || Math.abs(dy) > 0.005) pet.dragMoved = true;
      pet.x = Math.max(0.04, Math.min(0.96, drag.startPetX + dx));
      pet.ground = Math.max(0.63, Math.min(0.9, drag.startGround + dy));
      layoutPet(room, pet);
    });
    const finishDrag = () => {
      if (!drag) return;
      const moved = pet.dragMoved;
      drag = null;
      spine.cursor = isOwnPet(pet) ? 'grab' : 'inherit';
      if (!moved && !pet.exiting) onPetTap(room, pet);
      else if (!pet.exiting) scheduleAction(room, pet);
    };
    spine.on('pointerup', finishDrag);
    spine.on('pointerupoutside', finishDrag);
  }

  function exitPet(room, pet, done) {
    if (!pet || pet.exiting || !pet.spine) {
      if (pet) destroyPet(room, pet);
      done?.();
      return;
    }

    if (pet.nightAsleep) {
      pet.nightAsleep = false;
      pet.nightAwakeUntil = 0;
      clearWakeUntil(pet.id);
      if (pet.nightWakeTimer) {
        clearTimeout(pet.nightWakeTimer);
        pet.nightWakeTimer = null;
      }
      closeEyes(pet.spine, false);
    }
    clearPetActionTimers(pet);
    playAnim(pet, 'walk', true);
    pet.exiting = true;
    pet.walking = false;
    pet.targetX = null;
    syncSleepIndicator(pet);
    room.exiting.add(pet.id);
    pet.exitTarget = pet.x < 0.5 ? -0.08 : 1.08;
    pet.flip = pet.exitTarget > pet.x;
    pet.exitDone = done;
    updateRoomUi(room);
  }

  function scheduleAction(room, pet, delay) {
    if (!pet || pet.exiting || room.destroyed || room.isNight) return;
    if (pet.actionTimer) clearTimeout(pet.actionTimer);
    pet.actionTimer = setTimeout(() => {
      pet.actionTimer = null;
      if (!pet.spine || pet.exiting || room.destroyed) return;
      if (Math.random() < 0.35) {
        startWalk(room, pet);
      } else {
        const key = ['laugh', 'listen', 'doubt', 'surprise', 'talk', 'joy'][Math.floor(Math.random() * 6)];
        playAnim(pet, key, false);
        pet.actionPlayTimer = window.setTimeout(() => {
          pet.actionPlayTimer = null;
          if (room.pets.get(pet.id) !== pet || pet.exiting) return;
          playIdle(pet);
          scheduleAction(room, pet, 4500 + Math.random() * 4500);
        }, 1800 + Math.random() * 900);
      }
    }, delay || 4500 + Math.random() * 4500);
  }

  function startWalk(room, pet) {
    let target = pet.x;
    for (let index = 0; index < 5; index += 1) {
      target = 0.08 + Math.random() * 0.84;
      if (Math.abs(target - pet.x) > 0.18) break;
    }
    pet.walking = true;
    pet.targetX = target;
    pet.flip = target > pet.x;
    playAnim(pet, 'walk', true);
  }

  function onPetTap(room, pet) {
    if (!pet || pet.exiting || !pet.spine) return;
    if (!isOwnPet(pet)) return;
    const wasAsleep = room.isNight && pet.nightAsleep;
    if (room.isNight) {
      wakePetForMinute(pet);
    }
    stopPetMovement(pet);
    speak(pet, wasAsleep ? '呼啊……晚上好，你也还醒着呀 ' : randomQuote());
    playAnim(pet, 'talk', false);
    pet.actionPlayTimer = window.setTimeout(() => {
      pet.actionPlayTimer = null;
      if (room.pets.get(pet.id) !== pet || pet.exiting) return;
      if (room.isNight && !pet.nightAwakeUntil) sleepPet(pet);
      else {
        playIdle(pet);
        scheduleAction(room, pet, 2500 + Math.random() * 2500);
      }
    }, 2200);
    if (FA.auth && FA.auth.isLoggedIn() && pet.entry.adopted !== false) {
      FA.api
        .post('/api/chibi/interact', {})
        .then((data) => {
          if (data?.chibi) {
            pet.entry = data.chibi;
            if (state.me?.user?.id === pet.id) {
              state.me = data.chibi;
              updateProfile();
            }
          }
        })
        .catch(() => {});
    }
  }

  function layoutPet(room, pet) {
    if (!pet?.spine || !pet.bounds) return;
    const scale = pet.fitScale;
    const sign = pet.flip ? -1 : 1;
    pet.spine.scale.set(sign * scale, scale);
    const bounds = pet.bounds;
    const center = ((bounds.x + bounds.width / 2) * sign) * scale;
    pet.spine.x = pet.x * room.W - center;
    pet.spine.y = room.H * (pet.ground || 0.84) - (bounds.y + bounds.height) * scale + (pet.jumpOffset || 0);
    if (pet.label) {
      pet.label.style.left = `${pet.x * 100}%`;
      pet.label.style.top = `${(pet.ground || 0.84) * 100}%`;
    }
    if (pet.zzz) {
      const headTop = pet.spine.y - (bounds.y + bounds.height) * scale;
      pet.zzz.style.left = `${pet.x * 100}%`;
      pet.zzz.style.top = `${Math.max(4, headTop - 4)}px`;
    }
    if (pet.bubble && !pet.bubble.hidden) positionBubble(room, pet);
  }

  function positionBubble(room, pet) {
    if (!pet?.bubble || !pet.bounds || !pet.spine) return;
    const scale = pet.fitScale;
    const bounds = pet.bounds;
    const top = pet.spine.y - (bounds.y + bounds.height) * scale;
    const bubbleWidth = pet.bubble.offsetWidth || 120;
    const left = Math.max(8, Math.min(room.W - bubbleWidth - 8, pet.x * room.W - bubbleWidth / 2));
    pet.bubble.style.left = `${left}px`;
    pet.bubble.style.top = `${Math.max(8, top - 18)}px`;
  }

  function tickRoom(room) {
    if (!room || room.destroyed || !room.app) return;
    const now = performance.now();
    const delta = room.app.ticker.deltaMS / 1000;
    room.pets.forEach((pet) => {
      if (!pet.spine) return;
      if (!pet.exiting && pet.nightAsleep && !pet.nightAwakeUntil) {
        layoutPet(room, pet);
        return;
      }
      if (pet.entering) {
        const target = pet.enteringTarget;
        pet.x += (target - pet.x) * Math.min(1, delta * 3.8);
        pet.spine.alpha = Math.min(1, (pet.spine.alpha || 0) + delta * 2.4);
        if (Math.abs(target - pet.x) < 0.004) {
          pet.x = target;
          pet.entering = false;
          pet.spine.alpha = 1;
          playIdle(pet);
          scheduleAction(room, pet, 2500 + Math.random() * 3000);
        }
      } else if (pet.exiting) {
        const direction = pet.exitTarget > pet.x ? 1 : -1;
        const remaining = Math.abs(pet.exitTarget - pet.x);
        const step = Math.min(remaining, delta * 0.22);
        pet.x += direction * step;
        pet.spine.alpha = Math.min(1, remaining / 0.28);
        if (remaining <= 0.002 || pet.x < -0.15 || pet.x > 1.15) {
          const done = pet.exitDone;
          destroyPet(room, pet);
          done?.();
          return;
        }
      } else if (pet.walking && pet.targetX != null) {
        const direction = pet.targetX > pet.x ? 1 : -1;
        pet.flip = direction > 0;
        pet.x += direction * delta * 0.055;
        if ((direction > 0 && pet.x >= pet.targetX) || (direction < 0 && pet.x <= pet.targetX)) {
          pet.x = pet.targetX;
          pet.walking = false;
          pet.targetX = null;
          playIdle(pet);
          scheduleAction(room, pet);
        }
      }
      if (pet.jumpStart) {
        const elapsed = now - pet.jumpStart;
        if (elapsed > 900) {
          pet.jumpStart = 0;
          pet.jumpOffset = 0;
        } else {
          pet.jumpOffset = -Math.sin((elapsed / 900) * Math.PI) * 10;
        }
      }
      if (!pet.exiting && !pet.entering) {
        pet.x = Math.max(0.04, Math.min(0.96, pet.x));
      }
      layoutPet(room, pet);
    });
  }


  function updateRoomUi(room) {
    if (!room || room.destroyed) return;
    const active = [...room.pets.values()].filter((pet) => !pet.exiting);
    if (room.emptyEl) {

      room.emptyEl.hidden = active.length > 0 || room.exiting.size > 0 || room.entries.length > 0;
    }
    const summon = document.querySelector('#chibiSummonBtn');
    if (summon) {
      const ownVisible = active.some((pet) => pet.id === state.me?.user?.id);
      summon.hidden = !state.me || ownVisible || active.length >= room.max;
    }
    const note = document.querySelector('#chibiRoomNote');
    if (note) {
      note.textContent = active.length
        ? `${active.length} 位粉丝的爱莉正在房间里活动 点击小人可以互动 `
        : '在线粉丝的小人会在这里随机散步、发呆和说话 ';
    }
  }

  async function syncRoom(room, entries, options = {}) {
    if (!room || room.destroyed) return;
    await room.ready;
    if (room.destroyed) return;
    const list = Array.isArray(entries) ? entries.filter((entry) => entry?.user?.id) : [];
    room.entries = list;
    for (const pet of [...room.pets.values()]) {
      if (pet.exiting) continue;
      const next = list.find((entry) => entry.user.id === pet.id);
      if (!next) {
        exitPet(room, pet);
      } else if (next.costume !== pet.costume) {
        exitPet(room, pet, () => addPet(room, next, { entrance: true, side: pet.x < 0.5 ? 'left' : 'right' }));
      } else {
        pet.entry = next;
        updatePetOwnership(pet);
        if (pet.label) {
          const name = pet.label.querySelector('.chibi-name');
          if (name) name.textContent = next.user.displayName || '匿名';
        }
      }
    }
    const active = [...room.pets.values()].filter((pet) => !pet.exiting);
    for (const entry of list) {
      if (active.length >= room.max) break;
      if (room.pets.has(entry.user.id)) continue;
      active.push({});
      addPet(room, entry, options.entrance ? { entrance: true, side: options.side } : {});
    }
    if (room.pets.size > room.max) {
      const extra = [...room.pets.values()].filter((pet) => !pet.exiting).slice(room.max);
      extra.forEach((pet) => exitPet(room, pet));
    }
    updatePetOwnershipAll(room);
    updateRoomUi(room);
    scheduleRotation(room);
    if (options.onUpdated) options.onUpdated(room);
  }

  function scheduleRotation(room) {
    if (!room || room.destroyed) return;
    if (room.rotationTimer) clearTimeout(room.rotationTimer);
    const active = [...room.pets.values()].filter((pet) => !pet.exiting);
    if (room.entries.length <= room.max || active.length < room.max) return;
    room.rotationTimer = setTimeout(() => {
      room.rotationTimer = null;
      if (room.destroyed) return;
      const current = [...room.pets.values()].filter((pet) => !pet.exiting);
      const candidates = room.entries.filter((entry) => !room.pets.has(entry.user.id));
      if (current.length < room.max || !candidates.length) {
        scheduleRotation(room);
        return;
      }
      const ownId = state.me?.user?.id;
      const pool = current.filter((pet) => pet.id !== ownId);
      const victim = (pool.length ? pool : current)[Math.floor(Math.random() * (pool.length || current.length))];
      const next = candidates[Math.floor(Math.random() * candidates.length)];
      exitPet(room, victim, () => {
        addPet(room, next, { entrance: true, side: Math.random() < 0.5 ? 'left' : 'right' });
        scheduleRotation(room);
      });
    }, 9000 + Math.random() * 7000);
  }

  function cheerAll(room) {
    if (!room || room.destroyed) return;
    const now = performance.now();
    room.pets.forEach((pet) => {
      if (!pet.spine || pet.exiting) return;
      stopPetMovement(pet);
      const wasAsleep = room.isNight && pet.nightAsleep;
      if (wasAsleep) {
        // 应援会把睡着的小人唤醒；唤醒状态保持一分钟后再闭眼 
        wakePetFor(pet, NIGHT_WAKE_MS, true);
      }
      const holdAwake = wasAsleep || pet.nightAwakeUntil > Date.now();
      pet.jumpStart = now;
      playAnim(pet, Math.random() < 0.5 ? 'joy' : 'laugh', false);
      pet.actionPlayTimer = window.setTimeout(() => {
        pet.actionPlayTimer = null;
        if (room.pets.get(pet.id) !== pet || pet.exiting) return;
        if (room.isNight && !holdAwake) sleepPet(pet);
        else {
          playIdle(pet);
          scheduleAction(room, pet, 2500 + Math.random() * 2500);
        }
      }, 1800);
    });
  }
  function ensureDialog() {
    let dialog = document.querySelector('#chibiDialog');
    if (dialog) return dialog;
    dialog = document.createElement('dialog');
    dialog.className = 'dialog chibi-dialog';
    dialog.id = 'chibiDialog';
    dialog.innerHTML = `
      <div class="dialog-body">
        <header class="dialog-head">
          <h2>领取一只爱莉</h2>
          <button class="dialog-close" type="button" data-chibi-close aria-label="关闭">×</button>
        </header>
        <p class="dialog-lead">选一套喜欢的服装，爱莉会住进主页的小房间 </p>
        <div class="chibi-outfit-grid" id="chibiOutfitGrid"></div>
        <p class="chibi-dialog-note" id="chibiDialogNote">小人模型来自 Sekai Viewer</p>
      </div>`;
    document.body.appendChild(dialog);
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog || event.target.closest('[data-chibi-close]')) {
        closeDialog(dialog);
      }
    });
    return dialog;
  }

  function syncClaimButtons() {
    const label = state.me ? '更换爱莉服装' : '领取一个爱莉小人';
    ['#chibiClaimBtn', '#chibiPageClaim'].forEach((selector) => {
      const button = document.querySelector(selector);
      if (button) button.textContent = label;
    });
  }

  function renderOutfitCards(dialog) {
    const grid = dialog.querySelector('#chibiOutfitGrid');
    if (!grid) return;
    grid.textContent = '';
    COSTUMES.forEach((costume) => {
      const card = el('button', 'chibi-outfit-card');
      card.type = 'button';
      card.dataset.costume = costume.id;
      if (state.me?.costume === costume.id) card.classList.add('is-current');
      const image = el('img');
      image.alt = `${costume.label}爱莉`;
      image.loading = 'lazy';
      card.appendChild(image);
      card.appendChild(el('strong', '', costume.label));
      card.appendChild(el('small', '', costume.note));
      card.addEventListener('click', () => chooseCostume(costume.id, card));
      grid.appendChild(card);
    });
    updateThumbnails(dialog);
  }

  async function updateThumbnails(dialog) {
    const cards = [...dialog.querySelectorAll('.chibi-outfit-card')];
    for (const card of cards) {
      const costume = COSTUME_BY_ID.get(card.dataset.costume);
      const image = card.querySelector('img');
      if (!costume || !image) continue;
      try {
        image.src = await renderThumbnail(costume);
      } catch {
        image.remove();
        card.classList.add('no-thumb');
      }
    }
  }

  function openAdoptDialog() {
    if (!FA.auth || !FA.auth.requireUser('登录后就可以领取爱莉小人啦')) return;
    state.selectedCostume = state.me?.costume || 'normal';
    const dialog = ensureDialog();
    renderOutfitCards(dialog);
    openDialog(dialog);
  }

  async function reloadHomeScene() {
    const stageEl = document.querySelector('#chibiStage');
    if (!stageEl) return;
    if (state.room) destroyRoom(state.room);
    state.room = createRoom({
      stageEl,
      labelsEl: document.querySelector('#chibiLabels'),
      bubblesEl: document.querySelector('#chibiBubbles'),
      emptyEl: document.querySelector('#chibiRoomEmpty'),
      max: MAX_PETS,
      selfId: state.me?.user?.id || null,
    });
    await pingAndRefresh();
  }

  async function reloadPageScene() {
    const stageEl = document.querySelector('#chibiPageStage');
    if (!stageEl) return;
    if (state.room) destroyRoom(state.room);
    state.room = createRoom({
      stageEl,
      labelsEl: document.querySelector('#chibiPageLabels'),
      bubblesEl: document.querySelector('#chibiPageBubbles'),
      emptyEl: document.querySelector('#chibiPageEmpty'),
      max: 1,
    });
    await loadPageChibi();
  }

  async function chooseCostume(costume, card) {
    if (!FA.auth || !FA.auth.isLoggedIn()) {
      openAdoptDialog();
      return;
    }
    const grid = card?.closest('.chibi-outfit-grid');
    if (grid) grid.classList.add('is-busy');
    [...(grid?.querySelectorAll('button') || [])].forEach((button) => {
      button.disabled = true;
    });
    try {
      const data = await FA.api.post('/api/chibi/adopt', { costume });
      state.me = data.chibi;
      state.selectedCostume = costume;
      syncClaimButtons();
      closeDialog(document.querySelector('#chibiDialog'));
      toast(`爱莉换上了${COSTUME_BY_ID.get(costume)?.label || '新衣服'}`, 'success');
      // 服装切换时重建整个房间场景
      if (state.mode === 'page') {
        await reloadPageScene();
      } else {
        await reloadHomeScene();
      }
    } catch (error) {
      toast(error.message || '换装失败，请稍后再试', 'error');
    } finally {
      if (grid) grid.classList.remove('is-busy');
      grid?.querySelectorAll('button')?.forEach((button) => {
        button.disabled = false;
      });
    }
  }

  function applyOwnChibi(chibi) {
    const id = chibi?.user?.id;
    if (!id) return;
    const pet = state.room?.pets.get(id);
    if (pet) pet.entry = chibi;
  }

  function reactToFeed() {
    const id = state.me?.user?.id;
    const pet = id ? state.room?.pets.get(id) : null;
    if (!pet?.spine || pet.exiting) return;
    stopPetMovement(pet);
    if (pet.room?.isNight) wakePetForMinute(pet);
    const token = (pet.feedToken || 0) + 1;
    pet.feedToken = token;
    playFeedAnimation(pet.room, pet, () => {
      if (pet.feedToken !== token || state.room?.pets.get(id) !== pet || pet.exiting) return;
      pet.feedSpeechTimer = window.setTimeout(() => {
        pet.feedSpeechTimer = null;
        if (pet.feedToken !== token || state.room?.pets.get(id) !== pet || pet.exiting) return;
        speak(pet, '谢谢你的投喂，好好吃～');
      }, FEED_SPEECH_DELAY);
    });
    playAnim(pet, 'joy', false);
    pet.actionPlayTimer = window.setTimeout(() => {
      pet.actionPlayTimer = null;
      if (state.room?.pets.get(id) !== pet || pet.exiting) return;
      if (pet.room?.isNight && !pet.nightAwakeUntil) sleepPet(pet);
      else {
        playIdle(pet);
        scheduleAction(pet.room, pet, 2500 + Math.random() * 2500);
      }
    }, 1800);
  }

  async function feedOwnChibi(button) {
    if (!FA.auth || !FA.auth.requireUser('登录后就可以给爱莉投喂食物啦')) return;
    if (state.feedBusy) return;
    state.feedBusy = true;
    const buttons = [...document.querySelectorAll('#chibiFeedBtn, #chibiFeedPageBtn')];
    buttons.forEach((node) => {
      node.disabled = true;
    });
    try {
      if (!state.me) await loadMe();
      if (!state.me) {
        openAdoptDialog();
        return;
      }
      const data = await FA.api.post('/api/chibi/feed', {});
      if (!data?.chibi) throw new Error('投喂失败，请稍后再试');
      state.me = data.chibi;
      applyOwnChibi(data.chibi);
      updateProfile();
      syncClaimButtons();
      reactToFeed();
      toast('爱莉吃得很开心，好感度 +2', 'success');
    } catch (error) {
      if (error?.code === 'chibi_not_found') {
        state.me = null;
        syncClaimButtons();
        openAdoptDialog();
        return;
      }
      toast(error.message || '投喂失败，请稍后再试', 'error');
    } finally {
      state.feedBusy = false;
      buttons.forEach((node) => {
        node.disabled = false;
      });
      if (button) button.blur();
    }
  }

  function updateProfile() {
    const content = document.querySelector('#chibiProfileContent');
    const guest = document.querySelector('#chibiProfileGuest');
    const hasChibi = Boolean(state.me);
    if (content) content.hidden = !hasChibi;
    if (guest) guest.hidden = hasChibi;
    if (!hasChibi) return;
    const costume = COSTUME_BY_ID.get(state.me.costume) || COSTUMES[0];
    const fields = {
      '#chibiProfileTitle': `${state.me.user?.displayName || '爱莉'}的爱莉`,
      '#chibiProfileOwner': state.me.user?.displayName || '—',
      '#chibiProfileCostume': costume.label,
      '#chibiProfileAffection': String(state.me.affection || 0),
      '#chibiProfileInteractions': String(state.me.interactions || 0),
      '#chibiProfileSince': state.me.adoptedAt ? timeAgo(state.me.adoptedAt) : '—',
      '#chibiProfileLast': state.me.lastInteractionAt ? timeAgo(state.me.lastInteractionAt) : '还没有互动',
    };
    Object.entries(fields).forEach(([selector, value]) => {
      const node = document.querySelector(selector);
      if (node) node.textContent = value;
    });
  }

  async function loadMe() {
    if (!FA.auth || !FA.auth.isLoggedIn()) {
      state.me = null;
      syncClaimButtons();
      return null;
    }
    try {
      const data = await FA.api.get('/api/chibi/me');
      state.me = data?.chibi || null;
    } catch {
      state.me = null;
    }
    syncClaimButtons();
    return state.me;
  }

  async function refreshOnline() {
    if (!state.room) return;
    try {
      const data = await FA.api.get('/api/chibi/online');
      const chibis = Array.isArray(data?.chibis) ? data.chibis : [];
      if (state.me && !chibis.some((entry) => entry.user?.id === state.me.user?.id)) {
        chibis.unshift(state.me);
      }
      await syncRoom(state.room, chibis, {
        onUpdated: updateRoomUi,
      });
    } catch {
      updateRoomUi(state.room);
    }
  }

  async function pingAndRefresh() {
    if (FA.auth && FA.auth.isLoggedIn()) {
      try {
        await FA.api.post('/api/ping', {});
      } catch {
        /* ignore */
      }
    }
    await loadMe();
    await refreshOnline();
  }

  function showRoomClaimButton() {
    const button = document.querySelector('#chibiClaimBtn');
    if (button) button.hidden = false;
  }

  function bindHomeActions() {
    if (state.bound) return;
    state.bound = true;
    document.querySelector('#chibiClaimBtn')?.addEventListener('click', openAdoptDialog);
    document.querySelector('#chibiSummonBtn')?.addEventListener('click', async () => {
      if (!FA.auth || !FA.auth.isLoggedIn()) {
        openAdoptDialog();
        return;
      }
      if (!state.me) await loadMe();
      if (!state.me) {
        openAdoptDialog();
        return;
      }
      await refreshOnline();
    });
  }

  async function mountHome() {
    state.mode = 'home';
    state.bound = false;
    bindHomeActions();
    const stageEl = document.querySelector('#chibiStage');
    if (!stageEl) return;
    if (state.room) destroyRoom(state.room);
    state.room = createRoom({
      stageEl,
      labelsEl: document.querySelector('#chibiLabels'),
      bubblesEl: document.querySelector('#chibiBubbles'),
      emptyEl: document.querySelector('#chibiRoomEmpty'),
      max: MAX_PETS,
      selfId: state.me?.user?.id || null,
    });
    await pingAndRefresh();
    const section = document.querySelector('#chibiRoomSection');
    if (section && !state.observer) {
      if ('IntersectionObserver' in window) {
        state.observer = new IntersectionObserver(
          (entries) => {
            if (entries.some((entry) => entry.isIntersecting)) {
              section.classList.add('is-visible');
              showRoomClaimButton();
              state.observer?.disconnect();
              state.observer = null;
            }
          },
          { rootMargin: '0px 0px -15% 0px' },
        );
        state.observer.observe(section);
      } else {
        section.classList.add('is-visible');
        showRoomClaimButton();
      }
    }
    if (state.authUnsub) state.authUnsub();
    state.authUnsub = FA.auth.onChange(async () => {
      await pingAndRefresh();
    });
    if (state.timer) clearInterval(state.timer);
    state.timer = setInterval(pingAndRefresh, 25000);
    syncClaimButtons();
  }

  async function loadPageChibi() {
    await loadMe();
    updateProfile();
    if (!state.room) return;
    if (state.me) {
      await syncRoom(state.room, [state.me]);
    } else {
      [...state.room.pets.values()].forEach((pet) => destroyPet(state.room, pet));
      updateRoomUi(state.room);
    }
    syncClaimButtons();
  }

  async function mountPage() {
    state.mode = 'page';
    state.bound = true;
    const stageEl = document.querySelector('#chibiPageStage');
    if (!stageEl) return;
    if (state.room) destroyRoom(state.room);
    state.room = createRoom({
      stageEl,
      labelsEl: document.querySelector('#chibiPageLabels'),
      bubblesEl: document.querySelector('#chibiPageBubbles'),
      emptyEl: document.querySelector('#chibiPageEmpty'),
      max: 1,
    });
    document.querySelector('#chibiPageChange')?.addEventListener('click', openAdoptDialog);
    document.querySelector('#chibiPageClaim')?.addEventListener('click', openAdoptDialog);
    await loadPageChibi();
    if (state.authUnsub) state.authUnsub();
    state.authUnsub = FA.auth.onChange(() => {
      loadPageChibi().catch(() => {});
    });
    if (state.timer) clearInterval(state.timer);
    state.timer = setInterval(async () => {
      if (!FA.auth || !FA.auth.isLoggedIn()) return;
      try {
        await FA.api.post('/api/ping', {});
      } catch {
        /* ignore */
      }
      await loadPageChibi();
    }, 30000);
  }

  function unmount() {
    if (state.room) destroyRoom(state.room);
    state.room = null;
    if (state.timer) clearInterval(state.timer);
    state.timer = null;
    if (state.authUnsub) {
      state.authUnsub();
      state.authUnsub = null;
    }
    if (state.observer) {
      state.observer.disconnect();
      state.observer = null;
    }
    state.mode = '';
    state.bound = false;
  }

  document.addEventListener('click', (event) => {
    const button = event.target.closest('#chibiFeedBtn, #chibiFeedPageBtn');
    if (!button) return;
    event.preventDefault();
    feedOwnChibi(button);
  });

  document.addEventListener('fa:support', (event) => {
    cheerAll(state.room);
    const chibi = event.detail?.chibi;
    if (chibi) {
      state.me = chibi;
      updateProfile();
      applyOwnChibi(chibi);
    }
  });

  window.addEventListener('storage', (event) => {
    if (event.key !== WAKE_STORAGE_KEY || !state.room) return;
    const id = state.me?.user?.id;
    if (!id) return;
    const pet = state.room.pets.get(id);
    if (!pet) return;
    const until = readWakeUntil(id);
    if (until > Date.now()) wakePetFor(pet, until - Date.now(), false);
    else if (pet.nightAsleep) sleepPet(pet);
  });

  FA.chibi = { mountHome, mountPage, unmount };
})();
