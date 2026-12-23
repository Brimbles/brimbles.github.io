// The free curriculum. Each lesson is a list of steps: text, play (falling-notes exercise) or quiz.
import { LANES, HAND_LANES, shuffle, pick } from './drums.js';
import { parseSongText, builtinSongs } from './songs.js';
import { barSvg, barNotes } from './notation.js';
import * as audio from './audio.js';

// An exercise: drum tab rows, repeated. Also used by the "Hear it" scores inside lesson text.
const ex = (title, bpm, rows, { times = 4, time = 4, play } = {}) => parseSongText(`title: ${title}\nbpm: ${bpm}\ntime: ${time}\nplay: ${play || `main*${times}`}\n${rows}`);
const play = (song, opts = {}) => ({ type: 'play', song, mode: 'play', ...opts });
const learn = (song, opts = {}) => play(song, { ...opts, mode: 'wait' });
const text = (html) => ({ type: 'text', html });
const quiz = (title, count, gen) => ({ type: 'quiz', title, count, gen });

// Scores shown in the text are looked up by number when the page is drawn.
export const SCORES = [];
const score = (rows, { bpm = 80, time = 4, counts = true } = {}) => {
  SCORES.push({ song: ex('', bpm, rows, { times: 1, time }), counts });
  return `<div class="mini-score" data-score="${SCORES.length - 1}"></div>`;
};
const kit = '<div class="mini-kit"></div>';

// ---------- question generators ----------
const ALL = [...HAND_LANES, 'K'];
const findDrum = (pool) => () => { const l = pick(pool); return { kind: 'pad', lane: l, key: l, prompt: `Hit the <b class="hl">${LANES[l].name.toLowerCase()}</b>`, okText: `That's the ${LANES[l].name.toLowerCase()}.` }; };
const hearDrum = (pool) => () => { const l = pick(pool); return { kind: 'pad', lane: l, key: l, prompt: 'Listen, then hit the drum you heard', audio: () => { audio.drum(l, 0.9); return null; }, okText: `Yes, the ${LANES[l].name.toLowerCase()}.` }; };
const LINE_HINT = {
  H: 'An x above the top line is the hi-hat.', C: 'An x on its own little line, right at the top, is the crash.', R: 'An x on the top line is the ride.',
  S: 'The third space up is the snare.', T1: 'The top space is the high tom.', T2: 'The line under the top space is the mid tom.', F: 'The second space up is the floor tom.', K: 'The bottom space is the kick.',
};
const readDrum = (pool) => () => {
  const l = pick(pool);
  return { kind: 'pad', lane: l, key: l, prompt: 'Which drum is this? Hit it.', visual: barSvg([0, 1, 2, 3].map((start) => ({ voice: l, start })), { first: true }), okText: LINE_HINT[l] };
};
const fixedMc = (qs) => {
  const order = shuffle(qs);
  return (i) => {
    const q = order[i % order.length], opts = shuffle(q.options.map((o, j) => ({ o, j })));
    return { kind: 'mc', key: q.q, prompt: q.q, visual: q.visual || '', options: opts.map((x) => x.o), answer: opts.findIndex((x) => x.j === 0), explain: q.explain };
  };
};
const one = (rows, time = 4) => ex('', 90, rows, { times: 1, time });
const pic = (song, opts) => barSvg(barNotes(song, 0), { bpb: song.beatsPerBar, compound: song.compound, first: true, ...opts });
// Hear a bar and choose its notation
const hearBar = (rowsList, bpm = 84) => {
  const songs = rowsList.map((r) => one(r));
  return () => {
    const i = pick([...songs.keys()]), others = shuffle([...songs.keys()].filter((k) => k !== i)).slice(0, 2);
    const opts = shuffle([i, ...others]);
    return { kind: 'mc', key: i, scores: true, prompt: 'Listen. Which bar did you hear?', audio: () => audio.playSong(songs[i], { bpm, clicks: 4 }), options: opts.map((k) => pic(songs[k])), answer: opts.indexOf(i) };
  };
};
const echo = (rowsList, bpm = 80) => {
  const songs = rowsList.map((r) => one(r));
  return () => {
    const s = pick(songs);
    return { kind: 'echo', key: songs.indexOf(s), song: s, bpm, prompt: 'Four clicks, then a rhythm. Listen, then play it back.', answerVisual: pic(s, { counts: true }) };
  };
};
const hearGroove = (ids) => () => {
  const pool = ids.map((id) => builtinSongs.find((s) => s.id === id));
  const s = pick(pool), opts = shuffle(pool);
  const bar = { ...s, notes: s.notes.filter((n) => n.start < s.beatsPerBar * 2) };
  return { kind: 'mc', key: s.id, prompt: 'Listen. Which groove is this?', audio: () => audio.playSong(bar), options: opts.map((o) => o.title), answer: opts.indexOf(s), explain: s.about + '.' };
};

const HH8 = 'HH: |x-x-x-x-x-x-x-x-|';
const BACK = 'SN: |----o-------o---|';
const ROCK = `${HH8}\n${BACK}\nBD: |o-------o-------|`;

// ---------- curriculum ----------
export const UNITS = [
  {
    id: 'u1', title: 'First Hits', icon: '🌱',
    lessons: [
      { id: 'kit', title: 'Meet the kit', mins: 4, steps: [
        text(`<h2>Around the drums</h2>
          <p>A drum kit is a set of <b>drums</b> (skins you hit) and <b>cymbals</b> (metal discs that ring). This is what you see from the drummer's seat. Tap anything to hear it.</p>${kit}
          <ul><li><b>Kick</b>: the big drum on the floor. Your right foot plays it with a pedal.</li>
          <li><b>Snare</b>: the sharp crack between your knees. This is the backbeat you clap along to.</li>
          <li><b>Hi-hat</b>: two cymbals on a stand. Your left foot holds them closed.</li>
          <li><b>Toms</b>: high, mid and floor. They are mostly used for fills.</li>
          <li><b>Crash</b> marks big moments. <b>Ride</b> keeps time in place of the hi-hat.</li></ul>
          <p class="tip">No kit? Tap the pads on screen, use your computer keys, or put a practice pad (or a cushion) next to the microphone.</p>`),
        quiz('Find the drum', 10, findDrum(ALL)),
        quiz('Name that sound', 8, hearDrum(['K', 'S', 'H', 'C', 'F'])),
      ] },
      { id: 'grip', title: 'Holding the sticks', mins: 4, steps: [
        text(`<h2>A loose, bouncy grip</h2>
          <p>Hold each stick about a third of the way up from the thick end, between your <b>thumb and first finger</b>. Wrap the other fingers round it gently, palms facing down.</p>
          <ul><li>Let the stick <b>bounce</b> back off the drum. Don't press it into the head.</li>
          <li>Move from your <b>wrist</b>, not your whole arm.</li>
          <li>Sit so your thighs slope slightly down and both feet rest on their pedals.</li>
          <li>Stop and shake out if anything hurts. Playing should never be painful.</li></ul>
          <p>Hit the middle of the snare for a full sound. Letters show which hand to use: <b class="r">R</b> for right, <b class="l">L</b> for left. If you play left-handed, there is a switch in Settings that mirrors the kit.</p>
          ${score('SN: |o---o---o---o---|\nST: |R---L---R---L---|')}`),
        learn(ex('Right, left', 70, 'SN: |o---o---o---o---|\nST: |R---L---R---L---|')),
        play(ex('Right, left, in time', 70, 'SN: |o---o---o---o---|\nST: |R---L---R---L---|', { times: 6 })),
      ] },
      { id: 'count', title: 'Counting to four', mins: 5, steps: [
        text(`<h2>The beat</h2>
          <p>Most music is counted in groups of four <b>beats</b>. Each group is a <b>bar</b>. Say it out loud as you play: <i>one, two, three, four</i>.</p>
          ${score('BD: |o---o---o---o---|', { bpm: 80 })}
          <p>You'll hear a click on every beat, with a higher click on beat 1. In <b>Play along</b> mode the app counts you in for one bar, then tells you if you were early or late.</p>
          <p class="tip">Counting out loud feels silly and works better than anything else. Do it in every lesson.</p>`),
        play(ex('Kick on every beat', 80, 'BD: |o---o---o---o---|')),
        play(ex('Kick, snare, kick, snare', 80, 'SN: |----o-------o---|\nBD: |o-------o-------|', { times: 6 })),
      ] },
      { id: 'first-beat', title: 'Your first beat', mins: 7, steps: [
        text(`<h2>The money beat</h2>
          <p>This one beat is behind thousands of songs. It has three layers:</p>
          <ol><li><b>Hi-hat</b>: eight steady taps. Count <i>1 and 2 and 3 and 4 and</i>.</li><li><b>Snare</b> on 2 and 4.</li><li><b>Kick</b> on 1 and 3.</li></ol>
          ${score(ROCK)}
          <p>Right-handers cross the right hand over the left: right on the hi-hat, left on the snare. We'll add one layer at a time.</p>`),
        play(ex('Hi-hat only', 70, HH8)),
        learn(ex('Add the snare', 70, `${HH8}\n${BACK}`)),
        learn(ex('Add the kick', 70, ROCK)),
        play(ex('The money beat', 70, ROCK, { times: 6 })),
      ] },
    ],
  },
  {
    id: 'u2', title: 'Reading Rhythm', icon: '📖',
    lessons: [
      { id: 'notation', title: 'Reading drum notation', mins: 5, steps: [
        text(`<h2>Every line is a drum</h2>
          <p>Drum music uses the same five lines as piano music, but each position means a <b>drum</b>, not a pitch. Low sounds are at the bottom. Cymbals are written with an <b>x</b>.</p>
          <div class="staff-row">${['K', 'F', 'S', 'T2', 'T1', 'R', 'H', 'C'].map((l) => `<figure>${barSvg([{ voice: l, start: 0 }], { bpb: 1, width: 90 })}<figcaption>${LANES[l].name}</figcaption></figure>`).join('')}</div>
          <p>Notes stacked on top of each other are played together. Here the hi-hat and kick land at the same moment on beat 1:</p>${score(ROCK)}`),
        quiz('Kick, snare or cymbal?', 8, readDrum(['K', 'S', 'H', 'C'])),
        quiz('The whole kit', 10, readDrum(ALL)),
      ] },
      { id: 'eighths', title: 'Quarters, eighths and rests', mins: 6, steps: [
        text(`<h2>How long is a note?</h2>
          <p>A <b>quarter note</b> lasts one beat. Two <b>eighth notes</b> share a beat, joined by a beam. Count the second one as "and".</p>
          ${score('SN: |o---o-o-o---o-o-|')}
          <p>A <b>rest</b> is a silent beat. Keep counting through it: the squiggle on beat 3 is a one-beat rest.</p>${score('SN: |o---o-o-----o---|')}`),
        play(ex('Quarters and eighths', 80, 'SN: |o---o-o-o---o-o-|o-o-o-o-o---o---|', { times: 2 })),
        play(ex('Mind the gap', 80, 'SN: |o---o-o-----o---|o-o-----o-o-o---|', { times: 2 })),
        quiz('Which bar?', 6, hearBar(['SN: |o---o---o---o---|', 'SN: |o---o-o-o---o---|', 'SN: |o-o-o---o-o-o---|', 'SN: |o---o-o-----o---|', 'SN: |o-o-----o-o-o---|'])),
      ] },
      { id: 'sixteenths', title: 'Sixteenth notes', mins: 6, steps: [
        text(`<h2>Four to a beat</h2>
          <p>Split each beat into four and you get <b>sixteenth notes</b>, drawn with two beams. Count <i>1 e and a, 2 e and a</i>.</p>
          ${score('SN: |oooooooooooooooo|\nST: |RLRLRLRLRLRLRLRL|', { bpm: 60 })}
          <p>Alternate your hands. The right hand always lands on the number and the "and", which keeps you steady when some notes are left out:</p>
          ${score('SN: |o-ooooo-o-ooo---|\nST: |R-RLRLR-R-RLR---|', { bpm: 60 })}`),
        play(ex('Straight sixteenths', 60, 'SN: |o---o---oooooooo|\nST: |R---L---RLRLRLRL|')),
        play(ex('Mixed rhythms', 60, 'SN: |o-oooooo--------|o-ooooo-o---o---|\nST: |R-RLRLRL--------|R-RLRLR-R---R---|', { times: 2 })),
        quiz('Which bar?', 6, hearBar(['SN: |o-ooo-ooo---o---|', 'SN: |ooo-ooo-o---o---|', 'SN: |oooooooo o---o---|', 'SN: |o---oooo o---oooo|', 'SN: |o-o-oooo o-o-o---|'], 72)),
      ] },
      { id: 'triplets', title: 'Triplets', mins: 5, steps: [
        text(`<h2>Three to a beat</h2>
          <p>A <b>triplet</b> fits three even notes into one beat. It rolls along where eighths march. Count <i>1 and a, 2 and a</i>, or say "<i>straw-ber-ry</i>".</p>
          ${score('SN: |oooooooooooo|\nST: |RLRLRLRLRLRL|', { bpm: 72 })}
          <p>With alternating hands the first note of each triplet swaps from right to left.</p>`),
        play(ex('Triplets', 66, 'SN: |o--o--oooooo|\nST: |R--L--RLRLRL|')),
        play(ex('Eighths into triplets', 66, 'SN: |o-o-o-o-|oooooooooooo|', { times: 3 })),
        quiz('Two, three or four?', 6, hearBar(['SN: |oooooooo|', 'SN: |oooooooooooo|', 'SN: |oooooooooooooooo|'], 66)),
      ] },
      { id: 'echo', title: 'Rhythm echo', mins: 5, steps: [
        text(`<h2>Play what you hear</h2>
          <p>Drummers learn a lot by ear. You'll hear four clicks and then a short rhythm. Play it back at the same speed on <b>any drum</b>.</p>
          <p>Start whenever you're ready: the app measures from your first hit.</p>`),
        quiz('Easy echoes', 5, echo(['SN: |o---o---o---o---|', 'SN: |o---o-o-o---o---|', 'SN: |o-o-o---o-------|', 'SN: |o---o---o-o-o---|', 'SN: |o-------o-o-o---|'])),
        quiz('Trickier echoes', 5, echo(['SN: |o--o----o---o---|', 'SN: |o-ooo---o---o---|', 'SN: |o---o--o--o-o---|', 'SN: |o-o---o-o---o---|', 'SN: |o--o--o---o-o---|'])),
      ] },
    ],
  },
  {
    id: 'u3', title: 'Grooves', icon: '🥁',
    lessons: [
      { id: 'kicks', title: 'Moving the kick', mins: 6, steps: [
        text(`<h2>Same hands, new feet</h2>
          <p>Keep the hi-hat and snare exactly as they are and move only the kick. Each change gives the beat a new character.</p>${score(`${HH8}\n${BACK}\nBD: |o-------o-o-----|`)}
          <p class="tip">Stuck? Turn off <b>Hands</b> at the top of the player. The app plays the hands while you practise only the kick.</p>`),
        learn(ex('Two kicks together', 74, `${HH8}\n${BACK}\nBD: |o-------o-o-----|`)),
        play(ex('Two kicks together', 74, `${HH8}\n${BACK}\nBD: |o-------o-o-----|`)),
        play(ex('Kick on the "and"', 74, `${HH8}\n${BACK}\nBD: |o-----o---o-----|`)),
      ] },
      { id: 'steady', title: 'Keeping steady time', mins: 6, steps: [
        text(`<h2>Your main job</h2>
          <p>The band leans on the drummer for time. Good time means every beat is the same length, whether or not there's a click.</p>
          <p>In the second exercise the click <b>drops out</b> for two bars, then comes back. If you and the click still agree, your time is solid.</p>
          <p>Look at the timing chart afterwards. A tall, narrow hill is what you want. If it's off to one side, you rush (early) or drag (late).</p>`),
        play(ex('With the click', 80, ROCK, { times: 6 })),
        play(ex('Click drops out', 80, ROCK, { times: 8 }), { gap: 2 }),
      ] },
      { id: 'open-hat', title: 'Opening the hi-hat', mins: 6, steps: [
        text(`<h2>Tsss</h2>
          <p>Lift your left foot as you hit the hi-hat and it rings. Press down again on the next note to cut it off. In notation, a small <b>o</b> above the note means open.</p>
          ${score(`HH: |x-x-x-x-x-x-x-o-|\n${BACK}\nBD: |o-------o-------|`)}
          <p>On screen, use the "open" area at the top of the hi-hat pad, or the <kbd>K</kbd> key. The app accepts either hi-hat sound, so listen for yourself.</p>`),
        play(ex('One open hat', 74, `HH: |x-x-x-x-x-x-x-o-|\n${BACK}\nBD: |o-------o-------|`)),
        play(ex('Two open hats', 74, `HH: |x-x-x-o-x-x-x-o-|\n${BACK}\nBD: |o-------o-o-----|`)),
      ] },
      { id: 'crash-form', title: 'Crashes and song sections', mins: 6, steps: [
        text(`<h2>Mark the moment</h2>
          <p>Songs move in groups of four or eight bars. A <b>crash</b> on beat 1 tells everyone a new section has started. Play the kick with it for weight.</p>
          ${score(`CR: |x---------------|\nHH: |--x-x-x-x-x-x-x-|\n${BACK}\nBD: |o-------o-------|`)}
          <p>Then you'll play a whole song: <b>First Gig</b>, with a band behind you.</p>`),
        play(ex('Crash every four bars', 76, `CR: |x---------------|----------------|----------------|----------------|\nHH: |--x-x-x-x-x-x-x-|x-x-x-x-x-x-x-x-|x-x-x-x-x-x-x-x-|x-x-x-x-x-x-x-x-|\n${BACK}\nBD: |o-------o-------|`, { times: 2 })),
        play(builtinSongs.find((s) => s.id === 'first-gig')),
      ] },
    ],
  },
  {
    id: 'u4', title: 'Rudiments', icon: '✊',
    lessons: [
      { id: 'singles-doubles', title: 'Singles and doubles', mins: 6, steps: [
        text(`<h2>The drummer's scales</h2>
          <p><b>Rudiments</b> are short sticking patterns that train your hands. The first two are the <b>single stroke roll</b> (R L R L) and the <b>double stroke roll</b> (R R L L).</p>
          ${score('SN: |oooooooooooooooo|\nST: |RLRLRLRLRRLLRRLL|', { bpm: 60 })}
          <p>For doubles, make the second hit as loud as the first. Let the stick bounce, then help it along with your fingers.</p>
          <p class="muted">The app hears when you hit, but not which hand you used, so checking the sticking is up to you.</p>`),
        play(ex('Single stroke roll', 60, 'SN: |oooooooooooooooo|\nST: |RLRLRLRLRLRLRLRL|')),
        play(ex('Double stroke roll', 56, 'SN: |oooooooooooooooo|\nST: |RRLLRRLLRRLLRRLL|')),
        play(ex('Swap between them', 56, 'SN: |oooooooooooooooo|\nST: |RLRLRLRLRRLLRRLL|')),
      ] },
      { id: 'paradiddle', title: 'The paradiddle', mins: 6, steps: [
        text(`<h2>Para-diddle, para-diddle</h2>
          <p>Two singles and a double: <b>R L R R, L R L L</b>. It swaps the leading hand every beat, which helps you move around the kit. The mark <b>&gt;</b> is an <b>accent</b>: hit that note harder.</p>
          ${score('SN: |OoooOoooOoooOooo|\nST: |RLRRLRLLRLRRLRLL|', { bpm: 60 })}`),
        learn(ex('Paradiddle, slowly', 56, 'SN: |OoooOoooOoooOooo|\nST: |RLRRLRLLRLRRLRLL|', { times: 2 })),
        play(ex('Paradiddle', 56, 'SN: |OoooOoooOoooOooo|\nST: |RLRRLRLLRLRRLRLL|')),
        play(ex('Around the kit', 56, 'SN: |-ooo-ooo-ooo-ooo|\nT1: |O-------O-------|\nFT: |----O-------O---|\nST: |RLRRLRLLRLRRLRLL|')),
      ] },
      { id: 'accents', title: 'Accents and ghost notes', mins: 6, steps: [
        text(`<h2>Loud and quiet</h2>
          <p>An <b>accent</b> (&gt;) starts with the stick high. A <b>ghost note</b>, written in brackets, is a tiny tap from a couple of centimetres up. The bigger the difference, the better the groove.</p>
          ${score(`${HH8}\nSN: |----O--g-g--O---|\nBD: |o-------o-------|`, { bpm: 70 })}
          <p class="muted">The app checks your timing here, not how loud you play. Use your ears for the volume.</p>`),
        play(ex('Moving accents', 60, 'SN: |OoooOoooOoooOooo|oOooooOoOoooOoOo|\nST: |RLRLRLRLRLRLRLRL|', { times: 2 })),
        learn(ex('Ghost-note groove', 66, `${HH8}\nSN: |----O--g-g--O---|\nBD: |o-------o-------|`, { times: 2 })),
        play(ex('Ghost-note groove', 66, `${HH8}\nSN: |----O--g-g--O---|\nBD: |o-------o-------|`)),
      ] },
      { id: 'flams', title: 'Flams', mins: 5, steps: [
        text(`<h2>One fat note</h2>
          <p>A <b>flam</b> is two hits that nearly touch: a quiet one just before a loud one, so it sounds like "<i>f-lam</i>". Start with one stick low and one high, and drop them together. It's written with a tiny extra note in front.</p>
          ${score('SN: |f---f---f---f---|\nST: |R---L---R---L---|', { bpm: 70 })}
          <p class="tip">The app counts the two hits as one, so don't worry about the quiet one.</p>`),
        play(ex('Flams', 70, 'SN: |f---f---f---f---|\nST: |R---L---R---L---|')),
        play(ex('Flams and eighths', 70, 'SN: |f-o-f-o-f-o-o-o-|\nST: |R-L-R-L-R-L-R-L-|')),
      ] },
    ],
  },
  {
    id: 'u5', title: 'Fills', icon: '🌪️',
    lessons: [
      { id: 'one-beat', title: 'One-beat fills', mins: 6, steps: [
        text(`<h2>A short sentence</h2>
          <p>A <b>fill</b> is a break in the pattern that leads into the next section. It doesn't need to be long: four sixteenths on beat 4 is plenty. Land on a crash afterwards.</p>
          ${score('HH: |x-x-x-x-x-x-----|\nSN: |----o-------oooo|\nBD: |o-------o-------|')}`),
        play(ex('Fill on beat 4', 70, 'CR: |x---------------|----------------|\nHH: |--x-x-x-x-x-x-x-|x-x-x-x-x-x-----|\nSN: |----o-------o---|----o-------oooo|\nBD: |o-------o-------|', { times: 3 })),
        play(ex('Snare, then toms', 70, 'CR: |x---------------|----------------|\nHH: |--x-x-x-x-x-x-x-|x-x-x-x-x-x-----|\nSN: |----o-------o---|----o-------o---|\nT1: |----------------|-------------o--|\nT2: |----------------|--------------o-|\nFT: |----------------|---------------o|\nBD: |o-------o-------|', { times: 3 })),
      ] },
      { id: 'around', title: 'Around the toms', mins: 6, steps: [
        text(`<h2>The classic fill</h2>
          <p>Four on the snare, four on the high tom, four on the mid tom, four on the floor tom. Every beat starts with the right hand, so your arms move on the number.</p>
          ${score('SN: |oooo------------|\nT1: |----oooo--------|\nT2: |--------oooo----|\nFT: |------------oooo|\nST: |RLRLRLRLRLRLRLRL|', { bpm: 60 })}`),
        learn(ex('Around the toms', 60, 'SN: |oooo------------|\nT1: |----oooo--------|\nT2: |--------oooo----|\nFT: |------------oooo|\nST: |RLRLRLRLRLRLRLRL|', { times: 2 })),
        play(ex('Three bars and a fill', 66, `[groove]\n${ROCK}\n[one]\nCR: |x---------------|\nHH: |--x-x-x-x-x-x-x-|\n${BACK}\nBD: |o-------o-------|\n[fill]\nSN: |oooo------------|\nT1: |----oooo--------|\nT2: |--------oooo----|\nFT: |------------oooo|`, { play: 'one groove*2 fill one groove*2 fill one' })),
      ] },
      { id: 'space', title: 'Fills with space', mins: 6, steps: [
        text(`<h2>Leave some out</h2>
          <p>Fills that breathe often sound better than busy ones. These use eighths and sixteenths with gaps. Keep counting, because the gaps are where people rush.</p>
          ${score('SN: |o-o-oo----------|\nT1: |------o-o-------|\nFT: |---------o-o-o--|')}`),
        play(ex('Big eighths', 76, `[groove]\n${ROCK}\n[fill]\nSN: |o-o-------------|\nT1: |----o-o---------|\nT2: |--------o-o-----|\nFT: |------------o-o-|\nBD: |o---o---o---o---|`, { play: 'groove*3 fill groove*3 fill' })),
        play(ex('Broken sixteenths', 72, `[groove]\n${ROCK}\n[fill]\nHH: |x-x-x-x---------|\nSN: |----o---o-oo----|\nT1: |------------o-o-|\nFT: |---------------o|\nBD: |o---------------|`, { play: 'groove*3 fill groove*3 fill' })),
      ] },
      { id: 'song-fills', title: 'Fills in a song', mins: 5, steps: [
        text(`<h2>Serve the tune</h2>
          <p>Now use fills where they belong: at the end of a phrase. In <b>Ode to Joy</b> there's one at the end of every eight bars, just as the melody finishes.</p>
          <p>Listen once first, then use Wait mode if the fills trip you up.</p>`),
        play(builtinSongs.find((s) => s.id === 'ode'), { tempo: 0.8 }),
      ] },
    ],
  },
  {
    id: 'u6', title: 'Styles', icon: '🌍',
    lessons: [
      { id: 'four-floor', title: 'Disco and dance', mins: 5, steps: [
        text(`<h2>Four on the floor</h2>
          <p>Kick on <b>every beat</b>, open hi-hat on every "and". It's the engine of disco, house and a lot of pop.</p>
          ${score(`HH: |x-o-x-o-x-o-x-o-|\n${BACK}\nBD: |o---o---o---o---|`, { bpm: 110 })}`),
        learn(ex('Four on the floor', 90, `HH: |x-o-x-o-x-o-x-o-|\n${BACK}\nBD: |o---o---o---o---|`, { times: 2 })),
        play(ex('Four on the floor', 100, `HH: |x-o-x-o-x-o-x-o-|\n${BACK}\nBD: |o---o---o---o---|`, { times: 6 })),
      ] },
      { id: 'shuffle', title: 'The shuffle', mins: 6, steps: [
        text(`<h2>Long, short, long, short</h2>
          <p>Take a triplet and leave out the middle note. That lilt is the <b>shuffle</b>, the sound of blues and early rock and roll.</p>
          ${score('HH: |x-xx-xx-xx-x|\nSN: |---o-----o--|\nBD: |o-----o-----|', { bpm: 88 })}`),
        play(ex('Shuffle hi-hat', 80, 'HH: |x-xx-xx-xx-x|')),
        learn(ex('Blues shuffle', 80, 'HH: |x-xx-xx-xx-x|\nSN: |---o-----o--|\nBD: |o-----o-----|', { times: 2 })),
        play(ex('Blues shuffle', 80, 'HH: |x-xx-xx-xx-x|\nSN: |---o-----o--|\nBD: |o-----o-----|', { times: 6 })),
      ] },
      { id: 'jazz', title: 'Swing and the ride', mins: 6, steps: [
        text(`<h2>Ding, ding-a-ding</h2>
          <p>In jazz the time moves up to the <b>ride cymbal</b>, and the <b>left foot</b> closes the hi-hat on 2 and 4. The low x under the staff is that foot.</p>
          ${score('RD: |x--x-xx--x-x|\nHF: |---x-----x--|', { bpm: 110 })}
          <p>On screen, tap the hi-hat for the foot. On a keyboard, press <kbd>G</kbd>.</p>`),
        play(ex('Ride pattern', 96, 'RD: |x--x-xx--x-x|')),
        learn(ex('Add the hi-hat foot', 96, 'RD: |x--x-xx--x-x|\nHF: |---x-----x--|', { times: 2 })),
        play(ex('Swing', 104, 'RD: |x--x-xx--x-x|\nHF: |---x-----x--|', { times: 6 })),
      ] },
      { id: 'threes', title: 'Waltz and 6/8', mins: 6, steps: [
        text(`<h2>Not everything is in four</h2>
          <p>A <b>waltz</b> has three beats in a bar: <i>1 2 3</i>.</p>${score('RD: |x-x-x-|\nSN: |--o-o-|\nBD: |o-----|', { time: 3, bpm: 100 })}
          <p><b>6/8</b> has six quick notes that group into two slow beats: <i>1 2 3 <b>4</b> 5 6</i>. The snare lands on 4.</p>${score('HH: |xxxxxx|\nSN: |---o--|\nBD: |o----o|', { time: '6/8', bpm: 50 })}`),
        play(ex('Waltz', 96, 'RD: |x-x-x-|\nSN: |--o-o-|\nBD: |o-----|', { time: 3, times: 6 })),
        play(ex('Slow 6/8', 46, 'HH: |xxxxxx|\nSN: |---o--|\nBD: |o----o|', { time: '6/8', times: 6 })),
      ] },
      { id: 'world', title: 'Reggae and bossa nova', mins: 7, steps: [
        text(`<h2>Two great feels</h2>
          <p><b>One drop</b> reggae leaves beat 1 empty. Kick and snare fall together on 3. The snare is a <b>cross-stick</b>: lay the stick across the drum and click it on the rim. It's written as an x.</p>
          ${score('HH: |x-x-x-x-x-x-x-x-|\nSN: |--------s-------|\nBD: |--------o-------|', { bpm: 72 })}
          <p><b>Bossa nova</b> comes from Brazil. The cross-stick plays a pattern two bars long over a steady kick.</p>
          ${score('HH: |x-x-x-x-x-x-x-x-|\nSN: |s-----s-----s---|----s-----s-----|\nBD: |o-----o-o-----o-|', { bpm: 112 })}`),
        play(ex('One drop', 72, 'HH: |x-x-x-x-x-x-x-x-|\nSN: |--------s-------|\nBD: |--------o-------|')),
        learn(ex('Bossa nova', 90, 'HH: |x-x-x-x-x-x-x-x-|\nSN: |s-----s-----s---|----s-----s-----|\nBD: |o-----o-o-----o-|', { times: 1 })),
        play(ex('Bossa nova', 90, 'HH: |x-x-x-x-x-x-x-x-|\nSN: |s-----s-----s---|----s-----s-----|\nBD: |o-----o-o-----o-|', { times: 2 })),
      ] },
      { id: 'graduate', title: 'Name that groove', mins: 6, steps: [
        text(`<h2>Put it all together</h2>
          <p>You know enough now to recognise a style from a couple of bars. Listen for three things: where the <b>snare</b> falls, how busy the <b>kick</b> is, and whether the hi-hat is <b>straight or shuffled</b>.</p>
          <p>Finish with a full twelve-bar blues.</p>`),
        quiz('Which groove?', 8, (i) => hearGroove(i % 2 ? ['basic-rock', 'disco', 'shuffle', 'one-drop'] : ['waltz', 'swing', 'half-time', 'bossa'])()),
        quiz('Quick check', 6, fixedMc([
          { q: 'Which beats does the snare usually play in rock?', options: ['2 and 4', '1 and 3', 'All four', 'Only 1'], explain: 'That is the backbeat.' },
          { q: 'What is the sticking for a paradiddle?', options: ['R L R R L R L L', 'R R L L R R L L', 'R L R L R L R L', 'R L L R L L R L'] },
          { q: 'How many triplet notes fit in one beat?', options: ['3', '2', '4', '6'] },
          { q: 'Where does the kick land in a one drop?', options: ['On beat 3', 'On beat 1', 'On every beat', 'On 2 and 4'], explain: 'Beat 1 is left empty: that is the "drop".' },
          { q: 'What does a note in brackets mean?', options: ['A ghost note: very quiet', 'An accent: very loud', 'Skip this note', 'Use your left hand'] },
          { q: 'Your timing chart leans left. What are you doing?', options: ['Rushing (early)', 'Dragging (late)', 'Hitting too hard', 'Missing notes'] },
        ])),
        play(builtinSongs.find((s) => s.id === 'blues'), { tempo: 0.85 }),
      ] },
    ],
  },
];

export const ALL_LESSONS = UNITS.flatMap((u) => u.lessons);
export const findLesson = (id) => ALL_LESSONS.find((l) => l.id === id);
