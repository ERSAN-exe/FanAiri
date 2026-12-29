(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, toast } = FA.ui;
  const P = FA.playground;
  const GAME_ID = 'flappychibi';
  const DIFFICULTY = 'normal';
  const GRAVITY = 1180;
  const FLAP_IMPULSE = -330;
  const SPEED = 180;
  const OBSTACLE_WIDTH = 58;
  const OBSTACLE_GAP = 164;
  const OBSTACLE_SPACING = 236;
  let canvas;
  let stage;
  let copter;
  let ctx;
  let width = 960;
  let height = 540;
  let groundY = 443;
  let profile = null;
  let character = null;
  let atmosphere = P.randomAtmosphere();
  let state = null;
  let running = false;
  let ended = false;
  let visualTime = 0;
  let lastFrame = 0;
  let raf = 0;
  let best = 0;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function setCopterVisible(visible) {
    if (!copter) return;
    if (visible) copter.removeAttribute('hidden');
    else copter.setAttribute('hidden', '');
  }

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

  function shade(hex, amount) {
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
      state.chibi.x *= sx;
      state.chibi.y *= sy;
      state.chibi.scale = clamp(height / 520, 0.95, 1.25);
      state.obstacles.forEach((obstacle) => {
        obstacle.x *= sx;
        obstacle.gapTop *= sy;
        obstacle.gapBottom *= sy;
      });
    }
  }

  function randomObstacle(ordinal = 1) {
    const marginTop = Math.max(70, height * 0.14);
    const marginBottom = Math.max(90, height * 0.16);
    const gapTop =
      marginTop +
      Math.random() * Math.max(40, groundY - marginTop - marginBottom - OBSTACLE_GAP);
    const palette = P.OBSTACLE_COLORS || [shade(character?.color || '#FFAACC', -0.05)];
    const color = palette[Math.floor(Math.random() * palette.length)];
    return {
      x: width + 40,
      gapTop,
      gapBottom: gapTop + OBSTACLE_GAP,
      color,
      ordinal,
      passed: false,
    };
  }

  function createState() {
    const scale = clamp(height / 520, 0.95, 1.25);
    groundY = Math.round(height * 0.82);
    state = {
      chibi: {
        x: width * 0.26,
        y: height * 0.44,
        vy: -160,
        angle: 0,
        scale,
        flapFlash: 0,
        dead: false,
      },
      obstacles: [randomObstacle(1)],
      nextOrdinal: 2,
      score: 0,
      startRecord: best,
      recordNotified: false,
    };
    state.obstacles[0].x = width + 80;
    updateHud();
  }

  function startGame() {
    ended = false;
    running = true;
    document.activeElement?.blur?.();
    atmosphere = P.randomAtmosphere();
    createState();
    hideOverlay();
    setCopterVisible(true);
  }

  function flap() {
    if (!state || !running || state.chibi.dead) return;
    state.chibi.vy = FLAP_IMPULSE;
    state.chibi.flapFlash = 0.35;
  }

  function notifyRecord() {
    if (!state || state.recordNotified) return;
    if (state.startRecord > 0 && state.score > state.startRecord) {
      state.recordNotified = true;
      toast(`新纪录！已经超越最高记录 ${state.startRecord} 个障碍啦！`, 'success', 2400);
    }
  }

  function endGame() {
    if (ended) return;
    ended = true;
    running = false;
    if (state) state.chibi.dead = true;
    const score = state?.score || 0;
    const improved = score > best;
    if (improved) best = score;
    if (score > (state?.startRecord || 0) && !state?.recordNotified) {
      state.recordNotified = true;
      toast(`新纪录！${score} 个障碍！`, 'success', 2400);
    }
    updateHud();
    if (score > 0) {
      P.submitScore(GAME_ID, DIFFICULTY, score).then((result) => {
        if (result?.rank) toast(`排行榜已更新：第 ${result.rank} 名`, 'info', 2200);
      });
    }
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
      `本次通过了 ${score} 个障碍，最高记录 ${best} 个`,
      actions,
    );
  }

  function update(dt) {
    if (!state) return;
    const chibi = state.chibi;
    chibi.vy += GRAVITY * dt;
    chibi.y += chibi.vy * dt;
    chibi.angle = clamp(chibi.vy / 1150, -0.5, 0.9);
    if (chibi.flapFlash > 0) chibi.flapFlash = Math.max(0, chibi.flapFlash - dt);
    const feetOffset = 18 * chibi.scale;
    const metrics = P.chibiMetrics(chibi.scale);
    let feetY = chibi.y + feetOffset;
    const headTop = feetY - metrics.height;
    if (headTop < 0) {
      chibi.y = metrics.height - feetOffset;
      chibi.vy = Math.max(0, chibi.vy);
      feetY = chibi.y + feetOffset;
    }
    if (feetY >= groundY) {
      chibi.y = groundY - feetOffset;
      chibi.vy = 0;
      endGame();
      return;
    }
    state.obstacles.forEach((obstacle) => {
      obstacle.x -= SPEED * dt;
    });
    while (state.obstacles.length && state.obstacles[0].x + OBSTACLE_WIDTH < -60) {
      state.obstacles.shift();
    }
    const last = state.obstacles[state.obstacles.length - 1];
    if (!last || last.x < width - OBSTACLE_SPACING) {
      state.obstacles.push(randomObstacle(state.nextOrdinal));
      state.nextOrdinal += 1;
    }
    const hitHalfWidth = metrics.bodyHalfWidth;
    const hitTop = feetY - metrics.height * 0.92;
    const hitBottom = feetY - metrics.height * 0.04;
    for (const obstacle of state.obstacles) {
      if (
        chibi.x + hitHalfWidth > obstacle.x + 3 &&
        chibi.x - hitHalfWidth < obstacle.x + OBSTACLE_WIDTH - 3
      ) {
        if (hitTop < obstacle.gapTop + 2 || hitBottom > obstacle.gapBottom - 2) {
          endGame();
          return;
        }
      }
      if (!obstacle.passed && obstacle.x + OBSTACLE_WIDTH < chibi.x) {
        obstacle.passed = true;
        state.score += 1;
        updateHud();
        notifyRecord();
      }
    }
  }

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    groundY = P.drawGameBackground(ctx, width, height, atmosphere, visualTime, { groundRatio: 0.82 });
    if (!state) return;
    const recordOrdinal = state.startRecord > state.score ? state.startRecord : 0;
    state.obstacles.forEach((obstacle) => {
      P.drawObstacleShape(ctx, 0, obstacle.x, 0, OBSTACLE_WIDTH, obstacle.gapTop, obstacle.color);
      P.drawObstacleShape(
        ctx,
        0,
        obstacle.x,
        obstacle.gapBottom,
        OBSTACLE_WIDTH,
        Math.max(0, groundY - obstacle.gapBottom + 12),
        obstacle.color,
      );
      if (!recordOrdinal || obstacle.ordinal !== recordOrdinal) return;
      const lineX = obstacle.x + OBSTACLE_WIDTH / 2;
      if (lineX < 8 || lineX > width - 8) return;
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.95)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.moveTo(lineX, 6);
      ctx.lineTo(lineX, groundY);
      ctx.stroke();
      ctx.setLineDash([]);
      const label = `最远记录 ${state.startRecord} 个`;
      ctx.font = 'bold 11px sans-serif';
      const labelWidth = Math.min(150, ctx.measureText(label).width + 22);
      const labelX = clamp(lineX - labelWidth / 2, 8, width - labelWidth - 8);
      const labelY = 54;
      ctx.fillStyle = 'rgba(58,43,54,0.6)';
      roundedRect(ctx, labelX, labelY, labelWidth, 22, 11);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.fillText(label, labelX + labelWidth / 2, labelY + 15);
      ctx.restore();
    });

    const chibi = state.chibi;
    const feetY = chibi.y + 18 * chibi.scale;
    const metrics = P.chibiMetrics(chibi.scale);
    const flapping = !chibi.dead && chibi.flapFlash > 0;
    const expression = chibi.dead ? 'dizzy' : flapping ? 'fly' : 'normal';
    P.drawChibi(ctx, {
      x: chibi.x,
      y: feetY,
      scale: chibi.scale,
      character,
      costumeIndex: profile?.costumeIndex || 0,
      expression,
      pose: chibi.dead ? 'idle' : flapping ? 'fly' : 'idle',
      facing: -1,
      rotation: chibi.angle * 0.55,
      time: visualTime,
      showShadow: false,
    });

    if (copter) {
      const copterWidth = 46 * chibi.scale;
      const copterHeight = 24 * chibi.scale;
      const headTop = feetY - metrics.height;
      copter.style.width = `${copterWidth}px`;
      copter.style.height = `${copterHeight}px`;
      copter.style.left = `${chibi.x - copterWidth / 2}px`;
      copter.style.top = `${headTop - 20 * chibi.scale}px`;
      copter.style.transform = `rotate(${chibi.angle * 0.45}rad)`;
      setCopterVisible(!chibi.dead);
    }
  }

  function roundedRect(ctx2d, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx2d.beginPath();
    ctx2d.moveTo(x + radius, y);
    ctx2d.arcTo(x + w, y, x + w, y + h, radius);
    ctx2d.arcTo(x + w, y + h, x, y + h, radius);
    ctx2d.arcTo(x, y + h, x, y, radius);
    ctx2d.arcTo(x, y, x + w, y, radius);
    ctx2d.closePath();
  }

  function loop(now) {
    if (!lastFrame) lastFrame = now;
    const dt = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    visualTime += dt;
    if (state && running) update(dt);
    draw();
    raf = window.requestAnimationFrame(loop);
  }

  async function init() {
    canvas = $('#gameCanvas');
    stage = $('#gameStage');
    copter = $('#chibiCopter');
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
    best = await P.bestFor(GAME_ID, DIFFICULTY);
    fitStage();
    groundY = Math.round(height * 0.82);
    createState();
    updateHud();
    setCopterVisible(false);
    P.attachLeaveGuard(() => running);
    stage.addEventListener('pointerdown', (event) => {
      if (!running) return;
      event.preventDefault();
      flap();
    });
    window.addEventListener('keydown', (event) => {
      if (event.code !== 'Space' && event.key !== ' ') return;
      if (event.repeat) return;
      if (event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (!running) return;
      event.preventDefault();
      flap();
    });
    window.addEventListener('resize', fitStage);
    $('#restartBtn')?.addEventListener('click', () => startGame());
    $('#rankBtn')?.addEventListener('click', () => P.openLeaderboardDialog(GAME_ID));
    document.querySelector('[data-game-change-chibi]')?.addEventListener('click', async () => {
      const next = await P.changeGameChibi(['idle', 'surprise', 'sad']);
      if (!next) return;
      profile = next;
      character = next.character;
    });
    showOverlay(
      '准备起飞',
      '点击开始，然后点击游戏区域或按空格，让戴竹蜻蜓的小人飞起来吧！',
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
      console.error('[flappychibi] init failed', error);
      showOverlay('加载失败', error.message || '游戏加载失败，请刷新重试', []);
    });
})();
