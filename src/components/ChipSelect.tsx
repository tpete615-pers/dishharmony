import { motion } from "framer-motion";

interface ChipSelectProps {
  options: string[];
  selected: string[] | string;
  onToggle: ((option: string) => void);
  multiSelect?: boolean;
}

const ChipSelect = ({ options, selected, onToggle, multiSelect = true }: ChipSelectProps) => {
  const sel = Array.isArray(selected) ? selected : [selected];
  return (
    <div className="flex flex-wrap gap-2.5">
      {options.map((option) => {
        const isActive = sel.includes(option);
        return (
          <motion.button
            key={option}
            type="button"
            onClick={() => onToggle(option)}
            whileTap={{ scale: 0.94 }}
            whileHover={{ y: -1 }}
            transition={{ type: "spring", stiffness: 400, damping: 18 }}
            className={`wellness-chip ${isActive ? "wellness-chip-active" : "wellness-chip-inactive"}`}
          >
            {isActive && (
              <motion.span
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 500, damping: 18 }}
                className="mr-1.5"
              >
                ✓
              </motion.span>
            )}
            {option}
          </motion.button>
        );
      })}
    </div>
  );
};

export default ChipSelect;
