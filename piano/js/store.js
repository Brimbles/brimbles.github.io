// Persistent progress + settings in localStorage.

const KEY = 'openkeys:v1';
const SONGS_KEY = 'openkeys:songs:v1';

const DEFAULT_SETTINGS = {
  volume: 0.8,
  soundForMidi: true, // play app sound when a MIDI keyboard is used (turn off for digital pianos with speakers)
  labels: 'c', // 'none' | 'c' | 'all'
  micSensitivity: 0.6, // 0..1
  micAnyOctave: true, // with microphone, accept the right note in any octave
  metronome: false,
  countIn: true,
  fallingZoom: 1,
};

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      settings: { ...DEFAULT_SETTINGS, ...(d.settings || {}) },
      lessons: d.lessons || {},
      songs: d.songs || {},
      practiceDays: d.practiceDays || [],
    };
  } catch {
    return { settings: { ...DEFAULT_SETTINGS }, lessons: {}, songs: {}, practiceDays: [] };
  }
}

export const data = load();

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { console.warn('Could not save progress', e); }
}

function markPracticeDay() {
  const today = new Date().toISOString().slice(0, 10);
  if (!data.practiceDays.includes(today)) {
    data.practiceDays.push(today);
    if (data.practiceDays.length > 400) data.practiceDays.shift();
  }
}

export function streak() {
  const days = new Set(data.practiceDays);
  let n = 0;
  const d = new Date();
  // allow today not yet practiced
  if (!days.has(d.toISOString().slice(0, 10))) d.setDate(d.getDate() - 1);
  while (days.has(d.toISOString().slice(0, 10))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export function recordLesson(id, stars) {
  const prev = data.lessons[id] || { stars: 0 };
  data.lessons[id] = { stars: Math.max(prev.stars, stars), done: true, at: Date.now() };
  markPracticeDay();
  save();
}

export function recordSong(id, accuracy, stars) {
  const prev = data.songs[id] || { best: 0, stars: 0, plays: 0 };
  data.songs[id] = { best: Math.max(prev.best, accuracy), stars: Math.max(prev.stars, stars), plays: prev.plays + 1, at: Date.now() };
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
  return JSON.stringify({ app: 'openkeys', version: 1, progress: data, songs: loadCustomSongs() }, null, 1);
}
export function importBackup(text) {
  const d = JSON.parse(text);
  if (d.app !== 'openkeys') throw new Error('Not an OpenKeys backup file');
  Object.assign(data, d.progress);
  data.settings = { ...DEFAULT_SETTINGS, ...(d.progress.settings || {}) };
  save();
  if (Array.isArray(d.songs)) saveCustomSongs(d.songs);
}
export function resetProgress() {
  data.lessons = {};
  data.songs = {};
  data.practiceDays = [];
  save();
}
