"use client";

import { motion, useReducedMotion } from "motion/react";

const EASE = [0.22, 1, 0.36, 1] as const;

/** A heading whose words rise out of a mask one after another, once, as it enters view. */
export function Rise({ text, italic, className }: { text: string; italic?: string; className?: string }) {
  const reduce = useReducedMotion();
  const words = [...text.split(" ").map((w) => ({ w, i: false })), ...(italic ? italic.split(" ").map((w) => ({ w, i: true })) : [])];
  return (
    <motion.span className={className} initial="hidden" whileInView="shown" viewport={{ once: true, amount: 0.4 }}>
      {words.map(({ w, i }, n) => (
        <span key={n} className="inline-block overflow-hidden pb-[0.08em] align-bottom">
          <motion.span
            className={`inline-block ${i ? "italic" : ""}`}
            variants={{ hidden: { y: reduce ? 0 : "105%" }, shown: { y: 0 } }}
            transition={{ duration: 0.8, delay: n * 0.04, ease: EASE }}
          >
            {w}
          </motion.span>
          {n < words.length - 1 && " "}
        </span>
      ))}
    </motion.span>
  );
}

/** Fades a block up a few pixels the first time it scrolls into view. */
export function Reveal({ children, delay = 0, className }: { children: React.ReactNode; delay?: number; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.7, delay, ease: EASE }}
    >
      {children}
    </motion.div>
  );
}
