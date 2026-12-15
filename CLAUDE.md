# NWCAA Dynasty

The front door to the owner's NWCAA (National Women's Collegiate Athletic
Association) dynasty apps: an alternate 2030 where women's athletic
departments formed their own association (the owner's idea, Dec. 2026).
Women's sports only: volleyball, soccer, field hockey, basketball, ice
hockey, water polo, tennis, softball, lacrosse, beach volleyball.

It is a fork of the owner's AAU Dynasty hub (au-dynasty, Dec. 2026) with a
new look, and runs the same way: each sport is played in its own app (built
one at a time, `nwcaa-<sport>` repos on the same Pages site), and this site
reads their saves and never writes to them. It is not synced with the AAU
apps: changes there aren't ported here, or here there, unless the owner asks.

## What differs from AAU Dynasty

- One side: every sport is women's (`gender: 'women'` stays in the profiles
  so shared code matches). No women's/men's switch, one All-Sports Cup.
- `js/sports.js`: ten sports in season order, each with `tag` (the
  `league.sport` its app writes), `color` (badges, Sports cards) and
  `season`. Beach volleyball, tennis and water polo are new (their apps
  were built on other NWCAA engines, Dec. 2026): they're detected by tag or
  name only (their line scores look like other sports'). Water polo has
  `pkWins` (a shootout decides the result). Ids match the AAU apps' women's
  sports, so AAU women's backups also read here (the test fixtures are
  those, plus one two-season save from each of the three new apps,
  `*-nwcaa.json.gz`).
- `js/live.js`: `APPS` are `nwcaa-<sport>` folders; each app's database is
  its folder name, save key `<folder>-league`.
- Storage: `nwcaa-dynasty` (record book), `nwcaa-realignment` (keys 'plan'
  and 'directory'), `nwcaa-brackets` (bracket library), logo cache
  `nwcaa-logo-table-v1`.
- Founding list (`js/directory.js`, the owner's alignment, Dec. 2026): 76
  schools in nine conferences (Pac-10, Big 12, SEC, Big Ten, ACC, Big East,
  Northeast Conference, Conference-USA, WAC), each with `sports` (its
  programs among the ten, from the NCAA Division I program lists; Minnesota
  Duluth plays all ten, the owner's call). Bump `DIRECTORY_VERSION` when it changes: a
  browser's saved directory from before that version gives way to the
  built-in list (schools added only in that browser are kept).
- Realignment has a founding mode ("Membership") while no sport app in this
  browser has started a season (`started` in `js/realign.js`: a final game,
  an open offseason or a second season; an app saves its new dynasty as soon
  as it opens, so a save alone doesn't end it, the owner's report, Dec. 2026): schools added by hand or imported (`parseSchoolList`:
  CSV/TSV lines `school, abbr, mascot, city, color, alt color, conference,
  logo`, or the Download list JSON) and every move are kept at once in
  'directory' ({ schools: name -> { abbr, mascot, city, color, altColor,
  logo, conference, sports: [sport ids] }, conferences, base }), layered over
  `js/directory.js`. The sport apps start new leagues from both, and an
  unstarted dynasty takes later changes when it loads or its tab comes back
  into view. A plan saved earlier while no season had started is folded into
  the directory and cleared (`foldPlan`). Once a season has started it is the
  AAU realignment board (only started saves count); while fewer than three
  apps have started, a conference in any of them counts as an all-sports
  conference.
- Moving the school list between browsers (the owner's ask, Dec. 2026):
  Download list and Import a list are on the Realignment page in both
  modes, and on the Data page (School list card: `downloadSchoolList`,
  `openSchoolImport`, which opens the import on Realignment). The file is
  the whole list (built-in and this browser's changes, logos included).
- The look (`css/styles.css` top, "NWCAA" section at the end): deep plum
  `--board` #24103d, coral `--optic` #ff5f6d, gold `--stitch`; Big Shoulders
  Display headings, Barlow Condensed numbers, Figtree text; pill nav. The
  wordmark, mark and seal (`img/nwcaa-*.svg`) are paths drawn from those
  fonts (glyphs, not text, so they look the same everywhere).

## Pages

As in AAU Dynasty: Home (the sports by season and an upload box while
empty), Calendar, Sports, Champions, Tournaments, Schools, Conferences,
Realignment, Brackets, All-Sports Cup, Data. See the code comments in each
`js/` file.

## How it works

- A dynasty backup is the league JSON (`{ name, side, seasons: { year: {
  teams, games, post, polls, settings, overrides } }, conferences, coaches }`).
  `js/sports.js` detects the sport from `league.sport` (every NWCAA app
  sets it: `tag` in `SPORTS`), then `side` (softball), then the shape of regular-season line scores (volleyball sets, 2
  soccer halves, high-scoring basketball quarters, 3 hockey periods, 4
  lacrosse or field hockey quarters, 7 innings), then the name; unknown sports are named on upload
  (`customSport`). `SPORTS` is in season order (fall, winter, spring).
- `js/extract.js` keeps only a summary per season (records, conference and
  coach, conference titles, national tournament finish and wins, final poll
  rank, champions). Sport rules live in the profile: `ties` (soccer, ice
  hockey) and `pkWins` (field hockey). Bump `EXTRACT_VERSION` when the summary changes.
- The Schools page shows a badge per school in its colors (A–Z or by home
  conference: the one it plays most sports in, `homeConference`), or the
  stats table.
- School pages (`js/school.js`) look like the sport apps' team pages
  (Nov. 2026, the owner's ask): the header (`schoolHero`, the apps'
  `team-hero2`/`th-*` styles) in the school's colors (`heroColors`) with
  its logo, kicker, name and mascot, banners (national titles in gold with a
  trophy, conference titles with the conference's logo) and a numbers strip
  (all sports: titles, bids, cups, all-time record; one sport: that season's
  record, conference record and place, final poll, national finish, for and
  against), then `team-tabs` (all sports, a tab per sport, All schools).
  All sports: the banner rafters, a card per sport and the Cup; one sport: a
  season picker, the schedule in the apps' boxes (`ts2-*`: regular season, a
  box per preseason tournament, conference tournament, national tournament,
  each with its record; date, home/away/neutral, opponent with the
  conference logo on conference games, venue and round, W/L/T and score),
  program write-up, season by season and coaches. Schedules come from each
  season's compact `games` (EXTRACT_VERSION 2); dates from each sport's
  calendar (`start` in `js/sports.js`, the same rule as its app).
- National tournaments (`js/tournament.js`, `#/tournament/<sport>/<year>`):
  each season keeps its bracket in `nt` (EXTRACT_VERSION 3: the field, and
  every regional, super regional and finals event with its nodes and
  games). Drawn like a TV bracket: four regions in the corners (the right
  two mirrored), the finals in the middle; single-elimination events as a
  bracket; double elimination (`deBracketHtml`: winners' bracket over the
  elimination bracket, the final and the if-necessary game at the right) as
  a bracket too, with the finals on top of the corners (the 'tall' board);
  series as cards. A field of
  `ONE_BRACKET_MAX` (12) or fewer, all single elimination, is one bracket
  with national seeds (the owner's call). Games against a bye aren't drawn.
  Boxes are sized to fill the window (`fitSizes`) and never cut a school's
  name (a name still cut off after drawing widens them; the page then
  scrolls sideways). National-title
  banners, the Champions page and school seasons link to it.
- Conference pages (`js/conference.js`, `#/conferences`,
  `#/conference/<name>/<sport>/<year>`): like a league site, a header in
  the conference's color, a tab per sport; all sports (latest champions,
  members by sport, national champions, title leaders) or one sport's season
  (standings, the conference tournament bracket from each season's `ct`,
  EXTRACT_VERSION 4, members in the national tournament, champions by
  season). Conference-title banners and the Schools page link here.
- National tournament brackets put the finals on a plum panel under the
  NWCAA wordmark (`img/nwcaa-word.svg`) and each winner's score in a box of
  its school's color; a board wider than the page shrinks to fit (down to
  72%). The look itself is under "What differs from AAU Dynasty".
- Uploads merge per sport: new seasons replace, older seasons are kept
  (`mergeDynasty` in `js/store.js`). History is in IndexedDB under
  `nwcaa-dynasty`.
- Cup scoring is `CUP_POINTS` in `js/cup.js`; only seasons with a crowned
  champion count.
- When a new dynasty app ships, have it set `league.sport`, add its sport to
  `SPORTS` (and detection) and a fixture from it to `tests/fixtures/`
  (trimmed, gzipped).

## Before every commit

- `python3 tools/stamp.py`
- `sh tools/check.sh`
- `node tests/logic.test.mjs`
- `python3 tests/ui_test.py` (Playwright; Chromium is preinstalled)
