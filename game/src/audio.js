// Aurelia Skyway — synthesized WebAudio: piston engine + prop wash, wind
// rush that grows with airspeed, ring chimes, gear clunks, warning beeps,
// touchdown squeak, crash thud and a small victory fanfare. No audio files.

let ctx = null, master = null, engine = null, wind = null, muted = false;

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.9;
  master.connect(ctx.destination);

  // Engine: sawtooth fundamental + sub oscillator through a lowpass, plus a
  // band of prop noise. Pitch and loudness follow throttle/RPM.
  const engGain = ctx.createGain(); engGain.gain.value = 0;
  const engFilter = ctx.createBiquadFilter();
  engFilter.type = 'lowpass'; engFilter.frequency.value = 520; engFilter.Q.value = 2.2;
  const osc1 = ctx.createOscillator(); osc1.type = 'sawtooth'; osc1.frequency.value = 72;
  const osc2 = ctx.createOscillator(); osc2.type = 'square'; osc2.frequency.value = 36;
  const g2 = ctx.createGain(); g2.gain.value = 0.55;
  osc1.connect(engFilter); osc2.connect(g2); g2.connect(engFilter);
  engFilter.connect(engGain); engGain.connect(master);
  osc1.start(); osc2.start();

  // Shared noise buffer for wind / prop wash / effects.
  const len = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const noiseSrc = (filterType, freq, q) => {
    const src = ctx.createBufferSource();
    src.buffer = buffer; src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = filterType; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(f); f.connect(g); g.connect(master);
    src.start();
    return { src, f, g };
  };
  const prop = noiseSrc('bandpass', 340, 0.8);
  wind = noiseSrc('bandpass', 900, 0.45);
  engine = { osc1, osc2, engFilter, engGain, prop, buffer };
}

export function setMuted(m) {
  muted = m;
  if (master) master.gain.value = m ? 0 : 0.9;
}
export function isMuted() { return muted; }

// Called every frame while flying.
export function engineSound(throttle, speed, running) {
  if (!ctx || !engine) return;
  const t = ctx.currentTime;
  const rpm = running ? 0.32 + throttle * 0.68 : 0;
  engine.osc1.frequency.setTargetAtTime(58 + rpm * 96, t, 0.08);
  engine.osc2.frequency.setTargetAtTime(29 + rpm * 48, t, 0.08);
  engine.engFilter.frequency.setTargetAtTime(380 + rpm * 900, t, 0.1);
  engine.engGain.gain.setTargetAtTime(running ? 0.028 + throttle * 0.05 : 0, t, 0.12);
  engine.prop.g.gain.setTargetAtTime(running ? 0.012 + throttle * 0.03 : 0, t, 0.12);
  engine.prop.f.frequency.setTargetAtTime(240 + rpm * 420, t, 0.1);
  const windAmt = Math.max(0, (speed - 26) / 78);
  wind.g.gain.setTargetAtTime(windAmt * windAmt * 0.11, t, 0.15);
  wind.f.frequency.setTargetAtTime(620 + speed * 9, t, 0.15);
}
export function silenceEngine() { engineSound(0, 0, false); }

function tone(freq, dur, { type = 'sine', gain = 0.16, slide = null, delay = 0 } = {}) {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(master);
  o.start(t0); o.stop(t0 + dur + 0.05);
}
function noiseBurst(dur, { freq = 800, gain = 0.2, type = 'lowpass', delay = 0 } = {}) {
  if (!ctx || !engine) return;
  const t0 = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = engine.buffer;
  src.playbackRate.value = 0.7 + Math.random() * 0.5;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t0); src.stop(t0 + dur + 0.05);
}

export const sfx = {
  click() { tone(880, 0.07, { type: 'triangle', gain: 0.08 }); },
  ring(centre) {
    tone(centre ? 1318 : 1046, 0.34, { type: 'sine', gain: 0.17 });
    tone(centre ? 1975 : 1568, 0.42, { type: 'sine', gain: 0.13, delay: 0.07 });
    if (centre) tone(2637, 0.5, { type: 'sine', gain: 0.1, delay: 0.15 });
  },
  missed() { tone(392, 0.22, { type: 'triangle', gain: 0.1, slide: 330 }); },
  gear() { noiseBurst(0.16, { freq: 500, gain: 0.14 }); tone(196, 0.18, { type: 'triangle', gain: 0.09, delay: 0.05 }); },
  warning() { tone(1175, 0.13, { type: 'square', gain: 0.045 }); },
  touchdown(hard) {
    noiseBurst(0.22, { freq: 2600, gain: hard ? 0.2 : 0.11, type: 'bandpass' });
    noiseBurst(0.3, { freq: 220, gain: hard ? 0.3 : 0.14 });
    if (hard) tone(82, 0.4, { type: 'sine', gain: 0.3, slide: 46 });
  },
  crash() {
    noiseBurst(0.9, { freq: 420, gain: 0.42 });
    tone(64, 0.9, { type: 'sine', gain: 0.4, slide: 30 });
    noiseBurst(0.5, { freq: 1800, gain: 0.14, type: 'bandpass', delay: 0.08 });
  },
  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) =>
      tone(f, 0.55, { type: 'triangle', gain: 0.16, delay: i * 0.14 }));
    tone(1318, 0.9, { type: 'triangle', gain: 0.14, delay: 0.58 });
  },
  sad() {
    [392, 370, 330, 262].forEach((f, i) =>
      tone(f, 0.5, { type: 'triangle', gain: 0.12, delay: i * 0.2 }));
  },
};
