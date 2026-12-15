import type { Particles } from "./fx";

export interface PlayerInfo {
  name: string;
  color: string;
}

/**
 * Two-button input. Button 1 = `down`/`tap`, button 2 = `b`/`bTap`.
 * `down`/`b` are held state; `tap`/`bTap` are true only on the press frame.
 */
export interface PlayerInput {
  down: boolean;
  tap: boolean;
  b: boolean;
  bTap: boolean;
}

export interface FxEvent {
  id: number;
  k: string;
  x: number;
  y: number;
  c: number;
  v: number;
  t: number;
}

export interface SimCtx {
  emit(k: string, x?: number, y?: number, c?: number, v?: number): void;
  rand(): number;
}

export interface RoundResult {
  /** index of the winner, -1 = draw */
  winner: number;
}

export interface RenderCtx {
  ctx: CanvasRenderingContext2D;
  time: number;
  dt: number;
  players: PlayerInfo[];
  phase: string;
  phaseT: number;
  /** per-round client cache (offscreen layers, trails, etc.) */
  cache: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  particles: Particles;
  shake(amount: number): void;
  /** pixel ratio for offscreen layers */
  k: number;
  online: boolean;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface GameDef {
  id: string;
  name: string;
  tagline: string;
  howTo: string[];
  accent: string;
  init(players: PlayerInfo[], ctx: SimCtx): any;
  step(s: any, inputs: PlayerInput[], dt: number, ctx: SimCtx): void;
  result(s: any): RoundResult | null;
  /** network snapshot (keys starting with "$" are stripped automatically) */
  snapshot?(s: any, full: boolean): any;
  /** rebuild client view from a snapshot */
  applySnapshot?(prev: any, snap: any): any;
  render(rc: RenderCtx, s: any): void;
  hud?(rc: RenderCtx, s: any): void;
  onFx?(rc: RenderCtx, f: FxEvent, s: any): void;
  pos?(s: any, i: number): { x: number; y: number } | null;
  icon(ctx: CanvasRenderingContext2D, size: number, t: number): void;
}
/* eslint-enable @typescript-eslint/no-explicit-any */
