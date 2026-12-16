// How a ride begins when there is no whale in sight yet: deep in the glowing bank west of the town, already swimming,
// a couple of seconds from bursting out over the roofs.
import * as THREE from 'three/webgpu';
import { FILM } from '../whale/swim.js';
import { Ride } from './flight.js';

/** The way out of the cloud; the clip carries on from here. */
export const WAY_OUT = [[-190, 106, -70], [-150, 98, -56], [-112, 88.5, -42], [-80, 80, -31]];
const A = new THREE.Vector3(...WAY_OUT[1]), B = new THREE.Vector3(...WAY_OUT[2]);
const DIR = B.clone().sub(A).normalize();

/** A ride that starts at time t with the snout `before` metres short of the edge of the cloud. */
export function launch(air, t, { before = 24, keep } = {}) {
  const speed = 17.5, at = B.clone().addScaledVector(DIR, 24 - before);
  const line = {
    travel: (u) => speed * u,
    path: (d, out) => out.copy(at).addScaledVector(DIR, d),
    tangent: (d, out) => out.copy(DIR),
    beat: (u) => FILM.beat(u * 1.35 + 2.2), effort: () => 1, roll: (u) => 0.05 * Math.sin(u * 0.43 + 1), wet: () => 1,
  };
  return new Ride(air, t, { from: line, at: 0, keep });
}
