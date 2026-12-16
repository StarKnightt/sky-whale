// Thin cloud pulled off the whale's fins and tail. Each trail is a soft ribbon through the places a fin tip has been,
// drifting and widening as it ages; thick with vapour as the whale leaves the cloud, a faint thread after that.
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
const N = 64, AGE = 3.6, GRID = 0.06;

const shade = wgslFn(/* wgsl */`
fn wispShade(wp: vec3f, info: vec4f, cam: vec3f, nz: texture_2d<f32>, sr: sampler, ${LIGHT_PARAMS}) -> vec4f {
  // info: across -1..1, metres along, age 0..1, strength
  let dist = length(cam - wp);
  let V = (cam - wp) / dist;
  let a = textureSample(nz, sr, vec2f(info.y * 0.021, info.x * 0.085 + info.y * 0.004));
  let b = textureSample(nz, sr, vec2f(info.y * 0.052 + a.r * 0.22, info.x * 0.17 + a.g * 0.22));
  // fibres that wander across the ribbon and come apart as they age
  let edge = 1.0 - smoothstep(0.0, 1.0, abs(info.x + (a.r - 0.5) * 1.5 * smoothstep(0.0, 0.3, info.z)));
  let body = edge * edge * smoothstep(0.2 + info.z * 0.36, 1.0, 0.5 * a.r + 0.42 * b.r + 0.3 * edge);
  let fade = smoothstep(0.0, 0.03, info.z) * pow(clamp(1.0 - info.z, 0.0, 1.0), 1.5);
  // never a veil across the lens
  let alpha = (1.0 - exp(-body * fade * info.w * 1.1)) * 0.5 * smoothstep(7.0, 20.0, dist);
  if (alpha < 0.002) { discard; }
  let mu = max(dot(-V, SUN), 0.0);
  let lit = cloudSun(wp, vol, sv);
  var col = SUNCOL * lit * (0.15 + 0.5 * pow(mu, 3.0) + 1.1 * pow(mu, 30.0)) + SKYAMB * 0.42 + GNDAMB * 0.16;
  col = aerial(col, cam, wp);
  return vec4f(col, alpha);
}
`, [skyLib, shadowLib]);

export class Wisps {
  constructor(deps) {
    const count = SOURCES.length * N;
    this.pos = new Float32Array(count * 2 * 3);
    this.info = new Float32Array(count * 2 * 4);
    const g = new THREE.BufferGeometry(), index = [];
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('trail', new THREE.BufferAttribute(this.info, 4).setUsage(THREE.DynamicDrawUsage));
    for (let s = 0; s < SOURCES.length; s++) for (let i = 0; i < N - 1; i++) { const a = (s * N + i) * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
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

  update(t, camera) {
    const eye = camera.position, p = new THREE.Vector3(), q = new THREE.Vector3(), w = new THREE.Vector3(), centre = [];
    for (let s = 0; s < SOURCES.length; s++) {
      const src = SOURCES[s];
      for (let i = 0; i < N; i++) {
        const f = i / (N - 1), age = f * f * AGE, when = t - age, k = when / GRID, k0 = Math.floor(k);
        p.copy(this.at(k0)[s]).lerp(this.at(k0 + 1)[s], k - k0);
        // it hangs in the air, sinks a little, curls and is carried off by the breeze
        const c = when * 1.5 + s * 13.7, curl = 3.4 * age * smoothstep(0, 1.4, age);
        // it rolls up off the tip like any wake: a loose corkscrew that opens as it goes
        const spin = when * 5.2 + s * 2.1 + 2.6 * noise2(when * 0.9, s * 3.7), wide = 0.62 * age * (0.5 + noise2(when * 1.1 + s, 2.2));
        p.y += Math.sin(spin) * wide;
        p.x += Math.cos(spin) * wide * 0.8;
        p.z += Math.cos(spin) * wide * 0.8;
        p.x += age * 0.5 + (noise2(c, 1.5) - 0.5) * curl;
        p.y += -age * 0.12 + (noise2(c, 7.5) - 0.5) * curl;
        p.z += -age * 0.25 + (noise2(c, 4.5) - 0.5) * curl;
        (centre[i] ||= new THREE.Vector3()).copy(p);
      }
      for (let i = 0; i < N; i++) {
        const f = i / (N - 1), age = f * f * AGE, when = t - age, o = (s * N + i) * 2, c = centre[i];
        q.copy(centre[Math.min(N - 1, i + 1)]).sub(centre[Math.max(0, i - 1)]);
        w.copy(c).sub(eye).cross(q);
        const face = w.length() / (q.length() * c.distanceTo(eye) + 1e-6);
        w.normalize();
        const half = (0.22 + 0.74 * age) * (0.5 + 0.7 * src.w) * (0.45 + 1.2 * noise2(when * 2.3 + s * 3.3, 4.7));
        // heavy with cloud at the start of every lap, thin for the rest of it
        const tl = ((when % LAP) + LAP) % LAP;
        const wet = 0.26 + 1.4 * (1 - smoothstep(1.5, 11, tl)) + 1.25 * smoothstep(LAP - 5, LAP, tl) + 0.5 * smoothstep(40, 50, tl);
        const puff = 1.5 * smoothstep(0.3, 0.8, noise2(when * 2.2 + s * 5.1, 11.3)) + 0.5 * (1 - smoothstep(0, 1.2, age));
        for (let e = 0; e < 2; e++) {
          const side = e ? 1 : -1, v = o + e;
          this.pos[v * 3] = c.x + w.x * half * side;
          this.pos[v * 3 + 1] = c.y + w.y * half * side;
          this.pos[v * 3 + 2] = c.z + w.z * half * side;
          this.info[v * 4] = side;
          this.info[v * 4 + 1] = when * 10.6 + s * 31;
          this.info[v * 4 + 2] = f * f;
          this.info[v * 4 + 3] = src.w * wet * puff * clamp(face * 2.2 - 0.12);
        }
      }
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.trail.needsUpdate = true;
  }
}
