// The shape of the land, as plain functions: where the shore runs, how high the ground is, what is paved.
// Metres. x east, z south (to the sea), y up. The quay is near z = 36, the beach to the east, a rocky headland west.
import { smoothstep, lerp, clamp, fbm2, noise2 } from '../core/math.js';

export const QUAY = 2.6;
export const LIGHTHOUSE = { x: 31, z: 152 };
/** Centre line of the breakwater, from the east end of the quay out to the lighthouse. */
export const BREAKWATER = [[96, 34], [106, 62], [104, 92], [88, 120], [62, 141], [31, 152]];

// ---------- the town's terraces: rows of houses step up the hill, each with a street along its sea side
/** Ground level of each row, quay first. */
export const LEVELS = [2.6, 6.2, 11.8, 17.8, 24.0, 30.4, 36.8, 43.2, 49.6, 56.0, 62.0, 67.6, 73.0, 78.0];
export const ROWS = 12;
/** Share of each row's depth that is street; the houses stand on the rest. */
export const STREET = 0.3;
const bend = (x) => 13 * Math.sin(x / 59 + 0.9) + 6 * Math.sin(x / 26 + 2.1);
/** Depth of a row at this x: they crowd together and open out along the slope. */
export const rowPitch = (x) => 14.6 - 0.13 * bend(x);
export const rowZ = (x, k) => 21 - k * rowPitch(x);
export const rowAt = (x, z) => (21 - z) / rowPitch(x);
export const rowTilt = (x, k) => -Math.atan((rowZ(x + 1, k) - rowZ(x - 1, k)) / 2);
/** Open places: the market square, and the terrace the church stands on. In x and rows. */
export const SQUARE = { x0: -10, x1: 36, k0: 2, k1: 4, level: LEVELS[2] };
export const CHURCH = { x0: -62, x1: -30, k0: 4, k1: 6, level: LEVELS[4] };
const inPlace = (p, x, k) => x > p.x0 && x < p.x1 && k >= p.k0 && k < p.k1;
export function rowLevel(x, k) {
  if (k < 0) return QUAY;
  for (const p of [SQUARE, CHURCH]) if (inPlace(p, x, k)) return p.level;
  const i = Math.min(LEVELS.length - 1, Math.floor(k));
  return LEVELS[i] + (i > 1 ? 0.7 * Math.sin(x / 31 + i * 1.7) : 0);
}
/** How much of this spot belongs to the terraced town, 0..1. */
export const townness = (x, z) => {
  const k = rowAt(x, z);
  return smoothstep(-159, -148, x) * (1 - smoothstep(106, 124, x)) * (1 - smoothstep(12.3, 13.4, k));
};

const bump = (x, a, b, c, d) => smoothstep(a, b, x) * (1 - smoothstep(c, d, x));

/** z of the waterline at this x. */
export function shoreZ(x) {
  let z = 36;
  z += 124 * bump(x, -322, -262, -212, -158);
  z += 92 * Math.pow(smoothstep(92, 345, x), 1.15);
  if (x < -320) z -= 50 * smoothstep(-320, -420, x);
  // capes one behind the other down the coast, each paler than the last
  z += 250 * bump(x, -900, -760, -700, -600) + 420 * bump(x, -2100, -1800, -1650, -1400) + 800 * bump(x, -4600, -3900, -3600, -3000);
  z += 190 * bump(x, 430, 560, 660, 860) + 520 * bump(x, 1300, 1700, 2000, 2500);
  if (x < -160 || x > 96) {
    const w = smoothstep(-160, -200, x) + smoothstep(330, 420, x);
    z += (fbm2(x * 0.021 + 3.1, 0.7, 4) - 0.5) * 46 * Math.min(1, w) + (noise2(x * 0.11, 5.2) - 0.5) * 7 * Math.min(1, w);
  }
  return z;
}

/** Roughly how far inland (positive) or out to sea (negative). */
export function inland(x, z) {
  const e = 4;
  const z0 = shoreZ(x), slope = (shoreZ(x + e) - shoreZ(x - e)) / (2 * e);
  return (z0 - z) / Math.sqrt(1 + Math.min(slope * slope, 9));
}

const beachness = (x) => smoothstep(100, 116, x) * (1 - smoothstep(322, 372, x));
export const isBeach = (x, z) => beachness(x) > 0.5 && inland(x, z) < 34;

/** 0 in the town, 1 on open hillside. */
export function wildness(x, z) {
  const d = inland(x, z);
  const west = smoothstep(-140, -166, x), east = smoothstep(104, 138, x);
  const k = rowAt(x, z);
  const top = 10.6 - 2.8 * (1 - smoothstep(-64, -46, x)), up = smoothstep(top, top + 2.4, k + (fbm2(x * 0.03, z * 0.03, 3) - 0.5) * 5);
  return d < 0 ? 0 : clamp(Math.max(west, east, up));
}

/** Metres the sea has bitten into the cliffs here: narrow gullies between buttresses. */
export function cove(x, z) {
  const rib = Math.abs(fbm2(x * 0.024 + 21, z * 0.024 + 8, 3) * 2 - 1);
  return 13 * (1 - smoothstep(0.02, 0.24, rib)) + 5 * (1 - smoothstep(0.05, 0.3, Math.abs(noise2(x * 0.085 + 4, z * 0.085) * 2 - 1)));
}
export const rockCoast = (x) => clamp(smoothstep(-150, -176, x) + smoothstep(345, 400, x));

export function groundHeight(x, z) {
  const d = inland(x, z);
  const beach = beachness(x);
  const head = bump(x, -330, -268, -196, -150);
  const town = 1 - smoothstep(-146, -168, x) - 0;
  const rocky = clamp(smoothstep(-150, -176, x) + smoothstep(345, 400, x));

  // under water: a shelf that falls away
  if (d < 0) {
    const sandy = -0.055 * -d - 0.3;
    const quay = -3.4 - Math.max(0, -d - 10) * 0.05;
    const rock = -Math.min(34, 0.9 + -d * 0.5) + (fbm2(x * 0.09, z * 0.09, 3) - 0.5) * 2.4;
    let y = lerp(quay, sandy, beach);
    y = lerp(y, rock, rocky);
    return Math.max(y, -40 - 0 * town);
  }

  // the hill behind the harbour: a strip of quay, then up
  const warp = (fbm2(x * 0.011 + 7, z * 0.011 + 2, 4) - 0.5);
  const ramp = Math.max(0, d - 17);
  let y = QUAY + 0.43 * ramp * smoothstep(0, 26, ramp) - 0.0004 * Math.min(ramp, 240) ** 2 * 0.9;
  y += warp * 26 * smoothstep(60, 260, d);
  y += 62 * smoothstep(210, 700, d) * (0.75 + 0.9 * warp);
  // ridges and gullies on the mountain behind
  const far = smoothstep(420, 2300, d);
  if (far > 0) {
    const n = fbm2(x * 0.00095 + 1.3, z * 0.00095 + 8.1, 3) * 2 - 1, r = 1 - Math.sqrt(n * n + 0.006);
    const m = fbm2(x * 0.0031 + 4.4, z * 0.0031 + 2.7, 4) * 2 - 1, spur = 1 - Math.sqrt(m * m + 0.004);
    y += far * (46 + 235 * r * r + 62 * (spur - 0.6) + 26 * (fbm2(x * 0.011 + 8, z * 0.011 + 3, 3) - 0.5));
  }
  // beach: sand rising to a low promenade wall
  if (beach > 0) {
    const sand = d < 32 ? -0.15 + d * 0.085 : QUAY + 1.5 + Math.max(0, d - 34) * 0.3 * smoothstep(34, 70, d);
    const b = d < 32 ? sand : lerp(sand, y, smoothstep(40, 110, d));
    y = lerp(y, b, beach);
  }
  // headland and the open coast: cliffs
  const coastOpen = Math.max(head, rocky);
  if (coastOpen > 0) {
    const crag = (fbm2(x * 0.05 + 11, z * 0.05 + 4, 4) - 0.5);
    const top = lerp(17 + 13 * head, y + 9, smoothstep(26, 120, d)) + crag * 9;
    const bite = cove(x, z), in1 = d - bite;
    const edge = clamp(in1 / (9 + 7 * (crag + 0.5)));
    let cliff = top * (1 - (1 - edge) ** 2.2) + smoothstep(8, 60, in1) * 5 - bite * 0.35 * smoothstep(60, 12, d);
    // harder beds stand out as ledges, dipping along the coast
    const q = (cliff + x * 0.11 + z * 0.05 + (crag + 0.5) * 5) / 5.2, f = q - Math.floor(q);
    cliff += (smoothstep(0.3, 1, f) - f) * 5.2 * 0.7 * (1 - smoothstep(24, 46, d)) * edge;
    y = lerp(y, in1 < 0 ? Math.max(in1 * 0.3, -1.8) : Math.max(cliff, 0.2), coastOpen);
  }
  const tw = townness(x, z);
  if (tw > 0) {
    const k = rowAt(x, z), i = Math.floor(k), f = k - i;
    const here = rowLevel(x, k);
    const t = f > 0.95 ? lerp(here, rowLevel(x, i + 1.001), smoothstep(0.95, 1, f)) : here;
    y = lerp(y, t, tw);
  }
  // vineyard terraces on the slopes round the town
  const terr = wildness(x, z) * smoothstep(30, 60, d) * (1 - smoothstep(320, 520, d)) * (1 - head) * (1 - smoothstep(330, 420, Math.abs(x)));
  if (terr > 0.02) {
    const patch = smoothstep(0.47, 0.56, fbm2(x * 0.013 + 5, z * 0.013 + 1, 3));
    const step = 3.1, off = 2.2 * noise2(x * 0.02, z * 0.02), q = (y + off) / step, f = q - Math.floor(q);
    y = lerp(y, (Math.floor(q) + smoothstep(0.72, 1, f)) * step - off, terr * 0.85 * patch);
  }
  return y;
}

export function segmentDistance(px, pz, ax, az, bx, bz) {
  const ex = bx - ax, ez = bz - az;
  const t = clamp(((px - ax) * ex + (pz - az) * ez) / (ex * ex + ez * ez));
  return Math.hypot(px - ax - ex * t, pz - az - ez * t);
}

export function breakwaterDistance(x, z) {
  let d = 1e9;
  for (let i = 0; i < BREAKWATER.length - 1; i++) d = Math.min(d, segmentDistance(x, z, ...BREAKWATER[i], ...BREAKWATER[i + 1]));
  return d;
}

/** How open the water is to the waves: low inside the harbour. */
export function openness(x, z) {
  // inside = north-west of the breakwater's curve, east of the headland
  const inX = smoothstep(-178, -120, x) * (1 - smoothstep(84, 104, x));
  const mouth = 138 - 62 * smoothstep(30, -150, x);
  const inZ = 1 - smoothstep(mouth - 22, mouth + 14, z);
  return 1 - 0.8 * inX * inZ;
}
