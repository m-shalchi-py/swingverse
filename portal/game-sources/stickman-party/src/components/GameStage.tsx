"use client";

import { useEffect, useRef } from "react";
import { GameRenderer, type RenderOpts } from "@/game/renderer";
import type { MatchState } from "@/game/match";

interface Props {
  getState: (dt: number) => MatchState | null;
  opts: RenderOpts;
}

export default function GameStage({ getState, opts }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const gs = useRef(getState);
  const op = useRef(opts);

  useEffect(() => {
    gs.current = getState;
    op.current = opts;
  });

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d", { alpha: false });
    if (!ctx) return;
    const renderer = new GameRenderer();
    let raf = 0;
    let last = performance.now();
    const resize = () => {
      const b = cv.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(b.width * dpr));
      const h = Math.max(1, Math.round(b.height * dpr));
      if (cv.width !== w || cv.height !== h) {
        cv.width = w;
        cv.height = h;
      }
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(cv);
    if (document.fonts) {
      document.fonts.load("900 40px Vazirmatn").catch(() => {});
      document.fonts.load("800 20px Vazirmatn").catch(() => {});
      document.fonts.load("700 20px Vazirmatn").catch(() => {});
    }
    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      try {
        const m = gs.current(dt);
        if (m) renderer.frame(ctx, cv.width, cv.height, m, dt, op.current);
      } catch (e) {
        console.error(e);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return <canvas ref={ref} className="block h-full w-full" />;
}
