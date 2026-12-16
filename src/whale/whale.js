// The whale: its mesh, its skin, and the pose handed to the GPU every frame.
import * as THREE from 'three/webgpu';
import { config } from '../config.js';
import { whaleGeometry } from './anatomy.js';
import { poseAt, finQuat, NODES, spine } from './swim.js';
import { U } from '../core/uniforms.js';
import { makeNodes, paintSkin, whaleMaterial } from './skin.js';

export class Whale {
  async build(renderer, deps) {
    const { geometry, skinEnd } = whaleGeometry(config.whaleDetail);
    this.nodes = makeNodes();
    const maps = await paintSkin(renderer, geometry, skinEnd);
    const { mat, place } = whaleMaterial(deps, this.nodes, maps);
    this.mesh = new THREE.Mesh(geometry, mat);
    this.mesh.frustumCulled = false;
    this.pose = poseAt(0);
    this.centre = new THREE.Vector3();
    deps.whaleShadow.add(this.mesh, place);
    deps.groundShadow.add(this.mesh, place);
    this.quat = new THREE.Quaternion();
    return this;
  }

  update(t) {
    const pose = poseAt(t, this.pose), d = this.nodes.data;
    for (let i = 0; i < NODES; i++) {
      const { pos, quat } = pose.nodes[i], o = i * 4, q = (NODES + i) * 4;
      d[o] = pos.x; d[o + 1] = pos.y; d[o + 2] = pos.z;
      d[q] = quat.x; d[q + 1] = quat.y; d[q + 2] = quat.z; d[q + 3] = quat.w;
    }
    const row = NODES * 2 * 4;
    for (let k = 0; k < 2; k++) {
      const f = pose.fins[k], q = finQuat(f, this.quat);
      d.set([q.x, q.y, q.z, q.w], row + k * 4);
      d.set([f.flex, -0.35 * f.pitch - 0.1, 0, 0], row + (k + 2) * 4);
    }
    d[row + 16] = pose.flex;
    this.nodes.tex.needsUpdate = true;
    this.centre.copy(spine(pose, 0.5).pos);
    const brow = spine(pose, 0).pos, waist = spine(pose, 0.55).pos;
    U.wakeA.value.set(brow.x, brow.y - 1, brow.z, 9);
    U.wakeB.value.set(waist.x, waist.y, waist.z, 0);
  }
}
