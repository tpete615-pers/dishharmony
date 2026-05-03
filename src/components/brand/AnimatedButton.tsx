import { motion, HTMLMotionProps } from "framer-motion";
import { forwardRef } from "react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "sage" | "forest" | "purple";

interface Props extends Omit<HTMLMotionProps<"button">, "ref"> {
  variant?: Variant;
}

const variantClass: Record<Variant, string> = {
  primary:   "btn-primary",
  secondary: "btn-secondary",
  ghost:     "btn-ghost",
  sage:      "btn-sage text-primary-foreground",
  forest:    "btn-forest",
  purple:    "btn-purple",
};

/** Branded animated button with press scale + variant styles. */
const AnimatedButton = forwardRef<HTMLButtonElement, Props>(
  ({ variant = "primary", className, children, ...props }, ref) => (
    <motion.button
      ref={ref}
      whileTap={{ scale: 0.97 }}
      whileHover={{ y: -1 }}
      transition={{ type: "spring", stiffness: 380, damping: 22 }}
      className={cn(variantClass[variant], className)}
      {...props}
    >
      {children}
    </motion.button>
  )
);
AnimatedButton.displayName = "AnimatedButton";

export default AnimatedButton;
