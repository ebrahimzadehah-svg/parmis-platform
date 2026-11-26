/* Website: the only client script (no framework). Disclosure menus (mega menu, language), mobile menu
   dialog, ARIA tabs, the module ecosystem and the flow animation trigger. Everything renders and is readable
   without this script; it only adds interaction. */

const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => Array.from(root.querySelectorAll<T>(sel) as NodeListOf<T>);

/* ------------------------------------------------------------------ disclosure menus (mega menu, language) */
function initMenus() {
  const triggers = $$<HTMLButtonElement>('[data-menu-trigger]');
  const panelOf = (b: HTMLButtonElement) => document.getElementById(b.getAttribute('aria-controls') || '');
  const close = (b: HTMLButtonElement, focus = false) => {
    const p = panelOf(b);
    if (!p || b.getAttribute('aria-expanded') !== 'true') return;
    b.setAttribute('aria-expanded', 'false');
    p.hidden = true;
    if (focus) b.focus();
  };
  let openedAt = 0;
  const open = (b: HTMLButtonElement) => {
    if (b.getAttribute('aria-expanded') !== 'true') openedAt = Date.now();
    triggers.forEach((o) => o !== b && close(o));
    const p = panelOf(b);
    if (!p) return;
    b.setAttribute('aria-expanded', 'true');
    p.hidden = false;
  };
  triggers.forEach((b) => {
    const p = panelOf(b);
    if (!p) return;
    const wrap = b.closest('[data-menu]') as HTMLElement | null;
    // a click right after hover-intent opened the menu keeps it open (no open-then-close flicker)
    b.addEventListener('click', () => {
      if (b.getAttribute('aria-expanded') !== 'true') open(b);
      else if (Date.now() - openedAt > 500) close(b);
    });
    b.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        open(b);
        p.querySelector<HTMLElement>('a, button')?.focus();
      }
    });
    // hover intent on fine pointers (desktop): open after 120 ms, close 220 ms after leaving
    let t: number | undefined;
    if (wrap && window.matchMedia('(hover: hover) and (pointer: fine)').matches && b.hasAttribute('data-hover')) {
      wrap.addEventListener('mouseenter', () => { clearTimeout(t); t = window.setTimeout(() => open(b), 120); });
      wrap.addEventListener('mouseleave', () => { clearTimeout(t); t = window.setTimeout(() => close(b), 220); });
    }
    // leaving the menu with Tab closes it
    wrap?.addEventListener('focusout', (e) => {
      const next = (e as FocusEvent).relatedTarget as Node | null;
      if (next && !wrap.contains(next)) close(b);
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    triggers.forEach((b) => {
      const p = panelOf(b);
      const inside = p && p.contains(document.activeElement);
      close(b, !!inside || document.activeElement === b);
    });
  });
  document.addEventListener('click', (e) => {
    triggers.forEach((b) => {
      const wrap = b.closest('[data-menu]');
      if (wrap && !wrap.contains(e.target as Node)) close(b);
    });
  });
}

/* ------------------------------------------------------------------ mobile menu (modal dialog) */
function initMobile() {
  const panel = document.getElementById('c-mobile');
  const opener = document.querySelector<HTMLButtonElement>('[data-mobile-open]');
  if (!panel || !opener) return;
  const focusables = () => $$<HTMLElement>('a[href], button:not([disabled]), summary', panel).filter((el) => el.offsetParent !== null);
  const close = () => {
    panel.hidden = true;
    opener.setAttribute('aria-expanded', 'false');
    document.documentElement.classList.remove('c-lock');
    opener.focus();
  };
  opener.addEventListener('click', () => {
    panel.hidden = false;
    opener.setAttribute('aria-expanded', 'true');
    document.documentElement.classList.add('c-lock');
    focusables()[0]?.focus();
  });
  $$('[data-mobile-close]', panel).forEach((b) => b.addEventListener('click', close));
  $$('a[href^="#"]', panel).forEach((a) => a.addEventListener('click', () => { panel.hidden = true; opener.setAttribute('aria-expanded', 'false'); document.documentElement.classList.remove('c-lock'); }));
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key !== 'Tab') return;
    const f = focusables();
    if (!f.length) return;
    const first = f[0];
    const last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  window.matchMedia('(min-width: 1024px)').addEventListener('change', (m) => { if (m.matches && !panel.hidden) close(); });
}

/* ------------------------------------------------------------------ tabs (automatic activation, arrows/Home/End) */
function initTabs() {
  $$('[data-tabs]').forEach((list) => {
    const tabs = $$<HTMLButtonElement>('[role="tab"]', list);
    const select = (tab: HTMLButtonElement, focus = true) => {
      tabs.forEach((t) => {
        const on = t === tab;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        const p = document.getElementById(t.getAttribute('aria-controls') || '');
        if (p) p.hidden = !on;
      });
      if (focus) tab.focus();
    };
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => select(t, false));
      t.addEventListener('keydown', (e) => {
        const rtl = getComputedStyle(list).direction === 'rtl';
        const next = rtl ? 'ArrowLeft' : 'ArrowRight';
        const prev = rtl ? 'ArrowRight' : 'ArrowLeft';
        let j = -1;
        if (e.key === next) j = (i + 1) % tabs.length;
        else if (e.key === prev) j = (i - 1 + tabs.length) % tabs.length;
        else if (e.key === 'Home') j = 0;
        else if (e.key === 'End') j = tabs.length - 1;
        if (j >= 0) { e.preventDefault(); select(tabs[j]); }
      });
    });
  });
}

/* ------------------------------------------------------------------ module ecosystem */
function initEcosystem() {
  $$('[data-eco]').forEach((root) => {
    const nodes = $$<HTMLButtonElement>('[data-eco-node]', root);
    const edges = $$<SVGPathElement>('[data-eco-edge]', root);
    const spokes = $$<SVGPathElement>('[data-eco-spoke]', root);
    const details = $$('[data-eco-detail]', root);
    const edgeDescs = $$('[data-eco-edge-desc]', root);
    const live = root.querySelector<HTMLElement>('[data-eco-live]');
    const count = root.querySelector<HTMLElement>('[data-eco-count]');
    const none = root.querySelector<HTMLElement>('[data-eco-none]');
    const modeBtns = $$<HTMLButtonElement>('[data-eco-mode]', root);
    const presets = $$<HTMLButtonElement>('[data-eco-preset]', root);
    const buildPanel = root.querySelector<HTMLElement>('[data-eco-build]');
    const detailPanel = root.querySelector<HTMLElement>('[data-eco-details]');
    let mode: 'explore' | 'build' = 'explore';
    let pinned = '';
    const active = new Set<string>(['finance']);

    const pair = (el: Element) => (el.getAttribute('data-eco-edge') || el.getAttribute('data-eco-edge-desc') || '').split('|');

    const showDetail = (slug: string) => {
      details.forEach((d) => { d.hidden = d.getAttribute('data-eco-detail') !== slug; });
    };
    const highlight = (slug: string) => {
      if (mode !== 'explore') return;
      if (!slug) {
        root.removeAttribute('data-focus');
        nodes.forEach((n) => n.classList.remove('is-hi'));
        edges.forEach((e) => e.classList.remove('is-hi'));
        showDetail(pinned || 'core');
        return;
      }
      const near = new Set<string>([slug]);
      edges.forEach((e) => {
        const [a, b] = pair(e);
        const on = a === slug || b === slug;
        e.classList.toggle('is-hi', on);
        if (on) { near.add(a); near.add(b); }
      });
      root.setAttribute('data-focus', slug);
      nodes.forEach((n) => n.classList.toggle('is-hi', near.has(n.dataset.ecoNode || '')));
      showDetail(slug);
    };
    const renderBuild = () => {
      nodes.forEach((n) => n.setAttribute('aria-pressed', String(active.has(n.dataset.ecoNode || ''))));
      let k = 0;
      edges.forEach((e) => { const [a, b] = pair(e); const on = active.has(a) && active.has(b); e.classList.toggle('is-on', on); });
      spokes.forEach((s) => s.classList.toggle('is-on', active.has(s.getAttribute('data-eco-spoke') || '')));
      edgeDescs.forEach((d) => { const [a, b] = pair(d); const on = active.has(a) && active.has(b); d.hidden = !on; if (on) k++; });
      if (count) count.textContent = String(k);
      if (none) none.hidden = k > 0;
      if (live) live.textContent = live.dataset.tpl!.replace('{m}', String(active.size)).replace('{c}', String(k));
      presets.forEach((p) => {
        const set = (p.dataset.ecoPreset || '').split(',');
        p.setAttribute('aria-pressed', String(set.length === active.size && set.every((s) => active.has(s))));
      });
    };
    const setMode = (m: 'explore' | 'build') => {
      mode = m;
      root.dataset.mode = m;
      modeBtns.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.ecoMode === m)));
      if (buildPanel) buildPanel.hidden = m !== 'build';
      if (detailPanel) detailPanel.hidden = m !== 'explore';
      if (m === 'build') {
        root.removeAttribute('data-focus');
        nodes.forEach((n) => n.classList.remove('is-hi', 'is-sel'));
        edges.forEach((e) => e.classList.remove('is-hi'));
        renderBuild();
      } else {
        nodes.forEach((n) => n.removeAttribute('aria-pressed'));
        edges.forEach((e) => e.classList.remove('is-on'));
        spokes.forEach((s) => s.classList.remove('is-on'));
        showDetail(pinned || 'core');
      }
    };

    nodes.forEach((n) => {
      const slug = n.dataset.ecoNode || '';
      n.addEventListener('mouseenter', () => highlight(slug));
      n.addEventListener('focus', () => highlight(slug));
      n.addEventListener('mouseleave', () => highlight(pinned));
      n.addEventListener('blur', () => highlight(pinned));
      n.addEventListener('click', () => {
        if (mode === 'build') {
          if (active.has(slug)) active.delete(slug); else active.add(slug);
          renderBuild();
          return;
        }
        pinned = pinned === slug ? '' : slug;
        nodes.forEach((o) => o.classList.toggle('is-sel', o.dataset.ecoNode === pinned));
        highlight(pinned || slug);
      });
    });
    // radiogroup with arrow keys
    modeBtns.forEach((b, i) => {
      b.addEventListener('click', () => setMode(b.dataset.ecoMode as 'explore' | 'build'));
      b.addEventListener('keydown', (e) => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
        e.preventDefault();
        const o = modeBtns[(i + 1) % modeBtns.length];
        o.focus();
        setMode(o.dataset.ecoMode as 'explore' | 'build');
      });
    });
    presets.forEach((p) => p.addEventListener('click', () => {
      active.clear();
      (p.dataset.ecoPreset || '').split(',').forEach((s) => s && active.add(s));
      renderBuild();
    }));
    root.querySelector('[data-eco-reset]')?.addEventListener('click', () => { active.clear(); active.add('finance'); renderBuild(); });
    root.classList.add('is-ready');
  });
}

/* ------------------------------------------------------------------ flows: animate only while visible */
function initFlows() {
  const els = $$('.flows');
  if (!els.length || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('is-playing')); return; }
  const io = new IntersectionObserver((entries) => entries.forEach((en) => en.target.classList.toggle('is-playing', en.isIntersecting)), { rootMargin: '0px 0px -10% 0px' });
  els.forEach((e) => io.observe(e));
}

/* ------------------------------------------------------------------ remember a manual language choice (root chooser) */
function initLang() {
  $$<HTMLAnchorElement>('a[hreflang]').forEach((a) => a.addEventListener('click', () => {
    try { localStorage.setItem('pax-lang', a.hreflang); } catch { /* storage unavailable */ }
  }));
}

initLang();
initMenus();
initMobile();
initTabs();
initEcosystem();
initFlows();

export {};
