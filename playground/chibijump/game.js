(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, toast, openDialog, closeDialog } = FA.ui;
  const P = FA.playground;
  const GAME_ID = 'chibijump';
  const GAME = P.GAMES[GAME_ID];
  const DIFF_CONFIG = {
    easy: { boardWidth: 132, speed: 0.9, gap: 78 },
    normal: { boardWidth: 104, speed: 1.35, gap: 78 },
    hard: { boardWidth: 78, speed: 1.85, gap: 82 },
  };
  let canvas;
  let stage;
  let ctx;
  let width = 960;
  let height = 540;
  let groundY = 443;
  let profile = null;
  let character = null;
  let atmosphere = P.randomAtmosphere();
  let difficultyId = 'normal';
  let bestByDifficulty = { easy: 0, normal: 0, hard: 0 };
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
    const diffNode = $('#hudDifficulty');
    const current = state?.score || 0;
    const best = Math.max(bestByDifficulty[difficultyId] || 0, current);
    if (scoreNode) scoreNode.textContent = String(current);
    if (bestNode) bestNode.textContent = String(best);
    if (diffNode) {
      const diff = GAME.difficulties.find((item) => item.id === difficultyId);
      diffNode.textContent = `难度：${diff?.label || '普通'}`;
    }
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

  function openDifficultyDialog() {
    return new Promise((resolve) => {
      const existing = document.getElementById('chibiJumpDifficultyDialog');
      if (existing) existing.remove();
      const dialog = document.createElement('dialog');
      dialog.className = 'dialog dialog-sm';
      dialog.id = 'chibiJumpDifficultyDialog';
      dialog.setAttribute('aria-labelledby', 'chibiJumpDifficultyTitle');
      const body = el('div', 'dialog-body');
      const head = el('header', 'dialog-head');
      const title = el('h2', '', '选择难度');
      title.id = 'chibiJumpDifficultyTitle';
      const closeBtn = el('button', 'dialog-close', '×');
      closeBtn.type = 'button';
      closeBtn.setAttribute('aria-label', '关闭');
      head.append(title, closeBtn);
      body.appendChild(head);
      body.appendChild(el('p', 'confirm-message', '难度会影响板子的大小和移动速度，选择一个开始挑战吧'));
      const actionWrap = el('div', 'playground-side-actions');
      const finish = (value) => {
        if (dialog.open && typeof dialog.close === 'function') dialog.close();
        dialog.remove();
        resolve(value);
      };
      GAME.difficulties.forEach((difficulty) => {
        actionWrap.appendChild(
          makeButton(`${difficulty.label} · ${difficulty.note}`, 'btn btn-ghost', () =>
            finish(difficulty.id),
          ),
        );
      });
      body.appendChild(actionWrap);
      const actions = el('div', 'dialog-actions');
      actions.appendChild(makeButton('取消', 'btn btn-ghost', () => finish(null)));
      body.appendChild(actions);
      dialog.appendChild(body);
      closeBtn.addEventListener('click', () => finish(null));
      dialog.addEventListener('cancel', (event) => {
        event.preventDefault();
        finish(null);
      });
      document.body.appendChild(dialog);
      openDialog(dialog);
    });
  }

  function makeNextPlatform(topWorldY, originX) {
    const config = DIFF_CONFIG[difficultyId] || DIFF_CONFIG.normal;
    const boardWidth = Math.max(54, Math.min(width * 0.34, config.boardWidth));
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

  async function loadBestScores() {
    const entries = await Promise.all(
      GAME.difficulties.map(async (difficulty) => [
        difficulty.id,
        await P.bestFor(GAME_ID, difficulty.id),
      ]),
    );
    bestByDifficulty = Object.fromEntries(entries);
  }

  function createState() {
    const config = DIFF_CONFIG[difficultyId] || DIFF_CONFIG.normal;
    const baseWidth = Math.max(120, Math.min(width * 0.42, config.boardWidth * 1.5));
    const startRecord = bestByDifficulty[difficultyId] || 0;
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
      next: makeNextPlatform(0, width / 2),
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

  function startGame(id) {
    if (id) difficultyId = id;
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
      state.next = makeNextPlatform(next.worldY, player.x);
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
    const previous = bestByDifficulty[difficultyId] || 0;
    const improved = score > previous;
    if (improved) bestByDifficulty[difficultyId] = score;
    if (score > (state?.startRecord || 0) && !state?.recordNotified) {
      state.recordNotified = true;
      toast(`新纪录！${score} 层！`, 'success', 2400);
    }
    updateHud();
    if (score > 0) {
      P.submitScore(GAME_ID, difficultyId, score).then((result) => {
        if (result?.rank) toast(`排行榜已更新：第 ${result.rank} 名`, 'info', 2200);
      });
    }
    const best = bestByDifficulty[difficultyId] || score;
    const actions = [
      makeButton('再玩一次', 'btn btn-primary', () => startGame(difficultyId)),
      makeButton('切换难度', 'btn btn-ghost', () => chooseDifficulty()),
      makeButton('排行榜', 'btn btn-ghost', () => P.openLeaderboardDialog(GAME_ID)),
      (() => {
        const link = el('a', 'btn btn-ghost', '返回小游戏');
        link.href = P.playgroundUrl('/');
        return link;
      })(),
    ];
    showOverlay(
      improved ? '新纪录！' : '游戏结束',
      `本次叠了 ${score} 层，最高记录 ${best} 层`,
      actions,
    );
  }

  async function chooseDifficulty() {
    const selected = await openDifficultyDialog();
    if (selected) {
      startGame(selected);
      return;
    }
    showOverlay('选择难度', '点击下方按钮选择难度后开始游戏', [
      makeButton('选择难度', 'btn btn-primary', () => chooseDifficulty()),
      makeButton('排行榜', 'btn btn-ghost', () => P.openLeaderboardDialog(GAME_ID)),
    ]);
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
    await loadBestScores();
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
      if (running) startGame(difficultyId);
      else chooseDifficulty();
    });
    $('#rankBtn')?.addEventListener('click', () => P.openLeaderboardDialog(GAME_ID));
    document.querySelector('[data-game-change-chibi]')?.addEventListener('click', async () => {
      const next = await P.changeGameChibi(['idle', 'surprise', 'sad']);
      if (!next) return;
      profile = next;
      character = next.character;
    });
    showOverlay('选择难度', '正在准备小人和场景…', []);
    raf = window.requestAnimationFrame(loop);
    await chooseDifficulty();
  }

  P.ready()
    .then(init)
    .catch((error) => {
      console.error('[chibijump] init failed', error);
      showOverlay('加载失败', error.message || '游戏加载失败，请刷新重试', []);
    });
})();