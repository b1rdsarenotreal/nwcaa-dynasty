// Realignment (#/realign): the NWCAA's conferences as a board.
//
// Two modes. Before any sport app has a save in this browser, the board is
// the founding membership: the commissioner adds schools (one at a time, or
// a pasted list), creates conferences and drags schools into them, and each
// change is kept right away in the school directory (IndexedDB
// `nwcaa-realignment`, key 'directory': { schools, conferences }), which the
// sport apps start new leagues from. Once sport apps have saves, it works as
// in the AAU hub: drag schools between conferences, bring schools in, add
// conferences, and save a plan (key 'plan'); each sport's app offers it in
// its next offseason, where the commissioner reviews and applies it (or
// skips it for that sport). The apps mark a plan applied or skipped in their
// own save (`league.realign[planId]`), which this page reads.

import { ctx, app, modal, $, $$, esc, toast, readableOn, schoolLook, assetUrl } from './ui.js?v=20261213140449';
import { logoFor } from './logos.js?v=20261213140449';
import { DIRECTORY_SCHOOLS, DIRECTORY_CONFERENCES, DIRECTORY_VERSION } from './directory.js?v=20261213140449';
import { openApp, appHref } from './live.js?v=20261213140449';
import { SPORTS } from './sports.js?v=20261213140449';

export const REALIGN_KEY = 'nwcaa-realignment';
const OUT = '__out__'; // the "Not in the NWCAA" tray

// The plan lives in its own small IndexedDB database (`nwcaa-realignment`,
// store 'kv', key 'plan'), shared by every app on the site. localStorage is
// only a fallback: the site's localStorage is shared by all the apps and is
// often full (each caches its logo list there), which is why saving there
// failed (Nov. 2026).
const DB = 'nwcaa-realignment';
function idb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function idbDo(mode, fn) {
  const db = await idb();
  try {
    return await new Promise((resolve, reject) => {
      const t = db.transaction('kv', mode), r = fn(t.objectStore('kv'));
      t.oncomplete = () => resolve(r?.result); t.onerror = () => reject(t.error); t.onabort = () => reject(t.error);
    });
  } finally { db.close(); }
}
let planCache; // undefined until read
export function readPlan() { return planCache || null; }
export async function loadPlan() {
  await loadDirectory();
  let p = null;
  try { p = await idbDo('readonly', st => st.get('plan')); } catch { /* fall back */ }
  if (!p) try { p = JSON.parse(localStorage.getItem(REALIGN_KEY) || 'null'); } catch { p = null; }
  return (planCache = p || null);
}
async function writePlan(plan) {
  let ok = false;
  try { await idbDo('readwrite', st => st.put(plan, 'plan')); ok = true; } catch (e) { console.warn('saving the plan failed', e); }
  try { localStorage.setItem(REALIGN_KEY, JSON.stringify(plan)); ok = true; } catch { /* full: the database copy is enough */ }
  if (ok) planCache = plan;
  return ok;
}
// Puts a saved plan's placements into the directory (founding mode only).
async function foldPlan() {
  const plan = readPlan();
  if (!plan) return 0;
  const DS = dirSchools(), DC = dirConfs();
  let n = 0;
  for (const [c, info] of Object.entries(plan.conferences || {})) if (!DC[c]) { dirCache.conferences[c] = { ...info }; n++; }
  const placed = plan.schools || {};
  for (const [school, c] of Object.entries(placed)) {
    const cur = DS[school] || {};
    if (cur.conference === c && !plan.info?.[school]) continue;
    dirCache.schools[school] = { ...cur, ...(plan.info?.[school] || {}), conference: c };
    n++;
  }
  for (const school of plan.left || plan.leaves || []) if (DS[school]?.conference && !placed[school]) { dirCache.schools[school] = { ...DS[school], conference: null }; n++; }
  if (!(await saveDirectory())) return 0;
  await clearPlan();
  return n;
}
async function clearPlan() {
  try { await idbDo('readwrite', st => st.delete('plan')); } catch { /* ignore */ }
  try { localStorage.removeItem(REALIGN_KEY); } catch { /* ignore */ }
  planCache = null;
}

// The commissioner's school directory: the starting list (js/directory.js,
// empty until the owner's list comes in) plus schools and conferences added
// here, kept under key 'directory'. A school: { abbr, mascot, city, color,
// altColor, logo, conference (null: not in the NWCAA yet), sports: [sport ids] }.
let dirCache = { schools: {}, conferences: {} };
export async function loadDirectory() {
  let d = null;
  try { d = await idbDo('readonly', st => st.get('directory')); } catch { /* none yet */ }
  dirCache = { schools: { ...(d?.schools || {}) }, conferences: { ...(d?.conferences || {}) } };
  // A copy saved before this version of js/directory.js (such as the
  // owner's import of the founding list): the built-in list wins for the
  // schools and conferences it has; schools added only here are kept.
  if (d && d.base !== DIRECTORY_VERSION) {
    for (const k of Object.keys(DIRECTORY_SCHOOLS)) delete dirCache.schools[k];
    for (const k of Object.keys(DIRECTORY_CONFERENCES)) delete dirCache.conferences[k];
    await saveDirectory();
  }
  return dirCache;
}
async function saveDirectory() {
  try { await idbDo('readwrite', st => st.put({ ...dirCache, base: DIRECTORY_VERSION }, 'directory')); return true; } catch (e) { console.warn('saving the directory failed', e); toast('This browser would not save the school list.', true); return false; }
}
export const dirSchools = () => ({ ...DIRECTORY_SCHOOLS, ...dirCache.schools });
export const dirConfs = () => ({ ...DIRECTORY_CONFERENCES, ...dirCache.conferences });
// A sport app's dynasty has started once a match is final, its offseason is
// open or it has a second season. Opening an app saves a dynasty right away,
// so a save alone doesn't count: until a season starts, the apps pick up the
// founding list (an unstarted dynasty takes it on its next load).
export const started = l => !!l && (!!l.draft || Object.keys(l.seasons || {}).length > 1 || Object.values(l.seasons || {}).some(se => (se?.games || []).some(g => g?.final)));
const liveStarted = () => (ctx.live || []).filter(x => started(x.league));
// Founding mode: no sport has started a season here yet, so edits go
// straight to the directory.
const founding = () => !liveStarted().length;

const CONF_LINKS = {
  bigten: 'https://content.sportslogos.net/logos/153/4661/full/big_ten_conference_logo_primary_20115933.png',
  ivy: 'https://content.sportslogos.net/logos/153/4824/full/ivy_league_logo_primary_2019_sportslogosnet-9024.png',
  metro: 'https://upload.wikimedia.org/wikipedia/commons/thumb/9/95/METRO_Primary_LtBG.png/500px-METRO_Primary_LtBG.png',
  pac10: 'https://content.sportslogos.net/logos/153/4945/full/pacific-10_conference_logo_wordmark_1995_sportslogosnet-1134.png',
  uaa: 'https://dbukjj6eu5tsf.cloudfront.net/uaasports.info/images/responsive_2023/logo-main.svg',
  wac: 'https://content.sportslogos.net/logos/153/4669/full/western_athletic_conference_logo_primary_19922010.png',
};
const confUrl = u => { const m = /^img\/conf\/(\w+)\.svg$/.exec(u || ''); return assetUrl((m && CONF_LINKS[m[1]]) || u); };

// The NWCAA's all-sports conferences: the directory's, plus any named in the
// apps' saves that several sports share (a conference made by hand).
function currentAlignment() {
  const votes = {}, confInfo = {}, confSports = {};
  for (const { league, sport } of liveStarted()) {
    const teams = league.draft?.teams || league.seasons?.[league.currentYear]?.teams || {};
    for (const [s, t] of Object.entries(teams)) {
      if (!t?.conference || t.conference === 'Independent') continue;
      ((votes[s] ||= {})[t.conference] = (votes[s][t.conference] || 0) + 1);
      (confSports[t.conference] ||= new Set()).add(sport.id);
    }
    for (const [c, info] of Object.entries(league.conferences || {})) if (!info?.retired) confInfo[c] ||= info;
  }
  const allSports = new Set(Object.keys(dirConfs()));
  // A conference several sports share (all of them while fewer than three
  // sport apps have saves, as early in the NWCAA).
  const need = Math.min(3, liveStarted().length || 1);
  for (const [c, set] of Object.entries(confSports)) if (set.size >= need) allSports.add(c);
  const schools = {};
  for (const [s, v] of Object.entries(votes)) {
    const best = Object.entries(v).filter(([c]) => allSports.has(c)).sort((a, b) => b[1] - a[1])[0];
    if (best) schools[s] = best[0];
  }
  // No saves in this browser: the directory's members (not the next crop),
  // and in founding mode every conference in the directory, empty or not.
  const DS = dirSchools(), DC = dirConfs();
  if (!Object.keys(schools).length) for (const [s, x] of Object.entries(DS)) if (!x.crop && x.conference) schools[s] = x.conference;
  const conferences = {};
  for (const c of new Set([...Object.values(schools), ...(founding() ? Object.keys(DC) : [])])) conferences[c] = { ...(confInfo[c] || {}), ...(DC[c] || {}) };
  return { schools, conferences };
}

const look = s => {
  const seen = schoolLook(s), dir = dirSchools()[s] || {};
  return { abbr: seen.abbr || dir.abbr, color: seen.color || dir.color || '#666', altColor: dir.altColor, logo: seen.logo || dir.logo || null, mascot: dir.mascot, city: dir.city };
};
function logo(s, size = 22) {
  const t = look(s), url = logoFor({ school: s, logoOverride: t.logo }, { Penn: 'Pennsylvania' });
  const badge = `<span class="tbadge" style="width:${size}px;height:${size}px;font-size:${Math.max(7, size * 0.38)}px;background:${esc(t.color)};color:${esc(readableOn(t.color))}">${esc((t.abbr || s).slice(0, 4))}</span>`;
  return url ? `<span class="logo" data-fb="${esc(badge)}" style="width:${size}px;height:${size}px"><img src="${esc(url)}" alt="" width="${size}" height="${size}" loading="lazy" onerror="this.parentNode.outerHTML=this.parentNode.dataset.fb"></span>` : badge;
}
const confBadge = (c, info, size = 26) => {
  const badge = `<span class="tbadge" style="width:${size}px;height:${size}px;font-size:${size * 0.32}px;background:${esc(info?.color || '#555')};color:#fff">${esc((info?.abbr || c).slice(0, 4))}</span>`;
  return info?.logo ? `<img class="ra-clogo" src="${esc(confUrl(info.logo))}" alt="" width="${size}" height="${size}" data-fb="${esc(badge)}" onerror="this.outerHTML=this.dataset.fb">` : badge;
};

// The board being edited: schools -> conference, the conferences on it.
let state = null;
function startState() {
  if (founding()) { const base = currentAlignment(); state = { base, stamp: ctx.liveStamp || 0, schools: { ...base.schools }, conferences: { ...base.conferences }, savedId: null }; return; }
  const base = currentAlignment(), saved = readPlan(), stamp = ctx.liveStamp || 0;
  state = saved
    ? { base, stamp, schools: { ...saved.schools }, conferences: { ...base.conferences, ...saved.conferences }, savedId: saved.id }
    : { base, stamp, schools: { ...base.schools }, conferences: { ...base.conferences }, savedId: null };
}

function changes() {
  const { base, schools } = state, out = { joins: [], moves: [], leaves: [], newConfs: [] };
  for (const [s, c] of Object.entries(schools)) {
    if (!base.schools[s]) out.joins.push([s, c]);
    else if (base.schools[s] !== c) out.moves.push([s, base.schools[s], c]);
  }
  for (const s of Object.keys(base.schools)) if (!schools[s]) out.leaves.push(s);
  const baseConfs = new Set(Object.values(base.schools));
  out.newConfs = [...new Set(Object.values(schools))].filter(c => !baseConfs.has(c));
  return out;
}
const sortS = list => [...list].sort((a, b) => a.localeCompare(b));

export function renderRealign() {
  if (planCache === undefined) { app.innerHTML = '<div class="empty">Loading…</div>'; loadPlan().then(() => renderRealign()); return; }
  // Wait for the sport apps' saves to be read (app.js draws again then), so
  // the board doesn't open in founding mode when sports are under way.
  if (!ctx.liveStamp) { app.innerHTML = '<div class="empty">Reading the sport apps…</div>'; return; }
  // The saves are read after the first draw: start again from them unless
  // the board has been edited.
  // A plan saved while the board was in realignment mode before any season
  // started (opening a sport app used to end founding mode): its moves and
  // joins are founding changes, so they go into the school list.
  if (founding() && readPlan() && !ctx.raFolding) { ctx.raFolding = true; foldPlan().then(n => { ctx.raFolding = false; state = null; if (n) toast(`${n} change${n === 1 ? '' : 's'} from the saved plan moved into the founding list.`); renderRealign(); }); return; }
  if (!state || (!state.edited && state.stamp !== (ctx.liveStamp || 0))) startState();
  const found = founding();
  const { schools, conferences, base } = state;
  const DS = dirSchools(), DC = dirConfs();
  const ch = changes(), saved = found ? null : readPlan();
  const members = c => sortS(Object.keys(schools).filter(s => schools[s] === c));
  const order = [...Object.keys(DC).filter(c => conferences[c]), ...Object.keys(conferences).filter(c => !DC[c]).sort()];
  const tag = s => found ? '' : !base.schools[s] ? '<span class="ra-tag join">Joins</span>' : base.schools[s] !== schools[s] ? `<span class="ra-tag move" title="From the ${esc(base.schools[s])}">From ${esc(conferences[base.schools[s]]?.abbr || base.schools[s])}</span>` : '';
  const options = s => `<option value="">Move…</option>${order.filter(c => c !== schools[s]).map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}${schools[s] ? `<option value="${OUT}">Not in the NWCAA</option>` : ''}`;
  const name = s => DS[s] ? `<button class="ra-name ra-edit" data-edit="${esc(s)}" title="Edit ${esc(s)}">${esc(s)}</button>` : `<span class="ra-name">${esc(s)}</span>`;
  const chip = s => `<div class="ra-chip${found ? '' : !base.schools[s] ? ' is-join' : base.schools[s] !== schools[s] ? ' is-move' : ''}" draggable="true" data-school="${esc(s)}">${logo(s)}${name(s)}${tag(s)}<select class="ra-move" data-move="${esc(s)}" aria-label="Move ${esc(s)}">${options(s)}</select></div>`;
  const card = c => {
    const info = conferences[c] || {}, list = members(c), col = info.color || '#2a1446';
    return `<section class="ra-conf" data-drop="${esc(c)}" style="--cc:${esc(col)};--ci:${esc(readableOn(col))}">
      <header class="ra-chead">${confBadge(c, info)}<div><b>${esc(c)}</b><span>${list.length} school${list.length === 1 ? '' : 's'}</span></div>${list.length ? '' : `<button class="btn sm ghost ra-x" data-dropconf="${esc(c)}" title="Remove this conference">✕</button>`}</header>
      <div class="ra-chips">${list.length ? list.map(chip).join('') : '<p class="ra-empty">Drag schools here</p>'}</div>
      <button class="btn sm ghost ra-addhere" data-addto="${esc(c)}">+ Add a school</button></section>`;
  };
  const tray = sortS([...new Set([...Object.keys(DS), ...Object.keys(base.schools)])].filter(s => !schools[s]));
  const q = (ctx.raQuery || '').trim().toLowerCase();
  const shown = tray.filter(s => !q || s.toLowerCase().includes(q));
  const n = ch.joins.length + ch.moves.length + ch.leaves.length;
  const line = (label, list, f) => list.length ? `<div class="ra-group"><h4>${label} <span class="muted">${list.length}</span></h4>${list.map(f).join('')}</div>` : '';
  const confName = c => esc(conferences[c]?.abbr || c);
  const summary = `${line('Joining the NWCAA', ch.joins, ([s, c]) => `<div class="ra-line">${logo(s, 18)}<b>${esc(s)}</b><span class="muted">→ ${confName(c)}</span></div>`)}
    ${line('Changing conferences', ch.moves, ([s, a, b]) => `<div class="ra-line">${logo(s, 18)}<b>${esc(s)}</b><span class="muted">${confName(a)} → ${confName(b)}</span></div>`)}
    ${line('Leaving the NWCAA', ch.leaves, s => `<div class="ra-line">${logo(s, 18)}<b>${esc(s)}</b><span class="muted">from ${confName(base.schools[s])}</span></div>`)}
    ${line('New conferences', ch.newConfs, c => `<div class="ra-line">${confBadge(c, conferences[c], 18)}<b>${esc(c)}</b></div>`)}`;
  // Where each sport stands with the saved plan.
  const status = saved ? (ctx.live || []).map(({ sport, league }) => {
    const st = league.realign?.[saved.id], off = !!league.draft;
    const text = st === 'applied' ? '<span class="ra-st ok">Applied</span>' : st === 'skipped' ? '<span class="ra-st">Skipped</span>' : off ? '<span class="ra-st go">Ready: offseason open</span>' : '<span class="ra-st wait">Next offseason</span>';
    return `<div class="ra-line"><a href="${esc(appHref(sport.id, '#/offseason') || '#')}" data-open="${esc(sport.id)}">${esc(sport.name)}</a><span class="spacer"></span>${text}</div>`;
  }).join('') : '';
  const dirty = !saved || JSON.stringify(sortObj(saved.schools)) !== JSON.stringify(sortObj(schools));
  const total = Object.keys(schools).length;
  const intro = found
    ? `Build the founding NWCAA: add schools (one at a time or a pasted list), create conferences and drag schools into them. Every change is kept in this browser right away, and the sport apps start their leagues from it.`
    : `Drag schools between conferences (or use a school's Move menu), bring schools in from the Not in the NWCAA list, add conferences. Save, and each sport's app offers the changes in its next offseason for you to review and apply.`;
  const bar = found
    ? `<div class="ra-bar card"><b>Founding members</b><span class="muted small">${total} school${total === 1 ? '' : 's'} in ${order.length} conference${order.length === 1 ? '' : 's'} · ${tray.length} not placed</span>
      <span class="spacer"></span>
      <button class="btn" id="ra-newschool">+ New school</button>
      <button class="btn" id="ra-newconf">+ Add a conference</button>
      <button class="btn" id="ra-import">Import a list</button>
      <button class="btn ghost" id="ra-export" ${Object.keys(DS).length ? '' : 'disabled'}>Download list</button></div>`
    : `<div class="ra-bar card"><b>${n ? `${n} change${n === 1 ? '' : 's'}` : 'No changes yet'}</b>
      <span class="muted small">${ch.joins.length} joining · ${ch.moves.length} moving · ${ch.leaves.length} leaving${ch.newConfs.length ? ` · ${ch.newConfs.length} new conference${ch.newConfs.length === 1 ? '' : 's'}` : ''}</span>
      <span class="spacer"></span>
      <button class="btn" id="ra-newschool">+ New school</button>
      <button class="btn" id="ra-newconf">+ Add a conference</button>
      <button class="btn" id="ra-import">Import a list</button>
      <button class="btn ghost" id="ra-export">Download list</button>
      <button class="btn ghost" id="ra-reset" ${n ? '' : 'disabled'}>Start over</button>
      ${saved ? '<button class="btn ghost danger" id="ra-withdraw">Withdraw saved plan</button>' : ''}
      <button class="btn primary" id="ra-save" ${n && dirty ? '' : 'disabled'}>${saved ? 'Save changes for the sports apps' : 'Save for the sports apps'}</button></div>`;
  const emptyBoard = `<div class="ra-start card"><div class="ra-start-mark">${conferenceGlyph()}</div><div><h2>No conferences yet</h2>
      <p class="muted">The NWCAA starts empty until your school list is in. Add schools and conferences here, or paste the whole list at once with <b>Import a list</b> (one school a line: name, abbreviation, mascot, city, color, second color, conference, logo link).</p>
      <div class="row"><button class="btn primary" data-act="import">Import a list</button><button class="btn" data-act="school">+ New school</button><button class="btn" data-act="conf">+ Add a conference</button></div></div></div>`;
  app.innerHTML = `<div class="section-head"><div><div class="kicker">Every sport</div><h1>${found ? 'Membership' : 'Realignment'}</h1></div>
      <span class="muted small">${intro}</span></div>
    ${bar}
    ${saved ? `<p class="small muted">Saved ${esc(new Date(saved.saved).toLocaleString())}${dirty ? ' · <b>you have unsaved changes</b>' : ''}.</p>` : ''}
    <div class="ra-layout">
      <div class="ra-board">${order.length ? order.map(card).join('') : emptyBoard}</div>
      <aside class="ra-side">
        <section class="card ra-tray" data-drop="${OUT}"><h3>Not in the NWCAA</h3><p class="small muted">${tray.length || order.length ? 'Drag a school onto a conference to bring it in; drag a member here to take it out.' : 'Schools you add without a conference wait here.'}</p>
          <input type="text" id="ra-q" placeholder="Find a school…" value="${esc(ctx.raQuery || '')}">
          <div class="ra-chips">${shown.map(s => `<div class="ra-chip out" draggable="true" data-school="${esc(s)}">${logo(s)}${name(s)}${DS[s]?.crop ? `<span class="ra-tag" title="Suggested conference">${esc(DC[DS[s].conference]?.abbr || '')}</span>` : ''}${order.length ? `<select class="ra-move" data-move="${esc(s)}" aria-label="Add ${esc(s)}"><option value="">Add to…</option>${order.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('')}</select>` : ''}</div>`).join('') || `<p class="ra-empty">${tray.length ? 'No schools match.' : 'Every school is placed.'}</p>`}</div></section>
        ${found ? '' : `<section class="card"><h3>Changes</h3>${n || ch.newConfs.length ? summary : '<p class="small muted">Nothing changed from the current alignment.</p>'}</section>`}
        ${saved ? `<section class="card"><h3>In the sports apps</h3>${status || '<p class="small muted">No sport app saves in this browser yet.</p>'}<p class="small muted">Each app shows the plan on its Offseason page, where you see what it means for that sport (schools that don't play it are left out) and apply it.</p></section>` : ''}
      </aside></div>`;
  bind();
  // Asked for from the Data page.
  if (ctx.raOpenImport) { ctx.raOpenImport = false; importModal(); }
}
const sortObj = o => Object.fromEntries(Object.entries(o).sort((a, b) => a[0].localeCompare(b[0])));
const conferenceGlyph = () => `<svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true"><rect x="4" y="8" width="16" height="32" rx="4" fill="none" stroke="currentColor" stroke-width="3"/><rect x="28" y="8" width="16" height="20" rx="4" fill="none" stroke="currentColor" stroke-width="3"/><path d="M8 16h8M8 22h8M8 28h8M32 16h8M32 22h8" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>`;

async function move(s, to) {
  if (!s) return;
  const target = !to || to === OUT ? null : to;
  if (founding()) {
    const cur = dirSchools()[s];
    if (!cur) return;
    dirCache.schools[s] = { ...cur, conference: target };
    if (target && !dirCache.conferences[target] && !DIRECTORY_CONFERENCES[target]) dirCache.conferences[target] = state.conferences[target] || { abbr: target.slice(0, 4).toUpperCase(), color: '#5b2a86' };
    await saveDirectory();
    startState();
    return renderRealign();
  }
  if (!target) delete state.schools[s]; else state.schools[s] = target;
  state.edited = true;
  renderRealign();
}

function bind() {
  let dragging = null;
  $$('.ra-chip').forEach(el => {
    el.addEventListener('dragstart', e => { dragging = el.dataset.school; e.dataTransfer.setData('text/plain', dragging); e.dataTransfer.effectAllowed = 'move'; el.classList.add('dragging'); });
    el.addEventListener('dragend', () => { el.classList.remove('dragging'); $$('.drag-over').forEach(x => x.classList.remove('drag-over')); });
  });
  $$('[data-drop]').forEach(zone => {
    zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('drag-over'); });
    zone.addEventListener('dragleave', e => { if (!zone.contains(e.relatedTarget)) zone.classList.remove('drag-over'); });
    zone.addEventListener('drop', e => { e.preventDefault(); const s = e.dataTransfer.getData('text/plain') || dragging; move(s, zone.dataset.drop); });
  });
  $$('[data-move]').forEach(sel => (sel.onchange = () => sel.value && move(sel.dataset.move, sel.value)));
  $$('[data-addto]').forEach(b => (b.onclick = () => addSchoolModal(b.dataset.addto)));
  $$('[data-edit]').forEach(b => (b.onclick = () => schoolModal(b.dataset.edit)));
  $$('[data-dropconf]').forEach(b => (b.onclick = async () => {
    const c = b.dataset.dropconf;
    delete state.conferences[c];
    if (founding()) { delete dirCache.conferences[c]; await saveDirectory(); startState(); } else state.edited = true;
    renderRealign();
  }));
  $$('[data-open]').forEach(a => (a.onclick = () => openApp(a.dataset.open)));
  $$('[data-act]').forEach(b => (b.onclick = () => ({ import: importModal, school: () => schoolModal(null), conf: newConferenceModal })[b.dataset.act]()));
  const q = $('#ra-q');
  if (q) q.oninput = () => { ctx.raQuery = q.value; const pos = q.selectionStart; renderRealign(); const nq = $('#ra-q'); nq.focus(); nq.setSelectionRange(pos, pos); };
  $('#ra-newconf').onclick = newConferenceModal;
  $('#ra-newschool').onclick = () => schoolModal(null);
  if ($('#ra-import')) $('#ra-import').onclick = importModal;
  if ($('#ra-export')) $('#ra-export').onclick = exportDirectory;
  if ($('#ra-reset')) $('#ra-reset').onclick = () => { if (!confirm('Go back to the current alignment? Unsaved changes are lost.')) return; state.schools = { ...state.base.schools }; state.conferences = { ...state.base.conferences }; state.edited = true; renderRealign(); };
  if ($('#ra-withdraw')) $('#ra-withdraw').onclick = () => { if (!confirm('Withdraw the saved plan? Sports that already applied it keep their changes; the others won\'t see it.')) return; clearPlan().then(() => { startState(); renderRealign(); toast('Plan withdrawn.'); }); };
  if ($('#ra-save')) $('#ra-save').onclick = save;
}

function save() {
  const ch = changes();
  const used = new Set(Object.values(state.schools));
  const conferences = Object.fromEntries(Object.entries(state.conferences).filter(([c]) => used.has(c)).map(([c, i]) => [c, { abbr: i.abbr, color: i.color, altColor: i.altColor, logo: i.logo || null }]));
  const info = {}, DS = dirSchools();
  for (const s of ch.joins.map(x => x[0])) { const d = DS[s]; if (d) info[s] = { abbr: d.abbr, mascot: d.mascot, color: d.color, altColor: d.altColor, city: d.city, logo: d.logo || null, sports: d.sports || null }; }
  const plan = { id: `r${Date.now().toString(36)}`, saved: new Date().toISOString(), schools: { ...state.schools }, conferences, joins: ch.joins.map(x => x[0]), left: ch.leaves, info };
  writePlan(plan).then(ok => {
    if (!ok) return toast('Could not save the plan in this browser.', true);
    state.savedId = plan.id; renderRealign();
    toast('Saved. Each sport\'s app offers it in its next offseason.');
  });
}

function addSchoolModal(conf) {
  const DS = dirSchools();
  const tray = sortS(Object.keys(DS).filter(s => !state.schools[s]));
  const moves = sortS(Object.keys(state.schools).filter(s => state.schools[s] !== conf));
  modal.innerHTML = `<div class="modal-head"><h2>Add a school to the ${esc(conf)}</h2><button class="btn ghost" data-x>✕</button></div>
    <div class="modal-body"><div class="row" style="margin-bottom:10px"><input type="text" id="ras-q" placeholder="Find a school…" style="flex:1"><button class="btn" id="ras-new">+ New school</button></div>
      <div id="ras-list" class="ra-pick"></div></div>`;
  const draw = () => {
    const q = $('#ras-q', modal).value.trim().toLowerCase(), f = s => !q || s.toLowerCase().includes(q);
    const row = (s, note) => `<button class="ra-pickrow" data-pick="${esc(s)}">${logo(s, 22)}<b>${esc(s)}</b><span class="muted small">${note}</span></button>`;
    $('#ras-list', modal).innerHTML = `${tray.filter(f).length ? `<h4>Not in the NWCAA</h4>${tray.filter(f).map(s => row(s, esc(DS[s]?.city || ''))).join('')}` : ''}
      ${moves.filter(f).length ? `<h4>From another conference</h4>${moves.filter(f).map(s => row(s, esc(state.schools[s]))).join('')}` : ''}` || `<p class="muted">${q ? 'No schools match.' : 'No other schools yet.'} Make one with <b>+ New school</b>.</p>`;
    $$('[data-pick]', modal).forEach(b => (b.onclick = () => { modal.close(); move(b.dataset.pick, conf); }));
  };
  $('#ras-q', modal).oninput = draw;
  $('#ras-new', modal).onclick = () => schoolModal(null, conf, $('#ras-q', modal).value.trim());
  $$('[data-x]', modal).forEach(b => (b.onclick = () => modal.close()));
  draw();
  modal.showModal();
  $('#ras-q', modal).focus();
}

// A school's details: new (name null) or an existing one from the directory.
function schoolModal(name, conf = null, typed = '') {
  const DS = dirSchools(), cur = name ? DS[name] || {} : {};
  const order = Object.keys(state.conferences).sort();
  const inConf = name ? (state.schools[name] || null) : conf;
  const sports = new Set(cur.sports || Object.keys(SPORTS));
  modal.innerHTML = `<div class="modal-head"><h2>${name ? `Edit ${esc(name)}` : 'New school'}</h2><button class="btn ghost" data-x>✕</button></div>
    <div class="modal-body stack ra-form">
      <div class="ra-form-grid">
        <label class="field ra-wide">School <input type="text" id="rs-name" value="${esc(name || typed)}" placeholder="e.g. Stanford"></label>
        <label class="field">Abbr. <input type="text" id="rs-abbr" maxlength="5" value="${esc(cur.abbr || '')}" placeholder="STAN"></label>
        <label class="field">Mascot <input type="text" id="rs-mascot" value="${esc(cur.mascot || '')}" placeholder="Cardinal"></label>
        <label class="field ra-wide">City <input type="text" id="rs-city" value="${esc(cur.city || '')}" placeholder="Stanford, Calif."></label>
        <label class="field">Color <input type="color" id="rs-color" value="${esc(/^#[0-9a-f]{6}$/i.test(cur.color || '') ? cur.color : '#5b2a86')}"></label>
        <label class="field">Second color <input type="color" id="rs-alt" value="${esc(/^#[0-9a-f]{6}$/i.test(cur.altColor || '') ? cur.altColor : '#ffffff')}"></label>
        <label class="field ra-wide">Logo link <input type="text" id="rs-logo" value="${esc(cur.logo || '')}" placeholder="https://… (optional)"></label>
        <label class="field ra-wide">Conference <select id="rs-conf"><option value="">Not in the NWCAA yet</option>${order.map(c => `<option value="${esc(c)}" ${c === inConf ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      </div>
      <div><div class="small muted" style="margin-bottom:6px">Sports it sponsors</div><div class="ra-sports">${Object.values(SPORTS).map(sp => `<label class="ra-sport" style="--sc:${esc(sp.color)}"><input type="checkbox" value="${sp.id}" ${sports.has(sp.id) ? 'checked' : ''}> ${esc(sp.name)}</label>`).join('')}</div></div>
    </div>
    <div class="modal-foot">${name && dirCache.schools[name] ? '<button class="btn ghost danger" id="rs-del">Delete school</button>' : ''}<span class="spacer"></span><button class="btn" data-x>Cancel</button><button class="btn primary" id="rs-ok">${name ? 'Save' : 'Add school'}</button></div>`;
  $$('[data-x]', modal).forEach(b => (b.onclick = () => modal.close()));
  $('#rs-ok', modal).onclick = async () => {
    const nn = $('#rs-name', modal).value.trim();
    if (!nn) return toast('Give the school a name.', true);
    if (nn !== name && DS[nn]) return toast(`${nn} is already in the list.`, true);
    const c = $('#rs-conf', modal).value || null;
    const rec = { abbr: $('#rs-abbr', modal).value.trim().toUpperCase() || nn.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase(), mascot: $('#rs-mascot', modal).value.trim(), city: $('#rs-city', modal).value.trim(),
      color: $('#rs-color', modal).value, altColor: $('#rs-alt', modal).value, logo: $('#rs-logo', modal).value.trim() || null,
      conference: founding() ? c : (cur.conference ?? null), sports: $$('.ra-sports input', modal).filter(x => x.checked).map(x => x.value) };
    if (name && nn !== name) { delete dirCache.schools[name]; if (state.schools[name]) { state.schools[nn] = state.schools[name]; delete state.schools[name]; } }
    dirCache.schools[nn] = rec;
    if (!(await saveDirectory())) return;
    modal.close();
    if (founding()) { startState(); renderRealign(); } else move(nn, c || OUT);
    toast(name ? `${nn} saved.` : `${nn} added.`);
  };
  if ($('#rs-del', modal)) $('#rs-del', modal).onclick = async () => {
    if (!confirm(`Delete ${name} from the school list?`)) return;
    delete dirCache.schools[name]; delete state.schools[name];
    await saveDirectory(); modal.close(); if (founding()) startState(); renderRealign();
  };
  modal.showModal();
  $('#rs-name', modal).focus();
}

// A pasted list (CSV or tab-separated, as copied from a spreadsheet) or the
// file "Download list" saves. Columns: school, abbreviation, mascot, city,
// color, second color, conference, logo link (only the name is needed; a
// header row is skipped). Conferences named are created.
const CONF_COLORS = ['#5b2a86', '#c2185b', '#00838f', '#e65100', '#2e7d32', '#283593', '#ad1457', '#6d4c41', '#00695c', '#4527a0', '#bf360c', '#1565c0'];
export function parseSchoolList(text) {
  text = String(text || '').trim();
  if (!text) return { schools: {}, conferences: {} };
  if (text[0] === '{') {
    const d = JSON.parse(text);
    return { schools: d.schools || {}, conferences: d.conferences || {} };
  }
  const rows = text.split(/\r?\n/).map(l => (l.includes('\t') ? l.split('\t') : parseCSV(l)[0] || []).map(x => x.trim())).filter(r => r.some(Boolean));
  if (rows.length && /^(school|name|team)s?$/i.test(rows[0][0])) rows.shift();
  const schools = {}, conferences = {}, hex = v => /^#?[0-9a-f]{6}$/i.test(v || '') ? (v[0] === '#' ? v : `#${v}`) : null;
  let ci = 0;
  for (const [name, abbr, mascot, city, color, alt, conf, logo] of rows) {
    if (!name) continue;
    if (conf && !conferences[conf]) conferences[conf] = { abbr: conf.split(/\s+/).filter(w => /^[A-Z0-9]/.test(w)).map(w => w[0]).join('').slice(0, 4) || conf.slice(0, 4).toUpperCase(), color: CONF_COLORS[ci++ % CONF_COLORS.length], altColor: '#ffffff', logo: null };
    schools[name] = { abbr: (abbr || name.replace(/[^A-Za-z]/g, '').slice(0, 4)).toUpperCase(), mascot: mascot || '', city: city || '', color: hex(color) || '#5b2a86', altColor: hex(alt) || '#ffffff', logo: logo || null, conference: conf || null, sports: Object.keys(SPORTS) };
  }
  return { schools, conferences };
}
function parseCSV(line) {
  const out = [[]]; let f = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; }
    else if (c === '"') q = true; else if (c === ',') { out[0].push(f); f = ''; } else f += c;
  }
  out[0].push(f);
  return out;
}
function importModal() {
  modal.innerHTML = `<div class="modal-head"><h2>Import a school list</h2><button class="btn ghost" data-x>✕</button></div>
    <div class="modal-body stack">
      <p class="small muted" style="margin:0">One school a line, comma or tab separated (paste straight from a spreadsheet): <b>school, abbreviation, mascot, city, color, second color, conference, logo link</b>. Only the name is needed. Conferences are created as they're named. A file saved with Download list works too.</p>
      <textarea id="ri-text" rows="10" placeholder="Stanford, STAN, Cardinal, &quot;Stanford, Calif.&quot;, #8C1515, #FFFFFF, Pacific Conference&#10;UCLA, UCLA, Bruins, &quot;Los Angeles, Calif.&quot;, #2D68C4, #F2A900, Pacific Conference"></textarea>
      <div class="row"><label class="btn">Choose a file… <input type="file" id="ri-file" accept=".csv,.tsv,.txt,.json" hidden></label><span class="spacer"></span><label class="check small"><input type="checkbox" id="ri-replace"> Replace the current list</label></div>
      <div id="ri-preview" class="small muted"></div>
    </div>
    <div class="modal-foot"><span class="spacer"></span><button class="btn" data-x>Cancel</button><button class="btn primary" id="ri-ok" disabled>Import</button></div>`;
  let parsed = null;
  const preview = () => {
    try { parsed = parseSchoolList($('#ri-text', modal).value); } catch { parsed = null; }
    const ns = parsed ? Object.keys(parsed.schools).length : 0, nc = parsed ? Object.keys(parsed.conferences).length : 0;
    $('#ri-preview', modal).textContent = parsed ? (ns ? `${ns} school${ns === 1 ? '' : 's'}${nc ? ` in ${nc} conference${nc === 1 ? '' : 's'}` : ''} ready to import.` : '') : "That doesn't read as a list.";
    $('#ri-ok', modal).disabled = !ns;
  };
  $('#ri-text', modal).oninput = preview;
  $('#ri-file', modal).onchange = async e => { const f = e.target.files[0]; if (f) { $('#ri-text', modal).value = await f.text(); preview(); } };
  $$('[data-x]', modal).forEach(b => (b.onclick = () => modal.close()));
  $('#ri-ok', modal).onclick = async () => {
    if (!parsed) return;
    if ($('#ri-replace', modal).checked) dirCache = { schools: {}, conferences: {} };
    for (const [c, info] of Object.entries(parsed.conferences)) dirCache.conferences[c] = { ...info, ...(dirCache.conferences[c] || {}) };
    for (const [s, info] of Object.entries(parsed.schools)) dirCache.schools[s] = { ...(dirCache.schools[s] || {}), ...info };
    if (!(await saveDirectory())) return;
    modal.close();
    if (!founding()) for (const [s, info] of Object.entries(parsed.schools)) { if (info.conference) { state.schools[s] = info.conference; state.conferences[info.conference] ||= dirCache.conferences[info.conference]; } }
    if (founding()) startState(); else state.edited = true;
    renderRealign();
    toast(`Imported ${Object.keys(parsed.schools).length} schools.`);
  };
  modal.showModal();
}
// The Data page's School list card: download the list (loading it first),
// or open Import a list on this page.
export async function downloadSchoolList() { await loadDirectory(); exportDirectory(); }
export function openSchoolImport() { ctx.raOpenImport = true; if (location.hash === '#/realign') renderRealign(); else location.hash = '#/realign'; }
function exportDirectory() {
  const blob = new Blob([JSON.stringify({ nwcaa: 'school-list', saved: new Date().toISOString(), schools: dirSchools(), conferences: dirConfs() }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `NWCAA-Schools-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function newConferenceModal() {
  const DC = dirConfs();
  const known = Object.keys(DC).filter(c => !state.conferences[c]);
  modal.innerHTML = `<div class="modal-head"><h2>Add a conference</h2><button class="btn ghost" data-x>✕</button></div>
    <div class="modal-body">
      ${known.length ? `<h4 style="margin-top:0">NWCAA conferences</h4><div class="ra-pick">${known.map(c => `<button class="ra-pickrow" data-conf="${esc(c)}">${confBadge(c, DC[c], 26)}<b>${esc(c)}</b></button>`).join('')}</div><h4>Or a new one</h4>` : ''}
      <div class="row" style="display:flex;gap:8px;flex-wrap:wrap;align-items:end"><label class="field" style="flex:2;min-width:180px">Name <input type="text" id="rac-name" placeholder="e.g. Pacific Conference"></label>
      <label class="field" style="width:90px">Abbr. <input type="text" id="rac-abbr" maxlength="5"></label><label class="field">Color <input type="color" id="rac-color" value="${CONF_COLORS[Object.keys(state.conferences).length % CONF_COLORS.length]}"></label>
      <label class="field" style="flex:2;min-width:180px">Logo link <input type="text" id="rac-logo" placeholder="https://… (optional)"></label>
      <button class="btn primary" id="rac-add">Add</button></div></div>`;
  $$('[data-x]', modal).forEach(b => (b.onclick = () => modal.close()));
  $$('[data-conf]', modal).forEach(b => (b.onclick = () => { state.conferences[b.dataset.conf] = { ...DC[b.dataset.conf] }; state.edited = true; modal.close(); renderRealign(); }));
  $('#rac-add', modal).onclick = async () => {
    const name = $('#rac-name', modal).value.trim();
    if (!name) return toast('Give the conference a name.', true);
    if (state.conferences[name]) return toast('That conference is already on the board.', true);
    const abbr = $('#rac-abbr', modal).value.trim().toUpperCase() || name.split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 4);
    const info = { abbr, color: $('#rac-color', modal).value, altColor: '#ffffff', logo: $('#rac-logo', modal).value.trim() || null };
    state.conferences[name] = info;
    dirCache.conferences[name] = info;
    await saveDirectory();
    if (founding()) startState(); else state.edited = true;
    modal.close(); renderRealign();
  };
  modal.showModal();
  $('#rac-name', modal).focus();
}
