// Music theory helpers: note names, intervals, scales, chords, keys.

export const SHARP_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const FLAT_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

export const isBlack = (m) => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
export const pc = (m) => ((m % 12) + 12) % 12;
export const octaveOf = (m) => Math.floor(m / 12) - 1;
export const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);
export const freqToMidi = (f) => 69 + 12 * Math.log2(f / 440);

export function pcName(p, preferFlat = false) {
  return (preferFlat ? FLAT_NAMES : SHARP_NAMES)[pc(p)];
}
export function pcNameBoth(p) {
  const s = SHARP_NAMES[pc(p)], f = FLAT_NAMES[pc(p)];
  return s === f ? s : `${s} / ${f}`;
}
export function midiToName(m, preferFlat = false) {
  return pcName(m, preferFlat) + octaveOf(m);
}

// "C4", "F#3", "Bb2", "C-1" -> midi number. Returns null if invalid.
export function nameToMidi(s) {
  const r = /^([A-Ga-g])(##|bb|#|b|♯|♭)?(-?\d)$/.exec(s.trim());
  if (!r) return null;
  let p = LETTER_PC[r[1].toUpperCase()];
  const acc = r[2] || '';
  if (acc === '#' || acc === '♯') p += 1;
  else if (acc === 'b' || acc === '♭') p -= 1;
  else if (acc === '##') p += 2;
  else if (acc === 'bb') p -= 2;
  return (parseInt(r[3], 10) + 1) * 12 + p;
}

// Spelled note for staff rendering: {letter, octave, acc} where acc in -1,0,1
export function spell(m, preferFlat = false) {
  const p = pc(m);
  let oct = octaveOf(m);
  const name = pcName(p, preferFlat);
  const letter = name[0];
  const acc = name.includes('♯') ? 1 : name.includes('♭') ? -1 : 0;
  return { letter, octave: oct, acc };
}
// Diatonic step number used for staff placement (C0 = 0, D0 = 1, ...)
export function diatonicStep({ letter, octave }) {
  return LETTERS.indexOf(letter) + 7 * octave;
}

export const INTERVALS = [
  { semi: 0, name: 'Unison', short: 'P1' },
  { semi: 1, name: 'Minor 2nd', short: 'm2' },
  { semi: 2, name: 'Major 2nd', short: 'M2' },
  { semi: 3, name: 'Minor 3rd', short: 'm3' },
  { semi: 4, name: 'Major 3rd', short: 'M3' },
  { semi: 5, name: 'Perfect 4th', short: 'P4' },
  { semi: 6, name: 'Tritone', short: 'TT' },
  { semi: 7, name: 'Perfect 5th', short: 'P5' },
  { semi: 8, name: 'Minor 6th', short: 'm6' },
  { semi: 9, name: 'Major 6th', short: 'M6' },
  { semi: 10, name: 'Minor 7th', short: 'm7' },
  { semi: 11, name: 'Major 7th', short: 'M7' },
  { semi: 12, name: 'Octave', short: 'P8' },
];
export const intervalName = (semi) => INTERVALS[semi]?.name ?? `${semi} semitones`;

export const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  naturalMinor: [0, 2, 3, 5, 7, 8, 10],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
  melodicMinor: [0, 2, 3, 5, 7, 9, 11],
  majorPentatonic: [0, 2, 4, 7, 9],
  minorPentatonic: [0, 3, 5, 7, 10],
  blues: [0, 3, 5, 6, 7, 10],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};

export const CHORDS = {
  major: { iv: [0, 4, 7], sym: '', name: 'major' },
  minor: { iv: [0, 3, 7], sym: 'm', name: 'minor' },
  dim: { iv: [0, 3, 6], sym: '°', name: 'diminished' },
  aug: { iv: [0, 4, 8], sym: '+', name: 'augmented' },
  sus2: { iv: [0, 2, 7], sym: 'sus2', name: 'suspended 2nd' },
  sus4: { iv: [0, 5, 7], sym: 'sus4', name: 'suspended 4th' },
  maj7: { iv: [0, 4, 7, 11], sym: 'maj7', name: 'major 7th' },
  dom7: { iv: [0, 4, 7, 10], sym: '7', name: 'dominant 7th' },
  min7: { iv: [0, 3, 7, 10], sym: 'm7', name: 'minor 7th' },
  m7b5: { iv: [0, 3, 6, 10], sym: 'm7♭5', name: 'half-diminished' },
  dim7: { iv: [0, 3, 6, 9], sym: '°7', name: 'diminished 7th' },
};

// Keys: number of sharps (+) or flats (-), whether to spell with flats.
export const MAJOR_KEYS = [
  { tonic: 0, name: 'C', acc: 0 },
  { tonic: 7, name: 'G', acc: 1 },
  { tonic: 2, name: 'D', acc: 2 },
  { tonic: 9, name: 'A', acc: 3 },
  { tonic: 4, name: 'E', acc: 4 },
  { tonic: 11, name: 'B', acc: 5 },
  { tonic: 6, name: 'F♯', acc: 6 },
  { tonic: 5, name: 'F', acc: -1 },
  { tonic: 10, name: 'B♭', acc: -2 },
  { tonic: 3, name: 'E♭', acc: -3 },
  { tonic: 8, name: 'A♭', acc: -4 },
  { tonic: 1, name: 'D♭', acc: -5 },
  { tonic: 6, name: 'G♭', acc: -6 },
];
export const ORDER_OF_SHARPS = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
export const ORDER_OF_FLATS = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];
export const accText = (n) => (n === 0 ? 'no sharps or flats' : n > 0 ? `${n} sharp${n > 1 ? 's' : ''}` : `${-n} flat${n < -1 ? 's' : ''}`);

// Identify a chord from a set of midi notes. Returns e.g. "C major" / "Am7 (1st inversion)" or null.
export function identifyChord(midis) {
  const notes = [...new Set(midis)].sort((a, b) => a - b);
  if (notes.length < 2) return null;
  const pcs = [...new Set(notes.map(pc))];
  if (pcs.length === 2) {
    const span = notes[notes.length - 1] - notes[0];
    const semi = span <= 12 ? span : pc(span);
    return { symbol: intervalName(semi), name: 'interval', inversion: '' };
  }
  const bass = pc(notes[0]);
  for (const root of pcs) {
    const rel = pcs.map((p) => pc(p - root)).sort((a, b) => a - b);
    for (const [key, ch] of Object.entries(CHORDS)) {
      if (ch.iv.length === rel.length && ch.iv.every((v, i) => v === rel[i])) {
        const preferFlat = [1, 3, 5, 8, 10].includes(root);
        const rootName = pcName(root, preferFlat);
        let inv = '';
        if (bass !== root) {
          const idx = ch.iv.indexOf(pc(bass - root));
          inv = idx === 1 ? '1st inversion' : idx === 2 ? '2nd inversion' : idx === 3 ? '3rd inversion' : '';
        }
        return { symbol: rootName + ch.sym, name: `${rootName} ${ch.name}`, inversion: inv };
      }
    }
  }
  return null;
}

export const shuffle = (arr) => {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
