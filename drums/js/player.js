// Falling-notes drum player with Wait / Play-along / Listen modes, looping, timing feedback and scoring.
// In Play-along and Listen, position comes from one fixed clock and sounds are scheduled slightly ahead,
// so the beat never wobbles. In Wait mode the music stops at each hit until you play it.
import * as audio from './audio.js';
import { input } from './input.js';
import { DrumPads } from './kit.js';
import { data, save } from './store.js';
import { LANES, VOICES, isFoot } from './drums.js';
import { barSvg, barNotes, barX } from './notation.js';
import { h, esc, starsHtml } from './ui.js';

const HIT = '#4ade80', MISS = '#64748b';
const WINDOW = 0.13; // seconds either side of a note that still count
const AHEAD = 0.14; // seconds of audio scheduled in advance
const EPS = 1e-4;

export function mountPlayer(root, song, opts = {}) {
  const { onExit, onDone, lessonMode = false, doneLabel = 'Continue' } = opts;
  const S = data.settings;
  const bpb = song.beatsPerBar, len = song.totalBeats;
  const notes = song.notes.map((n, i) => ({ ...n, i, lane: VOICES[n.voice].lane, part: isFoot(n.voice) ? 'F' : 'H', res: null, err: 0, early: null }));
  const has = { H: notes.some((n) => n.part === 'H'), F: notes.some((n) => n.part === 'F') };
  const st = {
    time: 0, playing: false, finished: false, mode: opts.mode || 'wait', parts: { ...has },
    tempo: opts.tempo || 1, loop: opts.loop || 0, // 0 off, 1 loop, 2 loop and speed up
    pass: 1, anchorT: 0, anchorBeat: 0, sched: 0,
    groups: [], gi: 0, waiting: false, ai: 0, missPtr: 0,
    hits: 0, mistakes: 0, misses: 0, errs: [], flash: null, lastHit: {},
  };
  let bus = null;

  const el = h(`
    <div class="player">
      <div class="player-bar">
        <button class="icon-btn" data-act="back" title="Back" aria-label="Back">←</button>
        <div class="p-title"><div class="t">${esc(song.title)}</div><div class="c">${esc(song.by || song.about || '')}</div></div>
        <div class="seg" data-grp="mode">
          <button data-mode="wait" title="The music waits for you to hit the right drums">Wait</button>
          <button data-mode="play" title="Play along in time">Play along</button>
          <button data-mode="listen" title="Just listen and watch">Listen</button>
        </div>
        <div class="seg parts">
          <button data-part="H" title="Play the hand parts yourself">Hands</button>
          <button data-part="F" title="Play the foot parts yourself">Feet</button>
        </div>
        <label class="tempo" title="Tempo"><input type="range" min="0.4" max="1.5" step="0.05" data-act="tempo" aria-label="Tempo"> <span class="tv"></span></label>
        <button class="icon-btn toggle" data-act="loop" title="Loop">🔁</button>
        <button class="icon-btn toggle" data-act="metro" title="Metronome" aria-label="Metronome">♩</button>
        <button class="icon-btn toggle" data-act="score" title="Show notation" aria-label="Show notation">𝄚</button>
        <button class="icon-btn" data-act="restart" title="Restart (Home)" aria-label="Restart">⟲</button>
        <button class="play-btn" data-act="play" title="Play (Space) / pause (Esc)" aria-label="Play">▶</button>
      </div>
      <div class="strip"><div class="strip-bar"></div><div class="strip-bar next"></div><i class="cursor"></i></div>
      <div class="stage">
        <canvas></canvas>
        <div class="stage-msg"></div>
        <div class="results hidden"></div>
      </div>
      <div class="progress" title="Click to jump"><div class="fill"></div></div>
      <div class="pads-wrap"></div>
    </div>`);
  root.appendChild(el);
  const $ = (s) => el.querySelector(s);
  const canvas = $('canvas'), cx = canvas.getContext('2d');
  const stage = $('.stage'), msg = $('.stage-msg'), results = $('.results'), strip = $('.strip');
  const pads = new DrumPads($('.pads-wrap'));

  // ---------- clock ----------
  const bps = () => (song.bpm / 60) * st.tempo;
  const clockBeat = (perf) => st.anchorBeat + ((perf - st.anchorT) / 1000) * bps();
  const anchor = (beat, perf = performance.now()) => { st.anchorBeat = beat; st.anchorT = perf; };
  const perfOf = (beat) => st.anchorT + ((beat - st.anchorBeat) / bps()) * 1000;
  const timed = () => st.mode !== 'wait';
  // Through speakers the microphone would hear the app and count its clicks as hits, so stay quiet.
  const muted = () => input.status.micOn && !S.headphones && st.mode !== 'listen';

  // ---------- controls ----------
  const tempoInput = $('[data-act="tempo"]');
  tempoInput.value = st.tempo;
  const syncControls = () => {
    el.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === st.mode));
    el.querySelectorAll('[data-part]').forEach((b) => {
      b.classList.toggle('on', st.parts[b.dataset.part]);
      b.disabled = !(has.H && has.F) || st.mode === 'listen';
    });
    $('.tv').textContent = Math.round(song.bpm * st.tempo) + ' bpm';
    const p = $('[data-act="play"]');
    p.textContent = st.playing ? '❚❚' : '▶';
    p.setAttribute('aria-label', st.playing ? 'Pause' : 'Play');
    const l = $('[data-act="loop"]');
    l.classList.toggle('on', st.loop > 0);
    l.textContent = st.loop === 2 ? '🔁+' : '🔁';
    l.title = ['Loop: off', 'Loop: on', 'Loop and speed up 5% after each pass of 90% or better'][st.loop];
    l.setAttribute('aria-label', l.title);
    l.disabled = !timed();
    $('[data-act="metro"]').classList.toggle('on', S.metronome);
    $('[data-act="score"]').classList.toggle('on', S.notation);
    strip.classList.toggle('hidden', !S.notation);
    input.spaceIsKick = st.playing;
  };
  el.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
    const wasPlaying = st.playing;
    if (wasPlaying) pause();
    st.mode = b.dataset.mode;
    seek(wasPlaying ? barStart(st.time) : st.finished ? 0 : Math.max(0, st.time));
    syncControls(); showIdleMsg();
  }));
  el.querySelectorAll('[data-part]').forEach((b) => b.addEventListener('click', () => {
    const p = b.dataset.part, other = p === 'H' ? 'F' : 'H';
    st.parts[p] = !st.parts[p];
    if (!st.parts.H && !st.parts.F) st.parts[other] = true;
    jump(barStart(st.time));
    syncControls();
  }));
  const setTempo = (t) => {
    const now = performance.now(), at = clockBeat(now);
    st.tempo = Math.round(Math.max(0.4, Math.min(1.5, t)) * 100) / 100;
    if (st.playing && timed()) anchor(at, now); // sounds already scheduled keep their times
    tempoInput.value = st.tempo;
    syncControls();
  };
  tempoInput.addEventListener('input', () => setTempo(+tempoInput.value));
  const act = (name, fn) => $(`[data-act="${name}"]`).addEventListener('click', fn);
  // After a mouse or touch click let go of the button, so Space starts the music instead of pressing it again
  $('.player-bar').addEventListener('click', (e) => { if (e.detail) e.target.closest('button')?.blur(); });
  tempoInput.addEventListener('change', () => tempoInput.blur());
  act('loop', () => { st.loop = (st.loop + 1) % 3; syncControls(); });
  act('metro', () => { S.metronome = !S.metronome; save(); syncControls(); });
  act('score', () => { S.notation = !S.notation; save(); syncControls(); });
  act('restart', () => restart());
  act('play', () => togglePlay());
  act('back', () => onExit && onExit());
  $('.progress').addEventListener('pointerdown', (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    jump(barStart(((e.clientX - r.left) / r.width) * len));
  });
  canvas.addEventListener('click', () => { if (!st.finished) togglePlay(); });

  const barStart = (t) => Math.max(0, Math.floor((t + EPS) / bpb) * bpb);
  function jump(t) {
    const was = st.playing;
    if (was) pause();
    seek(Math.min(t, len - bpb));
    if (was) play(); else showIdleMsg();
  }
  const onKey = (e) => {
    if (e.target?.closest?.('input, textarea, select, .modal') || e.metaKey || e.ctrlKey || e.altKey) return;
    const onButton = e.target?.closest?.('button, a');
    if (e.code === 'Space' && !st.playing && !onButton) {
      e.preventDefault();
      if (!e.repeat && !st.finished) play();
    } else if (e.code === 'Escape' || e.code === 'KeyP') { if (st.playing) pause(); }
    else if (e.code === 'Home') { e.preventDefault(); restart(); }
    else if (e.code === 'ArrowRight') jump(barStart(st.time) + bpb);
    else if (e.code === 'ArrowLeft') jump(Math.max(0, barStart(st.time) - bpb));
  };
  window.addEventListener('keydown', onKey);

  // ---------- engine ----------
  const required = (n) => st.mode !== 'listen' && st.parts[n.part];

  function buildGroups() {
    st.groups = [];
    for (const n of notes) {
      if (!required(n)) continue;
      const g = st.groups[st.groups.length - 1];
      if (g && Math.abs(g.start - n.start) < 0.03) g.notes.push(n);
      else st.groups.push({ start: n.start, notes: [n] });
    }
    for (const g of st.groups) g.remaining = new Set(g.notes);
  }
  const resetScore = () => { st.hits = 0; st.mistakes = 0; st.misses = 0; st.errs = []; };

  function seek(t) {
    st.time = t;
    st.finished = false;
    st.pass = 1;
    results.classList.add('hidden');
    for (const n of notes) { n.res = null; n.early = null; }
    st.from = t; // where playback last started
    st.scoreFrom = t; // notes before this point are not scored
    buildGroups();
    st.gi = st.groups.findIndex((g) => g.start >= t - EPS);
    if (st.gi < 0) st.gi = st.groups.length;
    st.ai = notes.findIndex((n) => n.start >= t - EPS);
    if (st.ai < 0) st.ai = notes.length;
    st.missPtr = st.ai;
    st.waiting = false;
    resetScore();
    draw();
  }

  function newBus() { if (bus) bus.stop(); bus = audio.makeBus(); }

  function play() {
    audio.ensureAudio();
    if (st.finished) seek(0);
    newBus();
    // Wait mode gives a short run-up; the others count in one bar (or half a beat with count-in off)
    const lead = !timed() ? 1 : S.countIn ? (bpb < 3 ? bpb * 2 : bpb) : 0.5;
    st.from = st.time;
    st.time -= lead;
    st.sched = st.time - EPS;
    st.playing = true;
    last = performance.now();
    anchor(st.time, last + (timed() ? 120 : 0));
    msg.textContent = '';
    if (document.activeElement && el.contains(document.activeElement)) document.activeElement.blur();
    syncControls();
    if (muted() && !st.toldQuiet) { st.toldQuiet = true; msg.innerHTML = '<div class="msg-box small">The app is silent while the microphone listens. Follow the falling notes, or turn on Headphones in Settings.</div>'; setTimeout(() => { if (st.playing) msg.textContent = ''; }, 3500); }
  }
  function pause() {
    if (!st.playing) return;
    st.playing = false;
    if (bus) { bus.stop(); bus = null; }
    // Resume from the top of this bar, so there is something to count into. Scores up to there are kept.
    const keep = { hits: st.hits, mistakes: st.mistakes, misses: st.misses, errs: st.errs };
    if (timed()) {
      const at = Math.max(st.from, barStart(st.time));
      for (const n of notes) if (n.start >= at - EPS && n.res) {
        if (n.res === 'hit') { keep.hits--; keep.errs = keep.errs.filter((x) => x.n !== n); } else keep.misses--;
        n.res = null;
      }
      st.time = at;
      st.missPtr = notes.findIndex((n) => n.start >= at - EPS);
      if (st.missPtr < 0) st.missPtr = notes.length;
    } else st.time = Math.max(0, st.time);
    Object.assign(st, keep);
    syncControls();
    showIdleMsg();
  }
  function restart() { if (st.playing) pause(); seek(0); play(); }
  function togglePlay() { st.playing ? pause() : play(); }

  function showIdleMsg() {
    if (st.playing || st.finished) { msg.textContent = ''; return; }
    const how = { wait: 'Wait mode: the music stops until you hit the drums that light up.', play: 'Play along in time. You get a count-in first.', listen: 'Listen and watch.' }[st.mode];
    msg.innerHTML = st.time <= 0
      ? `<div class="msg-box"><div class="big">Tap ▶ or press Space to start</div><div class="small">${how}</div></div>`
      : '<div class="msg-box"><div class="big">Paused</div></div>';
  }

  function flash(text, col) { st.flash = { text, col, t: performance.now() }; }

  function markHit(n, errMs) {
    n.res = 'hit'; n.err = errMs;
    st.hits++;
    st.errs.push({ n, ms: errMs });
  }

  function onHit(e) {
    const { lane, source, time } = e.detail;
    if (!st.playing || st.mode === 'listen') return;
    // A flam or a double-triggering pad gives two hits almost at once: count one
    if (time - (st.lastHit[lane] ?? -1e9) < 48) return;
    st.lastHit[lane] = time;
    const fits = (n) => lane === null || n.lane === lane;

    if (!timed()) {
      if (st.time < st.from - 0.6) return;
      const g = st.groups[st.gi];
      if (!g) return;
      const got = [...g.remaining].filter(fits);
      if (got.length) {
        for (const n of got) { g.remaining.delete(n); n.res = 'hit'; pads.feedback(n.lane, true); }
        st.hits += got.length;
        if (!g.remaining.size) { st.time = Math.max(st.time, g.start); st.gi++; st.waiting = false; }
      } else if (!g.notes.some(fits)) { st.mistakes++; pads.feedback(lane, false); }
      return;
    }

    const beat = clockBeat(time - S.latency), win = WINDOW * bps();
    if (beat < st.from - win) return; // still counting in
    let best = null, bd = Infinity, early = false;
    for (const n of notes) {
      if (n.start > beat + win) break;
      if (n.res || n.start < st.from - EPS || n.start < beat - win || !required(n) || !fits(n)) continue;
      const d = Math.abs(n.start - beat);
      if (d < bd) { bd = d; best = n; }
    }
    if (st.loop && beat > len - win) { // a slightly early hit on the first note of the next pass
      for (const n of notes) {
        if (n.start + len > beat + win) break;
        if (n.early !== null || !required(n) || !fits(n)) continue;
        const d = Math.abs(n.start + len - beat);
        if (d < bd) { bd = d; best = n; early = true; }
      }
    }
    if (!best) { st.mistakes++; pads.feedback(lane, false); flash('Extra hit', '#f87171'); return; }
    const errMs = ((beat - best.start - (early ? len : 0)) / bps()) * 1000;
    // The microphone can't tell drums apart, so one hit covers everything due at that moment
    const all = lane === null ? notes.filter((n) => Math.abs(n.start - best.start) < 0.03 && required(n) && (early ? n.early === null : !n.res)) : [best];
    for (const n of all) { if (early) n.early = errMs; else markHit(n, errMs); pads.feedback(n.lane, true); }
    const off = Math.abs(errMs);
    flash(off <= 30 ? 'Perfect' : off <= 65 ? 'Good' : errMs < 0 ? 'Early' : 'Late', off <= 65 ? HIT : '#fbbf24');
  }
  input.addEventListener('hit', onHit);

  const lowerBound = (arr, t) => { let a = 0, b = arr.length; while (a < b) { const m = (a + b) >> 1; if (arr[m].start < t) a = m + 1; else b = m; } return a; };
  const soundNote = (n, when) => (n.flam ? audio.flam : audio.drum)(n.voice, n.vel, when, bus);

  // Schedule every click, app-played drum and backing note between the last call and `AHEAD` from now.
  function schedule(now) {
    const from = st.sched, to = clockBeat(now) + AHEAD * bps();
    if (to <= from) return;
    st.sched = to;
    const at = (beat) => audio.audioTimeFor(perfOf(beat));
    const quiet = muted();
    for (let b = Math.ceil(from - EPS); b < to - EPS; b++) {
      if (b < from - EPS) continue;
      const counting = st.pass === 1 && b < st.from;
      if (!counting && (!S.metronome || quiet || (!st.loop && b >= len))) continue;
      if (!counting && opts.gap && Math.floor((((b % len) + len) % len) / bpb) % (opts.gap * 2) >= opts.gap) continue; // silent bars
      audio.click(((b % bpb) + bpb) % bpb === 0, at(b), bus);
    }
    if (quiet) return;
    for (let p = 0; p <= (st.loop ? 1 : 0); p++) {
      const lo = Math.max(from - p * len, p ? 0 : st.pass === 1 ? st.from : 0) - EPS, hi = to - p * len - EPS;
      if (hi <= lo) continue;
      for (let i = lowerBound(notes, lo); i < notes.length && notes[i].start < hi; i++) if (!required(notes[i])) soundNote(notes[i], at(notes[i].start + p * len));
      for (let i = lowerBound(song.backing, lo); i < song.backing.length && song.backing[i].start < hi; i++) {
        const n = song.backing[i];
        audio.tone(n.inst, n.midi, n.dur / bps(), n.vel, at(n.start + p * len), bus);
      }
    }
  }

  function countMisses(upTo) {
    while (st.missPtr < notes.length && notes[st.missPtr].start < upTo) {
      const n = notes[st.missPtr++];
      if (required(n) && !n.res && n.start >= st.from - EPS) { n.res = 'miss'; st.misses++; }
    }
  }

  function advance(now, dtSec) {
    if (timed()) {
      schedule(now);
      st.time = clockBeat(now);
      if (st.mode === 'play') countMisses(st.time - (WINDOW + 0.03) * bps());
      if (st.loop && st.time >= len) return wrap();
      if (st.time >= len + (WINDOW + 0.04) * bps()) finish();
      return;
    }
    const prev = st.time;
    let target = st.time + dtSec * bps();
    const g = st.groups[st.gi];
    if (g && target >= g.start) { target = Math.max(st.time, g.start); st.waiting = true; } else st.waiting = false;
    st.time = target;
    const pb = Math.floor(prev + EPS), nb = Math.floor(st.time + EPS);
    if (nb > pb && S.metronome && !muted()) audio.click(((nb % bpb) + bpb) % bpb === 0);
    while (st.ai < notes.length && notes[st.ai].start <= st.time + EPS) {
      const n = notes[st.ai++];
      if (!required(n) && !muted()) soundNote(n);
    }
    if (st.time >= len) finish();
  }

  function score() {
    const req = notes.filter((n) => required(n) && n.start >= st.scoreFrom - EPS).length;
    if (st.mode === 'listen' || !req) return { acc: 0, stars: 0 };
    const acc = Math.max(0, Math.min(1, st.mode === 'wait' ? st.hits / (st.hits + st.mistakes) : st.hits / (req + st.mistakes * 0.5)));
    return { acc, stars: acc >= 0.9 ? 3 : acc >= 0.75 ? 2 : acc >= 0.5 ? 1 : 0 };
  }
  function report(acc, stars) {
    const whole = st.scoreFrom <= EPS && st.parts.H === has.H && st.parts.F === has.F;
    if (opts.onResult) opts.onResult({ accuracy: acc, stars, mode: st.mode, whole, bpm: Math.round(song.bpm * st.tempo) });
  }

  // End of a looped pass: keep the clock running and start scoring again.
  function wrap() {
    countMisses(len);
    if (st.mode === 'play') {
      const { acc, stars } = score();
      report(acc, stars);
      flash(`Pass ${st.pass}: ${Math.round(acc * 100)}%`, acc >= 0.9 ? HIT : '#e8eefc');
      st.passResult = { acc, stars };
    }
    const faster = st.loop === 2 && st.mode === 'play' && st.passResult.acc >= 0.9;
    st.anchorBeat -= len; st.sched -= len; st.time -= len;
    st.pass++; st.from = 0; st.scoreFrom = 0; st.missPtr = 0;
    resetScore();
    for (const n of notes) {
      n.res = null;
      if (n.early !== null) { markHit(n, n.early); n.early = null; }
    }
    if (faster) setTempo(st.tempo + 0.05);
  }

  function finish() {
    st.playing = false;
    st.finished = true;
    if (bus) { const b = bus; bus = null; setTimeout(() => b.stop(), 1500); } // let the last crash ring
    syncControls();
    let { acc, stars } = score();
    if (lessonMode && st.mode !== 'listen') stars = Math.max(1, stars);
    report(acc, stars);
    results.innerHTML = `
      <div class="card">
        ${st.mode === 'listen' ? '<h2>That\'s how it goes</h2><p>Now try it yourself in Wait mode.</p>' : `
        <h2>${stars === 3 ? 'Brilliant!' : stars === 2 ? 'Great job!' : stars === 1 ? 'Nice work!' : 'Keep practising!'}</h2>
        <div class="stars-big">${starsHtml(stars)}</div>
        <div class="stats">
          <div><b>${Math.round(acc * 100)}%</b><span>accuracy</span></div>
          <div><b>${st.hits}</b><span>hits</span></div>
          <div><b>${st.mistakes}</b><span>${st.mode === 'wait' ? 'wrong drums' : 'extra hits'}</span></div>
          ${st.mode === 'play' ? `<div><b>${st.misses}</b><span>missed</span></div>` : ''}
        </div>
        ${st.mode === 'play' ? timingHtml(st.errs.map((x) => x.ms)) : '<p class="muted">Next, try <b>Play along</b> to work on your timing.</p>'}`}
        <div class="row">
          <button class="btn" data-r="retry">↻ Try again</button>
          ${st.mode !== 'play' ? `<button class="btn" data-r="next">${st.mode === 'listen' ? 'Wait mode' : 'Play along'}</button>` : ''}
          ${onDone ? `<button class="btn primary" data-r="done">${doneLabel} →</button>` : ''}
        </div>
      </div>`;
    results.classList.remove('hidden');
    results.querySelector('[data-r="retry"]').onclick = () => restart();
    const nx = results.querySelector('[data-r="next"]');
    if (nx) nx.onclick = () => { st.mode = st.mode === 'listen' ? 'wait' : 'play'; restart(); };
    const d = results.querySelector('[data-r="done"]');
    if (d) d.onclick = () => onDone({ accuracy: acc, stars: st.mode === 'listen' ? null : stars });
  }

  // ---------- drawing ----------
  let W = 0, H = 0, dpr = 1;
  const LINE = 30; // height of the hit line above the pads
  function resize() {
    dpr = window.devicePixelRatio || 1;
    W = stage.clientWidth; H = stage.clientHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    draw();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(stage);

  let lastMarks = '';
  function updateMarks() {
    const on = !timed() && st.groups[st.gi] ? [...st.groups[st.gi].remaining].map((n) => n.lane) : [];
    const key = on.join();
    if (key === lastMarks) return;
    lastMarks = key;
    pads.clearMarks('target');
    on.forEach((l) => pads.mark(l, 'target'));
  }

  let shownBar = -1;
  const stripW = { cur: 0 };
  function updateStrip() {
    if (!S.notation) return;
    const bar = Math.max(0, Math.min(song.bars - 1, Math.floor((st.time + EPS) / bpb)));
    const [a, b] = strip.querySelectorAll('.strip-bar');
    if (bar !== shownBar) {
      shownBar = bar;
      const mk = (i) => barSvg(barNotes(song, i), { bpb, compound: song.compound, first: true, color: true });
      a.innerHTML = mk(bar);
      const nextBar = bar + 1 < song.bars ? bar + 1 : st.loop ? 0 : -1;
      b.innerHTML = nextBar >= 0 ? mk(nextBar) : '';
      stripW.cur = 0;
    }
    if (!stripW.cur) { const r = a.firstElementChild.getBoundingClientRect(); stripW.cur = r.width; stripW.left = r.left - strip.getBoundingClientRect().left; }
    const x = stripW.left + (barX(Math.max(0, st.time) - bar * bpb, bpb, true) + 6 / 330) * stripW.cur;
    $('.cursor').style.transform = `translateX(${x}px)`;
  }
  const onResize = () => { stripW.cur = 0; };
  window.addEventListener('resize', onResize);

  function pill(x, y, w, hh, r) {
    cx.beginPath();
    if (cx.roundRect) cx.roundRect(x, y, w, hh, r); else cx.rect(x, y, w, hh);
  }

  function drawNote(n, start, t, ppb, pulse, isWaiting) {
    const y = H - LINE - (start - t) * ppb;
    const req = required(n);
    const col = n.res === 'hit' ? HIT : n.res === 'miss' ? MISS : LANES[n.lane].color;
    cx.globalAlpha = (req ? 1 : 0.4) * (n.ghost ? 0.6 : 1) * (n.res ? 0.7 : 1);
    if (isWaiting) { cx.shadowColor = col; cx.shadowBlur = 8 + 14 * pulse; }
    cx.fillStyle = col; cx.strokeStyle = col;
    if (n.lane === 'K') { // the kick is a bar right across, like the pedal underneath
      pill(4, y - 4, W - 8, 8, 4); cx.fill();
    } else {
      const g = pads.geo.get(n.lane), mid = (g.x + g.w / 2) * W;
      const w = Math.min(64, g.w * W * 0.8) * (n.ghost ? 0.65 : 1), hh = Math.min(22, w * 0.5) * (n.accent ? 1.2 : 1);
      if (LANES[n.lane].cymbal) {
        const r = hh * 0.62;
        cx.beginPath(); cx.arc(mid, y, r + 2, 0, 7);
        if (n.voice === 'O') { cx.lineWidth = 3.5; cx.stroke(); }
        else {
          cx.fill();
          cx.strokeStyle = 'rgba(11,17,32,.8)'; cx.lineWidth = 2.5;
          const k = r * 0.5;
          cx.beginPath(); cx.moveTo(mid - k, y - k); cx.lineTo(mid + k, y + k); cx.moveTo(mid + k, y - k); cx.lineTo(mid - k, y + k); cx.stroke();
          if (n.voice === 'P') { cx.shadowBlur = 0; cx.fillStyle = col; cx.fillRect(mid - r, y + r + 5, r * 2, 3); }
        }
      } else {
        if (n.flam) { pill(mid - w / 2 - 5, y + hh / 2 - 1, w * 0.45, 6, 3); cx.fill(); }
        pill(mid - w / 2, y - hh / 2, w, hh, hh / 2); cx.fill();
        if (n.voice === 'X') { cx.strokeStyle = 'rgba(11,17,32,.8)'; cx.lineWidth = 3; cx.beginPath(); cx.moveTo(mid - w * 0.3, y); cx.lineTo(mid + w * 0.3, y); cx.stroke(); }
      }
      if (n.accent) { cx.shadowBlur = 0; cx.strokeStyle = '#fff'; cx.lineWidth = 2; pill(mid - w / 2 - 2, y - hh / 2 - 2, w + 4, hh + 4, hh / 2 + 2); cx.stroke(); }
      if (n.stick && w > 15) {
        cx.shadowBlur = 0;
        const cym = LANES[n.lane].cymbal;
        cx.fillStyle = cym ? '#e8eefc' : 'rgba(11,17,32,.85)';
        cx.font = 'bold 13px system-ui, sans-serif'; cx.textAlign = 'center';
        cx.fillText(n.stick, cym ? mid + hh * 0.62 + 11 : mid, y + 4.5);
        cx.textAlign = 'left';
      }
    }
    cx.shadowBlur = 0; cx.globalAlpha = 1;
  }

  function draw() {
    if (!W || !H) return;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx.clearRect(0, 0, W, H);
    const t = st.time, now = performance.now();
    const visible = Math.max(2, (2.6 / (S.fallingZoom || 1)) * bps());
    const ppb = (H - LINE) / visible;
    const first = t - LINE / ppb, last_ = t + visible;
    // lanes
    for (const [l, g] of pads.geo) {
      cx.fillStyle = LANES[l].color; cx.globalAlpha = 0.05;
      cx.fillRect(g.x * W + 1, 0, g.w * W - 2, H);
    }
    cx.globalAlpha = 1;
    // beat and bar lines with the count
    cx.font = '600 12px system-ui, sans-serif';
    for (let b = Math.ceil(first); b <= last_; b++) {
      if (!st.loop && b > len) break;
      const y = Math.round(H - LINE - (b - t) * ppb), inBar = ((b % bpb) + bpb) % bpb;
      cx.fillStyle = inBar ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.28)';
      cx.fillRect(0, y, W, 1);
      if (b < len) { cx.fillStyle = inBar ? 'rgba(255,255,255,0.4)' : 'rgba(255,255,255,0.8)'; cx.fillText(String(inBar + 1), 5, y - 4); }
    }
    // hit line
    cx.fillStyle = 'rgba(232,238,252,0.85)';
    cx.fillRect(0, H - LINE - 1, W, 2);
    for (const [l, g] of pads.geo) {
      cx.strokeStyle = LANES[l].color; cx.globalAlpha = 0.55; cx.lineWidth = 2;
      cx.beginPath(); cx.arc((g.x + g.w / 2) * W, H - LINE, Math.min(15, g.w * W * 0.32), 0, 7); cx.stroke();
    }
    cx.globalAlpha = 1;
    // notes: the kick bars first, so the hands sit on top of them
    const pulse = 0.5 + 0.5 * Math.sin(now / 160);
    const waitingSet = !timed() && st.waiting && st.groups[st.gi] ? st.groups[st.gi].remaining : null;
    for (const kick of [true, false]) for (let p = 0; p <= (st.loop ? 1 : 0); p++) {
      for (let i = lowerBound(notes, first - p * len); i < notes.length && notes[i].start + p * len <= last_; i++) {
        const n = notes[i];
        if ((n.lane === 'K') === kick) drawNote(p ? { ...n, res: n.early !== null ? 'hit' : null } : n, n.start + p * len, t, ppb, pulse, waitingSet?.has(n));
      }
    }
    cx.textAlign = 'center';
    if (st.playing && timed() && st.pass === 1 && t < st.from - EPS) {
      const beat = Math.floor(t + EPS);
      cx.fillStyle = 'rgba(255,255,255,0.92)'; cx.font = 'bold 64px system-ui, sans-serif';
      if (beat < st.from) cx.fillText(String((((beat % bpb) + bpb) % bpb) + 1), W / 2, H / 2);
    }
    if (st.flash && now - st.flash.t < 650) {
      const k = (now - st.flash.t) / 650;
      cx.globalAlpha = 1 - k; cx.fillStyle = st.flash.col; cx.font = 'bold 22px system-ui, sans-serif';
      cx.fillText(st.flash.text, W / 2, H - LINE - 34 - k * 18);
      cx.globalAlpha = 1;
    }
    cx.textAlign = 'left';
    $('.fill').style.width = Math.max(0, Math.min(1, t / len)) * 100 + '%';
    updateMarks();
    updateStrip();
  }

  let raf = 0, last = performance.now();
  function loop() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (st.playing) advance(now, dt);
    draw();
    raf = requestAnimationFrame(loop);
  }

  const onVis = () => { if (document.hidden && st.playing) pause(); };
  document.addEventListener('visibilitychange', onVis);

  seek(0);
  syncControls();
  showIdleMsg();
  raf = requestAnimationFrame(loop);

  return {
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      input.spaceIsKick = false;
      input.removeEventListener('hit', onHit);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVis);
      if (bus) bus.stop();
      pads.destroy();
      el.remove();
    },
  };
}

// A small picture of where the hits landed around the beat, with a plain-words summary.
function timingHtml(errs) {
  if (errs.length < 4) return '';
  const mean = errs.reduce((a, b) => a + b, 0) / errs.length;
  const spread = Math.sqrt(errs.reduce((a, b) => a + (b - mean) ** 2, 0) / errs.length);
  const bins = Array(13).fill(0);
  for (const e of errs) bins[Math.max(0, Math.min(12, Math.round(e / 20) + 6))]++;
  const max = Math.max(...bins);
  const lean = Math.abs(mean) < 12 ? 'Right on the beat' : `You play about ${Math.abs(Math.round(mean))} ms ${mean < 0 ? 'early' : 'late'}`;
  const steady = spread < 22 ? 'and very steady' : spread < 40 ? 'and fairly steady' : 'and the gaps between hits vary a lot';
  return `<div class="timing"><div class="bins">${bins.map((b, i) => `<i class="${i === 6 ? 'mid' : ''}" style="height:${b ? Math.max(6, (b / max) * 100) : 2}%"></i>`).join('')}</div>
    <div class="bins-l"><span>early</span><span>on the beat</span><span>late</span></div><p>${lean}, ${steady}.</p>
    ${Math.abs(mean) > 35 ? '<p class="muted small">If you always see this, run the timing check in Settings.</p>' : ''}</div>`;
}
