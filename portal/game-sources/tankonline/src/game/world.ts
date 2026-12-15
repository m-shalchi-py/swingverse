import * as THREE from 'three';

export type MapId = 'plains' | 'base' | 'valley';

export interface Obstacle {
  id: number;
  x: number;
  z: number;
  r: number;
  h: number;
  destructible: boolean;
  hp: number;
  type: string;
  mesh?: THREE.Object3D;
}

export interface WorldResult {
  arena: number;
  spawns: THREE.Vector3[];
  sun: THREE.DirectionalLight;
  sunTarget: THREE.Object3D;
}

export const MAP_NAMES: Record<MapId, string> = {
  plains: 'دشت زرهی',
  base: 'پایگاه متروکه',
  valley: 'درهٔ کمین',
};

/* ------------------------------------------------------------------ *
 * Deterministic randomness — every peer builds the identical battlefield
 * ------------------------------------------------------------------ */
export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedFromString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/* ------------------------------------------------------------------ *
 * Shared terrain (analytic → identical on every client)
 * ------------------------------------------------------------------ */
export function terrainHeight(x: number, z: number): number {
  return (
    Math.sin(x * 0.028) * 1.5 +
    Math.cos(z * 0.024) * 1.5 +
    Math.sin((x + z) * 0.014) * 1.0 +
    Math.cos((x - z) * 0.019) * 0.6
  );
}

const _nA = new THREE.Vector3();
const _nB = new THREE.Vector3();
const _nC = new THREE.Vector3();
export function terrainNormal(x: number, z: number, out: THREE.Vector3): THREE.Vector3 {
  const e = 1.2;
  _nA.set(x - e, terrainHeight(x - e, z), z);
  _nB.set(x + e, terrainHeight(x + e, z), z);
  _nC.set(x, terrainHeight(x, z - e), z - e);
  const t1 = _nB.clone().sub(_nA);
  const t2 = _nC.clone().sub(_nA);
  return out.crossVectors(t2, t1).normalize();
}

export function arenaForPlayers(n: number): number {
  return Math.min(150, 80 + (Math.max(2, n) - 2) * 8);
}

export function winScoreFor(n: number): number {
  return n <= 2 ? 5 : n <= 5 ? 8 : n <= 8 ? 12 : 15;
}

export function spawnPoints(arena: number, n: number, seed: number): THREE.Vector3[] {
  const rng = mulberry32(seed ^ 0x9e3779b9);
  const out: THREE.Vector3[] = [];
  const radius = arena * 0.74;
  const offset = rng() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const a = offset + (i / n) * Math.PI * 2;
    out.push(new THREE.Vector3(Math.sin(a) * radius, 0, Math.cos(a) * radius));
  }
  return out;
}

/** Two facing lines — team 0 on -Z, team 1 on +Z. `teamOf(i)` picks the side. */
export function spawnPointsTeams(
  arena: number,
  n: number,
  seed: number,
  teamOf: (i: number) => number,
): THREE.Vector3[] {
  const rng = mulberry32(seed ^ 0x51ed);
  const out: THREE.Vector3[] = [];
  const counts = [0, 0];
  for (let i = 0; i < n; i++) counts[teamOf(i) === 1 ? 1 : 0]++;
  const placed = [0, 0];
  const radius = arena * 0.72;
  for (let i = 0; i < n; i++) {
    const team = teamOf(i) === 1 ? 1 : 0;
    const k = placed[team]++;
    const side = counts[team] || 1;
    const t = side === 1 ? 0.5 : k / (side - 1);
    const x = (t - 0.5) * arena * 1.15 + (rng() - 0.5) * 4;
    const z = (team === 0 ? -1 : 1) * radius + (rng() - 0.5) * 3;
    out.push(new THREE.Vector3(
      THREE.MathUtils.clamp(x, -arena + 8, arena - 8),
      0,
      THREE.MathUtils.clamp(z, -arena + 8, arena - 8),
    ));
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * Procedural textures
 * ------------------------------------------------------------------ */
function groundTexture(tint: [number, number, number]) {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const g = c.getContext('2d')!;
  const [r0, g0, b0] = tint;
  g.fillStyle = `rgb(${r0},${g0},${b0})`;
  g.fillRect(0, 0, 1024, 1024);

  for (let i = 0; i < 34000; i++) {
    const v = Math.random();
    g.fillStyle = `rgba(${(r0 * (0.55 + v * 0.9)) | 0},${(g0 * (0.55 + v * 0.9)) | 0},${(b0 * (0.5 + v * 0.9)) | 0},0.55)`;
    g.fillRect(Math.random() * 1024, Math.random() * 1024, 2 + Math.random() * 3, 2 + Math.random() * 3);
  }

  // tread ruts
  for (let t = 0; t < 10; t++) {
    const sx = Math.random() * 1024;
    const sy = Math.random() * 1024;
    const ang = Math.random() * Math.PI * 2;
    g.fillStyle = 'rgba(24,20,15,0.45)';
    for (let d = 0; d < 700; d += 11) {
      const px = (sx + Math.cos(ang) * d) % 1024;
      const py = (sy + Math.sin(ang) * d) % 1024;
      const nx = -Math.sin(ang) * 15;
      const ny = Math.cos(ang) * 15;
      g.fillRect(px + nx - 4, py + ny - 4, 8, 8);
      g.fillRect(px - nx - 4, py - ny - 4, 8, 8);
    }
  }

  // craters
  for (let p = 0; p < 26; p++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 1024;
    const rad = 22 + Math.random() * 55;
    const grd = g.createRadialGradient(x, y, 3, x, y, rad);
    grd.addColorStop(0, 'rgba(20,17,12,0.72)');
    grd.addColorStop(0.7, 'rgba(38,32,22,0.3)');
    grd.addColorStop(1, 'rgba(20,17,12,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(x, y, rad, 0, Math.PI * 2);
    g.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(20, 20);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function panelTexture(base: string, line: string) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = line;
  g.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    g.beginPath(); g.moveTo((i * 256) / 4, 0); g.lineTo((i * 256) / 4, 256); g.stroke();
    g.beginPath(); g.moveTo(0, (i * 256) / 4); g.lineTo(256, (i * 256) / 4); g.stroke();
  }
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(0,0,0,${Math.random() * 0.16})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 5, 2 + Math.random() * 5);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function hazardTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#d8b23a';
  g.fillRect(0, 0, 64, 64);
  g.strokeStyle = '#1c1a14';
  g.lineWidth = 12;
  for (let i = -64; i < 128; i += 26) {
    g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* ------------------------------------------------------------------ *
 * World builder
 * ------------------------------------------------------------------ */
export function buildWorld(
  scene: THREE.Scene,
  obstacles: Obstacle[],
  opts: { map: MapId; players: number; seed: number }
): WorldResult {
  obstacles.length = 0;
  const rng = mulberry32(opts.seed);
  const arena = arenaForPlayers(opts.players);
  const spawns = spawnPoints(arena, opts.players, opts.seed);
  let nextId = 0;

  const rand = (a: number, b: number) => a + rng() * (b - a);

  const add = (
    x: number, z: number, r: number, h: number,
    destructible: boolean, hp: number, type: string, mesh?: THREE.Object3D
  ): Obstacle => {
    const o: Obstacle = { id: nextId++, x, z, r, h, destructible, hp, type, mesh };
    obstacles.push(o);
    return o;
  };

  // ---------- sky ----------
  const skyTints: Record<MapId, [string, string, string]> = {
    plains: ['#20406b', '#8fa8bd', '#e0b483'],
    base: ['#1b2430', '#5d6a75', '#a68f6c'],
    valley: ['#233a52', '#93a7b2', '#d8a878'],
  };
  const [topC, midC, botC] = skyTints[opts.map];
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(900, 32, 20),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color(topC) },
        mid: { value: new THREE.Color(midC) },
        bot: { value: new THREE.Color(botC) },
        sunDir: { value: new THREE.Vector3(0.48, 0.55, 0.32).normalize() },
      },
      vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `
        uniform vec3 top; uniform vec3 mid; uniform vec3 bot; uniform vec3 sunDir;
        varying vec3 vD;
        void main(){
          float h = clamp(vD.y, -0.15, 1.0);
          vec3 col = mix(bot, mid, smoothstep(-0.02, 0.24, h));
          col = mix(col, top, smoothstep(0.2, 0.8, h));
          float s = max(dot(normalize(vD), normalize(sunDir)), 0.0);
          col += vec3(1.0, 0.82, 0.55) * pow(s, 420.0) * 1.6;
          col += vec3(1.0, 0.72, 0.42) * pow(s, 9.0) * 0.22;
          gl_FragColor = vec4(col, 1.0);
        }`,
    })
  );
  scene.add(sky);

  // ---------- distant mountains ----------
  const mtnMats = [
    new THREE.MeshStandardMaterial({ color: 0x5f6470, roughness: 1, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0x7c7161, roughness: 1, flatShading: true }),
  ];
  const ringCount = opts.map === 'valley' ? 40 : 30;
  for (let i = 0; i < ringCount; i++) {
    const a = (i / ringCount) * Math.PI * 2 + rand(-0.08, 0.08);
    const d = arena * 2.4 + rand(60, 260);
    const h = rand(30, 95) * (opts.map === 'valley' ? 1.5 : 1);
    const w = rand(45, 105);
    const m = new THREE.Mesh(new THREE.ConeGeometry(w, h, 5), mtnMats[i % 2]);
    m.position.set(Math.sin(a) * d, terrainHeight(Math.sin(a) * d, Math.cos(a) * d) + h * 0.3, Math.cos(a) * d);
    m.rotation.y = rand(0, 3);
    scene.add(m);
  }

  // ---------- ground ----------
  const tints: Record<MapId, [number, number, number]> = {
    plains: [126, 116, 84],
    base: [92, 90, 82],
    valley: [112, 104, 78],
  };
  const size = arena * 2.9;
  const seg = 150;
  const groundGeo = new THREE.PlaneGeometry(size, size, seg, seg);
  const gp = groundGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < gp.count; i++) {
    const lx = gp.getX(i);
    const ly = gp.getY(i);
    gp.setZ(i, terrainHeight(lx, -ly));
  }
  groundGeo.computeVertexNormals();
  const ground = new THREE.Mesh(
    groundGeo,
    new THREE.MeshStandardMaterial({ map: groundTexture(tints[opts.map]), roughness: 0.96, metalness: 0.04 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // ---------- shared materials ----------
  const concreteTex = panelTexture('#8d887c', 'rgba(0,0,0,0.35)');
  const concreteMat = new THREE.MeshStandardMaterial({ map: concreteTex, roughness: 0.92, metalness: 0.05 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x4a4f55, roughness: 0.42, metalness: 0.88 });
  const rustMat = new THREE.MeshStandardMaterial({ color: 0x6a4530, roughness: 0.82, metalness: 0.55 });
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x726a5d, roughness: 0.96, flatShading: true });
  const crateMat = new THREE.MeshStandardMaterial({ map: panelTexture('#7d5c36', 'rgba(30,18,8,0.55)'), roughness: 0.8 });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0xa8331f, roughness: 0.5, metalness: 0.6 });
  const fuelMat = new THREE.MeshStandardMaterial({ color: 0xcf8b2c, roughness: 0.4, metalness: 0.75 });
  const sandbagMat = new THREE.MeshStandardMaterial({ color: 0x9c9073, roughness: 0.98 });
  const wallMat = new THREE.MeshStandardMaterial({ map: panelTexture('#7b7466', 'rgba(0,0,0,0.4)'), roughness: 0.95 });
  const hazardMat = new THREE.MeshStandardMaterial({ map: hazardTexture(), roughness: 0.8 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.7, metalness: 0.5 });

  // ---------- perimeter wall ----------
  const wallH = 5;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const cx = Math.sin(a) * arena;
    const cz = Math.cos(a) * arena;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(arena * 2 + 8, wallH, 3), wallMat);
    wall.position.set(cx, wallH / 2 - 0.6, cz);
    wall.rotation.y = a;
    wall.castShadow = wall.receiveShadow = true;
    scene.add(wall);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(arena * 2 + 8, 0.6, 3.6), hazardMat);
    cap.position.set(cx, wallH - 0.3, cz);
    cap.rotation.y = a;
    cap.castShadow = true;
    scene.add(cap);

    const steps = Math.max(8, Math.floor(arena / 6));
    for (let k = -steps; k <= steps; k++) {
      const t = (k / steps) * arena;
      const merlon = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.5, 3.4), wallMat);
      merlon.position.set(
        cx + Math.cos(a) * t,
        wallH + 0.35,
        cz - Math.sin(a) * t
      );
      merlon.rotation.y = a;
      merlon.castShadow = true;
      scene.add(merlon);
    }
  }
  // corner towers
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * arena;
      const z = sz * arena;
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(4, 4.8, 12, 10), wallMat);
      tower.position.set(x, 5.4, z);
      tower.castShadow = tower.receiveShadow = true;
      scene.add(tower);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(4.8, 3.2, 10), darkMat);
      roof.position.set(x, 12.6, z);
      roof.castShadow = true;
      scene.add(roof);
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 12, 10),
        new THREE.MeshStandardMaterial({ color: 0xff5a2a, emissive: 0xff3b00, emissiveIntensity: 2.4 })
      );
      beacon.position.set(x, 14.4, z);
      scene.add(beacon);
    }
  }

  /* ---------- helpers ---------- */
  const clearOfSpawns = (x: number, z: number, pad: number) =>
    spawns.every(s => Math.hypot(x - s.x, z - s.z) > 13 + pad);

  const placeFree = (minR: number, maxR: number, pad = 0, tries = 40): [number, number] | null => {
    for (let k = 0; k < tries; k++) {
      const x = rand(-maxR, maxR);
      const z = rand(-maxR, maxR);
      if (Math.hypot(x, z) < minR) continue;
      if (!clearOfSpawns(x, z, pad)) continue;
      let ok = true;
      for (const o of obstacles) {
        if (o.r <= 0) continue;
        if (Math.hypot(x - o.x, z - o.z) < o.r + 4.5 + pad) { ok = false; break; }
      }
      if (ok) return [x, z];
    }
    return null;
  };

  const addWallRun = (
    x: number, z: number, len: number, ang: number,
    thick: number, height: number, mat: THREE.Material,
    destructible: boolean, hp: number, type: string, step = 3.2
  ) => {
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(len, height, thick), mat);
    body.position.y = height / 2;
    body.castShadow = body.receiveShadow = true;
    group.add(body);
    group.position.set(x, terrainHeight(x, z), z);
    group.rotation.y = ang;
    scene.add(group);

    const n = Math.max(1, Math.floor(len / step));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n - 0.5;
      const px = x + Math.cos(ang) * t * len;
      const pz = z - Math.sin(ang) * t * len;
      add(px, pz, Math.max(thick * 0.75, 1.1), height, destructible, hp, type, i === 0 ? group : undefined);
    }
    return group;
  };

  /* ================= MAP: PLAINS ================= */
  if (opts.map === 'plains') {
    // central fuel depot on a raised pad
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(16, 17, 1.2, 24), concreteMat);
    pad.position.set(0, terrainHeight(0, 0) + 0.55, 0);
    pad.receiveShadow = pad.castShadow = true;
    scene.add(pad);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const fx = Math.sin(a) * 8;
      const fz = Math.cos(a) * 8;
      const g = new THREE.Group();
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 4.2, 20), fuelMat);
      tank.position.y = 2.1;
      tank.castShadow = tank.receiveShadow = true;
      g.add(tank);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(2.16, 2.16, 0.5, 20), darkMat);
      band.position.y = 2.6;
      g.add(band);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(2.1, 0.9, 20), steelMat);
      cap.position.y = 4.6;
      g.add(cap);
      g.position.set(fx, terrainHeight(fx, fz) + 1.1, fz);
      scene.add(g);
      add(fx, fz, 2.3, 5, true, 1, 'fuel', g);
    }

    // rock clusters
    for (let i = 0; i < 34; i++) {
      const p = placeFree(22, arena - 12, 0);
      if (!p) continue;
      const [x, z] = p;
      const rad = rand(1.5, 3.6);
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 1), rockMat);
      m.scale.set(1, rand(0.55, 1.1), rand(0.8, 1.2));
      m.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3));
      m.position.set(x, terrainHeight(x, z) + rad * 0.34, z);
      m.castShadow = m.receiveShadow = true;
      scene.add(m);
      add(x, z, rad * 0.95, rad * 1.6, false, 1e9, 'rock', m);
    }

    // dragon's teeth lines
    for (let i = 0; i < 10; i++) {
      const p = placeFree(20, arena - 14, 0);
      if (!p) continue;
      const [x, z] = p;
      const ang = rand(0, Math.PI);
      const g = new THREE.Group();
      for (let k = 0; k < 4; k++) {
        const h = rand(1.5, 2.3);
        const geo = new THREE.ConeGeometry(h * 0.85, h, 4);
        geo.rotateY(Math.PI / 4);
        const tooth = new THREE.Mesh(geo, concreteMat);
        tooth.position.set((k - 1.5) * 2.3, h / 2, rand(-0.4, 0.4));
        tooth.castShadow = tooth.receiveShadow = true;
        g.add(tooth);
      }
      g.position.set(x, terrainHeight(x, z), z);
      g.rotation.y = ang;
      scene.add(g);
      add(x, z, 4.6, 2.4, false, 1e9, 'dragon', g);
    }

    // hedgehogs
    for (let i = 0; i < 16; i++) {
      const p = placeFree(18, arena - 10, 0);
      if (!p) continue;
      const [x, z] = p;
      const g = new THREE.Group();
      const beam = new THREE.BoxGeometry(0.26, 0.26, 3.6);
      for (let b = 0; b < 3; b++) {
        const m = new THREE.Mesh(beam, rustMat);
        if (b === 0) m.rotation.set(0.62, 0.62, 0);
        if (b === 1) m.rotation.set(-0.62, 0.62, 0);
        if (b === 2) m.rotation.set(0, 0, Math.PI / 2);
        m.castShadow = true;
        g.add(m);
      }
      g.position.set(x, terrainHeight(x, z) + 1.25, z);
      g.rotation.y = rand(0, 3);
      scene.add(g);
      add(x, z, 1.7, 2.4, false, 1e9, 'hedgehog', g);
    }

    // crate stacks + barrels
    for (let i = 0; i < 16; i++) {
      const p = placeFree(16, arena - 10, 0);
      if (!p) continue;
      const [x, z] = p;
      const g = new THREE.Group();
      const n = 1 + Math.floor(rng() * 3);
      for (let k = 0; k < n; k++) {
        const s = rand(1.2, 1.7);
        const c = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), crateMat);
        c.position.set(rand(-0.4, 0.4), s / 2 + k * s * 0.98, rand(-0.4, 0.4));
        c.rotation.y = rand(0, 3);
        c.castShadow = c.receiveShadow = true;
        g.add(c);
      }
      g.position.set(x, terrainHeight(x, z), z);
      scene.add(g);
      add(x, z, 1.6, 1.8 * n, true, 2, 'crate', g);
    }
    for (let i = 0; i < 12; i++) {
      const p = placeFree(16, arena - 10, 0);
      if (!p) continue;
      const [x, z] = p;
      const g = new THREE.Group();
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.4, 16), barrelMat);
      b.position.y = 0.7;
      b.castShadow = true;
      g.add(b);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 6, 18), steelMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 1.12;
      g.add(rim);
      g.position.set(x, terrainHeight(x, z), z);
      scene.add(g);
      add(x, z, 0.8, 1.5, true, 1, 'barrel', g);
    }
    // dry trees
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3a26, roughness: 1 });
    for (let i = 0; i < 16; i++) {
      const p = placeFree(14, arena - 8, 0);
      if (!p) continue;
      const [x, z] = p;
      const g = new THREE.Group();
      const h = rand(4.5, 7.5);
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.4, h, 8), trunkMat);
      tr.position.y = h / 2;
      tr.castShadow = true;
      g.add(tr);
      for (let b = 0; b < 4; b++) {
        const bl = rand(1.1, 2.4);
        const br = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.14, bl, 6), trunkMat);
        br.position.y = h * rand(0.55, 0.95);
        br.rotation.set(rand(-1.1, 1.1), 0, rand(-1.1, 1.1));
        br.castShadow = true;
        g.add(br);
      }
      g.position.set(x, terrainHeight(x, z), z);
      scene.add(g);
      add(x, z, 0.6, h, false, 1e9, 'tree', g);
    }
  }

  /* ================= MAP: ABANDONED BASE ================= */
  if (opts.map === 'base') {
    // central command bunker
    const bunker = new THREE.Group();
    const bBody = new THREE.Mesh(new THREE.BoxGeometry(16, 6, 16), concreteMat);
    bBody.position.y = 3;
    bBody.castShadow = bBody.receiveShadow = true;
    bunker.add(bBody);
    const bRoof = new THREE.Mesh(new THREE.BoxGeometry(17.5, 0.8, 17.5), darkMat);
    bRoof.position.y = 6.4;
    bRoof.castShadow = true;
    bunker.add(bRoof);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 9, 8), steelMat);
    mast.position.y = 11;
    bunker.add(mast);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(1.5, 14, 10, 0, Math.PI), steelMat);
    dish.position.set(0, 14, 0);
    dish.rotation.x = -0.6;
    bunker.add(dish);
    bunker.position.set(0, terrainHeight(0, 0), 0);
    scene.add(bunker);
    add(0, 0, 9.4, 7, false, 1e9, 'bunker', bunker);

    // buildings around the base
    for (let i = 0; i < 16; i++) {
      const p = placeFree(26, arena - 16, 2);
      if (!p) continue;
      const [x, z] = p;
      const w = rand(7, 13);
      const d = rand(7, 13);
      const h = rand(5, 11);
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), concreteMat);
      body.position.y = h / 2;
      body.castShadow = body.receiveShadow = true;
      g.add(body);
      // window strips
      const winMat = new THREE.MeshStandardMaterial({ color: 0x14181c, roughness: 0.35, metalness: 0.6 });
      const rows = Math.max(1, Math.floor(h / 3));
      for (let rIdx = 0; rIdx < rows; rIdx++) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.82, 0.75, 0.16), winMat);
        strip.position.set(0, 1.8 + rIdx * 3, d / 2 + 0.06);
        g.add(strip);
        const strip2 = strip.clone();
        strip2.position.z = -d / 2 - 0.06;
        g.add(strip2);
      }
      const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.5, d + 0.8), darkMat);
      roof.position.y = h + 0.2;
      roof.castShadow = true;
      g.add(roof);
      // rooftop AC unit
      const ac = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 1.6), steelMat);
      ac.position.set(w * 0.25, h + 0.8, d * 0.2);
      g.add(ac);
      g.position.set(x, terrainHeight(x, z), z);
      g.rotation.y = Math.floor(rand(0, 4)) * (Math.PI / 2);
      scene.add(g);
      add(x, z, Math.max(w, d) * 0.62, h, false, 1e9, 'building', g);
    }

    // low concrete walls forming lanes
    for (let i = 0; i < 20; i++) {
      const p = placeFree(20, arena - 14, 0);
      if (!p) continue;
      const [x, z] = p;
      const len = rand(10, 24);
      const ang = Math.floor(rand(0, 4)) * (Math.PI / 2) + rand(-0.2, 0.2);
      addWallRun(x, z, len, ang, 1.1, rand(2.2, 3.4), concreteMat, true, 3, 'wall', 3.4);
    }

    // shipping containers
    const contColors = [0x2f4f4f, 0x8b3a3a, 0x3d59ab, 0x5c5040, 0x4a6b3a];
    for (let i = 0; i < 14; i++) {
      const p = placeFree(18, arena - 12, 0);
      if (!p) continue;
      const [x, z] = p;
      const mat = new THREE.MeshStandardMaterial({ color: contColors[i % contColors.length], roughness: 0.62, metalness: 0.68 });
      const g = new THREE.Group();
      const stack = 1 + Math.floor(rng() * 2);
      for (let k = 0; k < stack; k++) {
        const c = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.6, 6.2), mat);
        c.position.y = 1.3 + k * 2.6;
        c.castShadow = c.receiveShadow = true;
        g.add(c);
        // corrugation ribs
        for (let rb = -2; rb <= 2; rb++) {
          const rib = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.16, 0.16), darkMat);
          rib.position.set(0, 1.3 + k * 2.6 + rb * 0.5, 0);
          g.add(rib);
        }
      }
      g.position.set(x, terrainHeight(x, z), z);
      g.rotation.y = Math.floor(rand(0, 4)) * (Math.PI / 2);
      scene.add(g);
      add(x, z, 3.4, 2.6 * stack, false, 1e9, 'container', g);
    }

    // sandbag nests + barrels
    for (let i = 0; i < 12; i++) {
      const p = placeFree(16, arena - 10, 0);
      if (!p) continue;
      const [x, z] = p;
      const g = new THREE.Group();
      for (let layer = 0; layer < 3; layer++) {
        for (let s = -2; s <= 2; s++) {
          const bag = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.38, 0.6), sandbagMat);
          bag.position.set(s * 0.9 + (layer % 2 ? 0.45 : 0), layer * 0.34 + 0.2, 0);
          bag.castShadow = true;
          g.add(bag);
        }
      }
      g.position.set(x, terrainHeight(x, z), z);
      g.rotation.y = rand(0, Math.PI * 2);
      scene.add(g);
      add(x, z, 2.5, 1.2, true, 3, 'sandbag', g);
    }
    for (let i = 0; i < 14; i++) {
      const p = placeFree(14, arena - 10, 0);
      if (!p) continue;
      const [x, z] = p;
      const g = new THREE.Group();
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.4, 16), barrelMat);
      b.position.y = 0.7;
      b.castShadow = true;
      g.add(b);
      g.position.set(x, terrainHeight(x, z), z);
      scene.add(g);
      add(x, z, 0.8, 1.5, true, 1, 'barrel', g);
    }
  }

  /* ================= MAP: AMBUSH VALLEY ================= */
  if (opts.map === 'valley') {
    // two long ridges creating three lanes
    const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x6d6558, roughness: 1, flatShading: true });
    for (const off of [-arena * 0.38, arena * 0.38]) {
      const ridgeAng = rand(-0.18, 0.18);
      const segs = 12;
      const len = arena * 1.5;
      for (let s = 0; s < segs; s++) {
        const t = (s + 0.5) / segs - 0.5;
        const x = Math.cos(ridgeAng) * t * len;
        const z = off - Math.sin(ridgeAng) * t * len;
        const rr = rand(6, 11);
        const hh = rand(7, 15);
        const m = new THREE.Mesh(new THREE.DodecahedronGeometry(rr, 1), ridgeMat);
        m.scale.set(1.5, hh / rr, 1.1);
        m.rotation.set(rand(0, 0.4), rand(0, 3), rand(0, 0.4));
        m.position.set(x, terrainHeight(x, z) + hh * 0.32, z);
        m.castShadow = m.receiveShadow = true;
        scene.add(m);
        add(x, z, rr * 1.25, hh, false, 1e9, 'ridge', m);
      }
    }

    // bridges over the dry river bed
    for (let i = 0; i < 3; i++) {
      const z = (i - 1) * arena * 0.42;
      const x = rand(-arena * 0.3, arena * 0.3);
      const g = new THREE.Group();
      const deck = new THREE.Mesh(new THREE.BoxGeometry(14, 0.7, 5.5), concreteMat);
      deck.position.y = 2.4;
      deck.castShadow = deck.receiveShadow = true;
      g.add(deck);
      for (const s of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(14, 0.9, 0.4), steelMat);
        rail.position.set(0, 3.2, s * 2.6);
        rail.castShadow = true;
        g.add(rail);
        const pier = new THREE.Mesh(new THREE.BoxGeometry(1.6, 2.6, 5.2), concreteMat);
        pier.position.set(s * 5, 1.2, 0);
        g.add(pier);
      }
      g.position.set(x, terrainHeight(x, z), z);
      g.rotation.y = rand(-0.3, 0.3);
      scene.add(g);
      add(x, z, 2.6, 3.6, false, 1e9, 'bridge', g);
    }

    // rocks, hedgehogs at choke points, fuel, crates
    for (let i = 0; i < 30; i++) {
      const p = placeFree(18, arena - 12, 0);
      if (!p) continue;
      const [x, z] = p;
      const rad = rand(1.4, 3.4);
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 1), rockMat);
      m.scale.set(1, rand(0.5, 1.1), 1);
      m.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3));
      m.position.set(x, terrainHeight(x, z) + rad * 0.34, z);
      m.castShadow = m.receiveShadow = true;
      scene.add(m);
      add(x, z, rad * 0.95, rad * 1.6, false, 1e9, 'rock', m);
    }
    for (let i = 0; i < 18; i++) {
      const p = placeFree(16, arena - 10, 0);
      if (!p) continue;
      const [x, z] = p;
      const g = new THREE.Group();
      const beam = new THREE.BoxGeometry(0.26, 0.26, 3.6);
      for (let b = 0; b < 3; b++) {
        const m = new THREE.Mesh(beam, rustMat);
        if (b === 0) m.rotation.set(0.62, 0.62, 0);
        if (b === 1) m.rotation.set(-0.62, 0.62, 0);
        if (b === 2) m.rotation.set(0, 0, Math.PI / 2);
        m.castShadow = true;
        g.add(m);
      }
      g.position.set(x, terrainHeight(x, z) + 1.25, z);
      g.rotation.y = rand(0, 3);
      scene.add(g);
      add(x, z, 1.7, 2.4, false, 1e9, 'hedgehog', g);
    }
    for (let i = 0; i < 8; i++) {
      const p = placeFree(20, arena - 12, 0);
      if (!p) continue;
      const [x, z] = p;
      const g = new THREE.Group();
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 4, 18), fuelMat);
      tank.position.y = 2;
      tank.castShadow = true;
      g.add(tank);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(2.06, 2.06, 0.5, 18), darkMat);
      band.position.y = 2.5;
      g.add(band);
      g.position.set(x, terrainHeight(x, z), z);
      scene.add(g);
      add(x, z, 2.2, 4.4, true, 1, 'fuel', g);
    }
    for (let i = 0; i < 14; i++) {
      const p = placeFree(15, arena - 10, 0);
      if (!p) continue;
      const [x, z] = p;
      const g = new THREE.Group();
      const c = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.5, 1.5), crateMat);
      c.position.y = 0.75;
      c.rotation.y = rand(0, 3);
      c.castShadow = true;
      g.add(c);
      g.position.set(x, terrainHeight(x, z), z);
      scene.add(g);
      add(x, z, 1.5, 1.6, true, 2, 'crate', g);
    }
    for (let i = 0; i < 10; i++) {
      const p = placeFree(14, arena - 10, 0);
      if (!p) continue;
      const [x, z] = p;
      const g = new THREE.Group();
      for (let layer = 0; layer < 2; layer++) {
        for (let s = -2; s <= 2; s++) {
          const bag = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.38, 0.6), sandbagMat);
          bag.position.set(s * 0.9 + (layer % 2 ? 0.45 : 0), layer * 0.34 + 0.2, 0);
          bag.castShadow = true;
          g.add(bag);
        }
      }
      g.position.set(x, terrainHeight(x, z), z);
      g.rotation.y = rand(0, Math.PI * 2);
      scene.add(g);
      add(x, z, 2.4, 0.9, true, 3, 'sandbag', g);
    }
  }

  // ---------- scatter (non-colliding) ----------
  const bushMat = new THREE.MeshStandardMaterial({ color: 0x5d6b34, roughness: 1, flatShading: true });
  const bushGeo = new THREE.IcosahedronGeometry(1, 0);
  const bushCount = Math.min(220, Math.floor(arena * 1.5));
  const bushes = new THREE.InstancedMesh(bushGeo, bushMat, bushCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < bushCount; i++) {
    const x = rand(-arena, arena);
    const z = rand(-arena, arena);
    dummy.position.set(x, terrainHeight(x, z) + 0.28, z);
    dummy.rotation.set(rand(0, 3), rand(0, 3), rand(0, 3));
    dummy.scale.set(rand(0.5, 1.2), rand(0.35, 0.8), rand(0.5, 1.2));
    dummy.updateMatrix();
    bushes.setMatrixAt(i, dummy.matrix);
  }
  bushes.instanceMatrix.needsUpdate = true;
  bushes.castShadow = true;
  scene.add(bushes);

  const grassGeo = new THREE.ConeGeometry(0.1, 0.62, 4);
  const grassMat = new THREE.MeshStandardMaterial({ color: 0x6f7f3c, roughness: 1 });
  const grassCount = Math.min(1400, Math.floor(arena * 9));
  const grass = new THREE.InstancedMesh(grassGeo, grassMat, grassCount);
  for (let i = 0; i < grassCount; i++) {
    const x = rand(-arena - 8, arena + 8);
    const z = rand(-arena - 8, arena + 8);
    dummy.position.set(x, terrainHeight(x, z) + 0.26, z);
    dummy.rotation.set(rand(-0.25, 0.25), rand(0, 3), rand(-0.25, 0.25));
    dummy.scale.setScalar(rand(0.7, 1.6));
    dummy.updateMatrix();
    grass.setMatrixAt(i, dummy.matrix);
  }
  grass.instanceMatrix.needsUpdate = true;
  scene.add(grass);

  // wrecked vehicles for atmosphere (non-colliding decoration)
  for (let i = 0; i < Math.min(8, Math.floor(arena / 16)); i++) {
    const p = placeFree(18, arena - 14, 0);
    if (!p) continue;
    const [x, z] = p;
    const g = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.8, 3.4), rustMat);
    hull.position.y = 0.7;
    hull.castShadow = true;
    g.add(hull);
    const tur = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.95, 0.5, 7), rustMat);
    tur.position.set(rand(-0.6, 0.6), 1.2, rand(-0.6, 0.6));
    tur.rotation.z = rand(-0.3, 0.3);
    g.add(tur);
    g.position.set(x, terrainHeight(x, z) - 0.15, z);
    g.rotation.y = rand(0, 3);
    scene.add(g);
  }

  // ---------- lighting ----------
  scene.add(new THREE.HemisphereLight(0xbcd3f2, 0x7d6a45, 0.8));
  const sun = new THREE.DirectionalLight(0xffe3b8, 2.7);
  sun.position.set(60, 80, 40);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sd = Math.min(95, arena * 0.75);
  const sc = sun.shadow.camera as THREE.OrthographicCamera;
  sc.left = -sd; sc.right = sd; sc.top = sd; sc.bottom = -sd; sc.near = 1; sc.far = 420;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.5;
  const sunTarget = new THREE.Object3D();
  scene.add(sunTarget);
  sun.target = sunTarget;
  scene.add(sun);
  scene.add(new THREE.AmbientLight(0x4a5468, 0.5));
  const bounce = new THREE.DirectionalLight(0xffc98f, 0.32);
  bounce.position.set(-50, 25, -60);
  scene.add(bounce);

  scene.fog = new THREE.FogExp2(opts.map === 'base' ? 0x9a9083 : 0xbda87f, Math.max(0.0026, 0.34 / arena));

  return { arena, spawns, sun, sunTarget };
}
