// Mirrors the apps (Dec 22). Each app sends its pages as blocks – the same sections, rows, tags and colors it draws –
// and this file draws them. View only. No math here: the apps do it.

const NS = 'http://www.w3.org/2000/svg';
const COLORS = new Set(['text', 'dim', 'accent', 'amber', 'red', 'green', 'blue', 'teal', 'purple', 'pink', 'tan']);
const cx = (c) => 'c-' + (COLORS.has(c) ? c : 'text');

// Tab icons, drawn to match the apps' tiles (24 × 24 outlines).
const ICONS = {
  plane: 'M3 13l8-2V5a1.5 1.5 0 013 0v5l7 4v2l-7-2v4l2 2v1l-3.5-1L9 20v-1l2-2v-3l-8 1z',
  gauge: 'M4 18a9 9 0 1116 0M12 15l4-5M12 15h.01',
  bars: 'M5 20v-7M10 20V6M15 20v-10M20 20V3',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
  seal: 'M12 3l2.5 2 3.2-.2.7 3.1 2.6 1.9-1.3 2.9 1 3-2.9 1.3-1 3.1-3.2-.5L12 22l-2.6-2.4-3.2.5-1-3.1-2.9-1.3 1-3L2 9.8l2.6-1.9.7-3.1L8.5 5zM8.5 12.5l2.5 2.5 4.5-5',
  tray: 'M4 14v5h16v-5M12 4v10M8 10l4 4 4-4',
  book: 'M5 4h13v16H6.5A1.5 1.5 0 015 18.5zM5 18a1.5 1.5 0 011.5-1.5H18M9 8h5',
  alert: 'M11 20a8 8 0 118-9M11 7v5l3 2M19 15v3M19 21h.01',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  person: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
  help: 'M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9.5a2.5 2.5 0 114 2c-1 .7-1.5 1.2-1.5 2.3M12 17h.01',
  chart: 'M4 4v16h16M7 15l4-4 3 2 5-6',
  bolt: 'M13 3L5 14h6l-1 7 8-11h-6z',
  check: 'M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2',
  people: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20a6.5 6.5 0 0113 0M16 4.5a3.5 3.5 0 010 6.5M18 14a6.5 6.5 0 013.5 6',
  pencil: 'M4 20h16M6 16l1-4 9-9 3 3-9 9z',
  doc: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  org: 'M5 21V4h9v17M14 9h5v12M3 21h18M8 8h3M8 12h3M8 16h3',
  up: 'M12 16V5M8 9l4-4 4 4M5 19h14',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2M20 14v6h-6',
};

export function icon(name) {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', 'ico');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', ICONS[name] || ICONS.doc);
  s.append(p);
  return s;
}

/** helpers = { el, note, redraw(): draw the current tab again, ui: state object kept between draws } */
export function makeMirror({ el, note, redraw, ui }) {
  const tag = ([t, c]) => el('span', { class: 'm-tag ' + cx(c) }, t);

  function ring([n, frac, color]) {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 44 44');
    s.setAttribute('class', 'm-ring ' + cx(color));
    const c = 2 * Math.PI * 18;
    for (const [cls, len] of [['bg', c], ['fg', c * frac]]) {
      const o = document.createElementNS(NS, 'circle');
      for (const [k, v] of Object.entries({ cx: 22, cy: 22, r: 18, fill: 'none', class: cls, 'stroke-dasharray': `${len} ${c}`, transform: 'rotate(-90 22 22)' })) o.setAttribute(k, v);
      s.append(o);
    }
    const t = document.createElementNS(NS, 'text');
    t.setAttribute('x', 22); t.setAttribute('y', 26.5); t.setAttribute('text-anchor', 'middle');
    t.textContent = n;
    s.append(t);
    return s;
  }

  const meter = ([v, color]) => el('meter', { class: 'm-bar ' + cx(color), min: '0', max: '1', value: String(v) });

  /** One row. opts.onclick makes it a button; opts.body is shown under it when open. */
  function row(r, opts = {}) {
    const right = r.r || r.rs ? el('div', { class: 'm-right' }, r.r ? el('b', { class: cx(r.r[1]) }, r.r[0]) : '', r.rs ? el('span', {}, r.rs) : '') : '';
    const main = el('div', { class: 'm-main' },
      el('div', { class: 'm-t ' + cx(r.c) }, r.t),
      (r.s || []).map(([t, c]) => el('div', { class: 'm-s ' + cx(c) }, t)),
      r.g && r.g.length ? el('div', { class: 'm-tags' }, r.g.map(tag)) : '',
      r.bar ? meter(r.bar) : '');
    const kids = [r.edge ? el('i', { class: 'm-edge ' + cx(r.edge) }) : '', r.ring ? ring(r.ring) : '',
      r.check ? el('span', { class: 'm-check ' + (r.check === 'open' ? 'open' : cx(r.check)) }, r.check === 'open' ? '' : '✓') : '',
      r.badge ? tag(r.badge) : '', main, right, r.dot ? el('i', { class: 'm-dot ' + cx(r.dot) }) : ''];
    const line = opts.onclick
      ? el('button', { class: 'm-row tap', 'aria-expanded': String(!!opts.body), onclick: opts.onclick }, ...kids, el('span', { class: 'm-chev' }, opts.body ? '▾' : '›'))
      : el('div', { class: 'm-row' }, ...kids);
    return el('div', { class: 'm-item' }, line, opts.body || '');
  }

  function section(b, opts, key) {
    const rows = opts.keep ? b.rows.filter(opts.keep) : b.rows;
    if (opts.keep && opts.filtering && !rows.length) return '';
    ui.open = ui.open || {};
    const open = !!ui.open[key];
    const flip = () => { ui.open[key] = !open; redraw(); };
    const title = opts.filtering && rows.length !== b.rows.length ? b.t.replace(/ · \d+$/, '') + ` · ${rows.length}` : b.t;
    const head = !b.t ? '' : b.fold
      ? el('button', { class: 'm-h fold ' + cx(b.c || 'head'), 'aria-expanded': String(open), onclick: flip }, title, el('span', {}, open ? ' ▾' : ' ▸'))
      : el('h3', { class: 'm-h' + (b.c ? ' ' + cx(b.c) : '') }, title);
    if (b.fold && !open) return el('section', { class: 'm-sec' }, head);
    const lim = b.limit && !open && !opts.filtering ? b.limit : rows.length;
    const list = rows.slice(0, lim).map((r) => row(r, opts.row ? opts.row(r) : {}));
    return el('section', { class: 'm-sec' }, head,
      el('div', { class: 'm-card' }, list.length ? list : el('div', { class: 'm-empty' }, b.empty || 'None.'),
        rows.length > lim ? el('button', { class: 'm-more', onclick: flip }, `Show all ${rows.length} ▾`) : ''),
      b.foot ? el('p', { class: 'm-foot' }, b.foot) : '');
  }

  const stat = ([t, v, c]) => el('div', { class: 'm-stat' }, el('span', {}, t), el('b', { class: cx(c) }, v));

  function donut(b) {
    const total = b.items.reduce((s, i) => s + i[1], 0);
    if (!total) return el('section', { class: 'm-sec' }, el('h3', { class: 'm-h' }, b.t), el('div', { class: 'm-card' }, el('div', { class: 'm-empty' }, b.empty)));
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 140 140'); s.setAttribute('class', 'm-donut'); s.setAttribute('aria-hidden', 'true');
    const c = 2 * Math.PI * 50;
    let at = 0;
    for (const i of b.items) {
      const o = document.createElementNS(NS, 'circle');
      const len = (i[1] / total) * c;
      for (const [k, v] of Object.entries({ cx: 70, cy: 70, r: 50, fill: 'none', 'stroke-width': 26, 'stroke-dasharray': `${Math.max(len - 2, 0)} ${c}`, 'stroke-dashoffset': -at,
        transform: 'rotate(-90 70 70)', class: 'arc ' + cx(i[2]) + (ui.nnType && ui.nnType !== i[0] ? ' off' : '') })) o.setAttribute(k, v);
      at += len;
      s.append(o);
    }
    return el('section', { class: 'm-sec' }, el('h3', { class: 'm-h' }, b.t), el('div', { class: 'm-card m-dwrap' }, s,
      el('div', { class: 'm-dleg' }, b.items.map((i) => el('button', { class: 'm-row tap', 'aria-pressed': String(ui.nnType === i[0]), onclick: () => { ui.nnType = ui.nnType === i[0] ? '' : i[0]; redraw(); } },
        el('i', { class: 'm-dot ' + cx(i[2]) }), el('div', { class: 'm-main' }, i[0]), el('span', { class: 'm-s c-dim' }, i[3]))))),
    el('p', { class: 'm-foot' }, 'Pick a type to filter the Done list.'));
  }

  function unitCard(u) {
    const kids = [el('div', { class: 'm-uhead' }, el('b', {}, u.name), el('span', {}, u.sub)), el('div', { class: 'm-stats' }, u.items.map(stat))];
    if (u.slope) {
      const [f, p] = u.slope;
      kids.push(el('div', { class: 'm-uslope' }, el('span', {}, 'Glideslope · avg flown vs pace'), el('b', {}, `${f.toFixed(1)} / ${p.toFixed(1)}`)),
        meter([Math.min(f / Math.max(p, 0.1), 1), f >= p ? 'green' : 'amber']));
    }
    return el('div', { class: 'm-card m-unit' }, ...kids);
  }

  function block(b, opts, n) {
    switch (b.k) {
      case 'note': return el('p', { class: 'm-foot ' + cx(b.c) }, b.t);
      case 'legend': return el('div', { class: 'm-card m-legend' }, b.items.map(tag), el('span', { class: 'c-red' }, b.red));
      case 'stats': return el('section', { class: 'm-sec' }, b.t ? el('h3', { class: 'm-h' }, b.t) : '',
        el('div', { class: 'm-card m-pad' }, el('div', { class: 'm-stats' }, b.items.map(stat)), b.foot ? el('p', { class: 'm-foot in' }, b.foot) : ''));
      case 'hero': return el('div', { class: 'm-card m-hero' }, el('span', { class: 'm-k' }, b.t), el('div', { class: 'm-big' }, b.v, el('small', {}, b.u)),
        el('div', { class: 'm-stats' }, b.items.map(stat)), el('p', { class: 'm-foot in' }, b.foot));
      case 'pigs': return el('section', { class: 'm-sec' }, el('h3', { class: 'm-h' }, b.t), el('div', { class: 'm-card m-pigs' },
        b.items.map(([l, who, h]) => el('div', {}, el('span', { class: 'pig', 'aria-hidden': 'true' }, '🐷'), el('span', { class: 'm-k' }, l), el('b', {}, who), el('span', { class: 'm-s c-dim' }, h)))));
      case 'donut': return donut(b);
      case 'units': return el('div', { class: 'm-units' }, b.items.map(unitCard));
      case 'sec': return section(b, opts, (opts.key || '') + '|' + n);
      default: return '';
    }
  }

  /** Draws a page. opts: keep(row) filter, filtering, row(r) → {onclick, body}, key. */
  const blocks = (list, opts = {}) => el('div', { class: 'm-page' }, (list || []).map((b, n) => block(b, opts, n)));

  /** Table with the header row and the name column locked, like the app's Currency & Training. */
  function grid(u) {
    return el('section', { class: 'm-sec' }, el('h3', { class: 'm-h' }, u.name),
      u.rows.length ? el('div', { class: 'm-grid', tabindex: '0', role: 'region', 'aria-label': u.name }, el('table', {},
        el('thead', {}, el('tr', {}, u.cols.map((c) => el('th', { scope: 'col' }, c)))),
        el('tbody', {}, u.rows.map((r) => el('tr', {}, r.map(([t, c], i) => el(i ? 'td' : 'th', { class: (c === 'red' || c === 'amber' ? 'bg-' + c + ' ' : '') + cx(c), scope: i ? null : 'row' }, t)))))))
        : note('No shared roster from this unit yet.'));
  }

  const seg = (items, val, pick) => el('div', { class: 'm-seg', role: 'group' }, items.map(([k, t]) =>
    el('button', { class: k === val ? 'on' : '', 'aria-pressed': String(k === val), onclick: () => pick(k) }, t)));

  const select = (label, items, val, pick) => {
    const s = el('select', { 'aria-label': label }, items.map(([k, t]) => el('option', { value: k, selected: k === val }, t)));
    s.onchange = () => pick(s.value);
    return s;
  };

  return { blocks, row, grid, seg, select, tag, stat };
}
