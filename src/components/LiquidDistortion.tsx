import React, { useRef } from 'react';

interface LiquidDistortionProps {
  children: React.ReactNode;
  className?: string;
  intensity?: number;
  disabled?: boolean;
}

/**
 * Lightweight pointer-reactive depth wrapper complementing the WebGL liquid shader.
 * Applies restrained parallax translation without aggressive tracking or bounce.
 */
export const LiquidDistortion: React.FC<LiquidDistortionProps> = ({
  children,
  className = '',
  intensity = 10,
  disabled = false,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<number | null>(null);
  const targetRef = useRef({ x: 0, y: 0 });
  const currentRef = useRef({ x: 0, y: 0 });

  const animate = () => {
    const el = ref.current;
    if (!el) return;
    currentRef.current.x += (targetRef.current.x - currentRef.current.x) * 0.1;
    currentRef.current.y += (targetRef.current.y - currentRef.current.y) * 0.1;

    el.style.transform = `translate3d(${currentRef.current.x.toFixed(2)}px, ${currentRef.current.y.toFixed(2)}px, 0)`;

    const dist =
      Math.abs(targetRef.current.x - currentRef.current.x) +
      Math.abs(targetRef.current.y - currentRef.current.y);
    if (dist > 0.08) {
      frameRef.current = requestAnimationFrame(animate);
    } else {
      frameRef.current = null;
    }
  };

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || e.pointerType === 'touch') return;
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const ny = (e.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    targetRef.current = { x: nx * intensity, y: ny * intensity };
    if (frameRef.current === null) {
      frameRef.current = requestAnimationFrame(animate);
    }
  };

  const handleLeave = () => {
    if (disabled) return;
    targetRef.current = { x: 0, y: 0 };
    if (frameRef.current === null) {
      frameRef.current = requestAnimationFrame(animate);
    }
  };

  return (
    <div
      ref={ref}
      className={`liquid-distortion ${className}`}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
    >
      {children}
    </div>
  );
};
