// The free curriculum. Each lesson is a list of steps: text, play (falling-notes exercise) or quiz.
import {
  pc, pcName, pcNameBoth, spell, diatonicStep, nameToMidi, INTERVALS, SCALES, CHORDS, MAJOR_KEYS,
  ORDER_OF_SHARPS, ORDER_OF_FLATS, accText, shuffle, pick, midiToName,
} from './theory.js';
import { compileSong, scaleExercise } from './songs.js';
import { ear } from './quiz.js';
import { staffSvg } from './ui.js';

const WHITE_PCS = [0, 2, 4, 5, 7, 9, 11];
const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const ex = (id, title, rh, lh = '', bpm = 80, beatsPerBar = 4) => () => compileSong({ id, title, rh, lh, bpm, beatsPerBar });

// ---------- question generators ----------
const findPc = (pool, { names = 'sharp' } = {}) => () => {
  const p = pick(pool);
  const label = names === 'both' ? pcNameBoth(p) : pcName(p, names === 'flat');
  return { kind: 'pc', pc: p, key: p, prompt: `Find any <b class="hl">${label}</b> on the keyboard`, answerText: label };
};

const readNote = ({ clef, lo, hi, accidentals = false }) => () => {
  let m;
  do { m = randInt(nameToMidi(lo), nameToMidi(hi)); } while (!accidentals && ![0, 2, 4, 5, 7, 9, 11].includes(pc(m)));
  const flat = Math.random() < 0.5;
  const sp = spell(m, flat);
  return {
    kind: 'note', midi: m, key: m,
    prompt: 'Play this note',
    staff: { clef, notes: [{ step: diatonicStep(sp), acc: sp.acc }] },
    answerText: midiToName(m, flat),
    okText: `Yes – that's ${midiToName(m, flat)}.`,
  };
};

const intervalQ = (semis, { root = [55, 67] } = {}) => () => {
  const s = pick(semis);
  const r = randInt(root[0], root[1]);
  const iv = INTERVALS[s];
  return {
    kind: 'note', midi: r + s, anyOctave: false, key: `${r}-${s}`, given: [r],
    prompt: `Play a <b class="hl">${iv.name}</b> above <b>${pcNameBoth(r)}</b> <span class="muted">(the blue key)</span>`,
    audio: () => ear.interval(r, r + s),
    answerText: pcNameBoth(r + s),
    explain: `${pcNameBoth(r)} → ${pcNameBoth(r + s)} is ${s} half step${s === 1 ? '' : 's'}.`,
  };
};

const earInterval = (semis) => () => {
  const s = pick(semis);
  const r = randInt(52, 67);
  const options = shuffle(semis).slice(0, 4);
  if (!options.includes(s)) options[0] = s;
  const opts = shuffle(options);
  return {
    kind: 'mc', key: `${r}-${s}`,
    prompt: 'Listen. Which interval is this?',
    audio: () => ear.interval(r, r + s),
    options: opts.map((x) => INTERVALS[x].name),
    answer: opts.indexOf(s),
  };
};

const chordQ = (types, { roots = WHITE_PCS } = {}) => () => {
  const type = pick(types);
  const ch = CHORDS[type];
  const rp = pick(roots);
  // flats for black-key roots, F major, and minor chords whose third is a flat (Cm, Dm, Fm, Gm)
  const flat = [1, 3, 8, 10].includes(rp) || rp === 5 || (type === 'minor' && [0, 2, 7].includes(rp));
  const rootMidi = 60 + rp;
  const midis = ch.iv.map((i) => rootMidi + i);
  const rootName = pcName(rp, [1, 3, 8, 10].includes(rp));
  const name = rootName + ch.sym;
  return {
    kind: 'set', pcs: midis.map(pc), answerMidis: midis, key: name,
    prompt: `Play a <b class="hl">${rootName} ${ch.name}</b> chord <span class="muted">(${name})</span>`,
    answerText: midis.map((m) => pcName(m, flat)).join(' – '),
    okText: `${name}: ${midis.map((m) => pcName(m, flat)).join(' – ')}`,
  };
};

const earChord = (types) => () => {
  const type = pick(types);
  const r = randInt(52, 64);
  const opts = shuffle(types);
  return {
    kind: 'mc', key: `${r}${type}`,
    prompt: 'Listen. Is this chord major or minor?',
    audio: () => ear.chord(CHORDS[type].iv.map((i) => r + i), Math.random() < 0.5 ? 0 : 0.18),
    options: opts.map((t) => CHORDS[t].name[0].toUpperCase() + CHORDS[t].name.slice(1)),
    answer: opts.indexOf(type),
  };
};

const scaleSeq = (keys) => () => {
  const k = pick(keys);
  const flat = k.acc < 0;
  const seq = [...SCALES.major, 12].map((i) => pc(k.tonic + i));
  const base = 60 + k.tonic - (k.tonic > 7 ? 12 : 0);
  return {
    kind: 'seq', seq, key: k.name,
    prompt: `Play the <b class="hl">${k.name} major</b> scale, going up <span class="muted">(${accText(k.acc)})</span>`,
    answerMidis: [...SCALES.major, 12].map((i) => base + i),
    answerText: seq.map((p) => pcName(p, flat)).join(' '),
    okText: `${k.name} major: ${seq.map((p) => pcName(p, flat)).join(' ')}`,
  };
};

const keySigQ = () => () => {
  const k = pick(MAJOR_KEYS.slice(0, 12));
  if (Math.random() < 0.5) {
    const correct = accText(k.acc);
    const pool = shuffle(MAJOR_KEYS.filter((x) => x.acc !== k.acc)).slice(0, 3).map((x) => accText(x.acc));
    const opts = shuffle([correct, ...pool]);
    const list = k.acc > 0 ? ORDER_OF_SHARPS.slice(0, k.acc).map((x) => x + '♯') : ORDER_OF_FLATS.slice(0, -k.acc).map((x) => x + '♭');
    return { kind: 'mc', key: k.name + 'a', prompt: `How many sharps or flats are in <b class="hl">${k.name} major</b>?`, options: opts, answer: opts.indexOf(correct), explain: list.length ? `${k.name} major: ${list.join(' ')}` : '' };
  }
  const opts = shuffle([k, ...shuffle(MAJOR_KEYS.filter((x) => x.acc !== k.acc && x.name !== k.name)).slice(0, 3)]);
  return { kind: 'mc', key: k.name + 'b', prompt: `Which major key has <b class="hl">${accText(k.acc)}</b>?`, options: opts.map((x) => x.name + ' major'), answer: opts.indexOf(k) };
};

const fixedMc = (qs) => (i) => {
  const q = qs[i % qs.length];
  const opts = shuffle(q.options.map((o, j) => ({ o, j })));
  return { kind: 'mc', key: q.q, prompt: q.q, visual: q.visual || '', options: opts.map((x) => x.o), answer: opts.findIndex((x) => x.j === 0), explain: q.explain };
};

const diatonicQ = () => () => {
  const romans = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'];
  const d = randInt(0, 6);
  const scale = SCALES.major;
  const pcs = [0, 2, 4].map((k) => scale[(d + k) % 7]);
  const names = pcs.map((p) => pcName(p));
  const quality = d === 6 ? 'diminished' : [1, 2, 5].includes(d) ? 'minor' : 'major';
  return {
    kind: 'set', pcs, key: d, answerMidis: pcs.map((p, i) => 60 + p + (i && p < pcs[0] ? 12 : 0)),
    prompt: `In C major, play the <b class="hl">${romans[d]}</b> chord`,
    answerText: names.join(' – '),
    okText: `${romans[d]} = ${names.join(' – ')} (${pcName(scale[d])} ${quality})`,
  };
};

// ---------- small inline illustrations ----------
const staffRow = (clef, names) => `<div class="staff-row">${names.map((n) => {
  const m = nameToMidi(n); const sp = spell(m);
  return `<figure>${staffSvg({ clef, notes: [{ step: diatonicStep(sp), acc: sp.acc }], width: 130 })}<figcaption>${n}</figcaption></figure>`;
}).join('')}</div>`;

// ---------- curriculum ----------
export const UNITS = [
  {
    id: 'u1', title: 'First Steps', icon: '🌱',
    lessons: [
      {
        id: 'keyboard', title: 'Meet the keyboard', mins: 4,
        steps: [
          { type: 'text', html: `
            <h2>Find your way around</h2>
            <p>The piano keyboard repeats the same pattern of <b>12 keys</b> over and over: 7 white keys and 5 black keys.</p>
            <p>The black keys come in <b>groups of two and three</b>. That's your map! The white key just to the <b>left of every group of two black keys</b> is called <b class="hl">C</b>.</p>
            <div class="mini-kbd" data-lo="48" data-hi="71" data-mark="48,60"></div>
            <p>The C nearest the middle of your piano is called <b>Middle C</b> (or <b>C4</b>). It's your home base.</p>` },
          { type: 'quiz', title: 'Find the Cs', count: 5, gen: findPc([0]), range: [36, 84] },
          { type: 'text', html: `
            <h2>Other landmarks</h2>
            <p>The white key to the left of each group of <b>three</b> black keys is <b class="hl">F</b>.</p>
            <p>Between the two black keys sits <b class="hl">D</b>. These three – C, D and F – make it easy to find everything else.</p>
            <div class="mini-kbd" data-lo="48" data-hi="71" data-mark="50,53,62,65"></div>` },
          { type: 'quiz', title: 'C, D or F?', count: 6, gen: findPc([0, 2, 5]), range: [48, 84] },
        ],
      },
      {
        id: 'alphabet', title: 'The musical alphabet', mins: 4,
        steps: [
          { type: 'text', html: `
            <h2>Just seven letters</h2>
            <p>White keys are named with the first seven letters of the alphabet: <b>A B C D E F G</b>. After G, it starts again at A.</p>
            <p>Going <b>right</b> moves <b>up</b> the alphabet (higher sounds). Going <b>left</b> moves down (lower sounds).</p>
            <div class="mini-kbd" data-lo="60" data-hi="71" data-labels="all"></div>
            <p>Use C, D and F as landmarks: E is right after D, G is right after F, and so on.</p>` },
          { type: 'quiz', title: 'Name that key', count: 10, gen: findPc(WHITE_PCS), range: [48, 84] },
        ],
      },
      {
        id: 'fingers', title: 'Finger numbers & right hand', mins: 5,
        steps: [
          { type: 'text', html: `
            <h2>Your fingers have numbers</h2>
            <p>In piano music, fingers are numbered <b>1 to 5</b> on both hands: your <b>thumb is 1</b>, index finger 2, middle 3, ring 4 and little finger 5.</p>
            <p>Place your <b>right thumb on Middle C</b> and let each finger rest on the next white key: C D E F G. This is the <b>C position</b>.</p>
            <p>Keep your hand relaxed and curved, as if holding a small ball. The numbers on the falling notes tell you which finger to use.</p>
            <p class="tip">In <b>Wait mode</b> the music stops until you play the right key, so take your time.</p>` },
          { type: 'play', song: ex('ex-rh5', 'Right hand: C position', 'C4@1:1 D4@2 E4@3 F4@4 | G4@5:2 F4@4:1 E4@3 | D4@2 C4@1:3 | E4@3:1 D4@2 E4@3 F4@4 | G4@5 E4@3 C4@1:2', '', 70) },
          { type: 'play', song: ex('ex-rh5b', 'Right hand: skipping', 'C4@1:1 E4@3 D4@2 F4@4 | E4@3 G4@5 F4@4 D4@2 | C4@1 E4@3 G4@5:2 | G4@5:1 E4@3 C4@1:2', '', 70) },
        ],
      },
      {
        id: 'lefthand', title: 'Left hand C position', mins: 5,
        steps: [
          { type: 'text', html: `
            <h2>Now the left hand</h2>
            <p>Put your <b>left little finger (5)</b> on the C <b>below</b> Middle C (C3). Your fingers fall on C D E F G, and your <b>thumb (1) lands on G</b>.</p>
            <p>Notice the numbers go the other way: on the left hand, 5 is the lowest note.</p>` },
          { type: 'play', song: ex('ex-lh5', 'Left hand: C position', '', 'C3@5:1 D3@4 E3@3 F3@2 | G3@1:2 F3@2:1 E3@3 | D3@4 C3@5:3 | G3@1:1 F3@2 E3@3 D3@4 | C3@5:4', 70) },
          { type: 'text', html: `<h2>Both hands</h2><p>Now try a tune where the hands take turns. Use <b>RH</b>/<b>LH</b> buttons in the top bar to practise one hand while the app plays the other.</p>` },
          { type: 'play', song: ex('ex-hands', 'Taking turns', 'C4@1:1 D4@2 E4@3 F4@4 | G4@5:4 | R:4 | G4@5:1 F4@4 E4@3 D4@2 | C4@1:4', 'R:4 | R:4 | C3@5:1 D3@4 E3@3 F3@2 | G3@1:4 | C3@5:4', 72) },
        ],
      },
    ],
  },
  {
    id: 'u2', title: 'Reading Music', icon: '🎼',
    lessons: [
      {
        id: 'treble', title: 'The treble staff', mins: 6,
        steps: [
          { type: 'text', html: `
            <h2>Notes on the staff</h2>
            <p>Music is written on a <b>staff</b> of 5 lines. Notes sit either <b>on a line</b> or <b>in a space</b>. The higher the note on the staff, the higher it sounds.</p>
            <p>The <b>treble clef</b> 𝄞 is used for higher notes – usually the right hand.</p>
            <ul><li>Lines, bottom to top: <b>E G B D F</b> – "Every Good Boy Deserves Fudge"</li>
            <li>Spaces spell <b>F A C E</b></li></ul>
            ${staffRow('treble', ['C4', 'E4', 'G4', 'B4', 'D5', 'F5'])}
            <p>Middle C sits on a little extra line below the staff called a <b>ledger line</b>.</p>` },
          { type: 'quiz', title: 'Read treble notes', count: 10, gen: readNote({ clef: 'treble', lo: 'C4', hi: 'G5' }), range: [55, 84] },
        ],
      },
      {
        id: 'bass', title: 'The bass staff', mins: 6,
        steps: [
          { type: 'text', html: `
            <h2>The bass clef</h2>
            <p>The <b>bass clef</b> 𝄢 is used for lower notes – usually the left hand. Its two dots surround the F line, so it's also called the F clef.</p>
            <ul><li>Lines, bottom to top: <b>G B D F A</b> – "Good Boys Do Fine Always"</li>
            <li>Spaces: <b>A C E G</b> – "All Cows Eat Grass"</li></ul>
            ${staffRow('bass', ['G2', 'B2', 'D3', 'F3', 'A3', 'C4'])}
            <p>Middle C appears on a ledger line just <b>above</b> the bass staff.</p>` },
          { type: 'quiz', title: 'Read bass notes', count: 10, gen: readNote({ clef: 'bass', lo: 'E2', hi: 'C4' }), range: [36, 64] },
        ],
      },
      {
        id: 'accidentals', title: 'Sharps & flats', mins: 6,
        steps: [
          { type: 'text', html: `
            <h2>The black keys</h2>
            <p>A <b>sharp ♯</b> raises a note by a <b>half step</b> – the very next key to the right. A <b>flat ♭</b> lowers it to the next key on the left.</p>
            <p>So the black key between C and D is both <b>C♯</b> and <b>D♭</b>. Same key, two names!</p>
            <div class="mini-kbd" data-lo="60" data-hi="71" data-mark="61,63,66,68,70"></div>
            <p>Watch out: there's no black key between E–F and B–C, so E♯ is actually F, and C♭ is B.</p>` },
          { type: 'quiz', title: 'Find sharps & flats', count: 8, gen: findPc([1, 3, 6, 8, 10], { names: 'both' }), range: [48, 84] },
          { type: 'quiz', title: 'Read notes with accidentals', count: 8, gen: readNote({ clef: 'treble', lo: 'C4', hi: 'C5', accidentals: true }), range: [55, 79] },
        ],
      },
      {
        id: 'rhythm', title: 'Note lengths & time', mins: 5,
        steps: [
          { type: 'text', html: `
            <h2>How long to hold a note</h2>
            <p>Music has a steady <b>beat</b>, like a heartbeat. Note shapes tell you how many beats to hold:</p>
            <table class="tbl"><tr><td class="sym">𝅝</td><td>Whole note</td><td>4 beats</td></tr>
            <tr><td class="sym">𝅗𝅥</td><td>Half note</td><td>2 beats</td></tr>
            <tr><td class="sym">♩</td><td>Quarter note</td><td>1 beat</td></tr>
            <tr><td class="sym">♪</td><td>Eighth note</td><td>½ beat</td></tr></table>
            <p>A <b>dot</b> after a note adds half its value: a dotted half note lasts 3 beats.</p>
            <p>The <b>time signature</b> (like 4/4 or 3/4) says how many beats are in each <b>bar</b>. In the app, horizontal lines mark the bars and the length of each falling note shows how long to hold it.</p>` },
          { type: 'quiz', title: 'Rhythm check', count: 6, gen: fixedMc([
            { q: 'How many beats is a <b>half note</b>?', options: ['2', '1', '4', '3'] },
            { q: 'How many beats is a <b>whole note</b>?', options: ['4', '2', '3', '8'] },
            { q: 'How many beats is a <b>dotted half note</b>?', options: ['3', '2', '2½', '4'] },
            { q: 'How many <b>eighth notes</b> fit in one quarter note?', options: ['2', '4', '1', '3'] },
            { q: 'In <b>3/4</b> time, how many beats are in a bar?', options: ['3', '4', '2', '6'] },
            { q: 'What does a <b>dot</b> after a note do?', options: ['Adds half its value', 'Makes it short and detached', 'Doubles its length', 'Makes it louder'] },
          ]) },
          { type: 'play', song: ex('ex-rhythm', 'Long and short', 'C4@1:4 | E4@3:2 E4 | G4@5:1 G4 G4 G4 | E4@3:0.5 E4 E4 E4 C4@1:2 | G4@5:1 E4@3 C4@1:2 | C4:4', '', 80) },
        ],
      },
    ],
  },
  {
    id: 'u3', title: 'Scales', icon: '🪜',
    lessons: [
      {
        id: 'cmajor', title: 'C major scale', mins: 6,
        steps: [
          { type: 'text', html: `
            <h2>Your first scale</h2>
            <p>A <b>scale</b> is a set of notes played in order. The <b>C major</b> scale uses only white keys: C D E F G A B C.</p>
            <p>Every major scale follows the same pattern of whole (W) and half (H) steps:<br><b class="hl">W W H W W W H</b></p>
            <p><b>The thumb-under:</b> with the right hand play C D E with fingers 1 2 3, then tuck your <b>thumb under</b> to play F, and continue G A B C with 2 3 4 5. Coming down, cross finger 3 over the thumb.</p>` },
          { type: 'play', song: () => scaleExercise({ id: 'sc-c-r', title: 'C major – right hand', tonic: 0, hands: 'R' }) },
          { type: 'text', html: `<h2>Left hand</h2><p>Left hand starts with finger <b>5 on C</b>: 5 4 3 2 1, then cross finger <b>3 over</b> the thumb onto A, and finish 2 1.</p>` },
          { type: 'play', song: () => scaleExercise({ id: 'sc-c-l', title: 'C major – left hand', tonic: 0, hands: 'L' }) },
          { type: 'play', song: () => scaleExercise({ id: 'sc-c-b', title: 'C major – hands together', tonic: 0, hands: 'both', bpm: 70 }) },
        ],
      },
      {
        id: 'gmajor', title: 'G major scale', mins: 5,
        steps: [
          { type: 'text', html: `<h2>G major – one sharp</h2><p>Start the W W H W W W H pattern on G and you'll need one black key: <b>F♯</b>. That's why G major has <b>one sharp</b>.</p><p>G A B C D E F♯ G. Same fingering as C major.</p>` },
          { type: 'play', song: () => scaleExercise({ id: 'sc-g-r', title: 'G major – right hand', tonic: 7, hands: 'R', octaveR: 4 }) },
          { type: 'play', song: () => scaleExercise({ id: 'sc-g-l', title: 'G major – left hand', tonic: 7, hands: 'L', octaveL: 2 }) },
        ],
      },
      {
        id: 'fmajor', title: 'F major scale', mins: 5,
        steps: [
          { type: 'text', html: `<h2>F major – one flat</h2><p>F G A <b>B♭</b> C D E F. To fit the pattern, B becomes <b>B♭</b>.</p><p><b>New right-hand fingering:</b> 1 2 3 4 on F G A B♭, then thumb under to C: 1 2 3 4. The left hand uses the usual 5 4 3 2 1 3 2 1.</p>` },
          { type: 'play', song: () => scaleExercise({ id: 'sc-f-r', title: 'F major – right hand', tonic: 5, hands: 'R', fingering: 'F' }) },
          { type: 'play', song: () => scaleExercise({ id: 'sc-f-l', title: 'F major – left hand', tonic: 5, hands: 'L', fingering: 'F' }) },
        ],
      },
      {
        id: 'dmajor', title: 'D & A major scales', mins: 6,
        steps: [
          { type: 'text', html: `<h2>More sharps</h2><p><b>D major</b> has two sharps: F♯ and C♯.<br><b>A major</b> has three: F♯, C♯ and G♯.</p><p>Sharps are always added in the same order: <b>F C G D A E B</b> ("Father Charles Goes Down And Ends Battle").</p>` },
          { type: 'play', song: () => scaleExercise({ id: 'sc-d-r', title: 'D major – right hand', tonic: 2, hands: 'R' }) },
          { type: 'play', song: () => scaleExercise({ id: 'sc-a-r', title: 'A major – right hand', tonic: 9, hands: 'R' }) },
          { type: 'play', song: () => scaleExercise({ id: 'sc-d-b', title: 'D major – hands together', tonic: 2, hands: 'both', bpm: 66 }) },
        ],
      },
      {
        id: 'minor', title: 'Minor scales', mins: 6,
        steps: [
          { type: 'text', html: `
            <h2>The minor sound</h2>
            <p>Minor scales sound darker or sadder. <b>A natural minor</b> uses the same white keys as C major, but starts on A: A B C D E F G A.</p>
            <p>Pattern: <b class="hl">W H W W H W W</b>. Every major key has a <b>relative minor</b> that shares its notes – it starts on the 6th note of the major scale.</p>
            <p>The <b>harmonic minor</b> raises the 7th note (G → <b>G♯</b>), giving a dramatic, exotic sound.</p>` },
          { type: 'play', song: () => scaleExercise({ id: 'sc-am-r', title: 'A natural minor – right hand', tonic: 9, type: 'naturalMinor', hands: 'R', octaveR: 3 }) },
          { type: 'play', song: () => scaleExercise({ id: 'sc-amh-r', title: 'A harmonic minor – right hand', tonic: 9, type: 'harmonicMinor', hands: 'R', octaveR: 3 }) },
        ],
      },
      {
        id: 'buildscales', title: 'Build any major scale', mins: 6,
        steps: [
          { type: 'text', html: `<h2>Use the pattern</h2><p>You can build a major scale on <b>any</b> note with W W H W W W H. A whole step skips one key (black or white); a half step goes to the very next key.</p><p>No fingering needed here – just find the right notes, in order, in any octave.</p>` },
          { type: 'quiz', title: 'Build the scale', count: 6, gen: scaleSeq(MAJOR_KEYS.filter((k) => Math.abs(k.acc) <= 3)), range: [48, 84] },
        ],
      },
      {
        id: 'chromatic', title: 'Chromatic & pentatonic', mins: 5,
        steps: [
          { type: 'text', html: `<h2>Every key, and just five</h2><p>The <b>chromatic scale</b> plays every key, white and black, in order – 12 half steps. Use finger 3 on black keys and 1 on most white keys (2 on F and C going up).</p><p>The <b>pentatonic scale</b> has only five notes. Play just the black keys and you've got one – that's why improvising on them always sounds good!</p>` },
          { type: 'play', song: () => scaleExercise({ id: 'sc-chrom', title: 'Chromatic scale', tonic: 0, type: 'chromatic', hands: 'R', bpm: 90 }) },
          { type: 'play', song: () => scaleExercise({ id: 'sc-pent', title: 'C major pentatonic', tonic: 0, type: 'majorPentatonic', hands: 'R', bpm: 90 }) },
        ],
      },
    ],
  },
  {
    id: 'u4', title: 'Intervals & Ear Training', icon: '👂',
    lessons: [
      {
        id: 'steps', title: 'Half steps & whole steps', mins: 4,
        steps: [
          { type: 'text', html: `<h2>Measuring distance</h2><p>An <b>interval</b> is the distance between two notes.</p><p>A <b>half step</b> (semitone) is the smallest: from one key to the very next, black or white. A <b>whole step</b> (tone) is two half steps.</p><div class="mini-kbd" data-lo="60" data-hi="67" data-mark="64,65"></div><p class="muted">E to F is a half step – no black key between them.</p>` },
          { type: 'quiz', title: 'Half or whole step', count: 8, gen: intervalQ([1, 2]) },
        ],
      },
      {
        id: 'intervals', title: 'Intervals up to an octave', mins: 7,
        steps: [
          { type: 'text', html: `<h2>Naming intervals</h2><p>Intervals are named by counting letter names (including both ends) and by size in half steps:</p>
            <table class="tbl">${[2, 3, 4, 5, 7, 9, 12].map((s) => `<tr><td>${INTERVALS[s].name}</td><td>${s} half steps</td><td class="muted">C → ${pcName(s)}</td></tr>`).join('')}</table>
            <p>Thirds come in two sizes: <b>major 3rd</b> (4 half steps) sounds bright, <b>minor 3rd</b> (3) sounds darker.</p>` },
          { type: 'quiz', title: 'Play the interval', count: 10, gen: intervalQ([3, 4, 5, 7, 12]) },
        ],
      },
      {
        id: 'ear-intervals', title: 'Ear training: intervals', mins: 5,
        steps: [
          { type: 'text', html: `<h2>Hear the difference</h2><p>Song starts help you remember intervals:</p><ul><li><b>Major 2nd</b> – "Happy Birth-day"</li><li><b>Major 3rd</b> – "Oh when the saints"</li><li><b>Perfect 4th</b> – "Here comes the bride"</li><li><b>Perfect 5th</b> – "Twinkle twinkle"</li><li><b>Octave</b> – "Some-where over the rainbow"</li></ul>` },
          { type: 'quiz', title: 'Name the interval', count: 10, gen: earInterval([2, 4, 5, 7, 12]) },
        ],
      },
    ],
  },
  {
    id: 'u5', title: 'Chords', icon: '🎹',
    lessons: [
      {
        id: 'major-triads', title: 'Major triads', mins: 6,
        steps: [
          { type: 'text', html: `<h2>Three notes together</h2><p>A <b>triad</b> is a chord of three notes stacked in thirds: a <b>root</b>, a <b>third</b> and a <b>fifth</b>.</p><p>A <b>major</b> triad = root + 4 half steps + 3 half steps. For C major: <b>C – E – G</b>.</p><p>Tip: on white keys, play one, skip one, play one, skip one, play one. You can play the notes one at a time or together.</p>` },
          { type: 'quiz', title: 'Play major chords', count: 8, gen: chordQ(['major'], { roots: [0, 2, 4, 5, 7, 9] }) },
        ],
      },
      {
        id: 'minor-triads', title: 'Minor triads', mins: 6,
        steps: [
          { type: 'text', html: `<h2>Lower the third</h2><p>Move the middle note of a major chord <b>down a half step</b> and it becomes <b>minor</b>.</p><p>C major C–E–G → C minor <b>C–E♭–G</b>. Formula: root + 3 + 4 half steps.</p>` },
          { type: 'quiz', title: 'Major or minor chords', count: 8, gen: chordQ(['major', 'minor'], { roots: [0, 2, 4, 5, 7, 9] }) },
          { type: 'quiz', title: 'Ear training: major or minor?', count: 8, gen: earChord(['major', 'minor']) },
        ],
      },
      {
        id: 'progression', title: 'I – IV – V – I progression', mins: 6,
        steps: [
          { type: 'text', html: `<h2>The most famous chords</h2><p>Number the notes of a scale 1 to 7. Chords built on notes <b>1, 4 and 5</b> (written <b>I, IV, V</b>) power thousands of songs.</p><p>In C major: <b>C</b> (C E G), <b>F</b> (F A C) and <b>G</b> (G B D).</p><p>Pianists use <b>inversions</b> – rearranging the notes – so the hand barely moves. Watch how only one or two fingers shift between chords.</p>` },
          { type: 'play', song: ex('ex-145', 'I – IV – V – I in C', '[C4@1 E4@3 G4@5]:4 | [C4@1 F4@4 A4@5]:4 | [B3@1 D4@2 G4@5]:4 | [C4@1 E4@3 G4@5]:4 | [C4@1 E4@3 G4@5]:2 [C4@1 F4@4 A4@5]:2 | [B3@1 D4@2 G4@5]:2 [C4@1 E4@3 G4@5]:2', 'C3@5:4 | F2@5:4 | G2@5:4 | C3@5:4 | C3@5:2 F2@5 | G2@5 C3@5', 72) },
        ],
      },
      {
        id: 'inversions', title: 'Inversions & the vi chord', mins: 6,
        steps: [
          { type: 'text', html: `<h2>Same chord, different order</h2><p><b>Root position</b>: C E G. <b>1st inversion</b>: E G C. <b>2nd inversion</b>: G C E. Still a C chord!</p><p>Add the <b>vi</b> chord (A minor) and you get the famous <b>I – V – vi – IV</b> pop progression.</p>` },
          { type: 'play', song: ex('ex-pop', 'I – V – vi – IV (pop progression)', '[C4@1 E4@3 G4@5]:4 | [B3@1 D4@2 G4@5]:4 | [C4@1 E4@3 A4@5]:4 | [C4@1 F4@4 A4@5]:4 | [C4@1 E4@3 G4@5]:4 | [B3@1 D4@2 G4@5]:4 | [C4@1 E4@3 A4@5]:4 | [C4@1 F4@4 A4@5]:4 | [C4@1 E4@3 G4@5]:4', 'C3:4 | G2 | A2 | F2 | C3 | G2 | A2 | F2 | C3', 80) },
        ],
      },
    ],
  },
  {
    id: 'u6', title: 'Keys & Harmony', icon: '🧭',
    lessons: [
      {
        id: 'keysigs', title: 'Key signatures', mins: 7,
        steps: [
          { type: 'text', html: `<h2>The circle of fifths</h2><p>Instead of writing ♯ or ♭ on every note, music shows a <b>key signature</b> at the start of each line.</p><p>Each step <b>up a fifth</b> adds a sharp: C (0) → G (1♯) → D (2♯) → A (3♯) → E (4♯) → B (5♯).</p><p>Each step <b>down a fifth</b> adds a flat: C → F (1♭) → B♭ (2♭) → E♭ (3♭) → A♭ (4♭) → D♭ (5♭).</p><p>Order of sharps: <b>F C G D A E B</b>. Order of flats is the reverse: <b>B E A D G C F</b>.</p>` },
          { type: 'quiz', title: 'Key signature quiz', count: 10, gen: keySigQ() },
        ],
      },
      {
        id: 'diatonic', title: 'Chords in a key', mins: 7,
        steps: [
          { type: 'text', html: `<h2>Seven chords per key</h2><p>Build a triad on every note of the scale using only notes from that scale and you get the key's <b>diatonic chords</b>:</p><table class="tbl"><tr><td>I</td><td>ii</td><td>iii</td><td>IV</td><td>V</td><td>vi</td><td>vii°</td></tr><tr><td>C</td><td>Dm</td><td>Em</td><td>F</td><td>G</td><td>Am</td><td>B°</td></tr></table><p>Capital numerals are major, lower-case are minor, ° is diminished. This pattern is the same in every major key.</p>` },
          { type: 'quiz', title: 'Play the chord', count: 8, gen: diatonicQ() },
        ],
      },
    ],
  },
];

export const ALL_LESSONS = UNITS.flatMap((u) => u.lessons.map((l) => ({ ...l, unit: u })));
export const findLesson = (id) => ALL_LESSONS.find((l) => l.id === id);
