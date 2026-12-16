// Everything in the scene. Every moving thing is a function of film time, so any frame can be drawn alone.
import * as THREE from 'three/webgpu';
import { config } from '../config.js';
import { U } from '../core/uniforms.js';
import { makeNoise2D, makeFoamTexture } from '../core/noise.js';
import { TownShadow, WhaleShadow } from '../core/shadow.js';
import { makeCloudNoise, makeBlueNoise } from '../sky/cloudnoise.js';
import { buildCloudVolume } from '../sky/nearclouds.js';
import { Sky } from '../sky/dome.js';
import { OceanSim } from '../ocean/sim.js';
import { OceanSurface } from '../ocean/surface.js';
import { Blocks, buildTown } from './town.js';
import { builtMaterial } from './mesher.js';
import { Heights } from './heights.js';
import { Whale } from '../whale/whale.js';
import { Wisps } from '../whale/wisps.js';
import { buildVegetation } from './vegetation.js';
import { buildBoats } from './boats.js';
import { buildPeople } from '../life/people.js';
import { buildBirds } from '../life/birds.js';
import { rng } from '../core/math.js';
import { swim, FILM } from '../whale/swim.js';
import { Airspace, readClouds } from '../ride/airspace.js';
import { buildTerrain, buildCoastMap } from './terrain.js';

export class World {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
  }

  async build(progress = () => {}) {
    const r = this.renderer;
    const breathe = () => new Promise((done) => setTimeout(done));
    progress(0.03, 'mixing the air');
    this.noise2D = makeNoise2D(r, config.tier === 'low' ? 512 : 1024);
    this.froth = makeFoamTexture(r, config.tier === 'low' ? 512 : 1024);
    this.noise = await makeCloudNoise(r);
    this.blue = makeBlueNoise();
    progress(0.1, 'piling up clouds');
    this.volume = await buildCloudVolume(r, this.noise);
    this.sky = new Sky(r, this.noise);
    await this.sky.bake((f) => progress(0.12 + f * 0.2, 'piling up clouds'));
    this.shadow = new TownShadow(r, config.shadowSize);
    this.whaleShadow = new WhaleShadow(r, config.whaleShadow);
    this.groundShadow = new WhaleShadow(r, 512, true);
    this.heights = new Heights(config.tier === 'low' ? 512 : 1024);
    const deps = { heights: this.heights.texture, noise2D: this.noise2D, rock: this.noise.shape, froth: this.froth, sky: this.sky, shadow: this.shadow, whaleShadow: this.whaleShadow, groundShadow: this.groundShadow, volume: this.volume };
    progress(0.34, 'filling the bay');
    await breathe();
    this.sim = new OceanSim(r, config.fftSize);
    this.coast = buildCoastMap();
    progress(0.42, 'raising the hills');
    await breathe();
    this.terrain = buildTerrain(deps);
    this.add(this.terrain, true);
    progress(0.52, 'building the town');
    await breathe();
    const blocks = new Blocks();
    this.town = buildTown(blocks, rng(2031));
    const material = builtMaterial(deps);
    let verts = 0;
    this.buildings = blocks.build().map((g) => {
      verts += g.attributes.position.count;
      return this.add(new THREE.Mesh(g, material), true);
    });
    console.log(`[town] ${this.town.roofs.length} houses in ${this.buildings.length} blocks, ${(verts / 1e6).toFixed(2)}M vertices`);
    this.heights.render(r, [this.terrain, ...this.buildings]);
    await this.heights.readBack(r);

    progress(0.7, 'planting the hills');
    await breathe();
    const plants = buildVegetation(deps, this.town.blocked);
    for (const p of plants.all) this.add(p, plants.casters.includes(p));
    this.boats = buildBoats(material);
    for (const b of this.boats.meshes) this.scene.add(b);
    this.people = buildPeople(deps, this.town);
    this.birds = buildBirds(this.boats.working);
    progress(0.8, 'waking the whale');
    await breathe();
    this.whale = await new Whale().build(r, deps);
    this.wisps = new Wisps(deps);
    this.scene.add(this.whale.mesh, this.people.mesh, this.birds.mesh, this.wisps.mesh);
    this.plants = plants.all;

    this.ocean = new OceanSurface({ ...deps, sim: this.sim, coast: this.coast });
    this.scene.add(this.sky.mesh, this.ocean.mesh);
    U.waveAmp.value.set(0.62, 0.72, 1);
    this.shadow.render();
    this.air = new Airspace(this.heights.at, this.boats.sails);
    this.air.clouds = await readClouds(r, this.volume, config.volume);
    progress(1, 'ready');
  }

  /** For the flight check. */
  nearestFlyer(t, from) { return this.birds.nearest(t, from); }

  add(mesh, casts = false) {
    this.scene.add(mesh);
    mesh.updateMatrixWorld(true);
    if (casts) this.shadow.add(mesh);
    return mesh;
  }

  /**
   * From its back the whale fills a third of the picture, and the roofs under it most of the rest. Drawn nearest first,
   * nothing behind them has to be shaded: that is worth several milliseconds.
   */
  nearestFirst(yes) {
    if (yes === this.sorted) return;
    this.sorted = yes;
    const order = (list, n) => { for (const m of list) m.renderOrder = yes ? n : 0; };
    order([this.whale.mesh], -5);
    order(this.buildings, -4);
    order(this.plants, -3);
    order([this.terrain], -2);
  }

  update(t, camera) {
    this.nearestFirst(swim.by !== FILM);
    this.whale.update(t);
    this.whaleShadow.render(this.whale.centre);
    this.groundShadow.render(this.whale.centre, swim.by !== FILM);
    this.boats.update(t, this.ocean.wakes);
    this.people.update(t, this.whale.centre);
    this.birds.update(t);
    this.wisps.update(t, camera);
    this.sim.update(t);
    this.sky.update(camera);
    this.ocean.update(camera);
  }
}
