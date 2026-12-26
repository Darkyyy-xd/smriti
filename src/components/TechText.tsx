import React, { useEffect, useMemo, useRef } from 'react';

export interface TechTextProps {
  text: string;
  fontWeight?: number;
  fontSize?: number;
  reveal?: 'letter' | 'all' | 'none';
  dashLength?: number;
  dashGap?: number;
  specks?: number;
  intro?: 'none' | 'fade' | 'draw';
  introDuration?: number;
  clickKick?: boolean;
  guides?: boolean;
  fontFamily?: string;
  letterSpacing?: number;
  accentColor?: string;
  reach?: number;
  softness?: number;
  lineStyle?: 'dashed' | 'solid' | 'dotted';
  strokeWidth?: number;
  speed?: number;
  bounce?: number;
  selection?: boolean;
  labels?: boolean;
  color?: string;
  align?: 'left' | 'center' | 'right';
  draggable?: boolean;
  sweep?: boolean;
}

/**
 * High-performance interactive TechText:
 * - Zero React re-renders during hover or drag (direct DOM refs + rAF spring loop).
 * - `overflow-visible` lets the wordmark be pulled freely above and outside its box.
 * - Smooth spring return on release, per-letter proximity lift & dashed reveal.
 */
export const TechText: React.FC<TechTextProps> = ({
  text,
  fontWeight = 600,
  fontSize = 150,
  reveal = 'letter',
  dashLength = 4,
  dashGap = 2,
  specks = 15,
  clickKick = true,
  guides = false,
  fontFamily = '',
  letterSpacing = -0.05,
  accentColor = 'currentColor',
  reach = 200,
  softness = 0.7,
  lineStyle = 'dashed',
  strokeWidth = 1.5,
  speed = 1,
  bounce = 0.4,
  selection = true,
  labels = true,
  color = 'currentColor',
  align = 'left',
  draggable = true,
  sweep = true,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const wordmarkRef = useRef<HTMLDivElement>(null);
  const letterWrapRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const solidRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const outlineRefs = useRef<(SVGSVGElement | null)[]>([]);
  const speckRefs = useRef<(HTMLSpanElement | null)[]>([]);

  const letters = useMemo(() => text.split(''), [text]);

  const speckSeeds = useMemo(
    () =>
      Array.from({ length: Math.min(40, Math.max(0, specks)) }, (_, i) => ({
        x: (i * 37) % 100,
        y: (i * 53 + 11) % 100,
        size: (i % 3) + 1.5,
        dirX: i % 2 === 0 ? 1 : -1,
        dirY: i % 3 === 0 ? 1 : -1,
      })),
    [specks]
  );

  const dashArray =
    lineStyle === 'dashed'
      ? `${dashLength} ${dashGap}`
      : lineStyle === 'dotted'
      ? `1 ${dashGap + 1}`
      : 'none';

  const justifyClass =
    align === 'center' ? 'justify-center' : align === 'right' ? 'justify-end' : 'justify-start';

  useEffect(() => {
    const container = containerRef.current;
    const wordmark = wordmarkRef.current;
    if (!container || !wordmark) return;

    const pos = { x: 0, y: 0 };
    const target = { x: 0, y: 0 };
    const vel = { x: 0, y: 0 };
    const pointer = { x: 0, y: 0, active: false };
    let dragging = false;
    let pointerId: number | null = null;
    let dragStart = { px: 0, py: 0, ox: 0, oy: 0 };
    let movedDist = 0;
    let kickScale = 1;
    let kickTarget = 1;
    let rafId: number | null = null;
    let lastTime = performance.now();

    const stiffness = 180 * Math.max(0.4, speed);
    const damping = Math.max(8, 22 * (1 - Math.min(0.85, bounce) * 0.55));

    // Cache letter centers & container rect to eliminate per-frame layout thrashing
    let cachedRect = container.getBoundingClientRect();
    let cachedCenters: Array<{ cx: number; cy: number; w: number }> = [];
    const measureLayout = () => {
      cachedRect = container.getBoundingClientRect();
      cachedCenters = letters.map((_, i) => {
        const wrap = letterWrapRefs.current[i];
        if (!wrap) return { cx: 0, cy: 0, w: 40 };
        const lr = wrap.getBoundingClientRect();
        return {
          cx: lr.left + lr.width / 2 - pos.x,
          cy: lr.top + lr.height / 2 - pos.y,
          w: lr.width,
        };
      });
    };
    measureLayout();

    const resizeObs = new ResizeObserver(measureLayout);
    resizeObs.observe(container);
    window.addEventListener('scroll', measureLayout, { passive: true });
    document.fonts?.ready?.then(measureLayout);

    const updateLetters = () => {
      const count = letters.length;
      const effectiveReach = Math.max(60, reach);
      for (let i = 0; i < count; i++) {
        const wrap = letterWrapRefs.current[i];
        const solid = solidRefs.current[i];
        const outline = outlineRefs.current[i];
        if (!wrap || !solid || !outline) continue;

        let proximity = 0;
        if (reveal === 'all') {
          proximity = 1;
        } else if (reveal === 'letter' && pointer.active && cachedCenters[i]) {
          const c = cachedCenters[i];
          const dist = Math.hypot(pointer.x - (c.cx + pos.x), pointer.y - (c.cy + pos.y));
          if (dist < effectiveReach) {
            const raw = 1 - dist / effectiveReach;
            proximity = sweep
              ? Math.pow(raw, Math.max(0.5, 1.5 - softness))
              : dist < c.w * 0.7
              ? 1
              : 0;
          }
        }

        const lift = -proximity * 9;
        wrap.style.transform = `translate3d(0, ${lift.toFixed(2)}px, 0)`;
        solid.style.opacity = String(1 - proximity * 0.86);
        outline.style.opacity = String(proximity);
      }

      // Subtle speck parallax (uses cached rect, zero forced reflow)
      for (let i = 0; i < speckSeeds.length; i++) {
        const sp = speckRefs.current[i];
        if (!sp) continue;
        if (pointer.active) {
          const seed = speckSeeds[i];
          const nx = ((pointer.x - cachedRect.left) / Math.max(1, cachedRect.width) - 0.5) * 14 * seed.dirX;
          const ny = ((pointer.y - cachedRect.top) / Math.max(1, cachedRect.height) - 0.5) * 10 * seed.dirY;
          sp.style.transform = `translate3d(${nx.toFixed(1)}px, ${ny.toFixed(1)}px, 0)`;
        } else {
          sp.style.transform = 'translate3d(0, 0, 0)';
        }
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;

      let moving = false;
      if (dragging) {
        pos.x = target.x;
        pos.y = target.y;
        vel.x = 0;
        vel.y = 0;
      } else {
        const ax = (target.x - pos.x) * stiffness - vel.x * damping;
        const ay = (target.y - pos.y) * stiffness - vel.y * damping;
        vel.x += ax * dt;
        vel.y += ay * dt;
        pos.x += vel.x * dt;
        pos.y += vel.y * dt;

        if (
          Math.abs(target.x - pos.x) < 0.08 &&
          Math.abs(target.y - pos.y) < 0.08 &&
          Math.abs(vel.x) < 0.4 &&
          Math.abs(vel.y) < 0.4
        ) {
          pos.x = target.x;
          pos.y = target.y;
          vel.x = 0;
          vel.y = 0;
        } else {
          moving = true;
        }
      }

      if (Math.abs(kickTarget - kickScale) > 0.002) {
        kickScale += (kickTarget - kickScale) * 0.25;
        moving = true;
      } else {
        kickScale = kickTarget;
      }

      wordmark.style.transform = `translate3d(${pos.x.toFixed(2)}px, ${pos.y.toFixed(2)}px, 0) scale(${kickScale.toFixed(3)})`;
      updateLetters();

      // Stop rAF completely once spring settles & not dragging (pointermove wakes on demand)
      if (moving || dragging) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = null;
      }
    };

    const wake = () => {
      if (rafId === null) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
      movedDist = 0;

      if (draggable) {
        dragging = true;
        pointerId = e.pointerId;
        dragStart = { px: e.clientX, py: e.clientY, ox: pos.x, oy: pos.y };
        target.x = pos.x;
        target.y = pos.y;
        container.style.zIndex = '40';
        try {
          container.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }

      if (clickKick) {
        kickTarget = 0.95;
      }
      wake();
    };

    const onPointerMove = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;

      if (dragging && draggable) {
        const dx = e.clientX - dragStart.px;
        const dy = e.clientY - dragStart.py;
        movedDist = Math.hypot(dx, dy);
        target.x = dragStart.ox + dx;
        target.y = dragStart.oy + dy;
        if (movedDist > 6) kickTarget = 1;
      }
      wake();
    };

    const endDrag = (e?: PointerEvent) => {
      if (dragging) {
        dragging = false;
        container.style.zIndex = '';
        if (pointerId !== null) {
          try {
            if (container.hasPointerCapture(pointerId)) {
              container.releasePointerCapture(pointerId);
            }
          } catch {
            // ignore
          }
          pointerId = null;
        }
        // Spring cleanly back to origin
        target.x = 0;
        target.y = 0;
      }
      kickTarget = 1;
      if (e && e.type === 'pointerleave' && !dragging) {
        pointer.active = false;
      }
      wake();
    };

    const onPointerLeave = (e: PointerEvent) => {
      if (dragging) return; // keep tracking when dragged outside the box!
      pointer.active = false;
      endDrag(e);
    };

    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove, { passive: true });
    container.addEventListener('pointerup', endDrag);
    container.addEventListener('pointercancel', endDrag);
    container.addEventListener('lostpointercapture', endDrag);
    container.addEventListener('pointerleave', onPointerLeave);

    updateLetters();

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      resizeObs.disconnect();
      window.removeEventListener('scroll', measureLayout);
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerup', endDrag);
      container.removeEventListener('pointercancel', endDrag);
      container.removeEventListener('lostpointercapture', endDrag);
      container.removeEventListener('pointerleave', onPointerLeave);
    };
  }, [letters, reveal, reach, softness, sweep, draggable, clickKick, speed, bounce, speckSeeds]);

  const effectiveSize = `clamp(58px, 16vw, ${fontSize}px)`;

  return (
    <div
      ref={containerRef}
      className={`relative flex h-full w-full select-none items-center ${justifyClass} overflow-visible touch-none ${
        draggable ? 'cursor-grab active:cursor-grabbing' : ''
      }`}
      style={{ color }}
    >
      {/* Subtle blueprint specks */}
      <div className="pointer-events-none absolute inset-0 overflow-visible">
        {speckSeeds.map((sp, i) => (
          <span
            key={i}
            ref={(el) => {
              speckRefs.current[i] = el;
            }}
            className="absolute rounded-full bg-current opacity-15 will-change-transform"
            style={{
              left: `${sp.x}%`,
              top: `${sp.y}%`,
              width: sp.size,
              height: sp.size,
              transition: 'transform 220ms ease-out',
            }}
          />
        ))}
      </div>

      {/* Optional alignment guides */}
      {guides && (
        <div
          className="pointer-events-none absolute inset-x-4 top-1/2 -translate-y-1/2 border-y border-dashed border-current opacity-15"
          style={{ height: fontSize * 0.9 }}
        />
      )}

      {/* Main interactive wordmark (free to float outside box) */}
      <div
        ref={wordmarkRef}
        className={`relative inline-flex items-baseline will-change-transform ${selection ? 'px-3 py-2' : ''}`}
        style={{
          fontFamily: fontFamily || '"Inter", system-ui, sans-serif',
          fontWeight,
          fontSize: effectiveSize,
          lineHeight: 0.95,
          letterSpacing: `${letterSpacing}em`,
        }}
      >
        {selection && (
          <div
            className="pointer-events-none absolute inset-0 rounded-sm border border-dashed opacity-35"
            style={{ borderColor: accentColor }}
          >
            <span className="absolute -left-1 -top-1 h-2 w-2 rounded-[1px] bg-current" />
            <span className="absolute -right-1 -top-1 h-2 w-2 rounded-[1px] bg-current" />
            <span className="absolute -bottom-1 -left-1 h-2 w-2 rounded-[1px] bg-current" />
            <span className="absolute -bottom-1 -right-1 h-2 w-2 rounded-[1px] bg-current" />
          </div>
        )}

        {labels && (
          <span className="pointer-events-none absolute -top-5 left-0 font-mono text-[10px] font-medium tracking-normal opacity-45">
            স্মৃতি · adaptive math
          </span>
        )}

        {letters.map((ch, idx) => (
          <span
            key={`${ch}-${idx}`}
            ref={(el) => {
              letterWrapRefs.current[idx] = el;
            }}
            className="relative inline-block will-change-transform"
          >
            <span
              ref={(el) => {
                solidRefs.current[idx] = el;
              }}
              style={{ color, opacity: reveal === 'all' ? 0.14 : 1 }}
            >
              {ch === ' ' ? '\u00A0' : ch}
            </span>

            <svg
              ref={(el) => {
                outlineRefs.current[idx] = el;
              }}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
              viewBox="0 0 100 120"
              preserveAspectRatio="none"
              style={{ opacity: reveal === 'all' ? 1 : 0 }}
            >
              <text
                x="50"
                y="92"
                textAnchor="middle"
                fill="none"
                stroke={accentColor}
                strokeWidth={strokeWidth * 1.4}
                strokeDasharray={dashArray}
                style={{
                  fontFamily: fontFamily || '"Inter", system-ui, sans-serif',
                  fontWeight,
                  fontSize: 108,
                }}
              >
                {ch}
              </text>
            </svg>
          </span>
        ))}
      </div>
    </div>
  );
};

export default TechText;
