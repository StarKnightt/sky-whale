// Whale skin. Its colour and relief are painted once into a pair of maps by drawing the animal unfolded, so close
// up there is real detail (grooves, ring scars, rake marks, barnacles) for the price of two texture reads.
import * as THREE from 'three/webgpu';
import { wgslFn, texture, sampler, attribute, uv, varying, positionLocal, vec4 } from 'three/tsl';
import { config } from '../config.js';
import { U } from '../core/uniforms.js';
import { skyLib, shadowLib, lightInputs, LIGHT_PARAMS } from '../sky/lib.js';

// ---------- from the rest pose to the living one: four bones to a point (shared by the visible mesh, its shadow and its normals)
const bend = wgslFn(/* wgsl */`
fn bendAnchor() -> f32 { return 0.0; }
fn whaleRow(bones: texture_2d<f32>, j: vec4i, w: vec4f, r: i32) -> vec4f {
  return textureLoad(bones, vec2i(j.x, r), 0) * w.x + textureLoad(bones, vec2i(j.y, r), 0) * w.y
    + textureLoad(bones, vec2i(j.z, r), 0) * w.z + textureLoad(bones, vec2i(j.w, r), 0) * w.w;
}
fn whaleBend(v: vec4f, joints: vec4f, weights: vec4f, bones: texture_2d<f32>) -> vec3f {
  let j = vec4i(joints + 0.5);
  let w = weights / max(dot(weights, vec4f(1.0)), 0.001);
  return vec3f(dot(whaleRow(bones, j, w, 0), v), dot(whaleRow(bones, j, w, 1), v), dot(whaleRow(bones, j, w, 2), v));
}
`);
const placeFn = wgslFn(/* wgsl */`
fn whalePlace(p: vec3f, joints: vec4f, weights: vec4f, bones: texture_2d<f32>) -> vec3f { return whaleBend(vec4f(p, 1.0), joints, weights, bones); }
`, [bend]);
const normalFn = wgslFn(/* wgsl */`
fn whaleNormal(n: vec3f, joints: vec4f, weights: vec4f, bones: texture_2d<f32>) -> vec3f { return normalize(whaleBend(vec4f(n, 0.0), joints, weights, bones)); }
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
fn skinAt(p: vec3f, bio: vec4f, fea0: vec4f, blend: vec4f) -> Skin {
  var o: Skin;
  let s = -p.x / 40.0;
  let limb = clamp(blend.x, 0.0, 1.0);
  let fluke = s > 0.9;
  let fea = vec4f(fea0.x * 16.0, fea0.y, fea0.z, fea0.w * 2.0);
  // wet black-brown, cloudy at every size
  let big = fbm(p * 0.22 + vec3f(3.0), 4);
  let mid = fbm(p * 0.95 + vec3f(11.0), 4);
  let fine = fbm(p * 5.5, 4);
  var dark = mix(vec3f(0.023, 0.0235, 0.027), vec3f(0.062, 0.062, 0.067), smoothstep(0.3, 0.72, big * 0.55 + mid * 0.45));
  dark = mix(dark, vec3f(0.098, 0.098, 0.102), smoothstep(0.57, 0.72, mid * 0.6 + fine * 0.4) * 0.75);
  dark *= 0.82 + 0.4 * fine;
  // an algae film gives the flanks a brown-green cast
  dark = mix(dark, dark * vec3f(1.22, 1.02, 0.72), smoothstep(0.45, 0.7, fbm(p * 0.4 + vec3f(31.0), 3)) * 0.8);
  var pale = mix(vec3f(0.47, 0.475, 0.475), vec3f(0.62, 0.62, 0.61), fine) * (0.84 + 0.28 * mid);
  pale = mix(pale, vec3f(0.25, 0.245, 0.24), smoothstep(0.55, 0.74, fbm(p * 2.3 + vec3f(5.0), 4)) * mix(0.6, 0.25, fea.y));
  var white = 0.0;
  var h = (fine - 0.5) * 0.012 + (fbm(p * 21.0, 3) - 0.5) * 0.004;
  var cavity = 1.0;
  var rough = 0.4 + 0.2 * (fine - 0.5);

  // ---- the body
  let back = bio.x;
  // the belly is white in torn patches that climb the flank and fade toward the tail
  let edge = 0.40 - 0.16 * smoothstep(0.45, 0.75, s) - 0.1 * smoothstep(0.02, 0.0, s);
  white = smoothstep(edge + 0.07, edge - 0.07, back + (fbm(p * 0.55 + vec3f(7.0), 4) - 0.5) * 0.62 + (fine - 0.5) * 0.2);
  white *= 1.0 - 0.65 * smoothstep(0.6, 0.8, s);
  white = max(white, smoothstep(0.74, 0.8, fbm(p * 1.3 + vec3f(41.0), 4)) * smoothstep(0.75, 0.4, back) * 0.5);
  // pleats: the rounds are sculpted, the paint only darkens the gaps between them
  let q = fea.x + (vn(vec3f(p.x * 0.5, fea.x * 0.6, 2.0)) - 0.5) * 0.06;
  let g = abs(fract(q) - 0.5) * 2.0;
  // some gaps are wide and dark, some close up for a stretch
  let gape = vn(vec3f(p.x * 0.28, floor(q + 0.5) * 3.7, 5.0));
  let crease = smoothstep(mix(0.86, 0.6, gape), mix(1.0, 0.94, gape), g) * fea.y * mix(0.45, 1.0, smoothstep(0.2, 0.5, gape));
  h -= crease * 0.02;
  cavity *= 1.0 - crease * 0.8;
  let fold = abs(fract(q * 4.0 + (mid - 0.5) * 1.4) - 0.5) * 2.0;
  h -= smoothstep(0.7, 1.0, fold) * fea.y * 0.003;
  white *= 1.0 - crease * 0.8;
  // the creases of the shoulder hold dark skin and shade, their rims are worn pale
  cavity *= 1.0 - blend.y * 0.62;
  dark = mix(dark, dark * 0.55, blend.y);
  dark = mix(dark, vec3f(0.13, 0.128, 0.126), smoothstep(0.05, 0.25, blend.y) * smoothstep(0.55, 0.3, blend.y) * smoothstep(0.4, 0.62, mid) * 0.7);
  // the lip is worn, with a thin light edge
  let lip = fea.z;
  let crack = 1.0 - smoothstep(0.02, 0.1, lip);
  cavity *= 1.0 - crack * 0.85;
  dark = mix(dark, vec3f(0.085, 0.082, 0.08), (1.0 - smoothstep(0.1, 0.3, lip)) * (1.0 - crack) * 0.4);
  // round the eye: dark lids, softer lighter skin about them
  let e = fea.w;
  let near = 1.0 - smoothstep(0.25, 1.0, e);
  cavity *= 0.15 + 0.85 * smoothstep(0.15, 0.3, e);
  white *= smoothstep(0.5, 1.9, e + (mid - 0.5) * 1.2);
  dark = mix(dark, dark * 1.5 + vec3f(0.01, 0.008, 0.006), near * 0.5);
  // long shallow creases down the flanks
  let run = vn(vec3f(p.x * 0.55, p.y * 5.0, p.z * 5.0));
  h -= smoothstep(0.62, 0.78, run) * 0.004 * smoothstep(0.1, 0.3, s) * (1.0 - fea.y) * (1.0 - limb);

  // ---- flippers and flukes
  if (limb > 0.0) {
    let a = bio.y;
    let c = bio.z;
    let under = smoothstep(0.4, -0.4, bio.w);
    let torn = fbm(p * 1.1 + vec3f(13.0), 4) - 0.5;
    var w2 = 0.0;
    if (!fluke) {
      let below = smoothstep(0.93, 0.7, c + torn * 0.7) * (1.0 - 0.5 * smoothstep(0.55, 0.75, fbm(p * 0.8, 4)));
      let above = smoothstep(0.34, 0.16, c + torn * 0.9 - 0.12 * a) * smoothstep(0.1, 0.4, a) * 0.85 + smoothstep(0.62, 0.72, fbm(p * 0.9 + vec3f(4.0), 4)) * 0.6 * smoothstep(0.05, 0.3, a);
      w2 = mix(above, below, under);
      // ribs of bone show faintly under the skin
      h += sin(c * 26.0) * 0.004 * smoothstep(0.1, 0.4, a) * limb;
    } else {
      let edge2 = min(c, 1.0 - c);
      var below = smoothstep(0.1, 0.24, edge2 + torn * 0.32) * smoothstep(0.06, 0.22, a + torn * 0.35) * smoothstep(1.0, 0.86, a + torn * 0.2) * 0.95;
      below *= 1.0 - 0.7 * smoothstep(0.5, 0.68, fbm(p * vec3f(0.5, 1.0, 1.4) + vec3f(23.0), 4));
      w2 = below * under;
      h += sin((c * 9.0 + a * 14.0) * 2.4) * 0.003 * limb;
    }
    white = mix(white, w2, limb);
    cavity *= 1.0 - smoothstep(0.93, 1.0, c) * 0.4 * limb;
  }
  // pigment has an edge: torn and speckled, never a soft cloud
  white = smoothstep(0.24, 0.76, white + (fbm(p * 5.0 + vec3f(3.0), 4) - 0.5) * 0.3 + (vn(p * 34.0) - 0.5) * 0.5 * (1.0 - abs(white * 2.0 - 1.0))) * mix(0.75, 1.0, white);
  var col = mix(dark, pale, clamp(white, 0.0, 1.0));

  // marks of a long life
  // ring scars come in colonies: thick on the chin, then a few crowded patches with clean skin between them
  let flock = smoothstep(0.54, 0.68, fbm(p * 0.42 + vec3f(71.0), 3));
  let chin = mix(mix(0.6, 0.42 * flock, smoothstep(0.03, 0.2, s)), 0.3 * flock, limb);
  let r1 = rings(p, 0.27, chin);
  let r2 = rings(p + vec3f(9.0, 3.0, 5.0), 0.16, chin * 0.8);
  let r3 = rings(p + vec3f(2.0, 7.0, 1.0), 0.44, chin * 0.3);
  let ring = max(r1.x, max(r2.x * 0.85, r3.x * 0.7));
  let raked = smoothstep(0.5, 0.64, fbm(p * 0.33 + vec3f(17.0), 3));
  let scar = max(scratches(p, 0.35, 1.0), max(scratches(p + vec3f(5.0), -0.5, 0.7), scratches(p + vec3f(8.0), 1.2, 1.4) * 0.8)) * raked * (1.0 - limb);
  let light = mix(vec3f(0.27, 0.262, 0.25), vec3f(0.06), clamp(white, 0.0, 1.0));
  col = mix(col, light, ring * 0.46);
  col = mix(col, light * 0.7, scar * 0.4);
  h += ring * 0.003 - max(r1.y, r2.y) * 0.0015 - scar * 0.002;
  // clusters of little barnacles seen from afar as a crust
  let spot = fbm(p * 1.6 + vec3f(19.0), 3);
  let crustAt = mix(0.2 * (1.0 - smoothstep(0.015, 0.06, s)), 0.05, limb);
  let crust = smoothstep(0.74 - crustAt, 0.8 - crustAt, spot);
  let cell = h3(p * 9.0);
  let dots = smoothstep(0.5, 0.25, length(fract(p * 9.0) - 0.5 - (cell - 0.5) * 0.3)) * crust * step(0.5, cell.x);
  col = mix(col, vec3f(0.42, 0.38, 0.3) * (0.7 + 0.5 * cell.y), dots * 0.85);
  h += dots * 0.03;
  rough = mix(rough, 0.75, max(dots, ring * 0.4));
  o.col = col;
  o.rough = clamp(rough, 0.1, 1.0);
  o.h = h;
  o.cavity = clamp(cavity * mix(0.3, 1.0, blend.z), 0.0, 1.0);
  return o;
}
`);
const paintColour = wgslFn(/* wgsl */`
fn paintColour(p: vec3f, bio: vec4f, fea: vec4f, blend: vec4f) -> vec4f {
  let k = skinAt(p, bio, fea, blend);
  return vec4f(sqrt(clamp(k.col, vec3f(0.0), vec3f(1.0))), k.rough);
}
`, [paintLib]);
const paintRelief = wgslFn(/* wgsl */`
fn paintRelief(p: vec3f, bio: vec4f, fea: vec4f, blend: vec4f) -> vec4f {
  let k = skinAt(p, bio, fea, blend);
  return vec4f(k.h, k.cavity + 1.0, 0.0, 1.0);
}
`, [paintLib]);

// The part of the back a rider looks at from a metre away gets maps of its own, drawn from straight above: every point
// is four millimetres wide there, against two or three centimetres on the unfolded skin. They only add to what is painted.
const SADDLE = { length: 16.8, width: 8.8 };
const saddleLib = wgslFn(/* wgsl */`
fn saddleAnchor() -> f32 { return 0.0; }
// tooth marks: bundles of four long scratches side by side, a little bent
fn rakes(q: vec2f, cell: f32, keep: f32, seed: f32) -> f32 {
  let x = q / cell;
  let i = floor(x);
  var out = 0.0;
  for (var a = -1; a <= 1; a++) { for (var b = -1; b <= 1; b++) {
    let c = i + vec2f(f32(a), f32(b));
    let r = h3(vec3f(c, seed + 0.5));
    let g = h3(vec3f(c, seed + 31.5));
    if (g.x > keep) { continue; }
    let o = x - c - r.xy;
    let t = (g.y - 0.5) * 1.5;
    let u = o.x * cos(t) + o.y * sin(t);
    let v = o.y * cos(t) - o.x * sin(t) + u * u * (g.z - 0.5) * 0.5;
    let half1 = 0.28 + 0.5 * r.z;
    for (var k = 0; k < 4; k++) {
      let fk = f32(k);
      let w = 0.0055 / cell * 1.5;
      let d = abs(v - (fk - 1.5) * (0.026 + 0.02 * g.z));
      let worn = smoothstep(0.3, 0.62, vn(vec3f(q * 5.0, fk * 7.0 + seed)));
      out = max(out, (1.0 - smoothstep(w * 0.25, w, d)) * smoothstep(half1, half1 * 0.4, abs(u + (r.z - 0.5) * 0.1 * fk)) * worn);
    }
  } }
  return out;
}
struct Saddle { tone: f32, pale: f32, rough: f32, wet: f32, h: f32, cavity: f32 };
fn saddleAt(uvv: vec2f) -> Saddle {
  var o: Saddle;
  let q = vec2f(-uvv.x * ${SADDLE.length.toFixed(1)}, (uvv.y - 0.5) * ${SADDLE.width.toFixed(1)});
  let p = vec3f(q.x, 0.37, q.y);
  let big = fbm(p * 0.8 + vec3f(5.0), 5);
  let mid = fbm(p * 3.3 + vec3f(19.0), 5);
  let fine = fbm(p * 17.0, 5);
  let dust = fbm(p * 70.0, 3);
  // blotches with torn edges, then grain
  o.tone = mix(0.5, 1.5, smoothstep(0.34, 0.68, big * 0.5 + mid * 0.5)) * (0.72 + 0.56 * fine) * (0.86 + 0.28 * dust);
  o.h = (mid - 0.5) * 0.012 + (fine - 0.5) * 0.0042 + (dust - 0.5) * 0.0011;
  o.cavity = 1.0;
  o.pale = 0.0;
  // hide lines run along the body and knit into a net
  let bend = (fbm(p * 2.1 + vec3f(40.0), 3) - 0.5) * 0.5;
  let l1 = 1.0 - abs(2.0 * vn(vec3f(q.x * 2.3 + bend * 2.0, q.y * 15.0 + bend * 9.0, 3.0)) - 1.0);
  let l2 = 1.0 - abs(2.0 * vn(vec3f(q.x * 13.0 + bend * 6.0, q.y * 7.0 - bend * 4.0, 9.0)) - 1.0);
  let net = max(pow(l1, 9.0), pow(l2, 14.0) * 0.6) * smoothstep(0.35, 0.6, fbm(p * 1.3 + vec3f(63.0), 3));
  o.h -= net * 0.001;
  o.cavity -= net * 0.16;
  // pits
  let pit = smoothstep(0.74, 0.86, vn(p * 34.0 + vec3f(3.0))) * smoothstep(0.5, 0.65, vn(p * 2.6 + vec3f(14.0)));
  o.h -= pit * 0.003;
  o.cavity -= pit * 0.45;
  // ring scars in colonies: thickest toward the head
  let flock = smoothstep(0.5, 0.64, fbm(p * 0.62 + vec3f(71.0), 4)) ;
  let crowd = mix(0.02, 0.5, flock) * mix(0.35, 1.0, smoothstep(-12.0, -4.0, q.x));
  // healed at different times: some are crisp, most have nearly gone, hardly any is a whole circle
  let healed = smoothstep(0.42, 0.72, fbm(p * 5.5 + vec3f(27.0), 4)) * mix(0.3, 1.0, smoothstep(0.35, 0.7, vn(p * 1.4 + vec3f(81.0))));
  let r1 = rings(p, 0.19, crowd);
  let r2 = rings(p + vec3f(9.0, 3.0, 5.0), 0.27, crowd * 0.8);
  let r3 = rings(p + vec3f(4.0, 8.0, 2.0), 0.12, crowd * 0.5);
  let ring = max(r1.x, max(r2.x * 0.9, r3.x * 0.7));
  let disc = max(r1.y * 0.22, r2.y * 0.3) * smoothstep(0.4, 0.7, fine);
  o.pale = max(ring * 0.8 * healed, disc * healed);
  o.h += ring * 0.0022 - max(r1.y, r2.y) * 0.0012;
  // tooth marks and single scratches
  let rake = max(rakes(q, 2.3, 0.5, 3.0), max(rakes(q + vec2f(5.0, 2.0), 1.3, 0.34, 17.0) * 0.8, rakes(q.yx * vec2f(1.0, -1.0) + vec2f(3.0), 1.8, 0.16, 29.0) * 0.6)) * mix(0.25, 1.0, healed);
  o.pale = max(o.pale, rake * 0.6);
  o.h -= rake * 0.0016;
  // old skin coming away in flakes, pale along the torn edge
  let peel = fbm(p * 1.9 + vec3f(90.0), 5);
  let torn = smoothstep(0.5, 0.56, peel) * (1.0 - smoothstep(0.56, 0.575, peel)) * smoothstep(0.5, 0.75, fine);
  o.pale = max(o.pale, torn * 0.16);
  o.h += smoothstep(0.555, 0.565, peel) * 0.0012;
  // specks of salt and lice
  o.pale = max(o.pale, smoothstep(0.83, 0.9, vn(p * 26.0 + vec3f(8.0))) * smoothstep(0.52, 0.7, vn(p * 1.7 + vec3f(51.0))) * 0.6);
  // water still running off it: smooth films that stream back along the body
  let film = fbm(vec3f(q.x * 0.55, 2.0, q.y * 2.4) + vec3f(0.0, 0.0, bend), 4);
  o.wet = smoothstep(0.44, 0.6, film * 0.75 + mid * 0.25);
  o.rough = clamp(mix(0.62, 0.27, o.wet) + (fine - 0.5) * 0.35 + max(ring, rake) * 0.2, 0.12, 0.95);
  return o;
}
`, [paintLib]);
const paintSaddleColour = wgslFn(/* wgsl */`
fn paintSaddleColour(uvv: vec2f) -> vec4f { let k = saddleAt(uvv); return vec4f(k.tone * 0.4, k.pale, k.rough, k.wet); }
`, [saddleLib]);
const paintSaddleRelief = wgslFn(/* wgsl */`
fn paintSaddleRelief(uvv: vec2f) -> vec4f { let k = saddleAt(uvv); return vec4f(k.h, clamp(k.cavity, 0.0, 1.0), 0.0, 1.0); }
`, [saddleLib]);

// Where the unfolded skin ends, its colour is carried on past the edge, so no seam shows when the maps are read from afar.
const spread = (empty, out) => wgslFn(/* wgsl */`
fn spreadSkin(uvv: vec2f, map: texture_2d<f32>) -> vec4f {
  let size = vec2i(textureDimensions(map));
  let at = vec2i(uvv * vec2f(size));
  var k = textureLoad(map, at, 0);
  if (!(${empty})) { return ${out}; }
  for (var r = 1; r <= 40; r += 1 + r / 5) { for (var i = 0; i < 12; i++) {
    let a = f32(i) * 0.5236 + f32(r) * 0.3;
    k = textureLoad(map, clamp(at + vec2i(round(vec2f(cos(a), sin(a)) * f32(r))), vec2i(0), size - 1), 0);
    if (!(${empty})) { return ${out}; }
  } }
  return ${out};
}
`);

export async function paintSkin(renderer, geometry) {
  const size = config.tier === 'low' ? 2048 : config.tier === 'film' ? 8192 : 4096;
  // only the skin itself is unfolded, not the barnacles or the eyes
  const flat = geometry.clone(), part = geometry.attributes.blend, index = geometry.index.array, keep = [];
  for (let i = 0; i < index.length; i += 3) if (part.getW(index[i]) < 0.5) keep.push(index[i], index[i + 1], index[i + 2]);
  flat.setIndex(new THREE.BufferAttribute(Uint32Array.from(keep), 1));
  const target = (type, format, mips, w = size, h = size) => {
    const rt = new THREE.RenderTarget(w, h, { type, format, depthBuffer: false, generateMipmaps: mips, minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter, magFilter: mips ? THREE.LinearFilter : THREE.NearestFilter });
    if (mips) rt.texture.anisotropy = 8;
    return rt;
  };
  const draw = (rt, g, vertex, fragment) => {
    const m = new THREE.NodeMaterial();
    m.side = THREE.DoubleSide;
    m.depthTest = m.depthWrite = false;
    m.blending = THREE.NoBlending;
    m.vertexNode = vertex;
    m.fragmentNode = fragment;
    const scene = new THREE.Scene(), mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    scene.add(mesh);
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0);
    renderer.render(scene, new THREE.OrthographicCamera());
    renderer.setRenderTarget(null);
    m.dispose();
  };
  const page = new THREE.PlaneGeometry(2, 2);
  const make = (type, format, fn, empty, out) => {
    const raw = target(type, format, false), done = target(type, format, true);
    draw(raw, flat, vec4(uv().x.mul(2).sub(1), uv().y.mul(-2).add(1), 0.5, 1),
      fn({ p: varying(positionLocal, 'vRest'), bio: attribute('bio', 'vec4'), fea: attribute('fea', 'vec4'), blend: attribute('blend', 'vec4') }));
    draw(done, page, vec4(positionLocal.xy, 0.5, 1), spread(empty, out)({ uvv: uv().flipY(), map: texture(raw.texture) }));
    raw.dispose();
    return done.texture;
  };
  const colour = make(THREE.UnsignedByteType, THREE.RGBAFormat, paintColour, 'k.a < 0.05', 'k');
  const relief = make(THREE.HalfFloatType, THREE.RGFormat, paintRelief, 'k.g < 0.5', 'vec4f(k.r, max(k.g - 1.0, 0.0), 0.0, 1.0)');
  flat.dispose();
  const close = (type, format, fn) => {
    const rt = target(type, format, true, size, size / 2);
    draw(rt, page, vec4(positionLocal.xy, 0.5, 1), fn({ uvv: uv().flipY() }));
    return rt.texture;
  };
  return { colour, relief, saddle: close(THREE.UnsignedByteType, THREE.RGBAFormat, paintSaddleColour), saddleRelief: close(THREE.HalfFloatType, THREE.RGFormat, paintSaddleRelief) };
}

const shade = wgslFn(/* wgsl */`
fn whaleShadeSkin(wp: vec3f, nrm: vec3f, rest: vec3f, uvv: vec2f, blend: vec4f, cam: vec3f, time: f32,
  colT: texture_2d<f32>, relT: texture_2d<f32>, st: sampler, nz: texture_2d<f32>, sr: sampler, dome: texture_2d<f32>, ssky: sampler,
  ride: f32, sadC: texture_2d<f32>, sadH: texture_2d<f32>, ${LIGHT_PARAMS}) -> vec4f {
  let toEye = cam - wp;
  let dist = length(toEye);
  let V = toEye / dist;
  var n = normalize(nrm);
  let smooth1 = n;
  let part = i32(blend.w * 4.0 + 0.5);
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

  let dr1 = dpdx(rest);
  let dr2 = dpdy(rest);
  var damp = 0.0;

  var col = paint.rgb * paint.rgb;
  var rough = paint.a;
  var cavity = r0.y;
  if (part < 3) {
    // relief bends the normal in the plane of the screen's own steps across the skin
    let c1 = cross(dp2, n);
    let c2 = cross(n, dp1);
    let det = dot(dp1, c1);
    // seen along the skin, relief would break into combed lines
    let grad = (c1 * (rx - r0.x) + c2 * (ry - r0.x)) * sign(det) * smoothstep(0.04, 0.4, dot(smooth1, V));
    n = normalize(abs(det) * n - grad * 1.15);
    // grooves thinner than the picture can hold would flash as bright wires: let them lie flatter with distance
    n = normalize(mix(n, smooth1, 0.6 * smoothstep(16.0, 62.0, dist)));
    let close = 1.0 - smoothstep(14.0, 45.0, dist);
    n = normalize(n + (vec3f(porex.a - pore.a, porey.a - pore.a, porex.r - pore.r)) * 0.3 * close * smoothstep(0.1, 0.5, dot(smooth1, V)));
    col *= 1.0 + (pore.a - 0.5) * 0.35 * close;
    rough = clamp(rough + (pore.r - 0.5) * 0.16 * close, 0.12, 1.0);
    if (ride > 0.5 && dist < 34.0 && blend.x < 0.5 && rest.x > -16.8) {
      // under the rider: the close-up maps, laid on from above, gone where the flank turns away from them
      let flatN = normalize(cross(dr1, dr2));
      let near = (1.0 - smoothstep(16.0, 34.0, dist)) * smoothstep(0.3, 0.62, abs(flatN.y)) * smoothstep(-0.6, 0.4, rest.y) * smoothstep(-16.8, -15.4, rest.x) * (1.0 - smoothstep(0.1, 0.4, blend.x));
      if (near > 0.003) {
        let scale = vec2f(-1.0 / 16.8, 1.0 / 8.8);
        let at = rest.xz * scale + vec2f(0.0, 0.5);
        let g1 = dr1.xz * scale;
        let g2 = dr2.xz * scale;
        let k = textureSampleGrad(sadC, st, at, g1, g2);
        let h0 = textureSampleGrad(sadH, st, at, g1, g2).rg;
        let h1 = textureSampleGrad(sadH, st, at + g1, g1, g2).r;
        let h2 = textureSampleGrad(sadH, st, at + g2, g1, g2).r;
        let grad2 = (c1 * (h1 - h0.x) + c2 * (h2 - h0.x)) * sign(det) * smoothstep(0.02, 0.2, dot(smooth1, V));
        n = normalize(abs(det) * n - grad2 * 1.5 * near);
        col = mix(col, col * k.r * 1.2 + vec3f(0.002), near);
        col = mix(col, vec3f(0.25, 0.245, 0.235), k.g * near * 0.62);
        rough = mix(rough, k.b, near);
        cavity *= mix(1.0, h0.y, near);
        damp = k.a * near;
      }
    }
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
    col = mix(vec3f(0.026, 0.015, 0.009), vec3f(0.013, 0.01, 0.009), smoothstep(0.16, 0.26, r));
    col = mix(vec3f(0.002), col, smoothstep(0.075, 0.1, slot));
    rough = 0.05;
    cavity = 1.0;
  }

  // sat on, it is wet all over: darker in the sun than dry skin, and never quite black out of it
  let wetly = ride * (1.0 - smoothstep(20.0, 45.0, dist));
  // and the white of the flippers is old ivory in this light, not paper
  let ivory = wetly * smoothstep(0.1, 0.4, dot(col, vec3f(0.333)));
  col *= mix(vec3f(1.0), vec3f(0.78, 0.68, 0.56), ivory);

  let NoV = max(dot(n, V), 0.02);
  // where the low sun only grazes the skin the shadow would break into combed patches: there it is looked up further out
  let graze = 1.0 - clamp(dot(smooth1, SUN), 0.0, 1.0);
  var shadow = whaleSelf(wp + smooth1 * (0.35 + 1.7 * graze * graze), wmat, wmap, sh, 0.0005 + 0.0055 * graze * graze, 0.0032 + 0.046 * graze * graze * graze) * cloudSun(wp + smooth1 * 2.0, vol, sv);
  shadow = mix(shadow, shadow * 0.35 + 0.65 * cloudSun(wp + smooth1 * 2.0, vol, sv), smoothstep(0.6, 0.9, graze));
  let NoL = dot(n, SUN);
  // a body this round and this soft has no hard line between its lit and its dark side
  let bend = clamp((dot(smooth1, SUN) + 0.2) / 1.2, 0.0, 1.0);
  let lit = mix(max(NoL, 0.0) * smoothstep(-0.05, 0.12, dot(smooth1, SUN)), bend * bend, smoothstep(0.55, 0.9, graze) * 0.8);
  // thin edges of the fins glow a little with the sun behind them
  let thin = select(0.0, blend.x, part == 0) * max(-NoL, 0.0) * 0.1;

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
  amb = mix(amb, SUNCOL * (0.05 + 0.16 * exp(-cv.g * 0.35)) * (0.07 + 1.3 * sunward + 0.75 * ride) + SKYAMB * 0.17, cloudy); // ridden, the near side is the side you look at: vapour all round it glows

  var out = col * (SUNCOL * (lit * shadow * 0.95 + thin * shadow) * (1.0 - 0.62 * wetly) + amb * 0.92 * cavity * (1.0 + 1.9 * (wetly - ivory) * (1.0 - cloudy)));

  // damp: a broad soft sheen, with a little more light where the skin is wettest
  let H = normalize(V + SUN);
  let NoH = max(dot(n, H), 0.0);
  let a1 = rough * rough;
  let a2 = a1 * a1;
  let den = NoH * NoH * (a2 - 1.0) + 1.0;
  let D = a2 / (3.14159265 * den * den);
  let film = 0.03;
  let den2 = NoH * NoH * (film - 1.0) + 1.0;
  let D2 = film / (3.14159265 * den2 * den2);
  let Fh = 0.025 + 0.975 * pow(1.0 - max(dot(V, H), 0.0), 5.0);
  let spec = (D * mix(0.86, 0.6, damp) + D2 * mix(0.14, 0.4, damp)) * Fh / (4.0 * max(NoV * 0.8 + 0.2, 0.1));
  out += SUNCOL * min(spec, 8.0) * lit * shadow * cavity;
  // skin is damp, not polished: what it mirrors is broad and soft
  var R = reflect(-V, normalize(mix(n, smooth1, 0.6)));
  // fine relief must not flash like a rim of its own: the sheen follows the body's larger form
  let NoF = max(NoV, dot(smooth1, V) * 0.8);
  let F = (0.025 + 0.975 * pow(1.0 - clamp(NoF, 0.02, 1.0), 5.0) * (1.0 - rough * 0.55)) * cavity;
  if (part == 4) { amb *= 0.35; }
  var env = mix(GNDAMB * 0.5, SKYAMB, smoothstep(-0.25, 0.1, R.y));
  if (R.y > -0.05) { env = mix(env, skyWithClouds(R, dome, ssky, 4.6 + rough * 5.0).rgb, smoothstep(-0.05, 0.3, R.y)); }
  env = mix(env, SUNCOL * (0.08 + 0.2 * exp(-cv.g * 0.35)) + SKYAMB * 0.3, cloudy * 0.8);
  out += env * F * select(0.9, 0.3, part == 4) * (1.0 + wetly * (1.1 - 1.5 * cloudy));

  out = aerial(out, cam, wp);
  return vec4f(out, 2.0 + log(max(dist, 1.0)));
}
fn whaleSelf(wp: vec3f, m: mat4x4f, map: texture_depth_2d, s: sampler_comparison, bias: f32, wide: f32) -> f32 {
  let sc = m * vec4f(wp, 1.0);
  let uv = vec2f(sc.x * 0.5 + 0.5, 0.5 - sc.y * 0.5);
  let z = sc.z - bias;
  var sum = 0.0;
  for (var i = 0; i < 18; i++) {
    let a = f32(i) * 2.39996;
    let q = sqrt((f32(i) + 0.4) / 18.0) * wide;
    sum += textureSampleCompareLevel(map, s, uv + vec2f(cos(a), sin(a)) * q, z);
  }
  return sum / 18.0;
}
`, [skyLib, shadowLib]);

export function whaleMaterial(deps, rig, maps) {
  const mat = new THREE.NodeMaterial();
  mat.side = THREE.DoubleSide;
  const bones = texture(rig.tex), joints = attribute('joints', 'vec4'), weights = attribute('weights', 'vec4');
  // the raw attributes: positionLocal already holds the bent position by the time the normal is worked out
  const p = attribute('position', 'vec3'), n = attribute('normal', 'vec3');
  const place = placeFn({ p, joints, weights, bones });
  const colT = texture(maps.colour), nz = texture(deps.noise2D), dome = texture(deps.sky.texture);
  mat.positionNode = place;
  mat.fragmentNode = shade({
    wp: varying(place, 'vWhaleP'), nrm: varying(normalFn({ n, joints, weights, bones }), 'vWhaleN'), rest: varying(p, 'vWhaleR'),
    uvv: uv(), blend: attribute('blend', 'vec4'), cam: U.camPos, time: U.time,
    ride: U.ride, sadC: texture(maps.saddle), sadH: texture(maps.saddleRelief),
    colT, relT: texture(maps.relief), st: sampler(colT), nz, sr: sampler(nz), dome, ssky: sampler(dome), ...lightInputs(deps), wmat: U.whaleMat, wmap: texture(deps.whaleShadow.map),
  });
  return { mat, place };
}
