(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, toast } = FA.ui;
  const P = FA.playground;
  const GAME_ID = 'chibitower';
  const DIFFICULTY = 'normal';
  const GRAVITY = 2300;
  const LAYER_RATIO = 62;
  const SHOT_WIDTH = 1080;
  const SHOT_SCALE = 2.4;
  const SHOT_SKY_MARGIN = 180;
  const SHOT_GROUND_BAND = 160;
  const SHOT_SIDE_MARGIN = 24;
  const SHOT_JPEG_QUALITY = 1;
  const JUDGMENT_STYLES = {
    PERFECT: { from: '#8ff1ff', mid: '#ffb8e8', to: '#fff1a6' },
    GREAT: { from: '#b18cff', mid: '#ff9de0', to: '#ffc4f0' },
    GOOD: { from: '#79d4ff', mid: '#a8efff', to: '#6ec1ff' },
    BAD: { from: '#79efb8', mid: '#a7ffd0', to: '#67e49a' },
    MISS: { from: '#ffffff', mid: '#eef2ff', to: '#cbd5f2' },
  };
  let canvas;
  let stage;
  let ctx;
  let width = 960;
  let height = 540;
  let groundY = 443;
  let profile = null;
  let character = null;
  let characters = [];
  let towerVariants = [];
  let atmosphere = P.randomAtmosphere();
  let state = null;
  let running = false;
  let ended = false;
  let visualTime = 0;
  let lastFrame = 0;
  let raf = 0;
  let best = 0;
  let onlyOwnCharacter = false;
  let chibiScale = 0.95;
  let layerHeight = LAYER_RATIO * 0.95;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function makeButton(label, className, onClick) {
    const node = el('button', className, label);
    node.type = 'button';
    if (onClick) node.addEventListener('click', onClick);
    return node;
  }

  function showOverlay(title, text, actions = [], { stats = false } = {}) {
    const overlay = $('#gameOverlay');
    if (!overlay) return;
    const titleNode = $('#overlayTitle');
    const textNode = $('#overlayText');
    const actionNode = $('#overlayActions');
    const statsNode = $('#overlayStats');
    if (titleNode) titleNode.textContent = title;
    if (textNode) textNode.textContent = text;
    if (statsNode) statsNode.hidden = !stats;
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
    const current = state?.tower?.length || 1;
    if (scoreNode) scoreNode.textContent = String(current);
    if (bestNode) bestNode.textContent = String(Math.max(best, current));
    const stats = state?.stats || {};
    const perfect = stats.PERFECT || 0;
    const great = stats.GREAT || 0;
    const good = stats.GOOD || 0;
    const values = {
      hudPerfect: perfect,
      hudGreat: great,
      hudGood: good,
      overlayPerfect: perfect,
      overlayGreat: great,
      overlayGood: good,
    };
    Object.entries(values).forEach(([id, value]) => {
      const node = $(`#${id}`);
      if (node) node.textContent = String(value);
    });
  }

  function updateMetrics() {
    groundY = Math.round(height * 0.82);
    chibiScale = clamp(height / 520, 0.95, 1.25);
    layerHeight = LAYER_RATIO * chibiScale;
  }

  function fitStage() {
    const fit = P.fitGameCanvas(canvas, stage);
    const oldWidth = width;
    const oldHeight = height;
    ctx = fit.ctx;
    width = fit.width;
    height = fit.height;
    updateMetrics();
    if (state && oldWidth > 1 && oldHeight > 1 && (oldWidth !== width || oldHeight !== height)) {
      const sx = width / oldWidth;
      const sy = height / oldHeight;
      state.tower.forEach((entry) => {
        entry.x *= sx;
      });
      state.pending.x *= sx;
      state.pending.y *= sy;
      state.camera *= sy;
      state.targetCamera *= sy;
      state.groundY *= sy;
    }
  }

  function buildTowerVariants() {
    const variants = [];
    const seen = new Set();
    const addVariant = (ch, costumeIndex = 0) => {
      if (!ch) return;
      const costumes =
        Array.isArray(ch.costumes) && ch.costumes.length ? ch.costumes : [{ spine: '' }];
      const index = Math.abs(Number(costumeIndex) || 0) % costumes.length;
      const key = `${ch.id}|${index}|${costumes[index]?.spine || ''}`;
      if (seen.has(key)) return;
      seen.add(key);
      variants.push({ character: ch, costumeIndex: index });
    };
    const ownCharacter = profile?.character || character;
    addVariant(ownCharacter, profile?.costumeIndex || 0);
    const list = onlyOwnCharacter
      ? [ownCharacter].filter(Boolean)
      : Array.isArray(characters) && characters.length
        ? characters
        : [character].filter(Boolean);
    for (const ch of list) {
      const costumes =
        Array.isArray(ch.costumes) && ch.costumes.length ? ch.costumes : [{ spine: '' }];
      for (let index = 0; index < costumes.length; index += 1) {
        addVariant(ch, index);
      }
    }
    return variants.length
      ? variants
      : [{ character, costumeIndex: profile?.costumeIndex || 0 }];
  }

  function resetPendingFromVariants() {
    if (!state) return;
    const pending = randomStackChibi();
    state.pending = {
      ...pending,
      x: width / 2,
      y: pendingFeetY(),
      dropping: false,
      vy: 0,
      rotation: 0,
    };
    preloadPendingSprites(state.pending);
  }

  function applyOnlyOwnCharacter(value) {
    onlyOwnCharacter = Boolean(value);
    towerVariants = buildTowerVariants();
    if (!state) return;
    if (!running) {
      state.tower[0] = {
        ...state.tower[0],
        character,
        costumeIndex: profile?.costumeIndex || 0,
      };
      resetPendingFromVariants();
    }
  }

  function createOnlyOwnSwitch() {
    const field = el('label', 'playground-switch-field');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = onlyOwnCharacter;
    const track = el('span', 'playground-switch-track');
    const copy = el('span', 'playground-switch-copy');
    const strong = el('strong', '', `只显示 ${character.name} 小人`);
    strong.id = 'towerOnlyOwnLabel';
    copy.append(strong, el('small', '', `开启后只使用${character.name}的不同服装`));
    field.append(input, track, copy);
    input.addEventListener('change', () => applyOnlyOwnCharacter(input.checked));
    return field;
  }

  function randomStackChibi() {
    const list = towerVariants.length
      ? towerVariants
      : [{ character, costumeIndex: profile?.costumeIndex || 0 }];
    const picked = list[Math.floor(Math.random() * list.length)] || list[0];
    return {
      character: picked.character,
      costumeIndex: picked.costumeIndex,
      x: width / 2,
      y: 0,
      expression: 'normal',
    };
  }

  function preloadPendingSprites(pending) {
    if (!pending?.character) return;
    const spine = pending.character.costumes?.[pending.costumeIndex]?.spine || '';
    if (!spine) return;
    P.preloadSpriteList(
      ['idle', 'surprise'].map((animation) => ({
        characterId: pending.character.id,
        spine,
        animation,
      })),
    );
  }

  function createState() {
    updateMetrics();
    const base = {
      character,
      costumeIndex: profile?.costumeIndex || 0,
      x: width / 2,
      expression: 'happy',
    };
    const pendingChar = randomStackChibi();
    state = {
      tower: [base],
      pending: {
        ...pendingChar,
        x: width / 2,
        y: 0,
        dropping: false,
        vy: 0,
        rotation: 0,
      },
      camera: 0,
      targetCamera: 0,
      wobble: 0,
      wobbleVel: 0,
      score: 1,
      stats: { PERFECT: 0, GREAT: 0, GOOD: 0 },
      startRecord: best,
      recordNotified: false,
      judgment: null,
      stackFlash: 0,
      collapsing: false,
      collapseTime: 0,
      groundY,
    };
    state.pending.y = pendingFeetY();
    updateHud();
  }

  function towerTopFeetY(index) {
    return groundY - index * layerHeight + state.camera;
  }

  function pendingFeetY() {
    return towerTopFeetY(state.tower.length - 1) - layerHeight - 92;
  }

  function startGame() {
    ended = false;
    running = true;
    document.activeElement?.blur?.();
    atmosphere = P.randomAtmosphere();
    createState();
    hideOverlay();
  }

  function dropChibi() {
    if (!state || !running || state.collapsing) return;
    if (state.pending.dropping) return;
    state.pending.dropping = true;
    state.pending.vy = 0;
    state.pending.rotation = 0;
  }

  function notifyRecord() {
    if (!state || state.recordNotified) return;
    if (state.score > state.startRecord && state.score > 1) {
      state.recordNotified = true;
      toast(`新纪录！已经叠到 ${state.score} 层啦！`, 'success', 2400);
    }
  }

  function collapseTower(message, judgmentText = 'MISS') {
    if (!state || state.collapsing) return;
    state.collapsing = true;
    state.collapseTime = 0;
    state.judgment = { text: judgmentText, timer: 1.1 };
    toast(message || '小人塔失去平衡，倒塌了！', 'error', 2200);
  }

  function checkBalance() {
    const baseX = state.tower[0].x;
    const average = state.tower.reduce((sum, entry) => sum + entry.x, 0) / state.tower.length;
    if (Math.abs(average - baseX) > 36 * chibiScale || Math.abs(state.wobble) > 0.95) {
      collapseTower('小人塔失去平衡，倒塌了！', 'BAD');
    }
  }

  function resolveLanding() {
    const pending = state.pending;
    const top = state.tower[state.tower.length - 1];
    const offset = pending.x - top.x;
    const distance = Math.abs(offset);
    let judgment = '';
    if (distance <= 8 * chibiScale) {
      judgment = 'PERFECT';
    } else if (distance <= 18 * chibiScale) {
      judgment = 'GREAT';
    } else if (distance <= 30 * chibiScale) {
      judgment = 'GOOD';
    }
    if (!judgment) {
      pending.dropping = false;
      pending.rotation = 1.2;
      collapseTower('小人没有落到头顶，小人塔倒塌了！');
      return;
    }
    state.tower.forEach((entry) => {
      entry.expression = 'happy';
    });
    state.tower.push({
      character: pending.character,
      costumeIndex: pending.costumeIndex,
      x: pending.x,
      expression: 'happy',
    });
    state.stackFlash = 0.75;
    state.score = state.tower.length;
    if (state.stats) state.stats[judgment] = (state.stats[judgment] || 0) + 1;
    state.wobbleVel += (offset / Math.max(10, 20 * chibiScale)) * 1.15;
    state.judgment = { text: judgment, timer: 0.9 };
    state.pending = {
      ...randomStackChibi(),
      x: width / 2,
      y: 0,
      dropping: false,
      vy: 0,
      rotation: 0,
    };
    state.pending.y = pendingFeetY();
    preloadPendingSprites(state.pending);
    updateHud();
    notifyRecord();
    checkBalance();
  }

  function endGame() {
    if (ended) return;
    ended = true;
    running = false;
    const score = state?.tower?.length || 1;
    const improved = score > best && score > 1;
    if (score > best) best = score;
    if (score > (state?.startRecord || 0) && state?.score > 1 && !state.recordNotified) {
      state.recordNotified = true;
      toast(`新纪录！${score} 层！`, 'success', 2400);
    }
    updateHud();
    if (score > 1) {
      P.submitScore(GAME_ID, DIFFICULTY, score).then((result) => {
        if (result?.rank) toast(`排行榜已更新：第 ${result.rank} 名`, 'info', 2200);
      });
    }
    const actions = [
      createOnlyOwnSwitch(),
      makeButton('再玩一次', 'btn btn-primary', () => startGame()),
      makeButton('保存截图', 'btn btn-ghost', () => saveTowerScreenshot()),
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
      { stats: true },
    );
  }

  function buildTowerScreenshot() {
    const tower = state?.tower || [];
    if (!tower.length) return null;
    const metrics = P.chibiMetrics(1);
    const towerHeightUnits = Math.max(
      metrics.height,
      (tower.length - 1) * LAYER_RATIO + metrics.height,
    );
    const xs = tower.map((entry) => Number(entry.x) || 0);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const centerX = (minX + maxX) / 2;
    const chibiHalfWidthUnits = metrics.height * 0.38;
    const contentHalfWidth =
      Math.max(chibiHalfWidthUnits, (maxX - minX) / 2 + chibiHalfWidthUnits);
    // 固定宽度 1080；清晰度优先，不限制塔高对应的图片高度
    const maxScaleByWidth =
      (SHOT_WIDTH / 2 - SHOT_SIDE_MARGIN) / Math.max(1, contentHalfWidth);
    const scale = Math.min(SHOT_SCALE, maxScaleByWidth);
    const shotWidth = SHOT_WIDTH;
    const shotHeight = Math.ceil(
      SHOT_SKY_MARGIN + towerHeightUnits * scale + SHOT_GROUND_BAND,
    );
    const shotCanvas = document.createElement('canvas');
    shotCanvas.width = shotWidth;
    shotCanvas.height = shotHeight;
    const shotCtx = shotCanvas.getContext('2d');
    if (!shotCtx) return null;
    // JPEG 不支持透明通道，先铺满天空底色
    shotCtx.fillStyle = '#cfe9ff';
    shotCtx.fillRect(0, 0, shotWidth, shotHeight);
    const groundRatio = (shotHeight - SHOT_GROUND_BAND) / shotHeight;
    const backgroundGroundY = P.drawGameBackground(
      shotCtx,
      shotWidth,
      shotHeight,
      atmosphere,
      visualTime,
      { groundRatio },
    );
    tower.forEach((entry, index) => {
      P.drawChibi(shotCtx, {
        x: shotWidth / 2 + ((Number(entry.x) || 0) - centerX) * scale,
        y: backgroundGroundY - index * LAYER_RATIO * scale,
        scale,
        character: entry.character || character,
        costumeIndex: entry.costumeIndex ?? profile?.costumeIndex ?? 0,
        expression: 'happy',
        pose: 'idle',
        rotation: 0,
        time: visualTime,
        showShadow: index === 0,
      });
    });
    return { canvas: shotCanvas, layers: tower.length };
  }

  function downloadCanvasFile(sourceCanvas, filename) {
    const trigger = (url, revoke) => {
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      link.remove();
      if (revoke) window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    };
    try {
      if (typeof sourceCanvas.toBlob === 'function') {
        sourceCanvas.toBlob((blob) => {
          if (!blob) {
            toast('截图生成失败，请重试', 'error');
            return;
          }
          trigger(URL.createObjectURL(blob), true);
          toast('截图已保存', 'success', 1800);
        }, 'image/jpeg', SHOT_JPEG_QUALITY);
        return;
      }
      trigger(sourceCanvas.toDataURL('image/jpeg', SHOT_JPEG_QUALITY), false);
      toast('截图已保存', 'success', 1800);
    } catch (error) {
      console.error('[chibitower] screenshot failed', error);
      toast('截图保存失败', 'error');
    }
  }

  function saveTowerScreenshot() {
    const shot = buildTowerScreenshot();
    if (!shot) {
      toast('当前没有可保存的游戏画面', 'error');
      return;
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    downloadCanvasFile(shot.canvas, `fanairi-chibitower-${shot.layers}层-${stamp}.jpg`);
  }

  function update(dt) {
    if (!state) return;
    if (state.collapsing) {
      state.collapseTime += dt;
      state.wobble += dt * 1.4;
      if (state.collapseTime > 0.85) endGame();
      return;
    }
    const pending = state.pending;
    const topIndex = state.tower.length - 1;
    state.targetCamera = Math.max(0, topIndex * layerHeight - (groundY - height * 0.58));
    state.camera += (state.targetCamera - state.camera) * Math.min(1, dt * 6);
    state.wobbleVel += -state.wobble * 15 * dt;
    state.wobbleVel *= Math.max(0, 1 - dt * 2.1);
    state.wobble = clamp(state.wobble + state.wobbleVel * dt, -1.15, 1.15);
    if (state.judgment) {
      state.judgment.timer -= dt;
      if (state.judgment.timer <= 0) state.judgment = null;
    }
    if (state.stackFlash > 0) state.stackFlash = Math.max(0, state.stackFlash - dt);
    if (!pending.dropping) {
      const speed = 1.45 + Math.min(1.15, state.tower.length * 0.045);
      const range = Math.max(70, width * 0.3);
      pending.x = clamp(width / 2 + Math.sin(visualTime * speed) * range, 46, width - 46);
      pending.y = pendingFeetY() + Math.sin(visualTime * 3.2) * 5;
      return;
    }
    pending.vy += GRAVITY * dt;
    pending.y += pending.vy * dt;
    pending.rotation = clamp(pending.vy / 2200, 0, 0.35);
    const targetY = towerTopFeetY(state.tower.length - 1) - layerHeight;
    if (pending.y >= targetY) {
      pending.y = targetY;
      resolveLanding();
    }
  }

  function draw() {
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    groundY = P.drawGameBackground(ctx, width, height, atmosphere, visualTime, { groundRatio: 0.82 });
    if (!state) return;
    if (state.startRecord > 1) {
      const recordY =
        groundY - (state.startRecord - 1) * layerHeight + state.camera - layerHeight * 0.82;
      if (recordY > 12 && recordY < groundY + 30) {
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
        roundedRect(ctx, width / 2 - 76, recordY - 27, 152, 22, 11);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`最高记录 ${state.startRecord} 层`, width / 2, recordY - 12);
        ctx.restore();
      }
    }

    const towerCount = state.tower.length;
    state.tower.forEach((entry, index) => {
      const feetY = groundY - index * layerHeight + state.camera;
      if (feetY < -90 || feetY > height + 90) return;
      const fallRotate = state.collapsing
        ? state.collapseTime * (0.7 + index * 0.36)
        : state.wobble * 0.035 + Math.sin(visualTime * 1.8 + index * 0.7) * 0.004;
      const collapseShift = state.collapsing
        ? state.collapseTime * 110 * (index / Math.max(1, towerCount - 1))
        : 0;
      P.drawChibi(ctx, {
        x: entry.x + state.wobble * index * 2 + collapseShift,
        y: feetY,
        scale: chibiScale,
        character: entry.character,
        costumeIndex: entry.costumeIndex,
        expression: state.stackFlash > 0 ? 'stacked' : entry.expression || 'happy',
        rotation: fallRotate,
        pose: 'idle',
        time: visualTime,
        showShadow: index === 0,
      });
    });

    const pending = state.pending;
    if (pending && !state.collapsing) {
      if (!pending.dropping) {
        const targetY = towerTopFeetY(state.tower.length - 1) - layerHeight;
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.5)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.moveTo(pending.x, pending.y - 18);
        ctx.lineTo(pending.x, targetY);
        ctx.stroke();
        ctx.restore();
      }
      P.drawChibi(ctx, {
        x: pending.x,
        y: pending.y,
        scale: chibiScale,
        character: pending.character,
        costumeIndex: pending.costumeIndex,
        expression: pending.dropping ? 'jump' : 'normal',
        pose: pending.dropping ? 'jump' : 'idle',
        rotation: pending.rotation,
        time: visualTime,
        showShadow: false,
      });
    }

    if (state.judgment && state.judgment.timer > 0) {
      const textY = height - Math.max(46, height * 0.085);
      drawJudgment(
        ctx,
        state.judgment.text,
        width / 2,
        textY,
        width,
        clamp(state.judgment.timer / 0.5, 0, 1),
      );
    }
  }

  function drawJudgment(ctx, text, x, y, width, alpha = 1) {
    const style = JUDGMENT_STYLES[text] || JUDGMENT_STYLES.MISS;
    const fontSize = Math.max(24, Math.min(30, Math.round(width * 0.034)));
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.font = `900 ${fontSize}px "Arial Black", "Helvetica Neue", "PingFang SC", sans-serif`;
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.max(1, Math.round(fontSize * 0.06))}px`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const measured = ctx.measureText(text).width;
    const halfWidth = Math.max(measured / 2, fontSize);
    const gradient = ctx.createLinearGradient(
      x - halfWidth,
      y - fontSize / 2,
      x + halfWidth,
      y + fontSize / 2,
    );
    gradient.addColorStop(0, style.from);
    gradient.addColorStop(0.52, style.mid);
    gradient.addColorStop(1, style.to);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(28,30,62,0.55)';
    ctx.lineWidth = Math.max(4, fontSize * 0.12);
    ctx.strokeText(text, x, y);
    ctx.fillStyle = gradient;
    ctx.fillText(text, x, y);
    ctx.restore();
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
    characters = await P.loadCharacters();
    profile = await P.ensureChibiForGame();
    if (!profile) {
      if (!FA.auth?.getUser?.()) return;
      window.location.href = P.playgroundUrl('/');
      return;
    }
    character = profile.character;
    const info = $('#chibiInfo');
    if (info) info.textContent = `${character.name} · ${profile.costume?.costume || '校服'}`;
    await P.preloadProfileSprites(profile, ['idle', 'surprise']);
    towerVariants = buildTowerVariants();
    best = await P.bestFor(GAME_ID, DIFFICULTY);
    fitStage();
    createState();
    if (state?.pending) {
      const pendingSpine =
        state.pending.character.costumes?.[state.pending.costumeIndex]?.spine || '';
      if (pendingSpine) {
        await P.preloadSpriteList(
          ['idle', 'surprise'].map((animation) => ({
            characterId: state.pending.character.id,
            spine: pendingSpine,
            animation,
          })),
        );
      }
    }
    updateHud();
    P.attachLeaveGuard(() => running);
    stage.addEventListener('pointerdown', (event) => {
      if (!running) return;
      event.preventDefault();
      dropChibi();
    });
    window.addEventListener('keydown', (event) => {
      if (event.code !== 'Space' && event.key !== ' ') return;
      if (event.repeat) return;
      if (event.target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (!running) return;
      event.preventDefault();
      dropChibi();
    });
    window.addEventListener('resize', fitStage);
    $('#restartBtn')?.addEventListener('click', () => startGame());
    $('#rankBtn')?.addEventListener('click', () => P.openLeaderboardDialog(GAME_ID));
    document.querySelector('[data-game-change-chibi]')?.addEventListener('click', async () => {
      const next = await P.changeGameChibi(['idle', 'surprise']);
      if (!next) return;
      profile = next;
      character = next.character;
      towerVariants = buildTowerVariants();
      const label = document.querySelector('#towerOnlyOwnLabel');
      if (label) label.textContent = `只显示 ${character.name} 小人`;
      if (state?.tower?.length) {
        state.tower[0] = { ...state.tower[0], character, costumeIndex: profile?.costumeIndex || 0 };
      }
      if (!running) {
        resetPendingFromVariants();
        updateHud();
      }
    });
    showOverlay(
      '准备叠叠乐',
      '点击开始，然后点击游戏区域或按空格让移动的小人落下吧！',
      [
        createOnlyOwnSwitch(),
        makeButton('开始游戏', 'btn btn-primary', () => startGame()),
        makeButton('排行榜', 'btn btn-ghost', () => P.openLeaderboardDialog(GAME_ID)),
      ],
    );
    raf = window.requestAnimationFrame(loop);
  }

  P.ready()
    .then(init)
    .catch((error) => {
      console.error('[chibitower] init failed', error);
      showOverlay('加载失败', error.message || '游戏加载失败，请刷新重试', []);
    });
})();
