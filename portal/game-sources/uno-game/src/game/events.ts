import { useEffect, useRef } from 'react';
import { sfx } from '../game/audio';
import { addFloater, cameraFx, emitBurst } from '../three/fx';
import { seatPosition, slotOf } from '../three/layout';
import { COLOR_HEX, type Effect, type GameState } from '../game/engine';

/**
 * Bridges authoritative game state -> sensory feedback.
 * Replays only the effects that have not been seen yet, so it works the same
 * for a local game and for state pushed from a remote room host.
 */
export function useGameEvents(state: GameState, viewSeat: number) {
  const seen = useRef<number>(-1);
  const drawSeen = useRef<number>(0);
  const turnSeen = useRef<number>(-1);

  useEffect(() => {
    const n = state.players.length;
    if (seen.current < 0) {
      seen.current = state.effects.reduce((m, e) => Math.max(m, e.id), 0);
      return;
    }
    for (const e of state.effects) {
      if (e.id <= seen.current) continue;
      seen.current = Math.max(seen.current, e.id);
      play(e, n, viewSeat, state);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.effects, state.version]);

  useEffect(() => {
    if (!state.lastDraw) return;
    const stamp = state.lastDraw.at;
    if (stamp === drawSeen.current) return;
    drawSeen.current = stamp;
    const slot = slotOf(state.lastDraw.seat, viewSeat, n(state));
    const p = seatPosition(n(state), slot);
    if (state.lastDraw.amount > 1) {
      for (let i = 0; i < 3; i++) {
        emitBurst({
          pos: [p[0] * 0.92, 1.1, p[2] * 0.92],
          color: '#ffd873',
          count: 12,
          spread: 2.4,
          kind: 'card',
          delay: i * 90,
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.lastDraw]);

  useEffect(() => {
    if (state.phase !== 'playing') return;
    if (turnSeen.current === state.turn) return;
    const first = turnSeen.current === -1;
    turnSeen.current = state.turn;
    if (first) return;
    const me = state.players[state.turn];
    if (me && !me.isBot && state.mode !== 'hotseat') sfx.tick();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.turn, state.phase]);
}

const n = (s: GameState) => Math.max(s.players.length, 2);

function play(e: Effect, players: number, viewSeat: number, state: GameState) {
  const slot = slotOf(e.seat, viewSeat, players);
  const p = seatPosition(players, slot);
  const at: [number, number, number] = [p[0] * 0.9, 1.05, p[2] * 0.9];
  const hex = e.color ? COLOR_HEX[e.color] : '#ffd873';

  switch (e.kind) {
    case 'play':
      sfx.throw(true);
      emitBurst({ pos: [0, 0.35, 0.2], color: hex, count: 26, spread: 2.1, kind: 'spark' });
      cameraFx.shake = Math.min(0.5, cameraFx.shake + 0.16);
      addFloater({ text: cardText(e), tone: 'info', pos: at });
      break;
    case 'color':
      sfx.color(1);
      cameraFx.flash = 0.5;
      cameraFx.flashColor = hex;
      emitBurst({ pos: [0, 0.25, 0.2], color: hex, count: 40, spread: 5.5, kind: 'ring' });
      break;
    case 'skip':
      sfx.skip();
      cameraFx.shake = Math.min(0.55, cameraFx.shake + 0.24);
      emitBurst({ pos: at, color: '#ff6b5a', count: 18, spread: 1.6, kind: 'ring' });
      addFloater({ text: '⊘ نوبت حریف رد شد', tone: 'bad', pos: at });
      break;
    case 'reverse':
      sfx.reverse();
      emitBurst({ pos: [0, 0.4, 0.2], color: '#8de9ff', count: 24, spread: 3.4, kind: 'swirl' });
      addFloater({ text: e.text || '⇄ برگشت', tone: 'info', pos: [0, 1.6, 0.4] });
      break;
    case 'penalty':
      sfx.penalty(e.amount);
      cameraFx.shake = Math.min(0.9, cameraFx.shake + 0.3 + e.amount * 0.05);
      emitBurst({ pos: at, color: hex, count: 14 * e.amount, spread: 2.6 + e.amount * 0.4, kind: 'spark' });
      addFloater({ text: e.text, tone: 'bad', pos: at });
      break;
    case 'stack':
      sfx.click();
      emitBurst({ pos: at, color: '#ffd873', count: 20, spread: 2.2, kind: 'card' });
      addFloater({ text: 'پیل! ' + (e.text || ''), tone: 'info', pos: at });
      break;
    case 'draw':
      sfx.draw();
      break;
    case 'uno':
      sfx.uno();
      cameraFx.flash = 0.42;
      cameraFx.flashColor = '#ffc21f';
      emitBurst({ pos: at, color: '#ffc21f', count: 60, spread: 4.2, kind: 'spark' });
      addFloater({ text: 'UNO!', tone: 'uno', pos: [p[0] * 0.6, 2.2, p[2] * 0.6] });
      break;
    case 'challenge':
      sfx.click();
      addFloater({ text: e.text, tone: 'info', pos: at });
      emitBurst({ pos: at, color: '#8de9ff', count: 30, spread: 3, kind: 'ring' });
      break;
    case 'win': {
      const w = state.players[e.seat];
      if (w && !w.isBot) sfx.win();
      else sfx.lose();
      cameraFx.flash = 0.6;
      cameraFx.flashColor = '#ffe9a3';
      for (let i = 0; i < 5; i++)
        emitBurst({ pos: [0, 1 + i * 0.4, 0], color: ['#ff5f5f', '#ffc21f', '#3ddc84', '#57a9ff', '#ff8ad6'][i], count: 46, spread: 7, kind: 'confetti', delay: i * 120 });
      addFloater({ text: e.text, tone: 'good', pos: [0, 2.6, 0.4] });
      break;
    }
  }
}

function cardText(e: Effect) {
  return e.text;
}
