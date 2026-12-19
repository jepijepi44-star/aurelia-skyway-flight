// Aurelia Skyway — staged scenes for screenshots (?shot=cover|title|victory|defeat).
// Each scene is a real flight state built through the same structures the
// rules use, frozen at a readable moment: a banked chase view threading the
// volcano ring with the full lit HUD, the title with its 3 route cards, a
// completed landing on RWY 09, and a dusk crash with smoke.
import { createFlight, RUNWAY } from './world.js';

function seedContrails(app, s, n = 42) {
  // Wingtip vapour trailing behind the aircraft.
  const back = [Math.sin(s.hdg), Math.cos(s.hdg)];
  const right = [Math.cos(s.hdg), -Math.sin(s.hdg)];
  for (let i = 0; i < n; i++) {
    const d = 14 + i * 7.5;
    for (const side of [-1, 1]) {
      app.ui.particles3d.push({
        x: s.x - back[0] * d + right[0] * 8.6 * side,
        y: s.y - back[1] * d + right[1] * 8.6 * side,
        alt: s.alt - 0.4 - i * 0.12,
        vx: 0, vy: 0, valt: 0, t: i / n * 1.5, life: 1.9,
        size: 2.3, grow: 2.6, alpha: 0.62, color: 'rgba(245,250,255,A)',
      });
    }
  }
}

export function applyShot(name, app) {
  app.ui.frozen = true;
  if (name === 'title') {
    app.state = createFlight(1, 7);
    app.ui.routeIdx = 1;
    app.screen = 'title';
    app.ui.time = 26;
    app.ui.best = {
      'dawn-circuit': { score: 12480, stars: 2 },
      'volcano-slalom': { score: 14920, stars: 2 },
    };
    return;
  }
  if (name === 'victory') {
    const s = createFlight(0, 7);
    s.rings.forEach(r => { r.passed = true; });
    s.ringIdx = s.rings.length;
    s.x = 150; s.y = RUNWAY.y + 4; s.alt = RUNWAY.elev + 1.4;
    s.hdg = RUNWAY.heading; s.speed = 9; s.throttle = 0.04;
    s.gear = true; s.gearPos = 1; s.onGround = true;
    s.score = 13340; s.elapsed = 171; s.timeLeft = 99; s.fuel = 47; s.hull = 100;
    s.stats = { rings: 6, centerHits: 3, accuracySum: 4.6, touchdownVs: -1.6, topSpeed: 71 };
    s.breakdown = { rings: 10450, timeBonus: 990, hullBonus: 800, fuelBonus: 282 };
    s.phase = 'won'; s.reason = 'Touchdown on RWY 09 — route complete.';
    app.state = s;
    app.screen = 'won';
    app.ui.time = 41;
    for (let i = 0; i < 70; i++) {
      app.ui.particles3d.push({
        x: s.x - 60 + (i * 37) % 190, y: s.y - 46 + (i * 53) % 92,
        alt: s.alt + 6 + (i * 29) % 46,
        vx: 0, vy: 0, valt: -2.2, t: (i % 10) / 12, life: 2.6,
        size: 0.85, grow: 0.7, alpha: 0.95,
        color: ['rgba(255,217,77,A)', 'rgba(74,222,128,A)', 'rgba(87,200,245,A)',
                'rgba(242,118,46,A)'][i % 4],
      });
    }
    return;
  }
  if (name === 'defeat') {
    const s = createFlight(2, 7);
    s.rings.slice(0, 7).forEach(r => { r.passed = true; });
    s.ringIdx = 7;
    // Ditched on the beach below the lighthouse at dusk, gear still up.
    s.x = 585; s.y = -2215; s.alt = 7.5;
    s.hdg = -2.55; s.speed = 0; s.throttle = 0; s.fuel = 9; s.hull = 22;
    s.score = 9840; s.elapsed = 238; s.timeLeft = 137;
    s.stats = { rings: 7, centerHits: 2, accuracySum: 4.9, touchdownVs: null, topSpeed: 76 };
    s.phase = 'lost';
    s.reason = 'You crashed into the terrain.';
    app.state = s;
    app.screen = 'lost';
    app.ui.time = 63;
    for (let i = 0; i < 46; i++) {
      const fire = i < 16;
      app.ui.particles3d.push({
        x: s.x + ((i * 41) % 26) - 13, y: s.y + ((i * 59) % 26) - 13,
        alt: s.alt + 3 + i * 1.55,
        vx: 1.4, vy: -0.6, valt: 3.4, t: (i % 12) / 9, life: 3.2,
        size: fire ? 1.2 : 2.0, grow: 2.8, alpha: fire ? 0.55 : 0.32,
        color: fire ? 'rgba(255,122,40,A)' : 'rgba(52,54,62,A)',
      });
    }
    return;
  }
  // Cover: Route 3 at dusk, banked toward the harbour-city ring with the
  // lit city and the sea below and the full instrument HUD lit.
  const s = createFlight(2, 7);
  s.rings.slice(0, 3).forEach(r => { r.passed = true; });
  s.ringIdx = 3;
  const ring = s.rings[3];
  s.x = ring.x - ring.nx * 510 + ring.ny * 42;
  s.y = ring.y - ring.ny * 510 - ring.nx * 42;
  s.alt = ring.alt + 12;
  s.hdg = Math.atan2(ring.nx, ring.ny) - 0.09;
  s.roll = -0.42; s.pitch = 0.04;
  s.speed = 61; s.throttle = 0.8; s.vspeed = 2.4;
  s.fuel = 48; s.hull = 100; s.elapsed = 86; s.timeLeft = 289;
  s.score = 4860; s.windKt = 17;
  s.stats = { rings: 3, centerHits: 2, accuracySum: 2.4, touchdownVs: null, topSpeed: 72 };
  app.state = s;
  app.screen = 'fly';
  app.ui.time = 17.4;
  app.ui.camHdg = s.hdg;
  app.ui.camPitch = -0.14;
  app.ui.inputVis = { pitch: 0.15, roll: -0.55 };
  app.ui.floaters.push({ x: 902, y: 238, text: '+1,712', color: '#7dffb0', t: 0.35, size: 34 });
  seedContrails(app, s);
}
