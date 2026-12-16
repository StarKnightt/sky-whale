// Everything hanging in the air near the town, marched at reduced resolution: the near clouds, and the haze
// that shows the sun's beams where clouds, roofs and the whale cut into it. The result is cleaned up twice, by
// a depth-aware upscale and by folding each frame into a reprojected history, so it stays soft and never blocky.
import * as THREE from 'three/webgpu';
import { wgslFn, texture, texture3D, sampler, samplerComparison, uniform, screenCoordinate } from 'three/tsl';
import { config } from '../config.js';
import { U } from '../core/uniforms.js';
import { makePass, runPass, makeTarget } from '../core/gpu.js';
import { skyLib, shadowLib } from '../sky/lib.js';

const airMarch = wgslFn(/* wgsl */`
fn airMarch(p: vec2f, res: vec2f, jit2: vec2f, frame: f32, src: texture_2d<f32>, s: sampler, blue: texture_2d<f32>,
  cam: vec3f, fwd: vec3f, right: vec3f, up: vec3f, tanh: vec2f, time: f32,
  vol: texture_3d<f32>, det: texture_3d<f32>, sv: sampler, sr: sampler,
  smap: texture_depth_2d, sh: sampler_comparison, smat: mat4x4f, wmap: texture_depth_2d, wmat: mat4x4f,
  steps: f32, airSteps: f32, wakeA: vec4f, wakeB: vec4f, inside: vec2f) -> vec4f {
  // inside.x: riding the whale, inside.y: and how deep in a cloud the rider is
  let uv = p / res + jit2;
  let a = textureSampleLevel(src, s, uv, 0.0).a;
  let dist = exp(clamp(a, 2.0, 12.2) - 2.0);
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let rd = normalize(fwd + right * ndc.x * tanh.x + up * ndc.y * tanh.y);
  let grain = textureLoad(blue, vec2i(p) % 64, 0).r;
  let j = fract(grain + frame * 0.6180339887);
  let mu = dot(rd, SUN);

  var T = 1.0;
  var col = vec3f(0.0);
  var seen = 0.0;
  var seenW = 1e-5;

  // ---- the near clouds
  let inv = 1.0 / (rd + vec3f(1e-6));
  let q0 = (CBOX0 - cam) * inv;
  let q1 = (CBOX1 - cam) * inv;
  let lo = min(q0, q1);
  let hi = max(q0, q1);
  let t0 = max(max(max(lo.x, lo.y), lo.z), 0.0);
  let t1 = min(min(min(hi.x, hi.y), hi.z), dist);
  if (t1 > t0) {
    let phase0 = mix(hgA(mu, 0.74), hgA(mu, -0.2), 0.42);
    let phase1 = mix(hgA(mu, 0.38), hgA(mu, -0.1), 0.42);
    let drift = vec3f(time * 1.1, time * 0.28, -time * 0.5);
    let size = CBOX1 - CBOX0;
    let lift = normalize(vec3f(0.0, 0.85, 0.0) - rd * 0.45 + SUN * vec3f(0.15, 0.0, 0.15));
    var t = t0 + j * 3.0 * (1.0 - inside.x);
    let n = i32(steps);
    for (var i = 0; i < n * 2; i++) {
      if (t > t1 || T < 0.012) { break; }
      // how fine the steps must be grows with distance
      // and once most of the light is gone, what is left behind can be taken in longer strides
      let fine = clamp(t * 0.0125, 1.2, 6.0) * mix(1.9, 1.0, smoothstep(0.08, 0.6, T));
      // with cloud right on the lens every metre counts: the random start moves the sample inside its step, never the step itself
      // and a step that meets the skin is only as long as the air in front of it, or whole steps would show as rings on its back
      let soft = inside.x * (1.0 - smoothstep(15.0, 70.0, t));
      let len = mix(fine, min(fine, max(t1 - t, 0.0)), inside.x);
      let q = cam + rd * (t + mix(j, 0.5, soft) * len * inside.x);
      let v = textureSampleLevel(vol, sv, (q - CBOX0) / size, 0.0);
      // the whale shoulders the vapour aside as it swims
      let wa = q - wakeA.xyz;
      let wb = wakeB.xyz - wakeA.xyz;
      let round = length(wa - wb * clamp(dot(wa, wb) / dot(wb, wb), 0.0, 1.0)) - wakeA.w;
      var inner = min(v.r, round * 0.9);
      if (inner < -9.0) {
        // clear air: jump by how far away the cloud is
        t += max((-inner - 8.0) * 0.62, 3.0) * (0.85 + 0.3 * j);
        continue;
      }
      let lod = clamp(log2(t * 0.004) , 0.0, 4.0);
      let d1 = textureSampleLevel(det, sr, (q + drift) / 47.0, 0.0);
      let d2 = textureSampleLevel(det, sr, (q + drift * 1.5) / 13.5 + vec3f(d1.a * 0.12), 0.0);
      // wisps pulled out low down, cauliflower up high
      let low = 1.0 - smoothstep(60.0, 84.0, q.y);
      inner -= (1.0 - d1.r) * mix(14.5, 12.0, low) + (1.0 - d2.r) * mix(7.0, 3.5, low) - 9.0;
      // no loose crumbs round the edge
      inner = min(inner, (v.r + 0.8) * 1.2);
      if (t < 400.0 && inner > -3.0 && inner < 14.0 && T > 0.25) {
        let d3 = textureSampleLevel(det, sr, (q + drift * 2.0) / 3.9, 0.0);
        inner -= ((1.0 - d3.r) * 2.4 - 0.9) * (1.0 - smoothstep(240.0, 400.0, t)) * (1.0 - smoothstep(8.0, 14.0, inner));
      }
      // a firm skin up high, so every lump has an edge; looser vapour along the base
      // (a rider flies through that skin, so near them it thickens over a few metres instead of popping)
      var dens = smoothstep(0.0, mix(mix(1.8, 8.0, low), 7.0, soft), inner) * 0.97 + smoothstep(-3.0, 5.0, inner) * 0.015;
      dens *= mix(1.0, smoothstep(0.0, 6.0, t), inside.x);
      var lit2 = 0.0;
      if (inside.y > 0.001) {
        // seen from within it is not a wall of grey: shreds and openings that stream past, with light coming through them
        let rag = smoothstep(0.3, 0.66, d1.r * 0.45 + d2.r * 0.55);
        let close = inside.y * (1.0 - smoothstep(30.0, 110.0, t));
        dens *= mix(1.0, 0.05 + 0.75 * rag * rag, close);
        lit2 = inside.y * (1.0 - smoothstep(35.0, 130.0, t)) * (1.25 - 0.75 * rag);
      }
      if (dens > 0.003) {
        // the whale darkens the cloud it swims through
        var whaleLit = 1.0;
        let sc = wmat * vec4f(q, 1.0);
        let wuv = vec2f(sc.x * 0.5 + 0.5, 0.5 - sc.y * 0.5);
        if (all(wuv > vec2f(0.0)) && all(wuv < vec2f(1.0)) && sc.z < 1.0) {
          whaleLit = mix(0.35, 1.0, textureSampleCompareLevel(wmap, sh, wuv, sc.z - 0.004));
        }
        // what stands in the way of the open sky just above this spot, near and a little further: lumps shade the clefts under them
        // (only while there is light left to shape: deep inside nobody sees the difference)
        var shut = 0.62;
        if (T > 0.22) {
          let up1 = q + lift * 5.0;
          let up2 = q + lift * 14.0;
          let v1 = textureSampleLevel(vol, sv, (up1 - CBOX0) / size, 0.0).r;
          let v2 = textureSampleLevel(vol, sv, (up2 - CBOX0) / size, 0.0).r;
          let e1 = textureSampleLevel(det, sr, (up1 + drift) / 47.0, 0.0).r;
          let e2 = textureSampleLevel(det, sr, (up2 + drift) / 47.0, 0.0).r;
          let e3 = textureSampleLevel(det, sr, (up1 + drift * 1.5) / 13.5 + vec3f(d1.a * 0.12), 0.0).r;
          let o1 = v1 - ((1.0 - e1) * 14.5 + (1.0 - e3) * 7.0 - 9.0);
          let o2 = v2 - ((1.0 - e2) * 14.5 - 5.0);
          shut = smoothstep(-4.5, 4.5, o1) * 0.55 + smoothstep(-8.0, 9.0, o2) * 0.45;
        }
        // the straight light dies within a few metres and every lump in its way counts, so the bright rim is thin and
        // broken; what has been passed on inside the cloud carries further and fades slowly into the shade
        // (the stored depth is smooth, so it is roughed up by the same lumps: light reaches in between them and stops at each)
        let lump = smoothstep(0.24, 0.72, d1.r * 0.5 + d2.r * 0.5);
        let deepness = v.g * mix(3.0, 0.6, lump);
        let od = deepness * 2.6 + max(inner, 0.0) * 0.05 + shut * 1.6;
        let soak = deepness * 1.5 + v.g * 0.5 + shut * 0.6;
        let direct = exp(-od) * phase0 * 5.4;
        let sun1 = (direct / (1.0 + direct * 0.16) + exp(-soak * 0.5) * phase1 * 1.75 + exp(-soak * 0.17) * mix(0.1, 0.4, phase1 * 2.0)) * whaleLit;
        let relief = mix(1.42, 0.86, shut);
        let open = exp(-v.b * 1.1);
        // shade is the colour of the sky: blue-grey above, going lilac low down where the lit town and sea warm it
        let amb = (SKYAMB * vec3f(1.07, 0.98, 0.97) * (0.62 + 0.38 * open) * 0.72 + GNDAMB * vec3f(0.9, 0.92, 1.25) * 0.26 * exp(-max(q.y - 60.0, 0.0) / 60.0) + vec3f(0.052, 0.046, 0.06)) * relief;
        let crease = mix(0.72, 1.0, smoothstep(-0.5, 3.0, inner));
        // low sun through a long way of air: gold where it lands, pink where it has wandered deeper in
        let gold = mix(vec3f(1.12, 0.93, 0.66), vec3f(1.1, 0.84, 0.78), clamp(soak * 0.16, 0.0, 1.0));
        var lum = SUNCOL * gold * sun1 * crease + amb;
        if (lit2 > 0.0) { lum += SUNCOL * mix(vec3f(1.05, 0.84, 0.7), vec3f(1.12, 0.9, 0.6), mu * 0.5 + 0.5) * lit2 * (0.1 + 0.16 * pow(mu * 0.5 + 0.5, 3.0)); }
        let stepT = exp(-dens * len * mix(0.34, 0.12, low));
        let w = T * (1.0 - stepT);
        col += lum * w;
        seen += t * w;
        seenW += w;
        T *= stepT;
        t += fine;
      } else {
        t += max(fine, -inner * 0.4);
      }
    }
  }
  T = max(T - 0.015, 0.0) / 0.985;
  let cloudAt = select(dist, seen / seenW, T < 0.995);
  if (T < 0.999) {
    let hz = hazeAmount(cam, cam + rd * cloudAt, cloudAt);
    let hd = normalize(vec3f(rd.x, max(rd.y, 0.0) * 0.5 + 0.04, rd.z));
    col = mix(col, atmos(hd) * 0.9 * (1.0 - T), hz);
  }

  // ---- sunlit haze, where the sun gets to it
  let reach = min(dist, 900.0);
  let n2 = i32(airSteps);
  var glow = 0.0;
  var prev = 0.0;
  for (var i = 0; i < n2; i++) {
    let f = (f32(i) + j) / f32(n2);
    let t = reach * f * f;
    let dt = t - prev;
    prev = t;
    let q = cam + rd * t;
    let thick = exp(-max(q.y, 0.0) / 150.0) + 0.16;
    var lit = cloudSun(q, vol, sv);
    if (lit > 0.01) {
      let sc = smat * vec4f(q, 1.0);
      let pr = vec3f(sc.x * 0.5 + 0.5, 0.5 - sc.y * 0.5, sc.z);
      if (all(pr > vec3f(0.0)) && all(pr < vec3f(1.0))) { lit *= textureSampleCompareLevel(smap, sh, pr.xy, pr.z - 0.0006); }
      let wc = wmat * vec4f(q, 1.0);
      let wuv = vec2f(wc.x * 0.5 + 0.5, 0.5 - wc.y * 0.5);
      if (all(wuv > vec2f(0.0)) && all(wuv < vec2f(1.0))) { lit *= textureSampleCompareLevel(wmap, sh, wuv, min(wc.z, 1.0) - 0.004); }
    }
    glow += lit * thick * dt * select(T, 1.0, t < cloudAt);
  }
  let ph = hgA(mu, 0.55) * 0.6 + 0.03;
  let air = SUNCOL * vec3f(1.0, 0.94, 0.86) * glow * ph * 0.0003;
  return vec4f(col + air, T);
}
fn hgA(mu: f32, g: f32) -> f32 {
  let g2 = g * g;
  return (1.0 - g2) / (12.5663706 * pow(1.0 + g2 - 2.0 * g * mu, 1.5));
}
`, [skyLib, shadowLib]);

const resolve = wgslFn(/* wgsl */`
fn airResolve(p: vec2f, res: vec2f, low: vec2f, jit2: vec2f, src: texture_2d<f32>, cur: texture_2d<f32>, old: texture_2d<f32>, s: sampler,
  cam: vec3f, fwd: vec3f, right: vec3f, up: vec3f, tanh: vec2f, prevVP: mat4x4f, blend: f32) -> vec4f {
  let uv = p / res;
  let here = min(textureSampleLevel(src, s, uv, 0.0).a, 12.2);
  let at = (uv - jit2) * low - 0.5;
  let c0 = floor(at + 0.5);
  var sum = vec4f(0.0);
  var wsum = 0.0;
  var m2 = vec4f(0.0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let cell = clamp(c0 + vec2f(f32(x), f32(y)), vec2f(0.0), low - 1.0);
      let c = tame(textureLoad(cur, vec2i(cell), 0));
      let z = min(textureSampleLevel(src, s, (cell + 0.5) / low + jit2, 0.0).a, 12.2);
      let same = exp(-abs(z - here) * 7.0);
      let off = cell - at;
      // the window fades to nothing at its rim, so neither the picture nor what history may keep ever jumps from cell to cell
      let e = max(vec2f(1.0) - off * off / 2.25, vec2f(0.0));
      let w = e.x * e.x * e.y * e.y * same + 1e-5;
      sum += c * w;
      m2 += c * c * w;
      wsum += w;
    }
  }
  let now = sum / wsum;
  let spread = sqrt(max(m2 / wsum - now * now, vec4f(0.0))) * 1.5 + vec4f(0.003);
  if (blend > 0.99) { return wild(now); }
  // where was this bit of air last frame: clouds sit a couple of hundred metres off
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let rd = normalize(fwd + right * ndc.x * tanh.x + up * ndc.y * tanh.y);
  let dist = min(exp(here - 2.0), 260.0);
  let q = prevVP * vec4f(cam + rd * dist, 1.0);
  if (q.w <= 0.0) { return wild(now); }
  let back = vec2f(q.x / q.w * 0.5 + 0.5, 0.5 - q.y / q.w * 0.5);
  if (any(back < vec2f(0.0)) || any(back > vec2f(1.0))) { return wild(now); }
  let was = clamp(tame(textureSampleLevel(old, s, back, 0.0)), now - spread, now + spread);
  return wild(mix(was, now, blend));
}
// Everything here is averaged as the eye will see it, not as raw light: a rim ten times brighter than white would
// otherwise turn every half-covered pixel along its edge fully white, and the edge into a staircase.
fn tame(c: vec4f) -> vec4f { return vec4f(c.rgb / (1.0 + max(c.r, max(c.g, c.b))), c.a); }
fn wild(c: vec4f) -> vec4f { return vec4f(c.rgb / max(1.0 - max(c.r, max(c.g, c.b)), 0.02), c.a); }
`);

const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export class Air {
  constructor(renderer, { volume, noise, blue, shadow, whaleShadow }) {
    this.renderer = renderer;
    this.parts = { volume, noise, blue, shadow, whaleShadow };
    this.u = {
      low: uniform(new THREE.Vector2(4, 4)), jitter: uniform(new THREE.Vector2()), frame: uniform(0), blend: uniform(1),
      steps: uniform(config.volSteps), airSteps: uniform(config.airSteps), inside: uniform(new THREE.Vector2()),
    };
    this.count = 0;
    this.fresh = true;
    this.lastPos = new THREE.Vector3();
    this.lastDir = new THREE.Vector3();
  }

  setSize(w, h, srcTexture, post) {
    this.dispose();
    const lw = Math.ceil(w / config.volScale), lh = Math.ceil(h / config.volScale);
    this.low = makeTarget(lw, lh);
    this.hist = [makeTarget(w, h), makeTarget(w, h)];
    this.u.low.value.set(lw, lh);
    const { volume, noise, blue, shadow, whaleShadow } = this.parts;
    const src = texture(srcTexture), vol = texture3D(volume), det = texture3D(noise.detail);
    const smap = texture(shadow.map);
    const view = { cam: post.cam, fwd: post.fwd, right: post.right, up: post.up, tanh: post.tanh };
    this.marchPass = makePass(airMarch({
      p: screenCoordinate.xy, res: this.u.low, jit2: this.u.jitter, frame: this.u.frame, src, s: sampler(src), blue: texture(blue), ...view, time: post.time,
      vol, det, sv: sampler(vol), sr: sampler(det), smap, sh: samplerComparison(smap), smat: U.shadowMat, wmap: texture(whaleShadow.map), wmat: U.whaleMat,
      steps: this.u.steps, airSteps: this.u.airSteps, wakeA: U.wakeA, wakeB: U.wakeB, inside: this.u.inside,
    }));
    this.old = texture(this.hist[0].texture);
    this.resolvePass = makePass(resolve({
      p: screenCoordinate.xy, res: post.res, low: this.u.low, jit2: this.u.jitter, src, cur: texture(this.low.texture), old: this.old, s: sampler(src), ...view,
      prevVP: post.prevVP, blend: this.u.blend,
    }));
    this.index = 0;
    this.fresh = true;
  }

  /** `still` draws a single frame with no history (stills converge by calling it several times). */
  render(camera, { reset = false, blend = 0.1 } = {}) {
    const r = this.renderer, u = this.u;
    this.count++;
    const k = (this.count % 16) + 1;
    u.jitter.value.set((halton(k, 2) - 0.5) / u.low.value.x, (halton(k, 3) - 0.5) / u.low.value.y);
    u.frame.value = this.count % 64;
    const dir = camera.getWorldDirection(new THREE.Vector3());
    const jumped = reset || this.fresh || camera.position.distanceTo(this.lastPos) > 12 || dir.dot(this.lastDir) < 0.97;
    u.blend.value = jumped ? 1 : blend;
    this.lastPos.copy(camera.position);
    this.lastDir.copy(dir);
    this.fresh = false;
    runPass(r, this.marchPass, this.low);
    this.old.value = this.hist[this.index].texture;
    this.index = 1 - this.index;
    runPass(r, this.resolvePass, this.hist[this.index]);
    return this.hist[this.index].texture;
  }

  dispose() {
    this.low?.dispose();
    this.hist?.forEach((t) => t.dispose());
  }
}
