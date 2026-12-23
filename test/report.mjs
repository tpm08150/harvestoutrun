import { STAGES } from '../js/stages.js'; import { RIGS } from '../js/rigs.js';
import { buildTrack, selfClearance } from '../js/track.js'; import { Sim, autopilot } from '../js/sim.js';
const run=(st,o,sk)=>{const s=new Sim(st,o),l={};let top=0,off=0,air=0,slack=99;while(s.state==='racing'&&s.t<400){s.step(autopilot(s,sk));for(const e of s.events)l[e.t]=(l[e.t]||0)+1;s.events.length=0;top=Math.max(top,s.car.speed);if(s.car.offroad)off++;if(!s.car.ground)air++;slack=Math.min(slack,s.clock);}return{s,l,top,off:off/120,air:air/120,slack}};
for(const st of STAGES){const t=buildTrack(st);let R=1e9;for(const k of t.k)R=Math.min(R,1/Math.max(1e-6,Math.abs(k)));const c=selfClearance(t);
console.log(`\n${st.id} len ${t.len} minR ${R.toFixed(0)} clear ${c.best.toFixed(0)}@${c.where}`);
for(const sk of [.95,.7,.4]){const r=run(st,{mode:'story'},sk);console.log(`  story sk${sk} ${r.s.state} ${r.s.why} t=${r.s.t.toFixed(1)} s=${r.s.car.s.toFixed(0)} cargo=${r.s.cargo.toFixed(0)} cases=${r.s.cases} top=${r.top.toFixed(0)} off=${r.off.toFixed(1)} air=${r.air.toFixed(1)} minclock=${r.slack.toFixed(1)}`,JSON.stringify(r.l))}
console.log('  trial',RIGS.map(g=>{const r=run(st,{mode:'trial',rig:g.id},.95);return g.id+' '+r.s.t.toFixed(1)+(r.s.state!=='won'?'!':'')}).join('  '))}
