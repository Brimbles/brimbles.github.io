// Lightweight piano-ish synthesizer built on Web Audio (no samples to download).
import { midiToFreq } from './theory.js';
import { data } from './store.js';

let ctx = null, master = null, wave = null;
const voices = new Map(); // midi -> {osc, osc2, gain, release}
let sustain = false;
const sustained = new Set();

export function getCtx() { return ctx; }

export function ensureAudio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC({ latencyHint: 'interactive' });
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    master = ctx.createGain();
    master.gain.value = data.settings.volume;
    master.connect(comp); comp.connect(ctx.destination);
    // Harmonic recipe loosely modelled on a piano string
    const n = 16, real = new Float32Array(n), imag = new Float32Array(n);
    const amps = [0, 1, 0.55, 0.33, 0.24, 0.14, 0.11, 0.06, 0.05, 0.03, 0.025, 0.015, 0.01, 0.008, 0.005, 0.003];
    for (let i = 1; i < n; i++) imag[i] = amps[i];
    wave = ctx.createPeriodicWave(real, imag);
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  return ctx;
}

// Unlock audio on first user gesture (needed on iPad / Safari).
export function installUnlock() {
  const unlock = () => {
    ensureAudio();
    // play a silent buffer for older iOS
    const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource();
    s.buffer = b; s.connect(ctx.destination); s.start(0);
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

export function noteOn(midi, velocity = 0.8, when = 0) {
  const c = ensureAudio();
  const t = Math.max(c.currentTime, when || 0);
  if (voices.has(midi)) killVoice(midi, t, 0.015);
  sustained.delete(midi);

  const f = midiToFreq(midi);
  const v = Math.max(0.05, Math.min(1, velocity));
  const osc = c.createOscillator(), osc2 = c.createOscillator();
  osc.setPeriodicWave(wave); osc2.setPeriodicWave(wave);
  osc.frequency.value = f; osc2.frequency.value = f;
  osc2.detune.value = midi < 50 ? 4 : 2.5; // slight chorusing like multiple strings

  const filt = c.createBiquadFilter();
  filt.type = 'lowpass';
  filt.Q.value = 0.3;
  const bright = Math.min(18000, f * (3 + v * 12));
  const decay = Math.max(0.6, Math.min(6, 3.2 * Math.pow(2, (60 - midi) / 20))); // lower notes ring longer
  filt.frequency.setValueAtTime(bright, t);
  filt.frequency.exponentialRampToValueAtTime(Math.max(f * 1.2, 220), t + decay);

  const g = c.createGain();
  // keep perceived loudness even across the keyboard
  const peak = 0.22 * Math.pow(v, 1.4) * (midi > 84 ? 0.75 : 1);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + 0.005);
  g.gain.setTargetAtTime(peak * 0.35, t + 0.005, 0.12);
  g.gain.setTargetAtTime(0.0001, t + 0.3, decay / 2.5);

  osc.connect(filt); osc2.connect(filt); filt.connect(g); g.connect(master);
  osc.start(t); osc2.start(t);
  const stopAt = t + decay * 3;
  osc.stop(stopAt); osc2.stop(stopAt);
  const voice = { osc, osc2, gain: g };
  osc.onended = () => { if (voices.get(midi) === voice) voices.delete(midi); g.disconnect(); };
  voices.set(midi, voice);
}

function killVoice(midi, t, tc = 0.07) {
  const vc = voices.get(midi);
  if (!vc) return;
  const g = vc.gain.gain;
  if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t);
  else { g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); }
  g.setTargetAtTime(0.0001, t, tc);
  try { vc.osc.stop(t + tc * 8); vc.osc2.stop(t + tc * 8); } catch {}
  voices.delete(midi);
}

export function noteOff(midi, when = 0) {
  if (!ctx) return;
  if (sustain) { sustained.add(midi); return; }
  killVoice(midi, Math.max(ctx.currentTime, when || 0));
}

export function setSustain(on) {
  sustain = on;
  if (!on && ctx) { for (const m of sustained) killVoice(m, ctx.currentTime); sustained.clear(); }
}

export function allNotesOff() {
  if (!ctx) return;
  for (const m of [...voices.keys()]) killVoice(m, ctx.currentTime, 0.03);
  sustained.clear();
}

// Play a note for a fixed duration (seconds), optional delay.
export function playNote(midi, dur = 0.8, delay = 0, vel = 0.8) {
  const c = ensureAudio();
  const t = c.currentTime + delay;
  noteOn(midi, vel, t);
  const vc = voices.get(midi);
  if (vc) {
    const g = vc.gain.gain;
    g.setTargetAtTime(0.0001, t + dur, 0.08);
  }
}

export function playChord(midis, dur = 1.2, delay = 0, arpeggio = 0) {
  midis.forEach((m, i) => playNote(m, dur, delay + i * arpeggio, 0.7));
}

export function click(accent = false, when = 0) {
  const c = ensureAudio();
  const t = Math.max(c.currentTime, when);
  const o = c.createOscillator(), g = c.createGain();
  o.type = 'square';
  o.frequency.value = accent ? 1760 : 1175;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(accent ? 0.18 : 0.1, t + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + 0.06);
}
