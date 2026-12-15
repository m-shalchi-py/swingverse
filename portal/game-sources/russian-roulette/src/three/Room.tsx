import { MeshReflectorMaterial } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { brickTexture, neonCylinderTexture, neonTexture, woodTexture } from './textures';
import { CEILING_Y } from './Lamp';

const HALF = 9;

function neonMat(map: THREE.Texture, mult: number) {
  return new THREE.MeshBasicMaterial({
    map,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: false,
    color: new THREE.Color(mult, mult, mult),
  });
}

export function Room() {
  const mats = useMemo(() => {
    const brick = brickTexture().clone();
    brick.repeat.set(4.5, 1.6);
    brick.needsUpdate = true;
    return {
      wall: new THREE.MeshStandardMaterial({ map: brick, color: '#7a625b', roughness: 0.95, envMapIntensity: 0.08 }),
      ceiling: new THREE.MeshStandardMaterial({ color: '#070506', roughness: 1, envMapIntensity: 0 }),
      crate: new THREE.MeshStandardMaterial({ map: woodTexture(), color: '#6a4a30', roughness: 0.85, envMapIntensity: 0.15 }),
      barrel: new THREE.MeshStandardMaterial({ color: '#3a1e12', roughness: 0.55, metalness: 0.35, envMapIntensity: 0.5 }),
      hoop: new THREE.MeshStandardMaterial({ color: '#1a1a1d', metalness: 0.9, roughness: 0.4, envMapIntensity: 0.6 }),
      pipe: new THREE.MeshStandardMaterial({ color: '#2a2622', metalness: 0.8, roughness: 0.5, envMapIntensity: 0.4 }),
    };
  }, []);

  const neon = useMemo(
    () => ({
      fa: neonMat(neonTexture('رولت روسی', '#ff1f3d', '#ffd9de', 'Vazirmatn, Tahoma, sans-serif', 1024, 320, 200), 2.2),
      ru: neonMat(neonTexture('РУССКАЯ РУЛЕТКА', '#35e6ff', '#e0fcff', 'Georgia, "Times New Roman", serif', 1024, 200, 96), 2),
      cyl: neonMat(neonCylinderTexture(), 2),
    }),
    [],
  );

  const redLight = useRef<THREE.PointLight>(null!);
  const cyanLight = useRef<THREE.PointLight>(null!);
  const st = useRef({ a: 0, b: 0 });

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const S = st.current;
    S.a -= dt;
    S.b -= dt;
    if (S.a < -2 && Math.random() < dt * 0.4) S.a = 0.35;
    if (S.b < -2 && Math.random() < dt * 0.25) S.b = 0.25;
    const ka = S.a > 0 ? (Math.random() < 0.5 ? 0.15 : 1) : 1;
    const kb = S.b > 0 ? (Math.random() < 0.5 ? 0.2 : 1) : 1;
    neon.fa.color.setScalar(2.2 * ka);
    neon.ru.color.setScalar(2 * kb);
    neon.cyl.color.setScalar(2 * kb);
    redLight.current.intensity = 14 * ka;
    cyanLight.current.intensity = 8 * kb;
  });

  const wallH = CEILING_Y;
  const crates: [number, number, number, number, number][] = [
    [-7.4, 0.45, -7.3, 0.9, 0.2],
    [-6.4, 0.4, -7.7, 0.8, -0.3],
    [-7.2, 1.3, -7.3, 0.8, 0.5],
    [7.3, 0.45, 6.9, 0.9, 0.1],
    [-7.6, 0.45, 6.6, 0.9, -0.4],
  ];
  const barrels: [number, number][] = [
    [7.3, -7.0],
    [6.4, -7.7],
    [7.7, -5.9],
  ];

  return (
    <group>
      {/* reflective floor */}
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[HALF * 2, HALF * 2]} />
        <MeshReflectorMaterial
          blur={[400, 120]}
          resolution={512}
          mixBlur={1}
          mixStrength={16}
          mixContrast={1}
          roughness={0.75}
          depthScale={1.2}
          minDepthThreshold={0.4}
          maxDepthThreshold={1.4}
          color="#1b1618"
          metalness={0.4}
          mirror={0}
        />
      </mesh>

      {/* walls */}
      <mesh position={[0, wallH / 2, -HALF]} material={mats.wall} receiveShadow>
        <planeGeometry args={[HALF * 2, wallH]} />
      </mesh>
      <mesh position={[0, wallH / 2, HALF]} rotation-y={Math.PI} material={mats.wall} receiveShadow>
        <planeGeometry args={[HALF * 2, wallH]} />
      </mesh>
      <mesh position={[-HALF, wallH / 2, 0]} rotation-y={Math.PI / 2} material={mats.wall} receiveShadow>
        <planeGeometry args={[HALF * 2, wallH]} />
      </mesh>
      <mesh position={[HALF, wallH / 2, 0]} rotation-y={-Math.PI / 2} material={mats.wall} receiveShadow>
        <planeGeometry args={[HALF * 2, wallH]} />
      </mesh>
      <mesh position={[0, wallH, 0]} rotation-x={Math.PI / 2} material={mats.ceiling}>
        <planeGeometry args={[HALF * 2, HALF * 2]} />
      </mesh>

      {/* pipes along the ceiling */}
      {[-2.5, 2.8].map((x) => (
        <mesh key={x} position={[x, wallH - 0.35, 0]} rotation-x={Math.PI / 2} material={mats.pipe}>
          <cylinderGeometry args={[0.07, 0.07, HALF * 2, 12]} />
        </mesh>
      ))}

      {/* neon signs */}
      <mesh position={[0, 3.5, -HALF + 0.03]} material={neon.fa}>
        <planeGeometry args={[5.4, 1.69]} />
      </mesh>
      <pointLight ref={redLight} position={[0, 3.4, -HALF + 1]} color="#ff1f3d" intensity={14} distance={8} decay={2} />

      <mesh position={[HALF - 0.03, 3.2, -1.2]} rotation-y={-Math.PI / 2} material={neon.ru}>
        <planeGeometry args={[4.6, 0.9]} />
      </mesh>
      <mesh position={[-HALF + 0.03, 3.1, -1.5]} rotation-y={Math.PI / 2} material={neon.cyl}>
        <planeGeometry args={[1.9, 1.9]} />
      </mesh>
      <pointLight ref={cyanLight} position={[HALF - 1, 3.1, -1.2]} color="#35e6ff" intensity={8} distance={7} decay={2} />

      {/* crates & barrels */}
      {crates.map(([x, y, z, s, r], i) => (
        <mesh key={i} position={[x, y, z]} rotation-y={r} material={mats.crate} castShadow receiveShadow>
          <boxGeometry args={[s, s, s]} />
        </mesh>
      ))}
      {barrels.map(([x, z], i) => (
        <group key={i} position={[x, 0.56, z]}>
          <mesh material={mats.barrel} castShadow receiveShadow>
            <cylinderGeometry args={[0.42, 0.42, 1.12, 24]} />
          </mesh>
          {[-0.4, 0, 0.4].map((y) => (
            <mesh key={y} position={[0, y, 0]} rotation-x={Math.PI / 2} material={mats.hoop}>
              <torusGeometry args={[0.425, 0.018, 8, 32]} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}
