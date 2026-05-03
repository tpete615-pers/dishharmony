import { forwardRef } from "react";
import dMark from "@/assets/dh-d-mark.png";

interface Props {
  /** Kept for backwards-compat; both render the transparent D mark now. */
  variant?: "submark" | "icon";
  size?: number;
  className?: string;
}

/**
 * Dish Harmony brand mark — the transparent green D with fork & spoon.
 * Renders as a transparent PNG that overlays cleanly on any background.
 * No bubble, no rounded container, no frame.
 */
const DishHarmonyLogo = forwardRef<HTMLImageElement, Props>(({ size = 56, className = "" }, ref) => (
  <img
    ref={ref}
    src={dMark}
    alt="Dish Harmony"
    width={size}
    height={size}
    className={`object-contain select-none ${className}`}
    draggable={false}
  />
));

DishHarmonyLogo.displayName = "DishHarmonyLogo";

export default DishHarmonyLogo;
