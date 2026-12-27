(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el } = FA.ui;
  const P = FA.playground;

  function createGameCard(game) {
    const card = el('article', 'playground-game-card');
    card.dataset.game = game.id;

    const preview = el('div', 'playground-preview');
    const canvas = document.createElement('canvas');
    canvas.setAttribute('aria-label', `${game.name} 示例画面`);
    preview.appendChild(canvas);
    preview.appendChild(el('span', 'playground-preview-tag', game.kicker));
    const best = el('span', 'playground-preview-best', '还没有成绩');
    preview.appendChild(best);
    card.appendChild(preview);
    P.mountGamePreview(canvas, game.id, game.previewAtmosphere);

    const body = el('div', 'playground-game-body');
    const head = el('div', 'playground-game-head');
    head.appendChild(el('h3', 'playground-game-title', game.name));
    head.appendChild(el('span', 'playground-game-kicker', game.kicker));
    body.appendChild(head);
    const play = el('p', 'playground-game-play');
    play.innerHTML = `<strong>玩法：</strong>${game.play}`;
    body.appendChild(play);

    const actions = el('div', 'playground-game-actions');
    const start = el('a', 'btn btn-primary', '开始游戏');
    start.href = P.playgroundUrl(`/${game.id}`);
    start.setAttribute('aria-label', `开始玩${game.name}`);
    const rank = el('button', 'btn btn-ghost', '排行榜');
    rank.type = 'button';
    rank.addEventListener('click', () => {
      P.openLeaderboardDialog(game.id);
    });
    actions.append(start, rank);
    body.appendChild(actions);

    card.appendChild(body);
    return { card, best };
  }

  async function init() {
    const grid = $('#playgroundGameGrid');
    if (!grid) return;
    await P.warmPreviewSprites?.();
    grid.textContent = '';
    const cards = new Map();
    P.GAME_ORDER.forEach((gameId, index) => {
      const game = P.GAMES[gameId];
      if (!game) return;
      const built = createGameCard(game);
      grid.appendChild(built.card);
      cards.set(gameId, built.best);
      built.card.style.animationDelay = `${index * 0.06}s`;
    });
    let scores = null;
    try {
      scores = await P.loadScores();
    } catch {
      scores = null;
    }
    P.GAME_ORDER.forEach((gameId) => {
      const game = P.GAMES[gameId];
      const bestNode = cards.get(gameId);
      if (!game || !bestNode) return;
      const remote = Number(scores?.me?.[gameId]?.[game.difficulty]?.best);
      const local = P.getLocalBest(gameId, game.difficulty);
      const best = Math.max(Number.isFinite(remote) ? remote : 0, local);
      bestNode.textContent = best > 0 ? `最佳记录： ${best} ${game.scoreUnit}` : '还没有成绩';
    });
    FA.ui?.initReveal?.();
  }

  P.ready()
    .then(init)
    .catch((error) => {
      console.error('[playground] init failed', error);
    });
})();
