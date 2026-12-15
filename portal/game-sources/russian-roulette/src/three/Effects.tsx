import { Sparkles } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { Bloom, ChromaticAberration, EffectComposer, Noise, ToneMapping, Vignette } from '@react-three/postprocessing';
import { BloomEffect, ChromaticAberrationEffect, ToneMappingMode } from 'postprocessing';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { fx } from '../game/fx';
import { useGame } from '../game/store';
import { SEAT_R, seatDir } from '../game/constants';
import { flareTexture, glowTexture, smokeTexture } from './textures';
import { CIG_TIP } from './Table';

const tmpV = new THREE.Vector3();
const tmpW = new THREE.Vector3();

/* ------------------------------------------------------------------ */
export function MuzzleFlash() {
  const group = useRef<THREE.Group>(null!);
  const light = useRef<THREE.PointLight>(null!);
  const mats = useMemo(
    () => ({
      flare: new THREE.MeshBasicMaterial({
        map: flareTexture(),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
        color: new THREE.Color(7, 4.4, 2.4),
      }),
      glow: new THREE.SpriteMaterial({
        map: glowTexture(),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        color: new THREE.Color(9, 5.5, 2.6),
      }),
    }),
    [],
  );

  useFrame(() => {
    const f = fx.flash;
    light.current.position.copy(fx.muzzle);
    light.current.intensity = f * 95;
    const vis = f > 0.03;
    group.current.visible = vis;
    if (!vis) return;
    group.current.position.copy(fx.muzzle);
    group.current.quaternion.copy(fx.gunQuat);
    group.current.rotateX(Math.random() * Math.PI);
    const sc = (0.55 + f * 0.9) * Math.sqrt(fx.power);
    group.current.scale.set(sc * (0.8 + Math.random() * 0.5), sc, sc);
    mats.flare.opacity = Math.min(1, f * 1.6);
    mats.glow.opacity = Math.min(1, f * 1.6);
  });

  return (
    <>
      <group ref={group} visible={false}>
        <mesh material={mats.flare} position={[0.32, 0, 0]}>
          <planeGeometry args={[0.95, 0.48]} />
        </mesh>
        <mesh material={mats.flare} position={[0.32, 0, 0]} rotation-x={Math.PI / 2}>
          <planeGeometry args={[0.95, 0.48]} />
        </mesh>
        <sprite material={mats.glow} scale={[0.75, 0.75, 0.75]} />
      </group>
      <pointLight ref={light} color="#ffb070" intensity={0} distance={9} decay={2} />
    </>
  );
}

/* ------------------------------------------------------------------ */
function useBurst(N: number) {
  return useMemo(() => {
    const pos = new Float32Array(N * 3);
    const vel = new Float32Array(N * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    return { pos, vel, geo, age: 99, last: 0 };
  }, [N]);
}

export function Sparks() {
  const N = 90;
  const ref = useRef<THREE.Points>(null!);
  const b = useBurst(N);
  const mat = useMemo(
    () =>
      new THREE.PointsMaterial({
        map: glowTexture(),
        color: new THREE.Color(5, 2.6, 0.8),
        size: 0.06,
        sizeAttenuation: true,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  );

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    if (fx.bangCount !== b.last) {
      b.last = fx.bangCount;
      b.age = 0;
      const d = fx.shotDir;
      for (let i = 0; i < N; i++) {
        const sp = (2.5 + Math.random() * 6) * fx.power;
        b.pos[i * 3] = fx.shotMuzzle.x;
        b.pos[i * 3 + 1] = fx.shotMuzzle.y;
        b.pos[i * 3 + 2] = fx.shotMuzzle.z;
        b.vel[i * 3] = (d.x + (Math.random() - 0.5) * 0.9) * sp;
        b.vel[i * 3 + 1] = (d.y + (Math.random() - 0.5) * 0.9) * sp + 0.6;
        b.vel[i * 3 + 2] = (d.z + (Math.random() - 0.5) * 0.9) * sp;
      }
    }
    b.age += dt;
    const alive = b.age < 0.9;
    ref.current.visible = alive;
    if (!alive) return;
    for (let i = 0; i < N; i++) {
      b.vel[i * 3 + 1] -= 9.8 * dt;
      b.pos[i * 3] += b.vel[i * 3] * dt;
      b.pos[i * 3 + 1] += b.vel[i * 3 + 1] * dt;
      b.pos[i * 3 + 2] += b.vel[i * 3 + 2] * dt;
      if (b.pos[i * 3 + 1] < 0.01) {
        b.pos[i * 3 + 1] = 0.01;
        b.vel[i * 3 + 1] *= -0.3;
      }
    }
    b.geo.attributes.position.needsUpdate = true;
    mat.opacity = Math.max(0, 1 - b.age / 0.9);
  });

  return <points ref={ref} geometry={b.geo} material={mat} frustumCulled={false} visible={false} />;
}

export function BloodMist() {
  const N = 140;
  const ref = useRef<THREE.Points>(null!);
  const b = useBurst(N);
  const mat = useMemo(
    () =>
      new THREE.PointsMaterial({
        map: glowTexture(),
        color: '#9a0010',
        size: 0.055,
        sizeAttenuation: true,
        transparent: true,
        depthWrite: false,
      }),
    [],
  );

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    if (fx.bangCount !== b.last) {
      b.last = fx.bangCount;
      const victim = useGame.getState().victim;
      const head = victim !== null ? fx.heads[victim] : null;
      if (head) {
        head.getWorldPosition(tmpW);
        b.age = 0;
        const d = fx.shotDir;
        for (let i = 0; i < N; i++) {
          const sp = (1 + Math.random() * 3.2) * fx.power;
          b.pos[i * 3] = tmpW.x + (Math.random() - 0.5) * 0.12;
          b.pos[i * 3 + 1] = tmpW.y + (Math.random() - 0.5) * 0.12;
          b.pos[i * 3 + 2] = tmpW.z + (Math.random() - 0.5) * 0.12;
          b.vel[i * 3] = (d.x + (Math.random() - 0.5) * 1.3) * sp;
          b.vel[i * 3 + 1] = (d.y + (Math.random() - 0.2) * 1.2) * sp;
          b.vel[i * 3 + 2] = (d.z + (Math.random() - 0.5) * 1.3) * sp;
        }
      }
    }
    b.age += dt;
    const life = 1.6;
    const alive = b.age < life;
    ref.current.visible = alive;
    if (!alive) return;
    for (let i = 0; i < N; i++) {
      b.vel[i * 3] *= Math.exp(-0.8 * dt);
      b.vel[i * 3 + 2] *= Math.exp(-0.8 * dt);
      b.vel[i * 3 + 1] -= 9.8 * dt;
      b.pos[i * 3] += b.vel[i * 3] * dt;
      b.pos[i * 3 + 1] += b.vel[i * 3 + 1] * dt;
      b.pos[i * 3 + 2] += b.vel[i * 3 + 2] * dt;
      if (b.pos[i * 3 + 1] < 0.012) {
        b.pos[i * 3 + 1] = 0.012;
        b.vel[i * 3] = 0;
        b.vel[i * 3 + 1] = 0;
        b.vel[i * 3 + 2] = 0;
      }
    }
    b.geo.attributes.position.needsUpdate = true;
    mat.opacity = Math.min(1, (life - b.age) * 1.5) * 0.95;
  });

  return <points ref={ref} geometry={b.geo} material={mat} frustumCulled={false} visible={false} />;
}

/* ------------------------------------------------------------------ */
interface SmokeParticle {
  active: boolean;
  age: number;
  life: number;
  vel: THREE.Vector3;
  s0: number;
  s1: number;
  a0: number;
  rot: number;
  vr: number;
}

export function Smoke() {
  const MAX = 90;
  const group = useRef<THREE.Group>(null!);
  const sprites = useMemo(() => {
    const tex = smokeTexture();
    return Array.from({ length: MAX }, () => {
      const m = new THREE.SpriteMaterial({ map: tex, color: '#8a8580', transparent: true, depthWrite: false, opacity: 0 });
      const s = new THREE.Sprite(m);
      s.visible = false;
      return s;
    });
  }, []);
  const parts = useMemo<SmokeParticle[]>(
    () =>
      sprites.map(() => ({ active: false, age: 0, life: 1, vel: new THREE.Vector3(), s0: 0.1, s1: 0.5, a0: 0.4, rot: 0, vr: 0 })),
    [sprites],
  );
  const st = useRef({ next: 0, lastBang: 0, cig: 0, wisp: 0 });

  useEffect(() => {
    const g = group.current;
    sprites.forEach((s) => g.add(s));
    return () => {
      sprites.forEach((s) => g.remove(s));
    };
  }, [sprites]);

  const emit = (pos: THREE.Vector3, vel: THREE.Vector3, life: number, s0: number, s1: number, a0: number, color: string) => {
    const i = st.current.next;
    st.current.next = (i + 1) % MAX;
    const p = parts[i];
    const s = sprites[i];
    p.active = true;
    p.age = 0;
    p.life = life;
    p.vel.copy(vel);
    p.s0 = s0;
    p.s1 = s1;
    p.a0 = a0;
    p.rot = Math.random() * Math.PI * 2;
    p.vr = (Math.random() - 0.5) * 0.8;
    s.position.copy(pos);
    s.scale.setScalar(s0);
    s.visible = true;
    (s.material as THREE.SpriteMaterial).color.set(color);
  };

  useFrame((state, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const S = st.current;
    const t = state.clock.elapsedTime;

    if (fx.bangCount !== S.lastBang) {
      S.lastBang = fx.bangCount;
      const d = fx.shotDir;
      for (let k = 0; k < Math.round(30 * fx.power); k++) {
        const sp = 0.3 + Math.random() * 2.4;
        tmpV.set(
          d.x * sp + (Math.random() - 0.5) * 0.7,
          d.y * sp + Math.random() * 0.45,
          d.z * sp + (Math.random() - 0.5) * 0.7,
        );
        emit(fx.shotMuzzle, tmpV, 2.2 + Math.random() * 2.6, 0.12, 0.75 + Math.random() * 0.7, 0.5, '#a39d97');
      }
    }

    const since = performance.now() / 1000 - fx.bangTime;
    if (since < 6) {
      S.wisp -= dt;
      if (S.wisp <= 0) {
        S.wisp = 0.07;
        tmpV.set((Math.random() - 0.5) * 0.05, 0.22 + Math.random() * 0.15, (Math.random() - 0.5) * 0.05);
        emit(fx.muzzle, tmpV, 2.2, 0.035, 0.3, 0.38 * (1 - since / 6), '#bdb8b3');
      }
    }

    S.cig -= dt;
    if (S.cig <= 0) {
      S.cig = 0.24;
      tmpV.set((Math.random() - 0.5) * 0.03, 0.16 + Math.random() * 0.08, (Math.random() - 0.5) * 0.03);
      emit(CIG_TIP, tmpV, 3.4, 0.03, 0.38, 0.15, '#cfcac4');
    }

    for (let i = 0; i < MAX; i++) {
      const p = parts[i];
      if (!p.active) continue;
      const s = sprites[i];
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        s.visible = false;
        continue;
      }
      const u = p.age / p.life;
      p.vel.multiplyScalar(Math.exp(-1.6 * dt));
      p.vel.y += 0.22 * dt;
      p.vel.x += Math.sin(t * 1.3 + i) * 0.09 * dt;
      p.vel.z += Math.cos(t * 1.1 + i * 1.7) * 0.09 * dt;
      s.position.addScaledVector(p.vel, dt);
      const size = p.s0 + (p.s1 - p.s0) * (1 - Math.pow(1 - u, 2));
      s.scale.setScalar(size);
      const m = s.material as THREE.SpriteMaterial;
      m.opacity = p.a0 * Math.min(1, u * 8) * (1 - u);
      m.rotation = p.rot + p.vr * p.age;
    }
  });

  return <group ref={group} />;
}

/* ------------------------------------------------------------------ */
export function Atmosphere() {
  const phase = useGame((s) => s.phase);
  const winner = useGame((s) => s.winner);
  const n = useGame((s) => s.players.length);
  const showWinner = phase === 'gameover' && winner !== null && winner >= 0;
  const [wx, wz] = showWinner ? seatDir(winner!, n) : [0, 0];
  return (
    <>
      <Sparkles count={80} scale={[3.8, 2.6, 3.8]} position={[0, 2.0, 0]} size={1.6} speed={0.22} opacity={0.35} color="#ffdcae" noise={0.6} />
      {showWinner && (
        <Sparkles
          count={110}
          scale={[1.9, 2.6, 1.9]}
          position={[wx * SEAT_R, 1.5, wz * SEAT_R]}
          size={6}
          speed={0.6}
          opacity={1}
          color="#ffd36b"
          noise={1.2}
        />
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
export function PostFX() {
  const ca = useRef<ChromaticAberrationEffect>(null);
  const bloom = useRef<BloomEffect>(null);
  const caOffset = useMemo(() => new THREE.Vector2(0.0006, 0.0004), []);

  useFrame(() => {
    const s = useGame.getState();
    const p = s.phase === 'turn' ? s.holdProgress : 0;
    const v = 0.0005 + fx.aberration * 0.014 + p * p * 0.0028;
    if (ca.current) ca.current.offset.set(v, v * 0.7);
    if (bloom.current) bloom.current.intensity = 0.95 + fx.flash * 2.5 + p * 0.35;
  });

  return (
    <EffectComposer multisampling={4}>
      <ChromaticAberration ref={ca} offset={caOffset} radialModulation={false} modulationOffset={0} />
      <Bloom ref={bloom} mipmapBlur intensity={0.95} luminanceThreshold={0.85} luminanceSmoothing={0.3} radius={0.75} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <Vignette offset={0.25} darkness={0.8} eskil={false} />
      <Noise premultiply opacity={0.25} />
    </EffectComposer>
  );
}
