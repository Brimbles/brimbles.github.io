// App shell: routing and pages.
import * as audio from './audio.js';
import { input, micGate } from './input.js';
import { DrumKit } from './kit.js';
import { mountPlayer } from './player.js';
import { mountQuiz } from './quiz.js';
import { UNITS, ALL_LESSONS, SCORES, findLesson } from './lessons.js';
import { allSongs, findSong, parseSongText, addCustomSong, deleteCustomSong } from './songs.js';
import { parseMidiFile, buildFromMidi } from './midifile.js';
import { scoreHtml } from './notation.js';
import { VOICES } from './drums.js';
import { data, save, recordLesson, recordSong, streak, exportBackup, importBackup, resetProgress, loadCustomSongs } from './store.js';
import { h, esc, starsHtml, toast, ask } from './ui.js';

const view = document.getElementById('view');
const framed = window.self !== window.top;
let cleanup = null;

audio.installUnlock();

// ---------------- header input controls ----------------
const midiBtn = document.getElementById('midi-btn');
const micBtn = document.getElementById('mic-btn');
function refreshInputs() {
  const s = input.status;
  midiBtn.hidden = !s.midiSupported;
  micBtn.hidden = !s.micSupported;
  midiBtn.classList.toggle('on', s.midiDevices.length > 0);
  midiBtn.querySelector('span').textContent = !s.midiEnabled ? 'MIDI' : s.midiDevices.length ? s.midiDevices[0].replace(/\s*(MIDI|Port).*$/i, '').slice(0, 18) || 'MIDI' : 'No device';
  midiBtn.title = s.midiEnabled ? (s.midiDevices.join(', ') || 'No MIDI device found. Plug one in.') : 'Connect an electronic kit';
  micBtn.classList.toggle('on', s.micOn);
  micBtn.querySelector('span').textContent = s.micOn ? 'Listening' : 'Mic';
}
const remember = (v) => { try { return v === undefined ? localStorage.getItem('opendrums:midi') : localStorage.setItem('opendrums:midi', v); } catch { return null; } };
async function connectMidi() {
  try {
    await input.enableMidi();
    remember('1');
    toast(input.status.midiDevices.length ? `Connected: ${input.status.midiDevices.join(', ')}` : 'MIDI is ready. Plug in your kit.');
  } catch (e) { toast(e.message, 'bad'); }
}
async function toggleMic() {
  if (input.status.micOn) { input.disableMic(); toast('Microphone off'); return; }
  try { await input.enableMic(); toast(data.settings.headphones ? 'Listening for your hits' : 'Listening. The app stays quiet so it doesn\'t hear itself.'); }
  catch (e) { toast(e.name === 'NotAllowedError' ? 'Microphone permission was denied' : e.message, 'bad'); }
}
midiBtn.onclick = connectMidi;
micBtn.onclick = toggleMic;
input.addEventListener('status', refreshInputs);
refreshInputs();
// Reconnect MIDI automatically if it was used before (Chrome remembers permission)
if (remember() === '1' && input.status.midiSupported) input.enableMidi().catch(() => {});

// ---------------- router ----------------
const routes = { '': homePage, lessons: lessonsPage, lesson: lessonPage, songs: songsPage, play: playPage, free: freePlayPage, add: addSongPage, settings: settingsPage };

function route() {
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  view.innerHTML = '';
  const [name, ...args] = location.hash.replace(/^#\/?/, '').split('/');
  const page = routes[name] || homePage;
  const tab = { lesson: 'lessons', play: 'songs', add: 'songs' }[name] || name;
  document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#/' + tab));
  window.scrollTo(0, 0);
  cleanup = page(view, ...args.map(decodeURIComponent)) || null;
}
window.addEventListener('hashchange', route);
const go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };

// ---------------- pages ----------------
function homePage(root) {
  const done = ALL_LESSONS.filter((l) => data.lessons[l.id]?.done).length;
  const next = ALL_LESSONS.find((l) => !data.lessons[l.id]?.done) || ALL_LESSONS[0];
  const s = input.status;
  root.appendChild(h(`
    <div class="page home">
      <section class="hero">
        <div>
          <h1>Learn drums.<br><span class="grad">Free, forever.</span></h1>
          <p class="lead">Interactive lessons, grooves, rudiments, fills and songs. Plug in an electronic kit, let the app listen through your microphone, or play on screen.</p>
          <div class="row">
            <a class="btn primary big" href="#/lesson/${next.id}">${done ? 'Continue' : 'Start'}: ${esc(next.title)} →</a>
            <a class="btn big" href="#/songs">Grooves and songs</a>
          </div>
        </div>
        <div class="hero-kit"></div>
      </section>
      <div class="hero-stats">
        <div class="stat"><b>${done}/${ALL_LESSONS.length}</b><span>lessons done</span></div>
        <div class="stat"><b>${Object.keys(data.songs).length}</b><span>grooves and songs played</span></div>
        <div class="stat"><b>${streak()}🔥</b><span>day streak</span></div>
      </div>
      <section>
        <h2>How will you play?</h2>
        <div class="grid3">
          ${s.midiSupported || !framed ? '<button class="card choice" data-in="midi"><div class="ic">🥁</div><h3>Electronic kit (MIDI / USB)</h3><p>Most accurate. Works in Chrome and Edge on Windows and Mac. Connect with a USB cable.</p></button>' : ''}
          ${s.micSupported || !framed ? '<button class="card choice" data-in="mic"><div class="ic">🎤</div><h3>Acoustic kit or practice pad (microphone)</h3><p>Works everywhere, including iPad. Hears when you hit, but not which drum.</p></button>' : ''}
          <a class="card choice" href="#/free"><div class="ic">👆</div><h3>On-screen pads or computer keys</h3><p><kbd>Space</kbd> is the kick, <kbd>F</kbd> the snare and <kbd>J</kbd> the hi-hat. The rest are written on the pads.</p></a>
        </div>
      </section>
      <section>
        <h2>Your course</h2>
        <div class="units">${UNITS.map((u) => {
          const n = u.lessons.filter((l) => data.lessons[l.id]?.done).length;
          return `<a class="card unit" href="#/lessons"><div class="ic">${u.icon}</div><div><h3>${esc(u.title)}</h3><div class="bar"><i style="width:${(n / u.lessons.length) * 100}%"></i></div><span class="muted">${n}/${u.lessons.length} lessons</span></div></a>`;
        }).join('')}</div>
      </section>
    </div>`));
  const kit = new DrumKit(root.querySelector('.hero-kit'));
  const midi = root.querySelector('[data-in="midi"]'), mic = root.querySelector('[data-in="mic"]');
  if (midi) midi.onclick = connectMidi;
  if (mic) mic.onclick = () => { if (!input.status.micOn) toggleMic(); else toast('The microphone is already on'); };
  return () => kit.destroy();
}

function lessonsPage(root) {
  root.appendChild(h(`
    <div class="page">
      <h1>Lessons</h1>
      <p class="lead">A step-by-step course from your very first hit to blues, funk and bossa nova. Go in order, or jump to anything.</p>
      ${UNITS.map((u, ui) => `
        <section class="unit-block">
          <h2>${u.icon} Unit ${ui + 1}: ${esc(u.title)}</h2>
          <div class="lesson-list">
            ${u.lessons.map((l) => {
              const r = data.lessons[l.id];
              return `<a class="card lesson ${r?.done ? 'done' : ''}" href="#/lesson/${l.id}">
                <div class="l-title">${esc(l.title)}</div>
                <div class="l-meta"><span class="muted">${l.steps.length} steps · ~${l.mins} min</span><span class="stars">${starsHtml(r?.stars || 0)}</span></div>
              </a>`;
            }).join('')}
          </div>
        </section>`).join('')}
    </div>`));
}

function lessonPage(root, id) {
  const lesson = findLesson(id);
  if (!lesson) { go('#/lessons'); return; }
  let stepIdx = 0, current = null;
  const stars = [];
  const wrap = h('<div class="lesson-run"><div class="steps-bar"></div><div class="step-host"></div></div>');
  root.appendChild(wrap);
  const bar = wrap.querySelector('.steps-bar'), host = wrap.querySelector('.step-host');
  const exit = () => go('#/lessons');

  function renderBar() {
    const n = lesson.steps.length;
    bar.innerHTML = `<a class="icon-btn" href="#/lessons" title="Back to lessons" aria-label="Back to lessons">←</a><div class="lt">${esc(lesson.title)}</div>
      <div class="pips" aria-label="Step ${Math.min(stepIdx + 1, n)} of ${n}">${lesson.steps.map((s, i) => `<span class="pip ${i < stepIdx ? 'done' : i === stepIdx ? 'cur' : ''}"></span>`).join('')}</div>
      ${stepIdx < n ? '<button class="btn small ghost" data-skip>Skip</button>' : ''}`;
    const sk = bar.querySelector('[data-skip]');
    if (sk) sk.onclick = () => { stepIdx++; show(); };
  }
  function next(res) {
    if (res && res.stars != null) stars.push(res.stars);
    stepIdx++;
    show();
  }
  function show() {
    if (current) { current.destroy(); current = null; }
    host.innerHTML = '';
    renderBar();
    const step = lesson.steps[stepIdx];
    document.body.classList.toggle('immersive', !!step && step.type !== 'text');
    if (!step) return complete();
    const label = stepIdx === lesson.steps.length - 1 ? 'Finish' : 'Next step';
    if (step.type === 'text') {
      const card = h(`<div class="page narrow"><div class="card prose">${step.html}<div class="row end"><button class="btn primary big" data-next>${label} →</button></div></div></div>`);
      host.appendChild(card);
      host.scrollTop = 0; window.scrollTo(0, 0);
      const kits = [...card.querySelectorAll('.mini-kit')].map((d) => new DrumKit(d));
      let stop = null;
      card.querySelectorAll('.mini-score').forEach((d) => {
        const { song, counts } = SCORES[+d.dataset.score];
        d.innerHTML = scoreHtml(song, { counts }) + '<button class="btn small">▶ Hear it</button>';
        d.querySelector('button').onclick = () => {
          if (stop) stop();
          const twice = { ...song, notes: [...song.notes, ...song.notes.map((n) => ({ ...n, start: n.start + song.totalBeats }))] };
          stop = audio.playSong(twice);
        };
      });
      card.querySelector('[data-next]').onclick = () => next();
      current = { destroy: () => { if (stop) stop(); kits.forEach((k) => k.destroy()); } };
    } else if (step.type === 'play') {
      current = mountPlayer(host, step.song, { lessonMode: true, onExit: exit, onDone: next, doneLabel: label, mode: step.mode, tempo: step.tempo, gap: step.gap });
    } else current = mountQuiz(host, { ...step, onDone: next, onExit: exit, doneLabel: label });
  }
  function complete() {
    // Steps that were skipped don't count, but a lesson with nothing finished isn't done
    const graded = lesson.steps.filter((s) => s.type !== 'text').length;
    const s = stars.length ? Math.max(1, Math.min(3, Math.round(stars.reduce((a, b) => a + b, 0) / graded))) : 0;
    if (s) recordLesson(lesson.id, s);
    const nxt = ALL_LESSONS[ALL_LESSONS.indexOf(lesson) + 1];
    host.appendChild(h(`<div class="page narrow"><div class="card center celebrate">
      <div class="ic">${s ? '🎉' : '👋'}</div><h1>${s ? 'Lesson complete!' : 'Lesson skipped'}</h1>
      ${s ? `<div class="stars-big">${starsHtml(s)}</div>` : '<p class="lead">Finish at least one exercise to earn stars.</p>'}
      <p class="lead">${esc(lesson.title)}</p>
      <div class="row center">
        <a class="btn" href="#/lessons">All lessons</a>
        ${nxt ? `<a class="btn primary big" href="#/lesson/${nxt.id}">Next: ${esc(nxt.title)} →</a>` : '<a class="btn primary big" href="#/songs">Play some songs →</a>'}
      </div></div></div>`));
  }
  show();
  return () => { if (current) current.destroy(); document.body.classList.remove('immersive'); };
}

function songsPage(root) {
  const songs = allSongs();
  const levels = ['', 'Beginner', 'Easy', 'Intermediate', 'Advanced', 'Expert'];
  const card = (s) => {
    const r = data.songs[s.id];
    return `<div class="card song">
      <a class="song-main" href="#/play/${encodeURIComponent(s.id)}">
        <div class="s-title">${esc(s.title)}</div>
        <div class="muted">${esc(s.about || s.by || 'Your groove')}</div>
        <div class="s-meta"><span class="lvl l${Math.min(5, s.level)}">${levels[Math.min(5, s.level)] || 'Custom'}</span><span class="muted">${s.bpm} bpm</span><span class="stars">${starsHtml(r?.stars || 0)}</span>${r ? `<span class="muted">best ${Math.round(r.best * 100)}%${r.topBpm ? `, ${r.topBpm} bpm` : ''}</span>` : ''}</div>
      </a>
      ${s.custom ? `<div class="s-tools">${s.text ? `<a class="btn small" href="#/add/${encodeURIComponent(s.id)}">Edit</a>` : ''}<button class="btn small danger" data-del="${esc(s.id)}">Delete</button></div>` : ''}
    </div>`;
  };
  const group = (kind, title, lead) => {
    const list = songs.filter((s) => s.kind === kind);
    return list.length ? `<section class="unit-block"><h2>${title}</h2><p class="muted">${lead}</p><div class="song-grid">${list.map(card).join('')}</div></section>` : '';
  };
  root.appendChild(h(`
    <div class="page">
      <div class="row between"><h1>Grooves and songs</h1><a class="btn primary" href="#/add">＋ Make your own</a></div>
      <p class="lead">Use <b>Wait mode</b> to learn at your own pace, then <b>Play along</b> to test your timing. Press 🔁 to loop, and again to speed up as you improve.</p>
      ${group('mine', 'Your grooves', 'Saved in this browser.')}
      ${group('song', 'Songs', 'Full songs with a backing band.')}
      ${group('groove', 'Groove library', 'Short patterns to loop until they feel easy.')}
    </div>`));
  root.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
    if (!(await ask('Delete this groove? You can\'t undo this.', 'Delete'))) return;
    deleteCustomSong(b.dataset.del);
    route();
  });
}

function playPage(root, id) {
  const song = findSong(id);
  if (!song) { root.appendChild(h('<div class="page"><h1>Song not found</h1><a href="#/songs">Back to songs</a></div>')); return; }
  document.body.classList.add('immersive');
  const p = mountPlayer(root, song, {
    onExit: () => go('#/songs'),
    onResult: (r) => { if (r.mode !== 'listen' && r.accuracy > 0) recordSong(song.id, r.whole ? r.accuracy : 0, r.whole ? r.stars : Math.min(2, r.stars), r.mode === 'play' && r.whole ? r.bpm : 0); },
  });
  return () => { p.destroy(); document.body.classList.remove('immersive'); };
}

function freePlayPage(root) {
  const S = data.settings;
  const el = h(`
    <div class="free">
      <div class="free-kit"></div>
      <div class="free-side">
        <div class="note-big">Play!</div>
        <div class="card">
          <h3>Metronome</h3>
          <div class="metro"><button class="play-btn" data-go aria-label="Start metronome">▶</button><b data-bpm>90</b><span class="muted">bpm</span><button class="btn small" data-tap>Tap tempo</button></div>
          <input type="range" min="40" max="220" value="90" data-range aria-label="Metronome speed">
          <div class="beats"></div>
          <label class="field">Beats in a bar <select data-beats><option>2</option><option>3</option><option selected>4</option><option>5</option><option>6</option><option>7</option></select></label>
          <label class="field">Clicks per beat <select data-sub><option value="1">1</option><option value="2">2 (eighths)</option><option value="3">3 (triplets)</option><option value="4">4 (sixteenths)</option></select></label>
        </div>
        <label class="field">Drum sound <select data-kit><option value="acoustic">Acoustic</option><option value="electronic">Electronic</option></select></label>
      </div>
    </div>`);
  root.appendChild(el);
  const $ = (s) => el.querySelector(s);
  const kit = new DrumKit($('.free-kit'));
  input.spaceIsKick = true;
  const onHit = (e) => { $('.note-big').textContent = e.detail.voice ? VOICES[e.detail.voice].name : 'Hit!'; };
  input.addEventListener('hit', onHit);
  $('[data-kit]').value = S.kit;
  $('[data-kit]').onchange = (e) => { S.kit = e.target.value; save(); audio.drum('S'); e.target.blur(); };

  // metronome
  let bpm = 90, on = false, bus = null, nextAt = 0, tick = 0, timer = 0, taps = [];
  const beats = () => +$('[data-beats]').value, sub = () => +$('[data-sub]').value;
  const drawBeats = () => { $('.beats').innerHTML = '<i></i>'.repeat(beats()); };
  const setBpm = (v) => { bpm = Math.max(40, Math.min(220, Math.round(v))); $('[data-bpm]').textContent = bpm; $('[data-range]').value = bpm; };
  function run() {
    const now = performance.now();
    while (nextAt < now + 140) {
      const i = tick % (beats() * sub()), at = nextAt;
      if (i % sub() === 0) {
        audio.click(i === 0, audio.audioTimeFor(at), bus);
        setTimeout(() => { if (on) $('.beats').querySelectorAll('i').forEach((d, k) => d.classList.toggle('on', k === i / sub())); }, Math.max(0, at - now));
      } else audio.drum('X', 0.25, audio.audioTimeFor(at), bus);
      nextAt += 60000 / bpm / sub();
      tick++;
    }
  }
  function toggle() {
    on = !on;
    clearInterval(timer);
    if (bus) { bus.stop(); bus = null; }
    if (on) { bus = audio.makeBus(); nextAt = performance.now() + 100; tick = 0; timer = setInterval(run, 25); run(); } else drawBeats();
    $('[data-go]').textContent = on ? '■' : '▶';
    $('[data-go]').setAttribute('aria-label', on ? 'Stop metronome' : 'Start metronome');
  }
  $('[data-go]').onclick = (e) => { toggle(); e.currentTarget.blur(); };
  $('[data-range]').oninput = (e) => setBpm(+e.target.value);
  $('[data-range]').onchange = (e) => e.target.blur();
  $('[data-beats]').onchange = (e) => { tick = 0; drawBeats(); e.target.blur(); };
  $('[data-sub]').onchange = (e) => { tick = 0; e.target.blur(); };
  $('[data-tap]').onclick = (e) => {
    const now = performance.now();
    if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
    taps.push(now);
    if (taps.length > 6) taps.shift();
    if (taps.length > 1) setBpm(60000 * (taps.length - 1) / (now - taps[0]));
    e.currentTarget.blur();
  };
  drawBeats();
  return () => {
    on = false; clearInterval(timer);
    if (bus) bus.stop();
    input.spaceIsKick = false;
    input.removeEventListener('hit', onHit);
    kit.destroy();
  };
}

// ---------------- make your own ----------------
const GRID_ROWS = [['CR', 'Crash', '-x'], ['HH', 'Hi-hat', '-xo'], ['RD', 'Ride', '-x'], ['T1', 'High tom', '-o'], ['T2', 'Mid tom', '-o'], ['FT', 'Floor tom', '-o'], ['SN', 'Snare', '-oOg'], ['BD', 'Kick', '-o']];
const ALIAS = { H: 'HH', CC: 'CR', C: 'CR', RC: 'RD', R: 'RD', SD: 'SN', S: 'SN', HT: 'T1', MT: 'T2', LT: 'T2', F: 'FT', KD: 'BD', B: 'BD', K: 'BD' };

// Read simple tab (one section, no arrangement) into a grid; null if it's too complex to show.
function textToGrid(text) {
  if (/^\s*\[/m.test(text)) return null;
  const rows = {};
  let bars = 1, n = 16;
  const time = /^\s*time\s*:\s*(\S+)/im.exec(text)?.[1] || '4';
  const beats = /\/8$/.test(time) ? parseInt(time) / 3 : parseInt(time);
  for (const line of text.split('\n')) {
    const m = /^\s*(\w+)\s*:?\s*(\|.*)$/.exec(line.replace(/\/\/.*/, ''));
    if (!m) continue;
    const k = ALIAS[m[1].toUpperCase()] || m[1].toUpperCase();
    if (!GRID_ROWS.some((r) => r[0] === k) || rows[k]) { if (/^(BASS|LEAD|KEYS|CHORDS)$/.test(k)) continue; return null; }
    rows[k] = m[2].split('|').map((b) => b.replace(/\s/g, '')).filter(Boolean);
    bars = Math.max(bars, rows[k].length);
  }
  const lens = Object.values(rows).flat().map((b) => b.length);
  const per = [4, 3].find((d) => lens.every((l) => (d * beats) % l === 0));
  if (!per || !(beats >= 1 && beats <= 7) || bars > 4) return null;
  n = per * beats;
  const cells = {};
  for (const [k] of GRID_ROWS) cells[k] = Array.from({ length: bars }, (_, b) => {
    const src = rows[k]?.[b % rows[k].length] || '-';
    return Array.from({ length: n }, (_, i) => { const s = n / src.length; return i % s ? '-' : src[i / s].replace('.', '-'); });
  }).flat();
  return { cells, bars, n, per };
}
function gridToText(text, grid) {
  const keep = text.split('\n').filter((l) => { const m = /^\s*(\w+)\s*:?\s*\|/.exec(l); return !m || /^(BASS|LEAD|KEYS|CHORDS)$/i.test(m[1]); });
  const rows = GRID_ROWS.filter(([k]) => grid.cells[k].some((c) => c !== '-')).map(([k]) => {
    let s = `${k}: |`;
    for (let b = 0; b < grid.bars; b++) s += grid.cells[k].slice(b * grid.n, (b + 1) * grid.n).join('') + '|';
    return s;
  });
  return [...keep.filter((l) => l.trim()), ...rows].join('\n');
}

function addSongPage(root, editId) {
  const editing = editId && loadCustomSongs().find((s) => s.id === editId && s.text);
  const example = `title: My groove
bpm: 90
time: 4
play: main*4
HH: |x-x-x-x-x-x-x-x-|
SN: |----o-------o---|
BD: |o-------o-o-----|`;
  const el = h(`
    <div class="page">
      <h1>${editing ? 'Edit your groove' : 'Make your own'}</h1>
      <p class="lead">Tap squares to build a beat, type drum tab, or import a MIDI file with drums in it.</p>
      <div class="card">
        <h2>🎛️ Beat grid</h2>
        <div class="grid-host"></div>
        <div class="row grid-ctl">
          <button class="btn" data-hear>▶ Hear it</button>
          <label>Length <select data-bars><option value="1">1 bar</option><option value="2">2 bars</option><option value="3">3 bars</option><option value="4">4 bars</option></select></label>
          <label>Feel <select data-per><option value="4">Sixteenths</option><option value="3">Triplets</option></select></label>
          <button class="btn ghost" data-clear>Clear</button>
        </div>
        <details><summary>How to write drum tab</summary>
          <ul class="small">
            <li>One row per drum: <code>CR</code> crash, <code>HH</code> hi-hat, <code>RD</code> ride, <code>T1</code> <code>T2</code> <code>FT</code> toms, <code>SN</code> snare, <code>BD</code> kick, <code>HF</code> hi-hat foot.</li>
            <li><code>x</code> or <code>o</code> is a hit and <code>-</code> is a gap. Capitals are accents. On the hi-hat <code>o</code> means open. On the snare <code>g</code> is a ghost note, <code>f</code> a flam and <code>s</code> a cross-stick.</li>
            <li><code>|</code> separates bars. Each bar is divided evenly, so 16 marks are sixteenths and 12 are triplets. Short rows repeat.</li>
            <li>For whole songs, name sections like <code>[verse]</code> and order them with <code>play: verse*2 chorus</code>.</li>
            <li>Add a band with <code>CHORDS: C:4 Am:4</code> or <code>BASS: C2:1 G1:1</code>. The number after the colon is the length in beats.</li>
          </ul>
        </details>
        <textarea rows="10" spellcheck="false" aria-label="Drum tab" data-text></textarea>
        <div class="row"><button class="btn" data-try>▶ Try it</button><button class="btn primary" data-save>${editing ? 'Save changes' : 'Save to my grooves'}</button></div>
        <div class="err" role="alert"></div>
      </div>
      <div class="card">
        <h2>🎵 From a MIDI file</h2>
        <p class="muted">Many .mid files of well-known songs include a drum part. You play the drums and the app plays everything else.</p>
        <input type="file" accept=".mid,.midi,audio/midi,audio/x-midi" data-file aria-label="Choose a MIDI file">
        <div class="midi-opts"></div>
      </div>
    </div>`);
  root.appendChild(el);
  const $ = (s) => el.querySelector(s);
  const area = $('[data-text]'), err = $('.err'), host = $('.grid-host');
  area.value = editing ? editing.text : example;
  let grid = null, stop = null, painted = null;

  function drawGrid() {
    grid = textToGrid(area.value);
    $('.grid-ctl').querySelectorAll('select, [data-clear]').forEach((x) => { x.disabled = !grid; });
    if (!grid) { host.innerHTML = '<p class="muted">This tab has sections or marks the grid can\'t show. Edit it as text below.</p>'; return; }
    $('[data-bars]').value = grid.bars; $('[data-per]').value = grid.per;
    const total = grid.bars * grid.n;
    host.innerHTML = `<div class="scroll"><div class="beat-grid" style="--n:${total}">${GRID_ROWS.map(([k, name]) => `<span class="g-name">${name}</span>${grid.cells[k].map((c, i) => `<button class="cell c${c === '-' ? 'off' : c === 'O' || c === 'X' ? 'acc' : c === 'g' ? 'ghost' : k === 'HH' && c === 'o' ? 'open' : 'on'} ${Math.floor(i / grid.per) % 2 ? 'alt' : ''} ${i % grid.n === 0 && i ? 'barline' : ''}" data-k="${k}" data-i="${i}" aria-label="${name}, step ${i + 1}: ${c === '-' ? 'off' : 'on'}">${c === '-' ? '' : c === 'g' ? '( )' : c === 'O' ? '&gt;' : k === 'HH' && c === 'o' ? 'o' : ''}</button>`).join('')}`).join('')}</div></div><p class="muted small">Tap again for more: open hi-hat, or loud and quiet snare.</p>`;
  }
  const commit = () => { const x = host.querySelector('.scroll')?.scrollLeft || 0; area.value = gridToText(area.value, grid); drawGrid(); err.textContent = ''; if (host.querySelector('.scroll')) host.querySelector('.scroll').scrollLeft = x; };
  host.addEventListener('click', (e) => {
    const c = e.target.closest('.cell');
    if (!c) return;
    const { k, i } = c.dataset, marks = GRID_ROWS.find((r) => r[0] === k)[2];
    const cur = grid.cells[k][i], nextMark = marks[(Math.max(0, marks.indexOf(cur)) + 1) % marks.length];
    grid.cells[k][i] = nextMark;
    commit();
    host.querySelector(`[data-k="${k}"][data-i="${i}"]`)?.focus();
    const voice = { CR: 'C', HH: nextMark === 'o' ? 'O' : 'H', RD: 'R', T1: 'T1', T2: 'T2', FT: 'F', SN: 'S', BD: 'K' }[k];
    if (nextMark !== '-') audio.drum(voice, nextMark === 'O' ? 1 : nextMark === 'g' ? 0.3 : 0.75);
  });
  $('[data-bars]').onchange = (e) => {
    const bars = +e.target.value;
    for (const k in grid.cells) grid.cells[k] = Array.from({ length: bars * grid.n }, (_, i) => grid.cells[k][i % (grid.bars * grid.n)]);
    grid.bars = bars; commit();
  };
  $('[data-per]').onchange = (e) => { // keep whatever falls on the beat
    const per = +e.target.value, beats = grid.n / grid.per;
    for (const k in grid.cells) grid.cells[k] = Array.from({ length: grid.bars * beats * per }, (_, i) => (i % per ? '-' : grid.cells[k][(i / per) * grid.per]));
    grid.per = per; grid.n = per * beats;
    commit();
  };
  $('[data-clear]').onclick = () => { for (const k in grid.cells) grid.cells[k].fill('-'); area.value = gridToText(area.value, grid) + `\nHH: |${'-'.repeat(grid.n)}|`; drawGrid(); };
  area.addEventListener('input', () => { clearTimeout(painted); painted = setTimeout(drawGrid, 250); });

  const compile = () => {
    err.textContent = '';
    try { return parseSongText(area.value); } catch (e) { err.textContent = e.message; return null; }
  };
  const silence = () => { if (stop) stop(); stop = null; $('[data-hear]').textContent = '▶ Hear it'; };
  let hearTimer = 0;
  $('[data-hear]').onclick = () => {
    clearTimeout(hearTimer);
    if (stop) return silence();
    const s = compile(); if (!s) return;
    stop = audio.playSong(s);
    $('[data-hear]').textContent = '■ Stop';
    hearTimer = setTimeout(silence, (s.totalBeats * 60000) / s.bpm + 600);
  };
  $('[data-try]').onclick = () => { silence(); const s = compile(); if (s) openPreview(s); };
  $('[data-save]').onclick = () => {
    const s = compile(); if (!s) return;
    s.id = editing ? editing.id : 'my-' + Date.now().toString(36);
    try { addCustomSong(s); toast(`Saved "${s.title}"`); go('#/play/' + encodeURIComponent(s.id)); }
    catch (e) { err.textContent = 'Could not save: ' + e.message; }
  };

  $('[data-file]').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const box = $('.midi-opts');
    try {
      const parsed = parseMidiFile(await f.arrayBuffer());
      const title = f.name.replace(/\.midi?$/i, '').replace(/[_-]+/g, ' ');
      const probe = buildFromMidi(parsed, { title });
      box.innerHTML = `
        <p>Found <b>${probe.notes.length}</b> drum hits over ${probe.bars} bars${probe.backing.length ? ', with a backing band' : ''}.</p>
        <label class="field">Title <input data-title value="${esc(title)}"></label>
        <label class="field">Tempo (BPM) <input type="number" data-bpm value="${parsed.bpm}" min="20" max="300"></label>
        <label class="check"><input type="checkbox" data-band checked> Play the other instruments</label>
        <div class="row"><button class="btn" data-mtry>▶ Try it</button><button class="btn primary" data-msave>Save to my grooves</button></div>`;
      const build = () => buildFromMidi(parsed, { title: box.querySelector('[data-title]').value || title, bpm: Math.max(20, Math.min(300, +box.querySelector('[data-bpm]').value || parsed.bpm)), backing: box.querySelector('[data-band]').checked });
      box.querySelector('[data-mtry]').onclick = () => { silence(); openPreview(build()); };
      box.querySelector('[data-msave]').onclick = () => {
        try {
          const s = build(); s.id = 'my-' + Date.now().toString(36);
          addCustomSong(s); toast(`Saved "${s.title}"`); go('#/play/' + encodeURIComponent(s.id));
        } catch (x) { toast(x.name === 'QuotaExceededError' ? 'Storage is full. Delete some songs first.' : x.message, 'bad'); }
      };
    } catch (x) { box.innerHTML = `<p class="err">${esc(x instanceof RangeError ? 'This MIDI file looks damaged.' : x.message)}</p>`; }
  };

  let preview = null, overlay = null;
  function openPreview(song) {
    closePreview();
    overlay = h('<div class="overlay-full"></div>');
    document.body.appendChild(overlay);
    document.body.classList.add('immersive');
    preview = mountPlayer(overlay, song, { onExit: closePreview });
  }
  function closePreview() {
    if (!preview) return;
    preview.destroy(); preview = null;
    overlay.remove();
    document.body.classList.remove('immersive');
  }
  drawGrid();
  if (editing && !grid) el.querySelector('details').open = true;
  return () => { clearTimeout(hearTimer); clearTimeout(painted); if (stop) stop(); closePreview(); };
}

// ---------------- settings ----------------
function settingsPage(root) {
  const S = data.settings, s = input.status;
  const el = h(`
    <div class="page narrow settings">
      <h1>Settings</h1>
      <div class="card">
        <h2>⏱️ Timing check</h2>
        <p class="muted">Screens, speakers and Bluetooth headphones all add a little delay. Do this once for each setup: you'll hear 12 clicks, and you hit any drum along with them.</p>
        <div class="row"><button class="btn" data-cal>Start timing check</button><button class="btn ghost" data-cal0>Reset</button><span data-calmsg class="muted" aria-live="polite"></span></div>
        <div class="cal-pad" data-calpad hidden>Tap here on every click</div>
      </div>
      <div class="card">
        <h2>🥁 Electronic kit (MIDI)</h2>
        ${s.midiSupported ? `<p class="muted">Connect your drum module by USB, then press Connect. If a pad plays the wrong drum, choose the drum below and hit the pad.</p>
          <div class="row"><button class="btn" data-midi>Connect MIDI</button><span data-mlist class="muted"></span></div>
          <div class="learn">${Object.entries(VOICES).filter(([v]) => v !== 'X').map(([v, x]) => `<button class="btn small" data-learn="${v}">${x.name}</button>`).join('')}</div>
          <p class="small"><span data-lmsg class="muted" aria-live="polite">Hit a pad to see what it sends.</span> <button class="btn small ghost" data-unlearn>Forget changes</button></p>`
          : framed ? '<p class="warn">MIDI isn\'t available in this embedded view. Open the app on its own page to connect a kit.</p>'
            : '<p class="warn">This browser can\'t use MIDI (Safari and iPad don\'t support it). Use Chrome or Edge on a computer, or play through the <b>microphone</b>.</p>'}
        <label class="check"><input type="checkbox" data-k="soundForMidi"> Play the app's drum sounds for MIDI hits <span class="muted">(turn off if your kit makes its own sound)</span></label>
      </div>
      <div class="card">
        <h2>🎤 Microphone</h2>
        ${s.micSupported ? `<p class="muted">For acoustic kits, practice pads or a table top. It hears <b>when</b> you hit, but can't tell which drum, so any hit counts.</p>
        <div class="row"><button class="btn" data-mic></button></div>
        <div class="mic-test"><div>Level <span class="meter"><i></i><b class="gate"></b></span></div><div>Hits heard: <b data-heard>0</b></div></div>
        <label class="field">Sensitivity <input type="range" min="0" max="1" step="0.05" data-k="micSensitivity"></label>
        <label class="check"><input type="checkbox" data-k="headphones"> I'm wearing headphones <span class="muted">(keeps the click and band on while the microphone listens)</span></label>`
          : `<p class="warn">The microphone isn't available ${framed ? 'in this embedded view. Open the app on its own page to use it' : 'in this browser. It needs a secure (https) page'}.</p>`}
      </div>
      <div class="card">
        <h2>🔊 Sound and display</h2>
        <label class="field">Volume <input type="range" min="0" max="1" step="0.05" data-k="volume"></label>
        <label class="field">Backing band <input type="range" min="0" max="1.5" step="0.05" data-k="backing"></label>
        <label class="field">Drum sound <select data-k="kit"><option value="acoustic">Acoustic</option><option value="electronic">Electronic</option></select></label>
        <label class="field">Falling note speed <input type="range" min="0.6" max="1.8" step="0.1" data-k="fallingZoom"></label>
        <label class="check"><input type="checkbox" data-k="leftHanded"> Left-handed kit <span class="muted">(mirrors the drums)</span></label>
        <label class="check"><input type="checkbox" data-k="keyHints"> Show computer keys on the pads</label>
        <label class="check"><input type="checkbox" data-k="notation"> Show drum notation above the falling notes</label>
        <label class="check"><input type="checkbox" data-k="countIn"> Count in one bar before Play along</label>
        <label class="check"><input type="checkbox" data-k="metronome"> Metronome on</label>
      </div>
      <div class="card">
        <h2>💾 Your progress</h2>
        <p class="muted">Progress and grooves are saved in this browser only. Use a backup to move them to another device.</p>
        <div class="row">
          ${framed ? '' : '<button class="btn" data-export>Download backup</button>'}
          <button class="btn" data-copy>Copy backup</button>
          <label class="btn" tabindex="0">Restore from file <input type="file" accept=".json,application/json" data-import hidden></label>
          <button class="btn danger" data-reset>Reset progress</button>
        </div>
        <details><summary>Restore from a copied backup</summary><textarea rows="3" data-paste aria-label="Paste a backup"></textarea><button class="btn small" data-restore>Restore</button></details>
      </div>
      <p class="muted small center">OpenDrums · free and open source · no accounts, no tracking.</p>
    </div>`);
  root.appendChild(el);
  const $ = (q) => el.querySelector(q);
  el.querySelectorAll('[data-k]').forEach((inp) => {
    const k = inp.dataset.k;
    if (inp.type === 'checkbox') inp.checked = !!S[k]; else inp.value = S[k];
    inp.addEventListener(inp.type === 'range' ? 'input' : 'change', () => {
      S[k] = inp.type === 'checkbox' ? inp.checked : inp.type === 'range' ? +inp.value : inp.value;
      if (k === 'volume') audio.setVolume(S[k]);
      if (k === 'kit') audio.drum('S');
      save();
    });
  });

  // timing check: the middle offset of the hits becomes the correction
  let cal = null;
  const calMsg = $('[data-calmsg]');
  const showCal = () => { calMsg.textContent = S.latency ? `Correction: ${S.latency} ms` : 'Not set'; };
  showCal();
  const endCal = () => { if (cal) { clearTimeout(cal.timer); cal.bus.stop(); cal = null; } input.spaceIsKick = false; $('[data-calpad]').hidden = true; $('[data-cal]').textContent = 'Start timing check'; };
  $('[data-cal]').onclick = (e) => {
    e.currentTarget.blur();
    if (cal) { endCal(); showCal(); return; }
    audio.ensureAudio();
    const gap = 600, t0 = performance.now() + 700, times = Array.from({ length: 12 }, (_, i) => t0 + i * gap);
    cal = { times, offs: [], bus: audio.makeBus() };
    input.spaceIsKick = true;
    $('[data-calpad]').hidden = false;
    $('[data-cal]').textContent = 'Stop';
    calMsg.textContent = 'Listen, then join in…';
    times.forEach((t, i) => audio.click(i % 4 === 0, audio.audioTimeFor(t), cal.bus));
    cal.timer = setTimeout(() => {
      const o = cal.offs.slice(2).sort((a, b) => a - b); // the first hits are still settling in
      endCal();
      if (o.length < 6) { calMsg.textContent = 'Not enough hits. Try again and hit on every click.'; return; }
      S.latency = Math.round(Math.max(-150, Math.min(280, o[o.length >> 1])));
      save(); showCal();
      toast(`Done. Your hits will be corrected by ${S.latency} ms.`);
    }, times[11] + 700 - performance.now());
  };
  $('[data-calpad]').addEventListener('pointerdown', (e) => { e.preventDefault(); input.hit('S', 0.6, 'touch', e.timeStamp); });
  $('[data-cal0]').onclick = () => { S.latency = 0; save(); showCal(); };

  let heard = 0;
  const onHit = (e) => {
    if (e.detail.source === 'mic' && $('[data-heard]')) $('[data-heard]').textContent = ++heard;
    if (!cal) return;
    // Bluetooth delay can be large, so allow late hits more room than early ones
    const off = cal.times.map((t) => e.detail.time - t).filter((d) => d > -200 && d < 390)[0];
    if (off !== undefined) { cal.offs.push(off); calMsg.textContent = `${cal.offs.length} hits`; }
  };
  input.addEventListener('hit', onHit);

  // MIDI
  const showDevices = () => {
    const st = input.status;
    if ($('[data-mlist]')) $('[data-mlist]').textContent = st.midiEnabled ? (st.midiDevices.join(', ') || 'No kit found. Is it plugged in and switched on?') : '';
    if ($('[data-mic]')) $('[data-mic]').textContent = st.micOn ? 'Turn microphone off' : 'Turn microphone on';
  };
  showDevices();
  input.addEventListener('status', showDevices);
  const lmsg = $('[data-lmsg]');
  const onMidi = (e) => { if (lmsg) lmsg.textContent = `Note ${e.detail.note} plays ${e.detail.voice ? VOICES[e.detail.voice].name.toLowerCase() : 'nothing yet'}.`; };
  input.addEventListener('midinote', onMidi);
  if ($('[data-midi]')) {
    $('[data-midi]').onclick = connectMidi;
    el.querySelectorAll('[data-learn]').forEach((b) => b.onclick = () => {
      const v = b.dataset.learn, was = b.classList.contains('primary');
      el.querySelectorAll('[data-learn]').forEach((x) => x.classList.remove('primary'));
      input.learn = null;
      if (was) { lmsg.textContent = 'Cancelled.'; return; }
      if (!input.status.midiDevices.length) { lmsg.textContent = 'Connect your kit first.'; return; }
      b.classList.add('primary');
      lmsg.textContent = `Now hit your ${VOICES[v].name.toLowerCase()}…`;
      input.learn = (note) => {
        S.midiMap[note] = v; save();
        input.learn = null; b.classList.remove('primary');
        lmsg.textContent = `Got it: note ${note} now plays ${VOICES[v].name.toLowerCase()}.`;
        audio.drum(v);
      };
    });
    $('[data-unlearn]').onclick = () => { S.midiMap = {}; save(); lmsg.textContent = 'Back to the standard drum map.'; };
  }
  if ($('[data-mic]')) $('[data-mic]').onclick = toggleMic;
  const t = setInterval(() => {
    if (!$('.meter')) return;
    $('.gate').style.left = Math.min(100, micGate() * 160) + '%';
    $('.meter i').style.width = (input.mic ? Math.min(100, input.mic.level * 160) : 0) + '%';
  }, 60);

  // backup
  if ($('[data-export]')) $('[data-export]').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([exportBackup()], { type: 'application/json' }));
    a.download = 'opendrums-backup.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('[data-copy]').onclick = async () => {
    try { await navigator.clipboard.writeText(exportBackup()); toast('Backup copied. Paste it somewhere safe.'); }
    catch { $('details').open = true; $('[data-paste]').value = exportBackup(); $('[data-paste]').select(); toast('Copy the text in the box'); }
  };
  const restore = (txt) => { try { importBackup(txt); toast('Backup restored'); audio.setVolume(data.settings.volume); route(); } catch (x) { toast(x.message, 'bad'); } };
  $('[data-import]').onchange = async (e) => { if (e.target.files[0]) restore(await e.target.files[0].text()); };
  $('[data-restore]').onclick = () => restore($('[data-paste]').value);
  $('[data-reset]').onclick = async () => {
    if (await ask('Reset all lesson and song progress? Your own grooves are kept.', 'Reset')) { resetProgress(); toast('Progress reset'); }
  };
  return () => {
    clearInterval(t); endCal();
    input.learn = null;
    input.removeEventListener('hit', onHit);
    input.removeEventListener('status', showDevices);
    input.removeEventListener('midinote', onMidi);
  };
}

route();

if ('serviceWorker' in navigator && location.protocol === 'https:' && !framed) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
