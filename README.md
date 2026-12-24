# Agent Terrarium

**Desk pets that show what your coding agents are doing.**

Put an old phone or iPad next to your laptop. Every Claude Code or Antigravity
chat becomes a little desk pet along the bottom of the screen: it focuses while
the agent works, waves when the agent needs you, celebrates when it is done and
falls asleep when nothing is open. Above them sits a grid of widgets: your
Claude usage (5-hour and weekly limits), every chat and what it is doing, the
clock, the weather, your calendar, the Mac's gauges and more, so you never have
to open a terminal to check.

![Agent Terrarium on an iPad: widgets for usage, clock, weather, calendar, Mac, agents and more, with the pets' strip along the bottom](docs/screenshots/ipad.png)

- Works with **Claude Code** in the terminal and in the **Claude desktop app**
- Works with **Antigravity** too: its chats appear as levitating pets in the same strip ([more](#antigravity))
- Any **second screen**: spare iPhone, Android phone, iPad or tablet, as a home screen web app
- One pet per chat, with **little helpers for subagents**
- **Usage meter** for the 5-hour session and the week, with reset times
- **Widgets** you can move, resize and turn off, or [write yourself](#make-your-own-widget)
- Runs on your own Mac, and optionally your own **Cloudflare** account behind a login
- No API key, no account, no tracking. MIT licensed.

## Contents

- [What you see](#what-you-see)
- [Widgets](#widgets)
- [Settings](#settings)
- [Screen care](#screen-care)
- [Characters](#characters)
- [Make your own widget](#make-your-own-widget)
- [Screenshots](#screenshots)
- [How it works](#how-it-works)
- [Install](#install)
- [Open it on the phone or tablet](#open-it-on-the-phone-or-tablet)
- [From anywhere: Cloudflare](#from-anywhere-cloudflare)
- [Weather](#weather)
- [Usage from the desktop app](#usage-from-the-desktop-app)
- [Antigravity](#antigravity)
- [Privacy](#privacy)
- [Security](#security)
- [Uninstall](#uninstall)
- [Files](#files)
- [Help wanted: Codex and Windows](#help-wanted-codex-and-windows)

## What you see

The home screen is a grid of widgets with the pets' strip along the bottom
quarter of the screen.

- **iPad or any screen 900 px wide and up:** one grid of 6 columns by 3 rows.
- **Phone or upright tablet:** pages of 2 columns by 3 rows. Swipe over the
  widgets to turn the pages; dots show which page you are on. The strip stays
  put.

Swipe left from home for [Settings](#settings) (on a phone, swipe on the pets'
strip, since a swipe over the widgets turns their pages). Swipe right or down
to come back. After a minute and a half without a touch the page goes home by
itself.

### The pets

Each open chat gets its own pet in the strip, with the chat's name under it, in
its own colour. Claude chats appear as grounded **Pip-C** pets walking along
the floor line; Antigravity chats appear as levitating **Lumi-A** pets hovering
above it in cool colours.

| The pet | When |
|---|---|
| asleep | no chat open, or the Mac can't be reached |
| hanging out | a chat is open and waiting for you to type |
| working | the agent is working; calm scanning eyes with thinking dots, holding a tool in its right hand (writing, reading, web, or a hard hat for commands) |
| needs you (waves) | a permission prompt or a question |
| done! | the agent just finished (starry eyes after a long task) |
| sweating | that provider's session is past 95% of its limit, or past 80% and on pace to run out before it resets (Claude's limit never affects Antigravity, and vice versa) |

- **Tap** a pet and it reacts immediately (wave, hearts, spin or giggle).
- **Hold** a pet to pet it until it dozes off. **Drag** it to carry it about the strip.
- **Helpers.** When an agent starts subagents, small helpers appear, one for each subagent (head-and-boots minis for Claude, floating minis for Antigravity). Each one walks around its pet's part of the strip by itself and leaves when it finishes. A big crowd gets smaller so all of them fit.
- **Break knock.** After 50 minutes of work (you can change it in Settings), a pet walks up and knocks on the glass, then stretches when you tap.
- **Weather and resets.** Randomized rain with splashes and a left-hand umbrella (keeping the right hand free for tools), harsh thunderstorms with lightning, snow with drifts on the ground, and starry nights with the moon. When a 5-hour usage window resets, confetti and sparks celebrate over that provider's pets only.
- **Sound.** A short chime when an agent needs you, never at night.
- **Hats and scarves.** A nightcap at night, sunglasses on clear mornings
  (07:00 to 12:00), a knit scarf when it is cold, and a party hat on your
  birthday once you set it, in Settings or with
  `/usr/bin/python3 agent_terrarium.py set-birthday 07-14` (month, then day).

### Edit mode

Hold a tile for half a second. The tiles wiggle. Drag a tile to move it; it
snaps to free cells (on a phone you can drag it to the next page). Each tile
gets a minus button to hide it and a *Size* button that steps through its
sizes. *Add widget* lists the hidden ones. *Done* saves. The layout is kept on
each device; Settings has *Reset layout*.

## Widgets

A widget is small (one cell), medium (two side by side) or large (two by two).
A widget whose data is missing stays out of the grid, so a Mac with no battery
never shows an empty Battery tile.

| Widget | Sizes | What it shows |
|---|---|---|
| Claude | large, medium | Claude's 5-hour and weekly limits as two open arcs, the time until each resets, and a thin mark where an even pace would be; when you are on track to run out before the reset, a line says around when |
| Antigravity | large, medium | Antigravity's Gemini 5-hour and weekly limits in the same two-arc view, read with `agy usage` when `agy` is installed |
| Agents | large, medium | every chat as a row: its pet, its title, what it is doing and for how long. Needs you comes first, in amber. With no chats it lists the ones that finished last |
| Clock | small | time, weekday, date |
| Weather | small, medium | now, high and low, rain coming; medium adds the next hours. Needs a [place](#weather) |
| Calendar | medium, large | today's events, tomorrow's first, and what is coming up. Needs your calendar's secret iCal address |
| Mac | large, medium, small | CPU, GPU, memory, heat and swap, with the fans in the bottom corners; large uses a concentric dial, small shows CPU and memory. [How memory is counted](#memory) |
| Break | small | how long until the next knock, and when |
| Battery | small | the Mac's battery: percent, charging, time to full or empty |
| Pull requests | medium, large | your open pull requests and their checks, read with the GitHub CLI (`gh`). Off until `set-github on` |

**More widgets**, all off until you turn them on in Settings or with *Add
widget* in edit mode:

| Widget | Sizes | What it shows |
|---|---|---|
| Saying | small, medium | a short saying, a new one each day; add your own lines in Settings |
| Sun and moon | small | sunrise, sunset, day length, moon phase |
| Air | small, medium | air quality; medium adds pollen where Open-Meteo has it (Europe) |
| Focus | small | a focus timer: tap to start, tap to stop, 25 minutes unless you change it |
| Now playing | medium | track and artist from Music or Spotify. Also needs `set-nowplaying on` |
| Disk | small | free space on the Mac's disk |
| World clock | small | the time in a second place you pick |
| Countdown | small | days until a date you name |

The sayings are original lines written for this project. Weather, Sun and
moon and Air come from Open-Meteo, free and with no key.

### Memory

The memory gauge is not Activity Monitor's *Memory Used*. It shows how full
macOS itself counts memory: 100 minus the free percentage that the
`memory_pressure` command prints. macOS counts cached files and memory it can
cheaply squeeze as still free, so the gauge reads lower than *Memory Used*,
which counts compressed memory as taken. A Mac with 16 GB can show 13 GB used
and the gauge 60%. The colour follows macOS's memory pressure, like the graph
in Activity Monitor: green is fine, amber means macOS is working to make room,
red means it is short.

### Fans

Each fan gets a corner: its speed in turns a minute (rpm), and a ring that
fills up towards its top speed, amber from two thirds of it and red near it.
The blades turn faster when the real fan does. The speeds are only read, never
set, and need no admin rights. A Mac without fans shows none.

## Settings

Everything can be set from the page; the commands stay for those who like
them. Some settings belong to the device (each screen can look different),
some to the Mac (every screen shows the same thing).

| Section | What |
|---|---|
| Widgets | what is on the home screen and what is not, with *Add* and *Remove*; each widget's size; *Move widgets*; *Reset layout*. To move a widget, hold it and drag it: dropped on another widget, the two swap places; on the phone, drop it at the left or right edge to send it to the page before or after |
| Place | the place for weather, sun and air: search by name, or *Use this device's location once*, or *No place* |
| Calendar | paste your calendar's secret iCal address; *Remove*; the countdown words |
| GitHub | pull requests on or off |
| Usage | the days you work, for the week's pace mark |
| Break | the knock on or off, and the minutes of work before it |
| Character | default Pip-C and Lumi-A pair, or your own character from a file |
| Pets | hats and accessories, weather in the pets' world, what they hold, helpers, birthday |
| Sound | on or quiet, and a test |
| Mac gauges | CPU, GPU, memory, heat (the chip: warm from 60 °C, hot from 80, very hot from 95), swap, fans |
| Extras | your own sayings, the world clock's place, the countdown, the focus minutes |
| Screen | OLED care, night hours |
| About | where the data comes from, and the Mac's last word |

*Use this device's location once* asks the browser for the position a single
time, rounds it to two decimals (about 1 km) and sends it to the Mac. Browsers
allow this only over HTTPS or `localhost`, so it works through Cloudflare and
over USB, not over plain Wi-Fi, where the search still works.

The page can never make the Mac run a program or read a file: your own widgets
and the Worker settings are command line only.

## Screen care

To save the screen:

- The whole screen moves along a circle 4 px wide, one lap an hour: too slow
  to see, but nothing sits on the same pixels for long.
- It dims after 10 quiet minutes, and more at night (23:00 to 07:00 unless you
  change the night hours in Settings).

An OLED screen can burn in where the same bright pixels stay lit for hours.
With *OLED care* on (on by default on phones, off on tablets), also:

- The bright amber *needs you* row and the one-chat card calm down to a tinted
  background after 3 minutes, and light up again when that chat changes.
- Text is a step dimmer.
- After 30 minutes with no chat working, and all night, the tiles fade to
  black with only their numbers left, dim. The pets keep walking.
- If the Mac has not been heard from for 10 minutes, everything fades to black
  but a small dim clock that wanders.

The first event or touch brings everything back. The layout never moves.

## Characters

Claude Code and Antigravity each get their own paired satin-vinyl figurine out
of the box, or you can [draw your own](#your-own-character). Both share the
same moods, hats, scarves, rain umbrellas and tools.

![Pip-C for Claude and Lumi-A for Antigravity across five moods, with their mini helpers](docs/screenshots/characters.png)

- **Pip-C (Claude):** grounded figurine standing on the floor line in warm tones, with head-and-boots mini helpers
- **Lumi-A (Antigravity):** levitating figurine hovering over a glowing floor ring in cool tones, with floating mini helpers

### Your own character

Draw your own and pick it as *Custom* in Settings. Load it on one device with
*Load your own character* in Settings, or for every screen with one line on
the Mac, from a file or an https link someone shared with you:

```
/usr/bin/python3 agent_terrarium.py set-character blob.json
```

It checks the file, saves it as `~/.agent-terrarium/character.json` and keeps
the one before as `character.backup.json`. `set-character none` takes it away.
A character file looks like this:

```json
{
  "name": "Blob",
  "color": "#e8c468",
  "solid": true,
  "art": "<rect class=\"body legA\" x=\"4\" y=\"8\" width=\"2\" height=\"2\"/><rect class=\"body legB\" x=\"10\" y=\"8\" width=\"2\" height=\"2\"/><rect class=\"body\" x=\"3\" y=\"0\" width=\"10\" height=\"8\"/>"
}
```

- `art` is SVG shapes (`rect`, `path`, `circle`, `ellipse`, `polygon`, `g`) on
  the same grid as the others: the eyes sit at (5.5, 4) and (10.5, 4), the head
  top near y 1, the feet at y 10, so hats and props fit.
- `class="body"` takes the character's colour. `legA` and `legB` step in turn
  while it walks; `armL` and `armR`, if you draw them, wave and knock.
- `eyes` (optional): two `[x, y, width, height]` boxes. `robot: true` gives
  glowing screen eyes.
- The Mac sends the file along with everything else, so it works on Wi-Fi and
  through Cloudflare, and the change shows within a few seconds. The page keeps
  only shapes and plain attributes; anything else in the file is dropped.

The file stays on your Mac and is never part of the repository. A character
you load is your own choice: only load drawings you have the right to use, and
not someone else's logo, mascot or trademark.

## Make your own widget

A widget of your own is a folder with a `widget.json` and a command that
prints one JSON object. The Mac runs the command on a schedule and the page
draws what it prints with one of four templates: `stat`, `gauge`, `list` or
`text`. The page never runs code from a widget.

`examples/widgets/todo` shows the lines of a text file as a list:

```json
{
  "id": "todo",
  "name": "To do",
  "template": "list",
  "sizes": ["m", "l"],
  "every": 60,
  "command": ["/usr/bin/python3", "read.py"]
}
```

```
/usr/bin/python3 agent_terrarium.py add-widget examples/widgets/todo
/usr/bin/python3 agent_terrarium.py widgets
/usr/bin/python3 agent_terrarium.py remove-widget todo
```

`add-widget` checks the folder, copies it to `~/.agent-terrarium/widgets/todo/`
and runs the command once to show what the page will get. `widgets` lists
yours, `remove-widget` takes one away. Each command runs at most every 30
seconds, with a 10 second limit and 16 KB of output.

A widget's command runs as you, with your files: only add widgets you trust.
What it prints shows on the page, and goes through your Cloudflare account if
you use it, so keep secrets out of it. The full contract, with each template's
fields, is in [docs/v2/WIDGETS.md](docs/v2/WIDGETS.md).

## Screenshots

| iPad | Phone |
|---|---|
| ![iPad home screen: the full widget grid](docs/screenshots/ipad.png) | ![Phone home screen: the first page of widgets](docs/screenshots/phone.png) |

## How it works

Claude Code feeds it through two of its own features:

- the **status line**, which gets the 5-hour and weekly usage
- **hooks**, which say when the agent is working, done, starts a subagent, or needs an answer

`agent_terrarium.py` saves that in `~/.agent-terrarium/state.json` and serves a page on
port 8765. Small readers in `sources/` add the weather, the Mac's gauges, the
battery, the calendar and the rest, each on its own schedule. The phone opens
the page full screen and gets every change live. Antigravity's own hooks feed
it the same way (see [Antigravity](#antigravity)). Nothing reads Claude's
sign-in; only Claude Code talks to Anthropic.

Plain Python 3 from macOS, no packages to install. The page is written as
several files under `web/`; `tools/build_page.py` joins them into the one
`index.html` that is served.

## Install

```
git clone https://github.com/Arad-Afzali/agent-terrarium.git
cd agent-terrarium
/usr/bin/python3 agent_terrarium.py install
```

This copies the script, the page and `sources/` to `~/.agent-terrarium/app` (launchd can't read
`~/Desktop`), adds the status line and hooks to `~/.claude/settings.json`
next to any hooks already there (a backup goes to `~/.agent-terrarium/`), and
starts the server with launchd. If Antigravity is on the Mac, it also adds
its hooks to `~/.gemini/config/hooks.json`. Run it again after changing the
code.

It stops if you already have a status line of your own.

## Open it on the phone or tablet

```
/usr/bin/python3 agent_terrarium.py url
```

- **Wi-Fi:** open the first address. Without the key the server answers 404.
- **Android over USB:** `adb reverse tcp:8765 tcp:8765`, then the localhost
  address. Here the page can also keep the screen on by itself.

Then:

- **Android:** Chrome, menu, *Add to Home screen*, open it from there. Turn on
  *Stay awake* in Developer options so the screen stays on while charging.
- **iPhone or iPad:** Safari, Share, *Add to Home Screen*. Over Wi-Fi the page
  can't keep the screen on, so set Auto-Lock to *Never* while it's on the desk.

The app is called *Terrarium* on the home screen. Both systems let you type
another name while adding it.

Tap the screen once to turn on the sound.

## From anywhere: Cloudflare

The same page also runs on Cloudflare, behind a Cloudflare Access login, so it
works away from the Wi-Fi and the page can keep the screen on (HTTPS). The free
plan is enough.

- `worker/index.js` (`agent-terrarium`): the page and a live WebSocket, only after
  an Access login. A Durable Object keeps the latest state and passes each
  update to every open page. Settings made on the page wait there until the
  Mac collects them.
- `worker/push.js` (`agent-terrarium-push`): the Mac's door. No login, but it only
  takes a POST to `/push` with the secret token, and hands it to the same
  Durable Object.

Set up once:

```
cd worker
wrangler deploy
wrangler deploy -c push.toml
cd ..
/usr/bin/python3 agent_terrarium.py set-worker https://agent-terrarium-push.<subdomain>.workers.dev
/usr/bin/python3 agent_terrarium.py install
```

`set-worker` makes a new token, gives it to the push Worker and saves it in
`~/.agent-terrarium/worker.json`. Once that file exists the Mac pushes to
Cloudflare instead of serving the page itself.

Access: on the `agent-terrarium` Worker, *Access* tab, protect all traffic with a
policy that lets only you in. Then give the Worker your team domain and that
app's AUD tag (Zero Trust, Access, Applications, the app, *Overview*). Both are
kept as Worker secrets, not in the code:

```
/usr/bin/python3 agent_terrarium.py set-access <team>.cloudflareaccess.com <AUD tag>
```

Until both are set the Worker turns everyone away.

## Weather

Off until you pick a place, in Settings, *Place*, or by name on the Mac:

```
/usr/bin/python3 agent_terrarium.py set-weather Paris
```

If several places share the name, it lists up to five (Paris in France, Paris
in Texas, ...) and asks which one. You can also give the coordinates yourself,
and then nothing is looked up:

```
/usr/bin/python3 agent_terrarium.py set-weather Paris 48.86 2.35
```

The Mac asks Open-Meteo (free, no key) for the place once, then for the weather
every 30 minutes, with those coordinates. The same place is used for Sun and
moon and for Air. Open-Meteo's free service is for non-commercial use.

## Usage from the desktop app

The Claude desktop app runs hooks but not the status line. But each time it
shows or refreshes its usage bar, it asks claude.ai for the usage, and its web
cache (`~/Library/Application Support/Claude/Cache/Cache_Data`) keeps the
answer on disk. While `run` is going, the script looks at that cache every 30
seconds and takes the newest answer: the exact 5-hour and weekly percentages
and reset times. It sends no message and makes no request, so it uses none of
the plan. It reads only the file header of other cache entries, to find the
usage one.

The answer is compressed with zstd, so it needs `brew install zstd`.
`agent_terrarium.py usage` reads it once by hand. If the app changes its cache, the
Usage widget just stops updating; the status line in a terminal session still
fills it. The idea comes from Codenotch, which reads the same file.

## Antigravity

If Google's Antigravity is installed (`~/.gemini` exists), `install` adds a
small entry to its hooks file, `~/.gemini/config/hooks.json`, next to any
hooks already there. The file is shared by Antigravity's app, IDE and `agy`
CLI, so chats from all three show up. A backup goes to `~/.agent-terrarium/`.

Its chats then work like Claude Code's:

- a levitating **Lumi-A** pet in the same strip, in cool colours Claude chats never get
- a row in the Agents widget with its own Lumi-A avatar, and an *Antigravity* tag on the large card
- working, done and failed, and the tool it is using (command, edit, read, web)
- little helpers for its subagents
- the pet's mood follows Antigravity's own limits, from the Antigravity widget
- the chat is named after the first line of your first message
- an `agy` run started from a Claude Code chat (Claude handing work to Gemini)
  shows as one of that chat's helpers, not as a pet of its own. It still looks
  like Antigravity's: a blue floating mini beside the Claude pet

Two things are missing, because Antigravity's hooks don't report them:

- **No "needs you".** There is no hook for when it waits for your approval, so
  its pets never wave or chime for it.
- **No "closed".** A chat leaves the strip after 30 minutes without activity.

None of this spends any of your Claude or Antigravity limits. The hooks only
run a local script that writes to `state.json`; nothing is sent to a model.
The Antigravity widget runs `agy usage --json` once a minute, which reads your
quota and uses no tokens.

## Privacy

- Everything stays on your Mac, or in your own Cloudflare account.
- The page shows each chat's name and folder, never the messages in it.
- On Wi-Fi the page needs a random key in its address; on Cloudflare it needs your Access login.
- Weather uses only the place you set. The device's location is used only if
  you press *Use this device's location once*, and then only rounded to about 1 km.
- Calendar events, pull request titles and what is playing are each off until
  you turn them on. The calendar address stays on the Mac and is never sent to
  the page.
- `~/.agent-terrarium/` holds your key, Worker token, settings, state and your
  own widgets. It is never in the repository.

## Security

The page runs under a strict Content Security Policy, sets every piece of
outside text as plain text, and the settings it sends can never make the Mac
run a program or read a file. What was checked, and what leaves the Mac, is in
[docs/v2/SECURITY.md](docs/v2/SECURITY.md).

## Uninstall

```
/usr/bin/python3 agent_terrarium.py uninstall
```

Takes the status line, hooks (Claude Code's and Antigravity's) and launchd
job out again. Other hooks stay as they are.

## Files

- `agent_terrarium.py`: status line, hooks, server, settings, your own widgets, install
- `index.html`: the page, built from `web/`; don't edit it by hand
- `web/`: the page's sources: `shell.html`, `css/`, `js/` and one file per widget in `js/widgets/`
- `sources/`: what the Mac reads for the widgets (weather, Mac gauges, battery, calendar, pull requests, ...)
- `examples/widgets/todo/`: an example widget of your own
- `worker/`: the two Cloudflare Workers; `worker/csp.mjs` holds the page's Content Security Policy
- `tools/build_page.py`: builds `index.html` from `web/`; `tools/demo_server.py` serves the page with demo data
- `tests/`: `node --test tests/` and `/usr/bin/python3 -m unittest discover tests`
- `docs/v2/`: the v2 plan, the widget contract and the security notes
- `~/.agent-terrarium/log.txt`: what the script heard, for checking it works

## Help wanted: Codex and Windows

Two things are not here yet. If you'd like to add either, a pull request is
very welcome, and I'd be thankful.

- **Codex.** OpenAI's Codex CLI has no pets yet. It would need the same as
  Antigravity got: something that turns its events into `agent_terrarium.py`
  hook calls (working, tool, done, subagents), plus an install step that adds
  and removes only our entry. `cmd_agy_hook` and `agy_event` in
  `agent_terrarium.py` show how Antigravity does it.
- **Windows.** It runs on macOS only. The server and the page are plain
  Python and HTML, but install uses launchd, and some readers in `sources/`
  use macOS commands (`memory_pressure`, `pmset`, `ioreg` and the like). A
  Windows port would need a Task Scheduler (or startup) install and Windows
  versions of those readers, or a way to leave a widget out when there is no
  reader for it.

## Licence

MIT, see `LICENSE`. All characters are original art made for this project.
