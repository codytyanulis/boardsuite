// Draws the apps' pages (Dec 22), in the iPad look since Dec 23. Each app sends its pages as blocks (sections, rows, tags
// and colors); ipad.js lays them out like the iPad and this file draws them. View only.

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
  folder: 'M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z',
  history: 'M3.5 12a8.5 8.5 0 108.5-8.5A9 9 0 005 6.5L3.5 8M3.5 3.5V8H8M12 7.5V12l3 2',
  chat: 'M4 5h16v11H10l-4 4v-4H4zM8 9h8M8 12.5h5',
  grid: 'M4.5 4.5h3v3h-3zM10.5 4.5h3v3h-3zM16.5 4.5h3v3h-3zM4.5 10.5h3v3h-3zM10.5 10.5h3v3h-3zM16.5 10.5h3v3h-3zM4.5 16.5h3v3h-3zM10.5 16.5h3v3h-3zM16.5 16.5h3v3h-3z',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  search: 'M10.5 17a6.5 6.5 0 100-13 6.5 6.5 0 000 13zM15.5 15.5L20 20',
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

/** A flat bar: rounded track, rounded fill. SVG, so it looks the same in every browser (the number is always in the text). */
export function bar(v, cls) {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('class', cls);
  s.setAttribute('aria-hidden', 'true');
  const r = document.createElementNS(NS, 'rect');
  r.setAttribute('width', Math.max(0, Math.min(1, Number(v) || 0)) * 100 + '%');
  r.setAttribute('height', '100%');
  r.setAttribute('rx', '4');
  s.append(r);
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

  const meter = ([v, color]) => bar(v, 'm-bar ' + cx(color));

  /** One row: title and value on a line, a bar under it, then small text. opts.onclick makes it a button; opts.body is shown under it when open. */
  function row(r, opts = {}) {
    const value = r.r || r.rs ? el('div', { class: 'm-right' }, r.r ? el('b', { class: cx(r.r[1]) }, r.r[0]) : '', r.rs ? el('span', {}, r.rs) : '') : '';
    const subs = (r.s || []).filter(([t]) => t).map(([t, c]) => el('div', { class: 'm-s ' + cx(c) }, t));
    const title = el('div', { class: 'm-t ' + cx(r.c) }, r.t);
    // A window row reads "closes …" first, then its bar, then what's left (the Planner); others go bar, then text.
    const tags = r.g && r.g.length ? el('div', { class: 'm-tags' }, r.g.map(tag)) : '';
    const early = r.bar && r.group != null ? subs.splice(0, 1) : [];
    const main = r.bar
      ? el('div', { class: 'm-main' }, el('div', { class: 'm-line' }, title, value), early, meter(r.bar), subs, tags)
      : el('div', { class: 'm-main' }, title, subs, tags);
    const kids = [r.ring ? ring(r.ring) : '', r.check ? el('span', { class: 'm-check ' + (r.check === 'open' ? 'open' : cx(r.check)) }, r.check === 'open' ? '' : '✓') : '',
      r.badge ? tag(r.badge) : '', main, r.bar ? '' : value, r.dot ? el('i', { class: 'm-dot ' + cx(r.dot) }) : ''];
    const cls = 'm-row' + (r.thin ? ' thin' : '') + (opts.picked ? ' picked' : '');
    const line = opts.onclick
      ? el('button', { class: cls + ' tap', 'aria-expanded': opts.page ? null : String(!!opts.body), 'aria-pressed': opts.page ? String(!!opts.picked) : null, onclick: opts.onclick }, ...kids, chev(opts.body ? 'down' : 'right'))
      : el('div', { class: cls }, ...kids);
    return el('div', { class: 'm-item' }, line, opts.body || '');
  }
  const chev = (way) => el('span', { class: 'm-chev ' + way, 'aria-hidden': 'true' });
  const head = (t, n, c) => (t ? el('div', { class: 'm-hd' }, el('h2', { class: 'm-h' + (c ? ' ' + cx(c) : '') }, t), n ? el('span', {}, n) : '') : '');

  function section(b, opts, key) {
    const rows = opts.keep ? b.rows.filter(opts.keep) : b.rows;
    if (opts.keep && opts.filtering && !rows.length) return '';
    ui.open = ui.open || {};
    const open = !!ui.open[key];
    const flip = () => { ui.open[key] = !open; redraw(); };
    const n = b.count || (b.n && rows.length !== b.rows.length) ? (rows.length ? String(rows.length) : '') : b.n;
    if (b.fold) {   // starts closed: one row that opens, like "Past periods" in the app
      return el('section', { class: 'm-sec' }, el('div', { class: 'm-card' },
        el('button', { class: 'm-row tap', 'aria-expanded': String(open), onclick: flip }, el('div', { class: 'm-main' }, el('div', { class: 'm-t c-text' }, b.t)),
          el('div', { class: 'm-right' }, el('b', { class: 'c-dim' }, n || String(rows.length))), chev(open ? 'down' : 'right')),
        open ? rows.map((r) => row(r, opts.row ? opts.row(r) : {})) : ''), open && b.foot ? el('p', { class: 'm-foot' }, b.foot) : '');
    }
    const lim = b.limit && !open && !opts.filtering ? b.limit : rows.length;
    const list = rows.slice(0, lim).map((r) => row(r, opts.row ? opts.row(r) : {}));
    return el('section', { class: 'm-sec' }, head(b.t, n, b.c),
      el('div', { class: 'm-card' }, list.length ? list : el('div', { class: 'm-empty' }, b.empty || 'None.'),
        rows.length > lim ? el('button', { class: 'm-more', onclick: flip }, `Show all ${rows.length}`) : ''),
      b.foot ? el('p', { class: 'm-foot' }, b.foot) : '');
  }

  /** The one thing that matters most on a page, on the accent color. */
  const big = (b) => el('div', { class: 'm-hero bg-' + (COLORS.has(b.c) ? b.c : 'accent') }, el('div', { class: 'm-ht' }, b.t),
    el('div', { class: 'm-big' + (/^[\d.,]+$/.test(b.v) ? '' : ' word') }, b.v, b.u ? el('small', {}, b.u) : ''), b.foot ? el('div', {}, b.foot) : '');
  const tiles = (items, cols) => el('div', { class: 'm-tiles' + (cols ? ' x' + cols : '') }, items.map(([t, v, c]) => el('div', { class: 'm-tile' }, el('b', { class: cx(c) }, v), el('span', {}, t))));

  /** "Days left": names down the side, a column per currency. */
  function daysTable(b, opts) {
    const rows = opts.keep ? b.rows.filter((r) => opts.keep({ t: r.t, s: [[r.sub, 'dim']] })) : b.rows;
    const right = (i) => (i ? 'num' : '');
    return el('section', { class: 'm-sec' }, head(b.t, b.n), el('div', { class: 'm-card' }, el('table', { class: 'm-dtable' },
      el('thead', {}, el('tr', {}, b.cols.map((c, i) => el('th', { scope: 'col', class: right(i) }, c)))),
      el('tbody', {}, rows.map((r) => el('tr', {}, el('th', { scope: 'row' }, r.t, r.sub ? el('div', { class: 'm-s c-red' }, r.sub) : ''),
        r.cells.map(([t, c, thin]) => el('td', { class: 'num ' + cx(c) + (thin || c === 'dim' ? ' thin' : '') }, t)))))),
    rows.length ? '' : el('div', { class: 'm-empty' }, 'No one matches.')));
  }

  /** No-notices by type; picking one filters Done. */
  function types(b) {
    const total = b.items.reduce((s, i) => s + i[1], 0);
    if (!total) return '';
    return el('section', { class: 'm-sec' }, head(b.t, b.n), el('div', { class: 'm-card' }, b.items.map((i) => {
      const on = ui.nnType === i[0];
      return row({ t: i[0], c: 'text', r: [i[3].replace(' · ', ', ').replace('pass', 'passed'), 'text'], bar: [i[1] / total, i[2]] },
        { page: true, picked: on, onclick: () => { ui.nnType = on ? '' : i[0]; redraw(); } });
    })), el('p', { class: 'm-foot' }, 'Pick a type to show only those under Done.'));
  }
  const goal = (b) => el('div', { class: 'm-card m-pad m-goal' }, el('div', { class: 'm-line' }, el('div', { class: 'm-big' }, b.v, el('small', {}, b.u)), el('b', { class: cx(b.r[1]) }, b.r[0])), meter(b.bar), el('p', { class: 'm-foot in' }, b.foot));

  const stat = ([t, v, c]) => el('div', { class: 'm-stat' }, el('span', {}, t), el('b', { class: cx(c) }, v));

  function unitCard(u) {
    const kids = [el('div', { class: 'm-uhead' }, el('b', {}, u.name), el('span', {}, u.sub)), el('div', { class: 'm-stats' }, u.items.map(stat))];
    if (u.slope) {
      const [f, p] = u.slope;
      kids.push(el('div', { class: 'm-uslope' }, el('span', {}, 'Average hours flown vs pace'), el('b', {}, `${f.toFixed(1)} / ${p.toFixed(1)}`)),
        meter([Math.min(f / Math.max(p, 0.1), 1), f >= p ? 'green' : 'amber']));
    }
    return el('div', { class: 'm-card m-unit' }, ...kids);
  }

  function block(b, opts, n) {
    switch (b.k) {
      case 'note': return el('p', { class: 'm-foot ' + cx(b.c) }, b.t);
      case 'big': return big(b);
      case 'tiles': return tiles(b.items, b.cols);
      case 'stats': return tiles(b.items);
      case 'strip': return el('div', { class: 'm-stripwrap' }, el('div', { class: 'm-card m-strip' }, b.items.map(([t, v, c]) => el('div', { class: 'm-sc' }, el('b', { class: cx(c) }, v), el('span', {}, t)))),
        b.legend ? el('div', { class: 'm-legend' }, b.legend.map(([t, c]) => el('span', {}, el('i', { class: cx(c) }, '●'), ' ' + t))) : '');
      case 'goal': return goal(b);
      case 'table': return daysTable(b, opts);
      case 'types': return types(b);
      case 'units': return el('div', { class: 'm-units' }, b.items.map(unitCard));
      case 'sec': return section(b, opts, (opts.key || '') + '|' + n);
      default: return '';
    }
  }

  /** Draws a page. opts: keep(row) filter, filtering, row(r) → {onclick, body}, key. */
  const blocks = (list, opts = {}) => el('div', { class: 'm-page' }, (list || []).map((b, n) => block(b, opts, n)));

  /** Table with the header row and the name column locked, like the app's Currency & Training. */
  function grid(u) {
    return el('section', { class: 'm-sec' }, head(u.name, u.rows.length ? String(u.rows.length) : ''),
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

  return { blocks, row, grid, seg, select, tag, tiles, head, big };
}
