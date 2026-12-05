// On-screen piano keyboard (DOM). Positions are percentages so it scales to any width.
import { isBlack, pcName } from './theory.js';
import { input } from './input.js';
import { data } from './store.js';

export class PianoKeyboard {
  constructor(container, { lo = 48, hi = 84, interactive = true, showPressed = true } = {}) {
    this.el = document.createElement('div');
    this.el.className = 'piano';
    container.appendChild(this.el);
    this.keys = new Map();
    this.interactive = interactive;
    this.pointers = new Map();
    this.setRange(lo, hi);
    if (interactive) this._bindPointer();
    if (showPressed) {
      this._on = (e) => this.flash(e.detail.midi, true);
      this._off = (e) => this.flash(e.detail.midi, false);
      input.addEventListener('noteon', this._on);
      input.addEventListener('noteoff', this._off);
    }
  }

  destroy() {
    if (this._on) { input.removeEventListener('noteon', this._on); input.removeEventListener('noteoff', this._off); }
    for (const m of this.pointers.values()) input.emitOff(m, 'touch');
    this.el.remove();
  }

  setRange(lo, hi) {
    while (isBlack(lo)) lo--;
    while (isBlack(hi)) hi++;
    this.lo = lo; this.hi = hi;
    this.whiteCount = 0;
    for (let m = lo; m <= hi; m++) if (!isBlack(m)) this.whiteCount++;
    this.geo = new Map();
    let wi = 0;
    const ww = 1 / this.whiteCount;
    const bw = ww * 0.62;
    // small offsets make black keys sit like a real piano
    const offs = { 1: -0.12, 3: 0.12, 6: -0.15, 8: 0, 10: 0.15 };
    for (let m = lo; m <= hi; m++) {
      if (isBlack(m)) {
        const center = wi * ww + (offs[m % 12] || 0) * bw;
        this.geo.set(m, { x: center - bw / 2, w: bw, black: true });
      } else {
        this.geo.set(m, { x: wi * ww, w: ww, black: false });
        wi++;
      }
    }
    this._build();
  }

  // x/w as fractions 0..1 of total width
  keyGeo(m) { return this.geo.get(m); }

  _build() {
    this.el.innerHTML = '';
    this.keys.clear();
    const labels = data.settings.labels;
    for (const [m, g] of this.geo) {
      const k = document.createElement('div');
      k.className = 'key ' + (g.black ? 'black' : 'white');
      k.dataset.midi = m;
      k.style.left = g.x * 100 + '%';
      k.style.width = g.w * 100 + '%';
      if (!g.black && (labels === 'all' || (labels === 'c' && m % 12 === 0))) {
        const l = document.createElement('span');
        l.className = 'label';
        l.textContent = labels === 'c' ? 'C' + (Math.floor(m / 12) - 1) : pcName(m);
        k.appendChild(l);
      }
      const f = document.createElement('span');
      f.className = 'finger';
      k.appendChild(f);
      this.el.appendChild(k);
      this.keys.set(m, k);
    }
    if (input.held) for (const m of input.held.keys()) this.flash(m, true);
  }

  flash(m, on) {
    const k = this.keys.get(m);
    if (k) k.classList.toggle('pressed', on);
  }

  mark(m, cls, on = true) {
    const k = this.keys.get(m);
    if (k) k.classList.toggle(cls, on);
  }

  clearMarks(...classes) {
    for (const k of this.keys.values()) {
      k.classList.remove(...classes);
      if (classes.includes('target')) k.querySelector('.finger').textContent = '';
    }
  }

  setFinger(m, n) {
    const k = this.keys.get(m);
    if (k) k.querySelector('.finger').textContent = n ?? '';
  }

  // briefly color a key good/bad
  feedback(m, good) {
    const k = this.keys.get(m);
    if (!k) return;
    const cls = good ? 'good' : 'bad';
    k.classList.add(cls);
    clearTimeout(k._fb);
    k._fb = setTimeout(() => k.classList.remove(cls), 350);
  }

  _bindPointer() {
    const el = this.el;
    const keyAt = (x, y) => {
      const t = document.elementFromPoint(x, y)?.closest?.('.key');
      return t && el.contains(t) ? +t.dataset.midi : null;
    };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const m = keyAt(e.clientX, e.clientY);
      if (m == null) return;
      try { el.setPointerCapture(e.pointerId); } catch {}
      this.pointers.set(e.pointerId, m);
      // velocity from vertical position on the key: lower = louder
      const r = this.keys.get(m).getBoundingClientRect();
      const vel = 0.45 + 0.5 * Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
      input.emitOn(m, vel, 'touch');
    });
    el.addEventListener('pointermove', (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      const m = keyAt(e.clientX, e.clientY);
      const old = this.pointers.get(e.pointerId);
      if (m != null && m !== old) {
        input.emitOff(old, 'touch');
        this.pointers.set(e.pointerId, m);
        input.emitOn(m, 0.7, 'touch');
      }
    });
    const up = (e) => {
      const m = this.pointers.get(e.pointerId);
      if (m == null) return;
      this.pointers.delete(e.pointerId);
      input.emitOff(m, 'touch');
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
}

// Choose a keyboard range that fits a set of notes, at least `minSpan` semitones.
export function fitRange(midis, minSpan = 24) {
  if (!midis.length) return [48, 84];
  let lo = Math.min(...midis) - 2, hi = Math.max(...midis) + 2;
  if (hi - lo < minSpan) {
    const extra = minSpan - (hi - lo);
    lo -= Math.floor(extra / 2); hi += Math.ceil(extra / 2);
  }
  // snap to C at the bottom when cheap to do so
  if (lo % 12 !== 0 && lo % 12 <= 4) lo -= lo % 12;
  return [Math.max(21, lo), Math.min(108, hi)];
}
