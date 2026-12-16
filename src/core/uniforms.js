// The few things that change from frame to frame and that every material needs.
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';

export const U = {
  time: uniform(0),
  camPos: uniform(new THREE.Vector3(0, 60, 0)),
  /** world -> the town's shadow map (never changes once built) */
  shadowMat: uniform(new THREE.Matrix4()),
  /** world -> the whale's own shadow map (follows it) */
  whaleMat: uniform(new THREE.Matrix4()),
  /** world -> the shadow it throws on the world below */
  groundMat: uniform(new THREE.Matrix4()),
  // the room the whale makes for itself inside a cloud: from its brow (w = how wide) to its middle
  /** 1 while somebody rides it (or it finds its own way home after a ride) */
  ride: uniform(0),
  wakeA: uniform(new THREE.Vector4(0, -999, 0, 6)),
  wakeB: uniform(new THREE.Vector4(1, -999, 0, 0)),
  waveAmp: uniform(new THREE.Vector3(1, 1, 1)),
};
