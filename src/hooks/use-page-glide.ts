import { useEffect, useRef, useState } from "react";

/** How fast a too-tall display glides down, in pixels per second. */
const GLIDE_PX_PER_SECOND = 80;

/** Pause at the bottom before a looping glide starts over. */
const LOOP_PAUSE_MS = 4_000;

/**
 * Keep a hands-off display readable when the content is taller than the
 * screen: glide from top to bottom, then (optionally) start over.
 *
 * Any wheel or touch hands control back to the operator permanently — a
 * display that fights its viewer is worse than one that needs scrolling.
 * `restartKey` restarts the glide (e.g. when a display flips to new content).
 */
export function usePageGlide(
  enabled: boolean,
  restartKey: string | number,
  loop = false,
) {
  const takenOverRef = useRef(false);
  const [cycle, setCycle] = useState(0);

  // A wheel or touch from the operator means they want to drive; let them.
  useEffect(() => {
    if (!enabled) return;
    const takeOver = () => {
      takenOverRef.current = true;
    };
    window.addEventListener("wheel", takeOver, { passive: true });
    window.addEventListener("touchstart", takeOver, { passive: true });
    return () => {
      window.removeEventListener("wheel", takeOver);
      window.removeEventListener("touchstart", takeOver);
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || takenOverRef.current) return;
    const overflow = document.documentElement.scrollHeight - window.innerHeight;
    if (overflow <= 16) return;

    window.scrollTo(0, 0);
    const duration = (overflow / GLIDE_PX_PER_SECOND) * 1000;
    const startedAt = performance.now();
    let frame = 0;
    let pause = 0;

    const step = (now: number) => {
      // The operator may have taken over mid-glide.
      if (takenOverRef.current) return;
      const progress = Math.min((now - startedAt) / duration, 1);
      window.scrollTo(0, overflow * progress);
      if (progress < 1) {
        frame = requestAnimationFrame(step);
      } else if (loop) {
        pause = window.setTimeout(() => setCycle((value) => value + 1), LOOP_PAUSE_MS);
      }
    };
    frame = requestAnimationFrame(step);

    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(pause);
    };
  }, [enabled, restartKey, loop, cycle]);
}
