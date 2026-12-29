// The iPad look (Dec 23): turns the pages the apps send into the layout the iPad apps draw – hero card, bars, tiles,
// "days left" table, month groups. Wording and grouping only; every number still comes from the app. Anything this file
// doesn't recognize is drawn the way it was sent.

const KEEP = new Set(('APART NVG NVD NVS NG NS CBRN PE RL FAC ACT AMS PFE LAO DA CAFRS DNIF PC PI UT AMC IP SP IE ME MP MTF FI SI CE FE NRCM RCM RC ROC-V HIRTA '
  + 'ALSE GT MBO TC ATP SD AAR UIC PCS II III IV VI IX XII SOP ATM AR GS MDS FL HO HR XP EBS APU ERFS FRIES FLIR HUD HAATS SPIES FAA PDF PPTX XLSX AA TO&E OH N/A NN TF '
  + 'ACAT AH-64 UH-60M HH-60M SFTS ACFT').split(' '));
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const cap = (w) => w.charAt(0) + w.slice(1).toLowerCase();

/** "CLOSEOUT OVERDUE" → "Closeout overdue". Same rule as the app (SBWord.plain). */
export function plain(s) {
  s = String(s == null ? '' : s).replace(/^⚑ /, '').replace(/ · /g, ', ');
  const shouting = /[A-Z]/.test(s) && s === s.toUpperCase();
  if (!shouting) return s.split(' ').map((w) => (MONTHS.includes(w) ? cap(w) : w)).join(' ');
  let first = true;
  return s.split(' ').map((w) => {
    const core = w.replace(/^[^A-Z0-9]+|[^A-Z0-9]+$/gi, '');
    if (!/[A-Z]/.test(core)) return w;
    const lead = first;
    first = false;
    if (KEEP.has(core) || core.startsWith('GT-') || core.includes('(')) return w;   // note 517: gunnery tables keep their capitals
    if (core === 'REFR') return 'refresher';
    if (/^\d/.test(core)) return w.toLowerCase();
    if (MONTHS.includes(core)) return cap(w);
    if (/\d/.test(core)) return w;
    const low = w.toLowerCase();
    return lead ? low.replace(/[a-z]/, (c) => c.toUpperCase()) : low;
  }).join(' ').replace(/ [—–] /g, ' to ');
}

/** "FROST, JAMIE A." / "Frost, Jamie" / "Jamie Frost" → "FROST J.", the way the apps shorten a name. */
export function shortName(name) {
  const n = String(name || '').trim();
  if (n.includes(',')) {
    const [last, rest = ''] = n.split(/,(.*)/).map((x) => x.trim());
    return last.toUpperCase() + (rest ? ' ' + rest[0].toUpperCase() + '.' : '');
  }
  const w = n.split(/\s+/);
  return w.length > 1 ? w[w.length - 1].toUpperCase() + ' ' + w[0][0].toUpperCase() + '.' : n.toUpperCase();
}

/** "FROST J." → "Frost J.", with the person's own capitals (McKay) when the record has them. */
export function caser(people) {
  const own = new Map();
  for (const p of people || []) {
    const n = String(p.name || '');
    const last = n.includes(',') ? n.split(',')[0].trim() : n.split(/\s+/).pop();
    if (last && last !== last.toUpperCase()) own.set(last.toUpperCase(), last);
  }
  const title = (w) => w.toLowerCase().replace(/(^|[\s\-'’])([a-z])/g, (m, a, b) => a + b.toUpperCase());
  return (s) => {
    const m = /^(★ )?((?:[A-Z]{2,3}|1LT|2LT|CW\d|WO1|1SG) )?([A-Z][A-Z\-'’ ]*?) ([A-Z]\.)$/.exec(s);
    const full = !m && /^(★ )?((?:[A-Z]{2,3}|1LT|2LT|CW\d|WO1|1SG) )?([A-Z][A-Z\-'’ ]*), ([A-Z][A-Z\-'’. ]*)$/.exec(s);
    if (full) return (full[1] || '') + (full[2] || '') + (own.get(full[3]) || title(full[3])) + ', ' + title(full[4]);
    if (!m) return s;
    return (m[1] || '') + (m[2] || '') + (own.get(m[3]) || title(m[3])) + ' ' + m[4];
  };
}

const dayMs = 86400000;
/** "Dec 30, 2026" or "DEC 30, 2026" → Date at noon, or null. */
export function readDate(s) {
  const m = /([A-Z]{3}) (\d{1,2}), (\d{4})/i.exec(s || '');
  const i = m ? MONTHS.indexOf(m[1].toUpperCase()) : -1;
  return i < 0 ? null : new Date(+m[3], i, +m[2], 12);
}
export function daysTo(d) {
  const n = new Date();
  return Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / dayMs);
}
const showDate = (d) => `${cap(MONTHS[d.getMonth()])} ${String(d.getDate()).padStart(2, '0')}, ${d.getFullYear()}`;
export const days = (n) => (n === 1 ? '1 day' : `${n} days`);

// ---------- shared ----------

/** Section title "RL3 · 2" → title and a count on the right; plain words everywhere. */
function tidySec(b, name) {
  const m = /^(.*?)(?: · (\d+)| \((\d+)\))$/.exec(b.t || '');
  return { ...b, t: plain(m ? m[1] : b.t), n: m ? m[2] || m[3] : b.n || '', c: '', empty: plain(b.empty), foot: b.foot && plain(b.foot), rows: b.rows.map((r) => tidyRow(r, name)) };
}
function tidyRow(r, name) {
  const o = { ...r, t: name(r.t) === r.t ? plain(r.t) : name(r.t) };
  if (r.s) o.s = r.s.map(([t, c]) => [plain(t), c === 'tan' ? 'dim' : c]);
  if (r.g) o.g = r.g.map(([t, c]) => [plain(t), c]);
  if (r.r) o.r = [plain(r.r[0]), r.r[1]];
  if (r.rs) o.rs = plain(r.rs);
  delete o.edge;
  return o;
}
const statTiles = (items) => ({ k: 'tiles', items: items.map(([t, v, c]) => [plain(t), /^0\d$/.test(v) ? v.slice(1) : v, c]) });

/** Any page: plain words, counts as tiles, rings and "/ 24.0" values as bars. */
export function tidy(blocks, name = (s) => s) {
  const out = [];
  for (const b of blocks || []) {
    if (b.k === 'sec') out.push({ ...tidySec(b, name), rows: b.rows.map((r) => barred(tidyRow(r, name), r)) });
    else if (b.k === 'stats') { out.push(statTiles(b.items)); if (b.foot) out.push({ k: 'note', t: plain(b.foot), c: 'dim' }); }
    else if (b.k === 'legend') continue;   // colors now sit next to words, so there is nothing to explain
    else if (b.k === 'note') out.push({ ...b, t: plain(b.t) });
    else out.push(b);
  }
  return out;
}

/** Ring countdowns and "17.0 / 24.0" values become a value over a bar. */
function barred(o, raw) {
  if (raw.ring) {
    const [n, frac, color] = raw.ring;
    const exp = readDate(raw.rs);
    const gone = /NOT CURRENT|EXPIRED|DE-QUALIFIED/.exec(raw.rs || '');
    const subs = (o.s || []).map((x) => x[0]);
    return { ...o, ring: null, rs: '', r: [gone ? plain(gone[0]) : days(n), color], bar: [frac, color], s: [[[exp ? showDate(exp) : '', ...subs].filter(Boolean).join(' · '), 'dim']] };
  }
  if (raw.bar && /^\/ /.test(raw.rs || '') && raw.r) return { ...o, rs: '', r: [`${raw.r[0].replace('✓ ', '')} of ${raw.rs.slice(2)} h`, raw.r[1]] };
  return o;
}

// ---------- FlightBoard ----------

export function status(blocks) {
  const hero = blocks.find((b) => b.k === 'hero');
  const rest = tidy(blocks.filter((b) => b.k !== 'hero'));
  const raw = blocks.find((b) => b.k === 'sec' && b.t === 'Currency');
  const out = [];
  const first = raw && raw.rows.filter((r) => r.ring).sort((a, b) => a.ring[0] - b.ring[0])[0];
  if (first) {
    const [n, , color] = first.ring;
    const exp = readDate(first.rs);
    const last = ((first.s || [])[0] || [''])[0];
    const ok = !/NOT CURRENT/.test(first.rs || '');
    out.push(ok ? { k: 'big', t: first.t + ' runs out first', v: String(n), u: n === 1 ? 'day left' : 'days left', foot: (exp ? `Good through ${showDate(exp)}. ` : '') + last + '.', c: color }
      : { k: 'big', t: first.t, v: 'Not current', u: '', foot: last + '.', c: 'red' });
  }
  for (const b of rest) {
    if (b.k === 'sec' && b.t.startsWith('Semiannual')) {
      const end = b.rows.map((r) => (r.t === 'Period' ? (r.r || [''])[0] : '')).join('').split(/ (?:to|–) /)[1];
      const left = end && readDate(end) ? daysTo(readDate(end)) : null;
      const isBar = (r) => !!r.bar;
      const rows = [...b.rows.filter(isBar).map((r) => {
        const m = /^([\d.]+) of ([\d.]+) h$/.exec(r.r[0]);
        const go = m ? m[2] - m[1] : 0;
        return { ...r, s: [[m && go > 0.04 ? `${go.toFixed(1)} h to go${left != null ? ', ' + days(left) + ' left' : ''}` : 'Minimum met', 'dim']] };
      }), ...b.rows.filter((r) => !isBar(r)).map((r) => ({ ...r, thin: true, r: r.r && [r.r[0].replace(' – ', ' to '), r.r[1]] }))];
      out.push({ ...b, t: 'Semiannual minimums', n: end ? 'ends ' + end : '', rows });
    } else out.push(b.k === 'sec' ? { ...b, rows: b.rows.map((r) => ({ ...r, t: r.t.replace(' – ', ' to ') })) } : b);
  }
  if (hero) {
    const v = Object.fromEntries(hero.items.map(([t, x]) => [t, x]));
    const all = /All ([\d.,]+)/.exec(hero.foot || '');
    const rows = [{ t: 'Aircraft', r: [hero.v + ' h', 'text'], rs: v.FLIGHTS ? v.FLIGHTS + (v.FLIGHTS === '1' ? ' flight' : ' flights') : '' }, { t: 'Last 30 days', r: [(v['LAST 30 DAYS'] || '0.0') + ' h', 'text'] },
      { t: 'Last flight', r: [(v['LAST FLIGHT'] || '–').replace(/^(\d+)d ago$/, (m, n) => (n === '0' ? 'Today' : days(+n) + ' ago')), 'dim'] },
      { t: 'Simulator (SFTS)', r: [(v['SFTS TOTAL'] || '0.0') + ' h', 'dim'], rs: `${v.SIMS || 0} sessions, ${v['SFTS ATP YR'] || '0.0'} h this ATP year` }];
    if (all) rows.push({ t: 'Aircraft and simulator', r: [all[1] + ' h', 'dim'] });
    const at = out.findIndex((b) => b.k === 'sec' && b.fold);
    out.splice(at < 0 ? out.length : at, 0, { k: 'sec', t: 'Flight time', rows: rows.map((r) => ({ ...r, thin: true })) });
  }
  return out;
}

export function recency(blocks) {
  const T = [[/^Last done > 60/, 'Over 60 days'], [/^Last done < 30/, 'Under 30 days'], [/^Last done 30/, '30 to 60 days']];
  return blocks.map((b) => {
    if (b.k !== 'sec') return b;
    const t = T.find(([re]) => re.test(b.t));
    return { ...b, c: '', t: t ? t[1] : plain(b.t), n: String(b.rows.length), rows: b.rows.map((r) => {
      const sub = ((r.s || [])[0] || [''])[0];
      const last = readDate(sub);
      const times = /(\d+)×/.exec(sub);
      if (!last) return r;
      const n = Math.max(0, -daysTo(last));
      const color = n > 60 ? 'red' : n >= 30 ? 'amber' : 'accent';
      return { ...r, badge: null, r: [days(n), color], bar: [Math.min(1, n / 60), color], s: [[showDate(last) + (times ? `, logged ${times[1] === '1' ? 'once' : times[1] + ' times'}` : ''), 'dim']] };
    }) };
  });
}

// ---------- StandsBoard ----------

/** Planner: this month in three groups, later months under their own heading, each window with a progress bar. */
export function planner(blocks, people, name) {
  const out = [];
  let month = 0;
  const row = (r) => {
    const m = /^(?:★ )?(.+?) {2}(?:⚑ )?(.*)$/.exec(r.t);
    if (!m) return tidyRow(r, name);
    const [, who, what] = m;
    const o = { ...r, t: name(who), c: 'text', who, s: [], g: [], raw: r.t };
    const apart = /^(WINDOW CLOSES|IN WINDOW|APART OPENS)/.exec(what);
    if (apart) {
      const d = readDate(what);
      const n = d ? daysTo(d) : 0;
      const opens = apart[1] === 'APART OPENS' && n > 0;
      // Already open this month: count down to the close, which comes with the person.
      const same = apart[1] === 'APART OPENS' && !opens ? (people || []).filter((p) => shortName(p.name) === who) : [];
      const end = same.length === 1 && ((same[0].all || []).find((i) => i.g === 'APART') || {}).due;
      const close = end ? new Date(end + 'T12:00:00') : null;
      if (close) o.r = [days(daysTo(close)), r.c];
      else if (d && !(apart[1] === 'APART OPENS' && !opens)) o.r = [n < 0 ? days(-n) + ' late' : opens ? 'In ' + days(n) : days(n), r.c];
      const tags = (r.g || []).filter(([t]) => !/^⚑|^CLOSEOUT/.test(t));
      const left = tags.filter(([t]) => !t.startsWith('✓')).map(([t]) => plain(t));
      const done = tags.length - left.length;
      o.s.push([close ? 'In window, closes ' + showDate(close) : plain(what), 'dim']);
      if (tags.length) {
        o.bar = [done / tags.length, r.c];
        // Build 423 (app): "N of M done", then every requirement as a colored tag.
        o.s.push([`${done} of ${tags.length} done`, 'dim']);
        o.g = tags.map(([t, c]) => [plain(t), t.startsWith('✓') ? 'green' : c]);
      }
    } else o.s.push([plain(what), r.c]);
    for (const [t, c] of r.s || []) o.s.push([plain(t), c]);
    o.group = !apart ? 2 : apart[1] === 'WINDOW CLOSES' ? 0 : 1;
    return o;
  };
  for (const b of blocks) {
    if (b.k === 'legend') continue;
    if (b.k === 'note') {
      const d = readDate(b.t);
      const old = d ? -daysTo(d) : null;
      if (!d) out.push({ k: 'sec', t: '', rows: [{ t: 'Add the unit\'s flight data', c: 'text', s: [['The CAFRS Flight Data export fills in everyone\'s hours.', 'dim']] }] });
      else if (old > 7) out.push({ k: 'sec', t: '', rows: [{ t: `Flight data is ${old} days old`, c: 'text', s: [[`Last added ${showDate(d)}. Import a new export.`, 'dim']] }] });
      continue;
    }
    if (b.k === 'stats') {
      const v = Object.fromEntries(b.items.map(([t, x, c]) => [t, [x, c]]));
      const now = blocks.find((x) => x.k === 'sec' && /^[A-Z][a-z]+ \d{4}$/.test(x.t));
      v.CLOSING = [String(now ? now.rows.map(row).filter((r) => r.group === 0).length : 0), 'red'];
      const order = [['CLOSING', 'Closing'], ['IN WINDOW', 'In window'], ['TO SIGN', 'To sign'], ['CLOSEOUTS', 'Closeouts'], ['WRITE-UPS', 'Write-ups'], ['PROGRESSION', 'Progression']];
      // Build 423 (app): one strip of six two-digit counters, then the color legend.
      out.unshift({ k: 'strip', items: order.filter(([k]) => v[k]).map(([k, t]) => [t.toUpperCase(), String(v[k][0]).padStart(2, '0'), v[k][1]]),
        legend: [['CLOSING · OVERDUE', 'red'], ['APART WINDOW', 'amber'], ['SIGN · CLOSEOUT', 'blue'], ['PROGRESSION · ✓ DONE', 'green']] });
      continue;
    }
    if (b.k !== 'sec') { out.push(b); continue; }
    if (!/^[A-Z][a-z]+ \d{4}$/.test(b.t)) { out.push(tidySec(b, name)); continue; }
    const rows = b.rows.map(row);
    if (month++ === 0) {
      if (!rows.length) out.push({ ...b, empty: 'Nothing due this month.', rows });
      ['Closes this month', 'In window', 'Sign and review'].forEach((t, i) => {
        const list = rows.filter((r) => r.group === i);
        if (list.length) out.push({ ...b, t, rows: list, limit: 0, count: true });
      });
    } else out.push({ ...b, rows, count: true, empty: 'Nothing due.' });
  }
  return out;
}

/** Currency: who lapses first, then one table with aircraft, NVG and hoist days lined up. */
export function currency(blocks, name) {
  const out = [];
  const people = [];
  for (const b of blocks) if (b.k === 'sec' && /^(NOT CURRENT|UNCURRENT WITHIN|CURRENT)/.test(b.t)) for (const r of b.rows) {
    const p = { who: r.t, t: name(r.t), flags: [], out: b.t.startsWith('NOT CURRENT') };
    for (const [t, c] of r.g || []) {
      const m = /^(ACFT|NVG|HOIST|ALSE)[A-Z ]* · (?:NONE|(\d+) D · EXP (.*))$/.exec(t);
      if (m) p[m[1]] = [m[2] == null ? 'None' : c === 'red' && m[2] === '0' ? 'Out' : m[2], c, readDate(m[3])];
      else if (/OVERDUE/.test(t)) p.flags.push(plain(t));
    }
    if (p.ALSE && p.ALSE[1] !== 'green') p.flags.push(p.ALSE[1] === 'red' ? 'ALSE overdue' : 'ALSE due ' + (p.ALSE[2] ? showDate(p.ALSE[2]) : ''));
    p.ends = ['ACFT', 'NVG', 'HOIST'].map((k) => p[k] && p[k][2]).filter(Boolean).sort((a, z) => a - z)[0];
    p.missing = ['ACFT', 'NVG', 'HOIST'].some((k) => p[k] && !p[k][2]);
    people.push(p);
  }
  if (people.length) {
    people.sort((a, b) => (b.missing - a.missing) || ((a.ends || 0) - (b.ends || 0)) || a.t.localeCompare(b.t));
    const gone = people.filter((p) => p.out);
    const first = people[0];
    if (gone.length) out.push({ k: 'big', c: 'red', t: 'Not current', v: String(gone.length), u: gone.length === 1 ? 'person' : 'people', foot: gone.slice(0, 3).map((p) => p.t).join(', ') + (gone.length > 3 ? ` and ${gone.length - 3} more` : '') + ' can\'t fly until they get a PFE.' });
    else if (first.ends) { const n = daysTo(first.ends); out.push({ k: 'big', c: n <= 15 ? 'amber' : 'green', t: first.t + ' lapses first', v: String(n), u: n === 1 ? 'day' : 'days', foot: `Runs out ${showDate(first.ends)}.` }); }
    const hoist = people.some((p) => p.HOIST);
    const cell = (x) => (x ? [x[0], x[1]] : ['N/A', 'dim']);
    out.push({ k: 'table', t: 'Days left', n: 'soonest first', cols: ['Crew', 'Aircraft', 'NVG', ...(hoist ? ['Hoist'] : []), 'Runs out'],
      rows: people.map((p) => ({ who: p.who, t: p.t, sub: p.flags.join(', '), cells: [cell(p.ACFT), cell(p.NVG), ...(hoist ? [cell(p.HOIST)] : []), [p.ends ? showDate(p.ends).slice(0, 6) : 'None', 'dim', true]] })) });
  }
  for (const b of blocks) if (b.k === 'sec' && b.t.startsWith('GLIDE SLOPE')) {
    out.push({ ...b, t: 'Semiannual hours', rows: b.rows.map((r) => {
      const x = barred(tidyRow(r, name), r);
      const gs = /([\d.]+) (BELOW|ABOVE) GS/.exec((r.s || []).map((s) => s[0]).join(' '));
      const go = /^([\d.]+) hrs to go/.exec(((r.s || [])[0] || [''])[0]);
      const fin = /([\d.]+) hrs\/mo to finish/.exec((r.s || []).map((s) => s[0]).join(' '));
      if (!gs) return x;
      const gap = `${gs[1]} h ${gs[2].toLowerCase()} glide slope`;
      return { ...x, s: [[go && +go[1] > 0.05 ? `${go[1]} h to go, ${gap}${fin ? `, needs ${fin[1]} h a month` : ''}` : 'Minimum met, ' + gap, 'dim']] };
    }) });
  }
  for (const b of blocks) if (b.k === 'pigs') {
    const d = /LAST (\d+) DAYS/.exec(b.t);
    out.push({ k: 'sec', t: 'Stick Pig', n: `most hours, last ${d ? d[1] : 90} days`, rows: b.items.map(([l, who, h]) => (who === '–' ? { t: plain(l), s: [[h, 'dim']] } : { t: '🐷 ' + name(who), s: [[plain(l), 'dim']], r: [h.replace(' hrs', ' h'), 'dim'] })) });
  }
  for (const b of blocks) if (b.k === 'note') out.push(b);
  return out;
}

const REASON = { overdue: ['Not current', 'red'], closeout: ['Closeout due', 'purple'], sign: ['Sign 1st period', 'blue'] };
/** Why someone on the roster needs a look, in a few words: [text, color, needs action]. Same order as the app. */
export function reason(r, p) {
  const g = r.g || [];
  const flag = g.find(([t, c]) => c === 'red' && !/^\d+$/.test(t));
  if (flag) return [plain(flag[0]), 'red', true];
  if (g.some(([t, c]) => c === 'red' && /^\d+$/.test(t))) return [...REASON.overdue, true];
  if (g.some(([t]) => t === 'CLOSEOUT DUE')) return [...REASON.closeout, true];
  if (g.some(([t]) => t === 'SIGN 1ST SEMI')) return [...REASON.sign, true];
  if (g.some(([t]) => t === 'DNIF')) return ['DNIF', 'dim', false];
  const open = ((p && p.all) || []).filter((i) => i.g === 'APART' && i.lvl === 'due');
  if (open.length && open[0].due) {
    const n = daysTo(new Date(open[0].due + 'T12:00:00'));
    return n <= 14 ? [`Closes in ${days(n)}`, 'red', true] : ['In window', 'amber', true];
  }
  if (g.some(([t, c]) => c === 'amber' && /^\d+$/.test(t))) return ['Lapses soon', 'amber', true];
  if (g.some(([t]) => /^RL[23]$/.test(t))) return ['Progression', 'blue', false];
  return null;
}

export function roster(blocks, byName, name) {
  const out = [];
  for (const b of blocks) {
    if (b.k === 'legend') continue;
    if (b.k !== 'sec') { out.push(b); continue; }
    out.unshift({ ...b, rows: b.rows.map((r) => {
      const why = reason(r, byName(r.person));
      const line = ((r.s || [])[0] || [''])[0].split(' · ');   // RCM · FAC 1 · RL1 · AMC PC · MAR
      const [crew, fac, rl, ...more] = line;
      const duty = more.filter((x) => !MONTHS.includes(x)).join(' ');
      const unit = (r.g || []).find((x) => x[1] === 'tan');
      const sub = [duty, rl, rl === 'RL1' ? fac : '', crew === 'NRCM' ? 'NRCM' : '', unit ? unit[0] : ''].filter(Boolean).join(', ');
      return { ...r, t: name(r.t.replace('★ ', '')) + (r.t.startsWith('★') ? ' ★' : ''), s: [[sub, 'dim']], tags: r.g, g: [], r: why ? [why[0], why[1]] : null, act: !!(why && why[2]) };
    }) });
  }
  return out;
}

/** Gradeslips by month, like the app. */
export function slips(blocks, name) {
  const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const RES = { PASS: 'Sat', FAIL: 'Unsat', OPEN: 'Open' };
  const out = [];
  const row = (r) => {
    const by = (r.s || []).map((x) => x[0]).find((t) => t.startsWith('BY '));
    const title = ((r.s || [])[0] || [''])[0];
    return { ...r, edge: null, t: name(r.t), s: [[title + (by ? ', by ' + by.slice(3).toLowerCase().replace(/(^|[\s,\-'])([a-z])/g, (m, a, c) => a + c.toUpperCase()).replace(/\b(Cw\d|Wo1|Cpt|Maj|Ltc|1lt|2lt|Ssg|Sfc|Sgt|Msg)\b/gi, (x) => x.toUpperCase()) : ''), 'dim']],
      r: r.r && [RES[r.r[0]] || plain(r.r[0]), r.r[1]] };
  };
  for (const b of blocks) {
    if (b.k !== 'sec') { out.push(b); continue; }
    if (b.t !== 'COMPLETED') { out.push({ ...b, t: plain(b.t), rows: b.rows.map(row), count: true }); continue; }
    const by = new Map();
    for (const r of b.rows) {
      const d = readDate(r.rs);
      const k = d ? `${FULL[d.getMonth()]} ${d.getFullYear()}` : 'No date';
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(row(r));
    }
    if (!by.size) out.push({ ...b, t: '', empty: 'No gradeslips yet.' });
    for (const [t, rows] of by) out.push({ ...b, t, rows, count: true, limit: 0 });
  }
  return out;
}

export function progression(blocks, name) {
  return blocks.map((b) => {
    if (b.k !== 'sec') return b;
    const s = tidySec(b, name);
    s.t = s.t === 'RL3' ? 'RL3 to RL2' : s.t === 'RL2' ? 'RL2 to RL1' : s.t;
    s.rows = b.rows.map((r) => {
      const o = tidyRow(r, name);
      const line = ((r.s || [])[0] || [''])[0];
      const m = /^Day (\d+) of (\d+)/.exec(line);
      const due = readDate(line);
      if (!m || !due) return { ...o, r: null, s: [['No phase start on file. Set it in the app.', 'amber']] };
      const late = r.r && r.r[0] === 'OVERDUE';
      const color = late ? 'red' : m[1] / m[2] >= 0.67 ? 'amber' : 'green';
      return { ...o, r: [late ? 'Overdue' : `Day ${m[1]} of ${m[2]}`, color], bar: [Math.min(1, m[1] / m[2]), color], s: [['Due ' + showDate(due), late ? 'red' : 'dim']] };
    });
    return s;
  });
}

export function noNotice(blocks, name) {
  const T = [[/^DUE NOW/, 'Due now', 'red'], [/^COMING UP/, 'Next 60 days', 'dim'], [/^MISSED/, 'Missed, still eligible', 'red'], [/^ELIGIBLE/, 'Eligible any time', 'dim'], [/^IN APART/, 'In APART window', 'dim'], [/^DONE/, 'Done', 'dim']];
  const top = [], secs = [], type = [], done = [], notes = [];
  for (const b of blocks) {
    if (b.k === 'stats') {
      const v = Object.fromEntries(b.items.map(([t, x, c]) => [t, [x, c]]));
      const m = /^(\d+) OF (\d+)/.exec(b.foot || '');
      const pct = v['CREW W/ NN'] || ['', 'text'];
      if (m) top.push({ k: 'goal', v: m[1], u: `of ${m[2]} crew`, r: pct, bar: [m[2] === '0' ? 0 : m[1] / m[2], pct[1]], foot: 'Last 12 months. The minimum is 30%, the goal is everyone.' });
      const n = (k) => (v[k] ? v[k][0].replace(/^0(\d)$/, '$1') : '0');
      top.push({ k: 'tiles', cols: 2, items: [['given by me', n('MY NO-NOTICE'), 'text'], ['eligible now', n('ELIGIBLE NOW'), 'text']] });
    } else if (b.k === 'donut') type.push({ ...b, k: 'types', t: 'By type', n: 'last 12 months' });
    else if (b.k === 'sec') {
      const t = T.find(([re]) => re.test(b.t));
      const s = tidySec(b, name);
      if (t) s.t = t[1];
      if (t) s.rows = b.rows.map((r) => {
        const o = { ...tidyRow(r, name), c: 'text' };
        const raw = ((r.s || [])[0] || [''])[0];
        const d = readDate(raw);
        if (t[1] === 'Due now' && d) o.r = [days(daysTo(d)), 'red'];
        if (t[1] === 'Next 60 days' && d) o.r = ['In ' + days(daysTo(d)), 'dim'];
        if (t[1] === 'Missed, still eligible') o.s = [['Window was ' + plain(raw.replace(/^MISSED | · STILL ELIGIBLE$/g, '')), 'dim']];
        if (t[1] === 'In APART window') o.s = [['Wait until the window closes', 'dim']];
        return o;
      });
      (t && t[1] === 'Done' ? done : secs).push(s);
    } else notes.push(b);
  }
  return [...top, ...secs, ...type, ...done, ...notes];
}
