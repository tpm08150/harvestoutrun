/* ── Sound ────────────────────────────────────────────────────────────
   Everything is made from oscillators and noise, so there is nothing to
   fetch. A lookahead scheduler queues notes on the audio clock about 120 ms
   early: setInterval is nowhere near steady enough to place one on a beat.
   Music and effects are separate buses, so turning the music off leaves the
   engine alone.

   Long sounds (engine, tyres, wind, rain) are each one voice made once and
   then bent. A new node per frame ends in a click track, then a stall.
   ───────────────────────────────────────────────────────────────────── */
let AC = null;
const MUS = { on: 1, step: 0, next: 0, track: 0, bus: null, filt: null, duck: null };
const TR = { step: 60 / 116 / 4 };

const SEMI = { C:0, 'C#':1, D:2, 'D#':3, E:4, F:5, 'F#':6, G:7, 'G#':8, A:9, 'A#':10, B:11 };
function hz(n){
  const m = /^([A-G]#?)(-?\d)$/.exec(n);
  if(!m) return 440;
  return 440 * Math.pow(2, (SEMI[m[1]] + (+m[2] + 1) * 12 - 69) / 12);
}

let noiseBuf = null;
function noise(){
  if(noiseBuf) return noiseBuf;
  noiseBuf = AC.createBuffer(1, AC.sampleRate * 0.5, AC.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for(let i=0;i<d.length;i++) d[i] = Math.random()*2 - 1;
  return noiseBuf;
}

/* ── voices ── */
function bass(t, f){
  const o = AC.createOscillator(), g = AC.createGain(), lp = AC.createBiquadFilter();
  o.type='sawtooth'; o.frequency.value=f;
  lp.type='lowpass'; lp.frequency.setValueAtTime(340,t);
  lp.frequency.exponentialRampToValueAtTime(140, t+0.18);
  g.gain.setValueAtTime(0.0001,t);
  g.gain.exponentialRampToValueAtTime(0.34, t+0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t+TR.step*1.9);
  o.connect(lp); lp.connect(g); g.connect(MUS.filt);
  o.start(t); o.stop(t+TR.step*2);
}
function arp(t, f){
  // Two saws a few cents apart is most of what makes this genre sound like it does.
  const g = AC.createGain(), lp = AC.createBiquadFilter();
  lp.type='lowpass'; lp.frequency.setValueAtTime(2600,t);
  lp.frequency.exponentialRampToValueAtTime(900, t+0.25);
  g.gain.setValueAtTime(0.0001,t);
  g.gain.exponentialRampToValueAtTime(0.15, t+0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t+TR.step*2.2);
  [-7, 7].forEach(cents=>{
    const o=AC.createOscillator();
    o.type='sawtooth'; o.frequency.value=f; o.detune.value=cents;
    o.connect(lp); o.start(t); o.stop(t+TR.step*2.4);
  });
  lp.connect(g); g.connect(MUS.filt);
}
function pad(t, notes){
  const g = AC.createGain(), lp = AC.createBiquadFilter();
  lp.type='lowpass'; lp.frequency.setValueAtTime(700,t);
  lp.frequency.linearRampToValueAtTime(1500, t+TR.step*8);
  g.gain.setValueAtTime(0.0001,t);
  g.gain.linearRampToValueAtTime(0.075, t+0.35);
  g.gain.linearRampToValueAtTime(0.0001, t+TR.step*16);
  notes.forEach(n=>{
    [-9, 9].forEach(cents=>{
      const o=AC.createOscillator();
      o.type='sawtooth'; o.frequency.value=hz(n); o.detune.value=cents;
      o.connect(lp); o.start(t); o.stop(t+TR.step*16.2);
    });
  });
  lp.connect(g); g.connect(MUS.filt);
}
function lead(t, f, len){
  const g = AC.createGain(), lp = AC.createBiquadFilter();
  lp.type='lowpass'; lp.frequency.value=3200;
  g.gain.setValueAtTime(0.0001,t);
  g.gain.exponentialRampToValueAtTime(0.13, t+0.03);
  g.gain.setValueAtTime(0.13, t+len*0.7);
  g.gain.exponentialRampToValueAtTime(0.0001, t+len);
  [-5, 5, 0].forEach(c=>{
    const o=AC.createOscillator();
    o.type='sawtooth'; o.frequency.value=f; o.detune.value=c;
    o.connect(lp); o.start(t); o.stop(t+len+0.05);
  });
  lp.connect(g); g.connect(MUS.filt);
}
function kick(t){
  const o=AC.createOscillator(), g=AC.createGain();
  o.frequency.setValueAtTime(150,t);
  o.frequency.exponentialRampToValueAtTime(45, t+0.11);
  g.gain.setValueAtTime(0.9,t);
  g.gain.exponentialRampToValueAtTime(0.0001, t+0.24);
  o.connect(g); g.connect(MUS.filt);
  o.start(t); o.stop(t+0.26);
}
function snare(t){
  const src=AC.createBufferSource(), g=AC.createGain(), hp=AC.createBiquadFilter();
  src.buffer=noise(); hp.type='highpass'; hp.frequency.value=1400;
  g.gain.setValueAtTime(0.42,t);
  g.gain.exponentialRampToValueAtTime(0.0001, t+0.19);
  src.connect(hp); hp.connect(g); g.connect(MUS.filt);
  src.start(t); src.stop(t+0.2);
}
function hat(t, open){
  const src=AC.createBufferSource(), g=AC.createGain(), hp=AC.createBiquadFilter();
  src.buffer=noise(); hp.type='highpass'; hp.frequency.value=7200;
  const len = open ? 0.16 : 0.045;
  g.gain.setValueAtTime(open?0.13:0.10, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t+len);
  src.connect(hp); hp.connect(g); g.connect(MUS.filt);
  src.start(t); src.stop(t+len+0.02);
}


/* ── tracks ── step is the sixteenth within a four-bar phrase (0..63). */
const ARP = [0, 1, 2, 1, 2, 1, 0, 1];
const chords = (...rows) => rows.map(([root, ...notes]) => ({ root, notes }));
const AM = chords(['A2', 'A3', 'C4', 'E4'], ['F2', 'F3', 'A3', 'C4'], ['C3', 'C4', 'E4', 'G4'], ['G2', 'G3', 'B3', 'D4']);
const DM = chords(['D2', 'D3', 'F3', 'A3'], ['A#2', 'A#3', 'D4', 'F4'], ['F2', 'F3', 'A3', 'C4'], ['C3', 'C4', 'E4', 'G4']);
const CM = chords(['C3', 'C4', 'E4', 'G4'], ['G2', 'B3', 'D4', 'G4'], ['A2', 'A3', 'C4', 'E4'], ['F2', 'A3', 'C4', 'F4']);
const EM = chords(['E2', 'E3', 'G3', 'B3'], ['C3', 'C4', 'E4', 'G4'], ['G2', 'G3', 'B3', 'D4'], ['D2', 'F#3', 'A3', 'D4']);
const line = (rows, bar, i, t) => { for (const [b, s, n, len] of rows) if (bar === b && i === s) lead(t, hz(n), len * TR.step); };
const L1 = [[0,0,'E5',6],[0,8,'D5',4],[1,0,'C5',6],[1,10,'A4',4],[2,0,'G4',6],[2,8,'E5',4],[3,0,'D5',8]];
const L2 = [[0,0,'G5',3],[0,4,'E5',3],[0,8,'C5',6],[1,0,'D5',3],[1,6,'B4',3],[1,10,'D5',5],[2,0,'E5',6],[2,8,'C5',6],[3,0,'F5',3],[3,4,'E5',3],[3,8,'D5',7]];
const L3 = [[0,0,'A4',5],[0,6,'D5',5],[0,12,'F5',4],[1,0,'F5',8],[1,10,'D5',5],[2,0,'C5',5],[2,6,'A4',5],[2,12,'C5',4],[3,0,'E5',12]];
const L4 = [[0,0,'B4',4],[0,4,'E5',8],[1,0,'G5',6],[1,8,'E5',6],[2,0,'D5',4],[2,4,'G5',8],[3,0,'F#5',6],[3,8,'D5',7]];
export const TRACKS = [
  { name: 'NIGHT SHIFT', bpm: 116, play(bar, i, t) { const c = AM[bar]; if (i === 0) pad(t, c.notes); if (i % 4 === 0) kick(t); if (i === 4 || i === 12) snare(t); if (i % 2 === 1) hat(t, i === 7 || i === 15); if (i % 2 === 0) bass(t, hz(c.root)); arp(t, hz(c.notes[ARP[i % 8] % 3])); } },
  { name: 'OVERDRIVE', bpm: 122, play(bar, i, t) { const c = AM[bar]; if (i === 0) pad(t, c.notes); if (i === 0 || i === 6 || i === 10) kick(t); if (i === 4 || i === 12) snare(t); hat(t, false); if (i % 4 === 0) bass(t, hz(c.root)); if (i % 2 === 0) arp(t, hz(c.notes[(i / 2) % 3])); line(L1, bar, i, t); } },
  { name: 'FIRST CALL', bpm: 112, play(bar, i, t, ph) { const c = CM[bar]; if (i === 0) pad(t, c.notes); if (i === 0 || i === 7 || i === 10) kick(t); if (i === 4 || i === 12) snare(t); if (i % 2 === 0) hat(t, i === 14); if ([0, 3, 6, 10, 12].includes(i)) bass(t, hz(c.root)); if (i % 2 === 0) arp(t, hz(c.notes[(i / 2 + bar) % 3])); if (ph % 2) line(L2, bar, i, t); } },
  { name: 'WALL CLOUD', bpm: 136, play(bar, i, t, ph) { const c = DM[bar]; if (i === 0) pad(t, c.notes); if (i % 4 === 0) kick(t); if (i === 4 || i === 12) snare(t); if (ph % 4 === 3 && bar === 3 && i > 8) snare(t); hat(t, i % 4 === 2); bass(t, hz(c.root) * (i % 4 === 3 ? 2 : 1)); if (i % 2) arp(t, hz(c.notes[(i + bar) % 3]) * 2); if (ph % 2) line(L3, bar, i, t); } },
  { name: 'DOORS AT EIGHT', bpm: 128, play(bar, i, t, ph) { const c = EM[bar]; if (i === 0) pad(t, c.notes); if (i % 4 === 0) kick(t); if (i === 4 || i === 12) snare(t); if (i % 4 === 2) hat(t, true); else hat(t, false); if (i % 2 === 0) bass(t, hz(c.root) * (i % 8 === 6 ? 2 : 1)); arp(t, hz(c.notes[ARP[(i + bar) % 8] % 3]) * (ph % 4 > 1 ? 2 : 1)); if (ph % 4) line(L4, bar, i, t); } },
];
/** Which track each stage opens with. */
export const SCORE = { menu: 0, yard: 2, downtown: 1, prairie: 2, storm: 3, ozark: 0, interstate: 1, tunnels: 3, showtime: 4 };

function schedule() {
  if (!AC || AC.state !== 'running') return;
  if (MUS.next < AC.currentTime - 0.3) MUS.next = AC.currentTime + 0.05;   // was asleep: don't dump what was missed
  while (MUS.next < AC.currentTime + 0.12) {
    if (MUS.on) try { TRACKS[MUS.track].play((MUS.step >> 4) & 3, MUS.step & 15, MUS.next, MUS.step >> 6); } catch { /* one lost note */ }
    MUS.next += TR.step; MUS.step++;
  }
}
const SFX = {};
const KEY = 'harvest:outrun:music';

/** Safe to call from any gesture, as often as you like. */
export function wake() {
  if (AC) { if (AC.state === 'suspended' && !document.hidden) AC.resume().catch(() => {}); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    const lim = AC.createDynamicsCompressor(); lim.threshold.value = -10; lim.knee.value = 6; lim.ratio.value = 12; lim.attack.value = 0.003; lim.release.value = 0.16; lim.connect(AC.destination);
    MUS.filt = AC.createBiquadFilter(); MUS.filt.type = 'lowpass'; MUS.filt.frequency.value = 1400; MUS.filt.Q.value = 0.6;
    MUS.duck = AC.createGain(); MUS.bus = AC.createGain(); MUS.filt.connect(MUS.duck); MUS.duck.connect(MUS.bus); MUS.bus.connect(lim);
    try { MUS.on = localStorage.getItem(KEY) === '0' ? 0 : 1; } catch { /* private window */ }
    MUS.bus.gain.value = MUS.on ? 0.42 : 0; MUS.next = AC.currentTime + 0.08; setInterval(schedule, 25);
    const bus = SFX.bus = AC.createGain(); bus.gain.value = 0.85; bus.connect(lim);
    const loop = (type, f, q) => { const s = AC.createBufferSource(), b = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = noise(); s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b); b.connect(g); g.connect(bus); s.start(); return { f: b.frequency, g: g.gain }; };
    SFX.sq = loop('bandpass', 2100, 5.5); SFX.wind = loop('lowpass', 500, 0.4); SFX.dirt = loop('lowpass', 420, 1.2); SFX.rain = loop('highpass', 3200, 0.3); SFX.jet = loop('bandpass', 900, 0.8);
    const eg = AC.createGain(), ef = AC.createBiquadFilter(), sh = AC.createWaveShaper(), cv = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; cv[i] = Math.tanh(x * 2.4); } sh.curve = cv;
    eg.gain.value = 0; ef.type = 'lowpass'; ef.frequency.value = 700; ef.Q.value = 1.4; const o = [['sawtooth', 0], ['square', -12], ['sawtooth', 9]].map(([type, det]) => { const q = AC.createOscillator(); q.type = type; q.detune.value = det; q.connect(sh); q.start(); return q; }); sh.connect(ef); ef.connect(eg); eg.connect(bus);
    SFX.eng = { o, f: ef.frequency, g: eg.gain }; SFX.ready = true;
  } catch { AC = null; }
}
export const running = () => !!AC && AC.state === 'running';
export function sleep() { AC?.suspend().catch(() => {}); }
export function play(track) { MUS.track = track; TR.step = 60 / TRACKS[track].bpm / 4; MUS.step = 0; if (AC) MUS.next = AC.currentTime + 0.06; }
export function skipTrack() { if (!MUS.on) return toggle(); play((MUS.track + 1) % TRACKS.length); return trackName(); }
export function toggle() { MUS.on = MUS.on ? 0 : 1; if (MUS.bus) MUS.bus.gain.setTargetAtTime(MUS.on ? 0.42 : 0, AC.currentTime, 0.04); try { localStorage.setItem(KEY, MUS.on); } catch { /* fine */ } return trackName(); }
export const trackName = () => (MUS.on ? TRACKS[MUS.track].name : 'MUSIC OFF');

const GEARS = [0, 0.2, 0.38, 0.58, 0.8, 1.5];
/** Every frame. s: {on, pct, rpm, throttle, squeal, dirt, air, boost, rain, eng, talk} */
export function drive(s) {
  if (!SFX.ready) return; const t = AC.currentTime, p = Math.max(0, s.pct);
  let g = 0; while (g < 4 && p > GEARS[g + 1]) g++; const u = (p - GEARS[g]) / (GEARS[g + 1] - GEARS[g]);
  const rev = s.air ? 1.05 : 0.36 + Math.min(1, u) * 0.5 + g * 0.045, hzv = (46 + rev * 118) * (s.eng || 1);
  SFX.eng.o[0].frequency.setTargetAtTime(hzv, t, 0.05); SFX.eng.o[1].frequency.setTargetAtTime(hzv / 2, t, 0.05); SFX.eng.o[2].frequency.setTargetAtTime(hzv * 1.5, t, 0.05);
  SFX.eng.f.setTargetAtTime(260 + rev * 900 + (s.throttle ? 900 : 0) + (s.boost ? 900 : 0), t, 0.08); SFX.eng.g.setTargetAtTime(s.on ? (s.throttle ? 0.085 : 0.05) : 0, t, 0.1);
  SFX.sq.g.setTargetAtTime(s.on ? Math.min(1, s.squeal) * 0.13 : 0, t, 0.05); SFX.sq.f.setTargetAtTime(1500 + s.squeal * 900 + p * 500, t, 0.08);
  SFX.wind.g.setTargetAtTime(s.on ? p * p * 0.13 : 0, t, 0.2); SFX.wind.f.setTargetAtTime(300 + p * 900, t, 0.2); SFX.dirt.g.setTargetAtTime(s.on && s.dirt ? 0.35 * Math.min(1, p * 2) : 0, t, 0.05); SFX.rain.g.setTargetAtTime(s.on ? s.rain : 0, t, 0.3);
  SFX.jet.g.setTargetAtTime(s.on && s.boost ? 0.3 : 0, t, 0.08); SFX.jet.f.setTargetAtTime(s.boost ? 1500 : 500, t, 0.3);
  MUS.filt.frequency.setTargetAtTime(s.on ? 1100 + p * 6000 : 2600, t, 0.25); MUS.duck.gain.setTargetAtTime(s.talk ? 0.55 : 1, t, 0.2);
}
const tone = (type, f0, f1, dur, vol, at = 0) => { if (!SFX.ready) return; const t = AC.currentTime + at, o = AC.createOscillator(), g = AC.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(SFX.bus); o.start(t); o.stop(t + dur + 0.03); };
const hiss = (type, f0, f1, dur, vol) => { if (!SFX.ready) return; const t = AC.currentTime, s = AC.createBufferSource(), b = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = noise(); s.loop = true; b.type = type; b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(b); b.connect(g); g.connect(SFX.bus); s.start(t); s.stop(t + dur + 0.02); };
export const sfx = {
  beep: go => tone('square', go ? 1050 : 660, go ? 1050 : 660, go ? 0.42 : 0.16, 0.2), tick: () => tone('square', 880, 880, 0.05, 0.06), pick: () => tone('triangle', 520, 780, 0.09, 0.16),
  crash: v => { const k = Math.max(0.15, Math.min(0.6, v)); hiss('lowpass', 2600, 300, 0.4, k); tone('sine', 130, 36, 0.26, k * 1.1); if (v > 0.35) hiss('bandpass', 4200, 1800, 0.25, 0.25); },
  smash: () => { hiss('bandpass', 1400, 500, 0.16, 0.3); tone('triangle', 240, 90, 0.1, 0.2); }, scrape: () => hiss('bandpass', 3300, 2600, 0.09, 0.14), whoosh: () => hiss('bandpass', 1800, 400, 0.3, 0.3), splash: () => hiss('highpass', 900, 2600, 0.35, 0.25),
  gem: k => { const b = { coffee: 392, tape: 330, clock: 660 }[k] || 784; [1, 1.26, 1.5].forEach((m, i) => tone('triangle', b * m, b * m, 0.12, 0.17, i * 0.045)); },
  gate: () => [523, 659, 784, 1047].forEach((f, i) => tone('square', f, f, 0.13, 0.1, i * 0.07)), boost: () => { hiss('bandpass', 400, 2600, 0.5, 0.4); tone('sawtooth', 90, 320, 0.4, 0.12); }, radio: () => { hiss('bandpass', 2200, 2400, 0.07, 0.1); tone('square', 1500, 1500, 0.04, 0.04); },
  thunder: () => { hiss('lowpass', 420, 60, 2.2, 0.75); }, win: () => [392, 523, 659, 784, 1047, 1319].forEach((f, i) => tone('square', f, f, i === 5 ? 0.6 : 0.16, 0.11, i * 0.11)), lose: () => [392, 370, 330, 262].forEach((f, i) => tone('sawtooth', f, f * 0.97, 0.3, 0.1, i * 0.22)), star: i => tone('triangle', 660 * (1 + i * 0.26), 1320 * (1 + i * 0.26), 0.3, 0.2), pop: () => { hiss('lowpass', 900, 120, 0.7, 0.3); },
};
