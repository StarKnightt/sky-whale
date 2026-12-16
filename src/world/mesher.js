// Builds the man-made things (houses, tower, quay, boats) from simple faces into single meshes, and the one
// material that shades them all by surface kind, weathering included.
import * as THREE from 'three/webgpu';
import { wgslFn, texture, sampler, attribute, positionWorld, normalWorld } from 'three/tsl';
import { U } from '../core/uniforms.js';
import { skyLib, shadowLib, lightInputs } from '../sky/lib.js';
import { heightLib } from './heights.js';

export const MAT = { plaster: 0, tile: 1, glass: 2, wood: 3, paint: 4, stone: 5, metal: 6, cloth: 7, lamp: 8, leaf: 9, cobble: 10, net: 11, hull: 12, sail: 13, rock: 14, shutter: 15 };

const V = (a) => (a.isVector3 ? a : new THREE.Vector3(...a));
const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nn = new THREE.Vector3(), uu = new THREE.Vector3(), vv = new THREE.Vector3();

export class Mesher {
  constructor() {
    this.count = 0;
    this.room = 0;
    this.grow(8192);
    this.index = [];
    this.matrix = new THREE.Matrix4();
    this.stack = [];
    this.setWear(0.3, 8);
  }

  grow(room) {
    const bigger = (old, Type, n) => { const a = new Type(room * n); if (old) a.set(old); return a; };
    this.pos = bigger(this.pos, Float32Array, 3);
    this.nrm = bigger(this.nrm, Int8Array, 4);
    this.tint = bigger(this.tint, Uint16Array, 4);
    this.uvs = bigger(this.uvs, Float32Array, 2);
    this.meta = bigger(this.meta, Float32Array, 2);
    this.room = room;
  }

  /** How old what follows looks (0..1), and the local height its walls reach (for run-off stains). */
  setWear(age, top) {
    this.age = age;
    this.top = top;
    return this;
  }

  push(position, rotY = 0, scale = 1) {
    this.stack.push(this.matrix.clone());
    const m = new THREE.Matrix4().compose(V(position), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rotY), new THREE.Vector3(scale, scale, scale));
    this.matrix.multiply(m);
    return this;
  }

  pop() {
    this.matrix.copy(this.stack.pop());
    return this;
  }

  vertex(p, n, color, mat, u, v) {
    if (this.count === this.room) this.grow(this.room * 2);
    const i = this.count++, e = this.matrix.elements;
    const { x, y, z } = p;
    this.pos[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
    this.pos[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    this.pos[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    const nx = e[0] * n.x + e[4] * n.y + e[8] * n.z, ny = e[1] * n.x + e[5] * n.y + e[9] * n.z, nz = e[2] * n.x + e[6] * n.y + e[10] * n.z;
    const k = 127 / (Math.hypot(nx, ny, nz) || 1);
    this.nrm[i * 4] = nx * k;
    this.nrm[i * 4 + 1] = ny * k;
    this.nrm[i * 4 + 2] = nz * k;
    for (let c = 0; c < 3; c++) this.tint[i * 4 + c] = Math.min(1, color[c]) * 65535;
    this.tint[i * 4 + 3] = this.age * 65535;
    this.uvs[i * 2] = u;
    this.uvs[i * 2 + 1] = v;
    this.meta[i * 2] = mat;
    this.meta[i * 2 + 1] = this.top;
    return i;
  }

  /** Polygon with corners counter-clockwise seen from outside. UVs are in metres along the face. */
  face(points, color, mat, normals = null) {
    const p = points.map(V);
    const n = nn.copy(e1.subVectors(p[1], p[0])).cross(e2.subVectors(p[2], p[0])).normalize();
    uu.set(0, 1, 0).cross(n);
    if (uu.lengthSq() < 1e-4) uu.set(1, 0, 0);
    uu.normalize();
    vv.copy(n).cross(uu);
    const first = this.count;
    for (let i = 0; i < p.length; i++) this.vertex(p[i], normals ? V(normals[i]) : n, color, mat, p[i].dot(uu), p[i].dot(vv));
    for (let i = 1; i < p.length - 1; i++) this.index.push(first, first + i, first + i + 1);
    return this;
  }

  /** Replace the texture coordinates of the last face drawn (when a shader needs them to mean something). */
  lastUVs(uvs) {
    const start = (this.count - uvs.length) * 2;
    uvs.forEach(([u, v], i) => {
      this.uvs[start + i * 2] = u;
      this.uvs[start + i * 2 + 1] = v;
    });
    return this;
  }

  /** Upright rectangle facing +z, by the centre of its base. */
  plate(x, y, z, w, h, color, mat) {
    return this.face([[x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z]], color, mat);
  }

  /** A thin slab standing proud of a wall that faces +z: front, sides and top only. */
  slab(x, y, z, w, h, d, color, mat, under = false) {
    const a = x - w / 2, b = x + w / 2, c = z - d / 2, e = z + d / 2, g = y + h;
    this.plate(x, y, e, w, h, color, mat);
    this.face([[b, y, e], [b, y, c], [b, g, c], [b, g, e]], color, mat);
    this.face([[a, y, c], [a, y, e], [a, g, e], [a, g, c]], color, mat);
    this.face([[a, g, e], [b, g, e], [b, g, c], [a, g, c]], color, mat);
    if (under) this.face([[a, y, c], [b, y, c], [b, y, e], [a, y, e]], color, mat);
    return this;
  }

  /** Box by centre of its base. */
  box(x, y, z, w, h, d, color, mat, { top = true, bottom = false, back = true } = {}) {
    const a = x - w / 2, b = x + w / 2, c = z - d / 2, e = z + d / 2, f = y, g = y + h;
    this.face([[a, f, e], [b, f, e], [b, g, e], [a, g, e]], color, mat);
    if (back) this.face([[b, f, c], [a, f, c], [a, g, c], [b, g, c]], color, mat);
    this.face([[b, f, e], [b, f, c], [b, g, c], [b, g, e]], color, mat);
    this.face([[a, f, c], [a, f, e], [a, g, e], [a, g, c]], color, mat);
    if (top) this.face([[a, g, e], [b, g, e], [b, g, c], [a, g, c]], color, mat);
    if (bottom) this.face([[a, f, c], [b, f, c], [b, f, e], [a, f, e]], color, mat);
    return this;
  }

  /** Surface of revolution. profile: [[radius, y], ...] from bottom to top. */
  lathe(x, z, profile, segments, color, mat) {
    const colorAt = typeof color === 'function' ? color : () => color;
    // round a turret the tile lanes run straight up and narrow to the top, so they are counted, not measured
    const tiled = mat === MAT.tile, lanes = tiled ? Math.round(Math.max(...profile.map((p) => p[0])) * 26) / 4.2 / (Math.PI * 2) : 0;
    let run = 0;
    for (let k = 0; k < profile.length - 1; k++) {
      const [r0, y0] = profile[k], [r1, y1] = profile[k + 1];
      const v0 = tiled ? run : y0, v1 = tiled ? (run += Math.hypot(r1 - r0, y1 - y0)) : y1, s0 = tiled ? lanes : r0, s1 = tiled ? lanes : r1;
      const slope = Math.atan2(r0 - r1, y1 - y0);
      const col = colorAt(k);
      for (let i = 0; i < segments; i++) {
        const a0 = (i / segments) * Math.PI * 2, a1 = ((i + 1) / segments) * Math.PI * 2;
        const p = (a, r, y) => new THREE.Vector3(x + Math.sin(a) * r, y, z + Math.cos(a) * r);
        const n = (a) => new THREE.Vector3(Math.sin(a) * Math.cos(slope), Math.sin(slope), Math.cos(a) * Math.cos(slope));
        const ids = [
          this.vertex(p(a0, r0, y0), n(a0), col, mat, a0 * s0, v0),
          this.vertex(p(a1, r0, y0), n(a1), col, mat, a1 * s0, v0),
          this.vertex(p(a1, r1, y1), n(a1), col, mat, a1 * s1, v1),
          this.vertex(p(a0, r1, y1), n(a0), col, mat, a0 * s1, v1),
        ];
        this.index.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
      }
    }
    return this;
  }

  /** Thin square rod between two points (masts, rails, rigging). */
  rod(from, to, thick, color, mat) {
    const a = V(from), b = V(to);
    const dir = new THREE.Vector3().subVectors(b, a).normalize();
    const s = new THREE.Vector3(0, 1, 0).cross(dir);
    if (s.lengthSq() < 1e-4) s.set(1, 0, 0);
    s.normalize().multiplyScalar(thick / 2);
    const t = dir.clone().cross(s).normalize().multiplyScalar(thick / 2);
    const ring = (p) => [p.clone().add(s).add(t), p.clone().sub(s).add(t), p.clone().sub(s).sub(t), p.clone().add(s).sub(t)];
    const A = ring(a), B = ring(b);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.face([A[i], A[j], B[j], B[i]], color, mat);
    }
    return this;
  }

  build() {
    const g = new THREE.BufferGeometry(), n = this.count;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, n * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nrm.slice(0, n * 4), 4, true));
    g.setAttribute('tint', new THREE.BufferAttribute(this.tint.slice(0, n * 4), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uvs.slice(0, n * 2), 2));
    g.setAttribute('info', new THREE.BufferAttribute(this.meta.slice(0, n * 2), 2));
    g.setIndex(this.index);
    g.computeBoundingSphere();
    this.pos = this.nrm = this.tint = this.uvs = this.meta = this.index = null;
    return g;
  }
}

const builtShade = wgslFn(/* wgsl */`
fn builtShade(wp: vec3f, nrm: vec3f, tint4: vec4f, uvv: vec2f, info: vec2f, cam: vec3f, hmap: texture_2d<f32>,
  nz: texture_2d<f32>, sr: sampler, dome: texture_2d<f32>, ssky: sampler, ride: f32,
  smat: mat4x4f, smap: texture_depth_2d, sh: sampler_comparison, wmat: mat4x4f, wmap: texture_depth_2d, vol: texture_3d<f32>, sv: sampler) -> vec4f {
  let tint = tint4.rgb;
  let kind = info.x;
  let wear = vec2f(tint4.a, info.y);
  let shift = vec2f(wp.x, wp.z) * 0.0071;
  let n1 = textureSample(nz, sr, uvv * 0.105 + shift);
  let n2 = textureSample(nz, sr, uvv * 0.61 + shift * 3.0);
  // long vertical runs
  let n3 = textureSample(nz, sr, vec2f(uvv.x * 0.42, uvv.y * 0.032) + shift * 5.0);
  let n4 = textureSample(nz, sr, uvv * 0.23 + vec2f(0.37, 0.11) + shift * 2.0);
  let bx = textureSample(nz, sr, uvv * 0.61 + shift * 3.0 + vec2f(0.012, 0.0));
  let by = textureSample(nz, sr, uvv * 0.61 + shift * 3.0 + vec2f(0.0, 0.012));
  let leafN = textureSample(nz, sr, uvv * 1.7 + shift * 9.0);
  let cobN = textureSample(nz, sr, uvv * 0.34);
  // metres of surface under one pixel, each way. From the whale's back whole roofs go by at the distance where a row of
  // tiles is thinner than that, and rows beating against pixels crawl as black stripes: there they melt into their average.
  let foot = vec2f(length(vec2f(dpdx(uvv.x), dpdy(uvv.x))), length(vec2f(dpdx(uvv.y), dpdy(uvv.y))));

  let toEye = cam - wp;
  let dist = length(toEye);
  let V = toEye / dist;
  var n = normalize(nrm);
  if (dot(n, V) < 0.0) { n = -n; }
  let m = i32(kind + 0.5);
  var col = tint;
  var rough = 0.0;
  var ao = 1.0;
  let near = 1.0 - smoothstep(90.0, 320.0, dist);
  let age = wear.x;
  var T = cross(vec3f(0.0, 1.0, 0.0), n);
  T = T / max(length(T), 0.001);
  let B = cross(n, T);
  let grain = vec2f(bx.r - n2.r, by.r - n2.r);

  if (m == 0) {
    // limewash laid on in uneven coats, SUN-bleached in places and grimy in others
    col *= 0.88 + 0.2 * n1.r;
    col = mix(col, col * vec3f(0.84, 0.75, 0.61), smoothstep(0.45, 0.66, n4.r * 0.7 + n2.a * 0.3) * (0.2 + age * 0.45));
    // trowel marks and old patches, so a bare wall is never one flat colour
    col *= 0.9 + 0.2 * smoothstep(0.3, 0.7, n2.a * 0.5 + n1.g * 0.5);
    col = mix(col, col * vec3f(0.8, 0.79, 0.76), smoothstep(0.6, 0.63, n1.a * 0.6 + n4.a * 0.4) * 0.5);
    col = mix(col, col * vec3f(0.7, 0.72, 0.74), smoothstep(0.55, 0.8, n1.a) * age * 0.55);
    // the grain of the float, and pits where it has weathered
    col *= 1.0 - (0.5 - leafN.r) * 0.24 * near;
    col *= 1.0 - smoothstep(0.66, 0.74, leafN.a) * 0.22 * near;
    // rain runs down from the eaves
    let top = max(wear.y - uvv.y, 0.0);
    let streak = smoothstep(0.5, 0.64, n3.r * 0.8 + n2.r * 0.2) * (exp(-top * 0.38) + 0.26);
    col *= 1.0 - clamp(streak, 0.0, 1.0) * (0.14 + 0.4 * age);
    // plaster fallen away to the stone underneath
    let low = smoothstep(2.4, 0.0, uvv.y);
    let hole = n4.g * 0.5 + n1.g * 0.32 + n2.r * 0.22 + low * 0.17;
    let edge = 0.86 - age * 0.2;
    let peel = smoothstep(edge, edge + 0.025, hole);
    let rim = smoothstep(edge - 0.07, edge, hole) * (1.0 - peel);
    let course = floor(uvv.y * 3.3);
    let block = fract(uvv.x * 1.9 + course * 0.47);
    let mortar = max(1.0 - smoothstep(0.03, 0.14, block), 1.0 - smoothstep(0.05, 0.2, fract(uvv.y * 3.3)));
    var rubble = mix(vec3f(0.34, 0.21, 0.11), vec3f(0.5, 0.38, 0.22), n2.a) * (0.75 + 0.5 * n2.r);
    rubble = mix(rubble, vec3f(0.55, 0.48, 0.36), mortar * 0.7 * near);
    col *= 1.0 - rim * 0.22;
    col = mix(col, rubble, peel);
    // damp rising from the ground
    let damp = smoothstep(2.2, 0.0, uvv.y + (n2.r - 0.5) * 2.2);
    col *= mix(vec3f(1.0), vec3f(0.55, 0.54, 0.42), damp * (0.3 + 0.55 * age));
    // cracks
    let crack = (1.0 - smoothstep(0.0, 0.035, n4.b)) * smoothstep(0.44, 0.58, n1.r);
    col *= 1.0 - crack * (0.34 + 0.34 * age) * near;
    n = normalize(n - (T * grain.x + B * grain.y) * (0.9 + peel * 2.0) * near);
    ao = 1.0 - exp(-top * 2.4) * 0.28;
  } else if (m == 1) {
    // curved clay tiles in straight lanes from ridge to eave, laid by hand: each a touch out of line
    let jx = uvv.x * 4.2 + (n4.r - 0.5) * 0.22;
    let jy0 = uvv.y * 2.7 + (n1.a - 0.5) * 0.3;
    let jy = jy0 + (fract(sin(floor(jx) * 91.7) * 4375.85) - 0.5) * 0.34;
    let id = floor(vec2f(jx, jy));
    let fx = 1.0 - ride * smoothstep(0.2, 0.46, foot.x * 4.2);
    let fy = 1.0 - ride * smoothstep(0.2, 0.46, foot.y * 2.7);
    let lane = fract(jx);
    let row = fract(jy);
    let r = fract(sin(dot(id, vec2f(12.9898, 78.233))) * 43758.5453);
    let r2 = fract(sin(dot(id, vec2f(39.3468, 11.135))) * 24634.6345);
    var c = tint;
    c = mix(c, tint * vec3f(0.74, 0.68, 0.68), step(0.6, r));
    c = mix(c, mix(tint, vec3f(0.5, 0.31, 0.18), 0.55), step(0.82, r));
    c = mix(c, mix(tint, vec3f(0.42, 0.34, 0.25), 0.65), step(0.94, r));
    col = mix(tint * 0.86, c * (0.82 + 0.3 * r2), near * fx * fy);
    // whole patches replaced or sooted
    col *= mix(vec3f(1.0), vec3f(1.3, 1.05, 0.8), smoothstep(0.6, 0.64, n4.g) * 0.4);
    col *= 0.7 + 0.55 * n1.r;
    // lichen bloom and moss in the hollows
    col = mix(col, vec3f(0.4, 0.38, 0.24), smoothstep(0.55, 0.78, n1.g + (n2.a - 0.5) * 0.5) * (0.2 + age * 0.55));
    col = mix(col, vec3f(0.06, 0.085, 0.018), smoothstep(0.6, 0.76, n4.a + (1.0 - abs(lane - 0.5) * 2.0 - 0.5) * -0.25) * smoothstep(0.35, 0.9, age) * 0.85);
    let lip = 1.0 - smoothstep(0.0, 0.24, row);
    // half-round barrels: the crowns catch the sky, the valleys between them hardly see it
    let barrel = cos((lane - 0.5) * 3.14159);
    col *= mix(1.0, mix(0.87, 0.3 + 0.86 * pow(barrel, 0.75), fx), near) * (1.0 - mix(0.12, lip, fy) * 0.55 * near);
    n = normalize(n + T * sin((lane - 0.5) * 3.14159) * 1.15 * near * fx + B * (row - 0.5) * 0.35 * near * fy - (T * grain.x + B * grain.y) * 0.8 * near);
  } else if (m == 3) {
    // old paint on boards, scoured back to grey wood
    let plank = fract(uvv.x * 5.5);
    col *= 0.72 + 0.5 * n2.a;
    col = mix(col, vec3f(0.3, 0.25, 0.18) * (0.6 + n2.r), smoothstep(0.66 - age * 0.1, 0.9 - age * 0.1, n3.r * 0.8 + n2.g * 0.2) * 0.6);
    col *= 1.0 - (1.0 - smoothstep(0.02, 0.12, plank)) * 0.35 * near;
  } else if (m == 15) {
    // louvred shutter (uv: 0..1 across, metres up): stiles, a rail every so often, tilted slats between them
    let stile = 1.0 - smoothstep(0.1, 0.13, min(uvv.x, 1.0 - uvv.x));
    let rail = 1.0 - smoothstep(0.05, 0.062, abs(fract(uvv.y / 0.74 + 0.07) - 0.07) * 0.74);
    let close = (1.0 - smoothstep(22.0, 62.0, dist)) * (1.0 - ride * smoothstep(0.2, 0.46, foot.y * 15.0));
    let slat = fract(uvv.y * 15.0);
    let face = mix(0.74, mix(0.34, 1.12, smoothstep(0.08, 0.8, slat)), close);
    col *= mix(face, 1.0, max(stile, rail));
    // the sun has bleached it and the rain has run down it, evenly and gently
    col = mix(col, col * 1.35 + vec3f(0.02, 0.022, 0.02), smoothstep(0.35, 0.75, n3.r) * (0.25 + age * 0.45));
    col *= 0.88 + 0.22 * n1.r;
  } else if (m == 5) {
    let wob = uvv.y * 2.1 + (n4.r - 0.5) * 0.7;
    let course = floor(wob);
    let run = uvv.x * 1.15 + course * 0.43 + (n2.r - 0.5) * 0.4;
    let mortar = max(1.0 - smoothstep(0.02, 0.11, fract(run)), 1.0 - smoothstep(0.03, 0.17, fract(wob)));
    let r = fract(sin(dot(vec2f(floor(run), course), vec2f(12.9898, 78.233))) * 43758.5453);
    col *= (0.66 + 0.55 * r) * (0.72 + 0.55 * n2.r) * (1.0 - mortar * 0.38 * near);
    col = mix(col, col * vec3f(0.62, 0.68, 0.4), smoothstep(0.55, 0.75, n1.g) * 0.7);
    n = normalize(n - (T * grain.x + B * grain.y) * 2.2 * near);
  } else if (m == 14) {
    // quarried rock: broken faces, stained and pitted, no courses
    col *= (0.55 + 0.75 * n2.r) * (0.75 + 0.5 * n3.r);
    col = mix(col, vec3f(0.3, 0.27, 0.22) * (0.6 + 0.6 * n2.a), smoothstep(0.55, 0.7, n1.r * 0.5 + n3.g * 0.5) * 0.6);
    col *= 1.0 - smoothstep(0.62, 0.74, n2.g) * 0.4;
    n = normalize(n - (T * grain.x + B * grain.y) * 3.2 * near);
  } else if (m == 4) {
    // painted metal and hull paint, chipped and rust-run
    col *= 0.86 + 0.24 * n1.r;
    col = mix(col, vec3f(0.22, 0.09, 0.03), smoothstep(0.66, 0.8, n3.r * 0.55 + n2.g * 0.45) * age * 0.8);
    col *= 1.0 - smoothstep(0.55, 0.8, n4.a) * 0.18;
    rough = 1.0;
  } else if (m == 12) {
    // a working boat's planking (uv: along the hull, height above the waterline). Paint gone chalky in the SUN,
    // knocked through to the wood, rust weeping down from the fittings, weed and a salt tide-mark at the water
    col *= 0.72 + 0.5 * n1.r;
    col = mix(col, col * 0.62 + vec3f(0.16, 0.15, 0.13), smoothstep(0.45, 0.72, n4.g) * 0.75);
    col = mix(col, vec3f(0.23, 0.15, 0.085) * (0.6 + n2.r), smoothstep(0.6, 0.69, n2.g * 0.55 + n1.a * 0.45) * 0.9 * near);
    col = mix(col, vec3f(0.2, 0.075, 0.022), smoothstep(0.55, 0.74, n3.r) * 0.7);
    let strake = 1.0 - smoothstep(0.02, 0.13, fract(uvv.y * 5.4 + (n4.r - 0.5) * 0.18));
    col *= 1.0 - strake * 0.42 * near;
    let level = uvv.y + (n2.r - 0.5) * 0.2 + (n1.r - 0.5) * 0.08;
    col = mix(col, vec3f(0.52, 0.5, 0.41), smoothstep(0.17, 0.22, level) * (1.0 - smoothstep(0.24, 0.34, level)) * 0.65);
    col *= 1.0 - (1.0 - smoothstep(0.2, 0.3, level)) * 0.42;
    col = mix(col, vec3f(0.032, 0.052, 0.014) * (0.7 + n2.a), 1.0 - smoothstep(0.03, 0.16, level));
    n = normalize(n - (T * grain.x + B * grain.y) * 0.7 * near + B * strake * 0.25 * near);
  } else if (m == 13) {
    // sailcloth (uv: across the sail, up it, both 0..1): stitched panels, a grubby foot, a patch
    let panel = fract(uvv.y * 11.0 + uvv.x * 0.9);
    col *= 0.9 + 0.16 * n2.r;
    col *= 1.0 - (1.0 - smoothstep(0.0, 0.07, panel)) * 0.22;
    col = mix(col, col * vec3f(0.78, 0.68, 0.5), (1.0 - smoothstep(0.02, 0.3, uvv.y + (n1.r - 0.5) * 0.25)) * 0.7);
    col = mix(col, col * vec3f(0.82, 0.76, 0.66), smoothstep(0.56, 0.7, n4.r) * 0.6);
    if (abs(uvv.x - 0.46) < 0.13 && abs(uvv.y - 0.33) < 0.036) { col *= vec3f(0.84, 0.8, 0.7); }
  } else if (m == 7) {
    col *= 0.82 + 0.3 * n2.r;
    n = normalize(n - (T * grain.x + B * grain.y) * 1.2);
  } else if (m == 9) {
    // leaves and blossom: ragged cut-outs
    if (leafN.a + (leafN.r - 0.5) * 0.7 < 0.5 + 0.06 * near) { discard; }
    let r = fract(sin(dot(floor(uvv * 7.0 + wp.xz), vec2f(12.9898, 78.233))) * 43758.5453);
    let green = mix(vec3f(0.035, 0.085, 0.012), vec3f(0.14, 0.2, 0.035), leafN.r);
    col = mix(green, tint * (0.7 + 0.6 * leafN.g), step(0.52, r));
  } else if (m == 10) {
    // worn cobbles with weeds between
    let seam = 1.0 - smoothstep(0.0, 0.11, cobN.b);
    col *= (0.68 + 0.55 * n2.r) * (0.8 + 0.4 * n1.r);
    col = mix(col, vec3f(0.13, 0.12, 0.05), seam * 0.65 * near);
    col = mix(col, vec3f(0.07, 0.11, 0.025), smoothstep(0.6, 0.75, n4.g) * 0.7);
    n = normalize(n - (T * grain.x + B * grain.y) * 1.6 * near);
  } else if (m == 11) {
    // knotted mesh bunched in folds
    let k = (wp.xz + vec2f(wp.y * 0.7, -wp.y * 0.5)) * 11.0 + vec2f(n2.r, bx.a) * 5.0;
    let cord = max(smoothstep(0.55, 0.95, abs(sin(k.x + k.y * 0.4))), smoothstep(0.55, 0.95, abs(sin(k.y - k.x * 0.4))));
    col *= mix(1.0, mix(0.35, 2.1, cord), near) * (0.5 + 1.0 * n2.r);
    n = normalize(n - (T * grain.x + B * grain.y) * 3.0);
  }
  // wet and weedy just above the water
  let wet = 1.0 - smoothstep(0.25, 0.75, wp.y + (n2.r - 0.5) * 0.35);
  if (m == 5 || m == 14) { col = mix(col, vec3f(0.04, 0.05, 0.02), wet * 0.8); }

  let shadow = sunAt(wp + normalize(nrm) * select(-0.45, 0.45, dot(nrm, V) > 0.0), 1.2, smat, smap, sh, wmat, wmap, vol, sv);
  let lit = max(dot(n, SUN), 0.0);
  let hemi = n.y * 0.5 + 0.5;
  // light bounced up off sunlit stone and water
  // how much sky this spot sees between the roofs round it; the rest is light off the walls opposite
  let open = skyView(hmap, sr, wp, n);
  let amb = mix(GNDAMB * 1.1, SKYAMB, hemi * 0.75 + 0.25 * open) * (0.2 + 0.8 * open) + vec3f(0.05, 0.03, 0.016) * (1.0 - open);
  var out = col * (SUNCOL * lit * shadow * 0.9 + amb * 0.84 * ao);

  let R = reflect(-V, n);
  if (m == 2 || m == 8) {
    let up = vec3f(R.x, abs(R.y) + 0.02, R.z);
    let sky = skyWithClouds(normalize(up), dome, ssky, 2.0).rgb;
    let F = 0.1 + 0.9 * pow(1.0 - max(dot(n, V), 0.0), 4.0);
    // some rooms have a curtain drawn, some are dark
    var inside = tint;
    var glassy = 1.0;
    if (uvv.y < -50.0) {
      // glazing bars: the uv of a window pane runs -1..1 across and 0..1 up
      let room = floor((-uvv.y - 100.0) * 0.25 + 0.75);
      let q = vec2f(uvv.x, uvv.y + 100.0 + 4.0 * room);
      let gather = 0.72 + 0.28 * sin(q.x * 34.0 + sin(q.y * 5.0 + room) * 1.5);
      let linen = mix(vec3f(0.36, 0.33, 0.27), vec3f(0.3, 0.24, 0.16), fract(room * 0.37)) * gather;
      // drawn right across, held back to the sides, a half blind, or nothing but a dark room
      var veil = 0.0;
      if (room > 7.5) { veil = 1.0; } else if (room > 4.5) { veil = step(0.45 + 0.28 * (1.0 - q.y) * (1.0 - q.y), abs(q.x)); } else if (room > 3.5) { veil = step(0.5, q.y); }
      inside = mix(tint * (0.5 + 0.9 * q.y), linen, veil * 0.85);
      glassy = mix(1.0, 0.6, veil);
      let bar = max(step(abs(q.x), 0.07), step(abs(q.y - 0.62), 0.028));
      let edge = max(step(0.9, abs(q.x)), step(0.46, abs(q.y - 0.5)));
      if (max(bar, edge) > 0.5) { return vec4f(aerial(vec3f(0.46, 0.4, 0.3) * (SUNCOL * lit * shadow * 0.9 + amb * 0.8), cam, wp), 2.0 + log(max(dist, 1.0))); }
    }
    out = inside * (amb * 0.55 + SUNCOL * lit * shadow * 0.22) + sky * F * 0.75 * glassy;
    out += SUNCOL * pow(max(dot(R, SUN), 0.0), 260.0) * shadow * 5.0;
    // the lamp itself, turning on as the SUN sinks
    if (m == 8) { out += vec3f(3.4, 2.2, 0.9) * 0.35; }
  }
  if (m == 4 || m == 6 || m == 12) {
    let F = 0.04 + 0.96 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
    out += SUNCOL * pow(max(dot(R, SUN), 0.0), 55.0) * shadow * 0.45 + SKYAMB * F * 0.45;
  }
  if (m == 7 || m == 9 || m == 13) {
    // cloth and leaves let the SUN through
    out += col * SUNCOL * max(dot(-n, SUN), 0.0) * 0.5 * shadow;
  }
  out = aerial(out, cam, wp);
  return vec4f(out, 2.0 + log(max(dist, 1.0)));
}
`, [skyLib, shadowLib, heightLib]);

export function builtMaterial(deps) {
  const mat = new THREE.NodeMaterial();
  mat.side = THREE.DoubleSide;
  const nz = texture(deps.noise2D);
  const dome = texture(deps.sky.texture);
  mat.fragmentNode = builtShade({
    wp: positionWorld, nrm: normalWorld, tint4: attribute('tint', 'vec4'), uvv: attribute('uv', 'vec2'), info: attribute('info', 'vec2'),
    cam: U.camPos, hmap: texture(deps.heights),
    nz, sr: sampler(nz), dome, ssky: sampler(dome), ride: U.ride, ...lightInputs(deps),
  });
  return mat;
}
