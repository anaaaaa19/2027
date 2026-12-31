import React, { useEffect, useRef } from 'react';

interface GrainCursorOverlayProps {
  disabled?: boolean;
}

/**
 * Subtle cursor-reactive film-grain wake with difference blend mode —
 * restrained tribute to Podium's tactile editorial cursor texture.
 * Disabled automatically on touch devices and reduced-motion setups.
 */
export const GrainCursorOverlay: React.FC<GrainCursorOverlayProps> = ({ disabled = false }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (disabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const trail: Array<{ x: number; y: number; r: number; life: number }> = [];
    let lastX = -100;
    let lastY = -100;
    let rafId = 0;

    const onMove = (e: PointerEvent) => {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      const speed = Math.hypot(dx, dy);
      if (speed > 2.5) {
        trail.push({
          x: e.clientX,
          y: e.clientY,
          r: Math.min(34, 10 + speed * 0.42),
          life: 1.0,
        });
        if (trail.length > 22) trail.shift();
        lastX = e.clientX;
        lastY = e.clientY;
      }
    };

    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', onMove, { passive: true });

    const render = () => {
      rafId = requestAnimationFrame(render);
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

      for (let i = trail.length - 1; i >= 0; i--) {
        const pt = trail[i];
        pt.life *= 0.89;
        pt.r *= 0.985;
        if (pt.life < 0.04) {
          trail.splice(i, 1);
          continue;
        }
        const g = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, pt.r);
        g.addColorStop(0, `rgba(255, 255, 255, ${(pt.life * 0.22).toFixed(3)})`);
        g.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
    };
  }, [disabled]);

  if (disabled) return null;

  return (
    <>
      <div className="film-grain-overlay" aria-hidden="true" />
      <canvas ref={canvasRef} className="cursor-trail-overlay" aria-hidden="true" />
    </>
  );
};
