// Quiz engine: hit the right drum, name what you hear, multiple choice, and rhythm echo.
import * as audio from './audio.js';
import { input } from './input.js';
import { DrumPads } from './kit.js';
import { LANES } from './drums.js';
import { h, starsHtml } from './ui.js';

// Question kinds:
//   pad   {lane}                  hit that drum
//   mc    {options, answer}       pick one
//   echo  {song, bpm}             listen to a rhythm, then play it back on any drum
export function mountQuiz(root, { title = 'Quiz', count = 10, gen, onDone, onExit, doneLabel = 'Continue' }) {
  const el = h(`
    <div class="quiz">
      <div class="quiz-top">
        <button class="icon-btn" data-act="back" title="Back" aria-label="Back">←</button>
        <div class="q-title">${title}</div>
        <div class="dots"></div>
      </div>
      <div class="q-body">
        <div class="q-prompt"></div>
        <div class="q-visual"></div>
        <div class="q-options"></div>
        <div class="q-feedback" aria-live="polite"></div>
        <div class="q-actions">
          <button class="btn ghost small" data-act="replay" hidden>🔊 Hear again</button>
          <button class="btn ghost small" data-act="hint">Show me</button>
        </div>
      </div>
      <div class="pads-wrap quiz-pads"></div>
    </div>`);
  root.appendChild(el);
  const $ = (s) => el.querySelector(s);
  const body = $('.q-body').innerHTML;
  const pads = new DrumPads($('.pads-wrap'));
  const dots = $('.dots');
  let q = null, idx, results, firstTry, locked, timer = 0, prevKey, stop = null, listenUntil = 0, taps = [];

  $('[data-act="back"]').onclick = () => onExit && onExit();

  function begin() {
    idx = -1; results = []; prevKey = null;
    $('.q-body').innerHTML = body;
    dots.innerHTML = '<span class="dot"></span>'.repeat(count);
    $('[data-act="replay"]').onclick = (e) => { hear(); e.currentTarget.blur(); };
    $('[data-act="hint"]').onclick = (e) => { reveal(); e.currentTarget.blur(); };
    input.spaceIsKick = true;
    next();
  }

  function hear() {
    if (stop) stop();
    taps = [];
    if (q.kind === 'echo') {
      stop = audio.playSong(q.song, { bpm: q.bpm, clicks: 4 });
      const spb = 60000 / q.bpm;
      const lastNote = q.song.notes[q.song.notes.length - 1].start;
      listenUntil = performance.now() + 80 + (4 + lastNote) * spb + 150;
      feedback('Listen…');
      clearTimeout(timer);
      timer = setTimeout(() => feedback(`Your turn: play it back <span class="muted">(${q.song.notes.length} hits)</span>`), listenUntil - performance.now());
    } else stop = q.audio();
  }

  function next() {
    clearTimeout(timer);
    if (stop) { stop(); stop = null; }
    idx++;
    pads.clearMarks('hint');
    if (idx >= count) return finish();
    for (let tries = 0; tries < 8; tries++) { // avoid asking the same thing twice running
      q = gen(idx);
      if (q.key == null || q.key !== prevKey) break;
    }
    prevKey = q.key;
    firstTry = true; locked = false;
    dots.children[idx].classList.add('current');
    $('.q-prompt').innerHTML = q.prompt;
    $('.q-visual').innerHTML = q.visual || '';
    feedback('');
    const audible = q.audio || q.kind === 'echo';
    $('[data-act="replay"]').hidden = !audible;
    $('[data-act="hint"]').hidden = q.kind === 'mc';
    const opts = $('.q-options');
    opts.innerHTML = '';
    opts.classList.toggle('scores', !!q.scores);
    if (q.kind === 'mc') q.options.forEach((o, i) => {
      const b = h(`<button class="btn option">${o}</button>`);
      b.onclick = () => answerMc(i, b);
      opts.appendChild(b);
    });
    if (audible) timer = setTimeout(hear, 350);
  }

  function feedback(html, cls = '') {
    const fb = $('.q-feedback');
    fb.className = 'q-feedback ' + cls;
    fb.innerHTML = html;
  }
  function mark(cls) {
    dots.children[idx].classList.remove('current');
    dots.children[idx].classList.add(cls);
  }
  function correct(text) {
    locked = true;
    results.push(firstTry);
    mark(firstTry ? 'ok' : 'meh');
    feedback(`✓ ${text || 'Correct!'}${q.explain ? `<div class="explain">${q.explain}</div>` : ''}`, 'good');
    clearTimeout(timer);
    timer = setTimeout(next, q.explain ? 2000 : 1000);
  }
  function wrong(text) { firstTry = false; feedback(text, 'bad'); }

  function reveal() {
    if (!q || locked) return;
    firstTry = false;
    if (q.kind === 'pad') { pads.mark(q.lane, 'hint'); feedback(`It's the <b>${LANES[q.lane].name.toLowerCase()}</b>. Now hit it.`); }
    if (q.kind === 'echo') { $('.q-visual').innerHTML = q.answerVisual; hear(); }
  }

  function answerMc(i, btn) {
    if (locked) return;
    if (i === q.answer) { btn.classList.add('right'); correct(); return; }
    btn.classList.add('wrong');
    locked = true;
    results.push(false);
    mark('bad');
    $('.q-options').children[q.answer].classList.add('right');
    feedback(`${q.scores ? 'The green one was right.' : `The answer was <b>${q.options[q.answer]}</b>.`}${q.explain ? `<div class="explain">${q.explain}</div>` : ''}`, 'bad');
    clearTimeout(timer);
    timer = setTimeout(next, 2800);
  }

  function onHit(e) {
    if (!q || locked || idx >= count) return;
    const { lane, time } = e.detail;
    if (q.kind === 'pad') {
      if (lane === null) { feedback('The microphone can\'t tell drums apart. Tap the pad on screen for this one.'); return; }
      pads.feedback(lane, lane === q.lane);
      if (lane === q.lane) correct(q.okText);
      else wrong(q.audio ? `No, that was the ${LANES[lane].name.toLowerCase()}. Listen again.` : `That's the ${LANES[lane].name.toLowerCase()}. Try again.`);
    } else if (q.kind === 'echo') {
      if (time < listenUntil || (taps.length && time - taps[taps.length - 1] < 48)) return;
      taps.push(time);
      const want = q.song.notes.map((n) => n.start);
      feedback(`<span class="muted">${taps.length} / ${want.length}</span>`);
      clearTimeout(timer);
      if (taps.length === want.length) timer = setTimeout(judgeEcho, 450); // wait a moment in case of extra hits
      else if (taps.length > want.length) judgeEcho();
      else timer = setTimeout(judgeEcho, 2600);
    }
  }
  input.addEventListener('hit', onHit);

  // The first hit sets the start; every other hit must land within a quarter of a beat of its place.
  function judgeEcho() {
    const want = q.song.notes.map((n) => n.start - q.song.notes[0].start);
    const got = taps.map((t) => ((t - taps[0]) / 60000) * q.bpm);
    taps = [];
    if (got.length !== want.length) return again(got.length < want.length ? 'A few hits short.' : 'Too many hits.');
    const bad = want.findIndex((w, i) => Math.abs(w - got[i]) > 0.24);
    if (bad < 0) { $('.q-visual').innerHTML = q.answerVisual; correct('That\'s the rhythm!'); }
    else again(`Hit ${bad + 1} came ${got[bad] < want[bad] ? 'too soon' : 'too late'}.`);
  }
  function again(text) {
    wrong(`${text} Listen once more.`);
    clearTimeout(timer);
    timer = setTimeout(hear, 1400);
  }

  function finish() {
    input.spaceIsKick = false;
    q = null;
    const right = results.filter(Boolean).length, score = right / count;
    const stars = score >= 0.9 ? 3 : score >= 0.7 ? 2 : 1;
    $('.q-body').innerHTML = `
      <div class="card center">
        <h2>${stars === 3 ? 'Excellent!' : stars === 2 ? 'Well done!' : 'Good effort!'}</h2>
        <div class="stars-big">${starsHtml(stars)}</div>
        <p>${right} of ${count} right first time.</p>
        <div class="row center">
          <button class="btn" data-r="retry">↻ Try again</button>
          <button class="btn primary" data-r="done">${doneLabel} →</button>
        </div>
      </div>`;
    $('[data-r="retry"]').onclick = begin;
    $('[data-r="done"]').onclick = () => onDone && onDone({ stars, score });
  }

  begin();
  return {
    destroy() {
      clearTimeout(timer);
      if (stop) stop();
      input.spaceIsKick = false;
      input.removeEventListener('hit', onHit);
      pads.destroy();
      el.remove();
    },
  };
}
