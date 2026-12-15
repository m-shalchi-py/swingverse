import { Environment, Lightformer } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { Suspense } from 'react';
import { Lamp, Lights } from './Lamp';
import { Room } from './Room';
import { Table } from './Table';
import { Players } from './Avatar';
import { Weapon } from './Weapon';
import { Atmosphere, BloodMist, MuzzleFlash, PostFX, Smoke, Sparks } from './Effects';
import { CameraRig, Director } from './CameraRig';

export function Scene() {
  return (
    <Canvas
      shadows="percentage"
      dpr={[1, 1.6]}
      camera={{ position: [0, 3.4, 7.2], fov: 45, near: 0.05, far: 60 }}
      gl={{ antialias: false, powerPreference: 'high-performance', stencil: false }}
    >
      <color attach="background" args={['#060406']} />
      <fog attach="fog" args={['#060406', 8, 22]} />
      <Suspense fallback={null}>
        <Environment resolution={256} frames={1} environmentIntensity={0.8}>
          <Lightformer form="rect" intensity={3} color="#ffd9b0" position={[0, 5, 0]} scale={[4, 4, 1]} />
          <Lightformer form="rect" intensity={1.6} color="#ff3050" position={[-6, 2, -3]} scale={[6, 2, 1]} />
          <Lightformer form="rect" intensity={1.3} color="#3060ff" position={[6, 2, -3]} scale={[6, 2, 1]} />
          <Lightformer form="ring" intensity={1.1} color="#ffffff" position={[0, 2, 6]} scale={3} />
          <Lightformer form="rect" intensity={0.7} color="#ffffff" position={[0, 1, -6]} scale={[8, 1, 1]} />
          <Lightformer form="rect" intensity={0.5} color="#ffb070" position={[0, -3, 0]} scale={[6, 6, 1]} />
        </Environment>
        <Lights />
        <Lamp />
        <Room />
        <Table />
        <Players />
        <Weapon />
        <MuzzleFlash />
        <Sparks />
        <BloodMist />
        <Smoke />
        <Atmosphere />
        <CameraRig />
        <Director />
        <PostFX />
      </Suspense>
    </Canvas>
  );
}
