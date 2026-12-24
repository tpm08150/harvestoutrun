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
/* The bigger sounds, for TAILLIGHTS. */
/** The singing lead: slides up from the note before, vibrato once it settles, and two echoes. */
let sung = 0;
function solo(t, f, len, vol = 0.12){
  [[0, 1], [3, 0.34], [6, 0.15]].forEach(([wait, k])=>{
    const at = t + wait*TR.step, g = AC.createGain(), lp = AC.createBiquadFilter(), vib = AC.createOscillator(), dep = AC.createGain();
    lp.type='lowpass'; lp.Q.value=1.2; lp.frequency.setValueAtTime(1800,at); lp.frequency.linearRampToValueAtTime(3800, at+0.09);
    g.gain.setValueAtTime(0.0001,at); g.gain.exponentialRampToValueAtTime(vol*k, at+0.025);
    g.gain.setValueAtTime(vol*k, at+len*0.75); g.gain.exponentialRampToValueAtTime(0.0001, at+len+0.06);
    vib.frequency.value=5.4; dep.gain.setValueAtTime(0,at); dep.gain.linearRampToValueAtTime(len>0.5?11:0, at+Math.min(len,0.6)); vib.connect(dep); vib.start(at); vib.stop(at+len+0.1);
    [['sawtooth',-6],['sawtooth',6],['square',0]].forEach(([type,cents])=>{
      const o=AC.createOscillator(); o.type=type; o.detune.value=cents; dep.connect(o.detune);
      o.frequency.setValueAtTime(sung||f,at); o.frequency.exponentialRampToValueAtTime(f, at+0.035);
      o.connect(lp); o.start(at); o.stop(at+len+0.1);
    });
    lp.connect(g); g.connect(MUS.filt);
  });
  sung = f;
}
/** A bar of chord that ducks out of the way of every kick. */
function swell(t, freqs, vol){
  const g = AC.createGain(), lp = AC.createBiquadFilter(), beat = TR.step*4;
  lp.type='lowpass'; lp.frequency.setValueAtTime(900,t); lp.frequency.linearRampToValueAtTime(2200, t+beat*4);
  for(let i=0;i<4;i++){ g.gain.setValueAtTime(vol*0.22, t+i*beat); g.gain.linearRampToValueAtTime(vol, t+(i+0.72)*beat); g.gain.linearRampToValueAtTime(vol*0.22, t+(i+0.995)*beat); }
  freqs.forEach(f=>[-10, 10].forEach(cents=>{ const o=AC.createOscillator(); o.type='sawtooth'; o.frequency.value=f; o.detune.value=cents; o.connect(lp); o.start(t); o.stop(t+beat*4); }));
  lp.connect(g); g.connect(MUS.filt);
}
/** The snare of 1985: a big room, with the door slammed on it. */
function gated(t, vol = 1){
  snare(t);
  const src=AC.createBufferSource(), g=AC.createGain(), bp=AC.createBiquadFilter(), o=AC.createOscillator(), og=AC.createGain();
  src.buffer=noise(); bp.type='bandpass'; bp.frequency.value=1300; bp.Q.value=0.5;
  g.gain.setValueAtTime(0.3*vol,t); g.gain.linearRampToValueAtTime(0.2*vol, t+0.17); g.gain.linearRampToValueAtTime(0.0001, t+0.2);
  src.connect(bp); bp.connect(g); g.connect(MUS.filt); src.start(t); src.stop(t+0.21);
  o.frequency.setValueAtTime(230,t); o.frequency.exponentialRampToValueAtTime(160, t+0.1); og.gain.setValueAtTime(0.3*vol,t); og.gain.exponentialRampToValueAtTime(0.0001, t+0.14);
  o.connect(og); og.connect(MUS.filt); o.start(t); o.stop(t+0.15);
}
function tom(t, f){
  const o=AC.createOscillator(), g=AC.createGain();
  o.frequency.setValueAtTime(f*1.6,t); o.frequency.exponentialRampToValueAtTime(f, t+0.09);
  g.gain.setValueAtTime(0.55,t); g.gain.exponentialRampToValueAtTime(0.0001, t+0.3);
  o.connect(g); g.connect(MUS.filt); o.start(t); o.stop(t+0.32);
}
function bell(t, f, vol = 0.07){
  [[f, vol], [f*2.001, vol*0.4]].forEach(([q, v])=>{ const o=AC.createOscillator(), g=AC.createGain(); o.type='triangle'; o.frequency.value=q; g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(v, t+0.006); g.gain.exponentialRampToValueAtTime(0.0001, t+0.5); o.connect(g); g.connect(MUS.filt); o.start(t); o.stop(t+0.52); });
}
/** Noise that opens up over `len` seconds (a riser), or falls away (a crash). */
function wash(t, len, up){
  const src=AC.createBufferSource(), g=AC.createGain(), bp=AC.createBiquadFilter(); src.buffer=noise(); src.loop=true;
  bp.type=up?'bandpass':'highpass'; bp.Q.value=up?1.1:0.3; bp.frequency.setValueAtTime(up?350:3600,t); if(up) bp.frequency.exponentialRampToValueAtTime(6500, t+len);
  g.gain.setValueAtTime(up?0.0001:0.2,t); g.gain.exponentialRampToValueAtTime(up?0.16:0.0001, t+len); if(up) g.gain.linearRampToValueAtTime(0.0001, t+len+0.03);
  src.connect(bp); bp.connect(g); g.connect(MUS.filt); src.start(t); src.stop(t+len+0.05);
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

/* TAILLIGHTS: sixty bars, about two minutes, so most runs never hear it repeat.
   Bars 0 intro, 4 verse, 12 build, 16 chorus (twice), 32 breakdown, 40 build,
   44 the chorus again a whole step up. F# minor; the C# major in the chorus is
   the one chord from outside, and it is what makes the last line pull home. */
const FM = { Fm: ['F#2', 'F#3', 'A3', 'C#4'], D: ['D2', 'F#3', 'A3', 'D4'], A: ['A2', 'E3', 'A3', 'C#4'], E: ['E2', 'G#3', 'B3', 'E4'], Bm: ['B2', 'F#3', 'B3', 'D4'], Cs: ['C#2', 'G#3', 'C#4', 'F4'], Ds: ['D#2', 'G3', 'A#3', 'D#4'] };
const TAIL = 'Fm D A E|Fm D A E Fm D A E|D D E Cs|D E Fm A D E Cs Fm|D E Fm A D E Cs Fm|Bm D Fm E Bm D Fm E|D D E Ds|D E Fm A D E Cs Fm|D E Fm A D E Cs Fm'.split(/[| ]/).map(n => FM[n]);
const VERSE = [[0,2,'F#4',2],[0,4,'A4',2],[0,6,'C#5',8],[1,0,'D5',4],[1,4,'C#5',2],[1,6,'A4',8],[2,2,'E4',2],[2,4,'A4',2],[2,6,'B4',4],[2,10,'C#5',6],[3,0,'B4',12],[4,2,'F#4',2],[4,4,'A4',2],[4,6,'C#5',6],[4,12,'E5',4],[5,0,'D5',6],[5,6,'C#5',4],[5,10,'A4',6],[6,0,'C#5',4],[6,4,'B4',2],[6,6,'A4',6],[6,12,'E4',4],[7,0,'G#4',6],[7,6,'B4',10]];
const HOOK = [[0,0,'A4',3],[0,3,'D5',3],[0,6,'F#5',9],[1,0,'E5',3],[1,3,'F#5',3],[1,6,'G#5',9],[2,0,'A5',6],[2,6,'G#5',3],[2,9,'F#5',3],[2,12,'C#5',4],[3,0,'E5',11],[3,12,'C#5',2],[3,14,'E5',2],[4,0,'F#5',3],[4,3,'F#5',3],[4,6,'A5',6],[4,12,'F#5',4],[5,0,'G#5',3],[5,3,'G#5',3],[5,6,'B5',9],[6,0,'C#6',6],[6,6,'B5',3],[6,9,'G#5',3],[6,12,'F5',4],[7,0,'F#5',14]];
const QUIET = [[0,0,'F#5',12],[0,12,'E5',4],[1,0,'D5',14],[2,0,'C#5',10],[2,10,'E5',6],[3,0,'B4',14],[4,0,'D5',8],[4,8,'F#5',8],[5,0,'A5',12],[5,12,'G#5',4],[6,0,'F#5',14],[7,0,'G#5',14]];
function taillights(bar, i, t, ph) {
  const n = (ph * 4 + bar) % TAIL.length, lift = n >= 44 ? Math.pow(2, 2 / 12) : 1, [root, ...notes] = TAIL[n].map(q => hz(q) * lift);
  const chorus = (n >= 16 && n < 32) || n >= 44, build = (n >= 12 && n < 16) || (n >= 40 && n < 44), calm = n >= 32 && n < 40, intro = n < 4;
  const tune = (rows, at, vol, k = 1) => { for (const [b, s, q, len] of rows) if (b === at && s === i) solo(t, hz(q) * lift * k, len * TR.step, vol); };
  if (n === 0 && i === 0) sung = 0;
  if (i === 0) swell(t, notes, 0.055);
  if (i === 0 && (n === 4 || n === 16 || n === 24 || n === 32 || n === 44 || n === 52)) wash(t, 2.2);
  if (i === 0 && (n === 12 || n === 40)) wash(t, TR.step * 64, true);
  // Bass: gallops round the kick in the open, holds its breath in the breakdown.
  if (calm) { if (i === 0 || i === 10) bass(t, root); } else if (i % 4) bass(t, root * (chorus && i % 4 === 2 ? 2 : 1)); else if (build || intro) bass(t, root);
  // Drums.
  if (build) { if (i % 4 === 0) kick(t); const last = n % 4 === 3, half = n % 4 === 2; if (last || (half ? i % 2 === 0 : i % 4 === 0)) (last && i > 11 ? gated : snare)(t); }
  else if (!calm) { if (!intro || n > 1) { if (i % 4 === 0) kick(t); } if (!intro) { if (i === 4 || i === 12) gated(t); hat(t, i % 4 === 2); } else if (i % 4 === 2) hat(t); }
  else if (i === 0 && n > 33) kick(t);
  if ((n === 11 || n === 23 || n === 31 || n === 39 || n === 59) && i > 9) tom(t, [196, 196, 147, 147, 110, 98][i - 10]);
  // The sparkle on top.
  if (calm || intro) { if (i % 2 === 0) bell(t, notes[(i / 2 + n) % 3] * (i % 8 === 6 ? 4 : 2), 0.09); }
  else if (chorus) { if (i % 4) arp(t, notes[ARP[i % 8] % 3] * (n % 8 > 3 ? 2 : 1)); } else if (i % 2 === 0) arp(t, notes[(i / 2 + n) % 3]);
  if (n >= 4 && n < 12) tune(VERSE, n - 4, 0.085);
  if (chorus) { const at = (n >= 44 ? n - 44 : n - 16) % 8; tune(HOOK, at, 0.092); }
  if (calm) tune(QUIET, n - 32, 0.075);
}
export const TRACKS = [
  { name: 'NIGHT SHIFT', bpm: 116, play(bar, i, t) { const c = AM[bar]; if (i === 0) pad(t, c.notes); if (i % 4 === 0) kick(t); if (i === 4 || i === 12) snare(t); if (i % 2 === 1) hat(t, i === 7 || i === 15); if (i % 2 === 0) bass(t, hz(c.root)); arp(t, hz(c.notes[ARP[i % 8] % 3])); } },
  { name: 'OVERDRIVE', bpm: 122, play(bar, i, t) { const c = AM[bar]; if (i === 0) pad(t, c.notes); if (i === 0 || i === 6 || i === 10) kick(t); if (i === 4 || i === 12) snare(t); hat(t, false); if (i % 4 === 0) bass(t, hz(c.root)); if (i % 2 === 0) arp(t, hz(c.notes[(i / 2) % 3])); line(L1, bar, i, t); } },
  { name: 'FIRST CALL', bpm: 112, play(bar, i, t, ph) { const c = CM[bar]; if (i === 0) pad(t, c.notes); if (i === 0 || i === 7 || i === 10) kick(t); if (i === 4 || i === 12) snare(t); if (i % 2 === 0) hat(t, i === 14); if ([0, 3, 6, 10, 12].includes(i)) bass(t, hz(c.root)); if (i % 2 === 0) arp(t, hz(c.notes[(i / 2 + bar) % 3])); if (ph % 2) line(L2, bar, i, t); } },
  { name: 'WALL CLOUD', bpm: 136, play(bar, i, t, ph) { const c = DM[bar]; if (i === 0) pad(t, c.notes); if (i % 4 === 0) kick(t); if (i === 4 || i === 12) snare(t); if (ph % 4 === 3 && bar === 3 && i > 8) snare(t); hat(t, i % 4 === 2); bass(t, hz(c.root) * (i % 4 === 3 ? 2 : 1)); if (i % 2) arp(t, hz(c.notes[(i + bar) % 3]) * 2); if (ph % 2) line(L3, bar, i, t); } },
  { name: 'DOORS AT EIGHT', bpm: 128, play(bar, i, t, ph) { const c = EM[bar]; if (i === 0) pad(t, c.notes); if (i % 4 === 0) kick(t); if (i === 4 || i === 12) snare(t); if (i % 4 === 2) hat(t, true); else hat(t, false); if (i % 2 === 0) bass(t, hz(c.root) * (i % 8 === 6 ? 2 : 1)); arp(t, hz(c.notes[ARP[(i + bar) % 8] % 3]) * (ph % 4 > 1 ? 2 : 1)); if (ph % 4) line(L4, bar, i, t); } },
  { name: 'TAILLIGHTS', bpm: 118, play: taillights },
];
/** Which track each stage opens with. */
export const SCORE = { menu: 0, yard: 2, downtown: 1, prairie: 2, storm: 3, ozark: 0, interstate: 5, tunnels: 3, showtime: 4 };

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

/** For checking a track by its sound: the music alone, driving flat out, as a buffer. */
export function bounce(track, seconds, from = 0, open = 7100) {
  const was = [AC, MUS.filt, TR.step, sung], ac = AC = new OfflineAudioContext(1, Math.ceil(seconds * 44100), 44100);
  try {
    const lim = ac.createDynamicsCompressor(), vol = ac.createGain(); lim.threshold.value = -10; lim.knee.value = 6; lim.ratio.value = 12; lim.attack.value = 0.003; lim.release.value = 0.16; vol.gain.value = 0.42;
    MUS.filt = ac.createBiquadFilter(); MUS.filt.type = 'lowpass'; MUS.filt.frequency.value = open; MUS.filt.Q.value = 0.6; MUS.filt.connect(vol); vol.connect(lim); lim.connect(ac.destination);
    TR.step = 60 / TRACKS[track].bpm / 4; for (let n = from, t = 0.05; t < seconds; n++, t += TR.step) TRACKS[track].play((n >> 4) & 3, n & 15, t, n >> 6);
  } finally { [AC, MUS.filt, TR.step, sung] = was; }
  return ac.startRendering();
}
