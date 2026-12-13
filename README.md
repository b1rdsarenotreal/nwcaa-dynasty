# NWCAA Dynasty

**National Women's Collegiate Athletic Association.** An alternate 2030 in
which women's athletic departments leave their schools' combined
departments and form their own association, for fair resources and
treatment. This is its front door, at b1rdsarenotreal.github.io/nwcaa-dynasty.

It runs like AAU Dynasty, with its own look:

- **Membership / Realignment:** before any sport is played, build the
  founding NWCAA: add schools one at a time or paste a whole list, create
  conferences and drag schools into them, and pick which sports each school
  sponsors. Once sports are under way, the same page plans realignment, and
  each sport's app offers the plan in its offseason.
- **Calendar:** every sport's games on any day, as scoreboard cards.
- **Sports:** each sport's season at a glance, with links into its app.
- **The record book:** national and conference champions, national
  tournament brackets, every school across every sport, conference pages
  and the All-Sports Cup.
- **Brackets:** the conference tournament bracket editor the sport apps read.

## Sports

Ten women's sports, each played in its own app (built one at a time, like
the AAU apps), all on this site so this hub reads their saves from the
browser:

| Season | Sport | App folder |
|---|---|---|
| Fall | Volleyball | `nwcaa-volleyball` |
| Fall | Soccer | `nwcaa-soccer` |
| Fall | Field Hockey | `nwcaa-fhockey` |
| Winter | Basketball | `nwcaa-basketball` |
| Winter | Ice Hockey | `nwcaa-hockey` |
| Spring | Water Polo | `nwcaa-wpolo` |
| Spring | Tennis | `nwcaa-tennis` |
| Spring | Softball | `nwcaa-softball` |
| Spring | Lacrosse | `nwcaa-lacrosse` |
| Spring | Beach Volleyball | `nwcaa-beach` |

## School list

The NWCAA starts with no schools. On Realignment, **Import a list** takes
one school a line, comma or tab separated (paste from a spreadsheet):

```
School, Abbr, Mascot, City, Color, Second color, Conference, Logo link
Stanford, STAN, Cardinal, "Stanford, Calif.", #8C1515, #FFFFFF, Pacific Conference
```

Only the name is needed. **Download list** saves the list as a file, which
Import (on another device) reads back.

## Run it

Static site, no build step. GitHub Pages: Settings → Pages → Deploy from a
branch → `main`, `/ (root)`. Locally: `python3 -m http.server`.
