// Tiling 3D noise for the clouds, worked out once on the GPU at load.
import * as THREE from 'three/webgpu';
import { Fn, uint, uvec3, vec3, float, instanceIndex, textureStore, wgslFn } from 'three/tsl';

const lib = wgslFn(/* wgsl */`
fn cnHash(p: vec3u) -> vec3f {
  var v = p * 1664525u + vec3u(1013904223u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v = v ^ (v >> vec3u(16u));
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3f(v >> vec3u(8u)) / 16777215.0;
}
fn cnWorley(p: vec3f, freq: f32) -> f32 {
  let x = p * freq;
  let i = floor(x);
  let f = x - i;
  var md = 1.0;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var w = -1; w <= 1; w++) {
    let o = vec3f(f32(w), f32(y), f32(z));
    let q = i + o;
    let c = q - floor(q / freq) * freq;
    let d = o + cnHash(vec3u(c + vec3f(3.0))) - f;
    md = min(md, dot(d, d));
  } } }
  return clamp(1.0 - sqrt(md), 0.0, 1.0);
}
fn cnPerlin(p: vec3f, freq: f32) -> f32 {
  let x = p * freq;
  let i = floor(x);
  let f = x - i;
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var n: array<f32, 8>;
  for (var k = 0; k < 8; k++) {
    let o = vec3f(f32(k & 1), f32((k >> 1) & 1), f32((k >> 2) & 1));
    let q = i + o;
    let c = q - floor(q / freq) * freq;
    let g = normalize(cnHash(vec3u(c + vec3f(11.0))) * 2.0 - 1.0);
    n[k] = dot(g, f - o);
  }
  let a = mix(mix(n[0], n[1], u.x), mix(n[2], n[3], u.x), u.y);
  let b = mix(mix(n[4], n[5], u.x), mix(n[6], n[7], u.x), u.y);
  return mix(a, b, u.z);
}
`);

/** r = billows (perlin lifted by worley), g/b/a = worley at rising frequency. */
const shape = wgslFn(/* wgsl */`
fn cnShape(p: vec3f) -> vec4f {
  var pf = 0.0;
  var amp = 0.6;
  var fr = 4.0;
  for (var i = 0; i < 4; i++) { pf += amp * cnPerlin(p, fr); fr *= 2.0; amp *= 0.5; }
  let perlin = clamp(pf * 0.9 + 0.5, 0.0, 1.0);
  let a = cnWorley(p, 4.0);
  let b = cnWorley(p, 8.0);
  let c = cnWorley(p, 16.0);
  let d = cnWorley(p, 32.0);
  let w0 = a * 0.625 + b * 0.25 + c * 0.125;
  return vec4f(w0 + perlin * (1.0 - w0), w0, b * 0.625 + c * 0.25 + d * 0.125, perlin);
}
`, [lib]);

/** r, g, b = worley fbm at three sizes, a = soft perlin for tearing. */
const detail = wgslFn(/* wgsl */`
fn cnDetail(p: vec3f) -> vec4f {
  let a = cnWorley(p, 4.0);
  let b = cnWorley(p, 8.0);
  let c = cnWorley(p, 16.0);
  let q = cnPerlin(p + vec3f(0.37), 4.0) * 0.6 + cnPerlin(p, 8.0) * 0.3 + cnPerlin(p, 16.0) * 0.15;
  return vec4f(a * 0.6 + b * 0.28 + c * 0.12, b * 0.68 + c * 0.32, c, clamp(q * 0.9 + 0.5, 0.0, 1.0));
}
`, [lib]);

async function bake(renderer, size, fn) {
  const tex = new THREE.Storage3DTexture(size, size, size);
  tex.type = THREE.UnsignedByteType;
  tex.format = THREE.RGBAFormat;
  tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  const n = uint(size);
  const pass = Fn(() => {
    const i = instanceIndex;
    const at = uvec3(i.mod(n), i.div(n).mod(n), i.div(n.mul(n)));
    textureStore(tex, at, fn({ p: vec3(at).add(0.5).div(float(size)) }));
  })().compute(size * size * size);
  await renderer.computeAsync(pass);
  return tex;
}

export async function makeCloudNoise(renderer) {
  return { shape: await bake(renderer, 128, shape), detail: await bake(renderer, 64, detail) };
}

/** A tile of blue noise: jittering a march with it leaves fine grain that averages away instead of clumps. */
export function makeBlueNoise(size = 64) {
  const n = size * size;
  const energy = new Float32Array(n), taken = new Uint8Array(n), data = new Uint8Array(n);
  const R = 7, kernel = [];
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) kernel.push([x, y, Math.exp(-(x * x + y * y) / (2 * 1.9 * 1.9))]);
  let s = 71;
  const rand = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < n; i++) energy[i] = rand() * 1e-4;
  for (let rank = 0; rank < n; rank++) {
    let best = -1, low = Infinity;
    for (let i = 0; i < n; i++) if (!taken[i] && energy[i] < low) { low = energy[i]; best = i; }
    taken[best] = 1;
    data[best] = Math.floor((rank / n) * 256);
    const bx = best % size, by = (best / size) | 0;
    for (const [x, y, w] of kernel) energy[((by + y + size) % size) * size + ((bx + x + size) % size)] += w;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RedFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}
