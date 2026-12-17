# Agent Terrarium v2: the widget home

v2 turns the home screen into a grid of widgets, with the pets living in a
strip along the bottom. It is built on the `v2` branch and goes to `main` only
when it is complete. Until then `main` stays the version people install.

The widget contract (sizes, data sources, your own widgets) is in
[WIDGETS.md](WIDGETS.md).

## The design

| iPad, landscape |
|---|
| ![iPad home](design/ipad.png) |

| Phone, page 1 | Phone, page 2 |
|---|---|
| ![Phone page 1](design/phone-1.png) | ![Phone page 2](design/phone-2.png) |

The Agents widget, by how many chats are open:

![Agents widget states](design/agents-states.png)

The HTML each picture was made from is in `design/`. The data in them is
demo data.

### What the design settles

- **Three sizes.** Small is one cell, medium two side by side, large two by
  two. Each widget picks the sizes it can draw.
- **iPad layout**, 6 columns by 3 rows: Usage large on the left; Clock and
  Weather small at the top in the middle; Calendar medium at the top right;
  Mac medium under Clock and Weather; Break and Battery small under Mac;
  Pull requests medium under Usage; Agents large on the right.
- **Phone layout**, 2 columns by 3 rows a page: (1) Clock, Weather, Usage;
  (2) Agents, Calendar; (3) Mac, Break, Battery, Pull requests.
- **The pets live only in the bottom 25%**, smaller than in v1: 64 px on a
  tablet, 44 px on a phone, helpers 26 and 18 px. Each has its name tag under
  it. The strip stays put when the phone's pages swipe.
- **One Agents widget** lists every chat as a row: its pet, its title, what it
  is doing and for how long. Needs you comes first, in amber; then working,
  done, idle. Past four rows the last one reads *+N more*. With no chats it
  lists the ones that finished last; with one chat that chat gets a bigger
  card. It is never empty.
- **Gauges use the open arc** of the v1 Mac gauges everywhere: Usage, Mac,
  Break, Battery.
- **Nothing repeats**: no chips, no title, no clock line above the grid.
- **Gone from v1**: the chat list page (the Agents widget replaces it), the
  7-day page and the streak, the clock page (the Clock widget replaces it),
  the usage bars.
- **The close-up stays, on double-tap only** (decided 2026-12-14): double-tap
  a pet and it grows out of the strip until the screen is its colour, then
  goes back. It never comes by itself, so the widgets stay readable.
- **v1's bottom line moves into the widgets** (decided 2026-12-14): when the
  Mac is gone each tile shows that its data is old or missing; *usage as of*
  goes in the Usage tile, the swap note in the Mac tile, and *tap for sound*
  in Settings, Sound.
- **Modular**: every widget can be turned on or off and moved, per device.
  Anyone can add a widget of their own without touching the code.

## More widgets

Beyond the ones in the pictures, v2 ships these, all off until you turn them
on. Each uses free sources with no account or key.

| Widget | Sizes | What it shows | Data |
|---|---|---|---|
| Saying | `s`, `m` | a short saying, a new one each day | a list written for this project, in `web/js/sayings.js`; you can add your own lines in Settings |
| Sun and moon | `s` | sunrise, sunset, day length, moon phase | Open-Meteo (the weather call), moon phase worked out on the page |
| Air | `s`, `m` | air quality index; medium adds pollen where Open-Meteo has it (Europe) | Open-Meteo Air Quality, every hour |
| Focus | `s` | a focus timer: tap to start, tap to stop, 25 minutes by default | on the device only |
| Now playing | `m` | track and artist from Music or Spotify | AppleScript on the Mac, every 10 s; off until turned on |
| Disk | `s` | free space on the Mac's disk | `os.statvfs`, every 5 min |
| World clock | `s` | the time in a second place you pick | on the device only |
| Countdown | `s` | days until a date you name ("Trip, 3 March") | set in Settings |

The sayings are original lines written for the project, not quotes, so
there is no question of who owns them.

## Settings

Everything can be set from the page: no command line needed after `install`.
The commands stay for those who like them.

Some settings belong to the device (each screen can look different), some to
the Mac (every screen shows the same thing).

| Section | Settings | Kept on |
|---|---|---|
| Widgets | a switch for each widget, built in and your own; its size; the order they are placed in; *Edit layout* (opens edit mode); *Reset layout* | device |
| Place | the place for the weather, sun and air: search by name, pick from up to five matches (*Paris, France* / *Paris, Texas*); or *Use this device's location once*; or *No place* (weather off) | Mac |
| Calendar | paste your calendar's secret iCal address; *Connected, last read 15:05* or the error; *Remove*; the countdown words | Mac |
| GitHub | pull requests on or off; shows whether `gh` is installed and signed in | Mac |
| Usage | the days you work, for the week's pace mark (v1's `set-workdays`) | Mac |
| Break | knock on or off; minutes of work before the knock (v1: 50) | Mac |
| Character | the four characters; your own, loaded from a file on this device (checked as `set-character` checks it); style | Mac for your own, device for the pick and style |
| Pets | hats and accessories, weather in the pets' world, what they hold, helpers, birthday | device, birthday on the Mac |
| Sound | on, quiet, test | device |
| Mac gauges | CPU, GPU, Memory, Heat, swap note | device |
| Extras | saying lines of your own, world clock place, countdown date, focus minutes | device |
| Screen | OLED care on or off (on by default on phones), night hours for dimming | device |
| About | version, where the data comes from (with the Open-Meteo credit), the Mac's last word | none |

**The place.** *Use this device's location once* asks the browser for the
position a single time, rounds it to two decimals (about 1 km), sends it to the
Mac and forgets it; the device is never asked again unless you press it again.
Browsers allow this only over HTTPS, so it works through Cloudflare and over
USB (`localhost`), not over plain Wi-Fi, where the button says so and the
search still works. The Mac keeps only the rounded position and the name you
see, as `set-weather` does today.

**Edit mode.** Hold a tile for half a second (holding a pet still pets it).
The tiles wiggle. Drag a tile to move it; it snaps to free cells. Each tile
gets a minus button to hide it and a size button that steps through its
sizes. An *Add widget* button lists the hidden ones. *Done* saves.

**Placement rule.** Widgets are placed in the saved order, each at its saved
cell if it is free, otherwise at the first free cell, left to right and top
to bottom (on the phone: page by page). A hidden widget leaves its cells
empty; the others do not jump to fill them.

**What the page can never change**: anything that makes the Mac run a
program or read a file. Your own widgets are added only with `add-widget` on
the Mac; the page can turn them on and off. The Worker token, the Access
settings and the page key are command line only too.

## Screen care (OLED)

An LCD does not burn in; an OLED can, where the same bright pixels stay lit
for hours: tile edges, labels like *USAGE*, and the filled amber and cream
tiles. A browser cannot tell which panel it is on, so Settings has *OLED care*,
on by default on phones (most are OLED) and off on tablets. The aim is to
protect the panel without the layout ever visibly moving.

On every screen:

- **Dim when quiet**, as v1: after 10 minutes with nothing happening, and more
  at night.

With OLED care on, also:

- **Slow orbit.** The whole screen moves along a circle 4 px wide, one lap an
  hour: about one pixel every two minutes, too slow to see, but no edge or
  letter sits on the same pixels for long. It replaces v1's minute jumps. Whole pixels only, and
  only with OLED care on (Arad, 2026-12-17): an LCD tablet cannot burn in.
- **Bright fills calm down.** The amber *needs you* row and the cream one-chat
  card are full colour when they appear, and after 3 minutes turn into a
  tinted background with coloured text: same place, same layout, a fraction
  of the light. They light up again when anything about that chat changes.
- **Text one step dimmer.** Main text at 85% white instead of 95%: hard to
  see, but it is the brightest thing that never moves.
- **Dark when nobody is there.** After 30 minutes with no chat working, and
  all night, the tiles fade to black with only their numbers left, dim. The
  pets keep walking; moving pixels do not burn in. The first event or touch
  brings everything back.
- **Black when the Mac is gone.** If the Mac has not been heard from for 10
  minutes, everything fades to black but a small dim clock that wanders.

Nothing swaps places: v2 keeps the layout you set.

## Decisions

- **The page stays one file when served.** The Worker imports `index.html`
  as one string and `install` copies one page, so v2 writes the page as
  several files under `web/` and `tools/build_page.py` (standard library only)
  joins them into `index.html`, which stays committed. A test fails when
  `index.html` is older than its sources.
- **No packages, as in v1**: Python 3.9 from macOS, plain JavaScript, no
  frameworks, no build tools beyond the script above.
- **No code from outside runs in the page.** Built-in widgets are part of the
  page; your own widgets send data only, drawn by four fixed templates.
- **All text is set with `textContent`.** Chat titles, event titles and pull
  request titles are text from elsewhere.
- **The page makes no requests of its own** besides the Mac or the Worker:
  system font instead of a web font, no images from outside.
- **New data that leaves the Mac is off until you turn it on.** Calendar
  events, pull request titles and what is playing are new kinds of data on
  the page (and in your Cloudflare account, if you use it). Each is turned on
  by itself, in Settings or with its command.
- **Settings go both ways.** v1's page only listens. In v2 the page can also
  send a setting to the Mac. On Wi-Fi it posts to the Mac's server with the
  key. Through Cloudflare it posts to the page Worker (behind Access, same
  origin only), the Durable Object keeps it, and the Mac collects it in the
  answer to its next push; the push heartbeat drops from 60 to 15 seconds so
  that takes moments. The Mac accepts only the settings it knows, checks each
  value's type and length, and never sends the calendar address back to the
  page (it shows *Connected*).
- **Place search goes through the Mac or the Worker** (`/place?q=`), which
  asks Open-Meteo's geocoding, so the page itself still asks no outside
  server.

## Data the page needs

What exists in v1 is kept. New:

| Key | From | Every | Notes |
|---|---|---|---|
| `weather.today` | Open-Meteo, the same call with more fields | 30 min | high, low, sunset, first hour of rain in the next 12 with its chance, wind |
| `agents.recent` | the hooks already seen | live | the last 3 chats that ended in the past 12 hours: title, when, how long it ran |
| `agents.counts` | the hooks | live | open chats by mood, so *+N more* is right even past the chats sent |
| `widgets.battery` | `pmset -g batt` | 60 s | percent, charging, time to full or empty; absent on a Mac without a battery |
| `widgets.calendar` | an iCal address you give (`set-calendar <url>`) | 15 min | today's events, tomorrow's first, and countdowns |
| `widgets.prs` | `gh` on the Mac (`set-github on`) | 5 min | your open pull requests and their checks |
| `weather.sun` | Open-Meteo, the same call | 30 min | sunrise, sunset, day length |
| `widgets.air` | Open-Meteo Air Quality | 1 h | air quality index, pollen where available; only when Air is on |
| `widgets.nowplaying` | AppleScript to Music and Spotify | 10 s | track, artist, playing or paused; only when Now playing is on |
| `widgets.disk` | `os.statvfs` | 5 min | free and total space |
| `config` | `~/.agent-terrarium/config.json` | live | the Mac's settings the page shows: place name, calendar connected or not, GitHub on or off, workdays, break minutes, birthday; never the calendar address |
| `widgets.<id>` | your own widgets | as set | see WIDGETS.md |

The Break widget needs no new data: it uses what the knock already uses.

## Tasks

Each task is one branch off `v2` (`v2-NN-short-name`), merged into `v2` when
its *Done when* holds. Tasks in the same phase touch different files and can
be built at the same time. Every task keeps the rules in *Decisions* above.

Tests: `/usr/bin/python3 -m unittest discover tests` for Python, and
`node --test tests/` for the page's pure functions (Node's own test runner,
no packages). `tools/demo_server.py` serves the page with fixed demo data, so
a change can be checked in a browser, or by a headless screenshot, without
Claude Code running.

### Phase 0: groundwork (one after the other)

**V01. Split the page and the script.** Move `index.html`'s CSS and script
into `web/` (`web/shell.html`, `web/css/*.css`, `web/js/*.js`), and write
`tools/build_page.py` that joins them back into `index.html`. The built page
must be the same page as before, byte for byte apart from whitespace. Move the
weather loop and the Mac loop out of `agent_terrarium.py` into `sources/` with
the `read(config)` and `EVERY` shape from WIDGETS.md, with a small runner in
`agent_terrarium.py`; `install` copies `sources/` too. Add
`tools/demo_server.py` and the first tests, including the freshness check.
*Done when*: v1 looks and works as before on Wi-Fi and through the Worker;
the tests pass.

**V02. Widget core.** `web/js/core.js` (the `Terrarium.widget` registry and
render loop), `web/js/grid.js` (the grid for wide and narrow screens, the
placement rule, default layouts from *What the design settles*, saving per
device), `web/css/widgets.css` (tiles, sizes, palette). The shell gets two
empty containers, `#widgets` and `#strip`, so later tasks need not edit it.
Draw placeholder tiles with each widget's name. *Done when*: the default
layouts match the design pictures on a 1180 x 820 and a 390 x 844 screen;
placement has unit tests (saved cell free, taken, off the grid, hidden
widget, more widgets than cells).

**V03. Pets in the strip.** Pets walk, rest, wave and knock only inside
`#strip`, at the sizes in the design, each with its name tag; helpers and
props scale with them. Remove v1's usage panel and top line. *Done when*:
pets never leave the strip on any screen size from 360 px wide to 1366 px,
in every mood, and petting, knocking and the weather in their world still
work.

### Phase 1: the widgets (at the same time, after V02)

Each widget is its own `web/js/widgets/<id>.js`, and its own `sources/<id>.py`
when it needs new data. Each one draws every size it lists, matches the
design for its default size, and has a test for its source when it has one.

**V04. Usage** (`l`, `m`). The two open arcs with the pace marks, the legend
with reset times, and the forecast line from v1's limit forecast, shown only
when the limit would come before the reset. Medium: one arc and the legend.

**V05. Clock and Break** (`s`). Clock: time, weekday, date. Break: the arc
fills up to the next knock, with minutes left and the time of the stretch;
when the knock is off the widget says so.

**V06. Weather** (`s`, `m`). The new `weather.today` fields in
`sources/weather.py`; the small tile as designed, the medium one adds the
next hours. Keep the Open-Meteo credit on the Settings page.

**V07. Mac** (`m`, `s`). The v1 gauges (CPU, GPU, Memory, Heat, swap note)
moved into a tile; the per-gauge switches stay in Settings. Small: CPU and
Memory only.

**V08. Agents** (`l`, `m`). `agents.recent` and `agents.counts` in the Mac's
view; the rows, the order, the one-chat card, the empty state and *+N more*,
as in the states picture. Medium shows 3 rows. Tapping a row makes that pet
wave; tapping a pet makes its row glow.

**V09. Calendar** (`m`, `l`). `sources/calendar.py`: fetch the iCal address
from `set-calendar <url>` (kept in `~/.agent-terrarium/config.json`, never
logged), and read it with the standard library: events, all-day events, time
zones (`zoneinfo`), repeating events (`RRULE` with `FREQ`, `INTERVAL`,
`COUNT`, `UNTIL`, `BYDAY`, and `EXDATE`). Today's events, then tomorrow's
first, then *Coming up*: all-day events in the next 30 days, or only those
whose title starts with a word from `set-calendar-countdown <words>`. Tests
with small `.ics` files, repeating events included.

**V10. Battery** (`s`). `sources/battery.py` reads `pmset -g batt`: percent,
charging or not, time to full or empty. Absent on a Mac without a battery.

**V11. Pull requests** (`m`, `l`). `sources/prs.py`, off until
`set-github on`: your open pull requests through `gh` (`gh search prs
--author=@me --state=open`), with each one's checks: passing, running,
failed. Hidden when `gh` is missing or signed out, with the reason in edit
mode.

**V12. More widgets.** Saying, Sun and moon, Air, Focus, Now playing, Disk,
World clock and Countdown, as in *More widgets*: one file each in
`web/js/widgets/`, sources in `sources/air.py`, `sources/nowplaying.py` and
`sources/disk.py`, and about 100 original sayings in `web/js/sayings.js`.
Small enough to split across two builders if wanted.

### Phase 2: making it yours (at the same time, after V02)

**V13. Settings both ways.** The channel in *Decisions*: `POST /settings` on
the Mac's server and the page Worker, the Durable Object's queue, the
pending settings in the push answer, the 15 second heartbeat, `/place?q=` on
both, and the Mac's check of every key and value. Every CLI `set-` command
and the page share one function that applies a setting. *Done when*: a
setting made on the page reaches the Mac on Wi-Fi and through Cloudflare;
unknown keys, wrong types and too-long values are refused and tested; a
request without the key or from another origin is refused.

**V14. Settings page and edit mode.** Everything in *Settings* above, in
`web/js/settings.js` and `web/js/edit.js`: every section, the place search
with its list of matches, *Use this device's location once* (HTTPS only,
rounded to two decimals), the calendar address field, your own character
from a file, and edit mode. Touch and mouse both. *Done when*: every row of
the Settings table works; a layout made in edit mode survives a reload;
hiding, adding, resizing and *Reset layout* work on both screen kinds.
Needs V13 for the Mac's settings.

**V15. Your own widgets.** Load `~/.agent-terrarium/widgets/*/widget.json`,
run the commands as WIDGETS.md says (schedule, time limit, size limit, checks
for each template), send the result to the page, and draw it with the four
templates in `web/js/templates.js`. Add `add-widget`, `remove-widget` and
`widgets`. Ship one example in `examples/widgets/todo/` (lines of a text file
as a `list`). *Done when*: the example works end to end; bad output (not
JSON, too big, wrong shape, too slow) is logged and shows *No data*; tests
cover each case.

**V16. Phone pages.** The narrow layout's pages, swipe between them with page
dots, the strip fixed below. Edit mode can drag a tile to the next page.

**V17. Screen care.** Everything in *Screen care (OLED)*: the slow orbit in
place of v1's jumps, dimming, and with OLED care on the calming fills, dimmer
text, the dark and black states. *Done when*: in the demo server with the
clock sped up, each state comes and goes as described, and no element stays
on the same pixel for more than 5 minutes.

### Phase 3: finishing (after all of the above)

**V18. Security pass.** Add a Content Security Policy to the Mac's server
and the Worker (no outside scripts, styles, fonts or connections). Check
that every piece of outside text reaches the page through `textContent`,
that own widgets cannot add markup, styles or links, that the settings
channel cannot make the Mac run a program or read a file, and that no new
data leaves the Mac unless it was turned on. Reviewed by the maintainer.

**V19. Clean up and document.** Remove v1's chat list, 7-day and clock pages
and their code. New README sections and screenshots for v2; a *Make your own
widget* section pointing to WIDGETS.md.

**V20. Ship.** Merge `v2` into `main`, install, deploy both Workers, and
check it on an iPad and a phone, on Wi-Fi and through Cloudflare.
