import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { Billboard, Html, Sparkles } from '@react-three/drei';
import {
  CARD_H,
  CARD_W,
  cardBackMaterial,
  cardGeometry,
  cardMaterial,
  feltTexture,
  glowTexture,
  shadowTexture,
  skyTexture,
} from './textures';
import { DECK, PILE, easeOutCubic, faceCenterYaw, handLayout, hash, seatPosition, slotOf } from './layout';
import { cameraFx, useFloaters, type Burst } from './fx';
import { onBurst } from './fx';
import { sfx } from '../game/audio';
import { COLOR_FA, COLOR_HEX, faNum, isWild, type Card, type GameState } from '../game/engine';

const D = THREE.MathUtils.damp;

/* ------------------------------------------------------------- a card */
interface CardProps {
  card?: Card;
  faceUp?: boolean;
  pos: [number, number, number];
  rot: [number, number, number];
  scale?: number;
  dim?: boolean;
  glow?: string | null;
  shadow?: boolean;
  shake?: boolean;
  onClick?: () => void;
  onOver?: () => void;
  onOut?: () => void;
}

function CardMesh({
  card,
  faceUp = true,
  pos,
  rot,
  scale = 1,
  dim = false,
  glow = null,
  shadow = true,
  shake = false,
  onClick,
  onOver,
  onOut,
}: CardProps) {
  const grp = useRef<THREE.Group>(null);
  const target = useRef({ pos, rot, scale });
  target.current = { pos, rot, scale };
  const started = useRef(false);
  const shakeAmt = useRef(0);
  const phase = useMemo(() => Math.random() * 12, []);
  const geo = cardGeometry();
  const mat = faceUp && card ? cardMaterial(card) : cardBackMaterial();

  useFrame((st, dt) => {
    const g = grp.current;
    if (!g) return;
    const t = target.current;
    const k = Math.min(dt, 0.05);
    const time = st.clock.elapsedTime;
    const bob = Math.sin(time * 1.15 + phase) * 0.014;
    shakeAmt.current = D(shakeAmt.current, shake ? 1 : 0, 7, k);
    const wob = Math.sin(time * 34) * 0.075 * shakeAmt.current;
    if (!started.current) {
      g.position.set(t.pos[0], t.pos[1] + bob, t.pos[2]);
      g.rotation.set(t.rot[0], t.rot[1], t.rot[2]);
      g.scale.setScalar(t.scale);
      started.current = true;
      return;
    }
    g.position.x = D(g.position.x, t.pos[0] + wob, 11, k);
    g.position.y = D(g.position.y, t.pos[1] + bob, 11, k);
    g.position.z = D(g.position.z, t.pos[2], 11, k);
    g.rotation.x = D(g.rotation.x, t.rot[0], 10, k);
    g.rotation.y = D(g.rotation.y, t.rot[1], 10, k);
    g.rotation.z = D(g.rotation.z, t.rot[2] + wob * 0.6, 10, k);
    const s = D(g.scale.x, t.scale, 12, k);
    g.scale.setScalar(s);
  });

  return (
    <group ref={grp}>
      <mesh
        geometry={geo}
        material={mat}
        onClick={(e) => {
          e.stopPropagation();
          onClick?.();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          onOver?.();
        }}
        onPointerOut={() => onOut?.()}
      />
      {dim && (
        <mesh position={[0, 0, CARD_T_Z]}>
          <planeGeometry args={[CARD_W, CARD_H]} />
          <meshBasicMaterial color="#05070d" transparent opacity={0.62} depthWrite={false} />
        </mesh>
      )}
      {glow && (
        <mesh position={[0, 0, -CARD_T_Z - 0.01]} scale={[1.5, 1.32, 1]}>
          <planeGeometry args={[CARD_W, CARD_H]} />
          <meshBasicMaterial
            map={glowTexture()}
            color={glow}
            transparent
            opacity={0.85}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      )}
      {shadow && (
        <mesh position={[0.03, -0.02, -0.09]} rotation={[0, 0, 0]} scale={[1.25, 1.12, 1]}>
          <planeGeometry args={[CARD_W, CARD_H]} />
          <meshBasicMaterial map={shadowTexture()} transparent opacity={0.5} depthWrite={false} color="#000" />
        </mesh>
      )}
    </group>
  );
}
const CARD_T_Z = 0.026;

/* --------------------------------------------------------------- table */
function TableTop({ color }: { color: string }) {
  const felt = useMemo(() => feltTexture(), []);
  const ring = useRef<THREE.Mesh>(null);
  const rim = useRef<THREE.MeshStandardMaterial>(null);
  useFrame((st, dt) => {
    if (ring.current) {
      const m = ring.current.material as THREE.MeshStandardMaterial;
      m.emissiveIntensity = D(m.emissiveIntensity, 1.6 + Math.sin(st.clock.elapsedTime * 2.2) * 0.5, 6, dt);
      m.emissive.lerp(new THREE.Color(color), 0.08);
      m.color.lerp(new THREE.Color(color), 0.08);
    }
  });
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} receiveShadow>
        <circleGeometry args={[8.5, 96]} />
        <meshStandardMaterial map={felt} color="#1c4f49" roughness={0.96} metalness={0.02} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
        <ringGeometry args={[5.9, 6.1, 96]} />
        <meshStandardMaterial color="#0d2a28" roughness={1} />
      </mesh>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
        <torusGeometry args={[8.42, 0.055, 10, 120]} />
        <meshStandardMaterial ref={rim} color={color} emissive={color} emissiveIntensity={1.6} roughness={0.35} metalness={0.6} toneMapped={false} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.35, 0]}>
        <torusGeometry args={[8.55, 0.55, 14, 90]} />
        <meshStandardMaterial color="#2a1a12" roughness={0.55} metalness={0.25} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -1.9, 0]}>
        <planeGeometry args={[60, 60]} />
        <meshStandardMaterial color="#05070e" roughness={1} />
      </mesh>
    </group>
  );
}

/** Four colour dials around the pile — the active one burns bright. */
function ColorDials({ current }: { current: string }) {
  const cols: Array<'red' | 'yellow' | 'green' | 'blue'> = ['red', 'yellow', 'green', 'blue'];
  return (
    <group>
      {cols.map((c, i) => {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const on = current === c;
        return (
          <Dial key={c} color={COLOR_HEX[c]} on={on} x={Math.cos(a) * 2.5} z={Math.sin(a) * 2.5} fa={COLOR_FA[c]} />
        );
      })}
    </group>
  );
}
function Dial({ color, on, x, z }: { color: string; on: boolean; x: number; z: number; fa: string }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((st, dt) => {
    if (!ref.current) return;
    const m = ref.current.material as THREE.MeshStandardMaterial;
    m.emissiveIntensity = D(m.emissiveIntensity, on ? 2.6 + Math.sin(st.clock.elapsedTime * 6) * 0.7 : 0.12, 5, dt);
    const s = D(ref.current.scale.x, on ? 1.3 : 1, 6, dt);
    ref.current.scale.set(s, s, s);
  });
  return (
    <mesh ref={ref} position={[x, 0.02, z]} rotation={[-Math.PI / 2, 0, 0]}>
      <circleGeometry args={[0.34, 32]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.1} roughness={0.4} metalness={0.3} toneMapped={false} />
    </mesh>
  );
}

/* --------------------------------------------------------------- deck */
function DeckPile({ count, onDraw, canDraw, slotOfTurn }: { count: number; onDraw: () => void; canDraw: boolean; slotOfTurn: number }) {
  const [hover, setHover] = useState(false);
  const layers = Math.max(1, Math.min(7, Math.ceil(count / 9)));
  const geo = cardGeometry();
  const mat = cardBackMaterial();
  useEffect(() => {
    document.body.style.cursor = hover && canDraw ? 'pointer' : 'auto';
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [hover, canDraw]);

  return (
    <group position={DECK}>
      {Array.from({ length: layers }).map((_, i) => {
        const h = hash('deck' + i);
        return (
          <mesh
            key={i}
            geometry={geo}
            material={mat}
            position={[h * 0.05 - 0.025, 0.012 + i * 0.034 + (i === layers - 1 && hover ? 0.16 : 0), h * 0.05 - 0.025]}
            rotation={[-Math.PI / 2, (h - 0.5) * 0.14, 0]}
            onClick={(e) => {
              e.stopPropagation();
              if (canDraw) onDraw();
            }}
            onPointerOver={() => setHover(true)}
            onPointerOut={() => setHover(false)}
          />
        );
      })}
      <mesh position={[0.06, 0.006, -0.08]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[CARD_W * 1.5, CARD_H * 1.3]} />
        <meshBasicMaterial map={shadowTexture()} transparent opacity={0.55} depthWrite={false} color="#000" />
      </mesh>
      {canDraw && (
        <Billboard position={[0, 0.75, 0]}>
          <mesh scale={[1.5 + (hover ? 0.25 : 0), 1.5 + (hover ? 0.25 : 0), 1]}>
            <planeGeometry args={[1, 1]} />
            <meshBasicMaterial map={glowTexture()} color={slotOfTurn >= 0 ? '#ffc21f' : '#6f7ea6'} transparent opacity={hover ? 0.75 : 0.32} depthWrite={false} blending={THREE.AdditiveBlending} />
          </mesh>
        </Billboard>
      )}
      <Html position={[0, -0.62, 0]} center distanceFactor={11} style={{ pointerEvents: 'none' }}>
        <div className="whitespace-nowrap rounded-full border border-white/15 bg-black/60 px-2.5 py-0.5 text-[11px] font-medium tracking-wide text-white/80 backdrop-blur">
          {faNum(count)} کارت در دفتر
        </div>
      </Html>
    </group>
  );
}

/* ------------------------------------------------------------- discard */
function DiscardPile({ state, viewSeat }: { state: GameState; viewSeat: number }) {
  const grp = useRef<THREE.Group>(null);
  const under = useMemo(() => {
    const d = state.discard.slice(-7, -1);
    return d.map((c) => ({ c, r: (hash(c.id) - 0.5) * 0.9, x: (hash(c.id + 'x') - 0.5) * 0.16, z: (hash(c.id + 'z') - 0.5) * 0.16 }));
  }, [state.discard.length, state.top?.id]);
  const top = state.top;
  const geo = cardGeometry();

  useFrame(() => {
    if (!grp.current || !state.lastPlay || !top) return;
    const t = (Date.now() - state.lastPlay.at) / 460;
    if (t >= 1) {
      grp.current.position.set(0, 0, 0);
      grp.current.rotation.set(0, 0, 0);
      grp.current.scale.setScalar(1);
      return;
    }
    const e = easeOutCubic(Math.max(0, t));
    const slot = slotOf(state.lastPlay.seat, viewSeat, Math.max(state.players.length, 2));
    const p = seatPosition(Math.max(state.players.length, 2), slot);
    const from = new THREE.Vector3(p[0] - PILE[0], 2.1, p[2] - PILE[2]);
    grp.current.position.copy(from).multiplyScalar(1 - e);
    grp.current.position.y += Math.sin((1 - e) * Math.PI) * 1.5 * (1 - e);
    grp.current.rotation.z = (1 - e) * (hash(top.id) - 0.5) * 7;
    grp.current.rotation.y = (1 - e) * 1.4;
    const s = 1 + (1 - e) * 0.35;
    grp.current.scale.setScalar(s);
  });

  if (!top) return null;
  return (
    <group position={PILE}>
      {under.map((u, i) => (
        <mesh key={u.c.id} geometry={geo} material={cardMaterial(u.c)} position={[u.x, 0.004 + i * 0.006, u.z]} rotation={[-Math.PI / 2, 0, u.r]} />
      ))}
      <group ref={grp}>
        <mesh geometry={geo} material={cardMaterial(top)} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]} />
      </group>
      {state.pending && state.pending.amount > 0 && (
        <Html position={[0, 1.15, 0]} center distanceFactor={10} style={{ pointerEvents: 'none' }}>
          <div className="anim-pop whitespace-nowrap rounded-2xl border border-red-400/50 bg-red-950/80 px-3 py-1.5 text-center shadow-[0_0_30px_rgba(232,51,42,0.5)]">
            <div className="font-display text-2xl leading-none text-uno-yellow">+{faNum(state.pending.amount)}</div>
            <div className="text-[10px] text-red-200/80">کارت بکش یا پیل کن</div>
          </div>
        </Html>
      )}
    </group>
  );
}

/* --------------------------------------------------------------- seats */
function Seat({
  player,
  slot,
  total,
  isTurn,
  isMe,
 uno,
}: {
  player: GameState['players'][number];
  slot: number;
  total: number;
  isTurn: boolean;
  isMe: boolean;
  uno: boolean;
}) {
  const pos = seatPosition(total, slot);
  const yaw = faceCenterYaw(pos);
  const fan = useRef<THREE.Group>(null);
  const halo = useRef<THREE.Mesh>(null);
  const [hoverCard, setHoverCard] = useState<number | null>(null);
  const hueColor = useMemo(() => `hsl(${player.hue} 72% 58%)`, [player.hue]);
  const shown = Math.min(player.hand.length, 8);

  useFrame((st, dt) => {
    if (fan.current) {
      const targetY = isTurn ? 1.28 : 1.06;
      fan.current.position.y = D(fan.current.position.y, targetY, 5, dt);
      fan.current.rotation.z = Math.sin(st.clock.elapsedTime * 0.9 + slot) * 0.03;
    }
    if (halo.current) {
      const m = halo.current.material as THREE.MeshBasicMaterial;
      m.opacity = D(m.opacity, isTurn ? 0.55 + Math.sin(st.clock.elapsedTime * 4) * 0.18 : 0.0, 6, dt);
      halo.current.rotation.z += dt * (isTurn ? 0.9 : 0.1);
    }
  });

  const geo = cardGeometry();
  return (
    <group position={[pos[0], 0, pos[2]]} rotation={[0, yaw, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
        <planeGeometry args={[3.4, 2.6]} />
        <meshBasicMaterial map={shadowTexture()} transparent opacity={0.35} depthWrite={false} color={hueColor} />
      </mesh>
      <mesh ref={halo} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[1.02, 1.24, 48, 1]} />
        <meshBasicMaterial color="#ffd873" transparent opacity={0} depthWrite={false} blending={THREE.AdditiveBlending} side={THREE.DoubleSide} />
      </mesh>

      {/* chip totem */}
      <group position={[0, 0, 0.35]}>
        {[0, 1, 2].map((i) => (
          <mesh key={i} position={[0, 0.06 + i * 0.1, 0]} castShadow>
            <cylinderGeometry args={[0.4 - i * 0.03, 0.42 - i * 0.03, 0.08, 24]} />
            <meshStandardMaterial color={hueColor} emissive={hueColor} emissiveIntensity={isTurn ? 0.7 : 0.18} roughness={0.35} metalness={0.35} />
          </mesh>
        ))}
        <mesh position={[0, 0.06 + 3 * 0.1, 0]}>
          <cylinderGeometry args={[0.16, 0.16, 0.2, 16]} />
          <meshStandardMaterial color="#fdf3df" emissive="#fdf3df" emissiveIntensity={isTurn ? 0.8 : 0.15} roughness={0.3} />
        </mesh>
      </group>

      {/* their hand, backs to us */}
      <group ref={fan} position={[0, 1.06, -0.5]} rotation={[0.62, 0, 0]}>
        {Array.from({ length: shown }).map((_, i) => {
          const t = i - (shown - 1) / 2;
          return (
            <mesh
              key={i}
              geometry={geo}
              material={cardBackMaterial()}
              position={[t * 0.3, Math.abs(t) * -0.03, -Math.abs(t) * 0.02]}
              rotation={[0, -t * 0.05, -t * 0.08]}
              scale={hoverCard === i ? 1.1 : 1}
              onPointerOver={() => setHoverCard(i)}
              onPointerOut={() => setHoverCard(null)}
            />
          );
        })}
      </group>

      <Html position={[0, isMe ? 0.4 : 2.15, 0.1]} center distanceFactor={13} style={{ pointerEvents: 'none' }}>
        <div
          className={`anim-pop min-w-[9rem] rounded-2xl border px-3 py-1.5 text-center backdrop-blur-md transition-all ${
            isTurn ? 'border-uno-yellow/70 bg-uno-yellow/15 shadow-[0_0_34px_rgba(255,194,31,0.4)]' : 'border-white/10 bg-black/55'
          }`}
        >
          <div className="flex items-center justify-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: hueColor, boxShadow: `0 0 8px ${hueColor}` }} />
            <span className="truncate font-display text-base leading-tight text-white/95">{player.name}</span>
            {player.isBot && <span className="rounded bg-white/10 px-1 text-[9px] text-white/60">بات</span>}
            {!player.online && <span className="rounded bg-red-500/30 px-1 text-[9px] text-red-200">قطع</span>}
          </div>
          <div className="mt-0.5 flex items-center justify-center gap-2 text-[11px] text-white/65">
            <span>{faNum(player.hand.length)} کارت</span>
            <span className="text-white/25">|</span>
            <span className="text-uno-yellow">{faNum(player.score)} امتیاز</span>
          </div>
          {isTurn && player.isBot && (
            <div className="mt-1 flex items-center justify-center gap-1 text-[10px] text-white/50">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="h-1.5 w-1.5 rounded-full bg-uno-yellow"
                  style={{ animation: `glowpulse 1s ease-in-out ${i * 0.18}s infinite` }}
                />
              ))}
              <span className="mr-1">در حال فکر…</span>
            </div>
          )}
          {uno && (
            <div className="anim-wobble mt-0.5 font-display text-lg leading-none text-uno-red text-shadow-hard">UNO!</div>
          )}
        </div>
      </Html>
    </group>
  );
}

/* ---------------------------------------------------------------- hand */
function HandFan({
  hand,
  legal,
  onPlay,
  onHover,
  disabled,
  active,
}: {
  hand: Card[];
  legal: Set<string>;
  onPlay: (c: Card) => void;
  onHover: (c: Card | null) => void;
  disabled: boolean;
  active: boolean;
}) {
  const layout = handLayout(hand.length);
  const [hover, setHover] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);

  useEffect(() => {
    document.body.style.cursor = hover && legal.has(hover) && !disabled ? 'pointer' : 'auto';
  }, [hover, legal, disabled]);

  useEffect(() => {
    if (!bad) return;
    const id = window.setTimeout(() => setBad(null), 420);
    return () => window.clearTimeout(id);
  }, [bad]);

  return (
    <group>
      {hand.map((c, i) => {
        const l = layout[i];
        const isHover = hover === c.id && !disabled;
        const playable = legal.has(c.id) && !disabled;
        const lift = isHover ? 0.52 : playable ? 0.09 : 0;
        return (
          <CardMesh
            key={c.id}
            card={c}
            shake={bad === c.id}
            pos={[l.x, l.y + lift, l.z - (isHover ? 0.45 : 0)]}
            rot={[-0.66 - (isHover ? -0.16 : 0), l.ry, l.rz + (isHover ? 0 : 0)]}
            scale={isHover ? 1.22 : playable ? 1.04 : active ? 0.93 : 0.99}
            dim={active && !playable}
            glow={playable ? (isWild(c) ? '#ffd873' : COLOR_HEX[c.color as keyof typeof COLOR_HEX]) : null}
            onOver={() => {
              setHover(c.id);
              onHover(c);
            }}
            onOut={() => {
              setHover(null);
              onHover(null);
            }}
            onClick={() => {
              if (disabled) return;
              if (legal.has(c.id)) onPlay(c);
              else {
                sfx.error();
                setBad(c.id);
              }
            }}
          />
        );
      })}
      {hand.length === 0 && (
        <Html position={[0, 1.6, HAND_Z_HINT]} center distanceFactor={12}>
          <div className="rounded-xl border border-white/10 bg-black/60 px-3 py-1 text-xs text-white/70">دستی تمام شد!</div>
        </Html>
      )}
      {bad && (
        <Html position={[0, 2.5, 3]} center distanceFactor={12} style={{ pointerEvents: 'none' }}>
          <div className="anim-pop whitespace-nowrap rounded-xl border border-red-400/40 bg-red-950/80 px-3 py-1 text-xs text-red-100">
            این کارت روی میز نیست
          </div>
        </Html>
      )}
    </group>
  );
}
const HAND_Z_HINT = 3.4;

/* ----------------------------------------------------------- particles */
const MAX_P = 420;
interface P {
  life: number;
  max: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  size: number;
  spin: THREE.Vector3;
  rot: THREE.Euler;
  color: THREE.Color;
  gravity: number;
}

function Particles() {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const pool = useRef<P[]>([]);
  const cursor = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const pending = useRef<Burst[]>([]);

  useEffect(
    () =>
      onBurst((b) => {
        pending.current.push(b);
      }),
    [],
  );

  useEffect(() => {
    const list: P[] = [];
    for (let i = 0; i < MAX_P; i++)
      list.push({
        life: 0,
        max: 1,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        size: 0.05,
        spin: new THREE.Vector3(),
        rot: new THREE.Euler(),
        color: new THREE.Color('#ffffff'),
        gravity: 0,
      });
    pool.current = list;
  }, []);

  useFrame((_, dt) => {
    const im = mesh.current;
    if (!im) return;
    const k = Math.min(dt, 0.05);

    // spawn queued bursts
    if (pending.current.length) {
      const burst = pending.current.shift()!;
      const delay = burst.delay ?? 0;
      if (delay > 0) {
        window.setTimeout(() => pending.current.push({ ...burst, delay: 0 }), delay);
      } else {
        const col = new THREE.Color(burst.color);
        for (let i = 0; i < burst.count; i++) {
          const p = pool.current[cursor.current % MAX_P];
          cursor.current++;
          p.life = p.max = burst.kind === 'confetti' ? 2.4 + Math.random() * 1.6 : 0.55 + Math.random() * 0.75;
          p.pos.set(burst.pos[0], burst.pos[1], burst.pos[2]);
          const a = Math.random() * Math.PI * 2;
          const up = burst.kind === 'ring' ? 0.5 : 2.2 + Math.random() * 3.4;
          const speed = burst.kind === 'ring' ? burst.spread * 1.6 : burst.spread * (0.4 + Math.random());
          p.vel.set(Math.cos(a) * speed, up, Math.sin(a) * speed);
          if (burst.kind === 'ring') {
            p.pos.y = 0.06;
            p.vel.y = 0.4 + Math.random() * 0.9;
          }
          if (burst.kind === 'swirl') p.vel.multiplyScalar(0.7);
          p.gravity = burst.kind === 'confetti' ? 2.6 : burst.kind === 'card' ? 5.2 : 7.4;
          p.size = burst.kind === 'confetti' ? 0.16 : burst.kind === 'card' ? 0.13 : 0.055 + Math.random() * 0.05;
          p.spin.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9);
          p.color.copy(col).multiplyScalar(0.65 + Math.random() * 0.6);
        }
      }
    }

    for (let i = 0; i < MAX_P; i++) {
      const p = pool.current[i];
      if (p.life <= 0) {
        dummy.position.set(0, -50, 0);
        dummy.scale.setScalar(0.0001);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        im.setMatrixAt(i, dummy.matrix);
        im.setColorAt(i, BLACK);
        continue;
      }
      p.life -= k;
      p.vel.y -= p.gravity * k;
      if (p.max > 1.8) p.vel.x += Math.sin(p.life * 8) * 0.06;
      p.pos.addScaledVector(p.vel, k);
      if (p.pos.y < 0.03) {
        p.pos.y = 0.03;
        p.vel.y *= -0.35;
        p.vel.x *= 0.7;
        p.vel.z *= 0.7;
      }
      p.rot.x += p.spin.x * k;
      p.rot.y += p.spin.y * k;
      p.rot.z += p.spin.z * k;
      const t = Math.max(0, p.life / p.max);
      dummy.position.copy(p.pos);
      dummy.rotation.copy(p.rot);
      dummy.scale.set(p.size * (0.5 + t), p.size * (0.5 + t) * (p.max > 1.8 ? 0.25 : 1), p.size * (0.5 + t));
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
      TMP.copy(p.color).multiplyScalar(t * 2.2);
      im.setColorAt(i, TMP);
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, MAX_P]} frustumCulled={false}>
      <octahedronGeometry args={[1, 0]} />
      <meshBasicMaterial toneMapped={false} blending={THREE.AdditiveBlending} transparent depthWrite={false} />
    </instancedMesh>
  );
}
const BLACK = new THREE.Color('#000000');
const TMP = new THREE.Color();

/* ---------------------------------------------------------- floaters */
function Floaters() {
  const list = useFloaters();
  return (
    <>
      {list.map((f) => (
        <Html key={f.id} position={f.pos} center distanceFactor={11} style={{ pointerEvents: 'none' }}>
          <div
            className={`anim-shout whitespace-nowrap font-display text-shadow-hard ${
              f.tone === 'bad'
                ? 'text-[2.6rem] text-uno-red'
                : f.tone === 'good'
                  ? 'text-[2.6rem] text-uno-green'
                  : f.tone === 'uno'
                    ? 'text-[4.4rem] text-uno-yellow'
                    : 'text-[2rem] text-white/90'
            }`}
          >
            {f.text}
          </div>
        </Html>
      ))}
    </>
  );
}

/* ---------------------------------------------------------- camera rig */
function CameraRig({ zoom }: { zoom: number }) {
  const { camera, pointer } = useThree();
  const look = useMemo(() => new THREE.Vector3(0, 0.45, 0.5), []);
  useFrame((st, dt) => {
    const k = Math.min(dt, 0.05);
    cameraFx.shake = Math.max(0, cameraFx.shake - k * 1.6);
    const s = cameraFx.shake;
    const t = st.clock.elapsedTime;
    const tx = pointer.x * 0.85 + (Math.random() - 0.5) * s * 0.7;
    const ty = 6.5 - pointer.y * 0.5 + Math.sin(t * 0.5) * 0.1 + (Math.random() - 0.5) * s * 0.8;
    const tz = 9.1 - zoom + (Math.random() - 0.5) * s * 0.5;
    camera.position.x = D(camera.position.x, tx, 4, k);
    camera.position.y = D(camera.position.y, ty, 4, k);
    camera.position.z = D(camera.position.z, tz, 4, k);
    look.set(pointer.x * 0.5, 0.4 + s * 0.2, 0.55);
    camera.lookAt(look);
  });
  return null;
}

/* -------------------------------------------------------------- world */
export interface WorldProps {
  state: GameState;
  viewSeat: number;
  me: number;
  legalIds: Set<string>;
  onPlay: (c: Card) => void;
  onDraw: () => void;
  onHoverCard: (c: Card | null) => void;
  inputLocked: boolean;
}

export function World({ state, viewSeat, me, legalIds, onPlay, onDraw, onHoverCard, inputLocked }: WorldProps) {
  const total = Math.max(state.players.length, 2);
  const currentColor = COLOR_HEX[state.current];
  const viewPlayer = state.players[viewSeat];
  const hand = viewPlayer ? viewPlayer.hand : [];
  const hidden = state.handoff || (state.mode === 'room' && me < 0);
  const canAct = !inputLocked && state.phase === 'playing' && state.turn === viewSeat && !state.challenge;

  return (
    <group>
      <ambientLight intensity={0.55} color="#8fa6d8" />
      <hemisphereLight intensity={0.5} color="#9fc0ff" groundColor="#0b1a18" />
      <directionalLight position={[3, 11, 6]} intensity={1.35} color="#fff4dd" />
      <directionalLight position={[-6, 6, -4]} intensity={0.5} color={currentColor} />
      <CurrentColorLight color={currentColor} />
      <mesh>
        <sphereGeometry args={[26, 32, 24]} />
        <meshBasicMaterial map={skyTexture()} side={THREE.BackSide} fog={false} />
      </mesh>
      <Sparkles count={70} scale={[22, 8, 22]} position={[0, 3.4, 0]} size={2.4} speed={0.25} color="#bcd6ff" opacity={0.5} />

      <TableTop color={currentColor} />
      <ColorDials current={state.current} />
      <DeckPile
        count={state.stream.length}
        onDraw={onDraw}
        canDraw={canAct && !hidden && !state.mustPass}
        slotOfTurn={state.turn}
      />
      <DiscardPile state={state} viewSeat={viewSeat} />

      {state.players.map((p, seat) => {
        const slot = slotOf(seat, viewSeat, total);
        if (slot === 0) return null;
        return (
          <Seat
            key={p.id}
            player={p}
            slot={slot}
            total={total}
            isTurn={state.turn === seat && state.phase === 'playing'}
            isMe={false}
            uno={p.calledUno}
          />
        );
      })}

      {!hidden && (
        <HandFan
          hand={hand}
          legal={legalIds}
          onPlay={onPlay}
          onHover={onHoverCard}
          disabled={!canAct}
          active={canAct}
        />
      )}

      <Particles />
      <Floaters />
      <CameraRig zoom={0} />
    </group>
  );
}

function CurrentColorLight({ color }: { color: string }) {
  const l = useRef<THREE.PointLight>(null);
  useFrame((st, dt) => {
    if (!l.current) return;
    l.current.color.lerp(new THREE.Color(color), 0.06);
    l.current.intensity = D(l.current.intensity, 26 + Math.sin(st.clock.elapsedTime * 2) * 5, 5, dt);
    const a = st.clock.elapsedTime * 0.35;
    l.current.position.set(Math.cos(a) * 5.4, 3.2, Math.sin(a) * 5.4);
  });
  return <pointLight ref={l} distance={26} decay={1.6} intensity={26} />;
}
