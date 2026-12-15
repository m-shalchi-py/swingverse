import { useEffect } from 'react';
import { Scene } from './three/Scene';
import { Menu } from './ui/Menu';
import { HUD } from './ui/HUD';
import { GameOver } from './ui/GameOver';
import { Overlays } from './ui/Overlays';
import { useGame } from './game/store';
import { audio } from './game/audio';

export default function App() {
  const phase = useGame((s) => s.phase);

  useEffect(() => {
    const unlock = () => {
      audio.init();
      audio.startAmbience();
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#050305] text-white" dir="rtl">
      <div className="absolute inset-0" dir="ltr">
        <Scene />
      </div>
      <div className="scanlines pointer-events-none absolute inset-0 z-10 opacity-50" />
      {phase === 'menu' && <Menu />}
      {phase !== 'menu' && phase !== 'gameover' && <HUD />}
      {phase === 'gameover' && <GameOver />}
      <Overlays />
    </div>
  );
}
