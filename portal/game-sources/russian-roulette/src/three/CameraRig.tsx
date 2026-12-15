import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { useGame } from '../game/store';
import { fx } from '../game/fx';
import { audio } from '../game/audio';
import { HEAD_Y, HOLD_TIME, SEAT_R, TABLE_Y, seatDir } from '../game/constants';

const damp = THREE.MathUtils.damp;

/** Drives the trigger squeeze, heartbeat and decays the shared FX values. */
export function Director() {
  const st = useRef({ beat: 0, cocked: false, breath: 0, gulp: 0 });

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    fx.flash = Math.max(0, fx.flash - dt * 6);
    fx.aberration = Math.max(0, fx.aberration - dt * 0.7);
    fx.heartPulse = Math.max(0, fx.heartPulse - dt * 3.5);

    const s = useGame.getState();
    const S = st.current;
    if (s.phase !== 'turn') {
      S.cocked = false;
      return;
    }
    let p = s.holdProgress;
    if (s.holding) p = Math.min(1, p + dt / HOLD_TIME);
    else p = Math.max(0, p - dt * 1.8);

    if (p > 0.45 && !S.cocked) {
      S.cocked = true;
      audio.cock();
    }
    if (p < 0.2) S.cocked = false;

    if (p >= 1) {
      S.cocked = false;
      s.fire();
      return;
    }
    if (p !== s.holdProgress) s.setHoldProgress(p);

    const tension = Math.min(1, s.probability * 1.2 + p * 0.9);
    const bpm = 62 + tension * 105;
    S.beat += dt;
    if (S.beat >= 60 / bpm) {
      S.beat = 0;
      audio.heartbeat(0.2 + tension * 0.8);
      fx.heartPulse = 1;
    }

    // nervous breathing, swallowing and a creaking chair as the tension rises
    S.breath -= dt;
    if (S.breath <= 0) {
      S.breath = 60 / (14 + tension * 30);
      audio.breath(tension);
    }
    S.gulp -= dt;
    if (S.gulp <= 0 && tension > 0.4) {
      S.gulp = 2.5 + Math.random() * 3;
      audio.gulp();
    }
    if (tension > 0.45 && Math.random() < dt * 0.3 * tension) audio.creak();
  });

  return null;
}

/** Cinematic camera director. */
export function CameraRig() {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const st = useRef({
    pos: new THREE.Vector3(0, 3.4, 7.2),
    look: new THREE.Vector3(0, 1, 0),
    dPos: new THREE.Vector3(),
    dLook: new THREE.Vector3(),
    tmp: new THREE.Vector3(),
    tmp2: new THREE.Vector3(),
    fpvLatch: false,
    lastTurn: -1,
    lastShot: 0,
    fpvAtShot: false,
    cut: false,
    roll: 0,
    fov: 45,
  });

  useFrame((state, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    const s = useGame.getState();
    const C = st.current;
    const t = state.clock.elapsedTime;
    const n = Math.max(1, s.phase === 'menu' ? s.setup.length : s.players.length);
    const since = performance.now() / 1000 - s.phaseStart;
    const cinematic = s.cameraMode === 'cinematic';

    if (s.turnId !== C.lastTurn) {
      C.lastTurn = s.turnId;
      C.fpvLatch = false;
    }
    if (s.phase === 'turn' && cinematic && s.holdProgress > 0.02) C.fpvLatch = true;
    if (s.shotId !== C.lastShot) {
      C.lastShot = s.shotId;
      C.fpvAtShot = cinematic && C.fpvLatch;
      C.cut = false;
    }

    let lp = 2.4;
    let ll = 3.2;
    let fov = 45;
    let snap = false;
    let roll = 0;
    const dPos = C.dPos;
    const dLook = C.dLook;

    const idx = s.phase === 'bang' && s.victim !== null ? s.victim : s.current;
    const [dx, dz] = seatDir(idx, n);
    const sx = -dz;
    const sz = dx;
    const headX = dx * SEAT_R;
    const headZ = dz * SEAT_R;

    const overGun = (push: number) => {
      dPos.set(-dx * (1.05 - push) + sx * 0.55, 1.98 - push * 0.15, -dz * (1.05 - push) + sz * 0.55);
      dLook.set(headX * 0.9, HEAD_Y - 0.08, headZ * 0.9);
    };
    const victimShot = () => {
      dPos.set(dx * (SEAT_R - 1.9) + sx * 1.75, 1.9, dz * (SEAT_R - 1.9) + sz * 1.75);
      dLook.set(dx * (SEAT_R + 0.45), 0.7, dz * (SEAT_R + 0.45));
    };

    switch (s.phase) {
      case 'menu': {
        const a = t * 0.07;
        dPos.set(Math.sin(a) * 6.6, 3.1 + Math.sin(t * 0.21) * 0.3, Math.cos(a) * 6.6);
        dLook.set(0, 1.05, 0);
        lp = 1.2;
        ll = 1.5;
        break;
      }
      case 'choosing': {
        dPos.set(0, 5.4, 3.2);
        dLook.set(0, TABLE_Y, 0);
        lp = 2;
        ll = 2.5;
        break;
      }
      case 'turn': {
        const p = s.holdProgress;
        if (cinematic && C.fpvLatch) {
          const breathe = Math.sin(t * 1.4) * 0.008;
          const tr = p * p * 0.012;
          dPos.set(
            headX - dx * 0.12 + Math.sin(t * 37) * tr,
            HEAD_Y + 0.02 + breathe + Math.sin(t * 43) * tr,
            headZ - dz * 0.12 + Math.cos(t * 31) * tr,
          );
          dLook.copy(fx.gunPos);
          lp = 3;
          ll = 5;
          fov = 52 - p * 20;
        } else {
          overGun(p * 0.4);
          fov = 42 - p * 9;
          lp = 2.2;
          ll = 3;
        }
        break;
      }
      case 'spinning': {
        const g = fx.gunPos;
        dPos.set(g.x + sx * 0.95 - dx * 0.25, g.y + 0.3, g.z + sz * 0.95 - dz * 0.25);
        dLook.set(g.x, g.y + 0.02, g.z);
        lp = 3;
        ll = 4;
        fov = 40;
        break;
      }
      case 'click': {
        overGun(0.15);
        lp = 1.8;
        ll = 2.5;
        fov = 42;
        break;
      }
      case 'bang': {
        const head = s.victim !== null ? fx.heads[s.victim] : null;
        if (C.fpvAtShot && since < 1.5 && head) {
          head.getWorldPosition(C.tmp);
          head.getWorldDirection(C.tmp2);
          const fwd = C.tmp2.x * -dx + C.tmp2.z * -dz;
          const ang = Math.min(1.35, Math.max(-0.3, Math.atan2(C.tmp2.y, fwd)));
          dPos.copy(C.tmp).addScaledVector(C.tmp2, 0.08);
          dLook.set(C.tmp.x - dx * Math.cos(ang) * 2, C.tmp.y + Math.sin(ang) * 2, C.tmp.z - dz * Math.cos(ang) * 2);
          snap = true;
          fov = 62;
          roll = Math.min(1, since * 1.4) * 0.45;
        } else if (!C.fpvAtShot && since < 0.75) {
          overGun(0);
          fov = 40;
        } else {
          if (!C.cut) {
            C.cut = true;
            if (C.fpvAtShot) snap = true;
          }
          victimShot();
          lp = 1.4;
          ll = 2;
          fov = 40;
        }
        break;
      }
      case 'reloading': {
        const g = fx.gunPos;
        dPos.set(g.x - dx * 0.9 + sx * 0.6, g.y + 0.35, g.z - dz * 0.9 + sz * 0.6);
        dLook.set(g.x, g.y, g.z);
        lp = 2.2;
        ll = 3;
        fov = 40;
        break;
      }
      case 'gameover': {
        const w = Math.max(0, s.winner ?? 0);
        const [wx, wz] = seatDir(w, n);
        const cx = wx * SEAT_R;
        const cz = wz * SEAT_R;
        const a = t * 0.25;
        dPos.set(cx + Math.cos(a) * 2.4, 2.15, cz + Math.sin(a) * 2.4);
        dLook.set(cx, HEAD_Y - 0.15, cz);
        lp = 1.5;
        ll = 2;
        fov = 42;
        break;
      }
    }

    if (snap) {
      C.pos.copy(dPos);
      C.look.copy(dLook);
    } else {
      C.pos.lerp(dPos, 1 - Math.exp(-lp * dt));
      C.look.lerp(dLook, 1 - Math.exp(-ll * dt));
    }

    const sh = fx.shake;
    fx.shake = Math.max(0, sh - dt * 0.85);
    const amp = sh * sh * 0.22;
    C.tmp.set(
      (Math.sin(t * 61) + Math.sin(t * 37.3)) * 0.5 * amp,
      (Math.sin(t * 53.7) + Math.cos(t * 41.1)) * 0.5 * amp,
      (Math.cos(t * 47.9) + Math.sin(t * 29.3)) * 0.5 * amp,
    );
    camera.position.copy(C.pos).add(C.tmp);
    camera.lookAt(C.look);
    C.roll = damp(C.roll, roll, 4, dt);
    if (Math.abs(C.roll) > 0.001) camera.rotateZ(C.roll);

    const pulse = s.phase === 'turn' ? fx.heartPulse * 0.7 * (0.3 + s.holdProgress) : 0;
    C.fov = damp(C.fov, fov, 3, dt);
    camera.fov = C.fov - pulse;
    camera.updateProjectionMatrix();
  });

  return null;
}
