// The water you see: a fan of rings centred under the drone, displaced by the simulation, shaded as water
// (sky reflection, cliff reflection, turquoise over sand, light through the crests, sun glitter, foam).
import * as THREE from 'three/webgpu';
import { wgslFn, texture, sampler, uniform, attribute, positionWorld, varying } from 'three/tsl';
import { config } from '../config.js';
import { U } from '../core/uniforms.js';
import { skyLib, shadowLib, lightInputs, LIGHT_PARAMS } from '../sky/lib.js';

export const coastLib = wgslFn(/* wgsl */`
fn coastAnchor() -> f32 { return 0.0; }
// r = ground height (negative: seabed), g = distance to shore, b = rocky seabed, a = shelter from waves
fn coastAt(t: texture_2d<f32>, s: sampler, box: vec4f, p: vec2f) -> vec4f {
  let uv = (p - box.xy) / box.zw;
  let c = textureSampleLevel(t, s, uv, 0.0);
  let e = max(max(-uv.x, uv.x - 1.0), max(-uv.y, uv.y - 1.0));
  return mix(c, vec4f(-40.0, 300.0, 0.0, 1.0), smoothstep(-0.04, 0.0, e));
}
`);

const oceanBase = wgslFn(/* wgsl */`
fn oceanBase(a: vec3f, cam: vec3f, yaw: f32, arc: f32) -> vec2f {
  let ang = yaw + a.x * arc;
  return cam.xz + vec2f(sin(ang), -cos(ang)) * a.z;
}
`);

const oceanDisplace = wgslFn(/* wgsl */`
fn oceanDisplace(base: vec2f, a: vec3f, d0: texture_2d<f32>, d1: texture_2d<f32>, d2: texture_2d<f32>, s: sampler,
                 L: vec3f, N: f32, amp: vec3f, coast: texture_2d<f32>, sc: sampler, box: vec4f, time: f32) -> vec3f {
  let spacing = max(a.y, 0.001);
  let c = coastAt(coast, sc, box, base);
  let damp = mix(0.28, 1.0, smoothstep(0.0, 55.0, c.y)) * c.a;
  var p = vec3f(base.x, 0.0, base.y);
  let l0 = max(log2(spacing / (L.x / N)) + 0.3, 0.0);
  let l1 = max(log2(spacing / (L.y / N)) + 0.3, 0.0);
  let l2 = max(log2(spacing / (L.z / N)) + 0.3, 0.0);
  p += textureSampleLevel(d0, s, base / L.x, l0).xyz * amp.x * damp;
  p += textureSampleLevel(d1, s, base / L.y, l1).xyz * amp.y * mix(1.0, damp, 0.6);
  p += textureSampleLevel(d2, s, base / L.z, l2).xyz * amp.z * smoothstep(2.0, 0.5, spacing) * c.a;
  if (c.y < 9.0 && c.y > -2.0 && c.a > 0.4) {
    let heave = sin(c.y * 0.62 + time * 1.65 + sin(base.x * 0.19) * 2.0 + sin(base.y * 0.23) * 2.0);
    let churn = sin(base.x * 1.3 + time * 3.1) * sin(base.y * 1.1 - time * 2.7);
    p.y += (1.0 - smoothstep(0.5, 9.0, c.y)) * (c.a - 0.2) * (0.1 + 0.26 * heave + 0.1 * churn);
  }
  // slip under the ground where there is land
  if (c.y < -4.0) { p.y = min(p.y, -1.5); }
  return p;
}
`, [coastLib]);

const waterShade = wgslFn(/* wgsl */`
fn waterShade(wp: vec3f, base: vec2f, cam: vec3f,
  L: vec3f, amp: vec3f, time: f32,
  s0: texture_2d<f32>, s1: texture_2d<f32>, s2: texture_2d<f32>, foamT: texture_2d<f32>, nz: texture_2d<f32>, sr: sampler,
  coast: texture_2d<f32>, sc: sampler, box: vec4f, dome: texture_2d<f32>, ssky: sampler,
  ${LIGHT_PARAMS},
  wakeA: vec4f, wakeB: vec4f, froth: texture_2d<f32>) -> vec4f {

  let toEye = cam - wp;
  let dist = length(toEye);
  let V = toEye / dist;
  let near = 1.0 - smoothstep(90.0, 520.0, dist);

  let c = coastAt(coast, sc, box, wp.xz);
  let shore = c.y;
  let damp = mix(0.3, 1.0, smoothstep(0.0, 55.0, shore)) * c.a;
  let small = mix(0.45, 1.0, c.a);

  // slopes from the three cascades (mips filter them with distance)
  let g0 = textureSample(s0, sr, base / L.x) * (amp.x * damp);
  let g1 = textureSample(s1, sr, base / L.y) * (amp.y * mix(1.0, damp, 0.6));
  let g2 = textureSample(s2, sr, base / L.z) * (amp.z * small);
  // wind ripples finer than the simulation
  let ru = base * 0.062 + vec2f(time * 0.021, -time * 0.016);
  let r0 = textureSample(nz, sr, ru).a;
  let rx = textureSample(nz, sr, ru + vec2f(0.006, 0.0)).a;
  let rz = textureSample(nz, sr, ru + vec2f(0.0, 0.006)).a;
  let ripple = vec2f(rx - r0, rz - r0) * 1.1 * (1.0 - smoothstep(20.0, 140.0, dist)) * small;
  // gusts leave darker and brighter lanes across the bay
  let gust = textureSample(nz, sr, base * 0.0021 + vec2f(time * 0.0016, 0.0)).r * 0.6 + textureSample(nz, sr, vec2f(base.x * 0.0009, base.y * 0.0058) + vec2f(0.0, time * 0.001)).r * 0.4;

  let slope = (g0.xy + g1.xy + g2.xy + ripple) * mix(0.72, 1.18, smoothstep(0.35, 0.65, gust));
  let stretch = g0.zw + g1.zw + g2.zw;
  var sl = slope / max(vec2f(1.0) + stretch, vec2f(0.35));

  // foam inputs (sampled here, while control flow is still uniform)
  let f0 = textureSample(foamT, sr, base / L.x).r;
  let f1 = textureSample(foamT, sr, base / L.y).g;
  let drift = vec2f(time * 0.011, -time * 0.008);
  let lace3 = textureSample(nz, sr, base * 0.013 + drift * 0.5).r;
  let stir = g0.xy * 0.05 + g1.xy * 0.018;
  let wa = textureSample(froth, sr, base * 0.037 + drift * 0.6 + stir);
  let ub = base * 0.131 - drift * 1.7 + stir * 2.6;
  let wb = textureSample(froth, sr, ub);
  let wx = textureSample(froth, sr, ub + vec2f(0.014, 0.0));
  let wz = textureSample(froth, sr, ub + vec2f(0.0, 0.014));

  var N = normalize(vec3f(-sl.x, 1.0, -sl.y));
  var NoV = dot(N, V);
  if (NoV < 0.02) {
    N = normalize(N + V * (0.02 - NoV));
    NoV = max(dot(N, V), 0.02);
  }

  // what the pixel cannot resolve becomes roughness
  let alpha = sqrt(0.0014 + 0.014 * smoothstep(40.0, 500.0, dist) + 0.03 * smoothstep(500.0, 3200.0, dist));
  let shadow = sunAt(wp + vec3f(0.0, 0.6, 0.0), 6.0, smat, smap, sh, wmat, wmap, vol, sv);

  // reflection: the far sky, the near clouds standing over the bay, and the land
  var R = reflect(-V, N);
  R.y = abs(R.y) + 0.012;
  R = normalize(R);
  var refl = skyWithClouds(R, dome, ssky, alpha * 14.0 + 0.5).rgb;
  // far out every pixel holds a thousand wave faces: what they mirror runs together, upward most of all
  let smear = 0.85 * smoothstep(50.0, 420.0, dist);
  if (smear > 0.02) {
    let Rs = vec3f(-R.z, 0.0, R.x);
    let wide = (skyWithClouds(normalize(R + Rs * 0.11 + vec3f(0.0, 0.07, 0.0)), dome, ssky, 5.0).rgb + skyWithClouds(normalize(R - Rs * 0.12 + vec3f(0.0, 0.13, 0.0)), dome, ssky, 5.0).rgb
      + skyWithClouds(normalize(R + Rs * 0.04 + vec3f(0.0, 0.26, 0.0)), dome, ssky, 5.5).rgb + skyWithClouds(normalize(R - Rs * 0.28 + vec3f(0.0, 0.2, 0.0)), dome, ssky, 5.5).rgb + skyWithClouds(normalize(R + Rs * 0.3 + vec3f(0.0, 0.18, 0.0)), dome, ssky, 5.5).rgb) * 0.2;
    refl = mix(refl, wide, smear);
  }
  let cloud = reflectCloud(wp, R, vol, sv);
  // far out the swell smears the mirrored cloud into nothing much
  refl = mix(refl, cloud.rgb, cloud.a * mix(0.85, 0.3, smoothstep(160.0, 900.0, dist)));
  if (shore < 170.0) {
    var t = 2.0;
    for (var i = 0; i < 11; i++) {
      let q = wp + R * t;
      let cq = coastAt(coast, sc, box, q.xz);
      if (cq.x > 1.0 && q.y < cq.x + 5.0) {
        // the town and the cliffs, smeared into one warm tone
        refl = mix(vec3f(0.3, 0.2, 0.125), vec3f(0.1, 0.095, 0.055), smoothstep(0.4, 0.6, cq.z)) * (SKYAMB * 0.9 + SUNCOL * 0.17);
        break;
      }
      t *= 1.42;
    }
  }
  var F = 0.02 + 0.98 * pow(1.0 - NoV, 5.0);
  F = F / (1.0 + alpha * 2.4);

  // light going into the water and coming back
  let depth = max(-c.x, 0.3);
  let path = min(depth / max(V.y * 0.66 + 0.34, 0.4), 60.0);
  let silt = 1.0 - smoothstep(0.25, 0.7, c.a);
  let bedN = textureSampleLevel(nz, sr, (wp.xz - V.xz * path * 0.5) * 0.021, 0.0);
  let rocky = smoothstep(0.42, 0.62, bedN.r * 0.6 + c.z * 0.5);
  let bed = mix(mix(vec3f(0.44, 0.34, 0.2), vec3f(0.05, 0.055, 0.03), rocky), vec3f(0.06, 0.06, 0.04), silt) * (0.7 + 0.5 * bedN.g);
  let down = SUNCOL * 0.3 * (0.3 + 0.7 * shadow) + SKYAMB * 0.8;
  let through = exp(-vec3f(0.42, 0.15, 0.13) * (path + depth) * 0.9);
  let deepness = smoothstep(0.8, 5.0, depth);
  // deep water is a dark ink blue; only the last few metres by the sand go green
  let scatter = mix(vec3f(0.005, 0.05, 0.055), mix(vec3f(0.002, 0.0125, 0.032), vec3f(0.006, 0.031, 0.031), silt * (1.0 - smoothstep(7.0, 16.0, depth))), max(deepness, silt));
  var body = (bed * through * 0.55 + scatter * (1.0 - exp(-path * 0.22)) * 0.8) * down * 0.62;

  // sun coming through the thin tops of the waves
  let sunH = normalize(vec3f(SUN.x, 0.0, SUN.z));
  let toward = pow(max(dot(-V, sunH), 0.0), 3.0);
  let crest = smoothstep(-0.1, 1.5, wp.y);
  let lean = clamp(1.0 - N.y, 0.0, 0.6) * 2.4;
  body += vec3f(0.03, 0.085, 0.05) * SUNCOL * crest * (0.12 + toward * 1.2) * (0.25 + lean) * near * shadow * 0.4;

  var col = mix(body, refl, F);

  // glitter: a lobe per cascade that the pixel can still see, so the path has hot sparks and torn edges
  let H = normalize(V + SUN);
  let NoH = max(dot(N, H), 0.0);
  let a2 = alpha * alpha;
  let den = NoH * NoH * (a2 - 1.0) + 1.0;
  let D = a2 / (3.14159265 * den * den);
  let Fh = 0.02 + 0.98 * pow(1.0 - max(dot(V, H), 0.0), 5.0);
  let spec = D * Fh * 0.25 / max(NoV * 0.75 + 0.25, 0.1);
  // wind lies on the water in long streaks: where it has smoothed the sea the path breaks up and dims
  let calm = textureSampleLevel(nz, sr, wp.xz * vec2f(0.0034, 0.0013) + time * 0.0004, 0.0).r * 0.55 + textureSampleLevel(nz, sr, wp.xz * vec2f(0.0121, 0.0047), 0.0).r * 0.45;
  let streak = mix(1.0, mix(0.16, 1.1, smoothstep(0.4, 0.6, calm)), smoothstep(90.0, 320.0, dist));
  // single facets flashing: little mirrors that come and go
  let cell = floor(base * 2.6);
  let tw = fract(sin(dot(cell, vec2f(127.1, 311.7))) * 43758.5453);
  let flash = pow(max(sin(time * (1.4 + tw * 2.6) + tw * 80.0), 0.0), 22.0) * step(0.8, tw);
  let spark = flash * smoothstep(0.972, 0.998, NoH) * 26.0 * (1.0 - smoothstep(160.0, 620.0, dist));
  col += SUNCOL * (min(spec, 30.0) * streak + spark * Fh * 4.0) * shadow;

  // foam: whitecaps where waves fold, surf along the shore and the breakwater, wakes behind the boats
  var foam = clamp((0.36 - f0) * 1.5, 0.0, 1.0) * smoothstep(30.0, 90.0, shore) * c.a + clamp((0.26 - f1) * 1.2, 0.0, 0.7) * smoothstep(0.45, 0.7, lace3) * c.a;
  let pulse = sin(shore * 0.55 + time * 1.15 + lace3 * 13.0);
  let surfW = 2.4 + 9.0 * smoothstep(0.35, 0.75, lace3);
  // the breaking line itself is narrow; behind it the spent wave leaves nets of foam that thin out seaward
  let edge1 = clamp(1.1 - shore / (surfW * 0.42), 0.0, 1.0);
  let wash = clamp(1.0 - shore / (surfW * 1.7), 0.0, 1.0) * (0.3 + 0.36 * smoothstep(0.3, 0.7, wa.r));
  let surf = max(edge1 * (0.62 + 0.4 * smoothstep(0.3, 0.65, wa.g)), wash) + smoothstep(0.72, 0.98, pulse) * clamp(1.0 - shore / (surfW * 3.0), 0.0, 1.0) * 0.6;
  foam += surf * smoothstep(0.3, 0.8, c.a) * smoothstep(-6.0, -1.0, shore) * (0.66 + 0.56 * lace3);
  foam += wakeFoam(wp.xz, wakeA) + wakeFoam(wp.xz, wakeB);
  foam = clamp(foam, 0.0, 1.15);
  // coverage grows from the lace outward, so thin foam is a net with water showing through
  let body2 = wa.g * 0.42 + wb.r * 0.4 + wa.r * 0.24 + (wb.a - 0.5) * 0.3 * near;
  let level = 1.04 - foam * 1.02;
  let cover = smoothstep(level - 0.05, level + 0.17, body2) * smoothstep(0.02, 0.12, foam);
  let thick = smoothstep(level + 0.05, level + 0.5, body2 + (wb.b - 0.4) * 0.22);
  let bump = vec2f(wx.r + wx.b * 0.4 - wb.r - wb.b * 0.4, wz.r + wz.b * 0.4 - wb.r - wb.b * 0.4) * near;
  let Nf = normalize(N - vec3f(bump.x, 0.0, bump.y) * 1.7);
  let foamLight = SUNCOL * (0.07 + 0.3 * max(dot(Nf, SUN), 0.0)) * shadow + SKYAMB * (0.62 + 0.3 * Nf.y);
  let grain = 0.8 + 0.28 * wb.b + 0.2 * (wb.a - 0.5);
  let foamCol = mix(vec3f(0.62, 0.66, 0.64), vec3f(0.92, 0.91, 0.88), thick) * foamLight * grain;
  col = mix(col, vec3f(0.07, 0.19, 0.19) * foamLight * 0.6, clamp(foam * 0.6 - cover * 0.35, 0.0, 0.5) * (0.5 + 0.5 * wa.g));
  col = mix(col, foamCol, cover * mix(0.5, 0.94, thick));

  col = aerial(col, cam, wp);
  return vec4f(col, 2.0 + log(max(dist, 1.0)));
}
fn wakeFoam(p: vec2f, wake: vec4f) -> f32 {
  if (wake.z == 0.0 && wake.w == 0.0) { return 0.0; }
  let rel = p - wake.xy;
  let behind = -dot(rel, wake.zw);
  let side = abs(dot(rel, vec2f(-wake.w, wake.z)));
  if (behind < -3.0 || behind > 90.0) { return 0.0; }
  let fade = 1.0 - smoothstep(10.0, 90.0, behind);
  let churn = (1.0 - smoothstep(1.0, 2.6 + behind * 0.07, side)) * fade;
  let arm = (1.0 - smoothstep(0.2, 1.3, abs(side - 1.5 - behind * 0.31))) * fade;
  return churn * 0.95 + arm * 0.5;
}
// The near clouds seen in the water: a few long steps through their volume are plenty for a broken mirror.
fn reflectCloud(wp: vec3f, R: vec3f, vol: texture_3d<f32>, s: sampler) -> vec4f {
  let inv = 1.0 / (R + vec3f(1e-5));
  let a = (CBOX0 - wp) * inv;
  let b = (CBOX1 - wp) * inv;
  let lo = min(a, b);
  let hi = max(a, b);
  let t0 = max(max(max(lo.x, lo.y), lo.z), 0.0);
  let t1 = min(min(hi.x, hi.y), hi.z);
  if (t1 <= t0) { return vec4f(0.0); }
  var T = 1.0;
  var col = vec3f(0.0);
  let mu = dot(R, SUN);
  let glow = 0.1 + 0.34 * pow(max(mu, 0.0), 4.0);
  let st = (t1 - t0) / 12.0;
  for (var i = 0; i < 12; i++) {
    let q = wp + R * (t0 + (f32(i) + 0.5) * st);
    let v = textureSampleLevel(vol, s, (q - CBOX0) / (CBOX1 - CBOX0), 0.0);
    let k = 1.0 - exp(-smoothstep(0.0, 14.0, v.r - 5.0) * st * 0.09);
    let lum = SUNCOL * (exp(-v.g) * glow * 2.4 + exp(-v.g * 0.3) * glow + 0.06 * exp(-v.g * 0.07)) + SKYAMB * 0.5;
    col += lum * k * T;
    T *= 1.0 - k;
    if (T < 0.03) { break; }
  }
  return vec4f(col / max(1.0 - T, 1e-3), 1.0 - T);
}
`, [coastLib, skyLib, shadowLib]);

function fanGeometry(rings, segments) {
  const pos = new Float32Array((rings + 1) * (segments + 1) * 3);
  const radius = (i) => {
    const f = i / rings;
    // dense under the drone, stretching out to the horizon
    return 0.6 + 26 * f + Math.expm1(f * f * 6.4 + f * 3.4) * 1.55;
  };
  let o = 0;
  for (let i = 0; i <= rings; i++) {
    const r = i === 0 ? 0.05 : radius(i);
    const spacing = radius(Math.min(rings, i + 1)) - radius(Math.max(0, i - 1));
    for (let j = 0; j <= segments; j++) {
      pos[o++] = j / segments - 0.5;
      pos[o++] = spacing * 0.5;
      pos[o++] = r;
    }
  }
  const index = new Uint32Array(rings * segments * 6);
  o = 0;
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * (segments + 1) + j, b = a + segments + 1;
      index.set([a, a + 1, b, a + 1, b + 1, b], o);
      o += 6;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

export class OceanSurface {
  constructor({ sim, coast, froth, ...deps }) {
    this.yaw = uniform(0);
    this.arc = uniform(Math.PI * 2);
    this.wakes = [uniform(new THREE.Vector4()), uniform(new THREE.Vector4())];

    const a = attribute('position', 'vec3');
    const base = oceanBase({ a, cam: U.camPos, yaw: this.yaw, arc: this.arc });
    const d0 = texture(sim.disp[0]);
    const coastNode = texture(coast.texture);
    const box = uniform(coast.box);
    const L = uniform(sim.sizes);

    const mat = new THREE.NodeMaterial();
    mat.side = THREE.DoubleSide;
    mat.positionNode = oceanDisplace({
      base, a, d0, d1: texture(sim.disp[1]), d2: texture(sim.disp[2]), s: sampler(d0), L, N: sim.N, amp: U.waveAmp,
      coast: coastNode, sc: sampler(coastNode), box, time: U.time,
    });

    const s0 = texture(sim.slope[0]);
    const dome = texture(deps.sky.texture);
    mat.fragmentNode = waterShade({
      wp: positionWorld, base: varying(base, 'vBase'), cam: U.camPos, L, amp: U.waveAmp, time: U.time,
      s0, s1: texture(sim.slope[1]), s2: texture(sim.slope[2]), foamT: sim.foamNode, nz: texture(deps.noise2D), sr: sampler(s0),
      coast: coastNode, sc: sampler(coastNode), box, dome, ssky: sampler(dome), ...lightInputs(deps),
      wakeA: this.wakes[0], wakeB: this.wakes[1], froth: texture(froth),
    });

    this.mesh = new THREE.Mesh(fanGeometry(config.oceanRings, config.oceanSegments), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    this.forward = new THREE.Vector3();
  }

  /** Aim the fan where the camera looks; widen to a full circle when looking down. */
  update(camera) {
    camera.getWorldDirection(this.forward);
    const flat = Math.hypot(this.forward.x, this.forward.z);
    const full = this.forward.y < -0.5 || flat < 0.3;
    this.arc.value = full ? Math.PI * 2 : Math.PI * 1.2;
    this.yaw.value = Math.atan2(this.forward.x, -this.forward.z);
  }
}
