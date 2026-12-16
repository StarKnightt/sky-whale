// The near clouds: the bank the whale swims out of and the big one it dives into. Their shape is authored from
// round turrets on a flat base, roughened with noise and stored in a volume together with how deep each point is
// in shade. So drawing them only needs short steps near their edges, and everything else in the world can ask the
// same volume how much sun gets through.
import * as THREE from 'three/webgpu';
import { Fn, uint, uvec3, vec3, vec4, float, instanceIndex, textureStore, texture3D, sampler, uniformArray, wgslFn, Loop, exp, log, length } from 'three/tsl';
import { config } from '../config.js';
import { rng, lerp } from '../core/math.js';
import { CLOUD_BOX } from '../core/cloudbox.js';
import { CONSTANTS } from '../core/env.js';

// each cluster: where it stands, how wide, base and top height, how many turrets
const CLUSTERS = [
  // the bank the whale leaves, sitting on the headland and the western roofs
  { x: -138, z: -44, rx: 88, rz: 74, base: 62, top: 160, n: 16, seed: 5 },
  { x: -262, z: -120, rx: 120, rz: 84, base: 62, top: 226, n: 13, seed: 11 },
  // the great one over the water that it dives into: broad, with the sun behind its southern shoulder
  { x: -230, z: 138, rx: 96, rz: 112, base: 62, top: 236, n: 27, seed: 23, flat: 0.42 },
  { x: -372, z: 60, rx: 110, rz: 90, base: 62, top: 262, n: 13, seed: 31 },
  // smaller neighbours, with gaps between them for the sun
  { x: -420, z: 400, rx: 78, rz: 56, base: 62, top: 140, n: 8, seed: 47 },
  { x: -128, z: 318, rx: 42, rz: 28, base: 62, top: 106, n: 4, seed: 53 },
];
export const MAX_PUFFS = 110;

function makePuffs() {
  const puffs = [];
  for (const c of CLUSTERS) {
    const r = rng(c.seed * 977);
    for (let i = 0; i < c.n; i++) {
      // the middle turrets climb highest
      const a = i * 2.39996 + r() * 0.7, d = Math.sqrt((i + 0.3) / c.n);
      const x = c.x + Math.cos(a) * c.rx * d * 0.82, z = c.z + Math.sin(a) * c.rz * d * 0.82;
      const size = lerp(0.46, 0.27, d) * Math.min(c.rx, c.rz) * (0.8 + r() * 0.5);
      const high = lerp(1, c.flat ?? 0.18, Math.pow(d, 1.25)) * (0.72 + r() * 0.34);
      const top = lerp(c.base + size * 1.1, c.top, high);
      // a column of shrinking balls from the base to the top of this turret
      const steps = Math.max(1, Math.round((top - c.base) / (size * 1.15)));
      for (let k = 0; k < steps && puffs.length < MAX_PUFFS; k++) {
        const f = steps === 1 ? 0 : k / (steps - 1);
        const s = size * lerp(1.12, 0.72, f);
        puffs.push([x + (r() - 0.5) * size * 0.8, lerp(c.base + size * 0.5, top - s * 0.8, f), z + (r() - 0.5) * size * 0.8, s]);
      }
    }
  }
  return puffs;
}

const macro = wgslFn(/* wgsl */`
fn cloudMacro(p: vec3f, sd: f32, base: f32, shape: texture_3d<f32>, s: sampler) -> f32 {
  let n1 = textureSampleLevel(shape, s, p / vec3f(236.0, 212.0, 236.0), 0.0);
  let n2 = textureSampleLevel(shape, s, p / 92.0 + vec3f(0.31, 0.12, 0.77), 0.0);
  // billows push the surface in and out; metres, positive inside
  // and well clear of the surface they let go, so nothing floats about on its own
  var inner = -sd + ((n1.g - 0.5) * 46.0 + (n1.a - 0.5) * 22.0 + (n2.g - 0.5) * 24.0) * (1.0 - smoothstep(3.0, 19.0, sd));
  // bases are flat, and ragged underneath
  // no two parts hang at the same height, and bellies sag between them
  let n3 = textureSampleLevel(shape, s, vec3f(p.x, 40.0, p.z) / vec3f(610.0, 400.0, 610.0) + vec3f(0.15, 0.0, 0.4), 0.0);
  let floorY = base + 11.0 + (n3.a - 0.5) * 46.0 + (n1.a - 0.5) * 26.0 + (n2.a - 0.5) * 16.0 + (n1.g - 0.5) * 22.0;
  inner = min(inner, (p.y - floorY) * 0.6);
  // the hole the whale comes out of runs on toward the sun, so light pours out all round its head
  let a = p - vec3f(-58.0, 78.0, -19.0);
  let along = max(dot(a, SUN), -6.0);
  let shaft = length(a - SUN * along) - (17.0 + min(along, 150.0) * 0.05) - (n2.g - 0.5) * 48.0 - (n1.a - 0.5) * 30.0 - (n2.a - 0.5) * 14.0;
  return min(inner, shaft);
}
${CONSTANTS}
`);

const light = wgslFn(/* wgsl */`
fn cloudLight(p: vec3f, vol: texture_3d<f32>, shape: texture_3d<f32>, s: sampler, b0: vec3f, b1: vec3f) -> vec4f {
  let here = clInner(p, vol, s, b0, b1);
  // toward the sun, in steps that grow
  var od = 0.0;
  var t = 2.0;
  var st = 5.0;
  for (var i = 0; i < 30; i++) {
    od += clDense(clInner(p + SUN * t, vol, s, b0, b1)) * st;
    t += st;
    st *= 1.075;
  }
  var up = 0.0;
  t = 4.0;
  st = 8.0;
  for (var i = 0; i < 9; i++) {
    up += clDense(clInner(p + vec3f(0.18, 0.97, 0.12) * t, vol, s, b0, b1)) * st;
    t += st;
    st *= 1.28;
  }
  // under the clouds: the gap in them that lets the sun down onto the town, the beach and the harbour
  let g = p.xz - SUN.xz / SUN.y * (p.y - 22.0);
  let rag = (textureSampleLevel(shape, s, vec3f(g.x, 11.0, g.y) / 260.0, 0.0).g - 0.5) * 0.5;
  let gap = 1.0 - smoothstep(0.86, 1.14, length((g - vec2f(62.0, 18.0)) / vec2f(150.0, 185.0)) + rag);
  od *= 1.0 - gap * (1.0 - smoothstep(58.0, 70.0, p.y));
  return vec4f(here, od * 0.125, up * 0.045, 1.0);
}
fn clInner(p: vec3f, vol: texture_3d<f32>, s: sampler, b0: vec3f, b1: vec3f) -> f32 {
  let u = (p - b0) / (b1 - b0);
  if (any(u < vec3f(0.0)) || any(u > vec3f(1.0))) { return -60.0; }
  return textureSampleLevel(vol, s, u, 0.0).r;
}
fn clDense(inner: f32) -> f32 { return smoothstep(2.0, 13.0, inner); }
${CONSTANTS}
`);

function volumeTexture([w, h, d]) {
  const t = new THREE.Storage3DTexture(w, h, d);
  t.type = THREE.HalfFloatType;
  t.format = THREE.RGBAFormat;
  t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  return t;
}

/** RGBA volume: r = metres inside the cloud (negative outside), g = depth of cloud toward the sun, b = overhead. */
export async function buildCloudVolume(renderer, noise) {
  const size = config.volume;
  const puffs = makePuffs();
  const list = Array.from({ length: MAX_PUFFS }, (_, i) => new THREE.Vector4(...(puffs[i] || [0, -9999, 0, 1])));
  const P = uniformArray(list, 'vec4');
  const b0 = vec3(...CLOUD_BOX.min), b1 = vec3(...CLOUD_BOX.max);
  const n = [uint(size[0]), uint(size[1]), uint(size[2])];
  const total = size[0] * size[1] * size[2];
  const cell = () => {
    const i = instanceIndex;
    return uvec3(i.mod(n[0]), i.div(n[0]).mod(n[1]), i.div(n[0].mul(n[1])));
  };
  const shapeNode = texture3D(noise.shape);

  const rough = volumeTexture(size);
  const first = Fn(() => {
    const at = cell();
    const p = vec3(at).add(0.5).div(vec3(...size)).mul(b1.sub(b0)).add(b0).toVar();
    // smooth union of all the balls
    const sum = float(0).toVar();
    Loop(puffs.length, ({ i }) => {
      const b = P.element(i);
      const d = length(p.sub(b.xyz).mul(vec3(1, 1.08, 1))).sub(b.w);
      sum.addAssign(exp(d.div(-9)));
    });
    const sd = log(sum.max(1e-12)).mul(-9);
    textureStore(rough, at, vec4(macro({ p, sd, base: float(62), shape: shapeNode, s: sampler(shapeNode) }), 0, 0, 1));
  })().compute(total);
  await renderer.computeAsync(first);

  const vol = volumeTexture(size);
  const roughNode = texture3D(rough);
  const second = Fn(() => {
    const at = cell();
    const p = vec3(at).add(0.5).div(vec3(...size)).mul(b1.sub(b0)).add(b0);
    textureStore(vol, at, light({ p, vol: roughNode, shape: shapeNode, s: sampler(roughNode), b0, b1 }));
  })().compute(total);
  await renderer.computeAsync(second);
  rough.dispose();
  console.log(`[clouds] ${puffs.length} turret balls in a ${size.join('x')} volume`);
  return vol;
}
