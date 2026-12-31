// Boards web dashboard (notes 252, 263, 264). Static page; talks only to the Boards Supabase project.
// Everything on the server is encrypted; this page decrypts in the browser with a key approved from the app.

import * as C from './crypto.js';
import { readXLSX, writeXLSX, readCSV, writeCSV } from './xlsx.js';
import { scrub, flightDataHeader } from './scrub.js';
import { slidePPTX } from './slide289.js?v=19';
import { makeMirror, icon, bar } from './mirror.js?v=26';
import * as I from './ipad.js?v=39';
import * as Slip from './slip.js?v=2';

if (window.top !== window.self) throw new Error('framed');   // frame.js hides the page

const SUPABASE_URL = 'https://ietmngulhidenyzhjuqj.supabase.co';
const SUPABASE_KEY = 'sb_publishable__9topZ8tFu9eg5nd2h6TmQ_L8e6Ok9x';
// Google OAuth *Web* client ID (Google Cloud > APIs & Services > Credentials). When set, the sign-in page
// shows Google's own rendered "Sign in with Google" button (Google Identity Services). When empty, or if
// Google's script can't load, the page falls back to the branded button below (Supabase OAuth redirect).
const GOOGLE_CLIENT_ID = '621286286957-p0ad0s0bm1tv205p80j23e0qd7om84gf.apps.googleusercontent.com';
const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, detectSessionInUrl: true, flowType: 'pkce' },
});

const S = { uid: '', UID: '', email: '', id: null, boards: [], roles: {}, keys: {}, tab: 'status', poll: null, cache: {}, last: {} };

// ---------- helpers ----------

const $ = (sel) => document.querySelector(sel);
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return e;
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtDate(d) {
  if (!d) return '';
  const x = typeof d === 'string' ? new Date(d.length === 10 ? d + 'T12:00:00' : d) : d;
  if (isNaN(x)) return '';
  return `${MON[x.getMonth()]} ${String(x.getDate()).padStart(2, '0')}, ${x.getFullYear()}`;
}
function fmtTime(d) {
  const x = new Date(d);
  return `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`;
}
const FULL_MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const h1 = (n) => (Math.round(n * 10) / 10).toFixed(1);
function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}T${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
function codeOf(fp) { return fp.toUpperCase().match(/.{1,4}/g).join('-'); }
function setMain(...kids) {
  // Keep the reader's place: a quiet refresh must not jump back to the top.
  const m = $('#main');
  const y = window.scrollY, my = m.scrollTop;
  if (S.quiet && kids.length === 1 && kids[0] && kids[0].classList && kids[0].classList.contains('note') && /^Loading/.test(kids[0].textContent)) return;
  m.replaceChildren(...kids);
  if (S.quiet) { window.scrollTo(0, y); m.scrollTop = my; }
}
function note(text, cls = 'note') { return el('p', { class: cls }, text); }
const personal = () => S.boards.find((b) => b.kind === 'personal');
const orgs = () => S.boards.filter((b) => b.kind === 'org');

// ---------- server ----------

async function filesLike(bid, pattern, cols = 'path,updated_at') {
  const { data, error } = await sb.from('board_files').select(cols).eq('board_id', bid).like('path', pattern);
  if (error) throw error;
  return data || [];
}

async function bodies(bid, paths) {
  const out = [];
  for (let i = 0; i < paths.length; i += 20) {
    const { data, error } = await sb.from('board_files').select('path,data,updated_at,updated_by').eq('board_id', bid).in('path', paths.slice(i, i + 20));
    if (error) throw error;
    out.push(...(data || []));
  }
  return out;
}

async function put(bid, path, data) {
  const row = { board_id: bid, path, data, updated_at: new Date().toISOString(), updated_by: S.uid };
  const { error } = await sb.from('board_files').upsert(row, { onConflict: 'board_id,path' });
  if (error) throw error;
}

async function del(bid, path) {
  await sb.from('board_files').delete().eq('board_id', bid).eq('path', path);
}

/** Side files ("x-…", board key) whose name starts with prefix: [{path, name, data, updated_at}] */
async function sideFiles(bid, prefix) {
  const key = S.keys[bid];
  if (!key) return [];
  const heads = await filesLike(bid, 'x-%');
  const rows = await bodies(bid, heads.map((h) => h.path));
  const out = [];
  for (const r of rows) {
    try {
      const o = await C.open(r.data, key);
      if (o.name.startsWith(prefix)) out.push({ path: r.path, name: o.name, data: o.data, updated_at: r.updated_at });
    } catch (_) { /* not ours */ }
  }
  return out.sort((a, b) => a.updated_at.localeCompare(b.updated_at));
}

async function putSide(bid, name, bytes) {
  const key = S.keys[bid];
  await put(bid, await C.remotePath('x-', name, key), await C.seal(name, bytes, key));
}

/** One side file by its exact name. */
async function sideOne(bid, name) {
  const key = S.keys[bid];
  if (!key) return null;
  const r = (await bodies(bid, [await C.remotePath('x-', name, key)]))[0];
  return r && r.data ? JSON.parse(new TextDecoder().decode((await C.open(r.data, key)).data)) : null;
}

async function sideJSON(bid, name) {
  const f = (await sideFiles(bid, name)).filter((x) => x.name === name).pop();
  return f ? JSON.parse(new TextDecoder().decode(f.data)) : null;
}

// ---------- sign in ----------

function showSignIn(msg = '') {
  $('#who').textContent = '';
  let email = '';
  const emailIn = el('input', { type: 'email', placeholder: 'Email', autocomplete: 'email', required: true });
  const codeIn = el('input', { inputmode: 'numeric', placeholder: 'Code from the email', autocomplete: 'one-time-code', maxlength: '12' });
  const status = note(msg);
  const codeForm = el('form', { class: 'stack hidden', onsubmit: async (e) => {
    e.preventDefault();
    status.textContent = 'Checking…';
    const { error } = await sb.auth.verifyOtp({ email, token: codeIn.value.replace(/\s/g, ''), type: 'email' });
    if (error) status.textContent = error.message;
  } }, codeIn, el('button', { type: 'submit' }, 'Sign in'));
  const emailForm = el('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault();
    email = emailIn.value.trim();
    status.textContent = 'Sending…';
    const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
    // Same answer whether or not the email has an account.
    if (error && (error.status === 429 || !error.status || error.status >= 500)) { status.textContent = error.status === 429 ? 'Too many tries. Wait a minute, then try again.' : 'Couldn\'t reach the server. Try again.'; return; }
    status.textContent = 'If ' + email + ' has an account, a code is on its way.';
    codeForm.classList.remove('hidden');
    codeIn.focus();
  } }, emailIn, el('button', { type: 'submit' }, 'Email me a code'));
  // Google's branded "Sign in with Google" button (dark theme, per Google's branding guidelines).
  const google = el('button', { type: 'button', class: 'gsi', 'aria-label': 'Sign in with Google', onclick: async () => {
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } });
    if (error) status.textContent = error.message;
  } }, el('img', { src: 'google-g.svg', alt: '', width: '20', height: '20' }), el('span', {}, 'Sign in with Google'));
  const googleSlot = el('div', { class: 'gsi-slot' }, google);
  renderGoogleButton(googleSlot, status);
  const apple = el('button', { type: 'button', class: 'gsi apple', onclick: async () => {
    const { error } = await sb.auth.signInWithOAuth({ provider: 'apple', options: { redirectTo: location.origin + location.pathname } });
    if (error) status.textContent = error.message;
  } }, el('img', { src: 'apple.svg', alt: '', width: '18', height: '18' }), el('span', {}, 'Sign in with Apple'));
  setMain(el('section', { class: 'card narrow' },
    el('h2', {}, 'Sign in'),
    note('Use the same account as FlightBoard or StandsBoard. New accounts are made in the app.'),
    emailForm, codeForm, el('div', { class: 'or' }, 'or'), apple, googleSlot, status,
    el('p', { class: 'note' }, 'By signing in you agree to the ', el('a', { href: '/terms', target: '_blank' }, 'Terms of Use'), ' and have read the ', el('a', { href: '/privacy', target: '_blank' }, 'Privacy Policy'), '.'),
    el('p', { class: 'warn' }, 'Government computers may block this site. Check with your S6/security office before using CAFRS reports on a commercial service, even encrypted.')));
}

// Google Identity Services: Google's own button. Signs in with the Google ID token (nonce-checked by Supabase).
let gsiLoad = null;
function loadGsi() {
  if (!gsiLoad) gsiLoad = new Promise((ok, fail) => {
    const sc = el('script', { src: 'https://accounts.google.com/gsi/client', async: true });
    sc.onload = ok; sc.onerror = () => { gsiLoad = null; fail(new Error('gsi')); };
    document.head.append(sc);
  });
  return gsiLoad;
}
async function renderGoogleButton(slot, status) {
  if (!GOOGLE_CLIENT_ID) return;
  try { await loadGsi(); } catch { return; } // keep the fallback button
  if (!slot.isConnected || !window.google?.accounts?.id) return;
  const raw = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join('');
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw))), (b) => b.toString(16).padStart(2, '0')).join('');
  google.accounts.id.initialize({
    client_id: GOOGLE_CLIENT_ID, nonce: hash, ux_mode: 'popup', use_fedcm_for_button: true, itp_support: true,
    callback: async (resp) => {
      status.textContent = 'Signing in…';
      const { error } = await sb.auth.signInWithIdToken({ provider: 'google', token: resp.credential, nonce: raw });
      if (error) status.textContent = error.message;
    },
  });
  const box = el('div', { class: 'gsi-box' });
  slot.replaceChildren(box);
  google.accounts.id.renderButton(box, { type: 'standard', theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with', logo_alignment: 'left', width: Math.min(400, Math.max(200, slot.clientWidth || 320)) });
}

// ---------- two-factor (note 508) ----------

/** The account has an authenticator and this sign-in hasn't typed a code yet. The server checks it too. */
function needsCode(session) {
  const on = (session.user.factors || []).some((f) => f.status === 'verified');
  if (!on) return false;
  try {
    const p = session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(p)).aal !== 'aal2';
  } catch (_) { return true; }
}

function showCodeStep(session) {
  const ids = session.user.factors.filter((f) => f.status === 'verified').map((f) => f.id);
  const codeIn = el('input', { inputmode: 'numeric', placeholder: '6-digit code', 'aria-label': '6-digit code', autocomplete: 'one-time-code', maxlength: '7', required: true });
  const status = el('p', { class: 'note', role: 'status' }, '');
  const btn = el('button', { type: 'submit' }, 'Continue');
  const form = el('form', { class: 'stack', onsubmit: async (e) => {
    e.preventDefault();
    const code = codeIn.value.replace(/\D/g, '');
    if (code.length !== 6) { status.textContent = 'Type all 6 digits.'; return; }
    btn.disabled = true;
    status.textContent = 'Checking…';
    let error = null;
    for (const factorId of ids) {
      ({ error } = await sb.auth.mfa.challengeAndVerify({ factorId, code }));
      if (!error) break;
    }
    btn.disabled = false;
    if (error) {
      status.textContent = /invalid/i.test(error.message) ? 'That code didn\'t work. Codes change every 30 seconds, so try the newest one.' : error.message;
      codeIn.value = '';
      codeIn.focus();
      return;
    }
    const { data } = await sb.auth.getSession();
    if (data.session) start(data.session);
  } }, codeIn, btn);
  setMain(el('section', { class: 'card narrow' },
    el('h2', {}, 'Enter your code'),
    note('Open the app you set up two-factor with and type the 6-digit code for BoardsSuite.'),
    form, status,
    el('button', { class: 'secondary', onclick: () => sb.auth.signOut({ scope: 'local' }) }, 'Use a different account'),
    note('Lost your authenticator? Use your backup, or open FlightBoard or StandsBoard, Help, Get help.')));
  codeIn.focus();
}

// ---------- keys ----------

async function loadBoards() {
  const { data: boards, error } = await sb.from('boards').select('id,name,kind,created_by');
  if (error) throw error;
  S.boards = boards || [];
  const { data: roles } = await sb.from('board_members').select('board_id,role').eq('user_id', S.uid);
  S.roles = {};
  for (const r of roles || []) S.roles[r.board_id] = r.role;
  const { data: wait } = await sb.rpc('my_mfa_orgs');   // orgs that need two-factor from you first (note 508)
  S.codeOrgs = new Set(Array.isArray(wait) ? wait : []);
}

async function postKeyAndUnwrap(force) {
  const wpath = `w-${S.UID}-${S.id.fp}`;
  const kpath = `k-${S.UID}-${S.id.fp}`;
  S.keys = {};
  for (const b of S.boards) {
    if (S.codeOrgs.has(b.id)) continue;
    const have = await filesLike(b.id, `w-${S.UID}-%`);
    if (force || !have.some((h) => h.path === wpath)) await put(b.id, wpath, S.id.pubB64);
    const k = await bodies(b.id, [kpath]);
    if (k[0]) {
      try { S.keys[b.id] = await C.unwrap(k[0].data, S.id.priv, b.id); } catch (_) { /* stale wrap */ }
    }
  }
}

function showWaiting() {
  const missing = S.boards.filter((b) => !S.keys[b.id] && !S.codeOrgs.has(b.id)).map((b) => (b.kind === 'personal' ? 'Personal' : b.name));
  setMain(el('section', { class: 'card narrow' },
    el('h2', {}, 'Approve this browser'),
    note('On your iPhone or iPad, open FlightBoard or StandsBoard → Profile/Me → Account → Web dashboard – approve a browser. Approve only if the app shows this code:'),
    el('div', { class: 'code' }, codeOf(S.id.fp)),
    note(missing.length ? 'Waiting for: ' + missing.join(', ') : ''),
    note('This page checks every few seconds.'),
    resendButton()));
}

function resendButton() {
  const status = el('p', { class: 'note' }, '');
  const btn = el('button', { class: 'secondary', onclick: async () => {
    btn.disabled = true; status.textContent = 'Sending…'; status.className = 'note';
    try {
      await postKeyAndUnwrap(true);
      status.textContent = 'Sent again. In the app, sync, then open Web dashboard – approve a browser.';
      status.className = 'ok';
    } catch (e) { status.textContent = 'Couldn\'t send: ' + (e.message || e); status.className = 'warn'; }
    setTimeout(() => { btn.disabled = false; }, 5000);
  } }, 'Send request again');
  return el('div', {}, btn, status);
}

// Sidebar shows rank and name from the app profile ("CW2 Yanulis Cody"); falls back to the account email.
function showWho(name) {
  const who = el('span', { class: 'whoname' }, name);
  if (name !== S.email) who.title = S.email;
  $('#who').replaceChildren(who, el('button', { class: 'link', onclick: () => { if (leaveSlip()) sb.auth.signOut(); } }, 'Sign out'));
}
async function loadMe() {
  const p = personal();
  if (!p || !S.keys[p.id] || S.me) return;
  for (const n of ['WebDash-FB.json', 'WebDash-SB.json']) {
    try { const j = await snapFile(n); if (j && j.me) { S.me = j.me; showWho(j.me); return; } } catch (_) { /* older app */ }
  }
}

async function start(session) {
  // Same account already on screen (token refresh, tab switch): never redraw.
  if (S.rendered && S.uid === session.user.id) return;
  clearInterval(S.poll);
  const run = S.run = (S.run || 0) + 1;   // only the newest start may draw the page
  S.rendered = false;
  S.uid = session.user.id;
  S.cache = {}; S.last = {}; S.sbCurOff = false;
  for (const k of Object.keys(ui)) delete ui[k];
  S.me = '';
  S.UID = S.uid.toUpperCase();
  S.email = session.user.email || '';
  showWho(S.email);
  sb.from('profiles').select('display_name').eq('id', S.uid).maybeSingle().then(({ data }) => { if (data && data.display_name && !S.me) showWho(data.display_name); }, () => {});
  if (needsCode(session)) { showCodeStep(session); return; }
  setMain(note('Loading…'));
  try {
    S.id = await C.identity(S.UID);
    await loadBoards();
    if (run !== S.run) return;
    if (!S.boards.length) { setMain(note('No boards yet. Sign in once in FlightBoard or StandsBoard first.')); return; }
    await postKeyAndUnwrap();
  } catch (e) { if (run === S.run) setMain(note('Couldn\'t load: ' + (e.message || e), 'warn')); return; }
  if (run !== S.run) return;
  if (!Object.keys(S.keys).length) {
    showWaiting();
    // Waiting for approval: check every 8 s, then stop. The timer clears itself (not S.poll), so a second
    // start can never leave one running that redraws the page every 8 s.
    const run = S.run;
    const t = setInterval(async () => {
      if (run !== S.run) { clearInterval(t); return; }
      try { await postKeyAndUnwrap(); } catch (_) { return; }
      if (Object.keys(S.keys).length) { clearInterval(t); if (run === S.run && !S.rendered) renderApp(); }
    }, 8000);
    S.poll = t;
    return;
  }
  renderApp();
}

// ---------- app ----------

// The two apps, each with its own tabs in the app's order and names.
const FB_TABS = [['mfd', 'MFD', 'plane'], ['calendar', 'Calendar', 'cal'], ['fighter', 'Fighter Management', 'alert'], ['status', 'Status', 'gauge'],
  ['hours', 'Hours', 'bars'], ['log', 'Flights and Simulators', 'book'], ['recency', 'Recency', 'history'], ['quals', 'Qualifications', 'seal'], ['upload', 'Documents', 'folder'], ['fb-profile', 'Profile', 'person'], ['fb-help', 'Help', 'help']];
const SB_TABS = [['unit', 'Planner', 'cal'], ['sb-roster', 'Roster', 'people'], ['sb-cur', 'Currency', 'history'], ['sb-slips', 'Gradeslips', 'check'], ['sb-prog', 'Progression', 'chart'],
  ['sb-nn', 'No-Notice Evaluations', 'bolt'], ['sb-wu', 'Write-ups', 'pencil'], ['sb-quals', 'Qualifications', 'seal'], ['upload-sb', 'Documents', 'folder'], ['sb-aar', 'After Action Reviews', 'chat'],
  ['sb-org', 'Org', 'org'], ['browser', 'Profile and Settings', 'person'], ['sb-help', 'Help', 'help']];
const WEB_TABS = [['push', 'Unit flights', 'up'], ['flier', 'Join flier', 'qr']];
// Phones: four pages on a bottom bar, the rest under More, like the apps.
const BAR = { fb: [['mfd', 'MFD'], ['calendar', 'Calendar'], ['fighter', 'Fighter'], ['status', 'Status']], sb: [['unit', 'Planner'], ['sb-roster', 'Roster'], ['sb-cur', 'Currency'], ['sb-slips', 'Gradeslips']] };
const VIEWS = { mfd: () => viewMFD(), status: () => viewFBPage('Status', 'status', viewStatus), hours: () => viewHours(), recency: () => viewFBPage('Recency', 'recency', viewRecency),
  quals: () => viewFBPage('Qualifications', 'quals', viewQuals), upload: () => viewUpload('FB'), log: () => viewFlights(), fighter: () => viewFBPage('Fighter Management', 'fighter'),
  calendar: () => viewCalendar(), 'fb-profile': () => viewProfile('FB'), 'fb-help': () => viewFBPage('Help', 'help'),
  unit: () => viewPlanner(), 'sb-prog': () => viewSBPage('Progression', 'progression', viewSBProg), 'sb-nn': () => viewNoNotice(), 'sb-cur': () => viewCurrency(), 'sb-slips': () => viewSlips(),
  'sb-roster': () => viewRoster(), 'sb-quals': () => viewQualsSB(), 'upload-sb': () => viewSBDocs(), 'sb-wu': () => viewSBPage('Write-ups', 'writeups', viewSBWriteUps), 'sb-aar': () => viewSBAARs(),
  'sb-org': () => viewOrg(), browser: () => viewProfile('SB'), 'sb-help': () => viewSBPage('Help', 'help', viewSBHelp), push: () => viewPush(), flier: () => viewFlier() };
const appOf = (tab) => (FB_TABS.some((t) => t[0] === tab) ? 'fb' : 'sb');
const ui = {};
const mirror = makeMirror({ el, note, ui, redraw: () => { if (S.paint) S.paint(); } });

function go(tab) {
  if (!leaveSlip()) return;
  S.tab = tab; S.last[appOf(tab)] = tab; S.more = false; ui.person = ''; renderApp();
}

function renderApp() {
  S.rendered = true;
  S.paint = null;
  loadMe();
  const isAdmin = orgs().some((o) => S.roles[o.id] === 'admin' && S.keys[o.id]);
  const app = appOf(S.tab);
  document.body.dataset.app = app;
  document.body.dataset.look = localStorage.getItem('fbLook') || 'white';
  const tile = (k, name, img, first) => el('button', { 'aria-pressed': String(app === k), onclick: () => {
    if (app === k) return;
    window.scrollTo(0, 0);
    go(S.last[k] || first);
    $('.apps button[aria-pressed="true"]').focus();
  } }, el('img', { src: img, alt: '' }), name);
  const tab = ([k, t, i]) => el('button', { class: S.tab === k ? 'on' : '', 'aria-current': S.tab === k ? 'page' : null, onclick: () => { window.scrollTo(0, 0); go(k); } }, icon(i), el('span', {}, t));
  const list = app === 'fb' ? FB_TABS : SB_TABS.filter((t) => t[0] !== 'sb-cur' || !S.sbCurOff);
  const pages = (cls) => el('nav', { class: cls, 'aria-label': app === 'fb' ? 'FlightBoard' : 'StandsBoard' }, list.map(tab),
    app === 'sb' && isAdmin ? [el('div', { class: 'navlabel' }, 'Website tools'), WEB_TABS.map(tab)] : null);
  const y = $('.side').scrollTop;
  $('#nav').replaceChildren(el('div', { class: 'apps', role: 'group', 'aria-label': 'Apps' },
    tile('fb', 'FlightBoard', '/img/flightboard-256.png', 'status'), tile('sb', 'StandsBoard', '/img/standsboard-256.png', 'unit')), pages('tabs'));
  $('.side').scrollTop = y;
  const main4 = BAR[app].filter((t) => list.some((x) => x[0] === t[0]));
  const onBar = main4.some((t) => t[0] === S.tab) && !S.more;
  $('#bar').replaceChildren(...main4.map(([k, t]) => el('button', { class: onBar && S.tab === k ? 'on' : '', 'aria-current': onBar && S.tab === k ? 'page' : null, onclick: () => { window.scrollTo(0, 0); go(k); } }, icon(list.find((x) => x[0] === k)[2]), el('span', {}, t))),
    el('button', { class: onBar ? '' : 'on', 'aria-current': S.more ? 'page' : null, onclick: () => { window.scrollTo(0, 0); S.more = true; renderApp(); } }, icon('grid'), el('span', {}, 'Menu')));
  if (S.more) {
    S.turn = (S.turn || 0) + 1; S.shownTab = ''; S.quiet = false;
    setMain(el('section', { class: 'mirror' }, el('h1', { class: 'm-title' }, app === 'fb' ? 'FlightBoard' : 'StandsBoard'), pages('morelist')));
    return;
  }
  // Switching tabs shows "Loading…"; redrawing the same tab (a refresh) swaps the content in place.
  const same = S.shownTab === S.tab;
  const turn = S.turn = (S.turn || 0) + 1;
  S.shownTab = S.tab;
  S.quiet = same;
  if (!same) setMain(note('Loading…'));
  (VIEWS[S.tab] || VIEWS.status)().catch((e) => { if (!same) setMain(note('Error: ' + (e.message || e), 'warn')); }).finally(() => { if (turn === S.turn) S.quiet = false; });
}

/** A copy sent by an app, kept for this visit; the minute timer looks for a newer one. */
async function snapFile(name, fresh) {
  if (!fresh && S.cache[name]) return S.cache[name];
  const p = personal();
  const uid = S.uid;
  const j = await sideOne(p.id, name);
  if (uid === S.uid && j) S.cache[name] = j;
  return j;
}

// ---- Rosters (note 589): StandsBoard sends a copy of its pages for each roster; the menu beside the title picks one ----
const ROSTER_TABS = new Set(['unit', 'sb-roster', 'sb-cur', 'sb-slips', 'sb-prog', 'sb-nn', 'sb-quals']);
/** The rosters sent so far, newest first: [{name, title, at}]. Empty for an app before build 518. */
async function rosterList(fresh) {
  if (S.cache.rosters && !fresh) return S.cache.rosters;
  const p = personal();
  const key = S.keys[p.id];
  const uid = S.uid;
  const all = [...orgs().map((o) => ({ name: `WebDash-SB-${o.id.toUpperCase()}.json`, title: o.name, org: true })),
    ...['iPhone', 'iPad'].map((d) => ({ name: `WebDash-SB-own-${d}.json`, title: d + ' only' }))];
  for (const r of all) r.path = await C.remotePath('x-', r.name, key);
  const { data, error } = await sb.from('board_files').select('path,updated_at').eq('board_id', p.id).in('path', all.map((r) => r.path));
  if (error) throw error;
  const at = Object.fromEntries((data || []).map((r) => [r.path, r.updated_at]));
  const list = all.filter((r) => at[r.path]).map((r) => ({ ...r, at: at[r.path] })).sort((a, b) => b.at.localeCompare(a.at));
  if (uid === S.uid) S.cache.rosters = list;
  return list;
}
/** The copy the StandsBoard pages use: the roster picked on this computer, else the newest. */
async function sbFile() {
  let list = [];
  try { list = await rosterList(); } catch (_) { list = S.cache.rosters || []; }
  const want = localStorage.getItem('sbRoster-' + S.uid);
  const r = list.find((x) => x.name === want) || list[0];
  return r ? r.name : 'WebDash-SB.json';
}
const sbCopy = async () => snapFile(await sbFile());

function rosterMenu(snap) {
  const list = S.cache.rosters || [];
  const now = list.find((r) => S.cache[r.name] === snap);
  if (!now || !ROSTER_TABS.has(S.tab)) return '';
  const box = el('div', { class: 'm-pop', hidden: true, role: 'group', 'aria-label': 'Rosters' });
  const btn = el('button', { class: 'm-roster', 'aria-expanded': 'false', 'aria-label': 'Roster: ' + now.title }, icon('people'), el('span', {}, now.title), el('i', { class: 'm-chev down' }));
  const close = () => { box.hidden = true; btn.setAttribute('aria-expanded', 'false'); document.removeEventListener('click', away); document.removeEventListener('keydown', esc); };
  const away = (e) => { if (!wrap.contains(e.target)) close(); };
  const esc = (e) => { if (e.key === 'Escape') { close(); btn.focus(); } };
  const sub = (r) => { const s = S.cache[r.name]; return [r.org ? 'Org roster' : 'Not in an org', s && s.count != null ? s.count + (s.count === 1 ? ' person' : ' people') : '', 'sent ' + fmtDate(r.at)].filter(Boolean).join(', '); };
  const fill = () => box.replaceChildren(...list.map((r) => el('button', { 'aria-pressed': String(r === now), onclick: () => pick(r) },
    el('span', {}, r.title, el('small', {}, sub(r))), r === now ? el('b', { 'aria-hidden': 'true' }, '✓') : '')));
  const pick = (r) => {
    close();
    if (r === now) return;
    try { localStorage.setItem('sbRoster-' + S.uid, r.name); } catch (_) { /* private window: for this visit only */ }
    ui.person = ''; ui.qPick = '';
    renderApp();
  };
  btn.onclick = async () => {
    if (!box.hidden) return close();
    fill();
    box.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    document.addEventListener('click', away);
    document.addEventListener('keydown', esc);
    await Promise.all(list.map((r) => snapFile(r.name).catch(() => null)));   // the counts, and a quick switch
    const at = [...box.children].indexOf(document.activeElement);
    fill();
    if (at >= 0) box.children[at].focus();
  };
  const wrap = el('div', { class: 'm-rosters' }, btn, box);
  return wrap;
}

function needPersonal() {
  const p = personal();
  if (!p || !S.keys[p.id]) { setMain(note('Your personal board isn\'t approved for this browser yet – approve it again in the app.', 'warn')); return null; }
  return p;
}

// ---- My log (note 252 phase 2, read-only) ----

async function viewLog() {
  const p = needPersonal();
  if (!p) return;
  const snap = await snapFile('WebDash-FB.json');
  if (!snap) {
    setMain(el('section', { class: 'card' }, el('h2', {}, 'Flights and Simulators'),
      note('Nothing here yet. Open FlightBoard on your phone (signed in) after approving this browser – it sends a read-only copy of your log.')));
    return;
  }
  const flights = snap.flights || [];
  const years = [...new Set(flights.map((f) => f.d.slice(0, 4)))].sort().reverse();
  const yearSel = el('select', {}, el('option', { value: '' }, 'All years'), years.map((y) => el('option', { value: y }, y)));
  const acSel = el('select', {}, el('option', { value: '' }, 'All aircraft'), [...new Set(flights.map((f) => f.ac))].sort().map((a) => el('option', { value: a }, a)));
  const out = el('div');
  const now = Date.now();
  const since = (days) => flights.filter((f) => now - new Date(f.d + 'T12:00:00').getTime() <= days * 86400000).reduce((s, f) => s + f.hrs, 0);
  const tiles = el('div', { class: 'tiles' }, [30, 60, 90, 180, 365].map((d) => el('div', { class: 'tile' }, el('b', {}, h1(since(d))), el('span', {}, `last ${d} days`))),
    el('div', { class: 'tile' }, el('b', {}, h1(flights.reduce((s, f) => s + f.hrs, 0))), el('span', {}, 'all logged')));
  function draw() {
    const list = flights.filter((f) => (!yearSel.value || f.d.startsWith(yearSel.value)) && (!acSel.value || f.ac === acSel.value));
    const byAc = {};
    const byMode = {};
    for (const f of list) {
      byAc[f.ac] = (byAc[f.ac] || 0) + f.hrs;
      for (const [m, v] of Object.entries(f.m || {})) byMode[m] = (byMode[m] || 0) + v;
    }
    const sums = el('p', { class: 'sums' }, `${list.length} flights · ${h1(list.reduce((s, f) => s + f.hrs, 0))} hrs · `
      + Object.entries(byAc).map(([a, v]) => `${a} ${h1(v)}`).join(' · ') + ' · '
      + Object.entries(byMode).map(([m, v]) => `${m} ${h1(v)}`).join(' · '));
    const table = el('table', {}, el('thead', {}, el('tr', {}, ['Date', 'Aircraft', 'Tail', 'Duty', 'Seat', 'Hours', 'Conditions', 'Route', 'Mission'].map((t) => el('th', {}, t)))),
      el('tbody', {}, list.slice(0, 1000).map((f) => el('tr', {},
        el('td', {}, fmtDate(f.d)), el('td', {}, f.ac), el('td', {}, f.tail), el('td', {}, f.duty), el('td', {}, f.seat),
        el('td', { class: 'num' }, h1(f.hrs)), el('td', {}, Object.entries(f.m || {}).map(([m, v]) => `${m} ${h1(v)}`).join(' ')),
        el('td', {}, [f.from, f.to].filter(Boolean).join(' → ')), el('td', {}, f.mission)))));
    out.replaceChildren(sums, el('div', { class: 'scroll' }, table), list.length > 1000 ? note('First 1,000 shown.') : '');
  }
  yearSel.onchange = draw;
  acSel.onchange = draw;
  draw();
  setMain(el('section', { class: 'mirror wide' }, pageHead('Flights', madeLine(snap, 'FlightBoard')), el('div', { class: 'm-controls' }, logSeg(snap)), tiles,
    el('div', { class: 'row' }, yearSel, acSel), out));
}

// ---- FlightBoard tabs from the read-only log copy (note 274) ----

async function fbSnap(title) {
  const p = needPersonal();
  if (!p) return null;
  const snap = await snapFile('WebDash-FB.json');
  if (!snap) {
    setMain(el('section', { class: 'mirror' }, pageHead(title), el('div', { class: 'card' },
      note('Nothing here yet. Open FlightBoard on your phone (signed in) after approving this browser – it sends a read-only copy of your log.'))));
    return null;
  }
  return snap;
}
function fbCard(title, snap, ...kids) {
  setMain(el('section', { class: 'mirror wide' }, pageHead(title, madeLine(snap, 'FlightBoard')), el('div', { class: 'card' }, ...kids)));
}
function needsUpdate(title, snap) {
  fbCard(title, snap, note('Update FlightBoard on your phone and open it once – newer versions send this tab to the dashboard.'));
}
// Hours: same layout as the FlightBoard Hours page.
const DUTY_NAMES = { PI: 'Pilot', CP: 'Copilot', PC: 'Pilot in Command', IP: 'Instructor Pilot', SP: 'Standardization Instructor Pilot',
  IE: 'Instrument Examiner', UT: 'Unit Trainer', ME: 'Maintenance Test Pilot Evaluator', MP: 'Maintenance Test Pilot', XP: 'Experimental Test Pilot',
  CE: 'Crew Chief', FE: 'Flight Engineer', FI: 'Flight Instructor', SI: 'Standardization Instructor', DG: 'Door Gunner' };
const NRCM = new Set(['CE', 'FE', 'FI', 'SI', 'MO', 'OR', 'DG', 'CA']);
const MODE_NAMES = { D: ['Day', 'amber'], N: ['Night', 'purple'], NG: ['NVG', 'accent'], NS: ['NVS', 'accent'], H: ['Hood', 'purple'], W: ['Weather (WX)', 'blue'] };
const MODE_ORDER = ['D', 'N', 'NG', 'NS', 'H', 'W'];
const SEAT_NAMES = { L: 'Left', R: 'Right' };
const MISSION_NAMES = { T: 'Training', S: 'Service', F: 'Maintenance Test', A: 'Acceptance Test', C: 'Combat', M: 'Maintenance' };

function hrSection(title, rows, total, opts = {}) {
  const keys = Object.keys(rows);
  if (!keys.length) return '';
  const sorted = opts.keep ? keys : keys.sort((a, b) => rows[b] - rows[a]);
  return el('section', { class: 'm-sec' }, mirror.head(title, opts.n), el('div', { class: 'm-card' }, sorted.map((k) => mirror.row({ t: opts.name ? opts.name(k) : k, c: 'text',
    r: [`${h1(rows[k])}  ${total ? Math.round((rows[k] / total) * 100) : 0}%`, 'text'], bar: [total ? rows[k] / total : 0, opts.color ? opts.color(k) : 'accent'] }))));
}
function sumBy(list, keyOf) {
  const o = {};
  for (const f of list) { const k = keyOf(f); if (k) o[k] = (o[k] || 0) + f.hrs; }
  return o;
}
async function viewHours() {
  const snap = await fbSnap('Hours');
  if (!snap) return;
  const flights = snap.flights || [];
  const who = ui.hrWho || 'All';
  const years = [...new Set(flights.map((f) => f.d.slice(0, 4)))].sort().reverse();
  const crafts = [...new Set(flights.map((f) => f.ac))].sort();
  const controls = [mirror.seg([['Rated', 'Rated'], ['NRCM', 'NRCM'], ['All', 'All']], who, (k) => { ui.hrWho = k; renderApp(); }),
    mirror.select('Year', [['', 'All years'], ...years.map((y) => [y, y])], ui.hrYear || '', (v) => { ui.hrYear = v; renderApp(); }),
    mirror.select('Aircraft', [['', 'All aircraft'], ...crafts.map((a) => [a, a])], ui.hrAc || '', (v) => { ui.hrAc = v; renderApp(); })];
  mirrorPage('Hours', snap, 'FlightBoard', controls, () => {
    const list = flights.filter((f) => (!ui.hrYear || f.d.startsWith(ui.hrYear)) && (!ui.hrAc || f.ac === ui.hrAc)
      && (who === 'All' || (who === 'NRCM') === NRCM.has((f.duty || '').toUpperCase())));
    const total = list.reduce((s, f) => s + f.hrs, 0);
    const mode = {};
    for (const f of list) for (const [m, v] of Object.entries(f.m || {})) mode[m] = (mode[m] || 0) + v;
    const g = (k) => mode[k] || 0;
    const nvg = g('NG') + g('NS');
    const modes = {};
    for (const k of [...MODE_ORDER, ...Object.keys(mode).filter((k) => !MODE_ORDER.includes(k))]) if (mode[k]) modes[k] = mode[k];
    const wxList = list.filter((f) => f.m && f.m.W && !NRCM.has((f.duty || '').toUpperCase()));
    const wx = {};
    for (const f of wxList) { const k = ['PI', 'CP'].includes((f.duty || '').toUpperCase()) ? 'PI' : 'PC'; wx[k] = (wx[k] || 0) + f.m.W; }
    const wxTot = (wx.PC || 0) + (wx.PI || 0);
    const wxRows = {};
    if (wx.PC) wxRows.PC = wx.PC;
    if (wx.PI) wxRows.PI = wx.PI;
    const dutyName = (k) => (DUTY_NAMES[k] ? `${k}, ${DUTY_NAMES[k]}` : k);
    const missName = (k) => { const c = k.trim().charAt(0).toUpperCase(); return k.length > 2 && MISSION_NAMES[c] && k.toUpperCase().startsWith(MISSION_NAMES[c].toUpperCase()) ? k : (MISSION_NAMES[k] ? MISSION_NAMES[k] : k); };
    const pct = (v) => (total ? Math.round((v / total) * 100) : 0) + '%';
    return [el('div', { class: 'm-total' }, el('div', { class: 'm-big' }, h1(total), el('small', {}, 'hours'))),
      bar(total ? nvg / total : 0, 'm-split'),
      el('div', { class: 'm-card' }, mirror.row({ t: 'NVG', c: 'text', thin: true, dot: null, r: [`${h1(nvg)}  ${pct(nvg)}`, 'accent'] }), mirror.row({ t: 'Other', c: 'text', thin: true, r: [`${h1(total - nvg)}  ${pct(total - nvg)}`, 'text'] })),
      mirror.tiles([['NVD', h1(nvg), 'text'], ['Night', h1(g('N')), 'text'], ['Hood and weather', h1(g('H') + g('W')), 'text']], 3),
      hrSection('By flight mode', modes, total, { keep: true, name: (k) => (MODE_NAMES[k] ? MODE_NAMES[k][0] : k), color: (k) => (MODE_NAMES[k] ? MODE_NAMES[k][1] : 'accent') }),
      hrSection('By duty', sumBy(list, (f) => (f.duty || '').toUpperCase()), total, { name: dutyName }),
      hrSection('By seat', Object.fromEntries(Object.entries(sumBy(list, (f) => f.seat)).sort((a, b) => a[0].localeCompare(b[0]))), total, { keep: true, name: (k) => SEAT_NAMES[k] || k }),
      hrSection('By mission', sumBy(list, (f) => f.mission), total, { name: missName }),
      hrSection('By aircraft', sumBy(list, (f) => f.ac), total),
      wxTot ? hrSection('Weather by PC and PI', wxRows, wxTot, { keep: true, n: h1(wxTot) + ' h', color: () => 'blue' }) : ''];
  });
}

async function viewStatus() {
  const snap = await fbSnap('Status');
  if (!snap) return;
  const st = snap.status;
  if (!st) return needsUpdate('Status', snap);
  const rows = st.items || [];
  fbCard('Status', snap,
    st.period ? note(`Period ${fmtDate(st.period.start)} – ${fmtDate(st.period.end)}`) : '',
    el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ['Requirement', 'Done', 'Required', 'Left', 'Progress'].map((t) => el('th', {}, t)))),
      el('tbody', {}, rows.map((r) => {
        return el('tr', { class: r.lvl === 'overdue' ? 'bad' : '' }, el('td', {}, r.t), el('td', { class: 'num' }, h1(r.have)), el('td', { class: 'num' }, h1(r.need)),
          el('td', { class: 'num' }, h1(Math.max(0, r.need - r.have))), el('td', {}, bar(r.have / (r.need || 1), 'bar c-accent')));
      })))),
    (st.next || []).length ? el('div', { class: 'bd' }, el('h3', {}, 'Coming due'), (st.next || []).map((i) => el('div', { class: 'lvl-' + (i.lvl || 'ok') }, `${i.t}${i.due ? ' · ' + fmtDate(i.due) : ''}`))) : '');
}

async function viewRecency() {
  const snap = await fbSnap('Recency');
  if (!snap) return;
  if (!snap.recency) return needsUpdate('Recency', snap);
  fbCard('Recency', snap, el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ['Item', 'Last', 'Due', 'Status'].map((t) => el('th', {}, t)))),
    el('tbody', {}, snap.recency.map((r) => el('tr', { class: r.lvl === 'overdue' ? 'bad' : '' }, el('td', {}, r.t), el('td', {}, r.last ? fmtDate(r.last) : ''),
      el('td', {}, r.due ? fmtDate(r.due) : ''), el('td', { class: 'lvl-' + (r.lvl || 'ok') }, r.lvl === 'overdue' ? 'Not current' : r.lvl === 'due' ? 'Due soon' : 'Current')))))));
}

async function viewQuals() {
  const snap = await fbSnap('Qualifications');
  if (!snap) return;
  if (!snap.quals) return needsUpdate('Qualifications', snap);
  fbCard('Qualifications', snap, el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ['Qualification', 'Date', 'Expires'].map((t) => el('th', {}, t)))),
    el('tbody', {}, snap.quals.map((q) => el('tr', {}, el('td', {}, q.t), el('td', {}, q.d ? fmtDate(q.d) : ''), el('td', {}, q.exp ? fmtDate(q.exp) : '')))))));
}

// ---- Unit status (note 252 phase 1, read-only) ----

async function viewUnit() {
  const p = needPersonal();
  if (!p) return;
  const snap = await sbCopy();
  if (!snap) {
    setMain(el('section', { class: 'card' }, el('h2', {}, 'Planner'),
      note('Nothing here yet. Open StandsBoard (signed in) after approving this browser – it sends a read-only copy of your roster status.')));
    return;
  }
  // Same look as the StandsBoard Planner: legend, counts, then people grouped by month.
  const people = snap.people || [];
  const MONTHS = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const FULL = ['', 'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
  const now = new Date();
  const thisMo = now.getMonth() + 1;
  // Overdue = APART/annual items past due; a lapsed currency (NVG, aircraft) is "not current", shown in its own red group.
  const isCurItem = (i) => /currency/i.test(i.t);
  const isOver = (x) => x.overDays > 0 || x.items.some((i) => i.lvl === 'overdue' && !isCurItem(i));
  const notCur = (x) => !isOver(x) && x.items.some((i) => i.lvl === 'overdue' && isCurItem(i));
  const has = (x, re) => x.tags.some((t) => re.test(t));
  const filt = el('select', {}, ['All', 'Overdue', 'Due soon', 'Closeout / semi'].map((t) => el('option', { value: t }, t)));
  const search = el('input', { type: 'search', placeholder: 'Name' });
  const out = el('div');
  const open = new Set();
  const legend = el('div', { class: 'pl-card pl-legend' }, el('span', { class: 'pl-tag purple' }, 'CLOSEOUT DUE'), el('span', { class: 'pl-tag blue' }, 'SIGN 1ST SEMI'), el('span', { class: 'pl-red' }, 'RED = OVERDUE'));
  const count = (t, n, c) => el('div', { class: 'pl-count' }, el('span', {}, t), el('b', { class: c }, String(n).padStart(2, '0')));
  const counts = el('div', { class: 'pl-card pl-counts' },
    count('BIRTH MONTH', people.filter((x) => x.bm === thisMo).length, 'red'),
    count('IN WINDOW', people.filter((x) => x.items.some((i) => i.lvl === 'due')).length, 'orange'),
    count('PROGRESSION', people.filter((x) => x.rl === 2 || x.rl === 3 || x.rl === '2' || x.rl === '3').length, 'green'),
    count('TO SIGN', people.filter((x) => has(x, /SEMI|SIGN/i)).length, 'blue'),
    count('CLOSEOUTS', people.filter((x) => has(x, /CLOSEOUT/i)).length, 'blue'),
    count('OVERDUE', people.filter(isOver).length, 'red'));
  // Same short chip names as the StandsBoard Planner; full name stays in the tooltip.
  const SHORT = [[/standardization flight eval/i, 'Stand'], [/instrument flight eval/i, 'Instrument'], [/nvg flight eval/i, 'NVG'], [/nvs flight eval/i, 'NVS'],
    [/written exam/i, 'Written'], [/ams academics/i, 'AMS Acad'], [/ams eval/i, 'AMS'], [/act sustain/i, 'ACT'], [/flight physical/i, 'Physical'],
    [/closeout/i, 'Closeout'], [/spatial disorientation/i, 'SD Sim'], [/sd academics/i, 'SD Acad'], [/hoist eval/i, 'Hoist Eval'], [/hoist (trng|training)/i, 'Hoist Trng'],
    [/hoist fam/i, 'Hoist Fam'], [/maintenance test flight eval|mtf eval/i, 'MTF'], [/nvg currency/i, 'NVG Currency'], [/nvs currency/i, 'NVS Currency'],
    [/aircraft currency/i, 'Aircraft Currency'], [/alse/i, 'ALSE Trng'], [/aeromed/i, 'Aeromed'], [/cold w/i, 'Cold WX'], [/cbrn eval/i, 'CBRN Eval'], [/cbrn pe/i, 'CBRN PE'],
    [/hirta/i, 'HIRTA'], [/risk m/i, 'Risk Mgmt'], [/gunnery table ([0-9ivx]+)/i, null]];
  const ROMAN = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI', 7: 'VII', 8: 'VIII', 9: 'IX', 10: 'X' };
  function short(t) {
    for (const [re, v] of SHORT) {
      const m = t.match(re);
      if (!m) continue;
      if (v) return v;
      const n = m[1].toUpperCase();
      return 'GT-' + (ROMAN[n] || n);
    }
    return t.replace(/\s*\([^)]*\)\s*$/, '');
  }
  // 274/310/277 (SB 2.0.19): records review window, short-hours line, closeout checklist.
  const rrOpen = (x) => x.rr && !x.rr.done;
  function firstDue(x) {
    const d = [...x.items.map((i) => i.due), rrOpen(x) ? x.rr.start : ''].filter(Boolean).sort()[0];
    return d || '';
  }
  function head(x) {
    if (x.overDays > 0) return `APART OVERDUE ${x.overDays} DAYS`;
    const late = x.items.filter((k) => k.lvl === 'overdue' && !isCurItem(k));
    if (late.length) return late.map((k) => short(k.t)).join(', ').toUpperCase() + ' OVERDUE';
    const lapsed = x.items.filter((k) => k.lvl === 'overdue' && isCurItem(k));
    if (lapsed.length) return 'NOT CURRENT: ' + lapsed.map((k) => short(k.t).replace(/ currency/i, '')).join(', ').toUpperCase();
    const i = x.items.filter((k) => k.due).sort((a, b) => a.due.localeCompare(b.due))[0] || x.items[0];
    if (!i) return x.tags.join(' · ');
    return `${i.t}${i.due ? ' ' + fmtDate(i.due) : ''}`.toUpperCase();
  }
  function personRow(x) {
    const k = x.name;
    const over = isOver(x) || notCur(x);
    const tags = x.tags.map((t) => el('span', { class: 'pl-tag ' + (/OVERDUE/.test(t) ? 'red' : /CLOSEOUT/.test(t) ? 'purple' : 'blue') }, t.toUpperCase()));
    const rank = { overdue: 0, due: 1, upcoming: 2, done: 3 };
    const chipList = x.all ? x.all.filter((i) => ['overdue', 'due', 'upcoming', 'done'].includes(i.lvl)) : x.items;
    const extra = [];
    if (x.rr) extra.push(el('span', { class: 'pl-chip ' + (x.rr.done ? 'done' : 'teal'), title: `Records review · ${fmtDate(x.rr.start)} – ${fmtDate(x.rr.end)}` }, (x.rr.done ? '✓ ' : '☐ ') + 'RECORDS REVIEW'));
    if (x.cl != null) extra.push(el('span', { class: 'pl-chip ' + (x.cl ? 'done' : 'purple'), title: 'Closeout checklist' }, (x.cl ? '✓ ' : '☐ ') + 'CLOSEOUT CHECKLIST'));
    const lv = (i) => shownLvl(i) || 'upcoming';
    const chips = el('div', { class: 'pl-chips' }, [...chipList].sort((a, b) => (rank[lv(a)] ?? 2) - (rank[lv(b)] ?? 2)).map((i) => el('span', { class: 'pl-chip ' + lv(i), title: i.t + (i.last ? ' · done ' + fmtDate(i.last) : '') + (i.due ? ' · due ' + fmtDate(i.due) : '') }, (lv(i) === 'done' ? '✓ ' : '') + short(i.t).toUpperCase())), ...extra);
    const meta = el('div', { class: 'pl-meta' }, [x.ac, 'RL' + x.rl, x.duties.join(' '), x.bm ? 'BM ' + MONTHS[x.bm].toUpperCase() : '', x.dnif ? 'DNIF' : ''].filter(Boolean).join(' · '),
      x.overDays > 0 && x.overMissing.length ? el('div', { class: 'pl-missing' }, 'MISSING: ' + x.overMissing.join(', ').toUpperCase()) : '',
      el('div', {}, x.items.map((i) => el('div', { class: 'pl-item ' + (i.lvl || 'upcoming') }, `${i.t}${i.due ? ' · ' + fmtDate(i.due) : ''}`))),
      x.rr ? el('div', { class: 'pl-item ' + (x.rr.done ? 'done' : 'teal') }, `RECORDS REVIEW · ${fmtDate(x.rr.start)} – ${fmtDate(x.rr.end)}${x.rr.done ? ' · done' : ''}`) : '',
      x.cl != null ? el('div', { class: 'pl-item ' + (x.cl ? 'done' : 'purple') }, 'Closeout checklist' + (x.cl ? ' · done' : ' · not done')) : '');
    const kind = over ? 'over' : has(x, /CLOSEOUT/i) ? 'k-purple' : has(x, /SEMI|SIGN/i) ? 'k-blue' : x.items.some((i) => /NO-?NOTICE/i.test(i.t)) || rrOpen(x) ? 'k-teal' : '';
    const row = el('div', { class: 'pl-person ' + kind + (open.has(k) ? ' open' : '') },
      el('button', { class: 'pl-name', onclick: () => { if (open.has(k)) open.delete(k); else open.add(k); draw(); } },
        el('span', { class: 'pl-arrow' }, open.has(k) ? '▾' : '▸'), el('b', {}, x.name.toUpperCase()), el('span', { class: 'pl-head' }, head(x)), tags, el('span', { class: 'pl-chev' }, '›')),
      x.short ? el('div', { class: 'pl-short' }, x.short) : '', chips, open.has(k) ? meta : '');
    return row;
  }
  function draw() {
    const q = search.value.trim().toUpperCase();
    let list = people.filter((x) => !q || x.name.toUpperCase().includes(q));
    if (filt.value === 'Overdue') list = list.filter((x) => isOver(x) || notCur(x));
    if (filt.value === 'Due soon') list = list.filter((x) => x.items.some((i) => i.lvl === 'due'));
    if (filt.value === 'Closeout / semi') list = list.filter((x) => x.tags.length);
    const overdue = list.filter(isOver).sort((a, b) => b.overDays - a.overDays || a.name.localeCompare(b.name));
    const lapsedList = list.filter(notCur).sort((a, b) => a.name.localeCompare(b.name));
    const rest = list.filter((x) => !isOver(x) && !notCur(x)).sort((a, b) => (firstDue(a) || '9999').localeCompare(firstDue(b) || '9999') || a.name.localeCompare(b.name));
    const groups = [];
    if (overdue.length) groups.push(['OVERDUE', overdue, true]);
    if (lapsedList.length) groups.push(['NOT CURRENT', lapsedList, true]);
    const byMo = {};
    for (const x of rest) { const d = firstDue(x); const key = d ? d.slice(0, 7) : 'zzzz'; (byMo[key] = byMo[key] || []).push(x); }
    for (const key of Object.keys(byMo).sort()) groups.push([key === 'zzzz' ? 'NOTHING DUE' : `${FULL[+key.slice(5, 7)]} ${key.slice(0, 4)}`, byMo[key], false]);
    out.replaceChildren(note(`${list.length} of ${people.length} people`), ...groups.map(([t, xs, red]) => el('section', {},
      el('h3', { class: 'pl-month' + (red ? ' red' : '') }, t), el('div', { class: 'pl-card pl-list' }, xs.map(personRow)))));
  }
  filt.onchange = draw;
  search.oninput = draw;
  draw();
  setMain(el('section', { class: 'planner' }, el('h2', { class: 'pl-title' }, 'UNIT STATUS'),
    note(`Read-only copy from StandsBoard · ${fmtDate(snap.made)} ${fmtTime(snap.made)}`), legend, counts, el('div', { class: 'row' }, filt, search), out));
}

// ---- Upload (note 263) ----

function orgKey() {
  const ids = orgs().filter((o) => S.keys[o.id]).map((o) => o.id.toUpperCase()).sort();
  if (!ids.length) return null;
  return S.keys[orgs().find((o) => o.id.toUpperCase() === ids[0]).id];
}

/** Cleans one file in the browser. Returns { name, bytes, report } – nothing has left the computer yet. */
async function prepare(file, forSB) {
  const ext = file.name.split('.').pop().toLowerCase();
  const base = file.name.replace(/[\/\\]/g, '_');
  if (ext === 'pdf') return { name: base, bytes: new Uint8Array(await file.arrayBuffer()), report: ['PDF sent as is – don\'t upload a PDF that shows a DoD ID or date of birth.'] };
  if (ext === 'csv') {
    const book = readCSV(await file.text());
    const r = await scrub(book, forSB ? orgKey() : null);
    return { name: base, bytes: new TextEncoder().encode(writeCSV(r.sheets[0])), report: r.report };
  }
  if (ext === 'xlsx' || ext === 'xlsm') {
    const book = await readXLSX(await file.arrayBuffer());
    const r = await scrub(book, forSB ? orgKey() : null);
    return { name: base.replace(/\.xlsm$/i, '.xlsx'), bytes: await writeXLSX(r.sheets), report: r.report };
  }
  throw new Error(file.name + ': use .xlsx, .csv or .pdf (old .xls: open in Excel and save as .xlsx).');
}

async function viewUpload(preset, before) {
  const p = needPersonal();
  if (!p) return;
  // Any file can go to FlightBoard, StandsBoard or both; each file has its own choice.
  const APPS = { FB: 'FlightBoard', SB: 'StandsBoard', BOTH: 'Both apps' };
  const pick = (v) => el('select', {}, Object.entries(APPS).map(([k, t]) => el('option', { value: k, selected: k === v }, t)));
  const dest = pick(preset || S.upDest || 'BOTH');
  dest.onchange = () => { S.upDest = dest.value; };
  const input = el('input', { type: 'file', multiple: true, accept: '.xlsx,.xlsm,.csv,.pdf' });
  const list = el('div');
  const items = [];
  const sendBtn = el('button', { disabled: true, onclick: async () => {
    sendBtn.disabled = true;
    for (const it of items.filter((x) => !x.sent && x.out)) {
      try {
        for (const [app, out] of Object.entries(it.out)) await putSide(p.id, `WebInbox-${app}-${stamp()}-${out.name}`, out.bytes);
        it.sent = true;
        it.sel.disabled = true;
        it.status.textContent = `Sent to ${APPS[it.sel.value]} – open the app and tap Open on the banner.`;
      } catch (e) { it.status.textContent = 'Failed: ' + (e.message || e); }
    }
    sendBtn.disabled = !items.some((x) => !x.sent && x.out);
  } }, 'Send');
  async function prep(it) {
    it.out = null;
    it.status.textContent = 'Cleaning…';
    it.status.className = 'note';
    it.rep.replaceChildren();
    sendBtn.disabled = true;
    try {
      const apps = it.sel.value === 'BOTH' ? ['FB', 'SB'] : [it.sel.value];
      const out = {};
      for (const a of apps) out[a] = await prepare(it.file, a === 'SB');
      it.out = out;
      const any = Object.values(out)[0];
      it.status.textContent = `Ready for ${APPS[it.sel.value]} · ${Math.round(any.bytes.length / 1024)} KB`;
      const report = [...new Set(Object.values(out).flatMap((o) => o.report))];
      it.rep.replaceChildren(report.length ? el('ul', {}, report.map((t) => el('li', {}, t))) : note('No DoD ID, SSN or date-of-birth columns found.'));
    } catch (e) { it.status.textContent = e.message || String(e); it.status.className = 'warn'; }
    sendBtn.disabled = !items.some((x) => !x.sent && x.out);
  }
  async function take(files) {
    for (const file of files) {
      const it = { file, sel: pick(dest.value), status: el('span', { class: 'note' }), rep: el('div'), out: null, sent: false };
      it.sel.onchange = () => prep(it);
      items.push(it);
      list.append(el('div', { class: 'file' }, el('div', { class: 'row' }, el('b', {}, file.name), el('label', {}, 'Send to ', it.sel), it.status), it.rep));
      await prep(it);
    }
  }
  input.onchange = () => take([...input.files]);
  const drop = el('div', { class: 'drop' }, 'Drop any CAFRS report or document here, or ', input);
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); take([...e.dataTransfer.files]); });
  setMain(el('section', { class: 'mirror' }, pageHead('Documents'), mirror.head('Import a file'), el('div', { class: 'card' },
    note('Send any report or document to FlightBoard, StandsBoard or both: Flight Data (.xlsx, recommended), 2408-12, Individual Flight Hours, Unit Personnel Roster, 7120/7122, quals and the other reports the apps take. Each app reads it with its own importer the next time it opens – you review there.'),
    el('p', { class: 'warn' }, 'Before anything leaves this computer: DoD ID (EDI_PI) and SSN columns are removed (StandsBoard gets a fingerprint instead), dates of birth are cut to the month, and the file is encrypted so only your devices can open it.'),
    el('div', { class: 'row' }, el('label', {}, 'Default for new files ', dest)), drop, list, sendBtn), before || ''));
}

// ---- Documents (note 289): StandsBoard Upload + Export, like the app ----
async function viewSBDocs() {
  const p = needPersonal();
  if (!p) return;
  let snap = null;
  try { snap = await sbCopy(); } catch (_) { /* none yet */ }
  const msg = el('p', { class: 'note' });
  const card = el('div', { class: 'card' },
    note('PowerPoint (.pptx): people in progression with the date they must reach the next RL, and APART windows grouped like the Planner. Same rows as StandsBoard → Documents → Export. Names, RL and dates only.'));
  if (!snap || !snap.slide) {
    card.append(note(snap ? 'Update StandsBoard to 2.0.20 and open it once (signed in) – then the slide can be downloaded here.' : 'Nothing here yet. Open StandsBoard (signed in) after approving this browser.'));
  } else {
    const made = snap.made ? new Date(snap.made) : new Date();
    const sub = 'As of ' + fmtDate(made) + (snap.slide.unit ? ' · ' + snap.slide.unit : '');
    const btn = el('button', { class: 'primary', onclick: async () => {
      btn.disabled = true;
      try {
        const bytes = await slidePPTX('Training Meeting', sub, snap.slide.rows || []);
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }));
        const a = el('a', { href: url, download: `Training Meeting ${made.toISOString().slice(0, 10)}.pptx` });
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
        msg.textContent = 'Downloaded.';
      } catch (e) { msg.textContent = 'Could not build the slide: ' + (e.message || e); }
      btn.disabled = false;
    } }, 'Download training meeting slide (.pptx)');
    card.append(note(`Data from StandsBoard · ${fmtDate(made)} ${fmtTime(made)} · ${(snap.slide.rows || []).filter((r) => !r.b).length} rows`), btn, msg);
  }
  return viewUpload('SB', el('section', { class: 'm-sec' }, mirror.head('Training meeting slide'), card));
}

// ---- Unit flights (note 264) ----

function nameKey(last, first) {
  return (String(last).trim() + ', ' + String(first).trim()).toUpperCase();
}

function nameMatches(display, last, first) {
  const words = String(display || '').toUpperCase().split(/[^A-Z]+/).filter((w) => w.length > 1);
  const L = String(last).toUpperCase().trim();
  const F = String(first).toUpperCase().trim();
  return words.includes(L) && words.some((w) => w !== L && F && w[0] === F[0]);
}

async function viewPush() {
  const admin = orgs().filter((o) => S.roles[o.id] === 'admin' && S.keys[o.id]);
  if (!admin.length) { setMain(note('Only org admins can send unit flights.')); return; }
  const org = admin[0];
  const bid = org.id;
  const { data: mem } = await sb.from('board_members').select('user_id,role').eq('board_id', bid);
  const ids = (mem || []).map((m) => m.user_id);
  const { data: profs } = await sb.from('profiles').select('id,display_name').in('id', ids);
  const names = {};
  for (const p of profs || []) names[p.id] = p.display_name || '';
  const members = ids.map((id) => ({ id, UID: id.toUpperCase(), name: names[id] || 'Member ' + id.slice(0, 8) }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const pubRows = await filesLike(bid, 'p-%', 'path,data');
  const pubs = {};
  for (const r of pubRows) {
    const uid = r.path.slice(2, 38);
    (pubs[uid] = pubs[uid] || []).push(r.data);
  }
  const links = (await sideJSON(bid, 'OrgLinks.json')) || [];
  const okey = S.keys[bid];
  const alsoSB = el('input', { type: 'checkbox', checked: true });
  const input = el('input', { type: 'file', accept: '.xlsx' });
  const out = el('div');

  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    out.replaceChildren(note('Reading…'));
    let book;
    try { book = await readXLSX(await file.arrayBuffer()); } catch (e) { out.replaceChildren(note(e.message, 'warn')); return; }
    const sheet = book.sheets.find((s) => flightDataHeader(s.rows));
    if (!sheet) { out.replaceChildren(note('That isn\'t a CAFRS Flight Data export (Reports → Export Flight Data).', 'warn')); return; }
    const hd = flightDataHeader(sheet.rows);
    const col = hd.col;
    const ediCol = col.EDI_PI;
    const groups = new Map();
    for (const row of sheet.rows.slice(hd.row + 1)) {
      const last = row[col.LNAME]?.v || '';
      if (!last) continue;
      const first = row[col.FNAME]?.v || '';
      const fp = ediCol !== undefined ? await C.cafrsFingerprint(row[ediCol]?.v, okey) : null;
      const key = fp || nameKey(last, first);
      if (!groups.has(key)) groups.set(key, { fp, last, first, rank: row[col.RANK]?.v || '', rows: [] });
      groups.get(key).rows.push(row);
    }
    // Columns for each person's file: everything except the ID.
    const keep = sheet.rows[hd.row].map((_, i) => i).filter((i) => i !== ediCol && i !== col.EDI_FP);
    const pick = (r) => keep.map((i) => r[i] || { v: '', n: false });
    const people = [...groups.values()].sort((a, b) => a.last.localeCompare(b.last));
    const rowsUI = people.map((g) => {
      const linked = g.fp ? links.find((l) => l.fp === g.fp) : null;
      let uid = linked ? linked.uid.toLowerCase() : '';
      let how = linked ? 'Linked' : '';
      if (!uid) {
        const hits = members.filter((m) => nameMatches(m.name, g.last, g.first));
        if (hits.length === 1) { uid = hits[0].id; how = 'Check name'; }
      }
      const sel = el('select', {}, el('option', { value: '' }, 'Don\'t send'),
        members.map((m) => el('option', { value: m.id, selected: m.id === uid }, m.name + (pubs[m.UID] ? '' : ' (no app key yet)'))));
      const status = el('span', { class: how === 'Linked' ? 'ok' : 'note' }, how);
      return { g, sel, status, tr: el('tr', {}, el('td', {}, `${g.rank} ${g.last}, ${g.first}`.trim()), el('td', { class: 'num' }, g.rows.length), el('td', {}, sel), el('td', {}, status)) };
    });
    const send = el('button', { onclick: async () => {
      send.disabled = true;
      let sent = 0;
      const newLinks = [...links];
      for (const r of rowsUI) {
        const uid = r.sel.value;
        if (!uid) continue;
        const keys = pubs[uid.toUpperCase()] || [];
        if (!keys.length) { r.status.textContent = 'No app key – they need to open FlightBoard signed in'; continue; }
        try {
          const mine = { name: 'Flight Data', rows: [pick(sheet.rows[hd.row]), ...r.g.rows.map(pick)] };
          const clean = await scrub({ sheets: [mine] }, null);
          const bytes = await writeXLSX(clean.sheets);
          const contentKey = C.randomBytes(32);
          const to = {};
          for (const pub of keys) to[await C.fingerprint(C.unb64(pub))] = await C.wrap(contentKey, pub, bid);
          const box = await C.seal(`UnitFlights-${stamp()}.xlsx`, bytes, contentKey);
          const payload = JSON.stringify({ to, box, rows: r.g.rows.length, from: org.name });
          await put(bid, `u-${uid.toUpperCase()}-${C.hex(C.randomBytes(8))}`, C.b64(new TextEncoder().encode(payload)));
          r.status.textContent = 'Sent';
          r.status.className = 'ok';
          sent++;
          if (r.g.fp && !newLinks.some((l) => l.fp === r.g.fp && l.uid.toLowerCase() === uid)) {
            for (let i = newLinks.length - 1; i >= 0; i--) if (newLinks[i].fp === r.g.fp || newLinks[i].uid.toLowerCase() === uid) newLinks.splice(i, 1);
            newLinks.push({ fp: r.g.fp, uid, name: `${r.g.rank} ${r.g.last}, ${r.g.first}`.trim(), at: new Date().toISOString() });
          }
        } catch (e) { r.status.textContent = 'Failed: ' + (e.message || e); }
      }
      if (newLinks.length !== links.length || newLinks.some((l, i) => l !== links[i])) {
        await putSide(bid, 'OrgLinks.json', new TextEncoder().encode(JSON.stringify(newLinks)));
      }
      let sbNote = '';
      const p = personal();
      if (alsoSB.checked && p && S.keys[p.id]) {
        const clean = await scrub(book, okey);
        await putSide(p.id, `WebInbox-SB-${stamp()}-${file.name.replace(/[\/\\]/g, '_').replace(/\.xlsm$/i, '.xlsx')}`, await writeXLSX(clean.sheets));
        sbNote = ' The whole file (IDs as fingerprints) is waiting in your StandsBoard.';
      }
      done.textContent = `Sent to ${sent} member(s). They get "Unit sent n flights" in FlightBoard and review before anything is added.` + sbNote;
    } }, 'Send to members');
    const done = note('');
    out.replaceChildren(
      note(`${people.length} people · ${ediCol !== undefined ? 'matched by DoD ID fingerprint where linked' : 'no EDI_PI column – matched by name only'}. "Check name" = matched by name: confirm before sending.`),
      el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, ['Crewmember', 'Rows', 'Send to', ''].map((t) => el('th', {}, t)))),
        el('tbody', {}, rowsUI.map((r) => r.tr)))),
      el('label', { class: 'row' }, alsoSB, ' Also update my StandsBoard roster hours from this file'), send, done);
  };

  const cleanup = el('button', { class: 'secondary', onclick: async () => {
    const rows = await filesLike(bid, 'u-%', 'path,updated_at,updated_by');
    const old = rows.filter((r) => r.updated_by === S.uid && Date.now() - new Date(r.updated_at).getTime() > 30 * 86400000);
    for (const r of old) await del(bid, r.path);
    cleanup.textContent = `Removed ${old.length} sent file(s) older than 30 days`;
  } }, 'Remove my sent files older than 30 days');

  setMain(el('section', { class: 'card' }, el('h2', {}, 'Unit flights – ' + org.name),
    note('Upload the unit-wide Flight Data export. Each member gets only their own rows, encrypted to their own app – other members can\'t read them. The DoD ID is used here to match people (fingerprint) and never leaves this computer.'),
    note(`${links.length} member(s) linked · ${Object.keys(pubs).length} with an app key. Accepting a join request in StandsBoard links the roster match.`),
    el('div', { class: 'drop' }, 'Flight Data .xlsx: ', input), out, el('hr'), cleanup));
}

// ---- Join flier (note 278) ----

function qrSVG(text) {
  const q = window.qrcode(0, 'M');
  q.addData(text); q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `-2 -2 ${n + 4} ${n + 4}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  const bg = document.createElementNS(ns, 'rect');
  bg.setAttribute('x', -2); bg.setAttribute('y', -2); bg.setAttribute('width', n + 4); bg.setAttribute('height', n + 4); bg.setAttribute('fill', '#fff');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d); path.setAttribute('fill', '#000');
  svg.append(bg, path);
  return svg;
}

// Note 546: the org's own logo, on a white plate if it's dark; Board Suite's if it has none.
async function flierLogo(src) {
  const img = el('img', { class: 'fl-logo', src: src || 'flier-logo.png', alt: '' });
  try {
    await img.decode();
    if (src) {
      const c = document.createElement('canvas');
      c.width = c.height = 32;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0, 32, 32);
      const px = g.getImageData(0, 0, 32, 32).data;
      let light = 0, seen = 0;
      for (let i = 0; i < px.length; i += 4) { light += (0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]) * px[i + 3] / 255; seen += px[i + 3]; }
      if (seen && light / seen < 0.35) img.classList.add('plate');
    }
  } catch (_) { /* shown as is */ }
  return img;
}

async function viewFlier() {
  const admin = orgs().filter((o) => S.roles[o.id] === 'admin' && S.keys[o.id]);
  if (!admin.length) { setMain(note('Only org admins can print the join flier.')); return; }
  const pick = el('select', {}, admin.map((o) => el('option', { value: o.id }, o.name)));
  const out = el('div');
  const draw = async () => {
    const org = admin.find((o) => o.id === pick.value) || admin[0];
    out.replaceChildren(note('Loading…'));
    const { data: code, error } = await sb.rpc('get_join_code', { p_board: org.id });
    if (error) { out.replaceChildren(note('Couldn\'t load the join code: ' + error.message, 'warn')); return; }
    if (!code) { out.replaceChildren(note('Join code is off for ' + org.name + '. Turn it on in StandsBoard → Organization → Edit settings → Join code, then come back.', 'warn')); return; }
    const page = el('div', { class: 'flier' },
      el('div', { class: 'fl-head' }, await flierLogo(orgLogo(org.name)),
        el('div', {}, el('div', { class: 'fl-kick' }, 'Join our unit on StandsBoard'),
          el('h1', {}, org.name),
          el('p', { class: 'fl-sub' }, 'For FlightBoard and StandsBoard'))),
      el('div', { class: 'fl-qr' }, qrSVG('https://boardssuite.com/join?j=' + code)),
      el('div', { class: 'fl-codel' }, 'Or enter code'),
      el('div', { class: 'fl-code' }, code),
      el('ol', {},
        el('li', {}, 'No app yet? Scan with your camera to get it. Then sign in.'),
        el('li', {}, 'In ', el('b', {}, 'FlightBoard'), ', go to Profile, Account and org.', el('br'), 'In ', el('b', {}, 'StandsBoard'), ', go to Organization, Add org.'),
        el('li', {}, 'Tap ', el('b', {}, 'Scan join QR'), ' and point at this page, or type the code.'),
        el('li', {}, 'Check the org name and tap ', el('b', {}, 'Send request'), '. An admin approves it.')),
      el('div', { class: 'fl-foot' },
        el('span', { class: 'fl-apps' }, el('img', { src: '/img/flightboard-64.png', alt: '' }), el('img', { src: '/img/standsboard-64.png', alt: '' }), 'Board Suite · boardssuite.com'),
        el('span', {}, 'No DoD ID needed · Printed ' + fmtDate(new Date()))));
    out.replaceChildren(page);
  };
  pick.addEventListener('change', draw);
  const bar = el('div', { class: 'row fl-bar' },
    admin.length > 1 ? el('label', {}, 'Org ', pick) : null,
    el('button', { onclick: () => {
      const f = out.querySelector('.flier'); if (!f) return;
      const root = el('div', { id: 'print-root' }, f.cloneNode(true));
      document.body.append(root); document.body.classList.add('printing');
      const done = () => { root.remove(); document.body.classList.remove('printing'); window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done);
      setTimeout(() => { window.print(); setTimeout(done, 1000); }, 50);
    } }, 'Print / Save PDF'));
  setMain(el('section', { class: 'card fl-card' }, el('h2', {}, 'Join flier'),
    note('One page with your org\'s join QR. Anyone who scans it sends a join request you accept in StandsBoard.'), bar, out));
  await draw();
}

// ---- This browser ----

function browserCard() {
  const remove = el('button', { class: 'danger', onclick: async () => {
    if (!confirm('Remove this browser? It forgets its key; you\'d approve it again next time.')) return;
    for (const b of S.boards) {
      await del(b.id, `k-${S.UID}-${S.id.fp}`);
      await del(b.id, `w-${S.UID}-${S.id.fp}`);
    }
    await C.forgetIdentity(S.UID);
    await sb.auth.signOut();
  } }, 'Remove this browser and sign out');
  return el('section', { class: 'm-sec' }, mirror.head('This browser'), el('div', { class: 'm-card m-pad' },
    el('p', {}, 'Code: ', el('b', { class: 'mono' }, codeOf(S.id.fp))),
    el('ul', {}, S.boards.map((b) => el('li', {}, (b.kind === 'personal' ? 'Personal' : b.name) + ' – ' + (S.codeOrgs.has(b.id) ? 'needs two-factor: set it up in the app' : S.keys[b.id] ? 'approved' : 'waiting for approval')))),
    note('Signed in as ' + S.email + '. The key stays in this browser only. Use Remove on a shared or government computer when you\'re done.'),
    remove));
}

// ---- Pages drawn like the apps (Dec 22) ----

const madeLine = (snap, app) => [app === 'StandsBoard' ? rosterMenu(snap) : '', el('p', { class: 'm-made' }, `View only, from ${app} ${fmtDate(snap.made)} ${fmtTime(snap.made)}`)];
const pageHead = (title, made) => el('header', { class: 'm-head' }, el('h1', { class: 'm-title' }, title), made || '');

/** Title, controls that stay put, and content redrawn in place by S.paint. */
function mirrorPage(title, snap, app, controls, draw, wide) {
  const out = el('div');
  const paint = () => {
    const at = [...out.querySelectorAll('button')].indexOf(document.activeElement);
    out.replaceChildren(...[draw()].flat(3).filter(Boolean));
    if (at >= 0) { const b = out.querySelectorAll('button')[at]; if (b) b.focus({ preventScroll: true }); }
  };
  paint();
  S.paint = paint;
  setMain(el('section', { class: 'mirror' + (wide ? ' ' + wide : '') }, pageHead(title, madeLine(snap, app)), controls && controls.length ? el('div', { class: 'm-controls' }, controls) : '', out));
}

function askUpdate(title, snap, app) {
  setMain(el('section', { class: 'mirror' }, pageHead(title, madeLine(snap, app)),
    note(`Update ${app} on your phone and open it once – newer versions send this page to the dashboard.`)));
}

async function viewFBPage(title, key, older) {
  const snap = await fbSnap(title);
  if (!snap) return;
  if (!snap.pages || !snap.pages[key]) { if (older) await older(); else askUpdate(title, snap, 'FlightBoard'); return; }
  const shape = { status: I.status, recency: I.recency }[key] || ((b) => I.tidy(b));
  mirrorPage(title, snap, 'FlightBoard', null, () => mirror.blocks(shape(snap.pages[key]), { key }));
}

async function viewSBPage(title, key, older) {
  const snap = await sbSnap(title);
  if (!snap) return;
  if (!snap.pages || !snap.pages[key]) { if (older) await older(); else askUpdate(title, snap, 'StandsBoard'); return; }
  const name = I.caser(snap.people);
  const shape = key === 'progression' ? I.progression : I.tidy;
  mirrorPage(title, snap, 'StandsBoard', null, () => mirror.blocks(shape(snap.pages[key], name), { key }));
}

function searchBox(label, get, set) {
  const i = el('input', { type: 'search', placeholder: label, 'aria-label': label, value: get() || '' });
  i.oninput = () => { set(i.value); if (S.paint) S.paint(); };
  return i;
}
const has = (r, q) => !q || [r.t, ...(r.s || []).map((x) => x[0])].join(' ').toLowerCase().includes(q.trim().toLowerCase());
const CREW = [['', 'All crew'], ['rated', 'Rated (RCM)'], ['nrcm', 'NRCM']];

// MFD: weather, sun and moon, fuel check, stopwatch and notes need the phone; the site shows the clocks.
async function viewMFD() {
  const time = el('b', { class: 'm-clock' });
  const zulu = el('b', { class: 'm-clock' });
  const day = el('p', { class: 'm-foot in' });
  const p2 = (n) => String(n).padStart(2, '0');
  const tick = () => {
    const d = new Date();
    time.textContent = `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
    zulu.textContent = `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}:${p2(d.getUTCSeconds())}Z`;
    day.textContent = fmtDate(d);
  };
  tick();
  clearInterval(S.clock);
  S.clock = setInterval(() => { if (time.isConnected) tick(); else clearInterval(S.clock); }, 1000);
  setMain(el('section', { class: 'mirror' }, pageHead('MFD'),
    el('div', { class: 'm-card m-pad' }, el('div', { class: 'm-stats' }, el('div', { class: 'm-stat' }, el('span', {}, 'Local'), time), el('div', { class: 'm-stat' }, el('span', {}, 'Zulu'), zulu)), day),
    el('p', { class: 'm-foot' }, 'Weather, sun and moon, GPS tracking, fuel check, stopwatch and notes run live on your iPhone or iPad. Open FlightBoard for those.')));
}

// Flights and Simulators: date block, route, aircraft and mode chips. "Table" keeps the wide list with totals.
function logSeg(snap) {
  return mirror.seg([['list', 'List'], ['table', 'Table and totals']], ui.logTable ? 'table' : 'list', (k) => { ui.logTable = k === 'table'; renderApp(); });
}
async function viewFlights() {
  if (ui.logTable) return viewLog();
  const snap = await fbSnap('Flights and Simulators');
  if (!snap) return;
  const all = [...(snap.flights || []).map((f) => ({ d: f.d, f })), ...(snap.sims || []).map((s) => ({ d: s.d, s }))].sort((a, b) => b.d.localeCompare(a.d));
  const show = ui.logShow || 'all';
  const text = ({ f, s }) => (f ? [f.from, f.to, f.ac, f.tail, f.duty, f.seat, f.mission, f.lead, fmtDate(f.d)] : ['simulator', s.dev, fmtDate(s.d)]).filter(Boolean).join(' ').toLowerCase();
  const date = (d) => el('div', { class: 'm-date' }, el('b', {}, String(+d.slice(8, 10))), el('small', {}, ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(d + 'T12:00:00').getDay()]));
  const line = ({ d, f, s }) => {
    const title = s ? 'Simulator' + (s.dev ? ', ' + s.dev : '') : f.local ? 'Local' + (f.from ? ', ' + f.from : '') : [f.from, f.to].filter(Boolean).join(' → ') || f.ac;
    const sub = s ? '' : [[f.ac, f.tail].filter(Boolean).join(' '), f.duty, f.seat ? (SEAT_NAMES[f.seat] || f.seat).toLowerCase() + ' seat' : '', f.lead, MISSION_NAMES[f.mission] || f.mission].filter(Boolean).join(', ');
    const chips = s ? [s.nvd > 0 ? ['NVD ' + h1(s.nvd), 'text'] : null, s.wx > 0 ? ['Weather ' + h1(s.wx), 'text'] : null].filter(Boolean)
      : Object.entries(f.m || {}).map(([m, v]) => [(MODE_NAMES[m] ? MODE_NAMES[m][0].replace(' (WX)', '') : m) + ' ' + h1(v), 'text']);
    return el('div', { class: 'm-item' }, el('div', { class: 'm-row' }, date(d), el('div', { class: 'm-main' }, el('div', { class: 'm-t' }, title, f && f.mins ? mirror.tag(['Mins', 'accent']) : ''),
      sub ? el('div', { class: 'm-s c-dim' }, sub) : '', el('div', { class: 'm-tags' }, chips.map(mirror.tag))), el('div', { class: 'm-right' }, el('b', {}, h1(f ? f.hrs : s.hrs)))));
  };
  mirrorPage('Flights', snap, 'FlightBoard', [logSeg(snap), mirror.seg([['all', 'All'], ['flights', 'Flights'], ['sims', 'Simulator']], show, (v) => { ui.logShow = v; renderApp(); }),
    searchBox('Search flights', () => ui.logQ, (v) => { ui.logQ = v; ui.logAll = false; })], () => {
    const words = (ui.logQ || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    const list = all.filter((x) => (show === 'all' || (show === 'sims') === !!x.s) && words.every((w) => text(x).includes(w)));
    const shown = ui.logAll ? list : list.slice(0, 100);
    const months = new Map();
    for (const x of list) { const k = x.d.slice(0, 7); months.set(k, (months.get(k) || 0) + (x.f || x.s).hrs); }
    const groups = [];
    for (const x of shown) { const k = x.d.slice(0, 7); if (!groups.length || groups[groups.length - 1][0] !== k) groups.push([k, []]); groups[groups.length - 1][1].push(x); }
    return [ui.logQ ? el('p', { class: 'm-foot' }, `${list.length} found, ${h1(list.reduce((t, x) => t + (x.f || x.s).hrs, 0))} h`) : '',
      groups.length ? groups.map(([k, xs]) => el('section', { class: 'm-sec' }, mirror.head(`${FULL_MON[+k.slice(5) - 1]} ${k.slice(0, 4)}`, h1(months.get(k)) + ' h'), el('div', { class: 'm-card' }, xs.map(line))))
        : el('div', { class: 'm-card' }, el('div', { class: 'm-empty' }, 'Nothing matches.')),
      list.length > shown.length ? el('button', { class: 'm-more alone', onclick: () => { ui.logAll = true; S.paint(); } }, `Show all ${list.length}`) : ''];
  });
}

// Calendar: flight and sim hours by day, NVG dot, scheduled, not logged, currency run-out. Duty days stay on the phone.
async function viewCalendar() {
  const snap = await fbSnap('Calendar');
  if (!snap) return;
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = iso(new Date());
  const info = {};
  const at = (d) => (info[d] = info[d] || { hrs: 0, items: [] });
  for (const f of snap.flights || []) { const x = at(f.d); x.hrs += f.hrs; x.n = (x.n || 0) + 1; x.air = (x.air || 0) + f.hrs; const v = ((f.m || {}).NG || 0) + ((f.m || {}).NS || 0); x.nvd = (x.nvd || 0) + v; x.items.push([[f.from, f.to].filter(Boolean).join(' → ') || f.ac, [f.ac, f.tail, f.duty].filter(Boolean).join(' · '), f.hrs]); }
  for (const s of snap.sims || []) { const x = at(s.d); x.hrs += s.hrs; x.sim = (x.sim || 0) + s.hrs; x.items.push(['Simulator', s.dev, s.hrs]); }
  for (const s of snap.sched || []) if (!s.logged) { const x = at(s.d); x[s.d >= today ? 'sched' : 'missed'] = (x[s.d >= today ? 'sched' : 'missed'] || 0) + 1; x.items.push([s.d >= today ? 'Scheduled flight' : 'Scheduled, not logged', '', 0]); }
  for (const r of snap.recency || []) if (r.due) { const x = at(r.due); x.exp = true; x.items.push([r.t + ' runs out', '', 0]); }
  mirrorPage('Calendar', snap, 'FlightBoard', null, () => {
    const now = new Date();
    const m = new Date(now.getFullYear(), now.getMonth() + (ui.calM || 0), 1);
    const sel = ui.calD || today;
    const FULL = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const cells = Array.from({ length: m.getDay() }, () => el('div'));
    const sum = { n: 0, air: 0, nvd: 0, sim: 0, sched: 0 };
    for (const d = new Date(m); d.getMonth() === m.getMonth(); d.setDate(d.getDate() + 1)) {
      const k = iso(d);
      const x = info[k] || { hrs: 0, items: [] };
      for (const s of Object.keys(sum)) sum[s] += x[s] || 0;
      const say = [fmtDate(k), x.hrs ? h1(x.hrs) + ' hours' : '', x.nvd ? 'NVG' : '', x.sched ? 'scheduled' : '', x.missed ? 'not logged' : '', x.exp ? 'currency runs out' : ''].filter(Boolean).join(', ');
      cells.push(el('button', { class: 'm-day' + (k === sel ? ' sel' : '') + (k === today ? ' today' : '') + (x.exp ? ' exp' : ''), 'aria-label': say, 'aria-pressed': String(k === sel), onclick: () => { ui.calD = k; S.paint(); } },
        el('span', {}, String(d.getDate())), x.hrs ? el('b', {}, h1(x.hrs)) : '', el('i', {}, x.nvd ? el('u', { class: 'c-accent' }) : '', x.sched ? el('u', { class: 'c-blue' }) : '', x.missed ? el('u', { class: 'c-amber' }) : '')));
    }
    const step = (n, t, l) => el('button', { class: 'm-step', 'aria-label': l, onclick: () => { ui.calM = (ui.calM || 0) + n; S.paint(); } }, t);
    const items = (info[sel] || { items: [] }).items;
    return [el('div', { class: 'm-cal' }, el('div', { class: 'm-calh' }, step(-1, '‹', 'Previous month'), el('b', { 'aria-live': 'polite' }, `${FULL[m.getMonth()]} ${m.getFullYear()}`), step(1, '›', 'Next month')),
      el('div', { class: 'm-days' }, ['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((t) => el('small', {}, t)), cells)),
    mirror.tiles([['Flights', String(sum.n), 'text'], ['Aircraft hours', h1(sum.air), 'text'], ['NVD', h1(sum.nvd), 'text'], ['Simulator', h1(sum.sim), 'text'], ['Scheduled', String(sum.sched), 'text']]),
    el('p', { class: 'm-foot m-key' }, el('u', { class: 'c-accent' }), 'NVG / NVS flown ', el('u', { class: 'c-blue' }), 'Scheduled ', el('u', { class: 'c-amber' }), 'Not logged ', el('u', { class: 'c-red ringed' }), 'Currency runs out'),
    mirror.head(fmtDate(sel)),
    el('div', { class: 'm-card' }, items.length ? items.map(([t, u, h]) => mirror.row({ t, c: 'text', s: u ? [[u, 'dim']] : null, r: h ? [h1(h), 'text'] : null })) : el('div', { class: 'm-empty' }, 'Nothing on this day.')),
    el('p', { class: 'm-foot' }, 'Your duty days stay on your iPhone and aren\'t shown here.')];
  });
}

async function viewProfile(app) {
  const p = needPersonal();
  if (!p) return;
  const snap = app === 'FB' ? await snapFile('WebDash-FB.json') : await sbCopy();
  const list = snap && snap.pages && snap.pages.profile;
  S.paint = null;
  setMain(el('section', { class: 'mirror' }, pageHead(app === 'FB' ? 'Profile' : 'Profile and Settings', snap ? madeLine(snap, app === 'FB' ? 'FlightBoard' : 'StandsBoard') : ''),
    app === 'FB' ? el('div', { class: 'm-controls' }, mirror.select('Look', [['green', 'Green phosphor'], ['white', 'White phosphor'], ['classic', 'Classic']], localStorage.getItem('fbLook') || 'white',
      (v) => { localStorage.setItem('fbLook', v); document.body.dataset.look = v; viewProfile('FB'); })) : '',
    list ? mirror.blocks(I.tidy(list)) : '', browserCard()));
}

// Planner: the app's filter (what to show, which crew) works on the lines it sent.
const PLAN = { all: ['Everything', /./], overdue: ['Overdue only', /WINDOW CLOSES|SHORT |OVERDUE/], apart: ['APART windows', /WINDOW CLOSES|IN WINDOW|APART OPENS/], closeout: ['Closeouts', /CLOSEOUT/], nn: ['No-Notice', /NO-NOTICE/],
  rr: ['Records review', /RECORDS REVIEW/], semi: ['Sign 1st period', /SIGN 1ST PERIOD/], short: ['Short hours', /SHORT /], cdr: ['RL designation', /RL DESIGNATION/] };
async function viewPlanner() {
  const snap = await sbSnap('Planner');
  if (!snap) return;
  if (!snap.pages) return viewUnit();
  const show = ui.plan || 'all';
  const crew = ui.planCrew || '';
  const name = I.caser(snap.people);
  const list = I.planner(snap.pages.planner, snap.people, name);
  mirrorPage('Planner', snap, 'StandsBoard', [mirror.select('Show', Object.entries(PLAN).map(([k, v]) => [k, v[0]]), show, (v) => { ui.plan = v; renderApp(); }),
    mirror.select('Crew', CREW, crew, (v) => { ui.planCrew = v; renderApp(); }), searchBox('Name', () => ui.planQ, (v) => { ui.planQ = v; })], () => {
    const q = ui.planQ || '';
    const re = PLAN[show][1];
    const keep = (r) => (!r.crew || ((!crew || r.crew === crew) && (show === 'all' || [r.raw || r.t, ...(r.s || []).map((x) => x[0])].some((t) => re.test(t.toUpperCase()))))) && (!q || r.t.toLowerCase().includes(q.trim().toLowerCase()));
    const mark = (r) => r.who + '|' + (r.crew || '');
    const left = mirror.blocks(list, { key: 'plan', keep, filtering: show !== 'all' || !!crew || !!q, row: (r) => (r.who ? { page: true, picked: ui.person === mark(r), onclick: () => { ui.person = mark(r); S.paint(); showPane(); } } : {}) });
    const [who, kind] = (ui.person || '').split('|');
    const found = who ? (snap.people || []).filter((p) => I.shortName(p.name) === who) : [];
    const pane = !who ? el('p', { class: 'm-pick' }, 'Pick someone on the left to see what they have open.')
      : found.length === 1 ? personPage(found[0], name) : note(found.length ? `More than one person is listed as ${name(who)}. Open them from the Roster.` : 'Nothing more on file for this person.');
    return el('div', { class: 'm-split2' + (who ? ' has' : '') }, left, el('aside', { class: 'm-pane', 'aria-label': 'Person' }, who ? backBtn('Planner') : '', pane));
  }, 'split');
}
/** Phones show the person instead of the list, so start at the top; on a computer the pane sits beside it. */
function showPane() { const p = $('.m-pane'); if (!p) return; p.scrollTop = 0; if (getComputedStyle(p).position !== 'sticky') window.scrollTo(0, 0); }
const backBtn = (t) => el('button', { class: 'm-back', onclick: () => { ui.person = ''; S.paint(); } }, '‹ ' + t);

/** One person, like the app's person page: what's left in the window, currency, then every requirement. Dates and status only. */
function personPage(x, name) {
  const noon = (d) => new Date(d + 'T12:00:00');
  const out = [];
  const all = x.all || [];
  const apart = all.filter((i) => i.g === 'APART');
  const annual = all.filter((i) => i.g !== 'APART');
  const open = apart.filter((i) => i.lvl === 'due' || i.lvl === 'overdue');
  const p = x.prog || {};
  if (p.on && p.phaseStart && p.rl3By) {
    const of = Math.max(1, Math.round((noon(p.rl3By) - noon(p.phaseStart)) / 86400000));
    const n = -I.daysTo(noon(p.phaseStart)) + 1;
    out.push({ k: 'big', c: n > of ? 'red' : 'amber', t: `RL${p.rl} to RL${p.rl - 1}`, v: String(n), u: `of ${of} days`, foot: `Due ${fmtDate(p.rl3By)}.` });
  } else if (open.length) {
    const n = I.daysTo(noon(open[0].due));
    out.push({ k: 'big', c: n <= 14 ? 'red' : 'amber', t: `APART window ${n < 0 ? 'closed' : 'closes'} ${fmtDate(open[0].due)}`, v: String(open.length), u: open.length === 1 ? 'item left' : 'items left', foot: open.map((i) => i.t).join(', ') + '.' });
  }
  const top = [];
  if (x.dnif) top.push({ t: 'DNIF', c: 'amber' });
  if (x.short) top.push({ t: 'Short on hours', c: 'text', s: [[I.plain(x.short), 'amber']] });
  if (x.overMissing && x.overMissing.length) top.push({ t: 'Not done last ATP year', c: 'text', s: [[x.overMissing.join(', '), 'red']] });
  if (x.nn && x.nn.start) top.push({ t: 'No-notice window', c: 'text', s: [[`${fmtDate(x.nn.start)} to ${fmtDate(x.nn.end)}`, 'dim']], r: x.nn.missed ? ['Missed', 'red'] : null });
  if (x.rr) top.push({ t: 'Records review', c: 'text', s: [[`${fmtDate(x.rr.start)} to ${fmtDate(x.rr.end)}`, 'dim']], r: x.rr.done ? ['Done', 'green'] : null });
  if (x.cl != null) top.push({ t: 'Closeout checklist', c: 'text', r: x.cl ? ['Done', 'green'] : ['Open', 'amber'] });
  if (top.length) out.push({ k: 'sec', t: '', rows: top });
  if ((x.cur || []).length) out.push({ k: 'sec', t: 'Currency', rows: x.cur.map((c) => {
    const t = c.t.replace(' Currency', '');
    if (!c.due) return { t, c: 'text', r: ['None on file', 'red'] };
    const n = I.daysTo(noon(c.due));
    const span = c.last ? Math.max(1, Math.round((noon(c.due) - noon(c.last)) / 86400000)) : 60;
    const col = n < 0 ? 'red' : n <= 15 ? 'amber' : 'green';
    return { t, c: 'text', r: [n < 0 ? 'Not current' : I.days(n), col], bar: [Math.max(0, Math.min(1, n / span)), col], s: [[`${n < 0 ? 'Ran out' : 'Good through'} ${fmtDate(c.due)}`, 'dim']] };
  }) });
  const line = (i) => { const lvl = shownLvl(i); const done = lvl === 'done'; return { t: i.t, c: 'text', check: done ? 'green' : 'open', s: [[done ? 'Done ' + fmtDate(i.last) : (i.due ? 'Due by ' + fmtDate(i.due) : '') + (i.last ? ', last ' + fmtDate(i.last) : ''), lvl === 'overdue' ? 'red' : 'dim']] }; };
  for (const [t, xs] of [['APART items', apart], ['Annual items', annual]]) if (xs.length) out.push({ k: 'sec', t, n: `${xs.filter((i) => shownLvl(i) === 'done').length} of ${xs.length}`, rows: xs.map(line) });
  if (!all.length) out.push({ k: 'note', t: 'No requirements yet. Set a birth month in the app.', c: 'dim' });
  const who = [x.rank, name(I.shortName(x.name))].filter(Boolean).join(' ');
  const sub = [x.ac, (x.duties || []).join(' '), 'RL' + x.rl, x.bm ? 'born in ' + FULL_MON[x.bm - 1] : ''].filter(Boolean).join(', ');
  return el('div', { class: 'm-person' }, el('h2', {}, who), el('p', { class: 'm-made' }, sub), mirror.blocks(out, { key: 'person' }));
}

async function viewNoNotice() {
  const snap = await sbSnap('No-Notice Evaluations');
  if (!snap) return;
  if (!snap.pages) return viewSBNN();
  mirrorPage('No-Notice Evaluations', snap, 'StandsBoard', null, () => mirror.blocks(I.noNotice(snap.pages.nonotice, I.caser(snap.people)), { key: 'nn', keep: (r) => !r.type || !ui.nnType || r.type === ui.nnType }));
}

async function viewCurrency() {
  const snap = await sbSnap('Currency');
  if (!snap) return;
  if (!snap.pages) return viewSBCur();
  mirrorPage('Currency', snap, 'StandsBoard', [searchBox('Name', () => ui.curQ, (v) => { ui.curQ = v; })], () => mirror.blocks(I.currency(snap.pages.currency, I.caser(snap.people)), { key: 'cur', keep: (r) => has(r, ui.curQ), filtering: !!ui.curQ }));
}

// ---- Unfinished gradeslips (note 587): the ones you started, edited here and saved back for the app ----

/** False = stay: there is typing that isn't saved. */
function leaveSlip() {
  const e = ui.slip;
  if (e && e.dirty && !confirm('Leave without saving? What you typed in this gradeslip is lost.')) return false;
  ui.slip = null;
  if (e) stopWatch(e);
  return true;
}
window.addEventListener('beforeunload', (e) => { if (ui.slip && ui.slip.dirty) e.preventDefault(); });

async function loadSlips(fresh) {
  if (S.cache.slips && !fresh) return S.cache.slips;
  const uid = S.uid;
  const out = [];
  for (const f of await sideFiles(personal().id, 'SlipDraft-')) { try { out.push(Slip.openSlip(f)); } catch (_) { /* not readable */ } }
  out.sort((a, b) => b.orig.saved - a.orig.saved);
  if (uid === S.uid) S.cache.slips = out;
  return out;
}

// Note 588: tells the org's other IPs this gradeslip is open here, and shows when one of them has it open.
const slipOrg = (e) => orgs().find((o) => o.id.toUpperCase() === String(e.orig.org || '').toUpperCase() && S.keys[o.id]);
async function watchSlip(e) {
  const o = slipOrg(e);
  if (!o || e.watch) return;
  const key = S.keys[o.id], uid = S.UID;
  let n = 0;
  const tick = async () => {
    if (ui.slip !== e || S.UID !== uid) { clearInterval(e.watch); return; }
    try { if (n++ % 3 === 0) await (e.posting = putSide(o.id, Slip.openFile(uid), new TextEncoder().encode(JSON.stringify(Slip.openNote(uid, S.me || e.orig.ownerName, e.orig.id))))); } catch (_) { n = 0; /* offline, or this org doesn't take files from me */ }
    try {
      const { data, error } = await sb.from('board_members').select('user_id').eq('board_id', o.id);
      if (error) throw error;
      const who = new Map();
      for (const m of data || []) if (m.user_id !== S.uid) who.set(await C.remotePath('x-', Slip.openFile(m.user_id), key), m.user_id);
      const notes = [];
      for (const r of await bodies(o.id, [...who.keys()])) {
        const u = who.get(r.path);
        if (r.updated_by !== u) continue;
        try { const x = JSON.parse(new TextDecoder().decode((await C.open(r.data, key)).data)); if (x.by === u.toUpperCase()) notes.push(x); } catch (_) { /* not readable */ }
      }
      e.others = Slip.othersOpen(notes, uid, e.orig.id);
      if (ui.slip === e && e.showOpen) e.showOpen();
    } catch (_) { /* offline: keep what's shown */ }
  };
  e.watch = setInterval(tick, 15000);
  tick();
}
async function stopWatch(e) {
  clearInterval(e.watch);
  const o = slipOrg(e);
  if (!o || !e.watch) return;
  const key = S.keys[o.id], name = Slip.openFile(S.UID);
  try { await e.posting; } catch (_) { /* never sent */ }
  if (!ui.slip) await del(o.id, await C.remotePath('x-', name, key));
}

const slipTime = (d) => `${fmtDate(d)} ${fmtTime(d)}`;

function slipList(list, q) {
  const rows = list.map((x) => ({ x, t: Slip.nameOf(x.orig), s: [[`${Slip.titleOf(x.orig)}, saved ${slipTime(Slip.savedAt(x.orig))}`, 'dim']], r: ['Edit', 'accent'] })).filter((r) => has(r, q));
  return rows.length ? mirror.blocks([{ k: 'sec', t: 'Not finished', rows, count: true }], { key: 'mydrafts', row: (r) => ({ page: true, onclick: async () => {
    ui.slip = Slip.openSlip({ path: r.x.path, name: r.x.name, data: new TextEncoder().encode(JSON.stringify(r.x.orig)) });
    drawSlip(); window.scrollTo(0, 0);
    watchSlip(ui.slip);
    // The list can be a few minutes old: start from the newest copy.
    const e = ui.slip;
    const now = await slipNow(e).catch(() => undefined);
    if (ui.slip !== e || e.dirty || now === undefined) return;
    if (!now) { e.gone = e.bad = true; e.msg = 'Already logged or deleted'; } else if (Slip.revOf(now) !== Slip.revOf(e.orig)) { e.orig = now; e.draft = structuredClone(now); }
    if (!e.dirty) drawSlip();
  } }) }) : '';
}

/** The copy on the server now; null = logged or deleted. */
async function slipNow(e) {
  const b = personal().id;
  const [r] = await bodies(b, [e.path]);
  if (!r) return null;
  return JSON.parse(new TextDecoder().decode((await C.open(r.data, S.keys[b])).data));
}

function drawSlip() {
  const e = ui.slip;
  if (!e) return;
  const y = window.scrollY;
  S.paint = drawSlip;
  setMain(Slip.slipEditor(e, { el, mirror, fmt: slipTime, redraw: drawSlip, save: saveSlip,
    back: () => { if (leaveSlip()) renderApp(); },
    reload: () => { e.orig = e.ask; e.draft = structuredClone(e.ask); e.ask = null; e.dirty = e.bad = false; e.msg = ''; drawSlip(); } }));
  window.scrollTo(0, y);
}

async function saveSlip(over) {
  const e = ui.slip;
  if (!e || e.busy || e.gone) return;
  const b = personal().id;
  e.busy = true; e.ask = null; e.msg = ''; e.bad = false;
  $('#main').inert = true;   // nothing typed can be missed while it saves
  drawSlip();
  try {
    const now = await slipNow(e);
    if (!now) { e.gone = e.bad = true; e.msg = 'Already logged or deleted in the app, so it wasn\'t saved. Copy your text if you need it.'; return; }
    if (Slip.revOf(now) !== Slip.revOf(over || e.orig)) { e.ask = now; e.msg = 'Not saved'; e.bad = true; return; }
    if (now.web) e.draft.web = now.web;
    const next = Slip.nextVersion(e.draft, e.orig, S.UID, over);
    await putSide(b, e.name, new TextEncoder().encode(JSON.stringify(next)));
    e.orig = next; e.draft = structuredClone(next); e.dirty = false;
    delete S.cache.slips;
  } catch (x) { e.msg = 'Couldn\'t save: ' + (x.message || x); e.bad = true; } finally { e.busy = false; $('#main').inert = false; if (ui.slip === e) drawSlip(); }
}

async function viewSlips() {
  if (ui.slip) return drawSlip();
  const snap = await sbSnap('Gradeslips');
  if (!snap) return;
  let list = [];
  try { list = await loadSlips(!S.quiet); } catch (_) { /* the rest of the page still shows */ }
  if (S.tab !== 'sb-slips' || ui.slip) return;
  if (!snap.pages) return viewSBSlips();
  const mine = ui.slips || 'mine';
  mirrorPage('Gradeslips', snap, 'StandsBoard', [mirror.seg([['mine', 'Mine'], ['all', 'All IPs']], mine, (k) => { ui.slips = k; renderApp(); }),
    searchBox('Crewmember or evaluation', () => ui.slipQ, (v) => { ui.slipQ = v; })], () => [slipList(list, ui.slipQ), mirror.blocks(I.slips(snap.pages.slips, I.caser(snap.people)),
    { key: 'slips', filtering: true, keep: (r) => (mine === 'all' || r.mine) && has(r, ui.slipQ) })]);
}

// Roster: tap a name for every requirement (dates and status only).
async function viewRoster() {
  const snap = await sbSnap('Roster');
  if (!snap) return;
  if (!snap.pages) return viewSBRoster();
  const same = {};
  const whole = !!snap.pages.rosterAll;   // someone on it isn't in the working set
  const every = whole && !!ui.rosAll;
  const known = every ? [...(snap.people || []), ...(snap.others || [])] : snap.people || [];
  for (const x of known) (same[x.name] = same[x.name] || []).push(x);
  const one = (n) => (same[n] && same[n].length === 1 ? same[n][0] : null);
  const name = I.caser(known);
  const list = I.roster(every ? snap.pages.rosterAll : snap.pages.roster, one, name);
  const off = new Set(every ? (snap.others || []).map((x) => x.name) : []);
  if (every) for (const b of list) if (b.k === 'sec') b.rows = b.rows.map((r) => (off.has(r.person) ? { ...r, c: 'dim' } : r));
  const rows = list.flatMap((b) => (b.k === 'sec' ? b.rows : [])).filter((r) => !ui.rosCrew || r.crew === ui.rosCrew);
  const show = ui.rosF || 'all';
  mirrorPage('Roster', snap, 'StandsBoard', [searchBox('Search name or duty', () => ui.rosQ, (v) => { ui.rosQ = v; }),
    ...(whole ? [mirror.seg([['set', `Working set ${snap.people.length}`], ['all', `ATP rosters ${snap.count}`]], every ? 'all' : 'set', (v) => { ui.rosAll = v === 'all'; ui.person = ''; renderApp(); })] : []),
    mirror.seg([['all', `Everyone ${rows.length}`], ['act', `Needs action ${rows.filter((r) => r.act).length}`]], show, (v) => { ui.rosF = v; renderApp(); }),
    mirror.select('Crew', CREW, ui.rosCrew || '', (v) => { ui.rosCrew = v; renderApp(); })], () => {
    const p = ui.person && one(ui.person);
    if (p) return el('div', { class: 'm-solo' }, backBtn('Roster'), personPage(p, name));
    return mirror.blocks(list, { key: 'ros', filtering: false,
      keep: (r) => (!ui.rosCrew || r.crew === ui.rosCrew) && (show === 'all' || r.act) && has(r, ui.rosQ),
      row: (r) => (one(r.person) ? { page: true, onclick: () => { ui.person = r.person; S.paint(); window.scrollTo(0, 0); } } : {}) });
  });
}

async function viewQualsSB() {
  const snap = await sbSnap('Qualifications');
  if (!snap) return;
  if (!snap.pages) return viewSBQuals();
  const { defs, rows } = snap.pages.quals;
  const mode = ui.qMode || 'by';
  const pick = defs.some((d) => d[0] === (ui.qPick || 'NVG')) ? ui.qPick || 'NVG' : 'ALL';
  const hasIt = ui.qHas !== 'no';
  const label = Object.fromEntries(defs);
  const name = I.caser(snap.people);
  const people = rows.filter((r) => !ui.qCrew || r.crew === ui.qCrew);
  const controls = [mirror.seg([['by', 'By qual'], ['matrix', 'Matrix']], mode, (k) => { ui.qMode = k; renderApp(); }), mirror.select('Crew', [['', 'RCM and NRCM'], ['rated', 'RCM'], ['nrcm', 'NRCM']], ui.qCrew || '', (v) => { ui.qCrew = v; renderApp(); })];
  if (mode === 'by') {
    controls.push(mirror.select('Qualification', [['ALL', 'All'], ...defs], pick, (v) => { ui.qPick = v; renderApp(); }));
    if (pick !== 'ALL') controls.push(mirror.seg([['yes', 'Has it'], ['no', 'Doesn\'t have it']], hasIt ? 'yes' : 'no', (k) => { ui.qHas = k; renderApp(); }));
  }
  mirrorPage('Qualifications', snap, 'StandsBoard', controls, () => {
    if (mode === 'matrix') return mirror.grid({ name: 'Matrix', cols: ['Crewmember', ...defs.map((d) => d[1])], rows: people.map((r) => [[name(r.n), 'text'], ...defs.map(([k]) => (r.h[k] ? ['✓', r.h[k][0]] : [r.a.includes(k) ? '·' : '', 'dim']))]) });
    const list = pick === 'ALL' ? people : people.filter((r) => !!r.h[pick] === hasIt && (r.h[pick] || r.a.includes(pick)));
    const head = pick === 'ALL' ? 'All qualifications' : `${label[pick]}, ${hasIt ? 'has it' : 'doesn\'t have it'}`;
    return mirror.blocks([{ k: 'sec', t: head, n: `${list.length} of ${people.length}`, empty: 'No one.', rows: list.map((r) => ({ t: name(r.n), c: 'text',
      g: Object.entries(r.h).sort((a, b) => (b[0] === pick) - (a[0] === pick)).map(([k, [c, thru]]) => [label[k] + (c !== 'dim' && thru ? ', thru ' + I.plain(thru) : c === 'dim' ? ', expired' : ''), c === 'dim' ? 'dim' : k === pick ? 'amber' : 'text']) })) }]);
  });
}

// Unit logo (StandsBoard "SBOrgLogo.png" side file on the org board; only an org admin's copy counts, like the apps).
const orgLogos = {};
function orgLogo(name) {
  const b = orgs().find((o) => o.name === name && S.keys[o.id]);
  if (!b) return null;
  if (b.id in orgLogos) return orgLogos[b.id];
  orgLogos[b.id] = null;
  (async () => {
    try {
      const key = S.keys[b.id];
      const path = await C.remotePath('x-', 'SBOrgLogo.png', key);
      const row = (await bodies(b.id, [path]))[0];
      if (!row || !row.data) return;
      const { data: mem } = await sb.from('board_members').select('user_id,role').eq('board_id', b.id);
      if (!(mem || []).some((m) => m.role === 'admin' && m.user_id === row.updated_by)) return;
      const f = await C.open(row.data, key);
      if (!f.data || !f.data.length) return;
      orgLogos[b.id] = 'data:image/png;base64,' + C.b64(f.data);
      if (S.paint) S.paint(); else renderApp();
    } catch (_) { /* no logo */ }
  })();
  return null;
}

// Org: a tile per unit, then its four pages.
const ORG_TABS = [['summary', 'Unit Summary'], ['grid', 'Currency & Training'], ['acm', 'ACM Summary'], ['ready', 'Readiness']];
// Unit names stay as typed; only the count moves to the right of the heading.
const orgSecs = (list) => list.map((b) => { const m = b.k === 'sec' && /^(.*) · (\d+)$/.exec(b.t); return m ? { ...b, t: m[1], n: m[2] } : b; });
async function viewOrg() {
  const snap = await sbSnap('Org');
  if (!snap) return;
  if (!snap.pages || !snap.pages.orgs) return askUpdate('Org', snap, 'StandsBoard');
  const list = snap.pages.orgs;
  const org = list.find((o) => o.name === ui.org);
  if (!org) {
    return mirrorPage('Units', snap, 'StandsBoard', null, () => (list.length ? el('div', { class: 'm-orgs' }, list.map((o) => el('button', { class: 'm-card m-org', onclick: () => { ui.org = o.name; ui.orgTab = 'summary'; window.scrollTo(0, 0); renderApp(); } },
      orgLogo(o.name) ? el('img', { class: 'm-logo', src: orgLogo(o.name), alt: '' }) : icon('org'), el('b', {}, o.name), el('span', { class: 'm-k' }, o.level)))) : note('Join or create an org in StandsBoard to see it here.')));
  }
  const tab = ui.orgTab || 'summary';
  // Battalions and above send Manning in place of Readiness (StandsBoard 2.1.0 build 464 and later).
  const staffed = !!(org.manning && org.manning.length);
  const tabs = staffed ? ORG_TABS.map((t) => (t[0] === 'ready' ? ['ready', 'Manning'] : t)) : ORG_TABS;
  const controls = [el('button', { class: 'm-back', onclick: () => { ui.org = ''; renderApp(); } }, '‹ Units'), mirror.seg(tabs, tab, (k) => { ui.orgTab = k; renderApp(); })];
  if (tab === 'acm') controls.push(searchBox('Aircrew member', () => ui.acmQ, (v) => { ui.acmQ = v; }));
  mirrorPage(org.name, snap, 'StandsBoard', controls, () => {
    if (tab === 'grid') return [el('p', { class: 'm-foot' }, 'Red is overdue. Amber is open or due within 14 days. N/A is not required, and a dash is not due yet. People in progression or DNIF aren\'t tracked.'), ...org.grid.map(mirror.grid)];
    if (tab === 'ready' && staffed) return mirror.blocks(orgSecs(org.manning), { key: 'manning' });
    if (tab === 'ready') return org.ready.length ? org.ready.map(readyUnit) : note('No aircraft on the board yet.');
    if (tab === 'acm') {
      const open = (r) => {
        const g = org.grid.find((u) => u.rows.some((x) => x[0][0] === r.t));
        const row = g && g.rows.find((x) => x[0][0] === r.t);
        return row ? el('div', { class: 'm-detail' }, row.slice(1).map(([t, c], i) => mirror.row({ t: g.cols[i + 1], c: 'text', r: [t, c] }))) : null;
      };
      return mirror.blocks(orgSecs(org.acm), { key: 'acm', keep: (r) => has(r, ui.acmQ), filtering: !!ui.acmQ, row: (r) => ({ onclick: () => { ui.acmOpen = ui.acmOpen === r.t ? '' : r.t; S.paint(); }, body: ui.acmOpen === r.t ? open(r) : null }) });
    }
    const logo = orgLogo(org.name);
    return [logo ? el('img', { class: 'm-logo m-logo-big', src: logo, alt: org.name + ' logo' }) : null, ...[mirror.blocks(orgSecs(org.summary), { key: 'sum' })].flat()];
  }, tab === 'grid' || (tab === 'ready' && !staffed) ? 'wide' : '');
}



// ---- StandsBoard tabs (2.0.14): read-only copies of each app tab from WebDash-SB.json ----

async function sbSnap(title) {
  const p = needPersonal();
  if (!p) return null;
  const snap = await sbCopy();
  if (!snap) {
    setMain(el('section', { class: 'mirror' }, pageHead(title), el('div', { class: 'card' },
      note('Nothing here yet. Open StandsBoard (signed in) after approving this browser – it sends a read-only copy.'))));
    return null;
  }
  if (snap.currencyOn === false && !S.sbCurOff) { S.sbCurOff = true; }
  return snap;
}
function sbCard(title, snap, ...kids) {
  setMain(el('section', { class: 'mirror wide' }, pageHead(title, madeLine(snap, 'StandsBoard')), el('div', { class: 'card' }, ...kids)));
}
function sbOld(title, snap, key) {
  if (snap.people && snap.people.length && snap.people[0][key] === undefined) {
    sbCard(title, snap, note('Update StandsBoard on your phone and open it once – newer versions send this tab to the dashboard.'));
    return true;
  }
  return false;
}
const sbName = (x) => [x.rank, x.name].filter(Boolean).join(' ');
const dd = (d) => (d ? fmtDate(d) : '');
function sbTable(heads, rows) {
  return el('div', { class: 'scroll' }, el('table', {}, el('thead', {}, el('tr', {}, heads.map((t) => el('th', {}, t)))),
    el('tbody', {}, rows)));
}
function sbSearch(onInput) {
  const i = el('input', { type: 'search', placeholder: 'Name' });
  i.oninput = onInput;
  return i;
}
const LVL_TEXT = { overdue: 'Overdue', due: 'Due', upcoming: 'Upcoming', done: 'Done', unknown: '' };
// Completed = done this window, or done before and not due again yet (upcoming with a last date).
function shownLvl(i) { return i.lvl === 'done' || (i.lvl === 'upcoming' && i.last) ? 'done' : i.lvl; }

async function viewSBProg() {
  const snap = await sbSnap('Progression');
  if (!snap || sbOld('Progression', snap, 'prog')) return;
  const list = (snap.people || []).filter((x) => x.prog && (x.prog.on || x.prog.rl3By));
  sbCard('Progression', snap, list.length ? sbTable(['Name', 'RL', 'Aircraft', 'Phase start', 'RL3', 'RL2', 'RL1', 'Sign-in', 'RL3 by', 'Restarts'],
    list.sort((a, b) => b.prog.rl - a.prog.rl || a.name.localeCompare(b.name)).map((x) => el('tr', {},
      el('td', {}, sbName(x)), el('td', {}, 'RL' + x.prog.rl), el('td', {}, x.ac), el('td', {}, dd(x.prog.phaseStart)),
      el('td', {}, dd(x.prog.rl3)), el('td', {}, dd(x.prog.rl2)), el('td', {}, dd(x.prog.rl1)), el('td', {}, dd(x.prog.signIn)),
      el('td', { class: x.prog.rl3By && x.prog.rl3By < new Date().toISOString().slice(0, 10) ? 'lvl-overdue' : '' }, dd(x.prog.rl3By)),
      el('td', { class: 'num' }, x.prog.restarts ? String(x.prog.restarts) : '')))) : note('No one in progression.'));
}

async function viewSBNN() {
  const snap = await sbSnap('No-Notice Evaluations');
  if (!snap || sbOld('No-Notice Evaluations', snap, 'nn')) return;
  const people = snap.people || [];
  const yearAgo = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
  const done = people.filter((x) => x.nn && x.nn.last && x.nn.last >= yearAgo).length;
  const pct = people.length ? Math.round((done / people.length) * 100) : 0;
  const recent = people.flatMap((x) => (x.evals || []).filter((e) => e.ns).map((e) => ({ x, e }))).sort((a, b) => b.e.d.localeCompare(a.e.d));
  sbCard('No-Notice Evaluations', snap,
    el('div', { class: 'tiles' }, el('div', { class: 'tile' }, el('b', {}, pct + '%'), el('span', {}, `${done} of ${people.length} in the last 12 months`))),
    el('h3', {}, 'Windows'),
    sbTable(['Name', 'Window', 'Last no-notice', 'Status', 'Records review'], people.filter((x) => x.nn).sort((a, b) => (a.nn.start || 'z').localeCompare(b.nn.start || 'z')).map((x) => el('tr', { class: x.nn.missed ? 'bad' : '' },
      el('td', {}, sbName(x)), el('td', {}, x.nn.start ? `${fmtDate(x.nn.start)} – ${fmtDate(x.nn.end)}` : ''), el('td', {}, dd(x.nn.last)),
      el('td', { class: x.nn.missed ? 'lvl-overdue' : '' }, x.nn.missed ? 'Window missed' : x.nn.last && x.nn.last >= yearAgo ? 'Done' : ''),
      el('td', { class: x.rr ? (x.rr.done ? 'lvl-done' : 'lvl-due') : '' }, x.rr ? (x.rr.done ? '✓ Reviewed' : 'Not reviewed') : '')))),
    el('h3', {}, 'Recent no-notice evaluations'),
    recent.length ? sbTable(['Date', 'Name', 'Evaluation', 'Result', 'Evaluator'], recent.slice(0, 100).map(({ x, e }) => el('tr', {},
      el('td', {}, dd(e.d)), el('td', {}, sbName(x)), el('td', {}, e.t), el('td', {}, e.res), el('td', {}, e.by)))) : note('None logged.'));
}

async function viewSBCur() {
  const snap = await sbSnap('Currency');
  if (!snap || sbOld('Currency', snap, 'cur')) return;
  const rows = (snap.people || []).flatMap((x) => (x.cur || []).map((c) => ({ x, c })));
  const left = (d) => (d ? Math.round((new Date(d + 'T12:00:00') - Date.now()) / 86400000) : null);
  sbCard('Currency', snap, rows.length ? sbTable(['Name', 'Currency', 'Last', 'Expires', 'Days left'],
    rows.sort((a, b) => (a.c.due || '').localeCompare(b.c.due || '')).map(({ x, c }) => {
      const n = left(c.due);
      const cls = n === null || n < 0 ? 'lvl-overdue' : n <= 15 ? 'lvl-due' : '';
      return el('tr', { class: cls === 'lvl-overdue' ? 'bad' : '' }, el('td', {}, sbName(x)), el('td', {}, c.t), el('td', {}, dd(c.last)), el('td', {}, dd(c.due)),
        el('td', { class: 'num ' + cls }, n === null ? 'None' : n < 0 ? `Lapsed ${-n} d` : String(n)));
    })) : note('No currency tracked yet – only crew with FlightBoard-synced flights show here.'));
}

async function viewSBSlips() {
  const snap = await sbSnap('Gradeslips');
  if (!snap || sbOld('Gradeslips', snap, 'evals')) return;
  const rows = (snap.people || []).flatMap((x) => (x.evals || []).map((e) => ({ x, e }))).sort((a, b) => b.e.d.localeCompare(a.e.d));
  const out = el('div');
  const search = sbSearch(draw);
  function draw() {
    const q = search.value.toLowerCase();
    const list = rows.filter(({ x }) => !q || sbName(x).toLowerCase().includes(q));
    out.replaceChildren(sbTable(['Date', 'Name', 'Evaluation', 'Result', 'Where', 'Evaluator'], list.slice(0, 500).map(({ x, e }) => el('tr', { class: /fail|unsat/i.test(e.res) ? 'bad' : '' },
      el('td', {}, dd(e.d)), el('td', {}, sbName(x)), el('td', {}, e.t + (e.ns ? ' (no-notice)' : '')), el('td', {}, e.res), el('td', {}, e.sim ? 'Sim' : 'Aircraft'), el('td', {}, e.by)))));
  }
  draw();
  sbCard('Gradeslips', snap, note('List only – grades, comments and forms stay in the app.'), el('div', { class: 'row' }, search), out);
}

async function viewSBRoster() {
  const snap = await sbSnap('Roster');
  if (!snap || sbOld('Roster', snap, 'all')) return;
  const people = [...(snap.people || [])].sort((a, b) => a.name.localeCompare(b.name));
  const MON = ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const out = el('div');
  const open = new Set();
  const search = sbSearch(draw);
  function detail(x) {
    const rows = (x.all || []).map((i) => el('tr', {},
      el('td', {}, i.t), el('td', {}, i.g), el('td', { class: 'lvl-' + shownLvl(i) }, LVL_TEXT[shownLvl(i)] || i.lvl), el('td', {}, dd(i.last)), el('td', {}, dd(i.due))));
    if (x.rr) rows.push(el('tr', {}, el('td', {}, `Records review (window ${fmtDate(x.rr.start)} – ${fmtDate(x.rr.end)})`), el('td', {}, 'No-notice'),
      el('td', { class: x.rr.done ? 'lvl-done' : 'lvl-due' }, x.rr.done ? 'Done' : 'Open'), el('td', {}, ''), el('td', {}, dd(x.rr.end))));
    if (x.cl != null) rows.push(el('tr', {}, el('td', {}, 'Closeout checklist'), el('td', {}, 'Closeout'),
      el('td', { class: x.cl ? 'lvl-done' : 'lvl-due' }, x.cl ? 'Done' : 'Open'), el('td', {}, ''), el('td', {}, '')));
    return el('tr', {}, el('td', { colspan: '8' }, x.short ? el('p', { class: 'lvl-due' }, x.short) : '', sbTable(['Requirement', 'Group', 'Status', 'Last', 'Due'], rows)));
  }
  function draw() {
    const q = search.value.toLowerCase();
    const rows = [];
    for (const x of people.filter((p) => !q || sbName(p).toLowerCase().includes(q))) {
      // Note 524: the name is a real button, so the keyboard opens it too. Its click also reaches the row.
      const flip = () => {
        const back = document.activeElement?.dataset?.who === x.name;
        if (open.has(x.name)) open.delete(x.name); else open.add(x.name);
        draw();
        if (back) [...out.querySelectorAll('button[data-who]')].find((b) => b.dataset.who === x.name)?.focus();
      };
      rows.push(el('tr', { class: 'clickable', onclick: flip },
        el('td', {}, el('button', { type: 'button', class: 'link rowbtn', 'data-who': x.name, 'aria-expanded': String(open.has(x.name)) }, (open.has(x.name) ? '▾ ' : '▸ ') + sbName(x))), el('td', {}, x.company), el('td', {}, x.ac), el('td', {}, 'RL' + x.rl),
        el('td', {}, x.duties.join(' ')), el('td', {}, x.bm ? MON[x.bm] : ''), el('td', {}, dd(x.lastFlight)), el('td', {}, x.dnif ? 'DNIF' : '')));
      if (open.has(x.name)) rows.push(detail(x));
    }
    out.replaceChildren(sbTable(['Name', 'Company', 'Aircraft', 'RL', 'Duties', 'Birth month', 'Last flight', ''], rows));
  }
  draw();
  sbCard('Roster', snap, note(`${people.length} crewmembers · tap a name for every requirement`), el('div', { class: 'row' }, search), out);
}

async function viewSBQuals() {
  const snap = await sbSnap('Qualifications');
  if (!snap || sbOld('Qualifications', snap, 'flags')) return;
  const people = [...(snap.people || [])].sort((a, b) => a.name.localeCompare(b.name));
  const cols = ['NVG', 'Hoist', 'Gunner', 'Overwater', 'CBRN', 'RC', 'ROCV'];
  // Dec 22 (SB 2.1.0): CAFRS quals per airframe – date held, grey when out of date, blank where the airframe doesn't track it.
  const withQ = people.filter((x) => x.quals && x.quals.length);
  let cafrs = '';
  if (withQ.length) {
    const keys = [];
    const lab = {};
    for (const x of withQ) for (const q of x.quals) if (q.held && !lab[q.k]) { lab[q.k] = q.t; keys.push(q.k); }
    const afs = [...new Set(withQ.map((x) => x.ac).filter(Boolean))].sort();
    const sel = el('select', {}, el('option', { value: '' }, 'All aircraft'), afs.map((a) => el('option', { value: a }, a)));
    const box = el('div');
    const cell = (x, k) => {
      const q = x.quals.find((i) => i.k === k);
      if (!q) return el('td', {}, '');
      if (!q.held) return el('td', { class: 'lvl-overdue' }, 'No');
      return el('td', { class: q.expired ? 'q-grey' : 'lvl-done', title: q.thru ? 'Valid thru ' + fmtDate(q.thru) : '' }, q.d ? fmtDate(q.d) : '✓');
    };
    const draw = () => {
      const list = withQ.filter((x) => !sel.value || x.ac === sel.value);
      const ks = keys.filter((k) => list.some((x) => x.quals.some((q) => q.k === k)));
      box.replaceChildren(sbTable(['Name', 'Aircraft', ...ks.map((k) => lab[k])], list.map((x) => el('tr', {},
        el('td', {}, sbName(x)), el('td', {}, x.ac), ...ks.map((k) => cell(x, k))))));
    };
    sel.onchange = draw;
    draw();
    cafrs = el('div', {}, el('h3', {}, 'CAFRS qualifications by airframe'),
      note('Date = qualified. Grey = out of date (PFE or refresher due). No = tracked for that airframe but not held. Blank = not tracked.'),
      el('div', { class: 'row' }, sel), box);
  }
  sbCard('Qualifications', snap, cafrs, el('h3', {}, 'Crew qualifications'), sbTable(['Name', 'Aircraft', 'Duties', ...cols], people.map((x) => el('tr', {},
    el('td', {}, sbName(x)), el('td', {}, x.ac), el('td', {}, x.duties.join(' ')),
    ...cols.map((c) => el('td', { class: 'num' }, (x.flags || []).includes(c) ? '✓' : ''))))));
}

// Dec 22 (SB 2.1.0): company crew board – aircraft, two pilots, two crew chiefs; moved by the Commander / PL in the app.
function readyUnit(u) {
  const STATE = { ready: ['Ready', 'lvl-done'], unqualified: ['Not all RL1 / no PC', 'q-tan'], partial: ['Partly manned', 'lvl-due'], unmanned: ['Unmanned', 'lvl-overdue'] };
  const BAND = { high: 'lvl-done', mid: 'lvl-due', low: 'lvl-overdue' };
  const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0) + '%';
  const who = (s) => (s
    ? el('div', { class: 'rd-seat' + (s.dnif ? ' dnif' : '') },
      el('b', {}, [s.rank, s.name].filter(Boolean).join(' ')),
      el('span', { class: s.rl > 1 ? 'lvl-due' : '' }, [s.duty, 'RL' + s.rl, s.dnif ? 'DNIF' : ''].filter(Boolean).join(' · ')),
      el('span', {}, el('i', { class: BAND[s.band] }, s.total + ' hrs'), ' · ', el('i', { class: BAND[s.nvdBand] }, s.nvd + ' NVD')),
      s.loss ? el('span', { class: 'lvl-due' }, 'Leaving ' + fmtDate(s.loss)) : '')
    : el('div', { class: 'rd-seat empty' }, 'Open seat'));
  const tiles = mirror.tiles([['Pilots', u.pilots], ['PCs', u.pcs], [`RL1, ${pct(u.rl1, u.people)}`, u.rl1],
    [`GT VI, ${pct(u.gt6, u.people)}`, u.gt6], [`GT IX, ${pct(u.gt9, u.people)}`, u.gt9], ['Crews ready', `${u.ready} of ${u.crews}`]].map(([t, v]) => [t, String(v), 'text']));
  const proj = note('PCs projected: ' + u.proj.map((p) => (p.days ? `${p.pcs} in ${p.days} days` : `${p.pcs} now`)).join(', '));
  const rows = u.tails.map((t) => el('tr', {},
    el('td', {}, el('b', {}, t.tail || '—'), el('div', { class: (STATE[t.state] || ['', ''])[1] }, (STATE[t.state] || [t.state])[0])),
    ...t.seats.map((s) => el('td', {}, who(s)))));
  const free = u.free.length ? el('section', { class: 'm-sec' }, mirror.head('Not on an aircraft', String(u.free.length)), el('div', { class: 'rd-free' }, u.free.map(who))) : '';
  return el('section', { class: 'm-sec' }, mirror.head(u.unit), tiles, proj,
    u.tails.length ? sbTable(['Aircraft', 'Pilot', 'Pilot', 'Crew chief', 'Crew chief'], rows) : note('No aircraft on the board yet.'), free);
}

async function viewSBWriteUps() {
  const snap = await sbSnap('Write-ups');
  if (!snap) return;
  if (!snap.writeUps) return sbCard('Write-ups', snap, note('Update StandsBoard on your phone and open it once – newer versions send this tab to the dashboard.'));
  const open = snap.writeUps.filter((w) => !w.done);
  const done = snap.writeUps.filter((w) => w.done);
  const days = (d) => Math.max(0, Math.round((Date.now() - new Date(d + 'T12:00:00')) / 86400000));
  sbCard('Write-ups', snap,
    el('h3', {}, `Open (${open.length})`),
    open.length ? sbTable(['Name', 'Event', 'Date', 'Days open'], open.map((w) => el('tr', { class: days(w.d) > 30 ? 'bad' : '' },
      el('td', {}, w.person), el('td', {}, w.event), el('td', {}, dd(w.d)), el('td', { class: 'num' }, String(days(w.d)))))) : note('None open.'),
    el('h3', {}, `Done (${done.length})`),
    done.length ? sbTable(['Name', 'Event', 'Date', 'Done'], done.slice(0, 100).map((w) => el('tr', {},
      el('td', {}, w.person), el('td', {}, w.event), el('td', {}, dd(w.d)), el('td', {}, dd(w.done))))) : '');
}

async function viewSBAARs() {
  const snap = await sbSnap('After Action Reviews');
  if (!snap) return;
  if (!snap.aars) return sbCard('After Action Reviews', snap, note('Update StandsBoard on your phone and open it once – newer versions send this tab to the dashboard.'));
  const clean = (t) => String(t).replace(/^\s*-\s*\[.?\]\s*/, '').trim();
  const text = (a) => [a.author, ...a.crew, ...(a.tasks || []), a.summary, ...(a.sustains || []), ...(a.improves || []).map((x) => x.issue)].join(' ').toLowerCase();
  mirrorPage('After Action Reviews', snap, 'StandsBoard', [searchBox('Search lessons, crew, task', () => ui.aarQ, (v) => { ui.aarQ = v; })], () => {
    const q = (ui.aarQ || '').trim().toLowerCase();
    const list = [...snap.aars].sort((a, b) => b.d.localeCompare(a.d)).filter((a) => !q || text(a).includes(q));
    if (!list.length) return el('div', { class: 'm-card' }, el('div', { class: 'm-empty' }, q ? 'Nothing matches.' : 'No AARs yet. Crew send them from FlightBoard.'));
    const months = new Map();
    for (const a of list) { const k = `${FULL_MON[+a.d.slice(5, 7) - 1]} ${a.d.slice(0, 4)}`; if (!months.has(k)) months.set(k, []); months.get(k).push(a); }
    return [...months].map(([t, xs]) => el('section', { class: 'm-sec' }, mirror.head(t, String(xs.length)), el('div', { class: 'm-card' }, xs.map((a) => el('div', { class: 'm-item m-aar' },
      el('b', {}, (a.tasks || []).join(', ') || [a.ac, a.tail].filter(Boolean).join(' ')), el('p', { class: 'm-s c-dim' }, [a.author, ...a.crew].filter(Boolean).map(I.caser(snap.people)).join('; ') + '. ' + [a.ac, a.tail].filter(Boolean).join(' ') + ', ' + fmtDate(a.d)),
      a.summary ? el('p', { class: 'aar-sum' }, a.summary) : '', (a.sustains || []).map((x) => el('p', {}, 'Keep: ' + clean(x))),
      (a.improves || []).map((x) => el('p', { class: 'c-amber' }, 'Improve: ' + clean(x.issue), x.discussion ? el('span', { class: 'c-text' }, ' ' + x.discussion) : '', x.recommendation ? el('span', { class: 'c-dim' }, ' Recommendation: ' + x.recommendation) : '')))))));
  });
}

async function viewSBHelp() {
  setMain(el('section', { class: 'card' }, el('h2', {}, 'Help'),
    el('p', {}, 'This dashboard is a read-only copy of StandsBoard and FlightBoard. Make changes in the apps; they show up here the next time the app is opened while signed in.'),
    el('ul', {},
      el('li', {}, 'Tabs say "Update … and open it once" until your phone has a version that sends that tab.'),
      el('li', {}, 'Documents: download the training meeting slide (.pptx); Upload: drop CAFRS files here; they are scrubbed and encrypted in this browser, then open in the app.'),
      el('li', {}, 'Profile and Settings: approve or remove this browser.')),
    el('p', {}, el('a', { href: '/support', target: '_blank' }, 'Support and FAQ'), ' · ', el('a', { href: '/privacy', target: '_blank' }, 'Privacy'), ' · ', el('a', { href: '/terms', target: '_blank' }, 'Terms'))));
}

// ---------- boot ----------

// Background update: every 60 s look for a newer copy from the app on screen; redraw in place only when there is one
// (same scroll). Uploads, unit flights and the flier are left alone so nothing you're doing gets reset.
const STILL_TABS = new Set(['upload', 'upload-sb', 'push', 'flier', 'mfd']);
setInterval(async () => {
  if (!S.rendered || !S.uid || document.hidden || ui.slip || STILL_TABS.has(S.tab) || S.shownTab !== S.tab || !personal() || !S.keys[personal().id]) return;
  const fb = appOf(S.tab) === 'fb';
  const tab = S.tab;
  try {
    const had = (S.cache.rosters || []).length;
    if (!fb) await rosterList(true);
    const name = fb ? 'WebDash-FB.json' : await sbFile();
    const was = S.cache[name];
    const now = await snapFile(name, true);
    const typing = document.activeElement && document.activeElement.matches('main input, main select');
    if (now && (!was || was.made !== now.made || (!fb && had !== S.cache.rosters.length)) && S.tab === tab && !typing && !$('.m-pop:not([hidden])')) renderApp();
  } catch (_) { /* offline: keep what's shown */ }
}, 60000);

sb.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT' || !session) { clearInterval(S.poll); S.run = (S.run || 0) + 1; S.uid = ''; S.starting = ''; $('#nav').replaceChildren(); $('#bar').replaceChildren(); S.cache = {}; S.rendered = false; S.shownTab = ''; delete document.body.dataset.app; showSignIn(); return; }
  // Token refreshes and tab switches fire SIGNED_IN again: start only once per account.
  if ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && S.starting !== session.user.id) {
    S.starting = session.user.id;
    setTimeout(() => start(session), 0);
  }
});
