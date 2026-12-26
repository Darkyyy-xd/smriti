import { useEffect, useState, type RefObject } from 'react';

/**
 * Attaches lightweight one-shot IntersectionObservers for:
 * - `[data-reveal]` sections / headings (triggers slightly earlier)
 * - `[data-stagger]` card / box grids (triggers slightly deeper for two-beat choreography)
 * Zero React re-renders during scroll; respects `prefers-reduced-motion`.
 */
export function useScrollReveal(rootRef: RefObject<HTMLElement | null>) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      const next = window.scrollY > 12;
      setScrolled((prev) => (prev === next ? prev : next));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const revealEls = Array.from(root.querySelectorAll<HTMLElement>('[data-reveal]'));
    const staggerEls = Array.from(root.querySelectorAll<HTMLElement>('[data-stagger]'));

    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion || typeof IntersectionObserver === 'undefined') {
      revealEls.forEach((el) => el.classList.add('in'));
      staggerEls.forEach((el) => el.classList.add('in'));
      return;
    }

    const revealObs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.boundingClientRect.top < 0) {
            entry.target.classList.add('in');
            revealObs.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -36px 0px' }
    );

    const staggerObs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.boundingClientRect.top < 0) {
            entry.target.classList.add('in');
            staggerObs.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -80px 0px' }
    );

    revealEls.forEach((el) => revealObs.observe(el));
    staggerEls.forEach((el) => staggerObs.observe(el));

    // Safety net: ensure nothing stays hidden on very short viewports after layout settles
    const safetyTimer = window.setTimeout(() => {
      const vh = window.innerHeight || 800;
      for (const el of [...revealEls, ...staggerEls]) {
        if (!el.classList.contains('in') && el.getBoundingClientRect().top < vh * 0.98) {
          el.classList.add('in');
        }
      }
    }, 180);

    return () => {
      window.clearTimeout(safetyTimer);
      revealObs.disconnect();
      staggerObs.disconnect();
    };
  }, [rootRef]);

  return { scrolled };
}
