// Motion helpers (motion.dev). Everything respects the OS "reduce motion"
// setting via <MotionRoot>, so animations become instant for those users.

import { animate, AnimatePresence, motion, MotionConfig, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";

export { AnimatePresence, motion };

const EASE = [0.2, 0.8, 0.2, 1] as const;

export function MotionRoot({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user" transition={{ duration: 0.35, ease: EASE }}>{children}</MotionConfig>;
}

/** Cross-fade + small slide when `id` changes (tab bodies). */
export function TabPanel({ id, children, className }: { id: string; children: React.ReactNode; className?: string }) {
  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={id}
        className={className}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -6, transition: { duration: 0.15 } }}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

/** Smoothly expand/collapse optional content instead of popping it in. */
export function Reveal({ show, children }: { show: boolean; children: React.ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          // clip only while opening/closing; once open, dropdowns (e.g. the
          // account search results) must be able to spill outside the box
          initial={{ height: 0, opacity: 0, overflow: "hidden" }}
          animate={{ height: "auto", opacity: 1, transitionEnd: { overflow: "visible" } }}
          exit={{ height: 0, opacity: 0, overflow: "hidden" }}
          transition={{ duration: 0.3, ease: EASE }}
        >
          {/* inner wrapper keeps focus rings / shadows from being clipped once open */}
          <div style={{ paddingTop: 2, paddingBottom: 2 }}>{children}</div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Number that counts up to its value (and re-animates when it changes). */
export function CountUp({ value, format = (n) => Math.round(n).toLocaleString() }: { value: number; format?: (n: number) => string }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(reduce ? value : 0);
  const from = useRef(reduce ? value : 0);
  useEffect(() => {
    if (reduce) {
      setShown(value);
      return;
    }
    const controls = animate(from.current, value, {
      duration: 0.9,
      ease: EASE,
      onUpdate: (v) => setShown(v),
    });
    from.current = value;
    return () => controls.stop();
  }, [value, reduce]);
  return <>{format(shown)}</>;
}
