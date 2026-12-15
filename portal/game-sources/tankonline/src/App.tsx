import { useCallback, useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { TankGame, HudState, Mode } from './game/engine';
import { NetworkManager, GameSettings, RosterEntry } from './game/network';
import { seedFromString, winScoreFor } from './game/world';
import { HomeScreen, SetupScreen, OnlineScreen, LobbyScreen, ConnectingScreen, SetupState } from './ui/Menu';
import { Hud, HelpSheet, PauseMenu, ConnectionLost } from './ui/Hud';

type Screen = 'home' | 'setup' | 'online' | 'connecting' | 'lobby' | 'game';

const DEFAULT_SETUP: SetupState = {
  mapId: 'plains', rules: 'ffa', humanSlots: 1, botCount: 3, teamSize: 2, difficulty: 'normal',
};

const loadName = () => {
  try { return localStorage.getItem('tank-name') || 'فرمانده'; } catch { return 'فرمانده'; }
};

export default function App() {
  const containerRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<TankGame | null>(null);
  const netRef = useRef<NetworkManager | null>(null);

  /* ---------------- navigation + settings ---------------- */
  const [screen, setScreen] = useState<Screen>('home');
  const [mode, setMode] = useState<Mode>('bot');
  const [setup, setSetup] = useState<SetupState>(DEFAULT_SETUP);
  const patch = useCallback((p: Partial<SetupState>) => setSetup(s => ({ ...s, ...p })), []);

  /* ---------------- online lobby ---------------- */
  const [onlineTab, setOnlineTab] = useState<'create' | 'join'>('create');
  const [playerName, setPlayerNameState] = useState(loadName);
  const [joinCode, setJoinCode] = useState('');
  const [roomCode, setRoomCode] = useState('');
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const [lobbySettings, setLobbySettings] = useState<GameSettings | null>(null);
  const [isHostLobby, setIsHostLobby] = useState(false);
  const [netMsg, setNetMsg] = useState('');
  const [copied, setCopied] = useState<'' | 'code' | 'link'>('');
  const [localSlot, setLocalSlot] = useState(0);
  const [reconnecting, setReconnecting] = useState(false);

  /* ---------------- in-game ---------------- */
  const [hud, setHud] = useState<HudState | null>(null);
  const [muted, setMuted] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showBoard, setShowBoard] = useState(false);
  const [showHint, setShowHint] = useState(true);

  const setPlayerName = (n: string) => {
    setPlayerNameState(n);
    try { localStorage.setItem('tank-name', n); } catch { /* storage unavailable */ }
  };

  /* A shared invite link opens straight on the "join" tab. */
  useEffect(() => {
    const code = new URLSearchParams(location.search).get('room');
    if (code) {
      setMode('online');
      setOnlineTab('join');
      setJoinCode(code.toUpperCase().slice(0, 6));
      setScreen('online');
    }
  }, []);

  /* In-game keys: Esc toggles the menu, hold Tab for the scoreboard. */
  useEffect(() => {
    if (screen !== 'game') return;
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && !e.repeat) setMenuOpen(o => !o);
      if (e.code === 'Tab') { e.preventDefault(); setShowBoard(true); }
    };
    const up = (e: KeyboardEvent) => { if (e.code === 'Tab') setShowBoard(false); };
    const blur = () => setShowBoard(false);
    addEventListener('keydown', down);
    addEventListener('keyup', up);
    addEventListener('blur', blur);
    const hint = setTimeout(() => setShowHint(false), 9000);
    return () => {
      removeEventListener('keydown', down);
      removeEventListener('keyup', up);
      removeEventListener('blur', blur);
      clearTimeout(hint);
    };
  }, [screen]);

  useEffect(() => { gameRef.current?.setPaused(menuOpen || showHelp); }, [menuOpen, showHelp]);

  /* ---------------- settings → GameSettings ---------------- */
  const makeSettings = useCallback((seed: number, liveHumans?: number): GameSettings => {
    const humans = liveHumans ?? (mode === 'pvp' ? 2 : mode === 'bot' ? 1 : setup.humanSlots);
    let total: number;
    if (setup.rules === 'teams') {
      total = Math.min(10, setup.teamSize * 2);
    } else if (setup.rules === 'coop') {
      total = Math.min(10, humans + Math.max(1, setup.botCount));
    } else {
      total = Math.min(10, Math.max(2, humans + setup.botCount));
    }
    const capH = Math.min(humans, total);
    return {
      map: setup.mapId,
      players: total,
      seed,
      winScore: setup.rules === 'ffa' ? winScoreFor(total) : Math.max(8, winScoreFor(total) + 4),
      rules: setup.rules,
      humanSlots: capH,
      botCount: total - capH,
      teamSize: setup.teamSize,
      difficulty: setup.difficulty,
    };
  }, [mode, setup]);

  const preview = makeSettings(0);

  /* ---------------- starting a game ---------------- */
  const launch = useCallback((m: Mode, settings: GameSettings, slot: number, net: NetworkManager | null) => {
    if (!containerRef.current) return;
    gameRef.current?.dispose();
    const g = new TankGame();
    gameRef.current = g;
    setMode(m);
    setLocalSlot(slot);
    setHud(null);
    setMenuOpen(false);
    setShowHelp(false);
    setShowHint(true);
    g.init(containerRef.current, {
      mode: m, settings, difficulty: settings.difficulty, localIdx: slot, net, onHud: setHud, minimap: null,
    });
    setScreen('game');
  }, []);

  const startOnline = useCallback((settings: GameSettings, slot: number, net: NetworkManager) => {
    launch('online', settings, slot, net);
  }, [launch]);

  const startOffline = () => {
    const seed = seedFromString(`${mode}-${setup.mapId}-${setup.rules}-${Date.now()}`);
    if (mode === 'pvp') {
      launch('pvp', {
        map: setup.mapId, players: 2, seed, winScore: 5, rules: 'ffa',
        humanSlots: 2, botCount: 0, teamSize: 1, difficulty: setup.difficulty,
      }, 0, null);
      return;
    }
    launch('bot', makeSettings(seed, 1), 0, null);
  };

  /* ---------------- network ---------------- */
  const buildNet = useCallback(() => {
    const net = new NetworkManager({
      onLobbyReady: code => { setRoomCode(code); setNetMsg(''); setScreen('lobby'); },
      onWelcome: (slot, s) => {
        setReconnecting(false);
        setLocalSlot(slot);
        setRoomCode(net.roomCode);
        setLobbySettings(s);
        setSetup({
          mapId: s.map, rules: s.rules, humanSlots: s.humanSlots, botCount: s.botCount,
          teamSize: s.teamSize, difficulty: s.difficulty,
        });
        setNetMsg('');
        setScreen(cur => (cur === 'game' ? cur : 'lobby'));
      },
      onStart: s => startOnline(s, net.slot, net),
      onPeerJoined: r => setRoster(r),
      onRoster: r => setRoster(r),
      onInput: (slot, packet) => gameRef.current?.handleNetInput(slot, packet),
      onFireRequest: (slot, seq, life) => gameRef.current?.handleNetFireRequest(slot, seq, life),
      onSeatChange: (slot, connected) => gameRef.current?.handleSeatConnection(slot, connected),
      onState: (s, seq) => gameRef.current?.handleNetState(s, seq),
      onFire: m => gameRef.current?.handleNetFire(m.owner, m.origin, m.dir),
      onDestroy: id => gameRef.current?.handleNetDestroy(id),
      onTaunt: (text, from) => gameRef.current?.handleNetTaunt(text, from),
      onPing: () => { /* shown by the HUD */ },
      onDisconnect: reason => { setReconnecting(false); setNetMsg(reason); },
      onError: msg => { setReconnecting(false); setNetMsg(msg); },
    });
    netRef.current = net;
    return net;
  }, [startOnline]);

  const createLobby = () => {
    setNetMsg('در حال ساخت اتاق…');
    setScreen('connecting');
    setIsHostLobby(true);
    setRoster([{ index: 0, name: playerName || 'میزبان', online: true }]);
    const net = buildNet();
    const settings = makeSettings(seedFromString(`${setup.mapId}-${setup.rules}-${Date.now()}`));
    setLobbySettings(settings);
    net.createRoom(settings, playerName || 'میزبان', settings.humanSlots);
  };

  const joinLobby = () => {
    const code = joinCode.trim();
    if (!code) return;
    setMode('online');
    setIsHostLobby(false);
    setNetMsg(`در حال اتصال به اتاق ${code.toUpperCase()}…`);
    setScreen('connecting');
    buildNet().joinRoom(code, playerName || 'بازیکن');
  };

  const hostStart = () => {
    const net = netRef.current;
    if (!net?.settings) return;
    // Rules and human ownership stay fixed at start; vacant human seats stay empty.
    net.startMatch();
    startOnline(net.settings, 0, net);
  };

  const reconnect = () => {
    if (!netRef.current || !roomCode || reconnecting) return;
    setReconnecting(true);
    setNetMsg('در حال بازگشت به جایگاه شما…');
    netRef.current.joinRoom(roomCode, playerName || 'بازیکن');
  };

  const leave = () => {
    gameRef.current?.dispose();
    gameRef.current = null;
    netRef.current?.destroy();
    netRef.current = null;
    setHud(null);
    setRoster([]);
    setRoomCode('');
    setNetMsg('');
    setMenuOpen(false);
    setShowHelp(false);
    setReconnecting(false);
    setLobbySettings(null);
    setScreen('home');
  };

  /* ---------------- small helpers ---------------- */
  const attachRadar = useCallback((cv: HTMLCanvasElement | null) => {
    if (cv) gameRef.current?.attachMinimap(cv);
  }, []);

  const toggleSound = () => {
    const g = gameRef.current;
    setMuted(g ? g.sfx.toggleMute() : m => !m);
  };

  const copy = (kind: 'code' | 'link') => {
    const text = kind === 'link' ? NetworkManager.shareUrl(roomCode) : roomCode;
    navigator.clipboard?.writeText(text).catch(() => { /* clipboard blocked */ });
    setCopied(kind);
    setTimeout(() => setCopied(''), 2000);
  };

  const winner = hud?.winner ?? null;
  useEffect(() => {
    if (winner === null) return;
    if (mode === 'pvp' || winner === localSlot || (hud && hud.rules !== 'ffa' && hud.players[localSlot]?.team === hud.winnerTeam)) {
      confetti({ particleCount: 140, spread: 85, origin: { y: 0.6 }, colors: ['#e8c46a', '#38bdf8', '#fb923c', '#ffffff'] });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [winner]);

  const guestOffline = mode === 'online' && !!netRef.current && !netRef.current.isHost && !netRef.current.connected;

  /* ---------------- render ---------------- */
  return (
    <div className="font-game relative h-screen w-screen select-none overflow-hidden bg-[#0a0d0a] text-[#e8e5d8]">
      {/* 3D viewport is always mounted so the engine can attach to it */}
      <div ref={containerRef} className="absolute inset-0 cursor-crosshair" />

      {screen === 'home' && (
        <HomeScreen
          muted={muted} onSound={toggleSound} onHelp={() => setShowHelp(true)}
          onSolo={() => { setMode('bot'); patch({ rules: 'ffa', humanSlots: 1, botCount: Math.max(1, setup.botCount) }); setScreen('setup'); }}
          onLocal={() => { setMode('pvp'); setScreen('setup'); }}
          onOnline={() => { setMode('online'); patch({ humanSlots: Math.max(2, setup.humanSlots) }); setOnlineTab('create'); setScreen('online'); }}
        />
      )}

      {screen === 'setup' && (
        <SetupScreen
          mode={mode} s={setup} patch={patch} preview={preview}
          onBack={() => setScreen(mode === 'online' ? 'online' : 'home')}
          onStart={mode === 'online' ? createLobby : startOffline}
          startLabel={mode === 'online' ? 'ساخت اتاق' : 'شروع نبرد'}
        />
      )}

      {screen === 'online' && (
        <OnlineScreen
          tab={onlineTab} setTab={setOnlineTab} name={playerName} setName={setPlayerName}
          code={joinCode} setCode={setJoinCode} message={netMsg}
          onCreate={() => { setNetMsg(''); setScreen('setup'); }} onJoin={joinLobby}
          onBack={() => { setNetMsg(''); setScreen('home'); }}
        />
      )}

      {screen === 'connecting' && <ConnectingScreen message={netMsg} onCancel={leave} />}

      {screen === 'lobby' && (
        <LobbyScreen
          roomCode={roomCode} roster={roster} settings={lobbySettings} isHost={isHostLobby}
          canStart={lobbySettings?.rules === 'coop' || roster.filter(r => r.online).length >= 2}
          onStart={hostStart} onLeave={leave} onCopy={copy} copied={copied} message={netMsg}
        />
      )}

      {screen === 'game' && hud && (
        <Hud
          hud={hud} localSlot={localSlot} roomCode={roomCode} muted={muted}
          showBoard={showBoard} showHint={showHint} copied={copied === 'code'}
          onCopyCode={() => copy('code')} onToggleSound={toggleSound} onOpenMenu={() => setMenuOpen(true)}
          onTaunt={t => gameRef.current?.sendTaunt(t)} onAgain={() => gameRef.current?.reset()} onLeave={leave}
          attachRadar={attachRadar}
        />
      )}

      {screen === 'game' && menuOpen && !showHelp && (
        <PauseMenu
          isOnline={mode === 'online'} muted={muted}
          onResume={() => setMenuOpen(false)} onHelp={() => setShowHelp(true)} onSound={toggleSound} onLeave={leave}
        />
      )}

      {screen === 'game' && guestOffline && (
        <ConnectionLost busy={reconnecting} message={netMsg} onRetry={reconnect} onLeave={leave} />
      )}

      {showHelp && <HelpSheet onClose={() => setShowHelp(false)} />}
    </div>
  );
}
