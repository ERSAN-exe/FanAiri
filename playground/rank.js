(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el } = FA.ui;
  const P = FA.playground;

  function createBoard(gameId, difficulty, rows) {
    const board = el('div', 'playground-rank-board');
    board.appendChild(el('h3', '', difficulty.label));
    if (difficulty.note) board.appendChild(el('small', '', difficulty.note));
    const list = el('div', 'playground-rank-list');
    if (!rows?.length) {
      list.appendChild(el('div', 'playground-rank-empty', '暂时还没有玩家上榜'));
    } else {
      rows.forEach((row) => list.appendChild(P.rankRowNode(row, gameId)));
    }
    board.appendChild(list);
    return board;
  }

  async function init() {
    const root = $('#playgroundRankGroups');
    if (!root) return;
    let data;
    try {
      data = await P.loadScores(true);
    } catch (error) {
      root.textContent = '';
      root.appendChild(el('div', 'playground-rank-empty', error.message || '排行榜加载失败，请稍后再试'));
      return;
    }
    root.textContent = '';
    P.GAME_ORDER.forEach((gameId) => {
      const game = P.GAMES[gameId];
      if (!game) return;
      const section = el('section', 'playground-rank-section');
      const head = el('div', 'playground-rank-section-head');
      head.appendChild(el('h2', '', game.name));
      head.appendChild(el('p', '', game.intro));
      section.appendChild(head);
      const boards = el('div', 'playground-rank-boards');
      const difficulties =
        data.games?.[gameId]?.difficulties?.length
          ? data.games[gameId].difficulties
          : game.difficulties;
      difficulties.forEach((difficulty) => {
        boards.appendChild(
          createBoard(gameId, difficulty, data.boards?.[gameId]?.[difficulty.id] || []),
        );
      });
      section.appendChild(boards);
      root.appendChild(section);
    });
    FA.ui?.initReveal?.();
  }

  P.ready()
    .then(init)
    .catch((error) => {
      console.error('[playground rank] init failed', error);
    });
})();
