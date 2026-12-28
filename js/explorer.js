// Explorer: filter every review, show covers, copy the list or download it as a Spotify playlist CSV.
// The filters live in the address (#explorar?min=9&genero=Rap), so a list can be shared.

(() => {
  const PAGE = 60;
  const form = document.getElementById('ex-form');
  const $ = (id) => document.getElementById(id);
  const grid = $('ex-grid'), count = $('ex-count'), status = $('ex-status'), more = $('ex-more');
  const F = (name) => form.elements[name] || document.querySelector(`[name="${name}"][form="ex-form"]`);
  const DEFAULTS = { q: '', min: '0', max: '10', desde: '', hasta: '', genero: '', pais: '', critico: '', top: '', bnm: false, nuevos: true, archivo: true, orden: 'nota' };
  const BOOL = ['bnm', 'nuevos', 'archivo'];
  let HISP = new Set();
  let D = null, rows = [], shown = 0, result = [], loading = null, years = [];

  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const pfImg = (i) => { if (!i) return null; if (i.startsWith('http')) return i; const [id, asp, file] = i.split('|'); return `https://media.pitchfork.com/photos/${id}/${asp}/w_360,c_limit/${file}`; };
  const WB = 'https://web.archive.org/web/';
  // Recovered reviews: '@path' is the site's own copy of the cover (img/covers/path.webp), a full URL a
  // Deezer or iTunes cover; anything else is the Archive's copy.
  const arcImg = (i) => (i[0] === '@' ? `${BG.ROOT}img/covers/${i.slice(1)}.webp` : /^https?:/.test(i) ? i : WB + i);
  const tr = BG.tr;

  // ---------- data
  function prepare(data) {
    D = data;
    const c = Object.fromEntries(data.cols.map((k, i) => [k, i])), fl = data.flags;
    rows = data.rows.map((r, i) => {
      const f = r[c.flags], archive = !!(f & fl.archive), d = r[c.date];
      const before = archive && d ? +d.slice(1, 5) : null;     // archived pages: published by this year
      const sortDate = !archive ? d : d && d[0] === '~' ? d.slice(1) + '-15' : r[c.year] ? r[c.year] + '-06-30' : d ? d.slice(1) + '-00' : '1996-00-00';
      return {
        artist: r[c.artist], album: r[c.album], score: r[c.score], d, y: r[c.year], before, sortDate,
        genre: r[c.genre], reviewer: r[c.reviewer] == null ? '' : data.reviewers[r[c.reviewer]], country: r[c.country] || '',
        bnm: !!(f & fl.bnm), bnr: !!(f & fl.bnr), isNew: !!(f & fl.new), archive, spa: !!(f & fl.spa),
        url: r[c.url] ? (archive ? WB + r[c.url] : r[c.url].startsWith('http') ? r[c.url] : `https://pitchfork.com/reviews/albums/${r[c.url]}/`) : null,
        img: r[c.img] ? (archive ? arcImg(r[c.img]) : pfImg(r[c.img])) : null,
        spotify: r[c.spotify] || null,
        key: norm(r[c.artist] + ' ' + r[c.album]), i
      };
    });
    const ys = rows.filter((r) => r.y).map((r) => r.y);
    years = d3.range(1996, d3.max(ys) + 1);
    fillSelects();
  }
  const load = () => loading || (loading = BG.getJSON('data/reviews.json').then(prepare).catch((e) => {
    console.error(e); count.textContent = tr('No se han podido cargar las reseñas.', 'The reviews could not be loaded.'); loading = null; throw e;
  }));

  // ---------- form
  const opt = (v, t) => { const o = document.createElement('option'); o.value = v; o.textContent = t; return o; };
  function fillSelects() {
    const num = (v) => BG.n(v, v % 1 ? 1 : 0);
    F('min').replaceChildren(opt('0', '0'), ...[2, 4, 5, 6, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((v) => opt(String(v), num(v))));
    F('max').replaceChildren(opt('10', '10'), ...[9.9, 9, 8, 7, 6, 5, 4, 3, 2, 1].map((v) => opt(String(v), num(v))));
    F('desde').replaceChildren(opt('', '1996'), ...years.slice(1).map((y) => opt(String(y), String(y))));
    F('hasta').replaceChildren(opt('', String(years[years.length - 1])), ...years.slice(0, -1).reverse().map((y) => opt(String(y), String(y))));
    F('genero').replaceChildren(opt('', tr('Todos', 'All')), ...D.genres.map((g, i) => opt(String(i), BG.genre(g))));
    const byC = d3.rollups(rows.filter((r) => r.country), (v) => v.length, (r) => r.country).sort((a, b) => b[1] - a[1]);
    HISP = new Set(D.hisp || []);
    const nH = rows.filter((r) => HISP.has(r.country)).length;
    F('pais').replaceChildren(opt('', tr('Todos', 'All')), opt('HISP', tr(`Latinoamérica, habla hispana (${BG.int(nH)})`, `Spanish-speaking Latin America (${BG.int(nH)})`)),
      ...byC.map(([c, n]) => opt(c, `${BG.country(c)} (${BG.int(n)})`)));
    const counts = d3.rollup(rows, (v) => v.length, (r) => r.reviewer);
    $('ex-critics').replaceChildren(...D.reviewers.filter((r) => counts.get(r) >= 3).map((r) => opt(r, '')));
    setForm(readHash());
  }
  function getForm() {
    const s = {};
    for (const k of Object.keys(DEFAULTS)) { const el = F(k); s[k] = BOOL.includes(k) ? el.checked : el.value.trim(); }
    return s;
  }
  function setForm(s) {
    for (const [k, v] of Object.entries({ ...DEFAULTS, ...s })) {
      const el = F(k); if (!el) continue;
      if (BOOL.includes(k)) el.checked = !!v;
      else { el.value = v; if (el.tagName === 'SELECT' && el.value !== String(v)) el.value = DEFAULTS[k]; }
    }
  }
  function readHash() {
    const h = location.hash, i = h.indexOf('?'), s = {};
    if (i < 0) return s;
    new URLSearchParams(h.slice(i + 1)).forEach((v, k) => { if (k in DEFAULTS) s[k] = BOOL.includes(k) ? v === '1' : v; });
    return s;
  }
  function writeHash(s) {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(s)) if (v !== DEFAULTS[k]) p.set(k, BOOL.includes(k) ? (v ? '1' : '0') : v);
    const qs = p.toString();
    history.replaceState(null, '', '#explorar' + (qs ? '?' + qs : ''));
  }

  // ---------- filter, sort, top N per year
  const yearOf = (r) => r.y ?? null;
  function run() {
    if (!D) return;
    const s = getForm(); writeHash(s);
    const words = norm(s.q).split(/\s+/).filter(Boolean);
    const min = +s.min, max = +s.max, from = s.desde ? +s.desde : 1996, to = s.hasta ? +s.hasta : years[years.length - 1];
    const g = s.genero === '' ? null : +s.genero, crit = norm(s.critico);
    let out = rows.filter((r) => {
      if (r.score < min || r.score > max) return false;
      if (r.y != null ? (r.y < from || r.y > to) : !(r.archive && from <= r.before && to >= 1996)) return false;
      if (g != null && r.genre !== g) return false;
      if (s.pais && (s.pais === 'HISP' ? !HISP.has(r.country) : r.country !== s.pais)) return false;
      if (s.bnm && !r.bnm) return false;
      if (s.nuevos && !r.isNew) return false;
      if (!s.archivo && r.archive) return false;
      if (crit && !norm(r.reviewer).includes(crit)) return false;
      for (const w of words) if (!r.key.includes(w)) return false;
      return true;
    });
    const by = {
      nota: (a, b) => b.score - a.score || (b.sortDate > a.sortDate ? 1 : -1),
      'nota-asc': (a, b) => a.score - b.score || (b.sortDate > a.sortDate ? 1 : -1),
      reciente: (a, b) => (b.sortDate > a.sortDate ? 1 : b.sortDate < a.sortDate ? -1 : b.score - a.score),
      antigua: (a, b) => (a.sortDate > b.sortDate ? 1 : a.sortDate < b.sortDate ? -1 : b.score - a.score),
      artista: (a, b) => a.artist.localeCompare(b.artist, BG.lang, { sensitivity: 'base' }) || a.album.localeCompare(b.album, BG.lang)
    };
    if (s.top) {
      const n = +s.top, groups = d3.groups(out, (r) => yearOf(r) ?? 0);
      const desc = s.orden === 'reciente';
      groups.sort((a, b) => desc ? b[0] - a[0] : a[0] - b[0]);
      out = groups.flatMap(([y, list]) => list.sort(by.nota).slice(0, n).map((r) => ({ ...r, group: y })));
    } else out.sort(by[s.orden] || by.nota);
    result = out; shown = 0;
    grid.replaceChildren();
    const mean = d3.mean(out, (r) => r.score);
    count.replaceChildren();
    if (!out.length) { count.textContent = tr('Ningún disco con estos filtros.', 'No albums match these filters.'); grid.append(BG.el('li', 'bg-empty', tr('Prueba a quitar algún filtro.', 'Try removing a filter.'))); more.hidden = true; return; }
    count.append(BG.el('b', null, BG.int(out.length)), out.length === 1 ? tr(' disco', ' album') : tr(' discos', ' albums'), tr(' · nota media ', ' · average score '), BG.el('b', null, BG.n(mean, 2)));
    status.textContent = '';
    page();
  }
  const dateTxt = (r) => {
    if (!r.archive) return r.d ? r.d.slice(0, 4) : '';
    if (!r.d) return r.y ? '≈ ' + r.y : '';
    if (r.d[0] === '~') return tr('hacia ', 'around ') + BG.monthTxt(r.d.slice(1));
    return r.y ? '≈ ' + r.y : tr('antes de ', 'before ') + BG.monthTxt(r.d.slice(1));
  };
  function page() {
    const next = result.slice(shown, shown + PAGE);
    let prev = shown ? result[shown - 1].group : undefined;
    for (const r of next) {
      if (r.group !== undefined && r.group !== prev) {
        grid.append(BG.el('li', 'bg-year-h', r.group ? String(r.group) : tr('1996–2000 · sin año exacto', '1996–2000 · exact year unknown')));
        prev = r.group;
      }
      grid.append(BG.albumCard({
        artist: r.artist, album: r.album, score: r.score, url: r.url, img: r.img, spotify: r.spotify,
        tag: r.archive ? tr('Archivo', 'Archive') : r.bnm ? 'BNM' : r.bnr ? 'BNR' : null,
        meta: [dateTxt(r), D.genres[r.genre] === 'Sin etiqueta' ? '' : BG.genre(D.genres[r.genre]), r.reviewer].filter(Boolean).join(' · ')
      }));
    }
    shown += next.length;
    more.hidden = shown >= result.length;
    more.textContent = tr(`Ver más (${BG.int(result.length - shown)} más)`, `Show more (${BG.int(result.length - shown)} left)`);
  }

  // ---------- copy / CSV
  async function copy() {
    if (!result.length) return;
    const text = result.map((r) => `${r.artist} - ${r.album}`).join('\n');
    try { await navigator.clipboard.writeText(text); }
    catch (e) { const t = BG.el('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); }
    status.textContent = tr(`Copiados ${BG.int(result.length)} discos, uno por línea («Artista - Disco»). Pégalos en Soundiiz o TuneMyMusic para crear la lista.`,
      `Copied ${BG.int(result.length)} albums, one per line (“Artist - Album”). Paste them into Soundiiz or TuneMyMusic to make a playlist.`);
  }
  // The CSV is a Spotify playlist in Exportify's layout (Track URI, Track Name,
  // Album Name, Artist Name(s), Popularity…), which Soundiiz, TuneMyMusic and
  // other importers read. One song per album: its most popular on Spotify.
  // The file is named after the filters, so lists don't overwrite each other and the name
  // says what's inside: pitchfork-score-9-10_1996-1999_rap_bnm.csv. Soundiiz and TuneMyMusic
  // offer it as the playlist's name.
  const slug = (v) => norm(v).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  function fileName(f) {
    const parts = [];
    if (f.min !== DEFAULTS.min || f.max !== DEFAULTS.max) parts.push(`${tr('nota', 'score')}-${f.min === f.max ? f.min : `${f.min}-${f.max}`}`);
    if (f.desde || f.hasta) {
      const from = f.desde || years[0], to = f.hasta || years[years.length - 1];
      parts.push(String(from) === String(to) ? String(from) : `${from}-${to}`);
    }
    if (f.genero !== '') parts.push(slug(BG.genre(D.genres[+f.genero])));
    if (f.pais) parts.push(f.pais === 'HISP' ? tr('latinoamerica', 'latin-america') : slug(BG.country(f.pais)));
    if (f.critico) parts.push(slug(f.critico));
    if (f.q) parts.push(slug(f.q));
    if (f.top) parts.push(f.top === '1' ? tr('mejor-de-cada-ano', 'best-of-each-year') : tr(`top${f.top}-por-ano`, `top${f.top}-per-year`));
    if (f.bnm) parts.push('bnm');
    if (!f.nuevos) parts.push(tr('con-reediciones', 'with-reissues'));
    if (!f.archivo) parts.push(tr('sin-archivo', 'no-archive'));
    const name = parts.filter(Boolean).join('_') || tr('todo', 'all');
    return `pitchfork-${name}`.slice(0, 120).replace(/[-_]+$/, '') + '.csv';
  }
  let SP = null;
  const loadSpotify = () => SP || (SP = BG.getJSON('data/spotify.json').catch((e) => { SP = null; throw e; }));
  async function csv() {
    if (!result.length) return;
    const btn = $('ex-csv');
    btn.disabled = true;
    status.textContent = tr('Preparando la lista de Spotify…', 'Preparing the Spotify playlist…');
    let sp;
    try { sp = await loadSpotify(); }
    catch (e) { status.textContent = tr('No se han podido cargar las canciones de Spotify.', 'The Spotify songs could not be loaded.'); btn.disabled = false; return; }
    btn.disabled = false;
    if (sp.rows.length !== D.rows.length) { status.textContent = tr('Las canciones de Spotify no corresponden a estas reseñas: recarga la página.', "The Spotify songs don't match these reviews: reload the page."); return; }
    const c = Object.fromEntries(sp.cols.map((k, i) => [k, i]));
    const q = (v) => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const head = ['Track URI', 'Track Name', 'Album Name', 'Artist Name(s)', 'Popularity',
      'Pitchfork Artist', 'Pitchfork Album', 'Pitchfork Score', 'Review Date', 'Best New Music', 'Match', 'Review URL'];
    const seen = new Set(), lines = [];
    let missing = 0, fuzzy = 0;
    for (const r of result) {
      const s = sp.rows[r.i];
      if (!s) { missing++; continue; }
      if (seen.has(s[c.track_id])) continue;               // the same album reviewed twice
      seen.add(s[c.track_id]);
      if (!s[c.exact]) fuzzy++;
      lines.push([`spotify:track:${s[c.track_id]}`, s[c.track], s[c.album], s[c.artist], s[c.popularity],
        r.artist, r.album, r.score, r.archive ? dateTxt(r) : r.d, r.bnm ? 'yes' : '', s[c.exact] ? 'exact' : 'same artist', r.url].map(q).join(','));
    }
    if (!lines.length) { status.textContent = tr('Ninguno de estos discos está en Spotify (o aún no se ha buscado).', "None of these albums is on Spotify (or it hasn't been looked up yet)."); return; }
    const blob = new Blob([head.join(',') + '\n' + lines.join('\n') + '\n'], { type: 'text/csv;charset=utf-8' });
    const file = fileName(getForm());
    const a = BG.el('a'); a.href = URL.createObjectURL(blob); a.download = file; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    const n = BG.int(lines.length);
    const one = lines.length === 1;
    status.textContent = BG.EN
      ? `Downloaded ${file}: a Spotify playlist with ${n} ${one ? 'song' : 'songs'}, the most played from each album.`
        + (fuzzy ? ` For ${BG.int(fuzzy)}, Spotify doesn't have that exact album and the song comes from another by the same artist.` : '')
        + (missing ? ` ${BG.int(missing)} ${missing === 1 ? "album isn't" : "albums aren't"} on Spotify and ${missing === 1 ? 'is' : 'are'} left out.` : '')
        + ' Import it into Spotify with Soundiiz or TuneMyMusic.'
      : `Descargado ${file}: una lista de Spotify con ${n} ${one ? 'canción' : 'canciones'}, la más escuchada de cada disco.`
        + (fuzzy ? ` En ${BG.int(fuzzy)} Spotify no tiene ese disco exacto y la canción es de otro del mismo artista.` : '')
        + (missing ? ` ${BG.int(missing)} ${missing === 1 ? 'disco no está' : 'discos no están'} en Spotify y no van en la lista.` : '')
        + ' Impórtala en Spotify con Soundiiz o TuneMyMusic.';
  }

  // ---------- presets
  const PRESETS = () => {
    const last = years[years.length - 1];
    return [
      [tr('Los 9 o más de 1996–99', '9 or higher, 1996–99'), { min: '9', hasta: '1999' }],
      [tr('Todos los 10', 'Every 10'), { min: '10', nuevos: false }],
      [tr('El mejor disco nuevo de cada año', 'The best new album of each year'), { top: '1', nuevos: true }],
      [tr(`Best New Music de ${last}`, `Best New Music ${last}`), { bnm: true, desde: String(last) }],
      [tr('Lo mejor de Latinoamérica', 'The best of Latin America'), { pais: 'HISP', min: '8' }],
      [tr('Artistas de España', 'Artists from Spain'), { pais: 'ES', nuevos: false }],
      [tr('Los más odiados', 'The most hated'), { max: '2', orden: 'nota-asc' }],
      [tr('Ryan Schreiber, el fundador', 'Ryan Schreiber, the founder'), { critico: 'Ryan Schreiber' }],
      [tr('Rap con 8,5 o más', 'Rap rated 8.5 or higher'), { genero: String(D.genres.indexOf('Rap')), min: '8.5' }]
    ];
  };
  function presets() {
    const box = $('ex-presets');
    for (const [label, s] of PRESETS()) {
      const b = BG.el('button', 'bg-chip', label); b.type = 'button';
      b.addEventListener('click', () => { setForm(s); run(); grid.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      box.append(b);
    }
  }

  // ---------- events
  let t;
  form.addEventListener('input', (e) => { if (e.target.name === 'q' || e.target.name === 'critico') { clearTimeout(t); t = setTimeout(run, 180); } });
  form.addEventListener('change', run);
  document.querySelectorAll('[form="ex-form"]').forEach((el) => el.addEventListener('change', run));
  more.addEventListener('click', page);
  $('ex-copy').addEventListener('click', copy);
  $('ex-csv').addEventListener('click', csv);
  $('ex-reset').addEventListener('click', () => { setForm({}); run(); });

  let started = false;
  BG.tabs.on((tab) => {
    if (tab !== 'explorar') return;
    if (started) { writeHash(getForm()); return; }
    started = true;
    load().then(() => { presets(); run(); });
  });
  // Fetch the reviews in the background once the page is idle, so the explorer opens fast.
  const idle = window.requestIdleCallback || ((f) => setTimeout(f, 2500));
  window.addEventListener('load', () => idle(() => load().catch(() => {})));
})();
