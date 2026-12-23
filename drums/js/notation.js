// Draws drum notation, one bar per SVG. Time runs evenly across the bar so a moving cursor can follow it.
import { VOICES, LANES } from './drums.js';

const GAP = 9; // distance between staff lines
const TOP = 46; // y of the top line
const Y = (line) => TOP + GAP * 4 - line * (GAP / 2);
const BEAM = 14;

// Horizontal position of a beat inside a bar, as a fraction of the SVG width.
export const barX = (beat, bpb, first = false) => {
  const l = first ? 0.155 : 0.05;
  return l + (beat / bpb) * (1 - l - 0.01);
};

// notes: [{voice, start, vel, stick, flam, ghost, accent}] with start in beats from the start of the bar
export function barSvg(notes, { bpb = 4, compound = false, first = false, color = false, counts = false, sticking = true, width = 0 } = {}) {
  const W = width || (first ? 330 : 300);
  const hasStick = sticking && notes.some((n) => n.stick);
  const H = TOP + GAP * 4 + 20 + (hasStick ? 17 : 0) + (counts ? 17 : 0);
  const X = (b) => (bpb === 1 ? W / 2 : barX(b, bpb, first) * W + 6);
  const L = (x1, y1, x2, y2, w = 1.4, cls = 'nl') => `<line class="${cls}" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke-width="${w}"/>`;
  let s = '';
  for (let i = 0; i < 5; i++) s += L(0, TOP + i * GAP, W, TOP + i * GAP, 1, 'sl');
  s += L(W - 0.7, TOP, W - 0.7, TOP + GAP * 4, 1.4, 'sl');
  if (first) s += L(8, TOP + GAP, 8, TOP + GAP * 3, 3.5) + L(14, TOP + GAP, 14, TOP + GAP * 3, 3.5)
    + `<text class="ts" x="28" y="${TOP + GAP * 2 - 1}">${compound ? bpb * 3 : bpb}</text><text class="ts" x="28" y="${TOP + GAP * 4 - 1}">${compound ? 8 : 4}</text>`;

  // Group notes that sound together, then place them on a grid of 4 (sixteenths) or 3 (triplets) per beat.
  const beats = Array.from({ length: bpb }, () => []);
  for (const n of notes) {
    const t = Math.round(n.start * 12);
    const b = Math.floor(t / 12);
    if (b >= 0 && b < bpb) beats[b].push({ n, f: t - b * 12 });
  }
  const flag = (x, y) => `<path class="nf" d="M${x} ${y}c1 7 9 8 6 18c0-6-4-8-6-9z"/>`;
  const dot = (x, y) => `<circle class="nf" cx="${x}" cy="${y}" r="1.7"/>`;
  const rest = (x, len) => { // len in quarters: 1, 0.75, 0.5, 0.25
    const y = TOP + GAP * 2;
    if (len >= 1) return `<path class="nl" fill="none" stroke-width="2.4" stroke-linejoin="round" d="M${x - 3} ${y - 13}l6 8l-6 6l6 7c-7-3-9 3-3 7"/>`;
    const n = len < 0.5 ? 2 : 1;
    let r = L(x + 4, y - 7, x - 1, y + (n > 1 ? 13 : 9), 1.5);
    for (let i = 0; i < n; i++) r += `<circle class="nf" cx="${x - 3 - i * 1.6}" cy="${y - 5 + i * 8}" r="2.4"/>` + `<path class="nl" fill="none" stroke-width="1.4" d="M${x - 3 - i * 1.6} ${y - 4 + i * 8}q4 2 ${7} -3"/>`;
    return r + (len === 0.75 ? dot(x + 8, y - 2) : '');
  };

  let grid = 1;
  const empty = !notes.length;
  if (empty) s += `<rect class="nf" x="${W / 2 - 7}" y="${TOP + GAP}" width="14" height="5"/>`;
  beats.forEach((items, b) => {
    if (empty) return;
    if (!items.length) { s += rest(X(b), 1) + (compound ? dot(X(b) + 9, TOP + GAP * 1.5) : ''); return; }
    const trip = compound || (items.some((i) => i.f % 3) && items.every((i) => i.f % 4 === 0));
    const N = trip ? 3 : 4, unit = 12 / N;
    const slots = new Map();
    for (const { n, f } of items) {
      const k = Math.min(N - 1, Math.round(f / unit));
      if (!slots.has(k)) slots.set(k, []);
      slots.get(k).push(n);
    }
    const ks = [...slots.keys()].sort((a, c) => a - c);
    for (const k of ks) if (k) grid = Math.max(grid, trip ? 3 : k % 2 ? 4 : 2);
    const xOf = (k) => X(b + k / N);
    if (ks[0]) s += trip ? rest(xOf(0), ks[0] === 1 ? 0.5 : 1) : rest(xOf(0), ks[0] / 4);
    const ev = ks.map((k, i) => {
      const dur = (ks[i + 1] ?? N) - k;
      return { k, dur, x: xOf(k), notes: slots.get(k), tails: dur === N ? 0 : trip ? (dur === 1 ? 1 : 0) : dur === 1 ? 2 : 1, dotted: compound ? dur === 3 : !trip && dur === 3 };
    });
    for (const e of ev) {
      const lines = e.notes.map((n) => VOICES[n.voice].line);
      const sx = e.x + 5;
      s += L(sx, Y(Math.min(...lines)) - 1, sx, BEAM, 1.4);
      const top = Math.max(...lines);
      if (top >= 10) s += L(e.x - 9, Y(10), e.x + 9, Y(10), 1, 'sl');
      for (const n of e.notes) {
        const v = VOICES[n.voice], y = Y(v.line), col = color ? ` style="--nc:${LANES[v.lane].color}"` : '';
        s += v.head === 'x'
          ? `<path class="nx"${col} d="M${e.x - 4.5} ${y - 4.5}l9 9m0-9l-9 9"/>`
          : `<ellipse class="nh"${col} cx="${e.x}" cy="${y}" rx="5.6" ry="4.1" transform="rotate(-20 ${e.x} ${y})"/>`;
        if (n.ghost) s += `<path class="nl" fill="none" stroke-width="1.4" d="M${e.x - 8} ${y - 6}q-4 6 0 12M${e.x + 9} ${y - 6}q4 6 0 12"/>`;
        if (n.flam) s += `<ellipse class="nh"${col} cx="${e.x - 13}" cy="${y}" rx="3.4" ry="2.6" transform="rotate(-20 ${e.x - 13} ${y})"/>` + L(e.x - 10, y, e.x - 10, y - 17, 1) + L(e.x - 14, y - 8, e.x - 6, y - 15, 1);
        if (e.dotted) s += dot(e.x + 11, y - 2);
      }
      if (e.notes.some((n) => VOICES[n.voice].open)) s += `<circle class="nl" fill="none" stroke-width="1.5" cx="${e.x}" cy="${Y(9) - 11}" r="3"/>`;
      if (e.notes.some((n) => n.accent)) s += `<path class="nl" fill="none" stroke-width="1.7" d="M${e.x - 2} 2l9 3.6l-9 3.6"/>`;
      const st = hasStick && e.notes.find((n) => n.stick)?.stick;
      if (st) s += `<text class="st s${st}" x="${e.x}" y="${TOP + GAP * 4 + 27}">${st}</text>`;
    }
    // beams: join neighbours that have tails, or draw flags on lone notes
    for (let i = 0; i < ev.length;) {
      if (!ev[i].tails) { i++; continue; }
      let j = i;
      while (j + 1 < ev.length && ev[j + 1].tails) j++;
      if (i === j) for (let t = 0; t < ev[i].tails; t++) s += flag(ev[i].x + 5, BEAM + t * 7);
      else {
        s += L(ev[i].x + 4.3, BEAM + 1, ev[j].x + 5.7, BEAM + 1, 4);
        for (let m = i; m <= j; m++) {
          if (ev[m].tails < 2) continue;
          if (m < j && ev[m + 1].tails === 2) s += L(ev[m].x + 4.3, BEAM + 7.5, ev[m + 1].x + 5.7, BEAM + 7.5, 4);
          else if (!(m > i && ev[m - 1].tails === 2)) { const d = m > i ? -8 : 8; s += L(ev[m].x + 5, BEAM + 7.5, ev[m].x + 5 + d, BEAM + 7.5, 4); }
        }
      }
      i = j + 1;
    }
    if (trip && !compound) s += `<text class="tr" x="${(xOf(0) + xOf(2)) / 2 + 5}" y="${BEAM - 4}">3</text>`;
  });
  if (counts) {
    const y = H - 5;
    const names = compound ? null : grid === 4 ? ['', 'e', '&amp;', 'a'] : grid === 3 ? ['', '&amp;', 'a'] : grid === 2 ? ['', '&amp;'] : [''];
    for (let b = 0; b < bpb; b++) {
      if (compound) for (let k = 0; k < 3; k++) s += `<text class="ct${k ? '' : ' b'}" x="${X(b + k / 3)}" y="${y}">${b * 3 + k + 1}</text>`;
      else names.forEach((nm, k) => { s += `<text class="ct${k ? '' : ' b'}" x="${X(b + k / names.length)}" y="${y}">${nm || b + 1}</text>`; });
    }
  }
  const said = empty ? 'an empty bar' : [...new Set(notes.map((n) => VOICES[n.voice].name.toLowerCase()))].join(', ');
  return `<svg class="score-bar" viewBox="0 0 ${W} ${H}" role="img" aria-label="Drum notation: ${said}">${s}</svg>`;
}

export function barNotes(song, bar) {
  const a = bar * song.beatsPerBar;
  return song.notes.filter((n) => n.start >= a - 0.04 && n.start < a + song.beatsPerBar - 0.04).map((n) => ({ ...n, start: n.start - a }));
}

export function scoreHtml(song, opts = {}) {
  const bars = Math.min(opts.maxBars || 8, song.bars);
  let s = '';
  for (let i = 0; i < bars; i++) s += barSvg(barNotes(song, i), { bpb: song.beatsPerBar, compound: song.compound, first: i === 0, ...opts });
  return `<div class="score">${s}</div>`;
}
