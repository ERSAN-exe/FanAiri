(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, avatar, toast, timeAgo, confirmAction, closeDialog } = FA.ui;

  const state = {
    messages: [],
    loading: false,
    sending: false,
    timer: null,
    roomCardTimer: null,
    cooldownUntil: 0,
    contentFilter: 'all',
    searchBusy: false,
    bound: false,
    boundTo: null,
    unsubscribeAuth: null,
    abortController: null,
  };

  let REACTION_IDS = [];
  const REACTION_PATTERN = /\[\[reaction(\d{5})\]\]/g;
  const REACTION_ONLY_PATTERN = /^(?:\s*\[\[reaction\d{5}\]\]\s*)+$/;
  const reactionUrl = (id) => `/res/items/reactions/reaction${String(id).padStart(5, '0')}.png`;
  const SEND_COOLDOWN_MS = 5000;
  const DELETE_WINDOW_MS = 2 * 60 * 1000;
  const CONTENT_FILTERS = new Set(['all', 'room', 'chat']);

  function removeMatch(text, match) {
    return `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`;
  }

  /**
   * 房间号必须在前，其余字段允许任意顺序
   * 识别：5 位房间号 + 房间类型 + q1~q4 + 实效要求 + 附加文本
   */
  function parseRoomCard(text) {
    const source = String(text || '').trim();
    if (!source) return null;
    const roomMatch = /(\d{5})/.exec(source);
    if (!roomMatch) return null;
    const room = roomMatch[1];
    const before = source.slice(0, roomMatch.index).trim();
    let rest = source.slice(roomMatch.index + roomMatch[0].length);

    const vehicleMatch = /(🐉|🦐|🍕)/u.exec(rest);
    if (!vehicleMatch) return null;
    const vehicle = vehicleMatch[1];
    rest = removeMatch(rest, vehicleMatch);

    const requirementMatch = /(?:无要求|不卡|\d{2,3}\s*[+＋]?)/.exec(rest);
    if (!requirementMatch) return null;
    const requirement = requirementMatch[0].replace(/\s+/g, '').replace('＋', '+');

    const queueMatch = /[qQ]\s*([1-4])/.exec(rest);
    if (!queueMatch) return null;
    const queue = queueMatch[1];
    [queueMatch, requirementMatch]
      .slice()
      .sort((a, b) => b.index - a.index)
      .forEach((match) => {
        rest = removeMatch(rest, match);
      });

    const extra = rest
      .replace(/[（(]\s*[)）]/g, ' ')
      .replace(/^[\s,，、;；:：|/\\\-–—（(]+|[\s,，、;；:：|/\\\-–—）)]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    return {
      room,
      vehicle,
      queue: Number(queue),
      requirement,
      extra,
      before,
      after: '',
    };
  }

  function isRoomCardMessage(message) {
    return Boolean(message && parseRoomCard(message.body));
  }

  function isReactionOnlyMessage(body) {
    return REACTION_ONLY_PATTERN.test(String(body || ''));
  }

  function filterMessages(messages) {
    if (state.contentFilter === 'room') return messages.filter(isRoomCardMessage);
    if (state.contentFilter === 'chat') return messages.filter((message) => !isRoomCardMessage(message));
    return messages;
  }

  function canDeleteMessage(message) {
    if (!message || !message.mine) return false;
    const stamp = Date.parse(message.createdAt);
    if (!Number.isFinite(stamp)) return false;
    const age = Date.now() - stamp;
    return age >= -1000 && age <= DELETE_WINDOW_MS;
  }

  function fmtDateTime(iso) {
    const stamp = Date.parse(iso);
    if (!Number.isFinite(stamp)) return '—';
    const date = new Date(stamp);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
      date.getDate(),
    ).padStart(2, '0')} ${String(date.getHours()).padStart(2, '0')}:${String(
      date.getMinutes(),
    ).padStart(2, '0')}`;
  }
  function roomCardAge(createdAt) {
    const stamp = Date.parse(createdAt);
    if (!Number.isFinite(stamp)) return '';
    const seconds = Math.max(0, Math.floor((Date.now() - stamp) / 1000));
    if (seconds < 60) return `${seconds}秒前`;
    const minutes = Math.floor(seconds / 60);
    if (seconds <= 5 * 60) return `${minutes}分${seconds % 60}秒前`;
    if (minutes < 60) return `${minutes}分钟前`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}小时前`;
    return `${Math.floor(hours / 24)}天前`;
  }

  function makeRoomCard(info, message) {
    const card = el('article', 'chat-room-card');
    card.appendChild(el('strong', 'chat-room-card-title', `${info.room} 缺${info.queue}人`));
    card.appendChild(el('span', 'chat-room-card-car', `${info.vehicle}车`));
    const requirement = el('p');
    requirement.appendChild(el('strong', '', '实效要求：'));
    requirement.appendChild(document.createTextNode(info.requirement));
    card.appendChild(requirement);
    const extra = el('p');
    extra.appendChild(el('strong', '', '附加内容：'));
    extra.appendChild(document.createTextNode(info.extra || '无'));
    card.appendChild(extra);
    const age = el('time', '', roomCardAge(message?.createdAt));
    if (message?.createdAt) {
      age.dateTime = message.createdAt;
      age.dataset.roomCreatedAt = message.createdAt;
    }
    card.appendChild(age);
    return card;
  }

  function updateRoomCardAges() {
    document.querySelectorAll('.chat-room-card time[data-room-created-at]').forEach((node) => {
      const next = roomCardAge(node.dataset.roomCreatedAt);
      if (next) node.textContent = next;
    });
  }

  function renderTextWithReactions(node, body) {
    const text = String(body || '');
    let last = 0;
    let match;
    REACTION_PATTERN.lastIndex = 0;
    while ((match = REACTION_PATTERN.exec(text))) {
      if (match.index > last) {
        node.appendChild(el('span', 'chat-text', text.slice(last, match.index)));
      }
      const id = Number(match[1]);
      if (Number.isInteger(id) && id > 0) {
        const image = el('img', 'chat-reaction');
        image.src = reactionUrl(id);
        image.alt = `表情包 ${id}`;
        image.loading = 'lazy';
        node.appendChild(image);
      } else {
        node.appendChild(el('span', 'chat-text', match[0]));
      }
      last = match.index + match[0].length;
    }
    if (last < text.length) node.appendChild(el('span', 'chat-text', text.slice(last)));
  }

  function renderMessageBody(node, body, message) {
    const text = String(body || '');
    const room = parseRoomCard(text);
    if (!room) {
      renderTextWithReactions(node, text);
      return false;
    }
    if (room.before.trim()) renderTextWithReactions(node, room.before.trim());
    node.appendChild(makeRoomCard(room, message));
    if (room.after.trim()) renderTextWithReactions(node, room.after.trim());
    return true;
  }

  async function buildReactionPicker() {
    const picker = $('#chatReactionPicker');
    if (!picker || picker.dataset.ready === '1') return;
    if (FA.reactions) {
      await FA.reactions.load();
      REACTION_IDS = FA.reactions.IDS;
    }
    if (picker.dataset.ready === '1') return;
    picker.dataset.ready = '1';
    REACTION_IDS.forEach((id) => {
      const button = el('button', 'chat-reaction-option');
      button.type = 'button';
      button.title = `插入表情包 ${id}`;
      button.setAttribute('aria-label', `插入表情包 ${id}`);
      const image = el('img');
      image.src = reactionUrl(id);
      image.alt = '';
      image.loading = 'lazy';
      button.appendChild(image);
      button.addEventListener('click', () => {
        insertReaction(id);
        picker.hidden = true;
        $('#chatReactionBtn')?.setAttribute('aria-expanded', 'false');
      });
      picker.appendChild(button);
    });
  }

  function insertReaction(id) {
    const input = $('#chatInput');
    if (!input || input.disabled) return;
    const token = `[[reaction${String(id).padStart(5, '0')}]]`;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    input.value = `${input.value.slice(0, start)}${token}${input.value.slice(end)}`;
    const next = start + token.length;
    input.focus();
    input.setSelectionRange(next, next);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function isNearBottom(list) {
    return list.scrollHeight - list.scrollTop - list.clientHeight < 60;
  }

  function scrollToBottom() {
    const list = $('#chatMessages');
    if (list) list.scrollTop = list.scrollHeight;
  }

  function messageTime(message) {
    const stamp = Date.parse(message.createdAt);
    if (!Number.isFinite(stamp)) return '';
    const date = new Date(stamp);
    return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  }

  async function removeMessage(message) {
    const confirmed = await confirmAction({
      title: '删除消息',
      message: '确定要删除这条消息吗？',
      okText: '删除',
    });
    if (!confirmed) return;
    try {
      await FA.api.del(`/api/chat/${encodeURIComponent(message.id)}`);
      toast('消息已删除', 'success');
      await load();
    } catch (error) {
      toast(error.message || '删除失败', 'error');
    }
  }

  function renderMessages({ forceBottom = false } = {}) {
    const list = $('#chatMessages');
    const empty = $('#chatEmpty');
    if (!list) return;
    const nearBottom = forceBottom || isNearBottom(list);
    const previousScroll = list.scrollTop;
    list.textContent = '';

    const visibleMessages = filterMessages(state.messages);
    if (!visibleMessages.length) {
      if (empty) {
        empty.hidden = false;
        const text = empty.querySelector('p');
        if (text) {
          text.textContent = state.messages.length
            ? state.contentFilter === 'room'
              ? '当前筛选下没有房间号卡片'
              : '当前筛选下没有普通聊天'
            : '还没有人发言，来开启第一句吧';
        }
      }
      return;
    }
    if (empty) empty.hidden = true;

    visibleMessages.forEach((message) => {
      const card = el('article', `chat-message${message.mine ? ' is-mine' : ''}`);
      card.dataset.id = message.id;

      const avatarWrap = el('div', 'chat-avatar-wrap');
      avatarWrap.appendChild(avatar(message.author, 'avatar-sm'));
      card.appendChild(avatarWrap);

      const bubbleWrap = el('div', 'chat-bubble-wrap');
      const meta = el('div', 'chat-meta');
      const authorName = el('strong', 'chat-author', message.author ? message.author.displayName : '—');
      if (message.author) FA.ui.bindProfileHover(authorName, () => message.author);
      meta.appendChild(authorName);
      if (message.author && message.author.isOwner) {
        meta.appendChild(el('span', 'tag owner-tag', '站长'));
      } else if (message.author && message.author.isAdmin) {
        meta.appendChild(el('span', 'tag admin-tag', '管理员'));
      }
      if (message.author && message.author.isSponsor) {
        meta.appendChild(el('span', 'tag sponsor-tag', '赞助者'));
      }
      if (message.author && message.author.isArtist) {
        meta.appendChild(el('span', 'tag artist-tag', '画师'));
      }
      const time = el('time', '', messageTime(message));
      time.title = timeAgo(message.createdAt);
      meta.appendChild(time);
      if (canDeleteMessage(message)) {
        const remove = el('button', 'chat-delete', '×');
        remove.type = 'button';
        remove.title = '撤回这条消息（发送后 2 分钟内）';
        remove.setAttribute('aria-label', '撤回这条消息');
        remove.addEventListener('click', () => removeMessage(message));
        meta.appendChild(remove);
      }
      bubbleWrap.appendChild(meta);
      const bubble = el('div', 'chat-bubble');
      if (renderMessageBody(bubble, message.body, message)) bubble.classList.add('is-room-card');
      else if (isReactionOnlyMessage(message.body)) bubble.classList.add('is-reaction-only');
      bubbleWrap.appendChild(bubble);
      card.appendChild(bubbleWrap);
      list.appendChild(card);
    });

    if (nearBottom) scrollToBottom();
    else list.scrollTop = previousScroll;
    updateRoomCardAges();
  }

  async function load({ initial = false } = {}) {
    if (state.loading) return;
    state.loading = true;
    try {
      const data = await FA.api.get('/api/chat');
      state.messages = data && Array.isArray(data.messages) ? data.messages : [];
      renderMessages({ forceBottom: initial });
    } catch (error) {
      if (initial) toast(error.message || '聊天室加载失败', 'error');
    } finally {
      state.loading = false;
    }
  }

  function syncComposer() {
    const form = $('#chatForm');
    const input = $('#chatInput');
    const hint = $('#chatLoginHint');
    const button = $('#chatSend');
    const logged = FA.auth.isLoggedIn();
    if (form) form.hidden = !logged;
    if (hint) hint.hidden = logged;
    if (input) {
      input.disabled = !logged;
      if (logged) input.focus({ preventScroll: true });
    }
    if (button) button.disabled = !logged || state.sending;
  }

  async function submitMessage(event) {
    event.preventDefault();
    if (!FA.auth.requireUser('登录后即可加入聊天室')) return;
    const input = $('#chatInput');
    const button = $('#chatSend');
    const body = input ? input.value.trim() : '';
    if (!body || state.sending) return;
    const remaining = state.cooldownUntil - Date.now();
    if (remaining > 0) {
      toast(`发送太快了，请 ${Math.ceil(remaining / 1000)} 秒后再试`, 'error');
      return;
    }
    if (body.length > 500) {
      toast('消息不能超过 500 个字', 'error');
      return;
    }
    state.sending = true;
    if (input) input.disabled = true;
    if (button) {
      button.disabled = true;
      button.textContent = '发送中…';
    }
    try {
      const data = await FA.api.post('/api/chat', { body });
      if (input) {
        input.value = '';
        input.style.height = '';
      }
      const counter = $('#chatCount');
      if (counter) counter.textContent = '0 / 500';
      if (data && data.message) {
        state.cooldownUntil = Date.now() + SEND_COOLDOWN_MS;
        state.messages.push(data.message);
        renderMessages({ forceBottom: true });
      } else {
        await load();
      }
    } catch (error) {
      toast(error.message || '发送失败，请稍后再试', 'error');
    } finally {
      state.sending = false;
      if (input) input.disabled = false;
      if (button) {
        button.disabled = false;
        button.textContent = '发送';
      }
    }
  }

  function setToolsMenu(open) {
    const menu = $('#chatToolsMenu');
    const button = $('#chatToolsBtn');
    if (!menu || !button) return;
    menu.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', open ? '关闭聊天工具菜单' : '打开聊天工具菜单');
  }

  function setReactionPicker(open) {
    const picker = $('#chatReactionPicker');
    const button = $('#chatReactionBtn');
    if (!picker || !button) return;
    picker.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  }

  function closeChatMenus() {
    setToolsMenu(false);
    setReactionPicker(false);
  }

  function renderSearchResults(messages) {
    const results = $('#chatSearchResults');
    if (!results) return;
    results.textContent = '';
    messages.forEach((message) => {
      const card = el('article', 'chat-search-result');
      const head = el('div', 'chat-search-result-head');
      const author = el('strong', '', message.author ? message.author.displayName : '—');
      if (message.author) FA.ui.bindProfileHover(author, () => message.author);
      head.appendChild(author);
      if (message.author?.username) head.appendChild(el('span', '', `@${message.author.username}`));
      head.appendChild(el('time', '', fmtDateTime(message.createdAt)));
      card.appendChild(head);
      const body = el('div', 'chat-search-result-body');
      if (renderMessageBody(body, message.body, message)) body.classList.add('is-room-card');
      card.appendChild(body);
      results.appendChild(card);
    });
    updateRoomCardAges();
  }

  function openChatSearch() {
    setToolsMenu(false);
    const dialog = $('#chatSearchDialog');
    if (!dialog) return;
    FA.ui.openDialog(dialog);
    window.setTimeout(() => $('#chatSearchQuery')?.focus(), 50);
  }

  function resetChatSearch() {
    const form = $('#chatSearchForm');
    form?.reset();
    const results = $('#chatSearchResults');
    if (results) results.textContent = '';
    const status = $('#chatSearchStatus');
    if (status) status.textContent = '请输入至少一个搜索条件';
    $('#chatSearchQuery')?.focus();
  }

  async function searchChat(event) {
    event.preventDefault();
    if (state.searchBusy) return;
    const query = String($('#chatSearchQuery')?.value || '').trim();
    const user = String($('#chatSearchUser')?.value || '').trim();
    const room = String($('#chatSearchRoom')?.value || '').trim();
    const fromDate = String($('#chatSearchFrom')?.value || '');
    const toDate = String($('#chatSearchTo')?.value || '');
    const status = $('#chatSearchStatus');
    const results = $('#chatSearchResults');
    if (!query && !user && !room && !fromDate && !toDate) {
      if (status) status.textContent = '请至少填写一个搜索条件';
      return;
    }
    if (room && !/^\d{5}$/.test(room)) {
      if (status) status.textContent = '房间号需要填写 5 位数字';
      return;
    }
    if (fromDate && toDate && fromDate > toDate) {
      if (status) status.textContent = '开始日期不能晚于结束日期';
      return;
    }
    const toIso = (value, endOfDay = false) => {
      if (!value) return '';
      const date = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00'}`);
      return Number.isFinite(date.getTime()) ? date.toISOString() : '';
    };
    const params = new URLSearchParams({
      q: query,
      user,
      room,
      from: toIso(fromDate),
      to: toIso(toDate, true),
    });
    state.searchBusy = true;
    const submit = $('#chatSearchSubmit');
    if (submit) {
      submit.disabled = true;
      submit.textContent = '搜索中…';
    }
    if (status) status.textContent = '正在搜索聊天记录…';
    if (results) results.textContent = '';
    try {
      const data = await FA.api.get(`/api/chat/search?${params.toString()}`);
      const messages = data && Array.isArray(data.messages) ? data.messages : [];
      renderSearchResults(messages);
      if (status) {
        status.textContent = messages.length
          ? `找到 ${messages.length} 条记录（最多显示最近 100 条）`
          : '没有找到匹配的聊天记录';
      }
    } catch (error) {
      if (status) status.textContent = error.message || '搜索失败，请稍后再试';
    } finally {
      state.searchBusy = false;
      if (submit) {
        submit.disabled = false;
        submit.textContent = '搜索';
      }
    }
  }

  function bind() {
    const form = $('#chatForm');
    const input = $('#chatInput');
    const counter = $('#chatCount');
    state.abortController?.abort();
    state.abortController = new AbortController();
    const { signal } = state.abortController;
    form?.addEventListener('submit', submitMessage);

    const chatShell = document.querySelector('.chat-shell');
    chatShell?.addEventListener(
      'wheel',
      (event) => {
        const list = $('#chatMessages');
        if (!list || event.target.closest('.chat-messages')) return;
        if (list.scrollHeight <= list.clientHeight) return;
        const step =
          event.deltaMode === 1
            ? 16
            : event.deltaMode === 2
              ? list.clientHeight
              : event.deltaY;
        const before = list.scrollTop;
        list.scrollTop += step;
        if (list.scrollTop !== before) event.preventDefault();
      },
      { signal, passive: false },
    );

    input?.addEventListener('input', () => {
      if (counter) counter.textContent = `${input.value.length} / 500`;
      input.style.height = '';
      input.style.height = `${Math.min(input.scrollHeight, 120)}px`;
    });

    input?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
        event.preventDefault();
        form?.requestSubmit();
      }
    });

    buildReactionPicker();
    const reactionBtn = $('#chatReactionBtn');
    const reactionPicker = $('#chatReactionPicker');
    const toolsBtn = $('#chatToolsBtn');
    const toolsMenu = $('#chatToolsMenu');
    reactionPicker?.addEventListener(
      'wheel',
      (event) => {
        if (!event.deltaY) return;
        event.preventDefault();
        event.stopPropagation();
        if (reactionPicker.scrollHeight <= reactionPicker.clientHeight) return;
        const step =
          event.deltaMode === 1
            ? 16
            : event.deltaMode === 2
              ? reactionPicker.clientHeight
              : event.deltaY;
        reactionPicker.scrollTop += step;
      },
      { signal, passive: false },
    );
    let pickerTouchY = 0;
    let pickerTouchScroll = 0;
    reactionPicker?.addEventListener(
      'touchstart',
      (event) => {
        if (event.touches.length !== 1) return;
        pickerTouchY = event.touches[0].clientY;
        pickerTouchScroll = reactionPicker.scrollTop;
      },
      { signal, passive: true },
    );
    reactionPicker?.addEventListener(
      'touchmove',
      (event) => {
        if (event.touches.length !== 1) return;
        event.preventDefault();
        event.stopPropagation();
        if (reactionPicker.scrollHeight <= reactionPicker.clientHeight) return;
        reactionPicker.scrollTop = pickerTouchScroll - (event.touches[0].clientY - pickerTouchY);
      },
      { signal, passive: false },
    );
    reactionBtn?.addEventListener('click', async () => {
      if (!reactionPicker) return;
      await buildReactionPicker();
      const open = reactionPicker.hidden;
      setReactionPicker(open);
      if (open) setToolsMenu(false);
    });
    toolsBtn?.addEventListener('click', () => {
      if (!toolsMenu) return;
      const open = toolsMenu.hidden;
      setToolsMenu(open);
      if (open) setReactionPicker(false);
    });
    $('#chatFilterOptions')?.addEventListener('click', (event) => {
      const target = event.target.closest('[data-chat-filter]');
      if (!target || !CONTENT_FILTERS.has(target.dataset.chatFilter)) return;
      state.contentFilter = target.dataset.chatFilter;
      document.querySelectorAll('[data-chat-filter]').forEach((button) => {
        const active = button.dataset.chatFilter === state.contentFilter;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', String(active));
      });
      renderMessages();
    });
    $('#chatSearchOpen')?.addEventListener('click', openChatSearch);
    $('#chatSearchForm')?.addEventListener('submit', searchChat);
    $('#chatSearchReset')?.addEventListener('click', resetChatSearch);
    const searchDialog = $('#chatSearchDialog');
    searchDialog?.addEventListener(
      'click',
      (event) => {
        if (event.target === searchDialog || event.target.closest('[data-close]')) {
          closeDialog(searchDialog);
        }
      },
      { signal },
    );
    document.addEventListener(
      'click',
      (event) => {
        const inTools = event.target.closest('#chatToolsMenu, #chatToolsBtn');
        const inReaction = event.target.closest('#chatReactionPicker, #chatReactionBtn');
        if (!inTools && toolsMenu && !toolsMenu.hidden) setToolsMenu(false);
        if (!inReaction && reactionPicker && !reactionPicker.hidden) setReactionPicker(false);
      },
      { signal },
    );
    document.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape') closeChatMenus();
      },
      { signal },
    );

    $('#chatLoginBtn')?.addEventListener('click', () => FA.auth.openAuth('login'));

    if (state.unsubscribeAuth) state.unsubscribeAuth();
    state.unsubscribeAuth = FA.auth.onChange(() => {
      syncComposer();
      load();
    });

    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.visibilityState === 'visible') load();
      },
      { signal },
    );
  }

  function unmount() {
    closeChatMenus();
    closeDialog($('#chatSearchDialog'));
    if (state.timer) clearInterval(state.timer);
    state.timer = null;
    if (state.roomCardTimer) clearInterval(state.roomCardTimer);
    state.roomCardTimer = null;
    if (state.unsubscribeAuth) {
      state.unsubscribeAuth();
      state.unsubscribeAuth = null;
    }
    state.abortController?.abort();
    state.abortController = null;
    state.bound = false;
    state.boundTo = null;
  }

  function mount() {
    const list = $('#chatMessages');
    if (!list) return;
    syncComposer();
    if (!state.bound || state.boundTo !== list) {
      if (state.timer) clearInterval(state.timer);
      state.bound = true;
      state.boundTo = list;
      load({ initial: true });
      bind();
    } else {
      load();
    }
    if (state.timer) clearInterval(state.timer);
    state.timer = window.setInterval(() => load(), 5000);
    if (state.roomCardTimer) clearInterval(state.roomCardTimer);
    state.roomCardTimer = window.setInterval(updateRoomCardAges, 1000);
  }

  FA.chat = { mount, unmount, refresh: load };
})();
