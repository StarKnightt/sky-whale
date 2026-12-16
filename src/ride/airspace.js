// Where a ridden whale may go. One height for every spot on the map: as low as the middle of the body may ever come
// there, with the houses, the hill and its trees already in it and no slope steeper than the whale can climb. Around
// it a wide ring and a ceiling. None of this is a wall: ride/flight.js eases the animal away from all three.
import { groundHeight, wildness } from '../world/land.js';
import { clamp, lerp } from '../core/math.js';
import { CLOUD_BOX } from '../core/cloudbox.js';

const CELL = 4, X0 = -640, Z0 = -420, NX = 285, NZ = 262;
/** The flippers reach this far to the side, and the belly, with room to spare, this far down. */
const REACH = 15, UNDER = 8.6;
const CLIMB = Math.tan(0.5);
const TREES = 9, MASTS = 7.5, SAILS = 14.6;
/** The whale stays inside this oval and below this height. */
export const RING = { x: -55, z: 118, a: 430, b: 318 };
export const CEILING = 262;

export class Airspace {
  /** `roofs(x, z)`: height of town and land from the height map, 0 outside it. `sails`: where the tall boats are at time t. */
  constructor(roofs, sails = []) {
    this.sails = sails;
    const n = NX * NZ, solid = new Float32Array(n);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const x = X0 + i * CELL, z = Z0 + j * CELL;
      // the mountains behind the ring are out of reach: they must not lift the whale over the town
      if (this.edge(x, z) > 1.12) continue;
      const g = groundHeight(x, z);
      let h = g <= 0 ? MASTS : g + TREES * Math.min(1, wildness(x, z) * 2);
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) h = Math.max(h, roofs(x + a, z + b));
      solid[j * NX + i] = h;
    }
    // everything under the spread flippers counts
    const wide = new Float32Array(n), r = Math.ceil(REACH / CELL);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      let h = 0;
      for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
        if (a * a + b * b > (REACH / CELL) ** 2) continue;
        h = Math.max(h, solid[clamp(j + b, 0, NZ - 1) * NX + clamp(i + a, 0, NX - 1)]);
      }
      wide[j * NX + i] = h + UNDER;
    }
    // no slope steeper than it can climb: every height spreads out as a cone
    const near = [[1, 0, 1], [0, 1, 1], [1, 1, Math.SQRT2], [-1, 1, Math.SQRT2]];
    for (let pass = 0; pass < 4; pass++) {
      const back = pass % 2 === 1;
      for (let q = 0; q < n; q++) {
        const k = back ? n - 1 - q : q, i = k % NX, j = (k / NX) | 0;
        for (const [a, b, d] of near) {
          const ii = i + (back ? a : -a), jj = j + (back ? b : -b);
          if (ii < 0 || jj < 0 || ii >= NX || jj >= NZ) continue;
          wide[k] = Math.max(wide[k], wide[jj * NX + ii] - CLIMB * CELL * d);
        }
      }
    }
    // and no corners in it
    this.low = wide;
    for (let pass = 0; pass < 3; pass++) {
      const from = this.low, to = new Float32Array(n);
      for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
        let s = 0;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) s += from[clamp(j + b, 0, NZ - 1) * NX + clamp(i + a, 0, NX - 1)];
        to[j * NX + i] = s / 9;
      }
      this.low = to;
    }
  }

  /** The lowest the middle of the whale should be over (x, z) at time t. */
  floor(x, z, t = 0) {
    const u = clamp((x - X0) / CELL, 0, NX - 1.001), v = clamp((z - Z0) / CELL, 0, NZ - 1.001);
    const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, L = this.low, k = j * NX + i;
    let h = lerp(lerp(L[k], L[k + 1], f), lerp(L[k + NX], L[k + NX + 1], f), g);
    for (const sail of this.sails) {
      const s = sail(t), d = Math.hypot(s.x - x, s.z - z);
      if (d < 60) h = Math.max(h, SAILS + UNDER - CLIMB * Math.max(0, d - REACH));
    }
    return h;
  }

  /** 0 in the middle of the bay, 1 on the ring the whale does not cross. */
  edge(x, z) { return Math.hypot((x - RING.x) / RING.a, (z - RING.z) / RING.b); }

  /** The near clouds as the CPU knows them (see Clouds below); clear air until they have been read back. */
  cloud(x, y, z) { return this.clouds ? this.clouds(x, y, z) : -60; }
}

/** Reads a coarse copy of the cloud volume back from the GPU: metres inside the cloud at a point, negative outside. */
export async function readClouds(renderer, volume, [w, h, d]) {
  const device = renderer.backend.device, gpu = renderer.backend.get(volume).texture;
  const row = Math.ceil((w * 8) / 256) * 256;
  const buffer = device.createBuffer({ size: row * h * d, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const enc = device.createCommandEncoder();
  enc.copyTextureToBuffer({ texture: gpu }, { buffer, bytesPerRow: row, rowsPerImage: h }, [w, h, d]);
  device.queue.submit([enc.finish()]);
  await buffer.mapAsync(GPUMapMode.READ);
  const px = new Uint16Array(buffer.getMappedRange()), S = 4, W = w / S | 0, H = h / S | 0, D = d / S | 0;
  const half = (v) => { const e = (v >> 10) & 31, m = v & 1023, s = v & 32768 ? -1 : 1; return s * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24); };
  const data = new Float32Array(W * H * D);
  for (let c = 0; c < D; c++) for (let b = 0; b < H; b++) for (let a = 0; a < W; a++) {
    data[(c * H + b) * W + a] = half(px[((c * S + 2) * h + b * S + 2) * (row / 2) + (a * S + 2) * 4]);
  }
  buffer.unmap();
  buffer.destroy();
  const [x0, y0, z0] = CLOUD_BOX.min, [x1, y1, z1] = CLOUD_BOX.max;
  return (x, y, z) => {
    const u = ((x - x0) / (x1 - x0)) * W - 0.625, v = ((y - y0) / (y1 - y0)) * H - 0.625, q = ((z - z0) / (z1 - z0)) * D - 0.625;
    if (u < 0 || v < 0 || q < 0 || u >= W - 1 || v >= H - 1 || q >= D - 1) return -60;
    const i = u | 0, j = v | 0, k = q | 0, f = u - i, g = v - j, e = q - k;
    const at = (a, b, c) => data[((k + c) * H + j + b) * W + i + a];
    const s = (c) => lerp(lerp(at(0, 0, c), at(1, 0, c), f), lerp(at(0, 1, c), at(1, 1, c), f), g);
    return lerp(s(0), s(1), e);
  };
}
