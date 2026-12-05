// Small DOM helpers.

export function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

export function starsHtml(n, max = 3) {
  let s = '';
  for (let i = 0; i < max; i++) s += `<span class="star ${i < n ? 'on' : ''}">★</span>`;
  return s;
}

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

let toastTimer;
export function toast(text, kind = '') {
  let el = document.getElementById('toast');
  if (!el) { el = h('<div id="toast"></div>'); document.body.appendChild(el); }
  el.textContent = text;
  el.className = 'show ' + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = ''), 3200);
}

// Draw a single note (or chord) on a treble or bass staff as SVG.
// notes: [{step, acc}] where step = diatonic step (C0 = 0).
export function staffSvg({ clef = 'treble', notes = [], width = 220 }) {
  const gap = 12; // distance between staff lines
  const top = 48;
  const bottomLineY = top + gap * 4;
  const bottomStep = clef === 'treble' ? 30 /* E4 */ : 18 /* G2 */;
  const yOf = (step) => bottomLineY - (step - bottomStep) * (gap / 2);
  let s = `<svg class="staff" viewBox="0 0 ${width} ${top * 2 + gap * 4}" xmlns="http://www.w3.org/2000/svg">`;
  for (let i = 0; i < 5; i++) s += `<line x1="8" x2="${width - 8}" y1="${top + i * gap}" y2="${top + i * gap}" />`;
  s += clef === 'treble'
    ? `<text class="clef" x="10" y="${bottomLineY + 9}" font-size="74">𝄞</text>`
    : `<text class="clef" x="12" y="${top + gap * 3 + 1}" font-size="50">𝄢</text>`;
  const x = width / 2 + 20;
  for (const n of notes) {
    const y = yOf(n.step);
    // ledger lines
    const ledger = (st) => `<line class="ledger" x1="${x - 14}" x2="${x + 14}" y1="${yOf(st)}" y2="${yOf(st)}" />`;
    for (let st = bottomStep - 2; st >= n.step; st -= 2) s += ledger(st);
    for (let st = bottomStep + 10; st <= n.step; st += 2) s += ledger(st);
    s += `<ellipse cx="${x}" cy="${y}" rx="7.5" ry="5.6" transform="rotate(-20 ${x} ${y})" />`;
    if (n.acc) s += `<text class="acc" x="${x - 26}" y="${y + 7}" font-size="22">${n.acc > 0 ? '♯' : '♭'}</text>`;
  }
  return s + '</svg>';
}
