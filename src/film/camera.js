// The film's one continuous camera move, flown like a drone. Keys sit either in the world or beside the whale;
// the whole flight is then sampled once and smoothed, so there are no corners anywhere in speed or aim.
import * as THREE from 'three/webgpu';
import { spline, noise2, clamp } from '../core/math.js';
import { pathAt, tangentAt, travel } from '../whale/swim.js';
import { LENGTH } from '../whale/anatomy.js';

export const FILM_LENGTH = 58;

const UP = new THREE.Vector3(0, 1, 0);
/** A point carried by the whale: share s along its path from the snout, metres up, metres to its right. */
export function beside(t, s, up, right) {
  const d = travel(t) - s * LENGTH, p = pathAt(d), f = tangentAt(d).setY(0).normalize();
  const r = f.cross(UP).normalize();
  return [p.x + r.x * right, p.y + up, p.z + r.z * right];
}
const W = (s, up, right) => (t) => beside(t, s, up, right);
const P = (x, y, z) => () => [x, y, z];

// [time, where the camera is, what it looks at, vertical field of view]
const KEYS = [
  [-3, P(-30, 56, -42), W(0.1, -9, 4), 48],
  [0, P(-12, 57, -38), W(0.12, -8, 4), 48],
  [2.6, P(6, 60, -29), W(0.1, -5, 3), 47],
  [5, P(22, 64, -16), W(0.1, -2, 1), 45],
  [7.2, P(31, 66, -14), W(0.06, -1, 0), 44],
  [8.9, P(35, 59, -17), W(0.04, -3, 0), 46],
  [10.5, P(41, 46, -28), W(0.04, -4, 0), 53],
  [12, P(48.5, 36.5, -33.2), W(0.03, -5, 0), 62],
  [13.6, P(57, 31.9, -34.4), W(0.04, -7, 0), 66],
  [15.2, P(67, 32.2, -35.7), W(0.12, -9, 0), 64],
  [17.2, P(83, 43, -31), W(0.3, -5, 0), 57],
  [19.6, P(92, 64, -13), W(0.42, 0, 0), 49],
  [22, W(1.12, 11, 5), W(0.3, 0, 0), 48],
  [24.5, W(0.95, 14, 4), W(0.1, -1, 0), 48],
  [27, W(0.72, 13.5, 4), W(-0.1, -3, 0), 48],
  [29.2, W(0.84, 12.5, 4), W(-0.3, -2, 0), 48],
  [31.6, W(1.18, 12, 10), W(-0.05, 0, -2), 46],
  [34.2, W(1.42, 6, 15), W(0.3, 2, -3), 45],
  [37.2, W(1.52, -2, 16), W(0.45, 4, -2), 44],
  [40.8, W(1.6, -8, 22), W(0.35, 2, 0), 42],
  [44.5, W(1.72, -12, 32), W(0.3, 0, 0), 41],
  [47.5, P(-24, 70, 118), W(0.25, -2, 2), 41],
  [50.5, P(8, 67, 111), W(0.45, -8, 8), 43],
  [54, P(58, 64, 110), P(-170, 90, 84), 46],
  [58, P(96, 62, 112), P(-178, 84, 60), 49],
  [64, P(118, 62, 114), P(-178, 82, 56), 49],
];

const STEP = 0.05, T0 = -2, N = Math.round((FILM_LENGTH + 4) / STEP);
let table = null;
function build() {
  const posKeys = KEYS.map(([t, p, , f]) => [t, ...p(t), f]), lookKeys = KEYS.map(([t, , l]) => [t, ...l(t)]);
  const raw = Array.from({ length: N + 1 }, (_, i) => {
    const t = T0 + i * STEP;
    return [...spline(posKeys, t, 4), ...spline(lookKeys, t, 3)];
  });
  const soft = raw.map((_, i) => {
    const out = new Array(7).fill(0);
    let sum = 0;
    for (let k = -30; k <= 30; k++) {
      const w = Math.exp(-((k * STEP) ** 2) / (2 * 0.5 * 0.5)), r = raw[clamp(i + k, 0, N)];
      sum += w;
      for (let j = 0; j < 7; j++) out[j] += r[j] * w;
    }
    return out.map((v) => v / sum);
  });
  // it leans into its turns a little, as anything that flies must
  const lean = soft.map((_, i) => {
    const a = soft[clamp(i - 8, 0, N)], b = soft[i], c = soft[clamp(i + 8, 0, N)];
    const acc = [0, 1, 2].map((j) => (a[j] - 2 * b[j] + c[j]) / (64 * STEP * STEP));
    const dx = b[4] - b[0], dz = b[6] - b[2], l = Math.hypot(dx, dz) || 1;
    return clamp(((acc[0] * -dz + acc[2] * dx) / l) * 0.75, -5, 5);
  });
  table = soft.map((s, i) => [...s, lean[i]]);
}

export function cameraAt(t) {
  if (!table) build();
  const f = clamp((t - T0) / STEP, 1, N - 2), i = Math.floor(f), k = f - i, k2 = k * k, k3 = k2 * k;
  const a = table[i - 1], b = table[i], c = table[i + 1], d = table[Math.min(N, i + 2)];
  const v = b.map((_, j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * k + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * k2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * k3));
  // air is never quite still
  const n = (o, s) => noise2(t * s + o * 7.3, o * 3.1) - 0.5;
  const pos = new THREE.Vector3(v[0] + n(1, 0.33) * 0.5, v[1] + n(2, 0.41) * 0.4, v[2] + n(3, 0.29) * 0.5);
  const look = new THREE.Vector3(v[4], v[5], v[6]);
  const far = look.distanceTo(pos) * 0.006;
  look.x += n(4, 0.5) * far; look.y += n(5, 0.6) * far; look.z += n(6, 0.45) * far;
  return { pos, look, roll: v[7] + n(7, 0.22) * 0.7, fov: v[3] };
}

/** Tall screens get a wider lens so the picture still holds its subject. */
export function fit(p, aspect) {
  if (aspect < 1.2) {
    const h = Math.tan((p.fov * Math.PI) / 360) * 1.3;
    p.fov = Math.min(96, (Math.atan(h / Math.max(aspect, 0.45)) * 360) / Math.PI);
  }
  return p;
}

export function placeCamera(camera, pose) {
  camera.position.copy(pose.pos);
  camera.up.set(0, 1, 0);
  camera.lookAt(pose.look);
  camera.rotateZ(((pose.roll || 0) * Math.PI) / 180);
  camera.fov = pose.fov;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}
