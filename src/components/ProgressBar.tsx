import { motion } from "framer-motion";

interface ProgressBarProps {
  current: number;
  total: number;
}

const ProgressBar = ({ current, total }: ProgressBarProps) => {
  const pct = Math.min(100, ((current + 1) / total) * 100);
  return (
    <div className="relative h-2 w-full rounded-full bg-border overflow-hidden">
      <motion.div
        className="absolute inset-y-0 left-0 rounded-full bg-gradient-orange"
        initial={false}
        animate={{ width: `${pct}%` }}
        transition={{ type: "spring", stiffness: 120, damping: 20 }}
        style={{ boxShadow: "0 0 12px hsl(var(--brand-orange) / 0.5)" }}
      />
    </div>
  );
};

export default ProgressBar;
