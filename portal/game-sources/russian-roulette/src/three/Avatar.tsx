import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { memo, useEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useGame } from '../game/store';
import { fx } from '../game/fx';
import { SEAT_R, TABLE_Y, faNum, seatAngle } from '../game/constants';
import { fabricBump, pinstripe, skinBump } from './charTextures';
import { splatTexture, woodTexture } from './textures';

type V3 = [number, number, number];
const TAU = Math.PI * 2;
const damp = THREE.MathUtils.damp;
const clamp = THREE.MathUtils.clamp;
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/* ================================================================== */
/*  Character looks                                                    */
/* ================================================================== */
type HairStyle = 'slick' | 'short' | 'long' | 'curly' | 'bald' | 'bun';
type Beard = 'none' | 'stubble' | 'beard' | 'goatee' | 'mustache';
type Neck = 'tie' | 'bow' | 'open' | 'turtle';

interface Look {
  female: boolean;
  skin: string;
  lip: string;
  hair: string;
  hairStyle: HairStyle;
  beard: Beard;
  eye: string;
  glasses: 'none' | 'round' | 'shades';
  scar: boolean;
  jacket: string;
  shirt: string;
  pants: string;
  neck: Neck;
  vest: boolean;
  rolled: boolean;
  leather: boolean;
  pinstripe: boolean;
  hat: 'none' | 'fedora' | 'cap';
  hatColor: string;
  watch: boolean;
}

const LOOKS: Look[] = [
  { female: false, skin: '#dfaa83', lip: '#b4776a', hair: '#17110d', hairStyle: 'slick', beard: 'stubble', eye: '#3a2a1c', glasses: 'none', scar: true, jacket: '#1d1e27', shirt: '#ebe6dc', pants: '#15161b', neck: 'tie', vest: false, rolled: false, leather: false, pinstripe: true, hat: 'fedora', hatColor: '#121116', watch: true },
  { female: true, skin: '#efc3a2', lip: '#a8324a', hair: '#3b1b14', hairStyle: 'long', beard: 'none', eye: '#2f6b52', glasses: 'none', scar: false, jacket: '#5d1224', shirt: '#17171b', pants: '#111115', neck: 'open', vest: false, rolled: false, leather: false, pinstripe: false, hat: 'none', hatColor: '#000', watch: false },
  { female: false, skin: '#8a5a3c', lip: '#6a3a2a', hair: '#0d0a09', hairStyle: 'short', beard: 'beard', eye: '#1f130a', glasses: 'round', scar: false, jacket: '#3a2b24', shirt: '#cdd5dc', pants: '#1e2230', neck: 'tie', vest: true, rolled: true, leather: false, pinstripe: false, hat: 'cap', hatColor: '#2a2a30', watch: true },
  { female: true, skin: '#c98f69', lip: '#7a2230', hair: '#100c0b', hairStyle: 'bun', beard: 'none', eye: '#3a2414', glasses: 'none', scar: true, jacket: '#1a2a24', shirt: '#1e1e23', pants: '#101216', neck: 'turtle', vest: false, rolled: false, leather: true, pinstripe: false, hat: 'none', hatColor: '#000', watch: false },
  { female: false, skin: '#efc8a8', lip: '#b07468', hair: '#b88b4a', hairStyle: 'curly', beard: 'goatee', eye: '#4b7aa3', glasses: 'none', scar: false, jacket: '#4a2218', shirt: '#d6d0c4', pants: '#1a1612', neck: 'open', vest: false, rolled: false, leather: true, pinstripe: false, hat: 'none', hatColor: '#000', watch: false },
  { female: true, skin: '#6e4631', lip: '#4f1722', hair: '#120e0d', hairStyle: 'curly', beard: 'none', eye: '#2a160c', glasses: 'round', scar: false, jacket: '#d9d3c8', shirt: '#a31d38', pants: '#17171c', neck: 'open', vest: false, rolled: false, leather: false, pinstripe: false, hat: 'none', hatColor: '#000', watch: true },
  { female: false, skin: '#cfa585', lip: '#a8776a', hair: '#8a8a8e', hairStyle: 'short', beard: 'mustache', eye: '#5b6a73', glasses: 'none', scar: false, jacket: '#34363d', shirt: '#e5e0d6', pants: '#1b1c21', neck: 'bow', vest: false, rolled: false, leather: false, pinstripe: true, hat: 'fedora', hatColor: '#5a4a3a', watch: false },
  { female: false, skin: '#b98660', lip: '#8a5846', hair: '#1a1412', hairStyle: 'bald', beard: 'beard', eye: '#2b1a10', glasses: 'shades', scar: false, jacket: '#18181c', shirt: '#1d1d22', pants: '#131317', neck: 'turtle', vest: false, rolled: false, leather: false, pinstripe: false, hat: 'none', hatColor: '#000', watch: true },
];

/* ================================================================== */
/*  Shared geometry                                                    */
/* ================================================================== */
function poly(points: [number, number][], depth: number) {
  const s = new THREE.Shape();
  points.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  return depth > 0 ? new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }) : new THREE.ShapeGeometry(s);
}

const torsoProfile = new THREE.SplineCurve(
  (
    [
      [0.001, 0.56],
      [0.14, 0.58],
      [0.172, 0.64],
      [0.158, 0.76],
      [0.15, 0.84],
      [0.16, 0.93],
      [0.168, 1.04],
      [0.165, 1.12],
      [0.148, 1.19],
      [0.1, 1.235],
      [0.06, 1.262],
      [0.001, 1.272],
    ] as [number, number][]
  ).map(([r, y]) => new THREE.Vector2(r, y)),
);

const G = {
  sphere: new THREE.SphereGeometry(1, 22, 16),
  cap90: new THREE.SphereGeometry(1, 28, 16, 0, TAU, 0, Math.PI / 2),
  lid: new THREE.SphereGeometry(1, 18, 10, 0, TAU, 0, Math.PI * 0.6),
  lowLid: new THREE.SphereGeometry(1, 18, 8, 0, TAU, Math.PI * 0.62, Math.PI * 0.38),
  bowl: new THREE.SphereGeometry(1, 26, 12, 0, TAU, Math.PI * 0.68, Math.PI * 0.32),
  torso: new THREE.LatheGeometry(torsoProfile.getPoints(40), 36),
  lapelL: poly([[0.012, 1.235], [0.118, 1.19], [0.094, 1.06], [0.048, 0.93], [0.012, 0.88]], 0.012),
  lapelR: poly([[-0.012, 1.235], [-0.118, 1.19], [-0.094, 1.06], [-0.048, 0.93], [-0.012, 0.88]], 0.012),
  shirtV: poly([[-0.078, 1.236], [0.078, 1.236], [0, 0.88]], 0),
  skinV: poly([[-0.054, 1.24], [0.054, 1.24], [0, 1.1]], 0),
  tieBlade: poly([[-0.017, 1.17], [0.017, 1.17], [0.03, 0.94], [0, 0.885], [-0.03, 0.94]], 0.008),
};

function buildChair() {
  const parts: THREE.BufferGeometry[] = [];
  const add = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    parts.push(g);
  };
  add(0.56, 0.06, 0.54, 0, 0.5, -0.02);
  [
    [-0.24, 0.2],
    [0.24, 0.2],
    [-0.24, -0.24],
    [0.24, -0.24],
  ].forEach(([lx, lz]) => add(0.045, 0.5, 0.045, lx, 0.25, lz));
  [-0.24, 0.24].forEach((lx) => add(0.05, 0.68, 0.05, lx, 0.84, -0.26));
  [-0.13, 0, 0.13].forEach((lx) => add(0.07, 0.3, 0.02, lx, 1.0, -0.265));
  add(0.62, 0.07, 0.07, 0, 1.2, -0.265);
  add(0.5, 0.02, 0.02, 0, 0.2, 0.2);
  add(0.5, 0.02, 0.02, 0, 0.2, -0.24);
  add(0.02, 0.02, 0.44, -0.24, 0.2, -0.02);
  add(0.02, 0.02, 0.44, 0.24, 0.2, -0.02);
  return mergeGeometries(parts)!;
}

let sharedCache: {
  chair: THREE.BufferGeometry;
  chip: THREE.BufferGeometry;
  chipWhite: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  liquid: THREE.BufferGeometry;
  ice: THREE.BufferGeometry;
  mats: { glass: THREE.Material; liquid: THREE.Material; ice: THREE.Material; white: THREE.Material };
} | null = null;

function getShared() {
  if (sharedCache) return sharedCache;
  const colored: THREE.BufferGeometry[] = [];
  const white: THREE.BufferGeometry[] = [];
  (
    [
      [0.33, 1.12, 6],
      [0.45, 1.22, 4],
      [0.27, 1.27, 3],
    ] as [number, number, number][]
  ).forEach(([sx, sz, count]) => {
    for (let k = 0; k < count; k++) {
      const g = new THREE.CylinderGeometry(0.05, 0.05, 0.014, 24);
      g.translate(sx, TABLE_Y + 0.008 + k * 0.0155, sz);
      (k % 3 === 2 ? white : colored).push(g);
    }
  });
  const glassParts = [new THREE.CylinderGeometry(0.048, 0.042, 0.115, 24, 1, true), new THREE.CylinderGeometry(0.042, 0.042, 0.016, 24)];
  glassParts[0].translate(-0.37, TABLE_Y + 0.058, 1.12);
  glassParts[1].translate(-0.37, TABLE_Y + 0.008, 1.12);
  const liq = new THREE.CylinderGeometry(0.044, 0.041, 0.04, 24);
  liq.translate(-0.37, TABLE_Y + 0.036, 1.12);
  const bodyB = new THREE.CylinderGeometry(0.034, 0.036, 0.15, 20);
  bodyB.translate(-0.6, TABLE_Y + 0.075, 1.02);
  const neckB = new THREE.CylinderGeometry(0.012, 0.018, 0.075, 14);
  neckB.translate(-0.6, TABLE_Y + 0.185, 1.02);
  const ice = new THREE.BoxGeometry(0.03, 0.03, 0.03);
  ice.rotateX(0.3);
  ice.rotateY(0.5);
  ice.translate(-0.362, TABLE_Y + 0.06, 1.12);

  sharedCache = {
    chair: buildChair(),
    chip: mergeGeometries(colored)!,
    chipWhite: mergeGeometries(white)!,
    glass: mergeGeometries(glassParts)!,
    liquid: mergeGeometries([liq, bodyB, neckB])!,
    ice,
    mats: {
      glass: new THREE.MeshStandardMaterial({ color: '#d8ecff', transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, envMapIntensity: 2.2, depthWrite: false }),
      liquid: new THREE.MeshStandardMaterial({ color: '#b8661c', emissive: '#5a2a05', emissiveIntensity: 0.5, transparent: true, opacity: 0.88, roughness: 0.1 }),
      ice: new THREE.MeshStandardMaterial({ color: '#eaf7ff', transparent: true, opacity: 0.45, roughness: 0.05 }),
      white: new THREE.MeshStandardMaterial({ color: '#ece6dc', roughness: 0.5, envMapIntensity: 0.4 }),
    },
  };
  return sharedCache;
}

/* ================================================================== */
/*  Small building blocks                                              */
/* ================================================================== */
function Ball({ p, s, m, r, shadow }: { p: V3; s: number | V3; m: THREE.Material; r?: V3; shadow?: boolean }) {
  return <mesh geometry={G.sphere} position={p} scale={s} rotation={r} material={m} castShadow={shadow} />;
}

function Seg({ a, b, r1, r2, m, joint = true }: { a: V3; b: V3; r1: number; r2: number; m: THREE.Material; joint?: boolean }) {
  const A = new THREE.Vector3(...a);
  const B = new THREE.Vector3(...b);
  const dir = B.clone().sub(A);
  const len = dir.length();
  const q = new THREE.Quaternion().setFromUnitVectors(Y_AXIS, dir.normalize());
  const mid = A.clone().add(B).multiplyScalar(0.5);
  return (
    <>
      <mesh position={mid} quaternion={q} material={m} castShadow>
        <cylinderGeometry args={[r2, r1, len, 16, 1]} />
      </mesh>
      {joint && <Ball p={b} s={r2} m={m} shadow />}
    </>
  );
}

/** a torus ring wrapped around a forearm, yawed to follow its direction */
function Band({ p, yaw, r, tube, m }: { p: V3; yaw: number; r: number; tube: number; m: THREE.Material }) {
  return (
    <group position={p} rotation-y={yaw}>
      <mesh material={m}>
        <torusGeometry args={[r, tube, 8, 18]} />
      </mesh>
    </group>
  );
}

type Reg = (k: number) => (g: THREE.Group | null) => void;
const FINGER_X = [-0.036, -0.012, 0.012, 0.036];
const FP = [0.034, 0.038, 0.035, 0.028];
const FD = [0.024, 0.026, 0.024, 0.02];

function Hand({ h, side, skin, regP, regD }: { h: number; side: number; skin: THREE.Material; regP: Reg; regD: Reg }) {
  return (
    <group>
      <Ball p={[0, 0, 0.04]} s={[0.046, 0.013, 0.05]} m={skin} shadow />
      <Ball p={[0, -0.002, 0.006]} s={[0.034, 0.014, 0.026]} m={skin} />
      {FINGER_X.map((x, f) => (
        <group key={f} position={[x, 0, 0.085]} ref={regP(h * 5 + f)}>
          <mesh position={[0, 0, FP[f] / 2]} rotation-x={Math.PI / 2} material={skin}>
            <capsuleGeometry args={[0.0095, FP[f], 3, 6]} />
          </mesh>
          <group position={[0, 0, FP[f] + 0.003]} ref={regD(h * 5 + f)}>
            <mesh position={[0, 0, FD[f] / 2]} rotation-x={Math.PI / 2} material={skin}>
              <capsuleGeometry args={[0.0085, FD[f], 3, 6]} />
            </mesh>
          </group>
        </group>
      ))}
      <group position={[-side * 0.045, -0.002, 0.026]} rotation-y={-side * 0.55} ref={regP(h * 5 + 4)}>
        <mesh position={[0, 0, 0.014]} rotation-x={Math.PI / 2} material={skin}>
          <capsuleGeometry args={[0.0105, 0.026, 3, 6]} />
        </mesh>
        <group position={[0, 0, 0.034]} ref={regD(h * 5 + 4)}>
          <mesh position={[0, 0, 0.012]} rotation-x={Math.PI / 2} material={skin}>
            <capsuleGeometry args={[0.0095, 0.02, 3, 6]} />
          </mesh>
        </group>
      </group>
    </group>
  );
}

/* ================================================================== */
/*  Table props near each seat                                         */
/* ================================================================== */
function TableItems({ color }: { color: string }) {
  const sh = getShared();
  const chip = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.45, envMapIntensity: 0.6 }), [color]);
  return (
    <group>
      <mesh geometry={sh.chip} material={chip} castShadow receiveShadow />
      <mesh geometry={sh.chipWhite} material={sh.mats.white} castShadow receiveShadow />
      <mesh geometry={sh.glass} material={sh.mats.glass} />
      <mesh geometry={sh.liquid} material={sh.mats.liquid} />
      <mesh geometry={sh.ice} material={sh.mats.ice} />
    </group>
  );
}

/* ================================================================== */
/*  Avatar                                                             */
/* ================================================================== */
interface AvatarProps {
  index: number;
  count: number;
  name: string;
  color: string;
  alive: boolean;
  active: boolean;
  winner: boolean;
  survived: number;
  spinsLeft: number;
  showStats: boolean;
}

export const Avatar = memo(function Avatar({ index, count, name, color, alive, active, winner, survived, spinsLeft, showStats }: AvatarProps) {
  const L = LOOKS[index % LOOKS.length];
  const a = seatAngle(index, count);
  const x = Math.cos(a) * SEAT_R;
  const z = Math.sin(a) * SEAT_R;
  const rotY = Math.atan2(-x, -z);
  const jw = L.female ? 0.88 : 1;
  const sw = L.female ? 1.1 : 1.22; // torso width scale

  const fall = useRef<THREE.Group>(null!);
  const upper = useRef<THREE.Group>(null!);
  const chest = useRef<THREE.Mesh>(null!);
  const head = useRef<THREE.Group>(null!);
  const jaw = useRef<THREE.Group>(null!);
  const mouthIn = useRef<THREE.Mesh>(null!);
  const ring = useRef<THREE.Mesh>(null!);
  const splat = useRef<THREE.Mesh>(null!);
  const wound = useRef<THREE.Group>(null!);
  const label = useRef<HTMLDivElement>(null);
  const eyeG = useRef<(THREE.Group | null)[]>([]);
  const lidU = useRef<(THREE.Group | null)[]>([]);
  const browG = useRef<(THREE.Group | null)[]>([]);
  const pupil = useRef<(THREE.Mesh | null)[]>([]);
  const sweat = useRef<(THREE.Mesh | null)[]>([]);
  const prox = useRef<(THREE.Group | null)[]>([]);
  const dist = useRef<(THREE.Group | null)[]>([]);
  const handG = useRef<(THREE.Group | null)[]>([]);

  const regP: Reg = (k) => (g) => {
    prox.current[k] = g;
  };
  const regD: Reg = (k) => (g) => {
    dist.current[k] = g;
  };

  const M = useMemo(() => {
    const c = new THREE.Color(color);
    const skinC = new THREE.Color(L.skin);
    const fab = fabricBump(6, 6);
    const hairC = new THREE.Color(L.hair);
    const jacketMap = L.pinstripe && !L.leather ? pinstripe(L.jacket) : null;
    const cloth = (col: string, map: THREE.Texture | null = null) =>
      new THREE.MeshStandardMaterial({ color: map ? '#ffffff' : col, map, roughness: 0.86, bumpMap: fab, bumpScale: 0.7, envMapIntensity: 0.35 });
    return {
      skin: new THREE.MeshPhysicalMaterial({
        color: skinC.clone(),
        roughness: 0.55,
        sheen: 0.6,
        sheenColor: new THREE.Color('#ff8f78'),
        sheenRoughness: 0.45,
        bumpMap: skinBump(),
        bumpScale: 0.3,
        emissive: skinC.clone().multiplyScalar(0.1),
        side: THREE.DoubleSide,
        envMapIntensity: 0.5,
      }),
      skinDark: new THREE.MeshStandardMaterial({ color: skinC.clone().multiplyScalar(0.62).lerp(new THREE.Color('#6a2a22'), 0.25), roughness: 0.7 }),
      lip: new THREE.MeshStandardMaterial({ color: L.lip, roughness: 0.38, envMapIntensity: 0.8 }),
      hair: new THREE.MeshStandardMaterial({ color: hairC, roughness: L.hairStyle === 'slick' ? 0.28 : 0.5, metalness: 0.1, envMapIntensity: 1.1 }),
      hairD: new THREE.MeshStandardMaterial({ color: hairC, roughness: L.hairStyle === 'slick' ? 0.28 : 0.5, metalness: 0.1, envMapIntensity: 1.1, side: THREE.DoubleSide }),
      stubble: new THREE.MeshStandardMaterial({ color: hairC.clone().multiplyScalar(0.6), roughness: 1, transparent: true, opacity: 0.42, depthWrite: false }),
      sclera: new THREE.MeshStandardMaterial({ color: '#efe7de', roughness: 0.22, envMapIntensity: 1.2 }),
      iris: new THREE.MeshStandardMaterial({ color: L.eye, roughness: 0.18, envMapIntensity: 1.5 }),
      pupil: new THREE.MeshBasicMaterial({ color: '#000000' }),
      spark: new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5, 5), toneMapped: false }),
      teeth: new THREE.MeshStandardMaterial({ color: '#e8e2d4', roughness: 0.3 }),
      mouth: new THREE.MeshBasicMaterial({ color: '#1a0508' }),
      jacket: L.leather
        ? new THREE.MeshStandardMaterial({ color: L.jacket, roughness: 0.34, metalness: 0.08, envMapIntensity: 1.4 })
        : cloth(L.jacket, jacketMap),
      shirt: cloth(L.shirt),
      pants: cloth(L.pants),
      shoe: new THREE.MeshStandardMaterial({ color: '#0a0807', roughness: 0.22, metalness: 0.25, envMapIntensity: 1.3 }),
      sole: new THREE.MeshStandardMaterial({ color: '#1b130d', roughness: 0.8 }),
      gold: new THREE.MeshStandardMaterial({ color: '#e0b458', metalness: 1, roughness: 0.22, envMapIntensity: 1.7 }),
      strap: new THREE.MeshStandardMaterial({ color: '#1a0f09', roughness: 0.5 }),
      watchFace: new THREE.MeshStandardMaterial({ color: '#0b0d12', roughness: 0.1, metalness: 0.6, envMapIntensity: 2 }),
      accent: new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.28, roughness: 0.32, envMapIntensity: 0.9 }),
      hat: new THREE.MeshStandardMaterial({ color: L.hatColor, roughness: 0.92, bumpMap: fab, bumpScale: 0.5, envMapIntensity: 0.3, side: THREE.DoubleSide }),
      frame: new THREE.MeshStandardMaterial({ color: L.glasses === 'shades' ? '#050505' : '#caa14f', metalness: 1, roughness: 0.25, envMapIntensity: 1.6 }),
      lens: new THREE.MeshStandardMaterial({ color: '#050608', roughness: 0.04, metalness: 0.5, envMapIntensity: 3, side: THREE.DoubleSide }),
      scar: new THREE.MeshStandardMaterial({ color: skinC.clone().lerp(new THREE.Color('#c0605a'), 0.55), roughness: 0.6 }),
      sweat: new THREE.MeshStandardMaterial({ color: '#dff0ff', transparent: true, opacity: 0, roughness: 0.04, envMapIntensity: 3, depthWrite: false }),
      blood: new THREE.MeshStandardMaterial({ color: '#4a0008', roughness: 0.15, metalness: 0.1, envMapIntensity: 1.5 }),
      wood: new THREE.MeshStandardMaterial({ map: woodTexture(), color: '#7a4a2c', roughness: 0.6, envMapIntensity: 0.3 }),
      ring: new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(3), transparent: true, opacity: 0, toneMapped: false, side: THREE.DoubleSide }),
      splat: new THREE.MeshStandardMaterial({
        map: splatTexture(),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        roughness: 0.2,
        metalness: 0.1,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    };
  }, [color, L]);

  const C = useMemo(() => ({ skin: new THREE.Color(L.skin), pale: new THREE.Color('#cbbcae'), dead: new THREE.Color('#9a9a94') }), [L]);

  const flags = useRef({ alive, active, winner });
  flags.current = { alive, active, winner };

  const sim = useRef({
    tilt: 0,
    vel: 0,
    dead: false,
    deadTime: 0,
    splat: 0,
    ring: 0,
    wound: 0,
    fear: 0,
    shock: 0,
    relief: 0,
    mouth: 0,
    lid: 0.72,
    blinkT: 1.5 + Math.random() * 3,
    blinkAmt: 0,
    gx: 0,
    gp: 0,
    lean: 0,
    headPitch: 0,
    lastShot: useGame.getState().shotId,
    lastClick: useGame.getState().clickId,
  });
  const tmp = useMemo(() => ({ v: new THREE.Vector3(), w: new THREE.Vector3(), g: new THREE.Vector3() }), []);

  useEffect(() => {
    fx.heads[index] = head.current;
    const h = head.current;
    return () => {
      if (fx.heads[index] === h) fx.heads[index] = null;
    };
  }, [index]);

  useFrame((state, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const t = state.clock.elapsedTime;
    const S = sim.current;
    const F = flags.current;
    const g = useGame.getState();
    const isAlive = F.alive;

    if (!isAlive && !S.dead) {
      S.dead = true;
      S.deadTime = 0;
      S.vel = 3.2;
    }
    if (isAlive && S.dead) {
      S.dead = false;
      S.tilt = 0;
      S.vel = 0;
      S.headPitch = 0;
      S.splat = 0;
      S.wound = 0;
      S.fear = 0;
      S.shock = 0;
    }

    if (g.shotId !== S.lastShot) {
      S.lastShot = g.shotId;
      if (isAlive) S.shock = 1;
    }
    if (g.clickId !== S.lastClick) {
      S.lastClick = g.clickId;
      if (F.active && isAlive) S.relief = 1;
    }

    /* ---- emotional state ---- */
    const p = F.active && isAlive && g.phase === 'turn' ? g.holdProgress : 0;
    let fearT = 0;
    if (isAlive && (g.phase === 'turn' || g.phase === 'spinning' || g.phase === 'click' || g.phase === 'bang' || g.phase === 'reloading')) {
      fearT = F.active ? 0.28 + g.probability * 0.25 + p * 0.55 : 0.1 + g.probability * 0.22;
      if (g.phase === 'reloading') fearT *= 0.4;
    }
    S.fear = damp(S.fear, Math.min(1, fearT), 2.5, dt);
    S.shock = Math.max(0, S.shock - dt * 1.3);
    S.relief = Math.max(0, S.relief - dt * 0.5);
    const fear = Math.min(1, S.fear + p * 0.15);

    /* ---- death physics ---- */
    if (S.dead) {
      S.deadTime += dt;
      if (S.deadTime > 0.03) {
        S.vel += 7.5 * Math.sin(S.tilt + 0.18) * dt;
        S.tilt += S.vel * dt;
        const MAX = 1.48;
        if (S.tilt >= MAX) {
          S.tilt = MAX;
          S.vel = Math.abs(S.vel) > 0.5 ? -S.vel * 0.28 : 0;
        }
      }
      S.headPitch = damp(S.headPitch, -0.6, 12, dt);
      S.splat = damp(S.splat, S.deadTime > 0.7 ? 1 : 0, 2, dt);
      S.wound = damp(S.wound, S.deadTime > 0.04 ? 1 : 0, 6, dt);
    }
    fall.current.rotation.x = -S.tilt;

    /* ---- torso ---- */
    const leanT = -0.03 * fear - 0.12 * S.shock + 0.07 * S.relief + (F.winner ? -0.06 + Math.sin(t * 13) * 0.015 : 0);
    S.lean = damp(S.lean, S.dead ? 0 : leanT, 6, dt);
    const up = upper.current;
    up.rotation.x = S.lean;
    up.position.x = isAlive ? Math.sin(t * 47 + index) * p * 0.006 : 0;
    up.position.y = 0.6 + (F.winner ? Math.abs(Math.sin(t * 4.5)) * 0.05 : 0);
    const br = Math.sin(t * (1.9 + fear * 5.5 + index * 0.1)) * (0.007 + fear * 0.012);
    chest.current.scale.set(sw * (1 + br * 0.6), 1 + br, 0.76 * (1 + br * 0.8));

    /* ---- head orientation ---- */
    const h = head.current;
    h.rotation.order = 'YXZ';
    if (isAlive) {
      tmp.v.copy(fx.gunPos);
      h.parent!.worldToLocal(tmp.v);
      const dx = tmp.v.x - h.position.x;
      const dy = tmp.v.y - h.position.y;
      const dz = tmp.v.z - h.position.z;
      const yaw = clamp(Math.atan2(dx, dz), -0.9, 0.9);
      const pitch = clamp(-Math.atan2(dy, Math.hypot(dx, dz)), -0.45, 0.45);
      const nerv = Math.sin(t * 31 + index) * fear * fear * 0.012;
      h.rotation.y = damp(h.rotation.y, F.winner ? Math.sin(t * 1.5) * 0.4 : yaw + nerv, 4, dt);
      h.rotation.x = damp(h.rotation.x, F.winner ? -0.25 + Math.sin(t * 13) * 0.05 : pitch - S.shock * 0.3 + fear * 0.05, 5, dt);
      h.rotation.z = damp(h.rotation.z, F.winner ? Math.sin(t * 2) * 0.12 : Math.sin(t * 29) * fear * 0.012, 5, dt);
    } else {
      h.rotation.x = S.headPitch;
      h.rotation.y = damp(h.rotation.y, 0.35, 3, dt);
      h.rotation.z = damp(h.rotation.z, 0.1, 3, dt);
    }

    /* ---- face ---- */
    let mt = 0.015 + fear * 0.07 + p * 0.22 + S.shock * 0.5 + S.relief * 0.16;
    if (S.dead) mt = 0.42;
    if (F.winner) mt = 0.14 + (Math.sin(t * 13) * 0.5 + 0.5) * 0.12;
    S.mouth = damp(S.mouth, mt, 16, dt);
    jaw.current.rotation.x = S.mouth + (isAlive && fear > 0.35 ? Math.sin(t * 37 + index) * fear * 0.012 : 0);
    mouthIn.current.scale.y = 0.004 + S.mouth * 0.11;
    mouthIn.current.position.y = -0.0665 - S.mouth * 0.045;

    let open = 0.72 + fear * 0.55 + S.shock * 0.35;
    open *= 1 - S.relief * 0.9;
    if (S.dead) open = 0.02;
    if (F.winner) open = 0.4;
    S.lid = damp(S.lid, open, 18, dt);
    S.blinkT -= dt;
    if (S.blinkT <= 0 && isAlive) {
      S.blinkAmt = 1;
      S.blinkT = rnd(2, 5.5) * (1 - fear * 0.4);
    }
    S.blinkAmt = Math.max(0, S.blinkAmt - dt * 7);
    const closure = S.blinkAmt > 0 ? Math.sin((1 - S.blinkAmt) * Math.PI) : 0;
    const lidAngle = S.lid * (1 - closure);

    tmp.g.copy(fx.gunPos);
    h.worldToLocal(tmp.g);
    const gy = Math.atan2(tmp.g.x, tmp.g.z);
    const gpitch = Math.atan2(tmp.g.y - 0.02, Math.hypot(tmp.g.x, tmp.g.z));
    const look = isAlive && !F.winner;
    S.gx = damp(S.gx, look ? clamp(gy, -0.4, 0.4) : 0, 12, dt);
    S.gp = damp(S.gp, look ? clamp(gpitch, -0.3, 0.3) : 0, 12, dt);
    const pd = S.dead ? 1.6 : 1 + fear * 0.5 + S.shock * 0.3;
    const tilt = S.dead ? 0.35 : fear * 0.35 + S.shock * 0.4 - S.relief * 0.15;
    const raise = S.dead ? 0.004 : fear * 0.012 + S.shock * 0.012 + (F.winner ? 0.006 : 0);
    for (let i = 0; i < 2; i++) {
      const sd = i === 0 ? 1 : -1;
      const eg = eyeG.current[i];
      if (eg) eg.rotation.set(-S.gp, S.gx, 0);
      const lu = lidU.current[i];
      if (lu) lu.rotation.x = -lidAngle;
      const pu = pupil.current[i];
      if (pu) pu.scale.set(0.0052 * pd, 0.0052 * pd, 0.0035);
      const bg = browG.current[i];
      if (bg) {
        bg.rotation.z = -sd * tilt;
        bg.position.y = 0.058 + raise;
      }
    }

    // skin tone: pale with fear, grey in death
    const paleK = clamp(fear * 0.32 + S.shock * 0.1, 0, 0.7);
    M.skin.color.copy(C.skin).lerp(C.pale, paleK);
    if (S.dead) M.skin.color.lerp(C.dead, Math.min(0.6, S.deadTime * 0.4));

    // sweat
    const sw1 = clamp((fear - 0.25) * 2.2, 0, 1);
    M.sweat.opacity = sw1 * 0.85;
    for (let k = 0; k < 3; k++) {
      const d = sweat.current[k];
      if (!d) continue;
      d.visible = sw1 > 0.03 && !S.dead;
      if (!d.visible) continue;
      const px = [-0.05, 0.03, 0.078][k];
      const py = 0.105 - ((t * (0.12 + fear * 0.1) + k / 3) % 1) * 0.14;
      const surf = 0.13 * Math.sqrt(Math.max(0.05, 1 - (px / 0.118) ** 2 - (py / 0.14) ** 2));
      d.position.set(px, py, surf + 0.003);
    }

    // wound (after death)
    wound.current.visible = S.wound > 0.02;
    wound.current.scale.setScalar(0.2 + S.wound * 0.8);

    /* ---- hands ---- */
    const clench = Math.min(1, fear * 0.45 + p * 0.85 + S.shock * 0.35);
    for (let k = 0; k < 10; k++) {
      const P = prox.current[k];
      const D = dist.current[k];
      if (!P || !D) continue;
      const f = k % 5;
      const thumb = f === 4;
      const tap = k === 1 && isAlive && !F.active && fear > 0.12 ? Math.max(0, Math.sin(t * 8.5 + index)) * 0.3 * (0.3 + fear) : 0;
      P.rotation.x = (thumb ? 0.1 : 0.18 + f * 0.015) + clench * (thumb ? 0.5 : 1.1) + tap;
      D.rotation.x = 0.22 + clench * (thumb ? 0.6 : 1.25) + tap * 0.8;
    }
    for (let k = 0; k < 2; k++) {
      const hg = handG.current[k];
      if (!hg) continue;
      hg.rotation.z = Math.sin(t * 43 + k * 2) * fear * 0.04;
      hg.position.y = 1.0 + Math.sin(t * 51 + k) * fear * 0.0022;
    }

    /* ---- label / ring ---- */
    h.getWorldPosition(tmp.w);
    const camDist = state.camera.position.distanceTo(tmp.w);
    h.visible = camDist > 0.42;
    if (label.current) label.current.style.opacity = camDist < 0.9 ? '0' : '1';

    S.ring = damp(S.ring, (F.active && isAlive) || F.winner ? 1 : 0, 5, dt);
    ring.current.visible = S.ring > 0.01;
    M.ring.opacity = S.ring * (0.6 + Math.sin(t * 4) * 0.3);
    ring.current.scale.setScalar(0.92 + S.ring * 0.08 + Math.sin(t * 4) * 0.02);
    M.accent.emissiveIntensity = 0.28 + S.ring * 0.5;

    splat.current.visible = S.splat > 0.01;
    splat.current.scale.setScalar(0.25 + S.splat * 0.75);
    M.splat.opacity = S.splat * 0.95;
  });

  const sh = getShared();

  /* ------------------ hair ------------------ */
  const cap = (
    <mesh geometry={G.cap90} material={M.hairD} scale={[0.128, 0.152, 0.14]} position={[0, 0.004, -0.004]} rotation-x={-0.6} castShadow />
  );
  const sideburns = [1, -1].map((sd) => (
    <mesh key={sd} position={[sd * 0.114, 0.0, 0.03]} material={M.hair}>
      <boxGeometry args={[0.012, 0.05, 0.026]} />
    </mesh>
  ));
  const curls = useMemo(() => {
    const pts: V3[] = [];
    for (let k = 0; k < 22; k++) {
      const phi = k * 2.399;
      const cy = 1 - ((k + 0.5) / 22) * 1.15;
      const rr = Math.sqrt(1 - cy * cy);
      const px = Math.cos(phi) * rr * 0.134;
      const py = cy * 0.158;
      const pz = Math.sin(phi) * rr * 0.145;
      if (pz > 0.07 && py < 0.1) continue;
      pts.push([px, py, pz]);
    }
    return pts;
  }, []);

  let hair: ReactNode = null;
  switch (L.hairStyle) {
    case 'short':
      hair = (
        <>
          {cap}
          {sideburns}
        </>
      );
      break;
    case 'slick':
      hair = (
        <>
          {cap}
          {sideburns}
          <mesh position={[0, 0.118, 0.058]} rotation-z={Math.PI / 2} scale={[1, 1, 0.8]} material={M.hair}>
            <capsuleGeometry args={[0.024, 0.1, 6, 12]} />
          </mesh>
        </>
      );
      break;
    case 'long':
      hair = (
        <>
          {cap}
          <mesh position={[0, -0.16, -0.075]} scale={[1, 1, 0.75]} material={M.hair} castShadow>
            <capsuleGeometry args={[0.1, 0.17, 8, 16]} />
          </mesh>
          {[1, -1].map((sd) => (
            <group key={sd}>
              <mesh position={[sd * 0.118, -0.07, 0.01]} material={M.hair}>
                <capsuleGeometry args={[0.022, 0.14, 4, 10]} />
              </mesh>
              <mesh position={[sd * 0.07, 0.085, 0.108]} rotation-z={sd * 0.9} material={M.hair}>
                <capsuleGeometry args={[0.018, 0.07, 4, 10]} />
              </mesh>
            </group>
          ))}
        </>
      );
      break;
    case 'curly':
      hair = (
        <>
          {cap}
          {curls.map((pt, i) => (
            <Ball key={i} p={pt} s={0.032 + (i % 3) * 0.004} m={M.hair} shadow />
          ))}
          {sideburns}
        </>
      );
      break;
    case 'bun':
      hair = (
        <>
          {cap}
          <Ball p={[0, 0.17, -0.07]} s={0.056} m={M.hair} shadow />
          <mesh position={[0, 0.142, -0.06]} rotation-x={0.9} material={M.accent}>
            <torusGeometry args={[0.04, 0.006, 6, 18]} />
          </mesh>
        </>
      );
      break;
    default:
      hair = null;
  }

  const stubbleBowl = (
    <mesh geometry={G.bowl} material={L.beard === 'beard' ? M.hair : M.stubble} scale={[0.123 * jw, 0.146, 0.135]} position={[0, 0.03, 0.0]} />
  );
  const mustache = (
    <>
      {[1, -1].map((sd) => (
        <mesh key={sd} position={[sd * 0.016, -0.0525, 0.116]} rotation-z={Math.PI / 2 + sd * 0.28} material={M.hair}>
          <capsuleGeometry args={[0.0072, 0.03, 4, 8]} />
        </mesh>
      ))}
    </>
  );

  return (
    <group position={[x, 0, z]} rotation={[0, rotY, 0]}>
      <mesh ref={ring} rotation-x={-Math.PI / 2} position={[0, 0.015, 0.05]} material={M.ring}>
        <ringGeometry args={[0.55, 0.6, 64]} />
      </mesh>
      <mesh ref={splat} rotation-x={-Math.PI / 2} position={[0.1, 0.012, -1.62]} material={M.splat}>
        <planeGeometry args={[1.2, 1.2]} />
      </mesh>

      <TableItems color={color} />

      <group position={[0, 0, -0.24]}>
        <group ref={fall}>
          <group position={[0, 0, 0.24]}>
            <mesh geometry={sh.chair} material={M.wood} castShadow receiveShadow />

            {/* ---------------- legs (static) ---------------- */}
            <Ball p={[0, 0.6, -0.04]} s={[0.2, 0.105, 0.155]} m={M.pants} shadow />
            {[1, -1].map((sd) => (
              <group key={sd}>
                <Seg a={[sd * 0.11, 0.6, -0.03]} b={[sd * 0.13, 0.58, 0.42]} r1={0.088} r2={0.07} m={M.pants} />
                <Seg a={[sd * 0.13, 0.58, 0.42]} b={[sd * 0.13, 0.13, 0.47]} r1={0.066} r2={0.048} m={M.pants} joint={false} />
                <Ball p={[sd * 0.13, 0.12, 0.475]} s={0.05} m={M.pants} />
                <Ball p={[sd * 0.13, 0.058, 0.53]} s={[0.052, 0.044, 0.135]} m={M.shoe} shadow />
                <Ball p={[sd * 0.13, 0.05, 0.635]} s={[0.046, 0.034, 0.06]} m={M.shoe} />
                <mesh position={[sd * 0.13, 0.012, 0.55]} material={M.sole}>
                  <boxGeometry args={[0.1, 0.022, 0.27]} />
                </mesh>
                <mesh position={[sd * 0.13, 0.024, 0.435]} material={M.sole}>
                  <boxGeometry args={[0.07, 0.03, 0.06]} />
                </mesh>
              </group>
            ))}

            {/* ---------------- upper body (pivot at the hips) ---------------- */}
            <group ref={upper} position={[0, 0.6, -0.04]}>
              <group position={[0, -0.6, 0.04]}>
                {/* jacket / waistcoat torso */}
                <mesh ref={chest} geometry={G.torso} material={M.jacket} position={[0, 0, -0.04]} scale={[sw, 1, 0.76]} castShadow />

                {/* neck */}
                {L.neck === 'turtle' ? (
                  <mesh position={[0, 1.285, 0.0]} material={M.shirt}>
                    <cylinderGeometry args={[0.07, 0.078, 0.16, 20]} />
                  </mesh>
                ) : (
                  <mesh position={[0, 1.275, 0.006]} rotation-x={0.08} material={M.skin} castShadow>
                    <cylinderGeometry args={[0.052, 0.062, 0.15, 18]} />
                  </mesh>
                )}

                {/* shirt, lapels, neckwear */}
                {L.neck !== 'turtle' && !L.leather && (
                  <>
                    <mesh geometry={G.shirtV} position={[0, 0, 0.088]} material={M.shirt} />
                    <mesh geometry={G.lapelL} position={[0, 0, 0.083]} material={M.jacket} />
                    <mesh geometry={G.lapelR} position={[0, 0, 0.083]} material={M.jacket} />
                  </>
                )}
                {L.neck !== 'turtle' && L.leather && (
                  <>
                    <mesh geometry={G.shirtV} position={[0, 0, 0.09]} material={M.shirt} />
                    <mesh position={[0, 1.215, 0.02]} rotation-x={Math.PI / 2 - 0.15} material={M.jacket}>
                      <torusGeometry args={[0.078, 0.026, 10, 22]} />
                    </mesh>
                    <mesh position={[0, 0.98, 0.092]} material={M.gold}>
                      <boxGeometry args={[0.005, 0.36, 0.004]} />
                    </mesh>
                  </>
                )}
                {L.neck === 'open' && <mesh geometry={G.skinV} position={[0, 0, 0.0905]} material={M.skin} />}
                {L.neck !== 'turtle' &&
                  [1, -1].map((sd) => (
                    <mesh key={sd} position={[sd * 0.048, 1.222, 0.07]} rotation={[0.5, 0, sd * 0.4]} material={L.leather ? M.jacket : M.shirt}>
                      <boxGeometry args={[0.07, 0.012, 0.05]} />
                    </mesh>
                  ))}
                {L.neck === 'tie' && (
                  <>
                    <mesh geometry={G.tieBlade} position={[0, 0, 0.09]} material={M.accent} />
                    <mesh position={[0, 1.19, 0.1]} material={M.accent}>
                      <boxGeometry args={[0.04, 0.034, 0.024]} />
                    </mesh>
                  </>
                )}
                {L.neck === 'bow' && (
                  <group position={[0, 1.2, 0.1]}>
                    {[1, -1].map((sd) => (
                      <mesh key={sd} position={[sd * 0.034, 0, 0]} rotation-z={-sd * Math.PI / 2} material={M.accent}>
                        <coneGeometry args={[0.028, 0.06, 4]} />
                      </mesh>
                    ))}
                    <Ball p={[0, 0, 0.004]} s={0.012} m={M.accent} />
                  </group>
                )}
                {!L.leather && L.neck !== 'turtle' && (
                  <>
                    {[0.85, 0.77].map((yy, i) => (
                      <Ball key={i} p={[0, yy, 0.078 - i * 0.003]} s={0.0095} m={M.gold} />
                    ))}
                    <mesh position={[0.115, 1.03, 0.087]} rotation-z={0.1} material={M.pants}>
                      <boxGeometry args={[0.075, 0.007, 0.012]} />
                    </mesh>
                    <mesh position={[0.115, 1.045, 0.088]} rotation-z={0.1} material={M.accent}>
                      <boxGeometry args={[0.05, 0.026, 0.01]} />
                    </mesh>
                  </>
                )}

                {/* arms */}
                {[1, -1].map((sd, ai) => {
                  const wrist: V3 = [sd * 0.2, 1.01, 0.76];
                  const elbow: V3 = [sd * 0.3, 0.99, 0.35];
                  const slv = L.rolled ? M.shirt : M.jacket;
                  const yaw = -sd * 0.24;
                  return (
                    <group key={sd}>
                      <Ball p={[sd * 0.225 * (sw / 1.22), 1.15, -0.03]} s={0.076} m={M.jacket} shadow />
                      <Seg a={[sd * 0.225 * (sw / 1.22), 1.15, -0.03]} b={elbow} r1={0.066} r2={0.056} m={slv} />
                      {L.rolled ? (
                        <>
                          <Seg a={elbow} b={[sd * 0.263, 0.998, 0.53]} r1={0.056} r2={0.05} m={M.shirt} joint={false} />
                          <Band p={[sd * 0.263, 0.998, 0.53]} yaw={yaw} r={0.05} tube={0.013} m={M.shirt} />
                          <Seg a={[sd * 0.263, 0.998, 0.53]} b={wrist} r1={0.042} r2={0.034} m={M.skin} joint={false} />
                        </>
                      ) : (
                        <>
                          <Seg a={elbow} b={[sd * 0.205, 1.008, 0.72]} r1={0.056} r2={0.045} m={M.jacket} joint={false} />
                          <Band p={[sd * 0.203, 1.009, 0.725]} yaw={yaw} r={0.046} tube={0.013} m={M.shirt} />
                          <Seg a={[sd * 0.203, 1.009, 0.725]} b={wrist} r1={0.036} r2={0.034} m={M.skin} joint={false} />
                        </>
                      )}
                      {L.watch && sd === -1 && (
                        <group>
                          <Band p={[sd * 0.213, 1.009, 0.69]} yaw={yaw} r={0.0455} tube={0.0075} m={M.strap} />
                          <Ball p={[sd * 0.213, 1.056, 0.69]} s={[0.02, 0.006, 0.02]} m={M.watchFace} />
                          <mesh position={[sd * 0.213, 1.057, 0.69]} rotation-x={Math.PI / 2} material={M.gold}>
                            <torusGeometry args={[0.02, 0.003, 6, 20]} />
                          </mesh>
                        </group>
                      )}
                      <group
                        ref={(g) => {
                          handG.current[ai] = g;
                        }}
                        position={[wrist[0], 1.0, wrist[2] - 0.02]}
                        rotation-y={-sd * 0.15}
                      >
                        <Hand h={ai} side={sd} skin={M.skin} regP={regP} regD={regD} />
                      </group>
                    </group>
                  );
                })}

                {/* ---------------- head ---------------- */}
                <group ref={head} position={[0, 1.5, 0.03]}>
                  {/* skull, brow ridge, cheeks */}
                  <Ball p={[0, 0, 0]} s={[0.118, 0.14, 0.13]} m={M.skin} shadow />
                  <Ball p={[0, 0.054, 0.098]} s={[0.07, 0.012, 0.028]} m={M.skin} />
                  {[1, -1].map((sd) => (
                    <group key={sd}>
                      <Ball p={[sd * 0.068, -0.038, 0.074]} s={[0.036 * jw, 0.034, 0.03]} m={M.skin} />
                      <Ball p={[sd * 0.118, 0, -0.005]} s={[0.012, 0.03, 0.02]} m={M.skinDark} />
                      {L.female && (
                        <>
                          <Ball p={[sd * 0.122, -0.036, -0.005]} s={0.008} m={M.gold} />
                          <mesh position={[sd * 0.123, -0.058, -0.005]} rotation-y={Math.PI / 2} material={M.gold}>
                            <torusGeometry args={[0.014, 0.0025, 6, 16]} />
                          </mesh>
                        </>
                      )}
                    </group>
                  ))}

                  {/* nose */}
                  <mesh position={[0, 0.006, 0.124]} rotation-x={-0.32} material={M.skin}>
                    <capsuleGeometry args={[0.011, 0.05, 4, 10]} />
                  </mesh>
                  <Ball p={[0, -0.027, 0.139]} s={[0.018, 0.016, 0.02]} m={M.skin} />
                  {[1, -1].map((sd) => (
                    <group key={sd}>
                      <Ball p={[sd * 0.016, -0.033, 0.128]} s={[0.011, 0.012, 0.011]} m={M.skin} />
                      <Ball p={[sd * 0.009, -0.039, 0.145]} s={[0.0052, 0.003, 0.005]} m={M.skinDark} />
                    </group>
                  ))}

                  {/* eyes */}
                  {[1, -1].map((sd, i) => (
                    <group key={sd} position={[sd * 0.047, 0.022, 0.098]}>
                      <Ball p={[0, 0, -0.005]} s={[0.029, 0.027, 0.02]} m={M.skinDark} />
                      <group
                        ref={(g) => {
                          eyeG.current[i] = g;
                        }}
                      >
                        <Ball p={[0, 0, 0]} s={0.0195} m={M.sclera} />
                        <Ball p={[0, 0, 0.0168]} s={[0.0105, 0.0105, 0.0045]} m={M.iris} />
                        <mesh
                          ref={(m) => {
                            pupil.current[i] = m;
                          }}
                          geometry={G.sphere}
                          position={[0, 0, 0.0186]}
                          scale={[0.0052, 0.0052, 0.0035]}
                          material={M.pupil}
                        />
                        <Ball p={[0.0035, 0.0038, 0.0212]} s={0.0021} m={M.spark} />
                      </group>
                      <group
                        ref={(g) => {
                          lidU.current[i] = g;
                        }}
                      >
                        <mesh geometry={G.lid} scale={0.0214} material={M.skin} />
                      </group>
                      <mesh geometry={G.lowLid} scale={0.0214} material={M.skin} />
                    </group>
                  ))}

                  {/* brows */}
                  {[1, -1].map((sd, i) => (
                    <group
                      key={sd}
                      position={[sd * 0.047, 0.058, 0.108]}
                      ref={(g) => {
                        browG.current[i] = g;
                      }}
                    >
                      <mesh rotation-z={Math.PI / 2} scale={[1, 1, 0.7]} material={M.hair}>
                        <capsuleGeometry args={[L.female ? 0.0052 : 0.0075, 0.042, 4, 8]} />
                      </mesh>
                    </group>
                  ))}

                  {/* mouth */}
                  <mesh position={[0, -0.0605, 0.112]} rotation-z={Math.PI / 2} material={M.lip}>
                    <capsuleGeometry args={[0.0075, 0.028, 4, 10]} />
                  </mesh>
                  <mesh position={[0, -0.0665, 0.1035]} material={M.teeth}>
                    <boxGeometry args={[0.034, 0.008, 0.008]} />
                  </mesh>
                  <mesh ref={mouthIn} geometry={G.sphere} position={[0, -0.0665, 0.097]} scale={[0.03, 0.004, 0.016]} material={M.mouth} />
                  {L.beard === 'mustache' || L.beard === 'goatee' || L.beard === 'beard' ? mustache : null}

                  {/* lower jaw (opens) */}
                  <group ref={jaw} position={[0, -0.03, 0]}>
                    <Ball p={[0, -0.06, 0.012]} s={[0.088 * jw, 0.06, 0.09]} m={M.skin} shadow />
                    <Ball p={[0, -0.098, 0.07]} s={[0.03 * jw, 0.028, 0.03]} m={M.skin} />
                    <mesh position={[0, -0.0455, 0.108]} rotation-z={Math.PI / 2} material={M.lip}>
                      <capsuleGeometry args={[0.0088, 0.026, 4, 10]} />
                    </mesh>
                    {(L.beard === 'beard' || L.beard === 'stubble') && stubbleBowl}
                    {L.beard === 'goatee' && <Ball p={[0, -0.095, 0.082]} s={[0.026, 0.034, 0.024]} m={M.hair} />}
                    {L.beard === 'beard' && <Ball p={[0, -0.112, 0.08]} s={[0.04 * jw, 0.045, 0.036]} m={M.hair} />}
                  </group>

                  {/* scar */}
                  {L.scar && (
                    <mesh position={[-0.06, 0.04, 0.1]} rotation={[0, -0.5, 0.6]} material={M.scar}>
                      <capsuleGeometry args={[0.0028, 0.085, 3, 6]} />
                    </mesh>
                  )}

                  {/* glasses */}
                  {L.glasses !== 'none' && (
                    <group>
                      {[1, -1].map((sd) => (
                        <group key={sd} position={[sd * 0.047, 0.022, 0.13]}>
                          <mesh material={M.frame}>
                            <torusGeometry args={[L.glasses === 'shades' ? 0.034 : 0.031, L.glasses === 'shades' ? 0.0045 : 0.0032, 8, 26]} />
                          </mesh>
                          {L.glasses === 'shades' && (
                            <mesh position={[0, 0, 0.001]} material={M.lens}>
                              <circleGeometry args={[0.034, 24]} />
                            </mesh>
                          )}
                          <mesh position={[sd * 0.0575, 0.004, -0.06]} rotation-x={Math.PI / 2} material={M.frame}>
                            <cylinderGeometry args={[0.0025, 0.0025, 0.13, 6]} />
                          </mesh>
                        </group>
                      ))}
                      <mesh position={[0, 0.028, 0.131]} material={M.frame}>
                        <boxGeometry args={[0.032, 0.004, 0.004]} />
                      </mesh>
                    </group>
                  )}

                  {hair}

                  {/* hats */}
                  {L.hat === 'fedora' && (
                    <group position={[0, 0.098, -0.004]} rotation-x={-0.12}>
                      <mesh material={M.hat} castShadow>
                        <cylinderGeometry args={[0.215, 0.215, 0.012, 44]} />
                      </mesh>
                      <mesh position={[0, 0.062, 0]} material={M.hat} castShadow>
                        <cylinderGeometry args={[0.108, 0.136, 0.124, 34]} />
                      </mesh>
                      <mesh position={[0, 0.024, 0]} material={M.accent}>
                        <cylinderGeometry args={[0.1375, 0.1375, 0.03, 34]} />
                      </mesh>
                      <mesh position={[0, 0.125, 0]} scale={[1, 0.3, 1]} material={M.hat}>
                        <cylinderGeometry args={[0.07, 0.108, 0.02, 24]} />
                      </mesh>
                    </group>
                  )}
                  {L.hat === 'cap' && (
                    <group position={[0, 0.07, 0.0]}>
                      <mesh geometry={G.cap90} scale={[0.138, 0.085, 0.152]} position={[0, 0.03, 0]} rotation-x={-0.1} material={M.hat} castShadow />
                      <mesh position={[0, 0.03, 0.135]} rotation-x={0.28} material={M.hat}>
                        <boxGeometry args={[0.125, 0.008, 0.07]} />
                      </mesh>
                    </group>
                  )}

                  {/* sweat drops */}
                  {[0, 1, 2].map((k) => (
                    <mesh
                      key={k}
                      ref={(m) => {
                        sweat.current[k] = m;
                      }}
                      geometry={G.sphere}
                      scale={[0.006, 0.009, 0.006]}
                      material={M.sweat}
                      visible={false}
                    />
                  ))}

                  {/* wound (appears after death) */}
                  <group ref={wound} visible={false}>
                    <Ball p={[0.014, 0.07, 0.121]} s={[0.017, 0.017, 0.007]} m={M.blood} />
                    <mesh position={[0.016, 0.03, 0.123]} scale={[1, 1, 0.5]} material={M.blood}>
                      <capsuleGeometry args={[0.0055, 0.06, 4, 8]} />
                    </mesh>
                  </group>
                </group>
              </group>
            </group>
          </group>
        </group>
      </group>

      <Html position={[0, 2.12, 0]} center distanceFactor={7} zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
        <div ref={label} dir="rtl" className="label-3d flex flex-col items-center transition-opacity duration-300">
          <div
            className="flex items-center gap-2 rounded-full px-3.5 py-1.5 text-[15px] font-extrabold backdrop-blur-sm"
            style={{
              background: !alive ? 'rgba(20,20,20,0.75)' : winner ? 'rgba(60,40,0,0.8)' : 'rgba(10,6,8,0.72)',
              border: `1.5px solid ${!alive ? '#444' : winner ? '#ffd36b' : active ? color : 'rgba(255,255,255,0.14)'}`,
              boxShadow: active && alive ? `0 0 22px ${color}aa` : winner ? '0 0 26px #ffcc55aa' : 'none',
              color: !alive ? '#777' : '#fff',
            }}
          >
            {!alive ? (
              <span>💀</span>
            ) : winner ? (
              <span>👑</span>
            ) : (
              <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: color, boxShadow: `0 0 10px ${color}` }} />
            )}
            <span style={{ textDecoration: !alive ? 'line-through' : 'none' }}>{name}</span>
            {showStats && alive && (
              <span className="text-[11px] font-bold text-white/55">
                ✓{faNum(survived)}
                {spinsLeft > 0 ? ' · 🔄' : ''}
              </span>
            )}
          </div>
          {active && alive && (
            <div className="mt-1 text-lg leading-none pulse-soft" style={{ color, textShadow: `0 0 12px ${color}` }}>
              ▼
            </div>
          )}
        </div>
      </Html>
    </group>
  );
});

const ACTIVE_PHASES = ['turn', 'spinning', 'click', 'bang', 'reloading'];

export function Players() {
  const phase = useGame((s) => s.phase);
  const setup = useGame((s) => s.setup);
  const players = useGame((s) => s.players);
  const current = useGame((s) => s.current);
  const winner = useGame((s) => s.winner);
  const mode = useGame((s) => s.mode);

  const list = useMemo(
    () => (phase === 'menu' ? setup.map((p) => ({ ...p, alive: true, survived: 0, spinsLeft: 0 })) : players),
    [phase, setup, players],
  );

  return (
    <>
      {list.map((p, i) => (
        <Avatar
          key={p.id}
          index={i}
          count={list.length}
          name={p.name || '—'}
          color={p.color}
          alive={p.alive}
          active={ACTIVE_PHASES.includes(phase) && i === current}
          winner={phase === 'gameover' && i === winner}
          survived={p.survived}
          spinsLeft={mode === 'tactical' ? p.spinsLeft : 0}
          showStats={phase !== 'menu'}
        />
      ))}
    </>
  );
}
