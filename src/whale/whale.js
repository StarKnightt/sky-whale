// The whale: its mesh, its skin, and the pose handed to the GPU every frame.
import * as THREE from 'three/webgpu';
import { loadBody } from './body.js';
import { poseAt, spine, swim, FILM } from './swim.js';
import { U } from '../core/uniforms.js';
import { paintSkin, whaleMaterial } from './skin.js';

export class Whale {
  async build(renderer, deps) {
    const { geometry, rig } = await loadBody();
    this.rig = rig;
    const maps = await paintSkin(renderer, geometry);
    const { mat, place } = whaleMaterial(deps, rig, maps);
    this.mesh = new THREE.Mesh(geometry, mat);
    this.mesh.frustumCulled = false;
    this.pose = poseAt(0);
    this.centre = new THREE.Vector3();
    deps.whaleShadow.add(this.mesh, place);
    deps.groundShadow.add(this.mesh, place);
    return this;
  }

  update(t) {
    const pose = poseAt(t, this.pose);
    this.rig.update(pose);
    this.centre.copy(spine(pose, 0.5).pos);
    const brow = spine(pose, 0).pos, waist = spine(pose, 0.55).pos;
    U.ride.value = swim.by === FILM ? 0 : 1;
    // with a rider on its back the vapour closes in again right over their head
    U.wakeA.value.set(brow.x, brow.y - 1, brow.z, swim.by.wake ?? 9);
    U.wakeB.value.set(waist.x, waist.y, waist.z, 0);
  }
}
