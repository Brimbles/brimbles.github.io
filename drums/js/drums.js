// The drum kit: voices (sounds), lanes (columns on screen), MIDI note numbers and computer keys.

// voice id -> what it is. Several voices can share a lane (closed / open / foot hi-hat).
// `line` is the position on the staff: 0 = bottom line, 1 = the space above it, and so on.
export const VOICES = {
  H: { name: 'Hi-hat', lane: 'H', midi: 42, line: 9, head: 'x' },
  O: { name: 'Open hi-hat', lane: 'H', midi: 46, line: 9, head: 'x', open: true },
  P: { name: 'Hi-hat foot', lane: 'H', midi: 44, line: -1, head: 'x', foot: true },
  C: { name: 'Crash', lane: 'C', midi: 49, line: 10, head: 'x' },
  S: { name: 'Snare', lane: 'S', midi: 38, line: 5, head: 'o' },
  X: { name: 'Cross-stick', lane: 'S', midi: 37, line: 5, head: 'x' },
  T1: { name: 'High tom', lane: 'T1', midi: 48, line: 7, head: 'o' },
  T2: { name: 'Mid tom', lane: 'T2', midi: 45, line: 6, head: 'o' },
  R: { name: 'Ride', lane: 'R', midi: 51, line: 8, head: 'x' },
  F: { name: 'Floor tom', lane: 'F', midi: 43, line: 3, head: 'o' },
  K: { name: 'Kick', lane: 'K', midi: 36, line: 1, head: 'o', foot: true },
};

// Left-to-right order on screen for a right-handed kit. The kick is the wide bar underneath.
export const HAND_LANES = ['H', 'C', 'S', 'T1', 'T2', 'R', 'F'];
export const LANES = {
  H: { name: 'Hi-hat', color: '#fbbf24', cymbal: true },
  C: { name: 'Crash', color: '#fde047', cymbal: true },
  S: { name: 'Snare', color: '#38bdf8' },
  T1: { name: 'High tom', color: '#818cf8' },
  T2: { name: 'Mid tom', color: '#a78bfa' },
  R: { name: 'Ride', color: '#2dd4bf', cymbal: true },
  F: { name: 'Floor tom', color: '#e879f9' },
  K: { name: 'Kick', color: '#fb923c' },
};
export const isFoot = (voice) => !!VOICES[voice].foot;

// General MIDI percussion notes, plus the extra zones common electronic kits send.
export const GM_MAP = {
  35: 'K', 36: 'K',
  37: 'X', 38: 'S', 39: 'S', 40: 'S',
  42: 'H', 22: 'H', 54: 'H', 44: 'P', 46: 'O', 26: 'O',
  48: 'T1', 50: 'T1', 45: 'T2', 47: 'T2', 41: 'F', 43: 'F', 58: 'F',
  49: 'C', 52: 'C', 55: 'C', 57: 'C',
  51: 'R', 53: 'R', 56: 'R', 59: 'R',
};

export const KEY_MAP = {
  Space: 'K', KeyB: 'K',
  KeyF: 'S', KeyD: 'S',
  KeyJ: 'H', KeyH: 'H', KeyK: 'O', KeyG: 'P',
  KeyL: 'R', KeyI: 'C',
  KeyE: 'T1', KeyR: 'T2', KeyT: 'F',
};
export const KEY_LABEL = { H: 'J', O: 'K', C: 'I', S: 'F', T1: 'E', T2: 'R', R: 'L', F: 'T', K: 'Space' };

export const shuffle = (a) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
