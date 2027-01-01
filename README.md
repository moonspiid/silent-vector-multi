# SILENT VECTOR — v2.0 (solo + co-op)

<p align="center">
  <b><a href="https://moonspiid.github.io/silent-vector-multi/">▶ PLAY IN THE BROWSER</a></b><br>
  <sub>https://moonspiid.github.io/silent-vector-multi/</sub>
</p>

<p align="center">
  <b><a href="https://github.com/moonspiid/silent-vector-multi/releases/tag/v2.0">⬇ DOWNLOAD v2.0</a></b><br>
  <sub>Android APK · Windows zip · Linux tar.gz</sub>
</p>

<p align="center">
  <img src="media/title-v2.png" alt="Silent Vector title screen with the co-op entries on the button row" width="720">
</p>

One game, two ways to play: the six missions **alone**, or **2 to 4 players**
on one shared mission — no account, nothing to install. Open the link above,
click **HOST CO-OP → ONLINE**, share the 4 character room code, done. On the
same Wi-Fi you can skip the relay entirely by serving the game from the host
machine (see **Same Wi-Fi** below).

**What is new in 2.0**

- **HOST CO-OP** and **JOIN CO-OP** now sit on the title button row, next to
  SOUND and MUSIC, instead of floating above the title.
- The address fills itself in: the join form uses the address the page was
  loaded from, and the title shows **JOIN LIVE SESSION** when a host is already
  waiting on that machine.
- The lobby strip, the mission cards and the button row fit short windows and
  phones in landscape without overlapping.

<p align="center">
  <img src="media/coop-lan.png" alt="Co-op lobby with the address to share" width="560">
</p>

This is a copy of the solo game
[moonspiid/silent-vector](https://github.com/moonspiid/silent-vector) that now
evolves on its own. **This repository is the game**: it holds both ways to
play, so fixes and features land here once. The solo repository stays frozen
as the 1.0 archive and is not touched.

## Play together

1. **On one computer** (the host), start the server:

   - **Windows**: double-click `start-server.bat` in the game folder.
   - **macOS / Linux**: in a terminal, in the game folder:

     ```bash
     python3 tools/net-server.py 12000
     ```

   A black window opens and prints an address such as
   `http://192.168.1.20:12000/`. Keep that window open while you play;
   closing it stops the session.

   If Windows says Python is missing: install it from
   <https://www.python.org/downloads/> and tick **Add python.exe to PATH** in
   the installer, then run `start-server.bat` again.

2. **On that same computer**, open the address in a browser and click
   **HOST CO-OP** (it is on the title button row, next to SOUND and MUSIC). A
   blue strip appears at the top with the address to share.

3. **Everyone else** (PC, iPhone, Android…) opens the same address in a
   browser, clicks **JOIN CO-OP** and presses **CONNECT** — the address is
   already filled in. Without a local server, use **ONLINE** and share the room
   code instead.

4. The host picks the mission. Everybody deploys at the same time, from the
   same start point, to the same extraction zone.

Every device must be on the same Wi-Fi. No router setup, no account, no data
leaving your network.

### If the server does not start

| Symptom | Fix |
| --- | --- |
| `'python' is not recognized` (Windows) | Python is not installed, or it was installed without **Add python.exe to PATH**. Reinstall with that box ticked. |
| `Address already in use` | Another program uses port 12000. Run `python3 tools/net-server.py 12001` (and open `http://…:12001/`), or close the other program. |
| Window opens then closes at once | Run `start-server.bat` from the folder that contains it; it must stay next to `index.html`. |
| Page does not open on a phone | The phone must be on the same Wi-Fi. Allow Python through the Windows firewall on **private** networks. |

### Two ways to connect

The address in the browser bar decides which one you get, so there is nothing
to switch:

- **Same Wi-Fi** — open the address printed by `start-server`
  (`http://192.168.1.20:12000`). The page talks straight to the host machine,
  nothing leaves the network. The host sees **ADDRESS TO SHARE**, already
  filled in, with a **COPY** button; everyone else opens that address and
  presses **CONNECT**.
- **Online** — open the public link. A secure page is not allowed to reach a
  machine on the local network, so players pair through a 4 character **room
  code** instead. Frames pass through a small relay on Cloudflare
  (`tools/cloudflare/worker.js`, free tier, one Durable Object per room).
  To test the online path from a local server, add `?online=1` to the URL.

### Typing an address by hand

- **Host**: the game reads the address from the machine running the server. If
  that machine has several network cards (VPN, Docker, virtual adapters) the
  detected address may be the wrong one — type your own in **ADDRESS TO SHARE
  (OPTIONAL)** before hosting, or edit it later. It is remembered in the
  browser.
- **Client**: the host address field accepts an IP, `ip:port`, `http://…` or
  `ws://…`. A bare IP reuses the port of the page you loaded the game from,
  otherwise 12000.
- Click the address in the top strip to copy it (clipboard), handy to paste in
  a group chat.

## What changes with several players

<p align="center">
  <img src="media/coop-mission.png" alt="Two agents in the same mission" width="560">
</p>

- The map keeps its size (52 × 36), it just holds more agents.
- More guards: about 3 per player (6 in solo, 12 to 15 with 4 players).
- Objectives, alarms and loot are shared: what one agent triggers, everyone
  sees.
- One common extraction: every living agent must stand in the zone at the same
  time.
- No pause: the run continues for everyone. `Esc` opens the tactical map; the
  pause button only shows a message.
- The tactical map (`T`) names every agent, and a red cross marks the spot
  where an agent went down, on the map, on the minimap and on the edge of the
  screen with the callsign and the distance.

<p align="center">
  <img src="media/coop-fall-map.png" alt="Tactical map: a red cross with the callsign where the ally fell" width="48%">
  <img src="media/coop-fall-edge.png" alt="The fallen ally stays on the edge of the screen with its callsign and the distance" width="48%">
</p>

## Do the players meet in the mission?

Yes. Both machines run the same mission and show every agent, with the other
player's callsign over their head. Each keyboard drives its own agent; the
host simulates and sends 20 snapshots a second, so both screens agree on where
everybody is.

<p align="center">
  <img src="media/coop-host-view.png" alt="Host view: two agents in the same room, the other player tagged with their callsign" width="48%">
  <img src="media/coop-client-view.png" alt="Client view: the same room from the second player, both agents visible" width="48%">
</p>

`tools/coop-meet.js` proves it: two browsers join, deploy, and the test checks
that both see two agents at the same coordinates, that moving one keyboard moves
that agent for the other player, and that each machine knows which agent is its
own (11 checks).

## Controls

| Action | Keyboard / mouse |
| --- | --- |
| Move | WASD / ZQSD / arrows |
| Aim | Mouse |
| Fire / knife strike | Left click |
| Reload | R |
| Interact (loot, sabotage) | hold E, standing still |
| Switch weapon | 1 knife · 2 SD pistol · 3 MP5 · wheel |
| Sprint (loud) | Shift |
| Crouch (quiet) | Ctrl or C |
| Tactical map | T, or click the minimap |
| Leave the session | Esc (back to the title) |

On phone the game is **landscape only**. Left stick moves; tap or drag on the
right side to aim and fire; ACTION / RELOAD / CROUCH / WEAPON / PAUSE buttons.

## Good to know

- The run is simulated on the host device. If the host closes the tab or
  switches away, the game pauses for everyone: keep it in the foreground.
- If the host leaves, the session ends and the other players go back to the
  title.
- 4 players maximum.
- Solo progress stays separate: co-op does not unlock solo missions.

## Missions

| # | Mission | Setting |
| --- | --- | --- |
| 01 | KILO OUTPOST | militia transit outpost |
| 02 | RADAR STATION | coastal radar yard |
| 03 | THE VAULT | buried archive |
| 04 | HARBOR NIGHT | container port |
| 05 | IRON BUNKER | underground command bunker |
| 06 | THE CITADEL | fortress HQ |

## Sound

Everything is synthesized in WebAudio (no external files): shots, footsteps,
reloads, impacts, alarms, pickups. Each mission has its own music, slightly
louder when a guard spots you. SOUND / MUSIC on the title screen.

Music: Kevin MacLeod (incompetech.com), licensed under Creative Commons
Attribution 4.0 (https://creativecommons.org/licenses/by/4.0/).

## Tech

- HTML5 Canvas 2D and ES modules, no build step.
- `tools/net-server.py` (Python standard library only, no dependency) serves
  the files and relays messages over a WebSocket at `/ws`.
- The host's browser runs the simulation and sends 20 snapshots per second
  (about 600 bytes each, 12 KB/s per client); clients send their input 30
  times per second (4.6 KB/s) and interpolate the rendering. Four players
  therefore cost the host about 35 KB/s up.
- Guard behaviour, vision cones and pathfinding stay server-free: only the
  host computes them.
- The canvas is capped at 1.5x pixel density under 760 px wide and 2x above,
  so a 3x phone does not rasterise three million pixels per frame.
- The world is simulated at 60 Hz, but the screen is drawn at the display
  rate: on a 120 or 144 Hz screen the renderer draws between the last two
  steps, so motion is smooth on every frame instead of repeating twice.
  `tools/hz-check.js` drives a 120 Hz clock and gets 240 distinct positions
  for 120 steps.

## Is it heavy?

`tools/perf-check.js` drives Chromium and reports display frame rate, main
thread script time, socket traffic and the snapshot size, solo and in co-op:

```
solo 1280x720          60 fps   script  9%   (nothing on the wire)
solo phone 390x844@3x  60 fps   script  7%
co-op host 1280x720    60 fps   script 11%   in 4.7 KB/s   out 30 snapshots/s
co-op client 1280x720  60 fps   script 11%   in 12.0 KB/s  out 19 inputs/s
```

Script time is the share of the frame spent in JavaScript, so there is room
left on a slower machine. Measured with software rendering in a headless
browser: a real GPU phone does better, and the numbers above are the pessimistic
case.

## The same game as an app

One web build, two thin shells, nothing rewritten. `android/` wraps the pages in
a WebView, `pc/` wraps them in Electron; both load the same `index.html` with
`?online=1`, so HOST CO-OP and JOIN CO-OP use the public relay exactly like the
web version. The relay carries game data only, there is no voice chat and
nothing is installed alongside.

`tools/build-apps.sh` produces the three packages, and they are attached to the
[v2.0 release](https://github.com/moonspiid/silent-vector-multi/releases/tag/v2.0):

```
SilentVector-Android-v2.0.apk       9.5 MB   minSdk 24, targetSdk 34, INTERNET + ACCESS_NETWORK_STATE
SilentVector-Linux-x64.tar.gz       111 MB   Electron 33, no install needed, run "Silent Vector"
SilentVector-Windows-x64.zip        120 MB   Electron 33, run "Silent Vector.exe"
```

Android build notes: no Gradle. `android/build.sh` runs `aapt2 → javac → d8 →
zip → zipalign → apksigner` and needs JDK 17 plus the SDK 34 build tools. The
WebView serves the bundled assets through `shouldInterceptRequest`, so the
pages load from `https://appassets.androidplatform.net` and keep a secure
origin. `android/sync-assets.sh` copies `index.html`, `css/`, `js/` and
`assets/` into `android/assets`.

The APK is signed with a 4096-bit RSA key, certificate `CN=moonspiid`, alias
`silent-vector`, valid until 2054. The keystore and its password file stay
outside the repository; the build reads them from `SV_KEYSTORE` and
`SV_PASSFILE` (default `/workspace/sv-secrets/`). Never commit them.

Desktop build notes: `pc/main.js` starts a loopback HTTP server for the assets
(`file://` blocks ES modules) and opens a 1280x720 window. `pc/set-win-icon.js`
stamps the icon and the version strings into the Windows exe with `resedit`,
so no Wine is needed on Linux.

## Verification scripts

End-to-end checks drive Chromium through `puppeteer-core`.

```bash
npm i puppeteer-core
NODE_PATH=./node_modules node tools/game.js      # full solo run
NODE_PATH=./node_modules node tools/ai.js        # noise, alarm, chase, A*
NODE_PATH=./node_modules node tools/touch.js     # touch, landscape, auto-aim
NODE_PATH=./node_modules node tools/stages.js    # every mission loads

# co-op: start the server first
python3 tools/net-server.py 12021 &
COOP_URL=http://127.0.0.1:12021/ NODE_PATH=./node_modules node tools/coop.js         # 28 checks
COOP_URL=http://127.0.0.1:12021/ NODE_PATH=./node_modules node tools/coop-mobile.js  # 9 checks, two phones
COOP_URL=http://127.0.0.1:12021/ NODE_PATH=./node_modules node tools/coop-meet.js   # do both players see each other
COOP_URL=http://127.0.0.1:12021/ NODE_PATH=./node_modules node tools/coop-fall.js   # a fallen ally stays on the map
GAME_URL=http://127.0.0.1:12021/ NODE_PATH=./node_modules node tools/hz-check.js    # 120 Hz interpolation
NODE_PATH=./node_modules node tools/perf-check.js                                    # frame rate and traffic
```

`tools/perf-check.js` also accepts `COOP_URL=https://moonspiid.github.io/silent-vector-multi/`
to measure through the public relay.

`tools/shots.js` regenerates screenshots into `tools/shots/` (git-ignored).

Copyright © 2026 [moonspiid](https://twitter.com/moonspiid).
