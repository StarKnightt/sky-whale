// The whale's body, built from numbers: a humpback, 40 m from snout to fluke notch.
// Rest pose: the snout at the origin, forward is +x, up is +y, the right side is +z. The spine runs along -x, and
// `s` is the share of the body length behind the snout.
import * as THREE from 'three/webgpu';
import { clamp, lerp, smoothstep, rng, noise3 } from '../core/math.js';

export const LENGTH = 40;
const L = LENGTH;
export const PART = { body: 0, fin: 1, fluke: 2, barnacle: 3, eye: 4 };
export const FIN = { s: 0.335, y: -0.05, z: 0.078, length: 0.315 };
export const EYE = { s: 0.226, y: -0.037 };

// ---------- profiles, as shares of the length: [s, value]
const TOP = [[0, -0.002], [0.004, 0.006], [0.015, 0.0125], [0.035, 0.0175], [0.07, 0.02351], [0.12, 0.0336], [0.17, 0.04604], [0.205, 0.05581], [0.25, 0.06474], [0.32, 0.07597], [0.4, 0.08239], [0.48, 0.084], [0.56, 0.08185], [0.64, 0.07343], [0.72, 0.05892], [0.8, 0.04305], [0.87, 0.0315], [0.93, 0.0215], [0.97, 0.0135], [1, 0.0065], [1.02, 0.002]];
const BOTTOM = [[0, -0.005], [0.004, -0.0165], [0.015, -0.0285], [0.035, -0.041], [0.07, -0.05607], [0.12, -0.0748], [0.17, -0.09347], [0.22, -0.10933], [0.28, -0.1196], [0.35, -0.12477], [0.42, -0.12305], [0.5, -0.1127], [0.58, -0.09539], [0.66, -0.07242], [0.74, -0.05129], [0.82, -0.0375], [0.88, -0.0295], [0.94, -0.0205], [0.97, -0.0145], [1, -0.0075], [1.02, -0.002]];
const WIDTH = [[0, 0.003], [0.004, 0.015], [0.015, 0.0275], [0.035, 0.0405], [0.07, 0.05503], [0.12, 0.07127], [0.17, 0.08319], [0.22, 0.09235], [0.28, 0.09951], [0.35, 0.10486], [0.42, 0.10593], [0.5, 0.10112], [0.58, 0.08985], [0.66, 0.07135], [0.74, 0.05085], [0.82, 0.0325], [0.88, 0.0215], [0.94, 0.0155], [0.97, 0.0145], [1, 0.0135], [1.02, 0.006]];
// the line of the mouth: straight back from the tip, then hooking down in front of the eye
const MOUTH = [[0, -0.004], [0.03, -0.0035], [0.07, -0.002], [0.11, -0.001], [0.145, -0.0035], [0.17, -0.0105], [0.188, -0.0225], [0.2, -0.036], [0.208, -0.05], [0.22, -0.066]];

/** Smooth curve through keys that never overshoots them. */
function curve(keys) {
  const n = keys.length, m = new Array(n).fill(0), d = [];
  for (let i = 0; i < n - 1; i++) d.push((keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]));
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  return (x) => {
    if (x <= keys[0][0]) return keys[0][1];
    if (x >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0;
    while (x > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0], t = (x - keys[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * keys[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * keys[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}
const topAt = curve(TOP), bottomAt = curve(BOTTOM), widthAt = curve(WIDTH), mouthAt = curve(MOUTH);

const spow = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);

/** The plain body before any detail. a: 0 on the back, pi on the belly, 2 pi back to the top, right side first. */
function plain(s, a, out) {
  const top = topAt(s), bot = bottomAt(s), head = 1 - smoothstep(0.12, 0.26, s), stock = smoothstep(0.7, 0.9, s);
  const mid = lerp(bot, top, lerp(0.47, 0.4, head));
  const c = Math.cos(a), n = Math.sin(a);
  // flat-topped head, round body, keeled stock
  const e = c > 0 ? lerp(lerp(1, 0.76, head), 1.22, stock) : lerp(lerp(0.92, 0.9, head), 1.15, stock);
  const y = c > 0 ? mid + (top - mid) * spow(c, e) : mid + (mid - bot) * spow(c, e);
  let z = widthAt(s) * spow(n, e);
  // the upper jaw is narrower than the great scoop of the lower one
  if (head > 0) z *= 1 - 0.2 * head * smoothstep(-0.002, 0.016, y - mouthAt(s)) * smoothstep(0.0, 0.03, s);
  return out.set(-s, y, z);
}

// ---------- knobs: one hair grows from each
const KNOBS = [];
{
  const r = rng(12);
  const onTop = (s, zf) => {
    // find the angle whose width is zf of the half width
    const a = Math.asin(clamp(zf, -0.999, 0.999));
    const p = plain(s, a, new THREE.Vector3());
    return p;
  };
  for (let i = 0; i < 9; i++) KNOBS.push([onTop(0.026 + i * 0.0175 + (r() - 0.5) * 0.004, (r() - 0.5) * 0.06), 0.0044 * (0.8 + r() * 0.4) * (1 - i * 0.035)]);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 11; i++) KNOBS.push([onTop(0.02 + i * 0.0155 + (r() - 0.5) * 0.004, side * (0.62 + (r() - 0.5) * 0.09)), 0.0042 * (0.75 + r() * 0.5)]);
    for (let i = 0; i < 5; i++) KNOBS.push([onTop(0.035 + i * 0.026 + (r() - 0.5) * 0.006, side * (0.34 + (r() - 0.5) * 0.12)), 0.0031 * (0.7 + r() * 0.5)]);
    // along the lower jaw, under the lip
    for (let i = 0; i < 9; i++) {
      const s = 0.016 + i * 0.0165 + (r() - 0.5) * 0.005, y = mouthAt(s) - 0.011 - r() * 0.007;
      KNOBS.push([sideAt(s, y, side), 0.0037 * (0.7 + r() * 0.6)]);
    }
  }
  // the lump at the chin
  KNOBS.push([plain(0.013, Math.PI, new THREE.Vector3()), 0.0085]);
  for (let i = 0; i < 7; i++) KNOBS.push([plain(0.008 + r() * 0.022, Math.PI + (r() - 0.5) * 1.5, new THREE.Vector3()), 0.0035 * (0.7 + r() * 0.7)]);
}

/** Point on the plain body's side at a given height. */
function sideAt(s, y, side) {
  let a = 0.02, b = Math.PI - 0.02;
  const p = new THREE.Vector3();
  for (let i = 0; i < 30; i++) {
    const m = (a + b) / 2;
    plain(s, m, p);
    if (p.y > y) a = m; else b = m;
  }
  p.z *= side;
  return p;
}
export const EYE_AT = [-1, 1].map((side) => sideAt(EYE.s, EYE.y, side));

/** Where the throat grooves run: [groove coordinate, strength]. `f` is the angle away from the belly line. */
function pleat(s, f) {
  // the outermost groove follows the lip, dips under the flipper and closes in toward the navel
  const edge = s < 0.2 ? lerp(1.28, 1.52, smoothstep(0.02, 0.16, s)) : s < 0.34 ? lerp(1.52, 1.12, smoothstep(0.2, 0.34, s)) : lerp(1.12, 0.6, smoothstep(0.34, 0.57, s));
  const q = f / edge;
  const along = smoothstep(0.012, 0.045, s) * (1 - smoothstep(0.5, 0.585, s + 0.03 * (1 - q)));
  return [q * 13.5, along * (1 - smoothstep(0.96, 1.06, q))];
}

const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3();
const features = { q: 0, pleat: 0, mouth: 0, eye: 0 };

/** The body with its real shape: lips, knobs, grooves, eye, blowholes, dorsal fin, knuckles. In metres. */
function shaped(s, a, out, f = features) {
  plain(s, a, tmpA);
  plain(s + 0.002, a, tmpB);
  plain(s, a + 0.01, tmpC);
  const ax = tmpB.x - tmpA.x, ay = tmpB.y - tmpA.y, az = tmpB.z - tmpA.z, bx = tmpC.x - tmpA.x, by = tmpC.y - tmpA.y, bz = tmpC.z - tmpA.z;
  let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len; ny /= len; nz /= len;
  const { x, y, z } = tmpA;
  const side = Math.abs(z) / Math.max(widthAt(s), 1e-4);
  let d = 0;

  // lips: the lower one stands out and up over a deep crease
  const my = mouthAt(s), m = (y - my) * lerp(1, 0.62, smoothstep(0.17, 0.2, s));
  const lips = smoothstep(0.002, 0.02, s) * (1 - smoothstep(0.2, 0.212, s)) * smoothstep(0.3, 0.6, side + (1 - smoothstep(0, 0.03, s)));
  d += lips * (-0.0056 * Math.exp(-((m / 0.0026) ** 2)) + 0.0046 * Math.exp(-(((m + 0.0072) / 0.005) ** 2)) - 0.0012 * smoothstep(0, 0.006, m));
  f.mouth = lerp(1, Math.abs(m), lips > 0.05 ? 1 : 0) * L;

  // knobs
  if (s < 0.21) {
    for (const [c, r] of KNOBS) {
      const dx = x - c.x, dy = y - c.y, dz = z - c.z, q = (dx * dx + dy * dy + dz * dz) / (r * r);
      if (q < 6) d += r * 0.62 * Math.exp(-q * 1.5);
    }
  }
  // throat grooves
  const [q, on0] = pleat(s, Math.abs(a - Math.PI));
  const on = on0 * (s < 0.235 ? lerp(1, smoothstep(0.004, 0.011, my - y), 1 - smoothstep(0.213, 0.235, s)) : 1);
  f.q = q;
  f.pleat = on;
  if (on > 0) d += on * 0.0021 * (Math.pow(Math.abs(Math.sin(q * Math.PI)), 0.7) - 0.62);

  // the eye sits on a low swelling, with a fold above and below
  const e = EYE_AT[z < 0 ? 0 : 1];
  const ex = x - e.x, ey = y - e.y, ez = z - e.z, er = Math.hypot(ex * 0.8, ey * 1.15, ez * 0.6);
  f.eye = er * L;
  d += 0.0046 * Math.exp(-((er / 0.0115) ** 2)) - 0.0062 * Math.exp(-((er / 0.0042) ** 2));
  d += 0.0017 * Math.exp(-(((er - 0.0068) / 0.0016) ** 2));

  // blowholes behind a raised guard
  if (s > 0.15 && s < 0.27 && a !== Math.PI && y > 0) {
    const bz2 = (z / 0.017) ** 2;
    d += 0.0062 * Math.exp(-(((s - 0.196) / 0.011) ** 2) - bz2) + 0.0042 * Math.exp(-(((s - 0.214) / 0.013) ** 2) - ((Math.abs(z) - 0.009) / 0.008) ** 2);
    d -= 0.0045 * Math.exp(-(((s - 0.213) / 0.009) ** 2) - ((Math.abs(z) - 0.0042) / 0.0017) ** 2);
  }
  // soft hollows behind the skull and along the flank, so the body is never a plain tube
  d += 0.0016 * (noise3(x * 13 + 5, y * 16, z * 16 + 9) - 0.5) * 2;
  d -= 0.0032 * Math.exp(-(((s - 0.262) / 0.028) ** 2)) * smoothstep(0.3, 0.9, side) * smoothstep(-0.06, 0.0, y);
  // shoulder muscle over the flipper
  d += 0.0095 * Math.exp(-(((s - 0.337) / 0.052) ** 2) - (((y + 0.046) / 0.03) ** 2)) * smoothstep(0.4, 0.8, side);

  out.set(x + nx * d, y + ny * d, z + nz * d);

  // dorsal fin: a low hooked stub on a hump, then the knuckles down the stock
  if (s > 0.5 && y > 0) {
    const ridge = Math.exp(-Math.pow(Math.abs(z) / 0.0062, 1.7));
    out.y += 0.0062 * Math.exp(-(((s - 0.605) / 0.045) ** 2)) * Math.exp(-((z / 0.022) ** 2));
    const u = (s - 0.572) / 0.078;
    if (u > 0 && u < 1.25) {
      const h = 0.0185 * Math.pow(Math.sin(Math.min(1, u / 0.8) * Math.PI * 0.5), 1.7) * (1 - smoothstep(0.8, 1.06, u));
      out.y += h * ridge;
      out.x -= 1.15 * h * ridge * smoothstep(0.3, 0.9, u);
    }
    const k = (s - 0.69) / 0.028;
    if (k > 0 && k < 8) out.y += 0.0028 * (1 - k / 9) * Math.pow(Math.abs(Math.sin(k * Math.PI)), 1.5) * Math.exp(-((z / 0.007) ** 2));
  }
  return out.multiplyScalar(L);
}

/** mesh column 0..1 -> s: tight at the head, where the eye goes */
const sOf = (u) => 1.02 * (0.42 * u + 0.58 * Math.pow(u, 1.75));

const ATLAS = { body: [0, 0, 1, 0.68], finTop: [0.002, 0.69, 0.498, 0.84], finUnder: [0.002, 0.846, 0.498, 0.996], flukeTop: [0.502, 0.69, 0.998, 0.84], flukeUnder: [0.502, 0.846, 0.998, 0.996] };
const inAtlas = (r, u, v) => [lerp(r[0], r[2], u), lerp(r[1], r[3], v)];

class Builder {
  constructor() { this.p = []; this.n = []; this.uv = []; this.bio = []; this.fea = []; this.index = []; }
  get count() { return this.p.length / 3; }
  add(p, uv, bio, fea = [0, 0, 9, 9]) {
    this.p.push(p.x, p.y, p.z);
    this.uv.push(uv[0], uv[1]);
    this.bio.push(...bio);
    this.fea.push(...fea);
    return this.count - 1;
  }
  /** Regular grid of `at(i, j)` -> void pushing vertices; faces wound so normals point out. */
  grid(ni, nj, flip, push) {
    const base = this.count;
    for (let i = 0; i <= ni; i++) for (let j = 0; j <= nj; j++) push(i / ni, j / nj);
    for (let i = 0; i < ni; i++) {
      for (let j = 0; j < nj; j++) {
        const a = base + i * (nj + 1) + j, b = a + 1, c = a + nj + 1, d = c + 1;
        if (flip) this.index.push(a, c, b, b, c, d); else this.index.push(a, b, c, b, d, c);
      }
    }
    return base;
  }
}

// ---------- flipper, in its own space: x toward the leading edge, y up through its thickness, z out along it
const finLead = (a) => 0.034 + 0.013 * Math.exp(-a / 0.055) + 0.012 * Math.sin(Math.min(1, a * 1.5) * Math.PI) - 0.05 * a * a - 0.018 * Math.pow(a, 6);
const finTrail = (a) => -0.036 - 0.017 * Math.exp(-a / 0.06) - 0.004 * Math.sin(a * Math.PI) - 0.052 * a * a + 0.0165 * a + 0.012 * Math.pow(a, 5);
function finPoint(a, c, up, out) {
  // rounded tip: the chord closes over the last tenth
  const tip = Math.sqrt(Math.max(0, 1 - Math.pow(clamp((a - 0.88) / 0.12), 2.2)));
  let lead = finLead(a), trail = finTrail(a);
  const mid = lerp(lead, trail, 0.55);
  lead = mid + (lead - mid) * tip;
  trail = mid + (trail - mid) * tip;
  // ten knobs along the front edge, big ones first and fourth as on the real animal
  const k = a * 10.6 - 0.75, w = Math.pow(Math.max(0, Math.cos((k - Math.round(k)) * Math.PI)), 2.2);
  const size = [1, 0.7, 0.75, 1.25, 0.8, 0.75, 0.7, 0.6, 0.55, 0.4][clamp(Math.round(k), 0, 9)] * smoothstep(0.05, 0.1, a) * (1 - smoothstep(0.93, 1, a));
  lead += 0.0056 * w * size;
  trail -= 0.0022 * Math.abs(Math.sin(a * 23)) * smoothstep(0.3, 0.6, a) * tip;
  // the front edge curls back into the shoulder, and the root runs on under the skin
  const sunk = 1 - smoothstep(0, 0.1, a);
  lead -= 0.062 * sunk;
  const chord = lead - trail;
  const x = lead - chord * c;
  // blunt front, long taper: a whale flipper's section
  const foil = 2.6 * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1036 * c ** 4);
  const root = 1 + 1.15 * Math.exp(-a / 0.06);
  const thick = chord * lerp(0.36, 0.27, a) * root;
  const knob = 1 + 0.5 * w * size * Math.exp(-c * 9);
  return out.set(x, up * foil * thick * knob * (0.35 + 0.65 * tip), a * FIN.length - 0.026 * sunk).multiplyScalar(L);
}

// ---------- flukes: x along the body (as the body), y thickness, z out to the side
const H = 0.168;
const flukeLead = (u) => -0.925 - H * (0.02 + 0.2 * u + 0.5 * u * u + 0.2 * Math.pow(u, 5));
const flukeTrail = (u, ragged) => {
  const lobe = 0.24 * Math.pow(Math.sin(Math.min(1, u * 1.12 + 0.0) * Math.PI), 0.75) * (1 - 0.35 * u);
  return -0.9925 - H * (lobe + 0.36 * Math.pow(u, 2.4)) + H * 0.024 * ragged * smoothstep(0.03, 0.12, u);
};
function flukePoint(u, c, up, out) {
  const r = (noise3(u * 22, 3.3, 1) - 0.5) * 1.2 + (noise3(u * 64, 8.3, 1) - 0.5) * 0.9 + (noise3(u * 150, 1.3, 1) - 0.5) * 0.5;
  const tip = Math.sqrt(Math.max(0, 1 - Math.pow(clamp((u - 0.95) / 0.05), 2.2)));
  // the two edges meet in a point and never cross
  let lead = flukeLead(u), trail = Math.min(flukeTrail(u, r), flukeLead(u) - H * 0.62 * (1 - u) - 0.0006);
  const mid = lerp(lead, trail, 0.75);
  lead = mid + (lead - mid) * tip;
  trail = mid + (trail - mid) * tip;
  const chord = lead - trail;
  const foil = 2.6 * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.1015 * c ** 4);
  // thick and round where it grows out of the stock
  const thick = chord * 0.29 * lerp(1, 0.7, u) + 0.019 * Math.exp(-((u / 0.11) ** 2)) * (1 - c * 0.8);
  const bow = H * (0.07 * Math.sin(u * Math.PI * 0.8) - 0.16 * u * u * u) - chord * 0.1 * Math.sin(c * Math.PI) * u;
  return out.set(lead - chord * c, up * foil * thick + bow, u * H).multiplyScalar(L);
}

function barnacle(b, rand, at, normal, r, bio) {
  const t = new THREE.Vector3(0, 1, 0).cross(normal);
  if (t.lengthSq() < 0.01) t.set(1, 0, 0);
  t.normalize();
  const s = normal.clone().cross(t), spin = rand() * 6.28, N = 11, tilt = (rand() - 0.5) * 0.4;
  const rings = [[1, -0.15], [0.93, 0.3], [0.66, 0.62], [0.42, 0.66], [0.33, 0.4], [0.02, 0.34]];
  const base = b.count;
  rings.forEach(([rr, h], k) => {
    for (let i = 0; i <= N; i++) {
      const a = spin + (i / N) * 6.2832, wob = 1 + Math.sin(i * 2.9 + spin) * 0.07;
      const p = at.clone().addScaledVector(t, (Math.cos(a) * rr * wob + tilt * h) * r).addScaledVector(s, Math.sin(a) * rr * wob * r).addScaledVector(normal, h * r);
      b.add(p, [k / 5, i / N], bio, [k / 5, i / N, 9, 9]);
    }
  });
  for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < N; i++) {
    const a = base + k * (N + 1) + i, c = a + N + 1;
    b.index.push(a, a + 1, c, a + 1, c + 1, c);
  }
}

/** One mesh for the whole animal. `bio` = [part, along, across, side], `fea` = [groove, groove strength, lip distance, eye distance]. */
export function whaleGeometry(quality = 1) {
  const b = new Builder(), p = new THREE.Vector3();
  const NS = Math.round(700 * quality), NT = Math.round(352 * quality / 2) * 2;
  const f = {};
  // more columns down the throat than over the back
  const aOf = (v) => { const c = v * 2 - 1; return Math.PI * (1 + Math.sign(c) * Math.pow(Math.abs(c), 1.22)); };
  const body = b.grid(NS, NT, true, (u, v) => {
    const s = sOf(u), a = aOf(v);
    shaped(s, a, p, f);
    b.add(p, inAtlas(ATLAS.body, u, v), [PART.body, s, Math.abs(a - Math.PI) / Math.PI, a < Math.PI ? 1 : -1], [f.q, f.pleat, f.mouth, f.eye]);
  });
  const bodyEnd = b.count;

  for (const side of [1, -1]) {
    for (const up of [1, -1]) {
      const rect = up > 0 ? ATLAS.finTop : ATLAS.finUnder;
      b.grid(Math.round(150 * quality), Math.round(34 * quality), (side > 0) !== (up > 0), (u, v) => {
        const c = v * v * (1.6 - 0.6 * v);
        finPoint(u, c, up, p);
        p.z *= side;
        b.add(p, inAtlas(rect, u, v), [PART.fin, u, c, side * (up > 0 ? 1 : 2)]);
      });
      const rf = up > 0 ? ATLAS.flukeTop : ATLAS.flukeUnder;
      b.grid(Math.round(170 * quality), Math.round(38 * quality), (side > 0) !== (up > 0), (u, v) => {
        const c = v * v * (1.6 - 0.6 * v);
        flukePoint(u, c, up, p);
        p.z *= side;
        b.add(p, inAtlas(rf, u, v), [PART.fluke, u, c, side * (up > 0 ? 1 : 2)]);
      });
    }
  }
  const skinEnd = b.count;

  // barnacles: tight clumps on the chin, along the jaw, on the knobs and on the flippers' front edges
  const rand = rng(77), q = new THREE.Vector3(), r1 = new THREE.Vector3(), r2 = new THREE.Vector3(), n = new THREE.Vector3();
  const onBody = (s, a, size) => {
    shaped(s, a, q); shaped(s + 0.002, a, r1); shaped(s, a + 0.02, r2);
    n.copy(r1.sub(q)).cross(r2.sub(q)).normalize();
    barnacle(b, rand, q.clone(), n.clone(), size, [PART.barnacle, s, 0, 0]);
  };
  const clump = (s, a, spread, count, size) => {
    for (let i = 0; i < count; i++) {
      const d = Math.pow(rand(), 0.7) * spread, t = rand() * 6.28;
      onBody(clamp(s + Math.cos(t) * d, 0.004, 0.97), a + (Math.sin(t) * d) / Math.max(0.03, widthAt(s)) * 0.8, size * (0.45 + rand() * 0.75));
    }
  };
  const k = quality < 0.7 ? 0.4 : 1;
  clump(0.017, Math.PI, 0.017, Math.round(95 * k), 0.115);
  clump(0.03, Math.PI + 0.5, 0.012, Math.round(34 * k), 0.1);
  clump(0.026, Math.PI - 0.55, 0.012, Math.round(40 * k), 0.1);
  for (const sgn of [1, -1]) {
    for (const s of [0.03, 0.055, 0.088, 0.13]) clump(s + rand() * 0.01, Math.PI + sgn * (1.35 + rand() * 0.15), 0.007, Math.round((12 + rand() * 14) * k), 0.09);
    clump(0.24 + rand() * 0.02, Math.PI + sgn * 1.1, 0.008, Math.round(12 * k), 0.085);
    clump(0.62, Math.PI + sgn * 0.3, 0.012, Math.round(14 * k), 0.085);
  }
  for (const side of [1, -1]) {
    for (let i = 0; i < 10; i++) {
      const a0 = (i + 0.75) / 10.6;
      for (let j = 0; j < (5 + rand() * 8) * k; j++) {
        const a = clamp(a0 + (rand() - 0.5) * 0.035, 0.03, 0.97), up = rand() < 0.5 ? 1 : -1, c = Math.pow(rand(), 2) * 0.05;
        finPoint(a, c, up, q);
        finPoint(a, c + 0.02, up, r1);
        n.set(1, up * (0.2 + c * 9), 0).normalize();
        const at = q.clone();
        at.z *= side;
        barnacle(b, rand, at, n.clone(), 0.075 * (0.5 + rand() * 0.8), [PART.barnacle, a, 1, side]);
      }
    }
  }
  const eyes = b.count;
  for (const side of [1, -1]) {
    const e = EYE_AT[side > 0 ? 1 : 0], c = new THREE.Vector3(e.x, e.y, e.z).multiplyScalar(L);
    c.z -= side * 0.075;
    const R = 0.19;
    b.grid(20, 28, side < 0, (u, v) => {
      const t = u * Math.PI, g = v * Math.PI * 2;
      // poles point out of the head, so the pupil sits in the middle of the map
      p.set(Math.sin(t) * Math.cos(g) * 1.12, Math.sin(t) * Math.sin(g) * 0.86, Math.cos(t) * 0.8 * side).multiplyScalar(R).add(c);
      b.add(p, [u, v], [PART.eye, EYE.s, u, side]);
    });
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  g.setAttribute('bio', new THREE.Float32BufferAttribute(b.bio, 4));
  g.setAttribute('fea', new THREE.Float32BufferAttribute(b.fea, 4));
  g.setIndex(b.index);
  g.computeVertexNormals();
  // close the seam along the back, and where the two faces of each fin meet
  const N = g.attributes.normal, P = g.attributes.position;
  for (let i = 0; i <= NS; i++) {
    const x = body + i * (NT + 1), y = x + NT;
    n.fromBufferAttribute(N, x).add(r1.fromBufferAttribute(N, y)).normalize();
    N.setXYZ(x, n.x, n.y, n.z);
    N.setXYZ(y, n.x, n.y, n.z);
  }
  const seen = new Map();
  for (let i = bodyEnd; i < skinEnd; i++) {
    const key = `${g.attributes.bio.getX(i)}|${Math.round(P.getX(i) * 500)},${Math.round(P.getY(i) * 500)},${Math.round(P.getZ(i) * 500)}`;
    if (!seen.has(key)) seen.set(key, []);
    seen.get(key).push(i);
  }
  for (const list of seen.values()) {
    if (list.length < 2) continue;
    n.set(0, 0, 0);
    for (const i of list) n.add(r1.fromBufferAttribute(N, i));
    n.normalize();
    for (const i of list) N.setXYZ(i, n.x, n.y, n.z);
  }
  console.log(`[whale] ${(b.count / 1000).toFixed(0)}k vertices, ${((eyes - skinEnd) / 72) | 0} barnacles`);
  return { geometry: g, skinEnd };
}
