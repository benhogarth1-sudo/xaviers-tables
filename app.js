'use strict';
const TABLES = 20, DAYS = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* Items are written as "colour:name,name|colour:name"; colours follow the buttons on the till.
   A name with "?" after it opens a box to type the details.
   mods: "press first" buttons (one shot). sizes: asked for every time. */
function cat(name, spec, extra) {
  const items = [];
  (spec || '').split('|').filter(Boolean).forEach(g => g.slice(2).split(',').forEach(n =>
    items.push(Object.assign({ id: uid(), name: n.replace('?', ''), c: g[0] }, n.endsWith('?') ? { ask: true } : {}))));
  return Object.assign({ id: uid(), name, items }, extra);
}
const buildMenu = m => m.menu.map(c => cat(c.name, c.items, Object.assign({}, c.mods && { mods: c.mods }, c.sizes && { sizes: c.sizes })));
function save() { if (!store.save(JSON.stringify(S))) toast('Could not save. Check phone storage.'); driveSoon(); }

const lines = n => S.tables[n] || [];
const curCat = () => S.menu.find(c => c.id === V.cat) || S.menu[0];

/* Staff version: tables only. Built by build-staff.py from the main app. */
const store = { save: s => { try { localStorage.setItem('tables', s); return true; } catch (e) { return false; } } };
const driveSoon = () => {};
let testing = null, S = null;
try { S = JSON.parse(localStorage.getItem('tables')); } catch (e) { /* unreadable: start empty */ }
if (!S || typeof S.tables !== 'object') S = { tables: {}, notes: {}, menu: null };
if (!S.menu || !(S.menuV >= MENU.version)) { S.menu = buildMenu(MENU); S.menuV = MENU.version; }
let V = { tab: 'orders', table: +sessionStorage.getItem('table') || 0, cat: null, mod: '' };
const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
function view() {
  sessionStorage.setItem('table', V.table);
  if (V.table) return tableView();
  return tablesView() + (installed ? '' : '<p class="install">To keep this as an app: tap Safari\'s Share button, then <b>Add to Home Screen</b>, and use it from there.</p>');
}
function showNav() { document.getElementById('nav').hidden = true; }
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
  let h = `<header><h1>Tables</h1><button class="btn bad" data-do="clearTables" ${openTables().length ? '' : 'disabled'}>Clear all tables</button></header><div class="tables">`;
  for (let n = 1; n <= TABLES; n++) {
    const l = lines(n), todo = unentered(l);
    h += `<button data-do="table" data-id="${n}" aria-label="Table ${n}" class="${todo ? 'open' : l.length ? 'till' : inUse(n) ? 'seated' : ''}"><b>${n}</b>${S.notes[n] && S.notes[n].allergy ? '<em>Allergy</em>' : ''}${about(n) ? `<span>${esc(about(n))}</span>` : ''}<span>${todo ? todo + ' to enter' : l.length ? 'On till' : ''}</span></button>`;
  }
  return h + '</div>';
}
function tableView() {
  const n = V.table, l = lines(n), c = curCat();
  return `<header style="padding-left:4px"><button class="icon" data-do="back" aria-label="Back">←</button><h1>Table ${n}</h1>
    <button class="btn" data-do="allTill" ${l.some(x => !x.done) ? '' : 'disabled'}>All on till</button>
    <button class="btn bad" data-do="clear" ${inUse(n) ? '' : 'disabled'}>Clear all</button></header>
  <div class="tools"><button class="btn" data-do="tnote">${S.notes[n] ? 'Edit note' : 'Table note'}</button><button class="btn" data-do="move" ${inUse(n) ? '' : 'disabled'}>Move table</button><button class="btn" data-do="repeat" ${l.length ? '' : 'disabled'}>Repeat round</button></div>
  ${S.notes[n] ? `<button class="banner" data-do="tnote">${S.notes[n].allergy ? `<strong>Allergy: ${esc(S.notes[n].allergy)}</strong>` : ''}${about(n) ? `<span>${esc(about(n))}</span>` : ''}</button>` : ''}
  <div class="tv"><div class="order" data-keep="order${n}">${l.length ? l.map(x => `<div class="line ${x.done ? 'done' : ''}">
    <button class="icon" data-do="less" data-id="${x.id}" aria-label="One less ${esc(x.name)}">−</button><span class="q">${x.qty}</span>
    <button class="icon" data-do="more" data-id="${x.id}" aria-label="One more ${esc(x.name)}">+</button>
    <button class="name" data-do="note" data-id="${x.id}">${esc(x.name)}${x.note ? `<small>${esc(x.note)}</small>` : ''}</button>
    <button class="tick" data-do="till" data-id="${x.id}" aria-pressed="${!!x.done}">Till <i>${x.done ? '✓' : ''}</i></button></div>`).join('')
    : '<p>Nothing ordered yet. Tap items below to add them. Tap an item in the order to give it a note.</p>'}</div>
  <div class="chips" data-keep="chips">${S.menu.map(m => `<button data-do="cat" data-id="${m.id}" aria-pressed="${m === c}">${esc(m.name)}</button>`).join('')}</div>
  ${c && c.mods ? `<div class="mods">${c.mods.map(m => `<button data-do="mod" data-id="${esc(m)}" aria-pressed="${V.mod === m}">${esc(V.mod === m ? m + ': now tap the drink' : 'Press first for ' + m.toLowerCase())}</button>`).join('')}</div>` : ''}
  <div class="items" data-keep="items${c ? c.id : ''}">${c && c.items.length ? c.items.map(i => `<button data-do="add" data-id="${i.id}" class="k-${i.c || ''}">${esc(i.name)}</button>`).join('')
    : '<p>No items here yet. Add some in Edit menu.</p>'}</div>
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
  const before = parts.map(([o, k]) => JSON.stringify(o[k]));
  change(); toast(msg, () => {
    parts.forEach(([o, k], i) => { if (before[i] === undefined) delete o[k]; else o[k] = JSON.parse(before[i]); });
    if (after) after();
  });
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
function saveNote() {
  const v = id => $(id).value.trim(), t = { covers: v('#nc').replace(/\D/g, ''), name: v('#nn'), allergy: v('#na') };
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
const line = id => lines(V.table).find(x => x.id === id);
function removeLine(id) { const x = line(id); undoable(x.name + ' removed', S.tables, V.table, () => S.tables[V.table] = lines(V.table).filter(y => y.id !== id)); }
const act = {
  table(id) { V.table = +id; V.cat = null; V.mod = ''; },
  back() { handleBack(); },
  cat(id) { V.cat = id; V.mod = ''; },
  mod(m) { V.mod = V.mod === m ? '' : m; },
  add(id) {
    const c = curCat(), it = c.items.find(i => i.id === id), mod = V.mod; V.mod = '';
    const drink = !/tapa|food|dessert|snack/i.test(c.name) && !/tapas|food|platter|crisps|cup$|syrup|top up/i.test(it.name);
    const put = (name, size) => addLine(name + (size ? ` (${size.toLowerCase()})` : ''), { drink });
    if (it.name === 'Gin & tonic' && it.ask) {
      const go = size => v => put(v ? 'G&T: ' + v : it.name, size);
      sheet({ title: 'Gin & tonic', field: 'Which gin?', buttons: [['Add single', 'main', go('')], ['Add double', 'main', go('double')]] });
    } else if (it.ask) sheet({ title: it.name, field: 'Type the details', buttons: [['Add', 'main', v => put(it.name + (v ? ': ' + v : ''), mod)]] });
    else if (c.sizes) sheet({ title: it.name, buttons: c.sizes.map(z => [z, 'main', () => put(it.name, z)]) });
    else put(it.name, mod);
    return true;
  },
  more(id) { line(id).qty++; },
  less(id) { const x = line(id); if (x.qty > 1) x.qty--; else removeLine(id); },
  till(id) { const x = line(id); x.done = !x.done; },
  allTill() { undoable('All marked as on the till', S.tables, V.table, () => lines(V.table).forEach(x => x.done = true)); },
  note(id) {
    const x = line(id);
    sheet({ title: x.name, field: 'Note, e.g. no garlic', value: x.note, buttons: [['Save note', 'main', v => x.note = v], ['Remove from order', 'bad', () => removeLine(id)]] });
  },
  clear() {
    const n = V.table, left = unentered(lines(n));
    sheet({ title: 'Clear everything on table ' + n + '?', text: (left ? `${left} not marked as on the till yet.` : 'Nothing is waiting to go on the till.') + (S.notes[n] ? ' The table note is cleared too.' : ''),
      buttons: [['Clear table ' + n, 'bad', () => { undoAll('Table ' + n + ' cleared', [[S.tables, n], [S.notes, n]], () => { delete S.tables[n]; delete S.notes[n]; }); V.table = 0; }]] });
  },
  clearTables() {
    const open = openTables(), left = open.filter(n => unentered(lines(n)));
    sheet({ title: 'Clear all tables?', text: `This clears the orders and notes on ${open.length} table${open.length > 1 ? 's' : ''}. ` +
      (left.length ? `Not everything is marked as on the till for table${left.length > 1 ? 's' : ''} ${left.join(', ')}.` : 'Nothing is waiting to go on the till.'),
      buttons: [['Clear all tables', 'bad', () => undoAll('All tables cleared', [[S, 'tables'], [S, 'notes']], () => { S.tables = {}; S.notes = {}; })]] });
  },
  tnote() {
    const t = S.notes[V.table] || {}, f = (id, label, v, more) => `<label class="fld">${label}<input id="${id}" autocomplete="off" value="${esc(v || '')}" ${more}></label>`;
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
  closeSheet() { closeSheet(); return true; },
  sheetBtn(i) { runSheet(i); return true; },
  undo() { $('#toast').hidden = true; if (undoFn) undoFn(); undoFn = null; }
};
document.addEventListener('click', e => {
  if (e.target.id === 'sheet') return closeSheet();
  const b = e.target.closest('[data-do]'); if (!b) return;
  /* An undo restores a snapshot, so drop it once anything else is changed. */
  if (!['undo', 'tab', 'table', 'back', 'cat', 'week', 'person'].includes(b.dataset.do)) { $('#toast').hidden = true; undoFn = null; }
  if (act[b.dataset.do](b.dataset.id)) return;
  save(); render();
});
document.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.dataset.form === 'sheet') return runSheet(0);
  if (e.target.dataset.form === 'tnote') return saveNote();
  if (e.target.dataset.form === 'repeat') return addRepeat();
  if (e.target.dataset.form === 'none') return;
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
render();

/* ---------- updates ---------- */
let newMenu = null, newApp = false;
function useMenu() {
  if (!newMenu || !$('#sheet').hidden || (document.activeElement && document.activeElement.tagName === 'INPUT')) return;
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
