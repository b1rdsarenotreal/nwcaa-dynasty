"""Browser test: python3 tests/ui_test.py [screenshot-dir]

Uploads every fixture backup through the page (unzipped to a temp folder),
visits every page, checks the champions, a school page and the cup, restores
from a history backup, and checks that nothing errors and phones don't
scroll sideways.
"""
import json, http.server, socketserver, threading, sys, functools, pathlib, gzip, tempfile, json
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
if OUT: OUT.mkdir(parents=True, exist_ok=True)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

srv = socketserver.TCPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
U = f"http://127.0.0.1:{srv.server_address[1]}/index.html"
errors = []

tmp = pathlib.Path(tempfile.mkdtemp())
files = []
for f in sorted((ROOT / "tests" / "fixtures").glob("*.json.gz")):
    out = tmp / f.name.replace(".gz", "")
    out.write_bytes(gzip.decompress(f.read_bytes()))
    files.append(str(out))
champs = {}
for p in files:
    d = json.loads(pathlib.Path(p).read_text())
    champs[pathlib.Path(p).name] = d["seasons"]["2031"]["post"]["champion"]

def shot(pg, name):
    if OUT: pg.screenshot(path=str(OUT / f"{name}.png"), full_page=True)

def visit(pg, h, name=None):
    pg.goto(U + h); pg.wait_for_timeout(300)
    t = pg.locator("#app").inner_text()
    assert "Something went wrong" not in t, f"{h}: {t[:300]}"
    if name: shot(pg, name)
    return t

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1360, "height": 900})
    pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    # The fixtures are AAU backups whose conferences point at the AAU hub's
    # own logo files (img/conf/*.svg), which this repo doesn't carry: those
    # 404s fall back to badges and aren't errors here.
    missing = []
    pg.on("response", lambda r: r.status == 404 and missing.append(r.url))
    pg.on("console", lambda m: m.type == "error" and "ERR_" not in m.text and "fonts.g" not in m.text and "status of 404" not in m.text and errors.append(f"console: {m.text}"))
    pg.on("dialog", lambda d: d.accept())
    t = visit(pg, "#/home", "a-empty")
    assert "Upload dynasty backups" in t and "NWCAA DYNASTY" in t.upper()
    for name in ["Volleyball", "Beach Volleyball", "Tennis", "Water Polo", "Ice Hockey", "Lacrosse"]: assert name in t, name

    # Membership before any sport app has a save: the founding board. A
    # pasted list, a school made by hand and dragged in, an edit, kept in
    # the directory right away.
    # A browser holding the owner's earlier import (before the built-in
    # list): the built-in founding list replaces it.
    pg.evaluate("""() => new Promise(res => { const r = indexedDB.open('nwcaa-realignment', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'); t.objectStore('kv').put({ schools: { Stanford: { abbr: 'STAN', color: '#8C1515', conference: 'Big East', sports: ['w-hockey'] } }, conferences: { 'Big East': { abbr: 'BE', color: '#000000' } } }, 'directory'); t.oncomplete = () => { r.result.close(); res(); }; }; })""")
    t = visit(pg, "#/realign", "m-founding")
    assert "MEMBERSHIP" in t.upper() and "76 schools in 9 conferences" in t, t[:400]
    pac = pg.eval_on_selector_all('[data-drop="Pac-10"] .ra-chip', "els => els.map(e => e.dataset.school)")
    assert "Stanford" in pac and len(pac) == 9, pac
    assert pg.locator('[data-drop="Northeast Conference"] .ra-chip').count() == 8
    pg.click('[data-edit="Minnesota Duluth"]')
    assert len(pg.eval_on_selector_all('.ra-sports input:checked', "els => els.map(e => e.value)")) == 10, "Duluth plays every sport"
    pg.click("#modal [data-x]")
    pg.click("#ra-import")
    pg.fill("#ri-text", 'School,Abbr,Mascot,City,Color,Alt,Conference\nAurora State,AUR,Owls,"Aurora, Colo.",#5b2a86,#ffc24b,Pacific Conference\nBayview,BAY,Gulls,"Bayview, Calif.",0a6e8a,ffffff,Pacific Conference\nCedar Ridge,CR,Hawks,"Cedar Ridge, Iowa",#2e7d32,#ffffff,Heartland Conference\nDelmar\tDEL\tDolphins')
    pg.wait_for_timeout(150)
    assert "4 schools in 2 conferences" in pg.locator("#ri-preview").inner_text()
    pg.click("#ri-ok"); pg.wait_for_selector('[data-drop="Pacific Conference"]')
    pac = pg.eval_on_selector_all('[data-drop="Pacific Conference"] .ra-chip', "els => els.map(e => e.dataset.school)")
    assert pac == ["Aurora State", "Bayview"], pac
    assert pg.locator('.ra-tray [data-school="Delmar"]').count() == 1, "no conference: waits in the tray"
    pg.click("#ra-newschool"); pg.fill("#rs-name", "Evergreen Tech"); pg.fill("#rs-mascot", "Firs")
    pg.uncheck('.ra-sports input[value="w-hockey"]'); pg.click("#rs-ok"); pg.wait_for_timeout(300)
    pg.evaluate('''() => { const dt = new DataTransfer(), src = document.querySelector('.ra-tray [data-school="Evergreen Tech"]'), dst = document.querySelector('[data-drop="Heartland Conference"]');
      src.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true })); dst.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }''')
    pg.wait_for_timeout(300)
    pg.click('[data-edit="Cedar Ridge"]'); pg.fill("#rs-mascot", "Red Hawks"); pg.click("#rs-ok"); pg.wait_for_timeout(300)
    shot(pg, "m-board")
    d = pg.evaluate("new Promise(res => { const r = indexedDB.open('nwcaa-realignment'); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('directory'); g.onsuccess = () => res(g.result); }; })")
    assert d["schools"]["Evergreen Tech"]["conference"] == "Heartland Conference", d["schools"]["Evergreen Tech"]
    assert "w-hockey" not in d["schools"]["Evergreen Tech"]["sports"] and len(d["schools"]["Evergreen Tech"]["sports"]) == 9
    assert d["schools"]["Cedar Ridge"]["mascot"] == "Red Hawks" and d["schools"]["Bayview"]["color"] == "#0a6e8a"
    assert set(d["conferences"]) == {"Pacific Conference", "Heartland Conference"} and "Stanford" not in d["schools"], "the old copy of Stanford was replaced"
    pg.reload(); pg.wait_for_selector('[data-drop="Heartland Conference"]')
    hl = pg.eval_on_selector_all('[data-drop="Heartland Conference"] .ra-chip', "els => els.map(e => e.dataset.school)")
    assert hl == ["Cedar Ridge", "Evergreen Tech"], hl
    with pg.expect_download() as dl: pg.click("#ra-export")
    assert dl.value.suggested_filename.startswith("NWCAA-Schools-")

    # Upload all seven dynasties at once.
    visit(pg, "#/home")
    pg.set_input_files("#up-file", files)
    pg.wait_for_function("document.querySelector('#app').innerText.includes('Latest national champions')", timeout=20000)
    t = visit(pg, "#/home", "b-home")
    assert "10 sports" in t and "All-Sports Cup" in t
    for c in champs.values(): assert c in t, c

    t = visit(pg, "#/champions", "c-champions")
    for name in ["Volleyball", "Softball", "Soccer", "Field Hockey", "Basketball", "Lacrosse", "Ice Hockey"]: assert name in t, name
    assert "Men's" not in t
    pg.click('[data-cs="w-hockey"]'); pg.wait_for_timeout(200)
    t = pg.locator("#app").inner_text()
    assert "Frozen Four" in t
    pg.click('[data-cs="w-soccer"]'); pg.wait_for_timeout(200)
    t = pg.locator("#app").inner_text()
    assert "conference champions" in t and "College Cup" in t
    shot(pg, "c-champions-soccer")

    # National tournament brackets: every sport's 2031 tournament, with its champion.
    ids = {"volleyball-women": "w-volleyball", "softball-softball": "softball", "soccer-women": "w-soccer", "fhockey-women": "field-hockey", "basketball-women": "w-basketball", "lacrosse-women": "w-lacrosse", "hockey-women": "w-hockey", "wpolo-nwcaa": "water-polo", "tennis-nwcaa": "tennis", "beach-nwcaa": "beach-volleyball"}
    for fname, champ in champs.items():
        sid = ids[fname.replace(".json", "")]
        t = visit(pg, f"#/tournament/{sid}/2031", f"t-{sid}")
        assert "NWCAA NATIONAL TOURNAMENT" in t.upper() and champ in t, (sid, t[:200])
        assert pg.locator(".nt-champion").count() == 1, sid
        if sid in ("w-basketball", "w-soccer", "w-volleyball"):
            assert pg.locator(".nt-corner .nt-bracket").count() == 4, sid
        if sid in ("w-hockey", "field-hockey"):
            assert pg.locator(".nt-corner").count() == 0 and pg.locator(".nt-center .nt-bracket").count() == 1, f"{sid}: a field of 12 or fewer is one bracket"
        if sid == "softball":
            assert pg.locator(".nt-corner .de-bracket").count() == 8, "eight regionals in the corners, drawn as double-elimination brackets"
            assert pg.locator(".nt-center .de-bracket").count() == 2, "both World Series brackets drawn"

    # Conference pages: the list, a conference's all-sports page, and one
    # sport's season with standings and the conference tournament bracket.
    t = visit(pg, "#/conferences", "k-conferences")
    assert pg.locator(".conf-card").count() >= 8, "a card per conference"
    t = visit(pg, "#/conference/Big%20Ten", "k-bigten")
    assert "Latest champions" in t and "Members" in t, t[:300]
    t = visit(pg, "#/conference/Big%20Ten/w-basketball/2031", "k-bigten-wbb")
    assert "Standings" in t and "Conference tournament" in t and pg.locator(".nt-bracket").count() == 1, t[:300]
    t = visit(pg, "#/conference/Big%20Ten/softball/2031", "k-bigten-sb")
    assert "Standings" in t

    # Everything survives a reload: saved to IndexedDB as plain data (a
    # sport's calendar function used to make that save fail).
    pg.reload(); pg.wait_for_timeout(800)
    t = visit(pg, "#/tournament/w-hockey/2031")
    assert pg.locator(".nt-bracket").count() == 1 and champs["hockey-women.json"] in t, "bracket after a reload"
    assert pg.evaluate("localStorage.getItem('nwcaa-dynasty')") is None, "saved to IndexedDB, not the small localStorage"


    # Badges show names in capitals, so compare without case.
    t = visit(pg, "#/schools", "d-schools").lower()
    assert "stanford" in t
    pg.fill("#sc-find", "stan"); pg.wait_for_timeout(200)
    t = pg.locator("#app").inner_text().lower()
    assert "stanford" in t and "duke" not in t
    pg.click('[data-ui="schoolSort"][data-v="conf"]'); pg.wait_for_timeout(200)
    assert pg.locator(".conf-group-head").count() >= 1
    pg.click('[data-ui="schoolView"][data-v="table"]'); pg.wait_for_timeout(200)
    assert "stanford" in pg.locator("#app").inner_text().lower()
    pg.click('[data-ui="schoolView"][data-v="badges"]'); pg.fill("#sc-find", ""); pg.wait_for_timeout(200)
    champ = champs["softball-softball.json"]
    t = visit(pg, f"#/school/{champ}", "e-school")
    assert "Softball" in t and "National champion" in t and "All-Sports Cup" in t

    t = visit(pg, "#/cup", "f-cup")
    assert "Scoring" in t and "Cup winners" in t
    assert pg.locator("[data-cg]").count() == 0 and "Men's" not in t, "one cup: every sport is a women's sport"
    pg.click('[data-cv="conferences"]'); pg.wait_for_timeout(200)
    assert "Big Ten" in pg.locator("#app").inner_text()
    shot(pg, "f-cup-conf")

    # The history survives a reload; a history backup restores it elsewhere.
    t = visit(pg, "#/data", "g-data")
    assert t.count("Remove") == 10
    with pg.expect_download() as dl: pg.click("#d-export")
    path = tmp / "history.json"; dl.value.save_as(path)
    pg.click("#d-reset"); pg.wait_for_timeout(300)
    assert "Nothing uploaded yet" in pg.locator("#app").inner_text()
    pg.set_input_files("#d-import", str(path)); pg.wait_for_timeout(800)
    t = visit(pg, "#/data")
    assert t.count("Remove") == 10, "restored from the history backup"

    # A sport app opened but no season started (the app saves its new
    # dynasty right away): still Membership, and a plan saved earlier, back
    # when that ended founding mode, goes into the school list.
    keep = pg.evaluate("new Promise(res => { const r = indexedDB.open('nwcaa-realignment'); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('directory'); g.onsuccess = () => res(g.result); }; })")
    vb = {"name": "NWCAA Volleyball", "sport": "volleyball", "side": "women", "currentYear": 2030, "conferences": {"Big East": {"abbr": "BE"}}, "seasons": {"2030": {"year": 2030, "teams": {"Villanova": {"school": "Villanova", "conference": "Big East"}}, "games": [{"id": 1, "type": "regular", "week": 1, "home": "Villanova", "away": "Villanova", "final": False}], "post": {}, "polls": {}, "settings": {}}}}
    plan = {"id": "rold", "saved": "2026-12-13T00:00:00Z", "schools": {"Villanova": "Big East", "Gonzaga Tech": "Big East"}, "conferences": {}, "joins": ["Gonzaga Tech"], "left": [], "info": {"Gonzaga Tech": {"abbr": "GT", "color": "#123456", "sports": ["w-volleyball"]}}}
    pg.evaluate("""async ([txt, plan]) => { const put = (db, key, val, store = 'kv') => new Promise((res, rej) => { const r = indexedDB.open(db); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'); t.objectStore('kv').put(val, key); t.oncomplete = () => { r.result.close(); res(); }; t.onerror = rej; }; }); await put('nwcaa-volleyball', 'nwcaa-volleyball-league', JSON.parse(txt)); await put('nwcaa-realignment', 'plan', plan); }""", [json.dumps(vb), plan])
    pg.goto(U + "#/realign"); pg.reload(); pg.wait_for_function("document.querySelector('#app').innerText.toUpperCase().includes('MEMBERSHIP')", timeout=15000)
    pg.wait_for_timeout(500)
    assert pg.locator("#ra-save").count() == 0, "no plan to save before a season starts"
    d = pg.evaluate("new Promise(res => { const r = indexedDB.open('nwcaa-realignment'); r.onsuccess = () => { const tx = r.result.transaction('kv'); const g = tx.objectStore('kv').get('directory'), p = tx.objectStore('kv').get('plan'); tx.oncomplete = () => res({ d: g.result, p: p.result || null }); }; })")
    assert d["d"]["schools"]["Gonzaga Tech"]["conference"] == "Big East" and d["d"]["schools"]["Gonzaga Tech"]["sports"] == ["w-volleyball"], d["d"]["schools"].get("Gonzaga Tech")
    assert d["p"] is None, "the folded plan is cleared"
    assert "Gonzaga Tech" in pg.locator("#app").inner_text()
    pg.evaluate("""async keep => { await new Promise(res => { const r = indexedDB.deleteDatabase('nwcaa-volleyball'); r.onsuccess = r.onerror = r.onblocked = () => res(); }); await new Promise(res => { const r = indexedDB.open('nwcaa-realignment'); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'); t.objectStore('kv').put(keep, 'directory'); t.oncomplete = () => { r.result.close(); res(); }; }; }); }""", keep)

    # The hub reads the sport apps' saves from this browser (same site):
    # put the basketball fixture where NWCAA Basketball will keep it, with
    # its last season not started (so the calendar shows games to play).
    bb = json.loads(pathlib.Path([f for f in files if f.endswith("basketball-women.json")][0]).read_text())
    last = max(bb["seasons"], key=int)
    for g in bb["seasons"][last]["games"]:
        if g.get("week", 0) > 3: g.update(final=False, homeR=None, awayR=None, homeLine=[], awayLine=[])
    pg.evaluate("""async txt => { await new Promise((res, rej) => { const r = indexedDB.open('nwcaa-basketball', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'); t.objectStore('kv').put(JSON.parse(txt), 'nwcaa-basketball-league'); t.oncomplete = () => { r.result.close(); res(); }; t.onerror = rej; }; r.onerror = rej; }); }""", json.dumps(bb))
    pg.goto(U + "#/home"); pg.reload(); pg.wait_for_function("document.querySelector('#app').innerText.toUpperCase().includes('NEXT UP')", timeout=15000)
    t = visit(pg, "#/home", "i-home-live")
    assert "Across the NWCAA" in t and "NEXT UP" in t.upper(), t[:400]
    t = visit(pg, "#/calendar", "j-calendar")
    assert pg.locator(".dc").count() > 0 and pg.locator(".dc-score").first.inner_text().strip() != "", t[:300]
    pg.click(".cal-jump a:has-text(\"Next to play\")"); pg.wait_for_timeout(400)
    t = pg.locator("#app").inner_text()
    assert "UPCOMING" in t and "BASKETBALL" in t.upper(), "the first day with games to play: " + t[:300]
    shot(pg, "j2-next")
    t = visit(pg, "#/sports", "k-sports")
    assert pg.locator(".sp-card").count() == 10
    href = pg.locator(".sp-card:has(h2:text-is(\"Basketball\"))").locator("a.btn").first.get_attribute("href")
    assert href == "../nwcaa-basketball/#/home", href
    # Apps with no save aren't given empty databases.
    names = pg.evaluate("indexedDB.databases().then(l => l.map(d => d.name))")
    assert "nwcaa-soccer" not in names and "nwcaa-tennis" not in names, names

    # Realignment once a sport app has a save: a conference from the
    # directory added, a founding school dragged in from the tray and one
    # moved with its menu, then saved as a plan for the apps.
    pg.goto(U + "#/realign"); pg.reload(); pg.wait_for_selector("#ra-save", timeout=15000)
    assert "REALIGNMENT" in pg.locator("#app").inner_text().upper()
    assert pg.locator(".ra-conf").count() >= 4 and pg.locator('[data-drop="Pacific Conference"]').count() == 0, "the board is the basketball save's conferences"
    pg.click("#ra-newconf"); pg.click('[data-conf="Pacific Conference"]')
    pg.evaluate('''() => { const dt = new DataTransfer(), src = document.querySelector('.ra-tray [data-school="Aurora State"]'), dst = document.querySelector('[data-drop="Pacific Conference"]');
      src.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true })); dst.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }''')
    mover = pg.eval_on_selector('.ra-board .ra-conf:not([data-drop="Pacific Conference"]) .ra-chip', "e => e.dataset.school")
    pg.select_option(f'[data-move="{mover}"]', "Pacific Conference")
    pac = pg.eval_on_selector_all('[data-drop="Pacific Conference"] .ra-chip', "els => els.map(e => e.dataset.school)")
    assert sorted(pac) == sorted(["Aurora State", mover]), pac
    pg.click("#ra-save"); pg.wait_for_selector("text=In the sports apps")
    plan = pg.evaluate("new Promise(res => { const r = indexedDB.open('nwcaa-realignment'); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('plan'); g.onsuccess = () => res(g.result); }; })")
    assert plan["schools"]["Aurora State"] == "Pacific Conference" and "Aurora State" in plan["joins"], plan["joins"]
    assert plan["info"]["Aurora State"]["mascot"] == "Owls" and len(plan["info"]["Aurora State"]["sports"]) == 10
    assert "In the sports apps" in pg.locator("#app").inner_text()
    shot(pg, "l-realign")

    # The school list (with logos set in this browser) downloads even once a
    # sport app has a save, from Realignment and from the Data page, and
    # imports into a fresh browser.
    pg.click('[data-edit="Aurora State"]'); pg.fill("#rs-logo", "https://example.com/aurora.png"); pg.click("#rs-ok"); pg.wait_for_timeout(300)
    with pg.expect_download() as dl: pg.click("#ra-export")
    listfile = tmp / "schools.json"; dl.value.save_as(listfile)
    got = json.loads(listfile.read_text())
    assert got["schools"]["Aurora State"]["logo"] == "https://example.com/aurora.png" and len(got["schools"]) >= 76, len(got["schools"])
    visit(pg, "#/data")
    with pg.expect_download() as dl2: pg.click("#d-list-export")
    assert json.loads(open(dl2.value.path()).read())["schools"]["Aurora State"]["logo"] == "https://example.com/aurora.png"
    fresh = b.new_context().new_page()
    fresh.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    fresh.goto(U + "#/data"); fresh.wait_for_selector("#d-list-import"); fresh.click("#d-list-import")
    fresh.wait_for_selector("#ri-file", state="attached"); fresh.set_input_files("#ri-file", str(listfile)); fresh.wait_for_timeout(300)
    fresh.click("#ri-ok"); fresh.wait_for_timeout(500)
    d2 = fresh.evaluate("new Promise(res => { const r = indexedDB.open('nwcaa-realignment'); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('directory'); g.onsuccess = () => res(g.result); }; })")
    assert d2["schools"]["Aurora State"]["logo"] == "https://example.com/aurora.png", "imported in the new browser"
    assert fresh.locator('[data-drop="Pacific Conference"] [data-school="Aurora State"]').count() == 1
    fresh.close()

    # The bracket editor: pool play from a template, a test run, saved to
    # the library the sport apps read.
    pg.goto(U + "#/brackets"); pg.wait_for_selector("#bk-new")
    pg.click("#bk-new"); pg.select_option("#bn-tpl", "pool-semis"); pg.wait_for_timeout(150)
    pg.fill("#bn-teams", "8"); pg.dispatch_event("#bn-teams", "change"); pg.wait_for_timeout(150)
    pg.click("#bn-make"); pg.wait_for_selector(".bk-box")
    pg.click("#bk-test"); pg.wait_for_selector("text=wins the title")
    pg.click("#bk-save"); pg.wait_for_timeout(400)
    lib = pg.evaluate("new Promise(res => { const r = indexedDB.open('nwcaa-brackets'); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('library'); g.onsuccess = () => res(g.result); }; })")
    assert len(lib) == 1 and lib[0]["teams"] == 8 and len(lib[0]["pools"]) == 2, lib
    assert pg.locator(".bk-lib-item").count() == 1
    shot(pg, "brackets")
    # Series, re-seeding and home fields: single elimination for 8, re-seeded,
    # the semifinals a best-of-three series at the higher seed's field.
    pg.click("#bk-new"); pg.select_option("#bn-tpl", "single"); pg.wait_for_timeout(150)
    pg.check("#bn-reseed"); pg.select_option("[data-rbest='1']", "3"); pg.select_option("[data-rsite='1']", "home")
    pg.click("#bn-make"); pg.wait_for_selector(".bk-box")
    assert pg.locator(".bk-box .bk-home").count() == 6, "six semifinal series games at home fields"
    assert "Best seed left" in pg.locator(".bk-board").inner_text()
    pg.click("#bk-test"); pg.wait_for_selector("text=wins the title")
    pg.click("#bk-save"); pg.wait_for_timeout(400)
    lib = pg.evaluate("new Promise(res => { const r = indexedDB.open('nwcaa-brackets'); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get('library'); g.onsuccess = () => res(g.result); }; })")
    sb = lib[1]
    assert sum(1 for g in sb["games"] if g.get("series")) == 6 and sum(1 for g in sb["games"] if g.get("site") == "home") == 6, sb["games"]
    assert any("rs" in (g.get("a") or {}) for g in sb["games"]), "re-seeded semifinals"
    shot(pg, "brackets-series")
    pg.set_viewport_size({"width": 390, "height": 800})
    for h in ["#/home", "#/calendar", "#/sports", "#/champions", "#/schools", "#/cup", "#/realign", f"#/school/{champ}"]:
        visit(pg, h)
        assert not pg.evaluate("document.documentElement.scrollWidth > window.innerWidth + 1"), f"{h} scrolls sideways on a phone"
    shot(pg, "h-mobile")
    b.close()

srv.shutdown()
errors += [f"404: {u}" for u in missing if "/img/conf/" not in u]
if errors:
    print("\n".join(errors)); sys.exit(1)
print("ui test passed")
