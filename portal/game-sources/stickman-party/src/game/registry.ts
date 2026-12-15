import type { GameDef } from "./types";
import tanks from "./games/tanks";
import racing from "./games/racing";
import snake from "./games/snake";
import sumo from "./games/sumo";
import sprint from "./games/sprint";
import hurdles from "./games/hurdles";
import duel from "./games/duel";
import space from "./games/space";
import pong from "./games/pong";
import gems from "./games/gems";
import snowball from "./games/snowball";
import hotpotato from "./games/hotpotato";
import paintGame from "./games/paint";
import hexfall from "./games/hexfall";
import football from "./games/football";
import redlight from "./games/redlight";

export const GAMES: GameDef[] = [
  tanks,
  racing,
  snake,
  sumo,
  sprint,
  hurdles,
  duel,
  space,
  pong,
  gems,
  snowball,
  hotpotato,
  paintGame,
  hexfall,
  football,
  redlight,
];
export const GAME_IDS: string[] = GAMES.map((g) => g.id);
const MAP: Record<string, GameDef> = Object.fromEntries(GAMES.map((g) => [g.id, g]));
export const getGame = (id: string): GameDef => MAP[id] ?? GAMES[0];
export const isGameId = (id: string) => id in MAP;
