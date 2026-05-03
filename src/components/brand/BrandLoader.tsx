import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import DishHarmonyLogo from "./DishHarmonyLogo";
import BrandBackground from "./BrandBackground";

interface Props {
  /** Status messages cycled while loading. */
  messages?: string[];
  /** Headline shown above the cycling status. */
  title?: string;
  /** Subtitle below logo. */
  subtitle?: string;
  /** ms between message swaps */
  interval?: number;
  /** When true, jump progress to 100% smoothly (recommendations are ready). */
  finishing?: boolean;
}

const DEFAULT_MESSAGES = [
  "Reading the menu…",
  "Checking your health profile…",
  "Filtering out what doesn't fit…",
  "Balancing taste and nutrition…",
  "Finding your top 3 matches…",
  "Making your recommendations practical…",
];

const BrandLoader = ({
  messages = DEFAULT_MESSAGES,
  title = "Sage is pulling together your Top 3",
  subtitle,
  interval = 1600,
  finishing = false,
}: Props) => {
  const [idx, setIdx] = useState(0);
  const [progress, setProgress] = useState(4);
  const finishingRef = useRef(finishing);
  finishingRef.current = finishing;

  // Cycle status messages
  useEffect(() => {
    if (messages.length <= 1) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % messages.length), interval);
    return () => clearInterval(t);
  }, [messages.length, interval]);

  // Smoothly walk progress toward 88% while loading; toward 100% when finishing.
  useEffect(() => {
    let cancelled = false;
    const tick = () => {
      if (cancelled) return;
      setProgress((p) => {
        const target = finishingRef.current ? 100 : 88;
        if (p >= target) return p;
        const remaining = target - p;
        // Easing: bigger steps when far away, tiny steps as we approach target.
        const step = Math.max(0.4, remaining * (finishingRef.current ? 0.25 : 0.04));
        return Math.min(target, p + step);
      });
    };
    const id = setInterval(tick, 120);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  // When `finishing` flips on, snap toward 100 quickly via the same loop above.
  useEffect(() => {
    if (finishing) setProgress((p) => (p < 92 ? 92 : p));
  }, [finishing]);

  return (
    <BrandBackground variant="forest" className="min-h-screen flex flex-col items-center justify-center px-6">
      {/* Floating transparent D mark with a slightly larger pulse ring perfectly centered behind it */}
      <div className="relative mb-8 w-44 h-44 flex items-center justify-center mx-auto">
        <motion.div
          aria-hidden
          className="absolute inset-0 w-44 h-44 rounded-full origin-center"
          animate={{ scale: [1, 1.18, 1], opacity: [0.55, 0, 0.55] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: "easeOut" }}
          style={{ background: "hsl(var(--brand-soft) / 0.30)" }}
        />
        <motion.div
          animate={{ y: [0, -6, 0] }}
          transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
          className="absolute inset-0 z-10 flex items-center justify-center"
        >
          <DishHarmonyLogo size={120} />
        </motion.div>
      </div>

      <h2 className="font-display text-3xl text-brand-orange tracking-wide mb-1 text-center max-w-[320px]">
        {title}
      </h2>
      {subtitle && (
        <p className="text-white/70 text-sm mb-6 text-center max-w-[280px]">{subtitle}</p>
      )}

      {/* Cycling status */}
      <div className="h-6 mt-2 mb-5 relative w-full max-w-xs text-center">
        <motion.p
          key={idx}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.4 }}
          className="text-sm text-white/85 absolute inset-0"
        >
          {messages[idx]}
        </motion.p>
      </div>

      {/* Dynamic progress bar */}
      <div className="w-64 h-1.5 bg-white/15 rounded-full overflow-hidden">
        <motion.div
          className="h-full rounded-full shimmer-fill"
          animate={{ width: `${progress}%` }}
          transition={{ duration: 0.4, ease: "easeOut" }}
          style={{ width: `${progress}%` }}
        />
      </div>
      <p className="text-[11px] text-white/55 mt-2 tabular-nums">{Math.floor(progress)}%</p>
    </BrandBackground>
  );
};

export default BrandLoader;
