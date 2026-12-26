import React, { useCallback, useRef } from 'react';

export interface BorderGlowProps {
  children: React.ReactNode;
  className?: string;
  edgeSensitivity?: number;
  glowColor?: string;
  backgroundColor?: string;
  borderRadius?: number;
  glowRadius?: number;
  glowIntensity?: number;
  coneSpread?: number;
  animated?: boolean;
  colors?: string[];
}

/**
 * Interactive pointer-tracking edge glow wrapper (React Bits BorderGlow API).
 * Zero React re-renders during mouse movement — updates CSS custom properties directly.
 */
export const BorderGlow: React.FC<BorderGlowProps> = ({
  children,
  className = '',
  edgeSensitivity = 30,
  glowColor = '40 80 80',
  backgroundColor = '#0b0b0c',
  borderRadius = 28,
  glowRadius = 40,
  glowIntensity = 1,
  coneSpread = 25,
  animated = false,
  colors = ['#c084fc', '#f472b6', '#38bdf8'],
}) => {
  const hostRef = useRef<HTMLDivElement>(null);

  const handleMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const el = hostRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      const dx = x - cx;
      const dy = y - cy;
      const angle = ((Math.atan2(dy, dx) * 180) / Math.PI + 90 + 360) % 360;

      const distX = Math.min(x, rect.width - x);
      const distY = Math.min(y, rect.height - y);
      const edgeDist = Math.max(0, Math.min(distX, distY));
      const threshold = Math.max(8, (edgeSensitivity / 100) * Math.max(rect.width, rect.height));
      const closeness = Math.max(0, Math.min(1, 1 - edgeDist / threshold));

      el.style.setProperty('--bg-angle', `${angle.toFixed(1)}deg`);
      el.style.setProperty('--bg-opacity', (closeness * glowIntensity).toFixed(3));
      el.style.setProperty('--bg-px', `${x.toFixed(1)}px`);
      el.style.setProperty('--bg-py', `${y.toFixed(1)}px`);
    },
    [edgeSensitivity, glowIntensity]
  );

  const handleLeave = useCallback(() => {
    const el = hostRef.current;
    if (!el) return;
    el.style.setProperty('--bg-opacity', animated ? String(0.65 * glowIntensity) : '0');
  }, [animated, glowIntensity]);

  const c1 = colors[0] || '#c084fc';
  const c2 = colors[1] || c1;
  const c3 = colors[2] || c2;
  const spread = Math.max(8, coneSpread);

  return (
    <div
      ref={hostRef}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      className={`relative inline-block ${className}`}
      style={
        {
          borderRadius,
          padding: 1.5,
          '--bg-angle': '45deg',
          '--bg-opacity': animated ? String(0.65 * glowIntensity) : '0',
          '--bg-px': '50%',
          '--bg-py': '50%',
        } as React.CSSProperties
      }
    >
      {/* Conic edge glow ring (no CSS blur filter for 60fps compositing) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-200"
        style={{
          borderRadius,
          opacity: 'var(--bg-opacity)',
          background: `conic-gradient(from calc(var(--bg-angle) - ${spread}deg), transparent 0deg, ${c1} ${spread * 0.6}deg, ${c2} ${spread}deg, ${c3} ${spread * 1.4}deg, transparent ${spread * 2}deg)`,
        }}
      />

      {/* Soft ambient radial edge sheen */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-200"
        style={{
          borderRadius,
          opacity: 'var(--bg-opacity)',
          background: `radial-gradient(${glowRadius * 1.6}px circle at var(--bg-px) var(--bg-py), hsl(${glowColor} / 0.35), transparent 70%)`,
        }}
      />

      {/* Inner surface */}
      <div
        className="relative z-10 h-full w-full"
        style={{
          backgroundColor,
          borderRadius: Math.max(0, borderRadius - 1.5),
        }}
      >
        {children}
      </div>
    </div>
  );
};

export default BorderGlow;
