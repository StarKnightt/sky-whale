// WGSL shared by every surface: the sky as a function of direction, distance haze, and everything that can stand
// between a point and the sun (the town, the whale, the clouds).
import { wgslFn, texture, texture3D, sampler, samplerComparison } from 'three/tsl';
import { U } from '../core/uniforms.js';
import { CONSTANTS } from '../core/env.js';
import { CLOUD_BOX } from '../core/cloudbox.js';

export const skyLib = wgslFn(/* wgsl */`
fn skyAnchor() -> f32 { return 0.0; }
${CONSTANTS}
// Clear evening air: dusty blue overhead, peach at the horizon under the sun, dull blue-grey opposite it.
fn atmos(d: vec3f) -> vec3f {
  let h = clamp(d.y, 0.0, 1.0);
  let t = pow(1.0 - h, 5.0);
  let mu = max(dot(d, SUN), 0.0);
  let side = clamp(dot(normalize(d.xz + vec2f(1e-5, 0.0)), normalize(SUN.xz)) * 0.5 + 0.5, 0.0, 1.0);
  var low = mix(vec3f(0.36, 0.4, 0.46), HOR, side);
  low = mix(low, vec3f(0.94, 0.57, 0.3), pow(side, 5.0) * 0.75);
  var col = mix(ZEN * mix(0.92, 1.2, side), low, t);
  // a band of warmer air in the first few degrees
  col = mix(col, low * vec3f(1.08, 0.98, 0.9), exp(-h * 9.0) * 0.5);
  col += GLOW * (pow(mu, 5.0) * 0.1 + pow(mu, 28.0) * 0.24 + pow(mu, 220.0) * 0.6);
  return col;
}

// Haze: the further and the lower, the more a surface takes the colour of the sky behind it.
fn hazeAmount(cam: vec3f, wp: vec3f, dist: f32) -> f32 {
  let h0 = max(cam.y, 0.0);
  let h1 = max(wp.y, 0.0);
  let H = 260.0;
  var avg = exp(-h0 / H);
  if (abs(h1 - h0) > 0.5) { avg = H * (exp(-h0 / H) - exp(-h1 / H)) / (h1 - h0); }
  // the first stretch of air stays clear, so near things keep their blacks
  let through = max(dist - 40.0, 0.0) + max(dist - 700.0, 0.0) * 0.55;
  return 1.0 - exp(-through * 0.00062 * avg);
}
fn aerial(col: vec3f, cam: vec3f, wp: vec3f) -> vec3f {
  let v = wp - cam;
  let dist = length(v);
  let d = v / max(dist, 1e-3);
  let f = hazeAmount(cam, wp, dist);
  let hd = normalize(vec3f(d.x, max(d.y, 0.0) * 0.5 + 0.04 * (1.0 - smoothstep(1800.0, 5200.0, dist)), d.z));
  var haze = atmos(hd);
  // middle-distance air is bluer and dimmer than the horizon behind it
  haze *= mix(vec3f(0.62, 0.74, 0.92), vec3f(1.0), smoothstep(700.0, 5000.0, dist));
  return mix(col, haze, f);
}
fn domeUV(d: vec3f) -> vec2f {
  let az = atan2(d.x, -d.z) / 6.28318530718 + 0.5;
  let el = asin(clamp(d.y, 0.0, 1.0));
  return vec2f(az, sqrt(el / 1.57079632679));
}
fn skyWithClouds(d: vec3f, dome: texture_2d<f32>, s: sampler, lod: f32) -> vec4f {
  let c = textureSampleLevel(dome, s, domeUV(d), lod);
  return vec4f(atmos(d) * (1.0 - c.a) + c.rgb, c.a);
}
`);

/** Sky glow a surface mirrors when it is too rough or too small to care about individual clouds. */
export const shadowLib = wgslFn(/* wgsl */`
fn shadowAnchor() -> f32 { return 0.0; }
const CBOX0 = vec3f(${CLOUD_BOX.min.map((v) => v.toFixed(1)).join(', ')});
const CBOX1 = vec3f(${CLOUD_BOX.max.map((v) => v.toFixed(1)).join(', ')});

fn townShadow(wp: vec3f, m: mat4x4f, map: texture_depth_2d, s: sampler_comparison, radius: f32) -> f32 {
  let sc = m * vec4f(wp, 1.0);
  let p = sc.xyz / sc.w;
  let uv = vec2f(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  if (uv.x <= 0.001 || uv.x >= 0.999 || uv.y <= 0.001 || uv.y >= 0.999 || p.z >= 1.0) { return 1.0; }
  let texel = radius / vec2f(textureDimensions(map));
  var off = array<vec2f, 8>(
    vec2f(-0.326, -0.406), vec2f(-0.840, -0.074), vec2f(-0.696, 0.457), vec2f(-0.203, 0.621),
    vec2f(0.962, -0.195), vec2f(0.473, -0.480), vec2f(0.519, 0.767), vec2f(0.185, -0.893));
  var sum = 0.0;
  for (var i = 0; i < 8; i++) { sum += textureSampleCompareLevel(map, s, uv + off[i] * texel, p.z - 0.0006); }
  return sum / 8.0;
}
// The whale's shadow on the world far below it: wide and soft, the way a thing that high casts.
fn whaleShade(wp: vec3f, m: mat4x4f, map: texture_depth_2d, s: sampler_comparison) -> f32 {
  let sc = m * vec4f(wp, 1.0);
  let uv = vec2f(sc.x * 0.5 + 0.5, 0.5 - sc.y * 0.5);
  if (uv.x <= 0.0 || uv.x >= 1.0 || uv.y <= 0.0 || uv.y >= 1.0) { return 1.0; }
  let z = min(sc.z, 1.0) - 0.004;
  // further below, softer: 0.9 to 2.6 m in a 64 m wide map
  let r = mix(0.012, 0.04, smoothstep(0.35, 0.9, sc.z));
  var sum = textureSampleCompareLevel(map, s, uv, z);
  for (var i = 0; i < 12; i++) {
    let a = f32(i) * 2.39996;
    let q = sqrt((f32(i) + 0.6) / 12.0) * r;
    sum += textureSampleCompareLevel(map, s, uv + vec2f(cos(a), sin(a)) * q, z);
  }
  return sum / 13.0;
}
// Optical depth toward the sun through the near clouds, from the volume the clouds keep.
fn cloudDepth(wp: vec3f, vol: texture_3d<f32>, s: sampler) -> f32 {
  // walk along the ray to where it enters the volume, so far ground gets its cloud shadow too
  var p = wp;
  let inv = 1.0 / SUN;
  let a = (CBOX0 - p) * inv;
  let b = (CBOX1 - p) * inv;
  let lo = min(a, b);
  let hi = max(a, b);
  let t0 = max(max(lo.x, lo.y), lo.z);
  let t1 = min(min(hi.x, hi.y), hi.z);
  if (t1 <= max(t0, 0.0)) { return 0.0; }
  p += SUN * (max(t0, 0.0) + 0.5);
  return textureSampleLevel(vol, s, (p - CBOX0) / (CBOX1 - CBOX0), 0.0).g;
}
fn sunAt(wp: vec3f, radius: f32, smat: mat4x4f, smap: texture_depth_2d, sh: sampler_comparison, wmat: mat4x4f, wmap: texture_depth_2d, vol: texture_3d<f32>, sv: sampler) -> f32 {
  let a = townShadow(wp, smat, smap, sh, radius);
  let b = cloudSun(wp, vol, sv);
  return a * b * whaleShade(wp, wmat, wmap, sh);
}
fn cloudSun(wp: vec3f, vol: texture_3d<f32>, s: sampler) -> f32 {
  let od = cloudDepth(wp, vol, s);
  return exp(-od * 0.55) * 0.86 + exp(-od * 0.08) * 0.14;
}
`, [skyLib]);

/** The bindings `sunAt` needs, for any material. */
export function lightInputs({ shadow, groundShadow, volume }) {
  const smap = texture(shadow.map), vol = texture3D(volume);
  return { smat: U.shadowMat, smap, sh: samplerComparison(smap), wmat: U.groundMat, wmap: texture(groundShadow.map), vol, sv: sampler(vol) };
}
export const LIGHT_PARAMS = `smat: mat4x4f, smap: texture_depth_2d, sh: sampler_comparison, wmat: mat4x4f, wmap: texture_depth_2d, vol: texture_3d<f32>, sv: sampler`;
