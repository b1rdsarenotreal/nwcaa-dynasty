// Logic tests: run with `node tests/logic.test.mjs`
// The fixtures are real women's backups from the owner's AAU dynasty apps
// (two simulated seasons each, trimmed and gzipped), on the same engine the
// NWCAA apps will use, until NWCAA apps have saves of their own.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { detectSport, isDynastyBackup, SPORTS } from '../js/sports.js';
import { extractDynasty, resultFor, winnerOf } from '../js/extract.js';
import { emptyHistory, mergeDynasty, isHistoryBackup, repairHistory } from '../js/store.js';
import { cupStandings, cupYears, finishPoints } from '../js/cup.js';
import { APPS, appFor, appHref } from '../js/live.js';

const t0 = Date.now();
let n = 0;
const check = (name, fn) => { try { fn(); } catch (e) { console.error(`✗ ${name}`); throw e; } n++; };
const FX = new URL('./fixtures/', import.meta.url);
const load = f => JSON.parse(gunzipSync(readFileSync(new URL(f, FX))).toString());
const files = readdirSync(FX).filter(f => f.endsWith('.json.gz'));
const backups = Object.fromEntries(files.map(f => [f.replace('.json.gz', ''), load(f)]));

check('every dynasty backup is recognized as its sport', () => {
  const want = { 'volleyball-women': 'w-volleyball', 'softball-softball': 'softball', 'soccer-women': 'w-soccer', 'fhockey-women': 'field-hockey',
    'basketball-women': 'w-basketball', 'lacrosse-women': 'w-lacrosse', 'hockey-women': 'w-hockey',
    // One simulated season from each NWCAA app with no AAU original (Dec. 2026).
    'wpolo-nwcaa': 'water-polo', 'tennis-nwcaa': 'tennis', 'beach-nwcaa': 'beach-volleyball' };
  assert.equal(files.length, 10);
  for (const [k, lg] of Object.entries(backups)) {
    assert.ok(isDynastyBackup(lg));
    const { sport, sure } = detectSport(lg);
    assert.equal(sport.id, want[k], k);
    assert.ok(sure);
  }
  // Renamed dynasties are still found by their results.
  const renamed = { ...backups['soccer-women'], name: 'My League' };
  assert.equal(detectSport(renamed).sport.id, 'w-soccer');
  // A new sport with no results yet: a guess, flagged as unsure.
  const unknown = detectSport({ name: "NWCAA Rowing", seasons: { 2030: { teams: {}, games: [] } } });
  assert.ok(!unknown.sure && unknown.sport.custom && unknown.sport.gender === 'women' && /Rowing/.test(unknown.sport.name));
  // The NWCAA apps tag their sport, including the three new ones.
  for (const [tag, id] of [['beach-volleyball', 'beach-volleyball'], ['tennis', 'tennis'], ['water-polo', 'water-polo'], ['volleyball', 'w-volleyball'], ['hockey', 'w-hockey']])
    assert.equal(detectSport({ name: 'My League', sport: tag, seasons: {} }).sport.id, id, tag);
  // By name, before any results.
  assert.equal(detectSport({ name: 'NWCAA Beach Volleyball', seasons: {} }).sport.id, 'beach-volleyball');
  assert.equal(detectSport({ name: 'NWCAA Volleyball', seasons: {} }).sport.id, 'w-volleyball');
  assert.equal(detectSport({ name: 'NWCAA Water Polo', seasons: {} }).sport.id, 'water-polo');
  assert.equal(detectSport({ name: 'NWCAA Tennis', seasons: {} }).sport.id, 'tennis');
  assert.equal(Object.keys(SPORTS).length, 10);
  assert.ok(Object.values(SPORTS).every(s => s.gender === 'women' && s.color && s.season && s.tag));
  // Backups saved before the apps tagged their sport, with a plain name:
  // every sport is told by its line scores (women's basketball's four
  // quarters aren't volleyball sets; lacrosse scores more than field hockey).
  for (const [k, lg] of Object.entries(backups)) {
    if (k.endsWith('-nwcaa')) continue; // the new sports are told by their tag
    const want = detectSport(lg).sport.id;
    assert.equal(detectSport({ ...lg, sport: undefined, name: 'My League' }).sport.id, want, `${k} without its tag`);
  }
  assert.ok(!isDynastyBackup({ schools: {} }));
});

check('results follow each sport\'s rules', () => {
  const pkGame = { home: 'A', away: 'B', homeR: 1, awayR: 1, pk: { home: 4, away: 3 } };
  assert.equal(winnerOf(pkGame), 'A');
  assert.equal(resultFor(pkGame, 'A', SPORTS['w-soccer']), 'T', 'soccer: a shootout is a tie in the record');
  assert.equal(resultFor(pkGame, 'A', SPORTS['field-hockey']), 'W', 'field hockey: the shootout winner gets the win');
  assert.equal(resultFor(pkGame, 'B', SPORTS['field-hockey']), 'L');
  assert.equal(resultFor(pkGame, 'A', SPORTS['water-polo']), 'W', 'water polo: the shootout winner gets the win too');
});

const H = emptyHistory();
const ext = {};
for (const [k, lg] of Object.entries(backups)) { const sport = detectSport(lg).sport; ext[sport.id] = extractDynasty(lg, sport); mergeDynasty(H, ext[sport.id], { fileName: k }); }

check('each season\'s champions, records and finishes', () => {
  for (const [id, e] of Object.entries(ext)) {
    assert.deepEqual(Object.keys(e.years), ['2030', '2031'], id);
    for (const s of Object.values(e.years)) {
      assert.ok(s.complete && s.champion && s.runnerUp && s.champion !== s.runnerUp, id);
      const c = s.teams[s.champion];
      assert.equal(c.finish, 'champion');
      assert.equal(s.teams[s.runnerUp].finish, 'runner-up');
      assert.ok(c.w > c.l, `${id}: the champion has a winning record`);
      assert.equal(Object.values(s.teams).filter(t => t.finish).length, s.fieldSize, `${id}: every team in the field has a finish`);
      assert.ok(Object.values(s.teams).every(t => t.w + t.l + t.t > 0), `${id}: everyone played`);
      assert.ok(Object.keys(s.regChamps).length > 0, `${id}: regular-season champions`);
    }
  }
  // Soccer and ice hockey have ties; field hockey, basketball and lacrosse never do.
  for (const id of ['w-soccer', 'w-hockey']) assert.ok(Object.values(ext[id].years[2031].teams).some(t => t.t > 0), id);
  for (const id of ['field-hockey', 'w-basketball', 'w-lacrosse']) assert.ok(Object.values(ext[id].years[2031].teams).every(t => t.t === 0), id);
  assert.equal(ext['w-basketball'].years[2031].finalsName, 'Final Four');
  assert.equal(ext['w-hockey'].years[2031].finalsName, 'Frozen Four');
  // Conference tournament champions where the sport has them.
  assert.ok(Object.keys(ext.softball.years[2031].confTChamps).length > 0);
  assert.equal(Object.keys(ext['field-hockey'].years[2031].confTChamps).length, 4);
  // Coaches and conferences come along.
  const champ = ext.softball.years[2030].champion, t = ext.softball.years[2030].teams[champ];
  assert.ok(t.coach && t.conf);
});

check('the all-sports cup', () => {
  assert.deepEqual(cupYears(H), [2030, 2031]);
  const c = cupStandings(H, 2031);
  assert.equal(c.sports.length, 10);
  assert.deepEqual(c.sports.map(x => x.id), Object.keys(SPORTS).filter(id => ext[id]), 'in season order');
  const champs = Object.values(H.dynasties).map(d => d.years[2031].champion);
  for (const x of c.schools) assert.equal(x.total, Object.values(x.bySport).reduce((a, b) => a + b, 0));
  assert.ok(c.schools[0].total >= c.schools[1].total);
  assert.ok(champs.every(t => c.schools.find(x => x.school === t).total >= 100));
  // Conference totals are their members' points.
  const conf = c.conferences.find(x => x.conf === 'Big Ten');
  assert.ok(conf.total > 0 && conf.schools > 5);
  assert.equal(finishPoints({ finish: 'field', natW: 10 }), 50, 'the field bonus is capped');
  assert.equal(finishPoints({}), 0);
});

check('uploading again replaces seasons and keeps older ones', () => {
  const h = emptyHistory();
  const lg = backups['soccer-women'], sport = detectSport(lg).sport;
  mergeDynasty(h, extractDynasty(lg, sport));
  // A newer file that only has 2031 (2030 dropped) with a changed champion.
  const newer = JSON.parse(JSON.stringify(lg));
  delete newer.seasons[2030];
  newer.seasons[2031].post.champion = 'Stanford';
  const r = mergeDynasty(h, extractDynasty(newer, sport));
  assert.deepEqual(r, { added: 0, updated: 1, kept: 1 });
  assert.equal(h.dynasties['w-soccer'].years[2031].champion, 'Stanford');
  assert.ok(h.dynasties['w-soccer'].years[2030]);
  assert.ok(isHistoryBackup(h) && !isHistoryBackup(lg));
});

check('a season in progress is kept but not scored', () => {
  const lg = JSON.parse(JSON.stringify(backups['fhockey-women']));
  const s = lg.seasons[2031];
  s.phase = 'regular'; delete s.post.champion;
  const e = extractDynasty(lg, SPORTS['field-hockey']);
  assert.ok(!e.years[2031].complete);
  const h = emptyHistory(); mergeDynasty(h, e);
  assert.deepEqual(cupYears(h), [2030]);
});

check('a backup filed under the wrong sport is cleared', () => {
  const h = emptyHistory();
  const vb = backups['volleyball-women'], bb = backups['basketball-women'];
  mergeDynasty(h, extractDynasty(vb, SPORTS['w-volleyball']), { fileName: 'AAU-Volleyball-2030.json' });
  mergeDynasty(h, extractDynasty(bb, SPORTS['w-basketball']), { fileName: 'AAU-Women-s-Basketball-2030.json' });
  assert.deepEqual(repairHistory(h), [], 'a right history is left alone');
  mergeDynasty(h, extractDynasty(bb, SPORTS['w-volleyball']), { fileName: 'AAU-Women-s-Basketball-2030.json' });
  const removed = repairHistory(h);
  assert.deepEqual(removed.map(r => r.name), ['Volleyball']);
  assert.ok(!h.dynasties['w-volleyball'] && h.dynasties['w-basketball']);
});

// Each season keeps its summary and, since version 2, its games for the
// school pages' schedules: about 60 KB a season.
check('the history stays small', () => {
  assert.ok(JSON.stringify(H).length < 14 * 100000, `${JSON.stringify(H).length} bytes for 14 seasons`);
});

// The hub reads every sport's app: each known sport has exactly one save.
check('every sport maps to its app and save', () => {
  const ids = APPS.flatMap(a => a.saves.map(x => x[1]));
  assert.equal(new Set(ids).size, ids.length);
  for (const id of Object.keys(SPORTS)) assert.ok(appFor(id), id);
  assert.equal(appHref('w-basketball', '#/team/Duke'), '../nwcaa-basketball/#/team/Duke');
  assert.equal(appHref('beach-volleyball'), '../nwcaa-beach/#/home');
  assert.ok(APPS.every(a => a.app.startsWith('nwcaa-') && a.db === a.app && a.saves[0][0] === `${a.app}-league` && !a.sideKey));
});

// A season with no results yet adds nothing to the record book, but its
// schedule goes to the calendar.
check('an unstarted season goes to the calendar only', () => {
  const lg = structuredClone(backups['basketball-women']);
  const y = Math.max(...Object.keys(lg.seasons).map(Number));
  for (const g of lg.seasons[y].games) { g.final = false; g.homeR = g.awayR = null; g.homeLine = []; g.awayLine = []; }
  const ext = extractDynasty(lg, SPORTS['w-basketball']);
  assert.ok(!(y in ext.years));
  assert.ok(ext.upcoming[y].games.length > 100);
  assert.ok(ext.upcoming[y].games.every(g => g.hr == null));
  assert.ok(Object.values(ext.upcoming[y].conf).some(Boolean));
  const h = emptyHistory(); mergeDynasty(h, ext);
  assert.equal(JSON.parse(JSON.stringify(h)).dynasties['w-basketball'].upcoming, undefined, 'not saved');
});

// The bracket editor's templates play to a champion.
{
  const C = await import('../js/bracket-core.js');
  const list = [C.singleElimTemplate({ teams: 6 }), C.singleElimTemplate({ teams: 10, entry: [3, 3, 2, 2, 1, 1, 1, 1, 1, 1], finalSeries: 3 }), C.doubleElimTemplate({ teams: 6 }), C.poolPlayTemplate({ teams: 8, pools: 2, advance: 'semis' }), C.poolPlayTemplate({ teams: 12, pools: 3, advance: 'semis' }), C.poolPlayTemplate({ teams: 6, pools: 2, advance: 'final', finalSeries: 3 })];
  for (const t of list) {
    const br = C.finish(t, 'test');
    assert.deepEqual(C.validate(br).errors, []);
    for (let i = 0; i < 50; i++) { const r = C.simulate(br); assert.ok(r.champion && !r.stuck.length, JSON.stringify(r.stuck)); }
  }
  // Series, re-seeding and home fields (the owner's ask, Dec. 2026).
  const rs = C.finish(C.singleElimTemplate({ teams: 8, reseed: true, best: [1, 3, 3], sites: ['home', 'home'] }), 'rs');
  assert.deepEqual(C.validate(rs).errors, []);
  assert.ok(rs.games.filter(g => g.series).length === 6 && rs.games.filter(g => g.site === 'home').length === 4 + 6 && rs.final.length === 3, 'semifinal series, a best-of-three final, the first two rounds at home');
  for (let i = 0; i < 80; i++) {
    const r = C.simulate(rs), by = Object.fromEntries(r.nodes.map(x => [x.key, x])), seedOf = t => +t.split(' ')[1];
    assert.ok(r.champion && !r.stuck.length);
    const qfWinners = r.nodes.filter(x => /^R1-/.test(x.key)).map(x => x.winner).sort((a, b) => seedOf(a) - seedOf(b));
    const sf1 = by['R2-1-G1'].teams.map(seedOf).sort((a, b) => a - b), sf2 = by['R2-2-G1'].teams.map(seedOf).sort((a, b) => a - b);
    assert.deepEqual(sf1, [seedOf(qfWinners[0]), seedOf(qfWinners[3])], 're-seeded: best left v worst left');
    assert.deepEqual(sf2, [seedOf(qfWinners[1]), seedOf(qfWinners[2])]);
    for (const k of ['SF1', 'SF2']) {
      const g = r.nodes.filter(x => x.series === k), w = {};
      g.filter(x => x.winner).forEach(x => (w[x.winner] = (w[x.winner] || 0) + 1));
      assert.ok(Math.max(...Object.values(w)) === 2 && g.filter(x => x.winner).length === (g[0].winner === g[1].winner ? 2 : 3), 'best of three: game 3 only after a split');
    }
  }
  // A broken bracket says why.
  const bad = C.finish(C.singleElimTemplate({ teams: 4 }), 'bad');
  bad.games[0].a = { seed: 1 };
  assert.ok(C.validate(bad).errors.some(e => /placed twice|never plays/.test(e)));
  n++;
}
console.log(`${n} checks ok in ${Date.now() - t0} ms`);
