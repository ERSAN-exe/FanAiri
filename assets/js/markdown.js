(function () {
  const FA = (window.FA = window.FA || {});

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

  function renderInline(text, options = {}) {
    const source = String(text || '');
    const pattern = /!\[([^\]]*)\]\(([^)\s]+)\)|\[([^\]]+)\]\(([^)\s]+)\)/g;
    let html = '';
    let last = 0;
    let match;
    while ((match = pattern.exec(source))) {
      html += formatPlain(source.slice(last, match.index));
      if (match[1] !== undefined) {
        if (typeof options.imageResolver === 'function') {
          html += options.imageResolver(match[2], match[1]) || '';
        } else {
          const alt = escapeHtml(match[1]);
          const url = safeUrl(match[2]);
          html += url
            ? `<img src="${escapeHtml(url)}" alt="${alt}" loading="lazy" decoding="async">`
            : escapeHtml(match[0]);
        }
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

  function render(markdown, options = {}) {
    const lines = String(markdown || '').replace(/\r\n?/g, '\n').split('\n');
    const html = [];
    let paragraph = [];
    let listType = '';
    let listItems = [];
    let code = null;

    const flushParagraph = () => {
      if (!paragraph.length) return;
      html.push(`<p>${paragraph.map((line) => renderInline(line, options)).join('<br>')}</p>`);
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
        html.push(`<h${level}>${renderInline(heading[2], options)}</h${level}>`);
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
        html.push(`<blockquote>${renderInline(line.replace(/^\s*>\s?/, ''), options)}</blockquote>`);
        continue;
      }
      const unordered = /^\s*[-*+]\s+(.*)$/.exec(line);
      if (unordered) {
        flushParagraph();
        if (listType !== 'ul') {
          flushList();
          listType = 'ul';
        }
        listItems.push(`<li>${renderInline(unordered[1], options)}</li>`);
        continue;
      }
      const ordered = /^\s*\d+\.\s+(.*)$/.exec(line);
      if (ordered) {
        flushParagraph();
        if (listType !== 'ol') {
          flushList();
          listType = 'ol';
        }
        listItems.push(`<li>${renderInline(ordered[1], options)}</li>`);
        continue;
      }
      paragraph.push(line);
    }
    if (code !== null) html.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
    flushParagraph();
    flushList();
    return html.join('');
  }

  FA.markdown = { render, escapeHtml, renderInline };
})();
