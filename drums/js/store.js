// Persistent progress + settings in localStorage.

const KEY = 'opendrums:v1';
const SONGS_KEY = 'opendrums:songs:v1';

const DEFAULT_SETTINGS = {
  volume: 0.8,
  backing: 0.7, // level of the backing band
  kit: 'acoustic', // 'acoustic' | 'electronic'
  soundForMidi: true, // play app sounds for a MIDI kit (turn off if the kit makes its own sound)
  midiMap: {}, // MIDI note -> voice, taught by the user; wins over the General MIDI map
  leftHanded: false,
  keyHints: true,
  micSensitivity: 0.6,
  headphones: false, // with the microphone on, the app stays silent unless the user wears headphones
  latency: 0, // ms taken off every hit, set by the calibration
  metronome: true,
  countIn: true,
  notation: true,
  fallingZoom: 1,
};

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      settings: { ...DEFAULT_SETTINGS, ...(d.settings || {}) },
      lessons: d.lessons || {}, songs: d.songs || {}, practiceDays: d.practiceDays || [],
    };
  } catch {
    return { settings: { ...DEFAULT_SETTINGS }, lessons: {}, songs: {}, practiceDays: [] };
  }
}

export const data = load();

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { console.warn('Could not save progress', e); }
}

const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function markPracticeDay() {
  const today = dayKey(new Date());
  if (!data.practiceDays.includes(today)) {
    data.practiceDays.push(today);
    if (data.practiceDays.length > 400) data.practiceDays.shift();
  }
}

export function streak() {
  const days = new Set(data.practiceDays);
  let n = 0;
  const d = new Date();
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1); // today may still be to come
  while (days.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export function recordLesson(id, stars) {
  const prev = data.lessons[id] || { stars: 0 };
  data.lessons[id] = { stars: Math.max(prev.stars, stars), done: true, at: Date.now() };
  markPracticeDay();
  save();
}

export function recordSong(id, accuracy, stars, bpm) {
  const prev = data.songs[id] || { best: 0, stars: 0, plays: 0 };
  data.songs[id] = {
    best: Math.max(prev.best, accuracy), stars: Math.max(prev.stars, stars), plays: prev.plays + 1,
    topBpm: bpm && accuracy >= 0.9 ? Math.max(prev.topBpm || 0, bpm) : prev.topBpm, at: Date.now(),
  };
  markPracticeDay();
  save();
}

// ---- custom songs ----
export function loadCustomSongs() {
  try { return JSON.parse(localStorage.getItem(SONGS_KEY) || '[]'); } catch { return []; }
}
export function saveCustomSongs(list) {
  localStorage.setItem(SONGS_KEY, JSON.stringify(list)); // may throw QuotaExceededError
}

export function exportBackup() {
  return JSON.stringify({ app: 'opendrums', version: 1, progress: data, songs: loadCustomSongs() }, null, 1);
}
export function importBackup(text) {
  let d;
  try { d = JSON.parse(text); } catch { throw new Error('Not an OpenDrums backup'); }
  if (d?.app !== 'opendrums' || !d.progress) throw new Error('Not an OpenDrums backup');
  const p = d.progress;
  data.settings = { ...DEFAULT_SETTINGS, ...(p.settings || {}) };
  data.lessons = p.lessons || {};
  data.songs = p.songs || {};
  data.practiceDays = Array.isArray(p.practiceDays) ? p.practiceDays : [];
  save();
  if (Array.isArray(d.songs)) saveCustomSongs(d.songs);
}
export function resetProgress() {
  data.lessons = {}; data.songs = {}; data.practiceDays = [];
  save();
}
