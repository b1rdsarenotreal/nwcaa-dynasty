// The bracket editor (#/brackets, the owner's ask, Dec. 2026): build any
// conference tournament format (single elimination with any byes, double
// elimination, pool play to a final or to semifinals, best-of-three series
// in any round, re-seeding after each round, rounds at home fields or the
// host site, or game by game), see it drawn, test it with made-up results, and save it
// to the library the sport apps read (IndexedDB `nwcaa-brackets`, store 'kv',
// key 'library': the hub writes it, the apps only read it). Each app's
// conference tournament format menu lists the saved brackets.

import { app, $, $$, esc, toast } from './ui.js?v=20261213121352';
import { DAYS, DAY_NAMES, TEMPLATES, LIBRARY_DB, validate, simulate, refText, condText, ordinal, gameTime, poolStandings, roundRobin,
  singleElimTemplate, doubleElimTemplate, poolPlayTemplate, finish, newId } from './bracket-core.js?v=20261213121352';

// ---------- the library ----------
function idb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(LIBRARY_DB, 1);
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
let library = null;
async function loadLibrary() {
  try { library = (await idbDo('readonly', st => st.get('library'))) || []; } catch { library = []; }
  return library;
}
async function writeLibrary() {
  try { await idbDo('readwrite', st => st.put(library, 'library')); return true; } catch (e) { console.warn(e); toast('Saving the bracket library failed.', true); return false; }
}

// ---------- page state ----------
const ui = { cur: null, dirty: false, sim: null, tpl: 'single', teams: 8, entry: null, ifNec: true, pools: 2, poolDays: 2, best: [], sites: [], reseed: false, showNew: false };
const clone = x => JSON.parse(JSON.stringify(x));

function summary(br) {
  const pools = br.pools?.length ? `${br.pools.length} pools · ` : '';
  const days = [...new Set(br.games.map(g => g.day))].sort((a, b) => DAYS.indexOf(a) - DAYS.indexOf(b));
  return `${br.teams} teams · ${pools}${br.games.length} games · ${days[0]}–${days[days.length - 1]}`;
}

function fromTemplate() {
  const n = Math.max(2, Math.min(32, ui.teams | 0)), t = ui.tpl;
  const rounds = { best: ui.best, sites: ui.sites };
  if (t === 'single') return singleElimTemplate({ teams: n, reseed: ui.reseed, ...rounds });
  if (t === 'byes') return singleElimTemplate({ teams: n, entry: (ui.entry || []).slice(0, n).concat(Array(Math.max(0, n - (ui.entry || []).length)).fill(1)), reseed: ui.reseed, ...rounds });
  if (t === 'double') return doubleElimTemplate({ teams: n, ifNecessary: ui.ifNec });
  if (t === 'pool-final') return poolPlayTemplate({ teams: n, pools: ui.pools, advance: 'final', poolDays: ui.poolDays, ...rounds });
  if (t === 'pool-semis') return poolPlayTemplate({ teams: n, pools: ui.pools, advance: 'semis', poolDays: ui.poolDays, ...rounds });
  return { teams: n, pools: [], games: [{ key: 'G1', code: 'G1', label: 'Championship', day: 'Sun', order: 1, a: { seed: 0 }, b: { seed: 1 }, sec: 'F', col: 0 }], final: ['G1'] };
}
const TPL_NAME = { single: 'Single elimination', byes: 'Single elimination with byes', double: 'Double elimination', 'pool-final': 'Pool play to a final', 'pool-semis': 'Pool play to semifinals', blank: 'Custom bracket' };

// ---------- the drawing ----------
const BOX_W = 200, BOX_H = 62, COL_W = 236, ROW_H = 76, HEAD = 34;
function drawBoard(br, sim) {
  const days = DAYS.filter(d => br.games.some(g => g.day === d));
  const pos = {};
  const nodes = sim ? Object.fromEntries(sim.nodes.map(n => [n.key, n])) : {};
  let rows = 0;
  days.forEach((d, ci) => {
    const list = br.games.filter(g => g.day === d).sort((a, b) => gameTime(a) - gameTime(b));
    list.forEach((g, ri) => { pos[g.key] = { x: ci * COL_W, y: HEAD + ri * ROW_H }; });
    rows = Math.max(rows, list.length);
  });
  const W = Math.max(1, days.length) * COL_W, H = HEAD + rows * ROW_H;
  const lines = [];
  // A series' winner comes from its last game.
  const seriesLast = k => [...br.games].filter(x => x.series === k).sort((a, b) => gameTime(b) - gameTime(a))[0]?.key;
  for (const g of br.games) for (const r of [g.a, g.b]) {
    const from = r && (r.w || r.l || (r.sw || r.sl ? seriesLast(r.sw || r.sl) : null));
    const src = from && pos[from], to = pos[g.key];
    if (!src || !to) continue;
    const x1 = src.x + BOX_W, y1 = src.y + BOX_H / 2, x2 = to.x, y2 = to.y + BOX_H / 2;
    const mx = x2 > x1 ? x1 + (x2 - x1) / 2 : x1 + 12;
    lines.push(`<path class="${r.l || r.sl ? 'lose' : 'win'}" d="M${x1},${y1} H${mx} V${y2} H${x2}"/>`);
  }
  const fin = new Set(br.final || []);
  const box = g => {
    const p = pos[g.key], n = nodes[g.key];
    const slot = side => {
      if (n?.teams) { const t = n.teams[side === 'a' ? 0 : 1]; return `<span class="${n.winner === t ? 'win' : 'lose'}">${esc(t)}</span>`; }
      return `<span>${esc(refText(br, g[side]))}</span>`;
    };
    const skipped = n?.skip, bye = n && !n.teams && n.winner;
    return `<div class="bk-box ${g.pool ? 'pool' : ''} ${fin.has(g.key) ? 'final' : ''} ${skipped ? 'skip' : ''} ${bye ? 'bye' : ''}" style="left:${p.x}px;top:${p.y}px" data-edit="${esc(g.key)}" title="${esc(condText(br, g))}">
      <div class="bk-code"><b>${esc(g.code)}</b><span>${esc(g.label || '')}</span>${g.site === 'home' ? '<i class="bk-home" title="At the higher seed\'s home field">H</i>' : ''}${g.cond ? '<i title="Only sometimes">*</i>' : ''}</div>
      <div class="bk-slot">${slot('a')}</div><div class="bk-slot">${slot('b')}</div></div>`;
  };
  const heads = days.map((d, i) => `<div class="bk-head" style="left:${i * COL_W}px">${DAY_NAMES[d]}</div>`).join('');
  return `<div class="bk-board-wrap"><div class="bk-board" style="width:${W}px;height:${H}px">${heads}
    <svg class="bk-lines" width="${W}" height="${H}">${lines.join('')}</svg>${br.games.map(box).join('')}</div></div>`;
}

function poolsHtml(br, sim) {
  if (!br.pools?.length) return '';
  const ev = sim ? { seeds: Array.from({ length: br.teams }, (_, i) => `Seed ${i + 1}`), pools: br.pools, nodes: sim.nodes } : null;
  return `<div class="bk-pools">${br.pools.map((p, i) => {
    const st = ev && poolStandings(ev, p.key);
    const rows = st ? st.teams.map((r, k) => `<li><b>${ordinal(k + 1)}</b> ${esc(r.team)} <span class="muted">${r.w}-${r.l} · ${r.f - r.a >= 0 ? '+' : ''}${r.f - r.a}</span></li>`).join('')
      : p.seeds.map(s => `<li>No. ${s + 1} seed</li>`).join('');
    return `<div class="bk-pool"><div class="row"><input type="text" value="${esc(p.name)}" data-pname="${i}" aria-label="Pool name"><span class="spacer"></span>
      <button class="btn sm ghost" data-prr="${i}" title="Replace this pool's games with a round robin">Round robin</button><button class="btn sm ghost danger" data-pdel="${i}" title="Remove pool">✕</button></div>
      <label class="field">Seeds (comma-separated)<input type="text" value="${p.seeds.map(s => s + 1).join(', ')}" data-pseeds="${i}"></label>
      <ol class="bk-pool-list">${rows}</ol></div>`;
  }).join('')}</div>`;
}

// ---------- the games table ----------
function refOptions(br, g, cur) {
  const opts = [];
  const v = r => JSON.stringify(r);
  opts.push(['{"bye":true}', 'Bye']);
  for (let i = 0; i < br.teams; i++) opts.push([v({ seed: i }), `No. ${i + 1} seed`]);
  for (const x of [...br.games].sort((a, b) => gameTime(a) - gameTime(b))) {
    if (x.key === g.key) continue;
    opts.push([v({ w: x.key }), `Winner of ${x.code}`]);
    if (!x.pool) opts.push([v({ l: x.key }), `Loser of ${x.code}`]);
  }
  for (const k of [...new Set(br.games.filter(x => x.series && x.key !== g.key).map(x => x.series))]) { opts.push([v({ sw: k }), `Winner of the ${k} series`]); opts.push([v({ sl: k }), `Loser of the ${k} series`]); }
  // Re-seeds already in the bracket (from a template), each rank of each group.
  const groups = new Map(), walk = r => { if (r?.rs) { groups.set(v(r.of), r.of); r.of.forEach(walk); } };
  br.games.forEach(x => { walk(x.a); walk(x.b); });
  for (const of of groups.values()) for (let k = 1; k <= of.length; k++) opts.push([v({ rs: k, of }), `${refText(br, { rs: k, of })} (of ${of.length})`]);
  for (const p of br.pools || []) for (let k = 1; k <= p.seeds.length; k++) opts.push([v({ pool: p.key, place: k }), `${p.name} ${ordinal(k)}`]);
  if ((br.pools || []).length > 1) for (let place = 1; place <= 2; place++) for (let rank = 1; rank <= br.pools.length; rank++) opts.push([v({ place, rank }), refText(br, { place, rank })]);
  const curV = cur ? v(cur) : '';
  return opts.map(([k, l]) => `<option value='${esc(k)}' ${k === curV ? 'selected' : ''}>${esc(l)}</option>`).join('');
}
function condSelect(br, g) {
  const others = br.games.filter(x => x.key !== g.key).sort((a, b) => gameTime(a) - gameTime(b));
  const c = g.cond || {};
  const kind = c.ifWins ? 'ifWins' : c.split ? 'split' : c.untilWins ? 'untilWins' : '';
  const sel = (attr, val) => `<select data-${attr}="${esc(g.key)}">${others.map(x => `<option value="${esc(x.key)}" ${x.key === val ? 'selected' : ''}>${esc(x.code)}</option>`).join('')}</select>`;
  let extra = '';
  if (kind === 'ifWins') extra = `${sel('cifw', c.ifWins)}<select data-cslot="${esc(g.key)}"><option value="b" ${c.slot !== 'a' ? 'selected' : ''}>if its 2nd team wins</option><option value="a" ${c.slot === 'a' ? 'selected' : ''}>if its 1st team wins</option></select>`;
  if (kind === 'split') extra = `${sel('cs1', c.split[0])}${sel('cs2', c.split[1])}`;
  if (kind === 'untilWins') extra = `<input type="number" min="2" max="4" value="${c.untilWins}" data-cuw="${esc(g.key)}" style="width:52px" title="Wins needed"><input type="text" value="${esc((c.games || []).map(k => br.games.find(x => x.key === k)?.code || k).join(', '))}" data-cug="${esc(g.key)}" placeholder="Games (codes)" style="width:120px">`;
  return `<div class="bk-cond"><select data-ckind="${esc(g.key)}"><option value="">Always played</option><option value="ifWins" ${kind === 'ifWins' ? 'selected' : ''}>Only if … wins game</option><option value="split" ${kind === 'split' ? 'selected' : ''}>Only if two games split</option><option value="untilWins" ${kind === 'untilWins' ? 'selected' : ''}>Series: until N wins</option></select>${extra}</div>`;
}
function gamesTable(br) {
  const rows = [...br.games].sort((a, b) => gameTime(a) - gameTime(b));
  const fin = new Set(br.final || []);
  return `<div class="table-wrap"><table class="bk-table"><thead><tr><th>Code</th><th>Name</th><th>Day</th><th class="num" title="Order within the day">#</th><th>Team 1</th><th>Team 2</th><th>Pool</th><th title="Games with the same series name are one series, best of as many games as it has">Series</th><th title="Host site, or the higher seed's home field">Site</th><th>When</th><th title="Swap home and away from this game">Flip from</th><th title="Can crown the champion">Final</th><th></th></tr></thead><tbody>
    ${rows.map(g => `<tr id="g-${esc(g.key)}">
      <td><input type="text" value="${esc(g.code)}" data-code="${esc(g.key)}" style="width:76px"></td>
      <td><input type="text" value="${esc(g.label || '')}" data-label="${esc(g.key)}" style="width:130px"></td>
      <td><select data-day="${esc(g.key)}">${DAYS.map(d => `<option ${d === g.day ? 'selected' : ''}>${d}</option>`).join('')}</select></td>
      <td><input type="number" value="${g.order ?? 1}" data-order="${esc(g.key)}" style="width:52px"></td>
      <td><select data-ra="${esc(g.key)}">${refOptions(br, g, g.a)}</select></td>
      <td><select data-rb="${esc(g.key)}">${refOptions(br, g, g.b)}</select></td>
      <td><select data-pool="${esc(g.key)}"><option value="">—</option>${(br.pools || []).map(p => `<option value="${esc(p.key)}" ${g.pool === p.key ? 'selected' : ''}>${esc(p.key)}</option>`).join('')}</select></td>
      <td><input type="text" value="${esc(g.series || '')}" data-series="${esc(g.key)}" style="width:64px" placeholder="—"></td>
      <td><select data-site="${esc(g.key)}"><option value="">Host site</option><option value="home" ${g.site === 'home' ? 'selected' : ''}>Home field</option></select></td>
      <td>${condSelect(br, g)}</td>
      <td><select data-flip="${esc(g.key)}"><option value="">—</option>${br.games.filter(x => x.key !== g.key).map(x => `<option value="${esc(x.key)}" ${g.flip === x.key ? 'selected' : ''}>${esc(x.code)}</option>`).join('')}</select></td>
      <td><input type="checkbox" data-final="${esc(g.key)}" ${fin.has(g.key) ? 'checked' : ''}></td>
      <td><button class="btn sm ghost danger" data-gdel="${esc(g.key)}" title="Remove game">✕</button></td></tr>`).join('')}</tbody></table></div>`;
}

// ---------- rendering ----------
function newPanel() {
  const n = Math.max(2, Math.min(32, ui.teams | 0));
  if (!ui.entry || ui.entry.length !== n) { const p = 2 ** Math.ceil(Math.log2(n)); ui.entry = Array.from({ length: n }, (_, i) => (i < p - n ? 2 : 1)); }
  const opt = [];
  if (ui.tpl === 'byes') opt.push(`<div class="bk-entry"><span class="small muted">Round each seed starts in (2 = a bye, 3 = a double bye ...)</span><div class="bk-entry-grid">${ui.entry.map((e, i) => `<label class="field">No. ${i + 1}<select data-entry="${i}">${[1, 2, 3, 4, 5].map(r => `<option value="${r}" ${r === e ? 'selected' : ''}>Round ${r}</option>`).join('')}</select></label>`).join('')}</div></div>`);
  if (ui.tpl === 'double') opt.push(`<label class="check"><input type="checkbox" id="bn-ifnec" ${ui.ifNec ? 'checked' : ''}> "If necessary" game when the elimination-bracket team wins the final</label>`);
  if (ui.tpl.startsWith('pool')) opt.push(`<label class="field">Pools<select id="bn-pools">${[1, 2, 3, 4, 6, 8].filter(k => k <= n / 2).map(k => `<option ${k === ui.pools ? 'selected' : ''}>${k}</option>`).join('')}</select></label><label class="field">Days of pool play<select id="bn-pdays">${[1, 2, 3, 4].map(k => `<option ${k === ui.poolDays ? 'selected' : ''}>${k}</option>`).join('')}</select></label>`);
  if (['single', 'byes'].includes(ui.tpl)) opt.push(`<label class="check" title="After each round the best seed left plays the worst seed left"><input type="checkbox" id="bn-reseed" ${ui.reseed ? 'checked' : ''}> Re-seed after each round</label>`);
  const names = ['single', 'byes', 'pool-final', 'pool-semis'].includes(ui.tpl) ? fromTemplate().roundNames || [] : [];
  if (names.length) opt.push(`<div class="bk-rounds"><span class="small muted">Each round: one game or a best-of-three series, at the tournament's host site or the higher seed's home field.</span>
    <table class="bk-round-table"><thead><tr><th>Round</th><th>Games</th><th>Where</th></tr></thead><tbody>${names.map((nm, r) => `<tr><td>${esc(nm)}</td>
      <td><select data-rbest="${r}"><option value="1">One game</option><option value="3" ${ui.best[r] === 3 ? 'selected' : ''}>Best of three</option></select></td>
      <td><select data-rsite="${r}"><option value="host">Host site</option><option value="home" ${ui.sites[r] === 'home' ? 'selected' : ''}>Higher seed's home field</option></select></td></tr>`).join('')}</tbody></table></div>`);
  return `<div class="card bk-new"><h2>New bracket</h2>
    <div class="row"><label class="field">Start from<select id="bn-tpl">${TEMPLATES.map(([k, l]) => `<option value="${k}" ${k === ui.tpl ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
    <label class="field">Teams<input type="number" id="bn-teams" min="2" max="32" value="${n}" style="width:70px"></label>${opt.filter(o => !o.startsWith('<div')).join('')}</div>
    ${opt.filter(o => o.startsWith('<div')).join('')}
    <div class="row" style="margin-top:10px"><button class="btn primary" id="bn-make">Create</button><button class="btn ghost" id="bn-cancel">Cancel</button></div></div>`;
}

export async function renderBrackets() {
  if (!library) { app.innerHTML = '<div class="empty">Loading the bracket library…</div>'; await loadLibrary(); }
  const br = ui.cur;
  const libHtml = library.length ? library.map(b => `<button class="bk-lib-item ${br?.id === b.id ? 'active' : ''}" data-open="${esc(b.id)}"><b>${esc(b.name)}</b><span class="small muted">${esc(summary(b))}</span></button>`).join('')
    : '<p class="muted small">No brackets yet. Start one from a template.</p>';
  let editor = '';
  if (br) {
    const v = validate(br), sim = ui.sim;
    editor = `<div class="card">
      <div class="row"><input type="text" id="bk-name" value="${esc(br.name)}" class="bk-name" aria-label="Bracket name"><span class="muted">${esc(summary(br))}</span><span class="spacer"></span>
        ${ui.dirty ? '<span class="badge">Not saved</span>' : ''}<button class="btn primary" id="bk-save" ${v.errors.length ? 'disabled title="Fix the problems first"' : ''}>Save to library</button>
        <button class="btn" id="bk-test">Test run</button><button class="btn ghost" id="bk-dup">Duplicate</button><button class="btn ghost danger" id="bk-del">Delete</button><button class="btn ghost" id="bk-close">Close</button></div>
      ${v.errors.length ? `<div class="hint warn small"><b>Fix before saving:</b><ul>${v.errors.map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}
      ${v.warnings.length ? `<div class="hint small"><ul>${v.warnings.map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}
      ${sim ? `<div class="hint small">Test run with made-up results: ${sim.champion ? `<b>${esc(sim.champion)}</b> wins the title` : '<b>no champion</b>'} after ${sim.played} games (most for one team: ${sim.maxGames}).${sim.stuck.length ? ` <span class="bad">Never played: ${esc(sim.stuck.join(', '))}.</span>` : ''}${sim.heavy.length ? ` <span class="bad">${esc(sim.heavy.slice(0, 4).join('; '))}.</span>` : ''} <button class="btn sm ghost" id="bk-clear">Clear</button></div>` : ''}
      ${poolsHtml(br, sim)}
      ${drawBoard(br, sim)}
      <p class="small muted">Solid lines carry winners, dashed lines losers. Gold boxes can crown the champion; * marks a game that's only played sometimes. Click a box to find it in the table.</p>
    </div>
    <div class="card"><div class="row"><h2 style="margin:0">Games</h2><span class="spacer"></span><button class="btn sm" id="bk-addpool">+ Pool</button><button class="btn sm" id="bk-addgame">+ Game</button>
      <label class="field" style="flex-direction:row;align-items:center;gap:6px">Teams<input type="number" id="bk-teams" min="2" max="32" value="${br.teams}" style="width:64px"></label></div>
      ${gamesTable(br)}
      <p class="small muted">A game waits on the games it names, so it must come later (by day, then #). Pool games count in their pool's standings: wins, then head to head between two tied teams, then run (goal, point) difference, then fewer allowed, then the better seed. The champion is the winner of the last game ticked Final that's played.</p></div>`;
  }
  app.innerHTML = `<div class="section-head"><h1>Bracket editor</h1><span class="muted">Build conference tournament formats once; every sport app can use them (Standings → a conference → Commissioner → Tournament format).</span></div>
    <div class="bk-layout"><aside class="card bk-lib"><div class="row"><h2 style="margin:0">Library</h2><span class="spacer"></span><button class="btn sm primary" id="bk-new">+ New</button></div>${libHtml}</aside>
      <div class="bk-main">${ui.showNew ? newPanel() : ''}${editor || (ui.showNew ? '' : '<div class="card"><p class="muted">Open a bracket from the library, or start a new one.</p></div>')}</div></div>`;
  bind();
}

function touch() { ui.dirty = true; ui.sim = null; renderBrackets(); }
function bind() {
  const br = ui.cur;
  $('#bk-new').onclick = () => { ui.showNew = true; renderBrackets(); };
  $$('[data-open]').forEach(b => (b.onclick = () => {
    if (ui.dirty && !confirm('Leave this bracket without saving?')) return;
    ui.cur = clone(library.find(x => x.id === b.dataset.open)); ui.dirty = false; ui.sim = null; ui.showNew = false; renderBrackets();
  }));
  if (ui.showNew) {
    $('#bn-tpl').onchange = e => { ui.tpl = e.target.value; renderBrackets(); };
    $('#bn-teams').onchange = e => { ui.teams = Math.max(2, Math.min(32, +e.target.value || 8)); renderBrackets(); };
    $$('[data-entry]').forEach(s => (s.onchange = () => { ui.entry[+s.dataset.entry] = +s.value; }));
    if ($('#bn-ifnec')) $('#bn-ifnec').onchange = e => { ui.ifNec = e.target.checked; };
    if ($('#bn-pools')) $('#bn-pools').onchange = e => { ui.pools = +e.target.value; };
    if ($('#bn-pdays')) $('#bn-pdays').onchange = e => { ui.poolDays = +e.target.value; };
    if ($('#bn-reseed')) $('#bn-reseed').onchange = e => { ui.reseed = e.target.checked; };
    $$('[data-rbest]').forEach(el => (el.onchange = () => { ui.best[+el.dataset.rbest] = +el.value; }));
    $$('[data-rsite]').forEach(el => (el.onchange = () => { ui.sites[+el.dataset.rsite] = el.value; }));
    $('#bn-cancel').onclick = () => { ui.showNew = false; renderBrackets(); };
    $('#bn-make').onclick = () => {
      if (ui.dirty && !confirm('Leave this bracket without saving?')) return;
      const b = fromTemplate();
      ui.cur = finish({ ...b, id: newId() }, `${TPL_NAME[ui.tpl]} (${b.teams} teams)`);
      ui.dirty = true; ui.sim = null; ui.showNew = false; renderBrackets();
    };
  }
  if (!br) return;
  const G = k => br.games.find(g => g.key === k);
  $('#bk-name').onchange = e => { br.name = e.target.value.trim() || 'Untitled bracket'; ui.dirty = true; renderBrackets(); };
  $('#bk-teams').onchange = e => { br.teams = Math.max(2, Math.min(32, +e.target.value || br.teams)); touch(); };
  $('#bk-save').onclick = async () => {
    const out = finish(br, br.name);
    const i = library.findIndex(x => x.id === out.id);
    if (i >= 0) library[i] = out; else library.push(out);
    if (await writeLibrary()) { ui.cur = clone(out); ui.dirty = false; toast(`Saved “${out.name}”. The sport apps list it as a tournament format.`); renderBrackets(); }
  };
  $('#bk-test').onclick = () => { ui.sim = simulate(br); renderBrackets(); };
  if ($('#bk-clear')) $('#bk-clear').onclick = () => { ui.sim = null; renderBrackets(); };
  $('#bk-dup').onclick = () => { ui.cur = { ...clone(br), id: newId(), name: `${br.name} (copy)` }; ui.dirty = true; ui.sim = null; renderBrackets(); };
  $('#bk-close').onclick = () => { if (ui.dirty && !confirm('Close without saving?')) return; ui.cur = null; ui.dirty = false; ui.sim = null; renderBrackets(); };
  $('#bk-del').onclick = async () => {
    if (!confirm(`Delete “${br.name}” from the library? Seasons already using it keep their copy.`)) return;
    library = library.filter(x => x.id !== br.id); await writeLibrary(); ui.cur = null; ui.dirty = false; renderBrackets();
  };
  $('#bk-addgame').onclick = () => {
    let i = br.games.length + 1; while (G(`G${i}`)) i++;
    const last = [...br.games].sort((a, b) => gameTime(b) - gameTime(a))[0];
    br.games.push({ key: `G${i}`, code: `G${i}`, label: '', day: last?.day || 'Sun', order: (last?.order || 0) + 1, a: { seed: 0 }, b: { seed: 1 }, sec: 'W', col: 0 });
    touch();
  };
  $('#bk-addpool').onclick = () => {
    const letters = 'ABCDEFGH', key = [...letters].find(l => !(br.pools || []).some(p => p.key === l));
    if (!key) return;
    (br.pools ||= []).push({ key, name: `Pool ${key}`, seeds: [] });
    touch();
  };
  $$('[data-pname]').forEach(inp => (inp.onchange = () => { br.pools[+inp.dataset.pname].name = inp.value.trim() || br.pools[+inp.dataset.pname].name; touch(); }));
  $$('[data-pseeds]').forEach(inp => (inp.onchange = () => {
    br.pools[+inp.dataset.pseeds].seeds = inp.value.split(/[\s,]+/).map(x => parseInt(x, 10) - 1).filter(x => x >= 0 && x < br.teams);
    touch();
  }));
  $$('[data-pdel]').forEach(b => (b.onclick = () => {
    const p = br.pools[+b.dataset.pdel];
    br.games = br.games.filter(g => g.pool !== p.key);
    br.pools.splice(+b.dataset.pdel, 1);
    touch();
  }));
  $$('[data-prr]').forEach(b => (b.onclick = () => {
    const p = br.pools[+b.dataset.prr];
    const old = br.games.filter(g => g.pool === p.key), day = old[0]?.day || 'Fri';
    br.games = br.games.filter(g => g.pool !== p.key);
    roundRobin(p.seeds).forEach((round, ri) => round.forEach(([x, y], gi) => br.games.push({ key: `${p.key}${ri + 1}-${gi + 1}`, code: `${p.key}${ri * round.length + gi + 1}`, label: p.name, day, order: ri * 10 + gi + 1, a: { seed: x }, b: { seed: y }, pool: p.key, sec: 'P', col: ri })));
    touch();
  }));
  const on = (attr, fn) => $$(`[data-${attr}]`).forEach(el => (el.onchange = () => { const g = G(el.dataset[attr]); if (g) { fn(g, el); touch(); } }));
  on('code', (g, el) => { g.code = el.value.trim() || g.key; });
  on('label', (g, el) => { g.label = el.value.trim(); });
  on('day', (g, el) => { g.day = el.value; });
  on('order', (g, el) => { g.order = +el.value || 0; });
  on('ra', (g, el) => { g.a = JSON.parse(el.value); });
  on('rb', (g, el) => { g.b = JSON.parse(el.value); });
  on('pool', (g, el) => { if (el.value) g.pool = el.value; else delete g.pool; });
  on('flip', (g, el) => { if (el.value) g.flip = el.value; else delete g.flip; });
  on('series', (g, el) => { const v = el.value.trim(); if (v) g.series = v; else delete g.series; });
  on('site', (g, el) => { if (el.value === 'home') g.site = 'home'; else delete g.site; });
  on('final', (g, el) => {
    const set = new Set(br.final || []);
    if (el.checked) set.add(g.key); else set.delete(g.key);
    br.final = br.games.filter(x => set.has(x.key)).sort((a, b) => gameTime(a) - gameTime(b)).map(x => x.key);
  });
  on('ckind', (g, el) => {
    const prev = [...br.games].filter(x => x.key !== g.key && gameTime(x) <= gameTime(g)).sort((a, b) => gameTime(b) - gameTime(a));
    if (!el.value) delete g.cond;
    else if (el.value === 'ifWins') g.cond = { ifWins: prev[0]?.key || br.games[0].key, slot: 'b' };
    else if (el.value === 'split') g.cond = { split: [prev[1]?.key || br.games[0].key, prev[0]?.key || br.games[0].key] };
    else g.cond = { untilWins: 2, games: prev.slice(0, 2).map(x => x.key).reverse() };
  });
  on('cifw', (g, el) => { g.cond.ifWins = el.value; });
  on('cslot', (g, el) => { g.cond.slot = el.value; });
  on('cs1', (g, el) => { g.cond.split[0] = el.value; });
  on('cs2', (g, el) => { g.cond.split[1] = el.value; });
  on('cuw', (g, el) => { g.cond.untilWins = Math.max(2, +el.value || 2); });
  on('cug', (g, el) => { g.cond.games = el.value.split(/[\s,]+/).map(c => br.games.find(x => x.code === c || x.key === c)?.key).filter(Boolean); });
  $$('[data-gdel]').forEach(b => (b.onclick = () => {
    const k = b.dataset.gdel;
    br.games = br.games.filter(g => g.key !== k);
    br.final = (br.final || []).filter(x => x !== k);
    touch();
  }));
  $$('[data-edit]').forEach(el => (el.onclick = () => {
    const row = document.getElementById(`g-${el.dataset.edit}`);
    if (row) { row.scrollIntoView({ behavior: 'smooth', block: 'center' }); row.classList.add('flash'); setTimeout(() => row.classList.remove('flash'), 1400); }
  }));
}
