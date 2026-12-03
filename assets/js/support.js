(function () {
  const FA = (window.FA = window.FA || {});
  const { $, el, toast } = FA.ui;

  const state = {
    count: 0,
    busy: false,
    loaded: false,
  };

  function setCount(value) {
    const count = Number(value);
    state.count = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
    const node = $('#supportCount');
    if (node) node.textContent = state.count.toLocaleString('zh-CN');
  }

  async function loadCount() {
    try {
      const data = await FA.api.get('/api/support');
      setCount(data && data.count);
      state.loaded = true;
    } catch {

    }
  }

  function makeParticle(index) {
    const palette = (FA.config.palette || ['#FFAACC', '#33CCBB', '#FFCCAA']).slice();
    const particle = el('span', 'support-particle');
    const symbols = ['♡', '♥', '✦', '✧', '❀'];
    particle.textContent = symbols[index % symbols.length];
    particle.style.setProperty('--x', `${6 + Math.random() * 88}%`);
    particle.style.setProperty('--drift', `${-40 + Math.random() * 80}px`);
    particle.style.setProperty('--delay', `${Math.random() * 0.5}s`);
    particle.style.setProperty('--duration', `${1.6 + Math.random() * 1.5}s`);
    particle.style.setProperty('--size', `${13 + Math.random() * 22}px`);
    particle.style.setProperty('--color', palette[index % palette.length]);
    return particle;
  }

  function supportCopy() {
    const path = window.location.pathname.replace(/\/+$/, '') || '/';
<<<<<<< HEAD
    const sekai = path === '/sekai' || path.startsWith('/sekai/');
=======
    const sekai =
      document.body.dataset.page === 'sekai' ||
      path === '/home' ||
      path === '/mychibi' ||
      path === '/sekai' ||
      path.startsWith('/sekai/');
>>>>>>> c2aac65 (域名修复)
    return sekai
      ? {
          eyebrow: '以后也要继续支持大家哦！',
          title: '大家收到你的应援啦！',
        }
      : {
          eyebrow: '今后也要多多支持爱莉哦',
          title: '爱莉收到你的应援了',
        };
  }

  function playEffect(count) {
    const effect = $('#supportEffect');
    if (!effect) return;
    effect.textContent = '';
    effect.hidden = false;
    effect.classList.remove('is-active');
    void effect.offsetWidth;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const amount = reduced ? 10 : 42;
    for (let index = 0; index < amount; index += 1) {
      effect.appendChild(makeParticle(index));
    }

    const copy = supportCopy();
    const banner = el('div', 'support-effect-banner');
    banner.appendChild(el('span', 'support-effect-eyebrow', copy.eyebrow));
    banner.appendChild(el('strong', '', copy.title));
    banner.appendChild(el('span', 'support-effect-count', `第 ${count.toLocaleString('zh-CN')} 次应援`));
    effect.appendChild(banner);
    effect.classList.add('is-active');

    window.setTimeout(() => {
      effect.classList.remove('is-active');
      window.setTimeout(() => {
        effect.hidden = true;
        effect.textContent = '';
      }, 450);
    }, 2500);
  }

  async function support(event) {
    event.preventDefault();
    if (!FA.auth.requireUser('登录后才能为爱莉应援')) return;
    if (state.busy) return;
    state.busy = true;
    const button = $('#supportBtn');
    if (button) button.disabled = true;
    try {
      if (!state.loaded) await loadCount();
      const data = await FA.api.post('/api/support');
      setCount(data && data.count);
      playEffect(state.count);
      document.dispatchEvent(
        new CustomEvent('fa:support', { detail: { count: state.count, chibi: data?.chibi || null } }),
      );
    } catch (error) {
      toast(error.message || '应援失败，请稍后再试', 'error');
    } finally {
      state.busy = false;
      if (button) button.disabled = false;
    }
  }

  function mount() {
    const button = $('#supportBtn');
    if (!button) return;
    button.addEventListener('click', support);
    loadCount();
  }

  FA.support = { mount };
})();
