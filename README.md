# Agent Terrarium

**Desk pets that show what your coding agents are doing.**

Put an old phone or iPad next to your laptop. Every Claude Code chat becomes a
little pixel pet that walks around the screen: it works while the agent works,
waves when the agent needs you, celebrates when it is done and falls asleep when
nothing is open. Your Claude usage (5-hour and weekly limits) sits beside them,
so you never have to open a terminal to check.

![Agent Terrarium on an iPad: usage bars, Mac gauges and two Trundle pets, one working with two helpers](docs/screenshots/demo.gif)

- Works with **Claude Code** in the terminal and in the **Claude desktop app**
- Any **second screen**: spare iPhone, Android phone, iPad or tablet, as a home screen web app
- One pet per chat, with **little helpers for subagents**
- **Usage meter** for the 5-hour session and the week, with reset times
- Runs on your own Mac, and optionally your own **Cloudflare** account behind a login
- No API key, no account, no tracking. MIT licensed.

## Contents

- [What you see](#what-you-see)
- [Characters](#characters)
- [Screenshots](#screenshots)
- [How it works](#how-it-works)
- [Install](#install)
- [Open it on the phone or tablet](#open-it-on-the-phone-or-tablet)
- [From anywhere: Cloudflare](#from-anywhere-cloudflare)
- [Weather](#weather)
- [Usage from the desktop app](#usage-from-the-desktop-app)
- [Privacy](#privacy)
- [Uninstall](#uninstall)

## What you see

Each open chat gets its own pet, named after the chat, in its own colour.

| The pet | When |
|---|---|
| asleep | no chat open, or the Mac can't be reached |
| hanging out | a chat is open and waiting for you to type |
| working | the agent is working; it holds a tool for what it is doing (writing, reading, searching, running a command) |
| needs you (waves) | a permission prompt or a question |
| done! | the agent just finished |
| sweating | the session is past 80% of its limit |

And around them:

- **Helpers.** When an agent starts subagents, small helpers appear next to its pet and leave when they finish.
- **Usage.** 5-hour and weekly bars with the time until each resets. The thin
  mark on each bar is where an even pace would be. If you are on track to use
  up the 5-hour limit before it resets, *limit around 00:04* tells when you
  would reach 100% at the pace of the last 90 minutes.
- **Mac gauges.** CPU, GPU, memory, heat and swap, each one can be turned on or off.
  [How memory is counted](#memory).
- **Break knock.** After 50 minutes of work, a pet walks up and knocks on the glass.
- **Weather.** Rain, snow or sun in the pets' world, from a place you choose.
- **Chat list.** Swipe for a list of every chat: what it is doing and for how long.
- **Clock page.** A big clock with the weather, for when the desk is quiet.
- **Sound.** A short chime when an agent needs you, never at night.
- **Hats and scarves.** A nightcap at night, sunglasses at weekends, a scarf
  when it is cold, and a party hat on your birthday once you set it:
  `/usr/bin/python3 agent_terrarium.py set-birthday 07-14` (month, then day).

Swipe left from the pets for the chat list, again for the last 7 days, and
again for *Looks and sound*: the character, the style, the sound, and a switch
for each extra (hats, weather, break knock, tools, helpers, each gauge). Swipe
up for the clock. Settings are kept on each device.

### Memory

The memory gauge is not Activity Monitor's *Memory Used*. It shows how full
macOS itself counts memory: 100 minus the free percentage that the
`memory_pressure` command prints. macOS counts cached files and memory it can
cheaply squeeze as still free, so the gauge reads lower than *Memory Used*,
which counts compressed memory as taken. A Mac with 16 GB can show 13 GB used
and the gauge 60%. The colour follows macOS's memory pressure, like the graph
in Activity Monitor: green is fine, amber means macOS is working to make room,
red means it is short.

To save the screen it moves a few pixels every minute, dims after 10 quiet
minutes and dims more at night (23:00 to 07:00).

## Characters

Pick one in *Looks and sound*, or [draw your own](#your-own-character). Every character has the same moods, hats and tools.

![Pip, Pocket bot, Trundle and Loaf in five moods](docs/screenshots/characters.png)

- **Pip**: a small round robot on wheels
- **Pocket bot**: a boxy robot with an antenna light that changes with its mood
- **Trundle**: a screen on tank treads
- **Loaf**: a cat-shaped blob with a swishing tail

Styles: *Pixel*, *Soft* (rounded) and *Outline*.

### Your own character

Draw your own and it shows up as a fifth button in the picker. Load it with one
line, from a file or an https link someone shared with you:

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
  glowing screen eyes and no breathing. `solid: true` means the body is one
  block, so the *Soft* style can round it.
- The Mac sends the file along with everything else, so it works on Wi-Fi and
  through Cloudflare, and the change shows within a few seconds. The page keeps
  only shapes and plain attributes; anything else in the file is dropped.

The file stays on your Mac and is never part of the repository. A character
you load is your own choice: only load drawings you have the right to use, and
not someone else's logo, mascot or trademark.

## Screenshots

| iPad | Phone |
|---|---|
| ![iPad home screen](docs/screenshots/ipad.png) | ![Phone home screen](docs/screenshots/phone.png) |

| Chat list | Looks and sound | Clock |
|---|---|---|
| ![List of chats](docs/screenshots/chats.png) | ![Settings](docs/screenshots/settings.png) | ![Clock page](docs/screenshots/clock.png) |

## How it works

Claude Code feeds it through two of its own features:

- the **status line**, which gets the 5-hour and weekly usage
- **hooks**, which say when the agent is working, done, starts a subagent, or needs an answer

`agent_terrarium.py` saves that in `~/.agent-terrarium/state.json` and serves a page on
port 8765. The phone opens the page full screen and gets every change live.
Nothing reads Claude's sign-in; only Claude Code talks to Anthropic.

Plain Python 3 from macOS, no packages to install.

## Install

```
git clone https://github.com/Arad-Afzali/agent-terrarium.git
cd agent-terrarium
/usr/bin/python3 agent_terrarium.py install
```

This copies the script and page to `~/.agent-terrarium/app` (launchd can't read
`~/Desktop`), adds the status line and hooks to `~/.claude/settings.json`
next to any hooks already there (a backup goes to `~/.agent-terrarium/`), and
starts the server with launchd. Run it again after changing the code.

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
  update to every open page.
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

Off until you pick a place. Give its name:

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
every 30 minutes, with those coordinates, never the phone's location.
Open-Meteo's free service is for non-commercial use.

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
bars just stop updating; the status line in a terminal session still fills
them. The idea comes from Codenotch, which reads the same file.

## Privacy

- Everything stays on your Mac, or in your own Cloudflare account.
- The page shows each chat's name and folder, never the messages in it.
- On Wi-Fi the page needs a random key in its address; on Cloudflare it needs your Access login.
- Weather uses only the place you set, never the phone's location.
- `~/.agent-terrarium/` holds your key, Worker token, settings and state. It is never in the repository.

## Uninstall

```
/usr/bin/python3 agent_terrarium.py uninstall
```

Takes the status line, hooks and launchd job out again. Other hooks stay as
they are.

## Files

- `agent_terrarium.py`: status line, hooks, server, install
- `index.html`: the page, pets and settings
- `worker/`: the two Cloudflare Workers
- `~/.agent-terrarium/log.txt`: what the script heard, for checking it works

## Licence

MIT, see `LICENSE`. All characters are original pixel art made for this project.

Not made by or affiliated with Anthropic. Claude and Claude Code are trademarks of Anthropic.
