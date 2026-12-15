import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { fx } from '../game/fx';
import { useGame } from '../game/store';
import { HEAD_Y, SEAT_R, seatDir } from '../game/constants';

const damp = THREE.MathUtils.damp;
export const CEILING_Y = 6;

export function Lamp() {
  const swing = useRef<THREE.Group>(null!);
  const spot = useRef<THREE.SpotLight>(null!);
  const target = useRef<THREE.Object3D>(null!);
  const fill = useRef<THREE.PointLight>(null!);

  const mats = useMemo(
    () => ({
      shade: new THREE.MeshStandardMaterial({ color: '#1d3a2b', metalness: 0.75, roughness: 0.32, envMapIntensity: 1.2 }),
      inner: new THREE.MeshStandardMaterial({
        color: '#f3e6cf',
        emissive: '#ffcf8a',
        emissiveIntensity: 0.7,
        side: THREE.BackSide,
        roughness: 0.6,
      }),
      bulb: new THREE.MeshStandardMaterial({ color: '#fff3d6', emissive: '#ffd59a', emissiveIntensity: 8, toneMapped: false }),
      cord: new THREE.MeshStandardMaterial({ color: '#0b0b0b', roughness: 0.6 }),
      brass: new THREE.MeshStandardMaterial({ color: '#c79a48', metalness: 1, roughness: 0.3, envMapIntensity: 1.3 }),
    }),
    [],
  );

  const st = useRef({ energy: 0, flicker: 0 });

  useEffect(() => {
    spot.current.target = target.current;
  }, []);

  useFrame((state, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const t = state.clock.elapsedTime;
    const S = st.current;
    if (fx.lampKick > 0) {
      S.energy = Math.min(1, S.energy + fx.lampKick);
      S.flicker = 0.9;
      fx.lampKick = 0;
    }
    S.energy = Math.max(0, S.energy - dt * 0.11);
    const amp = 0.022 + S.energy * 0.2;
    swing.current.rotation.z = Math.sin(t * 1.05) * amp;
    swing.current.rotation.x = Math.cos(t * 0.83) * amp * 0.6;

    if (S.flicker <= 0 && Math.random() < dt * 0.1) S.flicker = 0.12 + Math.random() * 0.25;
    let k = 1;
    if (S.flicker > 0) {
      S.flicker -= dt;
      k = Math.random() < 0.45 ? 0.2 + Math.random() * 0.45 : 1;
    }
    const s = useGame.getState();
    const p = s.phase === 'turn' ? s.holdProgress : 0;
    k *= 1 - p * 0.3;
    spot.current.intensity = 48 * k;
    fill.current.intensity = 1.8 * k;
    mats.bulb.emissiveIntensity = 8 * k + 0.4;
    mats.inner.emissiveIntensity = 0.7 * k;
  });

  return (
    <group ref={swing} position={[0, CEILING_Y, 0]}>
      <mesh position={[0, -0.04, 0]} material={mats.brass}>
        <cylinderGeometry args={[0.12, 0.12, 0.05, 24]} />
      </mesh>
      <mesh position={[0, -1.28, 0]} material={mats.cord}>
        <cylinderGeometry args={[0.009, 0.009, 2.5, 6]} />
      </mesh>
      <mesh position={[0, -2.55, 0]} material={mats.brass}>
        <cylinderGeometry args={[0.035, 0.05, 0.08, 16]} />
      </mesh>
      <mesh position={[0, -2.71, 0]} material={mats.shade}>
        <cylinderGeometry args={[0.07, 0.43, 0.3, 48, 1, true]} />
      </mesh>
      <mesh position={[0, -2.71, 0]} material={mats.inner}>
        <cylinderGeometry args={[0.068, 0.428, 0.298, 48, 1, true]} />
      </mesh>
      <mesh position={[0, -2.86, 0]} rotation-x={Math.PI / 2} material={mats.brass}>
        <torusGeometry args={[0.43, 0.012, 8, 64]} />
      </mesh>
      <mesh position={[0, -2.8, 0]} material={mats.bulb}>
        <sphereGeometry args={[0.07, 24, 16]} />
      </mesh>
      <spotLight
        ref={spot}
        position={[0, -2.78, 0]}
        angle={1.25}
        penumbra={0.45}
        intensity={48}
        distance={16}
        decay={2}
        color="#ffd6a0"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-camera-near={0.3}
        shadow-camera-far={10}
      />
      <object3D ref={target} position={[0, -8, 0]} />
      <pointLight ref={fill} position={[0, -2.7, 0]} intensity={1.8} distance={2.4} decay={2} color="#ffcf8a" />
    </group>
  );
}

const ACTIVE = ['turn', 'spinning', 'click', 'bang', 'reloading'];

export function Lights() {
  const amb = useRef<THREE.AmbientLight>(null!);
  const active = useRef<THREE.SpotLight>(null!);
  const activeTarget = useRef<THREE.Object3D>(null!);
  const st = useRef({ intensity: 0, pos: new THREE.Vector3(0, 3.3, 0) });

  useEffect(() => {
    active.current.target = activeTarget.current;
  }, []);

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const s = useGame.getState();
    amb.current.intensity = 0.34 + fx.flash * 6;

    const n = Math.max(1, s.phase === 'menu' ? s.setup.length : s.players.length);
    let target = 0;
    let idx = s.current;
    if (ACTIVE.includes(s.phase)) target = 24;
    if (s.phase === 'gameover' && s.winner !== null && s.winner >= 0) {
      target = 34;
      idx = s.winner;
    }
    const [dx, dz] = seatDir(idx, n);
    st.current.intensity = damp(st.current.intensity, target, 3, dt);
    st.current.pos.set(dx * (SEAT_R - 1.4), 3.4, dz * (SEAT_R - 1.4));
    active.current.position.lerp(st.current.pos, 1 - Math.exp(-4 * dt));
    activeTarget.current.position.set(dx * SEAT_R, HEAD_Y - 0.35, dz * SEAT_R);
    active.current.intensity = st.current.intensity;
    active.current.color.set(s.phase === 'gameover' ? '#ffd27a' : '#ffeedd');
  });

  return (
    <>
      <ambientLight ref={amb} intensity={0.34} color="#8f93b8" />
      <pointLight position={[-6.2, 3.2, -4.5]} color="#ff2244" intensity={24} distance={16} decay={2} />
      <pointLight position={[6.2, 3.2, -3.5]} color="#2a5cff" intensity={20} distance={16} decay={2} />
      <pointLight position={[0, 2.4, 6.5]} color="#ff7a3a" intensity={7} distance={12} decay={2} />
      <spotLight ref={active} position={[0, 3.4, 0]} angle={0.42} penumbra={0.85} intensity={0} distance={9} decay={2} color="#ffeedd" />
      <object3D ref={activeTarget} />
    </>
  );
}
