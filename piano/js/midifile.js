// Minimal Standard MIDI File (.mid) reader -> tracks of notes measured in beats.

export function parseMidiFile(arrayBuffer) {
  const v = new DataView(arrayBuffer);
  let p = 0;
  const str = (n) => { let s = ''; for (let i = 0; i < n; i++) s += String.fromCharCode(v.getUint8(p + i)); p += n; return s; };
  const u32 = () => { const x = v.getUint32(p); p += 4; return x; };
  const u16 = () => { const x = v.getUint16(p); p += 2; return x; };
  const u8 = () => v.getUint8(p++);
  const vlq = () => { let x = 0, b; do { b = u8(); x = (x << 7) | (b & 0x7f); } while (b & 0x80); return x; };

  if (str(4) !== 'MThd') throw new Error('Not a MIDI file');
  const hlen = u32();
  const format = u16(), ntrks = u16(), division = u16();
  p = 8 + hlen;
  if (division & 0x8000) throw new Error('SMPTE-timed MIDI files are not supported');
  const tpq = division;

  let tempo = null; // microseconds per quarter
  let timeSig = null;
  const tracks = [];

  for (let t = 0; t < ntrks && p < v.byteLength; t++) {
    const id = str(4);
    const len = u32();
    const end = p + len;
    if (id !== 'MTrk') { p = end; continue; }
    let tick = 0, running = 0, name = '';
    const open = new Map(); // key ch*128+note -> [{start, vel}]
    const notes = [];
    let channelSeen = null, program = null;
    while (p < end) {
      tick += vlq();
      let st = v.getUint8(p);
      if (st & 0x80) p++; else st = running;
      if (st === 0xff) {
        const type = u8(); const l = vlq();
        if (type === 0x51 && tempo == null) tempo = (v.getUint8(p) << 16) | (v.getUint8(p + 1) << 8) | v.getUint8(p + 2);
        if (type === 0x58 && timeSig == null) timeSig = [v.getUint8(p), 2 ** v.getUint8(p + 1)];
        if (type === 0x03) { const s0 = p; name = str(l); p = s0; }
        p += l;
        continue;
      }
      if (st === 0xf0 || st === 0xf7) { p += vlq(); continue; }
      running = st;
      const cmd = st & 0xf0, ch = st & 0x0f;
      const d1 = u8();
      const d2 = (cmd === 0xc0 || cmd === 0xd0) ? 0 : u8();
      if (cmd === 0xc0) program = d1;
      if (ch === 9) continue; // percussion
      const key = ch * 128 + d1;
      if (cmd === 0x90 && d2 > 0) {
        channelSeen = ch;
        if (!open.has(key)) open.set(key, []);
        open.get(key).push({ start: tick, vel: d2 });
      } else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) {
        const arr = open.get(key);
        if (arr && arr.length) {
          const o = arr.shift();
          notes.push({ midi: d1, start: o.start / tpq, dur: Math.max(1 / 16, (tick - o.start) / tpq), vel: o.vel / 127, ch });
        }
      }
    }
    p = end;
    if (notes.length) {
      notes.sort((a, b) => a.start - b.start);
      tracks.push({ name: name || `Track ${tracks.length + 1}`, notes, channel: channelSeen, program });
    }
  }
  return {
    format,
    bpm: tempo ? Math.round(60000000 / tempo) : 120,
    beatsPerBar: timeSig ? Math.round(timeSig[0] * (4 / timeSig[1])) || 4 : 4,
    tracks,
  };
}

// Suggest which hand each track goes to: highest average pitch = right hand.
export function suggestHands(tracks) {
  if (tracks.length === 1) return ['split'];
  const avg = tracks.map((t) => t.notes.reduce((s, n) => s + n.midi, 0) / t.notes.length);
  const order = avg.map((a, i) => [a, i]).sort((a, b) => b[0] - a[0]);
  const res = tracks.map(() => 'L');
  res[order[0][1]] = 'R';
  return res;
}

export function buildFromMidi(parsed, assignment, { split = 60, title = 'Imported song' } = {}) {
  const notes = [];
  parsed.tracks.forEach((t, i) => {
    const a = assignment[i];
    if (a === 'skip') return;
    for (const n of t.notes) {
      const hand = a === 'split' ? (n.midi >= split ? 'R' : 'L') : a;
      notes.push({ midi: n.midi, start: n.start, dur: n.dur, hand });
    }
  });
  if (!notes.length) throw new Error('No notes selected');
  // start at the first note (trim leading silence to the bar)
  const first = Math.min(...notes.map((n) => n.start));
  const shift = Math.floor(first / parsed.beatsPerBar) * parsed.beatsPerBar;
  notes.forEach((n) => (n.start -= shift));
  return { title, bpm: parsed.bpm, beatsPerBar: parsed.beatsPerBar, notes };
}
