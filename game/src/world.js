// Aurelia Skyway — pure flight model, archipelago terrain and mission rules.
// No DOM in this file: the headless autopilot simulation imports exactly this
// logic and flies hundreds of complete missions through it.
//
// The world is a 7 km x 7 km island chain. Coordinates are metres: x east,
// y north, alt above sea level. Heading is radians, 0 = north, clockwise.
// Terrain is an analytic heightfield (island domes + a volcano cone + value
// noise), flattened around the runway and the harbour city, so the renderer
// and the physics always agree on where the ground is.

export const RUNWAY = {
  x: 0, y: -950, heading: Math.PI / 2, // runway 09, landing eastbound
  length: 900, width: 46, elev: 10, name: 'RWY 09',
};
// Guided approach fixes west of the threshold, used by the HUD and autopilot.
export const APPROACH = {
  fix: { x: -1550, y: -950, alt: 150 },
  final: { x: -680, y: -950, alt: 58 },
  touchdown: { x: -140, y: -950, alt: RUNWAY.elev },
};

const R = (x, y, alt, r = 46) => ({ x, y, alt, r });

export const ROUTES = [
  {
    id: 'dawn-circuit', name: 'Route 1 · Dawn Circuit',
    sub: 'First light over Aurelia Island — 6 rings, calm air.',
    sky: 'dawn', time: 270, par: 160, fuel: 78,
    windDir: 0.6, windKt: 4, gustKt: 2,
    start: { x: -1700, y: -900, alt: 310, hdg: Math.PI / 2, spd: 58 },
    rings: [R(-520, -640, 305), R(520, -330, 345), R(1180, 260, 385),
            R(720, 960, 425), R(-360, 1120, 385), R(-1180, 360, 325)],
    stars: [8000, 11000, 13500],
  },
  {
    id: 'volcano-slalom', name: 'Route 2 · Volcano Slalom',
    sub: 'Thread 8 rings around Mount Cinder in an 11 kt crosswind.',
    sky: 'golden', time: 345, par: 240, fuel: 88,
    windDir: 2.2, windKt: 11, gustKt: 6,
    start: { x: -950, y: -720, alt: 390, hdg: Math.PI / 2, spd: 62 },
    rings: [R(-280, -80, 425), R(-1120, 520, 485), R(-1920, 1120, 565),
            R(-2480, 1760, 655), R(-1760, 2360, 590), R(-820, 1920, 505),
            R(120, 1220, 445), R(520, 210, 365)],
    stars: [9500, 12800, 15500],
  },
  {
    id: 'dusk-delivery', name: 'Route 3 · Dusk Delivery',
    sub: '10 rings past the lit city + lighthouse. Gusts, low fuel.',
    sky: 'dusk', time: 375, par: 265, fuel: 66,
    windDir: 4.0, windKt: 14, gustKt: 9,
    start: { x: -1700, y: -900, alt: 345, hdg: Math.PI / 2, spd: 62 },
    rings: [R(-520, -700, 325), R(620, -500, 365), R(1620, -90, 405),
            R(2360, 560, 435), R(1920, 1420, 485), R(920, 1780, 525),
            R(-210, 1520, 505), R(-1220, 920, 465), R(-1520, -90, 385),
            R(-920, -1520, 305)],
    stars: [11000, 14500, 17500],
  },
];

export const CITY = { x: 2300, y: 600, r: 640 };
export const VOLCANO = { x: -2200, y: 1800, h: 640, r: 1150 };
export const LIGHTHOUSE = { x: 650, y: -2350 };

// --- deterministic noise -----------------------------------------------------
function hash2(ix, iy) {
  let n = (ix * 374761393 + iy * 668265263) | 0;
  n = (n ^ (n >> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >> 16)) >>> 0) / 4294967295;
}
function valueNoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy), b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function fbm(x, y) {
  return valueNoise(x, y) * 0.55 + valueNoise(x * 2.13 + 7.3, y * 2.13 + 2.9) * 0.3
       + valueNoise(x * 4.7 + 13.1, y * 4.7 + 5.7) * 0.15;
}
const gauss = (x, y, cx, cy, r, h) => {
  const dx = x - cx, dy = y - cy;
  return h * Math.exp(-(dx * dx + dy * dy) / (r * r));
};
function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / (vx * vx + vy * vy)));
  const dx = px - (ax + vx * t), dy = py - (ay + vy * t);
  return Math.hypot(dx, dy);
}
const smooth = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };

const ISLETS = [
  [1500, -1650, 520, 62], [-1750, -1750, 610, 78], [3050, -850, 560, 70],
  [-3050, 350, 640, 88], [650, -2350, 300, 42], [1250, 2450, 700, 96],
  [-650, 2850, 560, 66], [2900, 1950, 520, 58],
];

export function terrainHeight(x, y) {
  let h = -17; // sea floor
  // Aurelia Island (main) with a northern ridge
  h = Math.max(h, gauss(x, y, 0, 0, 1520, 148) + gauss(x, y, -520, 620, 820, 118)
                + gauss(x, y, 720, 320, 720, 88) - 14);
  // Mount Cinder: cone with a crater dip
  const dv = Math.hypot(x - VOLCANO.x, y - VOLCANO.y);
  if (dv < VOLCANO.r * 1.25) {
    const cone = VOLCANO.h * Math.pow(Math.max(0, 1 - dv / VOLCANO.r), 1.32);
    h = Math.max(h, cone - gauss(x, y, VOLCANO.x, VOLCANO.y, 185, 105) - 8);
  }
  // Harbour city island + islets
  h = Math.max(h, gauss(x, y, CITY.x, CITY.y, 980, 58) - 12);
  for (const [cx, cy, r, ih] of ISLETS) h = Math.max(h, gauss(x, y, cx, cy, r, ih) - 12);
  // Rolling detail on land only, so coasts stay clean
  if (h > -4) h += (fbm(x * 0.0016 + 3.7, y * 0.0016 + 9.2) - 0.5) * 52 * smooth((h + 4) / 60);
  // Flatten the airfield plateau and the approach corridor west of it
  const dField = distToSegment(x, y, -980, RUNWAY.y, 560, RUNWAY.y);
  if (dField < 330) h = h + (RUNWAY.elev - h) * smooth(1 - dField / 330) * 0.995;
  // Flatten the city plateau
  const dCity = Math.hypot(x - CITY.x, y - CITY.y);
  if (dCity < CITY.r + 260) h = h + (15 - h) * smooth(1 - Math.max(0, dCity - CITY.r * 0.55) / (CITY.r * 0.75)) * 0.92;
  return h;
}

export function terrainSlope(x, y) {
  const e = 26;
  const dx = terrainHeight(x + e, y) - terrainHeight(x - e, y);
  const dy = terrainHeight(x, y + e) - terrainHeight(x, y - e);
  return Math.hypot(dx, dy) / (2 * e);
}

// --- flight state -------------------------------------------------------------
export function createFlight(routeIdx, seed = 1) {
  const route = ROUTES[routeIdx];
  const s = {
    routeIdx, route, seed, t: 0,
    x: route.start.x, y: route.start.y, alt: route.start.alt,
    hdg: route.start.hdg, pitch: 0, roll: 0,
    speed: route.start.spd, vspeed: 0, throttle: 0.72,
    fuel: route.fuel, hull: 100, gear: false, gearPos: 0, brake: false,
    ringIdx: 0, score: 0, elapsed: 0, timeLeft: route.time,
    phase: 'fly', reason: '', onGround: false, groundTime: 0,
    windKt: route.windKt, windDir: route.windDir, gust: 0,
    stats: { rings: 0, centerHits: 0, accuracySum: 0, touchdownVs: null, topSpeed: 0 },
    breakdown: null, prevX: route.start.x, prevY: route.start.y, prevAlt: route.start.alt,
  };
  // Ring facing: normal points along the leg that arrives at the ring.
  s.rings = route.rings.map((r, i) => {
    const from = i === 0 ? route.start : route.rings[i - 1];
    const dx = r.x - from.x, dy = r.y - from.y, d = Math.hypot(dx, dy) || 1;
    return { ...r, nx: dx / d, ny: dy / d, passed: false };
  });
  return s;
}

export const KT = 1.94384;          // m/s -> knots
export const STALL_SPEED = 33;      // m/s (~64 kt)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function angleDiff(a, b) {  // smallest signed a-b in (-pi, pi]
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}
export function headingTo(x, y, tx, ty) { return Math.atan2(tx - x, ty - y); }
export function dist2d(x, y, tx, ty) { return Math.hypot(tx - x, ty - y); }

export function nextTarget(s) {
  if (s.ringIdx < s.rings.length) {
    const r = s.rings[s.ringIdx];
    return { x: r.x, y: r.y, alt: r.alt, kind: 'ring', label: `RING ${s.ringIdx + 1}/${s.rings.length}` };
  }
  return { x: RUNWAY.x, y: RUNWAY.y, alt: RUNWAY.elev, kind: 'runway', label: 'LAND · RWY 09' };
}

function finish(s, phase, reason, events) {
  if (s.phase !== 'fly') return;
  s.phase = phase; s.reason = reason;
  if (phase === 'won') {
    const timeBonus = Math.round(Math.max(0, s.timeLeft)) * 10;
    const hullBonus = Math.round(s.hull) * 8;
    const fuelBonus = Math.round(Math.max(0, s.fuel)) * 6;
    s.breakdown = { rings: s.score, timeBonus, hullBonus, fuelBonus };
    s.score += timeBonus + hullBonus + fuelBonus;
  }
  events.push({ type: phase, reason });
}

// input: {pitch -1..1 (+climb), roll -1..1 (+right bank), throttle 0..1|null,
//         throttleDelta, brake bool}
export function stepFlight(s, input, dt) {
  const events = [];
  if (s.phase !== 'fly') return events;
  s.t += dt; s.elapsed += dt; s.timeLeft -= dt;
  s.prevX = s.x; s.prevY = s.y; s.prevAlt = s.alt;

  // Wind: steady route wind plus a slow gusting component.
  const gustPhase = s.t * 0.45 + s.seed * 1.7;
  s.gust = Math.sin(gustPhase) * 0.6 + Math.sin(gustPhase * 2.7 + 1.3) * 0.4;
  s.windKt = Math.max(0, s.route.windKt + s.gust * s.route.gustKt);
  const windMs = s.windKt / KT;
  const windX = Math.sin(s.windDir) * windMs, windY = Math.cos(s.windDir) * windMs;

  if (input.throttle != null) s.throttle = clamp(input.throttle, 0, 1);
  if (input.throttleDelta) s.throttle = clamp(s.throttle + input.throttleDelta * dt, 0, 1);
  s.brake = !!input.brake;
  s.gearPos = clamp(s.gearPos + (s.gear ? dt : -dt) / 1.6, 0, 1);

  const engineOn = s.fuel > 0;
  if (engineOn) s.fuel = Math.max(0, s.fuel - dt * (0.055 + 0.165 * s.throttle));

  if (s.onGround) {
    // Ground roll: throttle accelerates, brake stops, rotate to lift off.
    const accel = (engineOn ? s.throttle * 9.5 : 0) - 0.0016 * s.speed * s.speed
                - (s.brake ? 7.5 : 0) - 1.1;
    s.speed = clamp(s.speed + accel * dt, 0, 95);
    s.hdg += clamp(input.roll, -1, 1) * 0.16 * dt * clamp(s.speed / 18, 0, 1);
    s.roll += (0 - s.roll) * Math.min(1, dt * 4);
    s.pitch += ((s.speed > 30 && input.pitch > 0.25 ? 0.16 : 0) - s.pitch) * Math.min(1, dt * 3);
    s.x += Math.sin(s.hdg) * s.speed * dt;
    s.y += Math.cos(s.hdg) * s.speed * dt;
    s.alt = Math.max(terrainHeight(s.x, s.y), 0) + 1.4;
    s.vspeed = 0;
    s.groundTime += dt;
    const ground = Math.max(terrainHeight(s.x, s.y), 0);
    if (s.speed > 36 && input.pitch > 0.25 && s.ringIdx < s.rings.length) {
      s.onGround = false; s.alt = ground + 3; s.vspeed = 2.5;
      events.push({ type: 'liftoff' });
    } else if (ground < 0.5 && s.speed > 6) {
      finish(s, 'lost', 'You rolled off the shore into the sea.', events);
    } else if (s.ringIdx >= s.rings.length && s.speed < 7 && s.groundTime > 1.2) {
      finish(s, 'won', 'Touchdown on RWY 09 — route complete.', events);
    }
  } else {
    // --- airborne -----------------------------------------------------------
    const stalled = s.speed < STALL_SPEED;
    const rollTarget = clamp(input.roll, -1, 1) * 1.02;
    s.roll += clamp(rollTarget - s.roll, -2.3 * dt, 2.3 * dt);
    let pitchTarget = clamp(input.pitch, -1, 1) * 0.5;
    if (stalled) pitchTarget = Math.min(pitchTarget, -0.34); // nose drops
    s.pitch += clamp(pitchTarget - s.pitch, -1.5 * dt, 1.5 * dt);

    const turnRate = clamp(Math.tan(s.roll) * 9.81 / Math.max(s.speed, 26), -0.52, 0.52);
    s.hdg += turnRate * dt;

    const thrust = engineOn ? s.throttle * 14.5 : 0;
    const drag = 0.0022 * s.speed * s.speed + (s.gearPos > 0.5 ? 0.55 : 0)
               + (s.brake ? 6.5 : 0) + Math.abs(s.roll) * 0.7;
    const accel = thrust - drag - Math.sin(s.pitch) * 9.81 * 0.88;
    s.speed = clamp(s.speed + accel * dt, 11, 104);
    s.stats.topSpeed = Math.max(s.stats.topSpeed, s.speed);

    const sink = (s.speed < 42 ? (42 - s.speed) * 0.34 : 0) + (1 - Math.cos(s.roll)) * 5.5;
    s.vspeed = Math.sin(s.pitch) * s.speed - sink;
    const groundSpeed = s.speed * Math.cos(s.pitch);
    s.x += (Math.sin(s.hdg) * groundSpeed + windX) * dt;
    s.y += (Math.cos(s.hdg) * groundSpeed + windY) * dt;
    s.alt += s.vspeed * dt;
    if (s.alt > 1500) { s.alt = 1500; s.vspeed = Math.min(s.vspeed, 0); }

    checkRing(s, events);
    if (s.phase === 'fly') checkGround(s, events);
  }

  if (s.phase === 'fly' && s.timeLeft <= 0) {
    s.timeLeft = 0;
    finish(s, 'lost', 'Out of time — the route window closed.', events);
  }
  return events;
}

function checkRing(s, events) {
  if (s.ringIdx >= s.rings.length) return;
  const r = s.rings[s.ringIdx];
  const d0 = (s.prevX - r.x) * r.nx + (s.prevY - r.y) * r.ny;
  const d1 = (s.x - r.x) * r.nx + (s.y - r.y) * r.ny;
  let hit = null;
  if ((d0 < 0 && d1 >= 0) || (d0 > 0 && d1 <= 0)) {
    const t = d0 / (d0 - d1 || 1);
    const ix = s.prevX + (s.x - s.prevX) * t;
    const iy = s.prevY + (s.y - s.prevY) * t;
    const ia = s.prevAlt + (s.alt - s.prevAlt) * t;
    const radial = Math.hypot(ix - r.x, iy - r.y, ia - r.alt);
    if (radial <= r.r) hit = radial;
    else if (radial <= r.r * 2.6) events.push({ type: 'ring-missed', ring: s.ringIdx + 1, radial });
  }
  if (hit == null) return;
  const accuracy = clamp(1 - hit / r.r, 0, 1);
  const centre = accuracy > 0.78;
  const points = 1000 + Math.round(accuracy * 500) + (centre ? 250 : 0);
  r.passed = true;
  s.ringIdx += 1;
  s.score += points;
  s.stats.rings += 1;
  s.stats.accuracySum += accuracy;
  if (centre) s.stats.centerHits += 1;
  events.push({
    type: 'ring', ring: s.ringIdx, total: s.rings.length, points, accuracy, centre,
    last: s.ringIdx >= s.rings.length,
  });
}

function checkGround(s, events) {
  const ground = Math.max(terrainHeight(s.x, s.y), 0); // sea surface, not sea floor
  if (s.alt > ground + 1.4) return;
  // Runway-local coordinates
  const dx = s.x - RUNWAY.x, dy = s.y - RUNWAY.y;
  const along = dx * Math.sin(RUNWAY.heading) + dy * Math.cos(RUNWAY.heading);
  const across = dx * Math.cos(RUNWAY.heading) - dy * Math.sin(RUNWAY.heading);
  const onRunway = Math.abs(along) < RUNWAY.length / 2 + 30 && Math.abs(across) < RUNWAY.width / 2 + 8;
  const aligned = Math.abs(angleDiff(s.hdg, RUNWAY.heading)) < 0.48
               || Math.abs(angleDiff(s.hdg, RUNWAY.heading + Math.PI)) < 0.48;

  if (ground < 0.5 && !onRunway) {
    s.alt = Math.max(s.alt, 0.6);
    finish(s, 'lost', s.fuel <= 0
      ? 'Fuel exhausted — you ditched in the sea short of the island.'
      : 'You ditched in the sea.', events);
    return;
  }
  if (onRunway && aligned && s.gearPos > 0.85 && s.vspeed > -7.5 && s.speed < 60
      && Math.abs(s.roll) < 0.4) {
    const vs = s.vspeed;
    s.stats.touchdownVs = vs;
    s.onGround = true; s.groundTime = 0;
    s.alt = ground + 1.4;
    if (vs < -5.2) { s.hull = Math.max(5, s.hull - 34); events.push({ type: 'hard-landing', vs }); }
    else events.push({ type: 'touchdown', vs });
    if (s.ringIdx >= s.rings.length) {
      const smoothBonus = vs > -2 ? 1500 : vs > -3.8 ? 1000 : 500;
      s.score += smoothBonus;
      events.push({ type: 'landing-bonus', points: smoothBonus, vs });
    }
    return;
  }
  if (onRunway && s.gearPos <= 0.85 && s.vspeed > -6 && s.speed < 56) {
    s.alt = ground + 0.8;
    finish(s, 'lost', 'Gear-up belly landing — the Skyway is wrecked. Press G to lower the gear.', events);
    return;
  }
  if (onRunway && s.vspeed <= -7.5) {
    finish(s, 'lost', `You slammed into RWY 09 at ${Math.abs(s.vspeed).toFixed(0)} m/s. Flare before touchdown.`, events);
    return;
  }
  if (onRunway && s.speed >= 60) {
    finish(s, 'lost', 'Too fast on touchdown — you overran the runway.', events);
    return;
  }
  const slope = terrainSlope(s.x, s.y);
  finish(s, 'lost', slope > 0.42
    ? 'You flew into the mountainside.'
    : 'You crashed into the terrain.', events);
}

export function warnings(s) {
  const w = [];
  if (s.phase !== 'fly' || s.onGround) return w;
  const ground = Math.max(terrainHeight(s.x, s.y), 0);
  if (s.speed < STALL_SPEED + 3) w.push('STALL');
  if (s.alt - ground < 55 && s.vspeed < -4.5) w.push('TERRAIN · PULL UP');
  if (s.fuel <= 0) w.push('ENGINE OUT · GLIDE');
  else if (s.fuel < 14) w.push('LOW FUEL');
  if (s.ringIdx >= s.rings.length && s.alt < 190 && s.gearPos < 0.85) w.push('LOWER GEAR · G');
  if (s.timeLeft < 30) w.push('TIME');
  return w;
}

export function starsFor(s) {
  if (s.phase !== 'won') return 0;
  const [a, b, c] = s.route.stars;
  return s.score >= c ? 3 : s.score >= b ? 2 : s.score >= a ? 1 : 1;
}
