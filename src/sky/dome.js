// The far sky: real cumulus marched once, slowly and well, into a dome. It stands kilometres off, so nothing is
// lost by not re-marching it, and the sea mirrors exactly what is overhead.
import * as THREE from 'three/webgpu';
import { wgslFn, texture, texture3D, sampler, uniform, screenCoordinate, positionWorld } from 'three/tsl';
import { config } from '../config.js';
import { U } from '../core/uniforms.js';
import { makePass, makeTarget } from '../core/gpu.js';
import { skyLib } from './lib.js';

const bakeFn = wgslFn(/* wgsl */`
fn domeBake(p0: vec2f, size: vec2f, take: vec4f, shape: texture_3d<f32>, det: texture_3d<f32>, s: sampler, steps: f32) -> vec4f {
  // take: shift inside the texel, where along a step to start, and this take's share of the whole
  let p = p0 + take.xy;
  let uv = p / size;
  let az = (uv.x - 0.5) * 6.28318530718;
  let el = uv.y * uv.y * 1.57079632679;
  let d = vec3f(sin(az) * cos(el), sin(el), -cos(az) * cos(el));
  let mu = dot(d, SUN);

  // high torn cirrus first, it lies behind everything
  let hi = d * shell(d.y, 8.2);
  let wind = normalize(vec2f(0.82, -0.57));
  let u = dot(hi.xz, wind);
  var v = dot(hi.xz, vec2f(-wind.y, wind.x));
  v += (textureSampleLevel(shape, s, vec3f(u * 0.021, 0.2, v * 0.034), 0.0).a - 0.5) * 1.0 + (textureSampleLevel(det, s, vec3f(u * 0.06, 0.45, v * 0.09), 0.0).a - 0.5) * 0.6;
  let veil = smoothstep(0.5, 0.72, textureSampleLevel(shape, s, vec3f(u * 0.017 + 0.3, 0.83, v * 0.034), 0.0).a);
  let f1 = textureSampleLevel(det, s, vec3f(u * 0.055, 0.31, v * 0.17), 0.0).a;
  let f2 = textureSampleLevel(det, s, vec3f(u * 0.19 + 0.5, 0.67, v * 0.52), 0.0).a;
  // torn into patches, so no strand runs far
  let torn = smoothstep(0.36, 0.66, textureSampleLevel(det, s, vec3f(u * 0.075 + 0.2, 0.12, v * 0.11), 0.0).b);
  let ci = veil * smoothstep(0.3, 0.82, f1 * 0.62 + f2 * 0.38) * torn * 0.04 * smoothstep(0.05, 0.22, el);
  var ciC = mix(vec3f(0.62, 0.56, 0.6), vec3f(1.5, 1.0, 0.66), pow(mu * 0.5 + 0.5, 2.0));
  ciC += SUNCOL * pow(max(mu, 0.0), 12.0) * 0.18;
  var back = vec4f(ciC * ci, ci);

  // the cumulus, kilometres
  let t0 = shell(d.y, 0.95);
  let t1 = min(shell(d.y, 3.5), 60.0);
  let n = i32(steps);
  let seg = min((t1 - t0) / f32(n), 0.2);
  let stepIn = seg * 0.3;
  let j = fract(take.z + fract(52.9829189 * fract(dot(floor(p0), vec2f(0.06711056, 0.00583715)))));
  let phase0 = mix(hg(mu, 0.72), hg(mu, -0.2), 0.45);
  let phase1 = mix(hg(mu, 0.36), hg(mu, -0.1), 0.45);
  var T = 1.0;
  var col = vec3f(0.0);
  var t = t0 + seg * j;
  var seen = 0.0;
  var seenW = 0.0;
  for (var i = 0; i < n * 4; i++) {
    if (t > t1 || T < 0.015) { break; }
    let q = d * t;
    let dens = cumulus(q, shape, det, s, 1.0);
    if (dens > 0.002) {
      var od = 0.0;
      var st = 0.035;
      var lp = q;
      for (var k = 0; k < 8; k++) {
        lp += SUN * st;
        od += cumulus(lp, shape, det, s, 0.0) * st;
        st *= 1.5;
      }
      od *= 17.0;
      let hf = clamp((alt(q) - 0.95) / 1.6, 0.0, 1.0);
      let sun1 = exp(-od) * phase0 * 5.0 + exp(-od * 0.3) * phase1 * 2.1 + exp(-od * 0.08) * 0.075;
      // open sky above, warm haze-lit air below
      // lumps shade the clefts below them
      let shut = clamp(cumulus(q + vec3f(0.0, 0.07, 0.0) - d * 0.03, shape, det, s, 1.0) * 0.5 + cumulus(q + vec3f(0.0, 0.2, 0.0) - d * 0.07, shape, det, s, 0.0) * 0.6, 0.0, 1.0);
      let amb = mix(vec3f(0.33, 0.275, 0.285), vec3f(0.4, 0.42, 0.52), hf) * (0.5 + 0.5 * hf) * mix(1.5, 0.62, shut);
      let lum = SUNCOL * vec3f(1.1, 0.93, 0.7) * sun1 + amb * 0.95;
      let stepT = exp(-dens * stepIn * 24.0);
      let w = T * (1.0 - stepT);
      col += lum * w;
      seen += t * w;
      seenW += w;
      T *= stepT;
      t += stepIn;
    } else {
      t += seg * 0.9;
    }
  }
  var a = 1.0 - T;
  // air in front of them
  let far = 1.0 - exp(-max(seen / max(seenW, 1e-4) - 3.0, 0.0) * 0.085);
  let hz = atmos(normalize(vec3f(d.x, max(d.y, 0.02), d.z)));
  col = mix(col, hz * a, far);
  var out = vec4f(col + back.rgb * T, a + back.a * T);
  return out * smoothstep(0.002, 0.03, el) * take.w;
}
fn hg(mu: f32, g: f32) -> f32 {
  let g2 = g * g;
  return (1.0 - g2) / (12.5663706 * pow(1.0 + g2 - 2.0 * g * mu, 1.5));
}
const RE = 900.0;
fn shell(dy: f32, h: f32) -> f32 { let b = RE * dy; return -b + sqrt(b * b + 2.0 * RE * h + h * h); }
fn alt(q: vec3f) -> f32 { return length(q + vec3f(0.0, RE, 0.0)) - RE; }
fn cumulus(q: vec3f, shape: texture_3d<f32>, det: texture_3d<f32>, s: sampler, fine: f32) -> f32 {
  let h = alt(q);
  if (h < 0.95 || h > 3.45) { return 0.0; }
  let w1 = textureSampleLevel(shape, s, vec3f(q.x * 0.037 + 0.11, 0.37, q.z * 0.037 + 0.62), 0.0);
  let w2 = textureSampleLevel(shape, s, vec3f(q.x * 0.121 + 0.4, 0.71, q.z * 0.121 + 0.1), 0.0);
  // leave the sky round the sun mostly open, pile the towers up inland
  let dir = normalize(q.xz + vec2f(1e-4, 0.0));
  let sunSide = smoothstep(0.86, 0.99, dot(dir, normalize(SUN.xz)));
  let near = smoothstep(3.0, 6.5, length(q.xz));
  var cov = smoothstep(0.46, 0.66, w1.a * 0.72 + w2.a * 0.3 - sunSide * 0.06) * near * (1.0 - smoothstep(14.0, 24.0, length(q.xz)));
  if (cov <= 0.0) { return 0.0; }
  // bases lie level from afar but hang at uneven heights, frayed along the edge
  let sag = textureSampleLevel(shape, s, vec3f(q.x * 0.29, 0.53, q.z * 0.29), 0.0);
  let hf = (h - 1.0 - (w2.g - 0.5) * 0.34 - (sag.g - 0.5) * 0.3 - (1.0 - cov) * 0.16) / 2.4;
  if (hf < 0.0 || hf > 1.0) { return 0.0; }
  // where the coverage is deep the towers climb
  let top = 0.24 + 0.76 * smoothstep(0.0, 0.6, cov) * smoothstep(0.3, 0.7, w2.g);
  let prof = smoothstep(0.0, 0.06, hf) * sqrt(1.0 - smoothstep(top * 0.5, top, hf));
  let base = textureSampleLevel(shape, s, q * vec3f(0.36, 0.42, 0.36), 0.0);
  var x = base.r * prof - (1.0 - cov) * 0.62 - 0.22;
  if (x <= 0.045) { return 0.0; }
  x = (x - 0.045) * 2.8;
  let e1 = textureSampleLevel(shape, s, q * 1.15, 0.0);
  x -= (1.0 - e1.b) * 0.42;
  if (fine > 0.5 && x > 0.0 && x < 0.9) {
    let e2 = textureSampleLevel(det, s, q * 2.6, 0.0);
    x -= (1.0 - e2.r) * 0.3;
    let e3 = textureSampleLevel(det, s, q * 8.5, 0.0);
    x -= (1.0 - e3.g) * 0.1;
  } else { x -= 0.16; }
  return clamp(x * 2.4, 0.0, 1.0);
}
`, [skyLib]);

const skyFrag = wgslFn(/* wgsl */`
fn skyFrag(wp: vec3f, cam: vec3f, dome: texture_2d<f32>, s: sampler) -> vec4f {
  let d = normalize(wp - cam);
  let c = domeSoft(domeUV(d), dome, s);
  let sky = vec4f(atmos(d) * (1.0 - c.a) + c.rgb, c.a);
  var col = sky.rgb;
  let mu = dot(d, SUN);
  // the disc, and the hot air right round it
  col += SUNCOL * (smoothstep(0.99972, 1.0, mu) * 15.0 + pow(max(mu, 0.0), 9000.0) * 9.0 + pow(max(mu, 0.0), 1800.0) * 1.6 + pow(max(mu, 0.0), 260.0) * 0.16) * (1.0 - sky.a);
  if (d.y < 0.0) { col = mix(col, atmos(vec3f(d.x, 0.0, d.z)) * 0.8, clamp(-d.y * 12.0, 0.0, 1.0)); }
  return vec4f(col, 12.2);
}
// cubic filter in four taps: the dome's texels never show, however long the lens
fn domeSoft(uv: vec2f, dome: texture_2d<f32>, s: sampler) -> vec4f {
  let size = vec2f(textureDimensions(dome));
  let p = uv * size - 0.5;
  let f = fract(p);
  let i = floor(p);
  let w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
  let w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
  let w3 = f * f * f / 6.0;
  let w2 = 1.0 - w0 - w1 - w3;
  let g0 = w0 + w1;
  let g1 = w2 + w3;
  let a = (i - 0.5 + w1 / g0) / size;
  let b = (i + 1.5 + w3 / g1) / size;
  // averaged as the eye sees it, so a bright rim does not turn into steps
  let c = (domeTame(textureSampleLevel(dome, s, a, 0.0)) * g0.x + domeTame(textureSampleLevel(dome, s, vec2f(b.x, a.y), 0.0)) * g1.x) * g0.y
    + (domeTame(textureSampleLevel(dome, s, vec2f(a.x, b.y), 0.0)) * g0.x + domeTame(textureSampleLevel(dome, s, b, 0.0)) * g1.x) * g1.y;
  return vec4f(c.rgb / max(1.0 - max(c.r, max(c.g, c.b)), 0.02), c.a);
}
fn domeTame(c: vec4f) -> vec4f { return vec4f(c.rgb / (1.0 + max(c.r, max(c.g, c.b))), c.a); }
`, [skyLib]);

export class Sky {
  constructor(renderer, noise) {
    this.renderer = renderer;
    this.noise = noise;
    const [w, h] = config.cloudSize;
    this.rt = makeTarget(w, h, { wrapS: THREE.RepeatWrapping, mips: true, aniso: 2 });
    const mat = new THREE.NodeMaterial();
    mat.side = THREE.BackSide;
    mat.depthWrite = false;
    mat.depthTest = false;
    const dome = texture(this.rt.texture);
    mat.fragmentNode = skyFrag({ wp: positionWorld, cam: U.camPos, dome, s: sampler(dome) });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -100;
  }

  get texture() { return this.rt.texture; }

  /** Marched in strips so no single draw runs long enough to trip the driver's watchdog. */
  async bake(onProgress = () => {}) {
    const r = this.renderer;
    const [w, h] = config.cloudSize;
    const shape = texture3D(this.noise.shape), det = texture3D(this.noise.detail);
    const take = uniform(new THREE.Vector4()), takes = config.cloudTakes;
    const pass = () => makePass(bakeFn({ p0: screenCoordinate.xy, size: uniform(new THREE.Vector2(w, h)), take, shape, det, s: sampler(shape), steps: config.cloudSteps }));
    const first = pass(), more = pass();
    more.material.transparent = true;
    more.material.blending = THREE.CustomBlending;
    more.material.blendSrc = more.material.blendDst = more.material.blendSrcAlpha = more.material.blendDstAlpha = THREE.OneFactor;
    const strips = Math.ceil((w * h * config.cloudSteps) / 2.4e7);
    const auto = r.autoClear;
    r.autoClear = false;
    this.rt.scissorTest = true;
    for (let n = 0; n < strips * takes; n++) {
      const i = Math.floor(n / takes), k = n % takes, quad = k ? more : first;
      take.value.set(((k * 0.755 + 0.37) % 1) - 0.5, ((k * 0.57 + 0.5) % 1) - 0.5, k / takes, 1 / takes);
      const y = Math.floor((h * i) / strips);
      this.rt.scissor.set(0, y, w, Math.floor((h * (i + 1)) / strips) - y);
      r.setRenderTarget(this.rt);
      quad.render(r);
      await r.backend.device.queue.onSubmittedWorkDone();
      onProgress((n + 1) / (strips * takes));
    }
    this.rt.scissorTest = false;
    r.autoClear = auto;
    r.setRenderTarget(null);
  }

  update(camera) {
    this.mesh.position.copy(camera.position);
    this.mesh.scale.setScalar(camera.far * 0.6);
  }
}
