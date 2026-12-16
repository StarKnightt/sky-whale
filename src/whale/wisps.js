// Thin cloud pulled off the whale's fins and tail. Each trail is a string of soft puffs left where a fin tip has been,
// drifting and widening as they age; thick with vapour as the whale leaves the cloud, a faint thread after that.
import * as THREE from 'three/webgpu';
import { wgslFn, texture, sampler, attribute, varying } from 'three/tsl';
import { U } from '../core/uniforms.js';
import { noise2, smoothstep, clamp } from '../core/math.js';
import { skyLib, shadowLib, lightInputs, LIGHT_PARAMS } from '../sky/lib.js';
import { poseAt, finPointWorld, flukePointWorld, LAP } from './swim.js';

// where each trail starts: flipper (side, share along it) or fluke (side, share along it, share of the body's length)
const SOURCES = [
  { fin: 0, a: 0.98, w: 1 }, { fin: 1, a: 0.98, w: 1 }, { fin: 0, a: 0.7, w: 0.6 }, { fin: 1, a: 0.78, w: 0.6 },
  { fluke: [1, 0.97, 1.095], w: 1 }, { fluke: [-1, 0.97, 1.095], w: 1 }, { fluke: [1, 0.55, 1.045], w: 0.6 }, { fluke: [-1, 0.5, 1.04], w: 0.6 },
];
const N = 76, AGE = 3.8, STEP = AGE / N, GRID = 0.06;

const shade = wgslFn(/* wgsl */`
fn wispShade(wp: vec3f, info: vec4f, cam: vec3f, nz: texture_2d<f32>, sr: sampler, ${LIGHT_PARAMS}) -> vec4f {
  // info: along and across the puff -1..1, seed + age 0..1, strength
  let dist = length(cam - wp);
  let V = (cam - wp) / dist;
  let age = fract(info.z);
  let seed = floor(info.z) * vec2f(0.137, 0.291);
  let a = textureSample(nz, sr, seed + info.xy * vec2f(0.09, 0.11));
  let b = textureSample(nz, sr, seed * 1.7 + info.xy * vec2f(0.23, 0.31) + (a.rg - 0.5) * 0.2);
  // a soft ball of vapour, eaten away from its rim as it ages
  let r = length(info.xy);
  let ball = clamp(1.0 - r * r, 0.0, 1.0);
  let torn = 0.55 * a.r + 0.45 * b.r;
  let body = ball * ball * smoothstep(0.34 + 0.3 * age, 0.82 + 0.2 * age, torn + 0.4 * ball - 0.08);
  // never a veil across the lens
  let alpha = (1.0 - exp(-body * info.w)) * smoothstep(8.0, 22.0, dist);
  if (alpha < 0.002) { discard; }
  let mu = max(dot(-V, SUN), 0.0);
  let lit = cloudSun(wp, vol, sv);
  var col = SUNCOL * lit * (0.15 + 0.5 * pow(mu, 3.0) + 1.1 * pow(mu, 30.0)) + SKYAMB * 0.42 + GNDAMB * 0.16;
  col = aerial(col, cam, wp);
  return vec4f(col, alpha);
}
`, [skyLib, shadowLib]);

const hash = (k, s) => { const v = Math.sin(k * 12.9898 + s * 78.233) * 43758.5453; return v - Math.floor(v); };

export class Wisps {
  constructor(deps) {
    const count = SOURCES.length * N;
    this.pos = new Float32Array(count * 4 * 3);
    this.info = new Float32Array(count * 4 * 4);
    const g = new THREE.BufferGeometry(), index = [];
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('trail', new THREE.BufferAttribute(this.info, 4).setUsage(THREE.DynamicDrawUsage));
    for (let i = 0; i < count; i++) index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    g.setIndex(index);
    const m = new THREE.NodeMaterial();
    m.side = THREE.DoubleSide;
    m.transparent = true;
    m.depthWrite = false;
    // the frame's alpha holds distance, so only the colour is blended
    m.blending = THREE.CustomBlending;
    m.blendSrc = THREE.SrcAlphaFactor;
    m.blendDst = THREE.OneMinusSrcAlphaFactor;
    m.blendSrcAlpha = THREE.ZeroFactor;
    m.blendDstAlpha = THREE.OneFactor;
    const nz = texture(deps.noise2D), p = attribute('position', 'vec3');
    m.positionNode = p;
    m.fragmentNode = shade({ wp: varying(p, 'vWispP'), info: varying(attribute('trail', 'vec4'), 'vWispI'), cam: U.camPos, nz, sr: sampler(nz), ...lightInputs(deps) });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    this.geometry = g;
    this.cache = new Map();
    this.pose = poseAt(0);
  }

  /** Where every source was at step k of the time grid. */
  at(k) {
    let row = this.cache.get(k);
    if (!row) {
      const pose = poseAt(k * GRID, this.pose);
      row = SOURCES.map((s) => (s.fluke ? flukePointWorld(pose, ...s.fluke) : finPointWorld(pose, s.fin, s.a, -0.6)));
      this.cache.set(k, row);
      if (this.cache.size > 600) this.cache.delete(this.cache.keys().next().value);
    }
    return row;
  }

  /** Where source s was at time t. */
  where(s, t, out) {
    const k = t / GRID, k0 = Math.floor(k);
    return out.copy(this.at(k0)[s]).lerp(this.at(k0 + 1)[s], k - k0);
  }

  update(t, camera) {
    const eye = camera.position, p = new THREE.Vector3(), q = new THREE.Vector3(), along = new THREE.Vector3(), across = new THREE.Vector3(), view = new THREE.Vector3();
    // every puff belongs to the moment it was shed, so it hangs where it was left while the whale moves on
    const last = Math.floor(t / STEP);
    for (let s = 0; s < SOURCES.length; s++) {
      const src = SOURCES[s];
      for (let i = 0; i < N; i++) {
        const k = last - i, when = k * STEP, age = t - when, f = clamp(age / AGE), r = hash(k, s), r2 = hash(k + 0.5, s);
        this.where(s, when, p);
        this.where(s, when + 0.05, along).sub(this.where(s, when - 0.05, q));
        // it rolls loosely off the tip, spreads, sinks a little and is carried off by the breeze
        const c = when * 1.3 + s * 13.7, curl = 3.4 * age * smoothstep(0, 1.4, age);
        const spin = when * 4.1 + s * 2.1 + 2.6 * noise2(when * 0.9, s * 3.7), wide = 0.5 * age * (0.4 + noise2(when * 1.1 + s, 2.2));
        p.x += Math.cos(spin) * wide + age * 0.5 + (noise2(c, 1.5) - 0.5) * curl + (r - 0.5) * 0.35 * age;
        p.y += Math.sin(spin) * wide - age * 0.12 + (noise2(c, 7.5) - 0.5) * curl + (r2 - 0.5) * 0.35 * age;
        p.z += Math.cos(spin) * wide - age * 0.25 + (noise2(c, 4.5) - 0.5) * curl;
        // drawn out along the way the tip went, as far as that can be seen from here
        view.copy(eye).sub(p).normalize();
        along.normalize().addScaledVector(view, -along.dot(view));
        const seen = along.length();
        if (seen < 0.05) along.set(view.z, 0, -view.x);
        along.normalize();
        across.copy(view).cross(along);
        const half = (0.24 + 0.46 * Math.pow(age, 0.85)) * (0.55 + 0.55 * src.w) * (0.7 + 0.6 * r), long = half * (1 + 0.7 * seen * (1 - 0.6 * f));
        // heavy with cloud at the start of every lap, thin for the rest of it
        const tl = ((when % LAP) + LAP) % LAP;
        const wet = 0.2 + 1.7 * (1 - smoothstep(1, 8, tl)) + 1.25 * smoothstep(LAP - 5, LAP, tl) + 0.5 * smoothstep(40, 50, tl);
        const puff = (0.5 + r2) * (1.7 * smoothstep(0.3, 0.85, noise2(when * 2.6 + s * 5.1, 11.3)) + 0.35 * (1 - smoothstep(0, 0.8, age)));
        const strength = 0.32 * src.w * wet * puff * smoothstep(0, 0.35, age) * Math.pow(1 - f, 1.4);
        const o = (s * N + i) * 4, seed = Math.floor(r * 200) + Math.min(f, 0.999);
        for (let e = 0; e < 4; e++) {
          const u = e === 0 || e === 3 ? -1 : 1, v = e < 2 ? -1 : 1, at = o + e;
          this.pos[at * 3] = p.x + along.x * long * u + across.x * half * v;
          this.pos[at * 3 + 1] = p.y + along.y * long * u + across.y * half * v;
          this.pos[at * 3 + 2] = p.z + along.z * long * u + across.z * half * v;
          this.info[at * 4] = u; this.info[at * 4 + 1] = v; this.info[at * 4 + 2] = seed; this.info[at * 4 + 3] = strength;
        }
      }
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.trail.needsUpdate = true;
  }
}
