(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, toast, openDialog, closeDialog, timeAgo } = FA.ui;

  const MAX_PETS = 11;
  const SKEL_URL = '/assets/chibi/sd_main.skel';
  const ATLAS_BASE = '/assets/chibi/chibis';
  const SEKAI_ATLAS_BASE = '/sekai/res/chibi/chibis';
  const SEKAI_DATA_URL = '/sekai/data/characters.json';
  const SEKAI_SPECIAL_URL = '/sekai/data/characters_special.json';
  const SEKAI_CALENDAR_URL = '/api/chibi/calendar';
  const UNIT_LOGOS = {
    'Leo/need': '/sekai/res/logo/lnlogo.png',
    'MORE MORE JUMP!': '/sekai/res/logo/mmjlogo.png',
    'Vivid BAD SQUAD': '/sekai/res/logo/vbslogo.png',
    'Wonderlands×Showtime': '/sekai/res/logo/wslogo.png',
    '25点，NightCord见': '/sekai/res/logo/25logo.png',
    'Virtual Singer': '/sekai/res/logo/vslogo.png',
  };
  const AIRI_ID = 7;
  const CHAT_BUBBLE_LIMIT = 10;
  const WORLD_CHAT_POLL_MS = 7000;
  const ANIM_PREFIX = 'm_happy_';
  const NIGHT_START_HOUR = 23;
  const NIGHT_END_HOUR = 7;
  const NIGHTCORD_WAKE_START_HOUR = 1;
  const NIGHTCORD_WAKE_END_HOUR = 3;
  const NIGHTCORD_CHARACTER_IDS = new Set([17, 18, 19, 20]);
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

  const state = {
    mode: '',
    room: null,
    me: null,
    authUnsub: null,
    timer: null,
    observer: null,
    bound: false,
    selectedCostume: 'normal',
    adoptCharacter: AIRI_ID,
    characterPicker: null,
    adoptPicker: null,
    characters: [],
    characterById: new Map(),
    spineIndex: new Map(),
    charactersPromise: null,
    specialDialogues: null,
    specialPromise: null,
    specialCalendar: null,
    calendarPromise: null,
    thumbCache: new Map(),
    feedBusy: false,
    weather: chooseWeather(),
    counts: { airi: 0, other: 0 },
    sekaiPopHandler: null,
    chatTimer: null,
    chatSeen: new Set(),
    chatBusy: false,
    chatReady: false,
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

  async function loadSpecialDialogues() {
    if (state.specialDialogues) return state.specialDialogues;
    if (!state.specialPromise) {
      state.specialPromise = fetch(SEKAI_SPECIAL_URL, { cache: 'no-cache' })
        .then((response) => {
          if (!response.ok) throw new Error(`特殊对话加载失败（${response.status}）`);
          return response.json();
        })
        .then((data) => {
          const raw = data && typeof data === 'object' ? data : {};
          state.specialDialogues = {
            holidays:
              raw.holidays && typeof raw.holidays === 'object' && !Array.isArray(raw.holidays)
                ? raw.holidays
                : {},
            birthdays:
              raw.birthdays && typeof raw.birthdays === 'object' && !Array.isArray(raw.birthdays)
                ? raw.birthdays
                : {},
          };
          return state.specialDialogues;
        })
        .catch(() => {
          state.specialPromise = null;
          state.specialDialogues = null;
          return {};
        });
    }
    return state.specialPromise;
  }

  async function loadSpecialCalendar() {
    if (state.specialCalendar) return state.specialCalendar;
    if (!state.calendarPromise) {
      state.calendarPromise = fetch(SEKAI_CALENDAR_URL, { cache: 'no-store' })
        .then((response) => {
          if (!response.ok) throw new Error(`特殊日期加载失败（${response.status}）`);
          return response.json();
        })
        .then((data) => {
          state.specialCalendar = data && typeof data === 'object' ? data : null;
          return state.specialCalendar;
        })
        .catch(() => {
          state.calendarPromise = null;
          state.specialCalendar = null;
          return null;
        });
    }
    return state.calendarPromise;
  }

  async function loadSpecialData() {
    await Promise.all([
      loadSpecialDialogues().catch(() => {}),
      loadSpecialCalendar().catch(() => {}),
    ]);
  }

  async function loadCharacters() {
    if (state.characters.length) {
      await loadSpecialData();
      return state.characters;
    }
    if (!state.charactersPromise) {
      state.charactersPromise = fetch(SEKAI_DATA_URL, { cache: 'no-cache' })
        .then((response) => {
          if (!response.ok) throw new Error(`角色数据加载失败（${response.status}）`);
          return response.json();
        })
        .then(async (list) => {
          state.characters = Array.isArray(list) ? list : [];
          state.characterById = new Map(
            state.characters.map((character) => [Number(character.id), character]),
          );
          state.spineIndex = new Map();
          state.characters.forEach((character) => {
            (character.costumes || []).forEach((costume) => {
              state.spineIndex.set(costume.spine, { character, costume });
            });
          });
          await loadSpecialData();
          return state.characters;
        })
        .catch((error) => {
          state.charactersPromise = null;
          throw error;
        });
    }
    return state.charactersPromise;
  }

  function characterForEntry(entry) {
    const id = Number(entry?.characterId) || AIRI_ID;
    return (
      state.characterById.get(id) ||
      state.characterById.get(AIRI_ID) || {
        id: AIRI_ID,
        name: '桃井爱莉',
        english: 'airi',
        unit: 'MORE MORE JUMP!',
        costumes: COSTUMES.map((item) => ({ spine: item.spine, costume: item.label })),
      }
    );
  }

  function costumeForEntry(entry) {
    const character = characterForEntry(entry);
    const spine =
      entry?.spine || COSTUME_BY_ID.get(entry?.costume)?.spine || character.costumes?.[0]?.spine;
    return (
      character.costumes?.find((costume) => costume.spine === spine) ||
      character.costumes?.[0] || {
        spine: COSTUME_BY_ID.get(entry?.costume)?.spine || COSTUMES[0].spine,
        costume: '校服',
      }
    );
  }

  function isAiriEntry(entry) {
    const characterId = Number(entry?.characterId);
    if (Number.isFinite(characterId) && characterId > 0) return characterId === AIRI_ID;
    if (entry?.spine) return String(entry.spine).startsWith('sd_07airi_');
    return true;
  }

  function spineBase(spineName) {
    return String(spineName || '').startsWith('sd_07airi_') ? ATLAS_BASE : SEKAI_ATLAS_BASE;
  }

  function characterFoodSrc(entry) {
    if (isAiriEntry(entry)) return FOOD_SRC;
    const character = characterForEntry(entry);
    return character.english
      ? `/sekai/res/food/${encodeURIComponent(character.english)}.png`
      : FOOD_SRC;
  }

  function syncRoomLogo() {
    const roomEl =
      state.room?.roomEl ||
      document.querySelector('#chibiRoom, #chibiPageRoom, #sekaiRoom, #sekaiMyRoom');
    const image = roomEl?.querySelector('.chibi-room-poster img');
    if (!image) return;
    let character = characterForEntry(state.me);
    if (state.mode === 'home' && state.me && !isAiriEntry(state.me)) {
      character = characterForEntry({ characterId: AIRI_ID });
    }
    const logo = UNIT_LOGOS[character.unit];
    if (logo) image.src = logo;
  }

  async function loadAtlas(spineName) {
    const base = spineBase(spineName);
    const key = `${base}/${spineName}`;
    if (atlasCache.has(key)) return atlasCache.get(key);
    const promise = Promise.all([
      fetch(`${base}/${spineName}/sekai_atlas.atlas.txt`).then((response) => {
        if (!response.ok) throw new Error(`图集加载失败（${response.status}）`);
        return response.text();
      }),
      new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('小人贴图加载失败'));
        image.src = `${base}/${spineName}/sekai_atlas.png`;
      }),
    ]).then(([text, image]) => {
      const baseTexture = new PIXI.BaseTexture(image);
      return new PIXI.spine.TextureAtlas(text, (page, callback) => callback(baseTexture));
    });
    atlasCache.set(key, promise);
    try {
      return await promise;
    } catch (error) {
      atlasCache.delete(key);
      throw error;
    }
  }

  async function getSpineData(spineName) {
    const base = spineBase(spineName);
    const key = `${base}/${spineName}`;
    if (spineDataCache.has(key)) return spineDataCache.get(key);
    const promise = (async () => {
      const [atlas, skeleton] = await Promise.all([loadAtlas(spineName), getSkeletonBuffer()]);
      const loader = new PIXI.spine.AtlasAttachmentLoader(atlas);
      const binary = new PIXI.spine.SkeletonBinary(loader);
      return binary.readSkeletonData(skeleton);
    })();
    spineDataCache.set(key, promise);
    try {
      return await promise;
    } catch (error) {
      spineDataCache.delete(key);
      throw error;
    }
  }

  function animName(data, key, prefix = ANIM_PREFIX) {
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
      walk: ['walk01_f_v2', 'walk01_f'],
      wait: ['wait01_f_v2', 'wait01_f'],
    }[key];
    if (!candidates) return null;
    const prefixes = prefix
      ? [prefix]
      : [ANIM_PREFIX, 'm_cool_', 'm_pure_', 'm_normal_'];
    for (const currentPrefix of prefixes) {
      const names = candidates.map((name) => `${currentPrefix}${name}`);
      if (key === 'walk') {
        names.push(
          'n_general_walk_01_f_v2',
          'n_general_walk_01_f',
          'w_normal_walk01_f_v2',
          'w_normal_walk01_f',
        );
      }
      if (key === 'wait') {
        names.push(
          'n_general_wait_01_f_v2',
          'n_general_wait_01_f',
          'w_normal_wait01_f_v2',
          'w_normal_wait01_f',
        );
      }
      const found = names.find((name) => data.animations.some((animation) => animation.name === name));
      if (found) return found;
    }
    return null;
  }

  function createPixiApp(width, height, autoStart = true, extraOptions = {}) {
    const base = {
      width,
      height,
      backgroundAlpha: 0,
      antialias: true,
      autoDensity: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoStart,
      ...extraOptions,
    };
    try {
      return new PIXI.Application(base);
    } catch (error) {
      return new PIXI.Application({ ...base, antialias: false, resolution: 1 });
    }
  }

  async function renderThumbnail(costume) {
    const cacheKey = costume.spine || costume.id;
    if (state.thumbCache.has(cacheKey)) return state.thumbCache.get(cacheKey);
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
    state.thumbCache.set(cacheKey, promise);
    try {
      return await promise;
    } catch (error) {
      state.thumbCache.delete(cacheKey);
      throw error;
    }
  }

  function playAnim(pet, key, loop) {
    if (!pet || !pet.spine || pet.exiting) return;
    const name = animName(pet.data, key, pet.animPrefix);
    if (!name) return;
    pet.spine.state.setAnimation(0, name, Boolean(loop));
    pet.currentAnim = name;
  }

  function playIdle(pet) {
    if (!pet || !pet.spine || pet.exiting) return;
    const idle =
      animName(pet.data, 'idle', pet.animPrefix) ||
      animName(pet.data, 'wait', pet.animPrefix);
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
    node.src = pet.foodSrc || FOOD_SRC;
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

  function localMonthDayKey(date = new Date()) {
    return `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function normalizeQuote(text) {
    return String(text || '').replace(/。\s*$/, '').trim();
  }

  function specialEntryQuotes(entry, character) {
    if (!entry || typeof entry !== 'object') return [];
    const quotes = entry.quotes && typeof entry.quotes === 'object' ? entry.quotes : null;
    if (!quotes) return [];
    const key = String(character?.english || '').toLowerCase();
    const idKey = String(character?.id || '');
    const raw = quotes[key] ?? quotes[idKey];
    const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
    return list.map((item) => normalizeQuote(item)).filter(Boolean);
  }

  function specialQuotesFor(pet) {
    const data = state.specialDialogues;
    if (!data || typeof data !== 'object') return [];
    const character = pet?.character || characterForEntry(pet?.entry);
    const calendar = state.specialCalendar;
    const monthDay = calendar?.monthDay || localMonthDayKey();
    const birthday = data.birthdays?.[monthDay] || null;
    const holidayEntries = Array.isArray(calendar?.holidays)
      ? calendar.holidays
          .map((item) => (typeof item === 'string' ? item : item?.key))
          .filter(Boolean)
          .map((key) => data.holidays?.[key])
          .filter(Boolean)
      : [];
    const birthdayCharacter = Array.isArray(birthday?.characters)
      ? birthday.characters.includes(Number(character?.id))
      : false;
    const lines = [];
    if (birthday && birthdayCharacter) {
      lines.push(...specialEntryQuotes(birthday, character));
    }
    for (const entry of holidayEntries) {
      lines.push(...specialEntryQuotes(entry, character));
    }
    if (birthday && !birthdayCharacter) {
      lines.push(...specialEntryQuotes(birthday, character));
    }
    return [...new Set(lines)];
  }

  function normalQuotesFor(pet) {
    const character = pet?.character || characterForEntry(pet?.entry);
    const costume = character?.costumes?.find((item) => item.spine === pet?.costume);
    const list =
      (Array.isArray(costume?.quotes) && costume.quotes.length && costume.quotes) ||
      (Array.isArray(character?.quotes) && character.quotes.length ? character.quotes : []);
    return [...new Set(list.map((item) => normalizeQuote(item)).filter(Boolean))];
  }

  function pickRandomQuote(list, exclude = '') {
    const pool = list.filter((item) => item && item !== exclude);
    const source = pool.length ? pool : list.filter(Boolean);
    if (!source.length) return '';
    return source[Math.floor(Math.random() * source.length)];
  }

  function specialDayKey(calendar) {
    return calendar?.date || `${new Date().getFullYear()}-${localMonthDayKey()}`;
  }

  function randomQuote(pet) {
    const specialLines = specialQuotesFor(pet);
    const normalLines = normalQuotesFor(pet);
    const dayKey = specialDayKey(state.specialCalendar);
    if (specialLines.length) {
      // 刷新页面或跨天后第一次互动优先显示节日/生日专属台词
      if (pet && typeof pet === 'object' && pet.specialQuoteDate !== dayKey) {
        pet.specialQuoteDate = dayKey;
        const line = pickRandomQuote(specialLines, pet.lastQuote);
        pet.lastQuote = line;
        return line;
      }
      // 之后混入普通台词，避免一直只重复一条节日台词
      const lastWasSpecial = Boolean(pet?.lastQuote && specialLines.includes(pet.lastQuote));
      let pool;
      if (lastWasSpecial && normalLines.length) {
        pool = normalLines;
      } else if (normalLines.length) {
        pool = [...specialLines, ...specialLines, ...normalLines];
      } else {
        pool = specialLines;
      }
      const line = pickRandomQuote(pool, pet?.lastQuote);
      if (pet && typeof pet === 'object') pet.lastQuote = line;
      return line;
    }
    const line = pickRandomQuote(normalLines, pet?.lastQuote);
    if (pet && typeof pet === 'object') pet.lastQuote = line;
    return line;
  }

  function isNightNow() {
    const hour = new Date().getHours();
    return hour >= NIGHT_START_HOUR || hour < NIGHT_END_HOUR;
  }

  function isNightcordWakeNow() {
    const hour = new Date().getHours();
    return hour >= NIGHTCORD_WAKE_START_HOUR && hour < NIGHTCORD_WAKE_END_HOUR;
  }

  function isNightcordWakePet(pet) {
    return isNightcordWakeNow() && NIGHTCORD_CHARACTER_IDS.has(Number(pet?.character?.id));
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
    if (isNightcordWakePet(pet)) {
      pet.nightAsleep = false;
      pet.nightAwakeUntil = 0;
      clearWakeUntil(pet.id);
      if (pet.nightWakeTimer) {
        clearTimeout(pet.nightWakeTimer);
        pet.nightWakeTimer = null;
      }
      syncSleepIndicator(pet);
      playIdle(pet);
      scheduleAction(pet.room, pet, 2500 + Math.random() * 2500);
      return;
    }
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
      const idle =
        animName(pet.data, 'idle', pet.animPrefix) ||
        animName(pet.data, 'wait', pet.animPrefix);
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
    if (!pet.room?.isNight || isNightcordWakePet(pet)) scheduleAction(pet.room, pet);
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
    const nightcordWake = isNightcordWakeNow();
    if (
      room.isNight === night &&
      room.nightcordWake === nightcordWake &&
      room.nightClassApplied
    ) {
      return;
    }
    room.isNight = night;
    room.nightcordWake = nightcordWake;
    room.nightClassApplied = true;
    room.stageEl.closest('.chibi-room')?.classList.toggle('is-night', night);
    room.pets.forEach((pet) => {
      if (!pet.spine) return;
      if (night) {
        if (isNightcordWakePet(pet)) wakePet(pet);
        else sleepPet(pet);
      } else wakePet(pet);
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
      nightcordWake: false,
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
    try {
      room.app.renderer.background.alpha = 0;
    } catch {
      /* 忽略旧版 Pixi 的渲染器差异 */
    }
    room.app.stage.sortableChildren = true;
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
      if (!pet.spine || !pet.bounds) return;
      pet.fitScale = fitPetScale(room, pet);
      layoutPet(room, pet);
    });
  }

  function fitPetScale(room, pet) {
    const compact = window.matchMedia('(max-width: 640px)').matches || room.W < 560;
    const heightRatio = compact ? 0.44 : 0.34;
    const widthRatio = compact ? 0.28 : 0.18;
    const heightScale = (room.H * heightRatio) / Math.max(1, pet.bounds.height);
    const widthScale = (room.W * widthRatio) / Math.max(1, pet.bounds.width);
    return Math.max(0.01, Math.min(heightScale, widthScale));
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
    const character = characterForEntry(entry);
    const costume = costumeForEntry(entry);
    const randomX = 0.1 + Math.random() * 0.8;
    const initialX = options.entrance
      ? options.side === 'right'
        ? 1.05
        : -0.05
      : randomX;
    const entranceTarget = Math.min(0.9, Math.max(0.1, randomX + (Math.random() - 0.5) * 0.18));
    const pet = {
      id,
      entry,
      character,
      animPrefix: {
        cool: 'm_cool_',
        happy: 'm_happy_',
        pure: 'm_pure_',
        normal: 'm_normal_',
      }[character.personality] || ANIM_PREFIX,
      room,
      costume: costume.spine,
      foodSrc: characterFoodSrc(entry),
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
      pet.fitScale = fitPetScale(room, pet);
      setupPetInteraction(room, pet);
      room.app.stage.addChild(spine);
      updatePetOwnership(pet);
      layoutPet(room, pet);
      if (pet.entering) spine.alpha = 0;
      const nightcordAwake = isNightcordWakePet(pet);
      const wakeUntil = room.isNight && !nightcordAwake ? readWakeUntil(id) : 0;
      if (room.isNight && !nightcordAwake) sleepPet(pet);
      else scheduleAction(room, pet, 1800 + Math.random() * 3500);

      if (room.isNight && !nightcordAwake && wakeUntil > Date.now()) {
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
    pet.spine.zIndex = own ? 10000 : 1;
    pet.spine.parent?.sortChildren?.();
    if (pet.label) pet.label.style.zIndex = own ? '3' : '1';
    if (pet.zzz) pet.zzz.style.zIndex = own ? '4' : '2';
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
    if (!pet || pet.exiting || room.destroyed) return;
    if (room.isNight && !isNightcordWakePet(pet)) return;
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
    if (room.isNight && !isNightcordWakePet(pet)) {
      wakePetForMinute(pet);
    }
    stopPetMovement(pet);
    const quote = wasAsleep ? '呼啊……晚上好，你也还醒着呀 ' : randomQuote(pet);
    if (quote) speak(pet, quote);
    playAnim(pet, 'talk', false);
    pet.actionPlayTimer = window.setTimeout(() => {
      pet.actionPlayTimer = null;
      if (room.pets.get(pet.id) !== pet || pet.exiting) return;
      if (room.isNight && !pet.nightAwakeUntil && !isNightcordWakePet(pet)) sleepPet(pet);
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
    syncRoomLogo();
    const active = [...room.pets.values()].filter((pet) => !pet.exiting);
    if (room.emptyEl) {

      room.emptyEl.hidden = active.length > 0 || room.exiting.size > 0 || room.entries.length > 0;
    }
    const note = document.querySelector('#chibiRoomNote, #sekaiRoomNote');
    if (note) {
      if (state.mode === 'sekai') {
        const total = (state.counts.airi || 0) + (state.counts.other || 0);
        note.textContent = `${total || active.length} 个烤OC小人在这里活动 点击小人可以互动 `;
      } else if (state.mode === 'home') {
        note.textContent = `${state.counts.airi || active.length} 位粉丝的爱莉正在这里活动 另有 ${
          state.counts.other || 0
        } 个其他烤OC小人在「世界」小屋活动 `;
      } else {
        note.textContent = active.length
          ? `${active.length} 位粉丝的小人正在这里活动 点击小人可以互动 `
          : '在线粉丝的小人会在这里随机散步、发呆和说话 ';
      }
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
      } else if (
        String(next.spine || '') !== String(pet.costume || '') ||
        Number(next.characterId || 0) !== Number(pet.character?.id || 0)
      ) {
        exitPet(room, pet, () => addPet(room, next, { entrance: true, side: pet.x < 0.5 ? 'left' : 'right' }));
      } else {
        pet.entry = next;
        pet.character = characterForEntry(next);
        pet.foodSrc = characterFoodSrc(next);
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
      const ownId = room.selfId || state.me?.user?.id;
      const activePets = [...room.pets.values()].filter((pet) => !pet.exiting);
      const keep = activePets.slice(0, room.max);
      const own = ownId ? activePets.find((pet) => pet.id === ownId) : null;
      if (own && !keep.includes(own)) {
        keep[keep.length - 1] = own;
      }
      activePets.filter((pet) => !keep.includes(pet)).forEach((pet) => exitPet(room, pet));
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
        if (room.isNight && !holdAwake && !isNightcordWakePet(pet)) sleepPet(pet);
        else {
          playIdle(pet);
          scheduleAction(room, pet, 2500 + Math.random() * 2500);
        }
      }, 1800);
    });
  }
  function resolveCharacterPicker(picker, value) {
    if (!picker) return;
    if (state.characterPicker === picker) state.characterPicker = null;
    if (state.adoptPicker === picker) state.adoptPicker = null;
    picker.resolve(value);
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
    dialog.addEventListener('close', () => {
      const picker = state.adoptPicker;
      state.adoptPicker = null;
      if (picker) resolveCharacterPicker(picker, null);
    });
    return dialog;
  }

  function syncClaimButtons() {
    const character = characterForEntry(state.me);
    const label = state.me ? `更换${character.name}服装` : '领取一个小人';
    ['#chibiClaimBtn', '#chibiPageClaim'].forEach((selector) => {
      const button = document.querySelector(selector);
      if (button) button.textContent = label;
    });
    const pageChange = document.querySelector('#chibiPageChange');
    if (pageChange) pageChange.textContent = state.me ? '更换角色服装' : '领取小人';
    const mainSite = state.mode === 'home' || state.mode === 'page';
    const hideForOther = Boolean(mainSite && state.me && !isAiriEntry(state.me));
    ['#supportBtn', '#chibiFeedBtn', '#chibiPageChange', '#chibiPageClaim'].forEach((selector) => {
      const node = document.querySelector(selector);
      if (node) node.hidden = hideForOther;
    });
    const roomClaim = document.querySelector('#chibiClaimBtn');
    if (roomClaim) {
      const showRoomClaim = state.mode === 'home' && !state.me;
      roomClaim.hidden = !showRoomClaim;
      if (showRoomClaim) roomClaim.textContent = '领取一个爱莉小人';
    }
    const sekaiSelect = document.querySelector('#sekaiSelectCharacter');
    if (sekaiSelect) sekaiSelect.hidden = Boolean(state.me);
    const pageFeed = document.querySelector('#chibiFeedPageBtn');
    if (pageFeed) pageFeed.hidden = false;
  }

  function renderOutfitCards(dialog) {
    const grid = dialog.querySelector('#chibiOutfitGrid');
    if (!grid) return;
    grid.textContent = '';
    const character = characterForEntry({ characterId: state.adoptCharacter });
    const costumes = (character.costumes || []).map((costume) => ({
      id: costume.spine,
      label: costume.costume,
      spine: costume.spine,
      note: `${character.name}的${costume.costume}`,
    }));
    costumes.forEach((costume) => {
      const card = el('button', 'chibi-outfit-card');
      card.type = 'button';
      card.dataset.costume = costume.spine;
      if (state.me?.spine === costume.spine) card.classList.add('is-current');
      const image = el('img');
      image.alt = `${costume.label}${character.name}`;
      image.loading = 'lazy';
      card.appendChild(image);
      card.appendChild(el('strong', '', costume.label));
      card.appendChild(el('small', '', costume.note));
      card.addEventListener('click', () => chooseCostume(costume.spine, card));
      grid.appendChild(card);
    });
    updateThumbnails(dialog);
  }

  async function updateThumbnails(dialog) {
    const character = characterForEntry({ characterId: state.adoptCharacter });
    const cards = [...dialog.querySelectorAll('.chibi-outfit-card')];
    for (const card of cards) {
      const costume = (character.costumes || []).find((item) => item.spine === card.dataset.costume);
      const image = card.querySelector('img');
      if (!costume || !image) continue;
      try {
        image.src = await renderThumbnail({ spine: costume.spine });
      } catch {
        image.remove();
        card.classList.add('no-thumb');
      }
    }
  }

  async function openAdoptDialog(targetCharacterId = null, options = {}) {
    if (targetCharacterId && typeof targetCharacterId === 'object') targetCharacterId = null;
    if (!FA.auth || !FA.auth.requireUser('登录后就可以领取小人啦')) return;
    await loadCharacters().catch(() => {});
    state.adoptPicker = options?.picker || null;
    state.adoptCharacter = targetCharacterId
      ? Number(targetCharacterId)
      : Number(state.me?.characterId) || AIRI_ID;
    state.selectedCostume = state.me?.spine || '';
    const dialog = ensureDialog();
    const title = dialog.querySelector('h2');
    const lead = dialog.querySelector('.dialog-lead');
    const character = characterForEntry({ characterId: state.adoptCharacter });
    if (title) title.textContent = state.me ? `更换${character.name}服装` : '领取一个小人';
    if (lead) lead.textContent = `选择${character.name}的服装，小人会住进你的小屋 `;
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

  async function chooseCostume(spine, card) {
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
      const data = await FA.api.post('/api/chibi/adopt', {
        characterId: state.adoptCharacter,
        spine,
      });
      const picker = state.adoptPicker;
      state.adoptPicker = null;
      state.me = data.chibi;
      state.selectedCostume = data.chibi?.spine || spine;
      syncClaimButtons();
      closeDialog(document.querySelector('#chibiDialog'));
      closeDialog(document.querySelector('#sekaiCharacterDialog'));
      if (picker) resolveCharacterPicker(picker, state.me);
      const character = characterForEntry(state.me);
      const costume = (character.costumes || []).find((item) => item.spine === spine);
      toast(`${character.name}换上了${costume?.costume || '新服装'}`, 'success');
      if (state.mode === 'page' || state.mode === 'sekai-my') {
        await reloadPageScene();
      } else if (state.mode === 'sekai') {
        await reloadSekaiScene();
      } else {
        await reloadHomeScene();
      }
      state.feedBusy = false;
      document
        .querySelectorAll('#chibiFeedBtn, #chibiFeedPageBtn, #sekaiFeedBtn, #sekaiFeedMyBtn')
        .forEach((node) => {
          node.disabled = false;
        });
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
    if (pet.room?.isNight && !isNightcordWakePet(pet)) wakePetForMinute(pet);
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
      if (pet.room?.isNight && !pet.nightAwakeUntil && !isNightcordWakePet(pet)) sleepPet(pet);
      else {
        playIdle(pet);
        scheduleAction(pet.room, pet, 2500 + Math.random() * 2500);
      }
    }, 1800);
  }

  async function feedOwnChibi(button) {
    if (!FA.auth || !FA.auth.requireUser('登录后就可以给小人投喂食物啦')) return;
    if (state.feedBusy) return;
    state.feedBusy = true;
    const buttons = [...document.querySelectorAll('#chibiFeedBtn, #chibiFeedPageBtn, #sekaiFeedBtn, #sekaiFeedMyBtn')];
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
      const character = characterForEntry(state.me);
      const toastName = isAiriEntry(state.me) ? '爱莉' : character.name;
      toast(`${toastName}吃得很开心，好感度 +2`, 'success');
    } catch (error) {
      if (error?.code === 'chibi_not_found') {
        state.me = null;
        syncClaimButtons();
        openAdoptDialog();
        return;
      }
      if (error?.code === 'rate_limited' && /吃饱/.test(error.message || '')) {
        const character = characterForEntry(state.me);
        toast(`${character.name}已经吃饱啦，一分钟后再来投喂吧`, 'error');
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
    const character = characterForEntry(state.me);
    const costume = costumeForEntry(state.me);
    const fields = {
      '#chibiProfileTitle': `${state.me.user?.displayName || '我'}的${character.name}`,
      '#chibiProfileOwner': state.me.user?.displayName || '—',
      '#chibiProfileCostume': costume.costume,
      '#chibiProfileAffection': String(state.me.affection || 0),
      '#chibiProfileInteractions': String(state.me.interactions || 0),
      '#chibiProfileSince': state.me.adoptedAt ? timeAgo(state.me.adoptedAt) : '—',
      '#chibiProfileLast': state.me.lastInteractionAt ? timeAgo(state.me.lastInteractionAt) : '还没有互动',
    };
    Object.entries(fields).forEach(([selector, value]) => {
      const node = document.querySelector(selector);
      if (node) node.textContent = value;
    });
    const profileEyebrow = document.querySelector('#chibiProfileContent .eyebrow');
    if (profileEyebrow) profileEyebrow.textContent = `${character.unit || 'ADOPTED'} · ${character.name}`;
  }

  async function loadMe() {
    if (!FA.auth || !FA.auth.isLoggedIn()) {
      state.me = null;
      syncClaimButtons();
      return null;
    }
    try {
      await loadCharacters();
    } catch {
      /* 角色数据失败时回退爱莉数据 */
    }
    try {
      const data = await FA.api.get('/api/chibi/me');
      state.me = data?.chibi || null;
    } catch {
      state.me = null;
    }
    syncClaimButtons();
    syncRoomLogo();
    return state.me;
  }

  function shuffleList(list) {
    const copy = [...list];
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(Math.random() * (index + 1));
      [copy[index], copy[swap]] = [copy[swap], copy[index]];
    }
    return copy;
  }

  async function refreshOnline() {
    if (!state.room) return;
    try {
      const data = await FA.api.get('/api/chibi/online');
      const all = Array.isArray(data?.chibis) ? data.chibis : [];
      state.counts = {
        airi: Number(data?.counts?.airi) || 0,
        other: Number(data?.counts?.other) || 0,
      };
      let chibis = all;
      if (state.mode === 'home') {
        chibis = all.filter((entry) => isAiriEntry(entry));
        if (state.me && isAiriEntry(state.me) && !chibis.some((entry) => entry.user?.id === state.me.user?.id)) {
          chibis.unshift(state.me);
        }
      } else if (state.me && !chibis.some((entry) => entry.user?.id === state.me.user?.id)) {
        chibis.unshift(state.me);
        if (state.mode === 'sekai') {
          if (isAiriEntry(state.me)) state.counts.airi += 1;
          else state.counts.other += 1;
        }
      }
      const ownId = state.me?.user?.id;
      if (ownId) {
        const own = chibis.find((entry) => entry.user?.id === ownId);
        if (own) {
          chibis = [
            own,
            ...shuffleList(chibis.filter((entry) => entry.user?.id !== ownId)).slice(
              0,
              MAX_PETS - 1,
            ),
          ];
        } else {
          chibis = shuffleList(chibis).slice(0, MAX_PETS - 1);
        }
      } else {
        chibis = shuffleList(chibis).slice(0, MAX_PETS - 1);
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

  function bindHomeActions() {
    if (state.bound) return;
    state.bound = true;
    document.querySelector('#chibiClaimBtn')?.addEventListener('click', () => openAdoptDialog());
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
              state.observer?.disconnect();
              state.observer = null;
            }
          },
          { rootMargin: '0px 0px -15% 0px' },
        );
        state.observer.observe(section);
      } else {
        section.classList.add('is-visible');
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
    document.querySelector('#chibiPageChange')?.addEventListener('click', () => openAdoptDialog());
    document.querySelector('#chibiPageClaim')?.addEventListener('click', () => openAdoptDialog());
    document.querySelector('#chibiPageChangeCharacter')?.addEventListener('click', (event) => {
      event.preventDefault();
      openSekaiCharacterDialog().catch(() => {});
    });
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

  async function reloadSekaiScene() {
    const stageEl = document.querySelector('#sekaiStage');
    if (!stageEl) return;
    if (state.room) destroyRoom(state.room);
    state.mode = 'sekai';
    state.room = createRoom({
      stageEl,
      labelsEl: document.querySelector('#sekaiLabels'),
      bubblesEl: document.querySelector('#sekaiBubbles'),
      emptyEl: document.querySelector('#sekaiRoomEmpty'),
      max: MAX_PETS,
      selfId: state.me?.user?.id || null,
    });
    await refreshOnline();
  }

  function ensureSekaiCharacterDialog() {
    let dialog = document.querySelector('#sekaiCharacterDialog');
    if (dialog) return dialog;
    dialog = document.createElement('dialog');
    dialog.className = 'dialog sekai-character-dialog';
    dialog.id = 'sekaiCharacterDialog';
    dialog.innerHTML = `
      <div class="dialog-body">
        <header class="dialog-head">
          <h2>选择小人</h2>
          <button class="dialog-close" type="button" data-sekai-close aria-label="关闭">×</button>
        </header>
        <p class="dialog-lead">选择一个地图小人，点击可更换服装</p>
        <div id="sekaiCharacterGroups"></div>
        <div id="sekaiCostumeChoices" hidden></div>
      </div>`;
    document.body.appendChild(dialog);
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog || event.target.closest('[data-sekai-close]')) {
        closeDialog(dialog);
      }
    });
    dialog.addEventListener('close', () => {
      const picker = state.characterPicker;
      if (picker && !picker.suspended) {
        state.characterPicker = null;
        picker.resolve(null);
      }
    });
    return dialog;
  }

  function renderSekaiCharacterGroups(dialog, selectedId) {
    const groups = dialog.querySelector('#sekaiCharacterGroups');
    const choices = dialog.querySelector('#sekaiCostumeChoices');
    if (!groups || !choices) return;
    groups.textContent = '';
    choices.hidden = true;
    choices.textContent = '';
    const units = [];
    state.characters.forEach((character) => {
      if (!units.includes(character.unit)) units.push(character.unit);
    });
    units.forEach((unit) => {
      const section = el('section', 'sekai-character-unit');
      const logoPath = UNIT_LOGOS[unit];
      if (logoPath) {
        const logo = el('img', 'sekai-unit-logo');
        logo.src = logoPath;
        logo.alt = unit;
        section.appendChild(logo);
      } else {
        section.appendChild(el('h3', '', unit));
      }
      const grid = el('div', 'sekai-character-grid');
      state.characters
        .filter((character) => character.unit === unit)
        .forEach((character) => {
          const card = el('button', 'sekai-character-card');
          card.type = 'button';
          card.dataset.characterId = String(character.id);
          if (Number(character.id) === Number(selectedId)) card.classList.add('is-active');
          const thumb = el('span', 'sekai-character-thumb');
          thumb.appendChild(el('img'));
          card.appendChild(thumb);
          card.appendChild(el('strong', '', character.name));
          card.appendChild(el('small', '', character.costumes?.[0]?.costume || '默认服装'));
          card.addEventListener('click', () => {
            const picker = state.characterPicker;
            if (picker) picker.suspended = true;
            state.adoptCharacter = Number(character.id);
            closeDialog(dialog);
            openAdoptDialog(character.id, picker ? { picker } : {});
          });
          grid.appendChild(card);
        });
      section.appendChild(grid);
      groups.appendChild(section);
    });
    const current = state.characterById.get(Number(selectedId));
    if (current) renderSekaiCostumeChoices(dialog, current, false);
    updateSekaiCharacterThumbnails(dialog);
  }

  async function updateSekaiCharacterThumbnails(dialog) {
    const cards = [...dialog.querySelectorAll('.sekai-character-card')];
    for (const card of cards) {
      const character = state.characterById.get(Number(card.dataset.characterId));
      const costume = character?.costumes?.[0];
      const image = card.querySelector('.sekai-character-thumb img');
      if (!character || !costume || !image) continue;
      try {
        image.src = await renderThumbnail({ spine: costume.spine });
        image.alt = character.name;
      } catch {
        image.remove();
      }
    }
  }

  function renderSekaiCostumeChoices(dialog, character, show = true) {
    const choices = dialog.querySelector('#sekaiCostumeChoices');
    if (!choices) return;
    choices.textContent = '';
    choices.hidden = !show;
    if (!show) return;
    choices.appendChild(el('h3', '', `${character.name}的服装`));
    const grid = el('div', 'sekai-costume-grid');
    (character.costumes || []).forEach((costume, index) => {
      const card = el('button', 'sekai-costume-choice');
      card.type = 'button';
      if (index === 0) card.classList.add('is-default');
      if (state.me?.spine === costume.spine) card.classList.add('is-current');
      card.appendChild(el('strong', '', costume.costume));
      card.appendChild(el('small', '', index === 0 ? '默认服装' : '点击更换'));
      card.addEventListener('click', () => chooseCostume(costume.spine, card));
      grid.appendChild(card);
    });
    choices.appendChild(grid);
  }

  async function openSekaiCharacterDialog() {
    if (!FA.auth || !FA.auth.isLoggedIn()) {
      FA.auth?.requireUser('登录后就可以选择小人啦');
      return;
    }
    await loadCharacters().catch(() => {});
    const dialog = ensureSekaiCharacterDialog();
    state.adoptCharacter = Number(state.me?.characterId) || AIRI_ID;
    renderSekaiCharacterGroups(dialog, state.adoptCharacter);
    openDialog(dialog);
  }

  /** 供小游戏等页面直接打开世界小屋的角色选择弹窗，返回选择后的 chibi */
  async function pickCharacter() {
    if (!FA.auth || !FA.auth.isLoggedIn()) {
      FA.auth?.requireUser?.('登录后就可以选择小人啦');
      return null;
    }
    await loadCharacters().catch(() => {});
    await loadMe().catch(() => {});
    if (state.characterPicker) {
      const previous = state.characterPicker;
      state.characterPicker = null;
      previous.resolve(null);
    }
    const dialog = ensureSekaiCharacterDialog();
    const picker = { resolve: null, suspended: false };
    const result = new Promise((resolve) => {
      picker.resolve = resolve;
    });
    state.characterPicker = picker;
    state.adoptCharacter = Number(state.me?.characterId) || AIRI_ID;
    renderSekaiCharacterGroups(dialog, state.adoptCharacter);
    openDialog(dialog);
    return result;
  }

  async function mountSekai() {
    state.mode = 'sekai';
    state.bound = true;
    await loadCharacters().catch(() => {});
    await loadMe();
    await reloadSekaiScene();
    const selectButton = document.querySelector('#sekaiSelectCharacter');
    if (selectButton) selectButton.addEventListener('click', openSekaiCharacterDialog);
    document.querySelector('#chibiPageChange')?.addEventListener('click', () => openAdoptDialog());
    document.querySelector('#chibiPageClaim')?.addEventListener('click', () => openAdoptDialog());
    document.querySelector('#chibiPageChangeCharacter')?.addEventListener('click', openSekaiCharacterDialog);
    document.querySelector('#sekaiSelectCharacterMy')?.addEventListener('click', openSekaiCharacterDialog);
    document.querySelectorAll('[data-sekai-tab]').forEach((tab) => {
      tab.addEventListener('click', (event) => {
        event.preventDefault();
        setSekaiTab(tab.dataset.sekaiTab, { syncUrl: true });
      });
    });
    const initialTab = sekaiTabFromPath();
    const canonicalPath = initialTab === 'my' ? '/mychibi' : '/home';
    if (window.location.pathname !== canonicalPath) {
      window.history.replaceState({ sekaiTab: initialTab }, '', canonicalPath);
    }
    if (initialTab === 'my') await setSekaiTab('my');
    if (state.sekaiPopHandler) window.removeEventListener('popstate', state.sekaiPopHandler);
    state.sekaiPopHandler = () => {
      const tab = sekaiTabFromPath();
      const active = document.querySelector(`[data-sekai-tab="${tab}"]`);
      if (active?.classList.contains('is-active')) return;
      setSekaiTab(tab).catch(() => {});
    };
    window.addEventListener('popstate', state.sekaiPopHandler);
    startWorldChatFeed();
    if (state.authUnsub) state.authUnsub();
    state.authUnsub = FA.auth.onChange(() => {
      if (state.mode === 'sekai') {
        loadMe()
          .then(() => refreshOnline())
          .catch(() => {});
      } else {
        loadPageChibi().catch(() => {});
      }
    });
    if (state.timer) clearInterval(state.timer);
    state.timer = setInterval(() => {
      if (state.mode === 'sekai') refreshOnline();
    }, 25000);
  }

  function sekaiTabFromPath() {
    return /^\/mychibi(?:\.html)?\/?$/.test(window.location.pathname) ? 'my' : 'room';
  }

  function syncSekaiUrl(tab) {
    const path = tab === 'my' ? '/mychibi' : '/home';
    if (window.location.pathname === path) return;
    window.history.pushState({ sekaiTab: tab }, '', path);
  }

  async function setSekaiTab(tab, { syncUrl = false } = {}) {
    const isMy = tab === 'my';
    if (syncUrl) syncSekaiUrl(tab);
    document.querySelectorAll('[data-sekai-panel]').forEach((panel) => {
      panel.hidden = panel.dataset.sekaiPanel !== tab;
    });
    document.querySelectorAll('[data-sekai-tab]').forEach((link) => {
      link.classList.toggle('is-active', link.dataset.sekaiTab === tab);
    });
    if (isMy) {
      state.mode = 'sekai-my';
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
    } else {
      await reloadSekaiScene();
    }
  }

  function unmount() {
    if (state.room) destroyRoom(state.room);
    state.room = null;
    if (state.sekaiPopHandler) {
      window.removeEventListener('popstate', state.sekaiPopHandler);
      state.sekaiPopHandler = null;
    }
    if (state.chatTimer) {
      clearInterval(state.chatTimer);
      state.chatTimer = null;
    }
    state.chatReady = false;
    state.chatSeen = new Set();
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

  function chatBubbleText(value) {
    const text = String(value || '').replace(/\s+/g, ' ').trim();
    const chars = [...text];
    return chars.length > CHAT_BUBBLE_LIMIT
      ? `${chars.slice(0, CHAT_BUBBLE_LIMIT).join('')}…`
      : text;
  }

  function speakChatMessage(pet, body) {
    if (!pet || pet.exiting) return;
    speak(pet, chatBubbleText(body));
    playAnim(pet, 'talk', false);
  }

  function showWorldChatMessage(message) {
    if (state.mode !== 'sekai' && state.mode !== 'sekai-my') return;
    const userId = message?.author?.id;
    if (!userId || !state.room) return;
    const pet = state.room.pets.get(userId);
    if (!pet) return;
    speakChatMessage(pet, message.body);
  }

  async function refreshWorldChat({ initial = false } = {}) {
    if (state.chatBusy || !state.room) return;
    if (state.mode !== 'sekai' && state.mode !== 'sekai-my') return;
    state.chatBusy = true;
    try {
      const data = await FA.api.get('/api/chat');
      const messages = Array.isArray(data?.messages) ? data.messages : [];
      const baseline = initial || !state.chatReady;
      const fresh = [];
      messages.forEach((message) => {
        if (!message?.id || state.chatSeen.has(message.id)) return;
        state.chatSeen.add(message.id);
        if (!baseline) fresh.push(message);
      });
      state.chatReady = true;
      fresh.forEach(showWorldChatMessage);
    } catch {
      /* 聊天室轮询失败时保持当前房间状态 */
    } finally {
      state.chatBusy = false;
    }
  }

  function startWorldChatFeed() {
    if (state.chatTimer) clearInterval(state.chatTimer);
    state.chatSeen = new Set();
    state.chatReady = false;
    refreshWorldChat({ initial: true });
    state.chatTimer = setInterval(() => refreshWorldChat(), WORLD_CHAT_POLL_MS);
  }

  async function sendRoomChat(form) {
    if (!FA.auth || !FA.auth.requireUser('登录后即可发送聊天室消息')) return;
    const input = form.querySelector('input[name="message"]');
    const button = form.querySelector('button[type="submit"]');
    const body = String(input?.value || '').trim();
    if (!body || button?.disabled) return;
    if (button) {
      button.disabled = true;
      button.textContent = '发送中…';
    }
    try {
      const data = await FA.api.post('/api/chat', { body });
      const message = data?.message;
      if (input) input.value = '';
      const alreadySeen = Boolean(message?.id && state.chatSeen.has(message.id));
      if (message?.id) state.chatSeen.add(message.id);
      if (message && state.room && !alreadySeen) {
        const pet = state.room.pets.get(message.author?.id || state.me?.user?.id);
        if (pet) speakChatMessage(pet, message.body || body);
      }
    } catch (error) {
      toast(error.message || '发送失败，请稍后再试', 'error');
    } finally {
      if (button) {
        button.disabled = false;
        button.textContent = '发送';
      }
    }
  }

  document.addEventListener('submit', (event) => {
    const form = event.target.closest('[data-chibi-chat-form]');
    if (!form) return;
    event.preventDefault();
    sendRoomChat(form);
  });

  document.addEventListener('click', (event) => {
    const button = event.target.closest('#chibiFeedBtn, #chibiFeedPageBtn, #sekaiFeedBtn, #sekaiFeedMyBtn');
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

  function syncSiteLinks() {
    const production = /(^|\.)fanairi\.top$/i.test(window.location.hostname);
    const mainOrigin = 'https://airi.fanairi.top';
    const communityOrigin = 'https://community.fanairi.top';
    const communityUrl = (path) =>
      production ? `${communityOrigin}${path}` : `/community${path}`;
    const communityNavUrl = () => (production ? `${communityOrigin}/` : '/community/nav');
    document.querySelectorAll('[data-sekai-home]').forEach((link) => {
      link.href = production ? 'https://chibi.fanairi.top/home' : '/home';
      link.dataset.externalConfirm = 'false';
    });
    document.querySelectorAll('[data-sekai-my]').forEach((link) => {
      link.href = production ? 'https://chibi.fanairi.top/mychibi' : '/mychibi';
      link.dataset.externalConfirm = 'false';
    });
    document.querySelectorAll('[data-main-home]').forEach((link) => {
      link.href = production ? `${mainOrigin}/` : '/';
    });
    document.querySelectorAll('[data-main-forum]').forEach((link) => {
      link.href = communityUrl('/forum');
    });
    document.querySelectorAll('[data-community-home]').forEach((link) => {
      link.href = communityNavUrl();
      link.dataset.externalConfirm = 'false';
    });
    document.querySelectorAll('[data-community-page]').forEach((link) => {
      link.href = communityUrl(link.dataset.communityPage || '/illustrations');
      link.dataset.externalConfirm = 'false';
    });
  }

  const GAME_SPRITE_WIDTH = 240;
  const GAME_SPRITE_HEIGHT = 280;
  const GAME_SPRITE_PADDING = 18;
  const gameSpriteCache = new Map();
  const gameSpritePending = new Map();
  const gameSpriteTriggered = new Set();
  const gameSpriteFrameCache = new Map();
  const gameSpriteFramePending = new Map();
  const gameSpriteFrameTriggered = new Set();
  const gameSpinePins = new Map();
  const GAME_SPRITE_DEFAULT_FRAMES = 8;

  function pinGameSpine(spineName) {
    if (!spineName) return;
    gameSpinePins.set(spineName, (gameSpinePins.get(spineName) || 0) + 1);
  }

  async function disposeGameSpineSource(spineName) {
    if (!spineName || state.mode) return;
    const base = spineBase(spineName);
    const key = `${base}/${spineName}`;
    spineDataCache.delete(key);
    const atlasPromise = atlasCache.get(key);
    atlasCache.delete(key);
    if (!atlasPromise) return;
    let atlas = null;
    try {
      atlas = await atlasPromise;
    } catch {
      return;
    }
    const pages = Array.isArray(atlas?.pages) ? atlas.pages : [];
    for (const page of pages) {
      const baseTexture = page?.baseTexture;
      if (!baseTexture) continue;
      try {
        baseTexture.dispose?.();
      } catch {
        /* ignore */
      }
      try {
        if (!baseTexture.destroyed) baseTexture.destroy?.();
      } catch {
        /* ignore */
      }
    }
    try {
      atlas?.dispose?.();
    } catch {
      /* ignore */
    }
  }

  function unpinGameSpine(spineName) {
    if (!spineName) return;
    const next = (gameSpinePins.get(spineName) || 1) - 1;
    if (next > 0) {
      gameSpinePins.set(spineName, next);
      return;
    }
    gameSpinePins.delete(spineName);
    disposeGameSpineSource(spineName).catch(() => {});
  }

  function resolveGameSpineName({ characterId = AIRI_ID, spine = '', costume = '' } = {}) {
    try {
      return costumeForEntry({ characterId, spine, costume }).spine;
    } catch {
      return normalizeGameSpine(spine);
    }
  }

  function gameSpriteKey(spineName, animation) {
    return `${spineName}|${animation || 'idle'}`;
  }

  function gameSpriteFrameKey(spineName, animation, frameCount) {
    return `${gameSpriteKey(spineName, animation)}|frames:${frameCount}`;
  }

  function normalizeGameFrameCount(frameCount) {
    const count = Math.floor(Number(frameCount) || GAME_SPRITE_DEFAULT_FRAMES);
    return Math.max(2, Math.min(12, count));
  }

  function normalizeGameSpine(spine) {
    return String(spine || '').trim() || COSTUME_BY_ID.get('normal')?.spine || COSTUMES[0].spine;
  }

  async function renderGameSprite({ characterId = AIRI_ID, spine = '', costume = '', animation = 'idle' } = {}) {
    await ensurePixi();
    await loadCharacters();
    const entry = { characterId, spine, costume };
    const character = characterForEntry(entry);
    const costumeInfo = costumeForEntry(entry);
    const spineName = costumeInfo.spine;
    const safeAnimation = String(animation || 'idle');
    const key = gameSpriteKey(spineName, safeAnimation);
    if (gameSpriteCache.has(key)) return gameSpriteCache.get(key);
    if (gameSpritePending.has(key)) return gameSpritePending.get(key);
    pinGameSpine(spineName);
    const promise = (async () => {
      const data = await getSpineData(spineName);
      const prefix =
        {
          cool: 'm_cool_',
          happy: 'm_happy_',
          pure: 'm_pure_',
          normal: 'm_normal_',
        }[character.personality] || ANIM_PREFIX;
      const idleAnimation =
        animName(data, 'idle', prefix) || data.animations[0]?.name;
      const animationName = animName(data, safeAnimation, prefix) || idleAnimation;
      const app = createPixiApp(GAME_SPRITE_WIDTH, GAME_SPRITE_HEIGHT, false, {
        preserveDrawingBuffer: true,
      });
      const spineInstance = new PIXI.spine.Spine(data);
      spineInstance.state.data.defaultMix = 0;
      if (idleAnimation) spineInstance.state.setAnimation(0, idleAnimation, true);
      spineInstance.update(0.05);
      // 所有表情/动作共用 idle 的缩放与脚底锚点，避免切换表情时小人被拉伸或忽大忽小
      const referenceBounds = spineInstance.getBounds();
      const scale = Math.min(
        (GAME_SPRITE_WIDTH - GAME_SPRITE_PADDING * 2) / Math.max(1, referenceBounds.width),
        (GAME_SPRITE_HEIGHT - GAME_SPRITE_PADDING * 2) / Math.max(1, referenceBounds.height),
      );
      const referenceCenterX = referenceBounds.x + referenceBounds.width / 2;
      const referenceBottom = referenceBounds.y + referenceBounds.height;
      if (animationName && animationName !== idleAnimation) {
        spineInstance.state.setAnimation(0, animationName, true);
        spineInstance.update(0.35);
      }
      spineInstance.scale.set(scale);
      spineInstance.x = GAME_SPRITE_WIDTH / 2 - referenceCenterX * scale;
      spineInstance.y = GAME_SPRITE_HEIGHT - GAME_SPRITE_PADDING - referenceBottom * scale;
      app.stage.addChild(spineInstance);
      app.render();
      // 直接复制完整的 renderer canvas（240x280 逻辑尺寸），不要使用 extract.canvas：
      // extract.canvas 会按 Spine 包围盒裁剪成不同宽高比，再缩放到 240x280 会导致小人被压扁
      const raw = document.createElement('canvas');
      raw.width = GAME_SPRITE_WIDTH;
      raw.height = GAME_SPRITE_HEIGHT;
      const rawCtx = raw.getContext('2d', { willReadFrequently: true });
      rawCtx.drawImage(app.view, 0, 0, raw.width, raw.height);
      const pixels = rawCtx.getImageData(0, 0, raw.width, raw.height).data;
      let contentBottom = -1;
      for (let y = raw.height - 1; y >= 0 && contentBottom < 0; y -= 1) {
        for (let x = 0; x < raw.width; x += 1) {
          if (pixels[(y * raw.width + x) * 4 + 3] > 16) {
            contentBottom = y;
            break;
          }
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = GAME_SPRITE_WIDTH;
      canvas.height = GAME_SPRITE_HEIGHT;
      const shift =
        contentBottom >= 0 ? GAME_SPRITE_HEIGHT - GAME_SPRITE_PADDING - contentBottom : 0;
      canvas.getContext('2d').drawImage(raw, 0, shift);
      app.destroy(true, { children: true, texture: false, baseTexture: false });
      return canvas;
    })().finally(() => {
      unpinGameSpine(spineName);
    });
    gameSpritePending.set(key, promise);
    try {
      const canvas = await promise;
      gameSpriteCache.set(key, canvas);
      return canvas;
    } finally {
      gameSpritePending.delete(key);
    }
  }

  async function renderGameSpriteFrames({
    characterId = AIRI_ID,
    spine = '',
    costume = '',
    animation = 'walk',
    frameCount = GAME_SPRITE_DEFAULT_FRAMES,
  } = {}) {
    await ensurePixi();
    await loadCharacters();
    const entry = { characterId, spine, costume };
    const character = characterForEntry(entry);
    const costumeInfo = costumeForEntry(entry);
    const spineName = costumeInfo.spine;
    const safeAnimation = String(animation || 'walk');
    const safeFrames = normalizeGameFrameCount(frameCount);
    const key = gameSpriteFrameKey(spineName, safeAnimation, safeFrames);
    if (gameSpriteFrameCache.has(key)) return gameSpriteFrameCache.get(key);
    if (gameSpriteFramePending.has(key)) return gameSpriteFramePending.get(key);
    pinGameSpine(spineName);
    const promise = (async () => {
      const data = await getSpineData(spineName);
      const prefix =
        {
          cool: 'm_cool_',
          happy: 'm_happy_',
          pure: 'm_pure_',
          normal: 'm_normal_',
        }[character.personality] || ANIM_PREFIX;
      const idleAnimation =
        animName(data, 'idle', prefix) || data.animations[0]?.name;
      const animationName = animName(data, safeAnimation, prefix) || idleAnimation;
      const app = createPixiApp(GAME_SPRITE_WIDTH, GAME_SPRITE_HEIGHT, false, {
        preserveDrawingBuffer: true,
      });
      try {
        const spineInstance = new PIXI.spine.Spine(data);
        spineInstance.state.data.defaultMix = 0;
        if (idleAnimation) spineInstance.state.setAnimation(0, idleAnimation, true);
        spineInstance.update(0.05);
        // 与单帧精灵共用 idle 参考缩放与脚底锚点，保证动作切换时尺寸一致
        const referenceBounds = spineInstance.getBounds();
        const scale = Math.min(
          (GAME_SPRITE_WIDTH - GAME_SPRITE_PADDING * 2) / Math.max(1, referenceBounds.width),
          (GAME_SPRITE_HEIGHT - GAME_SPRITE_PADDING * 2) / Math.max(1, referenceBounds.height),
        );
        const referenceCenterX = referenceBounds.x + referenceBounds.width / 2;
        const referenceBottom = referenceBounds.y + referenceBounds.height;
        spineInstance.scale.set(scale);
        spineInstance.x = GAME_SPRITE_WIDTH / 2 - referenceCenterX * scale;
        spineInstance.y = GAME_SPRITE_HEIGHT - GAME_SPRITE_PADDING - referenceBottom * scale;
        app.stage.addChild(spineInstance);
        if (animationName) {
          spineInstance.state.setAnimation(0, animationName, true);
          spineInstance.update(0);
        }
        const animationEntry = data.animations.find((item) => item.name === animationName);
        const rawDuration = Number(animationEntry?.duration);
        const duration = Number.isFinite(rawDuration) && rawDuration > 0.05 ? rawDuration : 0.9;
        const raw = document.createElement('canvas');
        raw.width = GAME_SPRITE_WIDTH;
        raw.height = GAME_SPRITE_HEIGHT;
        const rawCtx = raw.getContext('2d', { willReadFrequently: true });
        const rawFrames = [];
        for (let index = 0; index < safeFrames; index += 1) {
          app.render();
          rawCtx.clearRect(0, 0, raw.width, raw.height);
          rawCtx.drawImage(app.view, 0, 0, raw.width, raw.height);
          const copy = document.createElement('canvas');
          copy.width = GAME_SPRITE_WIDTH;
          copy.height = GAME_SPRITE_HEIGHT;
          copy.getContext('2d').drawImage(raw, 0, 0);
          rawFrames.push(copy);
          if (index < safeFrames - 1) spineInstance.update(duration / safeFrames);
        }
        // 整组帧使用同一底部偏移，保留行走时的上下起伏并让脚底落在 padding 上
        const firstCtx = rawFrames[0]?.getContext('2d', { willReadFrequently: true });
        const pixels = firstCtx?.getImageData(0, 0, GAME_SPRITE_WIDTH, GAME_SPRITE_HEIGHT).data;
        let contentBottom = -1;
        if (pixels) {
          for (let y = GAME_SPRITE_HEIGHT - 1; y >= 0 && contentBottom < 0; y -= 1) {
            for (let x = 0; x < GAME_SPRITE_WIDTH; x += 1) {
              if (pixels[(y * GAME_SPRITE_WIDTH + x) * 4 + 3] > 16) {
                contentBottom = y;
                break;
              }
            }
          }
        }
        const shift =
          contentBottom >= 0 ? GAME_SPRITE_HEIGHT - GAME_SPRITE_PADDING - contentBottom : 0;
        const frames = rawFrames.map((source) => {
          const canvas = document.createElement('canvas');
          canvas.width = GAME_SPRITE_WIDTH;
          canvas.height = GAME_SPRITE_HEIGHT;
          canvas.getContext('2d').drawImage(source, 0, shift);
          return canvas;
        });
        return { frames, duration };
      } finally {
        app.destroy(true, { children: true, texture: false, baseTexture: false });
      }
    })().finally(() => {
      unpinGameSpine(spineName);
    });
    gameSpriteFramePending.set(key, promise);
    try {
      const result = await promise;
      gameSpriteFrameCache.set(key, result);
      return result;
    } finally {
      gameSpriteFramePending.delete(key);
    }
  }

  function getGameSpriteFrames({
    characterId = AIRI_ID,
    spine = '',
    costume = '',
    animation = 'walk',
    frameCount = GAME_SPRITE_DEFAULT_FRAMES,
  } = {}) {
    const spineName = normalizeGameSpine(spine);
    const safeAnimation = String(animation || 'walk');
    const safeFrames = normalizeGameFrameCount(frameCount);
    const key = gameSpriteFrameKey(spineName, safeAnimation, safeFrames);
    if (gameSpriteFrameCache.has(key)) return gameSpriteFrameCache.get(key);
    if (!gameSpriteFrameTriggered.has(key)) {
      gameSpriteFrameTriggered.add(key);
      renderGameSpriteFrames({
        characterId,
        spine: spineName,
        costume,
        animation: safeAnimation,
        frameCount: safeFrames,
      })
        .catch(() => {})
        .finally(() => gameSpriteFrameTriggered.delete(key));
    }
    return null;
  }

  function getGameSprite({ characterId = AIRI_ID, spine = '', costume = '', animation = 'idle' } = {}) {
    const spineName = normalizeGameSpine(spine);
    const safeAnimation = String(animation || 'idle');
    const key = gameSpriteKey(spineName, safeAnimation);
    if (gameSpriteCache.has(key)) return gameSpriteCache.get(key);
    if (!gameSpriteTriggered.has(key)) {
      gameSpriteTriggered.add(key);
      renderGameSprite({ characterId, spine: spineName, costume, animation: safeAnimation })
        .catch(() => {})
        .finally(() => gameSpriteTriggered.delete(key));
    }
    return null;
  }

  function groupGameSpriteItemsBySpine(items) {
    const groups = new Map();
    for (const item of items) {
      const spineName = resolveGameSpineName(item);
      const group = groups.get(spineName);
      if (group) group.push(item);
      else groups.set(spineName, [item]);
    }
    return groups;
  }

  async function preloadGameSprites(list = []) {
    const items = Array.isArray(list) ? list.filter(Boolean) : [];
    if (!items.length) return [];
    await loadCharacters().catch(() => {});
    const results = [];
    for (const [spineName, groupItems] of groupGameSpriteItemsBySpine(items)) {
      // 同一 Spine 的多个表情一起生成，全部完成后再释放图集/骨骼源缓存
      pinGameSpine(spineName);
      try {
        for (const item of groupItems) {
          try {
            results.push({ status: 'fulfilled', value: await renderGameSprite(item) });
          } catch (reason) {
            results.push({ status: 'rejected', reason });
          }
        }
      } finally {
        unpinGameSpine(spineName);
      }
    }
    return results;
  }

  async function preloadGameSpriteFrames(list = []) {
    const items = Array.isArray(list) ? list.filter(Boolean) : [];
    if (!items.length) return [];
    await loadCharacters().catch(() => {});
    const results = [];
    for (const [spineName, groupItems] of groupGameSpriteItemsBySpine(items)) {
      pinGameSpine(spineName);
      try {
        for (const item of groupItems) {
          try {
            results.push({ status: 'fulfilled', value: await renderGameSpriteFrames(item) });
          } catch (reason) {
            results.push({ status: 'rejected', reason });
          }
        }
      } finally {
        unpinGameSpine(spineName);
      }
    }
    return results;
  }

  syncSiteLinks();

  FA.chibi = {
    mountHome,
    mountPage,
    mountSekai,
    unmount,
    pickCharacter,
    renderGameSprite,
    renderGameSpriteFrames,
    getGameSprite,
    getGameSpriteFrames,
    preloadGameSprites,
    preloadGameSpriteFrames,
  };
})();
