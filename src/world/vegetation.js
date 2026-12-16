// What grows here: umbrella pines, holm oaks and olives, cypresses, palms along the front, and the scrub between
// them. Leaf cards painted in code and instanced over the hills.
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { wgslFn, texture, sampler, attribute, uv, positionWorld, positionLocal, normalWorldGeometry, vec3, sin, cos } from 'three/tsl';
import { config } from '../config.js';
import { U } from '../core/uniforms.js';
import { rng, fbm2, clamp } from '../core/math.js';
import { skyLib, shadowLib, lightInputs, LIGHT_PARAMS } from '../sky/lib.js';
import { groundHeight, inland, wildness, isBeach, shoreZ, QUAY } from './land.js';

function leafTexture(seed, { count, length, width, colors, spread = 1 }) {
  const size = 256, fine = 2;
  const c = document.createElement('canvas');
  c.width = c.height = size * fine;
  const g = c.getContext('2d');
  g.scale(fine, fine);
  const r = rng(seed);
  // a few twigs
  g.strokeStyle = 'rgb(70,52,32)';
  g.lineWidth = 1.6;
  for (let i = 0; i < 14; i++) {
    g.beginPath();
    g.moveTo(128, 190);
    g.quadraticCurveTo(128 + (r() - 0.5) * 90, 150, 128 + (r() - 0.5) * 190, 40 + r() * 130);
    g.stroke();
  }
  // leaves in clumps, darker underneath and in the middle
  // small loose clumps with daylight between them, so a card never reads as one giant leaf
  const clumps = Array.from({ length: 46 }, () => {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 104 * spread;
    return [128 + Math.cos(a) * d, 128 + Math.sin(a) * d * 0.86, 7 + r() * 13];
  });
  for (let i = 0; i < count * 3; i++) {
    const [cx, cy, cr] = clumps[i % clumps.length];
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * cr;
    const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
    const base = colors[(r() * colors.length) | 0];
    const shade = 0.62 + (1 - y / size) * 0.6 + (r() - 0.5) * 0.3 + (i / count / 3 - 0.5) * 0.3;
    g.fillStyle = `rgb(${base.map((v) => Math.min(255, v * shade) | 0).join(',')})`;
    g.save();
    g.translate(x, y);
    g.rotate(r() * Math.PI * 2);
    g.beginPath();
    g.ellipse(0, 0, length * (0.35 + r() * 0.4), width * (0.35 + r() * 0.4), 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  t.flipY = false;
  return t;
}

/** One palm frond lying along the card: slim leaflets with daylight between them, hanging from a pale rib. */
function frondTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d'), r = rng(17), n = 124;
  for (let i = 0; i < n; i++) {
    const f = i / n, x = 30 + f * 452, side = i % 2 ? 1 : -1;
    const len = (118 * Math.pow(Math.sin(Math.PI * Math.pow(0.1 + f * 0.88, 0.75)), 0.7) + 8) * (0.72 + r() * 0.4);
    const k = 0.6 + r() * 0.7, dry = r() < 0.12;
    g.fillStyle = `rgb(${(dry ? [128, 112, 62] : [72, 88, 42]).map((v) => (v * k) | 0).join(',')})`;
    const tx = x + 34 + r() * 26, ty = 128 + side * len, bx = x + 12, by = 128 + side * len * 0.55, t = 3.4;
    g.beginPath();
    g.moveTo(x - t, 128);
    g.quadraticCurveTo(bx - t, by, tx, ty);
    g.quadraticCurveTo(bx + t, by, x + t, 128);
    g.fill();
  }
  g.strokeStyle = 'rgb(138,126,70)';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(0, 128);
  g.lineTo(490, 128);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.flipY = false;
  return t;
}

const leafShade = wgslFn(/* wgsl */`
fn leafShade(wp: vec3f, nrm: vec3f, uvv: vec2f, part: vec2f, cam: vec3f, leaves: texture_2d<f32>, s: sampler, ${LIGHT_PARAMS}) -> vec4f {
  // part.x: 0 bark, 1 leaves. part.y: how open to the sky this card sits in its crown
  let tex = textureSample(leaves, s, uvv);
  let toEye = cam - wp;
  let dist = length(toEye);
  let V = toEye / dist;
  if (part.x > 0.5 && tex.a < mix(0.45, 0.18, smoothstep(30.0, 260.0, dist))) { discard; }
  let n = normalize(nrm);
  let shadow = sunAt(wp + n * 0.9, 1.8, smat, smap, sh, wmat, wmap, vol, sv);
  let tint = fract(sin(dot(floor(wp.xz * 0.21), vec2f(12.9898, 78.233))) * 43758.5453);
  var albedo = tex.rgb / max(tex.a, 0.35) * mix(vec3f(0.66, 0.72, 0.62), vec3f(1.1, 0.96, 0.74), tint) * mix(0.42, 1.0, part.y);
  if (part.x < 0.5) { albedo = vec3f(0.12, 0.08, 0.052) * (0.8 + 0.4 * tint); }
  let wrap = clamp((dot(n, SUN) + 0.3) / 1.3, 0.0, 1.0);
  let through = pow(max(dot(-V, SUN), 0.0), 3.0) * 0.45 * part.x;
  let amb = mix(GNDAMB, SKYAMB, n.y * 0.5 + 0.5) * mix(0.35, 1.0, part.y);
  let side = mix(0.5, 1.5, dot(n, normalize(vec3f(SUN.x, 0.62, SUN.z))) * 0.5 + 0.5);
  let cool = mix(vec3f(1.0), vec3f(1.12, 1.22, 1.42), 1.0 - shadow);
  var col = albedo * (SUNCOL * (wrap * 0.85 + through) * shadow + amb * side * cool);
  col = aerial(col, cam, wp);
  return vec4f(col, 2.0 + log(max(dist, 1.0)));
}
`, [skyLib, shadowLib]);

const setPart = (g, kind, open) => {
  const n = g.attributes.position.count, a = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { a[i * 2] = kind; a[i * 2 + 1] = open; }
  g.setAttribute('part', new THREE.BufferAttribute(a, 2));
  return g;
};

function card(w, h, center, quaternion, normal, open) {
  const g = new THREE.PlaneGeometry(w, h);
  g.applyQuaternion(quaternion);
  g.translate(center.x, center.y, center.z);
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, normal.x, normal.y, normal.z);
  return setPart(g, 1, open);
}

/** Cards scattered inside an ellipsoid, lit as if they were its surface, darker the deeper they sit. */
function cluster(r, count, rx, ry, rz, at, size) {
  const parts = [], q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let i = 0; i < count; i++) {
    const dir = new THREE.Vector3(r() - 0.5, (r() - 0.36) * 0.95, r() - 0.5).normalize();
    const d = 0.35 + r() * 0.65;
    const c = new THREE.Vector3(at[0] + dir.x * rx * d, at[1] + dir.y * ry * d, at[2] + dir.z * rz * d);
    e.set((r() - 0.5) * 1.5, r() * Math.PI * 2, (r() - 0.5) * 1.5);
    q.setFromEuler(e);
    const n = new THREE.Vector3(dir.x, dir.y + 0.35, dir.z).normalize();
    const s = size * (0.75 + r() * 0.5);
    parts.push(card(s, s * 0.9, c, q, n, clamp((d * 0.7 + dir.y * 0.5 + 0.1))));
  }
  return parts;
}

function trunk(r0, r1, height, lean = 0) {
  const g = new THREE.CylinderGeometry(r1, r0, height, 6, 3);
  g.translate(0, height / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const f = p.getY(i) / height;
    p.setX(i, p.getX(i) + lean * f * f);
  }
  return setPart(g, 0, 0.6);
}

/** A low thicket several metres wide: a few broad cards, for covering far slopes. */
function thicketGeometry() {
  const r = rng(61);
  return mergeGeometries(cluster(r, 9, 2.6, 0.8, 2.6, [0, 0.7, 0], 2.9));
}

const bushGeometry = () => mergeGeometries(cluster(rng(7), 22, 1.0, 0.75, 1.0, [0, 0.45, 0], 1.0));

function pineGeometry() {
  const r = rng(23);
  return mergeGeometries([
    trunk(0.34, 0.17, 6.4, 0.9),
    ...cluster(r, 34, 3.6, 1.15, 3.6, [0.9, 7.0, 0], 2.0), ...cluster(r, 20, 2.3, 0.8, 2.3, [-1.2, 6.3, 1.0], 1.7), ...cluster(r, 18, 2.1, 0.8, 2.1, [2.1, 6.1, -1.3], 1.6),
  ]);
}

function oakGeometry(seed) {
  const r = rng(seed), parts = [trunk(0.26, 0.15, 2.6, 0.3)];
  for (const [x, y, z, s] of [[0.2, 3.7, 0, 1], [-1.2, 3.0, 0.7, 0.7], [1.3, 2.9, 0.5, 0.72], [0.2, 2.8, -1.3, 0.7]]) {
    parts.push(...cluster(r, Math.round(20 * s), 1.9 * s, 1.5 * s, 1.9 * s, [x, y, z], 1.5));
  }
  return mergeGeometries(parts);
}

function cypressGeometry() {
  const r = rng(31), parts = [trunk(0.22, 0.1, 2.2)];
  for (let i = 0; i < 11; i++) {
    const f = i / 10, rad = 0.95 * Math.sin(Math.PI * (0.18 + f * 0.82)) + 0.12;
    parts.push(...cluster(r, 6, rad, 0.7, rad, [0, 1.2 + f * 7.4, 0], 1.5 * (1 - f * 0.45)));
  }
  return mergeGeometries(parts);
}

/** A palm: a ball of arching fronds, upright in the middle, hanging and dry round the trunk. `old` gives a fuller, heavier crown. */
function palmGeometry(seed, height, lean, old) {
  const r = rng(seed), parts = [trunk(0.26, 0.19, height, lean)], n = old ? 46 : 34;
  for (let i = 0; i < n; i++) {
    const f0 = i / n, a = i * 2.39996 + (r() - 0.5) * 0.5, lift = 1.25 - f0 * (old ? 2.1 : 1.75) + (r() - 0.5) * 0.25, len = (2.5 + r() * 0.8) * (old ? 1.12 : 1) * (0.75 + 0.5 * Math.sin(Math.PI * (0.2 + f0 * 0.7)));
    const bend = 0.55 + r() * 0.5, twist = (r() - 0.5) * 0.9, wide = 0.92 + r() * 0.3;
    const g = new THREE.PlaneGeometry(1, 1, 5, 2), p = g.attributes.position, nn = g.attributes.normal, t = g.attributes.uv;
    for (let k = 0; k < p.count; k++) {
      const f = p.getX(k) + 0.5, w = p.getY(k) * wide;
      // along the rib: out and up, then over under its own weight
      const ang = lift - bend * 1.5 * f * f, out = f * len * Math.cos(lift - bend * 0.5 * f), y = f * len * Math.sin(ang * 0.75 + lift * 0.25);
      // leaflets hang either side of the rib like a roof
      const sag = Math.abs(w) * 0.62, across = w * Math.cos(twist * f), up = w * Math.sin(twist * f);
      p.setXYZ(k, lean + Math.cos(a) * out - Math.sin(a) * across, height + 0.05 + y - sag + up, Math.sin(a) * out + Math.cos(a) * across);
      const s = Math.sign(w) * 0.55, o = Math.sin(Math.max(-1.2, -ang)) * 0.5 + 0.25;
      const v = new THREE.Vector3(Math.cos(a) * o - Math.sin(a) * s, 0.75, Math.sin(a) * o + Math.cos(a) * s).normalize();
      nn.setXYZ(k, v.x, v.y, v.z);
      t.setXY(k, f, w / wide + 0.5);
    }
    parts.push(setPart(g, 1, clamp(0.3 + 0.55 * (1 - f0) + r() * 0.25)));
  }
  return mergeGeometries(parts);
}

function material(tex, deps, sway) {
  const m = new THREE.NodeMaterial();
  m.side = THREE.DoubleSide;
  const t = texture(tex), phase = positionLocal.x.mul(0.21).add(positionLocal.z.mul(0.17));
  const gust = vec3(sin(U.time.mul(1.3).add(phase)).mul(0.5).add(0.3), 0, cos(U.time.mul(0.9).add(phase.mul(1.7))).mul(0.4));
  // the higher up a plant, the further it moves
  m.positionNode = positionLocal.add(gust.mul(attribute('position', 'vec3').y.mul(sway)));
  m.fragmentNode = leafShade({ wp: positionWorld, nrm: normalWorldGeometry, uvv: uv(), part: attribute('part', 'vec2'), cam: U.camPos, leaves: t, s: sampler(t), ...lightInputs(deps) });
  return m;
}

/** One kind of plant, split into blocks of hillside so that what is out of the picture is never drawn. */
function planted(geo, mat, places, cell = 170) {
  const blocks = new Map();
  for (const p of places) {
    const key = `${Math.floor(p[0] / cell)},${Math.floor(p[2] / cell)}`;
    if (!blocks.has(key)) blocks.set(key, []);
    blocks.get(key).push(p);
  }
  return [...blocks.values()].map((b) => instanced(geo, mat, b));
}

function instanced(geo, mat, places) {
  const mesh = new THREE.InstancedMesh(geo, mat, places.length), d = new THREE.Object3D();
  places.forEach(([x, y, z, s, a, sy = 1], i) => {
    d.position.set(x, y, z);
    d.rotation.set(0, a, 0);
    d.scale.set(s, s * sy, s);
    d.updateMatrix();
    mesh.setMatrixAt(i, d.matrix);
  });
  mesh.computeBoundingSphere();
  return mesh;
}

/** `blocked(x, z)` keeps plants out of houses, streets and the quay. */
export function buildVegetation(deps, blocked) {
  const r = rng(404), k = config.plants;
  const steep = (x, z) => { const y = groundHeight(x, z); return Math.max(Math.abs(groundHeight(x + 2, z) - y), Math.abs(groundHeight(x, z + 2) - y)) / 2; };
  const sow = (count, { box, accept, scale, sink = 0.15, limit = 0.9, cling = 0 }) => {
    const out = [];
    for (let tries = 0; out.length < count && tries < count * 16; tries++) {
      const x = box[0] + r() * (box[1] - box[0]), z = box[2] + r() * (box[3] - box[2]);
      const d = inland(x, z);
      if (d < 6 || isBeach(x, z) || blocked(x, z) || !accept(x, z, d)) continue;
      // the drawn ground is coarser than the true one: stand on the lowest of it
      const e = 2.2 + Math.max(0, d - 150) * 0.012;
      const y = Math.min(groundHeight(x, z), groundHeight(x + e, z), groundHeight(x - e, z), groundHeight(x, z + e), groundHeight(x, z - e));
      const fall = steep(x, z);
      if (y < 3 && !cling || fall > limit || fall < cling) continue;
      const s = scale[0] + r() * r() * (scale[1] - scale[0]);
      // on a cliff a shrub hangs from where it is rooted, anywhere up the face
      out.push([x, cling ? groundHeight(x, z) - r() * 1.5 : y - sink * s, z, s, r() * 6.283, 0.8 + r() * 0.4]);
    }
    return out;
  };
  const wood = (x, z) => fbm2(x * 0.011 + 3, z * 0.011 + 9, 4);
  const hills = [-420, 470, -470, 190];
  const oaks = [0, 1].map(() => sow(Math.round(3000 * k), { box: hills, accept: (x, z, d) => d > 24 && wood(x, z) * 0.6 + fbm2(x * 0.05 + 1, z * 0.05 + 6, 2) * 0.4 + r() * 0.06 > 0.5, scale: [0.5, 2.0] }));
  const pines = sow(Math.round(560 * k), { box: hills, accept: (x, z) => fbm2(x * 0.017 + 9, z * 0.017, 3) > 0.53, scale: [0.6, 1.25] });
  const bushes = sow(Math.round(15000 * k), { box: hills, accept: (x, z) => wildness(x, z) > 0.4 && fbm2(x * 0.03, z * 0.03, 3) > 0.4, scale: [0.7, 2.9], sink: 0.22, limit: 2.4 });
  const slope = [-560, 620, -760, -60];
  const thickets = [0, 1, 2].map((i) => sow(Math.round([5200, 3400, 2600][i] * k), { box: slope, accept: (x, z, d) => d > 70 && wildness(x, z) > 0.6 && fbm2(x * 0.016 + i * 17, z * 0.016 + i * 5, 4) > 0.49, scale: [0.6, 1.7], sink: 0.3, limit: 1.6 }));
  const cypresses = sow(Math.round(170 * k), { box: [-300, 380, -330, 100], accept: (x, z) => fbm2(x * 0.03 + 40, z * 0.03, 2) > 0.56, scale: [0.65, 1.25] });
  // palms along the front stand in twos and threes of different ages, with pines and oleander between them
  const palms = [[], []];
  const ashore = (x, d) => { const s = (shoreZ(x + 3) - shoreZ(x - 3)) / 6; return shoreZ(x) - d * Math.sqrt(1 + s * s); };
  for (let x = 108; x < 334;) {
    const some = 1 + ((r() * 3) | 0);
    for (let i = 0; i < some; i++, x += 3.2 + r() * 3.6) palms[(r() * 2) | 0].push([x, QUAY + 1.5, ashore(x, 41 + r() * 3.4), 0.72 + r() * r() * 0.75, r() * 6.283, 0.8 + r() * 0.45]);
    x += 4 + r() * 10;
  }
  for (let x = -120; x < 92; x += 15 + r() * 9) palms[(r() * 2) | 0].push([x, QUAY, 25.5 + r(), 0.85 + r() * 0.35, r() * 6.283]);
  // the slope and the point under the cloud bank: scrub and low oaks holding on between the rocks
  const point = [-345, -70, -210, 158];
  [0, 1].forEach((i) => thickets[i].push(...sow(Math.round([1500, 900][i] * k), { box: point, accept: (x, z, d) => d > 13 && wildness(x, z) > 0.5 && fbm2(x * 0.03 + i * 17, z * 0.03 + i * 5, 3) > 0.4, scale: [0.35, 1.25], sink: 0.3, limit: 1.7 })));
  oaks[1].push(...sow(Math.round(650 * k), { box: point, accept: (x, z, d) => d > 18 && wildness(x, z) > 0.5 && fbm2(x * 0.024 + 2, z * 0.024, 3) > 0.46, scale: [0.4, 1.35], sink: 0.4, limit: 1.4 }));
  [0, 1].forEach((i) => thickets[i].push(...sow(Math.round([1900, 1300][i] * k), { box: point, accept: (x, z) => groundHeight(x, z) > 7 && wildness(x, z) > 0.5 && fbm2(x * 0.05 + i * 11, z * 0.05 + i * 3, 3) > 0.43, scale: [0.22, 0.95], limit: 14, cling: 1.1 })));
  // gardens and waste ground behind the beach: hedges, oleander, shrubs of all sizes growing into each other
  const gardens = [0, 1, 2].map((i) => sow(Math.round([900, 800, 420][i] * k), { box: [100, 372, -190, 165], accept: (x, z, d) => d > 45 && d < 170 && fbm2(x * 0.045 + i * 9, z * 0.045 + 4, 3) > 0.42, scale: [0.35, 1.15], sink: 0.2, limit: 1.4 }));
  gardens.forEach((g, i) => thickets[i].push(...g));
  oaks[0].push(...sow(Math.round(420 * k), { box: [100, 372, -190, 165], accept: (x, z, d) => d > 47 && d < 190, scale: [0.45, 1.7] }));
  bushes.push(...sow(Math.round(1500 * k), { box: [100, 372, -150, 165], accept: (x, z, d) => d > 44 && d < 130, scale: [0.6, 1.9], sink: 0.2, limit: 1.4 }));

  const shrub = leafTexture(5, { count: 620, length: 8, width: 3.6, colors: [[74, 88, 38], [98, 106, 48], [122, 116, 60], [58, 72, 34]] });
  const olive = leafTexture(11, { count: 800, length: 7, width: 2.8, colors: [[84, 94, 58], [104, 110, 72], [62, 74, 40], [52, 64, 34]] });
  const needle = leafTexture(9, { count: 1100, length: 9, width: 1.5, colors: [[50, 72, 32], [68, 90, 38], [88, 98, 44]] });
  const dark = leafTexture(13, { count: 900, length: 7, width: 2.2, colors: [[34, 54, 28], [46, 66, 32], [58, 70, 34]] });
  const fronds = material(frondTexture(), deps, 0.02);
  const trees = [
    ...planted(oakGeometry(3), material(olive, deps, 0.018), oaks[0]),
    ...planted(oakGeometry(19), material(shrub, deps, 0.018), oaks[1]),
    ...planted(pineGeometry(), material(needle, deps, 0.012), pines),
    ...planted(cypressGeometry(), material(dark, deps, 0.014), cypresses),
    ...planted(palmGeometry(41, 7.2, 0.5, false), fronds, palms[0]),
    ...planted(palmGeometry(43, 5.4, -0.25, true), fronds, palms[1]),
  ];
  const broom = leafTexture(29, { count: 700, length: 7, width: 2.6, colors: [[132, 126, 46], [158, 142, 50], [104, 110, 44], [86, 96, 40]] });
  const scrub = [
    ...planted(bushGeometry(), material(shrub, deps, 0.03), bushes),
    ...[dark, shrub, broom].flatMap((leaves, i) => planted(thicketGeometry(), material(leaves, deps, 0.02), thickets[i], 240)),
  ];
  console.log(`[plants] ${oaks.flat().length} oaks, ${pines.length} pines, ${cypresses.length} cypresses, ${palms.flat().length} palms, ${bushes.length} shrubs, ${thickets.flat().length} thickets`);
  return { casters: trees, all: [...trees, ...scrub] };
}
