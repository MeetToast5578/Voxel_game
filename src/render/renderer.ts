import * as THREE from 'three';
import { CAVE_FOG_M, CHUNK_SIZE, FOG_START_SHARE, HORIZON_RADIUS_M, NIGHT_DAYLIGHT, UNDERWATER_FOG_M, toCells } from '../config';
import { LAYERS } from '../engine/mesher';
import { ChunkMeshes } from './chunkMeshes';
import { Clouds } from './clouds';
import { Horizon } from './horizon';
import { skyTint } from './lighting';
import { Precipitation } from './precipitation';
import { Sky } from './sky';
import { keyLight, SunShadow } from './sunlight';
import { shadowMaterial, terrainMaterial } from './terrainMaterial';
import { TILE_NAMES, TILE_SIZE, tilePixels } from './tilePixels';

// Colors are written and shown as given (gamma space); the terrain shader does no color conversion either.
THREE.ColorManagement.enabled = false;

const CAVE_FOG = new THREE.Color(0.02, 0.02, 0.025);
const WATER_FOG = new THREE.Color(0.03, 0.27, 0.36);
const HORIZON_CELLS = toCells(HORIZON_RADIUS_M);
/** Chunks load whole, around the player's chunk: their edge can be this many cells (a chunk's diagonal, twice) nearer. */
const HORIZON_OVERLAP = 3 * CHUNK_SIZE;

/** What the atmosphere looks like this frame. */
export interface Atmosphere {
  /** Unit vector towards the sun. */
  sun: [number, number, number];
  moonPhase: number;
  cloudCover: number;
  /** 0..1: how far the camera is under ground (dark fog, short range). */
  underground: number;
  /** Whether the camera is in water. */
  underwater: boolean;
  /** Lightning flash, 0..1. */
  flash: number;
  autumn: number;
  summer: number;
  /** Rotation of the night sky, radians. */
  starAngle: number;
}

/** Scene, camera, terrain passes and the sky around them. World units are cells. */
export class Renderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly chunks: ChunkMeshes;
  readonly uniforms: Record<string, THREE.IUniform>;
  readonly sky: Sky;
  readonly clouds: Clouds;
  readonly precipitation: Precipitation;
  readonly horizon: Horizon;
  readonly shadow: SunShadow;
  private viewCells = 192;

  constructor(canvas: HTMLCanvasElement, seed: number, viewCells: number) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.camera = new THREE.PerspectiveCamera(70, 1, 0.1, HORIZON_CELLS * 1.2);
    const tiles = new THREE.DataArrayTexture(tilePixels(), TILE_SIZE, TILE_SIZE, TILE_NAMES.length);
    tiles.magFilter = THREE.NearestFilter;
    tiles.minFilter = THREE.NearestMipmapLinearFilter;
    tiles.generateMipmaps = true;
    tiles.needsUpdate = true;
    this.uniforms = {
      tiles: { value: tiles },
      daylight: { value: 1 },
      time: { value: 0 },
      fogColor: { value: new THREE.Color() },
      fogNear: { value: 100 },
      fogFar: { value: 200 },
      autumn: { value: 0 },
      summer: { value: 0 },
      waterInside: { value: 0 },
      // A light that moves with the player (a wisp): its place in cells and its reach (0: none); night vision.
      glowPos: { value: new THREE.Vector3() },
      glowRadius: { value: 0 },
      nightVision: { value: 0 },
      // Colour of light from the sky, and the direction to the sun (for glints on water).
      skyTint: { value: new THREE.Color(1, 1, 1) },
      sunDir: { value: new THREE.Vector3(0, 1, 0) },
      // The sun or the moon, whichever is up: its direction and light, and what the rest of the sky gives (sunlight.ts).
      lightDir: { value: new THREE.Vector3(0, 1, 0) },
      sunLight: { value: new THREE.Color(0, 0, 0) },
      skyShare: { value: 1 },
      shadowMap: { value: null },
      shadowMatrix: { value: new THREE.Matrix4() },
      shadowOn: { value: 0 },
      zenithColor: { value: new THREE.Color() },
      // Where the far terrain takes over from the loaded chunks (cells from the camera).
      hole: { value: 0 },
    };
    this.sky = new Sky(this.scene, seed);
    this.clouds = new Clouds(this.scene, seed, this.uniforms);
    this.precipitation = new Precipitation(this.scene);
    this.shadow = new SunShadow(this.renderer, this.scene, this.uniforms);
    const multiDraw = this.renderer.extensions.has('WEBGL_multi_draw');
    this.chunks = new ChunkMeshes(this.scene, LAYERS.map((layer) => terrainMaterial(layer, this.uniforms, multiDraw)),
      LAYERS.map((layer) => shadowMaterial(layer, this.uniforms, multiDraw)));
    this.horizon = new Horizon(this.scene, this.uniforms, viewCells - HORIZON_OVERLAP);
    this.setViewDistance(viewCells);
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  setViewDistance(cells: number): void {
    this.viewCells = cells;
    // The far terrain starts just inside the nearest edge the loaded chunks can have, so no gap shows between them.
    this.horizon.setHole(cells - HORIZON_OVERLAP / 2);
    this.horizon.setInner(cells - HORIZON_OVERLAP);
  }

  /** Daylight, sky, fog and the seasons for this frame. */
  setAtmosphere(a: Atmosphere): void {
    this.uniforms.waterInside!.value = a.underwater ? 1 : 0;
    const day = Math.min(1, Math.max(0, (a.sun[1] + 0.15) / 0.4));
    this.uniforms.daylight!.value = Math.min(1, (NIGHT_DAYLIGHT + (1 - NIGHT_DAYLIGHT) * day) * (1 - 0.35 * a.cloudCover) + a.flash * 0.5);
    this.sky.update(this.camera, HORIZON_CELLS * 1.1, a.sun, a.moonPhase, a.cloudCover, a.flash, a.starAngle, a.underwater ? 1 : a.underground);
    skyTint(a.sun[1], a.cloudCover, this.uniforms.skyTint!.value as THREE.Color);
    (this.uniforms.sunDir!.value as THREE.Vector3).set(...a.sun);
    const open = a.underground < 0.5 && !a.underwater, key = keyLight(a.sun, a.cloudCover, a.moonPhase);
    (this.uniforms.lightDir!.value as THREE.Vector3).set(...key.dir);
    (this.uniforms.sunLight!.value as THREE.Color).setRGB(...key.color);
    this.uniforms.skyShare!.value = key.skyShare;
    (this.uniforms.zenithColor!.value as THREE.Color).copy(this.sky.zenith);
    this.shadow.update(this.camera, key, a.underground < 0.98);
    this.clouds.visible = open;
    this.horizon.follow(this.camera.position, this.uniforms.daylight!.value as number, open);
    // Above ground the fog fades into the sky's horizon colour out to the far terrain; under ground it closes in
    // and turns dark.
    const fog = this.uniforms.fogColor!.value as THREE.Color;
    fog.copy(this.sky.horizon).lerp(CAVE_FOG, a.underground);
    this.uniforms.fogNear!.value = THREE.MathUtils.lerp(this.viewCells * FOG_START_SHARE, toCells(CAVE_FOG_M) * 0.2, a.underground);
    this.uniforms.fogFar!.value = THREE.MathUtils.lerp(HORIZON_CELLS, toCells(CAVE_FOG_M), a.underground);
    if (a.underwater) {
      fog.copy(WATER_FOG).multiplyScalar(0.3 + 0.7 * (this.uniforms.daylight!.value as number));
      this.uniforms.fogNear!.value = 0;
      this.uniforms.fogFar!.value = toCells(UNDERWATER_FOG_M);
    }
    // Under ground or water the sky is hidden by the same fog as everything else.
    this.sky.closedFog.copy(a.underwater ? fog : CAVE_FOG);
    this.renderer.setClearColor(fog);
    this.uniforms.autumn!.value = a.autumn;
    this.uniforms.summer!.value = a.summer;
  }

  /** Share of the screen's resolution that is rendered (the canvas is stretched to fill the window). */
  private resolution = 1;

  setResolution(scale: number): void {
    const next = Math.max(0.5, Math.min(1, scale));
    if (Math.abs(next - this.resolution) < 0.01) return;
    this.resolution = next;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2) * next);
    this.resize();
  }

  get resolutionScale(): number {
    return this.resolution;
  }

  resize(): void {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  render(time: number): void {
    this.uniforms.time!.value = time;
    this.renderer.render(this.scene, this.camera);
    this.shadow.bind();
  }
}
