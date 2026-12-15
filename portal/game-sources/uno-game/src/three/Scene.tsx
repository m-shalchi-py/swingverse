import { Suspense } from 'react';
import { Canvas } from '@react-three/fiber';
import { Bloom, EffectComposer, Noise, Vignette } from '@react-three/postprocessing';
import { World, type WorldProps } from './World';

/**
 * The 3D canvas: one shared render loop, bloom for the neon rim, vignette and
 * a touch of film grain so the table reads like a real place.
 */
export function Scene(props: WorldProps) {
  return (
    <Canvas
      dpr={[1, 1.8]}
      gl={{ antialias: true, powerPreference: 'high-performance', alpha: false }}
      camera={{ position: [0, 6.5, 9.1], fov: 46, near: 0.1, far: 90 }}
      onPointerMissed={() => props.onHoverCard(null)}
      style={{ touchAction: 'none' }}
    >
      <color attach="background" args={['#05060d']} />
      <fog attach="fog" args={['#070a16', 17, 44]} />
      <Suspense fallback={null}>
        <World {...props} />
      </Suspense>
      <EffectComposer multisampling={4}>
        <Bloom intensity={0.62} luminanceThreshold={0.8} luminanceSmoothing={0.22} mipmapBlur radius={0.7} />
        <Noise opacity={0.045} />
        <Vignette eskil={false} offset={0.24} darkness={0.95} />
      </EffectComposer>
    </Canvas>
  );
}
