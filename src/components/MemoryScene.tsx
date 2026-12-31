import React from 'react';

interface MemorySceneProps {
  id: string;
  children: React.ReactNode;
  className?: string;
  label?: string;
}

/** Semantic scene wrapper used across the continuous pitch-black storytelling scroll. */
export const MemoryScene: React.FC<MemorySceneProps> = ({
  id,
  children,
  className = '',
  label,
}) => (
  <section id={id} className={`memory-scene ${className}`} aria-label={label}>
    {children}
  </section>
);
