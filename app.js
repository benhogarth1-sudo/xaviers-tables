'use strict';
const TABLES = 20, DAYS = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* Items are written as "colour:name,name|colour:name"; colours follow the buttons on the till.
   A name with "?" after it opens a box to type the details.
   mods: "press first" buttons (one shot). sizes: asked for every time.
   pints: beers in this section ask Pint or Half. */
function cat(name, spec, extra) {
  const items = [];
  (spec || '').split('|').filter(Boolean).forEach(g => g.slice(2).split(',').forEach(n =>
    items.push(Object.assign({ id: uid(), name: n.replace('?', ''), c: g[0] }, n.endsWith('?') ? { ask: true } : {}))));
  return Object.assign({ id: uid(), name, items }, extra);
}
const buildMenu = m => m.menu.map(c => cat(c.name, c.items, Object.assign({}, c.mods && { mods: c.mods }, c.sizes && { sizes: c.sizes }, c.pints && { pints: true })));
/* Beers are the green items, plus any added by hand (they have no colour). */
const isPint = (c, it) => !!c.pints && (it.c === 'g' || !it.c) && !it.ask && !/bottle|crisps/i.test(it.name);
/* 1.7 replaced the "press first for half" button on the beers: bring saved menus up to date. */
function fixMenu(menu) { menu.forEach(c => { if (c.mods && c.mods.includes('Half') && !/soft/i.test(c.name)) { delete c.mods; c.pints = true; } }); }
function save() { if (S.share) normalise(); if (!store.save(JSON.stringify(S))) toast('Could not save. Check phone storage.'); driveSoon(); shareSoon(); tillNews(); }
const pad = n => String(n).padStart(2, '0');
const key = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const monday = d => plus(d, -((d.getDay() + 6) % 7));
const short = d => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
/* The working day runs 6am to 6am, so 1am on Monday still belongs to Sunday's shift. */
const biz = () => new Date(Date.now() - 6 * 36e5);

const lines = n => S.tables[n] || [];
const curCat = () => S.menu.find(c => c.id === V.cat) || S.menu[0];

/* Staff version: tables and bookings. Built by build-staff.py from the main app. */
const OWNER = false;
const store = { save: s => { try { localStorage.setItem('tables', s); return true; } catch (e) { return false; } },
  post(id, url, body) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 60000), done = (ok, text) => { clearTimeout(t); netDone(id, ok, text); };
    fetch(url, { method: 'POST', body, credentials: 'omit', signal: c.signal }).then(r => r.text()).then(x => done(true, x), () => done(false, ''));
  } };
/* Bookings open with the staff code, at the address left with the shared orders by the owner's phone. */
const bkLink = () => S.link && S.share && !S.share.bad && { url: S.link, auth: { staff: S.share.code } };
const bkNone = 'Bookings are not switched on for this phone.';
function netDone(id, reached, text) { const fn = bkAsk[id]; delete bkAsk[id]; if (fn) fn(reached, text); }
function readReply(reached, text) {
  if (!reached) return { error: 'No connection to Google.', offline: true };
  let r; try { r = JSON.parse(text); } catch (e) { return { error: 'Google is not answering properly. Try again in a minute.' }; }
  if (r && r.ok) return r;
  if (r && r.error === 'code') { S.bk = null; store.save(JSON.stringify(S)); return { error: 'Bookings are not switched on for this staff code.' }; }
  return { error: 'Google said: ' + (r && r.error || 'unknown error') };
}
function roomNews() {
  const u = raw && raw.n && raw.n.link && raw.n.link.name;
  if (u && u !== S.link && /^https:\/\/script\.google\.com\/[^\s"'<>]+\/exec$/.test(u)) { S.link = u; store.save(JSON.stringify(S)); showNav(); }
}
const driveSoon = () => {}, tillNews = () => {};
let testing = null, S = null;
try { S = JSON.parse(localStorage.getItem('tables')); } catch (e) { /* unreadable: start empty */ }
if (!S || typeof S.tables !== 'object') S = { tables: {}, notes: {}, menu: null };
if (!S.menu || !(S.menuV >= MENU.version)) { S.menu = buildMenu(MENU); S.menuV = MENU.version; }
fixMenu(S.menu);
let V = { tab: 'orders', table: +sessionStorage.getItem('table') || 0, cat: null, mod: '', q: '' };
const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
function view() {
  sessionStorage.setItem('table', V.table);
  if (V.tab === 'bookings' && !bkLink()) V.tab = 'orders';
  if (V.tab === 'bookings') return bookingsView();
  if (V.table) return tableView();
  return tablesView() + (installed ? '' : '<p class="install">To keep this as an app: tap Safari\'s Share button, then <b>Add to Home Screen</b>, and use it from there.</p>');
}
function showNav() {
  const nav = $('#nav'); nav.hidden = !bkLink() || (V.tab === 'orders' && !!V.table);
  nav.innerHTML = [['orders', 'Orders'], ['bookings', 'Bookings']].map(([t, n]) => `<button data-do="tab" data-id="${t}" ${V.tab === t ? 'aria-current="page"' : ''}>${n}</button>`).join('');
}
function render() {
  const old = {};
  document.querySelectorAll('[data-keep]').forEach(e => old[e.dataset.keep] = [e.scrollTop, e.scrollLeft, e.value]);
  $('#app').innerHTML = view();
  document.querySelectorAll('[data-keep]').forEach(e => {
    const o = old[e.dataset.keep]; if (!o) return;
    e.scrollTop = o[0]; e.scrollLeft = o[1]; if (e.tagName === 'INPUT') e.value = o[2];
  });
  showNav();
}

const inUse = n => lines(n).length > 0 || !!S.notes[n];
const openTables = () => { const r = []; for (let n = 1; n <= TABLES; n++) if (inUse(n)) r.push(n); return r; };
const covers = t => t.covers ? t.covers + (t.covers === '1' ? ' cover' : ' covers') : '';
const about = n => { const t = S.notes[n]; return t ? [covers(t), t.name].filter(Boolean).join(' · ') : ''; };
const unentered = ls => ls.filter(x => !x.done).reduce((t, x) => t + x.qty, 0);
function tablesView() {
  let h = `<header><h1>Tables</h1>${S.share && !OWNER ? '' : `<button class="btn bad" data-do="clearTables" ${openTables().length ? '' : 'disabled'}>Clear all tables</button>`}</header>${shareBar()}<div class="tables">`;
  for (let n = 1; n <= TABLES; n++) {
    const l = lines(n), todo = unentered(l);
    h += `<button data-do="table" data-id="${n}" aria-label="Table ${n}" class="${todo ? 'open' : l.length ? 'till' : inUse(n) ? 'seated' : ''}"><b>${n}</b>${S.notes[n] && S.notes[n].allergy ? '<em>Allergy</em>' : ''}${about(n) ? `<span>${esc(about(n))}</span>` : ''}<span>${todo ? todo + ' to enter' : l.length ? 'On till' : ''}</span></button>`;
  }
  return h + '</div>';
}
function itemsHtml() {
  const c = curCat(); if (V.q) return found();
  return c && c.items.length ? c.items.map(i => `<button data-do="add" data-id="${i.id}" class="k-${i.c || ''}">${esc(i.name)}</button>`).join('') : '<p>No items here yet. Add some in Edit menu.</p>';
}
/* Every way an item can be ordered, as [button label, size]. */
const PLAIN = { Double: 'Single', Large: 'Regular', Half: 'Full' };
function choices(c, it) {
  if (it.ask) return [];
  if (isPint(c, it)) return [['Pint', ''], ['Half', 'Half']];
  if (c.sizes) return c.sizes.map(z => [z, z]);
  return c.mods ? [[PLAIN[c.mods[0]] || 'Plain', '']].concat(c.mods.map(m => [m, m])) : [];
}
const plainText = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’.]/g, '').replace(/[^a-z0-9%]+/g, ' ').trim();
/* All typed words must appear; names starting with them come first. */
function found() {
  const q = plainText(V.q), words = q.split(' '), seen = {}, hits = [];
  S.menu.forEach(c => c.items.forEach(it => {
    const n = plainText(it.name), ch = choices(c, it), k = n + JSON.stringify(ch) + !!it.ask;
    if (!q || seen[k] || !words.every(w => n.includes(w))) return; seen[k] = true;
    hits.push([n.startsWith(q) ? 0 : words.every(w => (' ' + n).includes(' ' + w)) ? 1 : 2, c, it, ch]);
  }));
  const add = `<button data-do="findCustom" class="hit">Add “${esc(V.q.trim())}” as a custom item</button>`;
  return hits.map((h, i) => h.concat(i)).sort((a, b) => a[0] - b[0] || a[4] - b[4]).slice(0, 30).map(([, c, it, ch]) => {
    const id = z => esc(`${c.id}|${it.id}|${z}`), name = `${esc(it.name)}<small>${esc(c.name)}</small>`;
    return ch.length ? `<div class="hit k-${it.c || ''}${ch.length > 2 ? ' many' : ''}"><span>${name}</span><div>${ch.map(([l, z]) => `<button data-do="hit" data-id="${id(z)}" aria-label="${esc(it.name + ' ' + l)}">${esc(l)}</button>`).join('')}</div></div>`
      : `<button class="hit k-${it.c || ''}" data-do="hit" data-id="${id('')}" aria-label="${esc(it.name)}"><span>${name}</span></button>`;
  }).join('') + (V.q.trim() ? add : '');
}
function tableView() {
  const n = V.table, l = lines(n), c = curCat();
  return `<header style="padding-left:4px"><button class="icon" data-do="back" aria-label="Back">←</button><h1>Table ${n}</h1>
    <button class="btn" data-do="allTill" ${l.some(x => !x.done) ? '' : 'disabled'}>All on till</button>
    <button class="btn bad" data-do="clear" ${inUse(n) ? '' : 'disabled'}>Clear all</button></header>
  <div class="tools"><button class="btn" data-do="tnote">${S.notes[n] ? 'Edit note' : 'Table note'}</button><button class="btn" data-do="move" ${inUse(n) ? '' : 'disabled'}>Move table</button><button class="btn" data-do="repeat" ${l.length ? '' : 'disabled'}>Repeat round</button></div>${shareBar()}
  ${S.notes[n] ? `<button class="banner" data-do="tnote">${S.notes[n].allergy ? `<strong>Allergy: ${esc(S.notes[n].allergy)}</strong>` : ''}${about(n) ? `<span>${esc(about(n))}</span>` : ''}</button>` : ''}
  <div class="tv ${V.q ? 'finding' : ''}"><div class="order" data-keep="order${n}">${l.length ? l.map(x => `<div class="line ${x.done ? 'done' : ''}">
    <button class="icon" data-do="less" data-id="${x.id}" aria-label="One less ${esc(x.name)}">−</button><span class="q">${x.qty}</span>
    <button class="icon" data-do="more" data-id="${x.id}" aria-label="One more ${esc(x.name)}">+</button>
    <button class="name" data-do="note" data-id="${x.id}">${esc(x.name)}${x.note ? `<small>${esc(x.note)}</small>` : ''}${S.share && x.by && x.by !== S.share.name ? `<small class="by">${esc(x.by)}</small>` : ''}</button>
    <button class="tick" data-do="till" data-id="${x.id}" aria-pressed="${!!x.done}">Till <i>${x.done ? '✓' : ''}</i></button></div>`).join('')
    : '<p>Nothing ordered yet. Tap items below to add them. Tap an item in the order to give it a note.</p>'}</div>
  <div class="chips" data-keep="chips">${S.menu.map(m => `<button data-do="cat" data-id="${m.id}" aria-pressed="${m === c}">${esc(m.name)}</button>`).join('')}</div>
  <form class="mods" data-form="none"><input id="find" type="text" inputmode="search" enterkeyhint="done" placeholder="Search the menu" aria-label="Search the menu" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" value="${esc(V.q)}"><button type="button" class="icon" id="unfind" data-do="unfind" aria-label="Clear search" ${V.q ? '' : 'hidden'}>✕</button>
    ${c && c.mods ? c.mods.map(m => `<button type="button" class="mod" data-do="mod" data-id="${esc(m)}" aria-pressed="${V.mod === m}">${esc(V.mod === m ? 'Now tap drink' : m + ' first')}</button>`).join('') : ''}</form>
  <div class="items" data-keep="items${V.q ? 'find' : c ? c.id : ''}">${itemsHtml()}</div>
  <form class="custom" data-form="custom"><input id="custom" data-keep="custom${n}" placeholder="Type a custom item" aria-label="Type a custom item" autocomplete="off" autocapitalize="sentences"><button class="btn main">Add</button></form></div>`;
}
/* ---------- sheet and toast ---------- */
let sheetActs = {};
/* buttons: [label, class, fn(value)]; the first one is what Enter submits */
function sheet({ title, text, field, value = '', multi, buttons }) {
  sheetActs = {};
  $('#sheet').innerHTML = `<form data-form="sheet"><h2>${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}
    ${field ? (multi ? `<textarea id="f" aria-label="${esc(field)}" placeholder="${esc(field)}"></textarea>` : `<input id="f" aria-label="${esc(field)}" placeholder="${esc(field)}" autocomplete="off" autocapitalize="sentences" value="${esc(value)}">`) : ''}
    ${buttons.map((b, i) => { sheetActs[i] = b[2]; return `<button type="${i ? 'button' : 'submit'}" class="btn ${b[1]}" ${i ? `data-do="sheetBtn" data-id="${i}"` : ''}>${esc(b[0])}</button>`; }).join('')}
    <button type="button" class="btn" data-do="closeSheet">Cancel</button></form>`;
  $('#sheet').hidden = false;
  if ($('#f')) $('#f').focus();
}
const closeSheet = () => { testing = null; $('#sheet').hidden = true; $('#sheet').innerHTML = ''; };
function runSheet(i) { const v = $('#f') ? $('#f').value.trim() : ''; const fn = sheetActs[i]; closeSheet(); fn(v); save(); render(); }
let toastTimer, undoFn;
function toast(msg, undo) {
  undoFn = undo; clearTimeout(toastTimer);
  $('#toast').innerHTML = `<span>${esc(msg)}</span>${undo ? '<button data-do="undo">Undo</button>' : ''}`;
  $('#toast').hidden = false; toastTimer = setTimeout(() => $('#toast').hidden = true, 6000);
}
/* Undo restores just the part that was changed. */
function undoable(msg, obj, k, change) { undoAll(msg, [[obj, k]], change); }
function undoAll(msg, parts, change, after) {
  /* With shared orders, undo reverses this change only and leaves alone what others did since. */
  if (S.share && parts.some(([o, k]) => o === S.tables || o === S.notes || (o === S && (k === 'tables' || k === 'notes')))) {
    normalise(); const was = flat(); change(); normalise(); const ops = diff(flat(), was);
    return toast(msg, () => { unflat(patch(flat(), ops)); if (after) after(); });
  }
  const before = parts.map(([o, k]) => JSON.stringify(o[k]));
  change(); toast(msg, () => {
    parts.forEach(([o, k], i) => { if (before[i] === undefined) delete o[k]; else o[k] = JSON.parse(before[i]); });
    if (after) after();
  });
}

/* ---------- shared orders ----------
   Every phone keeps a full copy in S.tables/S.notes. S.share.base is the last known server copy, so the difference
   between the two is what this phone still has to send. Changes go up item by item, never as whole tables, so
   two people on one table cannot overwrite each other. Quantities are stored as one number per phone and added
   up, so sending a change twice does no harm. */
const FIELDS = { name: 'string', note: 'string', by: 'string', done: 'boolean', drink: 'boolean', r: 'number', t: 'number', o: 'number' };
const NOTE = ['covers', 'name', 'allergy'], EMPTY = { string: '', boolean: false, number: 0 };
const KEY = /^[\w-]{1,40}$/, copy = x => JSON.parse(JSON.stringify(x)), sum = q => Object.keys(q || {}).reduce((t, k) => t + q[k], 0);
const shown = q => Math.max(1, sum(q)); // two people pressing minus together must not lose the item
let raw = null, stream = null, live = false, busy = false, beat = 0, retry = 0, retryTimer, sendTimer, heard = [];

/* Gives new lines an owner and turns quantity changes into this phone's own share of the total. */
function normalise() {
  const me = S.share;
  Object.keys(S.tables).forEach(n => S.tables[n].forEach(x => {
    if (!x.q) { x.q = { [me.dev]: x.qty }; if (!x.by) x.by = me.name; if (!x.o) x.o = x.t || Date.now(); }
    else if (x.qty !== shown(x.q)) x.q[me.dev] = (x.q[me.dev] || 0) + x.qty - sum(x.q);
  }));
}
function flat() {
  const f = { l: {}, n: {} };
  Object.keys(S.tables).forEach(n => S.tables[n].forEach(x => {
    const y = f.l[x.id] = { tb: +n, q: Object.assign({}, x.q) };
    Object.keys(FIELDS).forEach(k => { const v = x[k] == null ? EMPTY[FIELDS[k]] : x[k]; y[k] = FIELDS[k] === 'string' ? String(v).slice(0, 200) : v; });
  }));
  Object.keys(S.notes).forEach(n => { const t = {}; NOTE.forEach(k => { if (S.notes[n][k]) t[k] = String(S.notes[n][k]).slice(0, 200); }); if (Object.keys(t).length) f.n['t' + n] = t; });
  return f;
}
function unflat(f) {
  S.tables = {}; S.notes = {};
  Object.keys(f.l).sort((a, b) => f.l[a].o - f.l[b].o || (a < b ? -1 : 1)).forEach(id => {
    const x = Object.assign({ id, qty: shown(f.l[id].q) }, copy(f.l[id])), n = x.tb; delete x.tb;
    x.q = {}; Object.keys(f.l[id].q).sort().forEach(k => x.q[k] = f.l[id].q[k]);
    (S.tables[n] = S.tables[n] || []).push(x);
  });
  Object.keys(f.n).forEach(t => S.notes[t.slice(1)] = Object.assign({ covers: '', name: '', allergy: '' }, f.n[t]));
}
/* Only well-formed data from the server is used. */
function clean(r) {
  const f = { l: {}, n: {} }, l = (r && r.l) || {}, n = (r && r.n) || {};
  Object.keys(l).forEach(id => {
    const x = l[id]; if (!KEY.test(id) || !x || typeof x !== 'object' || !(x.tb >= 1 && x.tb <= TABLES) || x.tb % 1 || typeof x.name !== 'string' || !x.q || typeof x.q !== 'object') return;
    const y = f.l[id] = { tb: x.tb, q: {} };
    Object.keys(x.q).forEach(k => { if (typeof x.q[k] === 'number') y.q[k] = x.q[k]; });
    Object.keys(FIELDS).forEach(k => y[k] = typeof x[k] === FIELDS[k] ? x[k] : EMPTY[FIELDS[k]]);
  });
  Object.keys(n).forEach(t => {
    const m = /^t(\d+)$/.exec(t); if (!m || m[1] < 1 || m[1] > TABLES || !n[t]) return;
    const y = {}; NOTE.forEach(k => { if (n[t][k] && typeof n[t][k] === 'string') y[k] = n[t][k]; }); if (Object.keys(y).length) f.n[t] = y;
  });
  return f;
}
/* What turns a into b, as { 'l/id/field': value }; null deletes. */
function diff(a, b) {
  const ops = {}, sub = (x, y, p) => Object.keys(Object.assign({}, x, y)).forEach(k => { if (x[k] !== y[k]) ops[p + k] = y[k] === undefined ? null : y[k]; });
  Object.keys(a.l).forEach(id => { if (!b.l[id]) ops['l/' + id] = null; });
  Object.keys(b.l).forEach(id => {
    const x = a.l[id], y = b.l[id]; if (!x) { ops['l/' + id] = y; return; }
    sub(Object.assign({}, x, { q: 0 }), Object.assign({}, y, { q: 0 }), `l/${id}/`); sub(x.q, y.q, `l/${id}/q/`);
  });
  Object.keys(Object.assign({}, a.n, b.n)).forEach(t => sub(a.n[t] || {}, b.n[t] || {}, `n/${t}/`));
  return ops;
}
/* Changes to an item that has since been removed are dropped. */
function patch(f, ops) {
  Object.keys(ops).forEach(p => { const k = p.split('/'); if (k[0] === 'l' && k.length > 2 && !f.l[k[1]]) return; put(f, p, copy(ops[p])); });
  Object.keys(f.n).forEach(t => { if (!Object.keys(f.n[t]).length) delete f.n[t]; });
  return f;
}
function put(o, path, v) {
  const k = path.split('/').filter(Boolean), last = k.pop();
  k.forEach(x => { if (!o[x] || typeof o[x] !== 'object') o[x] = {}; o = o[x]; });
  if (v === null) delete o[last]; else o[last] = v;
}
const pending = () => S.share ? diff(S.share.base, flat()) : {};
/* Takes in the server's latest, keeping whatever this phone has not sent yet. */
function merge(skip = []) {
  const ops = pending(), before = JSON.stringify([S.tables, S.notes]); skip.forEach(p => delete ops[p]);
  S.share.base = clean(raw); unflat(patch(copy(S.share.base), ops));
  if (JSON.stringify([S.tables, S.notes]) !== before || skip.length) { store.save(JSON.stringify(S)); refresh(); tillNews(); }
}

const roomUrl = (path, query) => `${SHARE.url}/rooms/${S.share.code}${path}.json?${query || ''}${SHARE.query || ''}`;
function ask(url, opts) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 12000), done = () => clearTimeout(t);
  return fetch(url, Object.assign({ signal: c.signal, cache: 'no-store' }, opts)).then(r => { done(); return r; }, e => { done(); throw e; });
}
function disconnect() { if (stream) stream.close(); stream = null; live = false; clearTimeout(retryTimer); }
function connect() {
  disconnect(); if (!S.share || S.share.bad || !SHARE.url) return refreshStatus();
  const es = stream = new EventSource(roomUrl('')); beat = Date.now();
  const on = (type, fn) => es.addEventListener(type, e => { if (es !== stream) return; beat = Date.now(); fn(e); });
  const change = many => e => {
    let m; try { m = JSON.parse(e.data); } catch (x) { return; }
    heard.push(...(many ? Object.keys(m.data || {}).map(k => m.path + '/' + k) : [m.path]).map(p => p.split('/').filter(Boolean).join('/') + '/'));
    if (many) Object.keys(m.data || {}).forEach(k => put(raw = raw || {}, m.path + '/' + k, m.data[k]));
    else if (m.path === '/') raw = m.data || {}; else put(raw = raw || {}, m.path, m.data);
    if (!live) { live = true; retry = 0; }
    merge(); roomNews(); refreshStatus(); flush();
  };
  on('put', change(false)); on('patch', change(true)); on('keep-alive', () => {});
  on('cancel', lost); on('auth_revoked', lost); on('error', lost);
}
/* Finds out whether the connection dropped or the staff code stopped working, then tries again. */
function lost() {
  disconnect(); refreshStatus(); const me = S.share; if (!me) return;
  retryTimer = setTimeout(connect, Math.min(30000, 1500 * Math.pow(2, retry++)));
  ask(roomUrl('', 'shallow=true&')).then(r => {
    if (S.share === me && (r.status === 401 || r.status === 403)) { me.bad = true; if (!OWNER) S.bk = S.link = null; disconnect(); store.save(JSON.stringify(S)); if (!OWNER && V.tab === 'bookings') { closeSheet(); render(); } showNav(); refreshStatus(); }
  }).catch(() => {});
}
function shareSoon() { clearTimeout(sendTimer); if (S.share) sendTimer = setTimeout(flush, 60); }
async function flush() {
  if (!S.share || !live || busy) return refreshStatus();
  const me = S.share, ops = pending(), paths = Object.keys(ops); if (!paths.length) return refreshStatus();
  const send = o => ask(roomUrl('', 'print=silent&'), { method: 'PATCH', body: JSON.stringify(o), keepalive: true });
  /* Anything heard about the same detail while sending is at least as new as what was sent, so it stands. */
  const took = o => Object.keys(o).forEach(p => { if (!heard.some(h => h === '/' || h.startsWith(p + '/') || (p + '/').startsWith(h))) put(raw, p, copy(o[p])); });
  heard = []; busy = true; refreshStatus();
  try {
    const r = await send(ops), skip = []; if (S.share !== me) return;
    if (r.ok) took(ops);
    else if (r.status >= 500 || r.status === 429) throw 0;
    else {
      /* One bad change refuses the whole batch, so send them singly and drop only what is refused. */
      const c = await ask(roomUrl('', 'shallow=true&')); if (!c.ok) throw 0;
      for (const p of paths) {
        const one = { [p]: ops[p] }, a = await send(one); if (S.share !== me) return;
        if (a.ok) took(one); else if (a.status >= 500 || a.status === 429) throw 0; else skip.push(p);
      }
    }
    merge(skip); if (skip.length) toast('A change was left out because someone else had removed that item.');
    busy = false; flush();
  } catch (e) { busy = false; if (S.share === me) lost(); } finally { busy = false; }
}
document.addEventListener('visibilitychange', () => { if (!S.share) return; if (document.hidden) { flush(); disconnect(); } else { retry = 0; connect(); } });
window.addEventListener('online', () => { if (S.share) { retry = 0; connect(); } });
setInterval(() => { if (stream && Date.now() - beat > 50000) connect(); }, 10000);

/* Another phone's change must not swallow a tap, close the keyboard or lose the scroll position. */
let pressing = false, stale = false;
document.addEventListener('pointerdown', () => pressing = true, true);
['pointerup', 'pointercancel'].forEach(t => document.addEventListener(t, () => setTimeout(() => { pressing = false; if (stale) refresh(); }, 60), true));
function refresh() {
  if (V.tab !== 'orders') return;
  if (pressing) { stale = true; return; }
  stale = false; const app = $('#app'), t = document.createElement('main'); t.innerHTML = view();
  const tv = app.querySelector('.tv'), next = t.querySelector('.tv');
  if (!tv || !next) { if (app.innerHTML !== t.innerHTML) render(); return; }
  while (app.firstChild !== tv) app.removeChild(app.firstChild);
  while (t.firstChild !== next) app.insertBefore(t.firstChild, tv);
  const a = tv.querySelector('.order'), b = next.querySelector('.order');
  if (a.innerHTML !== b.innerHTML) { const y = a.scrollTop; a.innerHTML = b.innerHTML; a.scrollTop = y; }
}
function shareStatus() {
  const n = Object.keys(pending()).length;
  return S.share.bad ? 'The staff code has changed. Tap to enter the new one.' : !live ? 'Offline. ' + (n ? 'Your changes will be sent when you are back online.' : 'You may not be seeing the latest orders.')
    : n ? 'Sending…' : `Shared orders are on · ${S.share.name}`;
}
/* In a table only problems are shown; the tables screen always shows the state. */
function shareBar() {
  if (!SHARE.url) return '';
  if (!S.share) return V.table ? '' : '<button class="share bad" data-do="share">Orders are only on this phone. Tap to share them.</button>';
  return V.table && live ? '' : `<button class="share ${live ? '' : 'bad'}" data-do="share">${esc(shareStatus())}</button>`;
}
let statusTimer;
function refreshStatus() { clearTimeout(statusTimer); statusTimer = setTimeout(refresh, live ? 0 : 1500); }
function joinSheet() {
  $('#sheet').innerHTML = `<form data-form="join"><h2>Share orders</h2><p>Everyone with the staff code sees the same tables.</p>
    <label class="fld">Your name<input id="jn" autocomplete="off" autocapitalize="words" maxlength="20" value="${esc(S.share ? S.share.name : '')}"></label>
    <label class="fld">Staff code<input id="jc" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="40"></label><p id="je" style="color:var(--hot)"></p>
    <button class="btn main">Join</button><button type="button" class="btn" data-do="closeSheet">Cancel</button></form>`;
  $('#sheet').hidden = false;
}
async function join() {
  const name = $('#jn').value.trim(), code = $('#jc').value.toLowerCase().replace(/[^a-z0-9]/g, ''), err = m => { if ($('#je')) { $('#je').textContent = m; $('#sheet .main').disabled = false; } };
  if (!name || !code) return err(name ? 'Enter the staff code.' : 'Enter your name.');
  const old = S.share, me = { code, name, dev: old ? old.dev : 'd' + uid(), base: { l: {}, n: {} } }; err('Checking…'); $('#sheet .main').disabled = true;
  let r; try { r = await ask(`${SHARE.url}/rooms/${code}.json?shallow=true&${SHARE.query || ''}`); } catch (e) { return err('No connection. Try again.'); }
  if (!$('#je')) return; // cancelled meanwhile
  if (!r.ok) return err(r.status === 401 || r.status === 403 ? 'That code is not right.' : 'Something went wrong. Try again.');
  closeSheet();
  const start = keep => { if (!keep) { S.tables = {}; S.notes = {}; V.table = 0; } S.share = me; raw = null; save(); connect(); render(); };
  if (!openTables().length) return start(true);
  sheet({ title: 'Keep the orders on this phone?', text: `Table${openTables().length > 1 ? 's' : ''} ${openTables().join(', ')} on this phone can be added to the shared tables for everyone to see.`,
    buttons: [['Add them to the shared tables', 'main', () => start(true)], ['Delete them from this phone', 'bad', () => start(false)]] });
}

/* ---------- bookings ----------
   The Google Sheets are the master copy. S.bk.weeks keeps the last version seen of each week for looking at offline;
   a change is only accepted once Google has saved it, so nothing is ever half booked. */
const SLOTS = 25, BKW = 88;
const slot = s => 10 + Math.floor(s / 2) + ':' + (s % 2 ? '30' : '00');
const bkTone = x => /\byes\b/i.test(x) ? 'here' : /drink/i.test(x) ? 'drinks' : 'due'; // same order as the sheet's colours
const bkCovers = x => { const m = /(\d+)\s*(?:pax|people|ppl)/i.exec(x); return m ? +m[1] : 0; };
const fromKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const dayIdx = d => (d.getDay() + 6) % 7;
const longDay = d => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
let bkAsk = {}, bkLoading = {}, bkError = {};
const bkWeek = k => S.bk && S.bk.weeks[k];
function bkSend(body, fn) { const id = uid(); bkAsk[id] = fn; const l = bkLink(); store.post(id, l.url, JSON.stringify(Object.assign({}, l.auth, body))); }
function bkReply(reached, text) {
  const r = readReply(reached, text); if (!r.error) return r;
  const code = r.offline ? 'offline' : /Bad data/.test(r.error) ? 'old' : (/Google said: (taken|changed|viewonly|missing)$/.exec(r.error) || [])[1];
  return { error: { offline: 'No connection to Google.', old: 'The Google script needs updating before bookings will work.', taken: 'That table is already booked for some of that time.',
    changed: 'Someone has just changed that booking in the sheet. Look at it again first.', viewonly: 'That week is view only.', missing: 'There is no sheet for that week yet.' }[code] || r.error, code };
}
function bkKeep(weeks) {
  S.bk = S.bk || { weeks: {} };
  weeks.forEach(w => { S.bk.weeks[w.week] = Object.assign({ at: Date.now() }, w); delete bkError[w.week]; });
  Object.keys(S.bk.weeks).sort((a, b) => S.bk.weeks[b].at - S.bk.weeks[a].at).slice(20).forEach(k => delete S.bk.weeks[k]);
  store.save(JSON.stringify(S));
}
function bkLoad(k) {
  if (!bkLink() || bkLoading[k]) return;
  bkLoading[k] = true;
  bkSend({ action: 'week', week: k }, (reached, text) => {
    const r = bkReply(reached, text); delete bkLoading[k];
    if (r.error) bkError[k] = r.error; else bkKeep(r.weeks);
    bkShow(); if ($('#bb')) bkTables(); if ($('#bkcal')) bkCal();
  });
}
/* Redraws only when Bookings is on screen, and not under someone's finger. */
function bkShow() { if (V.tab === 'bookings') { if (pressing) setTimeout(bkShow, 30); else { render(); if (V.bk && V.bk.unseen) bkScroll(); } } }
const bkDay = () => V.bk || (V.bk = { day: key(biz()), mode: 'day' });
const bkMon = d => key(monday(d));
function bkFresh() { if (V.tab !== 'bookings') return; const k = bkMon(fromKey(bkDay().day)), w = bkWeek(k); if (!w || Date.now() - w.at > 20000) bkLoad(k); }
setInterval(() => { if (!document.hidden) bkFresh(); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { bkTick(); bkFresh(); } });

function bookingsView() {
  if (!bkLink()) return `<header><h1>Bookings</h1></header><p style="padding:0 16px">${bkNone}</p>`;
  const v = bkDay(), d = fromKey(v.day), k = bkMon(d), w = bkWeek(k), wk = v.mode === 'week', step = wk ? 7 : 1;
  const at = w && new Date(w.at), state = bkLoading[k] ? (w ? 'Checking for changes…' : 'Loading…') : bkError[k] ? bkError[k] + (w ? ` Showing ${pad(at.getHours())}:${pad(at.getMinutes())}.` : '')
    : w ? `Updated ${pad(at.getHours())}:${pad(at.getMinutes())}` + (w.missing || w.change ? '' : ' · View only') : '';
  const label = wk ? `${short(monday(d))} – ${short(plus(monday(d), 6))}` : longDay(d), now = wk ? k === bkMon(biz()) : v.day === key(biz());
  return `<header><h1>Bookings</h1><button class="btn main" data-do="bkNew">New booking</button></header>
  <div class="bkbar"><button class="btn" data-do="bkMode" data-id="day" aria-pressed="${!wk}">Day</button><button class="btn" data-do="bkMode" data-id="week" aria-pressed="${wk}">Week</button>
    <button class="icon" data-do="bkGo" data-id="${-step}" aria-label="${wk ? 'Previous week' : 'Previous day'}">←</button><button class="bkwhen" data-do="bkPick" aria-label="Choose a date, showing ${label}">${label}<small>${now ? (wk ? 'This week' : 'Today') + ' · ' : ''}Calendar ▾</small></button><button class="icon" data-do="bkGo" data-id="${step}" aria-label="${wk ? 'Next week' : 'Next day'}">→</button></div>
  <button class="share ${bkError[k] ? 'bad' : ''}" data-do="bkRefresh">${esc(state)}</button>
  ${!w ? '' : w.missing ? '<p style="padding:0 16px">There is no reservations sheet for this week yet.</p>' : wk ? bkWeekHtml(w, k) : bkDayHtml(w, d)}`;
}
function bkSum(list) {
  const real = list.filter(b => !/^\s*full\b/i.test(b.x)), c = real.reduce((t, b) => t + bkCovers(b.x), 0), here = real.filter(b => bkTone(b.x) === 'here').length;
  return real.length ? `${real.length} booking${real.length > 1 ? 's' : ''} · ${c} covers${here ? ` · ${here} here` : ''}` : 'No bookings';
}
const bkId = (day, b, tables) => esc([day, tables[b.t].name, b.s].join('|'));
/* The line across today's bookings at the current time, while the sheet's hours last. Rows are 38px under a 40px heading. */
function bkNow(day) {
  const n = new Date(), s = (n.getHours() + n.getMinutes() / 60 - 10) * 2;
  return day === key(n) && s >= 0 && s <= SLOTS ? `top:${Math.round(40 + s * 38) - 1}px` : 'display:none';
}
const bkTick = () => { const l = $('.bknow'); if (l) l.style.cssText = bkNow(V.bk.day); };
setInterval(bkTick, 15000);
function bkDayHtml(w, d) {
  const i = dayIdx(d), day = w.days[i], T = day.tables, CW = BKW, RH = 38, HH = 40, busy = {};
  day.list.forEach(b => { for (let s = b.s; s < b.s + b.n; s++) busy[b.t + ',' + s] = 1; });
  let h = `<p class="bksum">${bkSum(day.list)}</p><div class="bkgrid" data-keep="bk${key(d)}"><div style="width:${56 + T.length * CW}px;height:${HH + SLOTS * RH}px">
    <div class="bkhead"><i></i>${T.map(t => `<b>${esc(t.name)}<small>${t.seats ? 'seats ' + t.seats : ''}</small></b>`).join('')}</div>`;
  for (let s = 0; s < SLOTS; s++) h += `<div class="bkrow"><i>${slot(s)}</i>${T.map((t, c) => busy[c + ',' + s] || !w.change ? '<span></span>' : `<button data-do="bkFree" data-id="${esc(t.name)}|${s}" aria-label="Book table ${esc(t.name)} at ${slot(s)}"></button>`).join('')}</div>`;
  return h + day.list.map(b => `<button class="bk ${bkTone(b.x)}" data-do="bkOpen" data-id="${bkId(key(d), b, T)}" style="left:${56 + b.t * CW + 2}px;top:${HH + b.s * RH + 1}px;width:${CW - 4}px;height:${b.n * RH - 3}px">${esc(b.x)}</button>`).join('') + `<div class="bknow" aria-hidden="true" style="${bkNow(key(d))}"></div></div></div>`;
}
function bkWeekHtml(w, k) {
  return `<div class="scroll bkweek" data-keep="bkw${k}">${w.days.map((day, i) => {
    const d = plus(fromKey(k), i), list = day.list.slice().sort((a, b) => a.s - b.s || a.t - b.t);
    return `<section><button class="bkdate" data-do="bkDate" data-id="${key(d)}"><b>${longDay(d)}</b><span>${bkSum(list)}</span></button>${list.map(b => `<button class="bkline ${bkTone(b.x)}" data-do="bkOpen" data-id="${bkId(key(d), b, day.tables)}"><b>${slot(b.s)}</b><span>${esc(b.x)}<small>Table ${esc(day.tables[b.t].name)}</small></span></button>`).join('')}</section>`;
  }).join('')}</div>`;
}
/* Opening the day shows the evening, or the first booking if that is earlier. */
function bkScroll() {
  const g = $('.bkgrid'); bkDay().unseen = !g && V.bk.mode === 'day'; if (!g) return;
  const w = bkWeek(bkMon(fromKey(V.bk.day))), list = w.days[dayIdx(fromKey(V.bk.day))].list, h = new Date().getHours();
  const first = V.bk.day === key(new Date()) && h >= 11 ? (h - 10) * 2 - 2 : list.length ? Math.min(...list.map(b => b.s)) : 14;
  g.scrollTop = Math.max(0, first) * 38;
  const next = list.filter(b => b.s + b.n > first).map(b => b.t); // no bookings hidden off to the right
  if (next.length) g.scrollLeft = Math.max(0, 56 + (Math.min(...next) + 1) * BKW - g.clientWidth);
}
function bkFind(id) {
  const [day, table, s] = id.split('|'), w = bkWeek(bkMon(fromKey(day))); if (!w || w.missing) return null;
  const D = w.days[dayIdx(fromKey(day))], b = D.list.find(x => x.s === +s && D.tables[x.t].name === table);
  return b && { id, day, table, s: +s, n: b.n, x: b.x, change: w.change };
}
/* Month calendar. Each day shows its covers once that week has been read from its sheet. */
function bkCal() {
  const m = fromKey(V.bk.cal), first = monday(m), today = key(biz()), weeks = []; let bad = '', wait = false;
  for (let d = first; d < new Date(m.getFullYear(), m.getMonth() + 1, 1); d = plus(d, 7)) weeks.push(d);
  const cells = weeks.map(d => {
    const k = key(d), w = bkWeek(k); if (bkLoading[k]) wait = true; else if (bkError[k]) bad = bkError[k];
    return [0, 1, 2, 3, 4, 5, 6].map(i => {
      const x = plus(d, i), id = key(x); if (x.getMonth() !== m.getMonth()) return '<span></span>';
      const list = w && !w.missing ? w.days[i].list.filter(b => !/^\s*full\b/i.test(b.x)) : [], c = list.reduce((t, b) => t + bkCovers(b.x), 0);
      return `<button type="button" data-do="bkDate" data-id="${id}" class="${id === today ? 'now' : ''}" aria-pressed="${id === V.bk.day}" aria-label="${longDay(x)}${list.length ? `, ${list.length} booking${list.length > 1 ? 's' : ''}, ${c} covers` : ''}">${x.getDate()}<small>${list.length ? c || '•' : w ? '' : '·'}</small></button>`;
    }).join('');
  }).join('');
  $('#sheet').innerHTML = `<form data-form="none" id="bkcal"><div class="calhead"><button type="button" class="icon" data-do="bkMonth" data-id="-1" aria-label="Previous month">←</button><h2>${m.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h2><button type="button" class="icon" data-do="bkMonth" data-id="1" aria-label="Next month">→</button></div>
    <div class="cal">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => `<i>${x}</i>`).join('')}${cells}</div>
    <p class="calnote" role="status">${bad ? esc(bad) : wait ? 'Checking the sheets…' : 'Small numbers are covers booked.'}</p>
    <div class="row"><button type="button" class="btn" data-do="bkToday">Today</button><button type="button" class="btn" data-do="bkGo" data-id="7">Next week</button></div>
    <button type="button" class="btn" data-do="closeSheet">Close</button></form>`;
  $('#sheet').hidden = false; return weeks;
}
/* Reads only the weeks of the month that are missing or old. */
function bkMonthShow(d) {
  V.bk.cal = key(new Date(d.getFullYear(), d.getMonth(), 1));
  bkCal().forEach(x => { const w = bkWeek(key(x)); if (!w || Date.now() - w.at > 300000) bkLoad(key(x)); });
  bkCal();
}
const bkRef = b => ({ week: bkMon(fromKey(b.day)), day: dayIdx(fromKey(b.day)), table: b.table, s: b.s });
/* Sends a change and closes the box only when Google has saved it. */
function bkSave(from, to, done) {
  const go = $('#sheet .main'), err = m => { const e = $('#be'); if (e) { e.textContent = m; document.querySelectorAll('#sheet button').forEach(b => b.disabled = false); } else toast(m); };
  document.querySelectorAll('#sheet button').forEach(b => { if (b.dataset.do !== 'closeSheet') b.disabled = true; }); if ($('#be')) $('#be').textContent = 'Saving…'; if (go) go.blur();
  const mark = $('#be');
  bkSend({ action: 'booking', from: from && Object.assign(bkRef(from), { was: from.x }), to: to && Object.assign(bkRef(to), { n: to.n, text: to.x }) }, (reached, text) => {
    const r = bkReply(reached, text);
    if (r.error) { [from, to].forEach(b => b && bkLoad(bkMon(fromKey(b.day)))); const m = r.code === 'offline' ? 'No connection, so this may not have saved. Try again.' : r.error; return mark && mark.isConnected ? err(m) : toast(m); }
    bkKeep(r.weeks); if (mark && mark.isConnected) closeSheet();
    if (to) V.bk = { day: to.day, mode: bkDay().mode }; bkShow(); toast(done);
  });
}
function bkOpen(id) {
  const b = bkFind(id); if (!b) return;
  const here = bkTone(b.x) === 'here', end = b.s + b.n;
  $('#sheet').innerHTML = `<form data-form="none"><h2>Table ${esc(b.table)}, ${longDay(fromKey(b.day))}, ${slot(b.s)}${end < SLOTS ? ' to ' + slot(end) : ''}</h2><p class="bktext">${esc(b.x)}</p><p id="be" role="status" style="color:var(--hot)">${b.change ? '' : 'This week is view only.'}</p>
    ${b.change ? `<button type="button" class="btn main" data-do="bkHere" data-id="${esc(id)}">${here ? 'Not here yet' : 'They are here'}</button><button type="button" class="btn" data-do="bkEdit" data-id="${esc(id)}">Change or move</button><button type="button" class="btn bad" data-do="bkCancel" data-id="${esc(id)}">Cancel booking</button>` : ''}
    <button type="button" class="btn" data-do="closeSheet">Close</button></form>`;
  $('#sheet').hidden = false;
}
let bkEditing = null;
function bkForm(b, edit) {
  bkEditing = edit || null; const opt = (v, l, on) => `<option value="${esc(v)}" ${on ? 'selected' : ''}>${esc(l)}</option>`;
  const times = Array.from({ length: SLOTS }, (_, s) => opt(s, slot(s), s === b.s)).join(''), longs = [1, 2, 3, 4, 5, 6, 8, 10].concat([1, 2, 3, 4, 5, 6, 8, 10].includes(b.n) ? [] : b.n).map(n => opt(n, n / 2 + (n === 2 ? ' hour' : ' hours'), n === b.n)).join('');
  $('#sheet').innerHTML = `<form data-form="book"><h2>${edit ? 'Change booking' : 'New booking'}</h2>
    <div class="row"><label class="fld">Date<input id="bd" type="date" value="${b.day}" required></label><label class="fld">Time<select id="bt">${times}</select></label></div>
    ${edit ? `<label class="fld">Booking<textarea id="bx">${esc(edit.x)}</textarea></label>` : `<div class="row"><label class="fld">Covers<input id="bc" inputmode="numeric" maxlength="3" autocomplete="off"></label><label class="fld">For<select id="bk">${opt('food', 'Food', true)}${opt('drinks', 'Drinks')}</select></label></div>
    <label class="fld">Name<input id="bn" autocomplete="off" autocapitalize="words"></label><label class="fld">Phone<input id="bp" inputmode="tel" autocomplete="off"></label><label class="fld">Allergies and notes<input id="ba" autocomplete="off" autocapitalize="sentences"></label>`}
    <div class="row"><label class="fld">Table<select id="bb" data-want="${esc(b.table || '')}"></select></label><label class="fld">Length<select id="bl">${longs}</select></label></div>
    <p id="be" role="status" style="color:var(--hot)"></p><button class="btn main">${edit ? 'Save changes' : 'Book table'}</button><button type="button" class="btn" data-do="closeSheet">Cancel</button></form>`;
  $('#sheet').hidden = false; bkTables();
}
/* Lists the tables with what is free at that time; unless one was picked, suggests the smallest that fits. */
function bkTables() {
  const sel = $('#bb'), day = $('#bd').value; if (!sel) return; if (!day) { sel.innerHTML = ''; return; }
  const k = bkMon(fromKey(day)), w = bkWeek(k), say = t => { sel.innerHTML = `<option value="">${esc(t)}</option>`; };
  if (!w) { if (!bkError[k]) bkLoad(k); return say(bkError[k] || 'Loading…'); }
  if (w.missing) return say('No sheet for that week'); if (!w.change) return say('That week is view only');
  const D = w.days[dayIdx(fromKey(day))], s = +$('#bt').value, n = +$('#bl').value, need = $('#bx') ? bkCovers($('#bx').value) : +$('#bc').value || 0, e = bkEditing;
  const list = D.tables.filter(t => t.name).map(t => ({ t, free: !D.list.some(b => D.tables[b.t] === t && b.s < s + n && b.s + b.n > s && !(e && e.day === day && e.table === t.name && e.s === b.s)) }));
  const want = sel.dataset.want, fits = list.filter(x => x.free && x.t.seats >= need).sort((a, b) => a.t.seats - b.t.seats)[0], pick = list.some(x => x.free && x.t.name === want) ? want : fits ? fits.t.name : '';
  sel.innerHTML = (pick ? '' : '<option value="">Nothing big enough is free</option>') + list.map(({ t, free }) => `<option value="${esc(t.name)}" ${t.name === pick ? 'selected' : ''} ${free ? '' : 'disabled'}>${esc(t.name)}${free ? t.seats ? ` (seats ${t.seats})` : '' : ' (booked)'}</option>`).join('');
}
document.addEventListener('input', e => {
  if (e.target.closest('[data-form=book]')) $('#be').textContent = '';
  if (e.target.id === 'bb') e.target.dataset.want = e.target.value;
  else if (['bd', 'bt', 'bl', 'bc', 'bx'].includes(e.target.id)) bkTables();
});
function bkSubmit() {
  const g = id => $(id).value.trim(), err = m => { $('#be').textContent = m; };
  if (!g('#bd')) return err('Choose a date.');
  const x = bkEditing ? g('#bx') : [g('#bc') && g('#bc').replace(/\D/g, '') + 'pax', g('#bk'), g('#bn'), g('#ba'), g('#bp')].filter(Boolean).join(' ');
  if (bkEditing ? !x : !+g('#bc').replace(/\D/g, '') || !g('#bn')) return err(bkEditing ? 'Type the booking details.' : 'Enter the number of covers and a name.');
  if (!g('#bb')) return err('Choose a free table.');
  const to = { day: g('#bd'), table: g('#bb'), s: +g('#bt'), n: +g('#bl'), x };
  bkSave(bkEditing, to, `${bkEditing ? 'Saved' : 'Booked'}: table ${to.table}, ${longDay(fromKey(to.day))}, ${slot(to.s)}`);
}
/* ---------- moving tables and repeating rounds ---------- */
function moveTable(from, to) {
  const merging = inUse(to);
  undoAll(merging ? `Table ${from} merged into table ${to}` : `Table ${from} moved to table ${to}`,
    [[S.tables, from], [S.tables, to], [S.notes, from], [S.notes, to]], () => {
      const a = lines(to), b = lines(from), top = Math.max(lastRound(a), lastRound(b));
      /* Line up the latest rounds, so Repeat round covers both parties. */
      [a, b].forEach(l => { const d = top - lastRound(l); l.forEach(x => x.r = (x.r || 0) + d); });
      if (a.length + b.length) S.tables[to] = a.concat(b);
      const p = S.notes[to], q = S.notes[from], join = (k, s) => [p[k], q[k]].filter(Boolean).join(s);
      if (p && q) S.notes[to] = { covers: String((+p.covers || 0) + (+q.covers || 0) || ''), name: join('name', ' + '), allergy: join('allergy', ', ') };
      else if (q) S.notes[to] = q;
      delete S.tables[from]; delete S.notes[from];
    }, () => V.table = from);
  V.table = to;
}
let R = [];
function drawRepeat() {
  const n = R.filter(x => x.on).reduce((t, x) => t + x.qty, 0);
  $('#sheet').innerHTML = `<form data-form="repeat"><h2>Repeat last round</h2><p>Tap to include or leave out.</p><div>${R.map((x, i) => `<button type="button" class="rep" data-do="rtoggle" data-id="${i}" aria-pressed="${x.on}"><i>${x.on ? '✓' : ''}</i><span>${x.qty} × ${esc(x.name)}${x.note ? `<small>${esc(x.note)}</small>` : ''}</span></button>`).join('')}</div>
    <button class="btn main" ${n ? '' : 'disabled'}>${n ? `Add ${n} item${n > 1 ? 's' : ''}` : 'Nothing selected'}</button><button type="button" class="btn" data-do="closeSheet">Cancel</button></form>`;
  $('#sheet').hidden = false;
}
function addRepeat() {
  const add = R.filter(x => x.on), n = V.table; closeSheet();
  undoable('Round repeated', S.tables, n, () => { const round = currentRound(lines(n)); add.forEach(x => addLine(x.name, { drink: x.drink, note: x.note, qty: x.qty, round })); });
  render(); $('.order').scrollTop = 1e6;
}
let noteWas = {};
function saveNote() {
  const v = id => $(id).value.trim(), t = { covers: v('#nc').replace(/\D/g, ''), name: v('#nn'), allergy: v('#na') };
  /* Someone else may have changed the note while this was open: keep their version of any box not edited here. */
  const now = S.notes[V.table] || {}; NOTE.forEach(k => { if (t[k] === (noteWas[k] || '')) t[k] = now[k] || ''; });
  if (t.covers || t.name || t.allergy) S.notes[V.table] = t; else delete S.notes[V.table];
  closeSheet(); save(); render();
}

/* ---------- actions ---------- */
/* A new round starts once everything before it is on the till, or after 10 minutes. */
const lastRound = l => l.reduce((m, x) => Math.max(m, x.r || 0), 0);
function currentRound(l) {
  const recent = l.some(x => !x.done && Date.now() - (x.t || 0) < 6e5);
  return lastRound(l) + (recent ? 0 : 1);
}
function addLine(name, { drink = false, note = '', qty = 1, round } = {}) {
  const l = S.tables[V.table] = lines(V.table), r = round || currentRound(l);
  /* Same item again adds to the quantity, unless that line has a different note, is on the till or is from an earlier round. */
  const same = l.find(x => x.name === name && !x.done && x.note === note && x.r === r);
  if (same) { same.qty += qty; same.t = Date.now(); } else l.push({ id: uid(), name, qty, note, done: false, drink, r, t: Date.now() });
  save(); render();
  const o = $('.order'); if (same) { o.children[l.indexOf(same)].scrollIntoView({ block: 'nearest' }); } else o.scrollTop = o.scrollHeight;
}
/* Clearing removes what was on screen when asked, not what somebody else adds meanwhile. */
function wiper(tables) {
  const was = tables.map(n => [n, lines(n).map(x => x.id), JSON.stringify(S.notes[n])]);
  return () => was.forEach(([n, ids, note]) => {
    S.tables[n] = lines(n).filter(x => !ids.includes(x.id)); if (!S.tables[n].length) delete S.tables[n];
    if (JSON.stringify(S.notes[n]) === note) delete S.notes[n];
  });
}
const line = id => lines(V.table).find(x => x.id === id);
function addItem(c, it, mod) {
  const drink = !/tapa|food|dessert|snack/i.test(c.name) && !/tapas|food|platter|crisps|cup$|syrup|top up/i.test(it.name);
  const put = (name, size) => addLine(name + (size ? ` (${size.toLowerCase()})` : ''), { drink });
  if (it.name === 'Gin & tonic' && it.ask) {
    const go = size => v => put(v ? 'G&T: ' + v : it.name, size);
    sheet({ title: 'Gin & tonic', field: 'Which gin?', buttons: [['Add single', 'main', go('')], ['Add double', 'main', go('double')]] });
  } else if (it.ask) sheet({ title: it.name, field: 'Type the details', buttons: [['Add', 'main', v => put(it.name + (v ? ': ' + v : ''), mod)]] });
  else put(it.name, mod);
}
/* Typing only redraws the results, so the keyboard stays open. */
function showFound() { $('.items').innerHTML = itemsHtml(); $('.items').scrollTop = 0; $('#unfind').hidden = !V.q; }
document.addEventListener('input', e => { if (e.target.id === 'find') { V.q = e.target.value; showFound(); } });
document.addEventListener('focusin', e => { if (e.target.id === 'find') $('.tv').classList.add('finding'); });
document.addEventListener('focusout', e => { if (e.target.id === 'find') setTimeout(() => { const f = $('#find'); if (f && !V.q && document.activeElement !== f) $('.tv').classList.remove('finding'); }, 300); });
function removeLine(id) { const x = line(id); if (x) undoable(x.name + ' removed', S.tables, V.table, () => S.tables[V.table] = lines(V.table).filter(y => y.id !== id)); }
const act = {
  tab(id) {
    V.tab = id; if (id === 'bookings') { render(); bkScroll(); bkFresh(); }
  },
  table(id) { V.table = +id; V.cat = null; V.mod = ''; V.q = ''; },
  back() { handleBack(); },
  cat(id) { V.cat = id; V.mod = ''; V.q = ''; },
  mod(m) { V.mod = V.mod === m ? '' : m; },
  add(id) {
    const c = curCat(), it = c.items.find(i => i.id === id), mod = V.mod; V.mod = '';
    if (isPint(c, it)) sheet({ title: it.name, buttons: [['Pint', 'main', () => addItem(c, it, '')], ['Half', 'main', () => addItem(c, it, 'Half')]] });
    else if (c.sizes && !it.ask) sheet({ title: it.name, buttons: c.sizes.map(z => [z, 'main', () => addItem(c, it, z)]) });
    else addItem(c, it, mod);
    return true;
  },
  /* A search result goes straight on the order. */
  hit(id) {
    const [cid, iid, size] = id.split('|'), c = S.menu.find(x => x.id === cid), it = c && c.items.find(i => i.id === iid);
    V.q = ''; V.mod = ''; if (!it) return; if (it.ask) render(); addItem(c, it, size); return true;
  },
  findCustom() { const v = V.q.trim(); V.q = ''; addLine(v); return true; },
  unfind() { V.q = ''; showFound(); $('#find').value = ''; $('#find').focus(); return true; },
  more(id) { const x = line(id); if (x) x.qty++; },
  less(id) { const x = line(id); if (!x) return; if (x.qty > 1) x.qty--; else removeLine(id); },
  till(id) { const x = line(id); if (x) x.done = !x.done; },
  allTill() { undoable('All marked as on the till', S.tables, V.table, () => lines(V.table).forEach(x => x.done = true)); },
  note(id) {
    const x = line(id); if (!x) return;
    sheet({ title: x.name, field: 'Note, e.g. no garlic', value: x.note, buttons: [['Save note', 'main', v => { const y = line(id); if (y) y.note = v; }], ['Remove from order', 'bad', () => removeLine(id)]] });
  },
  clear() {
    const n = V.table, left = unentered(lines(n)), wipe = wiper([n]);
    sheet({ title: 'Clear everything on table ' + n + '?', text: (left ? `${left} not marked as on the till yet.` : 'Nothing is waiting to go on the till.') + (S.notes[n] ? ' The table note is cleared too.' : ''),
      buttons: [['Clear table ' + n, 'bad', () => { undoAll('Table ' + n + ' cleared', [[S.tables, n], [S.notes, n]], wipe); V.table = 0; }]] });
  },
  clearTables() {
    const open = openTables(), wipe = wiper(open), left = open.filter(n => unentered(lines(n)));
    sheet({ title: 'Clear all tables?', text: `This clears the orders and notes on ${open.length} table${open.length > 1 ? 's' : ''}${S.share ? ', on everyone\'s phone' : ''}. ` +
      (left.length ? `Not everything is marked as on the till for table${left.length > 1 ? 's' : ''} ${left.join(', ')}.` : 'Nothing is waiting to go on the till.'),
      buttons: [['Clear all tables', 'bad', () => undoAll('All tables cleared', [[S, 'tables'], [S, 'notes']], wipe)]] });
  },
  tnote() {
    const t = noteWas = Object.assign({}, S.notes[V.table]), f = (id, label, v, more) => `<label class="fld">${label}<input id="${id}" autocomplete="off" value="${esc(v || '')}" ${more}></label>`;
    $('#sheet').innerHTML = `<form data-form="tnote"><h2>Table ${V.table} note</h2>${f('nc', 'Covers', t.covers, 'inputmode="numeric" maxlength="3"')}
      ${f('nn', 'Name or note', t.name, 'autocapitalize="sentences"')}${f('na', 'Allergies', t.allergy, 'autocapitalize="sentences"')}
      <button class="btn main">Save note</button><button type="button" class="btn" data-do="closeSheet">Cancel</button></form>`;
    $('#sheet').hidden = false; return true;
  },
  move() {
    let g = ''; for (let n = 1; n <= TABLES; n++) g += `<button type="button" data-do="moveTo" data-id="${n}" aria-label="To table ${n}" class="${inUse(n) ? 'used' : ''}" ${n === V.table ? 'disabled' : ''}>${n}</button>`;
    $('#sheet').innerHTML = `<form data-form="none"><h2>Move table ${V.table} to</h2><p>Highlighted tables are in use. Choosing one merges the two orders.</p><div class="pick five">${g}</div>
      <button type="button" class="btn" data-do="closeSheet">Cancel</button></form>`;
    $('#sheet').hidden = false; return true;
  },
  moveTo(id) {
    const to = +id, from = V.table;
    if (!inUse(to)) { closeSheet(); moveTable(from, to); return; }
    sheet({ title: `Merge table ${from} into table ${to}?`, text: `Both orders will be on table ${to}, and table ${from} will be free.`, buttons: [['Merge tables', 'main', () => moveTable(from, to)]] });
    return true;
  },
  repeat() {
    const l = lines(V.table), r = lastRound(l);
    R = l.filter(x => (x.r || 0) === r).map(x => ({ name: x.name, note: x.note, qty: x.qty, drink: x.drink, on: !!x.drink }));
    drawRepeat(); return true;
  },
  rtoggle(i) { R[i].on = !R[i].on; drawRepeat(); return true; },
  bkMode(m) { bkDay().mode = m; render(); bkScroll(); return true; },
  bkPick() { bkMonthShow(fromKey(bkDay().day)); return true; },
  bkMonth(by) { const d = fromKey(V.bk.cal); bkMonthShow(new Date(d.getFullYear(), d.getMonth() + +by, 1)); return true; },
  bkGo(by) { closeSheet(); V.bk.day = key(plus(fromKey(V.bk.day), +by)); render(); bkScroll(); bkFresh(); return true; },
  bkToday() { closeSheet(); V.bk.day = key(biz()); render(); bkScroll(); bkFresh(); return true; },
  bkDate(k) { closeSheet(); V.bk = { day: k, mode: 'day' }; render(); bkScroll(); bkFresh(); return true; },
  bkRefresh() { bkLoad(bkMon(fromKey(V.bk.day))); render(); return true; },
  bkNew() { const w = bkWeek(bkMon(fromKey(bkDay().day))); bkForm({ day: w && !w.missing && !w.change ? key(biz()) : V.bk.day, s: 18, n: 4 }); return true; },
  bkFree(id) { const [table, s] = id.split('|'); bkForm({ day: V.bk.day, table, s: +s, n: 4 }); return true; },
  bkOpen(id) { bkOpen(id); return true; },
  bkEdit(id) { const b = bkFind(id); if (b) bkForm(b, b); else closeSheet(); return true; },
  bkHere(id) {
    const b = bkFind(id); if (!b) { closeSheet(); return true; }
    const here = bkTone(b.x) === 'here', x = here ? b.x.replace(/\s*\byes\b/ig, '').trim() : b.x.trim() + ' yes';
    if (x) bkSave(b, Object.assign({}, b, { x }), here ? 'Marked as not here yet' : 'Marked as here'); return true;
  },
  bkCancel(id) {
    const b = bkFind(id); if (!b) { closeSheet(); return true; }
    $('#sheet').innerHTML = `<form data-form="none"><h2>Cancel this booking?</h2><p class="bktext">${esc(b.x)}</p><p>It is removed from the sheet as well.</p><p id="be" role="status" style="color:var(--hot)"></p>
      <button type="button" class="btn bad" data-do="bkGone" data-id="${esc(id)}">Yes, cancel booking</button><button type="button" class="btn" data-do="closeSheet">Keep it</button></form>`; return true;
  },
  bkGone(id) { const b = bkFind(id); if (b) bkSave(b, null, 'Booking cancelled'); else closeSheet(); return true; },
  share() {
    if (!S.share || S.share.bad) joinSheet();
    else sheet({ title: 'Shared orders', text: shareStatus() + (Object.keys(pending()).length ? ' Leaving now loses changes that have not been sent.' : '') + (OWNER ? staffBookings() : ''), buttons: [['OK', 'main', () => {}],
      ['Leave shared orders', 'bad', () => { disconnect(); S.share = null; S.tables = {}; S.notes = {}; V.table = 0; if (!OWNER) S.bk = S.link = null; }]] });
    return true;
  },
  closeSheet() { closeSheet(); return true; },
  sheetBtn(i) { runSheet(i); return true; },
  undo() { $('#toast').hidden = true; if (undoFn) undoFn(); undoFn = null; }
};
document.addEventListener('click', e => {
  if (e.target.id === 'sheet') return closeSheet();
  const b = e.target.closest('[data-do]'); if (!b) return;
  /* An undo restores a snapshot, so drop it once anything else is changed. */
  if (!['undo', 'tab', 'table', 'back', 'cat', 'unfind', 'week', 'person'].includes(b.dataset.do)) { $('#toast').hidden = true; undoFn = null; }
  if (act[b.dataset.do](b.dataset.id)) return;
  save(); render();
});
document.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.dataset.form === 'sheet') return runSheet(0);
  if (e.target.dataset.form === 'join') return join();
  if (e.target.dataset.form === 'tnote') return saveNote();
  if (e.target.dataset.form === 'repeat') return addRepeat();
  if (e.target.dataset.form === 'none') return;
  if (e.target.dataset.form === 'book') return bkSubmit();
  const v = $('#custom').value.trim(); if (!v) return;
  $('#toast').hidden = true; undoFn = null;
  $('#custom').value = ''; addLine(v); $('#custom').focus();
});
/* Called by the phone's back button; true means it was handled here. */
function handleBack() {
  if (!$('#sheet').hidden) closeSheet();
  else if (V.tab === 'orders' && V.table) V.table = 0;
  else return false;
  render(); return true;
}
render(); connect();

/* ---------- updates ---------- */
let newMenu = null, newApp = false;
function useMenu() {
  if (!newMenu || !$('#sheet').hidden || (document.activeElement && document.activeElement.tagName === 'INPUT') || V.q) return;
  S.menu = buildMenu(newMenu); S.menuV = newMenu.version; newMenu = null; V.cat = null; V.mod = '';
  save(); render(); toast('Menu updated.');
}
async function checkMenu() {
  try {
    const m = await (await fetch('menu.json', { cache: 'no-store' })).json();
    if (m.version > S.menuV && Array.isArray(m.menu) && m.menu.length) { newMenu = m; useMenu(); }
  } catch (e) { /* no signal: try again next time */ }
}
checkMenu();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { newApp = had; });
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (newApp) return location.reload(); // orders are saved, so this only swaps in the new version
  useMenu(); checkMenu();
  if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistration().then(r => r && r.update()).catch(() => {});
});
/* iPhones cover the page with the keyboard instead of shrinking it, so shrink it here. */
if (window.visualViewport) {
  const fit = () => {
    const h = visualViewport.height, kb = window.innerHeight - h > 120;
    document.documentElement.style.setProperty('--h', kb ? h + 'px' : '100%');
    document.body.classList.toggle('kb', kb); if (kb) window.scrollTo(0, 0);
  };
  visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit);
}
