(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, toast } = FA.ui;
  const P = FA.playground;
  const GAME_ID = 'chibijump';
  const DIFFICULTY = 'normal';
  const PLATFORM_GAP = 78;
  const BASE_BOARD_WIDTH = 112;
  const MIN_BOARD_WIDTH = 48;
  const BOARD_WIDTH_STEP = 2.2;
  const BASE_BOARD_SPEED = 1.3;
  const MAX_BOARD_SPEED = 4;
  const BOARD_SPEED_STEP = 0.055;
  let canvas;
  let stage;
  let ctx;
  let width = 960;
  let height = 540;
  let groundY = 443;
  let profile = null;
  let character = null;
  let atmosphere = P.randomAtmosphere();
  let best = 0;
  let state = null;
  let running = false;
  let ended = false;
  let visualTime = 0;
  let lastFrame = 0;
  let raf = 0;

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const lerp = (a, b, t) => a + (b - a) * t;
  const roundedRect = P.roundedRect || function localRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  };

  function makeButton(label, className, onClick) {
    const node = el('button', className, label);
    node.type = 'button';
    if (onClick) node.addEventListener('click', onClick);
    return node;
  }

  function showOverlay(title, text, actions = []) {
    const overlay = $('#gameOverlay');
    if (!overlay) return;
    const titleNode = $('#overlayTitle');
    const textNode = $('#overlayText');
    const actionNode = $('#overlayActions');
    if (titleNode) titleNode.textContent = title;
    if (textNode) textNode.textContent = text;
    if (actionNode) {
      actionNode.textContent = '';
      actions.forEach((action) => actionNode.appendChild(action));
    }
    overlay.hidden = false;
  }

  function hideOverlay() {
    const overlay = $('#gameOverlay');
    if (overlay) overlay.hidden = true;
  }

  function updateHud() {
    const scoreNode = $('#hudScore');
    const bestNode = $('#hudBest');
    const current = state?.score || 0;
    if (scoreNode) scoreNode.textContent = String(current);
    if (bestNode) bestNode.textContent = String(Math.max(best, current));
  }

  function randomBoardColor() {
    const shades = [-0.22, -0.08, 0.12, 0.28];
    const amount = shades[Math.floor(Math.random() * shades.length)];
    return typeof character?.color === 'string' ? shadeColor(character.color, amount) : '#FFAACC';
  }

  function shadeColor(hex, amount) {
    const value = String(hex || '#FFAACC').replace('#', '');
    const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value;
    const num = Number.parseInt(full, 16);
    if (!Number.isFinite(num)) return '#FFAACC';
    const clampByte = (v) => Math.max(0, Math.min(255, v));
    const r = clampByte((num >> 16) + amount * 255);
    const g = clampByte(((num >> 8) & 255) + amount * 255);
    const b = clampByte((num & 255) + amount * 255);
    return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
  }

  function platformConfigForLevel(level = 0) {
    const safeLevel = Math.max(0, Math.floor(Number(level) || 0));
    return {
      boardWidth: Math.max(MIN_BOARD_WIDTH, BASE_BOARD_WIDTH - safeLevel * BOARD_WIDTH_STEP),
      speed: Math.min(MAX_BOARD_SPEED, BASE_BOARD_SPEED + safeLevel * BOARD_SPEED_STEP),
      gap: PLATFORM_GAP,
    };
  }

  function makeNextPlatform(topWorldY, originX, level = state?.score || 0) {
    const config = platformConfigForLevel(level);
    const boardWidth = Math.max(MIN_BOARD_WIDTH, Math.min(width * 0.34, config.boardWidth));
    const range = Math.max(36, width * 0.22);
    const minX = boardWidth / 2 + 12;
    const maxX = Math.max(minX, width - boardWidth / 2 - 12);
    const available = Math.max(0, maxX - minX);
    // 板子轨迹收紧到可用区域内部，避免在左右边界被 clamp 卡住而出现刷分点
    const amplitude = Math.min(range, available / 2);
    const anchor = Number.isFinite(originX) ? clamp(originX, minX, maxX) : width / 2;
    const center = available > 0
      ? clamp(anchor + (Math.random() * 2 - 1) * amplitude * 0.5, minX + amplitude, maxX - amplitude)
      : width / 2;
    const left = clamp(center - amplitude, minX, maxX);
    const right = clamp(center + amplitude, minX, maxX);
    return {
      baseX: center,
      x: center,
      left,
      right,
      span: Math.max(0, right - left),
      worldY: topWorldY + config.gap,
      width: boardWidth,
      color: randomBoardColor(),
      phase: Math.random() * Math.PI * 2,
      // 三角波匀速往返，不在轨迹两端停留
      speed: config.speed * (0.82 + Math.random() * 0.32) * Math.max(64, width * 0.14),
      range: amplitude,
    };
  }

  function fitStage() {
    const fit = P.fitGameCanvas(canvas, stage);
    const oldWidth = width;
    const oldHeight = height;
    ctx = fit.ctx;
    width = fit.width;
    height = fit.height;
    if (state && oldWidth > 1 && oldHeight > 1 && (oldWidth !== width || oldHeight !== height)) {
      const sx = width / oldWidth;
      const sy = height / oldHeight;
      state.platforms.forEach((platform) => {
        platform.x *= sx;
        platform.width *= sx;
        platform.worldY *= sy;
        platform.range *= sx;
        platform.baseX *= sx;
        if ('left' in platform) platform.left *= sx;
        if ('right' in platform) platform.right *= sx;
        if ('span' in platform) platform.span *= sx;
        if ('speed' in platform) platform.speed *= sx;
      });
      if (state.next) {
        state.next.x *= sx;
        state.next.baseX *= sx;
        state.next.width *= sx;
        state.next.range *= sx;
        state.next.worldY *= sy;
        if ('left' in state.next) state.next.left *= sx;
        if ('right' in state.next) state.next.right *= sx;
        if ('span' in state.next) state.next.span *= sx;
        if ('speed' in state.next) state.next.speed *= sx;
      }
      state.player.x *= sx;
      state.player.worldY *= sy;
      state.camera *= sy;
      state.targetCamera *= sy;
      state.startRecordWorldY *= sy;
    }
  }

  async function loadBestScore() {
    best = await P.bestFor(GAME_ID, DIFFICULTY);
  }

  function createState() {
    const config = platformConfigForLevel(0);
    const baseWidth = Math.max(120, Math.min(width * 0.42, BASE_BOARD_WIDTH * 1.5));
    const startRecord = best || 0;
    state = {
      platforms: [
        {
          x: width / 2,
          baseX: width / 2,
          worldY: 0,
          width: baseWidth,
          color: randomBoardColor(),
          range: 0,
          phase: 0,
          speed: 0,
        },
      ],
      next: makeNextPlatform(0, width / 2, 0),
      player: {
        x: width / 2,
        worldY: 0,
        jumping: false,
        jumpT: 0,
        fromWorldY: 0,
        toWorldY: 0,
        falling: false,
        fallTime: 0,
        happyTimer: 0,
        rotation: 0,
      },
      camera: 0,
      targetCamera: 0,
      score: 0,
      startRecord,
      startRecordWorldY: startRecord * config.gap,
      recordNotified: false,
      jumpDuration: 0.36,
    };
    updateHud();
  }

  function resizeStage() {
    fitStage();
    if (!state) return;
    groundY = Math.round(height * 0.82);
    const top = state.platforms[state.platforms.length - 1];
    state.targetCamera = Math.max(0, top.worldY - height * 0.26);
  }

  function startGame() {
    ended = false;
    running = true;
    document.activeElement?.blur?.();
    atmosphere = P.randomAtmosphere();
    createState();
    hideOverlay();
  }

  function jump() {
    if (!running || !state || state.player.jumping || state.player.falling) return;
    const player = state.player;
    player.jumping = true;
    player.jumpT = 0;
    player.fromWorldY = player.worldY;
    player.toWorldY = state.next.worldY;
    player.happyTimer = 0;
  }

  function notifyRecord(score) {
    if (!state || state.recordNotified) return;
    if (state.startRecord > 0 && score > state.startRecord) {
      state.recordNotified = true;
      toast(`新纪录！已经超越最高记录 ${state.startRecord} 层啦！`, 'success', 2400);
    }
  }

  function resolveLanding() {
    const player = state.player;
    const next = state.next;
    const metrics = P.chibiMetrics(clamp(height / 560, 0.82, 1));
    const hit = Math.abs(next.x - player.x) <= next.width / 2 + metrics.footHalfWidth;
    if (hit) {
      // 保持小人脚底真实接触板子的横向位置，不再自动吸附到板子中央
      state.platforms.push({ ...next });
      player.worldY = next.worldY;
      player.jumping = false;
      player.jumpT = 0;
      player.happyTimer = 0.45;
      state.score = state.platforms.length - 1;
      state.next = makeNextPlatform(next.worldY, player.x, state.score);
      const target = Math.max(0, next.worldY - height * 0.26);
      state.targetCamera = target;
      updateHud();
      notifyRecord(state.score);
      return;
    }
    player.jumping = false;
    player.falling = true;
    player.fallTime = 0;
    player.rotation = 0.2;
  }

  function endGame() {
    if (ended) return;
    ended = true;
    running = false;
    const score = state?.score || 0;
    const previous = best || 0;
    const improved = score > previous;
    if (improved) best = score;
    if (score > (state?.startRecord || 0) && !state?.recordNotified) {
      state.recordNotified = true;
      toast(`新纪录！${score} 层！`, 'success', 2400);
    }
    updateHud();
    if (score > 0) {
      P.submitScore(GAME_ID, DIFFICULTY, score).then((result) => {
        if (result?.rank) toast(`排行榜已更新：第 ${result.rank} 名`, 'info', 2200);
      });
    }
    const bestScore = best || score;
    const actions = [
      makeButton('再玩一次', 'btn btn-primary', () => startGame()),
      makeButton('排行榜', 'btn btn-ghost', () => P.openLeaderboardDialog(GAME_ID)),
      (() => {
        const link = el('a', 'btn btn-ghost', '返回小游戏');
        link.href = P.playgroundUrl('/');
        return link;
      })(),
    ];
    showOverlay(
      improved ? '新纪录！' : '游戏结束',
      `本次叠了 ${score} 层，最高记录 ${bestScore} 层`,
      actions,
    );
  }

  function update(dt) {
    if (!state) return;
    const next = state.next;
    if (next) {
      if (next.span > 0.5 && next.speed > 0) {
        const cycle = next.span * 2;
        const offset =
          (((visualTime * next.speed + next.phase) % cycle) + cycle) % cycle;
        const progress = offset <= next.span ? offset : cycle - offset;
        next.x = next.left + progress;
      } else {
        next.x = (next.left + next.right) / 2;
      }
    }
    const player = state.player;
    if (player.jumping) {
      player.jumpT += dt;
      const progress = Math.min(1, player.jumpT / state.jumpDuration);
      const eased = 1 - Math.pow(1 - progress, 3);
      player.worldY = lerp(player.fromWorldY, player.toWorldY, eased);
      player.rotation = Math.sin(progress * Math.PI) * 0.12;
      if (progress >= 1) resolveLanding();
    } else if (player.falling) {
      player.fallTime += dt;
      player.worldY -= dt * 190;
      player.rotation += dt * 4;
      if (player.fallTime > 0.75) endGame();
    } else {
      player.rotation *= Math.max(0, 1 - dt * 8);
    }
    if (player.happyTimer > 0) player.happyTimer = Math.max(0, player.happyTimer - dt);
    const top = state.platforms[state.platforms.length - 1];
    state.targetCamera = Math.max(0, top.worldY - height * 0.26);
    state.camera = lerp(state.camera, state.targetCamera, clamp(dt * 7, 0, 1));
  }

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    const gy = P.drawGameBackground(ctx, width, height, atmosphere, visualTime, {
      groundRatio: 0.82,
    });
    groundY = gy;
    if (!state) {
      const airi = P.characterById(7);
      P.drawChibi(ctx, {
        x: width / 2,
        y: groundY - 8,
        scale: clamp(height / 560, 0.82, 1),
        character: airi,
        expression: 'happy',
        pose: 'idle',
        time: visualTime,
      });
      return;
    }
    const toScreenY = (worldY) => groundY - (worldY - state.camera);
    const chibiScale = clamp(height / 560, 0.82, 1);

    if (state.startRecord > 0) {
      const recordY = toScreenY(state.startRecordWorldY);
      if (recordY > 8 && recordY < groundY - 4) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 2;
        ctx.setLineDash([9, 8]);
        ctx.beginPath();
        ctx.moveTo(16, recordY);
        ctx.lineTo(width - 16, recordY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(58,43,54,0.55)';
        roundedRect(ctx, width - 158, recordY - 28, 142, 22, 11);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`最高记录 ${state.startRecord} 层`, width - 87, recordY - 13);
        ctx.restore();
      }
    }

    state.platforms.forEach((platform, index) => {
      const screenY = toScreenY(platform.worldY);
      if (screenY < -40 || screenY > height + 40) return;
      ctx.save();
      roundedRect(ctx, platform.x - platform.width / 2, screenY, platform.width, 14, 7);
      ctx.fillStyle = platform.color;
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.34)';
      roundedRect(ctx, platform.x - platform.width / 2 + 6, screenY + 2, platform.width - 12, 3.5, 2);
      ctx.fill();
      if (index === state.platforms.length - 1) {
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 1.5;
        roundedRect(ctx, platform.x - platform.width / 2, screenY, platform.width, 14, 7);
        ctx.stroke();
      }
      ctx.restore();
    });

    if (state.next) {
      const next = state.next;
      const screenY = toScreenY(next.worldY);
      if (screenY > -40 && screenY < height + 40) {
        ctx.save();
        ctx.globalAlpha = 0.92;
        roundedRect(ctx, next.x - next.width / 2, screenY, next.width, 14, 7);
        ctx.fillStyle = next.color;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        roundedRect(ctx, next.x - next.width / 2 - 3, screenY - 3, next.width + 6, 20, 9);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
      if (screenY > 60 && screenY < height) {
        ctx.save();
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.beginPath();
        ctx.moveTo(next.x, screenY - 12);
        ctx.lineTo(next.x - 6, screenY - 22);
        ctx.lineTo(next.x + 6, screenY - 22);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    const player = state.player;
    const feetY = toScreenY(player.worldY);
    let expression = 'normal';
    let pose = 'idle';
    if (player.falling) expression = 'dizzy';
    else if (player.jumping) {
      expression = 'jump';
      pose = 'jump';
    } else if (player.happyTimer > 0) expression = 'happy';
    P.drawChibi(ctx, {
      x: player.x,
      y: feetY,
      scale: chibiScale,
      character,
      costumeIndex: profile?.costumeIndex || 0,
      expression,
      pose,
      rotation: player.rotation,
      time: visualTime,
      showShadow: false,
    });
  }

  function loop(now) {
    if (!lastFrame) lastFrame = now;
    const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    visualTime += dt;
    if (state) {
      if (running) update(dt);
      else state.camera = lerp(state.camera, state.targetCamera, clamp(dt * 6, 0, 1));
    }
    draw();
    raf = window.requestAnimationFrame(loop);
  }

  async function init() {
    canvas = $('#gameCanvas');
    stage = $('#gameStage');
    if (!canvas || !stage) return;
    await P.ready();
    profile = await P.ensureChibiForGame();
    if (!profile) {
      if (!FA.auth?.getUser?.()) return;
      window.location.href = P.playgroundUrl('/');
      return;
    }
    character = profile.character;
    const info = $('#chibiInfo');
    if (info) info.textContent = `${character.name} · ${profile.costume?.costume || '校服'}`;
    await P.preloadProfileSprites(profile, ['idle', 'surprise', 'sad']);
    await loadBestScore();
    fitStage();
    groundY = Math.round(height * 0.82);
    createState();
    updateHud();
    P.attachLeaveGuard(() => running);
    stage.addEventListener('pointerdown', (event) => {
      if (!running) return;
      event.preventDefault();
      jump();
    });
    window.addEventListener('keydown', (event) => {
      if (event.code !== 'Space' && event.key !== ' ') return;
      if (event.repeat) return;
      if (event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (!running) return;
      event.preventDefault();
      jump();
    });
    window.addEventListener('resize', resizeStage);
    $('#restartBtn')?.addEventListener('click', () => {
      startGame();
    });
    $('#rankBtn')?.addEventListener('click', () => P.openLeaderboardDialog(GAME_ID));
    document.querySelector('[data-game-change-chibi]')?.addEventListener('click', async () => {
      const next = await P.changeGameChibi(['idle', 'surprise', 'sad']);
      if (!next) return;
      profile = next;
      character = next.character;
    });
    showOverlay(
      '准备开始',
      '点击开始，然后点击游戏区域或按空格，让小人跳到移动的板子上吧！平台会随高度变窄并加速。',
      [
        makeButton('开始游戏', 'btn btn-primary', () => startGame()),
        makeButton('排行榜', 'btn btn-ghost', () => P.openLeaderboardDialog(GAME_ID)),
      ],
    );
    raf = window.requestAnimationFrame(loop);
  }

  P.ready()
    .then(init)
    .catch((error) => {
      console.error('[chibijump] init failed', error);
      showOverlay('加载失败', error.message || '游戏加载失败，请刷新重试', []);
    });
})();