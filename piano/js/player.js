// Falling-notes song player with Wait / Play-along / Listen modes and scoring.
import * as audio from './audio.js';
import { input } from './input.js';
import { PianoKeyboard, fitRange } from './keyboard.js';
import { data, save } from './store.js';
import { pc, isBlack } from './theory.js';
import { h, starsHtml } from './ui.js';

const COLORS = {
  R: ['#38bdf8', '#0284c7'], // [white-key note, black-key note]
  L: ['#fb923c', '#c2410c'],
  hit: '#4ade80',
  miss: '#f87171',
};

export function mountPlayer(root, song, opts = {}) {
  const { onExit, onDone, lessonMode = false, doneLabel = 'Continue' } = opts;
  const S = data.settings;
  const hasHand = { R: song.notes.some((n) => n.hand === 'R'), L: song.notes.some((n) => n.hand === 'L') };
  const st = {
    time: 0, playing: false, finished: false,
    mode: opts.mode || 'wait',
    hands: { R: hasHand.R, L: hasHand.L, ...(opts.hands || {}) },
    tempo: opts.tempo || 1,
    waiting: false, gi: 0, groups: [], ai: 0, missPtr: 0,
    hits: 0, mistakes: 0, misses: 0,
    sounding: new Set(),
    recentAuto: [], // [{pc, t}] to filter mic echo of the app's own sound
  };
  const notes = song.notes.map((n, i) => ({ ...n, i, res: null }));
  const bpb = song.beatsPerBar || 4;

  // ---------- DOM ----------
  const el = h(`
    <div class="player">
      <div class="player-bar">
        <button class="icon-btn" data-act="back" title="Back">←</button>
        <div class="p-title"><div class="t">${esc(song.title)}</div><div class="c">${esc(song.composer || '')}</div></div>
        <div class="seg" data-grp="mode">
          <button data-mode="wait" title="The music waits for you to play the right notes">Wait</button>
          <button data-mode="play" title="Play along in time">Play along</button>
          <button data-mode="listen" title="Just listen and watch">Listen</button>
        </div>
        <div class="seg hands">
          <button data-hand="L" title="Left hand">LH</button>
          <button data-hand="R" title="Right hand">RH</button>
        </div>
        <label class="tempo" title="Tempo"><span class="turtle">🐢</span> <input type="range" min="0.25" max="1.5" step="0.05" data-act="tempo"> <span class="tv"></span></label>
        <button class="icon-btn toggle" data-act="metro" title="Metronome">♩</button>
        <button class="icon-btn" data-act="restart" title="Restart (R)">⟲</button>
        <button class="play-btn" data-act="play" title="Play / pause (Space)">▶</button>
      </div>
      <div class="stage">
        <canvas></canvas>
        <div class="stage-msg"></div>
        <div class="results hidden"></div>
      </div>
      <div class="progress" title="Click to jump"><div class="fill"></div></div>
      <div class="kbd-wrap"></div>
    </div>`);
  root.appendChild(el);
  const $ = (s) => el.querySelector(s);
  const canvas = $('canvas'), cx = canvas.getContext('2d');
  const stage = $('.stage'), msg = $('.stage-msg'), results = $('.results');
  const [lo, hi] = fitRange(song.notes.map((n) => n.midi), 25);
  const kb = new PianoKeyboard($('.kbd-wrap'), { lo, hi });

  // ---------- controls ----------
  const tempoInput = $('[data-act="tempo"]');
  tempoInput.value = st.tempo;
  const syncControls = () => {
    el.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === st.mode));
    el.querySelectorAll('[data-hand]').forEach((b) => {
      b.classList.toggle('on', st.hands[b.dataset.hand]);
      b.disabled = !hasHand[b.dataset.hand] || st.mode === 'listen';
    });
    $('.tv').textContent = Math.round(st.tempo * 100) + '%';
    $('[data-act="play"]').textContent = st.playing ? '❚❚' : '▶';
    $('[data-act="metro"]').classList.toggle('on', S.metronome);
  };
  el.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => {
    st.mode = b.dataset.mode;
    seek(st.time > 0 ? st.time : 0);
    syncControls();
    showIdleMsg();
  }));
  el.querySelectorAll('[data-hand]').forEach((b) => b.addEventListener('click', () => {
    const hnd = b.dataset.hand;
    st.hands[hnd] = !st.hands[hnd];
    if (!st.hands.R && !st.hands.L) st.hands[hnd === 'R' ? 'L' : 'R'] = hasHand[hnd === 'R' ? 'L' : 'R'] || true;
    seek(Math.max(0, st.time));
    syncControls();
  }));
  tempoInput.addEventListener('input', () => { st.tempo = +tempoInput.value; syncControls(); });
  $('[data-act="metro"]').addEventListener('click', () => { S.metronome = !S.metronome; save(); syncControls(); });
  $('[data-act="restart"]').addEventListener('click', () => restart());
  $('[data-act="play"]').addEventListener('click', () => togglePlay());
  $('[data-act="back"]').addEventListener('click', () => onExit && onExit());
  $('.progress').addEventListener('pointerdown', (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const beat = ((e.clientX - r.left) / r.width) * song.totalBeats;
    seek(Math.max(0, Math.floor(beat / bpb) * bpb));
  });
  canvas.addEventListener('click', () => { if (!st.finished) togglePlay(); });

  const onKey = (e) => {
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
    else if (e.code === 'KeyR' && !e.metaKey && !e.ctrlKey) restart();
    else if (e.code === 'ArrowRight') seek(Math.floor(st.time / bpb + 1) * bpb);
    else if (e.code === 'ArrowLeft') seek(Math.max(0, Math.floor(st.time / bpb - 1) * bpb));
  };
  window.addEventListener('keydown', onKey);

  // ---------- engine ----------
  const required = (n) => st.mode !== 'listen' && st.hands[n.hand];
  const EPS = 1e-4;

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

  function stopSounding() {
    for (const n of st.sounding) audio.noteOff(n.midi);
    st.sounding.clear();
  }

  function seek(t) {
    stopSounding();
    st.time = t;
    st.finished = false;
    results.classList.add('hidden');
    for (const n of notes) if (n.start >= t - EPS) n.res = null;
    buildGroups();
    st.gi = st.groups.findIndex((g) => g.start >= t - EPS);
    if (st.gi < 0) st.gi = st.groups.length;
    st.ai = notes.findIndex((n) => n.start >= t - EPS);
    if (st.ai < 0) st.ai = notes.length;
    st.missPtr = st.ai;
    st.waiting = false;
    if (t <= 0) { st.hits = 0; st.mistakes = 0; st.misses = 0; }
    draw();
  }

  function restart() {
    seek(0);
    play();
  }

  function play() {
    audio.ensureAudio();
    if (st.finished) seek(0);
    if (st.time <= 0 && S.countIn && st.mode !== 'wait') st.time = -bpb;
    else if (st.time <= 0) st.time = -1;
    st.playing = true;
    last = performance.now();
    msg.textContent = '';
    syncControls();
  }
  function pause() {
    st.playing = false;
    stopSounding();
    syncControls();
    showIdleMsg();
  }
  function togglePlay() { st.playing ? pause() : play(); }

  function showIdleMsg() {
    if (st.playing || st.finished) { msg.textContent = ''; return; }
    msg.innerHTML = st.time <= 0
      ? `<div class="msg-box"><div class="big">Tap ▶ or press Space to start</div><div class="small">${st.mode === 'wait' ? 'Wait mode: the music pauses until you play the highlighted keys.' : st.mode === 'play' ? 'Play along in time – you get a one-bar count-in.' : 'Listen and watch.'}</div></div>`
      : '<div class="msg-box"><div class="big">Paused</div></div>';
  }

  function onNoteOn(e) {
    const { midi, source } = e.detail;
    if (!st.playing || st.mode === 'listen' || st.time < 0) return;
    const now = performance.now();
    if (source === 'mic') {
      // ignore the microphone hearing our own accompaniment
      st.recentAuto = st.recentAuto.filter((r) => now - r.t < 700);
      if (st.recentAuto.some((r) => r.pc === pc(midi))) return;
    }
    const lenient = source === 'mic' && S.micAnyOctave;
    const match = (n) => n.midi === midi || (lenient && pc(n.midi) === pc(midi));

    if (st.mode === 'wait') {
      const g = st.groups[st.gi];
      if (g) { // wait mode is about the right notes, not timing: the next chord is always accepted
        const n = [...g.remaining].find(match);
        if (n) {
          g.remaining.delete(n); n.res = 'hit'; st.hits++;
          kb.feedback(midi, true);
          if (!g.remaining.size) { st.gi++; st.waiting = false; }
          return;
        }
        if (g.notes.some(match)) return; // re-pressed a note already played
      }
      // A note from the group just finished (e.g. mic re-detecting) is not a mistake
      const prev = st.groups[st.gi - 1];
      if (prev && prev.notes.some(match) && st.time - prev.start < 0.5) return;
      st.mistakes++;
      kb.feedback(midi, false);
    } else {
      const bps = (song.bpm / 60) * st.tempo;
      const win = Math.max(0.2, (source === 'mic' ? 0.3 : 0.18) * bps);
      let best = null, bd = Infinity;
      for (let i = Math.max(0, st.missPtr - 20); i < notes.length; i++) {
        const n = notes[i];
        if (n.start > st.time + win) break;
        if (n.res || !required(n) || !match(n)) continue;
        const d = Math.abs(n.start - st.time);
        if (d <= win && d < bd) { bd = d; best = n; }
      }
      if (best) { best.res = 'hit'; st.hits++; kb.feedback(midi, true); }
      else { st.mistakes++; kb.feedback(midi, false); }
    }
  }
  input.addEventListener('noteon', onNoteOn);

  function advance(dtSec) {
    const bps = (song.bpm / 60) * st.tempo;
    const prev = st.time;
    let target = st.time + dtSec * bps;
    if (st.mode === 'wait' && st.time >= 0 - EPS) {
      let g = st.groups[st.gi];
      while (g && !g.remaining.size && g.start <= target) { st.gi++; g = st.groups[st.gi]; }
      if (g && target >= g.start - EPS) { target = Math.max(st.time, g.start - EPS); st.waiting = true; }
      else st.waiting = false;
    }
    st.time = target;

    // metronome / count-in
    const pb = Math.floor(prev + EPS), nb = Math.floor(st.time + EPS);
    if (nb > pb && (st.time < 0 || S.metronome)) audio.click(((nb % bpb) + bpb) % bpb === 0);

    // auto-played notes (listen mode / the hand you are not practising)
    while (st.ai < notes.length && notes[st.ai].start <= st.time) {
      const n = notes[st.ai++];
      if (!required(n)) {
        audio.noteOn(n.midi, n.hand === 'L' ? 0.55 : 0.7);
        st.sounding.add(n);
        st.recentAuto.push({ pc: pc(n.midi), t: performance.now() });
      }
    }
    for (const n of st.sounding) {
      if (n.start + n.dur <= st.time) { audio.noteOff(n.midi); st.sounding.delete(n); }
    }
    // missed notes in play-along mode
    if (st.mode === 'play') {
      const win = Math.max(0.2, 0.3 * bps);
      while (st.missPtr < notes.length && notes[st.missPtr].start < st.time - win) {
        const n = notes[st.missPtr++];
        if (required(n) && !n.res) { n.res = 'miss'; st.misses++; }
      }
    }
    if (st.time >= song.totalBeats + 0.25) finish();
  }

  function finish() {
    st.playing = false;
    st.finished = true;
    stopSounding();
    syncControls();
    const req = notes.filter(required).length;
    let acc = 0, stars = 0;
    if (st.mode !== 'listen' && req) {
      acc = st.mode === 'wait' ? req / (req + st.mistakes) : st.hits / (req + st.mistakes * 0.5);
      acc = Math.max(0, Math.min(1, acc));
      stars = acc >= 0.9 ? 3 : acc >= 0.75 ? 2 : acc >= 0.5 ? 1 : 0;
      if (lessonMode) stars = Math.max(stars, 1);
    }
    const full = st.hands.R === hasHand.R && st.hands.L === hasHand.L;
    if (opts.onResult) opts.onResult({ accuracy: acc, stars, mode: st.mode, bothHands: full });
    results.innerHTML = `
      <div class="card">
        ${st.mode === 'listen' ? '<h2>Finished listening</h2><p>Now try it yourself in Wait mode.</p>' : `
        <h2>${stars === 3 ? 'Brilliant!' : stars === 2 ? 'Great job!' : stars === 1 ? 'Nice work!' : 'Keep practising!'}</h2>
        <div class="stars-big">${starsHtml(stars)}</div>
        <div class="stats">
          <div><b>${Math.round(acc * 100)}%</b><span>accuracy</span></div>
          <div><b>${st.hits}</b><span>notes hit</span></div>
          <div><b>${st.mistakes}</b><span>wrong notes</span></div>
          ${st.mode === 'play' ? `<div><b>${st.misses}</b><span>missed</span></div>` : ''}
        </div>
        ${st.mode === 'wait' ? '<p class="muted">Tip: once it feels easy, try <b>Play along</b> mode.</p>' : ''}`}
        <div class="row">
          <button class="btn" data-r="retry">↻ Try again</button>
          ${onDone ? `<button class="btn primary" data-r="done">${doneLabel} →</button>` : ''}
        </div>
      </div>`;
    results.classList.remove('hidden');
    results.querySelector('[data-r="retry"]').onclick = () => restart();
    const d = results.querySelector('[data-r="done"]');
    if (d) d.onclick = () => onDone({ accuracy: acc, stars });
  }

  // ---------- drawing ----------
  let W = 0, H = 0, dpr = 1;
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
  function updateKeyMarks() {
    const targets = [];
    if (st.mode === 'wait') {
      const g = st.groups[st.gi];
      if (g) for (const n of g.remaining) targets.push(n);
    } else if (st.mode === 'play') {
      for (let i = Math.max(0, st.missPtr - 8); i < notes.length && notes[i].start <= st.time + 0.05; i++) {
        const n = notes[i];
        if (required(n) && !n.res && n.start + n.dur > st.time) targets.push(n);
      }
    }
    const autos = [...st.sounding];
    const key = targets.map((n) => n.i).join(',') + '|' + autos.map((n) => n.i).join(',');
    if (key === lastMarks) return;
    lastMarks = key;
    kb.clearMarks('target', 'tR', 'tL', 'auto', 'aR', 'aL');
    for (const n of targets) { kb.mark(n.midi, 'target'); kb.mark(n.midi, 't' + n.hand); if (n.finger) kb.setFinger(n.midi, n.finger); }
    for (const n of autos) { kb.mark(n.midi, 'auto'); kb.mark(n.midi, 'a' + n.hand); }
  }

  function roundRect(x, y, w, hh, r) {
    r = Math.min(r, w / 2, hh / 2);
    cx.beginPath();
    cx.moveTo(x + r, y);
    cx.arcTo(x + w, y, x + w, y + hh, r);
    cx.arcTo(x + w, y + hh, x, y + hh, r);
    cx.arcTo(x, y + hh, x, y, r);
    cx.arcTo(x, y, x + w, y, r);
    cx.closePath();
  }

  function draw() {
    if (!W) return;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cx.clearRect(0, 0, W, H);
    const bps = (song.bpm / 60) * st.tempo;
    const secondsVisible = 3.2 / (S.fallingZoom || 1);
    const beatsVisible = Math.max(2, secondsVisible * bps);
    const ppb = H / beatsVisible;
    const t = st.time;

    // key lanes
    for (const [m, g] of kb.geo) {
      if (!g.black && (m % 12 === 0 || m % 12 === 5)) {
        cx.fillStyle = m % 12 === 0 ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.035)';
        cx.fillRect(Math.round(g.x * W), 0, 1, H);
      }
    }
    // bar lines
    cx.font = '11px system-ui, sans-serif';
    for (let b = Math.ceil(Math.max(0, t) / bpb) * bpb; ; b += bpb) {
      const y = H - (b - t) * ppb;
      if (y < 0) break;
      cx.fillStyle = 'rgba(255,255,255,0.12)';
      cx.fillRect(0, Math.round(y), W, 1);
      cx.fillStyle = 'rgba(255,255,255,0.35)';
      cx.fillText(String(b / bpb + 1), 6, y - 4);
    }
    // notes
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 160);
    const waitingSet = st.mode === 'wait' && st.groups[st.gi] ? st.groups[st.gi].remaining : null;
    for (const n of notes) {
      if (n.start > t + beatsVisible) break;
      if (n.start + n.dur < t - 0.5) continue;
      const g = kb.geo.get(n.midi);
      if (!g) continue;
      const pad = g.black ? 0.5 : 1.5;
      const x = g.x * W + pad, w = g.w * W - pad * 2;
      const yb = H - (n.start - t) * ppb;
      const yt = H - (n.start + n.dur - t) * ppb;
      const hh = Math.max(6, yb - yt - 2);
      const req = required(n);
      let col = COLORS[n.hand][g.black ? 1 : 0];
      if (n.res === 'hit') col = COLORS.hit;
      else if (n.res === 'miss') col = COLORS.miss;
      cx.globalAlpha = req ? 1 : 0.38;
      if (waitingSet && waitingSet.has(n) && st.waiting) {
        cx.shadowColor = col; cx.shadowBlur = 10 + 14 * pulse;
      }
      cx.fillStyle = col;
      roundRect(x, yb - hh, w, hh, 5);
      cx.fill();
      cx.shadowBlur = 0;
      if (n.finger && req && w > 11 && hh > 16) {
        cx.fillStyle = 'rgba(0,0,0,0.55)';
        cx.font = `bold ${Math.min(14, w * 0.7)}px system-ui, sans-serif`;
        cx.textAlign = 'center';
        cx.fillText(n.finger, x + w / 2, yb - 6);
        cx.textAlign = 'left';
      }
      cx.globalAlpha = 1;
    }
    // now line
    const grd = cx.createLinearGradient(0, H - 10, 0, H);
    grd.addColorStop(0, 'rgba(56,189,248,0)');
    grd.addColorStop(1, 'rgba(56,189,248,0.55)');
    cx.fillStyle = grd;
    cx.fillRect(0, H - 10, W, 10);
    if (t < 0 && st.playing && st.mode !== 'wait') {
      cx.fillStyle = 'rgba(255,255,255,0.9)';
      cx.font = 'bold 64px system-ui, sans-serif';
      cx.textAlign = 'center';
      cx.fillText(String(Math.floor(-t) + 1 > bpb ? bpb : Math.ceil(-t)), W / 2, H / 2);
      cx.textAlign = 'left';
    }
    $('.fill').style.width = Math.max(0, Math.min(1, t / song.totalBeats)) * 100 + '%';
    updateKeyMarks();
  }

  let raf = 0, last = performance.now();
  function loop(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (st.playing) advance(dt);
    draw();
    raf = requestAnimationFrame(loop);
  }
  raf = requestAnimationFrame(loop);

  const onVis = () => { if (document.hidden && st.playing) pause(); };
  document.addEventListener('visibilitychange', onVis);

  seek(0);
  syncControls();
  showIdleMsg();

  return {
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      input.removeEventListener('noteon', onNoteOn);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onVis);
      stopSounding();
      kb.destroy();
      el.remove();
    },
  };
}

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
