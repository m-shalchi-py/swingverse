import * as THREE from 'three';

/**
 * Mutable, frame-rate shared state between the game logic and the 3D scene.
 * Kept outside React so that per-frame updates never trigger re-renders.
 */
export const fx = {
  muzzle: new THREE.Vector3(0, 1.5, 0),
  muzzleDir: new THREE.Vector3(1, 0, 0),
  /** muzzle position / direction captured at the exact moment of the last shot */
  shotMuzzle: new THREE.Vector3(0, 1.5, 0),
  shotDir: new THREE.Vector3(1, 0, 0),
  gunPos: new THREE.Vector3(0, 1.5, 0),
  gunQuat: new THREE.Quaternion(),
  heads: [] as (THREE.Object3D | null)[],
  shake: 0,
  flash: 0,
  aberration: 0,
  lampKick: 0,
  heartPulse: 0,
  bangCount: 0,
  clickCount: 0,
  bangTime: -100,
  /** loudness / violence multiplier of the last shot (revolver = 1) */
  power: 1,
  bang(power = 1) {
    this.power = power;
    this.shake = Math.min(1.5, 0.45 + 0.55 * power);
    this.flash = Math.min(1.6, 0.6 + 0.4 * power);
    this.aberration = Math.min(1.6, power);
    this.lampKick = Math.min(1.6, power);
    this.bangCount++;
    this.bangTime = performance.now() / 1000;
  },
  click() {
    this.shake = Math.max(this.shake, 0.18);
    this.clickCount++;
  },
};
