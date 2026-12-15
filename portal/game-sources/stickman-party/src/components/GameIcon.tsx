"use client";

import { useEffect, useRef } from "react";
import { getGame } from "@/game/registry";
import { drawStick, poseCheer, poseIdle, poseRun } from "@/game/draw";

function useAnimatedCanvas(size: number, w: number, h: number, draw: (ctx: CanvasRenderingContext2D, t: number) => void, deps: unknown[]) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawRef = useRef(draw);
  useEffect(() => {
    drawRef.current = draw;
  });
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    let raf = 0;
    let visible = true;
    let lastDraw = 0;
    const t0 = performance.now();
    const io = new IntersectionObserver(([e]) => {
      visible = !!e?.isIntersecting;
    });
    io.observe(cv);
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible || now - lastDraw < 33) return;
      lastDraw = now;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      try {
        drawRef.current(ctx, (now - t0) / 1000);
      } catch {
        /* ignore */
      }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, w, h, ...deps]);
  return ref;
}

export function GameIcon({ id, size = 120, className }: { id: string; size?: number; className?: string }) {
  const ref = useAnimatedCanvas(size, size, size, (ctx, t) => getGame(id).icon(ctx, size, t), [id]);
  return <canvas ref={ref} style={{ width: size, height: size }} className={className} />;
}

export function StickAvatar({
  color,
  size = 96,
  mood = "idle",
  crown = false,
}: {
  color: string;
  size?: number;
  mood?: "idle" | "cheer" | "run";
  crown?: boolean;
}) {
  const w = size;
  const h = Math.round(size * 1.25);
  const ref = useAnimatedCanvas(size, w, h, (ctx, t) => {
    const s = size / 150;
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(w / 2, h - 10, 34 * s, 7 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    const pose = mood === "cheer" ? poseCheer(t) : mood === "run" ? poseRun(t * 9, 1) : poseIdle(t);
    drawStick(ctx, w / 2, h - 12, s * 1.15, color, pose, { hat: crown ? "crown" : null, eyes: mood === "cheer" ? "happy" : "open" });
  }, [color, mood, crown]);
  return <canvas ref={ref} style={{ width: w, height: h }} />;
}
