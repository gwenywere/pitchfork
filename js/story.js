// The story: charts for "¿Se ha ablandado?" and "Pitchfork y España", from data/story.json.
// Every text goes through BG.tr(spanish, english).

(() => {
  const ERA = '1996–99', MID = '2005–09', RECENT = '2020–26';
  const C = { hi: 'var(--c-hi)', lo: 'var(--c-lo)', acc: 'var(--c-acc)', rest: 'var(--c-rest)',
    wash: 'var(--c-acc-wash)', wash2: 'var(--c-acc-wash2)', grid: 'var(--cds-chart-grid)', axis: 'var(--cds-chart-axis)', panel: 'var(--color-panel)' };
  let S = null;
  const drawn = new Set();

  // A bar with its data end rounded (4px) and the baseline end square.
  const bar = (x, y, w, h, side, r = 4) => {
    r = Math.max(0, Math.min(r, (side === 'top' || side === 'bottom') ? w / 2 : h / 2, (side === 'top' || side === 'bottom') ? h : w));
    if (side === 'top') return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
    if (side === 'bottom') return `M${x},${y}H${x + w}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x + r}Q${x},${y + h} ${x},${y + h - r}Z`;
    if (side === 'right') return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
    return `M${x + w},${y}H${x + r}Q${x},${y} ${x},${y + r}V${y + h - r}Q${x},${y + h} ${x + r},${y + h}H${x + w}Z`;
  };
  const svgIn = (el, W, H, label) => d3.select(el).append('svg').attr('width', W).attr('height', H).attr('role', 'group').attr('aria-label', label);
  const card = (id) => document.getElementById(id);
  const part = (id, kind) => card(id).querySelector(`[data-${kind}]`);
  const eraKey = (p) => p === ERA ? 'era' : p === MID ? 'mid' : 'recent';
  const binLabel = (i) => i === 19 ? `${BG.n(9.5, 1)}–10` : `${BG.n(i / 2, 1)}–${BG.n(i / 2 + 0.4, 1)}`;
  const tr = BG.tr, P = BG.PCT;
  const binColor = (i) => i < 10 ? C.lo : i >= 18 ? C.hi : C.rest;
  const pLabel = (p) => p === ERA ? '1996–99' : p;

  // ---------------------------------------------------------------- 1. score distribution in three eras
  function drawHist() {
    const el = part('c-hist', 'chart');
    el.replaceChildren();
    BG.legend(part('c-hist', 'legend'), [
      { label: tr('Menos de 5', 'Under 5'), color: C.lo }, { label: tr('De 5 a 8,9', '5 to 8.9'), color: C.rest }, { label: tr('9 o más', '9 or higher'), color: C.hi }]);
    const eras = [ERA, MID, RECENT];
    const ymax = d3.max(eras, (e) => d3.max(S.hist[e]));
    const ticks = d3.ticks(0, ymax, 3); if (ticks[ticks.length - 1] < ymax) ticks.push(ticks[ticks.length - 1] + (ticks[1] - ticks[0]));
    // All panels go in before any is measured: with auto-fit, a lone first panel spans the whole row.
    const boxes = eras.map(() => el.appendChild(BG.el('div', 'bg-mini')));
    for (const [k, e] of eras.entries()) {
      const st = S.eras[e];
      const box = boxes[k];
      box.append(BG.el('h3', 'bg-mini-t', e === ERA ? '1996–99' : e));
      box.append(BG.el('p', 'bg-mini-s', tr(`${BG.int(st.n)} discos · 9 o más: ${BG.pct(st.ge9)} % · menos de 5: ${BG.pct(st.lt5)} %`,
        `${BG.int(st.n)} albums · 9 or higher: ${BG.pct(st.ge9)}% · under 5: ${BG.pct(st.lt5)}%`)));
      const W = BG.width(box, 220), H = 170, top = 10, bottom = 22, left = 34, right = 4;
      const svg = svgIn(box, W, H, tr(`Reparto de las notas, ${e}`, `Score distribution, ${e}`));
      const bw = (W - left - right) / 20, x = (i) => left + i * bw;
      const y = d3.scaleLinear().domain([0, ticks[ticks.length - 1]]).range([H - bottom, top]);
      svg.append('g').selectAll('line').data(ticks).join('line').attr('x1', left).attr('x2', W - right)
        .attr('y1', (d) => y(d)).attr('y2', (d) => y(d)).style('stroke', (d) => d === 0 ? C.axis : C.grid);
      svg.append('g').selectAll('text').data(ticks).join('text').attr('x', left - 6).attr('y', (d) => y(d)).attr('dy', '0.35em')
        .attr('text-anchor', 'end').text((d) => BG.int(d) + P);
      const w = Math.min(24, bw - 2);
      svg.append('g').selectAll('path').data(S.hist[e].map((v, i) => ({ v, i }))).join('path')
        .attr('d', (d) => d.v > 0 ? bar(x(d.i) + (bw - w) / 2, y(d.v), w, y(0) - y(d.v), 'top') : null)
        .style('fill', (d) => binColor(d.i));
      svg.append('g').selectAll('text').data([0, 5, 9, 10]).join('text').attr('x', (s) => x(s * 2)).attr('y', H - 6)
        .attr('text-anchor', (s) => s === 0 ? 'start' : s === 10 ? 'end' : 'middle').text((s) => BG.int(s));
      const tip = BG.tip(box);
      BG.hover(svg.append('g').selectAll('rect').data(S.hist[e].map((v, i) => ({ v, i }))).join('rect').attr('class', 'bg-hit')
        .attr('x', (d) => x(d.i)).attr('width', bw).attr('y', top).attr('height', H - bottom - top), tip,
        (d) => [`${e === ERA ? '1996–99' : e} · ${tr('nota', 'score')} ${binLabel(d.i)}`, [[binColor(d.i), tr(' % de los discos', '% of albums'), BG.pct(d.v)]]]);
    }
    BG.table(part('c-hist', 'table'), [tr('Nota', 'Score'), '1996–99 (%)', '2005–09 (%)', '2020–26 (%)'],
      d3.range(20).map((i) => [binLabel(i), ...eras.map((e) => BG.pct(S.hist[e][i], 1))]));
  }

  // ---------------------------------------------------------------- 2. median and bands by year
  function drawBand() {
    const el = part('c-band', 'chart');
    el.replaceChildren();
    BG.legend(part('c-band', 'legend'), [
      { label: tr('Nota mediana', 'Median score'), color: C.acc, kind: 'line' },
      { label: tr('Mitad central de las notas (del 25 % al 75 %)', 'Middle half of scores (25th to 75th percentile)'), color: C.acc, opacity: 0.32 },
      { label: tr('Ocho de cada diez (del 10 % al 90 %)', 'Eight in ten (10th to 90th percentile)'), color: C.acc, opacity: 0.14 }]);
    const rows = S.by_period, era = rows[0], yrs = rows.slice(1).map((r) => ({ ...r, yr: +r.period }));
    const W = BG.width(el), H = 300, top = 16, bottom = 28, left = 28, right = 40;
    const svg = svgIn(el, W, H, tr('Nota mediana y reparto de las notas cada año', 'Median score and spread of scores each year'));
    const x = d3.scaleLinear().domain([1995.6, yrs[yrs.length - 1].yr + 0.4]).range([left, W - right]);
    const y = d3.scaleLinear().domain([3, 10]).range([H - bottom, top]);
    const yt = d3.range(3, 11);
    svg.append('g').selectAll('line').data(yt).join('line').attr('x1', left).attr('x2', W - right)
      .attr('y1', (d) => y(d)).attr('y2', (d) => y(d)).style('stroke', C.grid);
    svg.append('g').selectAll('text').data(yt).join('text').attr('x', left - 8).attr('y', (d) => y(d)).attr('dy', '0.35em').attr('text-anchor', 'end').text((d) => d);
    // 1996-99: one block
    const ex0 = x(1996), ex1 = x(1999.3), exc = (ex0 + ex1) / 2;
    svg.append('rect').attr('x', ex0).attr('width', ex1 - ex0).attr('y', y(era.p90)).attr('height', y(era.p10) - y(era.p90)).style('fill', C.wash);
    svg.append('rect').attr('x', ex0).attr('width', ex1 - ex0).attr('y', y(era.p75)).attr('height', y(era.p25) - y(era.p75)).style('fill', C.wash2);
    svg.append('line').attr('x1', ex0).attr('x2', ex1).attr('y1', y(era.median)).attr('y2', y(era.median)).style('stroke', C.acc).attr('stroke-width', 2).attr('stroke-linecap', 'round');
    // years
    svg.append('path').datum(yrs).attr('d', d3.area().x((d) => x(d.yr)).y0((d) => y(d.p10)).y1((d) => y(d.p90))).style('fill', C.wash);
    svg.append('path').datum(yrs).attr('d', d3.area().x((d) => x(d.yr)).y0((d) => y(d.p25)).y1((d) => y(d.p75))).style('fill', C.wash2);
    svg.append('path').datum(yrs).attr('d', d3.line().x((d) => x(d.yr)).y((d) => y(d.median)))
      .style('fill', 'none').style('stroke', C.acc).attr('stroke-width', 2).attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round');
    // x axis
    const xt = yrs.filter((d) => d.yr % 5 === 0 && !(d.yr === 2000 && x(2000) - exc < 52));
    svg.append('g').selectAll('text').data(xt).join('text').attr('x', (d) => x(d.yr)).attr('y', H - 8).attr('text-anchor', 'middle').text((d) => d.yr);
    svg.append('text').attr('x', exc).attr('y', H - 8).attr('text-anchor', 'middle').text('1996–99');
    // direct labels: the median at both ends
    const last = yrs[yrs.length - 1];
    svg.append('text').attr('class', 'bg-strong').attr('x', exc).attr('y', y(era.median) - 8).attr('text-anchor', 'middle').text(BG.n(era.median));
    svg.append('text').attr('class', 'bg-strong').attr('x', x(last.yr) + 8).attr('y', y(last.median)).attr('dy', '0.35em').text(BG.n(last.median));
    // crosshair + tooltip, one band per period
    const cross = svg.append('line').attr('y1', top).attr('y2', H - bottom).style('stroke', C.axis).style('opacity', 0);
    const dot = svg.append('circle').attr('r', 4).style('fill', C.acc).style('stroke', C.panel).attr('stroke-width', 2).style('opacity', 0);
    const tip = BG.tip(el);
    const pts = [{ ...era, cx: exc, x0: left, x1: (ex1 + x(2000)) / 2 }, ...yrs.map((d, i) => ({ ...d, cx: x(d.yr),
      x0: i === 0 ? (ex1 + x(2000)) / 2 : (x(d.yr - 1) + x(d.yr)) / 2, x1: i === yrs.length - 1 ? W : (x(d.yr) + x(d.yr + 1)) / 2 }))];
    BG.hover(svg.append('g').selectAll('rect').data(pts).join('rect').attr('class', 'bg-hit')
      .attr('x', (d) => d.x0).attr('width', (d) => d.x1 - d.x0).attr('y', top).attr('height', H - bottom - top), tip,
      (d) => [pLabel(d.period), [[C.acc, tr(' nota mediana', ' median score'), BG.n(d.median)], [null, tr(' nota media', ' average score'), BG.n(d.mean, 2)],
        [null, tr(' la mitad central', ' middle half'), `${BG.n(d.p25)}–${BG.n(d.p75)}`], [null, tr(' ocho de cada diez', ' eight in ten'), `${BG.n(d.p10)}–${BG.n(d.p90)}`],
        [null, tr(' discos nuevos', ' new albums'), BG.int(d.n)]]])
      .on('mouseenter focus', (event, d) => { cross.attr('x1', d.cx).attr('x2', d.cx).style('opacity', 1); dot.attr('cx', d.cx).attr('cy', y(d.median)).style('opacity', 1); })
      .on('mouseleave blur', () => { cross.style('opacity', 0); dot.style('opacity', 0); tip.hide(); });
    BG.table(part('c-band', 'table'), tr(['Año', 'Discos', 'Media', 'Mediana', '25 %', '75 %', '10 %', '90 %', 'Desviación típica'],
      ['Year', 'Albums', 'Average', 'Median', '25th pct.', '75th pct.', '10th pct.', '90th pct.', 'Standard deviation']),
      rows.map((r) => [pLabel(r.period), BG.int(r.n), BG.n(r.mean, 2), BG.n(r.median), BG.n(r.p25), BG.n(r.p75), BG.n(r.p10), BG.n(r.p90), BG.n(r.sd, 2)]));
  }

  // ---------------------------------------------------------------- 3. 9+ up, under 5 down
  function drawExt() {
    const el = part('c-ext', 'chart');
    el.replaceChildren();
    BG.legend(part('c-ext', 'legend'), [{ label: tr('Con un 9 o más', '9 or higher'), color: C.hi }, { label: tr('Con menos de 5', 'Under 5'), color: C.lo }]);
    const rows = S.by_period, keys = [rows[0].period, '·', ...rows.slice(1).map((r) => r.period)];
    const W = BG.width(el), H = 300, top = 18, bottom = 26, left = 40, right = 8;
    const svg = svgIn(el, W, H, tr('Porcentaje de discos con un 9 o más y con menos de 5, cada año', 'Share of albums scoring 9 or higher and under 5, each year'));
    const x = d3.scaleBand().domain(keys).range([left, W - right]).paddingInner(0);
    const up = d3.max(rows, (r) => r.ge9), dn = d3.max(rows, (r) => r.lt5);
    const y = d3.scaleLinear().domain([-dn * 1.1, up * 1.12]).nice().range([H - bottom, top]);
    const yt = y.ticks(6);
    svg.append('g').selectAll('line').data(yt).join('line').attr('x1', left).attr('x2', W - right)
      .attr('y1', (d) => y(d)).attr('y2', (d) => y(d)).style('stroke', (d) => d === 0 ? C.axis : C.grid);
    svg.append('g').selectAll('text').data(yt).join('text').attr('x', left - 6).attr('y', (d) => y(d)).attr('dy', '0.35em')
      .attr('text-anchor', 'end').text((d) => BG.int(Math.abs(d)) + P);
    const bw = x.bandwidth(), w = Math.min(24, bw - 2), bx = (p) => x(p) + (bw - w) / 2;
    const g = svg.append('g');
    g.selectAll('path.u').data(rows.filter((r) => r.ge9 > 0)).join('path').attr('class', 'u')
      .attr('d', (r) => bar(bx(r.period), y(r.ge9), w, y(0) - y(r.ge9) - 1, 'top')).style('fill', C.hi);
    g.selectAll('path.d').data(rows.filter((r) => r.lt5 > 0)).join('path').attr('class', 'd')
      .attr('d', (r) => bar(bx(r.period), y(0) + 1, w, y(-r.lt5) - y(0) - 1, 'bottom')).style('fill', C.lo);
    // x labels under the plot: the 1996-99 block and every 5th year
    const lab = rows.filter((r) => r.period === ERA || (+r.period % 5 === 0 && !(r.period === '2000' && x('2000') - x(ERA) < 60)));
    svg.append('g').selectAll('text').data(lab).join('text').attr('x', (r) => x(r.period) + bw / 2).attr('y', H - 6)
      .attr('text-anchor', (r) => r.period === ERA ? 'start' : 'middle').attr('dx', (r) => r.period === ERA ? -bw / 2 + 2 : 0)
      .text((r) => r.period === ERA ? '1996–99' : r.period);
    // direct labels: first block and last year
    for (const r of [rows[0], rows[rows.length - 1]]) {
      const cx = x(r.period) + bw / 2, anchor = r === rows[0] ? 'start' : 'end', dx = r === rows[0] ? -w / 2 : w / 2;
      svg.append('text').attr('class', 'bg-strong').attr('x', cx + dx).attr('y', y(r.ge9) - 6).attr('text-anchor', anchor).text(BG.pct(r.ge9) + P);
      svg.append('text').attr('class', 'bg-strong').attr('x', cx + dx).attr('y', y(-r.lt5) + 14).attr('text-anchor', anchor).text(BG.pct(r.lt5) + P);
    }
    const tip = BG.tip(el);
    BG.hover(svg.append('g').selectAll('rect').data(rows).join('rect').attr('class', 'bg-hit')
      .attr('x', (r) => x(r.period)).attr('width', bw).attr('y', top).attr('height', H - bottom - top), tip,
      (r) => [pLabel(r.period), [[C.hi, tr(` con 9 o más (${BG.int(r.n_ge9)})`, ` 9 or higher (${BG.int(r.n_ge9)})`), BG.pct(r.ge9) + P],
        [C.lo, tr(` con menos de 5 (${BG.int(r.n_lt5)})`, ` under 5 (${BG.int(r.n_lt5)})`), BG.pct(r.lt5) + P], [null, tr(' discos nuevos', ' new albums'), BG.int(r.n)]]]);
    BG.table(part('c-ext', 'table'), tr(['Año', 'Discos', '9 o más (%)', '9 o más', 'Menos de 5 (%)', 'Menos de 5'],
      ['Year', 'Albums', '9 or higher (%)', '9 or higher', 'Under 5 (%)', 'Under 5']),
      rows.map((r) => [pLabel(r.period), BG.int(r.n), BG.pct(r.ge9, 1), BG.int(r.n_ge9), BG.pct(r.lt5, 1), BG.int(r.n_lt5)]));
  }

  // ---------------------------------------------------------------- 4. critics
  const yearsTxt = (c) => `${c.first === 1996 ? tr('años 90', '1990s') : c.first}–${c.last}`;
  function drawCritics() {
    const el = part('c-critics', 'chart');
    el.replaceChildren();
    BG.legend(part('c-critics', 'legend'), [{ label: tr('Más generoso que la media', 'More generous than average'), color: C.hi }, { label: tr('Más duro', 'Harsher'), color: C.lo }]);
    const all = [...S.critics].sort((a, b) => b.dev - a.dev), N = 10;
    const groups = [[tr('Los más generosos', 'Most generous'), all.slice(0, N)], [tr('Los más duros', 'Harshest'), all.slice(-N)]];
    const W = BG.width(el), rowH = 26, headH = 30, top = 4;
    const svg = svgIn(el, W, 10, tr('Críticos más generosos y más duros', 'The most generous and the harshest critics'));
    const names = all.slice(0, N).concat(all.slice(-N)).map((c) => c.name);
    const lw = BG.labelWidth(svg, names) + 14, narrow = lw > W * 0.42 || W < 560;
    const left = narrow ? 8 : lw, right = 52, x0 = narrow ? 0 : lw;
    const m = d3.max(all, (c) => Math.abs(c.dev));
    const x = d3.scaleLinear().domain([-m, m]).range([left + 44, W - right]);
    let yy = top; const tip = BG.tip(el);
    const ticks = x.ticks(W < 560 ? 3 : 5);
    const plotTop = yy;
    for (const [title, list] of groups) {
      svg.append('text').attr('class', 'bg-strong').attr('x', 0).attr('y', yy + 18).text(title);
      yy += headH;
      list.forEach((c, i) => {
        const cy = yy + (narrow ? 14 : 0) + rowH / 2, h = 14;
        const g = svg.append('g');
        g.append('text').attr('x', narrow ? 0 : x0 - 12).attr('y', narrow ? yy + 8 : cy).attr('dy', '0.35em')
          .attr('text-anchor', narrow ? 'start' : 'end').text(c.name).style('fill', 'var(--color-fg)');
        const v = x(c.dev), z = x(0);
        g.append('path').attr('d', c.dev >= 0 ? bar(z, cy - h / 2, Math.max(0, v - z), h, 'right') : bar(v, cy - h / 2, Math.max(0, z - v), h, 'left'))
          .style('fill', c.dev >= 0 ? C.hi : C.lo);
        g.append('text').attr('x', c.dev >= 0 ? v + 6 : v - 6).attr('y', cy).attr('dy', '0.35em')
          .attr('text-anchor', c.dev >= 0 ? 'start' : 'end').text(BG.sgn(c.dev));
        BG.hover(g.append('rect').attr('class', 'bg-hit').attr('x', 0).attr('width', W).attr('y', yy).attr('height', rowH + (narrow ? 14 : 0)).datum(c), tip,
          (d) => [`${d.name} · ${yearsTxt(d)}`, [[d.dev >= 0 ? C.hi : C.lo, tr(' respecto a la media de sus años', ' vs. the average of those years'), BG.sgn(d.dev)],
            [null, tr(' nota media', ' average score'), BG.n(d.mean, 2)], [null, tr(' reseñas de discos nuevos', ' new-album reviews'), BG.int(d.n)],
            [null, tr(' con un 9 o más', ' scored 9 or higher'), BG.int(d.ge9)], [null, tr(' con menos de 5', ' scored under 5'), BG.int(d.lt5)]]]);
        yy += rowH + (narrow ? 14 : 0);
      });
      yy += 8;
    }
    svg.insert('g', ':first-child').selectAll('line').data(ticks).join('line').attr('x1', (d) => x(d)).attr('x2', (d) => x(d))
      .attr('y1', plotTop + headH - 4).attr('y2', yy - 8).style('stroke', (d) => d === 0 ? C.axis : C.grid);
    svg.append('g').selectAll('text').data(ticks).join('text').attr('x', (d) => x(d)).attr('y', yy + 6).attr('text-anchor', 'middle').text((d) => BG.sgn(d, 1));
    svg.attr('height', yy + 14);
    BG.table(part('c-critics', 'table'), tr(['Crítico', 'Años', 'Reseñas', 'Nota media', 'Diferencia', '9 o más', 'Menos de 5'],
      ['Critic', 'Years', 'Reviews', 'Average score', 'Difference', '9 or higher', 'Under 5']),
      all.map((c) => [c.name, yearsTxt(c), BG.int(c.n), BG.n(c.mean, 2), BG.sgn(c.dev), BG.int(c.ge9), BG.int(c.lt5)]));
  }
  BG.labelWidth = (svg, labels) => {
    const g = svg.append('g'); let w = 0;
    for (const l of labels) { const t = g.append('text').text(l); w = Math.max(w, t.node().getComputedTextLength()); }
    g.remove(); return w;
  };

  // ---------------------------------------------------------------- 5. genres, small multiples
  function drawGenres() {
    const el = part('c-genres', 'chart');
    el.replaceChildren();
    const periods = S.periods, yrs = periods.slice(1).map(Number), lastY = yrs[yrs.length - 1];
    const ymax = d3.max(S.genres, (g) => d3.max(g.share));
    const yt = d3.ticks(0, ymax, 2); if (yt[yt.length - 1] < ymax) yt.push(yt[yt.length - 1] + (yt[1] - yt[0]));
    for (const gen of S.genres) {
      const box = BG.el('div', 'bg-mini'); el.append(box);
      const gname = BG.genre(gen.genre);
      box.append(BG.el('h3', 'bg-mini-t', gname));
      const first = gen.share[0], last = gen.share[gen.share.length - 1];
      box.append(BG.el('p', 'bg-mini-s', tr(`${BG.pct(first, 0)} % en 1996–99 · ${BG.pct(last, 0)} % en ${lastY}`, `${BG.pct(first, 0)}% in 1996–99 · ${BG.pct(last, 0)}% in ${lastY}`)));
      const W = BG.width(box, 220), H = 130, top = 8, bottom = 20, left = 34, right = 10;
      const svg = svgIn(box, W, H, tr(`${gname}: porcentaje de los discos nuevos reseñados cada año`, `${gname}: share of the new albums reviewed each year`));
      const x = d3.scaleLinear().domain([1995.6, lastY + 0.4]).range([left, W - right]);
      const y = d3.scaleLinear().domain([0, yt[yt.length - 1]]).range([H - bottom, top]);
      svg.append('g').selectAll('line').data(yt).join('line').attr('x1', left).attr('x2', W - right)
        .attr('y1', (d) => y(d)).attr('y2', (d) => y(d)).style('stroke', (d) => d === 0 ? C.axis : C.grid);
      svg.append('g').selectAll('text').data(yt).join('text').attr('x', left - 6).attr('y', (d) => y(d)).attr('dy', '0.35em').attr('text-anchor', 'end').text((d) => BG.int(d) + P);
      const pts = yrs.map((yr, i) => ({ yr, v: gen.share[i + 1] }));
      const ex0 = x(1996), ex1 = x(1999.3);
      svg.append('line').attr('x1', ex0).attr('x2', ex1).attr('y1', y(first)).attr('y2', y(first)).style('stroke', C.acc).attr('stroke-width', 2).attr('stroke-linecap', 'round');
      svg.append('path').datum(pts).attr('d', d3.area().x((d) => x(d.yr)).y0(y(0)).y1((d) => y(d.v))).style('fill', C.wash);
      svg.append('path').datum(pts).attr('d', d3.line().x((d) => x(d.yr)).y((d) => y(d.v))).style('fill', 'none').style('stroke', C.acc)
        .attr('stroke-width', 2).attr('stroke-linejoin', 'round').attr('stroke-linecap', 'round');
      svg.append('g').selectAll('text').data(['96–99', 2010, lastY]).join('text')
        .attr('x', (d) => d === '96–99' ? (ex0 + ex1) / 2 : x(d)).attr('y', H - 4).attr('text-anchor', (d) => d === lastY ? 'end' : 'middle').text((d) => d);
      const tip = BG.tip(box);
      const cross = svg.append('line').attr('y1', top).attr('y2', H - bottom).style('stroke', C.axis).style('opacity', 0);
      const bands = [{ p: ERA, v: first, cx: (ex0 + ex1) / 2, x0: left - 30, x1: (ex1 + x(2000)) / 2 },
        ...pts.map((d, i) => ({ p: String(d.yr), v: d.v, cx: x(d.yr), x0: i === 0 ? (ex1 + x(2000)) / 2 : (x(d.yr - 1) + x(d.yr)) / 2, x1: i === pts.length - 1 ? W : (x(d.yr) + x(d.yr + 1)) / 2 }))];
      BG.hover(svg.append('g').selectAll('rect').data(bands).join('rect').attr('class', 'bg-hit')
        .attr('x', (d) => d.x0).attr('width', (d) => d.x1 - d.x0).attr('y', top).attr('height', H - bottom - top), tip,
        (d) => [`${gname} · ${pLabel(d.p)}`, [[C.acc, tr(' % de los discos nuevos', '% of new albums'), BG.pct(d.v, 1)]]])
        .on('mouseenter focus', (event, d) => cross.attr('x1', d.cx).attr('x2', d.cx).style('opacity', 1))
        .on('mouseleave blur', () => { cross.style('opacity', 0); tip.hide(); });
    }
    BG.table(part('c-genres', 'table'), [tr('Año', 'Year'), ...S.genres.map((g) => BG.genre(g.genre) + ' (%)')],
      periods.map((p, i) => [pLabel(p), ...S.genres.map((g) => BG.pct(g.share[i], 1))]));
  }

  // ---------------------------------------------------------------- 6. Spanish-language reviews per year
  function drawLang() {
    const el = part('c-lang', 'chart');
    el.replaceChildren();
    BG.legend(part('c-lang', 'legend'), [{ label: tr('España', 'Spain'), color: C.acc }, { label: tr('Latinoamérica', 'Latin America'), color: C.rest }]);
    const rows = S.lang;
    const W = BG.width(el), H = 240, top = 18, bottom = 26, left = 30, right = 8;
    const svg = svgIn(el, W, H, tr('Reseñas de artistas de España y de Latinoamérica cada año', 'Reviews of artists from Spain and Latin America each year'));
    const x = d3.scaleBand().domain(rows.map((r) => r.year)).range([left, W - right]);
    const y = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.spain + r.other)]).nice().range([H - bottom, top]);
    const yt = y.ticks(4).filter(Number.isInteger);
    svg.append('g').selectAll('line').data(yt).join('line').attr('x1', left).attr('x2', W - right)
      .attr('y1', (d) => y(d)).attr('y2', (d) => y(d)).style('stroke', (d) => d === 0 ? C.axis : C.grid);
    svg.append('g').selectAll('text').data(yt).join('text').attr('x', left - 6).attr('y', (d) => y(d)).attr('dy', '0.35em').attr('text-anchor', 'end').text((d) => d);
    const bw = x.bandwidth(), w = Math.min(24, bw - 2), bx = (r) => x(r.year) + (bw - w) / 2;
    for (const r of rows) {
      const tot = r.spain + r.other;
      if (r.spain) svg.append('path').attr('d', bar(bx(r), y(r.spain), w, y(0) - y(r.spain), r.other ? 'none' : 'top', r.other ? 0 : 4)).style('fill', C.acc);
      if (r.other) svg.append('path').attr('d', bar(bx(r), y(tot), w, y(r.spain) - y(tot) - (r.spain ? 2 : 0), 'top')).style('fill', C.rest);
    }
    const peak = rows.reduce((a, r) => (r.spain + r.other > a.spain + a.other ? r : a));
    svg.append('text').attr('class', 'bg-strong').attr('x', x(peak.year) + bw / 2).attr('y', y(peak.spain + peak.other) - 6).attr('text-anchor', 'middle').text(peak.spain + peak.other);
    svg.append('g').selectAll('text').data(rows.filter((r) => r.year % 5 === 0)).join('text').attr('x', (r) => x(r.year) + bw / 2).attr('y', H - 6).attr('text-anchor', 'middle').text((r) => r.year);
    const tip = BG.tip(el);
    BG.hover(svg.append('g').selectAll('rect').data(rows).join('rect').attr('class', 'bg-hit')
      .attr('x', (r) => x(r.year)).attr('width', bw).attr('y', top).attr('height', H - bottom - top), tip,
      (r) => [String(r.year), [[C.acc, tr(' de artistas de España', ' by artists from Spain'), BG.int(r.spain)], [C.rest, tr(' de Latinoamérica', ' from Latin America'), BG.int(r.other)], [null, tr(' en total', ' in total'), BG.int(r.spain + r.other)]]]);
    BG.table(part('c-lang', 'table'), tr(['Año', 'España', 'Latinoamérica', 'Total'], ['Year', 'Spain', 'Latin America', 'Total']),
      rows.map((r) => [r.year, r.spain, r.other, r.spain + r.other]));
  }

  // ---------------------------------------------------------------- 7. countries outside the US and the UK
  function drawCountries() {
    const el = part('c-countries', 'chart');
    el.replaceChildren();
    const all = S.countries, N = 20;
    let rows = all.slice(0, N);
    const es = all.findIndex((c) => c.code === 'ES');
    if (es >= N) rows = [...rows.slice(0, N - 1), all[es]];
    const W = BG.width(el), rowH = 24, top = 4;
    const svg = svgIn(el, W, 10, tr('Reseñas por país del artista, sin Estados Unidos ni Reino Unido', "Reviews by artist's country, excluding the United States and the United Kingdom"));
    const names = rows.map((c) => BG.country(c.code));
    const left = Math.min(BG.labelWidth(svg, names) + 14, W * 0.4), right = 44;
    const x = d3.scaleLinear().domain([0, d3.max(rows, (c) => c.n)]).range([left, W - right]);
    const H = top + rows.length * rowH + 4; svg.attr('height', H);
    const tip = BG.tip(el);
    rows.forEach((c, i) => {
      const cy = top + i * rowH + rowH / 2, h = 14, col = c.code === 'ES' ? C.acc : C.rest;
      svg.append('text').attr('x', left - 10).attr('y', cy).attr('dy', '0.35em').attr('text-anchor', 'end')
        .attr('class', c.code === 'ES' ? 'bg-strong' : null).style('fill', 'var(--color-fg)').text(`${all.indexOf(c) + 1}. ${names[i]}`);
      svg.append('path').attr('d', bar(left, cy - h / 2, x(c.n) - left, h, 'right')).style('fill', col);
      svg.append('text').attr('x', x(c.n) + 6).attr('y', cy).attr('dy', '0.35em').text(BG.int(c.n));
      BG.hover(svg.append('rect').attr('class', 'bg-hit').attr('x', 0).attr('width', W).attr('y', cy - rowH / 2).attr('height', rowH).datum(c), tip,
        (d) => [BG.country(d.code), [[col, tr(' reseñas', ' reviews'), BG.int(d.n)], [null, tr(' puesto fuera de EE. UU. y R. Unido', ' rank outside the US and UK'), String(all.indexOf(d) + 1)]]]);
    });
    svg.insert('line', ':first-child').attr('x1', left).attr('x2', left).attr('y1', top).attr('y2', H - 4).style('stroke', C.axis);
    BG.table(part('c-countries', 'table'), tr(['País', 'Reseñas'], ['Country', 'Reviews']), all.map((c) => [BG.country(c.code), BG.int(c.n)]));
  }

  // ---------------------------------------------------------------- 8. Spanish albums
  function drawSpain() {
    const el = part('c-spain', 'chart');
    el.replaceChildren(...S.spain.map((a) => BG.albumCard({
      artist: a.artist, album: a.album, score: a.score, url: a.url, bnm: a.bnm, spotify: a.spotify,
      img: a.img && !/^https?:/.test(a.img) ? BG.ROOT + a.img : a.img,   // img/covers/… is the site's own copy
      meta: [a.year ?? (a.before ? tr('antes de ', 'before ') + a.before.slice(0, 4) : ''), a.genre === 'Sin etiqueta' ? '' : BG.genre(a.genre)].filter(Boolean).join(' · ')
    })));
  }

  // ---------------------------------------------------------------- wiring
  const DRAW = { historia: [drawHist, drawBand, drawExt, drawCritics, drawGenres], espana: [drawLang, drawCountries, drawSpain] };
  const draw = (tab) => { if (!S || !DRAW[tab]) return; DRAW[tab].forEach((f) => { try { f(); } catch (e) { console.error(f.name, e); } }); drawn.add(tab); };

  const avgLang = (a, b) => d3.mean(S.lang.filter((r) => r.year >= a && r.year <= b), (r) => r.spain + r.other);
  function fillText() {
    const e = S.eras, top = S.spain[0];
    const withC = S.totals.with_country;
    BG.fill(document, { ...S, eras: { era: e[ERA], mid: e[MID], recent: e[RECENT] } }, {
      'eras.era.mean': BG.n(e[ERA].mean), 'eras.recent.mean': BG.n(e[RECENT].mean),
      'eras.era.p25': BG.n(e[ERA].p25), 'eras.era.p75': BG.n(e[ERA].p75), 'eras.recent.p25': BG.n(e[RECENT].p25), 'eras.recent.p75': BG.n(e[RECENT].p75),
      spain_n: BG.int(S.spain.length), spain_artists: BG.int(S.spain_artists),
      spain_top: top ? tr(`${top.artist}, con ${top.album} (${BG.n(top.score)})`, `${top.artist}'s ${top.album} (${BG.n(top.score)})`) : '—',
      hisp_early: BG.n(avgLang(2000, 2009), 1), hisp_late: BG.n(avgLang(2017, 2025), 1),
      us_pct: BG.pct(100 * S.totals.us / withC, 0), gb_pct: BG.pct(100 * S.totals.gb / withC, 0),
      last_review_txt: BG.dateTxt(S.last_review), built_txt: BG.dateTxt(S.built)
    });
  }

  BG.tabs.on((tab) => { if (S && !drawn.has(tab)) draw(tab); });
  BG.onResize(() => { drawn.clear(); draw(BG.tabs.current); });
  BG.getJSON('data/story.json').then((data) => {
    S = data; fillText(); draw(BG.tabs.current);
  }).catch((err) => {
    console.error(err);
    document.querySelectorAll('[data-chart]').forEach((el) => { el.replaceChildren(BG.el('p', 'bg-note', tr('No se han podido cargar los datos.', 'The data could not be loaded.'))); });
  });
  document.addEventListener('DOMContentLoaded', () => BG.tabs.start());
  if (document.readyState !== 'loading') BG.tabs.start();
})();
