// Thin cloud pulled off the whale's fins and tail. Each trail is one ribbon of vapour that starts at the tip itself and
// hangs where the tip has been: full and white while the whale is leaving the cloud, a hair-thin line in clear air.
import * as THREE from 'three/webgpu';
import { wgslFn, texture, sampler, attribute, varying } from 'three/tsl';
import { U } from '../core/uniforms.js';
import { noise2, smoothstep } from '../core/math.js';
import { skyLib, shadowLib, lightInputs, LIGHT_PARAMS } from '../sky/lib.js';
import { poseAt, finPointWorld, flukePointWorld, LAP } from './swim.js';

// where each trail starts: flipper (side, share along it) or fluke (side, share along it, share of the body's length).
// clear: how much of it is left away from the cloud
const SOURCES = [
  { fin: 0, a: 0.98, w: 1, clear: 1 }, { fin: 1, a: 0.98, w: 1, clear: 1 }, { fin: 0, a: 0.72, w: 0.6, clear: 0 }, { fin: 1, a: 0.78, w: 0.6, clear: 0 },
  { fluke: [1, 0.97, 1.095], w: 1, clear: 0.8 }, { fluke: [-1, 0.97, 1.095], w: 1, clear: 0.8 }, { fluke: [1, 0.55, 1.045], w: 0.7, clear: 0 }, { fluke: [-1, 0.5, 1.04], w: 0.7, clear: 0 },
];
const N = 72, AGE = 3.4, STEP = AGE / (N - 1), GRID = 0.06;

const shade = wgslFn(/* wgsl */`
fn wispShade(wp: vec3f, info: vec4f, cam: vec3f, nz: texture_2d<f32>, sr: sampler, ${LIGHT_PARAMS}) -> vec4f {
  // info: across the ribbon -1..1, metres along it, age 0..1, strength
  let dist = length(cam - wp);
  let V = (cam - wp) / dist;
  let a = textureSample(nz, sr, vec2f(info.y * 0.011, info.x * 0.05 + 0.3));
  let b = textureSample(nz, sr, vec2f(info.y * 0.045, info.x * 0.12 + 0.7));
  // its edges fray and its middle thins in strands as it ages
  let v = info.x + (a.r - 0.5) * 1.1 * info.z;
  let core = exp(-v * v * mix(5.0, 3.4, info.z)) * smoothstep(1.0, 0.7, abs(info.x));
  let body = core * mix(1.0, smoothstep(0.28, 0.72, a.a * 0.45 + b.r * 0.55) * 1.5, smoothstep(0.03, 0.5, info.z));
  // never a veil across the lens
  let alpha = (1.0 - exp(-body * info.w)) * smoothstep(8.0, 22.0, dist);
  if (alpha < 0.002) { discard; }
  let mu = max(dot(-V, SUN), 0.0);
  let lit = cloudSun(wp, vol, sv);
  var col = SUNCOL * lit * (0.2 + 0.5 * pow(mu, 3.0) + 1.1 * pow(mu, 30.0)) + SKYAMB * 0.6 + GNDAMB * 0.2;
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
    for (let s = 0; s < SOURCES.length; s++) for (let i = 0; i < N - 1; i++) {
      const a = (s * N + i) * 2;
      index.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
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
    this.line = Array.from({ length: N }, () => new THREE.Vector3());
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
    const eye = camera.position, line = this.line, along = new THREE.Vector3(), across = new THREE.Vector3(), view = new THREE.Vector3();
    const speed = this.where(0, t, along).distanceTo(this.where(0, t - 1, across));
    for (let s = 0; s < SOURCES.length; s++) {
      const src = SOURCES[s];
      for (let i = 0; i < N; i++) {
        const age = i * STEP, when = t - age, p = this.where(s, when, line[i]);
        // the breeze carries it off, and it wanders more the longer it has hung there
        const c = when * 1.5 + s * 13.7, roam = 2.6 * age * smoothstep(0, 1.6, age);
        p.x += age * 0.5 + (noise2(c, 1.5) - 0.5) * roam;
        p.y += -age * 0.1 + (noise2(c, 7.5) - 0.5) * roam;
        p.z += -age * 0.25 + (noise2(c, 4.5) - 0.5) * roam;
      }
      for (let i = 0; i < N; i++) {
        const age = i * STEP, when = t - age, f = age / AGE, p = line[i];
        along.copy(line[Math.max(0, i - 1)]).sub(line[Math.min(N - 1, i + 1)]);
        view.copy(eye).sub(p).normalize();
        across.copy(view).cross(along).normalize();
        // heavy with cloud at the start of every lap and again as it dives, next to nothing in between
        const tl = ((when % LAP) + LAP) % LAP;
        const wet = Math.max(1 - smoothstep(1, 6.5, tl), smoothstep(LAP - 5, LAP, tl), 0.75 * smoothstep(43, 50, tl) * (1 - smoothstep(62, 70, tl)));
        const half = (0.08 + (0.3 + 0.5 * wet) * Math.pow(age, 0.8)) * (0.6 + 0.9 * noise2(when * 2.1 + s * 3.1, 4.4)) * (0.6 + 0.4 * src.w);
        // it comes off in breaths, not in a line: some beats leave a curl of mist behind, most leave nothing
        const breath = smoothstep(0.45, 0.8, noise2(when * 1.15 + s * 5.3, 9.1)), short = Math.max(0, 1 - age);
        const strength = (1.2 * wet * src.w * (0.35 + 0.65 * breath) * Math.pow(1 - f, 1.5) + 0.26 * src.clear * breath * short * short) * smoothstep(0, 0.06, age);
        const o = (s * N + i) * 2;
        for (let e = 0; e < 2; e++) {
          const v = e * 2 - 1, at = o + e;
          this.pos[at * 3] = p.x + across.x * half * v;
          this.pos[at * 3 + 1] = p.y + across.y * half * v;
          this.pos[at * 3 + 2] = p.z + across.z * half * v;
          this.info[at * 4] = v; this.info[at * 4 + 1] = when * speed + s * 37.7; this.info[at * 4 + 2] = f; this.info[at * 4 + 3] = strength;
        }
      }
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.trail.needsUpdate = true;
  }
}
