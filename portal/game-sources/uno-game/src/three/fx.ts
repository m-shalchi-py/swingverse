/** Tiny pub/sub bus for transient visual feedback (particles, floaters, shake). */
import { useSyncExternalStore } from 'react';

export type BurstKind = 'spark' | 'ring' | 'card' | 'confetti' | 'swirl';

export interface Burst {
  pos: [number, number, number];
  color: string;
  count: number;
  spread: number;
  kind: BurstKind;
  delay?: number;
}

const burstListeners = new Set<(b: Burst) => void>();

export function emitBurst(b: Burst) {
  burstListeners.forEach((l) => l(b));
}
export function onBurst(l: (b: Burst) => void) {
  burstListeners.add(l);
  return () => void burstListeners.delete(l);
}

/** Camera reaction, read every frame by the rig. */
export const cameraFx = {
  shake: 0,
  flash: 0,
  flashColor: '#ffffff',
  zoom: 0,
};

export type FloaterTone = 'good' | 'bad' | 'info' | 'uno';
export interface Floater {
  id: number;
  text: string;
  tone: FloaterTone;
  pos: [number, number, number];
  born: number;
}

let seq = 1;
let floaters: Floater[] = [];
const flListeners = new Set<() => void>();

function notify() {
  floaters = [...floaters];
  flListeners.forEach((l) => l());
}

export function addFloater(f: { text: string; tone: FloaterTone; pos: [number, number, number] }) {
  const item: Floater = { id: seq++, born: performance.now(), ...f };
  floaters.push(item);
  if (floaters.length > 12) floaters.shift();
  notify();
  window.setTimeout(() => {
    floaters = floaters.filter((x) => x.id !== item.id);
    flListeners.forEach((l) => l());
  }, 1900);
}

export const getFloaters = () => floaters;
const subscribe = (l: () => void) => {
  flListeners.add(l);
  return () => void flListeners.delete(l);
};

export function useFloaters() {
  return useSyncExternalStore(subscribe, getFloaters);
}
