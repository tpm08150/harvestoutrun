/* ── Renderer, bloom and the final grade ──────────────────────────────
   Four quality steps. It starts high and steps itself down when a machine
   can't keep up, and remembers where it settled, so an old laptop only has
   one rough minute in its life.
   ───────────────────────────────────────────────────────────────────── */
import * as THREE from 'three';
import { EffectComposer } from '../vendor/post/EffectComposer.js';
import { RenderPass } from '../vendor/post/RenderPass.js';
import { ShaderPass } from '../vendor/post/ShaderPass.js';
import { UnrealBloomPass } from '../vendor/post/UnrealBloomPass.js';

export const QUALITY = [
  { name: 'Low', dpr: 0.75, bloom: false, shadows: 0, msaa: 0, density: 0.25 },
  { name: 'Medium', dpr: 1, bloom: true, shadows: 1024, msaa: 0, density: 0.5 },
  { name: 'High', dpr: 1.5, bloom: true, shadows: 2048, msaa: 4, density: 1 },
  { name: 'Ultra', dpr: 2, bloom: true, shadows: 4096, msaa: 4, density: 1.4 },
];

const Final = {
  uniforms: { tDiffuse: { value: null }, exposure: { value: 1 }, blur: { value: 0 }, vig: { value: 0.32 }, hurt: { value: 0 }, sat: { value: 1.1 }, time: { value: 0 } },
  vertexShader: 'varying vec2 u; void main(){ u=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `varying vec2 u; uniform sampler2D tDiffuse; uniform float exposure,blur,vig,hurt,sat,time;
    vec3 aces(vec3 v){ v*=.72; vec3 a=v*(v+.0245786)-.000090537; mat3 m1=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777); mat3 m2=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
      v=m1*v; a=v*(v+.0245786)-.000090537; vec3 b=v*(.983729*v+.432951)+.238081; return clamp(m2*(a/b),0.,1.); }
    void main(){ vec2 c=u-.5; vec3 q;
      if(blur>.002){ q=vec3(0.); float j=fract(sin(dot(u,vec2(12.9898,78.233)))*43758.5453); for(int i=0;i<12;i++){ float k=1.-blur*(float(i)+j)*.007*smoothstep(.05,.6,length(c)); q+=texture2D(tDiffuse,vec2(.5)+c*k).rgb; } q/=12.; }
      else q=texture2D(tDiffuse,u).rgb;
      q*=exposure*1.55; float r=dot(c,c); q*=1.-vig*smoothstep(.12,.62,r); q=mix(q,vec3(.7,.03,.02),hurt*smoothstep(.1,.5,r));
      q=aces(q); float l=dot(q,vec3(.2126,.7152,.0722)); q=mix(vec3(l),q,sat); q=mix(q*12.92,1.055*pow(max(q,0.),vec3(1./2.4))-.055,step(.0031308,q));
      q+=(fract(sin(dot(u+time,vec2(12.9898,78.233)))*43758.5453)-.5)*.014; gl_FragColor=vec4(q,1.); }`,
};

const KEY = 'harvest:outrun:quality:v2';
export class Gfx {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap; this.renderer.toneMapping = THREE.NoToneMapping;
    this.canvas = canvas; this.camera = new THREE.PerspectiveCamera(62, 1, 0.3, 1600);
    let saved = null; try { saved = localStorage.getItem(KEY); } catch { /* private window */ }
    const touch = matchMedia('(hover:none) and (pointer:coarse)').matches;
    this.level = saved != null && QUALITY[+saved] ? +saved : touch ? 1 : 2; this.auto = true; this.slow = 0; this.n = 0; this.sum = 0;
    this.apply();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas.parentElement);
  }
  get q() { return QUALITY[this.level]; }
  set(level, remember = true) { this.level = Math.max(0, Math.min(QUALITY.length - 1, level)); if (remember) try { localStorage.setItem(KEY, this.level); } catch { /* fine */ } this.apply(); }
  apply() {
    const q = this.q; this.composer?.dispose(); this.bloom?.dispose();
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: q.msaa });
    this.composer = new EffectComposer(this.renderer, rt);
    this.rp = new RenderPass(new THREE.Scene(), this.camera); this.composer.addPass(this.rp);
    this.bloom = null; if (q.bloom) { this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.55, 1.0); this.composer.addPass(this.bloom); }
    this.final = new ShaderPass(Final); this.composer.addPass(this.final); this.resize();
  }
  resize() {
    const p = this.canvas.parentElement, w = Math.max(2, p.clientWidth), h = Math.max(2, p.clientHeight), d = Math.min(devicePixelRatio || 1, this.q.dpr);
    this.renderer.setPixelRatio(d); this.renderer.setSize(w, h, false); this.composer.setPixelRatio(d); this.composer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.w = w; this.h = h;
  }
  render(scene, th, fx) {
    this.rp.scene = scene; const u = this.final.uniforms;
    u.exposure.value = th.exp; u.blur.value = fx.blur; u.hurt.value = fx.hurt; u.time.value = fx.time % 10; u.vig.value = th.night ? 0.45 : 0.3;
    if (this.bloom) this.bloom.strength = th.night ? 0.62 : th.rain ? 0.45 : 0.32;
    this.composer.render();
  }
  /** Fed real frame times while racing. Steps down after about two slow seconds. */
  watch(ms) {
    if (!this.auto || document.hidden || ms > 250) return false;
    this.sum += ms; if (++this.n < 60) return false;
    const avg = this.sum / this.n; this.sum = this.n = 0; this.slow = avg > 23 ? this.slow + 1 : 0;
    if (this.slow >= 2 && this.level > 0) { this.slow = 0; this.set(this.level - 1); return true; }
    return false;
  }
}
