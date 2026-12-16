// Two shadow maps from the one sun: the town's, drawn once (nothing in it moves), and the whale's own, which
// follows it and is sampled wide because it is so far above what it shades.
import * as THREE from 'three/webgpu';
import { vec4 } from 'three/tsl';
import { U } from './uniforms.js';
import { SUN_V } from './env.js';

const TOWN = new THREE.Box3(new THREE.Vector3(-330, -3, -270), new THREE.Vector3(330, 92, 210));

function depthTarget(size) {
  const rt = new THREE.RenderTarget(size, size, { type: THREE.UnsignedByteType });
  const depth = new THREE.DepthTexture(size, size);
  depth.type = THREE.FloatType;
  depth.compareFunction = THREE.LessEqualCompare;
  depth.minFilter = depth.magFilter = THREE.LinearFilter;
  rt.depthTexture = depth;
  return rt;
}

class Map {
  constructor(renderer, size) {
    this.renderer = renderer;
    this.rt = depthTarget(size);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 4000);
    this.camera.coordinateSystem = THREE.WebGPUCoordinateSystem;
    this.scene = new THREE.Scene();
  }

  get map() { return this.rt.depthTexture; }

  /** Make a mesh (plain or instanced) cast. `positionNode` repeats any vertex animation it has. */
  add(source, positionNode = null, extra = null) {
    const m = new THREE.NodeMaterial();
    if (positionNode) m.positionNode = positionNode;
    m.fragmentNode = extra ?? vec4(0);
    m.side = THREE.DoubleSide;
    m.colorWrite = false;
    let caster;
    if (source.isInstancedMesh) {
      caster = new THREE.InstancedMesh(source.geometry, m, source.count);
      caster.instanceMatrix = source.instanceMatrix;
    } else caster = new THREE.Mesh(source.geometry, m);
    caster.frustumCulled = false;
    caster.matrixAutoUpdate = false;
    caster.matrixWorldAutoUpdate = false;
    caster.matrixWorld = source.matrixWorld;
    this.scene.add(caster);
    return caster;
  }

  draw(matrix) {
    const cam = this.camera, r = this.renderer;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    matrix.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    r.setRenderTarget(this.rt);
    r.render(this.scene, cam);
    r.setRenderTarget(null);
  }
}

export class TownShadow extends Map {
  render() {
    const cam = this.camera, centre = TOWN.getCenter(new THREE.Vector3());
    cam.position.copy(centre).addScaledVector(SUN_V, 1600);
    cam.lookAt(centre);
    cam.updateMatrixWorld(true);
    const inv = cam.matrixWorld.clone().invert(), box = new THREE.Box3();
    for (let i = 0; i < 8; i++) {
      box.expandByPoint(new THREE.Vector3(i & 1 ? TOWN.max.x : TOWN.min.x, i & 2 ? TOWN.max.y : TOWN.min.y, i & 4 ? TOWN.max.z : TOWN.min.z).applyMatrix4(inv));
    }
    cam.left = box.min.x; cam.right = box.max.x; cam.bottom = box.min.y; cam.top = box.max.y;
    cam.near = Math.max(1, -box.max.z - 60); cam.far = -box.min.z + 60;
    this.draw(U.shadowMat);
  }
}

// With the sun this low the whale's true shadow lands 150 m away on the far hills. For what lies under it the light is
// taken steeper, from the same side, so the shadow crosses the roofs it is flying over.
const slant = (a) => new THREE.Vector3(SUN_V.x, 0, SUN_V.z).normalize().multiplyScalar(Math.cos(a)).setY(Math.sin(a));
const STEEP = slant(1.0);
/** From its back that shadow would hide under its belly. Flown low, the truer, longer one runs over the roofs beside you. */
const LONG = slant(0.68);

export class WhaleShadow extends Map {
  /** `ground`: the shadow on the world below. Otherwise the true one, for the whale itself and the air round it. */
  constructor(renderer, size, ground = false) {
    super(renderer, size);
    this.dir = ground ? STEEP : SUN_V;
    this.matrix = ground ? U.groundMat : U.whaleMat;
  }

  /** `centre` is the middle of the whale; the map reaches far enough behind it to cover the ground below. */
  render(centre, ridden = false) {
    const cam = this.camera, R = 32;
    cam.position.copy(centre).addScaledVector(ridden && this.dir !== SUN_V ? LONG : this.dir, 60);
    cam.lookAt(centre);
    cam.left = cam.bottom = -R;
    cam.right = cam.top = R;
    cam.near = 1;
    cam.far = 700;
    this.draw(this.matrix);
  }
}
