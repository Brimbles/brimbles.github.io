// Interactive quiz engine: play-the-note, find-the-key, chords, sequences, multiple choice & ear training.
import * as audio from './audio.js';
import { input } from './input.js';
import { PianoKeyboard } from './keyboard.js';
import { data } from './store.js';
import { pc, pcNameBoth, midiToName } from './theory.js';
import { h, starsHtml, staffSvg } from './ui.js';

export function mountQuiz(root, { title = 'Quiz', count = 10, gen, range = [48, 84], onDone, onExit, doneLabel = 'Continue' }) {
  const el = h(`
    <div class="quiz">
      <div class="quiz-top">
        <button class="icon-btn" data-act="back" title="Back">←</button>
        <div class="q-title">${title}</div>
        <div class="dots"></div>
      </div>
      <div class="q-body">
        <div class="q-prompt"></div>
        <div class="q-visual"></div>
        <div class="q-options"></div>
        <div class="q-feedback"></div>
        <div class="q-actions">
          <button class="btn ghost small" data-act="replay" hidden>🔊 Hear again</button>
          <button class="btn ghost small" data-act="hint">Show me</button>
        </div>
      </div>
      <div class="kbd-wrap quiz-kbd"></div>
    </div>`);
  root.appendChild(el);
  const $ = (s) => el.querySelector(s);
  const kb = new PianoKeyboard($('.kbd-wrap'), { lo: range[0], hi: range[1] });
  const dots = $('.dots');
  const results = [];
  let q = null, idx = -1, firstTry = true, locked = false, timer = 0, prevKey = '';

  for (let i = 0; i < count; i++) dots.appendChild(h('<span class="dot"></span>'));
  $('[data-act="back"]').onclick = () => onExit && onExit();
  $('[data-act="replay"]').onclick = () => q && q.audio && q.audio();
  $('[data-act="hint"]').onclick = () => reveal();

  function next() {
    clearTimeout(timer);
    idx++;
    kb.clearMarks('target', 'tR', 'tL', 'hint', 'given', 'got');
    if (idx >= count) return finish();
    // avoid immediate repeats
    for (let tries = 0; tries < 8; tries++) {
      q = gen(idx);
      if (q.key == null || q.key !== prevKey) break;
    }
    prevKey = q.key;
    firstTry = true; locked = false;
    q.got = new Set(); q.pos = 0;
    dots.children[idx].classList.add('current');
    $('.q-prompt').innerHTML = q.prompt;
    $('.q-visual').innerHTML = q.staff ? staffSvg(q.staff) : (q.visual || '');
    $('.q-feedback').innerHTML = q.kind === 'seq' ? progressText() : '';
    $('.q-feedback').className = 'q-feedback';
    $('[data-act="replay"]').hidden = !q.audio;
    $('[data-act="hint"]').hidden = q.kind === 'mc';
    for (const m of q.given || []) kb.mark(m, 'given');
    const opts = $('.q-options');
    opts.innerHTML = '';
    if (q.kind === 'mc') {
      q.options.forEach((o, i) => {
        const b = h(`<button class="btn option">${o}</button>`);
        b.onclick = () => answerMc(i, b);
        opts.appendChild(b);
      });
    }
    if (q.audio) setTimeout(() => q.audio(), 250);
  }

  function progressText() {
    return `<span class="muted">${q.pos} / ${q.seq.length} notes</span>`;
  }

  function correct(text) {
    locked = true;
    results.push(firstTry);
    dots.children[idx].classList.remove('current');
    dots.children[idx].classList.add(firstTry ? 'ok' : 'meh');
    const fb = $('.q-feedback');
    fb.className = 'q-feedback good';
    fb.innerHTML = `✓ ${text || 'Correct!'} ${q.explain ? `<div class="explain">${q.explain}</div>` : ''}`;
    timer = setTimeout(next, q.explain ? 1700 : 900);
  }
  function wrong(text) {
    firstTry = false;
    const fb = $('.q-feedback');
    fb.className = 'q-feedback bad';
    fb.innerHTML = text || 'Not quite – try again.';
  }

  function reveal() {
    if (!q || locked) return;
    firstTry = false;
    const show = q.kind === 'note' ? [q.midi] : q.kind === 'pc' ? kb.keys && [...kb.keys.keys()].filter((m) => pc(m) === q.pc)
      : q.kind === 'set' ? q.answerMidis || [] : q.kind === 'seq' ? q.answerMidis || [] : [];
    show.forEach((m) => kb.mark(m, 'hint'));
    $('.q-feedback').className = 'q-feedback';
    $('.q-feedback').innerHTML = q.answerText ? `The answer is <b>${q.answerText}</b> – now play it.` : 'Play the highlighted key' + (show.length > 1 ? 's.' : '.');
  }

  function answerMc(i, btn) {
    if (locked) return;
    if (i === q.answer) {
      btn.classList.add('right');
      correct();
    } else {
      btn.classList.add('wrong');
      firstTry = false;
      locked = true;
      results.push(false);
      dots.children[idx].classList.remove('current');
      dots.children[idx].classList.add('bad');
      $('.q-options').children[q.answer].classList.add('right');
      $('.q-feedback').className = 'q-feedback bad';
      $('.q-feedback').innerHTML = `The answer was <b>${q.options[q.answer]}</b>. ${q.explain ? `<div class="explain">${q.explain}</div>` : ''}`;
      timer = setTimeout(next, 2400);
    }
  }

  function onNote(e) {
    if (!q || locked || q.kind === 'mc') return;
    const { midi, source } = e.detail;
    const lenient = q.anyOctave || (source === 'mic' && data.settings.micAnyOctave);
    if (q.kind === 'note') {
      if (midi === q.midi || (lenient && pc(midi) === pc(q.midi))) { kb.feedback(midi, true); correct(q.okText); }
      else { kb.feedback(midi, false); wrong(q.wrongText ? q.wrongText(midi) : `That was ${pcNameBoth(midi)}. Try again.`); }
    } else if (q.kind === 'pc') {
      if (pc(midi) === q.pc) { kb.feedback(midi, true); correct(q.okText); }
      else { kb.feedback(midi, false); wrong(`That was ${pcNameBoth(midi)}. Try again.`); }
    } else if (q.kind === 'set') {
      if (q.pcs.includes(pc(midi))) {
        q.got.add(pc(midi));
        kb.mark(midi, 'got');
        if (q.pcs.every((p) => q.got.has(p))) correct(q.okText);
        else $('.q-feedback').innerHTML = `<span class="muted">${q.got.size} / ${q.pcs.length} notes – keep going</span>`;
      } else { kb.feedback(midi, false); wrong(`${pcNameBoth(midi)} isn't in this chord.`); }
    } else if (q.kind === 'seq') {
      const want = q.seq[q.pos];
      if (pc(midi) === want) {
        q.pos++; kb.feedback(midi, true);
        if (q.pos >= q.seq.length) correct(q.okText);
        else $('.q-feedback').innerHTML = progressText();
      } else { kb.feedback(midi, false); wrong(`Not ${pcNameBoth(midi)} – ${progressText()}`); }
    }
  }
  input.addEventListener('noteon', onNote);

  function finish() {
    const score = results.filter(Boolean).length / count;
    const stars = score >= 0.9 ? 3 : score >= 0.7 ? 2 : 1;
    $('.q-body').innerHTML = `
      <div class="card center">
        <h2>${stars === 3 ? 'Excellent!' : stars === 2 ? 'Well done!' : 'Good effort!'}</h2>
        <div class="stars-big">${starsHtml(stars)}</div>
        <p>${results.filter(Boolean).length} of ${count} right first time.</p>
        <div class="row">
          <button class="btn" data-r="retry">↻ Try again</button>
          <button class="btn primary" data-r="done">${doneLabel} →</button>
        </div>
      </div>`;
    $('[data-r="retry"]').onclick = () => { const p = el.parentNode; api.destroy(); Object.assign(api, mountQuiz(p, { title, count, gen, range, onDone, onExit, doneLabel })); };
    $('[data-r="done"]').onclick = () => onDone && onDone({ stars, score });
  }

  const api = {
    destroy() {
      clearTimeout(timer);
      input.removeEventListener('noteon', onNote);
      kb.destroy();
      el.remove();
    },
  };
  next();
  return api;
}

// Helper to play an answer sequence for ear training
export const ear = {
  interval(a, b, harmonic = false) { audio.playNote(a, 0.9, 0); audio.playNote(b, 0.9, harmonic ? 0 : 0.75); },
  chord(midis, arp = 0) { audio.playChord(midis, 1.4, 0, arp); },
};
export { midiToName };
