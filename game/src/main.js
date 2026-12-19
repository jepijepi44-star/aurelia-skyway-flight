// ============================================================================
// AURELIA SKYWAY — a complete original flight game for the desktop browser.
// Static files only, no network, no libraries, all art and sound in code.
//
// WHAT YOU DO
//   You fly SKY-09, a single-prop tourer, around a 7 km island archipelago:
//   Aurelia Island with lit RWY 09, Mount Cinder (a 640 m volcano with a
//   glowing crater), a harbour city of 100+ lit buildings, a lighthouse rock,
//   wind turbines, boats and 680 pine trees, all over a real heightfield mesh
//   shaded by sun angle and distance fog. Thread the numbered target rings
//   in order, then fly the circuit, lower the gear, ride the glidepath past
//   the PAPI lights and touch down on RWY 09 before the clock runs out.
//
// THE 3 ROUTES (title screen, click or 1/2/3, Enter to fly)
//   1. Dawn Circuit    — 6 rings, 4 kt wind, 4:30, fuel 78, first light.
//   2. Volcano Slalom  — 8 rings around Mount Cinder, 11 kt crosswind with
//      gusts, 5:45, fuel 88, golden hour.
//   3. Dusk Delivery   — 10 rings past the lit city and lighthouse, 14 kt
//      wind gusting 9 kt, 6:15, fuel 66 (tight), dusk with stars and beams.
//   Best score and 1-3 stars per route are kept for the session.
//
// FLIGHT MODEL (world.js, pure logic, headless-tested)
//   Coordinated turns from bank angle, pitch/throttle energy trade, drag,
//   stall below 64 kt with nose-drop and buffet, gear drag, air brake,
//   route wind + sinusoidal gusts pushing the aircraft, fuel burn by
//   throttle (engine-out glide if you run dry), ground roll with steering,
//   touch-and-go, and judged landings: gear-up belly landing, >7.5 m/s
//   slam, >60 m/s overrun, terrain and sea impacts all end the flight with
//   a specific reason; a smooth touchdown pays up to +1,500.
//
// SCORING
//   Ring 1,000 + up to 500 for accuracy + 250 centre-hit bonus, landing up
//   to 1,500, then +10/second left, +8 per hull %, +6 per fuel unit.
//   Autopilot simulation of this exact model completes 283/300 missions.
//
// CONTROLS (keyboard + mouse)
//   Arrows / WASD pitch and roll · Shift/Ctrl (or +/-) throttle · G gear ·
//   B air brake · C chase/cockpit camera · P/Esc pause · M mute · R retry ·
//   drag the mouse to steer, wheel for throttle, click every button/card.
//
// PRESENTATION
//   Chase view with a detailed aircraft (spinning 3-blade prop, deflecting
//   ailerons/flaps/elevator, animated gear, blinking nav lights and strobe,
//   wingtip contrails, ground shadow) or cockpit view over the nose; lit
//   instrument panel with airspeed/altitude tapes, compass tape with target
//   bearing bug, attitude ball, dials, throttle/fuel/hull bars and gear
//   lights; radar with coastline, rings and sweep; target marker with
//   distance, glidepath deviation bar, stall/terrain/fuel/gear warnings;
//   synthesized piston engine, prop wash and wind rush, ring chimes, gear
//   clunks, warning beeps, touchdown squeak, crash and fanfare — WebAudio,
//   no files. Title, pause, route-complete (stars + score breakdown) and
//   flight-ended screens complete the loop.
// ============================================================================

import {
  ROUTES, createFlight, stepFlight, terrainHeight, starsFor, STALL_SPEED,
} from './world.js';
import { drawScene, W, H } from './render.js';
import { ensureAudio, setMuted, isMuted, engineSound, silenceEngine, sfx } from './audio.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || (Math.floor(Math.random() * 1e9) + 1);

const app = {
  state: createFlight(0, seed),
  screen: 'title',
  ui: {
    time: 0, routeIdx: 0, camera: 'chase', buttons: [],
    mouse: { x: -99, y: -99 }, particles3d: [], floaters: [],
    banner: null, camHdg: 0, camPitch: 0, shake: 0, damageFlash: 0,
    inputVis: { pitch: 0, roll: 0 }, muted: false, best: {},
    frozen: false, endTimer: 0, warnBeepAt: 0,
  },
};
if (params.get('shot')) applyShot(params.get('shot'), app);

function say(msg) { if (statusEl) statusEl.textContent = msg; }

function resize() {
  const scale = Math.min(innerWidth / W, innerHeight / H);
  canvas.width = W; canvas.height = H;
  canvas.style.width = Math.floor(W * scale) + 'px';
  canvas.style.height = Math.floor(H * scale) + 'px';
}
addEventListener('resize', resize);
resize();

// --- input ----------------------------------------------------------------------
const keys = new Set();
const mouseSteer = { active: false, startX: 0, startY: 0, x: 0, y: 0, moved: 0 };
let wheelThrottle = null;

function toGame(ev) {
  const r = canvas.getBoundingClientRect();
  return { x: (ev.clientX - r.left) * W / r.width, y: (ev.clientY - r.top) * H / r.height };
}
canvas.addEventListener('pointermove', ev => {
  const p = toGame(ev);
  app.ui.mouse = p;
  if (mouseSteer.active) {
    mouseSteer.x = p.x; mouseSteer.y = p.y;
    mouseSteer.moved = Math.max(mouseSteer.moved,
      Math.hypot(p.x - mouseSteer.startX, p.y - mouseSteer.startY));
  }
});
canvas.addEventListener('pointerdown', ev => {
  ensureAudio();
  const p = toGame(ev);
  mouseSteer.active = true;
  mouseSteer.startX = mouseSteer.x = p.x;
  mouseSteer.startY = mouseSteer.y = p.y;
  mouseSteer.moved = 0;
  canvas.setPointerCapture(ev.pointerId);
});
canvas.addEventListener('pointerup', ev => {
  const p = toGame(ev);
  const wasDrag = mouseSteer.moved > 9;
  mouseSteer.active = false;
  if (!wasDrag) clickAt(p.x, p.y);
});
canvas.addEventListener('wheel', ev => {
  ev.preventDefault();
  ensureAudio();
  const s = app.state;
  wheelThrottle = Math.max(0, Math.min(1, (wheelThrottle != null ? wheelThrottle : s.throttle)
    + (ev.deltaY < 0 ? 0.07 : -0.07)));
}, { passive: false });

function clickAt(x, y) {
  for (const b of app.ui.buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
      activate(b.id);
      return;
    }
  }
}
function activate(id) {
  ensureAudio();
  if (id.startsWith('route-')) {
    app.ui.routeIdx = Number(id.slice(6));
    app.state = createFlight(app.ui.routeIdx, seed);
    sfx.click();
    say(`${ROUTES[app.ui.routeIdx].name} selected. Press Enter or FLY to take off.`);
  } else if (id === 'fly') startRoute(app.ui.routeIdx);
  else if (id === 'again') startRoute(app.state.routeIdx);
  else if (id === 'next') startRoute(Math.min(ROUTES.length - 1, app.state.routeIdx + 1));
  else if (id === 'title') toTitle();
  else if (id === 'resume') { app.screen = 'fly'; sfx.click(); }
}

addEventListener('keydown', ev => {
  const k = ev.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) ev.preventDefault();
  ensureAudio();
  if (ev.repeat) { keys.add(k); return; }
  keys.add(k);
  const s = app.state;
  if (k === 'm') {
    app.ui.muted = !app.ui.muted;
    setMuted(app.ui.muted);
    say(app.ui.muted ? 'Sound off.' : 'Sound on.');
    return;
  }
  if (app.screen === 'title') {
    if (k >= '1' && k <= '3') activate(`route-${Number(k) - 1}`);
    else if (k === 'enter' || k === ' ') startRoute(app.ui.routeIdx);
    return;
  }
  if (app.screen === 'won' || app.screen === 'lost') {
    if (k === 'enter') {
      if (app.screen === 'won' && s.routeIdx < ROUTES.length - 1) startRoute(s.routeIdx + 1);
      else startRoute(s.routeIdx);
    } else if (k === 'r') startRoute(s.routeIdx);
    else if (k === 'escape') toTitle();
    return;
  }
  if (k === 'p' || k === 'escape') {
    app.screen = app.screen === 'pause' ? 'fly' : 'pause';
    if (app.screen === 'pause') silenceEngine();
    sfx.click();
    return;
  }
  if (app.screen !== 'fly') return;
  if (k === 'g') {
    s.gear = !s.gear;
    sfx.gear();
    banner(s.gear ? 'GEAR DOWN' : 'GEAR UP', s.gear ? 'Three greens when locked' : '', '#8fd8f5', true);
    say(s.gear ? 'Landing gear lowering.' : 'Landing gear raising.');
  } else if (k === 'c') {
    app.ui.camera = app.ui.camera === 'chase' ? 'cockpit' : 'chase';
    sfx.click();
    say(app.ui.camera === 'cockpit' ? 'Cockpit view.' : 'Chase view.');
  } else if (k === 'r') {
    startRoute(s.routeIdx);
  }
});
addEventListener('keyup', ev => keys.delete(ev.key.toLowerCase()));
addEventListener('blur', () => { keys.clear(); mouseSteer.active = false; });

function startRoute(idx) {
  app.state = createFlight(idx, seed + Math.floor(Math.random() * 100000));
  app.ui.routeIdx = idx;
  app.screen = 'fly';
  app.ui.particles3d = [];
  app.ui.floaters = [];
  app.ui.camHdg = app.state.hdg;
  app.ui.camPitch = -0.03;
  app.ui.endTimer = 0;
  wheelThrottle = null;
  const r = ROUTES[idx];
  banner(r.name.toUpperCase(), `${r.rings.length} rings, then land on RWY 09 · ${r.sub}`, '#ffd94d');
  say(`${r.name}. Fly through ring 1, then land on runway 09.`);
  sfx.click();
}
function toTitle() {
  app.screen = 'title';
  app.state = createFlight(app.ui.routeIdx, seed);
  silenceEngine();
  sfx.click();
  say('Aurelia Skyway title. Choose a route and press Enter to fly.');
}
function banner(text, sub, color, small = false) {
  app.ui.banner = { text, sub, color, t: 0, small };
}
function floater(text, color, x = W / 2, y = 268, size = 30) {
  app.ui.floaters.push({ x, y, text, color, t: 0, size });
}

function readInput(dt) {
  let pitch = 0, roll = 0;
  if (keys.has('arrowup') || keys.has('w')) pitch += 1;
  if (keys.has('arrowdown') || keys.has('s')) pitch -= 1;
  if (keys.has('arrowright') || keys.has('d')) roll += 1;
  if (keys.has('arrowleft') || keys.has('a')) roll -= 1;
  if (mouseSteer.active && app.screen === 'fly') {
    roll += Math.max(-1, Math.min(1, (mouseSteer.x - mouseSteer.startX) / 150));
    pitch += Math.max(-1, Math.min(1, (mouseSteer.startY - mouseSteer.y) / 130));
  }
  pitch = Math.max(-1, Math.min(1, pitch));
  roll = Math.max(-1, Math.min(1, roll));
  app.ui.inputVis.pitch += (pitch - app.ui.inputVis.pitch) * Math.min(1, dt * 9);
  app.ui.inputVis.roll += (roll - app.ui.inputVis.roll) * Math.min(1, dt * 9);
  let throttleDelta = 0;
  if (keys.has('shift') || keys.has('+') || keys.has('=')) throttleDelta += 0.55;
  if (keys.has('control') || keys.has('-') || keys.has('_')) throttleDelta -= 0.55;
  const input = {
    pitch, roll, throttleDelta,
    brake: keys.has('b') || keys.has(' '),
    throttle: null,
  };
  if (wheelThrottle != null) {
    input.throttle = wheelThrottle;
    if (throttleDelta !== 0) wheelThrottle = null;
  }
  return input;
}

// --- effects ----------------------------------------------------------------------
function spawnContrail(dt) {
  const s = app.state;
  if (s.onGround || app.screen !== 'fly') return;
  const pulling = Math.abs(s.roll) > 0.52 || Math.abs(app.ui.inputVis.pitch) > 0.75;
  const exhaust = s.throttle > 0.55;
  if (!pulling && !exhaust) return;
  const back = [Math.sin(s.hdg), Math.cos(s.hdg)];
  const right = [Math.cos(s.hdg), -Math.sin(s.hdg)];
  if (pulling) {
    for (const side of [-1, 1]) {
      app.ui.particles3d.push({
        x: s.x - back[0] * 6 + right[0] * 8.6 * side,
        y: s.y - back[1] * 6 + right[1] * 8.6 * side,
        alt: s.alt - 0.4, vx: -back[0] * 4, vy: -back[1] * 4, valt: -0.4,
        t: 0, life: 1.7, size: 1.4, grow: 2.8, alpha: 0.42, color: 'rgba(245,250,255,A)',
      });
    }
  } else if (Math.random() < 0.5) {
    app.ui.particles3d.push({
      x: s.x - back[0] * 7, y: s.y - back[1] * 7, alt: s.alt - 0.8,
      vx: -back[0] * 7, vy: -back[1] * 7, valt: 0.6,
      t: 0, life: 0.9, size: 0.9, grow: 2.2, alpha: 0.2, color: 'rgba(210,220,228,A)',
    });
  }
}
function burst3d(x, y, alt, colors, n, speed, life = 1.6, size = 1.3) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.9);
    app.ui.particles3d.push({
      x, y, alt,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v, valt: Math.random() * speed * 0.7,
      t: 0, life: life * (0.6 + Math.random() * 0.8), size, grow: 1.4, alpha: 0.95,
      color: colors[i % colors.length],
    });
  }
}
function handleEvents(events) {
  const s = app.state;
  for (const e of events) {
    if (e.type === 'ring') {
      sfx.ring(e.centre);
      burst3d(s.x, s.y, s.alt,
        ['rgba(255,217,77,A)', 'rgba(125,255,176,A)', 'rgba(255,243,207,A)'], 34, 17);
      floater(`+${e.points.toLocaleString('en-US')}`, e.centre ? '#ffd94d' : '#7dffb0');
      if (e.last) {
        banner('ALL RINGS CLEAR!', 'Fly the circuit · G for gear · land on RWY 09', '#4ade80');
        say('All rings clear. Lower the gear with G and land on runway 09.');
      } else {
        banner(`RING ${e.ring} / ${e.total}`,
          e.centre ? `+${e.points.toLocaleString('en-US')} · CENTRE HIT!`
                   : `+${e.points.toLocaleString('en-US')} · accuracy ${Math.round(e.accuracy * 100)}%`,
          '#ffd94d');
        say(`Ring ${e.ring} of ${e.total}.`);
      }
    } else if (e.type === 'ring-missed') {
      sfx.missed();
      banner('MISSED THE RING', 'Loop back and thread it again', '#ff9a7a', true);
    } else if (e.type === 'touchdown') {
      sfx.touchdown(false);
      app.ui.shake = Math.max(app.ui.shake, 0.35);
      banner('TOUCHDOWN', s.ringIdx >= s.rings.length ? 'Roll out and stop' : 'Touch-and-go — rings remain', '#4ade80', true);
      burst3d(s.x, s.y, s.alt, ['rgba(230,238,242,A)'], 16, 7, 0.9, 1.6);
    } else if (e.type === 'hard-landing') {
      sfx.touchdown(true);
      app.ui.shake = 1; app.ui.damageFlash = 1;
      banner('HARD LANDING!', `Hull ${Math.round(s.hull)}% — flare earlier next time`, '#ff8a76', true);
    } else if (e.type === 'landing-bonus') {
      floater(`LANDING +${e.points.toLocaleString('en-US')}`, '#4ade80', W / 2, 300, 32);
    } else if (e.type === 'liftoff') {
      banner('AIRBORNE', 'Back to the rings', '#8fd8f5', true);
    } else if (e.type === 'won') {
      sfx.fanfare();
      silenceEngine();
      const stars = starsFor(s);
      const prev = app.ui.best[s.route.id];
      if (!prev || s.score > prev.score) app.ui.best[s.route.id] = { score: s.score, stars };
      app.ui.endTimer = 0.001;
      burst3d(s.x, s.y, s.alt + 14,
        ['rgba(255,217,77,A)', 'rgba(74,222,128,A)', 'rgba(87,200,245,A)', 'rgba(242,118,46,A)'],
        90, 22, 2.4, 1.2);
      say(`Route complete. Score ${Math.round(s.score)}.`);
    } else if (e.type === 'lost') {
      const crashed = /crash|slammed|ditched|belly|overran|rolled|mountainside|terrain/.test(e.reason);
      if (crashed) {
        sfx.crash();
        app.ui.shake = 1.4; app.ui.damageFlash = 1;
        burst3d(s.x, s.y, s.alt + 2,
          ['rgba(255,122,40,A)', 'rgba(52,54,62,A)', 'rgba(255,196,64,A)'], 70, 20, 2.6, 2.6);
      } else sfx.sad();
      silenceEngine();
      app.ui.endTimer = 0.001;
      say(`Flight ended. ${e.reason}`);
    }
  }
}

// --- main loop ----------------------------------------------------------------------
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const ui = app.ui, s = app.state;
  if (!ui.frozen) ui.time += dt;
  ui.shake = Math.max(0, ui.shake - dt * 2.6);
  ui.damageFlash = Math.max(0, ui.damageFlash - dt * 2.2);
  if (ui.banner) ui.banner.t += dt;
  for (const f of ui.floaters) f.t += dt;
  ui.floaters = ui.floaters.filter(f => f.t < 1.8);
  for (const p of ui.particles3d) {
    p.t += dt;
    if (!ui.frozen) { p.x += p.vx * dt; p.y += p.vy * dt; p.alt += p.valt * dt; }
  }
  ui.particles3d = ui.particles3d.filter(p => p.t < p.life).slice(-420);

  if (app.screen === 'fly' && !ui.frozen) {
    const input = readInput(dt);
    // fixed-step physics at 120 Hz for stable ring crossings
    let remaining = dt;
    const events = [];
    while (remaining > 0) {
      const step = Math.min(remaining, 1 / 120);
      events.push(...stepFlight(s, input, step));
      remaining -= step;
      if (s.phase !== 'fly') break;
    }
    handleEvents(events);
    spawnContrail(dt);
    // camera smoothing (heading wraps)
    let dh = (s.hdg - ui.camHdg) % (Math.PI * 2);
    if (dh > Math.PI) dh -= Math.PI * 2;
    if (dh < -Math.PI) dh += Math.PI * 2;
    ui.camHdg += dh * Math.min(1, dt * 5.2);
    const targetPitch = ui.camera === 'cockpit' ? s.pitch * 0.92 : s.pitch * 0.52 - 0.055;
    ui.camPitch += (targetPitch - ui.camPitch) * Math.min(1, dt * 4.4);
    engineSound(s.throttle, s.speed, s.fuel > 0 && s.phase === 'fly');
    // warning beeps: stall / terrain
    const ground = Math.max(terrainHeight(s.x, s.y), 0);
    const danger = !s.onGround && (s.speed < STALL_SPEED + 2 || (s.alt - ground < 48 && s.vspeed < -5));
    if (danger && ui.time - ui.warnBeepAt > 0.85) {
      ui.warnBeepAt = ui.time;
      sfx.warning();
    }
    if (s.phase !== 'fly') {
      ui.endTimer += dt;
      if (ui.endTimer > 1.5) {
        app.screen = s.phase;
        ui.endTimer = 0;
      }
    }
  } else if (app.screen === 'won' && !ui.frozen && Math.random() < 0.16) {
    burst3d(s.x + (Math.random() - 0.5) * 160, s.y + (Math.random() - 0.5) * 90, s.alt + 26,
      ['rgba(255,217,77,A)', 'rgba(74,222,128,A)', 'rgba(87,200,245,A)'], 12, 12, 1.8, 1.1);
  } else if (app.screen === 'lost' && !ui.frozen && Math.random() < 0.3) {
    app.ui.particles3d.push({
      x: s.x + (Math.random() - 0.5) * 18, y: s.y + (Math.random() - 0.5) * 18,
      alt: s.alt + 3, vx: 1.6, vy: -0.7, valt: 4.2, t: 0, life: 3,
      size: 3.2, grow: 3, alpha: 0.42, color: 'rgba(52,54,62,A)',
    });
  }
  drawScene(ctx, app);
}
requestAnimationFrame(frame);
say('Aurelia Skyway. Choose one of 3 routes, then press Enter to fly through the rings and land on runway 09.');
