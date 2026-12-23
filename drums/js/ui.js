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

// In-page confirm box (works in installed apps and embedded frames, where confirm() may not).
export function ask(text, yes = 'OK') {
  return new Promise((resolve) => {
    const el = h(`<div class="results modal" role="dialog" aria-modal="true"><div class="card"><p>${esc(text)}</p><div class="row"><button class="btn" data-n>Cancel</button><button class="btn danger" data-y>${esc(yes)}</button></div></div></div>`);
    const close = (v) => { el.remove(); resolve(v); };
    el.querySelector('[data-n]').onclick = () => close(false);
    el.querySelector('[data-y]').onclick = () => close(true);
    el.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(false); });
    document.body.appendChild(el);
    el.querySelector('[data-n]').focus();
  });
}
