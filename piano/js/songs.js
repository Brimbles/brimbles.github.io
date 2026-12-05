// Song text format, built-in (public-domain) songs, and custom song management.
//
// Text format (one note per token, separated by spaces; '|' bar lines are ignored):
//   C4        a note (letter, optional # or b, octave). Middle C is C4.
//   C4:2      a note lasting 2 beats. Durations are "sticky": the next note reuses it.
//   C4:1/2    fractions are fine (also 0.5, 1.5 ...)
//   C4@1      finger number 1–5 (shown on the falling note)
//   [C4 E4 G4]:2   a chord
//   R:1  or -     a rest
//
// A song file:
//   title: My Song
//   composer: Me
//   bpm: 90
//   time: 4            (beats per bar)
//   RH: C4 D4 E4 ...   (right hand – may span several RH: lines)
//   LH: C3:4 ...       (left hand)
import { nameToMidi, SCALES } from './theory.js';
import { loadCustomSongs, saveCustomSongs } from './store.js';

function parseDur(s) {
  if (s.includes('/')) {
    const [a, b] = s.split('/').map(Number);
    return a / b;
  }
  return Number(s);
}

export function parseTrack(text, hand) {
  const notes = [];
  let t = 0, dur = 1;
  const tokens = (text || '').match(/\[[^\]]*\](?::[\d./]+)?|[^\s|]+/g) || [];
  for (const tok of tokens) {
    const m = /^(.*?)(?::([\d./]+))?$/.exec(tok);
    let body = m[1];
    if (m[2]) {
      const d = parseDur(m[2]);
      if (!(d > 0)) throw new Error(`Bad duration in "${tok}"`);
      dur = d;
    }
    if (body === 'R' || body === '-' || body === 'r') { t += dur; continue; }
    const parts = body.startsWith('[') ? body.slice(1, -1).trim().split(/[\s,]+/) : [body];
    for (const p of parts) {
      const [n, f] = p.split('@');
      const midi = nameToMidi(n);
      if (midi == null) throw new Error(`Can't read note "${p}" (in "${tok}"). Use names like C4, F#3, Bb5.`);
      notes.push({ midi, start: t, dur, hand, finger: f ? +f : undefined });
    }
    t += dur;
  }
  return { notes, length: t };
}

export function parseSongText(text) {
  const def = { rh: '', lh: '' };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\/\/.*$/, '').trim(); // '//' starts a comment
    if (!line) continue;
    const m = /^(\w+)\s*:\s*(.*)$/.exec(line);
    if (!m) { def.rh += ' ' + line; continue; }
    const k = m[1].toLowerCase(), v = m[2];
    if (k === 'rh' || k === 'right') def.rh += ' ' + v;
    else if (k === 'lh' || k === 'left') def.lh += ' ' + v;
    else if (k === 'bpm' || k === 'tempo') def.bpm = +v;
    else if (k === 'time') def.beatsPerBar = +v.split('/')[0];
    else if (k === 'title' || k === 'composer') def[k] = v;
    else if (k === 'level') def.level = +v;
    else def.rh += ' ' + line; // probably a note line containing a colon (e.g. "C4:2")
  }
  if (!def.title) def.title = 'Untitled song';
  return compileSong(def);
}

// Turn a definition (text tracks or explicit notes) into a playable song.
export function compileSong(def) {
  let notes = def.notes ? def.notes.slice() : [];
  if (!def.notes) {
    const r = parseTrack(def.rh, 'R');
    const l = parseTrack(def.lh, 'L');
    notes = [...r.notes, ...l.notes];
  }
  if (!notes.length) throw new Error('This song has no notes.');
  notes.sort((a, b) => a.start - b.start || a.midi - b.midi);
  const totalBeats = Math.max(...notes.map((n) => n.start + n.dur));
  return {
    id: def.id || 'song-' + Math.random().toString(36).slice(2, 9),
    title: def.title || 'Untitled',
    composer: def.composer || '',
    level: def.level || 1,
    bpm: def.bpm || 90,
    beatsPerBar: def.beatsPerBar || 4,
    description: def.description || '',
    custom: !!def.custom,
    notes,
    totalBeats,
  };
}

// ---------------- Built-in songs (all public domain / traditional) ----------------
const BUILTIN = [
  {
    id: 'mary', title: 'Mary Had a Little Lamb', composer: 'Traditional', level: 1, bpm: 100, beatsPerBar: 4,
    rh: 'E4@3:1 D4@2 C4@1 D4@2 | E4@3 E4 E4:2 | D4@2:1 D4 D4:2 | E4@3:1 G4@5 G4:2 | E4@3:1 D4@2 C4@1 D4@2 | E4@3 E4 E4 E4 | D4@2 D4 E4@3 D4@2 | C4@1:4',
    lh: 'C3:4 | C3 | G2 | C3 | C3 | C3 | G2 | C3',
  },
  {
    id: 'twinkle', title: 'Twinkle Twinkle Little Star', composer: 'Traditional', level: 1, bpm: 100, beatsPerBar: 4,
    rh: 'C4@1:1 C4 G4@5 G4 | A4@5 A4 G4:2 | F4@4:1 F4 E4@3 E4 | D4@2 D4 C4@1:2 | G4@5:1 G4 F4@4 F4 | E4@3 E4 D4@2:2 | G4@5:1 G4 F4@4 F4 | E4@3 E4 D4@2:2 | C4@1:1 C4 G4@5 G4 | A4@5 A4 G4:2 | F4@4:1 F4 E4@3 E4 | D4@2 D4 C4@1:2',
    lh: 'C3:4 | F3:2 C3 | F3 C3 | G3 C3 | C3 F3 | C3 G3 | C3 F3 | C3 G3 | C3:4 | F3:2 C3 | F3 C3 | G3 C3',
  },
  {
    id: 'frere', title: 'Frère Jacques', composer: 'Traditional', level: 1, bpm: 100, beatsPerBar: 4,
    rh: 'C4@1:1 D4@2 E4@3 C4@1 | C4 D4 E4 C4 | E4@3 F4@4 G4@5:2 | E4@3:1 F4@4 G4@5:2 | G4@5:1/2 A4 G4 F4 E4@3:1 C4@1 | G4@5:1/2 A4 G4 F4 E4@3:1 C4@1 | C4@2 G3@1 C4@2:2 | C4@2:1 G3@1 C4@2:2',
    lh: 'C3:4 | C3 | C3 | C3 | C3:2 G2 | C3 G2 | C3:4 | C3',
  },
  {
    id: 'ode', title: 'Ode to Joy', composer: 'Ludwig van Beethoven', level: 2, bpm: 104, beatsPerBar: 4,
    rh: 'E4@3:1 E4 F4@4 G4@5 | G4 F4 E4@3 D4@2 | C4@1 C4 D4 E4 | E4@3:1.5 D4@2:0.5 D4:2 | E4@3:1 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | D4@2:1.5 C4@1:0.5 C4:2 | D4@2:1 D4 E4@3 C4@1 | D4@2 E4@3:0.5 F4@4 E4@3:1 C4@1 | D4@2 E4@3:0.5 F4@4 E4@3:1 D4@2 | C4@1 D4@2 G3@1:2 | E4@3:1 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | D4@2:1.5 C4@1:0.5 C4:2',
    lh: 'C3:4 | G2 | C3 | G2 | C3 | G2 | C3 | G2:2 C3 | G2:4 | G2:2 C3 | G2:4 | G2 | C3 | G2 | C3 | G2:2 C3',
  },
  {
    id: 'jingle', title: 'Jingle Bells (chorus)', composer: 'James Lord Pierpont', level: 2, bpm: 120, beatsPerBar: 4,
    rh: 'E4@3:1 E4 E4:2 | E4:1 E4 E4:2 | E4:1 G4@5 C4@1:1.5 D4@2:0.5 | E4@3:4 | F4@4:1 F4 F4:1.5 F4:0.5 | F4:1 E4@3 E4 E4:0.5 E4 | E4:1 D4@2 D4 E4@3 | D4@2:2 G4@5 | E4@3:1 E4 E4:2 | E4:1 E4 E4:2 | E4:1 G4@5 C4@1:1.5 D4@2:0.5 | E4@3:4 | F4@4:1 F4 F4:1.5 F4:0.5 | F4:1 E4@3 E4 E4:0.5 E4 | G4@5:1 G4 F4@4 D4@2 | C4@1:4',
    lh: 'C3:4 | C3 | C3 | C3 | F2 | C3 | G2 | G2 | C3 | C3 | C3 | C3 | F2 | C3 | G2 | C3',
  },
  {
    id: 'greensleeves', title: 'Greensleeves', composer: 'Traditional', level: 3, bpm: 110, beatsPerBar: 3,
    rh: 'A4@1:1 | C5@2:2 D5@3:1 | E5@4:1.5 F5@5:0.5 E5@4:1 | D5@3:2 B4@1:1 | G4@1:1.5 A4@2:0.5 B4@3:1 | C5@4:2 A4@2:1 | A4@2:1.5 G#4@1:0.5 A4@2:1 | B4@3:2 G#4@1:1 | E4@1:2 A4@1:1 | C5@2:2 D5@3:1 | E5@4:1.5 F5@5:0.5 E5@4:1 | D5@3:2 B4@1:1 | G4@1:1.5 A4@2:0.5 B4@3:1 | C5@4:1.5 B4@3:0.5 A4@2:1 | G#4@1:1.5 F#4:0.5 G#4@1:1 | A4@2:3',
    lh: 'R:1 | A2:3 | C3 | G2 | G2 | A2 | E2 | E2 | E2 | A2 | C3 | G2 | G2 | A2:1.5 E2 | E2:3 | A2',
  },
  {
    id: 'minuet', title: 'Minuet in G', composer: 'Christian Petzold (attr. J. S. Bach)', level: 3, bpm: 100, beatsPerBar: 3,
    rh: 'D5@5:1 G4@1:0.5 A4@2 B4@3 C5@4 | D5@5:1 G4@1 G4 | E5@3:1 C5@1:0.5 D5@2 E5@3 F#5@4 | G5@5:1 G4@1 G4 | C5@4:1 D5@5:0.5 C5@4 B4@3 A4@2 | B4@3:1 C5@4:0.5 B4@3 A4@2 G4@1 | F#4@2:1 G4@1:0.5 A4@2 B4@3 G4@1 | A4@2:3 | D5@5:1 G4@1:0.5 A4@2 B4@3 C5@4 | D5@5:1 G4@1 G4 | E5@3:1 C5@1:0.5 D5@2 E5@3 F#5@4 | G5@5:1 G4@1 G4 | C5@4:1 D5@5:0.5 C5@4 B4@3 A4@2 | B4@3:1 C5@4:0.5 B4@3 A4@2 G4@1 | A4@2:1 B4@3:0.5 A4@2 G4@1 F#4@2 | G4@1:3',
    lh: '[G3 B3 D4]:2 A3:1 | B3:3 | C4 | B3 | A3 | G3 | D4:1 B3 G3 | D4:1 D3:0.5 C4 B3 A3 | [G3 B3 D4]:2 A3:1 | B3:3 | C4 | B3 | A3 | G3 | C4:1 D4 D3 | G3:2 G2:1',
  },
  {
    id: 'furelise', title: 'Für Elise (opening)', composer: 'Ludwig van Beethoven', level: 4, bpm: 130, beatsPerBar: 3,
    description: 'One beat = an eighth note.',
    rh: 'E5@5:0.5 D#5@4 | E5@5 D#5@4 E5@5 B4@2 D5@4 C5@3 | A4@1:1 R:0.5 C4@1 E4@2 A4@3 | B4@4:1 R:0.5 E4@2 G#4@3 B4@4 | C5@5:1 R:0.5 E4@1 E5@5 D#5@4 | E5@5 D#5@4 E5@5 B4@2 D5@4 C5@3 | A4@1:1 R:0.5 C4@1 E4@2 A4@3 | B4@4:1 R:0.5 E4@2 C5@4 B4@3 | A4@2:3',
    lh: 'R:4 | A2@5:0.5 E3@2 A3@1 R:1.5 | E2@5:0.5 E3@2 G#3@1 R:1.5 | A2@5:0.5 E3@2 A3@1 R:1.5 | R:3 | A2@5:0.5 E3@2 A3@1 R:1.5 | E2@5:0.5 E3@2 G#3@1 R:1.5 | A2@5:0.5 E3@2 A3@1:2',
  },
];

export const builtinSongs = BUILTIN.map((d) => compileSong(d));

// ---------------- Exercises (used by lessons) ----------------
const FINGERING = {
  // one-octave fingering, ascending; descending reverses
  std: { R: [1, 2, 3, 1, 2, 3, 4, 5], L: [5, 4, 3, 2, 1, 3, 2, 1] },
  F: { R: [1, 2, 3, 4, 1, 2, 3, 4], L: [5, 4, 3, 2, 1, 3, 2, 1] },
};

// Build a one-octave scale up and down. hands: 'R' | 'L' | 'both'
export function scaleExercise({ id, title, tonic, type = 'major', hands = 'R', fingering = 'std', bpm = 80, octaveR = 4, octaveL = 3 }) {
  const iv = SCALES[type];
  const steps = [...iv, 12];
  const up = steps, down = steps.slice(0, -1).reverse();
  const seq = [...up, ...down];
  const notes = [];
  const fing = FINGERING[fingering];
  const add = (hand, oct) => {
    const base = (oct + 1) * 12 + tonic;
    seq.forEach((s, i) => {
      const fi = i < up.length ? i : up.length - 2 - (i - up.length);
      const finger = iv.length === 7 ? fing[hand][fi] : undefined;
      notes.push({ midi: base + s, start: i, dur: i === seq.length - 1 ? 2 : 1, hand, finger });
    });
  };
  if (hands === 'R' || hands === 'both') add('R', octaveR);
  if (hands === 'L' || hands === 'both') add('L', octaveL);
  return compileSong({ id, title, bpm, beatsPerBar: 4, notes });
}

// ---------------- Library ----------------
export function allSongs() {
  const custom = loadCustomSongs().map((d) => {
    try { return compileSong({ ...d, custom: true }); } catch { return null; }
  }).filter(Boolean);
  return [...builtinSongs, ...custom];
}

export function findSong(id) {
  return allSongs().find((s) => s.id === id);
}

export function addCustomSong(song) {
  const list = loadCustomSongs();
  const stored = {
    id: song.id, title: song.title, composer: song.composer, level: song.level, bpm: song.bpm,
    beatsPerBar: song.beatsPerBar, custom: true,
    // compact storage: [midi, start, dur, hand, finger]
    notes: song.notes.map((n) => ({ midi: n.midi, start: +n.start.toFixed(4), dur: +n.dur.toFixed(4), hand: n.hand, finger: n.finger })),
    source: song.source,
  };
  const i = list.findIndex((s) => s.id === song.id);
  if (i >= 0) list[i] = stored; else list.push(stored);
  saveCustomSongs(list);
}

export function deleteCustomSong(id) {
  saveCustomSongs(loadCustomSongs().filter((s) => s.id !== id));
}
