// Unfinished gradeslips on the dashboard (note 587). The app keeps each one you started as an encrypted file on your
// Personal board; this page edits that file. Logging it is done in the app.

const APPLE = 978307200;   // the app counts seconds from Jan 1, 2001
const LABEL = { D: 'Day', N: 'Night', NG: 'NVG', NS: 'NVS', I: 'Inst' };
const words = { D: 'day', N: 'night', NG: 'NVG', NS: 'NVS', I: 'instrument' };
const HOURS = [['day', 'Day'], ['night', 'Night'], ['nvg', 'NVG'], ['hw', 'H/W']];

export const savedAt = (d) => new Date((d.saved + APPLE) * 1000);
export const revOf = (d) => d.rev || d.id;
export const titleOf = (d) => (d.web && d.web.title) || 'Gradeslip';
export const nameOf = (d) => (d.web && d.web.name) || d.personName || 'Crewmember';

/** Conditions a task is graded in. The app sends them; without them its grades are read only here. */
export function modesOf(d, t) {
  const m = d.web && d.web.modes && d.web.modes[t.id];
  return Array.isArray(m) ? m : null;
}

/** Same rule as the app: any U makes the task U. */
export function setCond(t, mode, g) {
  const c = { ...(t.conds || {}) };
  if (g) c[mode] = g; else delete c[mode];
  const v = Object.values(c);
  if (v.length) t.conds = c; else delete t.conds;
  t.grade = v.includes('U') ? 'U' : v.includes('S') ? 'S' : '';
}

/** All S: fills empty grades in one condition; clears them when they are all S. */
export function allS(d, mode) {
  const list = (d.event.tasks || []).filter((t) => (modesOf(d, t) || []).includes(mode));
  const clear = list.every((t) => (t.conds || {})[mode] === 'S');
  for (const t of list) if (clear) setCond(t, mode, ''); else if (!(t.conds || {})[mode]) setCond(t, mode, 'S');
}

export function setFlag(t, on) { if (on) t.trouble = true; else delete t.trouble; }
export function setNote(t, text) { if (text) t.troubleNote = text; else delete t.troubleNote; }
export const anyU = (d) => [...(d.event.tasks || []), ...(d.event.topics || [])].some((t) => t.grade === 'U');

/** The version to save: made from the one that was open (and from "over", a newer one being replaced). */
export function nextVersion(draft, opened, uid, over) {
  const d = structuredClone(draft);
  const now = Date.now() / 1000 - APPLE;
  const from = over || opened;
  if (d.event.result === 'Pass' && anyU(d)) d.event.result = 'Fail';
  d.past = [...new Set([...(opened.past || []), revOf(opened), ...(over ? [...(over.past || []), revOf(over)] : [])])].slice(-60);
  d.rev = crypto.randomUUID().toUpperCase();
  d.saved = Math.max(now, from.saved + 0.001);
  d.by = uid;
  d.byName = d.ownerName || d.byName || '';
  return d;
}

// Note 588: who else has it open. Same small file the app keeps on the org: ids, a name and times only.
const LIFE = 120;
export const openFile = (uid) => `SBOpen-${uid.toUpperCase()}.json`;
export const openNote = (uid, name, id) => ({ version: 1, by: uid.toUpperCase(), name: name || '', slips: { [id]: Date.now() / 1000 - APPLE } });
/** Names of the others with this gradeslip open now. */
export function othersOpen(notes, uid, id) {
  const now = Date.now() / 1000 - APPLE;
  return notes.filter((n) => n.by !== uid.toUpperCase() && n.slips && Math.abs(now - n.slips[id]) < LIFE).map((n) => n.name || 'Another IP').sort();
}
const list = (w) => (w.length < 2 ? w.join('') : w.slice(0, -1).join(', ') + ' and ' + w[w.length - 1]);
export const openText = (w) => (w.length ? `${list(w)} ${w.length === 1 ? 'has' : 'have'} this gradeslip open. If you both save, both are kept as separate gradeslips.` : '');

export function openSlip(file) {
  const orig = JSON.parse(new TextDecoder().decode(file.data));
  return { path: file.path, name: file.name, orig, draft: structuredClone(orig), dirty: false, tab: 'text', msg: '', ask: null };
}

/** E = { el, mirror, icon, fmt(date), save(over), reload(), back(), redraw() } */
export function slipEditor(ed, E) {
  const { el, mirror } = E;
  const d = ed.draft;
  const ev = d.event;
  const status = el('span', { class: 'sl-status', role: 'status' });
  const saveBtn = el('button', { onclick: () => E.save() }, 'Save');
  const show = () => {
    status.textContent = ed.busy ? 'Saving…' : ed.msg || (ed.dirty ? 'Not saved yet' : 'Saved ' + E.fmt(savedAt(ed.orig)));
    status.className = 'sl-status' + (ed.dirty || ed.bad ? ' c-amber' : '');
    saveBtn.disabled = !!ed.busy || !ed.dirty || !!ed.ask || !!ed.gone;
  };
  const touch = () => { ed.dirty = true; ed.msg = ''; ed.bad = false; show(); };
  const area = (label, val, set, rows) => {
    const t = el('textarea', { rows: String(rows), 'aria-label': label, spellcheck: 'true' });
    t.value = val || '';
    const fit = () => { t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; };
    t.oninput = () => { set(t.value); touch(); fit(); };
    requestAnimationFrame(() => { if (t.isConnected) fit(); });
    return t;
  };
  const grade = (label, name, now, set) => el('div', { class: 'sl-g' }, label ? el('span', { 'aria-hidden': 'true' }, label) : '', el('div', { role: 'group', 'aria-label': name },
    [['S', 'satisfactory'], ['U', 'unsatisfactory']].map(([g, w]) => {
      const b = el('button', { class: now() === g ? 'on ' + g : '', 'aria-pressed': String(now() === g), 'aria-label': `${name}, ${w}` }, g);
      b.onclick = () => {
        set(now() === g ? '' : g); touch();
        for (const x of b.parentNode.children) { const on = now() === x.textContent; x.className = on ? 'on ' + x.textContent : ''; x.setAttribute('aria-pressed', String(on)); }
      };
      return b;
    })));
  /** The flag, and the note under it when it's on. */
  const trouble = (t, name) => {
    const slot = el('div', { class: 'sl-note' });
    const draw = (focus) => {
      flag.className = 'sl-flag' + (t.trouble ? ' on' : '');
      flag.setAttribute('aria-pressed', String(!!t.trouble));
      if (!t.trouble) { slot.replaceChildren(); return; }
      const a = area('What was the trouble with ' + name, t.troubleNote, (v) => setNote(t, v), 2);
      a.placeholder = 'What was the trouble?';
      slot.replaceChildren(a);
      if (focus) a.focus();
    };
    const flag = el('button', { 'aria-label': 'Trouble area, ' + name, onclick: () => { setFlag(t, !t.trouble); touch(); draw(true); } }, 'Trouble');
    draw(false);
    return [flag, slot];
  };

  const tasks = ev.tasks || [], topics = ev.topics || [];
  const done = (l) => l.filter((t) => t.grade).length;
  const tabs = [['text', 'Comments'], ['tasks', `Tasks ${done(tasks)}/${tasks.length}`], ['topics', `Academics ${done(topics)}/${topics.length}`]]
    .filter(([k]) => k === 'text' || (k === 'tasks' ? tasks.length : topics.length));

  function textTab() {
    const h = ev.hours = { day: 0, night: 0, nvg: 0, hw: 0, sim: 0, ...(ev.hours || {}) };
    const total = el('b', {});
    const sum = () => { total.textContent = HOURS.reduce((s, [k]) => s + h[k], 0).toFixed(1); };
    sum();
    const hour = ([k, t]) => {
      const i = el('input', { type: 'number', min: '0', max: '24', step: '0.1', inputmode: 'decimal', 'aria-label': t + ' hours' });
      i.value = h[k] ? String(h[k]) : '';
      i.placeholder = '0.0';
      i.oninput = () => { const n = Number(i.value); h[k] = i.validity.valid && isFinite(n) ? n : 0; sum(); touch(); };
      return el('label', { class: 'sl-hour' }, t, i);
    };
    const res = el('select', { 'aria-label': 'Result' }, ['Pass', 'Fail'].map((r) => el('option', { value: r, selected: ev.result === r }, r)));
    if (!['Pass', 'Fail'].includes(ev.result)) res.prepend(el('option', { value: ev.result, selected: true }, ev.result || 'Not set'));
    res.onchange = () => { ev.result = res.value; touch(); };
    return [
      el('section', { class: 'm-sec' }, mirror.head('Comments'), area('Comments', ev.notes, (v) => { ev.notes = v; }, 8), el('p', { class: 'm-foot' }, 'Notes and 7122 remarks.')),
      el('section', { class: 'm-sec' }, mirror.head('Restrictions and recommendations'), area('Restrictions and recommendations', ev.recommendations, (v) => { if (v) ev.recommendations = v; else delete ev.recommendations; }, 8)),
      el('section', { class: 'm-sec' }, mirror.head('Result and hours'), el('div', { class: 'm-card m-pad sl-hours' }, el('label', { class: 'sl-hour' }, 'Result', res),
        HOURS.map(hour), ev.inSim ? hour(['sim', 'Simulator']) : '', el('div', { class: 'sl-hour' }, 'Total', total)),
      anyU(d) ? el('p', { class: 'm-foot c-amber' }, 'Something is graded U, so Pass changes to Fail when you save.') : ''),
    ];
  }

  function taskTab() {
    const modes = ['D', 'N', 'NS', 'NG', 'I'].filter((m) => tasks.some((t) => (modesOf(d, t) || []).includes(m)));
    const row = (t) => {
      const name = [t.code, t.title].filter(Boolean).join('  ');
      const can = modesOf(d, t);
      const [flag, slot] = trouble(t, name);
      return el('div', { class: 'sl-row' }, el('div', { class: 'sl-line' }, el('div', { class: 'm-t' }, name),
        el('div', { class: 'sl-gs' }, can ? can.map((m) => grade(LABEL[m] || m, name + ', ' + (words[m] || m), () => (t.conds || {})[m] || '', (g) => setCond(t, m, g)))
          : el('b', { class: t.grade === 'U' ? 'c-red' : 'c-dim' }, t.grade || 'Not graded'), flag)), slot);
    };
    const locked = tasks.some((t) => !modesOf(d, t));
    return [locked ? el('p', { class: 'm-foot c-amber' }, 'Some grades can\'t be changed here yet. Open StandsBoard (build 516 or newer) once, then come back. Notes work now.') : '',
      modes.length ? el('div', { class: 'sl-all' }, el('b', {}, 'All S'), modes.map((m) => el('button', { onclick: () => { allS(d, m); touch(); E.redraw(); } }, LABEL[m]))) : '',
      el('div', { class: 'm-card' }, tasks.map(row))];
  }

  function topicTab() {
    const areas = [...new Set(topics.map((t) => t.area))];
    return areas.map((a) => el('section', { class: 'm-sec' }, mirror.head(a, `${done(topics.filter((t) => t.area === a))} graded`), el('div', { class: 'm-card' },
      topics.filter((t) => t.area === a).map((t) => {
        const [flag, slot] = trouble(t, t.topic);
        return el('div', { class: 'sl-row' }, el('div', { class: 'sl-line' }, el('div', { class: 'm-t thin' }, t.topic),
          el('div', { class: 'sl-gs' }, grade('', t.topic, () => t.grade || '', (g) => { t.grade = g; }), flag)), slot);
      }))));
  }

  const ask = ed.ask ? el('div', { class: 'm-card m-pad sl-ask', role: 'alert' }, el('p', {}, 'This gradeslip was changed on another device while you had it open. Which one do you want to keep?'),
    el('div', { class: 'row' }, el('button', { onclick: () => E.save(ed.ask) }, 'Keep what I typed here'), el('button', { class: 'secondary', onclick: () => E.reload() }, 'Use the other one'))) : '';
  const open = el('p', { class: 'sl-open', role: 'alert' });
  ed.showOpen = () => { open.textContent = openText(ed.others || []); open.hidden = !open.textContent; };
  ed.showOpen();
  show();
  return el('section', { class: 'mirror slip' },
    el('div', { class: 'sl-top' }, el('button', { class: 'm-back', onclick: () => E.back() }, '‹ Gradeslips'), el('div', { class: 'sl-save' }, status, saveBtn)), open,
    el('header', { class: 'm-head' }, el('h1', { class: 'm-title' }, nameOf(d)), el('p', { class: 'm-made' }, titleOf(d))),
    ask, tabs.length > 1 ? mirror.seg(tabs, ed.tab, (k) => { ed.tab = k; E.redraw(); }) : '',
    el('div', {}, ed.tab === 'tasks' ? taskTab() : ed.tab === 'topics' ? topicTab() : textTab()),
    el('p', { class: 'm-foot' }, 'When it\'s done, open StandsBoard and log it there. The brief checklist and fuel check are in the app.'));
}
