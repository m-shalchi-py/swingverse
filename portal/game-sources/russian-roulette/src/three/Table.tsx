import { useFrame } from '@react-three/fiber';
import { useMemo } from 'react';
import * as THREE from 'three';
import { TABLE_R, TABLE_Y } from '../game/constants';
import { feltTexture, woodTexture } from './textures';

const CIG_ANGLE = 0.42;
const CIG_R = 1.22;
export const CIG_TIP = new THREE.Vector3(
  Math.cos(CIG_ANGLE) * CIG_R + 0.075,
  TABLE_Y + 0.05,
  Math.sin(CIG_ANGLE) * CIG_R,
);

const BULLETS: { r: number; a: number; yaw: number }[] = [
  { r: 1.1, a: 1.25, yaw: 0.4 },
  { r: 1.18, a: 1.4, yaw: 2.1 },
  { r: 1.05, a: 3.3, yaw: -0.8 },
  { r: 1.3, a: 4.4, yaw: 1.2 },
  { r: 1.15, a: 4.55, yaw: 2.9 },
  { r: 1.25, a: 5.6, yaw: -2.2 },
];

export function Table() {
  const mats = useMemo(() => {
    const rimTex = woodTexture().clone();
    rimTex.repeat.set(16, 1);
    rimTex.needsUpdate = true;
    return {
      felt: new THREE.MeshStandardMaterial({ map: feltTexture(), roughness: 0.95, metalness: 0, envMapIntensity: 0.25 }),
      wood: new THREE.MeshStandardMaterial({ map: woodTexture(), color: '#8a5a3a', roughness: 0.5, envMapIntensity: 0.5 }),
      rim: new THREE.MeshPhysicalMaterial({
        map: rimTex,
        color: '#94582f',
        roughness: 0.35,
        clearcoat: 0.9,
        clearcoatRoughness: 0.22,
        envMapIntensity: 0.7,
      }),
      gold: new THREE.MeshStandardMaterial({ color: '#d4aa55', metalness: 1, roughness: 0.28, envMapIntensity: 1.4 }),
      iron: new THREE.MeshStandardMaterial({ color: '#1b1b1f', metalness: 0.9, roughness: 0.45, envMapIntensity: 0.8 }),
      brass: new THREE.MeshStandardMaterial({ color: '#d3a64a', metalness: 1, roughness: 0.25, envMapIntensity: 1.6 }),
      copper: new THREE.MeshStandardMaterial({ color: '#b8683a', metalness: 1, roughness: 0.3, envMapIntensity: 1.4 }),
      ashtray: new THREE.MeshStandardMaterial({ color: '#1d2a33', metalness: 0.2, roughness: 0.08, envMapIntensity: 1.8, transparent: true, opacity: 0.85 }),
      ash: new THREE.MeshStandardMaterial({ color: '#3a3a3a', roughness: 1 }),
      paper: new THREE.MeshStandardMaterial({ color: '#efebe4', roughness: 0.8 }),
      filter: new THREE.MeshStandardMaterial({ color: '#c8843e', roughness: 0.7 }),
      ember: new THREE.MeshStandardMaterial({ color: '#330800', emissive: '#ff5a10', emissiveIntensity: 4, toneMapped: false }),
    };
  }, []);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const f = 0.75 + Math.sin(t * 2.3) * 0.15 + Math.sin(t * 7.1) * 0.1;
    mats.ember.emissiveIntensity = 4 * f;
  });

  const ashX = Math.cos(CIG_ANGLE) * CIG_R;
  const ashZ = Math.sin(CIG_ANGLE) * CIG_R;

  return (
    <group>
      {/* table body */}
      <mesh position={[0, TABLE_Y - 0.045, 0]} material={mats.wood} castShadow receiveShadow>
        <cylinderGeometry args={[TABLE_R, TABLE_R - 0.04, 0.09, 96]} />
      </mesh>
      <mesh position={[0, TABLE_Y + 0.001, 0]} rotation-x={-Math.PI / 2} material={mats.felt} receiveShadow>
        <circleGeometry args={[TABLE_R - 0.02, 96]} />
      </mesh>
      <mesh position={[0, TABLE_Y - 0.015, 0]} rotation-x={-Math.PI / 2} material={mats.rim} castShadow receiveShadow>
        <torusGeometry args={[TABLE_R + 0.03, 0.075, 20, 160]} />
      </mesh>
      <mesh position={[0, TABLE_Y + 0.004, 0]} rotation-x={-Math.PI / 2} material={mats.gold}>
        <ringGeometry args={[TABLE_R - 0.1, TABLE_R - 0.085, 128]} />
      </mesh>
      {/* pedestal */}
      <mesh position={[0, (TABLE_Y - 0.17) / 2 + 0.08, 0]} material={mats.iron} castShadow>
        <cylinderGeometry args={[0.14, 0.2, TABLE_Y - 0.17, 32]} />
      </mesh>
      <mesh position={[0, 0.05, 0]} material={mats.iron} castShadow receiveShadow>
        <cylinderGeometry args={[0.55, 0.72, 0.1, 48]} />
      </mesh>
      <mesh position={[0, TABLE_Y - 0.12, 0]} material={mats.iron} castShadow>
        <cylinderGeometry args={[0.6, 0.25, 0.06, 32]} />
      </mesh>

      {/* loose bullets */}
      {BULLETS.map((b, i) => (
        <group key={i} position={[Math.cos(b.a) * b.r, TABLE_Y + 0.02, Math.sin(b.a) * b.r]} rotation={[0, b.yaw, 0]}>
          <mesh rotation-z={Math.PI / 2} material={mats.brass} castShadow>
            <cylinderGeometry args={[0.019, 0.019, 0.066, 18]} />
          </mesh>
          <mesh position={[0.034, 0, 0]} scale={[1.8, 1, 1]} material={mats.copper} castShadow>
            <sphereGeometry args={[0.0175, 16, 12]} />
          </mesh>
          <mesh position={[-0.034, 0, 0]} rotation-z={Math.PI / 2} material={mats.brass}>
            <cylinderGeometry args={[0.021, 0.021, 0.005, 18]} />
          </mesh>
        </group>
      ))}

      {/* ashtray + cigarette */}
      <group position={[ashX, TABLE_Y, ashZ]}>
        <mesh position={[0, 0.018, 0]} material={mats.ashtray} castShadow receiveShadow>
          <cylinderGeometry args={[0.12, 0.13, 0.036, 32]} />
        </mesh>
        <mesh position={[0, 0.037, 0]} rotation-x={-Math.PI / 2} material={mats.ash}>
          <circleGeometry args={[0.09, 24]} />
        </mesh>
        <group position={[0.0, 0.045, 0]} rotation={[0, 0, 0.12]}>
          <mesh position={[0.02, 0, 0]} rotation-z={Math.PI / 2} material={mats.paper} castShadow>
            <cylinderGeometry args={[0.008, 0.008, 0.11, 12]} />
          </mesh>
          <mesh position={[-0.05, 0, 0]} rotation-z={Math.PI / 2} material={mats.filter}>
            <cylinderGeometry args={[0.0082, 0.0082, 0.03, 12]} />
          </mesh>
          <mesh position={[0.077, 0, 0]} rotation-z={Math.PI / 2} material={mats.ember}>
            <cylinderGeometry args={[0.0083, 0.0083, 0.008, 12]} />
          </mesh>
        </group>
      </group>
    </group>
  );
}
