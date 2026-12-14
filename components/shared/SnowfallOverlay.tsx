"use client";

import React, { useEffect, useRef } from "react";

interface Flake {
  x: number;
  y: number;
  size: number;
  speedY: number;
  driftAmp: number;
  driftSpeed: number;
  phase: number;
  rotation: number;
  spinSpeed: number;
  opacity: number;
}

function drawSnowCrystal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  rotation: number,
  opacity: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.lineCap = "round";

  const drawArms = () => {
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3);
      // Main crystal arm
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -size);
      ctx.stroke();

      // Upper frost V-branches
      const b1 = -size * 0.62;
      const b1Len = size * 0.34;
      ctx.beginPath();
      ctx.moveTo(0, b1);
      ctx.lineTo(-b1Len * 0.72, b1 - b1Len * 0.72);
      ctx.moveTo(0, b1);
      ctx.lineTo(b1Len * 0.72, b1 - b1Len * 0.72);
      ctx.stroke();

      // Lower smaller V-branches on larger crystals
      if (size >= 6.5) {
        const b2 = -size * 0.35;
        const b2Len = size * 0.24;
        ctx.beginPath();
        ctx.moveTo(0, b2);
        ctx.lineTo(-b2Len * 0.72, b2 - b2Len * 0.72);
        ctx.moveTo(0, b2);
        ctx.lineTo(b2Len * 0.72, b2 - b2Len * 0.72);
        ctx.stroke();
      }
    }
  };

  // Soft brand-red outer halo so crystals stand out cleanly on creamey backgrounds
  ctx.strokeStyle = `rgba(211, 35, 51, ${opacity * 0.24})`;
  ctx.lineWidth = Math.max(1.8, size * 0.24);
  drawArms();

  // Reddish-rose crystal core matching the `lovely` brand palette
  ctx.strokeStyle = `rgba(211, 45, 62, ${opacity * 0.78})`;
  ctx.lineWidth = Math.max(1, size * 0.13);
  drawArms();

  ctx.restore();
}

export default function SnowfallOverlay() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    // Respect user reduced-motion preference
    if (
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animationId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();

    const flakeCount = width < 768 ? 20 : 34;
    const createFlake = (randomY: boolean): Flake => ({
      x: Math.random() * width,
      y: randomY ? Math.random() * height : -15 - Math.random() * 45,
      size: 4.5 + Math.random() * 5.5,
      speedY: 0.35 + Math.random() * 0.6,
      driftAmp: 0.2 + Math.random() * 0.45,
      driftSpeed: 0.008 + Math.random() * 0.012,
      phase: Math.random() * Math.PI * 2,
      rotation: Math.random() * Math.PI * 2,
      spinSpeed: (Math.random() - 0.5) * 0.014,
      opacity: 0.55 + Math.random() * 0.4,
    });

    const flakes: Flake[] = Array.from({ length: flakeCount }, () =>
      createFlake(true),
    );

    const render = () => {
      if (!document.hidden) {
        ctx.clearRect(0, 0, width, height);

        for (let i = 0; i < flakes.length; i++) {
          const f = flakes[i];
          f.phase += f.driftSpeed;
          f.y += f.speedY;
          f.x += Math.sin(f.phase) * f.driftAmp;
          f.rotation += f.spinSpeed;

          if (f.y > height + 16) {
            flakes[i] = createFlake(false);
            continue;
          }
          if (f.x > width + 16) f.x = -16;
          else if (f.x < -16) f.x = width + 16;

          drawSnowCrystal(ctx, f.x, f.y, f.size, f.rotation, f.opacity);
        }
      }

      animationId = window.requestAnimationFrame(render);
    };

    animationId = window.requestAnimationFrame(render);
    window.addEventListener("resize", resize);

    return () => {
      window.cancelAnimationFrame(animationId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-40"
    />
  );
}
