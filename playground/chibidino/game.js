(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, toast } = FA.ui;
  const P = FA.playground;
  const GAME_ID = 'chibidino';
  const DIFFICULTY = 'normal';
  const GRAVITY = 2200;
  const JUMP_IMPULSE = -760;
  const BASE_SPEED = 310;
  const MAX_SPEED = 600;
  const SPEED_STEP_METERS = 200;
  const SPEED_STEP_INCREASE = 45;
  const PIXELS_PER_METER = 10;
  const DINO_SPEED_UNIT = 45;
  const DINO_MIN_VIEW_WIDTH = 760;
  // 对应 Chrome Dino 原版的障碍物配置，尺寸按本站小人的比例缩放
  const OBSTACLE_SCALE = 1.5;
  const GAP_COEFFICIENT = 0.6;
  const MAX_GAP_COEFFICIENT = 1.5;
  const MAX_OBSTACLE_DUPLICATION = 2;
  const SPAWN_PACE_STEP_REDUCTION = 0.08;
  const MIN_SPAWN_PACE_FACTOR = 0.55;
  const OBSTACLE_TYPES = [
    {
      type: 'CACTUS_SMALL',
      width: 17 * OBSTACLE_SCALE,
      height: 35 * OBSTACLE_SCALE,
      minGap: 120,
      minSpeed: 0,
      multipleSpeed: 4,
      overhead: false,
    },
    {
      type: 'CACTUS_LARGE',
      width: 25 * OBSTACLE_SCALE,
      height: 50 * OBSTACLE_SCALE,
      minGap: 120,
      minSpeed: 0,
      multipleSpeed: 7,
      overhead: false,
    },
    {
      type: 'PTERODACTYL',
      width: 46 * OBSTACLE_SCALE,
      height: 40 * OBSTACLE_SCALE,
      minGap: 150,
      minSpeed: 8.5,
      multipleSpeed: 999,
      overhead: true,
    },
  ];
  let canvas;
  let stage;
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

  function updateHud() {
    const scoreNode = $('#hudScore');
    const bestNode = $('#hudBest');
    const current = state?.score || 0;
    if (scoreNode) scoreNode.textContent = String(current);
    if (bestNode) bestNode.textContent = String(Math.max(best, current));
  }

  function fitStage() {
    const fit = P.fitGameCanvas(canvas, stage, { minWidth: DINO_MIN_VIEW_WIDTH });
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
        obstacle.y *= sy;
        obstacle.width *= sx;
        obstacle.height *= sy;
        obstacle.gap *= sx;
      });
      groundY = Math.round(height * 0.82);
      if (state.chibi.onGround) state.chibi.y = groundY - 6;
    }
  }

  function obstacleColor() {
    const palette = P.OBSTACLE_COLORS || [shade(character?.color || '#FFAACC', 0.12)];
    return palette[Math.floor(Math.random() * palette.length)];
  }

  function randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  function wouldDuplicateObstacle(history, type) {
    let count = 0;
    for (let index = history.length - 1; index >= 0; index -= 1) {
      if (history[index] === type.type) count += 1;
      else break;
    }
    return count >= MAX_OBSTACLE_DUPLICATION;
  }

  function pickObstacleType(speedUnits) {
    const available = OBSTACLE_TYPES.filter((type) => type.minSpeed <= speedUnits);
    if (!available.length) return OBSTACLE_TYPES[0];
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const type = available[Math.floor(Math.random() * available.length)];
      if (!wouldDuplicateObstacle(state.obstacleHistory, type)) return type;
    }
    return available[Math.floor(Math.random() * available.length)];
  }

  function obstacleGap(width, minGap, speedUnits, paceLevel = 0) {
    // Chrome Dino 原版间隔公式：width * speed + minGap * GAP_COEFFICIENT，最大为最小值 1.5 倍
    // 每 200 米额外缩短障碍物刷新间隔，让障碍出现速度同步加快
    const paceFactor = Math.max(
      MIN_SPAWN_PACE_FACTOR,
      1 - Math.max(0, paceLevel) * SPAWN_PACE_STEP_REDUCTION,
    );
    const min = Math.round((width * speedUnits + minGap * GAP_COEFFICIENT) * paceFactor);
    const max = Math.round(min * MAX_GAP_COEFFICIENT);
    return randomInt(min, Math.max(min, max));
  }

  function addObstacle(x, speed = state.speed) {
    const speedUnits = speed / DINO_SPEED_UNIT;
    const type = pickObstacleType(speedUnits);
    // 地面障碍物只显示单个三角形，不再生成多连组
    const size = 1;
    const width = type.width;
    const height = type.height;
    state.obstacleHistory.push(type.type);
    if (state.obstacleHistory.length > MAX_OBSTACLE_DUPLICATION + 2) {
      state.obstacleHistory.shift();
    }
    const paceLevel = Math.floor(
      state.distance / PIXELS_PER_METER / SPEED_STEP_METERS,
    );
    const gap = obstacleGap(width, type.minGap, speedUnits, paceLevel);
    if (type.overhead) {
      const metrics = P.chibiMetrics(state.chibi.scale);
      return {
        x,
        // 只保留可以跑过去的飞行高度，不包含原版需要下蹲的障碍高度
        y: groundY - metrics.height - height - 10,
        width,
        height,
        gap,
        size,
        kind: 5,
        type: type.type,
        color: obstacleColor(),
        overhead: true,
        followingObstacleCreated: false,
      };
    }
    return {
      x,
      y: groundY - height - 2,
      width,
      height,
      gap,
      size,
      kind: 1,
      type: type.type,
      color: obstacleColor(),
      overhead: false,
      followingObstacleCreated: false,
    };
  }

  /** 三角形障碍与小人实际渲染包围盒的碰撞判定（尖端朝上 / 朝下） */
  function triangleHit(obstacle, left, right, top, bottom) {
    const overlapLeft = Math.max(left, obstacle.x);
    const overlapRight = Math.min(right, obstacle.x + obstacle.width);
    if (overlapLeft > overlapRight) return false;
    const centerX = obstacle.x + obstacle.width / 2;
    const nearest = clamp(centerX, overlapLeft, overlapRight);
    const edgeRatio = Math.abs(nearest - centerX) / Math.max(1, obstacle.width / 2);
    if (obstacle.overhead) {
      // 尖端朝下：底边在上方，尖端在 (centerX, y + height)
      const bottomAt = obstacle.y + obstacle.height * (1 - edgeRatio);
      return top < bottomAt && bottom > obstacle.y;
    }
    // 尖端朝上：底边在下方，尖端在 (centerX, y)
    const topAt = obstacle.y + obstacle.height * edgeRatio;
    return bottom > topAt && top < obstacle.y + obstacle.height;
  }

  function createState() {
    const scale = clamp(height / 520, 0.95, 1.25);
    groundY = Math.round(height * 0.82);
    state = {
      chibi: {
        x: width * 0.2,
        y: groundY - 6,
        vy: 0,
        onGround: true,
        scale,
        jumpFlash: 0,
        dead: false,
      },
      obstacles: [],
      obstacleHistory: [],
      distance: 0,
      speed: BASE_SPEED,
      score: 0,
      startRecord: best,
      recordNotified: false,
    };
    updateHud();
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
    if (!state || !running || state.chibi.dead) return;
    if (!state.chibi.onGround) return;
    state.chibi.vy = JUMP_IMPULSE;
    state.chibi.onGround = false;
    state.chibi.jumpFlash = 0.3;
  }

  function notifyRecord() {
    if (!state || state.recordNotified) return;
    if (state.startRecord > 0 && state.score > state.startRecord) {
      state.recordNotified = true;
      toast(`新纪录！已经超越最远距离 ${state.startRecord} 米啦！`, 'success', 2400);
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
      toast(`新纪录！${score} 米！`, 'success', 2400);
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
    showOverlay(improved ? '新纪录！' : '游戏结束', `本次跑了 ${score} 米，最佳记录 ${best} 米`, actions);
  }

  function update(dt) {
    if (!state) return;
    const chibi = state.chibi;
    const meters = state.distance / PIXELS_PER_METER;
    // 每前进 200 米提升一次速度
    state.speed = Math.min(
      MAX_SPEED,
      BASE_SPEED + Math.floor(meters / SPEED_STEP_METERS) * SPEED_STEP_INCREASE,
    );
    const move = state.speed * dt;
    state.distance += move;
    const score = Math.floor(state.distance / PIXELS_PER_METER);
    if (score !== state.score) {
      state.score = score;
      updateHud();
      notifyRecord();
    }
    if (!chibi.onGround) {
      chibi.vy += GRAVITY * dt;
      chibi.y += chibi.vy * dt;
      if (chibi.y >= groundY - 6) {
        chibi.y = groundY - 6;
        chibi.vy = 0;
        chibi.onGround = true;
      }
    }
    if (chibi.jumpFlash > 0) chibi.jumpFlash = Math.max(0, chibi.jumpFlash - dt);
    state.obstacles.forEach((obstacle) => {
      obstacle.x -= move;
    });
    state.obstacles = state.obstacles.filter((obstacle) => obstacle.x + obstacle.width > -80);

    // Chrome Dino 原版刷新时机：当最后一个障碍物及其预生成间隔都进入画面右边界后生成下一个
    const lastObstacle = state.obstacles[state.obstacles.length - 1];
    if (!lastObstacle) {
      state.obstacles.push(addObstacle(width, state.speed));
    } else if (
      !lastObstacle.followingObstacleCreated &&
      lastObstacle.x + lastObstacle.width + lastObstacle.gap <= width
    ) {
      lastObstacle.followingObstacleCreated = true;
      state.obstacles.push(addObstacle(width, state.speed));
    }

    const metrics = P.chibiMetrics(chibi.scale);
    const chibiLeft = chibi.x - metrics.bodyHalfWidth;
    const chibiRight = chibi.x + metrics.bodyHalfWidth;
    const chibiTop = chibi.y - metrics.height * 0.94;
    const chibiBottom = chibi.y;
    for (const obstacle of state.obstacles) {
      const unitWidth = obstacle.width / Math.max(1, obstacle.size || 1);
      const units = Math.max(1, obstacle.size || 1);
      let hit = false;
      for (let index = 0; index < units; index += 1) {
        const unit = {
          ...obstacle,
          x: obstacle.x + index * unitWidth,
          width: unitWidth,
        };
        if (triangleHit(unit, chibiLeft, chibiRight, chibiTop, chibiBottom)) {
          hit = true;
          break;
        }
      }
      if (hit) {
        endGame();
        return;
      }
    }
  }

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    groundY = P.drawGameBackground(ctx, width, height, atmosphere, visualTime, { groundRatio: 0.82 });
    if (!state) return;
    if (state.startRecord > state.score) {
      const lineX = state.chibi.x + (state.startRecord - state.score) * PIXELS_PER_METER;
      if (lineX >= 12 && lineX <= width - 12) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.92)';
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.moveTo(lineX, 12);
        ctx.lineTo(lineX, groundY);
        ctx.stroke();
        ctx.setLineDash([]);
        const labelX = clamp(lineX - 68, 8, width - 144);
        ctx.fillStyle = 'rgba(58,43,54,0.55)';
        roundedRect(ctx, labelX, 14, 136, 22, 11);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`最远记录 ${state.startRecord} 米`, labelX + 68, 29);
        ctx.restore();
      }
    }
    state.obstacles.forEach((obstacle) => {
      const units = Math.max(1, obstacle.size || 1);
      const unitWidth = obstacle.width / units;
      for (let index = 0; index < units; index += 1) {
        P.drawObstacleShape(
          ctx,
          obstacle.kind,
          obstacle.x + index * unitWidth,
          obstacle.y,
          unitWidth,
          obstacle.height,
          obstacle.color,
        );
      }
    });
    const chibi = state.chibi;
    ctx.save();
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = '#2b1e28';
    ctx.beginPath();
    ctx.ellipse(chibi.x, groundY - 2, 22 * chibi.scale, 6 * chibi.scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    const jumping = !chibi.onGround;
    P.drawChibi(ctx, {
      x: chibi.x,
      y: chibi.y,
      scale: chibi.scale,
      character,
      costumeIndex: profile?.costumeIndex || 0,
      expression: chibi.dead ? 'dizzy' : jumping ? 'jump' : 'happy',
      pose: chibi.dead ? 'idle' : jumping ? 'jump' : 'run',
      facing: -1,
      rotation: chibi.dead ? 0.25 : jumping ? -0.08 : 0,
      time: visualTime,
      showShadow: false,
    });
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
    await P.preloadProfileSprites(profile, ['idle', 'walk', 'surprise', 'sad']);
    best = await P.bestFor(GAME_ID, DIFFICULTY);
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
    window.addEventListener('resize', fitStage);
    $('#restartBtn')?.addEventListener('click', () => startGame());
    $('#rankBtn')?.addEventListener('click', () => P.openLeaderboardDialog(GAME_ID));
    document.querySelector('[data-game-change-chibi]')?.addEventListener('click', async () => {
      const next = await P.changeGameChibi(['idle', 'walk', 'surprise', 'sad']);
      if (!next) return;
      profile = next;
      character = next.character;
    });
    showOverlay(
      '准备起跑',
      '点击开始，然后点击游戏区域或按空格，让小人跳过障碍物一直向前跑吧！',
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
      console.error('[chibidino] init failed', error);
      showOverlay('加载失败', error.message || '游戏加载失败，请刷新重试', []);
    });
})();
