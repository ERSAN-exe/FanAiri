(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, placeholder, setPreviewImage } = FA.ui;

  const UNTRAINED_STAR = '/res/pictures/花前星星.png';
  const TRAINED_STAR = '/res/pictures/花后星星.png';
  const BIRTHDAY_BADGE = '/res/pictures/生日卡标识.png';
  const ATTRIBUTE_LABELS = {
    cute: '可爱',
    cool: '帅气',
    pure: '纯洁',
    happy: '快乐',
    mysterious: '神秘',
  };
  const EVENT_LABELS = {
    5: '此时此地再次启程！',
    31: 'Happy lovely everyday!',
    48: '秘密♡情人节大作战！',
    67: '在蓝天下追逐光芒',
    92: 'Re-tie Friendship',
    102: '手忙脚乱cafe ●REC!!',
    130: '总有一日，登上鲜花盛放的舞台',
    138: 'Chase my IDEAL IDOL！',
    168: 'Cheer with my Heart!',
    176: 'All ways Jump! with you',
    198: 'Open up new horizons！',
    214: 'Again And Again Ambition！',
    219: 'Side by Side, Our Ways！',
    232: '新春！すまいる大作戦☆',
  };

  const CARD_GROUPS = [
    { key: '4', title: '4 星卡面', rarity: 4 },
    { key: '3', title: '3 星卡面', rarity: 3 },
    { key: '2', title: '2 星卡面', rarity: 2 },
    { key: '1', title: '1 星卡面', rarity: 1 },
    { key: 'birthday', title: '生日卡', birthday: true },
    { key: 'other', title: '其他卡面' },
  ];

  const state = {
    cards: [],
    view: 'all',
    activeIndex: -1,
    dialogSide: 'untrained',
    bound: false,
    boundTo: null,
    popBound: false,
  };

  const DETAIL_PATH = /^\/cards\/([^/]+)\/?$/;

  function hasBothSides(card) {
    return Boolean(card.untrained && card.trained);
  }

  function isBirthday(card) {
    return Boolean(card.birthday) || /(^|\/)birthday(\/|$)/i.test(String(card.id || ''));
  }

  function currentSide(card) {
    if (state.view === 'trained' && card.trained) return 'trained';
    if (state.view === 'untrained' && card.untrained) return 'untrained';
    if (card.single) return card.untrained ? 'untrained' : 'trained';
    return card.untrained ? 'untrained' : 'trained';
  }

  function starSideFor(card) {
    const rarity = Number(card.rarity);
//星星显示样式
    if (Number.isFinite(rarity) && rarity > 0 && rarity < 3) return 'untrained';
    if (state.view === 'trained' && card.trained) return 'trained';
    if (state.view === 'untrained' && card.untrained) return 'untrained';
    return currentSide(card);
  }

  function filtered() {
    return state.cards.filter((card) => {
      if (!card.single) {
        if (state.view === 'untrained' && !card.untrained) return false;
        if (state.view === 'trained' && !card.trained) return false;
      }
      return true;
    });
  }

  function cardGroupKey(card) {
    if (isBirthday(card)) return 'birthday';
    const rarity = Number(card.rarity);
    if (Number.isInteger(rarity) && rarity >= 1 && rarity <= 4) return String(rarity);
    return 'other';
  }

  /** 按星级分组；组内保持 library 提供的上线时间倒序  */
  function groupedCards() {
    const list = filtered();
    return CARD_GROUPS.flatMap((group) =>
      list.filter((card) => cardGroupKey(card) === group.key),
    );
  }

  function makeStarImage(src, alt, extraClass) {
    const image = el('img', `star-icon${extraClass ? ` ${extraClass}` : ''}`);
    image.src = src;
    image.alt = alt;
    image.loading = 'lazy';
    image.decoding = 'async';
    return image;
  }

  /** 列表只加载缩略图；缩略图缺失或加载失败时才回退原图 */
  function setCardThumb(image, thumb, full, alt) {
    const fallback = full || placeholder('card', alt);
    image.alt = alt;
    image.addEventListener('error', () => {
      if (image.getAttribute('src') !== fallback) image.src = fallback;
    });
    image.src = thumb || fallback;
  }

  function fillStars(container, card, side, className) {
    if (!container) return;
    container.textContent = '';
    container.className = className || 'card-dialog-stars';
    if (isBirthday(card)) {
      container.appendChild(makeStarImage(BIRTHDAY_BADGE, '生日卡', 'birthday-star'));
      container.hidden = false;
      return;
    }
    const rarity = Number(card.rarity);
    if (!Number.isFinite(rarity) || rarity <= 0) {
      container.hidden = true;
      return;
    }
    const src = side === 'trained' ? TRAINED_STAR : UNTRAINED_STAR;
    for (let index = 0; index < rarity; index += 1) {
      container.appendChild(makeStarImage(src, `${rarity} 星`));
    }
    container.hidden = false;
  }

  function fillGroupStars(container, group) {
    if (!container) return;
    container.textContent = '';
    if (group.birthday) {
      container.appendChild(makeStarImage(BIRTHDAY_BADGE, '生日卡', 'birthday-star'));
      container.hidden = false;
      return;
    }
    if (!group.rarity) {
      container.hidden = true;
      return;
    }

    const src =
      group.rarity >= 3 && state.view === 'trained' ? TRAINED_STAR : UNTRAINED_STAR;
    for (let index = 0; index < group.rarity; index += 1) {
      container.appendChild(makeStarImage(src, `${group.rarity} 星`));
    }
    container.hidden = false;
  }

  function renderFacts(card, side = 'untrained') {
    const attr = String(card.attr || '');
    const attrIcon = $('#cardDialogAttrIcon');
    const attrLabel = $('#cardDialogAttr');
    if (attrIcon) {
      if (attr) {
        attrIcon.src = `/res/pictures/${attr}.png`;
        attrIcon.alt = ATTRIBUTE_LABELS[attr] || attr;
        attrIcon.hidden = false;
      } else {
        attrIcon.removeAttribute('src');
        attrIcon.hidden = true;
      }
    }
    if (attrLabel) attrLabel.textContent = attr ? ATTRIBUTE_LABELS[attr] || attr : '未知';

    const cardId = $('#cardDialogId');
    if (cardId) cardId.textContent = card.sekaiCardId ? String(card.sekaiCardId) : '未知';

    const release = $('#cardDialogRelease');
    if (release) release.textContent = card.releaseAt || '未知';

    const cardType = $('#cardDialogCardType');
    if (cardType) cardType.textContent = card.cardType || '未知';

    const hair = $('#cardDialogHair');
    if (hair) hair.textContent = card.hasHair ? '是' : '否';

    const eventLink = $('#cardDialogEvent');
    if (eventLink) {
      const hasEvent = Boolean(card.eventId);
      eventLink.classList.toggle('is-empty', !hasEvent);
      if (hasEvent) {
        eventLink.href = `https://sekai.best/event/${card.eventId}`;
        eventLink.textContent = `${EVENT_LABELS[card.eventId] || card.eventName || '活动'} · Event ${card.eventId}`;
      } else {
        eventLink.removeAttribute('href');
        eventLink.textContent = '无（非活动卡）';
      }
    }

    const hasTrainedSkill = Boolean(card.trainedSkillName || card.trainedSkillMax);
    const useTrainedSkill = hasTrainedSkill && side === 'trained';
    const skillName = $('#cardDialogSkillName');
    const skillMax = $('#cardDialogSkillMax');
    const skillSide = $('#cardDialogSkillSide');
    if (skillName) {
      skillName.textContent = (useTrainedSkill ? card.trainedSkillName : card.skillName) || '—';
    }
    if (skillMax) {
      skillMax.textContent =
        (useTrainedSkill ? card.trainedSkillMax : card.skillMax) || '暂无技能描述';
    }
    if (skillSide) {
      skillSide.textContent = hasTrainedSkill
        ? useTrainedSkill
          ? '（花后技能）'
          : '（花前技能）'
        : '满级后';
    }
  }

  function makeTile(card, index) {
    const tile = el('article', 'card-tile');
    const both = hasBothSides(card);
    const side = currentSide(card);
    tile.dataset.id = card.id;
    if (both && side === 'trained') tile.classList.add('show-trained');

    const media = el('button', 'card-media');
    media.type = 'button';
    media.setAttribute('aria-label', `查看卡面：${card.title}`);

    const primaryFull = card.untrained || card.trained;
    const primaryThumb = both ? card.untrainedThumb : card.untrainedThumb || card.trainedThumb;
    const imagePrimary = el('img', both ? 'side-untrained' : '');
    setCardThumb(
      imagePrimary,
      primaryThumb,
      primaryFull,
      both ? `${card.title} 特训前` : card.title,
    );
    imagePrimary.loading = 'lazy';
    imagePrimary.decoding = 'async';
    media.appendChild(imagePrimary);

    if (both) {
      const imageTrained = el('img', 'side-trained');
      setCardThumb(
        imageTrained,
        card.trainedThumb || card.trained,
        card.trained,
        `${card.title} 特训后`,
      );
      imageTrained.loading = 'lazy';
      imageTrained.decoding = 'async';
      media.appendChild(imageTrained);
    }

    if (both) {
      media.appendChild(el('span', 'card-version', side === 'trained' ? '特训后' : '特训前'));
    }
    media.addEventListener('click', () => openDialogAt(index));

    const foot = el('div', 'card-foot');
    foot.appendChild(el('h3', '', card.title));

    if (both) {
      const flip = el('button', 'card-side-btn', '⇄');
      flip.type = 'button';
      flip.title = '切换特训前 / 特训后';
      flip.setAttribute('aria-label', '切换特训前 / 特训后');
      flip.setAttribute('aria-pressed', String(side === 'trained'));
      flip.addEventListener('click', () => {
        const trained = tile.classList.toggle('show-trained');
        const label = tile.querySelector('.card-version');
        if (label) label.textContent = trained ? '特训后' : '特训前';
        flip.setAttribute('aria-pressed', String(trained));
      });
      foot.appendChild(flip);
    }

    tile.append(media, foot);
    return tile;
  }

  function render() {
    const grid = $('#cardGrid');
    const empty = $('#cardEmpty');
    if (!grid) return;
    grid.textContent = '';

    if (!state.cards.length) {
      if (empty) {
        empty.hidden = false;
        const title = empty.querySelector('h3');
        const text = empty.querySelector('p');
        if (title) title.textContent = '暂时还没有卡面';
        if (text) text.textContent = '卡面正在准备中，请稍后再来看看 ';
      }
      return;
    }

    const list = groupedCards();
    if (!list.length) {
      if (empty) {
        empty.hidden = false;
        const title = empty.querySelector('h3');
        const text = empty.querySelector('p');
        if (title) title.textContent = '没有符合条件的卡面';
        if (text) text.textContent = '换个筛选条件试试 ';
      }
      return;
    }

    if (empty) empty.hidden = true;
    const positions = new Map(list.map((card, index) => [card.id, index]));


    CARD_GROUPS.forEach((group) => {
      const cards = list.filter((card) => cardGroupKey(card) === group.key);
      if (!cards.length) return;

      const section = el('section', 'card-group');
      section.dataset.rarity = group.key;

      const head = el('div', 'card-group-head');
      const stars = el('div', 'card-group-stars');
      fillGroupStars(stars, group);
      head.appendChild(stars);
      head.appendChild(el('h2', 'card-group-title', group.title));
      head.appendChild(el('span', 'card-group-count', `${cards.length} 张`));
      section.appendChild(head);

      const row = el('div', 'card-grid');
      cards.forEach((card) => row.appendChild(makeTile(card, positions.get(card.id))));
      section.appendChild(row);
      grid.appendChild(section);
    });
  }

  function renderDialog() {
    const dialog = $('#cardDialog');
    if (!dialog || !dialog.open) return;
    const list = groupedCards();
    const card = list[state.activeIndex];
    if (!card) {
      FA.ui.closeDialog(dialog);
      return;
    }

    const side =
      state.dialogSide === 'trained' || state.dialogSide === 'untrained'
        ? state.dialogSide
        : currentSide(card);
    const image = $('#cardDialogImage');
    const status = $('#cardDialogLoadStatus');
    const full = side === 'trained' ? card.trained || card.untrained : card.untrained || card.trained;
    const thumb =
      side === 'trained'
        ? card.trainedThumb || card.trained || card.untrainedThumb || card.untrained
        : card.untrainedThumb || card.untrained || card.trainedThumb || card.trained;
    if (image) {
      const fallback = placeholder('card', card.title);
      setPreviewImage(
        image,
        thumb || fallback,
        full || fallback,
        hasBothSides(card)
          ? `${card.title} ${side === 'trained' ? '特训后' : '特训前'}`
          : card.title,
        status,
      );
    }

    const title = $('#cardDialogTitle');
    if (title) title.textContent = card.title;
    const subtitle = $('#cardDialogSubtitle');
    if (subtitle) {
      subtitle.textContent = card.title;
    }

    const dialogStarsSide = Number(card.rarity) < 3 ? 'untrained' : side;
    fillStars($('#cardDialogRarity'), card, dialogStarsSide, 'card-dialog-stars');
    renderFacts(card, side);

    const sekai = $('#cardDialogSekaiLink');
    if (sekai) {
      if (card.sekaiUrl) {
        sekai.href = card.sekaiUrl;
        sekai.hidden = false;
      } else {
        sekai.removeAttribute('href');
        sekai.hidden = true;
      }
    }

    const sides = $('#cardDialogSides');
    if (sides) {
      sides.textContent = '';
      if (hasBothSides(card)) {
        [
          { value: 'untrained', label: '特训前' },
          { value: 'trained', label: '特训后' },
        ].forEach((item) => {
          const button = el(
            'button',
            `seg-btn${side === item.value ? ' is-active' : ''}`,
            item.label,
          );
          button.type = 'button';
          button.setAttribute('aria-selected', String(side === item.value));
          button.addEventListener('click', () => {
            state.dialogSide = item.value;
            renderDialog();
          });
          sides.appendChild(button);
        });
      }
    }
  }

  function routeIdFromLocation() {
    const match = DETAIL_PATH.exec(window.location.pathname);
    if (!match) return '';
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }

  function cardRouteId(card) {
    return String(card.sekaiCardId || '');
  }

  function cardDetailUrl(card) {
    return `/cards/${encodeURIComponent(cardRouteId(card))}`;
  }

  function findCardIndex(cardId) {
    if (!cardId) return -1;
    return groupedCards().findIndex(
      (card) => cardRouteId(card) === cardId || String(card.id) === cardId,
    );
  }

  function handleDialogClose() {
    if (!routeIdFromLocation()) return;
    if (window.history.state?.faDetail === 'cards') {
      window.history.back();
    } else {
      window.history.replaceState(null, '', '/cards');
    }
  }

  function openCardFromLocation() {
    if (document.body.dataset.page !== 'cards') return;
    const id = routeIdFromLocation();
    const dialog = $('#cardDialog');
    if (!id) {
      if (dialog && dialog.open) FA.ui.closeDialog(dialog);
      return;
    }
    if (dialog && dialog.open) {
      const current = groupedCards()[state.activeIndex];
      if (current && cardRouteId(current) === id) return;
    }
    const index = findCardIndex(id);
    if (index >= 0) openDialogAt(index, { push: false });
  }

  function openDialogAt(index, { push = true } = {}) {
    const list = groupedCards();
    const card = list[index];
    if (!card) return;
    state.activeIndex = index;
    state.dialogSide = starSideFor(card);
    FA.ui.openDialog($('#cardDialog'));
    renderDialog();
    if (push) {
      const url = cardDetailUrl(card);
      if (window.location.pathname !== url) {
        window.history.pushState({ faDetail: 'cards', id: cardRouteId(card) }, '', url);
      }
    }
  }

  function init() {
    const tabs = $('#cardTabs');
    tabs?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-view]');
      if (!button) return;
      state.view = button.dataset.view;
      FA.ui.$$('[data-view]', tabs).forEach((item) => {
        const active = item === button;
        item.classList.toggle('is-active', active);
        item.setAttribute('aria-selected', String(active));
      });
      render();
    });
    FA.ui.$$('[data-view]', tabs).forEach((item) => {
      const active = item.dataset.view === state.view;
      item.classList.toggle('is-active', active);
      item.setAttribute('aria-selected', String(active));
    });

    const dialog = $('#cardDialog');
    dialog?.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') FA.ui.closeDialog(dialog);
    });
    if (dialog && dialog.dataset.urlBound !== '1') {
      dialog.dataset.urlBound = '1';
      dialog.addEventListener('close', handleDialogClose);
    }
    if (!state.popBound) {
      state.popBound = true;
      window.addEventListener('popstate', openCardFromLocation);
    }
  }

  function mount(library) {
    state.cards = library && Array.isArray(library.cards) ? library.cards : [];
    const grid = $('#cardGrid');
    if (!grid) return;
    if (!state.bound || state.boundTo !== grid) {
      state.bound = true;
      state.boundTo = grid;
      init();
    }
    render();
    openCardFromLocation();
  }

  FA.cards = { mount };
})();
