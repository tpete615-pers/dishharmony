import DishHarmonyLogo from "./DishHarmonyLogo";

interface Props {
  size?: number;
  className?: string;
  /** Text color for the wordmark. Defaults to brand orange. */
  textClassName?: string;
}

/**
 * Horizontal lockup: D mark on the left, "DISH HARMONY" wordmark to the right.
 * Used in the home header stripe and other places where the full identity reads.
 */
const BrandWordmark = ({ size = 44, className = "", textClassName = "text-brand-orange" }: Props) => (
  <div className={`inline-flex items-center gap-2.5 ${className}`}>
    <DishHarmonyLogo size={size} />
    <span className={`font-display tracking-[0.18em] font-bold leading-none ${textClassName}`}
          style={{ fontSize: Math.round(size * 0.42) }}>
      DISH HARMONY
    </span>
  </div>
);

export default BrandWordmark;
