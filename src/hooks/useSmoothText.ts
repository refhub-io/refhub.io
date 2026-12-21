import { useEffect, useRef, useState } from 'react';

const prefersReducedMotion = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Characters per second at the calmest; the pace rises with the backlog so it never lags far. */
const MIN_RATE = 60;
/** How many seconds of backlog it aims to clear: a burst spreads over about this long. */
const CATCH_UP_SECONDS = 0.6;

/**
 * Streamed text as it should appear: models send it in uneven bursts, so this reveals it at a
 * steady, typing-like pace that speeds up with the backlog (refhub-io/refhub.io#447). Text that
 * shrinks (a new answer) starts over. With reduced motion, everything shows at once.
 */
export function useSmoothText(target: string): string {
  const calm = prefersReducedMotion();
  const [shown, setShown] = useState(calm ? target : '');
  const shownRef = useRef(shown.length);
  const targetRef = useRef(target);
  targetRef.current = target;

  useEffect(() => {
    if (calm) { shownRef.current = target.length; setShown(target); return; }
    if (target.length < shownRef.current || !target.startsWith(targetRef.current.slice(0, shownRef.current))) {
      shownRef.current = 0;
    }
    let frame = 0;
    let last = performance.now();
    let carry = 0;
    const tick = (now: number) => {
      const goal = targetRef.current;
      const backlog = goal.length - shownRef.current;
      if (backlog <= 0) return;
      const seconds = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;
      const rate = Math.max(MIN_RATE, backlog / CATCH_UP_SECONDS);
      carry += rate * seconds;
      const step = Math.floor(carry);
      if (step > 0) {
        carry -= step;
        shownRef.current = Math.min(goal.length, shownRef.current + step);
        setShown(goal.slice(0, shownRef.current));
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, calm]);

  return calm ? target : shown;
}
