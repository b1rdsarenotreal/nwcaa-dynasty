// The sports the NWCAA plays, and how to tell which one a backup is.
//
// Every NWCAA sport app (volleyball, soccer, field hockey, basketball, ice
// hockey, softball, lacrosse, beach volleyball, water polo, tennis, and any
// later one built on the same engine as the owner's AAU apps) saves its
// backup as the league itself: { name, sport, seasons: { year: { teams,
// games, post, polls, ... } }, conferences, coaches }. NWCAA Dynasty reads
// any of them. Every NWCAA sport is a women's sport.
//
// A sport profile:
//   id      key the history is stored under (one per dynasty)
//   name    shown on the page ("Soccer")
//   short   for narrow columns ("Soc")
//   gender  always 'women' (kept so the shared code matches the AAU apps)
//   finals  the national finals' name when the backup doesn't give one
//   ties    whether level games can stand as ties (soccer, ice hockey)
//   pkWins  whether a shootout decides the result in the record (field
//           hockey: yes; soccer: no, the match is a tie in the record)
//   reg     regulation periods, when the backup doesn't say (halves,
//           quarters, periods or innings; volleyball plays sets)
//   unit    'match' or 'game', as the sport's app says it
//   start   the Monday of week 1 for a season year, as the sport's app
//           counts its calendar (seasons are academic years: the 2030
//           season's spring sports are played in 2031)
//   tag     the `league.sport` the sport's app writes in its save
//   color   the sport's color on badges and cards
//   season  'fall', 'winter' or 'spring'

// In season order: fall, winter, spring.
// Week-1 Mondays, from each app's calendar.
const utc = (y, m, d) => new Date(Date.UTC(y, m, d));
const lastWeekday = (y, m, last, dow) => last - ((utc(y, m, last).getUTCDay() - dow + 7) % 7); // the last <dow> on or before day `last`
const firstMonday = (y, m) => 1 + ((8 - utc(y, m, 1).getUTCDay()) % 7);
const START = {
  laborSat: y => { const l = firstMonday(y, 8); return utc(y, 8, l - 7); }, // football: the week of the Saturday before Labor Day
  fallFri: y => utc(y, 7, lastWeekday(y, 7, 31, 5) - 4), // the week of the last Friday in August
  fallThu: y => utc(y, 7, lastWeekday(y, 7, 31, 4) - 3), // the week of the last Thursday in August (soccer)
  janFri2: y => { const f = 1 + ((5 - utc(y + 1, 0, 1).getUTCDay() + 7) % 7) + 7; return utc(y + 1, 0, f - 4); }, // second Friday of January
  febFri2: y => { const f = 1 + ((5 - utc(y + 1, 1, 1).getUTCDay() + 7) % 7) + 7; return utc(y + 1, 1, f - 4); }, // second Friday of February
  febFri4: y => { const f = 1 + ((5 - utc(y + 1, 1, 1).getUTCDay() + 7) % 7) + 7; return utc(y + 1, 1, f - 4 + 14); }, // two weeks after softball (baseball, the owner's rule, Nov. 2026)
  octMon: y => utc(y, 9, firstMonday(y, 9)), // the first Monday in October
  novMon: y => utc(y, 10, firstMonday(y, 10)), // the first Monday in November
  janMon: y => { const d = utc(y + 1, 0, 26); return utc(y + 1, 0, 26 + ((8 - d.getUTCDay()) % 7)); }, // the last Monday in January
};

// In season order: fall, winter, spring. Ids match the AAU apps' women's
// sports, so their backups read here too.
const W = 'women';
export const SPORTS = {
  'w-volleyball': { name: 'Volleyball', short: 'VB', color: '#d9485f', season: 'fall', gender: W, tag: 'volleyball', finals: 'Final Four', unit: 'match', start: START.fallFri },
  'w-soccer': { name: 'Soccer', short: 'Soc', color: '#1f9d6b', season: 'fall', gender: W, tag: 'soccer', finals: 'College Cup', ties: true, reg: 2, unit: 'match', start: START.fallThu },
  'field-hockey': { name: 'Field Hockey', short: 'FH', color: '#2f7fd1', season: 'fall', gender: W, tag: 'field-hockey', finals: 'Final Four', pkWins: true, reg: 4, unit: 'match', start: START.fallFri },
  'w-basketball': { name: 'Basketball', short: 'BB', color: '#e07a1f', season: 'winter', gender: W, tag: 'basketball', finals: 'Final Four', reg: 4, unit: 'game', start: START.novMon },
  'w-hockey': { name: 'Ice Hockey', short: 'IH', color: '#4aa3c8', season: 'winter', gender: W, tag: 'hockey', finals: 'Frozen Four', ties: true, reg: 3, unit: 'game', start: START.octMon },
  'water-polo': { name: 'Water Polo', short: 'WP', color: '#1b6fa8', season: 'spring', gender: W, tag: 'water-polo', finals: 'National Championship', pkWins: true, reg: 4, unit: 'game', start: START.janMon },
  tennis: { name: 'Tennis', short: 'Ten', color: '#9bb31c', season: 'spring', gender: W, tag: 'tennis', finals: 'National Championships', unit: 'match', start: START.janFri2 },
  softball: { name: 'Softball', short: 'SB', color: '#e0b21f', season: 'spring', gender: W, tag: 'softball', finals: "Women's College World Series", reg: 7, unit: 'game', innings: true, start: START.febFri2 },
  'w-lacrosse': { name: 'Lacrosse', short: 'Lax', color: '#7b4bc4', season: 'spring', gender: W, tag: 'lacrosse', finals: 'Final Four', reg: 4, unit: 'game', start: START.janMon },
  'beach-volleyball': { name: 'Beach Volleyball', short: 'BVB', color: '#e8743b', season: 'spring', gender: W, tag: 'beach-volleyball', finals: 'National Championship', unit: 'match', start: START.febFri4 },
};
for (const [id, p] of Object.entries(SPORTS)) p.id = id;

// A sport the history hasn't seen before: named by the commissioner on upload.
export function customSport(name, gender = 'women') {
  gender = 'women';
  const id = `x-${gender}-${String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
  return { id, name, color: '#6b5a7d', short: name.split(/\s+/).map(w => w[0]).join('').toUpperCase().slice(0, 4), gender, finals: 'National Championship', custom: true };
}

// What the regular-season line scores look like: the usual number of periods,
// the largest score in a period, how often R is the sum of the line (every
// sport but volleyball, whose R is sets won) and the average score per team.
// Volleyball has 3–5 sets of up to 25+ points; softball 7 innings, baseball
// 9; soccer 2 halves; ice hockey 3 periods; basketball 2 halves or 4
// quarters of many points; football, field hockey and lacrosse 4 quarters
// (football about 25 points a team, lacrosse about 11 goals, field hockey
// about 2–3).
function lineShape(league) {
  const lens = [], tops = [];
  let summed = 0, points = 0;
  for (const s of Object.values(league.seasons || {})) {
    for (const g of s.games || []) {
      if (g.type !== 'regular' || !g.final || !Array.isArray(g.homeLine) || !g.homeLine.length) continue;
      const line = g.homeLine.map(Number).filter(Number.isFinite);
      lens.push(g.homeLine.length);
      tops.push(Math.max(...line, ...(g.awayLine || []).map(Number).filter(Number.isFinite)));
      const sum = line.reduce((a, b) => a + b, 0);
      if (Number(g.homeR) === sum) summed++;
      points += (Number(g.homeR) || 0) + (Number(g.awayR) || 0);
      if (lens.length > 400) break;
    }
  }
  if (!lens.length) return null;
  const mode = arr => { const c = {}; for (const x of arr) c[x] = (c[x] || 0) + 1; return +Object.entries(c).sort((a, b) => b[1] - a[1])[0][0]; };
  const sums = summed / lens.length > 0.5;
  return { len: mode(lens), top: Math.max(...tops), sums, avg: sums ? points / lens.length / 2 : 0 };
}

// The one sport a name or file name mentions ('basketball', 'field-hockey',
// …), or null when it names none or several.
export function sportWord(text) {
  const t = String(text || '').toLowerCase().replace(/[^a-z]+/g, ' ');
  const found = [
    ['beach-volleyball', /beach/], ['volleyball', /(^| )(?!beach )\S*volleyball/], ['basketball', /basketball/], ['lacrosse', /lacrosse/],
    ['field-hockey', /field hockey|fhockey/], ['hockey', /(^|[^d] )hockey|^hockey/], ['soccer', /soccer/],
    ['softball', /softball/], ['water-polo', /water ?polo|wpolo/], ['tennis', /tennis/],
  ].filter(([, re]) => re.test(t)).map(([w]) => w);
  if (found.includes('beach-volleyball')) return 'beach-volleyball';
  return found.length === 1 ? found[0] : null;
}
export const sportFamily = sport => sport.custom ? null : sport.id.replace(/^w-/, '');
const BY_TAG = Object.fromEntries(Object.entries(SPORTS).map(([id, p]) => [p.tag, id]));

// Which sport a backup is: { sport, sure }. `sure` is false when it had to
// guess; the upload screen lets the commissioner pick another. The NWCAA
// apps say which sport they are (`league.sport`); older AAU women's backups
// are told by their line scores, then their name.
export function detectSport(league) {
  const name = String(league?.name || '').toLowerCase();
  if (league?.side === 'softball') return { sport: SPORTS.softball, sure: true };
  if (BY_TAG[league?.sport]) return { sport: SPORTS[BY_TAG[league.sport]], sure: true };
  const shape = lineShape(league);
  if (shape) {
    if (!shape.sums && shape.top >= 15 && shape.len >= 3 && shape.len <= 5) return { sport: SPORTS['w-volleyball'], sure: true };
    if (shape.sums && shape.avg >= 35 && (shape.len === 2 || shape.len === 4)) return { sport: SPORTS['w-basketball'], sure: true };
    if (shape.len === 7) return { sport: SPORTS.softball, sure: true };
    if (shape.len === 3 && shape.top < 10) return { sport: SPORTS['w-hockey'], sure: true };
    if (shape.len === 2 && shape.top < 10) return { sport: SPORTS['w-soccer'], sure: true };
    if (shape.len === 4 && shape.avg >= 7) return { sport: SPORTS['w-lacrosse'], sure: true };
    if (shape.len === 4 && shape.top < 10) return { sport: SPORTS['field-hockey'], sure: true };
  }
  // No results yet (or a new sport): go by the name.
  const word = sportWord(name);
  const byWord = { volleyball: 'w-volleyball', soccer: 'w-soccer', basketball: 'w-basketball', lacrosse: 'w-lacrosse', hockey: 'w-hockey' }[word] || word;
  if (byWord && SPORTS[byWord]) return { sport: SPORTS[byWord], sure: true };
  const guess = String(league?.name || 'New sport').replace(/^(NWCAA|AAU)\s+/i, '').replace(/^women'?s\s+/i, '').trim() || 'New sport';
  return { sport: customSport(guess), sure: false };
}

// Is this file a dynasty backup at all?
export function isDynastyBackup(data) {
  return !!(data && typeof data === 'object' && data.seasons && typeof data.seasons === 'object' && Object.values(data.seasons).some(s => s && s.teams && Array.isArray(s.games)));
}
