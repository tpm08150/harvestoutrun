/* ── Words and pictures over the top ──────────────────────────────────
   The HTML half: faces, radio, HUD and the little helpers the menus use.
   ───────────────────────────────────────────────────────────────────── */
import { CAST } from './stages.js';
import * as audio from './audio.js';

export const $ = s => document.querySelector(s);
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt = t => { if (t == null || !Number.isFinite(t)) return '--'; const m = Math.floor(t / 60), s = t - m * 60; return (m ? m + ':' + String(Math.floor(s)).padStart(2, '0') : Math.floor(s)) + '.' + String(Math.floor(s % 1 * 100)).padStart(2, '0'); };

export function face(id) {
  const c = CAST[id], H = c.hair;
  const hair = { bun: `<circle cx="50" cy="13" r="10" fill="${H}"/><path d="M24 46Q22 18 50 18T76 46Q70 30 50 29T24 46" fill="${H}"/>`, cap: `<path d="M24 40Q24 17 50 17T76 40z" fill="#2c7a2f"/><rect x="22" y="37" width="62" height="6" rx="3" fill="#1f5a22"/><text x="50" y="33" font-size="9" text-anchor="middle" fill="#fff" font-family="Bungee">HP</text>`,
    slick: `<path d="M24 46Q20 14 52 16T77 44Q72 27 56 27Q38 28 30 34z" fill="${H}"/>`, bob: `<path d="M22 66Q16 18 50 17T78 66L70 62Q72 32 50 31T30 62z" fill="${H}"/>` }[c.style];
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" fill="#10151b"/><path d="M8 100Q10 78 36 74h28Q90 78 92 100z" fill="${c.shirt}"/><rect x="41" y="62" width="18" height="16" fill="${c.skin}" style="filter:brightness(.85)"/>
  ${c.style === 'bob' ? `<ellipse cx="50" cy="45" rx="30" ry="29" fill="${H}"/>` : ''}<path d="M27 40Q27 24 50 24T73 40Q74 70 50 72T27 40" fill="${c.skin}"/>${c.beard ? `<path d="M28 50Q30 74 50 75T72 50Q66 58 58 57Q50 53 42 57Q34 58 28 50" fill="${H}"/>` : ''}
  <g class="eyes">${c.shades ? '<path d="M29 41h19v7q-9 6-17 0zM52 41h19l-2 7q-8 6-17 0z" fill="#050608"/><path d="M29 42h42" stroke="#050608" stroke-width="3"/><path d="M33 43l5 0" stroke="#ff2436" stroke-width="1.5"/>' : `<circle cx="40" cy="46" r="3.2" fill="#15181d"/><circle cx="60" cy="46" r="3.2" fill="#15181d"/><path d="M34 38q6-4 11-1M55 37q6-3 11 1" stroke="${H}" stroke-width="2.6" fill="none"/>`}</g>
  ${c.glasses ? '<g fill="none" stroke="#e8e337" stroke-width="2"><circle cx="40" cy="46" r="8"/><circle cx="60" cy="46" r="8"/><path d="M48 46h4"/></g>' : ''}<path d="M50 48l-3 8h5" stroke="#0003" stroke-width="2" fill="none"/><path class="mouth" d="${c.shades ? 'M42 64q10 2 16-4' : 'M42 62q8 6 16 0'}" stroke="#4a1f1a" stroke-width="3" fill="none" stroke-linecap="round"/>
  ${hair}${c.headset ? '<path d="M23 46Q20 14 50 14T77 46" fill="none" stroke="#2b323c" stroke-width="4"/><rect x="18" y="40" width="9" height="15" rx="4" fill="#2b323c"/><path d="M23 55q4 14 18 12" fill="none" stroke="#2b323c" stroke-width="2.5"/><circle cx="42" cy="67" r="3" fill="#5fbf3a"/>' : ''}${c.earrings ? '<circle cx="26" cy="60" r="3" fill="#ffd24a"/><circle cx="74" cy="60" r="3" fill="#ffd24a"/>' : ''}</svg>`;
}

/* ── radio ── one voice at a time, never in the way of the road. */
const q = []; let talking = null;
export function radio(who, text) { q.push([who, text]); if (!talking) next(); }
export function radioClear() { q.length = 0; clearTimeout(talking); talking = null; $('#radio').hidden = true; }
export const isTalking = () => !!talking;
function next() {
  const e = q.shift(); if (!e) { talking = null; $('#radio').hidden = true; return; }
  const [who, text] = e, c = CAST[who]; $('#radio').hidden = false; $('#radio').dataset.who = who; $('#radio .pic').innerHTML = face(who); $('#radio b').textContent = `${c.name} / ${c.role}`; $('#radio p').textContent = text; audio.sfx.radio();
  talking = setTimeout(next, 2200 + text.length * 45);
}

/** Pops up mid-screen, floats off. The newest replaces the last. */
export function pop(text, kind = '') { const box = $('#pops'); while (box.childElementCount > 2) box.firstChild.remove(); const e = document.createElement('div'); e.className = 'pop ' + kind; e.textContent = text; box.append(e); setTimeout(() => e.remove(), 1300); }

/** Arrow keys move between whatever can be pressed, by where it is on screen. */
export function steer(root, key) {
  const all = [...root.querySelectorAll('button:not(:disabled)')].filter(b => b.offsetParent), at = document.activeElement; if (!all.length) return;
  if (!all.includes(at)) return all[0].focus();
  const c = b => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, [x, y] = c(at), h = key === 'ArrowLeft' || key === 'ArrowRight', sg = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : -1;
  let best = null, bd = 1e9; for (const b of all) { if (b === at) continue; const [bx, by] = c(b), dx = bx - x, dy = by - y, along = (h ? dx : dy) * sg, across = Math.abs(h ? dy : dx); if (along < 6) continue; const d = along + across * 2.4; if (d < bd) { bd = d; best = b; } }
  if (best) { best.focus(); best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); audio.sfx.tick(); }
}
