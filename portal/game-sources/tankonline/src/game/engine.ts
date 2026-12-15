import * as THREE from 'three';
import { buildTank, TankRig, CamoType } from './tank';
import {
  buildWorld, Obstacle, terrainHeight, terrainNormal, arenaForPlayers,
  winScoreFor, mulberry32, seedFromString, MapId, spawnPointsTeams,
} from './world';
import type { MatchRules } from './network';
import { Sfx } from './audio';
import { NetworkManager, GameSettings, InputPacket, TankSnapshot } from './network';

export type Mode = 'bot' | 'pvp' | 'online';
export type Difficulty = 'easy' | 'normal' | 'hard';

export interface HudPlayer {
  idx: number; name: string; color: string; hp: number; maxHp: number;
  kills: number; deaths: number; dead: number; reload: number; boost: number;
  locked: boolean; isBot: boolean; isLocal: boolean; alive: boolean;
  team: number; active: boolean; connected: boolean;
}
export interface FeedItem { id: number; text: string; color: string; }
export interface HudState {
  players: HudPlayer[];
  feed: FeedItem[];
  winner: number | null;
  winScore: number;
  alive: number;
  hitMark: number;
  hitMarks: number[];
  damageFlash: number;
  ping: number;
  isAuthority: boolean;
  mode: Mode;
  mapName: string;
  arena: number;
  rules: MatchRules;
  teamScores: [number, number];
  winnerTeam: number | null;
  floaters: { id: number; text: string; color: string; x: number; y: number; o: number; s: number }[];
}

interface Skin { camo: CamoType; base: string; accent: string; name: string; }
export const SKINS: Skin[] = [
  { camo: 'woodland', base: '#3a4a2f', accent: '#38bdf8', name: 'VIPER' },
  { camo: 'desert', base: '#6e563d', accent: '#f97316', name: 'RAZOR' },
  { camo: 'urban', base: '#3a3d42', accent: '#a3e635', name: 'TIGER' },
  { camo: 'cyber', base: '#1c2833', accent: '#f43f5e', name: 'COBRA' },
  { camo: 'desert', base: '#7a6a4a', accent: '#eab308', name: 'FALCON' },
  { camo: 'woodland', base: '#2f4438', accent: '#14b8a6', name: 'WOLF' },
  { camo: 'urban', base: '#4a4038', accent: '#fb923c', name: 'RHINO' },
  { camo: 'cyber', base: '#22303a', accent: '#22d3ee', name: 'GHOST' },
  { camo: 'woodland', base: '#455030', accent: '#84cc16', name: 'SABER' },
  { camo: 'desert', base: '#8a7350', accent: '#facc15', name: 'HAWK' },
];

const DIFF = {
  easy: { turret: 1.5, err: 0.16, range: 46, speed: 0.72, react: 0.85, lead: 0.35 },
  normal: { turret: 2.4, err: 0.08, range: 62, speed: 0.9, react: 0.42, lead: 0.7 },
  hard: { turret: 3.3, err: 0.035, range: 85, speed: 1.0, react: 0.18, lead: 0.95 },
};

const CFG = {
  accel: 19, maxSpeed: 14, turn: 2.25, turretTurn: 1.35,
  shellSpeed: 88, gravity: 6.0, reload: 1.3,
  baseDamage: 24, critDamage: 40, splashRadius: 5.2, splashDamage: 12,
  respawn: 3.6, invul: 3.0,
};

interface Input {
  throttle: number; steer: number; turretK: number;
  fire: boolean; boost: boolean;
  aimWorld: number | null; aimElev: number;
  mouseTarget?: THREE.Vector3;
}
const zeroInput = (): Input => ({ throttle: 0, steer: 0, turretK: 0, fire: false, boost: false, aimWorld: null, aimElev: 0 });

interface Body {
  pos: THREE.Vector3; yaw: number; speed: number; turret: number; elev: number;
  hp: number; dead: number; boost: number; invul: number; recoil: number; shake: number;
  camYaw: number; camPos: THREE.Vector3; locked: boolean; hitFlash: number;
  kills: number; deaths: number; isBot: boolean; team: number;
  active: boolean; connected: boolean; life: number;
  /** Host ignores stale in-flight poses for a moment after this tank respawns. */
  poseIgnoreUntil: number;
  wreckVel?: THREE.Vector3; wreckSpin?: THREE.Vector3;
  stuck: number; unstick: number; aiTimer: number; aiNoise: number; aiTarget: number; aiStrafe: number;
  // --- networking ---
  // Authoritative pose: the exact, unsmoothed truth for this tank, plus the
  // clock reading when it was captured. For a guest seat this is what that
  // guest reported; the host re-broadcasts it verbatim (extrapolated to now)
  // so every client converges on the same world position.
  aPos: THREE.Vector3; aYaw: number; aTurret: number; aElev: number; aSpeed: number; aAt: number;
  // Latest snapshot received for this tank + when it arrived (render target).
  nPos: THREE.Vector3; nYaw: number; nTurret: number; nElev: number; nSpeed: number; nAt: number;
  hasRemotePose: boolean;
  lastHitBy: number; spawnIdx: number;
}

interface Shell {
  mesh: THREE.Mesh; glow: THREE.Sprite; vel: THREE.Vector3; owner: number; life: number; trail: number;
}
interface Particle {
  obj: THREE.Object3D; vel: THREE.Vector3; life: number; max: number;
  grav: number; spin: number; kind: 'spark' | 'smoke' | 'debris' | 'fire'; base: number; grow: number;
}
interface Floater { id: number; text: string; color: string; pos: THREE.Vector3; life: number; max: number; big: boolean; }

const angDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const lerpAng = (a: number, b: number, t: number) => a + angDiff(b, a) * t;

export class TankGame {
  renderer!: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  cams: THREE.PerspectiveCamera[] = [];
  tanks: TankRig[] = [];
  bodies: Body[] = [];
  lasers: THREE.Line[] = [];
  origMats: Map<THREE.MeshStandardMaterial, { c: THREE.Color; e: THREE.Color }>[] = [];

  obstacles: Obstacle[] = [];
  obstacleById = new Map<number, Obstacle>();
  grid = new Map<number, Obstacle[]>();
  gridCell = 10;
  appliedDestroyed = new Set<number>();
  prevNetHp: number[] = [];
  shells: Shell[] = [];
  parts: Particle[] = [];
  floaters: Floater[] = [];
  feed: FeedItem[] = [];
  feedId = 1;
  scorchCount = 0;

  arena = 100;
  spawns: THREE.Vector3[] = [];
  sun!: THREE.DirectionalLight;
  sunTarget!: THREE.Object3D;

  reload: number[] = [];
  scores: number[] = [];
  hitMarks: number[] = [];
  winner: number | null = null;
  winScore = 5;
  rules: MatchRules = 'ffa';
  humanSlots = 2;
  winnerTeam: number | null = null;

  mode: Mode = 'bot';
  difficulty: Difficulty = 'normal';
  mapId: MapId = 'plains';
  playerCount = 2;
  localIdx = 0;
  authority = true;

  net: NetworkManager | null = null;
  remoteInputs = new Map<number, InputPacket>();
  remoteInputAt = new Map<number, number>();
  lastInputSeq = new Map<number, number>();
  lastFireRequestSeq = new Map<number, number>();
  lastStateSeq = -1;
  firstSelfSnapshot = false;
  stateTimer = 0;
  inputTimer = 0;
  inputSeq = 0;
  fireRequestSeq = 0;
  localFireHeld = false;
  fireRepeatTimer = 0;

  keys: Record<string, boolean> = {};
  mouseNdc = new THREE.Vector2(0, -0.12);
  mouseDown = false;
  rightDown = false;
  raycaster = new THREE.Raycaster();
  groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  clock = new THREE.Clock();
  raf = 0;
  time = 0;
  hudTimer = 0;
  disposed = false;
  container!: HTMLElement;
  minimap: HTMLCanvasElement | null = null;
  mmTick = 0;
  onHud: (h: HudState) => void = () => {};
  sfx = new Sfx();

  /** Scratch vector reserved for networking maths (never reused elsewhere). */
  tmpNet = new THREE.Vector3();
  sparkGeo = new THREE.SphereGeometry(0.09, 5, 4);
  smokeTex!: THREE.CanvasTexture;
  glowTex!: THREE.CanvasTexture;
  activeLights = 0;
  tmpV = new THREE.Vector3();
  tmpN = new THREE.Vector3();
  rng = mulberry32(1234);

  /* ============================ INIT ============================ */
  init(
    container: HTMLElement,
    opts: {
      mode: Mode;
      settings: GameSettings;
      difficulty?: Difficulty;
      localIdx?: number;
      net?: NetworkManager | null;
      onHud: (h: HudState) => void;
      minimap?: HTMLCanvasElement | null;
    }
  ) {
    this.container = container;
    this.onHud = opts.onHud;
    this.mode = opts.mode;
    this.mapId = opts.settings.map;
    this.playerCount = Math.max(2, Math.min(10, opts.settings.players));
    this.localIdx = opts.localIdx ?? 0;
    this.difficulty = opts.settings.difficulty ?? opts.difficulty ?? 'normal';
    this.rules = opts.settings.rules ?? 'ffa';
    this.humanSlots = Math.max(1, Math.min(this.playerCount, opts.settings.humanSlots ?? this.playerCount));
    this.winnerTeam = null;
    this.net = opts.net ?? null;
    this.minimap = opts.minimap ?? null;
    this.winScore = opts.settings.winScore || winScoreFor(this.playerCount);
    this.authority = !(this.mode === 'online' && this.net && !this.net.isHost);
    this.rng = mulberry32(opts.settings.seed);

    const r = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(devicePixelRatio, 1.8));
    r.setSize(container.clientWidth, container.clientHeight);
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.1;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.autoClear = false;
    container.appendChild(r.domElement);
    this.renderer = r;

    const world = buildWorld(this.scene, this.obstacles, {
      map: this.mapId, players: this.playerCount, seed: opts.settings.seed,
    });
    this.arena = world.arena;
    this.spawns = world.spawns;
    if (this.rules !== 'ffa') {
      this.spawns = spawnPointsTeams(this.arena, this.playerCount, opts.settings.seed, i => this.teamOf(i));
    }
    this.obstacles.forEach(o => this.obstacleById.set(o.id, o));
    this.buildGrid();
    this.sun = world.sun;
    this.sunTarget = world.sunTarget;

    this.smokeTex = makeSmokeTex();
    this.glowTex = makeGlowTex();

    for (let i = 0; i < this.playerCount; i++) {
      const skin = SKINS[i % SKINS.length];
      const t = buildTank(skin.camo, skin.base, skin.accent);
      this.scene.add(t.group);
      this.tanks.push(t);

      const mm = new Map<THREE.MeshStandardMaterial, { c: THREE.Color; e: THREE.Color }>();
      t.group.traverse(o => {
        const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
        if (mat && (mat as THREE.MeshStandardMaterial).isMeshStandardMaterial && !mm.has(mat)) {
          mm.set(mat, { c: mat.color.clone(), e: mat.emissive.clone() });
        }
      });
      this.origMats.push(mm);

      const cam = new THREE.PerspectiveCamera(62, 1, 0.1, 1400);
      this.cams.push(cam);

      const lg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, 90)]);
      const laser = new THREE.Line(lg, new THREE.LineBasicMaterial({
        color: new THREE.Color(skin.accent), transparent: true, opacity: 0.3,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      t.muzzle.add(laser);
      this.lasers.push(laser);

      this.reload.push(0);
      this.scores.push(0);
      this.hitMarks.push(0);
      this.bodies.push({
        pos: new THREE.Vector3(), yaw: 0, speed: 0, turret: 0, elev: 0,
        hp: 100, dead: 0, boost: 1, invul: 0, recoil: 0, shake: 0,
        camYaw: 0, camPos: new THREE.Vector3(0, 40, 0), locked: false, hitFlash: 0,
        kills: 0, deaths: 0, isBot: false, team: -1,
        active: true, connected: true, life: 0, poseIgnoreUntil: 0,
        stuck: 0, unstick: 0, aiTimer: 0, aiNoise: 0, aiTarget: -1, aiStrafe: i % 2 ? 1 : -1,
        aPos: new THREE.Vector3(), aYaw: 0, aTurret: 0, aElev: 0, aSpeed: 0, aAt: 0,
        nPos: new THREE.Vector3(), nYaw: 0, nTurret: 0, nElev: 0, nSpeed: 0, nAt: 0,
        hasRemotePose: false,
        lastHitBy: -1, spawnIdx: i,
      });
      this.sfx.addEngine();
    }

    // who is a bot + team
    for (let i = 0; i < this.playerCount; i++) {
      const b = this.bodies[i];
      b.team = this.teamOf(i);
      if (this.mode === 'bot') b.isBot = i !== this.localIdx;
      else if (this.mode === 'online') b.isBot = i >= this.humanSlots;
      else b.isBot = false;
      if (this.mode === 'online') {
        b.active = b.isBot || i === this.localIdx ||
          (this.authority ? !!this.net?.isHumanOwned(i) : !!this.net?.names.has(i));
        b.connected = b.isBot || i === this.localIdx ||
          (this.authority && !!this.net?.isSlotConnected(i));
      }
    }

    for (let i = 0; i < this.playerCount; i++) this.respawn(i, i % this.spawns.length, true);
    this.bodies.forEach(b => { b.camYaw = b.yaw; b.camPos.copy(this.camWish(b)); });

    addEventListener('keydown', this.kd);
    addEventListener('keyup', this.ku);
    addEventListener('blur', this.blurAll);
    addEventListener('resize', this.resize);
    addEventListener('mouseup', this.mu);
    container.addEventListener('mousemove', this.mm);
    container.addEventListener('mousedown', this.md);
    container.addEventListener('contextmenu', this.prevent);

    this.resize();
    this.clock.start();
    this.loop();
  }

  /* ============================ NETWORK (wired from App) ============================ */
  /** Ownership belongs to the player session, not to a packet freshness timer. */
  handleSeatConnection(slot: number, connected: boolean) {
    if (!this.authority || this.mode !== 'online' || slot < 1 || slot >= this.humanSlots) return;
    const b = this.bodies[slot];
    if (!b || !this.net?.isHumanOwned(slot)) return;
    b.active = true;
    b.connected = connected;
    b.isBot = false;
    this.tanks[slot].group.visible = true;
    this.lasers[slot].visible = b.dead <= 0;
    this.remoteInputs.delete(slot);
    this.remoteInputAt.delete(slot);
    this.lastInputSeq.delete(slot);
    this.lastFireRequestSeq.delete(slot);
    this.freezeHumanTank(slot);
  }

  private freezeHumanTank(slot: number) {
    const b = this.bodies[slot];
    b.speed = 0;
    b.nSpeed = 0;
    b.locked = false;
    b.hasRemotePose = false;
    b.nPos.copy(b.pos);
    b.nYaw = b.yaw;
    b.nTurret = b.turret;
    b.nElev = b.elev;
    b.nAt = performance.now();
    b.aPos.copy(b.pos);
    b.aYaw = b.yaw;
    b.aTurret = b.turret;
    b.aElev = b.elev;
    b.aSpeed = 0;
    b.aAt = performance.now();
  }

  /**
   * Project a reported pose forward to "now". A tank that reported position P
   * while driving at `speed` is no longer at P by the time the packet lands;
   * without this every hop (guest → host → guest) silently adds its own lag,
   * which is exactly what made two guests disagree about each other.
   */
  private leadPose(out: THREE.Vector3, pos: THREE.Vector3, yaw: number, speed: number, seconds: number) {
    const t = THREE.MathUtils.clamp(seconds, 0, 0.3);
    return out.set(pos.x + Math.sin(yaw) * speed * t, 0, pos.z + Math.cos(yaw) * speed * t);
  }

  /** Seconds of smoothing lag we deliberately cancel out when extrapolating. */
  private static readonly SMOOTH_TAU = 0.05;

  /** Called by App-layer NetworkManager callbacks. */
  handleNetInput(slot: number, packet: InputPacket) {
    // Ownership is the only gate: a packet from the claimed seat's own connection is trusted.
    if (!this.authority || this.mode !== 'online' || slot < 1 || slot >= this.humanSlots ||
      !this.net?.isHumanOwned(slot)) return;
    const b = this.bodies[slot];
    if (!b || !b.active || b.dead > 0) return;
    const now = performance.now();
    const prev = this.lastInputSeq.get(slot) ?? -1;
    // Drop genuinely late packets, but accept a restarted counter (player re-entered).
    if (packet.seq <= prev && prev - packet.seq < 120) return;
    this.lastInputSeq.set(slot, packet.seq);
    this.remoteInputs.set(slot, packet);
    this.remoteInputAt.set(slot, now);
    b.connected = true;
    b.isBot = false;
    if (now < b.poseIgnoreUntil || typeof packet.px !== 'number') return;
    // Store the guest's pose EXACTLY as reported. This is the authority for
    // that tank; the host must never broadcast a smoothed/lagged copy of it.
    b.aPos.set(packet.px, 0, packet.pz);
    b.aYaw = packet.pyaw;
    b.aTurret = packet.ptur;
    b.aElev = packet.pelev;
    b.aSpeed = packet.pspd;
    b.aAt = now;
    if (typeof packet.pb === 'number') b.boost = THREE.MathUtils.clamp(packet.pb, 0, 1);
    b.hasRemotePose = true;
    b.connected = true;
    b.isBot = false;
  }

  /** Discrete, reliable fire press. Continuous movement remains on the fast channel. */
  handleNetFireRequest(slot: number, seq: number, _life: number) {
    if (!this.authority || this.mode !== 'online' || slot < 1 || slot >= this.humanSlots ||
      !this.net?.isHumanOwned(slot)) return;
    const last = this.lastFireRequestSeq.get(slot) ?? -1;
    if (seq <= last) return;
    this.lastFireRequestSeq.set(slot, seq);
    const b = this.bodies[slot];
    if (!b || !b.active || b.dead > 0 || this.winner !== null) return;
    if (b.hasRemotePose) {
      // Fire from where that guest actually was when it pulled the trigger.
      b.pos.copy(b.aPos);
      b.yaw = b.aYaw;
      b.turret = b.aTurret;
      b.elev = b.aElev;
      const rig = this.tanks[slot];
      rig.group.position.set(b.pos.x, terrainHeight(b.pos.x, b.pos.z) - 0.08, b.pos.z);
      rig.group.rotation.set(0, b.yaw, 0);
      rig.turret.rotation.y = b.turret;
      rig.barrel.rotation.x = -b.elev;
      rig.group.updateMatrixWorld(true);
    }
    b.isBot = false;
    this.shoot(slot);
  }

  handleNetState(s: { tanks: TankSnapshot[]; scores: number[]; deaths: number[]; winner: number | null; destroyed: number[] }, seq: number) {
    if (this.authority || seq <= this.lastStateSeq) return;
    this.lastStateSeq = seq;

    s.tanks.forEach(st => {
      const b = this.bodies[st.i];
      if (!b) return;
      if (!st.active) {
        b.active = false;
        b.connected = false;
        b.isBot = false;
        b.speed = 0;
        this.tanks[st.i].group.visible = false;
        this.lasers[st.i].visible = false;
        return;
      }

      const wasActive = b.active;
      if (!wasActive) this.respawnFromNet(st.i, st.x, st.z, st.yaw, st.turret, st.elev, st.life);
      b.active = true;
      b.connected = st.connected;
      b.isBot = st.bot;
      const wasAlive = b.dead <= 0;
      if (st.i === this.localIdx && !this.firstSelfSnapshot) {
        this.firstSelfSnapshot = true;
        if (st.dead <= 0 && b.pos.distanceTo(new THREE.Vector3(st.x, 0, st.z)) > 6) {
          // A returning commander starts from their reserved tank's actual position.
          b.pos.set(st.x, 0, st.z);
          b.yaw = st.yaw;
          b.turret = st.turret;
          b.elev = st.elev;
          b.speed = st.speed;
          b.camYaw = st.yaw;
          this.cams[st.i].position.copy(this.camWish(b));
        }
      }
      // damage feedback for the local player (host owns the hp value)
      const before = this.prevNetHp[st.i] ?? st.hp;
      if (st.hp < before - 0.5) b.hitFlash = 1;
      this.prevNetHp[st.i] = st.hp;

      if (st.dead > 0 && wasAlive) {
        b.dead = st.dead;
        b.deaths++;
        this.makeWreck(st.i);
        this.pushFeed(`${this.playerName(st.i)} منهدم شد 💥`, SKINS[st.i % SKINS.length].accent);
      } else if (st.dead <= 0 && (!wasAlive || st.life !== b.life)) {
        // Respawn at the HOST's authoritative spot — never pick our own.
        this.respawnFromNet(st.i, st.x, st.z, st.yaw, st.turret, st.elev, st.life);
      }
      b.dead = st.dead;
      b.life = st.life;
      b.hp = st.hp;
      b.invul = st.invul;
      // Local aim/lock/boost are simulated locally — never overwrite with stale host copies.
      if (st.i !== this.localIdx) {
        b.locked = !!st.locked;
        b.boost = st.boost;
      }
      this.reload[st.i] = st.reload;

      // The host already advanced each pose to "now" before sending, so this
      // snapshot is a shared truth. We remember when it arrived and extrapolate
      // from there, which lands every client on the same world position.
      b.nPos.set(st.x, 0, st.z);
      b.nYaw = st.yaw;
      b.nTurret = st.turret;
      b.nElev = st.elev;
      b.nAt = performance.now();
      if (st.i !== this.localIdx) b.nSpeed = st.speed;
    });

    // score-driven kill feed
    s.scores.forEach((sc, i) => {
      if (i >= this.playerCount) return;
      if (sc > this.scores[i]) {
        if (i === this.localIdx) this.hitMarks[i] = 1;
        this.pushFeed(`${this.playerName(i)} یک تانک شکار کرد 🎯`, SKINS[i % SKINS.length].accent);
      }
      this.scores[i] = sc;
    });
    s.deaths.forEach((d, i) => { if (this.bodies[i]) this.bodies[i].deaths = d; });
    this.winner = s.winner;
    this.winnerTeam = s.winner === null || this.rules === 'ffa' ? null : this.teamOf(s.winner);

    for (const id of s.destroyed) {
      if (!this.appliedDestroyed.has(id)) this.destroyObstacleById(id, false);
    }
  }
  handleNetFire(owner: number, origin: [number, number, number], dir: [number, number, number]) {
    if (this.authority) return;
    this.spawnShell(new THREE.Vector3(...origin), new THREE.Vector3(...dir), owner, false);
  }
  handleNetDestroy(id: number) {
    if (this.authority) return;
    this.destroyObstacleById(id, false);
  }
  handleNetTaunt(text: string, from: number) {
    this.pushFeed(`${this.playerName(from)}: ${text}`, '#facc15');
  }

  private sendState() {
    if (!this.net || !this.net.isHost) return;
    const destroyed: number[] = [];
    for (const o of this.obstacles) if (o.r <= 0 && o.destructible) destroyed.push(o.id);
    const now = performance.now();
    this.net.sendState(++this.inputSeq, {
      tanks: this.bodies.map((b, i) => {
        // Tanks the host simulates (its own + bots) are already "now".
        // For a guest seat, re-broadcast that guest's own authoritative pose
        // advanced to this instant — never the host's smoothed render copy,
        // whose lag would otherwise be inherited by every other guest.
        const remote = this.mode === 'online' && i !== this.localIdx &&
          i < this.humanSlots && b.hasRemotePose && b.dead <= 0;
        if (!remote) {
          return {
            active: b.active, bot: b.isBot, connected: b.connected, life: b.life,
            i, x: b.pos.x, z: b.pos.z, yaw: b.yaw, turret: b.turret, elev: b.elev,
            speed: b.speed, hp: b.hp, dead: b.dead, boost: b.boost, invul: b.invul,
            reload: this.reload[i], locked: b.locked ? 1 : 0,
          };
        }
        const lead = (now - b.aAt) / 1000 + this.net!.oneWaySec(i);
        const p = this.leadPose(this.tmpNet, b.aPos, b.aYaw, b.aSpeed, lead);
        return {
          active: b.active, bot: b.isBot, connected: b.connected, life: b.life,
          i, x: p.x, z: p.z, yaw: b.aYaw, turret: b.aTurret, elev: b.aElev,
          speed: b.aSpeed, hp: b.hp, dead: b.dead, boost: b.boost, invul: b.invul,
          reload: this.reload[i], locked: b.locked ? 1 : 0,
        };
      }),
      scores: [...this.scores],
      deaths: this.bodies.map(b => b.deaths),
      winner: this.winner,
      destroyed,
    });
  }

  /* ============================ INPUT ============================ */
  kd = (e: KeyboardEvent) => {
    this.keys[e.code] = true;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Slash', 'Enter', 'Tab'].includes(e.code)) e.preventDefault();
    if (e.code === 'KeyR' && this.winner !== null) this.reset();
  };
  ku = (e: KeyboardEvent) => { this.keys[e.code] = false; };
  blurAll = () => { this.keys = {}; this.mouseDown = false; this.rightDown = false; };
  prevent = (e: Event) => e.preventDefault();
  mm = (e: MouseEvent) => {
    const r = this.container.getBoundingClientRect();
    this.mouseNdc.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    this.mouseNdc.y = -((e.clientY - r.top) / r.height) * 2 + 1;
  };
  // Firing itself is handled once per frame inside update() so there is a
  // single, auditable code path for "should we send a FIRE_REQ right now".
  md = (e: MouseEvent) => {
    if (e.button === 0) this.mouseDown = true;
    if (e.button === 2) this.rightDown = true;
  };
  mu = (e: MouseEvent) => {
    if (e.button === 0) this.mouseDown = false;
    if (e.button === 2) this.rightDown = false;
  };

  resize = () => {
    if (!this.container || !this.renderer) return;
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.renderer.setSize(w, h);
    const split = this.mode === 'pvp' ? 2 : 1;
    this.cams.forEach(c => { c.aspect = (w / split) / h; c.updateProjectionMatrix(); });
  };

  mouseAim(): { target: THREE.Vector3; elev: number } {
    const cam = this.cams[this.localIdx] || this.cams[0];
    this.raycaster.setFromCamera(this.mouseNdc, cam);
    const ray = this.raycaster.ray;
    const hit = new THREE.Vector3();
    const ok = ray.intersectPlane(this.groundPlane, hit);
    let target: THREE.Vector3;
    if (ok && hit.distanceTo(ray.origin) < 400) {
      target = hit;
    } else {
      const flat = new THREE.Vector3(ray.direction.x, 0, ray.direction.z);
      if (flat.lengthSq() < 1e-5) cam.getWorldDirection(flat).setY(0);
      flat.normalize();
      target = new THREE.Vector3(ray.origin.x, 0, ray.origin.z).addScaledVector(flat, 160);
    }
    const centered = THREE.MathUtils.clamp(this.mouseNdc.y + 0.08, -1, 1);
    return { target, elev: centered * 0.28 };
  }

  /** In-game menu open: offline modes freeze, online keeps running with neutral input. */
  paused = false;
  setPaused(p: boolean) {
    this.paused = p;
    if (p) { this.keys = {}; this.mouseDown = false; this.rightDown = false; this.localFireHeld = false; }
  }

  humanInput(i: number): Input {
    const K = this.keys;
    const inp = zeroInput();
    if (this.paused) return inp;

    if (this.mode === 'pvp') {
      if (i === 0) {
        inp.throttle = (K.KeyW ? 1 : 0) - (K.KeyS ? 1 : 0);
        inp.steer = (K.KeyA ? 1 : 0) - (K.KeyD ? 1 : 0);
        inp.turretK = (K.KeyQ ? 1 : 0) - (K.KeyE ? 1 : 0);
        inp.fire = !!K.Space;
        inp.boost = !!(K.ShiftLeft || K.ControlLeft);
      } else {
        inp.throttle = (K.ArrowUp ? 1 : 0) - (K.ArrowDown ? 1 : 0);
        inp.steer = (K.ArrowLeft ? 1 : 0) - (K.ArrowRight ? 1 : 0);
        inp.turretK = (K.Comma ? 1 : 0) - (K.Period ? 1 : 0);
        inp.fire = !!(K.Enter || K.NumpadEnter || K.Slash);
        inp.boost = !!(K.ShiftRight || K.ControlRight);
      }
      // split-screen: keyboard-only turret (no shared mouse)
      return inp;
    }

    // single-viewport modes: mouse + WASD
    const { target, elev } = this.mouseAim();
    inp.mouseTarget = target;
    inp.aimElev = elev;
    inp.throttle = (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0);
    inp.steer = (K.KeyA || K.ArrowLeft ? 1 : 0) - (K.KeyD || K.ArrowRight ? 1 : 0);
    inp.turretK = (K.KeyQ ? 1 : 0) - (K.KeyE ? 1 : 0);
    inp.fire = !!(K.Space || this.mouseDown);
    inp.boost = !!(K.ShiftLeft || K.ShiftRight || this.rightDown);
    return inp;
  }

  /* ============================ BOT AI ============================ */
  /** Uniform spatial hash so 9 bots can probe the field without O(n·m) scans. */
  private buildGrid() {
    this.grid.clear();
    const cs = this.gridCell;
    for (const o of this.obstacles) {
      if (o.r <= 0) continue;
      const x0 = Math.floor((o.x - o.r) / cs), x1 = Math.floor((o.x + o.r) / cs);
      const z0 = Math.floor((o.z - o.r) / cs), z1 = Math.floor((o.z + o.r) / cs);
      for (let gx = x0; gx <= x1; gx++) {
        for (let gz = z0; gz <= z1; gz++) {
          const k = gx * 8192 + gz;
          let arr = this.grid.get(k);
          if (!arr) { arr = []; this.grid.set(k, arr); }
          arr.push(o);
        }
      }
    }
  }

  private cellAt(x: number, z: number): Obstacle[] | undefined {
    const cs = this.gridCell;
    return this.grid.get(Math.floor(x / cs) * 8192 + Math.floor(z / cs));
  }

  private blockedAt(x: number, z: number, pad: number): boolean {
    const cell = this.cellAt(x, z);
    if (!cell) return false;
    for (const o of cell) {
      if (o.r <= 0 || o.h < 1.0) continue;
      const dx = x - o.x, dz = z - o.z;
      if (dx * dx + dz * dz < (o.r + pad) * (o.r + pad)) return true;
    }
    return false;
  }

  private rayClearance(from: THREE.Vector3, heading: number, maxDist: number): number {
    const sx = Math.sin(heading), sz = Math.cos(heading);
    let clear = maxDist;
    for (let d = 3; d <= maxDist; d += 3) {
      const x = from.x + sx * d, z = from.z + sz * d;
      if (Math.abs(x) > this.arena - 5 || Math.abs(z) > this.arena - 5) { clear = Math.min(clear, d - 3); break; }
      if (this.blockedAt(x, z, 2.6)) { clear = Math.min(clear, d - 3); break; }
    }
    return clear;
  }

  private pickTarget(i: number): number {
    const b = this.bodies[i];
    if (b.aiTarget >= 0) {
      const t = this.bodies[b.aiTarget];
      if (t && t.active && t.dead <= 0 && !this.allies(i, b.aiTarget) && b.pos.distanceTo(t.pos) < this.arena * 1.6) return b.aiTarget;
    }
    let best = -1, bestScore = -Infinity;
    for (let k = 0; k < this.playerCount; k++) {
      if (k === i || !this.bodies[k].active || this.bodies[k].dead > 0) continue;
      if (this.allies(i, k)) continue;
      const d = b.pos.distanceTo(this.bodies[k].pos);
      let score = -d;
      if (k === b.lastHitBy) score += 60;
      if (this.lineOfSight(b.pos, this.bodies[k].pos)) score += 25;
      if (score > bestScore) { bestScore = score; best = k; }
    }
    return best;
  }

  botInput(i: number, dt: number): Input {
    const b = this.bodies[i];
    const cfg = DIFF[this.difficulty];
    const inp = zeroInput();

    b.aiTimer -= dt;
    if (b.aiTimer <= 0) {
      b.aiTimer = 0.6 + this.rng() * 0.5;
      b.aiNoise = (this.rng() - 0.5) * (this.difficulty === 'easy' ? 0.2 : 0.07);
      if (this.rng() < 0.25) b.aiStrafe *= -1;
    }

    const ti = this.pickTarget(i);
    b.aiTarget = ti;

    // ---- desired heading ----
    let desired: number;
    let wantSpeed = 1;
    if (ti < 0) {
      desired = Math.atan2(-b.pos.x, -b.pos.z) + b.aiNoise;
      wantSpeed = 0.7;
    } else {
      const t = this.bodies[ti];
      const dx = t.pos.x - b.pos.x, dz = t.pos.z - b.pos.z;
      const dist = Math.hypot(dx, dz);
      const toT = Math.atan2(dx, dz);
      const los = this.lineOfSight(b.pos, t.pos);

      if (!los) {
        desired = toT;                       // close in
        wantSpeed = 1;
      } else if (dist > cfg.range * 0.72) {
        desired = toT + b.aiNoise;           // advance
        wantSpeed = 1;
      } else if (dist < 15) {
        desired = toT + Math.PI * 0.72 * b.aiStrafe;  // back off / orbit
        wantSpeed = 0.85;
      } else {
        desired = toT + (Math.PI / 2.1) * b.aiStrafe + b.aiNoise; // strafe
        wantSpeed = 0.9;
      }
    }

    // keep away from the rim
    if (Math.hypot(b.pos.x, b.pos.z) > this.arena - 16) {
      desired = Math.atan2(-b.pos.x, -b.pos.z);
    }

    // ---- choose the most drivable heading among candidates ----
    let bestHeading = desired;
    let bestScore = -Infinity;
    for (const off of [0, 0.45, -0.45, 0.95, -0.95, 1.7, -1.7, 2.7, -2.7]) {
      const h = desired + off;
      const clr = this.rayClearance(b.pos, h, 26);
      const align = -Math.abs(angDiff(h, desired)) * 3.2;
      const score = clr * 2.4 + align + (off === 0 ? 1.5 : 0);
      if (score > bestScore) { bestScore = score; bestHeading = h; }
    }

    const clearAhead = this.rayClearance(b.pos, b.yaw, 20);
    const dYaw = angDiff(bestHeading, b.yaw);
    inp.steer = THREE.MathUtils.clamp(dYaw * 2.4, -1, 1);

    if (b.unstick > 0) {
      b.unstick -= dt;
      inp.throttle = -1;
      inp.steer = b.aiStrafe;
    } else if (clearAhead < 4.5) {
      inp.throttle = -0.75;
      inp.steer = THREE.MathUtils.clamp(dYaw * 3, -1, 1);
    } else {
      inp.throttle = wantSpeed * (Math.abs(dYaw) > 1.7 ? 0.4 : 1);
    }

    // stuck watchdog
    if (Math.abs(b.speed) < 1.4 && inp.throttle > 0.2) b.stuck += dt; else b.stuck = Math.max(0, b.stuck - dt * 0.5);
    if (b.stuck > 0.8) { b.unstick = 1.1; b.stuck = 0; b.aiStrafe *= -1; }

    inp.boost = clearAhead > 18 && Math.abs(dYaw) < 0.35 && b.boost > 0.4;

    // ---- turret aim with lead ----
    if (ti >= 0) {
      const t = this.bodies[ti];
      const dx = t.pos.x - b.pos.x, dz = t.pos.z - b.pos.z;
      const dist = Math.hypot(dx, dz);
      const tof = dist / CFG.shellSpeed;
      const tvx = Math.sin(t.yaw) * t.speed * cfg.lead;
      const tvz = Math.cos(t.yaw) * t.speed * cfg.lead;
      const aimWorld = Math.atan2(dx + tvx * tof, dz + tvz * tof) + b.aiNoise;
      const local = angDiff(aimWorld, b.yaw);
      const err = angDiff(local, b.turret);
      inp.turretK = THREE.MathUtils.clamp(err * 3.2, -1, 1);
      inp.aimWorld = aimWorld;
      inp.aimElev = THREE.MathUtils.clamp(dist / 900, 0, 0.1);

      const los = this.lineOfSight(b.pos, t.pos);
      b.locked = los && Math.abs(err) < cfg.err && dist < cfg.range;
      if (b.locked && this.reload[i] <= 0 && this.rng() < dt / Math.max(0.12, cfg.react)) {
        inp.fire = true;
      }
    } else {
      inp.turretK = THREE.MathUtils.clamp(-b.turret * 2, -1, 1);
    }

    return inp;
  }

  lineOfSight(a: THREE.Vector3, b: THREE.Vector3): boolean {
    const dx = b.x - a.x, dz = b.z - a.z;
    const L = Math.hypot(dx, dz);
    if (L < 0.5) return true;
    const steps = Math.min(60, Math.ceil(L / 3));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      if (this.blockedAt(a.x + dx * t, a.z + dz * t, 0)) return false;
    }
    return true;
  }

  /* ============================ SPAWN / DEATH ============================ */
  teamOf(i: number): number {
    if (this.rules === 'ffa') return -1;
    if (this.rules === 'coop') return i >= this.humanSlots ? 1 : 0;
    return i % 2; // teams: even = آبی, odd = سرخ
  }

  allies(a: number, b: number): boolean {
    if (a === b) return true;
    if (this.rules === 'ffa') return false;
    return this.teamOf(a) === this.teamOf(b);
  }

  teamScore(team: number): number {
    let s = 0;
    for (let i = 0; i < this.playerCount; i++) if (this.teamOf(i) === team) s += this.scores[i];
    return s;
  }

  playerName(i: number): string {
    if (this.net) {
      const n = this.net.names.get(i);
      if (n && this.mode === 'online') return n;
    }
    return SKINS[i % SKINS.length].name;
  }

  private spawnSpot(i: number): THREE.Vector3 {
    const b = this.bodies[i];
    let best = this.spawns[b.spawnIdx % this.spawns.length].clone();
    let bestScore = -Infinity;
    for (let k = 0; k < this.spawns.length; k++) {
      const s = this.spawns[k];
      let minEnemy = Infinity;
      for (let e = 0; e < this.playerCount; e++) {
        if (e === i || !this.bodies[e].active || this.bodies[e].dead > 0) continue;
        minEnemy = Math.min(minEnemy, Math.hypot(s.x - this.bodies[e].pos.x, s.z - this.bodies[e].pos.z));
      }
      let blocked = false;
      for (const o of this.obstacles) {
        if (o.r <= 0) continue;
        if (Math.hypot(s.x - o.x, s.z - o.z) < o.r + 5) { blocked = true; break; }
      }
      const score = (blocked ? -5000 : 0) + (minEnemy === Infinity ? 40 : minEnemy) + this.rng() * 6;
      if (score > bestScore) { bestScore = score; best = s.clone(); }
    }
    return best;
  }

  respawn(i: number, spawnIdx?: number, initial = false) {
    const b = this.bodies[i];
    const t = this.tanks[i];
    if (!b || !t) return;
    if (spawnIdx !== undefined) b.spawnIdx = spawnIdx;
    b.life++;
    b.poseIgnoreUntil = performance.now() + 600;

    const p = initial ? this.spawns[b.spawnIdx % this.spawns.length].clone() : this.spawnSpot(i);
    b.pos.set(p.x, 0, p.z);
    b.nPos.copy(b.pos);
    b.yaw = Math.atan2(-p.x, -p.z);
    b.nYaw = b.yaw;
    b.camYaw = b.yaw;
    b.turret = 0; b.nTurret = 0; b.elev = 0; b.nElev = 0;
    b.hp = 100; b.dead = 0; b.speed = 0; b.nSpeed = 0;
    b.boost = 1; b.invul = CFG.invul; b.recoil = 0; b.shake = 0;
    b.hitFlash = 0; b.locked = false; b.stuck = 0; b.unstick = 0;
    b.wreckVel = undefined; b.wreckSpin = undefined;
    b.hasRemotePose = false;
    b.lastHitBy = -1;
    // Clear networking history so a stale in-flight pose can't drag the
    // freshly spawned tank back toward where it died.
    b.aPos.copy(b.pos); b.aYaw = b.yaw; b.aTurret = 0; b.aElev = 0; b.aSpeed = 0;
    b.aAt = performance.now(); b.nAt = performance.now();
    this.reload[i] = 0.5;

    // restore turret onto hull
    if (t.turret.parent !== t.group) t.group.add(t.turret);
    t.turret.position.set(0, 1.18, -0.15);
    t.turret.rotation.set(0, 0, 0);
    t.barrel.rotation.set(0, 0, 0);
    t.barrel.position.set(0, 0.05, 1.05);
    t.shieldMesh.position.set(0, 1.2, 0);
    t.shieldMesh.rotation.set(0, 0, 0);

    this.origMats[i].forEach((v, m) => { m.color.copy(v.c); m.emissive.copy(v.e); });

    t.group.visible = b.active;
    t.group.position.set(p.x, terrainHeight(p.x, p.z), p.z);
    t.group.rotation.set(0, b.yaw, 0);
    t.shieldMesh.visible = true;
    this.lasers[i].visible = b.active;
    b.camPos.copy(this.camWish(b));

    if (!initial) {
      this.smoke(this.tmpV.set(p.x, terrainHeight(p.x, p.z) + 1.2, p.z), 9, 1.8, 0xa9dcff, 0.7, 1);
      this.spark(this.tmpV.set(p.x, terrainHeight(p.x, p.z) + 1, p.z), 14, 0x9fd8ff, 7);
      this.sfx.shield(0.6);
    }
  }

  /** Guest-side respawn at the HOST's authoritative spot (never pick our own). */
  respawnFromNet(i: number, x: number, z: number, yaw: number, turret: number, elev: number, life: number) {
    const b = this.bodies[i];
    const t = this.tanks[i];
    if (!b || !t) return;
    b.active = true;
    b.life = life;
    b.pos.set(x, 0, z);
    b.nPos.copy(b.pos);
    b.yaw = yaw;
    b.nYaw = yaw;
    b.camYaw = yaw;
    b.turret = turret; b.nTurret = turret;
    b.elev = elev; b.nElev = elev;
    b.hp = 100; b.dead = 0; b.speed = 0; b.nSpeed = 0;
    b.boost = 1; b.recoil = 0; b.shake = 0;
    b.hitFlash = 0; b.locked = false; b.stuck = 0; b.unstick = 0;
    b.wreckVel = undefined; b.wreckSpin = undefined;
    b.hasRemotePose = false;
    b.lastHitBy = -1;
    b.aPos.copy(b.pos); b.aYaw = yaw; b.aTurret = turret; b.aElev = elev; b.aSpeed = 0;
    b.aAt = performance.now(); b.nAt = performance.now();

    if (t.turret.parent !== t.group) t.group.add(t.turret);
    t.turret.position.set(0, 1.18, -0.15);
    t.turret.rotation.set(0, 0, 0);
    t.barrel.rotation.set(0, 0, 0);
    t.barrel.position.set(0, 0.05, 1.05);
    t.shieldMesh.position.set(0, 1.2, 0);
    t.shieldMesh.rotation.set(0, 0, 0);

    this.origMats[i].forEach((v, m) => { m.color.copy(v.c); m.emissive.copy(v.e); });

    t.group.visible = true;
    t.group.position.set(x, terrainHeight(x, z), z);
    t.group.rotation.set(0, yaw, 0);
    t.shieldMesh.visible = true;
    this.lasers[i].visible = true;
    b.camPos.copy(this.camWish(b));

    this.smoke(this.tmpV.set(x, terrainHeight(x, z) + 1.2, z), 9, 1.8, 0xa9dcff, 0.7, 1);
    this.spark(this.tmpV.set(x, terrainHeight(x, z) + 1, z), 14, 0x9fd8ff, 7);
    this.sfx.shield(0.6);
  }

  private makeWreck(i: number) {
    const b = this.bodies[i];
    const t = this.tanks[i];
    if (!t) return;
    this.origMats[i].forEach((_, m) => { m.color.setRGB(0.07, 0.06, 0.05); m.emissive.setRGB(0, 0, 0); });
    this.scene.attach(t.turret);
    b.wreckVel = new THREE.Vector3((this.rng() - 0.5) * 9, 15 + this.rng() * 5, (this.rng() - 0.5) * 9);
    b.wreckSpin = new THREE.Vector3((this.rng() - 0.5) * 9, (this.rng() - 0.5) * 9, (this.rng() - 0.5) * 9);
    this.lasers[i].visible = false;
    t.shieldMesh.visible = false;
    b.speed = 0;
    this.boom(this.tmpV.set(b.pos.x, terrainHeight(b.pos.x, b.pos.z) + 1.3, b.pos.z), 2.6);
  }

  checkWin(by: number) {
    if (this.winner !== null) return;
    if (this.rules === 'ffa') {
      if (this.scores[by] >= this.winScore) this.winner = by;
      return;
    }
    const team = this.teamOf(by);
    if (this.teamScore(team) >= this.winScore) {
      this.winnerTeam = team;
      this.winner = by;
    }
  }

  reset() {
    if (!this.authority) return; // only the host/offline sim can restart a match
    this.winner = null;
    this.winnerTeam = null;
    this.scores = this.scores.map(() => 0);
    this.feed = [];
    this.floaters = [];
    this.shells.forEach(s => { this.scene.remove(s.mesh); });
    this.shells = [];
    for (let i = 0; i < this.playerCount; i++) {
      this.bodies[i].kills = 0;
      this.bodies[i].deaths = 0;
      this.respawn(i, i % this.spawns.length, true);
    }
    this.pushFeed('نبرد جدید آغاز شد ⚔️', '#facc15');
  }

  pushFeed(text: string, color: string) {
    this.feed.push({ id: this.feedId++, text, color });
    if (this.feed.length > 6) this.feed.shift();
  }

  addFloater(text: string, pos: THREE.Vector3, color: string, big = false) {
    this.floaters.push({ id: Math.random(), text, color, pos: pos.clone(), life: 0, max: big ? 1.5 : 1.05, big });
    if (this.floaters.length > 26) this.floaters.shift();
  }

  /* ============================ FX ============================ */
  private push(p: Particle) {
    this.scene.add(p.obj);
    this.parts.push(p);
    if (this.parts.length > 760) {
      const old = this.parts.shift()!;
      this.scene.remove(old.obj);
    }
  }

  spark(pos: THREE.Vector3, n: number, color: number, power: number) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this.sparkGeo, new THREE.MeshBasicMaterial({
        color, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
      }));
      m.position.copy(pos);
      this.push({
        obj: m, kind: 'spark', grav: -19, spin: 0, base: 1, grow: 0,
        vel: new THREE.Vector3(this.rng() - 0.5, this.rng() * 1.3, this.rng() - 0.5).normalize()
          .multiplyScalar(power * (0.35 + this.rng())),
        life: 0, max: 0.32 + this.rng() * 0.6,
      });
    }
  }

  smoke(pos: THREE.Vector3, n: number, scale: number, color = 0x8a857d, op = 0.6, rise = 1) {
    for (let i = 0; i < n; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.smokeTex, color, transparent: true, opacity: op, depthWrite: false,
      }));
      sp.position.copy(pos).add(new THREE.Vector3(
        (this.rng() - 0.5) * scale * 0.7, this.rng() * scale * 0.35, (this.rng() - 0.5) * scale * 0.7));
      sp.scale.setScalar(scale * (0.65 + this.rng() * 0.6));
      sp.material.rotation = this.rng() * 6.28;
      this.push({
        obj: sp, kind: 'smoke', grav: 0.9 * rise, spin: (this.rng() - 0.5) * 0.9, base: op, grow: 2.3,
        vel: new THREE.Vector3((this.rng() - 0.5) * 2.2, (0.8 + this.rng() * 1.6) * rise, (this.rng() - 0.5) * 2.2),
        life: 0, max: 1.5 + this.rng() * 2.2,
      });
    }
  }

  fire(pos: THREE.Vector3, n: number, scale: number) {
    for (let i = 0; i < n; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.glowTex, color: this.rng() > 0.35 ? 0xff7a18 : 0xffc63a,
        transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      sp.position.copy(pos).add(new THREE.Vector3((this.rng() - 0.5) * scale, 0, (this.rng() - 0.5) * scale));
      sp.scale.setScalar(scale * (0.6 + this.rng() * 0.8));
      this.push({
        obj: sp, kind: 'fire', grav: 2.6, spin: 0, base: 0.95, grow: 1.6,
        vel: new THREE.Vector3((this.rng() - 0.5) * 0.9, 2 + this.rng() * 3, (this.rng() - 0.5) * 0.9),
        life: 0, max: 0.35 + this.rng() * 0.5,
      });
    }
  }

  debris(pos: THREE.Vector3, n: number, color: number, size = 1) {
    for (let i = 0; i < n; i++) {
      const s = (0.1 + this.rng() * 0.3) * size;
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(s, s * (0.4 + this.rng()), s * (0.6 + this.rng())),
        new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.35 })
      );
      m.position.copy(pos);
      m.castShadow = true;
      this.push({
        obj: m, kind: 'debris', grav: -25, spin: (this.rng() - 0.5) * 15, base: 1, grow: 0,
        vel: new THREE.Vector3(this.rng() - 0.5, this.rng() * 1.8 + 0.6, this.rng() - 0.5).multiplyScalar(9 * size),
        life: 0, max: 1.6 + this.rng() * 1.4,
      });
    }
  }

  boom(pos: THREE.Vector3, big = 1) {
    this.fire(pos, Math.round(12 * big), 2.2 * big);
    this.spark(pos, Math.round(24 * big), 0xffd060, 16 * big);
    this.smoke(pos, Math.round(8 * big), 3.2 * big, 0x2f2c27, 0.8, 1.35);
    this.smoke(this.tmpV.set(pos.x, terrainHeight(pos.x, pos.z) + 0.5, pos.z), Math.round(7 * big), 3 * big, 0xa2906e, 0.5, 0.5);
    this.debris(pos, Math.round(9 * big), 0x544a3c, big);

    if (this.scorchCount < 44) {
      const sc = new THREE.Mesh(new THREE.CircleGeometry(1.9 * big, 20), new THREE.MeshBasicMaterial({
        color: 0x0b0a08, transparent: true, opacity: 0.55, depthWrite: false,
      }));
      sc.rotation.x = -Math.PI / 2;
      sc.position.set(pos.x, terrainHeight(pos.x, pos.z) + 0.09, pos.z);
      this.scene.add(sc);
      this.scorchCount++;
    }

    if (this.activeLights < 7) {
      this.activeLights++;
      const l = new THREE.PointLight(0xff9a38, 70 * big, 38 * big, 2);
      l.position.copy(pos).setY(Math.max(1.6, pos.y));
      this.scene.add(l);
      const t0 = performance.now();
      const fade = () => {
        const k = (performance.now() - t0) / (430 * big);
        if (k >= 1 || this.disposed) { this.scene.remove(l); this.activeLights--; return; }
        l.intensity = 70 * big * (1 - k) * (1 - k);
        requestAnimationFrame(fade);
      };
      fade();
    }

    const ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 1.05, 44), new THREE.MeshBasicMaterial({
      color: 0xffdca8, transparent: true, opacity: 0.9, side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pos.x, terrainHeight(pos.x, pos.z) + 0.45, pos.z);
    this.scene.add(ring);
    const r0 = performance.now();
    const grow = () => {
      const k = (performance.now() - r0) / 620;
      if (k >= 1 || this.disposed) { this.scene.remove(ring); (ring.material as THREE.Material).dispose(); return; }
      ring.scale.setScalar(1 + k * 12 * big);
      (ring.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k);
      requestAnimationFrame(grow);
    };
    grow();

    for (const b of this.bodies) {
      const d = Math.hypot(b.pos.x - pos.x, b.pos.z - pos.z);
      if (d < 34) b.shake = Math.max(b.shake, (1 - d / 34) * 0.95 * big);
    }
    this.sfx.explosion(this.vol(pos), big);
  }

  vol(pos: THREE.Vector3): number {
    const cam = this.cams[this.localIdx] || this.cams[0];
    if (!cam) return 1;
    return Math.max(0.08, 1 - cam.position.distanceTo(pos) / 190);
  }

  /* ============================ COMBAT ============================ */
  shoot(i: number) {
    const b = this.bodies[i];
    if (!b || !b.active || b.dead > 0 || this.reload[i] > 0 || this.winner !== null) return;
    this.reload[i] = CFG.reload;
    const t = this.tanks[i];
    t.group.updateMatrixWorld(true);
    const origin = new THREE.Vector3();
    t.muzzle.getWorldPosition(origin);
    const dir = new THREE.Vector3(0, 0, 1).applyQuaternion(t.barrel.getWorldQuaternion(new THREE.Quaternion())).normalize();

    this.spawnShell(origin, dir, i, true);

    t.muzzleFlash.intensity = 55;
    (t.flashMesh.material as THREE.MeshBasicMaterial).opacity = 1;
    b.recoil = 1;
    b.shake = Math.max(b.shake, 0.42);
    b.speed -= 1.6;
    this.smoke(origin, 6, 1.5, 0xc6beaa, 0.6, 0.6);
    this.fire(origin, 4, 1.3);
    this.smoke(this.tmpV.set(origin.x, terrainHeight(origin.x, origin.z) + 0.3, origin.z), 4, 2.2, 0xa89878, 0.4, 0.3);
    this.sfx.shot(this.vol(origin));

    if (this.net && this.net.isHost) {
      this.net.send({ t: 'FIRE', owner: i, origin: [origin.x, origin.y, origin.z], dir: [dir.x, dir.y, dir.z] });
    }
  }

  private spawnShell(origin: THREE.Vector3, dir: THREE.Vector3, owner: number, local: boolean) {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.085, 1.2, 8),
      new THREE.MeshBasicMaterial({ color: 0xffe6a8 })
    );
    mesh.geometry.rotateX(Math.PI / 2);
    mesh.position.copy(origin);
    mesh.lookAt(origin.clone().add(dir));
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.glowTex, color: 0xffc46a, transparent: true, opacity: 0.95,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    glow.scale.setScalar(2.1);
    mesh.add(glow);
    this.scene.add(mesh);
    this.shells.push({
      mesh, glow, vel: dir.clone().multiplyScalar(CFG.shellSpeed),
      owner, life: 0, trail: 0,
    });
    if (local) this.sfx.shot(this.vol(origin));
  }

  damage(i: number, amount: number, by: number, at?: THREE.Vector3, crit = false) {
    const b = this.bodies[i];
    if (!b || !b.active || b.dead > 0 || this.winner !== null) return;
    if (!this.authority) {
      if (at) this.spark(at, 7, 0xffe4a3, 5);
      return;
    }
    if (by >= 0 && by < this.playerCount && this.allies(by, i) && by !== i) {
      this.addFloater('دوست‌آتش!', at || b.pos, '#93c5fd');
      return;
    }
    if (b.invul > 0) {
      this.addFloater('سپر فعال 🛡️', at || b.pos, '#7dd3fc');
      this.spark(at || b.pos, 8, 0x9fd8ff, 6);
      this.sfx.ricochet(this.vol(b.pos) * 0.7);
      return;
    }

    b.hp -= amount;
    b.hitFlash = 1;
    b.shake = Math.max(b.shake, 0.6);
    b.lastHitBy = by;
    if (by !== i) this.hitMarks[by] = 1;
    if (i === this.localIdx) this.hitMarks[i] = Math.max(this.hitMarks[i], 0.55);

    this.addFloater(crit ? `−${Math.round(amount)} بحرانی!` : `−${Math.round(amount)}`,
      at || b.pos, crit ? '#f87171' : '#fbbf24', crit);
    this.sfx.hitMetal(this.vol(b.pos), crit);

    if (b.hp <= 0) {
      b.hp = 0;
      b.dead = CFG.respawn;
      b.deaths++;
      if (by >= 0 && by !== i && by < this.playerCount) {
        this.scores[by]++;
        this.bodies[by].kills++;
        this.pushFeed(`${this.playerName(by)} ⚔️ ${this.playerName(i)}`, SKINS[by % SKINS.length].accent);
        this.checkWin(by);
      } else {
        this.pushFeed(`${this.playerName(i)} خودش را منهدم کرد!`, '#9ca3af');
      }
      this.makeWreck(i);
    }
  }

  private destroyObstacleById(id: number, broadcast: boolean) {
    const o = this.obstacleById.get(id);
    if (!o || o.r <= 0) return;
    this.appliedDestroyed.add(id);
    this.buildGrid();
    if (o.mesh) this.scene.remove(o.mesh);
    o.mesh = undefined;
    o.r = 0;
    o.hp = 0;
    if (broadcast && this.net && this.net.isHost) this.net.send({ t: 'DESTROY', id });
  }

  /* ============================ SIMULATION ============================ */
  private simulate(i: number, inp: Input, dt: number) {
    const b = this.bodies[i];

    const boosting = inp.boost && b.boost > 0.04 && inp.throttle > 0;
    b.boost = THREE.MathUtils.clamp(b.boost + (boosting ? -dt * 0.36 : dt * 0.19), 0, 1);
    if (boosting && this.rng() < dt * 5) this.sfx.nitro(this.vol(b.pos) * 0.5);

    const maxS = CFG.maxSpeed * (boosting ? 1.55 : 1);
    b.speed += inp.throttle * CFG.accel * dt * (boosting ? 1.3 : 1);
    if (inp.throttle === 0) b.speed *= Math.pow(0.1, dt);
    b.speed = THREE.MathUtils.clamp(b.speed, -maxS * 0.5, maxS);

    b.yaw += inp.steer * CFG.turn * dt *
      (b.speed < -0.3 ? -1 : 1) *
      (0.68 + 0.32 * Math.min(1, Math.abs(b.speed) / 6));

    let aimWorld: number | null = inp.aimWorld;
    if (aimWorld === null && inp.mouseTarget) {
      aimWorld = Math.atan2(inp.mouseTarget.x - b.pos.x, inp.mouseTarget.z - b.pos.z);
    }
    if (aimWorld !== null) {
      const want = angDiff(aimWorld, b.yaw);
      const d = angDiff(want, b.turret);
      b.turret += THREE.MathUtils.clamp(d * 0.32, -CFG.turretTurn * dt * 0.85, CFG.turretTurn * dt * 0.85);
    } else if (inp.turretK !== 0) {
      b.turret += inp.turretK * CFG.turretTurn * dt;
    } else {
      b.turret += THREE.MathUtils.clamp(-b.turret, -CFG.turretTurn * dt * 0.25, CFG.turretTurn * dt * 0.25);
    }
    b.turret = angDiff(b.turret, 0);

    let nearest = -1, nd = Infinity;
    for (let k = 0; k < this.playerCount; k++) {
      if (k === i || !this.bodies[k].active || this.bodies[k].dead > 0) continue;
      if (this.allies(i, k)) continue;
      const d = b.pos.distanceTo(this.bodies[k].pos);
      if (d < nd) { nd = d; nearest = k; }
    }
    if (nearest >= 0 && aimWorld !== null) {
      const eAng = Math.atan2(this.bodies[nearest].pos.x - b.pos.x, this.bodies[nearest].pos.z - b.pos.z);
      const canLock = nd < 95 && Math.abs(angDiff(eAng, b.yaw + b.turret)) < 0.14 && this.lineOfSight(b.pos, this.bodies[nearest].pos);
      if (canLock && !b.locked) this.sfx.lockOn();
      b.locked = canLock;
    } else if (!b.isBot) {
      b.locked = false;
    }

    const range = b.locked && nearest >= 0 ? nd : 55;
    const auto = Math.asin(THREE.MathUtils.clamp((CFG.gravity * range) / (CFG.shellSpeed ** 2), 0, 0.8)) / 2;
    const want = THREE.MathUtils.clamp(auto + inp.aimElev, -0.18, 0.55);
    b.elev += (want - b.elev) * Math.min(1, dt * 11);

    const fwd = new THREE.Vector3(Math.sin(b.yaw), 0, Math.cos(b.yaw));
    const next = b.pos.clone().addScaledVector(fwd, b.speed * dt);
    for (const o of this.obstacles) {
      if (o.r <= 0) continue;
      const dx = next.x - o.x, dz = next.z - o.z;
      const d = Math.hypot(dx, dz);
      const min = o.r + 1.9;
      if (d < min && d > 0.001) {
        next.x = o.x + (dx / d) * min;
        next.z = o.z + (dz / d) * min;
        b.speed *= 0.86;
      }
    }
    for (let k = 0; k < this.playerCount; k++) {
      if (k === i) continue;
      const o = this.bodies[k];
      if (!o.active || o.dead > 0) continue;
      const dx = next.x - o.pos.x, dz = next.z - o.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 3.9 && d > 0.001) {
        next.x = o.pos.x + (dx / d) * 3.9;
        next.z = o.pos.z + (dz / d) * 3.9;
        b.speed *= 0.45;
      }
    }
    const lim = this.arena - 3.5;
    next.x = THREE.MathUtils.clamp(next.x, -lim, lim);
    next.z = THREE.MathUtils.clamp(next.z, -lim, lim);
    b.pos.copy(next);
  }

  /**
   * Host-side rendering of a guest's tank. The authoritative pose is whatever
   * that guest reported; here we only estimate where it is at this instant and
   * ease the visual toward it. Nothing computed here is ever broadcast.
   */
  private applyRemotePose(i: number, dt: number) {
    const b = this.bodies[i];
    const lead = (performance.now() - b.aAt) / 1000
      + (this.net?.oneWaySec(i) ?? 0.045)
      + TankGame.SMOOTH_TAU;
    const target = this.leadPose(this.tmpNet, b.aPos, b.aYaw, b.aSpeed, lead);
    const gap = b.pos.distanceTo(target);
    if (gap > 14) {
      // Respawn or first packet — snap, never slide across the map.
      b.pos.copy(target);
      b.yaw = b.aYaw;
      b.turret = b.aTurret;
      b.elev = b.aElev;
    } else {
      const k = 1 - Math.exp(-dt / TankGame.SMOOTH_TAU);
      b.pos.lerp(target, k);
      b.yaw = lerpAng(b.yaw, b.aYaw, k);
      b.turret = lerpAng(b.turret, b.aTurret, k);
      b.elev += (b.aElev - b.elev) * Math.min(1, dt * 16);
    }
    b.speed = b.aSpeed;
    const lim = this.arena - 3.5;
    b.pos.x = THREE.MathUtils.clamp(b.pos.x, -lim, lim);
    b.pos.z = THREE.MathUtils.clamp(b.pos.z, -lim, lim);
  }

  /* ============================ MAIN UPDATE ============================ */
  update(dt: number) {
    this.time += dt;
    const guestMode = this.mode === 'online' && !this.authority;

    if (guestMode && !this.net?.connected) {
      // The host has parked this owned seat. Don't show unsynced local driving.
      this.bodies[this.localIdx].speed = 0;
    }

    if (this.mode === 'online' && this.authority && this.net) {
      for (let i = 1; i < this.humanSlots; i++) {
        const b = this.bodies[i];
        if (!this.net.isHumanOwned(i)) {
          // Unclaimed human seats are empty, not AI.
          b.active = false;
          b.connected = false;
          b.isBot = false;
          this.tanks[i].group.visible = false;
          continue;
        }
        if (!b.active) this.handleSeatConnection(i, this.net.isSlotConnected(i));
        b.isBot = false;
        // "Connected" = we heard from this seat recently OR its channel is open.
        b.connected = (performance.now() - (this.remoteInputAt.get(i) ?? -1e9) < 1500) ||
          this.net.isSlotConnected(i);
      }
    }

    const inputs: Input[] = [];
    for (let i = 0; i < this.playerCount; i++) {
      const b = this.bodies[i];
      let inp = zeroInput();
      if (this.winner === null && b.active && b.dead <= 0 &&
        !(guestMode && i === this.localIdx && !this.net?.connected)) {
        const isLocalHuman = this.mode === 'pvp' ? (i < 2) : (i === this.localIdx);
        if (isLocalHuman) {
          inp = this.humanInput(i);
        } else if (this.mode === 'online' && this.authority && i < this.humanSlots) {
          // A claimed seat remains human forever. Missing packets mean neutral
          // input, never an AI takeover or a second controller fighting its owner.
          // Firing is NOT read here: it travels exclusively over the reliable
          // FIRE_REQ message (see handleNetFireRequest), so there is only one
          // code path that can ever pull the trigger for a networked tank.
          const rp = this.remoteInputs.get(i);
          const fresh = (this.remoteInputAt.get(i) ?? 0) > performance.now() - 800;
          if (rp && fresh) {
            inp.boost = !!rp.boost;
            inp.throttle = THREE.MathUtils.clamp(rp.throttle, -1, 1);
            inp.steer = THREE.MathUtils.clamp(rp.steer, -1, 1);
          }
        } else if (b.isBot && this.authority) {
          inp = this.botInput(i, dt);
        }
      }
      inputs.push(inp);
    }

    // Guests never call shoot() locally — a FIRE_REQ is sent over the reliable
    // channel and the host decides. The button must keep firing while held
    // (same feel as the host/bot path), so we resend periodically while held
    // instead of once on the initial press: an edge-only trigger meant a
    // player holding the mouse down got exactly one shot for the whole hold.
    if (guestMode && this.net && this.winner === null && !this.paused) {
      const held = !!inputs[this.localIdx]?.fire;
      if (held) {
        this.fireRepeatTimer -= dt;
        if (!this.localFireHeld || this.fireRepeatTimer <= 0) {
          this.net.requestFire(++this.fireRequestSeq, this.bodies[this.localIdx]?.life ?? 0);
          this.fireRepeatTimer = 0.12; // host's own reload (1.3s) is the real limiter
        }
      } else {
        this.fireRepeatTimer = 0;
      }
      this.localFireHeld = held;
    } else {
      this.localFireHeld = false;
      this.fireRepeatTimer = 0;
    }

    for (let i = 0; i < this.playerCount; i++) {
      const b = this.bodies[i];
      const t = this.tanks[i];
      const inp = inputs[i];

      if (!b.active) {
        t.group.visible = false;
        this.sfx.setEngine(i, 0, 0);
        continue;
      }

      const prevReload = this.reload[i];
      this.reload[i] = Math.max(0, this.reload[i] - dt);
      if (prevReload > 0 && this.reload[i] === 0 && b.dead <= 0 && i === this.localIdx) this.sfx.reload(0.6);

      b.hitFlash = Math.max(0, b.hitFlash - dt * 3.2);
      this.hitMarks[i] = Math.max(0, this.hitMarks[i] - dt * 2.6);
      b.shake = Math.max(0, b.shake - dt * 2.3);

      /* ---- destroyed (dead timer is owned by the host; guests just render it) ---- */
      if (b.dead > 0) {
        if (this.authority) b.dead -= dt;
        const gy = terrainHeight(b.pos.x, b.pos.z);
        if (this.rng() < dt * 26) this.fire(this.tmpV.set(b.pos.x + (this.rng() - 0.5) * 2, gy + 1.3, b.pos.z + (this.rng() - 0.5) * 2), 1, 1.5);
        if (this.rng() < dt * 13) this.smoke(this.tmpV.set(b.pos.x, gy + 2.1, b.pos.z), 1, 2.5, 0x1a1815, 0.8, 1.7);
        if (b.wreckVel) {
          b.wreckVel.y -= 27 * dt;
          t.turret.position.addScaledVector(b.wreckVel, dt);
          t.turret.rotation.x += b.wreckSpin!.x * dt;
          t.turret.rotation.z += b.wreckSpin!.z * dt;
          const floorY = terrainHeight(t.turret.position.x + b.pos.x, t.turret.position.z + b.pos.z) + 0.6;
          if (t.turret.position.y < floorY) {
            t.turret.position.y = floorY;
            b.wreckVel.multiplyScalar(0.32);
            b.wreckVel.y = Math.abs(b.wreckVel.y) * 0.3;
            b.wreckSpin!.multiplyScalar(0.4);
          }
          if (this.rng() < dt * 9) this.smoke(t.turret.getWorldPosition(new THREE.Vector3()), 1, 1.3, 0x26231f, 0.6);
        }
        this.sfx.setEngine(i, 0, 0);
        if (b.dead <= 0 && this.winner === null && this.authority) this.respawn(i);
        this.updateVisuals(i, inp, dt, true);
        continue;
      }

      /* ---- who simulates this tank ---- */
      const remoteHumanSeat = this.authority && this.mode === 'online' && i !== this.localIdx && i < this.humanSlots;
      if (remoteHumanSeat) {
        const fresh = (this.remoteInputAt.get(i) ?? 0) > performance.now() - 800;
        if (fresh && b.hasRemotePose) this.applyRemotePose(i, dt);
        else if (b.hasRemotePose || b.speed !== 0) this.freezeHumanTank(i);
      } else {
        const simulateHere = this.authority || (guestMode && i === this.localIdx && !!this.net?.connected);
        if (simulateHere) this.simulate(i, inp, dt);
      }

      /* ---- guest renders everyone EXCEPT itself (own tank is 100% local, never snapped) ---- */
      if (guestMode && i !== this.localIdx) {
        // Same estimate the host makes, so all viewers agree on where this
        // tank is: snapshot + time in flight + time since it arrived, plus the
        // smoothing lag we are about to add below.
        const lead = (performance.now() - b.nAt) / 1000
          + (this.net?.oneWaySec(0) ?? 0.045)
          + TankGame.SMOOTH_TAU;
        const target = this.leadPose(this.tmpNet, b.nPos, b.nYaw, b.nSpeed, lead);
        if (b.pos.distanceTo(target) > 14) b.pos.copy(target);
        else b.pos.lerp(target, 1 - Math.exp(-dt / TankGame.SMOOTH_TAU));
        b.yaw = lerpAng(b.yaw, b.nYaw, 1 - Math.exp(-dt / TankGame.SMOOTH_TAU));
        b.turret = lerpAng(b.turret, b.nTurret, 1 - Math.exp(-dt / TankGame.SMOOTH_TAU));
        b.elev += (b.nElev - b.elev) * Math.min(1, dt * 12);
        b.speed = b.nSpeed;
      }
      // NOTE: the guest's own tank is never pulled toward the host echo. The echo is
      // always one round-trip behind (and sits on the spawn point until the host has
      // heard from us), so any continuous correction fights the player's own input.
      // Position is client-authoritative; the host only teleports us on respawn.

      // Visuals first so a shot fired this frame reads the muzzle's current
      // transform instead of last frame's (avoids a stale/offset shell origin).
      this.updateVisuals(i, inp, dt, false);

      /* ---- firing: local tank + bots only; networked shots arrive via FIRE_REQ ---- */
      if (inp.fire && this.authority) this.shoot(i);
    }

    // Guest sends THIS frame's pose so the host never re-drives our tank from delayed keys.
    if (guestMode && this.net?.connected) {
      this.inputTimer -= dt;
      if (this.inputTimer <= 0) {
        this.inputTimer = 1 / 30;
        const inp = inputs[this.localIdx];
        const me = this.bodies[this.localIdx];
        let aim: number | null = inp.aimWorld;
        if (aim === null && inp.mouseTarget) {
          aim = Math.atan2(inp.mouseTarget.x - me.pos.x, inp.mouseTarget.z - me.pos.z);
        }
        this.net.sendInput({
          seq: ++this.inputSeq,
          life: me.life,
          throttle: inp.throttle, steer: inp.steer, turretK: inp.turretK,
          fire: inp.fire, boost: inp.boost, aim, elev: inp.aimElev,
          px: me.pos.x, pz: me.pos.z, pyaw: me.yaw,
          ptur: me.turret, pelev: me.elev, pspd: me.speed, pb: me.boost,
        });
      }
    }

    if (this.authority && this.net && this.net.isHost) {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) { this.stateTimer = 1 / 30; this.sendState(); }
    }

    this.updateShells(dt);
    this.updateParticles(dt);
    this.updateFloaters(dt);
    this.updateCameras(dt);

    const lb = this.bodies[this.localIdx];
    if (lb && this.sun) {
      this.sunTarget.position.set(lb.pos.x, 0, lb.pos.z);
      this.sun.position.set(lb.pos.x + 70, 95, lb.pos.z + 45);
    }

    const lb2 = this.bodies[this.localIdx];
    if (lb2 && lb2.dead <= 0) {
      this.sfx.setEngine(this.localIdx, Math.min(1, Math.abs(lb2.speed) / CFG.maxSpeed + 0.12), 0.9, inputs[this.localIdx]?.boost);
    }
    for (let i = 0; i < this.playerCount; i++) {
      if (i === this.localIdx) continue;
      const b = this.bodies[i];
      this.sfx.setEngine(i, b.dead > 0 ? 0 : Math.min(1, Math.abs(b.speed) / CFG.maxSpeed), this.vol(b.pos) * 0.55, false);
    }
  }

  private updateVisuals(i: number, inp: Input, dt: number, dead: boolean) {
    const b = this.bodies[i];
    const t = this.tanks[i];
    const gy = terrainHeight(b.pos.x, b.pos.z);
    terrainNormal(b.pos.x, b.pos.z, this.tmpN);

    t.group.position.set(b.pos.x, gy - 0.08, b.pos.z);
    t.group.rotation.order = 'YXZ';
    t.group.rotation.y = b.yaw;

    const fwd = new THREE.Vector3(Math.sin(b.yaw), 0, Math.cos(b.yaw));
    const right = new THREE.Vector3(Math.cos(b.yaw), 0, -Math.sin(b.yaw));
    const slopeF = this.tmpN.dot(fwd) * 1.6;
    const slopeS = this.tmpN.dot(right) * 1.6;
    const pitch = -Math.asin(THREE.MathUtils.clamp(slopeF, -0.5, 0.5)) - inp.throttle * 0.03 - b.recoil * 0.04;
    const roll = Math.asin(THREE.MathUtils.clamp(slopeS, -0.5, 0.5)) - inp.steer * Math.abs(b.speed) * 0.0035;
    t.group.rotation.x = THREE.MathUtils.lerp(t.group.rotation.x, dead ? pitch * 0.4 : pitch, 0.16);
    t.group.rotation.z = THREE.MathUtils.lerp(t.group.rotation.z, dead ? roll * 0.4 + 0.05 : roll, 0.16);

    t.turret.rotation.y = b.turret;
    t.barrel.rotation.x = -b.elev;
    b.recoil = Math.max(0, b.recoil - dt * 3.4);
    t.barrel.position.z = 1.05 - Math.sin(b.recoil * Math.PI * 0.5) * 0.6;

    t.muzzleFlash.intensity *= Math.pow(0.00002, dt);
    const fm = t.flashMesh.material as THREE.MeshBasicMaterial;
    fm.opacity *= Math.pow(0.00004, dt);
    t.flashMesh.scale.setScalar(0.7 + (1 - fm.opacity) * 1.5);

    const wd = b.speed * dt * 2.7;
    for (const w of t.wheels) w.rotation.x += wd;
    for (const m of t.trackMats) if (m.map) m.map.offset.y -= b.speed * dt * 0.45;

    if (t.antenna) {
      t.antenna.rotation.x = Math.sin(this.time * 7 + i) * 0.05 - b.speed * 0.018;
      t.antenna.rotation.z = -inp.steer * 0.14;
    }

    // shield bubble (invul timer owned by host; guests render the networked value)
    if (b.invul > 0) {
      t.shieldMesh.visible = true;
      t.shieldMesh.rotation.y += dt * 2.4;
      t.shieldMesh.rotation.x += dt * 1.1;
      (t.shieldMesh.material as THREE.MeshStandardMaterial).opacity = 0.42 + Math.sin(this.time * 7) * 0.22;
      if (this.authority) b.invul = Math.max(0, b.invul - dt);
    } else if (t.shieldMesh.visible) {
      t.shieldMesh.visible = false;
    }

    if (b.hitFlash > 0.01) {
      const f = b.hitFlash * 0.55;
      this.origMats[i].forEach((v, m) => {
        m.emissive.setRGB(v.e.r + f, v.e.g + f * 0.35, v.e.b + f * 0.2);
      });
    } else {
      this.origMats[i].forEach((v, m) => { if (m.emissive.r > v.e.r + 0.01) m.emissive.copy(v.e); });
    }

    if (dead) return;

    if (Math.abs(b.speed) > 3.6 && this.rng() < dt * 18) {
      const side = this.rng() > 0.5 ? 1 : -1;
      const p = b.pos.clone().addScaledVector(fwd, -2.1 * Math.sign(b.speed))
        .addScaledVector(right, side * 1.35).setY(gy + 0.4);
      this.smoke(p, 1, 1.5, 0xa3926f, 0.34, 0.4);
    }
    if (this.rng() < dt * 7) {
      this.smoke(b.pos.clone().addScaledVector(fwd, -2.3).setY(gy + 1.3), 1, 0.7, 0x4b4b4b, 0.28, 1);
    }
    if (b.hp < 55 && this.rng() < dt * (b.hp < 26 ? 15 : 6)) {
      this.smoke(b.pos.clone().setY(gy + 1.9), 1, 1.3, b.hp < 26 ? 0x1e1c19 : 0x6f6a61, 0.62, 1.5);
    }
    if (b.hp < 26 && this.rng() < dt * 9) {
      this.fire(b.pos.clone().addScaledVector(fwd, -1.2).setY(gy + 1.4), 1, 0.9);
    }

    (this.lasers[i].material as THREE.LineBasicMaterial).opacity = b.locked ? 0.8 : 0.24;
  }

  private updateShells(dt: number) {
    for (let s = this.shells.length - 1; s >= 0; s--) {
      const sh = this.shells[s];
      sh.life += dt;
      sh.vel.y -= CFG.gravity * dt;
      const prev = sh.mesh.position.clone();
      sh.mesh.position.addScaledVector(sh.vel, dt);
      sh.mesh.lookAt(sh.mesh.position.clone().add(sh.vel));
      sh.trail -= dt;
      if (sh.trail <= 0) { sh.trail = 0.02; this.smoke(sh.mesh.position, 1, 0.42, 0xdcd6c6, 0.35, 0.2); }

      const p = sh.mesh.position;
      let hit: 'ground' | 'tank' | 'obj' | 'ricochet' | null = null;
      let hitIdx = -1;
      let crit = false;

      if (p.y < terrainHeight(p.x, p.z) + 0.2 || Math.abs(p.x) > this.arena - 1 || Math.abs(p.z) > this.arena - 1 || sh.life > 5) {
        hit = 'ground';
      }

      if (!hit) {
        const seg = new THREE.Line3(prev, p.clone());
        const cp = new THREE.Vector3();
        for (let bi = 0; bi < this.playerCount; bi++) {
          const b = this.bodies[bi];
          if (!b.active || b.dead > 0) continue;
          if (bi === sh.owner && sh.life < 0.3) continue;
          const center = this.tmpV.set(b.pos.x, terrainHeight(b.pos.x, b.pos.z) + 1.15, b.pos.z);
          seg.closestPointToPoint(center.clone(), true, cp);
          if (cp.distanceTo(center) < 2.2) {
            p.copy(cp);
            hitIdx = bi;
            const fwd = new THREE.Vector3(Math.sin(b.yaw), 0, Math.cos(b.yaw));
            const dirN = sh.vel.clone().normalize();
            const facing = Math.abs(dirN.dot(fwd));
            const rear = dirN.dot(fwd) > 0.42;
            if (facing < 0.24 && this.rng() < 0.7) {
              hit = 'ricochet';
              this.spark(p.clone(), 30, 0xffe080, 17);
              this.sfx.ricochet(this.vol(p));
              this.addFloater('کمانه! 🛡️', p.clone().setY(p.y + 1.4), '#cbd5e1');
              this.damage(bi, 4, sh.owner, p, false);
            } else {
              hit = 'tank';
              crit = rear;
              if (!this.authority && sh.owner === this.localIdx) this.hitMarks[this.localIdx] = 1;
              this.damage(bi, crit ? CFG.critDamage : CFG.baseDamage, sh.owner, p, crit);
              this.spark(p.clone(), 30, 0xfff0c0, 15);
            }
            break;
          }
        }
      }

      if (!hit) {
        for (const o of this.obstacles) {
          if (o.r <= 0) continue;
          if (Math.hypot(p.x - o.x, p.z - o.z) < o.r + 0.3 && p.y < terrainHeight(o.x, o.z) + o.h + 0.6) {
            hit = 'obj';
            if (o.destructible && this.authority) {
              o.hp--;
              this.debris(p.clone(), 9, o.type === 'fuel' ? 0xcf8b2c : o.type === 'sandbag' ? 0x9c9073 : 0x7d5c36);
              this.sfx.wood(this.vol(p));
              if (o.hp <= 0) {
                const bp = new THREE.Vector3(o.x, terrainHeight(o.x, o.z) + 1.4, o.z);
                const isFuel = o.type === 'fuel';
                this.destroyObstacleById(o.id, true);
                this.boom(bp, isFuel ? 2.6 : 1.25);
                this.addFloater(isFuel ? 'انفجار مخزن سوخت! 🔥' : 'متلاشی شد!', bp.clone().setY(bp.y + 2), '#fb923c', true);
                const rad = isFuel ? 12 : 7;
                for (let bi = 0; bi < this.playerCount; bi++) {
                  const d = this.bodies[bi].pos.distanceTo(bp);
                  if (d < rad) this.damage(bi, (isFuel ? 46 : 20) * (1 - d / rad), sh.owner, this.bodies[bi].pos, false);
                }
                if (isFuel) {
                  for (const o2 of this.obstacles) {
                    if (o2.r > 0 && o2.destructible && o2.id !== o.id &&
                      Math.hypot(o2.x - o.x, o2.z - o.z) < 9) {
                      o2.hp = Math.min(o2.hp, 1);
                    }
                  }
                }
              }
            } else if (!o.destructible) {
              this.debris(p.clone(), 8, 0x726a5d);
              this.spark(p.clone(), 10, 0xffe9b0, 9);
              this.sfx.hitMetal(this.vol(p) * 0.6, false);
            } else {
              this.debris(p.clone(), 6, 0x7d5c36);
            }
            break;
          }
        }
      }

      if (hit) {
        if (hit !== 'ricochet') {
          this.boom(p.clone().setY(Math.max(terrainHeight(p.x, p.z) + 0.4, p.y)), hit === 'tank' ? (crit ? 1.35 : 1.05) : 0.85);
          if (hit !== 'tank' || hitIdx < 0) {
            for (let bi = 0; bi < this.playerCount; bi++) {
              const d = this.bodies[bi].pos.distanceTo(p);
              if (d < CFG.splashRadius) this.damage(bi, CFG.splashDamage * (1 - d / CFG.splashRadius), sh.owner, this.bodies[bi].pos, false);
            }
          }
        }
        this.scene.remove(sh.mesh);
        this.shells.splice(s, 1);
      }
    }
  }

  private updateParticles(dt: number) {
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const p = this.parts[i];
      p.life += dt;
      const k = p.life / p.max;
      if (k >= 1) { this.scene.remove(p.obj); this.parts.splice(i, 1); continue; }
      p.vel.y += p.grav * dt;
      p.obj.position.addScaledVector(p.vel, dt);

      if (p.kind === 'smoke') {
        p.vel.multiplyScalar(Math.pow(0.34, dt));
        p.obj.scale.multiplyScalar(1 + dt * p.grow * 0.45);
        const m = (p.obj as THREE.Sprite).material;
        m.opacity = p.base * Math.min(1, k * 9) * Math.pow(1 - k, 1.5);
        m.rotation += p.spin * dt;
      } else if (p.kind === 'fire') {
        p.obj.scale.multiplyScalar(1 - dt * 1.15);
        const m = (p.obj as THREE.Sprite).material;
        m.opacity = p.base * (1 - k);
      } else if (p.kind === 'spark') {
        ((p.obj as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = 1 - k;
        const gy = terrainHeight(p.obj.position.x, p.obj.position.z);
        if (p.obj.position.y < gy + 0.06) {
          p.obj.position.y = gy + 0.06;
          p.vel.y *= -0.42; p.vel.x *= 0.62; p.vel.z *= 0.62;
        }
      } else {
        p.obj.rotation.x += p.spin * dt;
        p.obj.rotation.z += p.spin * dt * 0.8;
        const gy = terrainHeight(p.obj.position.x, p.obj.position.z);
        if (p.obj.position.y < gy + 0.14) {
          p.obj.position.y = gy + 0.14;
          p.vel.y *= -0.34; p.vel.x *= 0.68; p.vel.z *= 0.68; p.spin *= 0.5;
        }
      }
    }
  }

  private updateFloaters(dt: number) {
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.life += dt;
      f.pos.y += dt * 2.4;
      if (f.life >= f.max) this.floaters.splice(i, 1);
    }
  }

  private camWish(b: Body): THREE.Vector3 {
    const back = new THREE.Vector3(-Math.sin(b.camYaw), 0, -Math.cos(b.camYaw));
    const gy = terrainHeight(b.pos.x, b.pos.z);
    return new THREE.Vector3(b.pos.x, gy + 5.6, b.pos.z).addScaledVector(back, 12.2);
  }

  private updateCameras(dt: number) {
    const rendered = this.mode === 'pvp' ? [0, 1] : [this.localIdx];
    for (const i of rendered) {
      const b = this.bodies[i];
      const cam = this.cams[i];
      if (!b || !cam) continue;
      const gy = terrainHeight(b.pos.x, b.pos.z);

      if (b.dead > 0) {
        b.camYaw += dt * 0.4;
        const want = new THREE.Vector3(b.pos.x - Math.sin(b.camYaw) * 16, gy + 9, b.pos.z - Math.cos(b.camYaw) * 16);
        cam.position.lerp(want, 1 - Math.pow(0.05, dt));
        cam.lookAt(b.pos.x, gy + 1.4, b.pos.z);
      } else {
        const aim = b.yaw + b.turret;
        b.camYaw = lerpAng(b.camYaw, aim, 1 - Math.pow(0.0016, dt));
        const want = this.camWish(b);
        const wy = terrainHeight(want.x, want.z) + 2.2;
        if (want.y < wy) want.y = wy;
        cam.position.lerp(want, 1 - Math.pow(0.0006, dt));
        const look = new THREE.Vector3(
          b.pos.x + Math.sin(b.camYaw) * 14,
          gy + 2.3,
          b.pos.z + Math.cos(b.camYaw) * 14
        );
        cam.lookAt(look);
        const wantFov = Math.abs(b.speed) > CFG.maxSpeed * 1.15 ? 71 : 62;
        if (Math.abs(cam.fov - wantFov) > 0.3) { cam.fov += (wantFov - cam.fov) * dt * 4; cam.updateProjectionMatrix(); }
      }
      if (b.shake > 0.01) {
        cam.position.x += (this.rng() - 0.5) * b.shake;
        cam.position.y += (this.rng() - 0.5) * b.shake * 0.8;
        cam.position.z += (this.rng() - 0.5) * b.shake;
      }
    }
  }

  /* ============================ MINIMAP ============================ */
  attachMinimap(canvas: HTMLCanvasElement) {
    this.minimap = canvas;
  }

  drawMinimap() {
    const cv = this.minimap;
    if (!cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const W = cv.width, H = cv.height;
    const cx = W / 2, cy = H / 2;
    const R = Math.min(W, H) / 2 - 3;
    const scale = R / (this.arena * 1.05);
    const lb = this.bodies[this.localIdx];
    if (!lb) return;

    ctx.clearRect(0, 0, W, H);

    const grd = ctx.createRadialGradient(cx, cy, R * 0.15, cx, cy, R);
    grd.addColorStop(0, 'rgba(24,34,24,0.92)');
    grd.addColorStop(1, 'rgba(8,12,9,0.94)');
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fillStyle = grd; ctx.fill();

    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R - 1, 0, 7); ctx.clip();

    ctx.strokeStyle = 'rgba(150,190,140,0.14)';
    ctx.lineWidth = 1;
    const step = 25 * scale;
    const ox = ((-lb.pos.x * scale) % step + step) % step;
    const oy = ((-lb.pos.z * scale) % step + step) % step;
    for (let x = ox - R; x < R; x += step) { ctx.beginPath(); ctx.moveTo(cx + x, cy - R); ctx.lineTo(cx + x, cy + R); ctx.stroke(); }
    for (let y = oy - R; y < R; y += step) { ctx.beginPath(); ctx.moveTo(cx - R, cy + y); ctx.lineTo(cx + R, cy + y); ctx.stroke(); }

    const toMap = (x: number, z: number) => [cx + (x - lb.pos.x) * scale, cy + (z - lb.pos.z) * scale] as const;

    const [bx0, by0] = toMap(-this.arena, -this.arena);
    const [bx1, by1] = toMap(this.arena, this.arena);
    ctx.strokeStyle = 'rgba(226,180,90,0.5)';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx0, by0, bx1 - bx0, by1 - by0);

    for (const o of this.obstacles) {
      if (o.r <= 0) continue;
      const [x, y] = toMap(o.x, o.z);
      if (x < cx - R - 8 || x > cx + R + 8 || y < cy - R - 8 || y > cy + R + 8) continue;
      ctx.beginPath();
      ctx.arc(x, y, Math.max(1.2, o.r * scale), 0, 7);
      ctx.fillStyle = o.destructible
        ? (o.type === 'fuel' || o.type === 'barrel' ? 'rgba(249,115,22,0.85)' : 'rgba(203,180,120,0.6)')
        : 'rgba(120,130,120,0.55)';
      ctx.fill();
    }

    for (const s of this.spawns) {
      const [x, y] = toMap(s.x, s.z);
      ctx.strokeStyle = 'rgba(125,211,252,0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.stroke();
    }

    const sweep = (this.time * 1.5) % (Math.PI * 2);
    const conic = (ctx as unknown as { createConicGradient?: (a: number, x: number, y: number) => CanvasGradient }).createConicGradient;
    const sg = typeof conic === 'function' ? conic.call(ctx, sweep, cx, cy) : null;
    if (sg) {
      sg.addColorStop(0, 'rgba(120,255,170,0.22)');
      sg.addColorStop(0.12, 'rgba(120,255,170,0)');
      sg.addColorStop(1, 'rgba(120,255,170,0)');
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.fillStyle = sg; ctx.fill();
    }

    for (let i = 0; i < this.playerCount; i++) {
      const b = this.bodies[i];
      if (!b.active) continue;
      const [x, y] = toMap(b.pos.x, b.pos.z);
      const col = SKINS[i % SKINS.length].accent;
      if (b.dead > 0) {
        ctx.fillStyle = 'rgba(120,120,120,0.6)';
        ctx.beginPath(); ctx.arc(x, y, 2.5, 0, 7); ctx.fill();
        continue;
      }
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-b.yaw + Math.PI);
      ctx.fillStyle = i === this.localIdx ? '#f8fafc' : col;
      ctx.beginPath();
      ctx.moveTo(0, -6.5); ctx.lineTo(4.6, 5); ctx.lineTo(0, 2.6); ctx.lineTo(-4.6, 5);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      if (i === this.localIdx) {
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(x, y, 8.5, 0, 7); ctx.stroke();
      }
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.65;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.sin(b.yaw + b.turret) * 11, y + Math.cos(b.yaw + b.turret) * 11);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.restore();

    ctx.strokeStyle = 'rgba(226,180,90,0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(cx, cy, R - 3, 0, 7); ctx.stroke();
  }

  /* ============================ RENDER ============================ */
  private floatersScreen() {
    const cam = this.cams[this.localIdx] || this.cams[0];
    if (!cam || !this.container) return [];
    const w = this.container.clientWidth, h = this.container.clientHeight;
    const out: { id: number; text: string; color: string; x: number; y: number; o: number; s: number }[] = [];
    for (const f of this.floaters) {
      const pr = f.pos.clone().project(cam);
      if (pr.z > 1) continue;
      const k = f.life / f.max;
      out.push({
        id: f.id, text: f.text, color: f.color,
        x: ((pr.x + 1) * w) / 2, y: ((-pr.y + 1) * h) / 2,
        o: Math.sin(k * Math.PI), s: (f.big ? 1.45 : 1.1) - k * 0.25,
      });
    }
    return out;
  }

  render() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    const r = this.renderer;
    r.setScissorTest(false);
    r.clear();

    if (this.mode === 'pvp') {
      r.setScissorTest(true);
      for (let i = 0; i < 2; i++) {
        const x = i * (w / 2);
        r.setViewport(x, 0, w / 2, h);
        r.setScissor(x, 0, w / 2, h);
        r.render(this.scene, this.cams[i]);
      }
      r.setScissorTest(false);
      return;
    }
    r.setViewport(0, 0, w, h);
    r.render(this.scene, this.cams[this.localIdx] || this.cams[0]);
  }

  loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, this.clock.getDelta());
    try {
      if (!(this.paused && this.mode !== 'online')) this.update(dt);
      this.render();
    } catch (err) {
      console.error('tank loop error', err);
    }

    this.mmTick -= dt;
    if (this.mmTick <= 0) { this.mmTick = 1 / 20; this.drawMinimap(); }

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 1 / 14;
      let alive = 0;
      for (const b of this.bodies) if (b.active && b.dead <= 0) alive++;
      this.onHud({
        players: this.bodies.map((b, i) => ({
          idx: i,
          name: this.playerName(i),
          color: SKINS[i % SKINS.length].accent,
          hp: Math.max(0, Math.round(b.hp)), maxHp: 100,
          kills: this.scores[i], deaths: b.deaths,
          dead: Math.max(0, b.dead), reload: 1 - this.reload[i] / CFG.reload,
          boost: b.boost, locked: b.locked,
          isBot: b.isBot, isLocal: i === this.localIdx, alive: b.active && b.dead <= 0,
          team: b.team,
          active: b.active,
          connected: b.connected,
        })),
        feed: [...this.feed],
        winner: this.winner,
        winnerTeam: this.winnerTeam,
        winScore: this.winScore,
        rules: this.rules,
        teamScores: [this.teamScore(0), this.teamScore(1)],
        alive,
        hitMark: Math.max(0, this.hitMarks[this.localIdx] ?? 0),
        hitMarks: this.hitMarks.map(v => Math.max(0, v)),
        damageFlash: Math.max(0, this.bodies[this.localIdx]?.hitFlash ?? 0),
        ping: this.net?.ping ?? 0,
        isAuthority: this.authority,
        mode: this.mode,
        mapName: this.mapId === 'plains' ? 'دشت زرهی' : this.mapId === 'base' ? 'پایگاه متروکه' : 'درهٔ کمین',
        arena: this.arena,
        floaters: this.floatersScreen(),
      });
    }
  };

  sendTaunt(text: string) {
    this.pushFeed(`${this.playerName(this.localIdx)}: ${text}`, '#facc15');
    if (this.net) this.net.send({ t: 'TAUNT', text, from: this.localIdx });
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    removeEventListener('keydown', this.kd);
    removeEventListener('keyup', this.ku);
    removeEventListener('blur', this.blurAll);
    removeEventListener('resize', this.resize);
    removeEventListener('mouseup', this.mu);
    if (this.container) {
      this.container.removeEventListener('mousemove', this.mm);
      this.container.removeEventListener('mousedown', this.md);
      this.container.removeEventListener('contextmenu', this.prevent);
    }
    this.sfx.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

/* ---------------- textures ---------------- */
function makeSmokeTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 34; i++) {
    const x = 64 + (Math.random() - 0.5) * 56;
    const y = 64 + (Math.random() - 0.5) * 56;
    const r = 18 + Math.random() * 30;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, 'rgba(255,255,255,0.26)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
  }
  g.globalCompositeOperation = 'destination-in';
  const mask = g.createRadialGradient(64, 64, 16, 64, 64, 64);
  mask.addColorStop(0, 'rgba(0,0,0,1)');
  mask.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = mask;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeGlowTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  grd.addColorStop(0, 'rgba(255,252,235,1)');
  grd.addColorStop(0.28, 'rgba(255,196,96,0.85)');
  grd.addColorStop(0.62, 'rgba(255,110,25,0.35)');
  grd.addColorStop(1, 'rgba(120,25,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export { seedFromString, arenaForPlayers, winScoreFor };
export type { MapId, GameSettings };