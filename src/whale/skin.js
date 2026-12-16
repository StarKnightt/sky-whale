// Whale skin. Its colour and relief are painted once into a pair of maps by drawing the animal unfolded, so close
// up there is real detail (grooves, ring scars, rake marks, barnacles) for the price of two texture reads.
import * as THREE from 'three/webgpu';
import { wgslFn, texture, sampler, attribute, uv, varying, positionLocal, vec4 } from 'three/tsl';
import { config } from '../config.js';
import { U } from '../core/uniforms.js';
import { skyLib, shadowLib, lightInputs, LIGHT_PARAMS } from '../sky/lib.js';
import { LENGTH, FIN } from './anatomy.js';
import { NODES, S_MAX } from './swim.js';

// ---------- bending the rest pose to the living one (shared by the visible mesh, its shadow and its normals)
const bend = wgslFn(/* wgsl */`
fn bendAnchor() -> f32 { return 0.0; }
const LEN = ${LENGTH.toFixed(1)};
fn qrot(q: vec4f, v: vec3f) -> vec3f { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
struct Frame { p: vec3f, q: vec4f };
fn frameAt(nodes: texture_2d<f32>, s: f32) -> Frame {
  let f = clamp(s / ${S_MAX.toFixed(3)}, 0.0, 1.0) * ${(NODES - 1).toFixed(1)};
  let i = min(i32(f), ${NODES - 2});
  let k = f - f32(i);
  let qa = textureLoad(nodes, vec2i(i, 1), 0);
  var qb = textureLoad(nodes, vec2i(i + 1, 1), 0);
  if (dot(qa, qb) < 0.0) { qb = -qb; }
  var o: Frame;
  o.p = mix(textureLoad(nodes, vec2i(i, 0), 0).xyz, textureLoad(nodes, vec2i(i + 1, 0), 0).xyz, k);
  o.q = normalize(mix(qa, qb, k));
  return o;
}
// body space of a flipper or a fluke vertex before the spine takes it
fn limb(p: vec3f, n: vec3f, bio: vec4f, nodes: texture_2d<f32>, wantN: bool) -> vec3f {
  let side = sign(bio.w);
  let row = select(0, 1, side < 0.0);
  let fq = textureLoad(nodes, vec2i(row, 2), 0);
  let fx = textureLoad(nodes, vec2i(row + 2, 2), 0);
  let span = ${(FIN.length * LENGTH).toFixed(3)};
  // work on the right side, mirror at the end
  var v = vec3f(p.x, p.y, p.z * side);
  var m = vec3f(n.x, n.y, n.z * side);
  let a = v.z / span;
  // tips bend and twist more than the root
  let tw = fx.y * a * a;
  let c = cos(tw);
  let s = sin(tw);
  v = vec3f(v.x * c - v.y * s, v.x * s + v.y * c, v.z);
  m = vec3f(m.x * c - m.y * s, m.x * s + m.y * c, m.z);
  let slope = -fx.x * a;
  v.y -= fx.x * a * a * span * 0.5;
  m = normalize(vec3f(m.x, m.y, m.z - m.y * slope));
  v = qrot(fq, v);
  m = qrot(fq, m);
  if (wantN) { return vec3f(m.x, m.y, m.z * side); }
  return vec3f(v.x, v.y + ${(FIN.y * LENGTH).toFixed(3)}, (v.z + ${(FIN.z * LENGTH).toFixed(3)}) * side);
}
fn whalePoint(p: vec3f, n: vec3f, bio: vec4f, nodes: texture_2d<f32>, wantN: bool) -> vec3f {
  let fin = (bio.x > 0.5 && bio.x < 1.5) || (bio.x > 2.5 && bio.x < 3.5 && bio.z > 0.5);
  var v = p;
  var m = n;
  var s = -p.x / LEN;
  if (fin) {
    let w = limb(p, n, bio, nodes, false);
    if (wantN) { m = limb(p, n, bio, nodes, true); }
    // the root stays with the shoulder, the rest keeps the shoulder's frame
    s = ${FIN.s.toFixed(3)};
    v = vec3f(w.x, w.y, w.z);
    let f = frameAt(nodes, s);
    if (wantN) { return normalize(qrot(f.q, m)); }
    return f.p + qrot(f.q, v);
  }
  if (bio.x > 1.5 && bio.x < 2.5) {
    let u = abs(p.z) / ${(0.168 * LENGTH).toFixed(3)};
    let fl = textureLoad(nodes, vec2i(4, 2), 0).x;
    v.y += fl * u * u * ${(0.168 * LENGTH).toFixed(3)};
    m = normalize(vec3f(m.x, m.y, m.z - m.y * fl * 2.0 * u * sign(p.z)));
  }
  let f = frameAt(nodes, s);
  if (wantN) { return normalize(qrot(f.q, m)); }
  return f.p + qrot(f.q, vec3f(0.0, v.y, v.z));
}
`);
const placeFn = wgslFn(/* wgsl */`
fn whalePlace(p: vec3f, n: vec3f, bio: vec4f, nodes: texture_2d<f32>) -> vec3f { return whalePoint(p, n, bio, nodes, false); }
`, [bend]);
const normalFn = wgslFn(/* wgsl */`
fn whaleNormal(p: vec3f, n: vec3f, bio: vec4f, nodes: texture_2d<f32>) -> vec3f { return whalePoint(p, n, bio, nodes, true); }
`, [bend]);

// ---------- painting
const paintLib = wgslFn(/* wgsl */`
fn paintAnchor() -> f32 { return 0.0; }
fn h3(p: vec3f) -> vec3f {
  var v = vec3u(vec3i(floor(p)) + vec3i(4096)) * 1664525u + vec3u(1013904223u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v = v ^ (v >> vec3u(16u));
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3f(v >> vec3u(8u)) / 16777215.0;
}
fn vn(p: vec3f) -> f32 {
  let i = floor(p);
  let f = p - i;
  let u = f * f * (3.0 - 2.0 * f);
  let a = mix(mix(h3(i).x, h3(i + vec3f(1.0, 0.0, 0.0)).x, u.x), mix(h3(i + vec3f(0.0, 1.0, 0.0)).x, h3(i + vec3f(1.0, 1.0, 0.0)).x, u.x), u.y);
  let b = mix(mix(h3(i + vec3f(0.0, 0.0, 1.0)).x, h3(i + vec3f(1.0, 0.0, 1.0)).x, u.x), mix(h3(i + vec3f(0.0, 1.0, 1.0)).x, h3(i + vec3f(1.0)).x, u.x), u.y);
  return mix(a, b, u.z);
}
fn fbm(p: vec3f, oct: i32) -> f32 {
  var s = 0.0;
  var a = 0.5;
  var q = p;
  var n = 0.0;
  for (var i = 0; i < oct; i++) { s += a * vn(q); n += a; q = q * 2.03 + vec3f(17.1, 9.2, 5.7); a *= 0.52; }
  return s / n;
}
// rings left by barnacles and suckers: a shell round a random point cuts the skin in a circle
fn rings(p: vec3f, cell: f32, keep: f32) -> vec2f {
  let x = p / cell;
  let i = floor(x);
  var ring = 0.0;
  var dent = 0.0;
  for (var a = -1; a <= 1; a++) { for (var b = -1; b <= 1; b++) { for (var c = -1; c <= 1; c++) {
    let q = i + vec3f(f32(a), f32(b), f32(c));
    let r = h3(q + vec3f(0.5));
    let g = h3(q + vec3f(57.5, 31.5, 11.5));
    if (g.x > keep) { continue; }
    let d = length(x - q - r) + (vn(p * 40.0) - 0.5) * 0.08;
    let rad = 0.14 + g.y * 0.3;
    let w = 0.05 + 0.05 * g.z;
    ring = max(ring, (1.0 - smoothstep(0.0, w, abs(d - rad))) * (0.4 + 0.6 * g.z) * smoothstep(0.25, 0.5, vn(p * 5.0 + g * 9.0)));
    dent = max(dent, 1.0 - smoothstep(rad - 0.03, rad, d));
  } } }
  return vec2f(ring, dent);
}
fn scratches(p: vec3f, turn: f32, size: f32) -> f32 {
  // long thin marks in a few directions, in broken bundles
  let c = cos(turn);
  let s = sin(turn);
  let q = vec3f(p.x * c - p.y * s, p.x * s + p.y * c, p.z) / size;
  let l = vn(vec3f(q.x * 0.5, q.y * 16.0, q.z * 16.0));
  let patch1 = smoothstep(0.56, 0.72, fbm(q * vec3f(0.5, 1.1, 1.1) + vec3f(turn * 7.0), 2));
  return smoothstep(0.8, 0.87, l) * patch1;
}
struct Skin { col: vec3f, rough: f32, h: f32, cavity: f32 };
fn skinAt(p: vec3f, bio: vec4f, fea: vec4f, side3: f32) -> Skin {
  var o: Skin;
  let part = i32(bio.x + 0.5);
  let s = bio.y;
  // wet black-brown, cloudy at every size
  let big = fbm(p * 0.22 + vec3f(3.0), 4);
  let mid = fbm(p * 0.95 + vec3f(11.0), 4);
  let fine = fbm(p * 5.5, 4);
  var dark = mix(vec3f(0.023, 0.0235, 0.027), vec3f(0.062, 0.062, 0.067), smoothstep(0.3, 0.72, big * 0.55 + mid * 0.45));
  dark = mix(dark, vec3f(0.098, 0.098, 0.102), smoothstep(0.57, 0.72, mid * 0.6 + fine * 0.4) * 0.75);
  dark *= 0.82 + 0.4 * fine;
  // an algae film gives the flanks a brown-green cast
  dark = mix(dark, dark * vec3f(1.22, 1.02, 0.72), smoothstep(0.45, 0.7, fbm(p * 0.4 + vec3f(31.0), 3)) * 0.8);
  var pale = mix(vec3f(0.36, 0.35, 0.33), vec3f(0.52, 0.505, 0.47), fine) * (0.8 + 0.35 * mid);
  pale = mix(pale, vec3f(0.2, 0.185, 0.17), smoothstep(0.52, 0.72, fbm(p * 2.3 + vec3f(5.0), 4)) * 0.75);
  var white = 0.0;
  var h = (fine - 0.5) * 0.012 + (fbm(p * 21.0, 3) - 0.5) * 0.004;
  var cavity = 1.0;
  var rough = 0.3 + 0.14 * (fine - 0.5);

  if (part == 0) {
    let back = bio.z;
    // the belly is white in torn patches that climb the flank and fade toward the tail
    let edge = 0.40 - 0.16 * smoothstep(0.45, 0.75, s) - 0.1 * smoothstep(0.02, 0.0, s);
    white = smoothstep(edge + 0.07, edge - 0.07, back + (fbm(p * 0.55 + vec3f(7.0), 4) - 0.5) * 0.62 + (fine - 0.5) * 0.2);
    white *= 1.0 - 0.65 * smoothstep(0.6, 0.8, s);
    white = max(white, smoothstep(0.74, 0.8, fbm(p * 1.3 + vec3f(41.0), 4)) * smoothstep(0.75, 0.4, back) * 0.5);
    // grooves: round ridges, sharp dark creases between them, each one wandering and forking a little
    let q = fea.x + (vn(vec3f(p.x * 0.5, fea.x * 0.6, 2.0)) - 0.5) * 0.9;
    let g = abs(fract(q) - 0.5) * 2.0;
    let crease = smoothstep(0.84, 0.98, g) * fea.y * smoothstep(0.1, 0.4, vn(vec3f(p.x * 0.35, floor(q + 0.5) * 3.7, 9.0)) + 0.12);
    h -= crease * 0.075 + smoothstep(0.35, 0.95, g) * fea.y * 0.035;
    cavity *= 1.0 - crease * 0.72;
    // fine folds lie along the ridges
    let fold = abs(fract(q * 5.0 + (mid - 0.5) * 1.4) - 0.5) * 2.0;
    h -= smoothstep(0.7, 1.0, fold) * fea.y * 0.006;
    white *= 1.0 - crease * 0.85;
    // the lip is worn, with a thin light edge
    let lip = fea.z;
    let crack = 1.0 - smoothstep(0.02, 0.09, lip);
    cavity *= 1.0 - crack * 0.85;
    h -= crack * 0.05;
    dark = mix(dark, vec3f(0.12, 0.115, 0.11), (1.0 - smoothstep(0.1, 0.24, lip)) * (1.0 - crack) * smoothstep(0.4, 0.6, mid) * 0.7);
    // folds of skin round the eye
    let e = fea.w;
    let near = 1.0 - smoothstep(0.25, 1.15, e);
    let warp = fbm(p * 1.7 + vec3f(2.0), 3);
    let rim = abs(fract(e * 4.2 + (warp - 0.5) * 2.2) - 0.5) * 2.0;
    let folds = smoothstep(0.7, 1.0, rim) * near * smoothstep(0.22, 0.32, e) * smoothstep(0.35, 0.6, fbm(p * 2.6, 3) + 0.12);
    h -= folds * 0.011;
    cavity *= 1.0 - folds * 0.3;
    cavity *= 0.15 + 0.85 * smoothstep(0.15, 0.3, e);
    white *= smoothstep(0.35, 0.9, e);
    dark = mix(dark, dark * 1.5 + vec3f(0.01, 0.008, 0.006), near * 0.5);
    // long shallow creases down the flanks
    let run = vn(vec3f(p.x * 0.55, p.y * 5.0, p.z * 5.0));
    h -= smoothstep(0.62, 0.78, run) * 0.012 * smoothstep(0.1, 0.3, s);
  } else {
    let under = abs(bio.w) > 1.5;
    let a = bio.y;
    let c = bio.z;
    let torn = (fbm(p * 1.1 + vec3f(13.0), 4) - 0.5);
    if (part == 1) {
      if (under) {
        white = smoothstep(0.93, 0.7, c + torn * 0.7) * smoothstep(-0.02, 0.05, a + torn * 0.2) * (1.0 - 0.5 * smoothstep(0.55, 0.75, fbm(p * 0.8, 4)));
      } else {
        white = smoothstep(0.34, 0.16, c + torn * 0.9 - 0.12 * a) * smoothstep(0.1, 0.4, a) * 0.85 + smoothstep(0.62, 0.72, fbm(p * 0.9 + vec3f(4.0), 4)) * 0.6;
      }
      // ribs of bone show faintly under the skin
      h += sin(c * 26.0) * 0.004 * smoothstep(0.1, 0.4, a);
    } else {
      if (under) {
        let edge2 = min(c, 1.0 - c);
        white = smoothstep(0.1, 0.24, edge2 + torn * 0.32) * smoothstep(0.06, 0.22, a + torn * 0.35) * smoothstep(1.0, 0.86, a + torn * 0.2) * 0.95;
        white *= 1.0 - 0.7 * smoothstep(0.5, 0.68, fbm(p * vec3f(0.5, 1.0, 1.4) + vec3f(23.0), 4));
      }
      h += sin((c * 9.0 + a * 14.0) * 2.4) * 0.004;
    }
    cavity *= 1.0 - smoothstep(0.93, 1.0, c) * 0.4;
  }
  var col = mix(dark, pale, clamp(white, 0.0, 1.0));

  // marks of a long life
  let flock = smoothstep(0.46, 0.66, fbm(p * 0.5 + vec3f(71.0), 3));
  let chin = select(0.22 * flock, mix(0.62, 0.26 * flock, smoothstep(0.03, 0.24, s)), part == 0);
  let r1 = rings(p, 0.27, chin);
  let r2 = rings(p + vec3f(9.0, 3.0, 5.0), 0.16, chin * 0.8);
  let r3 = rings(p + vec3f(2.0, 7.0, 1.0), 0.44, chin * 0.3);
  let ring = max(r1.x, max(r2.x * 0.85, r3.x * 0.7));
  let scar = max(scratches(p, 0.35, 1.0), max(scratches(p + vec3f(5.0), -0.5, 0.7), scratches(p + vec3f(8.0), 1.2, 1.4) * 0.8));
  let light = mix(vec3f(0.27, 0.262, 0.25), vec3f(0.06), clamp(white, 0.0, 1.0));
  col = mix(col, light, ring * 0.46);
  col = mix(col, light * 0.7, scar * 0.4);
  h += ring * 0.006 - max(r1.y, r2.y) * 0.003 - scar * 0.006;
  // clusters of little barnacles seen from afar as a crust
  let spot = fbm(p * 1.6 + vec3f(19.0), 3);
  let crustAt = select(0.06, 0.3 * (1.0 - smoothstep(0.015, 0.06, s)), part == 0);
  let crust = smoothstep(0.74 - crustAt, 0.8 - crustAt, spot);
  let cell = h3(p * 9.0);
  let dots = smoothstep(0.5, 0.25, length(fract(p * 9.0) - 0.5 - (cell - 0.5) * 0.3)) * crust * step(0.5, cell.x);
  col = mix(col, vec3f(0.42, 0.38, 0.3) * (0.7 + 0.5 * cell.y), dots * 0.85);
  h += dots * 0.03;
  rough = mix(rough, 0.75, max(dots, ring * 0.4));
  o.col = col;
  o.rough = clamp(rough, 0.1, 1.0);
  o.h = h;
  o.cavity = clamp(cavity, 0.0, 1.0);
  return o;
}
`);
const paintColour = wgslFn(/* wgsl */`
fn paintColour(p: vec3f, bio: vec4f, fea: vec4f) -> vec4f {
  let k = skinAt(p, bio, fea, 0.0);
  return vec4f(sqrt(clamp(k.col, vec3f(0.0), vec3f(1.0))), k.rough);
}
`, [paintLib]);
const paintRelief = wgslFn(/* wgsl */`
fn paintRelief(p: vec3f, bio: vec4f, fea: vec4f) -> vec4f {
  let k = skinAt(p, bio, fea, 0.0);
  return vec4f(k.h, k.cavity, 0.0, 1.0);
}
`, [paintLib]);

export async function paintSkin(renderer, geometry, skinEnd) {
  const size = config.tier === 'low' ? 2048 : config.tier === 'film' ? 8192 : 4096;
  const flat = geometry.clone();
  // only the skin itself is unfolded, not the barnacles or the eyes
  flat.setIndex(new THREE.BufferAttribute(new Uint32Array(Array.from(geometry.index.array).filter((_, i, a) => a[i - (i % 3)] < skinEnd)), 1));
  const make = (type, format, fn, clear) => {
    const rt = new THREE.RenderTarget(size, size / 2, { type, format, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    rt.texture.anisotropy = 8;
    const m = new THREE.NodeMaterial();
    m.side = THREE.DoubleSide;
    m.depthTest = m.depthWrite = false;
    m.blending = THREE.NoBlending;
    m.vertexNode = vec4(uv().x.mul(2).sub(1), uv().y.mul(-2).add(1), 0.5, 1);
    m.fragmentNode = fn({ p: varying(positionLocal, 'vRest'), bio: attribute('bio', 'vec4'), fea: attribute('fea', 'vec4') });
    const scene = new THREE.Scene(), mesh = new THREE.Mesh(flat, m);
    mesh.frustumCulled = false;
    scene.add(mesh);
    renderer.setRenderTarget(rt);
    renderer.setClearColor(clear[0], clear[1]);
    renderer.render(scene, new THREE.OrthographicCamera());
    renderer.setRenderTarget(null);
    return rt.texture;
  };
  const colour = make(THREE.UnsignedByteType, THREE.RGBAFormat, paintColour, [0x333335, 0.3]);
  const relief = make(THREE.HalfFloatType, THREE.RGFormat, paintRelief, [0x00ff00, 1]);
  return { colour, relief };
}

const shade = wgslFn(/* wgsl */`
fn whaleShadeSkin(wp: vec3f, nrm: vec3f, rest: vec3f, uvv: vec2f, bio: vec4f, fea: vec4f, cam: vec3f, time: f32,
  colT: texture_2d<f32>, relT: texture_2d<f32>, st: sampler, nz: texture_2d<f32>, sr: sampler, dome: texture_2d<f32>, ssky: sampler,
  ${LIGHT_PARAMS}) -> vec4f {
  let toEye = cam - wp;
  let dist = length(toEye);
  let V = toEye / dist;
  var n = normalize(nrm);
  let smooth1 = n;
  let part = i32(bio.x + 0.5);
  let duv1 = dpdx(uvv);
  let duv2 = dpdy(uvv);
  let dp1 = dpdx(wp);
  let dp2 = dpdy(wp);
  let paint = textureSampleGrad(colT, st, uvv, duv1, duv2);
  let r0 = textureSampleGrad(relT, st, uvv, duv1, duv2).rg;
  let rx = textureSampleGrad(relT, st, uvv + duv1, duv1, duv2).r;
  let ry = textureSampleGrad(relT, st, uvv + duv2, duv1, duv2).r;
  let pore = textureSample(nz, sr, rest.xy * 0.9 + rest.zz * vec2f(0.63, 0.31));
  let porex = textureSample(nz, sr, rest.xy * 0.9 + rest.zz * vec2f(0.63, 0.31) + vec2f(0.01, 0.0));
  let porey = textureSample(nz, sr, rest.xy * 0.9 + rest.zz * vec2f(0.63, 0.31) + vec2f(0.0, 0.01));

  var col = paint.rgb * paint.rgb;
  var rough = paint.a;
  var cavity = r0.y;
  if (part < 3) {
    // relief bends the normal in the plane of the screen's own steps across the skin
    let c1 = cross(dp2, n);
    let c2 = cross(n, dp1);
    let det = dot(dp1, c1);
    let grad = (c1 * (rx - r0.x) + c2 * (ry - r0.x)) * sign(det);
    n = normalize(abs(det) * n - grad * 1.15);
    // grooves thinner than the picture can hold would flash as bright wires: let them lie flatter with distance
    n = normalize(mix(n, smooth1, 0.72 * smoothstep(16.0, 62.0, dist)));
    let close = 1.0 - smoothstep(14.0, 45.0, dist);
    n = normalize(n + (vec3f(porex.a - pore.a, porey.a - pore.a, porex.r - pore.r)) * 0.3 * close);
    col *= 1.0 + (pore.a - 0.5) * 0.35 * close;
    rough = clamp(rough + (pore.r - 0.5) * 0.16 * close, 0.12, 1.0);
  } else if (part == 3) {
    // barnacle: cream plates with dark seams, a dark mouth
    let ring = uvv.x;
    let plate = abs(fract(uvv.y * 12.0) - 0.5) * 2.0;
    col = mix(vec3f(0.34, 0.31, 0.25), vec3f(0.2, 0.18, 0.145), plate * plate) * (0.7 + 0.5 * pore.r);
    col = mix(col, vec3f(0.06, 0.024, 0.012), smoothstep(0.66, 0.84, ring));
    col = mix(col, vec3f(0.12, 0.11, 0.1), smoothstep(0.2, 0.0, ring));
    rough = 0.8;
    cavity = mix(0.55, 1.0, smoothstep(0.0, 0.4, ring)) * mix(1.0, 0.3, smoothstep(0.6, 0.85, ring));
  } else {
    // the eye: nearly black, a brown ring in it, always wet
    let r = uvv.x;
    let slot = length(vec2f(cos(uvv.y * 6.2832) * 0.72, sin(uvv.y * 6.2832) * 1.35)) * r;
    col = mix(vec3f(0.07, 0.034, 0.014), vec3f(0.02, 0.014, 0.011), smoothstep(0.16, 0.26, r));
    col = mix(vec3f(0.002), col, smoothstep(0.075, 0.1, slot));
    rough = 0.05;
    cavity = 1.0;
  }

  let NoV = max(dot(n, V), 0.02);
  let shadow = whaleSelf(wp + smooth1 * 0.35, wmat, wmap, sh) * cloudSun(wp + smooth1 * 2.0, vol, sv);
  let NoL = dot(n, SUN);
  let lit = max(NoL, 0.0) * smoothstep(-0.05, 0.12, dot(smooth1, SUN));
  // thin edges of the fins glow a little with the sun behind them
  let thin = select(0.0, 1.0, part == 1 || part == 2) * max(-NoL, 0.0) * 0.1;

  // light from everywhere else: sky above, sunlit town and sea below, bright cloud when it is close
  let hemi = n.y * 0.5 + 0.5;
  var amb = mix(GNDAMB * 1.2, SKYAMB * 1.05, smoothstep(0.1, 0.9, hemi));
  let side = dot(n.xz, SUN.xz);
  amb += SUNCOL * vec3f(0.04, 0.036, 0.032) * max(side, 0.0);
  let cv = textureSampleLevel(vol, sv, (wp + n * 14.0 - CBOX0) / (CBOX1 - CBOX0), 0.0);
  let inBox = step(0.0, min(min(wp.x - CBOX0.x, CBOX1.x - wp.x), min(wp.y - CBOX0.y, CBOX1.y - wp.y)));
  let cloudy = smoothstep(-22.0, 4.0, cv.r) * inBox;
  // inside a lit cloud the light still comes mostly from the sun's side, so the near side stays dark
  let sunward = pow(dot(n, SUN) * 0.5 + 0.5, 2.2);
  amb = mix(amb, SUNCOL * (0.05 + 0.16 * exp(-cv.g * 0.35)) * (0.07 + 1.3 * sunward) + SKYAMB * 0.17, cloudy);

  var out = col * (SUNCOL * (lit * shadow * 0.95 + thin * shadow) + amb * 0.92 * cavity);

  // wet: a sharp film of water over the rough skin
  let H = normalize(V + SUN);
  let NoH = max(dot(n, H), 0.0);
  let a1 = rough * rough;
  let a2 = a1 * a1;
  let den = NoH * NoH * (a2 - 1.0) + 1.0;
  let D = a2 / (3.14159265 * den * den);
  let film = 0.0045;
  let den2 = NoH * NoH * (film - 1.0) + 1.0;
  let D2 = film / (3.14159265 * den2 * den2);
  let Fh = 0.025 + 0.975 * pow(1.0 - max(dot(V, H), 0.0), 5.0);
  let spec = (D * 0.8 + D2 * 0.2) * Fh / (4.0 * max(NoV * 0.8 + 0.2, 0.1));
  out += SUNCOL * min(spec, 8.0) * lit * shadow * cavity;
  var R = reflect(-V, n);
  // fine relief must not flash like a rim of its own: the sheen follows the body's larger form
  let NoF = max(NoV, dot(smooth1, V) * 0.8);
  let F = (0.025 + 0.975 * pow(1.0 - clamp(NoF, 0.02, 1.0), 5.0) * (1.0 - rough * 0.55)) * cavity;
  if (part == 4) { amb *= 0.35; }
  var env = mix(GNDAMB * 0.5, SKYAMB, smoothstep(-0.25, 0.1, R.y));
  if (R.y > 0.0) { env = mix(env, skyWithClouds(R, dome, ssky, 2.0 + rough * 6.0).rgb, smoothstep(0.0, 0.12, R.y)); }
  env = mix(env, SUNCOL * (0.08 + 0.2 * exp(-cv.g * 0.35)) + SKYAMB * 0.3, cloudy * 0.8);
  out += env * F * select(0.9, 0.3, part == 4);

  out = aerial(out, cam, wp);
  return vec4f(out, 2.0 + log(max(dist, 1.0)));
}
fn whaleSelf(wp: vec3f, m: mat4x4f, map: texture_depth_2d, s: sampler_comparison) -> f32 {
  let sc = m * vec4f(wp, 1.0);
  let uv = vec2f(sc.x * 0.5 + 0.5, 0.5 - sc.y * 0.5);
  let z = sc.z - 0.0005;
  var sum = 0.0;
  for (var i = 0; i < 9; i++) {
    let a = f32(i) * 2.39996;
    let q = sqrt((f32(i) + 0.4) / 9.0) * 0.0032;
    sum += textureSampleCompareLevel(map, s, uv + vec2f(cos(a), sin(a)) * q, z);
  }
  return sum / 9.0;
}
`, [skyLib, shadowLib]);

/** Pose in, positions out: three rows of numbers the vertex shader reads. */
export function makeNodes() {
  const data = new Float32Array(NODES * 3 * 4);
  const tex = new THREE.DataTexture(data, NODES, 3, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return { data, tex };
}

export function whaleMaterial(deps, nodes, maps) {
  const mat = new THREE.NodeMaterial();
  mat.side = THREE.DoubleSide;
  const n = texture(nodes.tex), bio = attribute('bio', 'vec4');
  // the raw attributes: positionLocal already holds the bent position by the time the normal is worked out
  const p = attribute('position', 'vec3'), m = attribute('normal', 'vec3');
  const place = placeFn({ p, n: m, bio, nodes: n });
  const colT = texture(maps.colour), nz = texture(deps.noise2D), dome = texture(deps.sky.texture);
  mat.positionNode = place;
  mat.fragmentNode = shade({
    wp: varying(place, 'vWhaleP'), nrm: varying(normalFn({ p, n: m, bio, nodes: n }), 'vWhaleN'), rest: varying(p, 'vWhaleR'),
    uvv: uv(), bio, fea: attribute('fea', 'vec4'), cam: U.camPos, time: U.time,
    colT, relT: texture(maps.relief), st: sampler(colT), nz, sr: sampler(nz), dome, ssky: sampler(dome), ...lightInputs(deps), wmat: U.whaleMat, wmap: texture(deps.whaleShadow.map),
  });
  return { mat, place };
}
