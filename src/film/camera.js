// The film's one continuous camera move.
import * as THREE from 'three/webgpu';

export const FILM_LENGTH = 56;

export function cameraAt(t) {
  return { pos: new THREE.Vector3(95 - t, 47, 0), look: new THREE.Vector3(-50, 70, -10), roll: 0, fov: 40 };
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
