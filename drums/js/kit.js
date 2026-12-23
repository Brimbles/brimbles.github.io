// On-screen drums: the row of pads under the player, and the drawn kit used in Free play and lessons.
import { input } from './input.js';
import { data } from './store.js';
import { HAND_LANES, LANES, KEY_LABEL } from './drums.js';
import { h } from './ui.js';

const laneOrder = () => (data.settings.leftHanded ? [...HAND_LANES].reverse() : HAND_LANES);

class HitSurface {
  constructor(el) {
    this.el = el;
    this.timers = new Map();
    el.addEventListener('pointerdown', (e) => {
      const v = e.target.closest('[data-voice]');
      if (!v || !el.contains(v)) return;
      e.preventDefault();
      input.hit(v.dataset.voice, 0.8, 'touch', e.timeStamp);
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.onHit = (e) => { if (e.detail.voice) this.flash(e.detail.lane, 'pressed', 110); };
    input.addEventListener('hit', this.onHit);
  }
  pads(lane) { return this.el.querySelectorAll(`[data-lane="${lane}"]`); }
  flash(lane, cls, ms) {
    for (const p of this.pads(lane)) p.classList.add(cls);
    clearTimeout(this.timers.get(lane + cls));
    this.timers.set(lane + cls, setTimeout(() => { for (const p of this.pads(lane)) p.classList.remove(cls); }, ms));
  }
  feedback(lane, ok) { if (lane) this.flash(lane, ok ? 'good' : 'bad', 260); }
  mark(lane, cls) { for (const p of this.pads(lane)) p.classList.add(cls); }
  clearMarks(...cls) { this.el.querySelectorAll('[data-lane]').forEach((p) => p.classList.remove(...cls)); }
  destroy() {
    input.removeEventListener('hit', this.onHit);
    this.timers.forEach(clearTimeout);
    this.el.remove();
  }
}

export class DrumPads extends HitSurface {
  constructor(root) {
    const lanes = laneOrder();
    const hint = (v) => (data.settings.keyHints ? `<kbd>${KEY_LABEL[v]}</kbd>` : '');
    const el = h(`<div class="pads">
      ${lanes.map((l) => `<div class="pad ${LANES[l].cymbal ? 'cym' : 'skin'}" data-lane="${l}" data-voice="${l}" style="--c:${LANES[l].color}">
        ${l === 'H' ? `<div class="open-zone" data-voice="O">open ${hint('O')}</div>` : ''}
        <span class="disc"></span><span class="label">${LANES[l].name}</span>${hint(l)}</div>`).join('')}
      <div class="pad kick" data-lane="K" data-voice="K" style="--c:${LANES.K.color}"><span class="label">Kick</span>${hint('K')}</div>
    </div>`);
    root.appendChild(el);
    super(el);
    this.geo = new Map(lanes.map((l, i) => [l, { x: i / lanes.length, w: 1 / lanes.length }]));
  }
}

// The kit seen from above, from the drummer's seat.
const SPOTS = [ // lane, x, y, radius
  ['K', 320, 178, 0], ['F', 480, 285, 70], ['S', 205, 290, 60], ['T1', 262, 128, 47], ['T2', 372, 124, 51],
  ['H', 88, 240, 58], ['C', 135, 92, 72], ['R', 535, 125, 84],
];
export function kitSvg({ labels = true } = {}) {
  const flip = data.settings.leftHanded;
  const X = (x) => (flip ? 640 - x : x);
  const txt = (x, y, t, k, dark) => (labels ? `<text x="${x}" y="${y}" class="${dark ? 'dk' : ''}">${t}</text>${data.settings.keyHints ? `<text x="${x}" y="${y + 15}" class="k ${dark ? 'dk' : ''}">${k}</text>` : ''}` : '');
  const parts = SPOTS.map(([l, x0, y, r]) => {
    const x = X(x0), c = LANES[l].color, name = LANES[l].name;
    if (l === 'K') return `<g data-lane="K" data-voice="K" class="kp" style="--c:${c}">
      <rect x="${x - 86}" y="${y - 88}" width="172" height="132" rx="20" fill="url(#shell)"/><rect x="${x - 92}" y="${y + 30}" width="184" height="17" rx="8" fill="url(#chrome)"/>
      <path d="M${x - 17} ${y + 80}h34l7 88h-48z" fill="url(#chrome)"/><path d="M${x - 10} ${y + 92}h20l4 66h-28z" fill="#1f2937"/><circle cx="${x}" cy="${y + 62}" r="11" fill="#f8fafc"/><path d="M${x} ${y + 62}v22" stroke="#cbd5e1" stroke-width="4"/>
      <rect class="glow" x="${x - 92}" y="${y - 88}" width="184" height="258" rx="20"/>${txt(x, y + 192, name, 'Space')}</g>`;
    if (LANES[l].cymbal) return `<g data-lane="${l}" data-voice="${l}" class="kp" style="--c:${c}">
      <circle cx="${x + 3}" cy="${y + 7}" r="${r}" fill="#000" opacity=".35"/>
      ${l === 'H' ? `<circle cx="${x}" cy="${y + 5}" r="${r}" fill="#8a5a12"/>` : ''}<circle cx="${x}" cy="${y}" r="${r}" fill="url(#brass)"/>
      ${[0.88, 0.76, 0.64, 0.52, 0.4].map((k) => `<circle cx="${x}" cy="${y}" r="${r * k}" fill="none" stroke="#7c4f0c" stroke-opacity=".35"/>`).join('')}
      <path d="M${x} ${y}L${x - r * 0.72} ${y - r * 0.66}A${r * 0.98} ${r * 0.98} 0 0 1 ${x - r * 0.3} ${y - r * 0.93}ZM${x} ${y}L${x + r * 0.72} ${y + r * 0.66}A${r * 0.98} ${r * 0.98} 0 0 1 ${x + r * 0.3} ${y + r * 0.93}Z" fill="#fff" opacity=".28"/>
      <circle cx="${x}" cy="${y}" r="${r * 0.22}" fill="url(#brass)" stroke="#7c4f0c" stroke-opacity=".5"/><circle cx="${x}" cy="${y}" r="4" fill="#374151"/>
      <circle class="glow" cx="${x}" cy="${y}" r="${r}"/>${txt(x, y + r * 0.5, name, KEY_LABEL[l], true)}</g>`;
    return `<g data-lane="${l}" data-voice="${l}" class="kp" style="--c:${c}">
      <circle cx="${x + 3}" cy="${y + 8}" r="${r + 4}" fill="#000" opacity=".4"/><circle cx="${x}" cy="${y}" r="${r + 5}" fill="url(#chrome)"/>
      ${Array.from({ length: 8 }, (_, i) => { const a = (i + 0.5) * Math.PI / 4; return `<circle cx="${x + Math.cos(a) * (r + 5)}" cy="${y + Math.sin(a) * (r + 5)}" r="4" fill="#94a3b8" stroke="#334155"/>`; }).join('')}
      <circle cx="${x}" cy="${y}" r="${r - 1}" fill="url(#head)"/><circle class="glow" cx="${x}" cy="${y}" r="${r}"/>${txt(x, y + 2, name, KEY_LABEL[l], true)}</g>`;
  });
  const ox = flip ? 580 : 36, oy = 338;
  return `<svg class="kit" viewBox="0 0 640 400" role="img" aria-label="A drum kit seen from the drummer's seat">
    <defs>
      <radialGradient id="brass" cx=".4" cy=".35"><stop offset="0" stop-color="#fff3c4"/><stop offset=".45" stop-color="#e9b949"/><stop offset="1" stop-color="#b17a1c"/></radialGradient>
      <radialGradient id="head" cx=".42" cy=".38"><stop offset="0" stop-color="#fff"/><stop offset=".8" stop-color="#e5e7eb"/><stop offset="1" stop-color="#b6bdc9"/></radialGradient>
      <linearGradient id="chrome" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f1f5f9"/><stop offset=".5" stop-color="#94a3b8"/><stop offset="1" stop-color="#e2e8f0"/></linearGradient>
      <linearGradient id="shell" x1="0" x2="1"><stop offset="0" stop-color="#7f1d1d"/><stop offset=".35" stop-color="#ef4444"/><stop offset=".6" stop-color="#b91c1c"/><stop offset="1" stop-color="#5f1414"/></linearGradient>
    </defs>
    <ellipse cx="320" cy="222" rx="312" ry="176" fill="#1b2440"/><ellipse cx="320" cy="222" rx="296" ry="163" fill="none" stroke="#2f3d66" stroke-width="3"/>
    ${parts.join('')}
    <g data-lane="H" data-voice="O" class="kp chip-pad" style="--c:${LANES.H.color}"><rect x="${ox - 30}" y="${oy - 21}" width="84" height="40" rx="10" fill="#26365a"/><rect class="glow" x="${ox - 30}" y="${oy - 21}" width="84" height="40" rx="10"/>${labels ? `<text x="${ox + 12}" y="${oy + 4}">Open hat${data.settings.keyHints ? ' K' : ''}</text>` : ''}</g>
  </svg>`;
}

export class DrumKit extends HitSurface {
  constructor(root, opts) {
    const el = h(`<div class="kit-wrap">${kitSvg(opts)}</div>`);
    root.appendChild(el);
    super(el);
  }
}
