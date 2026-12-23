// Drum tab format, built-in grooves and songs, and custom song management.
//
//   title: My Groove
//   bpm: 90
//   time: 4            (beats per bar; 6/8 and 12/8 work too)
//   HH: |x-x-x-x-x-x-x-x-|
//   SN: |----o-------o---|
//   BD: |o-------o-------|
//
// Every bar between | signs is divided evenly, so 16 characters are sixteenths, 12 are triplets, 8 are eighths.
// See README.md for the marks, sections and backing tracks.
import { loadCustomSongs, saveCustomSongs } from './store.js';
import { isFoot } from './drums.js';

const ROWS = {
  HH: 'H', H: 'H', HF: 'P', CR: 'C', CC: 'C', C: 'C', RD: 'R', RC: 'R', R: 'R',
  SN: 'S', SD: 'S', S: 'S', T1: 'T1', HT: 'T1', T2: 'T2', MT: 'T2', LT: 'T2', FT: 'F', F: 'F', BD: 'K', KD: 'K', B: 'K', K: 'K',
  ST: 'stick',
};
const BAND = { BASS: 'bass', LEAD: 'lead', KEYS: 'keys', CHORDS: 'chords' };

// ---------------- backing notes: C4, C4:2, [C4 E4]:1/2, R:1 and chord names ----------------
const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const QUAL = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], 9: [0, 4, 10, 14] };
function noteMidi(s) {
  const m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(s);
  return m ? PC[m[1].toUpperCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (+m[3] + 1) * 12 : null;
}
function chordMidis(s) {
  const m = /^([A-G])([#b]?)(maj7|m7|m|7|9)?$/.exec(s);
  if (!m) return null;
  const root = PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return QUAL[m[3] || ''].map((i) => 55 + ((((root + i) - 55) % 12) + 12) % 12); // keep every chord close to middle C
}
function parseBand(text, kind) {
  const notes = [];
  let t = 0, dur = 1;
  for (const tok of text.match(/\[[^\]]*\](?::[\d./]+)?|[^\s|]+/g) || []) {
    const [, body, d] = /^(.*?)(?::([\d./]+))?$/.exec(tok);
    if (d) {
      const [a, b] = d.split('/').map(Number);
      dur = b ? a / b : a;
      if (!(dur > 0 && dur < 1000)) throw new Error(`Bad length in "${tok}"`);
    }
    if (!/^(R|r|-)$/.test(body)) {
      const midis = kind === 'chords' ? chordMidis(body) : (body.startsWith('[') ? body.slice(1, -1).trim().split(/[\s,]+/) : [body]).map(noteMidi);
      if (!midis || midis.includes(null)) throw new Error(`Can't read "${tok}". Use ${kind === 'chords' ? 'chord names like C, Am or G7' : 'notes like C4 or F#2'}.`);
      for (const midi of midis) notes.push({ midi, start: t, dur, inst: kind === 'chords' ? 'keys' : kind, vel: 0.8 });
    }
    t += dur;
  }
  return { notes, length: t };
}

// ---------------- drum rows ----------------
const splitBars = (row) => row.split('|').map((b) => b.replace(/\s/g, '')).filter(Boolean);

function hitFor(voice, ch, label) {
  if (ch === '-' || ch === '.') return null;
  const n = { voice, vel: 0.75, ghost: false, accent: false, flam: false };
  if (voice === 'H' && ch.toLowerCase() === 'o') { n.voice = 'O'; n.accent = ch === 'O'; }
  else if (ch === 'X' || ch === 'O') n.accent = true;
  else if (voice === 'S' && ch === 's') n.voice = 'X';
  else if (ch === 'g') n.ghost = true;
  else if (ch === 'f') n.flam = true;
  else if (ch !== 'x' && ch !== 'o') throw new Error(`Can't read "${ch}" in the ${label} row. Use x or o for a hit and - for a gap.`);
  n.vel = n.accent ? 1 : n.ghost ? 0.3 : 0.75;
  return n;
}

function compileSection(sec, bpb) {
  const rows = Object.entries(sec.rows).map(([label, text]) => ({ label, voice: ROWS[label], bars: splitBars(text) })).filter((r) => r.bars.length);
  const band = Object.entries(sec.band).map(([k, text]) => parseBand(text, BAND[k]));
  const bars = Math.max(1, ...rows.map((r) => r.bars.length), ...band.map((b) => Math.ceil(b.length / bpb - 0.01)));
  const notes = [], sticks = new Map();
  for (const r of rows) for (let b = 0; b < bars; b++) {
    const bar = r.bars[b % r.bars.length]; // short rows repeat to fill the section
    [...bar].forEach((ch, i) => {
      const start = (b + i / bar.length) * bpb;
      if (r.voice === 'stick') { if (/[RLB]/i.test(ch)) sticks.set(Math.round(start * 24), ch.toUpperCase()); return; }
      const n = hitFor(r.voice, ch, r.label);
      if (n) notes.push({ ...n, start });
    });
  }
  for (const n of notes) if (!isFoot(n.voice)) n.stick = sticks.get(Math.round(n.start * 24));
  return { bars, notes, backing: band.flatMap((b) => b.notes) };
}

export function parseSongText(text, extra = {}) {
  const def = { title: 'Untitled groove', bpm: 90, time: '4', level: 1 };
  const sections = new Map();
  let cur = null;
  const section = (name) => { cur = { rows: {}, band: {} }; sections.set(name, cur); };
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\/\/.*$/, '').trim();
    if (!line) continue;
    const head = /^\[([^\]]+)\]$/.exec(line);
    if (head) { section(head[1].trim().toLowerCase()); continue; }
    const m = /^(\w+)\s*(?::\s*(.*)|(\|.*))$/.exec(line);
    if (!m) throw new Error(`Can't read this line: "${line.slice(0, 40)}"`);
    const key = m[1], K = key.toUpperCase(), v = m[2] ?? m[3];
    if (ROWS[K] || BAND[K]) {
      if (!cur) section('main');
      const into = ROWS[K] ? cur.rows : cur.band;
      into[K] = (into[K] ? into[K] + ' | ' : '') + v;
    } else if (/^(title|by|bpm|tempo|time|level|play|about|kind)$/i.test(key)) def[key.toLowerCase().replace('tempo', 'bpm')] = v;
    else throw new Error(`"${key}" isn't a drum. Use HH, CR, RD, SN, T1, T2, FT, BD or HF.`);
  }
  const compound = /^(6|9|12)\/8$/.test(def.time);
  const beatsPerBar = compound ? parseInt(def.time) / 3 : parseInt(def.time);
  if (!(beatsPerBar >= 1 && beatsPerBar <= 12)) throw new Error('time should be 3, 4, 6/8 or similar.');
  const bpm = +def.bpm;
  if (!(bpm >= 20 && bpm <= 300)) throw new Error('bpm should be between 20 and 300.');

  const compiled = new Map([...sections].map(([k, s]) => [k, compileSection(s, beatsPerBar)]));
  const order = [];
  if (def.play) {
    for (const tok of def.play.trim().split(/[\s,]+/)) {
      const [name, n] = tok.toLowerCase().split('*');
      if (!compiled.has(name)) throw new Error(`play: there is no section called [${name}].`);
      for (let i = 0; i < Math.min(64, +n || 1); i++) order.push(name);
    }
  } else order.push(...compiled.keys());

  const notes = [], backing = [];
  let bar = 0;
  for (const name of order) {
    const s = compiled.get(name), at = bar * beatsPerBar;
    notes.push(...s.notes.map((n) => ({ ...n, start: n.start + at })));
    backing.push(...s.backing.map((n) => ({ ...n, start: n.start + at })));
    bar += s.bars;
  }
  return finishSong({ title: def.title, by: def.by, about: def.about, kind: def.kind, level: +def.level || 1, bpm, beatsPerBar, compound, notes, backing, bars: bar, text, ...extra });
}

// Sort, measure and check a song, whatever it was made from.
export function finishSong(s) {
  if (!s.notes.length) throw new Error('There are no drum hits yet.');
  s.notes.sort((a, b) => a.start - b.start);
  s.backing = (s.backing || []).sort((a, b) => a.start - b.start);
  const last = Math.max(s.notes[s.notes.length - 1].start, ...s.backing.slice(-50).map((n) => n.start));
  s.bars = s.bars || Math.floor(last / s.beatsPerBar + 0.01) + 1;
  s.totalBeats = s.bars * s.beatsPerBar;
  s.id = s.id || 'g-' + Math.random().toString(36).slice(2, 9);
  return s;
}

// ---------------- built-in library ----------------
const G = (id, title, bpm, level, about, rows, time = '4') => ({ id, kind: 'groove', text: `title: ${title}\nbpm: ${bpm}\nlevel: ${level}\ntime: ${time}\nabout: ${about}\nplay: main*4\n${rows}` });
const S = (id, text) => ({ id, kind: 'song', text });

const BUILTIN = [
  S('first-gig', `title: First Gig
by: OpenDrums
about: A gentle rock tune with one beat all the way through
bpm: 84
level: 1
play: verse*2 chorus end
[verse]
HH: |x-x-x-x-x-x-x-x-|
SN: |----o-------o---|
BD: |o-------o-------|
BASS: C2:1/2 C2 C2 C2 C2 C2 C2 C2 | G1 G1 G1 G1 G1 G1 G1 G1 | A1 A1 A1 A1 A1 A1 A1 A1 | F1 F1 F1 F1 F1 F1 F1 F1
CHORDS: C:4 G:4 Am:4 F:4
LEAD: E4:1 G4 C5:2 | B4:1 G4 D4:2 | C4:1 E4 A4:2 | G4:1 F4 E4 D4
[chorus]
CR: |x---------------|----------------|x---------------|----------------|
HH: |--x-x-x-x-x-x-x-|x-x-x-x-x-x-x-x-|--x-x-x-x-x-x-x-|x-x-x-x-x-x-x-x-|
SN: |----o-------o---|
BD: |o-------o-------|
BASS: F1:1/2 F1 F1 F1 F1 F1 F1 F1 | C2 C2 C2 C2 C2 C2 C2 C2 | F1 F1 F1 F1 F1 F1 F1 F1 | G1 G1 G1 G1 G1 G1 G1 G1
CHORDS: F:4 C:4 F:4 G:4
LEAD: A4:1.5 A4:1/2 C5:2 | G4:3 E4:1 | A4:1.5 A4:1/2 C5:1 A4 | G4:4
[end]
CR: |x---------------|
BD: |o---------------|
BASS: C2:4
CHORDS: C:4
LEAD: C5:4`),
  S('stomp-clap', `title: Stomp, Stomp, Clap
by: OpenDrums
about: The stadium beat made famous by We Will Rock You, with an original backing
bpm: 81
level: 1
play: beat*2 riff*2 lift riff beat end
[beat]
SN: |----O-------O---|----O-------O---|
BD: |o-o-----o-o-----|
[riff]
SN: |----O-------O---|
BD: |o-o-----o-o-----|
BASS: A1:1 R:2 G1:1/2 A1 | C2:1 R:2 B1:1/2 C2 | D2:1 R:2 C2:1/2 D2 | F1:1 R G1 R
CHORDS: Am:2 R | C R | Dm R | F:1 R G R
[lift]
CR: |x---------------|----------------|x---------------|----------------|
SN: |----O-------O---|
BD: |o-o-----o-o-----|
BASS: F1:1/2 F1 F1 F1 F1 F1 F1 F1 | G1 G1 G1 G1 G1 G1 G1 G1 | F1 F1 F1 F1 F1 F1 F1 F1 | E1 E1 E1 E1 E1 E1 E1 E1
CHORDS: F:4 G F E7
LEAD: C5:1.5 A4:1/2 F4:2 | D5:1.5 B4:1/2 G4:2 | C5:1 F5 E5 C5 | B4:2 G#4
[end]
CR: |x---------------|
BD: |o---------------|
BASS: A1:4
CHORDS: Am:4`),
  S('ode', `title: Ode to Joy (rock version)
by: Beethoven
about: The famous tune over a steady eighth-note beat, with a fill to end each phrase
bpm: 100
level: 2
play: a b c b end
[a]
CR: |x---------------|----------------|----------------|----------------|
HH: |--x-x-x-x-x-x-x-|x-x-x-x-x-x-x-x-|x-x-x-x-x-x-x-x-|x-x-x-x-x-x-x-x-|
SN: |----o-------o---|
BD: |o-------o-o-----|
LEAD: E4:1 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | E4:1.5 D4:1/2 D4:2
BASS: C2:4 G1:4 C2:4 G1:4
CHORDS: C:4 G:4 C:4 G:4
[b]
HH: |x-x-x-x-x-x-x-x-|x-x-x-x-x-x-x-x-|x-x-x-x-x-x-x-x-|x-x-x-x---------|
SN: |----o-------o---|----o-------o---|----o-------o---|----o---o-o-o-o-|
BD: |o-------o-o-----|o-------o-o-----|o-------o-o-----|o---------------|
LEAD: E4:1 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | D4:1.5 C4:1/2 C4:2
BASS: C2:4 G1:4 C2:4 G1:2 C2:2
CHORDS: C:4 G:4 C:4 G:2 C:2
[c]
RD: |x-x-x-x-x-x-x-x-|x-x-x-x-x-x-x-x-|x-x-x-x-x-x-x-x-|x-x-x-x---------|
SN: |----o-------o---|----o-------o---|----o-------o---|----o---o-o-----|
T1: |----------------|----------------|----------------|------------o-o-|
BD: |o-------o-o-----|o-------o-o-----|o-------o-o-----|o---------------|
LEAD: D4:1 D4 E4 C4 | D4 E4:1/2 F4 E4:1 C4 | D4 E4:1/2 F4 E4:1 D4 | C4 D4 G3:2
BASS: G1:2 C2 | G1 C2 | G1 E2 | A1 G1
CHORDS: G:2 C | G C | G E | Am G
[end]
CR: |x---------------|
BD: |o---------------|
LEAD: C4:4
BASS: C2:4
CHORDS: C:4`),
  S('grace', `title: Amazing Grace
by: Traditional
about: A slow waltz. Count 1 2 3 and leave plenty of room
bpm: 84
time: 3
level: 2
play: intro main
[intro]
RD: |x-x-x-|
SN: |--s-s-|
BD: |o-----|
LEAD: R:2 D4:1
[main]
RD: |x-x-x-|
SN: |--s-s-|--s-s-|--s-s-|--s-sg|
BD: |o-----|
LEAD: G4:2 B4:1/2 G4 | B4:2 A4:1 | G4:2 E4:1 | D4:2 D4:1 | G4:2 B4:1/2 G4 | B4:2 A4:1 | D5:3 | D5:2 B4:1 | D5:1.5 B4:1/2 D5 B4 | G4:2 D4:1 | E4:1.5 G4:1/2 G4 E4 | D4:2 D4:1 | G4:2 B4:1/2 G4 | B4:2 A4:1 | G4:3 | G4:3
BASS: G1:3 G1 C2 G1 G1 E2 D2 D2 G1 G1 C2 G1 E2 D2 G1 G1
CHORDS: G:3 G C G G Em D D G G C G Em D G G`),
  S('saints', `title: When the Saints Go Marching In
by: Traditional
about: Swing. Ride cymbal pattern with the hi-hat foot on 2 and 4
bpm: 132
level: 3
play: main*2
[main]
RD: |x--x-xx--x-x|
HF: |---x-----x--|
SN: |------------|------------|------------|------------|------------|------------|------------|---------o-o|------------|------------|------------|------------|------------|------------|------------|---o-oo-o---|
BD: |o-----o-----|
LEAD: R:1 C4 E4 F4 | G4:4 | R:1 C4 E4 F4 | G4:4 | R:1 C4 E4 F4 | G4:2 E4 | C4 E4 | D4:4 | R:1 E4 E4 D4 | C4:3 C4:1 | E4:2 G4:1 G4 | F4:4 | R:2 E4:1 F4 | G4:2 E4 | C4 D4 | C4:4
BASS: C2:1 E2 G2 E2 | C2 E2 G2 E2 | C2 E2 G2 E2 | C2 E2 G2 E2 | C2 E2 G2 E2 | C2 E2 G2 E2 | A1 C2 E2 C2 | G1 B1 D2 B1 | G1 B1 D2 B1 | C2 E2 G2 E2 | C2 E2 G2 A#2 | F2 A2 C3 A2 | F2 A2 G#2 F2 | C2 E2 G2 E2 | G1 B1 D2 B1 | C2 E2 G1 G1
CHORDS: C:4 C C C C C C G7 G7 C C7 F F C G7 C`),
  S('blues', `title: Twelve-Bar Blues
by: OpenDrums
about: A shuffle in A with a turnaround fill
bpm: 96
level: 3
play: main*2 end
[main]
CR: |x-----------|------------|------------|------------|------------|------------|------------|------------|------------|------------|------------|------------|
HH: |--xx-xx-xx-x|x-xx-xx-xx-x|x-xx-xx-xx-x|x-xx-xx-xx-x|x-xx-xx-xx-x|x-xx-xx-xx-x|x-xx-xx-xx-x|x-xx-xx-xx-x|x-xx-xx-xx-x|x-xx-xx-xx-x|x-xx-xx-xx-x|x-xx-x------|
SN: |---o-----o--|---o-----o--|---o-----o--|---o-----o--|---o-----o--|---o-----o--|---o-----o--|---o-----o--|---o-----o--|---o-----o--|---o-----o--|---o--ooo---|
T1: |------------|------------|------------|------------|------------|------------|------------|------------|------------|------------|------------|---------oo-|
FT: |------------|------------|------------|------------|------------|------------|------------|------------|------------|------------|------------|-----------o|
BD: |o-----o--o--|
BASS: A1:1 C#2 E2 F#2 | G2 F#2 E2 C#2 | A1 C#2 E2 F#2 | G2 F#2 E2 C#2 | D2 F#2 A2 B2 | C3 B2 A2 F#2 | A1 C#2 E2 F#2 | G2 F#2 E2 C#2 | E2 G#2 B2 G#2 | D2 F#2 A2 F#2 | A1 C#2 D2 D#2 | E2 B1 E2 E2
CHORDS: A7:4 A7 A7 A7 D7 D7 A7 A7 E7 D7 A7 E7
[end]
CR: |x-----------|
BD: |o-----------|
BASS: A1:4
CHORDS: A7:4`),
  S('mirrorball', `title: Mirrorball
by: OpenDrums
about: Four-on-the-floor disco with open hi-hats between the beats
bpm: 116
level: 3
play: a*2 b a
[a]
HH: |x-o-x-o-x-o-x-o-|
SN: |----o-------o---|----o-------o---|----o-------o---|----o-------o-oo|
BD: |o---o---o---o---|
BASS: A1:1/2 A2 A1 A2 A1 A2 A1 A2 | F1 F2 F1 F2 F1 F2 F1 F2 | C2 C3 C2 C3 C2 C3 C2 C3 | G1 G2 G1 G2 G1 G2 G1 G2
CHORDS: R:1/2 Am R Am R Am R Am | R F R F R F R F | R C R C R C R C | R G R G R G R G
LEAD: E5:1.5 D5:1/2 C5:2 | A4:1.5 C5:1/2 A4:2 | G4:1.5 C5:1/2 E5:1 D5 | D5:2 B4
[b]
CR: |x---------------|----------------|x---------------|----------------|
HH: |--o-x-o-x-o-x-o-|x-o-x-o-x-o-x-o-|--o-x-o-x-o-x-o-|x-o-x-o---------|
SN: |----o-------o---|----o-------o---|----o-------o---|----o---oooo----|
T1: |----------------|----------------|----------------|------------oo--|
FT: |----------------|----------------|----------------|--------------oo|
BD: |o---o---o---o---|
BASS: D2:1/2 D3 D2 D3 D2 D3 D2 D3 | A1 A2 A1 A2 A1 A2 A1 A2 | F1 F2 F1 F2 F1 F2 F1 F2 | E2 E3 E2 E3 E2 E3 E2 E3
CHORDS: Dm:4 Am:4 F:4 E7:4`),
  S('funk-kitchen', `title: Funk Kitchen
by: OpenDrums
about: Sixteenth-note kick and quiet ghost notes on the snare
bpm: 92
level: 4
play: a*3 b
[a]
HH: |x-x-x-x-x-x-x-x-|x-x-x-x-x-x-x-o-|
SN: |----o--g-g--o---|----o--g-g--o---|
BD: |o--o------oo----|o--o------o-----|
BASS: E1:3/4 E1:3/4 R:1 E2:1/4 R:1/4 D2:1/2 E1:1/2 | E1:3/4 E1:3/4 R:1 G1:1/2 G#1 A1
CHORDS: R:1.5 E9:1/4 R:1.25 E9:1/4 R:3/4 | R:1.5 E9:1/4 R:2.25
[b]
CR: |x---------------|----------------|x---------------|----------------|
HH: |--x-x-x-x-x-x-x-|x-x-x-x-x-x-x-o-|--x-x-x-x-x-x-x-|x-x-x-x---------|
SN: |----o--g-g--o---|----o--g-g--o---|----o--g-g--o---|----o---oo-oo---|
T1: |----------------|----------------|----------------|-------------o--|
FT: |----------------|----------------|----------------|--------------oo|
BD: |o--o------oo----|o--o------o-----|o--o------oo----|o--o------------|
BASS: A1:3/4 A1:3/4 R:1 A2:1/4 R:1/4 G2:1/2 A1 | A1:3/4 A1:3/4 R:1 A1:1/2 G1 F#1 | E1:3/4 E1:3/4 R:1 E2:1/4 R:1/4 D2:1/2 E1 | E1:4
CHORDS: A9:4 A9:4 E9:4 E9:4`),
  G('basic-rock', 'The money beat', 90, 1, 'The beat behind thousands of rock and pop songs', 'HH: |x-x-x-x-x-x-x-x-|\nSN: |----o-------o---|\nBD: |o-------o-------|'),
  G('rock-push', 'Rock with a double kick', 96, 2, 'Two kicks in a row before beat 4', 'HH: |x-x-x-x-x-x-x-x-|\nSN: |----o-------o---|\nBD: |o-------o-o-----|'),
  G('disco', 'Four on the floor', 116, 2, 'Kick on every beat, open hi-hat in between', 'HH: |x-o-x-o-x-o-x-o-|\nSN: |----o-------o---|\nBD: |o---o---o---o---|'),
  G('half-time', 'Half-time', 80, 2, 'One big snare on beat 3 makes it feel half as fast', 'HH: |x-x-x-x-x-x-x-x-|\nSN: |--------o-------|\nBD: |o-----o---o-----|'),
  G('motown', 'Soul stomp', 126, 2, 'Snare on all four beats', 'HH: |x-x-x-x-x-x-x-x-|\nSN: |o---o---o---o---|\nBD: |o-------o-o-----|'),
  G('sixteen-hats', 'Two-handed sixteenths', 84, 3, 'Right and left hands share the hi-hat', 'HH: |xxxx-xxxxxxx-xxx|\nSN: |----o-------o---|\nBD: |o-------o-o-----|\nST: |RLRLRLRLRLRLRLRL|'),
  G('shuffle', 'Blues shuffle', 100, 3, 'Long-short, long-short: the first and last of each triplet', 'HH: |x-xx-xx-xx-x|\nSN: |---o-----o--|\nBD: |o-----o-----|'),
  G('waltz', 'Waltz', 110, 2, 'Three beats in a bar', 'RD: |x-x-x-|\nSN: |--o-o-|\nBD: |o-----|', '3'),
  G('six-eight', 'Slow 6/8 ballad', 54, 2, 'Count to six, with the snare on 4', 'HH: |xxxxxx|\nSN: |---o--|\nBD: |o----o|', '6/8'),
  G('swing', 'Jazz ride pattern', 130, 3, 'Ding, ding-a-ding, with the hi-hat foot on 2 and 4', 'RD: |x--x-xx--x-x|\nHF: |---x-----x--|'),
  G('one-drop', 'Reggae one drop', 74, 3, 'Beat 1 stays empty. Kick and cross-stick land together on 3', 'HH: |x-x-x-x-x-x-x-x-|\nSN: |--------s-------|\nBD: |--------o-------|'),
  G('bossa', 'Bossa nova', 120, 4, 'A cross-stick pattern two bars long over a steady kick', 'HH: |x-x-x-x-x-x-x-x-|\nSN: |s-----s-----s---|----s-----s-----|\nBD: |o-----o-o-----o-|'),
  G('funk', 'Ghost-note funk', 90, 4, 'Quiet snare taps fill the gaps', 'HH: |x-x-x-x-x-x-x-x-|\nSN: |----o--g-g--o--g|\nBD: |o-o-------oo----|'),
  G('train', 'Train beat', 104, 4, 'Sixteenths on the snare with accents, like a steam train', 'SN: |ooOoooOoooOoooOo|\nBD: |o---o---o---o---|\nST: |RLRLRLRLRLRLRLRL|'),
];

export const builtinSongs = BUILTIN.map(({ id, kind, text }) => ({ ...parseSongText(text, { id }), kind }));

export function allSongs() {
  const custom = loadCustomSongs().map((d) => {
    try { return { ...(d.text ? parseSongText(d.text, { id: d.id }) : finishSong(structuredClone(d))), custom: true, kind: 'mine' }; } catch { return null; }
  }).filter(Boolean);
  return [...builtinSongs, ...custom];
}
export const findSong = (id) => allSongs().find((s) => s.id === id);

export function addCustomSong(song) {
  const list = loadCustomSongs();
  const r = (x) => +x.toFixed(4);
  const stored = song.text ? { id: song.id, text: song.text } : {
    id: song.id, title: song.title, level: song.level, bpm: song.bpm, beatsPerBar: song.beatsPerBar, bars: song.bars,
    notes: song.notes.map((n) => ({ ...n, start: r(n.start), vel: r(n.vel) })),
    backing: song.backing.map((n) => ({ ...n, start: r(n.start), dur: r(n.dur), vel: r(n.vel) })),
  };
  const i = list.findIndex((s) => s.id === song.id);
  if (i >= 0) list[i] = stored; else list.push(stored);
  saveCustomSongs(list);
}
export function deleteCustomSong(id) { saveCustomSongs(loadCustomSongs().filter((s) => s.id !== id)); }
