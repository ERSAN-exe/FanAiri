(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, avatar, timeAgo, exactTime, toast } = FA.ui;

  const state = { items: [], sponsors: [] };

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(value) {
    try {
      const url = new URL(String(value || '').trim(), window.location.href);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
      return url.href;
    } catch {
      return '';
    }
  }

  function formatPlain(text) {
    let html = escapeHtml(text);
    html = html.replace(/`([^`]+)`/g, '<code>$1</code>');
    html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/__([^_]+)__/g, '<strong>$1</strong>');
    html = html.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
    html = html.replace(/(^|[^_])_([^_]+)_/g, '$1<em>$2</em>');
    return FA.reactions ? FA.reactions.renderHtml(html) : html;
  }

  function renderInline(text) {
    const source = String(text || '');
    const pattern = /!\[([^\]]*)\]\(([^)\s]+)\)|\[([^\]]+)\]\(([^)\s]+)\)/g;
    let html = '';
    let last = 0;
    let match;
    while ((match = pattern.exec(source))) {
      html += formatPlain(source.slice(last, match.index));
      if (match[1] !== undefined) {
        const alt = escapeHtml(match[1]);
        const url = safeUrl(match[2]);
        html += url
          ? `<img src="${escapeHtml(url)}" alt="${alt}" loading="lazy">`
          : escapeHtml(match[0]);
      } else {
        const url = safeUrl(match[4]);
        html += url
          ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${formatPlain(match[3])}</a>`
          : escapeHtml(match[0]);
      }
      last = match.index + match[0].length;
    }
    return html + formatPlain(source.slice(last));
  }

  function renderMarkdown(markdown) {
    const lines = String(markdown || '').replace(/\r\n?/g, '\n').split('\n');
    const html = [];
    let paragraph = [];
    let listType = '';
    let listItems = [];
    let code = null;

    const flushParagraph = () => {
      if (!paragraph.length) return;
      html.push(`<p>${paragraph.map(renderInline).join('<br>')}</p>`);
      paragraph = [];
    };
    const flushList = () => {
      if (!listType) return;
      html.push(`<${listType}>${listItems.join('')}</${listType}>`);
      listType = '';
      listItems = [];
    };

    for (const rawLine of lines) {
      const line = rawLine.replace(/\s+$/, '');
      if (code !== null) {
        if (/^```/.test(line.trim())) {
          html.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
          code = null;
        } else {
          code.push(rawLine);
        }
        continue;
      }
      if (/^```/.test(line.trim())) {
        flushParagraph();
        flushList();
        code = [];
        continue;
      }
      if (!line.trim()) {
        flushParagraph();
        flushList();
        continue;
      }
      const heading = /^(#{1,6})\s+(.*)$/.exec(line);
      if (heading) {
        flushParagraph();
        flushList();
        const level = heading[1].length;
        html.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
        continue;
      }
      if (/^---+$/.test(line.trim())) {
        flushParagraph();
        flushList();
        html.push('<hr>');
        continue;
      }
      if (/^\s*>\s?/.test(line)) {
        flushParagraph();
        flushList();
        html.push(`<blockquote>${renderInline(line.replace(/^\s*>\s?/, ''))}</blockquote>`);
        continue;
      }
      const unordered = /^\s*[-*+]\s+(.*)$/.exec(line);
      if (unordered) {
        flushParagraph();
        if (listType !== 'ul') {
          flushList();
          listType = 'ul';
        }
        listItems.push(`<li>${renderInline(unordered[1])}</li>`);
        continue;
      }
      const ordered = /^\s*\d+\.\s+(.*)$/.exec(line);
      if (ordered) {
        flushParagraph();
        if (listType !== 'ol') {
          flushList();
          listType = 'ol';
        }
        listItems.push(`<li>${renderInline(ordered[1])}</li>`);
        continue;
      }
      paragraph.push(line);
    }
    if (code !== null) html.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
    flushParagraph();
    flushList();
    return html.join('');
  }

  function renderSponsors() {
    const list = $('#sponsorList');
    if (!list) return;
    list.textContent = '';
    if (!state.sponsors.length) {
      list.appendChild(el('p', 'sponsor-empty', '赞助者名单暂时为空'));
      return;
    }
    state.sponsors.forEach((user) => {
      const card = el('span', 'sponsor-name');
      card.appendChild(avatar(user, 'avatar-sm'));
      card.appendChild(el('span', '', user.displayName || '匿名'));
      FA.ui.bindProfileHover(card, () => user);
      list.appendChild(card);
    });
  }

  function render() {
    const list = $('#announcementList');
    const empty = $('#announcementEmpty');
    if (!list) return;
    list.textContent = '';

    if (!state.items.length) {
      if (empty) empty.hidden = true;
      const emptyNode = el('div', 'empty-state announcement-empty-card');
      const icon = el('img', 'empty-icon-img');
      icon.src = '/assets/img/icon.svg';
      icon.alt = '';
      icon.loading = 'lazy';
      emptyNode.append(icon, el('p', '', '暂时没有公告'));
      list.appendChild(emptyNode);
      renderSponsors();
      return;
    }
    if (empty) empty.hidden = true;

    state.items.forEach((item) => {
      const card = el('article', `announcement${item.pinned ? ' is-pinned' : ''}`);
      const head = el('div', 'announcement-head');
      if (item.pinned) head.appendChild(el('span', 'announcement-pin', '置顶'));
      head.appendChild(el('h3', '', item.title));
      card.appendChild(head);
      const body = el('div', 'announcement-body markdown-body');
      body.innerHTML =
        FA.markdown && typeof FA.markdown.render === 'function'
          ? FA.markdown.render(item.markdown || item.body || '')
          : renderMarkdown(item.markdown || item.body || '');
      card.appendChild(body);
      const meta = el('div', 'announcement-meta');
      meta.appendChild(el('span', '', item.author ? item.author.displayName : '站长'));
      meta.appendChild(
        el(
          'span',
          '',
          item.updatedAt
            ? `${exactTime(item.createdAt)} 修改于 ${exactTime(item.updatedAt)}`
            : timeAgo(item.createdAt),
        ),
      );
      card.appendChild(meta);
      list.appendChild(card);
    });
    renderSponsors();
  }

  async function load() {
    const [announcementsResult, sponsorsResult] = await Promise.allSettled([
      FA.api.get('/api/announcements'),
      FA.api.get('/api/sponsors'),
    ]);
    if (announcementsResult.status === 'fulfilled') {
      const data = announcementsResult.value;
      state.items = data && Array.isArray(data.announcements) ? data.announcements : [];
    } else {
      state.items = [];
      toast(announcementsResult.reason?.message || '公告加载失败', 'error');
    }
    if (sponsorsResult.status === 'fulfilled') {
      const data = sponsorsResult.value;
      state.sponsors = data && Array.isArray(data.sponsors) ? data.sponsors : [];
    } else {
      state.sponsors = [];
    }
    render();
  }

  FA.announcements = { mount: load, refresh: load };
})();
