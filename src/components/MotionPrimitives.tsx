import { AnimatePresence, motion } from "motion/react";

const EASE_OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

/**
 * Animated SVG checkmark following Emil Kowalski's principles:
 * starts from scale 0.92 (never 0) and draws its stroke smoothly with ease-out.
 */
export function AnimatedCheck({
  size = 16,
  strokeWidth = 1.5,
  className = "",
}: {
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  return (
    <motion.svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={className}
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.92 }}
      transition={{ duration: 0.16, ease: EASE_OUT }}
    >
      <motion.path
        d="M3.25 8.5L6.5 11.75L12.75 4.75"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.24, ease: EASE_OUT, delay: 0.03 }}
      />
    </motion.svg>
  );
}

/**
 * Subtle vertical tick for numeric metric updates (tabular-nums).
 */
export function AnimatedCount({
  value,
  className = "",
}: {
  value: number;
  className?: string;
}) {
  return (
    <span className="inline-flex overflow-hidden align-baseline">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          initial={{ y: 5, opacity: 0.35 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -5, opacity: 0 }}
          transition={{ duration: 0.16, ease: EASE_OUT }}
          className={className}
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
