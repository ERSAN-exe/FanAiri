(function () {
  const FA = (window.FA = window.FA || {});
  const ui = FA.ui || {};
  const production = /(^|\.)fanairi\.top$/i.test(window.location.hostname);
  const PLAYGROUND_ORIGIN = 'https://playground.fanairi.top';
  const CHIBI_ORIGIN = 'https://chibi.fanairi.top';
  const WEATHER_LIST = ['sunny', 'cloudy', 'rain', 'snow'];
  const TIME_PHASES = ['dawn', 'morning', 'noon', 'afternoon', 'dusk', 'night'];
  const OBSTACLE_COLORS = ['#7AD5C8', '#FFA8C0', '#FFD27A', '#B4B0F2', '#9FD68B', '#F4A9A0'];
  const TIME_PALETTES = {
    dawn: { top: '#ffd7cf', bottom: '#fff0d8', hill: '#b7d6a8', grass: '#8dc97b', grassDark: '#6eaa61', sun: '#fff0b8', cloud: '#fff4f0' },
    morning: { top: '#bfe8ff', bottom: '#eaf8ff', hill: '#a9d89d', grass: '#83c879', grassDark: '#64a75f', sun: '#fff5b0', cloud: '#ffffff' },
    noon: { top: '#9fdcff', bottom: '#e4f7ff', hill: '#a5d69a', grass: '#7fc776', grassDark: '#5ea35c', sun: '#fff8bf', cloud: '#ffffff' },
    afternoon: { top: '#ffd7a8', bottom: '#ffeed7', hill: '#b5cf91', grass: '#91bd70', grassDark: '#719a58', sun: '#ffe39c', cloud: '#fff2e6' },
    dusk: { top: '#d9a2c4', bottom: '#ffd0c2', hill: '#83a08e', grass: '#6b9575', grassDark: '#537a60', sun: '#ffe0b0', cloud: '#ffe3ec' },
    night: { top: '#26325e', bottom: '#5d4b7a', hill: '#3d4c66', grass: '#3f6654', grassDark: '#2c4a3e', sun: '#f7f3d0', cloud: '#8d98c0' },
  };

  function playgroundUrl(path = '/') {
    if (production) {
      if (window.location.hostname === 'playground.fanairi.top') return path;
      return `${PLAYGROUND_ORIGIN}${path}`;
    }
    if (path === '/') return '/playground';
    if (path === '/rank') return '/playground/rank';
    if (path === '/news') return '/playground/news';
    return path;
  }

  function worldUrl(path = '/mychibi') {
    return production ? `${CHIBI_ORIGIN}${path}` : path;
  }

  const GAMES = {
    chibijump: {
      id: 'chibijump',
      name: 'ChibiJUMP',
      kicker: 'MORE JUMP MORE!',
      intro: 'ChibiJUMP？？ More Jump More!',
      play: '点击游戏区域或按空格，让小人跳到移动的板子上，堆叠层数越高越好！',
      scoreUnit: '层',
      difficulty: 'normal',
      difficulties: [
        { id: 'easy', label: '简单', note: '更宽的落板和更慢的移动速度' },
        { id: 'normal', label: '普通', note: '标准落板与移动速度' },
        { id: 'hard', label: '困难', note: '窄落板 高速移动' },
      ],
      previewAtmosphere: { time: 'morning', weather: 'sunny' },
    },
    flappychibi: {
      id: 'flappychibi',
      name: 'FlappyChibi',
      kicker: 'FLY FLY CHIBI',
      intro: '小人能飞。。。。。',
      play: '经典的FlappyBird玩法！点击游戏区域或按空格让小人向上飞，穿过几何图形障碍物，飞得越远越好！',
      scoreUnit: '障碍',
      difficulty: 'normal',
      difficulties: [{ id: 'normal', label: '经典', note: '经典飞行挑战' }],
      previewAtmosphere: { time: 'afternoon', weather: 'cloudy' },
    },
    chibidino: {
      id: 'chibidino',
      name: 'ChibiDino',
      kicker: 'chrome://dino',
      intro: '你给路打油',
      play: 'Chrome Dino的玩法！点击游戏区域或按空格让小人跳过障碍物一直向前跑，跑得越远越好！',
      scoreUnit: '米',
      difficulty: 'normal',
      difficulties: [{ id: 'normal', label: '经典', note: '无尽奔跑挑战' }],
      previewAtmosphere: { time: 'dawn', weather: 'rain' },
    },
    chibitower: {
      id: 'chibitower',
      name: '叠叠乐',
      kicker: '？！小人塔？！',
      intro: '！叠叠乐！',
      play: '点击游戏区域或按空格让左右移动的小人落下，叠到上一个小人头上，叠得越高越好，注意不要让塔倒塌！',
      scoreUnit: '层',
      difficulty: 'normal',
      difficulties: [{ id: 'normal', label: '经典', note: '叠得越高越好' }],
      previewAtmosphere: { time: 'night', weather: 'snow' },
    },
  };
  const GAME_ORDER = ['chibijump', 'flappychibi', 'chibidino', 'chibitower'];
  const state = {
    characters: [],
    characterMap: new Map(),
    charactersPromise: null,
    bootPromise: null,
    scoresPromise: null,
  };
  const CHARACTER_STYLES = {
    1: { name: '星乃一歌', english: 'ichika', color: '#33AAEE', hair: '#3A4674', eye: '#4A8BD0' },
    2: { name: '天马咲希', english: 'saki', color: '#FFDD44', hair: '#F4B94E', eye: '#E88A2A' },
    3: { name: '望月穗波', english: 'honami', color: '#EE6666', hair: '#8F5C5C', eye: '#D25B5B' },
    4: { name: '日野森志步', english: 'shiho', color: '#BBCCEE', hair: '#96A7C7', eye: '#5E7FB5' },
    5: { name: '花里实乃里', english: 'minori', color: '#FFC28C', hair: '#E8A06A', eye: '#D48243' },
    6: { name: '桐谷遥', english: 'haruka', color: '#99CCFF', hair: '#5C7FA8', eye: '#4C84B8' },
    7: { name: '桃井爱莉', english: 'airi', color: '#FFAACC', hair: '#FF9FC4', eye: '#D95C91' },
    8: { name: '日野森雫', english: 'shizuku', color: '#99EEDD', hair: '#6FB7A8', eye: '#5A9B91' },
    9: { name: '小豆泽心羽', english: 'kohane', color: '#FFDD66', hair: '#F2C453', eye: '#D89B30' },
    10: { name: '白石杏', english: 'an', color: '#FF6699', hair: '#FF86AC', eye: '#B74C72' },
    11: { name: '东云彰人', english: 'akito', color: '#FF7722', hair: '#E58E45', eye: '#C46B25' },
    12: { name: '青柳冬弥', english: 'touya', color: '#0077DD', hair: '#374A70', eye: '#3F6EA8' },
    13: { name: '天马司', english: 'tsukasa', color: '#FF9900', hair: '#F2B95C', eye: '#D48C24' },
    14: { name: '凤笑梦', english: 'emu', color: '#FF66BB', hair: '#F29ACB', eye: '#D35A9B' },
    15: { name: '草薙宁宁', english: 'nene', color: '#AADD44', hair: '#8EBB4A', eye: '#6A9A2A' },
    16: { name: '神代类', english: 'rui', color: '#BB88EE', hair: '#A98BCB', eye: '#8A61B2' },
    17: { name: '宵崎奏', english: 'kanade', color: '#BBAAEE', hair: '#D8D3F2', eye: '#897CC0' },
    18: { name: '朝比奈真冬', english: 'mafuyu', color: '#8899CC', hair: '#6F7CA6', eye: '#5D6D99' },
    19: { name: '东云绘名', english: 'ena', color: '#D4A373', hair: '#9C7358', eye: '#B58252' },
    20: { name: '晓山瑞希', english: 'mizuki', color: '#FF99CC', hair: '#F2A6CE', eye: '#C96B9B' },
    21: { name: '初音未来', english: 'miku', color: '#33CCBB', hair: '#5EE0D0', eye: '#2FA89B' },
    22: { name: '镜音铃', english: 'rin', color: '#FFCC00', hair: '#FFE07A', eye: '#C79A21' },
    23: { name: '镜音连', english: 'len', color: '#FFCC00', hair: '#FFE07A', eye: '#C79A21' },
    24: { name: '巡音流歌', english: 'luka', color: '#FF99CC', hair: '#FFB5DA', eye: '#C96B9B' },
    25: { name: 'MEIKO', english: 'meiko', color: '#DD4444', hair: '#B55555', eye: '#A33C3C' },
    26: { name: 'KAITO', english: 'kaito', color: '#3399FF', hair: '#5E8BD0', eye: '#3979C2' },
  };
  const { $, el, avatar, toast, openDialog, closeDialog } = ui;

  function fallbackCharacters() {
    return Object.entries(CHARACTER_STYLES).map(([id, style]) => ({
      id: Number(id),
      name: style.name,
      english: style.english,
      unit: '',
      personality: 'happy',
      color: style.color,
      hair: style.hair,
      eye: style.eye,
      costumes: [{ spine: '', costume: '校服' }],
    }));
  }

  function mergeCharacters(list) {
    const source = Array.isArray(list) && list.length ? list : fallbackCharacters();
    const merged = source
      .map((item) => {
        const id = Number(item.id);
        const style = CHARACTER_STYLES[id] || { color: '#FFAACC', hair: '#FF9FC4', eye: '#D95C91' };
        const costumes =
          Array.isArray(item.costumes) && item.costumes.length
            ? item.costumes.map((costume, index) => ({
                spine: String(costume.spine || ''),
                costume: String(costume.costume || `服装 ${index + 1}`),
              }))
            : [{ spine: '', costume: '校服' }];
        return {
          id,
          name: item.name || style.name || `小人 ${id}`,
          english: item.english || style.english || '',
          unit: item.unit || '',
          personality: item.personality || 'happy',
          color: style.color,
          hair: style.hair,
          eye: style.eye,
          costumes,
        };
      })
      .filter((item) => Number.isFinite(item.id) && item.id > 0);
    state.characters = merged;
    state.characterMap = new Map(merged.map((item) => [item.id, item]));
    return merged;
  }

  async function loadCharacters() {
    if (state.characters.length) return state.characters;
    if (!state.charactersPromise) {
      state.charactersPromise = fetch('/sekai/data/characters.json', { cache: 'no-cache' })
        .then((response) => {
          if (!response.ok) throw new Error(`角色数据加载失败（${response.status}）`);
          return response.json();
        })
        .then((list) => mergeCharacters(list))
        .catch(() => mergeCharacters(fallbackCharacters()));
    }
    return state.charactersPromise;
  }

  function characterById(id) {
    return (
      state.characterMap.get(Number(id)) ||
      state.characterMap.get(7) ||
      state.characters[0] ||
      fallbackCharacters()[6]
    );
  }

  function randomAtmosphere() {
    return {
      time: TIME_PHASES[Math.floor(Math.random() * TIME_PHASES.length)],
      weather: WEATHER_LIST[Math.floor(Math.random() * WEATHER_LIST.length)],
    };
  }

  function shade(hex, amount) {
    const value = String(hex || '#FFAACC').replace('#', '');
    const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value;
    const num = Number.parseInt(full, 16);
    if (!Number.isFinite(num)) return hex || '#FFAACC';
    const clamp = (v) => Math.max(0, Math.min(255, v));
    const r = clamp((num >> 16) + amount * 255);
    const g = clamp(((num >> 8) & 255) + amount * 255);
    const b = clamp((num & 255) + amount * 255);
    return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
  }

  function roundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function drawCloud(ctx, x, y, scale, color, outline = 'rgba(116,104,114,0.52)') {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.moveTo(-34, 14);
    ctx.bezierCurveTo(-48, 14, -50, -4, -34, -7);
    ctx.bezierCurveTo(-32, -22, -13, -25, -4, -13);
    ctx.bezierCurveTo(5, -31, 31, -31, 34, -8);
    ctx.bezierCurveTo(49, -8, 51, 14, 33, 14);
    ctx.closePath();
    ctx.globalAlpha = 0.76;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.globalAlpha = 0.62;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 4.5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.restore();
  }

  function backgroundSky(ctx, width, height, atmo, palette, groundY, time) {
    const sky = ctx.createLinearGradient(0, 0, 0, groundY);
    sky.addColorStop(0, palette.top);
    sky.addColorStop(1, palette.bottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);
    if (atmo.time === 'night') {
      for (let i = 0; i < 42; i += 1) {
        const sx = ((i * 97) % 100) / 100 * width;
        const sy = ((i * 53) % 100) / 100 * groundY * 0.68;
        ctx.globalAlpha = 0.4 + Math.abs(Math.sin(time * 1.7 + i)) * 0.6;
        ctx.fillStyle = '#fff9d6';
        ctx.beginPath();
        ctx.arc(sx, sy, i % 5 === 0 ? 1.8 : 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    const cx = width * 0.78;
    const cy = height * 0.2;
    const sunRadius = Math.min(width, height) * 0.075;
    ctx.fillStyle = palette.sun;
    ctx.globalAlpha = atmo.time === 'night' ? 0.88 : 0.95;
    ctx.beginPath();
    ctx.arc(cx, cy, sunRadius, 0, Math.PI * 2);
    ctx.fill();
    if (atmo.time === 'night') {
      ctx.fillStyle = palette.top;
      ctx.beginPath();
      ctx.arc(cx + sunRadius * 0.42, cy - sunRadius * 0.22, sunRadius * 0.86, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const cloudTint =
      atmo.weather === 'cloudy' || atmo.weather === 'rain'
        ? atmo.time === 'night'
          ? '#c2c9e3'
          : '#e8edf2'
        : palette.cloud;
    const cloudOutline =
      atmo.time === 'night' ? 'rgba(225,232,255,0.62)' : 'rgba(116,104,114,0.52)';
    const cloudBand = Math.min(height, Math.max(width, 360));
    for (let i = 0; i < 4; i += 1) {
      const drift = ((time * (7 + i * 2) + i * 140) % (width + 180)) - 90;
      const cloudX = i % 2 === 0 ? drift : width - drift;
      const cloudY = cloudBand * (0.14 + (i % 3) * 0.065);
      drawCloud(ctx, cloudX, cloudY, 0.7 + (i % 2) * 0.22, cloudTint, cloudOutline);
    }
    if (atmo.weather === 'cloudy' && atmo.time !== 'night') {
      ctx.fillStyle = 'rgba(120, 130, 150, 0.14)';
      ctx.fillRect(0, 0, width, groundY);
    }
  }

  function backgroundGround(ctx, width, height, atmo, palette, groundY, time) {
    const snowing = atmo.weather === 'snow';
    const raining = atmo.weather === 'rain';
    ctx.fillStyle = palette.hill;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.quadraticCurveTo(width * 0.16, groundY - height * 0.16, width * 0.34, groundY);
    ctx.quadraticCurveTo(width * 0.56, groundY - height * 0.2, width * 0.78, groundY);
    ctx.quadraticCurveTo(width * 0.92, groundY - height * 0.11, width, groundY);
    ctx.closePath();
    ctx.fill();

    const ground = ctx.createLinearGradient(0, groundY, 0, height);
    ground.addColorStop(0, snowing ? '#f7fcff' : palette.grass);
    ground.addColorStop(1, snowing ? '#dceef7' : palette.grassDark);
    ctx.fillStyle = ground;
    ctx.fillRect(0, groundY, width, height - groundY);
    ctx.fillStyle = snowing ? 'rgba(255,255,255,0.8)' : 'rgba(255,255,255,0.22)';
    ctx.fillRect(0, groundY, width, Math.max(2, height * 0.008));

    if (snowing) {
      ctx.fillStyle = 'rgba(200, 230, 245, 0.55)';
      for (let i = 0; i < 16; i += 1) {
        const sx = ((i * 53) % 100) / 100 * width;
        const sy = groundY + 10 + (((i * 29) % 100) / 100) * Math.max(6, height - groundY - 18);
        ctx.beginPath();
        ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = Math.max(1, height * 0.004);
      for (let i = 0; i < 18; i += 1) {
        const gx = ((i * 67) % 100) / 100 * width;
        const gy = groundY + 8 + (((i * 31) % 100) / 100) * Math.max(8, height - groundY - 18);
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx + 3, gy - 7);
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx - 3, gy - 6);
        ctx.stroke();
      }
    }

    if (raining) {
      ctx.strokeStyle = atmo.time === 'night' ? 'rgba(210,225,255,0.52)' : 'rgba(120,170,220,0.55)';
      ctx.lineWidth = Math.max(1, width * 0.0017);
      for (let i = 0; i < 52; i += 1) {
        const seed = (i * 37) % 101;
        const rx = ((seed / 101) * (width + 160) + time * (180 + (i % 3) * 70)) % (width + 160) - 80;
        const ry = (((i * 73) % 100) / 100 * height + time * (420 + (i % 4) * 85)) % height;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - 7, ry + 19);
        ctx.stroke();
      }
    }
    if (snowing) {
      ctx.fillStyle = atmo.time === 'night' ? 'rgba(255,255,255,0.86)' : 'rgba(255,255,255,0.95)';
      for (let i = 0; i < 54; i += 1) {
        const seed = (i * 41) % 101;
        const fx = ((seed / 101) * width + Math.sin(time * 0.8 + i) * 18 + width) % width;
        const fy = (((i * 71) % 100) / 100 * height + time * (40 + (i % 5) * 18)) % height;
        ctx.beginPath();
        ctx.arc(fx, fy, 1.6 + (i % 3) * 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  /** 草地 + 天空背景；天气/时间来自传入 atmosphere，雪天草地会自动变白 */
  function drawGameBackground(ctx, width, height, atmosphere = {}, time = 0, options = {}) {
    const atmo = {
      time: TIME_PALETTES[atmosphere?.time] ? atmosphere.time : 'morning',
      weather: WEATHER_LIST.includes(atmosphere?.weather) ? atmosphere.weather : 'sunny',
    };
    const palette = TIME_PALETTES[atmo.time];
    const groundRatio = Number(options.groundRatio) || 0.78;
    const groundY = Math.round(height * groundRatio);
    ctx.save();
    backgroundSky(ctx, width, height, atmo, palette, groundY, time);
    backgroundGround(ctx, width, height, atmo, palette, groundY, time);
    ctx.restore();
    return groundY;
  }

  // 与 assets/js/chibi.js 的游戏精灵画布（240x280）保持一致：
  // 精灵画面有效内容约占高度 60%，按 70px 的实际可见身高反推整张画布的绘制高度
  const CHIBI_SPRITE_HEIGHT = 280;
  const CHIBI_SPRITE_PADDING = 18;
  const CHIBI_VISIBLE_HEIGHT = 70;
  const CHIBI_VISIBLE_HEIGHT_RATIO = 0.6;
  const CHIBI_DRAW_HEIGHT = CHIBI_VISIBLE_HEIGHT / CHIBI_VISIBLE_HEIGHT_RATIO;
  const WALK_FRAME_COUNT = 12;

  /** 小人实际渲染尺寸，供游戏的碰撞 / 落点判定与画面保持一致 */
  function chibiMetrics(scale = 1) {
    const height = CHIBI_VISIBLE_HEIGHT * scale;
    return {
      height,
      halfHeight: height / 2,
      bodyHalfWidth: height * 0.26,
      footHalfWidth: height * 0.12,
    };
  }

  function spriteAnimationFor(expression, pose) {
    if (pose === 'run') return 'walk';
    if (pose === 'jump' || pose === 'fly') return 'surprise';
    const map = {
      normal: 'idle',
      happy: 'idle',
      joy: 'idle',
      jump: 'surprise',
      fly: 'surprise',
      run: 'walk',
      stacked: 'surprise',
      hurt: 'doubt',
      dizzy: 'sad',
      surprised: 'surprise',
      cool: 'wait',
    };
    return map[expression] || 'idle';
  }

  /** 使用站内现有 chibi SD Spine 资源渲染的小人；坐标 (x,y) 为脚底中心 */
  function drawChibi(ctx, options = {}) {
    const {
      x = 0,
      y = 0,
      scale = 1,
      character = null,
      costumeIndex = 0,
      expression = 'normal',
      facing = 1,
      rotation = 0,
      pose = 'idle',
      alpha = 1,
      showShadow = true,
      time = 0,
    } = options;
    const ch = character || {
      id: 7,
      color: '#FFAACC',
      costumes: [{ spine: 'sd_07airi_normal', costume: '校服' }],
    };
    const costumes =
      Array.isArray(ch.costumes) && ch.costumes.length
        ? ch.costumes
        : [{ spine: 'sd_07airi_normal', costume: '校服' }];
    const costume = costumes[Math.abs(Number(costumeIndex) || 0) % costumes.length] || costumes[0];
    const spine = costume?.spine || 'sd_07airi_normal';
    const animation = spriteAnimationFor(expression, pose);
    if (showShadow) {
      ctx.save();
      ctx.globalAlpha *= 0.22;
      ctx.fillStyle = '#2b1e28';
      ctx.beginPath();
      ctx.ellipse(x, y + 3 * scale, 22 * scale, 6.5 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    let sprite = null;
    if (animation === 'walk') {
      const spriteSet = FA.chibi?.getGameSpriteFrames?.({
        characterId: ch.id,
        spine,
        costume: costume?.costume,
        animation,
        frameCount: WALK_FRAME_COUNT,
      });
      const frames = spriteSet?.frames;
      if (Array.isArray(frames) && frames.length) {
        const rawDuration = Number(spriteSet.duration) > 0 ? Number(spriteSet.duration) : 1.2;
        // 部分角色的行走动画时长很长，限制播放周期让游戏中的步行动画更自然
        const duration = Math.min(rawDuration, 1.2);
        const timeValue = Number.isFinite(time) ? time : 0;
        const cycleTime = ((timeValue % duration) + duration) % duration;
        const index = Math.min(
          frames.length - 1,
          Math.floor((cycleTime / duration) * frames.length),
        );
        sprite = frames[index];
      }
    }
    if (!sprite) {
      sprite = FA.chibi?.getGameSprite?.({
        characterId: ch.id,
        spine,
        costume: costume?.costume,
        animation,
      });
    }
    // 全角色游玩时新服装的对应表情可能仍在生成；先用 idle 占位，避免小人短暂消失
    if (!sprite && animation !== 'idle') {
      sprite = FA.chibi?.getGameSprite?.({
        characterId: ch.id,
        spine,
        costume: costume?.costume,
        animation: 'idle',
      });
    }
    if (!sprite) return;
    const drawHeight = CHIBI_DRAW_HEIGHT * scale;
    const drawWidth = drawHeight * (sprite.width / Math.max(1, sprite.height));
    const bottomPadding =
      (CHIBI_SPRITE_PADDING / Math.max(1, CHIBI_SPRITE_HEIGHT)) * drawHeight;
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.translate(x, y);
    if (rotation) ctx.rotate(rotation);
    ctx.scale(facing, 1);
    ctx.drawImage(sprite, -drawWidth / 2, -drawHeight + bottomPadding, drawWidth, drawHeight);
    ctx.restore();
  }

  function drawObstacleShape(ctx, kind, x, y, w, h, color) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.strokeStyle = 'rgba(58,43,54,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (kind === 1) {
      // 尖端朝上的三角形
      ctx.moveTo(x + w / 2, y);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x, y + h);
      ctx.closePath();
    } else if (kind === 2) {
      ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    } else if (kind === 3) {
      ctx.moveTo(x + w / 2, y);
      ctx.lineTo(x + w, y + h / 2);
      ctx.lineTo(x + w / 2, y + h);
      ctx.lineTo(x, y + h / 2);
      ctx.closePath();
    } else if (kind === 4) {
      const r = Math.min(w, h) * 0.22;
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.lineTo(x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.lineTo(x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.lineTo(x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.closePath();
    } else if (kind === 5) {
      // 尖端朝下的三角形
      ctx.moveTo(x, y);
      ctx.lineTo(x + w, y);
      ctx.lineTo(x + w / 2, y + h);
      ctx.closePath();
    } else {
      // 0 / 其他：矩形（类似马里奥水管）
      ctx.rect(x, y, w, h);
    }
    ctx.fill();
    if (kind === 0 || kind === undefined) {
      const shineWidth = Math.max(2, Math.min(7, w * 0.16));
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      if (h > 8 && w > shineWidth + 10) {
        ctx.fillRect(x + Math.min(7, w * 0.16), y + 4, shineWidth, Math.max(0, h - 8));
      }
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawPreviewFrame(ctx, width, height, gameId, atmosphere, time) {
    const game = GAMES[gameId] || GAMES.chibijump;
    const atmo = atmosphere || game.previewAtmosphere;
    const groundY = drawGameBackground(ctx, width, height, atmo, time, { groundRatio: 0.8 });
    const airi = characterById(7);
    const accent = airi.color;
    if (gameId === 'chibijump') {
      const hop = 1.3;
      const jumpStart = 0.5;
      const gap = 82;
      const baseFeet = groundY - 14;
      const range = Math.min(70, width * 0.13);
      const cycle = Math.max(0, time) / hop;
      const step = Math.floor(cycle);
      const u = cycle - step;
      const jumpProgress =
        u > jumpStart ? Math.min(1, (u - jumpStart) / (1 - jumpStart)) : 0;
      const jumpEase = 1 - Math.pow(1 - jumpProgress, 3);
      const scroll = gap * jumpEase;
      const palette = [accent, shade(accent, 0.18), shade(accent, -0.1), shade(accent, 0.3)];
      const boardColor = (index) =>
        palette[((index % palette.length) + palette.length) % palette.length];
      const boardWidths = [90, 78, 96, 84];
      const boardWidth = (index) =>
        boardWidths[((index % boardWidths.length) + boardWidths.length) % boardWidths.length];
      const boardX = (index) => {
        if (index <= step) return width / 2;
        const phase = index === step + 1 ? 0 : (index - step - 1) * 1.7;
        return width / 2 + Math.sin(u * Math.PI * 2 + phase) * range;
      };
      // 只显示当前站立平台和下一块移动平台，落上去后再出现新的下一块
      for (let index = step; index <= step + 1; index += 1) {
        const y = baseFeet + (step - index) * gap + scroll;
        if (y < -28 || y > groundY + 12) continue;
        const x = boardX(index);
        const bw = boardWidth(index);
        const alpha = index === step + 1 ? 0.94 : 1;
        ctx.save();
        ctx.globalAlpha = alpha;
        roundedRect(ctx, x - bw / 2, y, bw, 14, 7);
        ctx.fillStyle = boardColor(index);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.34)';
        roundedRect(ctx, x - bw / 2 + 6, y + 2, bw - 12, 3.5, 2);
        ctx.fill();
        if (index === step) {
          ctx.strokeStyle = 'rgba(255,255,255,0.75)';
          ctx.lineWidth = 1.5;
          roundedRect(ctx, x - bw / 2, y, bw, 14, 7);
          ctx.stroke();
        }
        if (index === step + 1) {
          ctx.strokeStyle = 'rgba(255,255,255,0.8)';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([5, 4]);
          roundedRect(ctx, x - bw / 2 - 3, y - 3, bw + 6, 20, 9);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
      }
      const nextIndex = step + 1;
      const nextX = boardX(nextIndex);
      const nextY = baseFeet - gap + scroll;
      if (nextY > 60 && nextY < height) {
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.beginPath();
        ctx.moveTo(nextX, nextY - 12);
        ctx.lineTo(nextX - 6, nextY - 22);
        ctx.lineTo(nextX + 6, nextY - 22);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      const inAir = jumpProgress > 0 && jumpProgress < 1;
      const chibiFeetY = baseFeet - Math.sin(Math.PI * jumpProgress) * 44;
      drawChibi(ctx, {
        x: width / 2,
        y: chibiFeetY,
        scale: 1,
        character: airi,
        expression: inAir ? 'jump' : 'happy',
        pose: inAir ? 'jump' : 'idle',
        rotation: Math.sin(Math.PI * jumpProgress) * 0.12,
        time,
        showShadow: false,
      });
    } else if (gameId === 'flappychibi') {
      const limit = (value, min, max) => Math.max(min, Math.min(max, value));
      const palette = OBSTACLE_COLORS;
      const spacing = 188;
      const speed = 120;
      const gapHeight = 108;
      const pipeWidth = 46;
      const dist = Math.max(0, time) * speed;
      const frac = dist / spacing - Math.floor(dist / spacing);
      const baseId = Math.floor(dist / spacing);
      const gapCenterFor = (id) => {
        const raw = height * 0.46 + Math.sin(id * 2.3 + 0.7) * height * 0.17;
        return limit(raw, 104 + gapHeight / 2, groundY - 86 - gapHeight / 2);
      };
      for (let offset = -4; offset <= 3; offset += 1) {
        const id = baseId + offset;
        const x = width + 80 + (offset - frac) * spacing;
        if (x < -pipeWidth - 20 || x > width + 20) continue;
        const center = gapCenterFor(id);
        const top = center - gapHeight / 2;
        const bottom = center + gapHeight / 2;
        const color = palette[((id % palette.length) + palette.length) % palette.length];
        drawObstacleShape(ctx, 0, x, 0, pipeWidth, top, color);
        drawObstacleShape(ctx, 0, x, bottom, pipeWidth, Math.max(0, groundY - bottom + 12), color);
      }
      const chibiScale = 1;
      const metrics = chibiMetrics(chibiScale);
      const chibiX = width * 0.29;
      const phase = (chibiX - (width + 80) + dist) / spacing;
      const idBase = Math.floor(phase);
      const idFrac = phase - idBase;
      const smooth = idFrac * idFrac * (3 - 2 * idFrac);
      const targetCenter =
        gapCenterFor(idBase) * (1 - smooth) +
        gapCenterFor(idBase + 1) * smooth +
        Math.sin(time * 7.6) * 9;
      const feetY = targetCenter + metrics.halfHeight;
      const flapping = Math.cos(time * 7.6) > 0;
      const chibiRotation = -0.1 + Math.cos(time * 7.6) * 0.06;
      ctx.save();
      // 与游戏内 SVG 竹蜻蜓一致：扁平旋转圆盘、黄色轴心与棕色手柄，跟随头部旋转
      ctx.translate(chibiX, feetY);
      ctx.rotate(chibiRotation);
      ctx.translate(0, -metrics.height);
      ctx.fillStyle = '#9c7358';
      roundedRect(ctx, -1.5, -11, 3, 14, 1.5);
      ctx.fill();
      const rotorGradient = ctx.createLinearGradient(-20, -14, 20, -14);
      rotorGradient.addColorStop(0, 'rgba(122,213,200,0.72)');
      rotorGradient.addColorStop(0.5, 'rgba(214,252,246,0.92)');
      rotorGradient.addColorStop(1, 'rgba(122,213,200,0.72)');
      ctx.fillStyle = rotorGradient;
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, -14, 20, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath();
      ctx.ellipse(0, -14, 7.2, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.72)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-10.5, -14);
      ctx.quadraticCurveTo(0, -18.2, 10.5, -14);
      ctx.stroke();
      ctx.fillStyle = '#ffd76a';
      ctx.strokeStyle = '#c98f2e';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(0, -11, 2.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      drawChibi(ctx, {
        x: chibiX,
        y: feetY,
        scale: chibiScale,
        character: airi,
        expression: flapping ? 'fly' : 'normal',
        pose: flapping ? 'fly' : 'idle',
        facing: -1,
        rotation: chibiRotation,
        time,
      });
    } else if (gameId === 'chibidino') {
      const chibiScale = 1.05;
      const metrics = chibiMetrics(chibiScale);
      const chibiX = width * 0.26;
      const speed = 155;
      const spacing = 236;
      const dist = Math.max(0, time) * speed;
      const groundFeet = groundY - 4;
      const palette = OBSTACLE_COLORS;
      const baseId = Math.floor((dist - chibiX) / spacing);
      let jumpNorm = 0;
      for (let offset = -1; offset <= 5; offset += 1) {
        const id = baseId + offset;
        const x = chibiX + id * spacing - dist;
        if (x < -100 || x > width + 100) continue;
        const overhead = ((id % 4) + 4) % 4 === 1;
        const size = overhead ? 42 + (Math.abs(id * 7) % 8) : 42 + (Math.abs(id * 11) % 12);
        const color = palette[((id % palette.length) + palette.length) % palette.length];
        if (overhead) {
          const y = groundY - 140 - (Math.abs(id * 5) % 3) * 6;
          drawObstacleShape(ctx, 5, x - size / 2, y, size, size, color);
        } else {
          drawObstacleShape(ctx, 1, x - size / 2, groundY - size - 2, size, size, color);
          const dx = x - chibiX;
          const jumpDur = 0.68;
          const jumpPhase = jumpDur / 2 - dx / speed;
          if (jumpPhase > 0 && jumpPhase < jumpDur) {
            const candidate = 4 * (jumpPhase / jumpDur) * (1 - jumpPhase / jumpDur);
            if (candidate > jumpNorm) jumpNorm = candidate;
          }
        }
      }
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.26)';
      for (let i = 0; i < 8; i += 1) {
        const x = ((i * 97 - dist * 0.78) % (width + 48) + width + 48) % (width + 48) - 24;
        ctx.fillRect(x, groundY + 12 + (i % 3) * 7, 18, 2.5);
      }
      ctx.restore();
      const feetY = groundFeet - jumpNorm * 88;
      const jumping = jumpNorm > 0.06;
      ctx.save();
      ctx.globalAlpha = 0.2 * (1 - jumpNorm * 0.5);
      ctx.fillStyle = '#2b1e28';
      ctx.beginPath();
      ctx.ellipse(
        chibiX,
        groundY - 2,
        metrics.bodyHalfWidth * (1 - jumpNorm * 0.2),
        6 * chibiScale,
        0,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.restore();
      drawChibi(ctx, {
        x: chibiX,
        y: feetY,
        scale: chibiScale,
        character: airi,
        expression: jumping ? 'jump' : 'happy',
        pose: jumping ? 'jump' : 'run',
        facing: -1,
        rotation: jumping ? -0.08 : 0,
        time,
      });
    } else {
      const count = 4;
      const layerGap = 60;
      const wobble = Math.sin(time * 2.1) * 0.03;
      for (let i = 0; i < count; i += 1) {
        drawChibi(ctx, {
          x: width * 0.5 + Math.sin(time * 1.2 + i) * 8,
          y: groundY - 6 - i * layerGap,
          scale: 0.95,
          character: airi,
          costumeIndex: i,
          expression: 'happy',
          rotation: wobble * (i - 1),
          pose: 'idle',
          time,
        });
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(28, groundY - 6 - count * layerGap);
      ctx.lineTo(width - 28, groundY - 6 - count * layerGap);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function profileFromChibi(chibi, characters) {
    const list = characters || state.characters;
    const ch =
      list.find((item) => item.id === Number(chibi?.characterId)) ||
      list.find((item) => item.id === 7) ||
      list[0] ||
      characterById(7);
    let index = ch.costumes.findIndex((costume) => costume.spine === chibi?.spine);
    if (index < 0) index = 0;
    const costume = ch.costumes[index] || ch.costumes[0] || { spine: '', costume: '校服' };
    return { character: ch, costume, costumeIndex: index, spine: costume.spine, chibi };
  }

  function drawCharacterThumb(canvas, character, costumeIndex = 0) {
    if (!canvas) return;
    canvas.width = 112;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawChibi(ctx, {
      x: canvas.width / 2,
      y: canvas.height - 8,
      scale: 1.55,
      character,
      costumeIndex,
      expression: 'happy',
      pose: 'idle',
      showShadow: false,
    });
  }

  async function ensureChibiForGame() {
    if (!FA.auth?.getUser?.()) {
      FA.auth?.requireUser?.('登录后才能选择小人并保存排行榜成绩');
      return null;
    }
    const characters = await loadCharacters();
    try {
      const data = await FA.api.get('/api/chibi/me');
      if (data?.chibi) return profileFromChibi(data.chibi, characters);
    } catch {
      /* 没有小人时继续弹出选择弹窗 */
    }
    return openChibiPicker(characters);
  }

  async function pickGameChibi() {
    if (FA.chibi?.pickCharacter) {
      const chibi = await FA.chibi.pickCharacter();
      if (!chibi) return null;
      const characters = await loadCharacters();
      return profileFromChibi(chibi, characters);
    }
    const characters = await loadCharacters();
    return openChibiPicker(characters);
  }

  async function changeGameChibi(animations = []) {
    const nextProfile = await pickGameChibi();
    if (!nextProfile) return null;
    await preloadProfileSprites(nextProfile, animations);
    const info = $('#chibiInfo');
    if (info) {
      info.textContent = `${nextProfile.character.name} · ${nextProfile.costume?.costume || '校服'}`;
    }
    return nextProfile;
  }

  function openChibiPicker(characters) {
    return new Promise((resolve) => {
      const existing = document.getElementById('playgroundChibiDialog');
      if (existing) existing.remove();
      const dialog = document.createElement('dialog');
      dialog.className = 'dialog playground-chibi-dialog';
      dialog.id = 'playgroundChibiDialog';
      dialog.setAttribute('aria-labelledby', 'playgroundChibiTitle');
      const body = el('div', 'dialog-body');
      const head = el('header', 'dialog-head');
      const title = el('h2', '', '选择你的小人');
      title.id = 'playgroundChibiTitle';
      const closeBtn = el('button', 'dialog-close', '×');
      closeBtn.type = 'button';
      closeBtn.setAttribute('aria-label', '关闭');
      head.append(title, closeBtn);
      body.appendChild(head);
      body.appendChild(
        el('p', 'confirm-message', '你还没有领养小人，先选择一个一起开始游戏吧'),
      );
      let selectedId =
        characters.find((item) => item.id === 7)?.id || characters[0]?.id || 7;
      let selectedSpine = '';
      const grid = el('div', 'playground-chibi-grid');
      const buttons = new Map();
      characters.forEach((character) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'playground-chibi-choice';
        const canvas = document.createElement('canvas');
        drawCharacterThumb(canvas, character, 0);
        button.append(canvas, el('strong', '', character.name));
        button.addEventListener('click', () => selectCharacter(character.id));
        buttons.set(character.id, button);
        grid.appendChild(button);
      });
      body.appendChild(grid);
      const preview = el('div', 'playground-chibi-preview');
      const previewCanvas = document.createElement('canvas');
      previewCanvas.width = 176;
      previewCanvas.height = 196;
      const previewText = el('div');
      preview.append(previewCanvas, previewText);
      body.appendChild(preview);
      const costumes = el('div', 'playground-chibi-costumes');
      body.appendChild(costumes);
      const note = el('p', 'playground-chibi-note-box');
      note.appendChild(document.createTextNode('选择小人后小人会自动领养到世界小屋，若要更改角色，请前往 '));
      const worldLink = document.createElement('a');
      worldLink.href = worldUrl('/mychibi');
      worldLink.textContent = '世界小屋';
      note.appendChild(worldLink);
      note.appendChild(document.createTextNode(' 更改角色'));
      body.appendChild(note);
      const error = el('p', 'form-error');
      error.hidden = true;
      body.appendChild(error);
      const actions = el('div', 'dialog-actions');
      const cancel = el('button', 'btn btn-ghost', '返回小游戏');
      cancel.type = 'button';
      const confirm = el('button', 'btn btn-primary', '确认并开始');
      confirm.type = 'button';
      actions.append(cancel, confirm);
      body.appendChild(actions);
      dialog.appendChild(body);
      document.body.appendChild(dialog);

      const currentCharacter = () =>
        characters.find((item) => item.id === selectedId) || characters[0];

      function renderPreview() {
        const character = currentCharacter();
        if (!character) return;
        const index = Math.max(
          0,
          character.costumes.findIndex((costume) => costume.spine === selectedSpine),
        );
        const ctx = previewCanvas.getContext('2d');
        ctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);
        drawChibi(ctx, {
          x: previewCanvas.width / 2,
          y: previewCanvas.height - 10,
          scale: 2.1,
          character,
          costumeIndex: index,
          expression: 'happy',
          pose: 'idle',
          showShadow: true,
        });
        previewText.textContent = `${character.name} · ${character.costumes[index]?.costume || '校服'}`;
        [...buttons.entries()].forEach(([id, button]) => {
          button.classList.toggle('is-selected', id === selectedId);
        });
        [...costumes.children].forEach((button) => {
          button.classList.toggle('is-selected', button.dataset.spine === selectedSpine);
        });
      }

      function renderCostumes() {
        const character = currentCharacter();
        if (!character) return;
        costumes.textContent = '';
        character.costumes.forEach((costume, index) => {
          if (!selectedSpine && index === 0) selectedSpine = costume.spine;
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'playground-chibi-costume';
          button.dataset.spine = costume.spine;
          button.textContent = costume.costume;
          button.addEventListener('click', () => {
            selectedSpine = costume.spine;
            renderPreview();
          });
          costumes.appendChild(button);
        });
        renderPreview();
      }

      function selectCharacter(id) {
        selectedId = id;
        const character = currentCharacter();
        selectedSpine = character?.costumes?.[0]?.spine || '';
        renderCostumes();
      }

      const finish = (value) => {
        if (dialog.open && typeof dialog.close === 'function') dialog.close();
        dialog.remove();
        resolve(value);
      };

      closeBtn.addEventListener('click', () => finish(null));
      cancel.addEventListener('click', () => finish(null));
      dialog.addEventListener('cancel', (event) => {
        event.preventDefault();
        finish(null);
      });
      confirm.addEventListener('click', async () => {
        const character = currentCharacter();
        if (!character) return;
        error.hidden = true;
        confirm.disabled = true;
        confirm.textContent = '领养中…';
        try {
          const data = await FA.api.post('/api/chibi/adopt', {
            characterId: character.id,
            spine: selectedSpine || character.costumes[0]?.spine || '',
          });
          finish(profileFromChibi(data?.chibi || null, characters));
        } catch (err) {
          error.textContent = err.message || '小人领养失败，请稍后再试';
          error.hidden = false;
          confirm.disabled = false;
          confirm.textContent = '确认并开始';
        }
      });

      selectCharacter(selectedId);
      openDialog(dialog);
    });
  }

  function localBestKey(game, difficulty) {
    return `fanairi:playground:${game}:${difficulty}`;
  }

  function getLocalBest(game, difficulty) {
    try {
      const value = Number(window.localStorage.getItem(localBestKey(game, difficulty)));
      return Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
    } catch {
      return 0;
    }
  }

  function setLocalBest(game, difficulty, score) {
    const value = Math.floor(Number(score) || 0);
    if (value <= getLocalBest(game, difficulty)) return;
    try {
      window.localStorage.setItem(localBestKey(game, difficulty), String(value));
    } catch {
      /* 忽略存储失败 */
    }
  }

  async function loadScores(force = false) {
    if (!force && state.scoresPromise) return state.scoresPromise;
    state.scoresPromise = FA.api
      .get('/api/playground/scores')
      .then((data) => {
        state.scores = data || { boards: {}, me: {}, games: {} };
        return state.scores;
      })
      .catch((error) => {
        state.scoresPromise = null;
        throw error;
      });
    return state.scoresPromise;
  }

  async function bestFor(game, difficulty) {
    let remote = 0;
    try {
      const data = await loadScores();
      const record = data.me?.[game]?.[difficulty]?.best;
      if (Number.isFinite(Number(record))) remote = Number(record);
    } catch {
      remote = 0;
    }
    return Math.max(remote, getLocalBest(game, difficulty));
  }

  async function submitScore(game, difficulty, score) {
    const value = Math.floor(Number(score) || 0);
    setLocalBest(game, difficulty, value);
    try {
      const result = await FA.api.post('/api/playground/scores', { game, difficulty, score: value });
      await loadScores(true).catch(() => {});
      return result;
    } catch (error) {
      return { error: error.message || '成绩保存失败', best: getLocalBest(game, difficulty), improved: false };
    }
  }

  function rankRowNode(row, gameId, { pin = false } = {}) {
    const game = GAMES[gameId] || GAMES.chibijump;
    const node = el(
      'div',
      `playground-rank-row${row.rank && row.rank <= 3 ? ' is-top' : ''}${row.mine ? ' is-mine' : ''}`,
    );
    node.appendChild(el('span', 'playground-rank-no', row.rank ? String(row.rank) : '—'));
    const user = row.user || {
      id: row.userId,
      displayName: row.displayName || '已注销用户',
      username: 'unknown',
      avatarColor: '#99EEDD',
    };
    node.appendChild(avatar(user, 'avatar-sm', { hover: !pin || Boolean(user.id) }));
    const player = el('div', 'playground-rank-player');
    player.appendChild(el('span', 'playground-rank-name', user.displayName || '匿名'));
    node.appendChild(player);
    const score = el('span', 'playground-rank-score', row.best == null ? '未上榜' : String(row.best));
    if (row.best != null) score.appendChild(el('small', '', game.scoreUnit));
    node.appendChild(score);
    return node;
  }

  async function openLeaderboardDialog(gameId) {
    const game = GAMES[gameId] || GAMES.chibijump;
    const existing = document.getElementById('playgroundRankDialog');
    if (existing) existing.remove();
    const dialog = document.createElement('dialog');
    dialog.className = 'dialog playground-rank-dialog';
    dialog.id = 'playgroundRankDialog';
    dialog.setAttribute('aria-labelledby', 'playgroundRankTitle');
    const body = el('div', 'dialog-body');
    const head = el('header', 'dialog-head');
    const title = el('h2', '', `${game.name} · 排行榜`);
    title.id = 'playgroundRankTitle';
    const closeBtn = el('button', 'dialog-close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', '关闭');
    head.append(title, closeBtn);
    body.appendChild(head);
    const tabs = el('div', 'playground-rank-tabs');
    const list = el('div', 'playground-rank-list');
    const pin = el('div', 'playground-rank-pin');
    body.append(tabs, list, pin);
    dialog.appendChild(body);
    document.body.appendChild(dialog);
    closeBtn.addEventListener('click', () => closeDialog(dialog));
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) closeDialog(dialog);
    });

    let scores;
    try {
      scores = await loadScores(true);
    } catch (error) {
      tabs.hidden = true;
      list.appendChild(el('div', 'playground-rank-empty', error.message || '排行榜加载失败，请稍后再试'));
      pin.hidden = true;
      openDialog(dialog);
      return;
    }

    const difficulties =
      scores.games?.[gameId]?.difficulties?.length
        ? scores.games[gameId].difficulties
        : game.difficulties;
    let active = difficulties.some((item) => item.id === game.difficulty)
      ? game.difficulty
      : difficulties[0]?.id || 'normal';

    const render = () => {
      tabs.textContent = '';
      if (difficulties.length > 1) {
        difficulties.forEach((difficulty) => {
          const tab = el(
            'button',
            `playground-rank-tab${difficulty.id === active ? ' is-active' : ''}`,
            difficulty.label,
          );
          tab.type = 'button';
          tab.addEventListener('click', () => {
            active = difficulty.id;
            render();
          });
          tabs.appendChild(tab);
        });
      } else {
        tabs.hidden = true;
      }
      const board = scores.boards?.[gameId]?.[active] || [];
      list.textContent = '';
      if (!board.length) {
        list.appendChild(el('div', 'playground-rank-empty', '这个难度还没有玩家上榜，快来抢第一吧！'));
      } else {
        board.slice(0, 100).forEach((row) => list.appendChild(rankRowNode(row, gameId)));
      }
      pin.textContent = '';
      const viewer = FA.auth?.getUser?.();
      if (!viewer) {
        pin.appendChild(el('p', 'playground-rank-pin-note', '登录后可以查看自己的排名并保存成绩'));
        return;
      }
      const mine = board.find((row) => row.mine) || null;
      pin.appendChild(
        mine
          ? rankRowNode(mine, gameId, { pin: true })
          : rankRowNode({ rank: null, userId: viewer.id, user: viewer, best: null, mine: true }, gameId, {
              pin: true,
            }),
      );
      pin.appendChild(el('p', 'playground-rank-pin-note', '当前账号排名'));
    };

    render();
    openDialog(dialog);
  }

  function mountGamePreview(canvas, gameId, atmosphere) {
    if (!canvas) return () => {};
    const ctx = canvas.getContext('2d');
    const game = GAMES[gameId] || GAMES.chibijump;
    const atmo = atmosphere || game.previewAtmosphere;
    const width = 640;
    const height = 344;
    canvas.width = width;
    canvas.height = height;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let stopped = false;
    const start = performance.now();
    const draw = (time) => {
      ctx.clearRect(0, 0, width, height);
      drawPreviewFrame(ctx, width, height, gameId, atmo, time);
    };
    if (reduceMotion) {
      draw(0.8);
      return () => {};
    }
    const frame = (now) => {
      if (stopped) return;
      draw((now - start) / 1000);
      raf = window.requestAnimationFrame(frame);
    };
    raf = window.requestAnimationFrame(frame);
    const stop = () => {
      stopped = true;
      window.cancelAnimationFrame(raf);
    };
    canvas.dataset.previewGame = gameId;
    canvas._playgroundPreviewStop = stop;
    return stop;
  }

  function fitGameCanvas(canvas, stage, options = {}) {
    const cssWidth = Math.max(1, stage?.clientWidth || canvas.clientWidth || 960);
    const cssHeight = Math.max(1, stage?.clientHeight || canvas.clientHeight || 540);
    const minWidth = Math.max(0, Number(options.minWidth) || 0);
    // 逻辑宽度大于渲染容器宽度时，整体画面会按比例缩小，从而在移动设备上显示更多内容
    const width = Math.max(cssWidth, minWidth);
    const scale = cssWidth / width;
    const height = cssHeight / Math.max(0.0001, scale);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pixelWidth = Math.round(cssWidth * dpr);
    const pixelHeight = Math.round(cssHeight * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    return { ctx, width, height, dpr, scale };
  }

  function attachLeaveGuard(isRunning) {
    const clickHandler = async (event) => {
      if (!isRunning()) return;
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest?.('a[href]');
      if (!link || link.hasAttribute('download') || link.dataset.spa === 'false') return;
      if (link.target && link.target !== '_self') return;
      const href = link.getAttribute('href');
      if (!href || href.startsWith('#')) return;
      let url;
      try {
        url = new URL(link.href, window.location.href);
      } catch {
        return;
      }
      if (
        url.origin === window.location.origin &&
        url.pathname === window.location.pathname &&
        url.search === window.location.search
      ) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      const ok = await FA.ui.confirmAction({
        title: '游戏进行中',
        message: '当前游戏正在进行中，若切换其他页面，则游戏进度不会保存，是否继续？',
        okText: '继续离开',
        danger: false,
      });
      if (ok) window.location.href = url.href;
    };
    document.addEventListener('click', clickHandler, true);
    return () => {
      document.removeEventListener('click', clickHandler, true);
    };
  }

  function preloadProfileSprites(profile, animations = []) {
    const character = profile?.character;
    if (!character || !FA.chibi?.preloadGameSprites) return Promise.resolve([]);
    const costumes = Array.isArray(character.costumes) ? character.costumes : [];
    const spine =
      profile?.spine || costumes[profile?.costumeIndex || 0]?.spine || costumes[0]?.spine || '';
    if (!spine) return Promise.resolve([]);
    const costume = profile?.costume?.costume || costumes[profile?.costumeIndex || 0]?.costume || '';
    const single = FA.chibi
      .preloadGameSprites(
        animations.map((animation) => ({
          characterId: character.id,
          spine,
          costume,
          animation,
        })),
      )
      .catch(() => []);
    return single.then(async (results) => {
      if (animations.includes('walk') && FA.chibi?.preloadGameSpriteFrames) {
        await FA.chibi
          .preloadGameSpriteFrames([
            {
              characterId: character.id,
              spine,
              costume,
              animation: 'walk',
              frameCount: WALK_FRAME_COUNT,
            },
          ])
          .catch(() => []);
      }
      return results;
    });
  }

  function preloadSpriteList(list = []) {
    if (!FA.chibi?.preloadGameSprites) return Promise.resolve([]);
    return FA.chibi.preloadGameSprites(list).catch(() => []);
  }

  async function warmPreviewSprites() {
    const airi = characterById(7);
    if (!airi || !FA.chibi?.preloadGameSprites) return;
    const spine = airi.costumes?.[0]?.spine || '';
    const costume = airi.costumes?.[0]?.costume || '';
    await FA.chibi
      .preloadGameSprites(
        ['idle', 'surprise', 'walk'].map((animation) => ({
          characterId: 7,
          spine,
          costume,
          animation,
        })),
      )
      .catch(() => {});
    if (FA.chibi?.preloadGameSpriteFrames) {
      await FA.chibi
        .preloadGameSpriteFrames([
          {
            characterId: 7,
            spine,
            costume,
            animation: 'walk',
            frameCount: WALK_FRAME_COUNT,
          },
        ])
        .catch(() => {});
    }
  }

  async function boot() {
    if (FA.ui?.initNav) FA.ui.initNav();
    if (FA.ui?.initDialogs) FA.ui.initDialogs();
    if (FA.ui?.initFooter) FA.ui.initFooter();
    if (FA.auth?.init) {
      FA.auth.init();
      await FA.auth.refresh().catch(() => {});
    }
    if (FA.ui?.initReveal) FA.ui.initReveal();
    await loadCharacters().catch(() => {});
  }

  function ready() {
    if (!state.bootPromise) state.bootPromise = boot();
    return state.bootPromise;
  }

  FA.playground = {
    GAMES,
    GAME_ORDER,
    TIME_PHASES,
    WEATHER_LIST,
    OBSTACLE_COLORS,
    chibiMetrics,
    playgroundUrl,
    worldUrl,
    ready,
    loadCharacters,
    characterById,
    randomAtmosphere,
    drawGameBackground,
    drawChibi,
    roundedRect,
    drawObstacleShape,
    drawPreviewFrame,
    drawCharacterThumb,
    ensureChibiForGame,
    openChibiPicker,
    pickGameChibi,
    changeGameChibi,
    preloadProfileSprites,
    preloadSpriteList,
    warmPreviewSprites,
    loadScores,
    submitScore,
    bestFor,
    getLocalBest,
    setLocalBest,
    openLeaderboardDialog,
    rankRowNode,
    mountGamePreview,
    fitGameCanvas,
    attachLeaveGuard,
  };
})();
