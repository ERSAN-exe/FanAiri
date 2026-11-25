(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, avatar, toast, timeAgo, confirmAction } = FA.ui;

  const state = {
    messages: [],
    loading: false,
    sending: false,
    timer: null,
    roomCardTimer: null,
    cooldownUntil: 0,
    bound: false,
    boundTo: null,
    unsubscribeAuth: null,
    abortController: null,
  };

  const REACTION_IDS = Array.from({ length: 13 }, (_, index) => index + 1);
  const REACTION_PATTERN = /\[\[reaction(\d{5})\]\]/g;
  const reactionUrl = (id) => `/res/items/reactions/reaction${String(id).padStart(5, '0')}.PNG`;
  const SEND_COOLDOWN_MS = 5000;

  function removeMatch(text, match) {
    return `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`;
  }

  /**
   * 房间号必须在前，其余字段允许任意顺序。
   * 识别：5 位房间号 + 房间类型 + q1~q4 + 实效要求 + 附加文本。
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
      if (REACTION_IDS.includes(id)) {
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

  function buildReactionPicker() {
    const picker = $('#chatReactionPicker');
    if (!picker || picker.dataset.ready === '1') return;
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

    if (!state.messages.length) {
      if (empty) empty.hidden = false;
      return;
    }
    if (empty) empty.hidden = true;

    state.messages.forEach((message) => {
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
      if (message.mine) {
        const remove = el('button', 'chat-delete', '×');
        remove.type = 'button';
        remove.title = '删除这条消息';
        remove.setAttribute('aria-label', '删除这条消息');
        remove.addEventListener('click', () => removeMessage(message));
        meta.appendChild(remove);
      }
      bubbleWrap.appendChild(meta);
      const bubble = el('div', 'chat-bubble');
      if (renderMessageBody(bubble, message.body, message)) bubble.classList.add('is-room-card');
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

  function bind() {
    const form = $('#chatForm');
    const input = $('#chatInput');
    const counter = $('#chatCount');
    state.abortController?.abort();
    state.abortController = new AbortController();
    const { signal } = state.abortController;
    form?.addEventListener('submit', submitMessage);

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
    reactionBtn?.addEventListener('click', () => {
      if (!reactionPicker) return;
      const open = reactionPicker.hidden;
      reactionPicker.hidden = !open;
      reactionBtn.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener(
      'click',
      (event) => {
        if (!reactionPicker || reactionPicker.hidden) return;
        if (event.target.closest('#chatReactionPicker') || event.target.closest('#chatReactionBtn')) return;
        reactionPicker.hidden = true;
        reactionBtn?.setAttribute('aria-expanded', 'false');
      },
      { signal },
    );
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && reactionPicker && !reactionPicker.hidden) {
        reactionPicker.hidden = true;
        reactionBtn?.setAttribute('aria-expanded', 'false');
      }
    }, { signal });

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
