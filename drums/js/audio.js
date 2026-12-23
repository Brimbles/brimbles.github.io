// Drum synthesizer and backing band built on Web Audio (no samples to download).
// Each drum is computed once into a buffer, so a hit starts with very little delay.
import { data } from './store.js';

let ctx = null, master = null;
const kits = {}; // kit name -> {voice: AudioBuffer}
let openHat = null; // the ringing open hi-hat, choked by the next closed or foot hi-hat

export function ensureAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC({ latencyHint: 'interactive' });
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.15;
    master = ctx.createGain();
    master.gain.value = data.settings.volume;
    master.connect(comp); comp.connect(ctx.destination);
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  return ctx;
}

// Unlock audio on the first user gesture (needed on iPad / Safari).
export function installUnlock() {
  const unlock = () => {
    ensureAudio();
    getKit();
    const s = ctx.createBufferSource();
    s.buffer = ctx.createBuffer(1, 1, 22050); s.connect(ctx.destination); s.start(0);
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
}

export function setVolume(v) {
  data.settings.volume = v;
  if (master) master.gain.setTargetAtTime(v, ctx.currentTime, 0.02);
}

// Convert a performance.now() moment into the audio time that will be HEARD at that moment.
export function audioTimeFor(perfMs) {
  const out = ctx.outputLatency || ctx.baseLatency || 0;
  return ctx.currentTime + (perfMs - performance.now()) / 1000 - Math.min(0.3, out);
}

// A bus groups everything one player schedules, so pausing can silence it at once.
export function makeBus() {
  const c = ensureAudio();
  const g = c.createGain();
  g.connect(master);
  return {
    node: g,
    stop() {
      g.gain.setTargetAtTime(0, c.currentTime, 0.015);
      setTimeout(() => g.disconnect(), 200);
    },
  };
}

// ---------------- drum synthesis ----------------
const TAU = Math.PI * 2;

function highpass(x, sr, hz, poles = 2) {
  const a = Math.exp(-TAU * hz / sr);
  for (let p = 0; p < poles; p++) {
    let px = 0, py = 0;
    for (let i = 0; i < x.length; i++) { const y = a * (py + x[i] - px); px = x[i]; py = y; x[i] = y; }
  }
  return x;
}

function finish(x, sr, peak) {
  let max = 0;
  for (const v of x) max = Math.max(max, Math.abs(v));
  const fade = Math.min(x.length, Math.floor(sr * 0.02));
  for (let i = 0; i < x.length; i++) {
    x[i] *= peak / (max || 1);
    if (i > x.length - fade) x[i] *= (x.length - i) / fade;
  }
  return x;
}

// A pitched skin: a sine that drops in pitch, plus a short click from the stick or beater.
function skin(sr, { len, from, to, drop, decay, click = 0.2, drive = 1 }) {
  const x = new Float32Array(Math.floor(sr * len));
  let ph = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / sr;
    ph += TAU * (to + (from - to) * Math.exp(-t * drop)) / sr;
    const body = Math.sin(ph) + 0.25 * Math.sin(ph * 1.59) * Math.exp(-t * decay * 2);
    x[i] = Math.tanh(body * drive) * Math.exp(-t * decay) + click * (Math.random() * 2 - 1) * Math.exp(-t * 320);
  }
  return x;
}

// Metal: clashing square waves plus noise, with the lows removed.
function metal(sr, { len, base, noise, hp, env }) {
  const x = new Float32Array(Math.floor(sr * len));
  const ratios = [1, 1.483, 1.801, 2.546, 2.63, 3.897];
  for (let i = 0; i < x.length; i++) {
    const t = i / sr;
    let s = 0;
    for (const r of ratios) s += (t * base * r) % 1 < 0.5 ? 1 : -1;
    x[i] = s / 6 + noise * (Math.random() * 2 - 1);
  }
  highpass(x, sr, hp);
  for (let i = 0; i < x.length; i++) x[i] *= env(i / sr);
  return x;
}

function snare(sr, { tone, toneDecay, noiseDecay, len, hp, mix }) {
  const n = new Float32Array(Math.floor(sr * len));
  for (let i = 0; i < n.length; i++) n[i] = Math.random() * 2 - 1;
  highpass(n, sr, hp, 1);
  for (let i = 0; i < n.length; i++) {
    const t = i / sr;
    const f = tone * (1 + 0.4 * Math.exp(-t * 90));
    n[i] = mix * n[i] * Math.exp(-t * noiseDecay) + (Math.sin(TAU * f * t) + 0.6 * Math.sin(TAU * f * 1.78 * t)) * Math.exp(-t * toneDecay);
  }
  return n;
}

function buildKit(kind) {
  const sr = ctx.sampleRate;
  const e = kind === 'electronic';
  const raw = {
    K: finish(skin(sr, e ? { len: 0.9, from: 160, to: 46, drop: 38, decay: 4.2, click: 0.12, drive: 1.4 } : { len: 0.45, from: 190, to: 54, drop: 46, decay: 10, click: 0.4, drive: 1.7 }), sr, 0.95),
    S: finish(snare(sr, e ? { tone: 180, toneDecay: 26, noiseDecay: 18, len: 0.35, hp: 1400, mix: 1.1 } : { tone: 192, toneDecay: 24, noiseDecay: 15, len: 0.4, hp: 700, mix: 0.95 }), sr, 0.8),
    X: finish(skin(sr, { len: 0.09, from: 1500, to: 820, drop: 200, decay: 60, click: 0.5 }), sr, 0.6),
    T1: finish(skin(sr, { len: 0.6, from: 280, to: e ? 175 : 158, drop: 24, decay: e ? 6 : 8, click: 0.18 }), sr, 0.8),
    T2: finish(skin(sr, { len: 0.7, from: 215, to: e ? 130 : 118, drop: 22, decay: e ? 5.4 : 7, click: 0.18 }), sr, 0.82),
    F: finish(skin(sr, { len: 0.9, from: 150, to: e ? 88 : 80, drop: 20, decay: e ? 4.6 : 5.6, click: 0.18 }), sr, 0.88),
    H: finish(metal(sr, { len: 0.14, base: e ? 540 : 410, noise: e ? 0.2 : 0.8, hp: 7000, env: (t) => Math.exp(-t * 46) }), sr, 0.42),
    P: finish(metal(sr, { len: 0.1, base: 360, noise: 0.8, hp: 5000, env: (t) => Math.min(1, t * 300) * Math.exp(-t * 65) }), sr, 0.34),
    O: finish(metal(sr, { len: 0.9, base: e ? 540 : 410, noise: e ? 0.2 : 0.8, hp: 6500, env: (t) => Math.exp(-t * 5.5) }), sr, 0.42),
    C: finish(metal(sr, { len: 2.4, base: 317, noise: 1.6, hp: 3200, env: (t) => 0.5 * Math.exp(-t * 14) + 0.5 * Math.exp(-t * 2.1) }), sr, 0.62),
  };
  const ride = metal(sr, { len: 1.8, base: 452, noise: 0.35, hp: 5200, env: (t) => 0.25 * Math.exp(-t * 2.6) + 0.5 * Math.exp(-t * 30) });
  for (let i = 0; i < ride.length; i++) {
    const t = i / sr;
    ride[i] += 0.16 * (Math.sin(TAU * 2870 * t) + 0.7 * Math.sin(TAU * 4130 * t) + 0.5 * Math.sin(TAU * 5410 * t)) * Math.exp(-t * 9);
  }
  raw.R = finish(ride, sr, 0.42);
  const out = {};
  for (const [v, x] of Object.entries(raw)) {
    out[v] = ctx.createBuffer(1, x.length, sr);
    out[v].getChannelData(0).set(x);
  }
  return out;
}

function getKit() {
  const k = data.settings.kit === 'electronic' ? 'electronic' : 'acoustic';
  return kits[k] || (kits[k] = buildKit(k));
}

const PAN = { H: -0.35, O: -0.35, P: -0.3, C: -0.3, S: -0.05, X: -0.05, T1: -0.12, T2: 0.15, R: 0.35, F: 0.35, K: 0 };

export function drum(voice, velocity = 0.8, when = 0, bus = null) {
  const c = ensureAudio();
  const t = Math.max(c.currentTime, when || 0);
  const src = c.createBufferSource(), g = c.createGain();
  src.buffer = getKit()[voice];
  g.gain.value = Math.pow(Math.max(0.05, Math.min(1, velocity)), 1.4) * 1.1;
  src.connect(g);
  let tail = g;
  if (c.createStereoPanner) {
    tail = c.createStereoPanner();
    tail.pan.value = (PAN[voice] || 0) * (data.settings.leftHanded ? -1 : 1);
    g.connect(tail);
  }
  tail.connect(bus ? bus.node : master);
  if (voice === 'H' || voice === 'O' || voice === 'P') {
    if (openHat) openHat.gain.setTargetAtTime(0, t, 0.012);
    openHat = voice === 'O' ? g : null;
  }
  src.onended = () => { tail.disconnect(); if (openHat === g) openHat = null; };
  src.start(t);
}

export function flam(voice, velocity, when, bus) {
  const t = Math.max(ensureAudio().currentTime, when || 0);
  drum(voice, velocity * 0.4, t, bus);
  drum(voice, velocity, t + 0.03, bus);
}

export function click(accent = false, when = 0, bus = null) {
  const c = ensureAudio();
  const t = Math.max(c.currentTime, when);
  const o = c.createOscillator(), g = c.createGain();
  o.type = 'square';
  o.frequency.value = accent ? 1760 : 1175;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(accent ? 0.2 : 0.11, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  o.connect(g); g.connect(bus ? bus.node : master);
  o.start(t); o.stop(t + 0.06);
}

// ---------------- backing band ----------------
const INST = {
  bass: { type: 'triangle', gain: 0.34, cut: 5, attack: 0.008, sustain: 0.7 },
  keys: { type: 'sawtooth', gain: 0.045, cut: 3.2, attack: 0.012, sustain: 0.55 },
  lead: { type: 'square', gain: 0.07, cut: 4, attack: 0.015, sustain: 0.75 },
};
export function tone(inst, midi, dur, velocity, when, bus) {
  const c = ensureAudio();
  const I = INST[inst] || INST.keys;
  const t = Math.max(c.currentTime, when || 0);
  const f = 440 * 2 ** ((midi - 69) / 12);
  const o = c.createOscillator(), lp = c.createBiquadFilter(), g = c.createGain();
  o.type = I.type; o.frequency.value = f;
  lp.type = 'lowpass'; lp.frequency.value = Math.min(9000, f * I.cut);
  const peak = I.gain * velocity * data.settings.backing;
  const end = t + Math.max(0.08, dur * 0.95);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + I.attack);
  g.gain.setTargetAtTime(peak * I.sustain, t + I.attack, 0.12);
  g.gain.setTargetAtTime(0, end, 0.03);
  o.connect(lp); lp.connect(g); g.connect(bus ? bus.node : master);
  o.start(t); o.stop(end + 0.2);
  o.onended = () => g.disconnect();
}

// Play one bar (or a few) of a compiled groove straight away. Returns a stop function.
export function playSong(song, { bpm = song.bpm, clicks = 0 } = {}) {
  const c = ensureAudio();
  const bus = makeBus();
  const spb = 60 / bpm, t0 = c.currentTime + 0.08;
  for (let i = 0; i < clicks; i++) click(i === 0, t0 + i * spb, bus);
  const start = t0 + clicks * spb;
  for (const n of song.notes) (n.flam ? flam : drum)(n.voice, n.vel, start + n.start * spb, bus);
  for (const n of song.backing || []) tone(n.inst, n.midi, n.dur * spb, n.vel, start + n.start * spb, bus);
  return () => bus.stop();
}
