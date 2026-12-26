import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

export interface GooeyNavItem {
  label: string;
  href: string;
}

export interface GooeyNavProps {
  items: GooeyNavItem[];
  initialActiveIndex?: number;
  theme?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
  frame?: boolean;
  particleCount?: number;
  spread?: number;
  animationTime?: number;
  timeVariance?: number;
  gooeyness?: number;
  wobble?: number;
  hoverEffect?: boolean;
  onChange?: (index: number, item: GooeyNavItem) => void;
}

export const GooeyNav: React.FC<GooeyNavProps> = ({
  items,
  initialActiveIndex = 0,
  theme = 'light',
  size = 'md',
  frame = true,
  particleCount = 15,
  spread = 56,
  animationTime = 600,
  timeVariance = 300,
  gooeyness = 0.5,
  wobble = 0.5,
  hoverEffect = true,
  onChange,
}) => {
  const filterId = `gooey-${useId().replace(/:/g, '')}`;
  const navRef = useRef<HTMLUListElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const burstRef = useRef<HTMLDivElement>(null);
  const initializedRef = useRef(false);

  const [activeIndex, setActiveIndex] = useState(initialActiveIndex);
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const displayIndex = hoverEffect && hoveredIndex !== null ? hoveredIndex : activeIndex;

  // Measure via getBoundingClientRect() relative to <ul> so positioning is ALWAYS exact
  // regardless of child `position: relative` or nested offsetParents.
  const movePillTo = useCallback((index: number, instant = false) => {
    const ul = navRef.current;
    const pill = pillRef.current;
    if (!ul || !pill) return;

    const itemEl = ul.querySelectorAll<HTMLLIElement>('li[data-gooey-li]')[index];
    if (!itemEl) return;

    const ulRect = ul.getBoundingClientRect();
    const itemRect = itemEl.getBoundingClientRect();
    const left = itemRect.left - ulRect.left;
    const top = itemRect.top - ulRect.top;

    if (instant) {
      const prev = pill.style.transition;
      pill.style.transition = 'none';
      pill.style.width = `${itemRect.width}px`;
      pill.style.height = `${itemRect.height}px`;
      pill.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      pill.style.opacity = '1';
      // Force reflow before restoring transition so initial placement never slides in from (0,0)
      void pill.offsetWidth;
      pill.style.transition = prev;
      return;
    }

    pill.style.width = `${itemRect.width}px`;
    pill.style.height = `${itemRect.height}px`;
    pill.style.transform = `translate3d(${left}px, ${top}px, 0)`;
    pill.style.opacity = '1';
  }, []);

  useLayoutEffect(() => {
    if (!initializedRef.current) {
      initializedRef.current = true;
      movePillTo(displayIndex, true);
    } else {
      movePillTo(displayIndex, false);
    }
  }, [displayIndex, items.length, movePillTo]);

  // Keep pill locked when fonts load or viewport resizes
  useEffect(() => {
    const ul = navRef.current;
    if (!ul) return;

    const observer = new ResizeObserver(() => movePillTo(displayIndex, true));
    observer.observe(ul);

    let active = true;
    document.fonts?.ready?.then(() => {
      if (active) movePillTo(displayIndex, true);
    });

    return () => {
      active = false;
      observer.disconnect();
    };
  }, [displayIndex, movePillTo]);

  const spawnParticles = (el: HTMLElement) => {
    const host = burstRef.current;
    if (!host || particleCount <= 0) return;

    const hostRect = host.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const cx = r.left - hostRect.left + r.width / 2;
    const cy = r.top - hostRect.top + r.height / 2;

    const dotColor = theme === 'dark' ? '#f59e0b' : '#a15513';
    for (let i = 0; i < particleCount; i++) {
      const dot = document.createElement('span');
      const angle = (Math.PI * 2 * i) / particleCount + (Math.random() - 0.5) * 0.4;
      const dist = spread * (0.45 + Math.random() * 0.55);
      const sz = 4 + Math.random() * 4;
      const dur = Math.max(260, animationTime + (Math.random() - 0.5) * timeVariance);

      dot.style.position = 'absolute';
      dot.style.left = `${cx}px`;
      dot.style.top = `${cy}px`;
      dot.style.width = `${sz}px`;
      dot.style.height = `${sz}px`;
      dot.style.borderRadius = '9999px';
      dot.style.background = dotColor;
      dot.style.pointerEvents = 'none';
      dot.style.willChange = 'transform, opacity';
      dot.style.transform = 'translate3d(-50%, -50%, 0) scale(1)';
      host.appendChild(dot);

      const dx = Math.cos(angle) * dist;
      const dy = Math.sin(angle) * dist;
      const anim = dot.animate(
        [
          { transform: 'translate3d(-50%, -50%, 0) scale(1)', opacity: 0.9 },
          {
            transform: `translate3d(calc(-50% + ${dx}px), calc(-50% + ${dy}px), 0) scale(0.2)`,
            opacity: 0,
          },
        ],
        { duration: dur, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
      anim.onfinish = () => dot.remove();
    }
  };

  const sizeClass =
    size === 'sm'
      ? 'px-3 py-1 text-[11px]'
      : size === 'lg'
      ? 'px-5 py-2.5 text-sm'
      : 'px-3.5 py-1.5 text-xs';

  const frameClass = frame
    ? theme === 'dark'
      ? 'rounded-full border border-white/15 bg-[#1a2230] p-1 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.55)]'
      : 'rounded-full border border-[#e0d7c5]/90 bg-[#fffdf8] p-1 shadow-[0_8px_24px_-12px_rgba(68,52,32,0.2)]'
    : '';

  const pillColor = theme === 'dark' ? '#f8fafc' : '#1f2937';
  const activeText = theme === 'dark' ? 'text-[#0f172a]' : 'text-[#fffdf8]';
  const idleText =
    theme === 'dark' ? 'text-slate-300 hover:text-white' : 'text-[#57534e] hover:text-[#1f2937]';

  const stdDev = Math.max(0.8, gooeyness * 4.5);
  const easing =
    wobble > 0 ? 'cubic-bezier(0.34, 1.25, 0.64, 1)' : 'cubic-bezier(0.22, 1, 0.36, 1)';
  const pillTransition = `transform 360ms ${easing}, width 360ms ${easing}, height 360ms ${easing}, opacity 160ms ease`;

  return (
    <div className={`relative inline-flex items-center ${frameClass}`}>
      <svg className="pointer-events-none absolute h-0 w-0" aria-hidden="true">
        <defs>
          {/* Expanded filter box prevents particle clipping near navbar edges */}
          <filter id={filterId} x="-50%" y="-120%" width="200%" height="340%">
            <feGaussianBlur in="SourceGraphic" stdDeviation={stdDev} result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -7"
              result="goo"
            />
            <feBlend in="SourceGraphic" in2="goo" />
          </filter>
        </defs>
      </svg>

      {/* Particle burst layer */}
      <div
        ref={burstRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-visible"
        style={{ filter: `url(#${filterId})` }}
      />

      <ul
        ref={navRef}
        className="relative z-10 flex items-center gap-0.5"
        onMouseLeave={() => setHoveredIndex(null)}
      >
        {/* Synchronized pill: transform + width + height share the exact same timing & curve */}
        <span
          ref={pillRef}
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 rounded-full will-change-transform"
          style={{
            backgroundColor: pillColor,
            opacity: 0,
            transition: pillTransition,
          }}
        />

        {items.map((item, idx) => {
          const isCurrent = displayIndex === idx;
          return (
            <li
              key={item.label}
              data-gooey-li
              className="relative z-10"
              onMouseEnter={() => hoverEffect && setHoveredIndex(idx)}
            >
              <a
                href={item.href}
                onClick={(e) => {
                  setActiveIndex(idx);
                  spawnParticles(e.currentTarget);
                  onChange?.(idx, item);
                }}
                className={`relative block whitespace-nowrap rounded-full font-semibold transition-colors duration-200 ${sizeClass} ${
                  isCurrent ? activeText : idleText
                }`}
              >
                {item.label}
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

export default GooeyNav;
