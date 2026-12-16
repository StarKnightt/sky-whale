// The light of this one evening. The sun never moves, so its numbers are compiled straight into the shaders.
import * as THREE from 'three/webgpu';

const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };

/** Toward the sun: west-south-west, 15 degrees up. */
export const SUN = norm([-0.875, 0.262, 0.408]);
export const SUN_V = new THREE.Vector3(...SUN);

export const ENV = {
  sunCol: [5.6, 3.72, 2.05],
  zenith: [0.1, 0.2, 0.36],
  horizon: [0.62, 0.53, 0.47],
  glow: [1.5, 0.86, 0.42],
  // light from the open sky, and light thrown back up by warm stone
  skyAmb: [0.36, 0.42, 0.56],
  gndAmb: [0.36, 0.25, 0.165],
};

const v3 = (a) => `vec3f(${a.map((x) => Number(x).toFixed(6)).join(', ')})`;

export const CONSTANTS = /* wgsl */`
const SUN = ${v3(SUN)};
const SUNCOL = ${v3(ENV.sunCol)};
const ZEN = ${v3(ENV.zenith)};
const HOR = ${v3(ENV.horizon)};
const GLOW = ${v3(ENV.glow)};
const SKYAMB = ${v3(ENV.skyAmb)};
const GNDAMB = ${v3(ENV.gndAmb)};
`;
