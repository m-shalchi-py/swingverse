import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type RefObject } from 'react';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { fx } from '../game/fx';
import { audio } from '../game/audio';
import { GUN_AIM_Y, HEAD_Y, SEAT_R, TABLE_Y, WEAPON_SPEC, seatAngle, seatDir } from '../game/constants';
import { woodTexture } from './textures';

const STEP = Math.PI / 3;
const TAU = Math.PI * 2;
const damp = THREE.MathUtils.damp;
const PUMP_X = 0.62;
const PUMP_TRAVEL = 0.2;

function dampAngle(cur: number, target: number, lambda: number, dt: number) {
  let d = (target - cur) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return cur + d * (1 - Math.exp(-lambda * dt));
}

/* ------------------------------------------------------------------ */
/*  Revolver geometry                                                  */
/* ------------------------------------------------------------------ */
function makeDrumGeometry() {
  const R = 0.1;
  const holeR = 0.025;
  const holeDist = 0.058;
  const flute = 0.014;
  const shape = new THREE.Shape();
  const N = 144;
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * TAU;
    const local = ((t + Math.PI / 6) % (Math.PI / 3)) - Math.PI / 6;
    const w = 0.22;
    const dip = Math.abs(local) < w ? Math.pow(Math.cos((local / w) * (Math.PI / 2)), 2) : 0;
    const r = R - flute * dip;
    const x = Math.cos(t) * r;
    const y = Math.sin(t) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let k = 0; k < 6; k++) {
    const a = Math.PI / 2 + k * STEP;
    const hole = new THREE.Path();
    hole.absarc(Math.cos(a) * holeDist, Math.sin(a) * holeDist, holeR, 0, TAU, true);
    shape.holes.push(hole);
  }
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.2,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.005,
    bevelSegments: 3,
    curveSegments: 20,
  });
  geo.translate(0, 0, -0.1);
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function makeFrameGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0.165, 0.14);
  s.lineTo(-0.115, 0.14);
  s.quadraticCurveTo(-0.15, 0.14, -0.155, 0.11);
  s.lineTo(-0.165, -0.02);
  s.quadraticCurveTo(-0.172, -0.06, -0.16, -0.088);
  s.lineTo(-0.06, -0.108);
  s.quadraticCurveTo(-0.072, -0.218, 0.0, -0.218);
  s.quadraticCurveTo(0.078, -0.212, 0.075, -0.108);
  s.lineTo(0.13, -0.1);
  s.quadraticCurveTo(0.165, -0.095, 0.165, -0.05);
  s.lineTo(0.165, 0.14);

  const win = new THREE.Path();
  win.moveTo(-0.108, -0.086);
  win.lineTo(0.108, -0.086);
  win.lineTo(0.108, 0.122);
  win.lineTo(-0.108, 0.122);
  win.lineTo(-0.108, -0.086);
  s.holes.push(win);

  const tg = new THREE.Path();
  tg.moveTo(-0.042, -0.12);
  tg.quadraticCurveTo(-0.052, -0.198, 0.0, -0.198);
  tg.quadraticCurveTo(0.058, -0.192, 0.056, -0.12);
  tg.lineTo(-0.042, -0.12);
  s.holes.push(tg);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geo.translate(0, 0, -0.025);
  geo.computeVertexNormals();
  return geo;
}

function makeGripGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-0.075, -0.1);
  s.quadraticCurveTo(-0.085, -0.2, -0.13, -0.3);
  s.quadraticCurveTo(-0.16, -0.36, -0.2, -0.372);
  s.quadraticCurveTo(-0.25, -0.378, -0.256, -0.33);
  s.quadraticCurveTo(-0.246, -0.2, -0.2, -0.1);
  s.quadraticCurveTo(-0.18, -0.05, -0.152, -0.03);
  s.lineTo(-0.1, -0.06);
  s.lineTo(-0.075, -0.1);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.064,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 4,
    curveSegments: 20,
  });
  geo.translate(0, 0, -0.032);
  geo.computeVertexNormals();
  return geo;
}

/* ------------------------------------------------------------------ */
/*  Shotgun geometry                                                   */
/* ------------------------------------------------------------------ */
function makeReceiverGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-0.17, -0.02);
  s.lineTo(0.28, -0.02);
  s.quadraticCurveTo(0.33, -0.02, 0.33, 0.03);
  s.lineTo(0.33, 0.1);
  s.quadraticCurveTo(0.33, 0.135, 0.29, 0.135);
  s.lineTo(-0.1, 0.135);
  s.quadraticCurveTo(-0.17, 0.135, -0.17, 0.08);
  s.lineTo(-0.17, -0.02);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 3,
    curveSegments: 12,
  });
  geo.translate(0, 0, -0.025);
  geo.computeVertexNormals();
  return geo;
}

function makeStockGeometry() {
  const s = new THREE.Shape();
  s.moveTo(-0.15, 0.13);
  s.lineTo(-0.4, 0.118);
  s.quadraticCurveTo(-0.58, 0.108, -0.64, 0.085);
  s.lineTo(-0.67, -0.115);
  s.quadraticCurveTo(-0.668, -0.14, -0.64, -0.135);
  s.lineTo(-0.4, -0.05);
  s.lineTo(-0.27, -0.06);
  s.quadraticCurveTo(-0.265, -0.12, -0.255, -0.18);
  s.lineTo(-0.2, -0.18);
  s.lineTo(-0.15, -0.03);
  s.lineTo(-0.15, 0.13);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 4,
    curveSegments: 14,
  });
  geo.translate(0, 0, -0.025);
  geo.computeVertexNormals();
  return geo;
}

type Parts = {
  drum: RefObject<THREE.Group | null>;
  pump: RefObject<THREE.Group | null>;
  hammer: RefObject<THREE.Group | null>;
  trigger: RefObject<THREE.Group | null>;
};

type Mats = Record<'steel' | 'steelBright' | 'dark' | 'wood' | 'gold' | 'blued' | 'rubber' | 'shell', THREE.Material>;
type Geos = Record<'drum' | 'frame' | 'grip' | 'receiver' | 'stock', THREE.BufferGeometry>;

function RevolverModel({ geo, mats, parts }: { geo: Geos; mats: Mats; parts: Parts }) {
  const screws: [number, number][] = [
    [-0.13, 0.05],
    [0.125, -0.06],
    [-0.125, -0.07],
  ];
  return (
    <group>
      <mesh geometry={geo.frame} material={mats.steel} castShadow receiveShadow />
      <mesh position={[0.365, 0.075, 0]} rotation={[0, 0, -Math.PI / 2]} material={mats.steel} castShadow>
        <cylinderGeometry args={[0.034, 0.036, 0.4, 32]} />
      </mesh>
      <mesh position={[0.566, 0.075, 0]} rotation={[0, 0, -Math.PI / 2]} material={mats.dark}>
        <cylinderGeometry args={[0.017, 0.017, 0.008, 20]} />
      </mesh>
      <mesh position={[0.565, 0.075, 0]} rotation={[0, Math.PI / 2, 0]} material={mats.steelBright}>
        <torusGeometry args={[0.026, 0.0075, 10, 32]} />
      </mesh>
      <mesh position={[0.355, 0.117, 0]} material={mats.steel} castShadow>
        <boxGeometry args={[0.42, 0.018, 0.026]} />
      </mesh>
      <mesh position={[0.54, 0.136, 0]} material={mats.steel}>
        <boxGeometry args={[0.035, 0.03, 0.008]} />
      </mesh>
      <mesh position={[-0.1, 0.148, 0]} material={mats.steel}>
        <boxGeometry args={[0.03, 0.014, 0.03]} />
      </mesh>
      <mesh position={[0.31, 0.028, 0]} rotation={[0, 0, -Math.PI / 2]} material={mats.steel} castShadow>
        <cylinderGeometry args={[0.022, 0.022, 0.29, 24]} />
      </mesh>
      <mesh position={[0.31, 0.052, 0]} material={mats.steel}>
        <boxGeometry args={[0.29, 0.045, 0.03]} />
      </mesh>
      <mesh position={[0.135, 0.017, 0]} rotation={[0, 0, -Math.PI / 2]} material={mats.steelBright}>
        <cylinderGeometry args={[0.011, 0.011, 0.05, 12]} />
      </mesh>
      <group ref={parts.drum} position={[0, 0.017, 0]}>
        <mesh geometry={geo.drum} material={mats.steelBright} castShadow receiveShadow />
      </group>
      <group ref={parts.hammer} position={[-0.15, 0.07, 0]}>
        <mesh position={[-0.008, 0.035, 0]} material={mats.steel}>
          <boxGeometry args={[0.035, 0.08, 0.022]} />
        </mesh>
        <mesh position={[-0.035, 0.078, 0]} rotation={[0, 0, 0.45]} material={mats.steel}>
          <boxGeometry args={[0.055, 0.018, 0.03]} />
        </mesh>
      </group>
      <group ref={parts.trigger} position={[0.012, -0.11, 0]}>
        <mesh position={[-0.004, -0.032, 0]} rotation={[0, 0, -0.25]} material={mats.gold}>
          <boxGeometry args={[0.014, 0.062, 0.012]} />
        </mesh>
      </group>
      <mesh geometry={geo.grip} material={mats.wood} castShadow />
      {[1, -1].map((side) => (
        <mesh key={side} position={[-0.18, -0.25, side * 0.046]} rotation={[Math.PI / 2, 0, 0]} material={mats.gold}>
          <cylinderGeometry args={[0.018, 0.018, 0.006, 24]} />
        </mesh>
      ))}
      {screws.map(([x, y], i) =>
        [1, -1].map((side) => (
          <mesh key={`${i}_${side}`} position={[x, y, side * 0.032]} rotation={[Math.PI / 2, 0, 0]} material={mats.steelBright}>
            <cylinderGeometry args={[0.007, 0.007, 0.004, 12]} />
          </mesh>
        )),
      )}
    </group>
  );
}

function ShotgunModel({ geo, mats, parts }: { geo: Geos; mats: Mats; parts: Parts }) {
  return (
    <group>
      {/* receiver & stock */}
      <mesh geometry={geo.receiver} material={mats.blued} castShadow receiveShadow />
      <mesh geometry={geo.stock} material={mats.wood} castShadow receiveShadow />
      <mesh position={[-0.668, -0.012, 0]} rotation={[0, 0, 0.06]} material={mats.rubber}>
        <boxGeometry args={[0.022, 0.25, 0.062]} />
      </mesh>
      {/* ejection port + loading port with a red shell */}
      {[1, -1].map((sd) => (
        <mesh key={sd} position={[0.1, 0.078, sd * 0.0315]} material={mats.dark}>
          <boxGeometry args={[0.17, 0.034, 0.003]} />
        </mesh>
      ))}
      <mesh position={[0.1, -0.021, 0]} material={mats.dark}>
        <boxGeometry args={[0.1, 0.004, 0.034]} />
      </mesh>
      <mesh position={[0.09, -0.032, 0]} rotation={[0, 0, -1.25]} material={mats.shell}>
        <cylinderGeometry args={[0.0125, 0.0125, 0.06, 14]} />
      </mesh>
      <mesh position={[0.1, -0.051, 0]} rotation={[0, 0, -1.25]} material={mats.gold}>
        <cylinderGeometry args={[0.0128, 0.0128, 0.014, 14]} />
      </mesh>
      {/* cross pins */}
      {[
        [-0.08, 0.05],
        [0.22, 0.012],
      ].map(([x, y], i) => (
        <mesh key={i} position={[x, y, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.gold}>
          <cylinderGeometry args={[0.0065, 0.0065, 0.07, 10]} />
        </mesh>
      ))}
      {/* barrel */}
      <mesh position={[0.66, 0.085, 0]} rotation={[0, 0, -Math.PI / 2]} material={mats.blued} castShadow>
        <cylinderGeometry args={[0.027, 0.027, 1.0, 28]} />
      </mesh>
      <mesh position={[1.162, 0.085, 0]} rotation={[0, 0, -Math.PI / 2]} material={mats.dark}>
        <cylinderGeometry args={[0.021, 0.021, 0.006, 20]} />
      </mesh>
      <mesh position={[1.15, 0.085, 0]} rotation={[0, Math.PI / 2, 0]} material={mats.steelBright}>
        <torusGeometry args={[0.0265, 0.005, 8, 28]} />
      </mesh>
      <mesh position={[1.0, 0.085, 0]} rotation={[0, Math.PI / 2, 0]} material={mats.gold}>
        <torusGeometry args={[0.0275, 0.004, 8, 28]} />
      </mesh>
      <mesh position={[0.66, 0.117, 0]} material={mats.blued}>
        <boxGeometry args={[1.0, 0.008, 0.012]} />
      </mesh>
      <mesh position={[1.1, 0.126, 0]} material={mats.gold}>
        <sphereGeometry args={[0.007, 12, 10]} />
      </mesh>
      <mesh position={[0.34, 0.123, 0]} material={mats.steelBright}>
        <boxGeometry args={[0.016, 0.014, 0.022]} />
      </mesh>
      {/* magazine tube + clamps */}
      <mesh position={[0.58, 0.028, 0]} rotation={[0, 0, -Math.PI / 2]} material={mats.blued} castShadow>
        <cylinderGeometry args={[0.021, 0.021, 0.76, 22]} />
      </mesh>
      <mesh position={[0.96, 0.028, 0]} rotation={[0, 0, -Math.PI / 2]} material={mats.steelBright}>
        <cylinderGeometry args={[0.026, 0.026, 0.03, 20]} />
      </mesh>
      {[0.42, 0.92].map((x) => (
        <mesh key={x} position={[x, 0.056, 0]} material={mats.blued}>
          <boxGeometry args={[0.026, 0.06, 0.03]} />
        </mesh>
      ))}
      {/* pump forend */}
      <group ref={parts.pump} position={[PUMP_X, 0.028, 0]}>
        <mesh rotation={[0, 0, Math.PI / 2]} scale={[1, 1, 0.92]} material={mats.wood} castShadow>
          <capsuleGeometry args={[0.04, 0.24, 6, 18]} />
        </mesh>
        {[-0.09, -0.03, 0.03, 0.09].map((x) => (
          <mesh key={x} position={[x, 0, 0]} rotation={[0, Math.PI / 2, 0]} material={mats.dark}>
            <torusGeometry args={[0.0405, 0.0035, 6, 20]} />
          </mesh>
        ))}
        {[1, -1].map((sd) => (
          <mesh key={sd} position={[-0.28, 0.02, sd * 0.03]} rotation={[0, 0, Math.PI / 2]} material={mats.steelBright}>
            <cylinderGeometry args={[0.005, 0.005, 0.32, 8]} />
          </mesh>
        ))}
      </group>
      {/* trigger group */}
      <mesh position={[-0.01, -0.02, 0]} rotation={[0, 0, Math.PI]} material={mats.blued}>
        <torusGeometry args={[0.052, 0.007, 8, 24, Math.PI]} />
      </mesh>
      <group ref={parts.trigger} position={[0.0, -0.02, 0]}>
        <mesh position={[0, -0.026, 0]} rotation={[0, 0, -0.2]} material={mats.gold}>
          <boxGeometry args={[0.012, 0.05, 0.012]} />
        </mesh>
      </group>
      {/* sling swivel */}
      <mesh position={[-0.5, -0.09, 0]} rotation={[0, Math.PI / 2, 0]} material={mats.steelBright}>
        <torusGeometry args={[0.012, 0.003, 6, 14]} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
export function Weapon() {
  const weapon = useGame((s) => s.weapon);
  const root = useRef<THREE.Group>(null);
  const drum = useRef<THREE.Group>(null);
  const pump = useRef<THREE.Group>(null);
  const hammer = useRef<THREE.Group>(null);
  const trigger = useRef<THREE.Group>(null);
  const parts: Parts = { drum, pump, hammer, trigger };

  const geo = useMemo<Geos>(
    () => ({
      drum: makeDrumGeometry(),
      frame: makeFrameGeometry(),
      grip: makeGripGeometry(),
      receiver: makeReceiverGeometry(),
      stock: makeStockGeometry(),
    }),
    [],
  );
  const mats = useMemo<Mats>(() => {
    const wood = woodTexture().clone();
    wood.repeat.set(7, 7);
    wood.needsUpdate = true;
    return {
      steel: new THREE.MeshStandardMaterial({ color: '#2b2f37', metalness: 1, roughness: 0.3, envMapIntensity: 1.7 }),
      steelBright: new THREE.MeshStandardMaterial({ color: '#4d5360', metalness: 1, roughness: 0.17, envMapIntensity: 2 }),
      blued: new THREE.MeshStandardMaterial({ color: '#181b21', metalness: 1, roughness: 0.26, envMapIntensity: 1.9 }),
      dark: new THREE.MeshStandardMaterial({ color: '#050505', metalness: 0.5, roughness: 0.7 }),
      rubber: new THREE.MeshStandardMaterial({ color: '#0c0c0d', roughness: 0.92 }),
      shell: new THREE.MeshStandardMaterial({ color: '#b3121b', roughness: 0.35, envMapIntensity: 0.8 }),
      wood: new THREE.MeshPhysicalMaterial({
        map: wood,
        color: '#a9663a',
        roughness: 0.4,
        clearcoat: 1,
        clearcoatRoughness: 0.2,
        envMapIntensity: 0.9,
      }),
      gold: new THREE.MeshStandardMaterial({ color: '#e6b85a', metalness: 1, roughness: 0.22, envMapIntensity: 1.7 }),
    };
  }, []);

  const st = useRef({
    yaw: 0,
    pitch: 0,
    roll: 0,
    pos: new THREE.Vector3(0, TABLE_Y + 0.6, 0),
    drumAngle: 0,
    hammer: 0,
    trigger: 0,
    recoilT: 99,
    jolt: 0,
    lastPhase: '',
    spinStart: 0,
    spinFrom: 0,
    spinTo: 0,
    lastSlot: -999,
    lastDrumIdx: 0,
    lastShot: 0,
    lastClick: 0,
    pumpState: 0,
  });

  useFrame((state, dtRaw) => {
    const r = root.current;
    if (!r) return;
    const dt = Math.min(dtRaw, 0.05);
    const s = useGame.getState();
    const g = st.current;
    const t = state.clock.elapsedTime;
    const n = Math.max(1, s.phase === 'menu' ? s.setup.length : s.players.length);
    const spec = WEAPON_SPEC[s.weapon];
    r.scale.setScalar(spec.scale);

    if (s.phase !== g.lastPhase) {
      if (s.phase === 'choosing') {
        g.spinStart = t;
        g.spinFrom = g.yaw;
        const base = -seatAngle(s.current, n);
        let diff = (base - g.yaw) % TAU;
        if (diff < 0) diff += TAU;
        g.spinTo = g.yaw + diff + TAU * 4;
        g.lastSlot = -999;
      }
      g.lastPhase = s.phase;
    }
    if (s.shotId !== g.lastShot) {
      g.lastShot = s.shotId;
      fx.shotMuzzle.copy(fx.muzzle);
      fx.shotDir.copy(fx.muzzleDir);
      g.recoilT = 0;
      g.hammer = 0;
    }
    if (s.clickId !== g.lastClick) {
      g.lastClick = s.clickId;
      g.jolt = 1;
      g.hammer = 0;
    }

    const p = s.phase === 'turn' ? s.holdProgress : 0;
    let tx = 0;
    let ty = TABLE_Y + 0.6;
    let tz = 0;
    let tPitch = 0;
    let tRoll = 0;
    let yawTarget: number | null = null;
    let lambda = 4;
    let rollLambda = 4;

    switch (s.phase) {
      case 'menu': {
        ty = TABLE_Y + 0.62 + Math.sin(t * 1.3) * 0.06;
        g.yaw += dt * 0.45;
        tPitch = Math.sin(t * 0.7) * 0.1;
        tRoll = Math.sin(t * 0.5) * 0.25;
        lambda = 2;
        rollLambda = 2;
        break;
      }
      case 'choosing': {
        ty = TABLE_Y + spec.restY;
        tRoll = Math.PI / 2;
        rollLambda = 8;
        lambda = 6;
        const u = Math.min(1, (t - g.spinStart) / 3.4);
        const e = 1 - Math.pow(1 - u, 4);
        g.yaw = g.spinFrom + (g.spinTo - g.spinFrom) * e;
        const slot = Math.round((-g.yaw - Math.PI / 2) / (TAU / n));
        if (slot !== g.lastSlot) {
          if (g.lastSlot !== -999 && u < 0.999) audio.tick(1.5);
          g.lastSlot = slot;
        }
        break;
      }
      case 'turn':
      case 'spinning':
      case 'click':
      case 'bang': {
        const [dx, dz] = seatDir(s.current, n);
        const approach = 0.2 + p * spec.reach;
        tx = dx * approach;
        tz = dz * approach;
        ty = GUN_AIM_Y + Math.sin(t * 1.6) * 0.025 * (1 - p);
        yawTarget = -seatAngle(s.current, n);
        const muzzleY = ty + spec.muzzleY * spec.scale;
        tPitch = Math.atan2(HEAD_Y - muzzleY, SEAT_R - approach - spec.muzzleX * spec.scale);
        if (s.phase === 'spinning') tRoll = 0.35;
        lambda = s.phase === 'turn' ? 3.4 : 3;
        rollLambda = 4;
        break;
      }
      case 'reloading': {
        const [dx, dz] = seatDir(s.current, n);
        tx = dx * 0.1;
        tz = dz * 0.1;
        ty = TABLE_Y + 0.75;
        yawTarget = -seatAngle(s.current, n);
        tRoll = 0.55;
        lambda = 2.5;
        break;
      }
      case 'gameover': {
        ty = TABLE_Y + spec.restY;
        tRoll = Math.PI / 2;
        g.yaw += dt * 0.12;
        lambda = 3;
        break;
      }
    }

    if (yawTarget !== null) g.yaw = dampAngle(g.yaw, yawTarget, lambda, dt);
    g.pos.x = damp(g.pos.x, tx, lambda, dt);
    g.pos.y = damp(g.pos.y, ty, lambda, dt);
    g.pos.z = damp(g.pos.z, tz, lambda, dt);
    g.pitch = damp(g.pitch, tPitch, lambda, dt);
    g.roll = damp(g.roll, tRoll, rollLambda, dt);

    g.recoilT += dt;
    g.jolt = Math.max(0, g.jolt - dt * 5);
    const kick = g.recoilT < 0.05 ? g.recoilT / 0.05 : Math.exp(-(g.recoilT - 0.05) * (spec.recoil > 1 ? 3.2 : 4.2));
    const rc = (kick + g.jolt * g.jolt * 0.08) * spec.recoil;
    const tremble = p * p * 0.022;
    const tr1 = (Math.sin(t * 41) + Math.sin(t * 67) * 0.6) * tremble;
    const tr2 = (Math.sin(t * 53) + Math.cos(t * 29) * 0.6) * tremble;

    const dirX = Math.cos(g.yaw);
    const dirZ = -Math.sin(g.yaw);
    r.position.set(g.pos.x - dirX * rc * 0.38, g.pos.y + rc * 0.1, g.pos.z - dirZ * rc * 0.38);
    r.rotation.set(g.roll, g.yaw + tr2, g.pitch + rc * 0.95 + tr1, 'YZX');

    // hammer & trigger follow the squeeze
    g.hammer = damp(g.hammer, s.phase === 'turn' ? p * 0.85 : 0, s.phase === 'turn' ? 22 : 30, dt);
    if (hammer.current) hammer.current.rotation.z = g.hammer;
    g.trigger = damp(g.trigger, s.phase === 'turn' ? -p * 0.5 : 0, 20, dt);
    if (trigger.current) trigger.current.rotation.z = g.trigger;

    // cylinder (revolver) / pump (shotgun)
    const drumTarget = s.drumSteps * STEP + (s.phase === 'turn' ? p * STEP : 0);
    const fast = s.phase === 'spinning' || s.phase === 'reloading';
    g.drumAngle = damp(g.drumAngle, drumTarget, fast ? 2.7 : 16, dt);

    if (s.weapon === 'revolver') {
      if (drum.current) drum.current.rotation.x = -g.drumAngle;
      const idx = Math.floor(g.drumAngle / STEP + 0.02);
      if (idx !== g.lastDrumIdx) {
        if (s.phase !== 'menu') audio.tick(fast ? 0.9 : 0.6);
        g.lastDrumIdx = idx;
      }
    } else {
      const frac = (((g.drumAngle / STEP) % 1) + 1) % 1;
      const off = 0.5 - 0.5 * Math.cos(frac * TAU);
      if (pump.current) pump.current.position.x = PUMP_X - PUMP_TRAVEL * off;
      if (s.phase !== 'menu') {
        if (g.pumpState === 0 && off > 0.6) {
          g.pumpState = 1;
          audio.rackBack();
        } else if (g.pumpState === 1 && off < 0.25) {
          g.pumpState = 0;
          audio.rackFwd();
        }
      }
    }

    r.updateMatrixWorld();
    fx.gunPos.copy(r.position);
    r.getWorldQuaternion(fx.gunQuat);
    fx.muzzle.set(spec.muzzleX, spec.muzzleY, 0).applyMatrix4(r.matrixWorld);
    fx.muzzleDir.set(1, 0, 0).applyQuaternion(fx.gunQuat);
  });

  return (
    <group ref={root}>
      {weapon === 'revolver' ? <RevolverModel geo={geo} mats={mats} parts={parts} /> : <ShotgunModel geo={geo} mats={mats} parts={parts} />}
    </group>
  );
}
