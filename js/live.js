/* ── Racing live ──────────────────────────────────────────────────────
   Up to six people on the same road at the same moment. Whoever opens the
   race hosts it: everyone else connects to them, and their browser passes the
   news round. Each player drives their own simulation and says where they are
   ten times a second, so nobody's connection can slow anybody's steering, and
   the finishing order is by each driver's own clock.

   Three parts: links (how two browsers talk), the door (how they find each
   other, through /api/race), and Room (what they say). Room knows nothing
   about the network, so the tests can run a whole race without one.
   ───────────────────────────────────────────────────────────────────── */
import { RIGS } from './rigs.js';
import { STAGES } from './stages.js';

export const VERSION = 1;                 // change it when the messages change
const SILENT = 15e3;                      // nothing heard for this long: they're gone
const IDLE = 15 * 60e3;                   // an empty room closes itself
const now = () => performance.now();
const wait = ms => new Promise(r => setTimeout(r, ms));
const random = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;

/* ── links ── send(m), close(), and you set .hear and .gone. */
class Link {
  hear = () => {}; gone = () => {}; dead = false;
  end() { if (this.dead) return; this.dead = true; this.gone(); }
}
/** Straight from browser to browser. */
class Direct extends Link {
  constructor(pc, ch) {
    super(); this.pc = pc; this.ch = ch; this.kind = 'direct';
    ch.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } this.hear(m); };
    ch.onclose = () => this.end(); pc.addEventListener('connectionstatechange', () => { if (/failed|closed/.test(pc.connectionState)) this.end(); });
  }
  send(m) { if (this.ch.readyState === 'open') try { this.ch.send(JSON.stringify(m)); } catch { /* closing */ } }
  close() { setTimeout(() => this.pc.close(), 300); this.end(); }     // let a goodbye out first
}
/** Through the mailboxes: everything not yet acknowledged goes in every time, so nothing is lost or repeated. */
export class Mail extends Link {
  out = []; base = 0; got = 0; kind = 'relay';
  send(m) { if (this.out.length > 900) return this.end(); this.out.push(m); }
  box() { return { ack: this.got, base: this.base, msgs: this.out }; }
  take(b) {
    if (!b || !Array.isArray(b.msgs)) return;
    while (this.base < b.ack && this.out.length) { this.out.shift(); this.base++; }
    b.msgs.forEach((m, i) => { if (b.base + i >= this.got) { this.got = b.base + i + 1; this.hear(m); } });
  }
  close() { this.end(); }
}

/* ── the door ─────────────────────────────────────────────────────── */
async function call(body) {
  const r = await fetch('/api/race', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout?.(9000) });
  const d = await r.json().catch(() => null); if (!r.ok || !d) throw Object.assign(new Error(d?.error || 'no answer'), { status: r.status }); return d;
}
// These two only ever tell a browser its own public address.
const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }] };
const gathered = pc => Promise.race([wait(2000), new Promise(r => { const f = () => pc.iceGatheringState === 'complete' && r(); pc.addEventListener('icegatheringstatechange', f); f(); })]);

/* ⚠️ On the fallback a race waits on these requests, so never on just one of them:
   past PATIENCE the next goes out anyway. Everything unacknowledged is in every
   one, and an answer older than one already read is thrown away. */
const PATIENCE = 700, PACE = 250;

/** Host a room. `welcome(link)` is called for everyone who gets in. */
export async function openDoor(welcome, closed) {
  const key = random(), { code } = await call({ op: 'open', key }), at = new Map(); let shut = false, busy = now(), wake = null;
  const leave = slot => { at.delete(slot); if (!shut) call({ op: 'free', code, key, slot }).catch(() => {}); };
  const admit = (slot, p, link) => { p.link = link; busy = now(); welcome(link); const was = link.gone; link.gone = () => { was(); if (at.get(slot) === p) leave(slot); }; };
  async function answer(slot, p, sdp) {
    const pc = p.pc = new RTCPeerConnection(ICE); pc.ondatachannel = e => { const ch = e.channel, go = () => { if (!p.link) admit(slot, p, new Direct(pc, ch)); }; if (ch.readyState === 'open') go(); else ch.onopen = go; };
    await pc.setRemoteDescription({ type: 'offer', sdp }); await pc.setLocalDescription(await pc.createAnswer()); await gathered(pc); p.down = { answer: pc.localDescription.sdp }; wake?.();
  }
  (async () => {
    let asked = 0, read = 0; while (!shut) {
      const downs = {}, relays = [...at.values()].some(p => p.mail && !p.mail.dead);
      for (const [slot, p] of at) if (p.mail) downs[slot] = p.mail.box(); else if (p.down && !p.link) downs[slot] = p.down;
      const n = ++asked, ask = (async () => { try {
        const { ups } = await call({ op: 'doors', code, key, downs }); if (n < read || shut) return; read = n;
        for (const n in ups) {
          const slot = +n, u = ups[n]; let p = at.get(slot);
          if (!u) { if (p?.mail) p.mail.end(); continue; }
          if (!u.id) continue;                                    // still knocking
          if (p && p.id !== u.id) { at.delete(slot); p.link?.end(); p = null; }
          if (!p) { at.set(slot, p = { id: u.id }); if (u.offer && !u.mail) answer(slot, p, u.offer).catch(() => {}); }
          if (u.mail && !p.mail) { p.pc?.close(); p.mail = new Mail(); admit(slot, p, p.mail); }
          if (u.mail && at.get(slot) === p) p.mail.take(u.mail);
        }
      } catch (e) { if (!shut && (e.status === 404 || e.status === 403)) { shut = true; closed('gone'); } } })();
      await (relays ? Promise.race([ask, wait(PATIENCE)]) : ask); if (shut) break;
      if (at.size) busy = now(); else if (now() - busy > IDLE) { api.close(); closed('idle'); break; }
      await new Promise(r => { wake = r; setTimeout(r, relays ? PACE : at.size >= 5 ? 5000 : 1300); });
    }
  })();
  const api = { code, close() { if (shut) return; shut = true; const last = {}; for (const [slot, p] of at) if (p.mail) last[slot] = p.mail.box(); (Object.keys(last).length ? call({ op: 'doors', code, key, downs: last }).then(() => wait(2500)) : wait(500)).then(() => call({ op: 'close', code, key })).catch(() => {}); } };
  return api;
}

/** Join a room by its code. Tries a direct connection, then the mailboxes. */
export async function knock(code, { relay = false } = {}) {
  const key = random(), id = key.slice(0, 10), { slot } = await call({ op: 'join', code, key }), swap = box => call({ op: 'box', code, slot, key, box });
  if (!relay && typeof RTCPeerConnection === 'function') {
    const pc = new RTCPeerConnection(ICE), ch = pc.createDataChannel('race'); let open = false, since = now(), told = false; const opened = new Promise(r => { ch.onopen = () => { open = true; r(); }; });
    try {
      await pc.setLocalDescription(await pc.createOffer()); await gathered(pc); let box = { id, offer: pc.localDescription.sdp };
      while (!open && now() - since < (told ? 6000 : 16e3)) {
        const r = told ? null : await swap(box); box = undefined;
        if (r?.box?.answer) { told = true; since = now(); await pc.setRemoteDescription({ type: 'answer', sdp: r.box.answer }); }
        await Promise.race([opened, wait(told ? 6000 : 700)]);
      }
    } catch (e) { if (e.status === 404) { pc.close(); throw e; } }
    if (open) return new Direct(pc, ch);
    pc.close(); if (!told) throw new Error('the host isn\'t answering');
  }
  const m = new Mail(); let bad = 0, asked = 0, read = 0, gone = false;
  (async () => {
    for (let last = false; !last;) {
      last = m.dead; const n = ++asked;                           // once more after closing, to say goodbye
      const ask = swap({ id, mail: m.box() }).then(r => { bad = 0; if (n > read && !m.dead) { read = n; m.take(r.box); } }, e => { if (e.status === 404 || ++bad > 12) m.end(), gone = true; });
      await Promise.race([ask, wait(PATIENCE)]); if (gone) return; await wait(PACE);
    }
  })();
  return m;
}

/* ── the room ─────────────────────────────────────────────────────── */
const rigs = new Set(RIGS.map(r => r.id)), stages = new Set(STAGES.map(s => s.id));
export const initials = s => String(s ?? '').replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || 'AAA';
const rigOf = r => (rigs.has(r) ? r : 'van');
/* Everything that arrives came from somebody else's browser, so nothing is taken on trust. */
const goodP = m => int(m.i, 0, 9000) && Array.isArray(m.d) && m.d.length % 4 === 0 && m.d.length <= 1200 && m.d.every(v => int(v, -1e6, 1e6));
const goodT = v => Number.isFinite(v) && v > 0 && v < 3600;

export class Room {
  /** hear(type, data): room, load, go, p, gate, home, left, closed. */
  constructor({ host, name, rig, stage, hear, clock = now }) {
    Object.assign(this, { host, hear, clock, stage, phase: 'lobby', heat: 0, me: host ? 0 : null, name: initials(name), rig, all: new Map(), links: new Map(), offset: 0, trip: Infinity, over: false });
    if (host) this.all.set(0, { id: 0, name: this.name, rig, state: 'lobby', t: null });
    this.beat = setInterval(() => this.check(), 2000);
  }
  get drivers() { return [...this.all.values()]; }
  get boss() { return this.all.get(0); }
  /** Who is still out on the road. */
  get driving() { return this.drivers.filter(d => /loading|ready|racing/.test(d.state)); }

  /* host */
  add(link) {
    let id = 1; while (this.links.has(id)) id++; link.last = this.clock(); this.links.set(id, link);
    link.hear = m => { link.last = this.clock(); this.fromGuest(id, link, m); }; link.gone = () => this.drop(id);
  }
  drop(id) { const l = this.links.get(id), d = this.all.get(id); this.links.delete(id); this.all.delete(id); if (l && !l.dead) l.close(); if (d && !this.over) { this.tell({ k: 'left', id, name: d.name }); this.hear('left', d); this.settle(); this.share(); } }
  tell(m, but) { for (const [id, l] of this.links) if (id !== but && this.all.has(id)) l.send(m); }
  share() { const all = this.drivers.map(({ id, name, rig, state, t }) => ({ id, name, rig, state, t })); for (const [id, l] of this.links) if (this.all.has(id)) l.send({ k: 'room', you: id, stage: this.stage, phase: this.phase, all }); this.hear('room'); }
  fromGuest(id, link, m) {
    if (!m || this.over) return; const d = this.all.get(id), racing = d && m.h === this.heat && d.state !== 'lobby' && d.state !== 'home';
    if (m.k === 'ping') return link.send({ k: 'pong', a: m.a, b: this.clock() });
    if (m.k === 'bye') return this.drop(id);
    if (m.k === 'hi' && !d) { if (m.v !== VERSION) { link.send({ k: 'old' }); return; } this.all.set(id, { id, name: initials(m.name), rig: rigOf(m.rig), state: 'lobby', t: null }); return this.share(); }
    if (!d) return;
    if (m.k === 'rig' && /lobby|home/.test(d.state)) { d.rig = rigOf(m.rig); return this.share(); }
    if (!racing) return;
    if (m.k === 'loaded') { d.state = this.phase === 'race' ? 'racing' : 'ready'; if (this.phase === 'load') this.ready(); else link.send({ k: 'go', h: this.heat, at: this.at }); }
    if (m.k === 'p' && goodP(m)) this.pass(id, 'p', { i: m.i, d: m.d });
    if (m.k === 'gate' && int(m.i, 0, 30) && goodT(m.t)) this.pass(id, 'gate', { i: m.i, t: m.t });
    if (m.k === 'home' && goodT(m.t)) this.arrive(id, m.t);
  }
  pass(id, k, o) { this.tell({ k, id, h: this.heat, ...o }, id); if (id !== 0) this.hear(k, { id, ...o }); }
  arrive(id, t) { const d = this.all.get(id); d.state = 'home'; d.t = t; this.pass(id, 'home', { t }); this.settle(); this.share(); }
  settle() { if (this.phase === 'load') this.ready(); if (this.phase === 'race' && !this.driving.length) this.phase = 'lobby'; }
  setStage(s) { if (this.host && stages.has(s) && this.phase === 'lobby') { this.stage = s; this.share(); } }
  start() {
    if (!this.host || this.all.size < 2) return false;
    this.heat++; this.phase = 'load'; for (const d of this.drivers) { d.state = 'loading'; d.t = null; }
    this.share(); const field = this.drivers.map(({ id, name, rig }) => ({ id, name, rig })), m = { k: 'load', h: this.heat, stage: this.stage, field }; this.tell(m); this.hear('load', { stage: this.stage, field });
    const h = this.heat; this.slow = setTimeout(() => { if (this.heat === h && this.phase === 'load') this.go(); }, 14e3); return true;
  }
  ready() { if (this.phase === 'load' && !this.drivers.some(d => d.state === 'loading')) this.go(); }
  /** Everyone starts at the same moment on the host's clock. A relayed guest needs longer to hear about it. */
  go() {
    clearTimeout(this.slow); if (!this.all.size) return; this.phase = 'race'; for (const d of this.drivers) if (d.state === 'ready') d.state = 'racing';
    this.at = this.clock() + ([...this.links.values()].some(l => l.kind === 'relay') ? 5200 : 3400); this.tell({ k: 'go', h: this.heat, at: this.at }); this.hear('go', { at: this.at }); this.share();
  }

  /* guest */
  enter(link) {
    this.link = link; link.last = this.clock(); link.hear = m => { link.last = this.clock(); this.fromHost(m); }; link.gone = () => this.shut('lost');
    link.send({ k: 'hi', v: VERSION, name: this.name, rig: this.rig }); this.ping();
  }
  ping() { this.link?.send({ k: 'ping', a: this.clock() }); }
  fromHost(m) {
    if (!m || this.over) return; const race = m.h === this.heat && int(m.id, 0, 9) && m.id !== this.me;
    if (m.k === 'pong' && Number.isFinite(m.a) && Number.isFinite(m.b)) { const n = this.clock(), trip = n - m.a; if (trip <= this.trip * 1.05) { this.trip = trip; this.offset = m.b - (m.a + n) / 2; } }
    if (m.k === 'old') this.shut('old'); if (m.k === 'close') this.shut('closed');
    if (m.k === 'room' && Array.isArray(m.all) && stages.has(m.stage)) { this.me = m.you; this.stage = m.stage; this.phase = m.phase; this.all = new Map(m.all.slice(0, 6).filter(d => d && int(d.id, 0, 9)).map(d => [d.id, { id: d.id, name: initials(d.name), rig: rigOf(d.rig), state: String(d.state), t: goodT(d.t) ? d.t : null }])); this.hear('room'); }
    if (m.k === 'load' && stages.has(m.stage) && Array.isArray(m.field)) { this.heat = m.h; const field = m.field.slice(0, 6).filter(d => d && int(d.id, 0, 9)).map(d => ({ id: d.id, name: initials(d.name), rig: rigOf(d.rig) })); if (field.some(d => d.id === this.me)) this.hear('load', { stage: m.stage, field }); }
    if (m.k === 'go' && m.h === this.heat && Number.isFinite(m.at)) this.hear('go', { at: m.at - this.offset });
    if (m.k === 'left' && int(m.id, 0, 9)) this.hear('left', { id: m.id, name: initials(m.name) });
    if (race && m.k === 'p' && goodP(m)) this.hear('p', { id: m.id, i: m.i, d: m.d });
    if (race && m.k === 'gate' && int(m.i, 0, 30) && goodT(m.t)) this.hear('gate', { id: m.id, i: m.i, t: m.t });
    if (race && m.k === 'home' && goodT(m.t)) this.hear('home', { id: m.id, t: m.t });
  }

  /* both */
  setRig(rig) { this.rig = rig; if (this.host) { const d = this.boss; if (/lobby|home/.test(d.state)) { d.rig = rig; this.share(); } } else this.link?.send({ k: 'rig', rig }); }
  loaded() { if (this.host) { this.boss.state = this.phase === 'race' ? 'racing' : 'ready'; this.ready(); } else this.link?.send({ k: 'loaded', h: this.heat }); }
  sample(i, d) { if (this.host) this.pass(0, 'p', { i, d }); else this.link?.send({ k: 'p', h: this.heat, i, d }); }
  gate(i, t) { if (this.host) this.pass(0, 'gate', { i, t }); else this.link?.send({ k: 'gate', h: this.heat, i, t }); }
  home(t) { if (this.host) this.arrive(0, t); else this.link?.send({ k: 'home', h: this.heat, t }); }
  check() { const n = this.clock(); if (this.host) { for (const [id, l] of [...this.links]) if (n - l.last > SILENT) this.drop(id); } else if (this.link) { this.ping(); if (n - this.link.last > SILENT) this.shut('lost'); } }
  shut(why) { if (this.over) return; this.over = true; clearInterval(this.beat); clearTimeout(this.slow); if (this.link && !this.link.dead) this.link.close(); this.hear('closed', { why }); }
  /** Leaving on purpose: say so, and don't tell ourselves about it. */
  leave() { if (this.over) return; this.over = true; clearInterval(this.beat); clearTimeout(this.slow); if (this.host) for (const l of this.links.values()) { l.send({ k: 'close' }); l.close(); } else if (this.link) { this.link.send({ k: 'bye' }); this.link.close(); } }
}
