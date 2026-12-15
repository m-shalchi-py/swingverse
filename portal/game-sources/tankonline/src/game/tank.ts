import * as THREE from 'three';

export type CamoType = 'woodland' | 'desert' | 'urban' | 'cyber';

// High-detail procedural camouflage and armor texture generator
export function createArmorTexture(camo: CamoType, baseHex: string, accentHex: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const g = c.getContext('2d')!;

  // 1. Base metal primer
  g.fillStyle = baseHex;
  g.fillRect(0, 0, 512, 512);

  // 2. Camouflage pattern
  const colors = camo === 'woodland'
    ? ['#2c3823', '#49593a', '#1e2618', '#63593f']
    : camo === 'desert'
    ? ['#998263', '#6f5a3f', '#c2ab87', '#423423']
    : camo === 'urban'
    ? ['#3a3d42', '#595e66', '#22252a', '#787e87']
    : ['#18232c', '#2c3e50', '#0e161c', '#34495e'];

  for (let i = 0; i < 90; i++) {
    g.fillStyle = colors[i % colors.length];
    g.globalAlpha = 0.65;
    g.beginPath();
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const size = 16 + Math.random() * 48;

    if (camo === 'urban' || camo === 'cyber') {
      // Digital pixel block / splinter
      g.fillRect(x, y, size * 1.5, size * 0.8);
      g.fillRect(x + size * 0.5, y + size * 0.4, size, size * 1.2);
    } else {
      // Organic camouflage blob
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        const rad = size * (0.6 + Math.random() * 0.7);
        if (a === 0) g.moveTo(x + Math.cos(ang) * rad, y + Math.sin(ang) * rad);
        else g.lineTo(x + Math.cos(ang) * rad, y + Math.sin(ang) * rad);
      }
      g.closePath();
      g.fill();
    }
  }

  // 3. Panel seam lines and rivets
  g.globalAlpha = 0.35;
  g.strokeStyle = '#000000';
  g.lineWidth = 2;
  for (let p = 64; p < 512; p += 128) {
    g.beginPath();
    g.moveTo(p, 0); g.lineTo(p, 512);
    g.moveTo(0, p); g.lineTo(512, p);
    g.stroke();

    // Rivets
    g.fillStyle = '#000000';
    for (let r = 16; r < 512; r += 32) {
      g.fillRect(p - 3, r - 3, 6, 6);
      g.fillRect(r - 3, p - 3, 6, 6);
    }
  }

  // 4. Scratches, dirt and edge highlights
  g.globalAlpha = 0.22;
  for (let i = 0; i < 180; i++) {
    g.strokeStyle = Math.random() > 0.4 ? '#ffffff' : '#000000';
    g.lineWidth = 1 + Math.random() * 1.5;
    g.beginPath();
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    g.moveTo(x, y);
    g.lineTo(x + (Math.random() - 0.5) * 35, y + (Math.random() - 0.5) * 35);
    g.stroke();
  }

  // Accent emblem stripe
  g.globalAlpha = 0.5;
  g.fillStyle = accentHex;
  g.fillRect(20, 200, 32, 112);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeTrackTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const g = c.getContext('2d')!;

  g.fillStyle = '#1b1d20';
  g.fillRect(0, 0, 128, 128);

  // Chevron tread pads
  for (let y = 0; y < 128; y += 16) {
    // Metal pin
    g.fillStyle = '#0e0f11';
    g.fillRect(0, y, 128, 3);
    // Rubber Chevron V-shape
    g.fillStyle = '#2d3137';
    g.beginPath();
    g.moveTo(64, y + 3);
    g.lineTo(124, y + 13);
    g.lineTo(112, y + 15);
    g.lineTo(64, y + 7);
    g.lineTo(16, y + 15);
    g.lineTo(4, y + 13);
    g.closePath();
    g.fill();

    // Steel guide horn
    g.fillStyle = '#555b66';
    g.fillRect(60, y + 4, 8, 8);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface TankRig {
  group: THREE.Group;
  turret: THREE.Group;
  barrel: THREE.Group;
  muzzle: THREE.Object3D;
  muzzleFlash: THREE.PointLight;
  flashMesh: THREE.Mesh;
  shieldMesh: THREE.Mesh;
  antenna: THREE.Object3D;
  wheels: THREE.Mesh[];
  trackMats: THREE.MeshStandardMaterial[];
  headlights: THREE.SpotLight[];
}

export function buildTank(camoType: CamoType, baseHex: string, accentHex: string): TankRig {
  const group = new THREE.Group();

  const armorTex = createArmorTexture(camoType, baseHex, accentHex);
  const armorMat = new THREE.MeshStandardMaterial({
    map: armorTex,
    roughness: 0.7,
    metalness: 0.35,
  });

  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x22262b,
    roughness: 0.5,
    metalness: 0.85,
  });

  const gunMetal = new THREE.MeshStandardMaterial({
    color: 0x363a40,
    roughness: 0.35,
    metalness: 0.9,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex),
    emissive: new THREE.Color(accentHex),
    emissiveIntensity: 0.8,
    roughness: 0.4,
    metalness: 0.2,
  });

  // ---- 1. MAIN CHASSIS / HULL ----
  const hullGroup = new THREE.Group();
  group.add(hullGroup);

  // Lower hull tub
  const hullLower = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.65, 3.8), armorMat);
  hullLower.position.set(0, 0.72, 0);
  hullLower.castShadow = hullLower.receiveShadow = true;
  hullGroup.add(hullLower);

  // Sloped Upper Glacis Plate
  const glacis = new THREE.Mesh(new THREE.BoxGeometry(2.35, 0.16, 1.6), armorMat);
  glacis.position.set(0, 0.95, 1.6);
  glacis.rotation.x = -0.58;
  glacis.castShadow = true;
  hullGroup.add(glacis);

  // Lower Front Plate (LFP)
  const lfp = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.45, 0.8), armorMat);
  lfp.position.set(0, 0.55, 1.8);
  lfp.rotation.x = 0.55;
  hullGroup.add(lfp);

  // Explosive Reactive Armor (ERA) bricks on Glacis
  const eraMat = new THREE.MeshStandardMaterial({ color: 0x2f362c, roughness: 0.6, metalness: 0.5 });
  for (let r = 0; r < 2; r++) {
    for (let c = -3; c <= 3; c++) {
      const era = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.45), eraMat);
      era.position.set(c * 0.33, 1.05 + r * 0.1, 1.45 + r * 0.4);
      era.rotation.x = -0.58;
      era.castShadow = true;
      hullGroup.add(era);
    }
  }

  // Heavy Side Skirts & Mudguards
  for (const s of [-1, 1]) {
    // Upper mudguard
    const mudguard = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, 4.2), darkMetal);
    mudguard.position.set(s * 1.35, 1.05, 0);
    mudguard.castShadow = true;
    hullGroup.add(mudguard);

    // Segmented Side Armor Skirts
    for (let seg = 0; seg < 4; seg++) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.95), armorMat);
      skirt.position.set(s * 1.52, 0.72, -1.5 + seg * 1.0);
      skirt.castShadow = true;
      hullGroup.add(skirt);
    }

    // Equipment Stowage Boxes & Jerry Cans
    const toolBox = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.28, 0.8), darkMetal);
    toolBox.position.set(s * 1.32, 1.2, -0.6);
    hullGroup.add(toolBox);

    const jerryCan = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.35, 0.32), darkMetal);
    jerryCan.position.set(s * 1.32, 1.22, -1.3);
    hullGroup.add(jerryCan);

    // Tow Cable loops
    const cable = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.03, 6, 16), darkMetal);
    cable.position.set(s * 0.85, 1.05, 1.85);
    cable.rotation.x = Math.PI / 2;
    hullGroup.add(cable);
  }

  // Engine deck ventilation louvers
  for (let i = 0; i < 4; i++) {
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.06, 0.22), darkMetal);
    grille.position.set(0, 1.15, -0.8 - i * 0.32);
    hullGroup.add(grille);
  }

  // Dual Rear Exhaust pipes
  for (const s of [-1, 1]) {
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.45, 12), gunMetal);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(s * 0.9, 0.8, -1.98);
    hullGroup.add(exhaust);
  }

  // Dynamic Headlights
  const headlights: THREE.SpotLight[] = [];
  for (const s of [-1, 1]) {
    const lampHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.15, 12), darkMetal);
    lampHousing.rotation.x = Math.PI / 2;
    lampHousing.position.set(s * 0.9, 1.15, 1.78);
    hullGroup.add(lampHousing);

    const lampLens = new THREE.Mesh(
      new THREE.SphereGeometry(0.1, 12, 8),
      new THREE.MeshStandardMaterial({ color: 0xfff3d0, emissive: 0xffe290, emissiveIntensity: 2.0 })
    );
    lampLens.position.set(s * 0.9, 1.15, 1.86);
    hullGroup.add(lampLens);

    const spot = new THREE.SpotLight(0xffecd0, 2.5, 35, Math.PI / 6, 0.4, 1.5);
    spot.position.set(s * 0.9, 1.15, 1.86);
    const target = new THREE.Object3D();
    target.position.set(s * 0.9, 0.5, 20);
    group.add(target);
    spot.target = target;
    group.add(spot);
    headlights.push(spot);
  }

  // ---- 2. RUNNING GEAR & TRACKS ----
  const wheels: THREE.Mesh[] = [];
  const roadWheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.35, 18);
  const rubberRimGeo = new THREE.TorusGeometry(0.32, 0.06, 8, 18);

  for (const s of [-1, 1]) {
    // 6 Road Wheels per side
    for (let i = 0; i < 6; i++) {
      const rw = new THREE.Mesh(roadWheelGeo, darkMetal);
      rw.rotation.z = Math.PI / 2;
      rw.position.set(s * 1.18, 0.42, -1.5 + i * 0.6);
      rw.castShadow = true;
      group.add(rw);
      wheels.push(rw);

      const rim = new THREE.Mesh(rubberRimGeo, darkMetal);
      rim.position.copy(rw.position);
      rim.position.x = s * 1.36;
      rim.rotation.y = Math.PI / 2;
      group.add(rim);
    }

    // Front Idler & Rear Drive Sprocket
    for (const z of [-1.9, 1.9]) {
      const sprocket = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.36, 12), gunMetal);
      sprocket.rotation.z = Math.PI / 2;
      sprocket.position.set(s * 1.18, 0.56, z);
      sprocket.castShadow = true;
      group.add(sprocket);
      wheels.push(sprocket);
    }
  }

  // 3D Extruded Caterpillar Tracks
  const trackMats: THREE.MeshStandardMaterial[] = [];
  const trackTex = makeTrackTexture();
  trackTex.repeat.set(1, 8);

  for (const s of [-1, 1]) {
    const trackShape = new THREE.Shape();
    const pts: THREE.Vector2[] = [];
    const seg = 40;
    // Front curve
    for (let i = 0; i <= seg; i++) {
      const a = -Math.PI / 2 + (i / seg) * Math.PI;
      pts.push(new THREE.Vector2(1.9 + Math.cos(a) * 0.46, Math.sin(a) * 0.46));
    }
    // Rear curve
    for (let i = 0; i <= seg; i++) {
      const a = Math.PI / 2 + (i / seg) * Math.PI;
      pts.push(new THREE.Vector2(-1.9 + Math.cos(a) * 0.46, Math.sin(a) * 0.46));
    }
    trackShape.setFromPoints(pts);

    const trackGeo = new THREE.ExtrudeGeometry(trackShape, { depth: 0.48, bevelEnabled: false });
    trackGeo.rotateY(Math.PI / 2);

    const mat = new THREE.MeshStandardMaterial({
      map: trackTex,
      roughness: 0.85,
      metalness: 0.6,
      color: 0x909090,
    });
    trackMats.push(mat);

    const trackMesh = new THREE.Mesh(trackGeo, mat);
    trackMesh.position.set(s * 1.34 - (s > 0 ? 0 : 0.48), 0.48, 0);
    trackMesh.castShadow = trackMesh.receiveShadow = true;
    group.add(trackMesh);
  }

  // ---- 3. TURRET ASSEMBLY ----
  const turret = new THREE.Group();
  turret.position.set(0, 1.18, -0.15);
  group.add(turret);

  // Turret Ring Base
  const turretBase = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.25, 0.55, 8), armorMat);
  turretBase.castShadow = true;
  turret.add(turretBase);

  // Angular Turret Cheeks
  const turretTop = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.05, 0.32, 8), armorMat);
  turretTop.position.y = 0.4;
  turretTop.castShadow = true;
  turret.add(turretTop);

  const turretCheek = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.48, 1.1), armorMat);
  turretCheek.position.set(0, 0.05, 0.95);
  turretCheek.castShadow = true;
  turret.add(turretCheek);

  // Turret Bustle / Ammo Rack at Rear
  const bustle = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 0.9), armorMat);
  bustle.position.set(0, 0.1, -1.0);
  bustle.castShadow = true;
  turret.add(bustle);

  // Turret ERA Bricks (Cheek Armor)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const era = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.4), eraMat);
      era.position.set(s * (0.65 + i * 0.18), 0.1, 0.7 - i * 0.3);
      era.rotation.y = s * 0.45;
      turret.add(era);
    }
  }

  // Smoke Grenade Launchers (Clusters of 4 tubes on both sides)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.28, 8), darkMetal);
      tube.position.set(s * 1.05, 0.35 + (i % 2) * 0.12, 0.2 + Math.floor(i / 2) * 0.18);
      tube.rotation.z = s * 0.35;
      tube.rotation.x = -0.3;
      turret.add(tube);
    }
  }

  // Commander Cupola & Panoramic Sight
  const cupola = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.35, 0.28, 12), armorMat);
  cupola.position.set(-0.45, 0.65, -0.3);
  turret.add(cupola);

  const optics = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.15, 0.22),
    new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.1, metalness: 0.9 })
  );
  optics.position.set(-0.45, 0.85, -0.2);
  turret.add(optics);

  // Coaxial / Commander Heavy Machine Gun (0.50 Cal)
  const mgMount = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.15, 0.25), darkMetal);
  mgMount.position.set(0.48, 0.68, 0.3);
  turret.add(mgMount);

  const mgBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.85, 8), gunMetal);
  mgBarrel.rotation.x = Math.PI / 2;
  mgBarrel.position.set(0.48, 0.72, 0.75);
  turret.add(mgBarrel);

  const mgAmmo = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.22), darkMetal);
  mgAmmo.position.set(0.38, 0.72, 0.35);
  turret.add(mgAmmo);

  // Flexible Radio Antenna
  const antenna = new THREE.Group();
  antenna.position.set(0.72, 1.05, -0.7);
  const antPole = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.025, 2.2, 6), darkMetal);
  antPole.position.y = 1.1;
  antenna.add(antPole);
  turret.add(antenna);

  // Team identification beacon & light ring
  const teamBeacon = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), accentMat);
  teamBeacon.position.set(0, 0.8, -0.85);
  turret.add(teamBeacon);

  const turretAccentRing = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.035, 6, 32), accentMat);
  turretAccentRing.rotation.x = Math.PI / 2;
  turretAccentRing.position.y = -0.25;
  turret.add(turretAccentRing);

  // ---- 4. CANNON BARREL ASSEMBLY ----
  const barrel = new THREE.Group();
  barrel.position.set(0, 0.05, 1.05);
  turret.add(barrel);

  // Armored Gun Mantlet
  const mantlet = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 12), darkMetal);
  mantlet.scale.set(1.1, 0.9, 0.75);
  barrel.add(mantlet);

  // Smoothbore Main Gun Tube (120mm / 125mm class)
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 3.2, 16), gunMetal);
  tube.rotation.x = Math.PI / 2;
  tube.position.z = 1.65;
  tube.castShadow = true;
  barrel.add(tube);

  // Thermal Sleeve / Fume Extractor cylinder
  const fumeExtractor = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.65, 16), darkMetal);
  fumeExtractor.rotation.x = Math.PI / 2;
  fumeExtractor.position.z = 1.35;
  barrel.add(fumeExtractor);

  // Perforated Multi-baffle Muzzle Brake
  const muzzleBrake = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.5, 16), darkMetal);
  muzzleBrake.rotation.x = Math.PI / 2;
  muzzleBrake.position.z = 3.1;
  barrel.add(muzzleBrake);

  // Muzzle Tip anchor for firing
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, 3.45);
  barrel.add(muzzle);

  // Dynamic Muzzle Flash Light & Mesh
  const muzzleFlash = new THREE.PointLight(0xffa540, 0, 20, 2);
  muzzle.add(muzzleFlash);

  const flashMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.7, 12, 10),
    new THREE.MeshBasicMaterial({
      color: 0xffdf80,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  flashMesh.scale.set(1, 1, 2.0);
  muzzle.add(flashMesh);

  // ---- 5. RESPIRING ENERGY SHIELD BUBBLE ----
  const shieldGeo = new THREE.SphereGeometry(3.2, 24, 18);
  const shieldMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex),
    emissive: new THREE.Color(accentHex),
    emissiveIntensity: 0.9,
    transparent: true,
    opacity: 0,
    wireframe: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const shieldMesh = new THREE.Mesh(shieldGeo, shieldMat);
  shieldMesh.position.set(0, 1.2, 0);
  shieldMesh.visible = false;
  group.add(shieldMesh);

  return {
    group,
    turret,
    barrel,
    muzzle,
    muzzleFlash,
    flashMesh,
    shieldMesh,
    antenna,
    wheels,
    trackMats,
    headlights,
  };
}
