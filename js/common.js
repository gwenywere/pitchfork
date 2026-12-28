// Shared helpers: language, number formats, tabs, tooltips, legends, chart/table toggle.
// The page comes in English (/pitchfork/) and Spanish (/pitchfork/es/); <html lang> picks the
// language and <html data-root> says where the shared data/ folder is.
window.BG = window.BG || {};
BG.DATA_V = '9';   // bump when data/*.json is rebuilt, so browsers don't mix new code with old data
BG.lang = document.documentElement.lang === 'en' ? 'en' : 'es';
BG.EN = BG.lang === 'en';
BG.tr = (es, en) => (BG.EN ? en : es);
BG.ROOT = document.documentElement.dataset.root || '';

// ---------- numbers. es-ES: decimal comma, no thousands separator below 10 000 (as the RAE
// recommends), space before %. en: 1,824.5 and 12%.
const esLoc = d3.formatLocale({ decimal: ',', thousands: '.', grouping: [3], currency: ['', ' €'] });
BG.n = (v, d = 1) => {
  if (v == null || Number.isNaN(v)) return '—';
  if (BG.EN) return d3.format(`,.${d}f`)(v);
  const s = esLoc.format(`,.${d}f`)(v);
  return Math.abs(v) < 10000 ? s.replace(/\./g, '') : s;
};
BG.int = (v) => BG.n(v, 0);
BG.PCT = BG.tr(' %', '%');
BG.pct = (v, d) => {
  if (v == null) return '—';
  if (d == null) d = v !== 0 && Math.abs(v) < 1 ? 1 : Math.abs(v) < 10 ? 1 : 0;
  return BG.n(v, d);
};
BG.sgn = (v, d = 2) => v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + BG.n(Math.abs(v), d);
BG.MONTHS = BG.tr(['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
  ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']);
BG.MON = BG.tr(['ene.', 'feb.', 'mar.', 'abr.', 'may.', 'jun.', 'jul.', 'ago.', 'sept.', 'oct.', 'nov.', 'dic.'],
  ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
BG.dateTxt = (iso) => {
  if (!iso) return '—';
  const [y, m, d] = iso.split('-').map(Number);
  return BG.EN ? `${BG.MONTHS[m - 1]} ${d}, ${y}` : `${d} de ${BG.MONTHS[m - 1]} de ${y}`;
};
BG.monthTxt = (ym) => { const [y, m] = ym.split('-').map(Number); return `${BG.MON[m - 1]} ${y}`; };
const regionNames = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames([BG.lang], { type: 'region' }) : null;
BG.country = (code) => { if (!code) return ''; try { return (regionNames && regionNames.of(code)) || code; } catch (e) { return code; } };
// Genre names come from the data in Spanish.
const GENRE_EN = { 'Electrónica': 'Electronic', 'Sin etiqueta': 'Untagged' };
BG.genre = (g) => (BG.EN && GENRE_EN[g]) || g;

// ---------- DOM
BG.el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
BG.css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
BG.width = (el, min = 280) => Math.max(min, el.clientWidth || el.parentElement.clientWidth || min);

// Fill every [data-k="a.b.c"] with a value from obj (numbers formatted, optional data-u suffix).
BG.fill = (root, obj, fmt = {}) => {
  root.querySelectorAll('[data-k]').forEach((el) => {
    const k = el.dataset.k;
    let v = k in fmt ? fmt[k] : k.split('.').reduce((o, p) => (o == null ? o : o[p]), obj);
    if (typeof v === 'number') v = Number.isInteger(v) ? BG.int(v) : BG.pct(v);
    if (v == null) return;
    el.textContent = v + (el.dataset.u || '');
  });
};

// ---------- tooltip: title, then rows of [key colour | null, label, value]
BG.tip = (el) => {
  const tt = BG.el('div', 'bg-tt'); tt.hidden = true; el.append(tt);
  return {
    show(event, title, rows) {
      tt.replaceChildren(BG.el('div', 'bg-tt-t', title));
      for (const [col, label, value] of rows) {
        const r = BG.el('div', 'bg-tt-row');
        if (col) { const k = BG.el('span', 'bg-tt-key'); k.style.background = col; r.append(k); }
        if (value != null) r.append(BG.el('b', null, value));
        r.append(document.createTextNode(label));
        tt.append(r);
      }
      tt.hidden = false;
      let px, py;
      if (event && event.type && event.type.startsWith('focus')) {
        const b = event.target.getBoundingClientRect(), e = el.getBoundingClientRect();
        px = b.left - e.left + b.width / 2; py = b.top - e.top + b.height / 2;
      } else [px, py] = d3.pointer(event, el);
      const w = tt.offsetWidth, W = el.clientWidth;
      tt.style.left = Math.max(0, Math.min(W - w, px + 12)) + 'px';
      tt.style.top = (py + 14) + 'px';
    },
    hide() { tt.hidden = true; }
  };
};
// Make SVG hit areas reachable by keyboard and show the same tooltip on focus.
BG.hover = (sel, tip, content) => sel
  .attr('tabindex', 0).attr('role', 'img').attr('aria-label', (d) => { const [t, rows] = content(d); return t + ': ' + rows.map((r) => (r[2] ?? '') + ' ' + r[1]).join(', '); })
  .on('mousemove focus', (event, d) => { const [t, rows] = content(d); tip.show(event, t, rows); })
  .on('mouseleave blur', () => tip.hide());

// ---------- legend: [{label, color, kind: 'rect' | 'line'}]
BG.legend = (el, items) => {
  if (!el) return;
  el.replaceChildren();
  for (const it of items) {
    const s = BG.el('span'), k = BG.el('span', it.kind === 'line' ? 'bg-key-line' : 'bg-key');
    k.style.background = it.color; if (it.opacity) k.style.opacity = it.opacity;
    s.append(k, it.label); el.append(s);
  }
};

// ---------- table view
BG.table = (el, head, rows) => {
  if (!el) return;
  const t = BG.el('table', 'bg-table'), th = BG.el('thead'), tr = BG.el('tr');
  head.forEach((h) => tr.append(BG.el('th', null, h))); th.append(tr); t.append(th);
  const tb = BG.el('tbody');
  for (const r of rows) { const row = BG.el('tr'); r.forEach((c) => row.append(BG.el('td', null, c == null ? '—' : String(c)))); tb.append(row); }
  t.append(tb); el.replaceChildren(t);
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('.bg-seg [data-view]'); if (!b) return;
  const card = b.closest('.bg-card'), table = b.dataset.view === 'table';
  card.querySelectorAll('.bg-seg [data-view]').forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
  card.querySelectorAll('[data-chart],[data-legend]').forEach((x) => { x.hidden = table; });
  card.querySelectorAll('[data-table]').forEach((x) => { x.hidden = !table; });
});

// ---------- tabs, kept in the address (#historia, #espana, #explorar?filtros)
BG.tabs = (() => {
  const tabs = [...document.querySelectorAll('.bg-tab')];
  const listeners = [];
  let current = null;
  const show = (name, push) => {
    if (!tabs.some((t) => t.dataset.tab === name)) name = 'historia';
    for (const t of tabs) {
      const on = t.dataset.tab === name;
      t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1;
      document.getElementById('panel-' + t.dataset.tab).hidden = !on;
    }
    if (push && current !== name) history.replaceState(null, '', '#' + name);
    const first = current === null; current = name;
    listeners.forEach((f) => f(name, first));
  };
  const fromHash = () => { const h = location.hash.slice(1); return h === 'metodo' ? 'historia' : h.split('?')[0] || 'historia'; };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => show(t.dataset.tab, true));
    t.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return;
      const n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); show(n.dataset.tab, true);
    });
  });
  window.addEventListener('hashchange', () => { const n = fromHash(); if (n !== current) show(n, false); });
  return {
    on(f) { listeners.push(f); },
    start() { show(fromHash(), false); if (location.hash === '#metodo') document.getElementById('metodo').querySelector('details').open = true; },
    get current() { return current; },
    show
  };
})();

// Redraw the visible charts when the width changes.
BG.onResize = (() => {
  const fns = []; let w = window.innerWidth, t;
  window.addEventListener('resize', () => {
    if (window.innerWidth === w) return; w = window.innerWidth;
    clearTimeout(t); t = setTimeout(() => fns.forEach((f) => f()), 150);
  });
  return (f) => fns.push(f);
})();
// Redraw when dark/light mode changes (colours are read from CSS variables at draw time).
BG.onScheme = (f) => window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', f);

BG.getJSON = async (url) => {
  const r = await fetch(BG.ROOT + url + '?v=' + BG.DATA_V);
  if (!r.ok) throw new Error(url + ': ' + r.status);
  return r.json();
};

// ---------- album card (Spain list and explorer): {artist, album, score, url, img, tag, meta, spotify}
BG.albumCard = (a) => {
  const li = BG.el('li'), link = BG.el('a', 'bg-album');
  if (a.url) { link.href = a.url; link.target = '_blank'; link.rel = 'noopener'; }
  link.setAttribute('aria-label', `${a.artist}, ${a.album}: ${BG.n(a.score)}${a.meta ? ' (' + a.meta + ')' : ''}`);
  const cover = BG.el('div', 'bg-cover');
  const none = () => cover.replaceChildren(BG.el('div', 'bg-cover-none', a.album), score, ...(tag ? [tag] : []));
  const score = BG.el('span', 'bg-score', BG.n(a.score));
  const tag = a.tag ? BG.el('span', 'bg-tag', a.tag) : (a.bnm ? BG.el('span', 'bg-tag', 'BNM') : null);
  if (a.img) {
    const img = BG.el('img'); img.loading = 'lazy'; img.decoding = 'async'; img.alt = ''; img.src = a.img;
    img.addEventListener('error', none, { once: true });
    cover.append(img, score); if (tag) cover.append(tag);
  } else none();
  link.append(cover, BG.el('span', 'bg-album-a', a.artist), BG.el('span', 'bg-album-b', a.album));
  if (a.meta) link.append(BG.el('span', 'bg-album-m', a.meta));
  li.append(link);
  // Spotify, a link of its own next to the review's: the album if its id is known, or else a search.
  const sp = BG.el('a', 'bg-album-sp', a.spotify ? 'Spotify ↗' : BG.tr('Buscar en Spotify ↗', 'Search Spotify ↗'));
  const first = (s) => s.split(/\s\/\s?|\/\s/)[0];   // a joint review: its first album
  const query = [a.artist === 'Various Artists' ? '' : first(a.artist), first(a.album).replace(/\[.*?\]|\s+EP$/g, '')].join(' ').replace(/[/\s]+/g, ' ').trim();
  sp.href = 'https://open.spotify.com/' + (a.spotify ? 'album/' + a.spotify : 'search/' + encodeURIComponent(query));
  sp.target = '_blank'; sp.rel = 'noopener';
  sp.setAttribute('aria-label', `${a.artist}, ${a.album}: ${a.spotify ? BG.tr('escuchar en Spotify', 'listen on Spotify') : BG.tr('buscar en Spotify', 'search Spotify')}`);
  li.append(sp);
  return li;
};

// The link to the other language keeps the tab and the explorer's filters (#explorar?min=9).
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-lang-switch]'); if (!a) return;
  a.href = a.getAttribute('href').split('#')[0] + location.hash;
});
