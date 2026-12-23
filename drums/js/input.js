// Unified drum input: MIDI kits, microphone hit detection, computer keyboard, on-screen pads.
// Emits 'hit' events with detail {voice, lane, velocity, source, time}; time is on the performance.now() clock.
// Microphone hits have lane null: it hears WHEN you hit, not WHICH drum.
import * as audio from './audio.js';
import { data } from './store.js';
import { VOICES, GM_MAP, KEY_MAP } from './drums.js';

const framed = window.self !== window.top;
const policy = document.permissionsPolicy || document.featurePolicy;
const blocked = (feature) => framed && (!policy || !policy.allowsFeature(feature));

class InputHub extends EventTarget {
  constructor() {
    super();
    this.midiAccess = null;
    this.midiInputs = [];
    this.mic = null;
    this.spaceIsKick = false; // the player lets Space start playback, then hands it over to the kick
    this.learn = null; // callback(note) while teaching the app a MIDI kit
    this._installKeys();
  }

  get status() {
    return {
      midiSupported: 'requestMIDIAccess' in navigator && !blocked('midi'),
      micSupported: !!navigator.mediaDevices?.getUserMedia && !blocked('microphone'),
      midiEnabled: !!this.midiAccess,
      midiDevices: this.midiInputs.map((i) => i.name || 'MIDI device'),
      micOn: !!this.mic,
    };
  }

  hit(voice, velocity = 0.8, source = 'touch', time = performance.now()) {
    const now = performance.now();
    if (!(Math.abs(now - time) < 500)) time = now; // some browsers use another clock for events
    if (source !== 'mic' && (source !== 'midi' || data.settings.soundForMidi)) audio.drum(voice, velocity);
    this.dispatchEvent(new CustomEvent('hit', { detail: { voice, lane: voice ? VOICES[voice].lane : null, velocity, source, time } }));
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
    const [st, note, vel] = e.data;
    if ((st & 0xf0) !== 0x90 || !vel) return;
    if (this.learn) { this.learn(note); return; }
    const voice = data.settings.midiMap[note] || GM_MAP[note];
    this.dispatchEvent(new CustomEvent('midinote', { detail: { note, voice } }));
    if (voice) this.hit(voice, vel / 127, 'midi', e.timeStamp);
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
    hp.type = 'highpass'; hp.frequency.value = 60;
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 2048;
    src.connect(hp); hp.connect(analyser);
    this.mic = { stream, analyser, src, buf: new Float32Array(2048), level: 0, floor: 0, lastHit: 0, env: 0, seen: ctx.currentTime };
    this.mic.timer = setInterval(() => this._micTick(), 8);
    this._changed();
  }

  disableMic() {
    if (!this.mic) return;
    clearInterval(this.mic.timer);
    this.mic.stream.getTracks().forEach((t) => t.stop());
    try { this.mic.src.disconnect(); } catch {}
    this.mic = null;
    this._changed();
  }

  // Look only at audio that arrived since the last tick, in blocks of about 1.5 ms. A hit is a block that
  // jumps well above the decaying loudness of what came before it.
  _micTick() {
    const m = this.mic, ctx = audio.ensureAudio();
    const now = performance.now(), sr = ctx.sampleRate, t = ctx.currentTime;
    const fresh = Math.min(m.buf.length, Math.round((t - m.seen) * sr));
    if (fresh < 64) return;
    m.seen = t;
    m.analyser.getFloatTimeDomainData(m.buf);
    const block = 64, from = m.buf.length - Math.floor(fresh / block) * block;
    const gate = micGate();
    const fall = Math.exp(-block / sr / 0.05);
    for (let i = from; i < m.buf.length; i += block) {
      let peak = 0;
      for (let j = i; j < i + block; j++) peak = Math.max(peak, Math.abs(m.buf[j]));
      const at = now - ((m.buf.length - i) / sr) * 1000;
      if (peak > gate && peak > m.env * 1.8 && at - m.lastHit > 60) {
        m.lastHit = at;
        this.hit(null, Math.min(1, peak * 2), 'mic', at);
      }
      m.env = Math.max(peak, m.env * fall);
      m.level = Math.max(peak, m.level * 0.985);
    }
  }

  // ---------------- Computer keyboard ----------------
  _installKeys() {
    window.addEventListener('keydown', (e) => {
      const el = e.target;
      if (el?.closest?.('input, textarea, select, [contenteditable], .modal') || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'Space' && !this.spaceIsKick) return;
      const voice = KEY_MAP[e.code];
      if (!voice) return;
      e.preventDefault();
      if (!e.repeat) this.hit(voice, 0.8, 'keys', e.timeStamp);
    });
    // Stop Space from pressing a focused button on key-up while it is the kick
    window.addEventListener('keyup', (e) => { if (e.code === 'Space' && this.spaceIsKick && !e.target?.closest?.('input, textarea, select, .modal')) e.preventDefault(); });
  }
}

export const micGate = () => 0.01 + (1 - data.settings.micSensitivity) ** 2 * 0.5;
export const input = new InputHub();
