// App shell: routing and pages.
import * as audio from './audio.js';
import { input } from './input.js';
import { PianoKeyboard } from './keyboard.js';
import { mountPlayer } from './player.js';
import { mountQuiz } from './quiz.js';
import { UNITS, ALL_LESSONS, findLesson } from './lessons.js';
import { allSongs, findSong, parseSongText, compileSong, addCustomSong, deleteCustomSong } from './songs.js';
import { parseMidiFile, suggestHands, buildFromMidi } from './midifile.js';
import { data, save, recordLesson, recordSong, streak, exportBackup, importBackup, resetProgress } from './store.js';
import { h, esc, starsHtml, toast, staffSvg } from './ui.js';
import { identifyChord, midiToName, spell, diatonicStep, pcNameBoth } from './theory.js';

const view = document.getElementById('view');
let cleanup = null;

audio.installUnlock();

// ---------------- header input controls ----------------
const midiBtn = document.getElementById('midi-btn');
const micBtn = document.getElementById('mic-btn');
function refreshInputs() {
  const s = input.status;
  midiBtn.classList.toggle('on', s.midiEnabled && s.midiDevices.length > 0);
  midiBtn.querySelector('span').textContent = !s.midiEnabled ? 'MIDI' : s.midiDevices.length ? s.midiDevices[0].replace(/\s*(MIDI|Port).*$/i, '').slice(0, 18) : 'No device';
  midiBtn.title = s.midiEnabled ? (s.midiDevices.join(', ') || 'No MIDI device found – plug one in') : 'Connect a MIDI keyboard';
  micBtn.classList.toggle('on', s.micOn);
  micBtn.querySelector('span').textContent = s.micOn ? 'Listening' : 'Mic';
}
midiBtn.onclick = async () => {
  try { await input.enableMidi(); refreshInputs(); toast(input.status.midiDevices.length ? `Connected: ${input.status.midiDevices.join(', ')}` : 'MIDI ready – plug in your keyboard'); }
  catch (e) { toast(e.message, 'bad'); }
};
micBtn.onclick = async () => {
  if (input.status.micOn) { input.disableMic(); toast('Microphone off'); return; }
  try { await input.enableMic(); toast('Listening… play one note at a time. Headphones help if the app plays along.'); }
  catch (e) { toast(e.name === 'NotAllowedError' ? 'Microphone permission was denied' : e.message, 'bad'); }
};
input.addEventListener('status', refreshInputs);
refreshInputs();
// Reconnect MIDI automatically if it was used before (Chrome remembers permission)
if (localStorage.getItem('openkeys:midi') === '1') input.enableMidi().catch(() => {});
input.addEventListener('status', () => { if (input.status.midiEnabled) localStorage.setItem('openkeys:midi', '1'); });

// ---------------- router ----------------
const routes = {
  '': homePage,
  lessons: lessonsPage,
  lesson: lessonPage,
  songs: songsPage,
  play: playPage,
  free: freePlayPage,
  add: addSongPage,
  settings: settingsPage,
};

function route() {
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  audio.allNotesOff();
  view.innerHTML = '';
  const [name, ...args] = location.hash.replace(/^#\/?/, '').split('/');
  const page = routes[name] || homePage;
  document.body.dataset.page = name || 'home';
  document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#/' + (name === 'lesson' ? 'lessons' : name === 'play' ? 'songs' : name)));
  window.scrollTo(0, 0);
  cleanup = page(view, ...args.map(decodeURIComponent)) || null;
}
window.addEventListener('hashchange', route);
const go = (hash) => { location.hash = hash; };

// ---------------- pages ----------------
function homePage(root) {
  const done = ALL_LESSONS.filter((l) => data.lessons[l.id]?.done).length;
  const next = ALL_LESSONS.find((l) => !data.lessons[l.id]?.done) || ALL_LESSONS[0];
  const st = streak();
  root.appendChild(h(`
    <div class="page home">
      <section class="hero">
        <div>
          <h1>Learn piano.<br><span class="grad">Free, forever.</span></h1>
          <p class="lead">Interactive lessons, scales, theory and songs. Plug in a MIDI keyboard, let the app listen through your microphone, or play on screen.</p>
          <div class="row">
            <a class="btn primary big" href="#/lesson/${next.id}">${done ? 'Continue' : 'Start'}: ${esc(next.title)} →</a>
            <a class="btn big" href="#/songs">Browse songs</a>
          </div>
        </div>
        <div class="hero-stats">
          <div class="stat"><b>${done}/${ALL_LESSONS.length}</b><span>lessons done</span></div>
          <div class="stat"><b>${Object.keys(data.songs).length}</b><span>songs played</span></div>
          <div class="stat"><b>${st}🔥</b><span>day streak</span></div>
        </div>
      </section>
      <section>
        <h2>How will you play?</h2>
        <div class="grid3">
          <button class="card choice" data-in="midi"><div class="ic">🎹</div><h3>MIDI / USB keyboard</h3><p>Most accurate. Works in Chrome & Edge on Windows and Mac. Connect with a USB cable.</p></button>
          <button class="card choice" data-in="mic"><div class="ic">🎤</div><h3>Acoustic piano (microphone)</h3><p>Works everywhere, including iPad. Hears one note at a time best – play chords as broken chords.</p></button>
          <a class="card choice" href="#/free"><div class="ic">👆</div><h3>On-screen / computer keys</h3><p>Tap the keys, or use your keyboard: <kbd>A</kbd>–<kbd>K</kbd> are white keys, <kbd>W E T Y U</kbd> black keys, <kbd>Z</kbd>/<kbd>X</kbd> change octave.</p></a>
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
  root.querySelector('[data-in="midi"]').onclick = () => midiBtn.click();
  root.querySelector('[data-in="mic"]').onclick = () => { if (!input.status.micOn) micBtn.click(); else toast('Microphone is already on'); };
}

function lessonsPage(root) {
  root.appendChild(h(`
    <div class="page">
      <h1>Lessons</h1>
      <p class="lead">A step-by-step course from your very first note to chords and keys. Go in order, or jump to anything.</p>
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
  const wrap = h(`<div class="lesson-run"><div class="steps-bar"></div><div class="step-host"></div></div>`);
  root.appendChild(wrap);
  const bar = wrap.querySelector('.steps-bar'), host = wrap.querySelector('.step-host');
  const exit = () => go('#/lessons');

  function renderBar() {
    bar.innerHTML = `<a class="icon-btn" href="#/lessons" title="Back to lessons">←</a><div class="lt">${esc(lesson.title)}</div><div class="pips">${lesson.steps.map((s, i) => `<span class="pip ${i < stepIdx ? 'done' : i === stepIdx ? 'cur' : ''}" title="${s.type}"></span>`).join('')}</div>`;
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
    document.body.classList.toggle('immersive', stepIdx < lesson.steps.length && lesson.steps[stepIdx].type !== 'text');
    if (stepIdx >= lesson.steps.length) return complete();
    const step = lesson.steps[stepIdx];
    const label = stepIdx === lesson.steps.length - 1 ? 'Finish' : 'Next step';
    if (step.type === 'text') {
      const card = h(`<div class="page narrow"><div class="card prose">${step.html}<div class="row end"><button class="btn primary big">${label} →</button></div></div></div>`);
      host.appendChild(card);
      const kbs = [...card.querySelectorAll('.mini-kbd')].map((d) => {
        const kb = new PianoKeyboard(d, { lo: +d.dataset.lo, hi: +d.dataset.hi });
        (d.dataset.mark || '').split(',').filter(Boolean).forEach((m) => kb.mark(+m, 'hint'));
        if (d.dataset.labels === 'all') kb.el.querySelectorAll('.key.white').forEach((k) => {
          if (!k.querySelector('.label')) k.prepend(h(`<span class="label">${pcNameBoth(+k.dataset.midi)}</span>`));
          else k.querySelector('.label').textContent = pcNameBoth(+k.dataset.midi);
        });
        return kb;
      });
      card.querySelector('.btn.primary').onclick = () => next();
      current = { destroy: () => kbs.forEach((k) => k.destroy()) };
    } else if (step.type === 'play') {
      const song = step.song();
      current = mountPlayer(host, song, { lessonMode: true, onExit: exit, onDone: next, doneLabel: label, mode: 'wait' });
    } else if (step.type === 'quiz') {
      current = mountQuiz(host, { ...step, onDone: next, onExit: exit, doneLabel: label });
    }
  }
  function complete() {
    document.body.classList.remove('immersive');
    const s = stars.length ? Math.round(stars.reduce((a, b) => a + b, 0) / stars.length) : 3;
    recordLesson(lesson.id, Math.max(1, s));
    const i = ALL_LESSONS.findIndex((l) => l.id === lesson.id);
    const nxt = ALL_LESSONS[i + 1];
    host.appendChild(h(`<div class="page narrow"><div class="card center celebrate">
      <div class="ic">🎉</div><h1>Lesson complete!</h1>
      <div class="stars-big">${starsHtml(Math.max(1, s))}</div>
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
  root.appendChild(h(`
    <div class="page">
      <div class="row between"><h1>Songs</h1><a class="btn primary" href="#/add">＋ Add your own song</a></div>
      <p class="lead">Practise with falling notes. Use <b>Wait mode</b> to learn at your own pace, then <b>Play along</b> to test yourself.</p>
      <div class="song-grid">
        ${songs.map((s) => {
          const r = data.songs[s.id];
          return `<div class="card song" data-id="${esc(s.id)}">
            <a class="song-main" href="#/play/${encodeURIComponent(s.id)}">
              <div class="s-title">${esc(s.title)}</div>
              <div class="muted">${esc(s.composer || (s.custom ? 'Your song' : ''))}</div>
              <div class="s-meta"><span class="lvl l${Math.min(5, s.level)}">${levels[Math.min(5, s.level)] || 'Custom'}</span><span class="stars">${starsHtml(r?.stars || 0)}</span>${r ? `<span class="muted">best ${Math.round(r.best * 100)}%</span>` : ''}</div>
            </a>
            ${s.custom ? `<button class="icon-btn del" title="Delete song" data-del="${esc(s.id)}">🗑</button>` : ''}
          </div>`;
        }).join('')}
      </div>
    </div>`));
  root.querySelectorAll('[data-del]').forEach((b) => b.onclick = () => {
    if (!confirm('Delete this song?')) return;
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
    onResult: (r) => { if (r.mode !== 'listen') recordSong(song.id, r.accuracy, r.bothHands ? r.stars : Math.min(2, r.stars)); },
  });
  return () => { p.destroy(); document.body.classList.remove('immersive'); };
}

function freePlayPage(root) {
  const el = h(`
    <div class="free">
      <div class="free-top">
        <div class="free-info">
          <div class="note-big">–</div>
          <div class="chord-name"></div>
          <div class="mic-info"></div>
        </div>
        <div class="free-staff"></div>
        <div class="free-ctl">
          <label>Keys <select data-range>
            <option value="48,72">2 octaves</option>
            <option value="36,84" selected>4 octaves</option>
            <option value="36,96">5 octaves</option>
            <option value="21,108">88 keys</option>
          </select></label>
          <p class="muted small">Computer keys: <kbd>A</kbd>…<kbd>K</kbd> white, <kbd>W</kbd><kbd>E</kbd><kbd>T</kbd><kbd>Y</kbd><kbd>U</kbd> black, <kbd>Z</kbd>/<kbd>X</kbd> octave (now C${input.qwertyOctave}).</p>
        </div>
      </div>
      <div class="kbd-wrap free-kbd"></div>
    </div>`);
  root.appendChild(el);
  document.body.classList.add('immersive-lite');
  let kb = new PianoKeyboard(el.querySelector('.kbd-wrap'), { lo: 36, hi: 84 });
  el.querySelector('[data-range]').onchange = (e) => {
    const [lo, hi] = e.target.value.split(',').map(Number);
    kb.destroy();
    kb = new PianoKeyboard(el.querySelector('.kbd-wrap'), { lo, hi });
  };
  const update = () => {
    const held = [...input.held.keys()].sort((a, b) => a - b);
    el.querySelector('.note-big').textContent = held.length ? held.map((m) => midiToName(m)).join(' ') : '–';
    const ch = identifyChord(held);
    el.querySelector('.chord-name').textContent = ch ? `${ch.symbol}${ch.name !== 'interval' ? ' · ' + ch.name : ''}${ch.inversion ? ' · ' + ch.inversion : ''}` : '';
    const treble = held.filter((m) => m >= 60), bass = held.filter((m) => m < 60);
    const toN = (ms) => ms.map((m) => { const s = spell(m); return { step: diatonicStep(s), acc: s.acc }; });
    el.querySelector('.free-staff').innerHTML = staffSvg({ clef: 'treble', notes: toN(treble), width: 200 }) + staffSvg({ clef: 'bass', notes: toN(bass), width: 200 });
  };
  input.addEventListener('noteon', update);
  input.addEventListener('noteoff', update);
  const onStatus = () => { const p = el.querySelector('.free-ctl p'); if (p) p.innerHTML = p.innerHTML.replace(/\(now C\d\)/, `(now C${input.qwertyOctave})`); };
  input.addEventListener('status', onStatus);
  const t = setInterval(() => {
    const m = input.mic;
    el.querySelector('.mic-info').innerHTML = m ? `🎤 level <span class="meter"><i style="width:${Math.min(100, m.level * 600)}%"></i></span> ${m.pitch ? `${midiToName(m.pitch.midi)} ${m.pitch.cents >= 0 ? '+' : ''}${m.pitch.cents}¢` : ''}` : '';
  }, 100);
  update();
  return () => {
    clearInterval(t);
    input.removeEventListener('noteon', update);
    input.removeEventListener('noteoff', update);
    input.removeEventListener('status', onStatus);
    kb.destroy();
    document.body.classList.remove('immersive-lite');
  };
}

function addSongPage(root) {
  const example = `title: Ode to Joy (my version)
composer: Beethoven
bpm: 100
time: 4
RH: E4 E4 F4 G4 | G4 F4 E4 D4 | C4 C4 D4 E4 | E4:1.5 D4:0.5 D4:2
LH: C3:4 | G2:4 | C3:4 | [G2 B2 D3]:4`;
  const el = h(`
    <div class="page narrow">
      <h1>Add your own song</h1>
      <p class="lead">Import a <b>MIDI file</b> (.mid) – thousands are available online for songs you love – or type one in with simple note names.</p>
      <div class="card">
        <h2>🎵 From a MIDI file</h2>
        <input type="file" accept=".mid,.midi,audio/midi,audio/x-midi" data-file>
        <div class="midi-opts"></div>
      </div>
      <div class="card">
        <h2>✍️ Type it in</h2>
        <details><summary>How to write notes</summary>
          <ul class="small">
            <li><code>C4</code> is middle C. Use <code>#</code> for sharp and <code>b</code> for flat: <code>F#4</code>, <code>Bb3</code>.</li>
            <li>Add a length in beats after a colon: <code>C4:2</code> (half note), <code>C4:0.5</code> or <code>C4:1/2</code> (eighth). Lengths carry on to the next notes until you change them.</li>
            <li>Chords go in brackets: <code>[C4 E4 G4]:2</code>. Rests: <code>R:1</code>.</li>
            <li>Finger numbers (optional): <code>C4@1</code>. Bar lines <code>|</code> are just for readability.</li>
            <li><code>RH:</code> and <code>LH:</code> lines are the right and left hands. You can have several of each.</li>
          </ul>
        </details>
        <textarea rows="10" spellcheck="false" data-text>${example}</textarea>
        <div class="row"><button class="btn" data-try>▶ Try it</button><button class="btn primary" data-save>Save to my songs</button></div>
        <div class="err"></div>
      </div>
    </div>`);
  root.appendChild(el);
  const err = el.querySelector('.err');
  const fromText = () => {
    err.textContent = '';
    try { return parseSongText(el.querySelector('[data-text]').value); }
    catch (e) { err.textContent = e.message; return null; }
  };
  el.querySelector('[data-try]').onclick = () => {
    const s = fromText(); if (!s) return;
    s.id = 'preview'; openPreview(s);
  };
  el.querySelector('[data-save]').onclick = () => {
    const s = fromText(); if (!s) return;
    s.id = 'my-' + Date.now().toString(36);
    s.source = 'text';
    try { addCustomSong(s); toast(`Saved "${s.title}"`); go('#/play/' + encodeURIComponent(s.id)); }
    catch (e) { err.textContent = 'Could not save: ' + e.message; }
  };

  el.querySelector('[data-file]').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const box = el.querySelector('.midi-opts');
    try {
      const parsed = parseMidiFile(await f.arrayBuffer());
      if (!parsed.tracks.length) throw new Error('No notes found in this file.');
      const sugg = suggestHands(parsed.tracks);
      const title = f.name.replace(/\.midi?$/i, '').replace(/[_-]+/g, ' ');
      box.innerHTML = `
        <label class="field">Title <input data-title value="${esc(title)}"></label>
        <label class="field">Tempo (BPM) <input type="number" data-bpm value="${parsed.bpm}" min="20" max="300"></label>
        <p class="muted small">Choose which hand plays each track:</p>
        <table class="tbl tracks">${parsed.tracks.map((t, i) => `<tr><td>${esc(t.name)}</td><td class="muted">${t.notes.length} notes · ${midiToName(Math.min(...t.notes.map((n) => n.midi)))}–${midiToName(Math.max(...t.notes.map((n) => n.midi)))}</td>
          <td><select data-track="${i}">
            ${parsed.tracks.length === 1 || sugg[i] === 'split' ? '<option value="split" selected>Split at middle C</option>' : ''}
            <option value="R" ${sugg[i] === 'R' ? 'selected' : ''}>Right hand</option>
            <option value="L" ${sugg[i] === 'L' ? 'selected' : ''}>Left hand</option>
            <option value="split">Split at middle C</option>
            <option value="skip">Leave out</option>
          </select></td></tr>`).join('')}</table>
        <div class="row"><button class="btn" data-mtry>▶ Try it</button><button class="btn primary" data-msave>Save to my songs</button></div>`;
      const build = () => {
        const assign = parsed.tracks.map((_, i) => box.querySelector(`[data-track="${i}"]`).value);
        const def = buildFromMidi(parsed, assign, { title: box.querySelector('[data-title]').value || title });
        def.bpm = +box.querySelector('[data-bpm]').value || parsed.bpm;
        def.level = 3;
        return compileSong(def);
      };
      box.querySelector('[data-mtry]').onclick = () => { try { const s = build(); s.id = 'preview'; openPreview(s); } catch (x) { toast(x.message, 'bad'); } };
      box.querySelector('[data-msave]').onclick = () => {
        try {
          const s = build(); s.id = 'my-' + Date.now().toString(36); s.source = 'midi'; s.custom = true;
          addCustomSong(s); toast(`Saved "${s.title}"`); go('#/play/' + encodeURIComponent(s.id));
        } catch (x) { toast(x.name === 'QuotaExceededError' ? 'Storage is full – delete some songs first' : x.message, 'bad'); }
      };
    } catch (x) {
      box.innerHTML = `<p class="err">${esc(x.message)}</p>`;
    }
  };

  let preview = null;
  function openPreview(song) {
    const overlay = h('<div class="overlay-full"></div>');
    document.body.appendChild(overlay);
    document.body.classList.add('immersive');
    preview = mountPlayer(overlay, song, { onExit: closePreview });
  }
  function closePreview() {
    if (!preview) return;
    preview.destroy(); preview = null;
    document.querySelector('.overlay-full')?.remove();
    document.body.classList.remove('immersive');
  }
  return closePreview;
}

function settingsPage(root) {
  const S = data.settings;
  const s = input.status;
  const el = h(`
    <div class="page narrow settings">
      <h1>Settings</h1>
      <div class="card">
        <h2>🎹 MIDI keyboard</h2>
        ${s.midiSupported ? `<p class="muted">Connect a digital piano or MIDI controller by USB (or Bluetooth MIDI), then press Connect.</p>
          <div class="row"><button class="btn" data-midi>${s.midiEnabled ? 'Rescan' : 'Connect MIDI'}</button><span data-mlist class="muted"></span></div>`
          : `<p class="warn">This browser can't use MIDI keyboards directly (Safari and iPad don't support Web MIDI). On iPad, use the <b>microphone</b>. On a computer, use Chrome or Edge for MIDI.</p>`}
        <label class="check"><input type="checkbox" data-k="soundForMidi"> Play the app's piano sound for MIDI input <span class="muted">(turn off if your piano has its own speakers)</span></label>
      </div>
      <div class="card">
        <h2>🎤 Microphone</h2>
        <p class="muted">For acoustic pianos and keyboards without MIDI. Works best in a quiet room, one note at a time. If the app plays along (e.g. the other hand), use headphones.</p>
        <div class="row"><button class="btn" data-mic>${s.micOn ? 'Turn microphone off' : 'Turn microphone on'}</button></div>
        <div class="mic-test">
          <div>Level <span class="meter"><i></i><b class="gate"></b></span></div>
          <div>Hearing: <b data-heard>–</b></div>
        </div>
        <label class="field">Sensitivity <input type="range" min="0" max="1" step="0.05" data-k="micSensitivity"></label>
        <label class="check"><input type="checkbox" data-k="micAnyOctave"> Accept the right note in any octave <span class="muted">(recommended – microphones sometimes mishear octaves)</span></label>
      </div>
      <div class="card">
        <h2>🔊 Sound & display</h2>
        <label class="field">Volume <input type="range" min="0" max="1" step="0.05" data-k="volume"></label>
        <label class="field">Key labels <select data-k="labels"><option value="none">None</option><option value="c">C keys only</option><option value="all">All white keys</option></select></label>
        <label class="field">Falling note speed <input type="range" min="0.6" max="1.8" step="0.1" data-k="fallingZoom"></label>
        <label class="check"><input type="checkbox" data-k="countIn"> Count-in before Play-along</label>
        <label class="check"><input type="checkbox" data-k="metronome"> Metronome on by default</label>
      </div>
      <div class="card">
        <h2>💾 Your progress</h2>
        <p class="muted">Progress and songs are saved in this browser only. Use a backup file to move them to another device.</p>
        <div class="row">
          <button class="btn" data-export>Download backup</button>
          <label class="btn">Restore backup <input type="file" accept=".json,application/json" data-import hidden></label>
          <button class="btn danger" data-reset>Reset progress</button>
        </div>
      </div>
      <p class="muted small center">OpenKeys · free & open source · no accounts, no tracking.</p>
    </div>`);
  root.appendChild(el);
  el.querySelectorAll('[data-k]').forEach((inp) => {
    const k = inp.dataset.k;
    if (inp.type === 'checkbox') inp.checked = !!S[k]; else inp.value = S[k];
    inp.addEventListener(inp.type === 'range' ? 'input' : 'change', () => {
      S[k] = inp.type === 'checkbox' ? inp.checked : inp.type === 'range' ? +inp.value : inp.value;
      if (k === 'volume') audio.setVolume(S[k]);
      save();
    });
  });
  const mlist = el.querySelector('[data-mlist]');
  const showDevices = () => { if (mlist) mlist.textContent = input.status.midiEnabled ? (input.status.midiDevices.join(', ') || 'No devices found – is it plugged in?') : ''; };
  showDevices();
  el.querySelector('[data-midi]')?.addEventListener('click', async () => {
    try { await input.enableMidi(); showDevices(); } catch (e) { toast(e.message, 'bad'); }
  });
  const micB = el.querySelector('[data-mic]');
  micB.onclick = async () => {
    if (input.status.micOn) input.disableMic();
    else { try { await input.enableMic(); } catch (e) { toast(e.message, 'bad'); } }
    micB.textContent = input.status.micOn ? 'Turn microphone off' : 'Turn microphone on';
  };
  const meter = el.querySelector('.meter i'), gate = el.querySelector('.meter .gate'), heard = el.querySelector('[data-heard]');
  const t = setInterval(() => {
    const m = input.mic;
    const g = 0.003 + (1 - S.micSensitivity) * 0.035;
    gate.style.left = Math.min(100, g * 600) + '%';
    meter.style.width = m ? Math.min(100, m.level * 600) + '%' : '0';
    heard.textContent = m && m.pitch ? `${midiToName(m.pitch.midi)} (${m.pitch.cents >= 0 ? '+' : ''}${m.pitch.cents} cents)` : '–';
  }, 80);
  input.addEventListener('status', showDevices);

  el.querySelector('[data-export]').onclick = () => {
    const blob = new Blob([exportBackup()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `openkeys-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  el.querySelector('[data-import]').onchange = async (e) => {
    try { importBackup(await e.target.files[0].text()); toast('Backup restored'); route(); }
    catch (x) { toast(x.message, 'bad'); }
  };
  el.querySelector('[data-reset]').onclick = () => {
    if (confirm('Reset all lesson and song progress? Your own songs are kept.')) { resetProgress(); toast('Progress reset'); }
  };
  return () => { clearInterval(t); input.removeEventListener('status', showDevices); };
}

route();

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
