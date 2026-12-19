# Aurelia Skyway

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/c/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/jepijepi44-star/aurelia-skyway-flight/rank.svg)](https://make.fun/c/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/jepijepi44-star/aurelia-skyway-flight/reward.svg)](https://make.fun/c/best-flight-game-20261219-1200)

Entry for the make.fun bounty **"Make the best flight game"**:
<https://make.fun/c/best-flight-game-20261219-1200>

**Aurelia Skyway — 3 island routes, 24 rings, crosswind landings.**
You fly **SKY-09**, a single-prop tourer, around a 7 km archipelago rendered
as a real heightfield mesh: Aurelia Island with the lit **RWY 09**, the
640 m **Mount Cinder** volcano with a glowing crater, a harbour city of
100+ lit buildings, a lighthouse rock with a rotating beam, wind turbines,
boats and 680 pine trees. Thread the numbered target rings in order, then
fly the circuit, lower the gear, ride the glidepath past the PAPI lights
and touch down before the clock runs out.

## The 3 routes

1. **Dawn Circuit** — 6 rings, 4 kt wind, 4:30 on the clock, fuel 78, first light.
2. **Volcano Slalom** — 8 rings around Mount Cinder, 11 kt crosswind with
   gusts, 5:45, fuel 88, golden hour.
3. **Dusk Delivery** — 10 rings past the lit city and lighthouse, 14 kt wind
   gusting 9 kt, 6:15, fuel 66 (tight), dusk with stars and light beams.

Best score and 1–3 stars per route are kept for the session.

## How to fly

- **↑↓ / W S** pitch, **←→ / A D** roll into coordinated turns,
  **Shift/Ctrl** (or **+/−**) throttle, **G** landing gear, **B** air brake,
  **C** chase/cockpit camera, **P/Esc** pause, **M** mute, **R** retry.
- **Mouse:** drag to steer, wheel for throttle, click route cards and buttons.
- Physics: pitch/throttle energy trade, drag, stall below 64 kt with
  nose-drop and buffet, gear drag, route wind plus gusts pushing the
  aircraft, fuel burn by throttle (run dry and you glide), ground roll with
  steering and touch-and-go.
- Landings are judged: gear-up belly landing, a >7.5 m/s slam, a >60 m/s
  overrun, terrain and sea impacts all end the flight with a specific
  reason. A smooth touchdown pays up to **+1,500**.
- Scoring: ring **1,000** + up to **500** accuracy + **250** centre hit,
  landing up to **1,500**, then **+10**/second left, **+8** per hull %,
  **+6** per fuel unit.
- The lit HUD shows airspeed/altitude tapes, a compass tape with target
  bearing bug, attitude ball, dials, throttle/fuel/hull bars, gear lights,
  a radar with coastline and rings, a target marker with distance, a
  glidepath deviation bar, and stall/terrain/fuel/gear warnings.
- All art is drawn in code and all sound is synthesized with WebAudio
  (piston engine, prop wash, wind rush, ring chimes, warning beeps) — no
  assets, no network, works offline from any static server.

## Run it

```sh
node serve.ts        # then open http://localhost:8080
# or hand in the entry bundle:
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/index.html` — canvas shell (1280×720, letterboxed).
- `game/src/world.js` — pure flight model, terrain heightfield, 3 routes,
  ring/landing/crash rules (no DOM; headless autopilot sim imports this).
- `game/src/render.js` — pseudo-3D terrain/objects/aircraft, lit HUD,
  title/pause/win/lose screens.
- `game/src/audio.js` — synthesized WebAudio engine, wind and effects.
- `game/src/shots.js` — staged `?shot=` scenes used for the screenshots.
- `game/src/main.js` — input (keyboard + mouse), fixed-step loop, effects.
- `screenshots/` — cover (volcano ring, full HUD), title, victory, defeat.
- `main.ts`, `serve.ts`, `vendor/makefun-game.ts` — entry hand-in + dossier.
