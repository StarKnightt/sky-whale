// The town: rows of tall houses stepping up the hill, streets along each step and stairs between them, the church
// with its bell tower, the market square, the quay, the breakwater with the lighthouse, and the beach.
import { Mesher, MAT } from './mesher.js';
import { house } from './house.js';
import { config } from '../config.js';
import { lerp, smoothstep, fbm2, rng } from '../core/math.js';
import {
  QUAY, ROWS, STREET, SQUARE, CHURCH, BREAKWATER, LIGHTHOUSE, rowPitch, rowZ, rowTilt, rowLevel, shoreZ, inland, groundHeight, cove,
} from './land.js';
import {
  BLOOMS, GREEN, pick, tone, leaves, pot, laundry, netHeap, creels, barrel, crates, ropeCoil, skiff, cafe, lampPost, stall, bunting, gardenTree,
} from './clutter.js';
import { buildLighthouse } from './lighthouse.js';
import { filmDistance } from '../film/camera.js';

const WALLS = [
  [0.563, 0.418, 0.259], [0.586, 0.457, 0.305], [0.628, 0.506, 0.346], [0.548, 0.327, 0.229], [0.518, 0.298, 0.214], [0.508, 0.325, 0.264], [0.577, 0.395, 0.319],
  [0.333, 0.128, 0.094], [0.401, 0.188, 0.127], [0.659, 0.583, 0.454], [0.694, 0.621, 0.492], [0.694, 0.621, 0.492], [0.625, 0.561, 0.45], [0.456, 0.401, 0.327], [0.648, 0.534, 0.336],
  [0.499, 0.49, 0.425],
];
const ROOFS = [[0.4, 0.15, 0.07], [0.45, 0.19, 0.09], [0.33, 0.12, 0.06], [0.44, 0.24, 0.13], [0.28, 0.13, 0.08], [0.36, 0.2, 0.12], [0.3, 0.2, 0.14]];
const STONE = [0.43, 0.35, 0.24];
const PAVE = [0.4, 0.33, 0.24];

/** From this row up, and west of this x, the hill belongs to the cloud bank and the trees. */
const MISTY = { k: 8, x: -52 };

/** One mesh per patch of ground, so what is out of sight is not drawn. */
export class Blocks {
  constructor(size = 72) {
    this.size = size;
    this.cells = new Map();
  }

  at(x, z) {
    const key = `${Math.floor(x / this.size)},${Math.floor(z / this.size)}`;
    if (!this.cells.has(key)) this.cells.set(key, new Mesher());
    return this.cells.get(key);
  }

  build() { return [...this.cells.values()].map((m) => m.build()); }
}

export function buildTown(blocks, rand) {
  const detail = config.tier === 'low' ? 0.3 : 1;
  const taken = [];
  const streets = [];
  const roofs = [];
  const spots = [];
  const take = (x, z, r) => taken.push([x, z, r]);
  const put = (x, z, r) => { if (r) take(x, z, r); return blocks.at(x, z); };

  // ---------- rows of houses
  const ALLEYS = [-121, -84, -47, -15, 40, 74];
  for (let k = 0; k <= ROWS; k++) {
    const alleys = ALLEYS.map((a) => a + (rand() - 0.5) * 14);
    const edge = Math.max(0, k - 8) * 5;
    // up where the cloud bank rests on the hill there are only olive terraces
    const west = k >= MISTY.k ? MISTY.x + (k - MISTY.k) * 9 : -147 + edge * 0.6;
    let x = west + rand() * 4;
    if (k >= MISTY.k) for (let gx = -146; gx < west - 3; gx += 4.5 + rand() * 4) {
      const gz = rowZ(gx, k + 0.25 + rand() * 0.5), gy = rowLevel(gx, k), m = blocks.at(gx, gz);
      if (rand() < 0.75) gardenTree(m, rand, gx, gy, gz, 1.1 + rand() * 0.9);
      if (rand() < 0.5 * detail) leaves(m, rand, gx + 2, gy + 0.4, gz + 1.5, 1.6, 0.7, 1.2, 40, 0.5, GREEN);
    }
    const end = (k === 0 ? 92 : 104) - edge * 1.5 + rand() * 6;
    let lastGap = true;
    while (x < end) {
      const alley = alleys.find((a) => a > x - 2 && a < x + 5.5);
      if (alley !== undefined && k > 0) {
        alleys.splice(alleys.indexOf(alley), 1);
        stairs(blocks, rand, x + 1.7, k);
        x += 3.4;
        lastGap = true;
        continue;
      }
      const narrow = rand() < 0.35;
      const w = narrow ? 5 + rand() * 1.8 : 6.8 + rand() * 4.2;
      const cx = x + w / 2;
      const pitch = rowPitch(cx);
      const inSquare = cx + w / 2 > SQUARE.x0 - 1 && cx - w / 2 < SQUARE.x1 + 1 && k === SQUARE.k0;
      const inChurch = cx + w / 2 > CHURCH.x0 - 1 && cx - w / 2 < CHURCH.x1 + 1 && k >= CHURCH.k0 && k < CHURCH.k1;
      if (inSquare || inChurch) { x += 2; lastGap = true; continue; }
      // the town frays out toward its edges
      const out = smoothstep(70, 108, cx) * 0.4 + smoothstep(-118, -148, cx) * 0.3 + smoothstep(7, 12.5, k) * 0.62;
      if (k > 0 && rand() < 0.035 + out) {
        const gx = cx, gz = rowZ(cx, k + 0.55);
        const m = blocks.at(gx, gz), gy = rowLevel(cx, k);
        if (rand() < 0.75) gardenTree(m, rand, gx, gy, gz, 1 + rand() * 0.8);
        if (rand() < 0.5 * detail) leaves(m, rand, gx + 1.5, gy + 0.4, gz + 1, 1.4, 0.6, 1.2, 40, 0.5, rand() < 0.4 ? pick(rand, BLOOMS) : GREEN);
        x += w * (0.7 + rand() * 0.5);
        lastGap = true;
        continue;
      }
      const d = pitch * (1 - STREET) - 0.5 - rand() * 0.5;
      const z = rowZ(cx, k) - pitch * STREET - d / 2 - rand() * 0.45;
      const square = k === SQUARE.k1 - 1 && cx > SQUARE.x0 - 6 && cx < SQUARE.x1 + 6;
      // the film flies down the street behind these: they stay low, so the sky over it is open
      const low = k === 3 && cx > 38 && cx < 84;
      const tall = low ? 2 + ((rand() * 2) | 0) : square ? 4 + ((rand() * 2.4) | 0) : k === 0 ? 4 + ((rand() * 2.5) | 0) : k < 8 ? 3 + ((rand() * 3.2) | 0) : 2 + ((rand() * 2.3) | 0);
      // steps in level where the street climbs sideways
      const y = square ? SQUARE.level : rowLevel(cx, k);
      const next = x + w + (rand() < 0.86 - out ? 0.04 : 0.9 + rand() * 2);
      const gapRight = next - x - w > 0.5 || next >= end;
      const top = house(blocks.at(cx, z), rand, {
        x: cx, y, z, rot: rowTilt(cx, k + 0.5) + (rand() - 0.5) * 0.05, w, d, floors: tall,
        wall: tone(pick(rand, WALLS), (0.82 + rand() * 0.26) * (low ? 0.74 : 1)), roof: pick(rand, ROOFS),
        bury: square ? 4 : 2, sides: [low || !lastGap, low || !gapRight], shop: k === 0 || square || rand() < 0.25, detail, spots,
        style: low ? 'hip' : undefined, quiet: filmDistance(cx, y + tall * 3.1 + 3, z) < 17, rich: filmDistance(cx, y + tall * 2, z) < 22,
      });
      take(cx, z, Math.max(w, d) * 0.6);
      roofs.push({ x: cx, y: y + top, z, w, d });
      lastGap = gapRight;
      x = next;
    }
    street(blocks, rand, k, west + 1, end, detail);
    streets.push({ k, x0: west + 3, x1: end });
  }

  church(put(-46, rowZ(-46, 5), 22), rand);
  square(blocks, rand, detail);
  quay(blocks, rand, detail);
  breakwater(blocks, rand);
  buildLighthouse(blocks.at(LIGHTHOUSE.x, LIGHTHOUSE.z), rand);
  headland(blocks, rand, take, detail);
  fallenRocks(blocks, rng(771), detail);
  const beach = seafront(blocks, rand, take, detail);

  /** Keeps wild plants out of buildings, streets and the quay. */
  const blocked = (x, z) => {
    const k = (21 - z) / rowPitch(x);
    if (x > -150 && x < 108 && k < 11.5 && k > -3 && !(k > MISTY.k + 0.2 && x < MISTY.x - 3 + (k - MISTY.k) * 9)) return true;
    return taken.some(([a, b, r]) => (x - a) ** 2 + (z - b) ** 2 < r * r);
  };
  return { blocked, streets, roofs, spots, beach, taken };
}

/** Paving along the front of a row, the wall that holds it up on the sea side, and what stands on it. */
function street(blocks, rand, k, x0, x1, detail) {
  if (k === 0) return;
  const STEP = 3.6;
  for (let x = x0; x < x1; x += STEP) {
    const a = x, b = Math.min(x + STEP, x1), c = (a + b) / 2;
    const skipSquare = c > SQUARE.x0 && c < SQUARE.x1 && (k === SQUARE.k0 || k === SQUARE.k0 + 1);
    const ya = rowLevel(a, k + 0.1), yb = rowLevel(b, k + 0.1), y = rowLevel(c, k + 0.1);
    const za = rowZ(a, k), zb = rowZ(b, k);
    const m = blocks.at(c, (za + zb) / 2);
    m.setWear(0.6, 3);
    if (!skipSquare && !(c > CHURCH.x0 && c < CHURCH.x1 && k === CHURCH.k0 + 1)) {
      const wa = rowPitch(a) * (STREET + 0.06), wb = rowPitch(b) * (STREET + 0.06);
      m.face([[a, ya + 0.1, za], [b, yb + 0.1, zb], [b, yb + 0.1, zb - wb], [a, ya + 0.1, za - wa]], tone(PAVE, 0.75 + rand() * 0.3), MAT.cobble);
      // gutter down the middle
      m.face([[a, ya + 0.115, za - wa * 0.45], [b, yb + 0.115, zb - wb * 0.45], [b, yb + 0.115, zb - wb * 0.45 - 0.35], [a, ya + 0.115, za - wa * 0.45 - 0.35]], tone(STONE, 0.55), MAT.stone);
    }
    // the wall down to the row below, with a parapet
    if (!(c > SQUARE.x0 && c < SQUARE.x1 && k === SQUARE.k0 + 1) && !(c > CHURCH.x0 && c < CHURCH.x1 && k === CHURCH.k0 + 1)) {
      const low = rowLevel(c, k - 0.5) - 1;
      m.push([c, 0, (za + zb) / 2 + 0.1], -Math.atan2(zb - za, b - a));
      m.box(0, low, 0, Math.hypot(b - a, zb - za) + 0.1, y + 0.95 - low, 0.5, tone(STONE, 0.7 + rand() * 0.4), MAT.stone);
      if (rand() < 0.12 * detail) leaves(m, rand, 0, y + 0.6, 0.3, 1.5, 0.7, 0.4, 34, 0.45, rand() < 0.6 ? BLOOMS[0] : GREEN);
      m.pop();
    }
    if (detail > 0.5) {
      if (rand() < 0.1) lampPost(m, c, y + 0.1, za - 0.5);
      if (rand() < 0.22) pot(m, rand, c, y + 0.1, za - 0.55, 1 + rand() * 0.7);
      // washing hung right across the street, house to house
      if (rand() < 0.2 && k < 10) {
        const h = y + 5.2 + rand() * 4.5, p = rowPitch(c);
        if (filmDistance(c, h, za - p * STREET * 0.5) > 9) laundry(m, rand, [c, h, za + 0.2], [c + (rand() - 0.5) * 2, h, za - p * STREET - 0.3]);
      }
    }
  }
}

/** A flight of stone steps from one street up to the next, between two houses. */
function stairs(blocks, rand, x, k) {
  const pitch = rowPitch(x), y0 = rowLevel(x, k) + 0.1, y1 = rowLevel(x, k + 1.1) + 0.1;
  const z0 = rowZ(x, k) - pitch * STREET, z1 = rowZ(x, k + 1);
  const n = Math.max(6, Math.round((y1 - y0) / 0.27));
  const m = blocks.at(x, (z0 + z1) / 2);
  m.setWear(0.7, 3);
  for (let i = 0; i < n; i++) {
    const a = lerp(z0, z1 - 0.2, i / n), b = lerp(z0, z1 - 0.2, (i + 1) / n), y = lerp(y0, y1, (i + 1) / n);
    const c = tone(PAVE, 0.8 + rand() * 0.4);
    m.plate(x, y - 0.35, a, 3.1, 0.35, tone(c, 0.8), MAT.stone);
    m.face([[x - 1.55, y, a], [x + 1.55, y, a], [x + 1.55, y, b], [x - 1.55, y, b]], c, MAT.stone);
  }
  m.rod([x, y0 + 0.9, z0], [x, y1 + 0.9, z1], 0.06, [0.04, 0.04, 0.04], MAT.metal);
  for (let i = 0; i <= n; i += 4) m.rod([x, lerp(y0, y1, i / n), lerp(z0, z1, i / n)], [x, lerp(y0, y1, i / n) + 0.9, lerp(z0, z1, i / n)], 0.05, [0.04, 0.04, 0.04], MAT.metal);
  for (let i = 2; i < n; i += 5) if (rand() < 0.5) pot(m, rand, x + (rand() < 0.5 ? -1.25 : 1.25), lerp(y0, y1, i / n), lerp(z0, z1, i / n), 0.9);
}

export const TOWER = { x: -37, z: 0, y: 0, top: 0 };

/** Church with a tiled dome, and the bell tower that stands over the town. */
function church(m, rand) {
  const x = -49, k = 4.95, z = rowZ(x, k), rot = rowTilt(x, 5), y = CHURCH.level;
  const cream = [0.66, 0.53, 0.35], trim = [0.62, 0.55, 0.43], roof = [0.42, 0.17, 0.08];
  m.push([x, y, z], rot);
  m.setWear(0.5, 15);
  const W = 13, D = 19, H = 13;
  m.box(0, -4, 0, W, H + 4, D, cream, MAT.plaster, { top: false });
  for (const s of [-1, 1]) m.box(s * (W / 2 + 2), -4, -1.5, 4, 11.5, D - 4, cream, MAT.plaster);
  for (const s of [-1, 1]) m.face(s > 0 ? [[W / 2, 9.6, 7], [W / 2 + 4.4, 7.4, 7], [W / 2 + 4.4, 7.4, -10.4], [W / 2, 9.6, -10.4]].reverse() : [[-W / 2, 9.6, 7], [-W / 2 - 4.4, 7.4, 7], [-W / 2 - 4.4, 7.4, -10.4], [-W / 2, 9.6, -10.4]], roof, MAT.tile);
  const ridge = H + 3.6, e = W / 2 + 0.5, f = D / 2 + 0.1;
  m.face([[e, H - 0.1, f], [e, H - 0.1, -f], [0, ridge, -f], [0, ridge, f]], roof, MAT.tile);
  m.face([[-e, H - 0.1, -f], [-e, H - 0.1, f], [0, ridge, f], [0, ridge, -f]], roof, MAT.tile);
  // the front: pilasters, a pediment, a round window over the door
  const fz = D / 2;
  m.face([[-W / 2, H, fz], [W / 2, H, fz], [0, ridge + 0.5, fz]], cream, MAT.plaster);
  m.face([[W / 2, H, -fz], [-W / 2, H, -fz], [0, ridge, -fz]], cream, MAT.plaster);
  for (const px of [-5.9, -3.3, 3.3, 5.9]) {
    m.slab(px, 0, fz + 0.12, 0.95, H - 0.6, 0.3, trim, MAT.stone);
    m.slab(px, H - 0.9, fz + 0.16, 1.3, 0.5, 0.42, trim, MAT.stone, true);
  }
  m.slab(0, H - 0.35, fz + 0.2, W + 0.9, 0.6, 0.6, trim, MAT.stone, true);
  for (const s of [-1, 1]) m.rod([s * (W / 2 + 0.3), H + 0.3, fz + 0.15], [0, ridge + 0.75, fz + 0.15], 0.45, trim, MAT.stone);
  m.slab(0, 0, fz + 0.1, 3.6, 5.2, 0.4, trim, MAT.stone);
  m.plate(0, 0, fz + 0.32, 2.4, 4.4, [0.09, 0.05, 0.025], MAT.wood);
  const ring = 18;
  for (let i = 0; i < ring; i++) {
    const a = (i / ring) * 6.2832, b = ((i + 1) / ring) * 6.2832, q = (t, r) => [Math.cos(t) * r, 9 + Math.sin(t) * r, fz + 0.14];
    m.face([q(a, 1.35), q(a, 1.75), q(b, 1.75), q(b, 1.35)], trim, MAT.stone);
    m.face([q(a, 0), q(a, 1.35), q(b, 1.35)], [0.03, 0.035, 0.05], MAT.glass);
  }
  for (let i = 0; i < 5; i++) m.box(0, -0.2 - i * 0.02, fz + 0.9 + i * 0.35, 8 - i * 0.2 + i * 0.5, 0.75 - i * 0.14, 0.4, tone(PAVE, 1.1), MAT.stone);
  // dome on a drum
  const dz = -4.2;
  m.lathe(0, dz, [[4.6, H - 1], [4.6, H + 4.6], [5, H + 4.7], [5, H + 5.1]], 24, cream, MAT.plaster);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.2832 + 0.39;
    m.push([Math.sin(a) * 4.62, H + 1.6, dz + Math.cos(a) * 4.62], a);
    m.slab(0, -0.2, 0.02, 1.5, 2.6, 0.12, trim, MAT.stone);
    m.plate(0, 0, 0.1, 1.0, 2.1, [0.03, 0.035, 0.045], MAT.cloth);
    m.pop();
  }
  const dome = [];
  for (let i = 0; i <= 10; i++) { const a = (i / 10) * 1.5; dome.push([4.85 * Math.cos(a), H + 5.1 + 5.2 * Math.sin(a)]); }
  m.lathe(0, dz, dome, 24, (i) => (i % 3 === 1 ? [0.5, 0.36, 0.09] : [0.1, 0.2, 0.13]), MAT.paint);
  m.lathe(0, dz, [[0.9, H + 10.1], [0.9, H + 11.8], [1.1, H + 11.9], [0.05, H + 13.1]], 10, trim, MAT.stone);
  m.rod([0, H + 13, dz], [0, H + 15, dz], 0.12, [0.4, 0.3, 0.1], MAT.metal);
  m.rod([-0.5, H + 14.3, dz], [0.5, H + 14.3, dz], 0.12, [0.4, 0.3, 0.1], MAT.metal);
  m.pop();

  // ---------- the bell tower
  const tx = -36.5, tz = rowZ(tx, 4.62), S = 5.6, T = 25;
  Object.assign(TOWER, { x: tx, z: tz, y, top: y + 37 });
  m.push([tx, y, tz], rot);
  m.setWear(0.55, T);
  m.box(0, -5, 0, S, T + 5, S, cream, MAT.plaster);
  for (const h of [0, 8, 16, T - 0.5]) m.box(0, h, 0, S + 0.55, 0.5, S + 0.55, trim, MAT.stone, { bottom: true });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(sx * (S / 2 - 0.3), -4, sz * (S / 2 - 0.3), 0.85, T + 4, 0.85, trim, MAT.stone);
  for (let s = 0; s < 4; s++) {
    m.push([0, 0, 0], (s * Math.PI) / 2);
    m.plate(0, 10.6, S / 2 + 0.03, 0.8, 2.2, [0.025, 0.022, 0.02], MAT.cloth);
    m.plate(0, 3.2, S / 2 + 0.03, 0.7, 1.8, [0.025, 0.022, 0.02], MAT.cloth);
    // clock
    m.push([0, 20.4, S / 2 + 0.05]);
    const disc = (r, zz, c, mat) => { for (let i = 0; i < 20; i++) { const a = (i / 20) * 6.2832, b = ((i + 1) / 20) * 6.2832; m.face([[0, 0, zz], [Math.cos(a) * r, Math.sin(a) * r, zz], [Math.cos(b) * r, Math.sin(b) * r, zz]], c, mat); } };
    disc(1.5, 0.02, trim, MAT.stone);
    disc(1.25, 0.05, [0.66, 0.62, 0.52], MAT.paint);
    m.rod([0, 0, 0.1], [0.12, 0.95, 0.1], 0.09, [0.03, 0.03, 0.03], MAT.metal);
    m.rod([0, 0, 0.1], [-0.55, 0.35, 0.1], 0.11, [0.03, 0.03, 0.03], MAT.metal);
    m.pop();
    // open belfry: two arches a side
    for (const px of [-S / 2 + 0.45, 0, S / 2 - 0.45]) m.box(px, T, S / 2 - 0.45, px === 0 ? 0.6 : 0.9, 4.6, 0.9, cream, MAT.plaster);
    m.box(0, T + 3.9, S / 2 - 0.45, S, 1.3, 0.88, cream, MAT.plaster, { bottom: true });
    m.slab(0, T, S / 2 - 0.1, S - 1, 0.95, 0.16, trim, MAT.stone);
    m.pop();
  }
  for (const bx of [-1.1, 1.1]) m.lathe(bx, 0, [[0.95, T + 1.7], [0.78, T + 2.0], [0.55, T + 2.9], [0.2, T + 3.2], [0.02, T + 3.2]], 14, [0.16, 0.11, 0.05], MAT.metal);
  m.rod([-2, T + 3.3, 0], [2, T + 3.3, 0], 0.22, [0.15, 0.09, 0.05], MAT.wood);
  m.box(0, T + 5.2, 0, S + 0.7, 0.55, S + 0.7, trim, MAT.stone, { bottom: true });
  m.lathe(0, 0, [[2.9, T + 5.7], [2.7, T + 7.6], [2.9, T + 7.8]], 8, cream, MAT.plaster);
  m.lathe(0, 0, [[3.0, T + 7.8], [2.5, T + 9.2], [1.3, T + 10.8], [0.3, T + 12], [0.05, T + 12.3]], 8, roof, MAT.tile);
  m.lathe(0, 0, [[0.05, T + 12.15], [0.2, T + 12.35], [0.2, T + 12.5], [0.04, T + 12.7]], 8, [0.35, 0.27, 0.1], MAT.metal);
  m.rod([0, T + 12.1, 0], [0, T + 14.2, 0], 0.1, [0.35, 0.27, 0.1], MAT.metal);
  m.rod([-0.2, T + 13.5, -0.5], [0.2, T + 13.5, 0.5], 0.1, [0.35, 0.27, 0.1], MAT.metal);
  m.pop();
  m.setWear(0.3, 8);
}

function square(blocks, rand, detail) {
  const { x0, x1, k0, level } = SQUARE;
  const N = 12;
  for (let i = 0; i < N; i++) {
    const a = lerp(x0 - 1, x1 + 1, i / N), b = lerp(x0 - 1, x1 + 1, (i + 1) / N);
    const m = blocks.at((a + b) / 2, rowZ(13, 2.6));
    m.setWear(0.4, 2);
    for (let j = 0; j < 5; j++) {
      const p = lerp(k0 + 0.02, k0 + 1.34, j / 5), q = lerp(k0 + 0.02, k0 + 1.34, (j + 1) / 5);
      // pale and dark bands laid across the square
      m.face([[a, level + 0.12, rowZ(a, p)], [b, level + 0.12, rowZ(b, p)], [b, level + 0.12, rowZ(b, q)], [a, level + 0.12, rowZ(a, q)]], tone(PAVE, (j + i) % 3 === 0 ? 0.78 : 1.15), MAT.cobble);
    }
  }
  const cx = 13, cz = rowZ(13, 2.62), m = blocks.at(cx, cz), y = level + 0.12;
  // fountain in the middle
  m.lathe(cx, cz, [[3.3, y], [3.3, y + 0.35], [2.9, y + 0.36], [2.9, y + 0.8], [2.55, y + 0.82], [2.5, y + 0.45]], 16, STONE, MAT.stone);
  m.lathe(cx, cz, [[2.5, y + 0.6], [0.01, y + 0.6]], 16, [0.05, 0.12, 0.13], MAT.glass);
  m.lathe(cx, cz, [[0.45, y + 0.4], [0.3, y + 1.9], [1.2, y + 2.2], [1.25, y + 2.35], [0.2, y + 2.3], [0.16, y + 3.2], [0.35, y + 3.5], [0.02, y + 3.8]], 12, tone(STONE, 1.2), MAT.stone);
  for (let i = 0; i < 9; i++) stall(blocks.at(x0 + 4 + i * 4.6, rowZ(x0 + 4 + i * 4.6, 2.28)), rand, x0 + 4 + i * 4.6, y, rowZ(x0 + 4 + i * 4.6, 2.24) + (rand() - 0.5));
  for (let i = 0; i < 8; i++) {
    const x = x0 + 3 + i * 5.4 + rand();
    cafe(blocks.at(x, rowZ(x, 3.1)), rand, x, y, rowZ(x, 3.06) + (rand() - 0.5));
  }
  for (const [x, k] of [[x0 + 2, 2.5], [x1 - 2, 2.5], [4, 2.95], [23, 2.95]]) gardenTree(blocks.at(x, rowZ(x, k)), rand, x, y, rowZ(x, k), 1.9);
  if (detail > 0.5) {
    for (let i = 0; i < 6; i++) {
      const x = x0 + 3 + i * 7.6;
      bunting(blocks.at(x, cz), rand, [x, y + 7.5, rowZ(x, 2.02)], [x + 5, y + 8.5, rowZ(x + 5, 3.3)]);
    }
    for (let x = x0 + 1; x < x1; x += 9) lampPost(blocks.at(x, cz), x, y, rowZ(x, 2.06));
  }
}

function quay(blocks, rand, detail) {
  for (let x = -164; x < 96; x += 6) {
    const z = 36, m = blocks.at(x + 3, z);
    m.push([x + 3, 0, z]);
    m.setWear(0.8, 2);
    m.box(0, -5, -2.2, 6.06, QUAY + 5 + (rand() - 0.5) * 0.06, 4.6, tone(STONE, 0.85 + rand() * 0.3), MAT.stone);
    for (let k = -2.45; k < 3; k += 1.2) m.box(k, QUAY - 0.06, -0.3, 1.15, 0.28 + rand() * 0.06, 0.62, tone(STONE, 0.95 + rand() * 0.4), MAT.stone);
    m.face([[-3, QUAY + 0.06, -4], [3, QUAY + 0.06, -4], [3, QUAY + 0.06, -24], [-3, QUAY + 0.06, -24]], tone(PAVE, 0.85 + rand() * 0.2), MAT.cobble);
    const g = QUAY + 0.06;
    if (rand() < 0.8) m.lathe(rand() * 3 - 1.5, -0.8, [[0.2, g], [0.15, g + 0.4], [0.25, g + 0.52], [0.01, g + 0.58]], 8, [0.05, 0.045, 0.04], MAT.metal);
    for (let slot = 0; slot < (detail > 0.5 ? 3 : 1); slot++) {
      const ix = -2.2 + slot * 2.2 + (rand() - 0.5) * 0.9, edge = -2 - rand() * 1.4;
      const what = rand();
      if (what < 0.14) netHeap(m, rand, ix, g, edge);
      else if (what < 0.22) creels(m, rand, ix, g, edge);
      else if (what < 0.3) crates(m, rand, ix, g, edge - 0.5);
      else if (what < 0.36) { for (let i = 0; i < 3; i++) barrel(m, rand, ix + i * 0.7 - 0.7, g, -4.6 - rand()); }
      else if (what < 0.42) ropeCoil(m, rand, ix, g, edge + 0.4);
      else if (what < 0.66) cafe(m, rand, ix, g, -13.5 - rand() * 3);
      else if (what < 0.74) skiff(m, rand, ix, g, -5, (rand() - 0.5) * 0.6, true);
    }
    if (rand() < 0.5) lampPost(m, 0, g, -4.2);
    if (rand() < 0.4) gardenTree(m, rand, 1.4, g, -10.5, 1.5);
    m.pop();
  }
  // wooden jetties reaching out into the harbour
  for (const j of JETTIES) {
    const m = blocks.at(j.x, 60);
    m.setWear(0.7, 2);
    for (let z = 36; z < 36 + j.len; z += 2) {
      m.box(j.x, 0.95, z + 1, 2.4, 0.16, 1.96, tone([0.3, 0.22, 0.14], 0.8 + rand() * 0.4), MAT.wood);
      if (z % 6 === 0) for (const s of [-1, 1]) m.box(j.x + s * 1.15, -4, z, 0.28, 5.9, 0.28, [0.17, 0.12, 0.08], MAT.wood);
    }
  }
  blocks.at(0, 0).setWear(0.4, 8);
}
export const JETTIES = [{ x: -128, len: 44 }, { x: -84, len: 52 }, { x: -34, len: 46 }, { x: 22, len: 40 }];

/** Squared stone along the top, a skirt of tipped rubble, and the round foot of the lighthouse. */
function breakwater(blocks, rand) {
  const pts = BREAKWATER;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], len = Math.hypot(bx - ax, bz - az), rot = -Math.atan2(bz - az, bx - ax);
    const parts = Math.ceil(len / 6);
    for (let p = 0; p < parts; p++) {
      const f = (p + 0.5) / parts, cx = lerp(ax, bx, f), cz = lerp(az, bz, f), m = blocks.at(cx, cz);
      m.push([cx, 0, cz], rot);
      m.setWear(0.8, 3);
      m.box(0, -6, 0, len / parts + 0.9, 9.2 + (rand() - 0.5) * 0.07, 6.6, tone(STONE, 0.95 + rand() * 0.25), MAT.stone);
      // sea wall on the outer side
      m.box(0, 3.1, -2.6, len / parts + 0.9, 1.5, 1.0, tone(STONE, 1 + rand() * 0.2), MAT.stone);
      if (p % 3 === 1) lampPost(m, 0, 3.2, 2.6);
      for (let k = 0; k < 15; k++) {
        const s = 1.3 + rand() * 1.9, side = k % 4 === 0 ? 1 : -1;
        boulder(m, rand, (rand() - 0.5) * 7, side < 0 ? -1.2 + rand() * 1.9 : -0.35 + rand() * 0.7, side * (4 + rand() * (side < 0 ? 4.4 : 1.1)), s);
      }
      m.pop();
    }
  }
  const { x, z } = LIGHTHOUSE, m = blocks.at(x, z);
  m.setWear(0.7, 4);
  m.lathe(x, z, [[13.5, -6], [12.4, 3.1], [12.2, 3.1]], 26, tone(STONE, 1.05), MAT.stone);
  for (let k = 0; k < 26; k++) {
    const a = (k / 26) * 6.2832, b = ((k + 1) / 26) * 6.2832;
    m.face([[x, 3.1, z], [x + Math.cos(b) * 12.3, 3.1, z + Math.sin(b) * 12.3], [x + Math.cos(a) * 12.3, 3.1, z + Math.sin(a) * 12.3]], tone(STONE, 0.45), MAT.rock);
  }
  // its terrace is paved in worn blocks, row by row, inside a ring of kerb stones
  for (let gz = -11.4, row = 0; gz <= 11.4; gz += 1.24, row++) {
    for (let gx = -11.6 + (row % 2) * 0.9 + rand() * 0.3; gx <= 11.6;) {
      const w = 1.3 + rand() * 0.9, cx = gx + w / 2;
      if (Math.hypot(Math.abs(cx) + w * 0.3, Math.abs(gz) + 0.4) < 11.5) m.box(x + cx, 3.02, z + gz, w - 0.07, 0.24 + rand() * 0.05, 1.17, tone(STONE, 0.72 + rand() * 0.5), MAT.rock);
      gx += w;
    }
  }
  for (let k = 0; k < 44; k++) {
    const a = (k / 44) * 6.2832;
    m.push([x + Math.cos(a) * 11.95, 0, z + Math.sin(a) * 11.95], -a);
    m.box(0, 3.0, 0, 0.95, 0.42 + rand() * 0.05, 1.64, tone(STONE, 0.9 + rand() * 0.35), MAT.rock);
    m.pop();
  }
  for (let k = 0; k < 70; k++) {
    const a = rand() * 6.283, r = 14 + rand() * 4.6;
    boulder(m, rand, x + Math.cos(a) * r, -1.6 + rand() * 2.2, z + Math.sin(a) * r, 1.4 + rand() * 2);
  }
}

/** Points in the order that makes the face look away from the middle of its stone. */
function outward(q) {
  const [a, b, c] = q, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const out = (u[1] * v[2] - u[2] * v[1]) * a[0] + (u[2] * v[0] - u[0] * v[2]) * a[1] + (u[0] * v[1] - u[1] * v[0]) * a[2];
  return out < 0 ? q.reverse() : q;
}

/** A rough block of rock: corners knocked off, tipped whichever way it came to rest. */
function boulder(m, rand, x, y, z, s) {
  const sx = s * (0.8 + rand() * 0.5), sy = s * (0.6 + rand() * 0.35), sz = s * (0.75 + rand() * 0.5);
  const a = (rand() - 0.5) * 1.3, b = (rand() - 0.5) * 1.3, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
  const at = (p) => { const X = p[0] * ca - p[1] * sa, Y = p[0] * sa + p[1] * ca; return [X, Y * cb - p[2] * sb, Y * sb + p[2] * cb]; };
  const col = tone([0.33, 0.28, 0.21], 0.6 + rand() * 0.6);
  m.push([x, y, z], rand() * 6.28);
  // each corner of the box is cut to a triangle, by a different amount, and every face becomes an eight-sided one
  const cut = Array.from({ length: 8 }, () => [0, 1, 2].map(() => 0.16 + rand() * 0.34));
  const p = (i, axis) => at([0, 1, 2].map((k) => { const side = i >> k & 1 ? 0.5 : -0.5; return (side - (k === axis ? Math.sign(side) * cut[i][k] : 0)) * [sx, sy, sz][k]; }));
  for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3, v = (axis + 2) % 3;
    for (const side of [0, 1]) {
      const c = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => side << axis | i << u | j << v);
      const ring = [p(c[0], v), p(c[0], u), p(c[1], u), p(c[1], v), p(c[2], v), p(c[2], u), p(c[3], u), p(c[3], v)];
      for (const [i, j, k, l] of [[0, 1, 2, 3], [0, 3, 4, 7], [4, 5, 6, 7]]) m.face(outward([ring[i], ring[j], ring[k], ring[l]]), tone(col, 0.94 + rand() * 0.12), MAT.rock);
    }
  }
  for (let i = 0; i < 8; i++) {
    m.face(outward([p(i, 0), p(i, 1), p(i, 2)]), col, MAT.rock);
  }
  m.pop();
}

/** Houses along the top of the rocky point, strung out among the pines. */
function headland(blocks, rand, take, detail) {
  for (let i = 0; i < 30; i++) {
    const x = -292 + (i % 10) * 12.5 + rand() * 5, z = [92, 58, 74][(i / 10) | 0] + (rand() - 0.5) * 16 - smoothstep(-200, -170, x) * 30;
    if (inland(x, z) < 15 || here.some(([a, b]) => Math.hypot(a - x, b - z) < 10)) continue;
    // only where the ground is level enough to carry a house
    const y = groundHeight(x, z);
    if ([[6, 0], [-6, 0], [0, 6], [0, -6], [5, 5], [-5, 5]].some(([a, b]) => Math.abs(groundHeight(x + a, z + b) - y) > 2.6)) continue;
    here.push([x, z]);
    house(blocks.at(x, z), rand, {
      x, y: y - 0.4, z, rot: (rand() - 0.5) * 0.7, w: 8 + rand() * 4, d: 7.5 + rand() * 2, floors: 2 + ((rand() * 2) | 0),
      wall: tone(pick(rand, WALLS), 0.95), roof: pick(rand, ROOFS), detail: detail * 0.5, deep: 8,
    });
    take(x, z, 9);
  }
}

/** What has come down from the cliffs: blocks of every size lying in the surf along the open coast. */
function fallenRocks(blocks, rand, detail) {
  for (const [x0, x1] of [[-345, -146], [352, 470]]) {
    for (let x = x0; x < x1;) {
      const s = (shoreZ(x + 1) - shoreZ(x - 1)) / 2, n = Math.sqrt(1 + s * s), z = shoreZ(x);
      x += (1.6 + rand() * 2.2) / n / Math.max(detail, 0.5);
      // nothing where the quay begins
      if (x > -153 && x < 0) continue;
      const bite = cove(x, z);
      for (let k = 0; k < 3; k++) {
        const size = 1 + Math.pow(rand(), 2.6) * 5.2, off = -bite + (rand() - 0.4) * 6.5;
        boulder(blocks.at(x, z), rand, x - (s / n) * off + (rand() - 0.5) * 2, -0.5 - size * 0.12 + rand() * 0.9, z + off / n, size);
      }
    }
  }
}

/** The beach: ranks of umbrellas, a promenade with palms and hotels behind it, villas on the slope above. */
function seafront(blocks, rand, take, detail) {
  const COLORS = [[[0.6, 0.06, 0.035], [0.68, 0.63, 0.52]], [[0.05, 0.2, 0.4], [0.68, 0.63, 0.52]], [[0.7, 0.45, 0.06], [0.7, 0.45, 0.06]], [[0.06, 0.28, 0.22], [0.68, 0.63, 0.52]]];
  const umbrellas = [];
  let club = 0;
  for (let x = 126; x < 312; x += 34, club++) {
    const colors = COLORS[club % COLORS.length];
    for (let row = 0; row < 5; row++) {
      for (let i = 0; i < 8; i++) {
        const ux = x + i * 3.4 + (rand() - 0.5) * 0.35;
        const slope = (shoreZ(ux + 3) - shoreZ(ux - 3)) / 6, d = 9.5 + row * 3.9 + (rand() - 0.5) * 0.3;
        const uz = shoreZ(ux) - d * Math.sqrt(1 + slope * slope);
        if (rand() < 0.06) continue;
        umbrellas.push([ux, groundHeight(ux, uz), uz, rand() * 6.28, colors]);
      }
    }
  }
  for (const [x, y, z, a, [c1, c2]] of umbrellas) {
    const m = blocks.at(x, z);
    m.setWear(0.2, 2);
    m.rod([x, y - 0.2, z], [x, y + 2.25, z], 0.06, [0.6, 0.58, 0.5], MAT.paint);
    const r = 1.3, n = 8;
    for (let i = 0; i < n; i++) {
      const p = a + (i / n) * 6.2832, q = a + ((i + 1) / n) * 6.2832;
      m.face([[x + Math.cos(q) * r, y + 1.95, z + Math.sin(q) * r], [x + Math.cos(p) * r, y + 1.95, z + Math.sin(p) * r], [x, y + 2.45, z]], i % 2 ? c1 : c2, MAT.cloth);
    }
    for (const s of [-0.85, 0.85]) {
      m.push([x + s, y + 0.02, z + 0.3], 0.04 * s);
      m.box(0, 0.22, 0.2, 0.62, 0.1, 1.35, [0.62, 0.58, 0.48], MAT.cloth);
      m.face([[-0.31, 0.32, -0.46], [0.31, 0.32, -0.46], [0.31, 0.78, -0.95], [-0.31, 0.78, -0.95]], c2, MAT.cloth);
      m.pop();
    }
  }
  // promenade wall, paving and palms
  for (let x = 104; x < 338; x += 5) {
    const at = (q, d) => { const s = (shoreZ(q + 3) - shoreZ(q - 3)) / 6; return shoreZ(q) - d * Math.sqrt(1 + s * s); };
    const za = at(x, 34), zb = at(x + 5, 34), m = blocks.at(x + 2.5, (za + zb) / 2), y = QUAY + 1.45;
    m.setWear(0.5, 4);
    m.push([x + 2.5, 0, (za + zb) / 2], -Math.atan2(zb - za, 5));
    const len = Math.hypot(5, zb - za) + 0.15;
    m.box(0, -1, 0, len, y + 1.85, 0.6, tone(STONE, 1 + rand() * 0.2), MAT.stone);
    m.face([[-len / 2, y + 0.25, -0.3], [len / 2, y + 0.25, -0.3], [len / 2, y + 0.25, -10], [-len / 2, y + 0.25, -10]], tone(PAVE, 1 + rand() * 0.1), MAT.cobble);
    if ((x / 5) % 3 < 1 && detail > 0.5) lampPost(m, 0, y + 0.25, -1.2);
    m.pop();
  }
  for (let x = 112; x < 330; x += 13.5 + rand() * 6) {
    const s = (shoreZ(x + 3) - shoreZ(x - 3)) / 6, n = Math.sqrt(1 + s * s), z = shoreZ(x) - 54 * n;
    if (rand() < 0.14) continue;
    const y = groundHeight(x, z + 5);
    house(blocks.at(x, z), rand, {
      x, y: y - 0.3, z, rot: -Math.atan(s), w: 10 + rand() * 5, d: 9 + rand() * 2, floors: 3 + ((rand() * 3) | 0),
      wall: tone(pick(rand, WALLS), 1), roof: pick(rand, ROOFS), detail, shop: rand() < 0.5, rich: true,
    });
    take(x, z, 11);
  }
  // villas scattered up the hillside, thinner the higher they go
  let placed = 0;
  for (let tries = 0; tries < 2600 && placed < 50; tries++) {
    const x = 112 + rand() * 250, d = 76 + Math.pow(rand(), 1.5) * 220;
    const s = (shoreZ(x + 3) - shoreZ(x - 3)) / 6, z = shoreZ(x) - d * Math.sqrt(1 + Math.min(1, s * s));
    if (fbm2(x * 0.02, z * 0.02, 2) < 0.44 || taken(x, z)) continue;
    const y = groundHeight(x, z + 4);
    if ([[7, 0], [-7, 0], [0, 6], [0, -6], [6, 6], [-6, 6]].some(([a, b]) => Math.abs(groundHeight(x + a, z + b) - y) > 3.4)) continue;
    house(blocks.at(x, z), rand, {
      x, y: y - 0.3, z, rot: -Math.atan(s) + (rand() - 0.5) * 0.6, w: 8 + rand() * 6, d: 7.5 + rand() * 2.5, floors: 2 + ((rand() * 2) | 0),
      wall: tone(pick(rand, WALLS), 1), roof: pick(rand, ROOFS), detail: detail * 0.4, bury: 1, deep: 10,
    });
    take(x, z, 10);
    here.push([x, z]);
    placed++;
  }
  return { umbrellas: umbrellas.map(([x, y, z]) => [x, y, z]) };
}
const here = [];
const taken = (x, z) => here.some(([a, b]) => (a - x) ** 2 + (b - z) ** 2 < 420);
