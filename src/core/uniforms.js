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
  waveAmp: uniform(new THREE.Vector3(1, 1, 1)),
};
