// Unified note input: MIDI keyboards, microphone pitch detection, computer keyboard, on-screen touch.
// Emits 'noteon' / 'noteoff' events with detail {midi, velocity, source}.
import * as audio from './audio.js';
import { freqToMidi } from './theory.js';
import { data } from './store.js';

class InputHub extends EventTarget {
  constructor() {
    super();
    this.held = new Map(); // midi -> source
    this.midiAccess = null;
    this.midiInputs = [];
    this.mic = null; // {stream, analyser, timer, ...}
    this.qwertyOctave = 4;
    this._qwertyHeld = new Map();
    this._installQwerty();
  }

  get status() {
    return {
      midiSupported: 'requestMIDIAccess' in navigator,
      midiEnabled: !!this.midiAccess,
      midiDevices: this.midiInputs.map((i) => i.name || 'MIDI device'),
      micOn: !!this.mic,
    };
  }

  emitOn(midi, velocity = 0.8, source = 'touch') {
    if (midi < 0 || midi > 127) return;
    if (this.held.has(midi)) this.emitOff(midi, this.held.get(midi), true);
    this.held.set(midi, source);
    const sound = source === 'touch' || source === 'qwerty' || (source === 'midi' && data.settings.soundForMidi);
    if (sound) audio.noteOn(midi, velocity);
    this.dispatchEvent(new CustomEvent('noteon', { detail: { midi, velocity, source } }));
  }

  emitOff(midi, source = 'touch', retrigger = false) {
    if (!this.held.has(midi)) return;
    this.held.delete(midi);
    const sound = source === 'touch' || source === 'qwerty' || (source === 'midi' && data.settings.soundForMidi);
    if (sound && !retrigger) audio.noteOff(midi);
    this.dispatchEvent(new CustomEvent('noteoff', { detail: { midi, source } }));
  }

  releaseAll() {
    for (const [m, s] of [...this.held]) this.emitOff(m, s);
  }

  _changed() { this.dispatchEvent(new Event('status')); }

  // ---------------- MIDI ----------------
  async enableMidi() {
    if (!('requestMIDIAccess' in navigator)) throw new Error('This browser does not support Web MIDI. Use Chrome or Edge on Windows/Mac, or use the microphone.');
    if (this.midiAccess) return;
    this.midiAccess = await navigator.requestMIDIAccess({ sysex: false });
    const attach = () => {
      this.midiInputs = [...this.midiAccess.inputs.values()];
      for (const inp of this.midiInputs) inp.onmidimessage = (e) => this._onMidi(e);
      this._changed();
    };
    this.midiAccess.onstatechange = attach;
    attach();
  }

  _onMidi(e) {
    const [st, d1, d2] = e.data;
    const cmd = st & 0xf0, ch = st & 0x0f;
    if (ch === 9) return; // drums
    if (cmd === 0x90 && d2 > 0) this.emitOn(d1, d2 / 127, 'midi');
    else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) this.emitOff(d1, 'midi');
    else if (cmd === 0xb0 && d1 === 64) {
      if (data.settings.soundForMidi) audio.setSustain(d2 >= 64);
      this.dispatchEvent(new CustomEvent('pedal', { detail: { down: d2 >= 64 } }));
    }
  }

  // ---------------- Microphone ----------------
  async enableMic() {
    if (this.mic) return;
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone access needs a secure (https) page and a modern browser.');
    const ctx = audio.ensureAudio();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const src = ctx.createMediaStreamSource(stream);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 40;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    src.connect(hp); hp.connect(analyser);
    const buf = new Float32Array(analyser.fftSize);
    const yinBuf = new Float32Array(analyser.fftSize / 2);
    const state = { current: null, cand: null, candCount: 0, hist: [], quiet: 0, lastOnset: 0, pendingOnset: false };
    this.mic = { stream, analyser, buf, yinBuf, state, level: 0, pitch: null, src };
    this.mic.timer = setInterval(() => this._micTick(), 16);
    this._changed();
  }

  disableMic() {
    if (!this.mic) return;
    clearInterval(this.mic.timer);
    this.mic.stream.getTracks().forEach((t) => t.stop());
    try { this.mic.src.disconnect(); } catch {}
    if (this.mic.state.current != null) this.emitOff(this.mic.state.current, 'mic');
    this.mic = null;
    this._changed();
  }

  _micTick() {
    const m = this.mic;
    if (!m) return;
    const ctx = audio.getCtx();
    m.analyser.getFloatTimeDomainData(m.buf);
    let sum = 0;
    for (let i = 0; i < m.buf.length; i++) sum += m.buf[i] * m.buf[i];
    const rms = Math.sqrt(sum / m.buf.length);
    m.level = rms;
    const s = m.state;
    const now = performance.now();
    s.hist.push(rms);
    if (s.hist.length > 8) s.hist.shift();

    const sens = data.settings.micSensitivity;
    const gate = 0.003 + (1 - sens) * 0.035;
    if (rms < gate) {
      s.quiet++;
      s.cand = null; s.candCount = 0;
      m.pitch = null;
      if (s.quiet >= 3 && s.current != null) { this.emitOff(s.current, 'mic'); s.current = null; }
      return;
    }
    s.quiet = 0;
    // Onset: energy jumps relative to a few frames ago (detects repeated notes)
    const ref = s.hist[Math.max(0, s.hist.length - 5)];
    if (rms > ref * 1.7 && rms > gate * 1.5 && now - s.lastOnset > 110) { s.pendingOnset = true; s.lastOnset = now; }

    const p = yin(m.buf, ctx.sampleRate, m.yinBuf);
    if (!p || p.clarity < 0.82) return;
    const midiF = freqToMidi(p.freq);
    const note = Math.round(midiF);
    if (note < 21 || note > 108) return;
    m.pitch = { midi: note, cents: Math.round((midiF - note) * 100), freq: p.freq };
    if (note === s.cand) s.candCount++;
    else { s.cand = note; s.candCount = 1; }
    if (s.candCount >= 2 && (note !== s.current || s.pendingOnset)) {
      if (s.current != null) this.emitOff(s.current, 'mic');
      s.current = note;
      s.pendingOnset = false;
      this.emitOn(note, Math.min(1, rms * 8), 'mic');
    }
  }

  // ---------------- Computer keyboard ----------------
  _installQwerty() {
    const map = {
      KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11,
      KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16, Quote: 17,
    };
    const typing = (e) => {
      const t = e.target;
      return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    };
    window.addEventListener('keydown', (e) => {
      if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'KeyZ') { this.qwertyOctave = Math.max(1, this.qwertyOctave - 1); this._changed(); return; }
      if (e.code === 'KeyX') { this.qwertyOctave = Math.min(7, this.qwertyOctave + 1); this._changed(); return; }
      if (!(e.code in map) || e.repeat) return;
      e.preventDefault();
      const midi = (this.qwertyOctave + 1) * 12 + map[e.code];
      this._qwertyHeld.set(e.code, midi);
      this.emitOn(midi, 0.75, 'qwerty');
    });
    window.addEventListener('keyup', (e) => {
      const midi = this._qwertyHeld.get(e.code);
      if (midi == null) return;
      this._qwertyHeld.delete(e.code);
      this.emitOff(midi, 'qwerty');
    });
    window.addEventListener('blur', () => {
      for (const midi of this._qwertyHeld.values()) this.emitOff(midi, 'qwerty');
      this._qwertyHeld.clear();
    });
  }
}

// YIN pitch detection (de Cheveigné & Kawahara 2002)
function yin(buf, sr, d) {
  const half = d.length;
  const tauMin = Math.max(2, Math.floor(sr / 4300));
  const tauMax = Math.min(half - 2, Math.floor(sr / 45));
  d[0] = 1;
  for (let tau = 1; tau <= tauMax; tau++) {
    let sum = 0;
    for (let i = 0; i < half; i++) {
      const delta = buf[i] - buf[i + tau];
      sum += delta * delta;
    }
    d[tau] = sum;
  }
  let running = 0;
  for (let tau = 1; tau <= tauMax; tau++) {
    running += d[tau];
    d[tau] = running ? (d[tau] * tau) / running : 1;
  }
  const threshold = 0.15;
  let tau = -1;
  for (let t = tauMin; t <= tauMax; t++) {
    if (d[t] < threshold) {
      while (t + 1 <= tauMax && d[t + 1] < d[t]) t++;
      tau = t;
      break;
    }
  }
  if (tau < 0) return null;
  const x0 = d[tau - 1], x1 = d[tau], x2 = d[tau + 1];
  const denom = x0 + x2 - 2 * x1;
  const better = denom ? tau + (x0 - x2) / (2 * denom) : tau;
  return { freq: sr / better, clarity: 1 - x1 };
}

export const input = new InputHub();
